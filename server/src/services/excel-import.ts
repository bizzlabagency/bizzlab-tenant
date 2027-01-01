import ExcelJS from 'exceljs';
import mongoose from 'mongoose';

import {
  assertPropertyAccess,
  type WorkspaceContext,
} from '../middleware/workspace.js';
import type { PaymentMethod } from '../models/payment.js';
import { Property } from '../models/property.js';
import { RatePlan } from '../models/rate-plan.js';
import { Room } from '../models/room.js';
import { Tenant } from '../models/tenant.js';
import type { ExcelImportBody } from '../schemas/import.js';
import { AppError } from '../utils/app-error.js';
import { recordAudit } from './audit.js';
import {
  postAddonCharge,
  postAdjustment,
  recordPayment,
  recordRefund,
} from './ledger-engine.js';
import { checkOutRental, createRental } from './rental-engine.js';
import { createTenant } from './tenants.js';

const MAX_XLSX_BYTES = 6 * 1024 * 1024;
const MAX_IMPORT_ROWS = 2000;

export type DetectedImportMode = 'TRANSACTIONS' | 'LEDGER';

interface ParsedAction {
  rowNo: number;
  kind: 'RENTAL' | 'ADDON' | 'PAYMENT' | 'DISCOUNT' | 'REFUND';
  refCode: string;
  dateIso: string;
  checkOutIso?: string;
  tenantName: string;
  roomCode: string;
  rateName: string;
  description: string;
  amount: number;
  addonAmount?: number;
  discountAmount?: number;
  paymentAmount?: number;
  paymentMethod?: 'CASH' | 'QRIS' | 'BANK_TRANSFER' | 'OTHER';
  overpaymentHandling?: 'TIP' | 'CREDIT_BALANCE';
  bookingStatus?: 'CHECKED_OUT' | 'CHECKED_IN' | 'RESERVED';
  notes: string;
  warnings: string[];
  errors: string[];
}

function decodeXlsxBase64(input: string): Buffer {
  const cleaned = input.includes(',') ? input.slice(input.indexOf(',') + 1) : input;
  const buf = Buffer.from(cleaned.trim(), 'base64');
  if (buf.length < 4) {
    throw new AppError(400, 'INVALID_EXCEL_FILE', 'File Excel kosong atau rusak');
  }
  if (buf.length > MAX_XLSX_BYTES) {
    throw new AppError(
      400,
      'FILE_TOO_LARGE',
      'Ukuran file Excel melebihi batas maksimal 6 MB',
    );
  }
  // XLSX adalah file ZIP (magic bytes PK\x03\x04)
  if (
    buf[0] !== 0x50 ||
    buf[1] !== 0x4b ||
    buf[2] !== 0x03 ||
    buf[3] !== 0x04
  ) {
    throw new AppError(
      400,
      'INVALID_EXCEL_FILE',
      'Format file tidak valid. Hanya file Excel (.xlsx) yang didukung.',
    );
  }
  return buf;
}

function cellText(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object') {
    if ('result' in val && val.result !== undefined && val.result !== null) {
      return cellText(val.result as ExcelJS.CellValue);
    }
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((t) => t.text).join('').trim();
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text.trim();
    }
  }
  return '';
}

function cellNumber(val: ExcelJS.CellValue): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? Math.round(val) : 0;
  if (typeof val === 'object' && 'result' in val) {
    return cellNumber(val.result as ExcelJS.CellValue);
  }
  const s = cellText(val);
  if (!s || s === '-' || s.toUpperCase() === 'N/A') return 0;
  const cleaned = s.replace(/Rp/gi, '').replace(/[^0-9.-]/g, '');
  // Handle Indonesian thousand separator like 95.000 vs decimal
  const digitsOnly = s.replace(/Rp/gi, '').replace(/[,\s]/g, '');
  if (/^\d{1,3}(\.\d{3})+$/.test(digitsOnly)) {
    return Math.round(Number(digitsOnly.replace(/\./g, '')));
  }
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? Math.round(Math.abs(parsed)) : 0;
}

