import ExcelJS from 'exceljs';
import mongoose from 'mongoose';

import {
  assertPropertyAccess,
  type WorkspaceContext,
} from '../middleware/workspace.js';
import { ChargeAllocationState } from '../models/charge-allocation-state.js';
import { Expense } from '../models/expense.js';
import { LedgerEntry } from '../models/ledger-entry.js';
import { Payment } from '../models/payment.js';
import { Property } from '../models/property.js';
import { RentalTransaction } from '../models/rental-transaction.js';
import { Room } from '../models/room.js';
import { Tenant } from '../models/tenant.js';
import { AppError } from '../utils/app-error.js';
import { recordAudit } from './audit.js';
import {
  getFinancialReportOverview,
  type ExportDataset,
} from './reports.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const IDR_NUM_FMT = '"Rp" #,##0;[RED]-"Rp" #,##0;"Rp" 0';
const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF10243A' },
};
const SUBHEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFDDEBF7' },
};
const STRIPE_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF8FAFC' },
};

const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

/**
 * OWASP Excel Formula Injection defense untuk cell string.
 */
export function sanitizeExcelText(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  return /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
}

function formatWibDate(d: Date): string {
  const wib = new Date(d.getTime() + 7 * 3_600_000);
  const dd = String(wib.getUTCDate()).padStart(2, '0');
  const mm = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = wib.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatWibDateTime(d: Date): string {
  const wib = new Date(d.getTime() + 7 * 3_600_000);
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mi = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${formatWibDate(d)} ${hh}:${mi}`;
}

function styleTableSheet(
  sheet: ExcelJS.Worksheet,
  headerRowIndex: number,
  currencyCols: number[],
) {
  const headerRow = sheet.getRow(headerRowIndex);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  });

  sheet.views = [{ state: 'frozen', ySplit: headerRowIndex }];

  for (let r = headerRowIndex + 1; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    if ((r - headerRowIndex) % 2 === 0) {
      row.eachCell((cell) => {
        cell.fill = STRIPE_FILL;
      });
    }
    for (const colIdx of currencyCols) {
      const cell = row.getCell(colIdx);
      if (typeof cell.value === 'number') {
        cell.numFmt = IDR_NUM_FMT;
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      }
    }
  }

  sheet.columns.forEach((col) => {
    let maxLen = 12;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const text = cell.value === null || cell.value === undefined ? '' : String(cell.value);
      maxLen = Math.max(maxLen, Math.min(text.length + 4, 46));
    });
    col.width = maxLen;
  });
}

function resolveRange(from?: Date, to?: Date): { from: Date; to: Date } {
  const now = new Date();
  const start =
    from ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  const end =
    to ??
    new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999),
    );
  if (end.getTime() < start.getTime()) {
    throw new AppError(400, 'INVALID_DATE_RANGE', 'Tanggal akhir tidak boleh sebelum tanggal mulai');
  }
  return { from: start, to: end };
}

function buildScope(workspace: WorkspaceContext, propertyId?: string) {
  const scopeFilter: Record<string, unknown> = { workspaceId: workspace.id };
  if (propertyId) {
    if (!OBJECT_ID_RE.test(propertyId)) throw notFound();
    assertPropertyAccess(workspace, propertyId);
    const oid = new mongoose.Types.ObjectId(propertyId);
    scopeFilter.propertyId = oid;
    return { scopeFilter, allowedPropertyIds: [oid], isPropertyRestricted: true };
  }
  if (workspace.assignedPropertyIds !== null) {
    const oids = workspace.assignedPropertyIds.map((id) => new mongoose.Types.ObjectId(id));
    scopeFilter.propertyId = mongoose.trusted({ $in: oids });
    return { scopeFilter, allowedPropertyIds: oids, isPropertyRestricted: true };
  }
  return { scopeFilter, allowedPropertyIds: null, isPropertyRestricted: false };
}

export type ExcelExportDataset = 'all' | ExportDataset;

export async function exportWorkspaceExcel(input: {
  workspace: WorkspaceContext;
  actorId: string;
  dataset: ExcelExportDataset;
  propertyId?: string;
  from?: Date;
  to?: Date;
}): Promise<{ filename: string; buffer: Buffer; rowCount: number }> {
  const { workspace, actorId, dataset, propertyId } = input;
  const { from, to } = resolveRange(input.from, input.to);
  const { scopeFilter, allowedPropertyIds, isPropertyRestricted } = buildScope(
    workspace,
    propertyId,
  );

  const wb = new ExcelJS.Workbook();
  wb.creator = 'BizzLab Tenant';
  wb.created = new Date();

  const [props, rooms, allTenants] = await Promise.all([
    Property.find({ workspaceId: workspace.id }).select('name code').lean(),
    Room.find(scopeFilter).select('roomCode name').lean(),
    Tenant.find({ workspaceId: workspace.id }).select('displayName phone status balanceSummary').lean(),
  ]);
  const propMap = new Map(props.map((p) => [p._id.toString(), `${p.name} (${p.code})`]));
  const roomMap = new Map(rooms.map((r) => [r._id.toString(), `${r.roomCode} - ${r.name}`]));
  const tenantMap = new Map(allTenants.map((t) => [t._id.toString(), t.displayName]));

  let totalRows = 0;

  if (dataset === 'all') {
    const overview = await getFinancialReportOverview(workspace, {
      propertyId,
      from,
      to,
    });
    const ws = wb.addWorksheet('Ringkasan P&L');
    ws.addRow(['BIZZLAB TENANT — LAPORAN KEUANGAN & OKUPANSI']);
    ws.getRow(1).font = { bold: true, size: 13, color: { argb: 'FF10243A' } };
    ws.addRow([`Periode: ${formatWibDate(from)} s/d ${formatWibDate(to)}`]);
    ws.addRow([]);
    ws.addRow(['Metrik', 'Nilai']);
    const metrics: Array<[string, number | string]> = [
      ['Pendapatan Sewa Kamar', overview.summary.recognizedRevenue.roomRental],
      ['Pendapatan Add-on / Jajanan', overview.summary.recognizedRevenue.addons],
      ['Denda & Biaya Tambahan', overview.summary.recognizedRevenue.fees],
      ['Lebih Bayar / Tip', overview.summary.recognizedRevenue.tips],
      ['Diskon', -overview.summary.recognizedRevenue.discounts],
      ['Pendapatan Bersih (Recognized)', overview.summary.recognizedRevenue.netRevenue],
      ['Total Kas Masuk (Pembayaran)', overview.summary.cashIn],
      ['Total Pengeluaran Operasional', overview.summary.totalExpenses],
      ['Arus Kas Bersih (Net Cash Flow)', overview.summary.netCashFlow],
      ['Laba Operasional (P&L)', overview.summary.netOperatingProfit],
      ['Margin Laba (%)', `${overview.summary.profitMarginPct}%`],
      ['Okupansi Periode (%)', `${overview.summary.periodOccupancyRate}%`],
      ['Total Piutang Berjalan', overview.receivables.totalOutstanding],
      ['Total Credit Balance Penghuni', overview.receivables.totalCreditBalance],
      ['Total Deposit Ditahan', overview.receivables.totalDepositHeld],
    ];
    for (const [label, val] of metrics) {
      ws.addRow([label, val]);
    }
    styleTableSheet(ws, 4, [2]);
    totalRows += metrics.length;
  }

  if (dataset === 'all' || dataset === 'cashflow') {
    const [payments, expenses] = await Promise.all([
      Payment.find({
        ...scopeFilter,
        paidAt: mongoose.trusted({ $gte: from, $lte: to }),
      })
        .sort({ paidAt: 1 })
        .lean(),
      Expense.find({
        ...scopeFilter,
        status: 'RECORDED',
        expenseDate: mongoose.trusted({ $gte: from, $lte: to }),
      })
        .sort({ expenseDate: 1 })
        .lean(),
    ]);

    const items = [
      ...payments.map((p) => ({
        date: p.paidAt,
        dir: 'KAS MASUK',
        code: p.receiptCode,
        prop: propMap.get(p.propertyId.toString()) ?? '',
        party: tenantMap.get(p.tenantId.toString()) ?? '',
        cat: 'PAYMENT',
        method: p.method,
        cashIn: p.amount,
        cashOut: 0,
        notes: p.notes || p.externalRef || '',
      })),
      ...expenses.map((e) => ({
        date: e.expenseDate,
        dir: 'KAS KELUAR',
        code: e.expenseCode,
        prop: propMap.get(e.propertyId.toString()) ?? '',
        party: e.vendor || '-',
        cat: e.category,
        method: e.method,
        cashIn: 0,
        cashOut: e.amount,
        notes: `${e.description}${e.notes ? ` — ${e.notes}` : ''}`,
      })),
    ].sort((a, b) => a.date.getTime() - b.date.getTime());

    const ws = wb.addWorksheet('Arus Kas');
    ws.addRow([
      'Tanggal',
      'Arah',
      'Kode Dokumen',
      'Properti',
      'Penghuni / Vendor',
      'Kategori',
      'Metode',
      'Kas Masuk (IDR)',
      'Kas Keluar (IDR)',
      'Saldo Berjalan (IDR)',
      'Catatan',
    ]);
    let running = 0;
    for (const it of items) {
      running += it.cashIn - it.cashOut;
      ws.addRow([
        formatWibDateTime(it.date),
        it.dir,
        sanitizeExcelText(it.code),
        sanitizeExcelText(it.prop),
        sanitizeExcelText(it.party),
        sanitizeExcelText(it.cat),
        sanitizeExcelText(it.method),
        it.cashIn,
        it.cashOut,
        running,
        sanitizeExcelText(it.notes),
      ]);
    }
    styleTableSheet(ws, 1, [8, 9, 10]);
    totalRows += items.length;
  }

  if (dataset === 'all' || dataset === 'rentals') {
    const rentals = await RentalTransaction.find({
      ...scopeFilter,
      checkInAt: mongoose.trusted({ $gte: from, $lte: to }),
    })
      .sort({ checkInAt: 1 })
      .lean();

    const ws = wb.addWorksheet('Transaksi Sewa');
    ws.addRow([
      'Kode Transaksi',
      'Properti',
      'Kamar',
      'Penghuni',
      'Check-in',
      'Check-out',
      'Paket Tarif',
      'Status Sewa',
      'Subtotal Sewa',
      'Biaya Tambahan',
      'Diskon',
      'Total Tagihan',
      'Sudah Dibayar',
      'Sisa Tagihan',
      'Status Bayar',
      'Catatan',
    ]);
    for (const r of rentals) {
      const totalBilled = r.billingSummary?.totalBilled ?? 0;
      const totalPaid = r.billingSummary?.totalPaid ?? 0;
      ws.addRow([
        sanitizeExcelText(r.transactionCode),
        sanitizeExcelText(propMap.get(r.propertyId.toString()) ?? ''),
        sanitizeExcelText(roomMap.get(r.roomId.toString()) ?? ''),
        sanitizeExcelText(tenantMap.get(r.tenantId.toString()) ?? ''),
        formatWibDateTime(r.checkInAt),
        formatWibDateTime(r.checkOutAt),
        sanitizeExcelText(r.segments?.[0]?.ratePlanNameSnapshot ?? ''),
        r.bookingStatus,
        r.billingSummary?.rentalSubtotal ?? 0,
        r.billingSummary?.additionalFeesTotal ?? 0,
        r.billingSummary?.discountTotal ?? 0,
        totalBilled,
        totalPaid,
        Math.max(0, totalBilled - totalPaid),
        r.billingSummary?.paymentStatus ?? 'UNPAID',
        sanitizeExcelText(r.notes ?? ''),
      ]);
    }
    styleTableSheet(ws, 1, [9, 10, 11, 12, 13, 14]);
    totalRows += rentals.length;
  }

  if (dataset === 'all' || dataset === 'expenses') {
    const expenses = await Expense.find({
      ...scopeFilter,
      expenseDate: mongoose.trusted({ $gte: from, $lte: to }),
    })
      .sort({ expenseDate: 1 })
      .lean();

    const ws = wb.addWorksheet('Pengeluaran');
    ws.addRow([
      'Kode Pengeluaran',
      'Tanggal',
      'Properti',
      'Kategori',
      'Deskripsi',
      'Vendor',
      'Metode',
      'Nominal (IDR)',
      'Status',
      'Catatan / Alasan Void',
    ]);
    for (const e of expenses) {
      ws.addRow([
        sanitizeExcelText(e.expenseCode),
        formatWibDateTime(e.expenseDate),
        sanitizeExcelText(propMap.get(e.propertyId.toString()) ?? ''),
        e.category,
        sanitizeExcelText(e.description),
        sanitizeExcelText(e.vendor),
        e.method,
        e.amount,
        e.status,
        sanitizeExcelText(e.status === 'VOIDED' ? e.voidReason : e.notes),
      ]);
    }
    styleTableSheet(ws, 1, [8]);
    totalRows += expenses.length;
  }

  if (dataset === 'all' || dataset === 'receivables') {
    const scopedTenantIds =
      isPropertyRestricted && allowedPropertyIds
        ? await ChargeAllocationState.distinct('tenantId', {
            workspaceId: workspace.id,
            propertyId: mongoose.trusted({ $in: allowedPropertyIds }),
          })
        : null;
    const allowedSet = scopedTenantIds
      ? new Set(scopedTenantIds.map((id) => id.toString()))
      : null;

    const filteredTenants = allTenants
      .filter((t) => !allowedSet || allowedSet.has(t._id.toString()))
      .sort(
        (a, b) =>
          (b.balanceSummary?.outstandingBalance ?? 0) -
          (a.balanceSummary?.outstandingBalance ?? 0),
      );

    const ws = wb.addWorksheet('Piutang Penghuni');
    ws.addRow([
      'Nama Penghuni',
      'Telepon',
      'Status Akun',
      'Total Sewa Kamar',
      'Total Add-on',
      'Total Denda',
      'Total Tip',
      'Total Pembayaran',
      'Tunggakan (Outstanding)',
      'Credit Balance',
      'Deposit Ditahan',
    ]);
    for (const t of filteredTenants) {
      const b = t.balanceSummary;
      ws.addRow([
        sanitizeExcelText(t.displayName),
        sanitizeExcelText(t.phone),
        b?.accountStatus ?? 'SETTLED',
        b?.totalRoomRental ?? 0,
        b?.totalAddons ?? 0,
        b?.totalFees ?? 0,
        b?.totalTips ?? 0,
        b?.totalPayments ?? 0,
        b?.outstandingBalance ?? 0,
        b?.creditBalance ?? 0,
        b?.depositHeld ?? 0,
      ]);
    }
    styleTableSheet(ws, 1, [4, 5, 6, 7, 8, 9, 10, 11]);
    totalRows += filteredTenants.length;
  }

  const rawBuf = await wb.xlsx.writeBuffer();
  const buffer = Buffer.from(rawBuf);

  await mongoose.connection.transaction(async (session) => {
    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'report.exported',
        entityType: 'report',
        entityId: new mongoose.Types.ObjectId(workspace.id),
        changes: {
          dataset: { before: null, after: dataset },
          format: { before: null, after: 'xlsx' },
          rowCount: { before: null, after: totalRows },
        },
        metadata: {
          propertyId: propertyId ?? null,
          from: from.toISOString(),
          to: to.toISOString(),
        },
      },
      session,
    );
  });

  const fromTag = from.toISOString().slice(0, 10);
  const toTag = to.toISOString().slice(0, 10);
  return {
    filename: `bizzlab-tenant-${dataset}-${fromTag}_${toTag}.xlsx`,
    buffer,
    rowCount: totalRows,
  };
}

export async function exportTenantLedgerExcel(input: {
  workspace: WorkspaceContext;
  tenantId: string;
  actorId: string;
  from?: Date;
  to?: Date;
}): Promise<{ filename: string; buffer: Buffer }> {
  const { workspace, tenantId, actorId, from, to } = input;
  if (!OBJECT_ID_RE.test(tenantId)) throw notFound();

  const tenant = await Tenant.findOne({
    _id: tenantId,
    workspaceId: workspace.id,
  }).lean();
  if (!tenant) throw notFound();

  const filter: Record<string, unknown> = {
    workspaceId: workspace.id,
    tenantId: tenant._id,
  };
  if (from || to) {
    const range: Record<string, Date> = {};
    if (from) range.$gte = from;
    if (to) range.$lte = to;
    filter.entryDate = mongoose.trusted(range);
  }

  const entries = await LedgerEntry.find(filter).sort({ sequenceNo: 1 }).lean();
  const paymentIds = entries
    .map((e) => e.paymentId)
    .filter((id): id is mongoose.Types.ObjectId => Boolean(id));
  const payments = paymentIds.length
    ? await Payment.find({
        _id: mongoose.trusted({ $in: paymentIds }),
        workspaceId: workspace.id,
      })
        .select('method receiptCode')
        .lean()
    : [];
  const payMap = new Map(payments.map((p) => [p._id.toString(), p]));

  const wb = new ExcelJS.Workbook();
  wb.creator = 'BizzLab Tenant';
  wb.created = new Date();

  const safeSheetName = tenant.displayName.replace(/[\\/?*[\]:]/g, '').slice(0, 28) || 'Ledger';
  const ws = wb.addWorksheet(`Ledger ${safeSheetName}`);

  ws.addRow(['INDIVIDUAL CUSTOMER LEDGER — BIZZLAB TENANT']);
  ws.getRow(1).font = { bold: true, size: 13, color: { argb: 'FF10243A' } };
  ws.addRow([
    'Nama Penghuni',
    sanitizeExcelText(tenant.displayName),
    'Telepon',
    sanitizeExcelText(tenant.phone || '-'),
    'Status Akun',
    tenant.balanceSummary.accountStatus,
  ]);
  ws.addRow([
    'Total Sewa Kamar',
    tenant.balanceSummary.totalRoomRental,
    'Total Add-on',
    tenant.balanceSummary.totalAddons,
    'Total Tip',
    tenant.balanceSummary.totalTips,
  ]);
  ws.addRow([
    'Total Pembayaran',
    tenant.balanceSummary.totalPayments,
    'Outstanding Balance',
    tenant.balanceSummary.outstandingBalance,
    'Credit Balance',
    tenant.balanceSummary.creditBalance,
  ]);
  for (const r of [2, 3, 4]) {
    const row = ws.getRow(r);
    for (const c of [1, 3, 5]) {
      row.getCell(c).fill = SUBHEADER_FILL;
      row.getCell(c).font = { bold: true, size: 10 };
    }
    if (r >= 3) {
      for (const c of [2, 4, 6]) {
        row.getCell(c).numFmt = IDR_NUM_FMT;
        row.getCell(c).font = { bold: true, size: 10 };
      }
    }
  }
  ws.addRow([]);

  ws.addRow([
    'No',
    'Tanggal',
    'Tipe',
    'Kategori',
    'Deskripsi',
    'Debit (Charge)',
    'Credit (Payment)',
    'Saldo Berjalan',
    'Metode Bayar',
    'Catatan',
  ]);

  for (const e of entries) {
    const pay = e.paymentId ? payMap.get(e.paymentId.toString()) : undefined;
    ws.addRow([
      e.sequenceNo,
      formatWibDateTime(e.entryDate),
      e.entryType,
      e.category,
      sanitizeExcelText(e.description),
      e.direction === 'DEBIT' ? e.amount : 0,
      e.direction === 'CREDIT' ? e.amount : 0,
      e.runningBalanceAfter,
      pay ? pay.method : '-',
      sanitizeExcelText(e.notes || ''),
    ]);
  }

  styleTableSheet(ws, 6, [6, 7, 8]);

  await mongoose.connection.transaction(async (session) => {
    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'report.exported',
        entityType: 'tenant',
        entityId: tenant._id,
        changes: {
          dataset: { before: null, after: 'tenant_ledger' },
          format: { before: null, after: 'xlsx' },
          rowCount: { before: null, after: entries.length },
        },
        metadata: { tenantName: tenant.displayName },
      },
      session,
    );
  });

  const slug = tenant.displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
  const rawBuf = await wb.xlsx.writeBuffer();
  return {
    filename: `client-ledger-${slug || 'tenant'}.xlsx`,
    buffer: Buffer.from(rawBuf),
  };
}

export async function buildImportTemplateExcel(
  mode: 'transactions' | 'ledger',
): Promise<{ filename: string; buffer: Buffer }> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BizzLab Tenant';

  if (mode === 'transactions') {
    const ws = wb.addWorksheet('Transaksi Sewa');
    ws.addRow([
      'Transaction ID',
      'Check-in Date',
      'Check-in Time',
      'Check-out Date',
      'Check-out Time',
      'Guest Name',
      'Room ID',
      'Rental Type',
      'Daily Rate',
      'Additional Charge',
      'Discount',
      'Total Payment',
      'Payment Method',
      'Booking Status',
      'Notes',
    ]);
    ws.addRow([
      'TRX01',
      '01/01/2027',
      '18:00',
      '02/01/2027',
      '18:00',
      'Debby',
      'K001',
      'Solo',
      95000,
      25000,
      0,
      120000,
      'QRIS',
      'COMPLETED',
      'Contoh sewa + jajanan lunas',
    ]);
    ws.addRow([
      'TRX02',
      '02/01/2027',
      '18:00',
      '03/01/2027',
      '18:00',
      'Debby',
      'K001',
      'Sleepover',
      80000,
      0,
      0,
      0,
      '',
      'CHECKED-IN',
      'Contoh sewa aktif belum bayar',
    ]);
    styleTableSheet(ws, 1, [9, 10, 11, 12]);
    return {
      filename: 'template-import-transaksi-sewa.xlsx',
      buffer: Buffer.from(await wb.xlsx.writeBuffer()),
    };
  }

  const ws = wb.addWorksheet('Client Ledger');
  ws.addRow([
    'Date',
    'Transaction ID',
    'Transaction Type',
    'Description',
    'Category',
    'Rental Date',
    'Rental Type',
    'Debit (Charge)',
    'Credit (Payment)',
    'Payment Method',
    'Notes',
  ]);
  ws.addRow([
    '01/01/2027',
    'DEB01',
    'Charge',
    'Sewa Kos',
    'Room Rental',
    '01/01/2027',
    'Solo',
    95000,
    0,
    'N/A',
    '',
  ]);
  ws.addRow([
    '01/01/2027',
    'DEB01',
    'Charge',
    'Jajanan',
    'Food & Beverage',
    'N/A',
    'N/A',
    15000,
    0,
    'N/A',
    'Pringles x1',
  ]);
  ws.addRow([
    '01/01/2027',
    'DEB01',
    'Payment',
    'Pembayaran Kos + Jajanan',
    'Payment',
    '',
    '',
    0,
    110000,
    'QRIS',
    '',
  ]);
  styleTableSheet(ws, 1, [8, 9]);
  return {
    filename: 'template-import-client-ledger.xlsx',
    buffer: Buffer.from(await wb.xlsx.writeBuffer()),
  };
}