function parseExcelDate(
  val: ExcelJS.CellValue,
  preferDayFirst = true,
): string | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'object' && 'result' in val) {
    return parseExcelDate(val.result as ExcelJS.CellValue, preferDayFirst);
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, '0');
    const d = String(val.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    const utcMs = Math.round((val - 25569) * 86_400_000);
    const dt = new Date(utcMs);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toISOString().slice(0, 10);
    }
  }
  const s = cellText(val);
  if (!s || s.toUpperCase() === 'N/A') return null;

  // YYYY-MM-DD
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  // DD/MM/YYYY or MM/DD/YYYY
  const slashMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    const y = slashMatch[3];
    let day: number;
    let month: number;
    if (a > 12) {
      day = a;
      month = b;
    } else if (b > 12) {
      month = a;
      day = b;
    } else if (preferDayFirst) {
      day = a;
      month = b;
    } else {
      month = a;
      day = b;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return null;
}

function parseExcelTime(val: ExcelJS.CellValue, fallback = '18:00'): string {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'object' && 'result' in val) {
    return parseExcelTime(val.result as ExcelJS.CellValue, fallback);
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const hh = String(val.getUTCHours()).padStart(2, '0');
    const mm = String(val.getUTCMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  if (typeof val === 'number' && val >= 0 && val < 1) {
    const mins = Math.round(val * 24 * 60);
    const hh = String(Math.floor(mins / 60) % 24).padStart(2, '0');
    const mm = String(mins % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  const s = cellText(val);
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (m) {
    return `${m[1].padStart(2, '0')}:${m[2]}`;
  }
  return fallback;
}

function nextDay(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function normalizeMethod(raw: string): 'CASH' | 'QRIS' | 'BANK_TRANSFER' | 'OTHER' {
  const u = raw.trim().toUpperCase();
  if (u.includes('QRIS')) return 'QRIS';
  if (u.includes('CASH') || u.includes('TUNAI')) return 'CASH';
  if (u.includes('BANK') || u.includes('TRANSFER') || u.includes('BCA') || u.includes('BRI') || u.includes('MANDIRI')) {
    return 'BANK_TRANSFER';
  }
  return 'QRIS';
}

function normalizeBookingStatus(raw: string): 'CHECKED_OUT' | 'CHECKED_IN' | 'RESERVED' {
  const u = raw.trim().toUpperCase();
  if (u.includes('CHECKED-IN') || u.includes('CHECKED_IN') || u === 'ACTIVE') {
    return 'CHECKED_IN';
  }
  if (u.includes('RESERV')) return 'RESERVED';
  return 'CHECKED_OUT';
}

function findHeaderRow(
  ws: ExcelJS.Worksheet,
  requestedMode: 'AUTO' | 'TRANSACTIONS' | 'LEDGER',
): {
  mode: DetectedImportMode;
  headerRowIdx: number;
  cols: Map<string, number>;
} {
  const maxScan = Math.min(ws.rowCount, 25);
  for (let r = 1; r <= maxScan; r += 1) {
    const row = ws.getRow(r);
    const cols = new Map<string, number>();
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const key = cellText(cell.value).toLowerCase().replace(/\s+/g, ' ');
      if (key) cols.set(key, colNumber);
    });
    const keys = Array.from(cols.keys());

    const isTx =
      keys.some((k) => k.includes('check-in')) &&
      keys.some((k) => k.includes('guest') || k.includes('penghuni') || k.includes('tenant'));
    const isLedger =
      keys.some((k) => k.includes('debit')) &&
      keys.some((k) => k.includes('credit')) &&
      keys.some((k) => k === 'date' || k === 'tanggal');

    if (isTx && (requestedMode === 'AUTO' || requestedMode === 'TRANSACTIONS')) {
      return { mode: 'TRANSACTIONS', headerRowIdx: r, cols };
    }
    if (isLedger && (requestedMode === 'AUTO' || requestedMode === 'LEDGER')) {
      return { mode: 'LEDGER', headerRowIdx: r, cols };
    }
  }

  throw new AppError(
    400,
    'HEADER_NOT_FOUND',
    'Header tabel Excel tidak dikenali. Gunakan template Transaksi Sewa atau Client Ledger yang tersedia.',
  );
}

function colByKeywords(cols: Map<string, number>, keywords: string[]): number | null {
  for (const kw of keywords) {
    for (const [k, idx] of cols.entries()) {
      if (k === kw || k.includes(kw)) return idx;
    }
  }
  return null;
}

async function parseWorkbookForWorkspace(input: {
  workspace: WorkspaceContext;
  body: ExcelImportBody;
}) {
  const { workspace, body } = input;
  assertPropertyAccess(workspace, body.propertyId);

  const [property, rooms, ratePlans, tenants] = await Promise.all([
    Property.findOne({ _id: body.propertyId, workspaceId: workspace.id }).lean(),
    Room.find({ workspaceId: workspace.id, propertyId: body.propertyId }).lean(),
    RatePlan.find({
      workspaceId: workspace.id,
      propertyId: body.propertyId,
      isActive: true,
    }).lean(),
    Tenant.find({ workspaceId: workspace.id }).lean(),
  ]);

  if (!property) {
    throw new AppError(404, 'NOT_FOUND', 'Properti tidak ditemukan');
  }

  const defaultRoom = body.defaultRoomId
    ? rooms.find((r) => r._id.toString() === body.defaultRoomId)
    : rooms[0];
  const defaultTenant = body.defaultTenantId
    ? tenants.find((t) => t._id.toString() === body.defaultTenantId)
    : undefined;

  const roomByCode = new Map(
    rooms.map((r) => [r.roomCode.trim().toLowerCase(), r]),
  );
  const tenantByName = new Map(
    tenants.map((t) => [t.displayName.trim().toLowerCase(), t]),
  );
  const rateByName = new Map(
    ratePlans.map((rp) => [rp.name.trim().toLowerCase(), rp]),
  );

  const buf = decodeXlsxBase64(body.fileBase64);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);

  const ws = wb.worksheets[0];
  if (!ws) {
    throw new AppError(400, 'EMPTY_WORKBOOK', 'Workbook Excel tidak memiliki worksheet');
  }

  const { mode, headerRowIdx, cols } = findHeaderRow(ws, body.mode);
  const actions: ParsedAction[] = [];
  const newTenantsSet = new Set<string>();
  const defaultCheckIn = property.settings?.defaultCheckInTime || '18:00';
  const defaultCheckOut = property.settings?.defaultCheckOutTime || '18:00';

  if (mode === 'TRANSACTIONS') {
    const cRef = colByKeywords(cols, ['transaction id', 'kode', 'ref']);
    const cInDate = colByKeywords(cols, ['check-in date', 'tgl check-in']);
    const cInTime = colByKeywords(cols, ['check-in time', 'jam check-in']);
    const cOutDate = colByKeywords(cols, ['check-out date', 'tgl check-out']);
    const cOutTime = colByKeywords(cols, ['check-out time', 'jam check-out']);
    const cGuest = colByKeywords(cols, ['guest name', 'penghuni', 'tenant', 'nama']);
    const cRoom = colByKeywords(cols, ['room id', 'kamar', 'room']);
    const cType = colByKeywords(cols, ['rental type', 'paket', 'tarif']);
    const cRate = colByKeywords(cols, ['daily rate', 'rental subtotal', 'harga']);
    const cAddon = colByKeywords(cols, ['additional charge', 'biaya tambahan', 'jajanan']);
    const cDiscount = colByKeywords(cols, ['discount', 'diskon']);
    const cPay = colByKeywords(cols, ['total payment', 'pembayaran']);
    const cMethod = colByKeywords(cols, ['payment method', 'metode']);
    const cStatus = colByKeywords(cols, ['booking status', 'status sewa']);
    const cNotes = colByKeywords(cols, ['notes', 'catatan']);

    let lastRoomCode = defaultRoom?.roomCode ?? '';

    const endRow = Math.min(ws.rowCount, headerRowIdx + MAX_IMPORT_ROWS);
    for (let r = headerRowIdx + 1; r <= endRow; r += 1) {
      const row = ws.getRow(r);
      const guestName =
        (cGuest ? cellText(row.getCell(cGuest).value) : '') ||
        defaultTenant?.displayName ||
        '';
      const inYmd = cInDate ? parseExcelDate(row.getCell(cInDate).value, true) : null;
      if (!guestName && !inYmd) continue;

      const warnings: string[] = [];
      const errors: string[] = [];

      if (!guestName) errors.push('Nama penghuni kosong');
      if (!inYmd) errors.push('Tanggal Check-in tidak valid');

      const outYmd =
        (cOutDate ? parseExcelDate(row.getCell(cOutDate).value, true) : null) ??
        (inYmd ? nextDay(inYmd) : null);
      const inTime = cInTime ? parseExcelTime(row.getCell(cInTime).value, defaultCheckIn) : defaultCheckIn;
      const outTime = cOutTime ? parseExcelTime(row.getCell(cOutTime).value, defaultCheckOut) : defaultCheckOut;

      const rawRoom = cRoom ? cellText(row.getCell(cRoom).value) : '';
      const resolvedRoomCode = rawRoom || lastRoomCode;
      if (rawRoom) lastRoomCode = rawRoom;

      const matchedRoom = resolvedRoomCode
        ? roomByCode.get(resolvedRoomCode.toLowerCase()) ?? defaultRoom
        : defaultRoom;
      if (!matchedRoom) {
        errors.push(`Kamar "${resolvedRoomCode || '-'}" tidak ditemukan di properti ini`);
      } else if (rawRoom && !roomByCode.has(rawRoom.toLowerCase())) {
        warnings.push(`Kamar "${rawRoom}" tidak cocok, dialihkan ke ${matchedRoom.roomCode}`);
      }

      if (guestName && !tenantByName.has(guestName.toLowerCase())) {
        newTenantsSet.add(guestName);
        warnings.push(`Penghuni baru "${guestName}" akan dibuat otomatis`);
      }

      const rateName = (cType ? cellText(row.getCell(cType).value) : '') || 'Custom';
      const matchedRate = rateByName.get(rateName.toLowerCase());
      const rateAmount = cRate ? cellNumber(row.getCell(cRate).value) : 0;
      const finalRoomAmount = matchedRate ? matchedRate.basePrice : rateAmount;
      if (finalRoomAmount < 1) {
        errors.push('Nominal tarif sewa harus > Rp 0');
      }

      const addonAmount = cAddon ? cellNumber(row.getCell(cAddon).value) : 0;
      const discountAmount = cDiscount ? cellNumber(row.getCell(cDiscount).value) : 0;
      const paymentAmount = cPay ? cellNumber(row.getCell(cPay).value) : 0;
      const methodRaw = cMethod ? cellText(row.getCell(cMethod).value) : '';
      const statusRaw = cStatus ? cellText(row.getCell(cStatus).value) : 'COMPLETED';
      const refCode = (cRef ? cellText(row.getCell(cRef).value) : '') || `ROW${r}`;
      const notes = cNotes ? cellText(row.getCell(cNotes).value) : '';

      actions.push({
        rowNo: r,
        kind: 'RENTAL',
        refCode,
        dateIso: inYmd ? `${inYmd}T${inTime}:00+07:00` : '',
        checkOutIso: outYmd ? `${outYmd}T${outTime}:00+07:00` : '',
        tenantName: guestName,
        roomCode: matchedRoom?.roomCode ?? resolvedRoomCode,
        rateName: matchedRate?.name ?? rateName,
        description: `Sewa ${matchedRoom?.roomCode ?? resolvedRoomCode} (${matchedRate?.name ?? rateName})`,
        amount: finalRoomAmount,
        addonAmount,
        discountAmount,
        paymentAmount,
        paymentMethod: normalizeMethod(methodRaw),
        overpaymentHandling: body.overpaymentHandling,
        bookingStatus: normalizeBookingStatus(statusRaw),
        notes,
        warnings,
        errors,
      });
    }
  } else {
    // LEDGER mode (e.g. Client Ledger Kos Himeka)
    // Try extracting client name from top summary rows if no defaultTenant selected
    let inferredTenantName = defaultTenant?.displayName ?? '';
    if (!inferredTenantName) {
      for (let r = 1; r < headerRowIdx; r += 1) {
        const row = ws.getRow(r);
        for (let c = 1; c <= 6; c += 1) {
          const label = cellText(row.getCell(c).value).toLowerCase();
          if (label === 'client name' || label === 'nama penghuni') {
            const val = cellText(row.getCell(c + 1).value);
            if (val) inferredTenantName = val;
          }
        }
      }
    }
    if (!inferredTenantName) {
      inferredTenantName = ws.name.replace(/^\d+\.\s*/, '').trim() || 'Penghuni Import';
    }
    if (!tenantByName.has(inferredTenantName.toLowerCase())) {
      newTenantsSet.add(inferredTenantName);
    }

    const cDate = colByKeywords(cols, ['date', 'tanggal']);
    const cRef = colByKeywords(cols, ['transaction id', 'kode']);
    const cTxType = colByKeywords(cols, ['transaction type', 'tipe']);
    const cDesc = colByKeywords(cols, ['description', 'deskripsi']);
    const cCat = colByKeywords(cols, ['category', 'kategori']);
    const cRentalDate = colByKeywords(cols, ['rental date']);
    const cRentalType = colByKeywords(cols, ['rental type', 'paket']);
    const cDebit = colByKeywords(cols, ['debit']);
    const cCredit = colByKeywords(cols, ['credit']);
    const cMethod = colByKeywords(cols, ['payment method', 'metode']);
    const cNotes = colByKeywords(cols, ['notes', 'catatan']);

    const endRow = Math.min(ws.rowCount, headerRowIdx + MAX_IMPORT_ROWS);
    const rawRows: Array<{
      rowNo: number;
      dateYmd: string | null;
      rentalYmd: string | null;
      refCode: string;
      txType: string;
      desc: string;
      cat: string;
      rentalType: string;
      debit: number;
      credit: number;
      method: string;
      notes: string;
    }> = [];

    for (let r = headerRowIdx + 1; r <= endRow; r += 1) {
      const row = ws.getRow(r);
      const debit = cDebit ? cellNumber(row.getCell(cDebit).value) : 0;
      const credit = cCredit ? cellNumber(row.getCell(cCredit).value) : 0;
      const desc = cDesc ? cellText(row.getCell(cDesc).value) : '';
      if (debit === 0 && credit === 0) continue;
      if (!desc) continue;

      rawRows.push({
        rowNo: r,
        dateYmd: cDate ? parseExcelDate(row.getCell(cDate).value, false) : null,
        rentalYmd: cRentalDate
          ? parseExcelDate(row.getCell(cRentalDate).value, false)
          : null,
        refCode: (cRef ? cellText(row.getCell(cRef).value) : '') || `ROW${r}`,
        txType: (cTxType ? cellText(row.getCell(cTxType).value) : '').toLowerCase(),
        desc,
        cat: (cCat ? cellText(row.getCell(cCat).value) : '').toLowerCase(),
        rentalType: cRentalType ? cellText(row.getCell(cRentalType).value) : '',
        debit,
        credit,
        method: cMethod ? cellText(row.getCell(cMethod).value) : '',
        notes: cNotes ? cellText(row.getCell(cNotes).value) : '',
      });
    }

    for (let i = 0; i < rawRows.length; i += 1) {
      const rr = rawRows[i];
      const warnings: string[] = [];
      const errors: string[] = [];
      const ymd = rr.dateYmd ?? rr.rentalYmd;
      if (!ymd) errors.push('Tanggal tidak valid');

      // Skip explicit "Lebih Bayar Disengaja" debit row because our Payment engine generates OVERPAYMENT_TIP automatically!
      if (
        rr.debit > 0 &&
        (rr.desc.toLowerCase().includes('lebih bayar') ||
          rr.desc.toLowerCase().includes('tip'))
      ) {
        continue;
      }

      if (rr.credit > 0 && (rr.txType.includes('payment') || rr.cat.includes('payment'))) {
        // Peek next row: if next row is "Lebih Bayar Disengaja", treat overpayment as TIP, else CREDIT_BALANCE
        const next = rawRows[i + 1];
        const nextIsTip =
          next &&
          next.debit > 0 &&
          (next.desc.toLowerCase().includes('lebih bayar') ||
            next.desc.toLowerCase().includes('tip'));
        actions.push({
          rowNo: rr.rowNo,
          kind: 'PAYMENT',
          refCode: rr.refCode,
          dateIso: ymd ? `${ymd}T18:10:00+07:00` : '',
          tenantName: inferredTenantName,
          roomCode: defaultRoom?.roomCode ?? '',
          rateName: '',
          description: rr.desc,
          amount: rr.credit,
          paymentMethod: normalizeMethod(rr.method),
          overpaymentHandling: nextIsTip ? 'TIP' : 'CREDIT_BALANCE',
          notes: rr.notes,
          warnings,
          errors,
        });
      } else if (rr.credit > 0) {
        actions.push({
          rowNo: rr.rowNo,
          kind: 'DISCOUNT',
          refCode: rr.refCode,
          dateIso: ymd ? `${ymd}T18:05:00+07:00` : '',
          tenantName: inferredTenantName,
          roomCode: defaultRoom?.roomCode ?? '',
          rateName: '',
          description: rr.desc,
          amount: rr.credit,
          notes: rr.notes,
          warnings,
          errors,
        });
      } else if (rr.debit > 0 && (rr.cat.includes('room') || rr.desc.toLowerCase().includes('sewa'))) {
        const stayYmd = rr.rentalYmd ?? ymd;
        if (!defaultRoom) {
          errors.push('Pilih Kamar Default untuk transaksi sewa dari Client Ledger');
        }
        const matchedRate = rateByName.get(rr.rentalType.toLowerCase());
        actions.push({
          rowNo: rr.rowNo,
          kind: 'RENTAL',
          refCode: rr.refCode,
          dateIso: stayYmd ? `${stayYmd}T${defaultCheckIn}:00+07:00` : '',
          checkOutIso: stayYmd ? `${nextDay(stayYmd)}T${defaultCheckOut}:00+07:00` : '',
          tenantName: inferredTenantName,
          roomCode: defaultRoom?.roomCode ?? '',
          rateName: matchedRate?.name ?? (rr.rentalType || 'Custom'),
          description: rr.desc,
          amount: rr.debit,
          bookingStatus: 'CHECKED_OUT',
          notes: rr.notes,
          warnings,
          errors,
        });
      } else if (rr.debit > 0 && rr.txType.includes('refund')) {
        actions.push({
          rowNo: rr.rowNo,
          kind: 'REFUND',
          refCode: rr.refCode,
          dateIso: ymd ? `${ymd}T18:15:00+07:00` : '',
          tenantName: inferredTenantName,
          roomCode: defaultRoom?.roomCode ?? '',
          rateName: '',
          description: rr.desc,
          amount: rr.debit,
          paymentMethod: normalizeMethod(rr.method),
          notes: rr.notes,
          warnings,
          errors,
        });
      } else if (rr.debit > 0) {
        actions.push({
          rowNo: rr.rowNo,
          kind: 'ADDON',
          refCode: rr.refCode,
          dateIso: ymd ? `${ymd}T18:05:00+07:00` : '',
          tenantName: inferredTenantName,
          roomCode: defaultRoom?.roomCode ?? '',
          rateName: '',
          description: rr.desc,
          amount: rr.debit,
          notes: rr.notes,
          warnings,
          errors,
        });
      }
    }
  }

  return {
    mode,
    sheetName: ws.name,
    actions,
    newTenants: Array.from(newTenantsSet),
    roomByCode,
    defaultRoom,
    rateByName,
    tenantByName,
  };
}

export async function previewExcelImport(input: {
  workspace: WorkspaceContext;
  body: ExcelImportBody;
}) {
  const parsed = await parseWorkbookForWorkspace(input);

  let rentalCount = 0;
  let addonCount = 0;
  let paymentCount = 0;
  let totalRoomRental = 0;
  let totalAddons = 0;
  let totalPayments = 0;
  let validCount = 0;
  let errorCount = 0;
  let warningCount = 0;

  for (const a of parsed.actions) {
    if (a.errors.length > 0) {
      errorCount += 1;
      continue;
    }
    validCount += 1;
    if (a.warnings.length > 0) warningCount += 1;

    if (a.kind === 'RENTAL') {
      rentalCount += 1;
      totalRoomRental += a.amount;
      if (a.addonAmount && a.addonAmount > 0) {
        addonCount += 1;
        totalAddons += a.addonAmount;
      }
      if (a.paymentAmount && a.paymentAmount > 0) {
        paymentCount += 1;
        totalPayments += a.paymentAmount;
      }
    } else if (a.kind === 'ADDON') {
      addonCount += 1;
      totalAddons += a.amount;
    } else if (a.kind === 'PAYMENT') {
      paymentCount += 1;
      totalPayments += a.amount;
    }
  }

  return {
    detectedMode: parsed.mode,
    sheetName: parsed.sheetName,
    totalRows: parsed.actions.length,
    validCount,
    errorCount,
    warningCount,
    newTenants: parsed.newTenants,
    summary: {
      rentalCount,
      addonCount,
      paymentCount,
      totalRoomRental,
      totalAddons,
      totalPayments,
      estimatedNetBalance: totalRoomRental + totalAddons - totalPayments,
    },
    rows: parsed.actions.slice(0, 100),
  };
}

export async function commitExcelImport(input: {
  workspace: WorkspaceContext;
  actorId: string;
  body: ExcelImportBody;
}) {
  const { workspace, actorId, body } = input;
  const parsed = await parseWorkbookForWorkspace({ workspace, body });

  const tenantMap = new Map<string, string>();
  for (const [k, t] of parsed.tenantByName.entries()) {
    tenantMap.set(k, t._id.toString());
  }

  // Ensure all new tenants exist first
  let createdTenants = 0;
  for (const name of parsed.newTenants) {
    const key = name.trim().toLowerCase();
    if (!tenantMap.has(key)) {
      const created = await createTenant({
        workspaceId: workspace.id,
        actorId,
        body: {
          displayName: name,
          phone: '',
          email: '',
          notes: 'Dibuat otomatis melalui Import Excel',
          tags: ['import-excel'],
        },
      });
      tenantMap.set(key, created.id);
      createdTenants += 1;
    }
  }

  let createdRentals = 0;
  let createdAddons = 0;
  let createdPayments = 0;
  let createdAdjustments = 0;
  const skipped: Array<{ rowNo: number; refCode: string; reason: string }> = [];

  for (const a of parsed.actions) {
    if (a.errors.length > 0) {
      skipped.push({
        rowNo: a.rowNo,
        refCode: a.refCode,
        reason: a.errors.join('; '),
      });
      continue;
    }

    const tenantId = tenantMap.get(a.tenantName.trim().toLowerCase());
    if (!tenantId) {
      skipped.push({
        rowNo: a.rowNo,
        refCode: a.refCode,
        reason: 'Penghuni tidak ditemukan',
      });
      continue;
    }

    try {
      if (a.kind === 'RENTAL') {
        const room =
          parsed.roomByCode.get(a.roomCode.trim().toLowerCase()) ??
          parsed.defaultRoom;
        if (!room) {
          skipped.push({
            rowNo: a.rowNo,
            refCode: a.refCode,
            reason: 'Kamar tidak ditemukan',
          });
          continue;
        }
        const matchedRate = parsed.rateByName.get(a.rateName.trim().toLowerCase());
        const shouldCheckIn = a.bookingStatus !== 'RESERVED';

        const created = await createRental({
          workspace,
          actorId,
          body: {
            propertyId: body.propertyId,
            roomId: room._id.toString(),
            tenantId,
            ...(matchedRate
              ? { ratePlanId: matchedRate._id.toString() }
              : {
                  customRateName: a.rateName || 'Custom',
                  customBillingUnit: 'DAILY' as const,
                  manualUnitPrice: a.amount,
                  manualOverrideReason: `Import Excel (${a.refCode})`,
                }),
            discountAmount: a.discountAmount ?? 0,
            bookingDate: a.dateIso,
            checkInAt: a.dateIso,
            checkOutAt: a.checkOutIso!,
            checkInImmediately: shouldCheckIn,
            autoRenew: false,
            notes: a.notes ? `[${a.refCode}] ${a.notes}` : `[${a.refCode}]`,
          },
        });
        createdRentals += 1;

        if (a.addonAmount && a.addonAmount > 0) {
          await postAddonCharge({
            workspace,
            tenantId,
            actorId,
            body: {
              propertyId: body.propertyId,
              rentalTransactionId: created.rental.id,
              category: 'FOOD_AND_BEVERAGE',
              description: `Tambahan / Jajanan (${a.refCode})`,
              entryDate: a.dateIso,
              lineItems: [
                {
                  customName: `Tambahan (${a.refCode})`,
                  qty: 1,
                  unitPrice: a.addonAmount,
                },
              ],
              notes: a.notes || `[${a.refCode}] Import Excel`,
            },
          });
          createdAddons += 1;
        }

        if (a.paymentAmount && a.paymentAmount > 0) {
          await recordPayment({
            workspace,
            tenantId,
            actorId,
            body: {
              propertyId: body.propertyId,
              amount: a.paymentAmount,
              method: a.paymentMethod ?? 'QRIS',
              paidAt: a.dateIso,
              allocationMode: 'AUTO_FIFO',
              overpaymentHandling: a.overpaymentHandling ?? body.overpaymentHandling,
              notes: `[${a.refCode}] Import Excel`,
            },
          });
          createdPayments += 1;
        }

        if (a.bookingStatus === 'CHECKED_OUT' && shouldCheckIn) {
          await checkOutRental({
            workspace,
            rentalId: created.rental.id,
            actorId,
            body: {
              nextRoomStatus: 'AVAILABLE',
              actualCheckOutAt: a.checkOutIso,
            },
          });
        }
      } else if (a.kind === 'ADDON') {
        await postAddonCharge({
          workspace,
          tenantId,
          actorId,
          body: {
            propertyId: body.propertyId,
            category: 'FOOD_AND_BEVERAGE',
            description: `${a.description} (${a.refCode})`,
            entryDate: a.dateIso,
            lineItems: [
              {
                customName: a.description,
                qty: 1,
                unitPrice: a.amount,
              },
            ],
            notes: a.notes || `[${a.refCode}] Import Excel`,
          },
        });
        createdAddons += 1;
      } else if (a.kind === 'PAYMENT') {
        await recordPayment({
          workspace,
          tenantId,
          actorId,
          body: {
            propertyId: body.propertyId,
            amount: a.amount,
            method: (a.paymentMethod ?? 'QRIS') as Exclude<PaymentMethod, 'DEPOSIT_TRANSFER'>,
            paidAt: a.dateIso,
            allocationMode: 'AUTO_FIFO',
            overpaymentHandling: a.overpaymentHandling ?? body.overpaymentHandling,
            notes: a.notes ? `[${a.refCode}] ${a.notes}` : `[${a.refCode}] ${a.description}`,
          },
        });
        createdPayments += 1;
      } else if (a.kind === 'DISCOUNT') {
        await postAdjustment({
          workspace,
          tenantId,
          actorId,
          body: {
            propertyId: body.propertyId,
            entryType: 'DISCOUNT',
            description: `${a.description} (${a.refCode})`,
            amount: a.amount,
            entryDate: a.dateIso,
            notes: a.notes,
          },
        });
        createdAdjustments += 1;
      } else if (a.kind === 'REFUND') {
        await recordRefund({
          workspace,
          tenantId,
          actorId,
          body: {
            propertyId: body.propertyId,
            amount: a.amount,
            method: a.paymentMethod ?? 'QRIS',
            description: `${a.description} (${a.refCode})`,
            entryDate: a.dateIso,
            notes: a.notes,
          },
        });
        createdAdjustments += 1;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal memproses baris';
      skipped.push({ rowNo: a.rowNo, refCode: a.refCode, reason: msg });
    }
  }

  await mongoose.connection.transaction(async (session) => {
    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'import.excel_committed',
        entityType: 'import',
        entityId: new mongoose.Types.ObjectId(body.propertyId),
        changes: {
          mode: { before: null, after: parsed.mode },
          createdRentals: { before: null, after: createdRentals },
          createdAddons: { before: null, after: createdAddons },
          createdPayments: { before: null, after: createdPayments },
          skippedCount: { before: null, after: skipped.length },
        },
        metadata: {
          filename: body.filename ?? 'upload.xlsx',
          sheetName: parsed.sheetName,
          createdTenants,
        },
      },
      session,
    );
  });

  return {
    detectedMode: parsed.mode,
    sheetName: parsed.sheetName,
    createdTenants,
    createdRentals,
    createdAddons,
    createdPayments,
    createdAdjustments,
    skippedCount: skipped.length,
    skipped: skipped.slice(0, 50),
  };
}
