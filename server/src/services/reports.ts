import mongoose from 'mongoose';

import {
  assertPropertyAccess,
  type WorkspaceContext,
} from '../middleware/workspace.js';
import { ChargeAllocationState } from '../models/charge-allocation-state.js';
import {
  EXPENSE_CATEGORIES,
  Expense,
} from '../models/expense.js';
import { LedgerEntry } from '../models/ledger-entry.js';
import { Payment } from '../models/payment.js';
import { Property } from '../models/property.js';
import { RentalTransaction } from '../models/rental-transaction.js';
import { Room } from '../models/room.js';
import { Tenant } from '../models/tenant.js';
import { AppError } from '../utils/app-error.js';
import { recordAudit } from './audit.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const DAY_MS = 86_400_000;
const MAX_RANGE_DAYS = 366;

const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

export const EXPORT_DATASETS = [
  'cashflow',
  'rentals',
  'expenses',
  'receivables',
] as const;
export type ExportDataset = (typeof EXPORT_DATASETS)[number];

/**
 * OWASP CSV Formula Injection defense + RFC-4180 escaping.
 * Menetralisir nilai sel yang diawali =, +, -, @, tab, atau CR agar aman saat dibuka di Excel.
 */
export function formatCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(formatCsvCell).join(','),
    ...rows.map((row) => row.map(formatCsvCell).join(',')),
  ];
  // UTF-8 BOM agar Microsoft Excel di Windows Indonesia membaca kolom & karakter dengan rapi
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

function resolveDateRange(from?: Date, to?: Date): { from: Date; to: Date } {
  const now = new Date();
  const defaultFrom = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0),
  );
  const defaultTo = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      23,
      59,
      59,
      999,
    ),
  );

  const start = from ?? defaultFrom;
  const end = to ?? defaultTo;

  if (end.getTime() < start.getTime()) {
    throw new AppError(
      400,
      'INVALID_DATE_RANGE',
      'Tanggal akhir (to) tidak boleh lebih awal dari tanggal mulai (from)',
    );
  }
  if (end.getTime() - start.getTime() > MAX_RANGE_DAYS * DAY_MS) {
    throw new AppError(
      400,
      'DATE_RANGE_TOO_LARGE',
      `Rentang laporan maksimal ${MAX_RANGE_DAYS} hari`,
    );
  }

  return { from: start, to: end };
}

function buildPropertyScope(
  workspace: WorkspaceContext,
  propertyId?: string,
): {
  scopeFilter: Record<string, unknown>;
  isPropertyRestricted: boolean;
  allowedPropertyIds: mongoose.Types.ObjectId[] | null;
} {
  const scopeFilter: Record<string, unknown> = { workspaceId: workspace.id };

  if (propertyId) {
    if (!OBJECT_ID_RE.test(propertyId)) throw notFound();
    assertPropertyAccess(workspace, propertyId);
    const oid = new mongoose.Types.ObjectId(propertyId);
    scopeFilter.propertyId = oid;
    return {
      scopeFilter,
      isPropertyRestricted: true,
      allowedPropertyIds: [oid],
    };
  }

  if (workspace.assignedPropertyIds !== null) {
    const oids = workspace.assignedPropertyIds.map(
      (id) => new mongoose.Types.ObjectId(id),
    );
    scopeFilter.propertyId = mongoose.trusted({ $in: oids });
    return {
      scopeFilter,
      isPropertyRestricted: true,
      allowedPropertyIds: oids,
    };
  }

  return {
    scopeFilter,
    isPropertyRestricted: false,
    allowedPropertyIds: null,
  };
}

function toBucketKey(d: Date, granularity: 'DAY' | 'MONTH'): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  if (granularity === 'MONTH') return `${y}-${m}`;
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildTimelineSkeleton(
  from: Date,
  to: Date,
  granularity: 'DAY' | 'MONTH',
) {
  const map = new Map<
    string,
    {
      bucket: string;
      cashIn: number;
      expenses: number;
      netCashFlow: number;
      revenue: number;
    }
  >();

  if (granularity === 'DAY') {
    const cursor = new Date(
      Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()),
    );
    const endDay = Date.UTC(
      to.getUTCFullYear(),
      to.getUTCMonth(),
      to.getUTCDate(),
    );
    while (cursor.getTime() <= endDay) {
      const key = toBucketKey(cursor, 'DAY');
      map.set(key, {
        bucket: key,
        cashIn: 0,
        expenses: 0,
        netCashFlow: 0,
        revenue: 0,
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  } else {
    let y = from.getUTCFullYear();
    let m = from.getUTCMonth();
    const endY = to.getUTCFullYear();
    const endM = to.getUTCMonth();
    while (y < endY || (y === endY && m <= endM)) {
      const key = `${y}-${String(m + 1).padStart(2, '0')}`;
      map.set(key, {
        bucket: key,
        cashIn: 0,
        expenses: 0,
        netCashFlow: 0,
        revenue: 0,
      });
      m += 1;
      if (m > 11) {
        m = 0;
        y += 1;
      }
    }
  }

  return map;
}

export async function getFinancialReportOverview(
  workspace: WorkspaceContext,
  options: { propertyId?: string; from?: Date; to?: Date } = {},
) {
  const { from, to } = resolveDateRange(options.from, options.to);
  const { scopeFilter, isPropertyRestricted, allowedPropertyIds } =
    buildPropertyScope(workspace, options.propertyId);

  const rangeDays = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / DAY_MS));
  const granularity: 'DAY' | 'MONTH' = rangeDays <= 45 ? 'DAY' : 'MONTH';

  const propFilter: Record<string, unknown> = { workspaceId: workspace.id };
  if (allowedPropertyIds) {
    propFilter._id = mongoose.trusted({ $in: allowedPropertyIds });
  }

  const [
    properties,
    rooms,
    payments,
    expenses,
    ledgerEntries,
    rentals,
    scopedOpenTenantIds,
  ] = await Promise.all([
    Property.find(propFilter).select('name code').lean(),
    Room.find(scopeFilter)
      .select('propertyId roomCode name operationalStatus')
      .lean(),
    Payment.find({
      ...scopeFilter,
      paidAt: mongoose.trusted({ $gte: from, $lte: to }),
    })
      .select('propertyId amount method paidAt')
      .lean(),
    Expense.find({
      ...scopeFilter,
      status: 'RECORDED',
      expenseDate: mongoose.trusted({ $gte: from, $lte: to }),
    })
      .select('propertyId amount category method expenseDate')
      .lean(),
    LedgerEntry.find({
      ...scopeFilter,
      entryDate: mongoose.trusted({ $gte: from, $lte: to }),
    })
      .select('propertyId entryType direction amount entryDate')
      .lean(),
    RentalTransaction.find({
      ...scopeFilter,
      bookingStatus: mongoose.trusted({ $ne: 'CANCELLED' }),
      checkInAt: mongoose.trusted({ $lte: to }),
      checkOutAt: mongoose.trusted({ $gte: from }),
    })
      .select(
        'propertyId roomId checkInAt checkOutAt bookingStatus segments billingSummary',
      )
      .lean(),
    isPropertyRestricted && allowedPropertyIds
      ? ChargeAllocationState.distinct('tenantId', {
          workspaceId: workspace.id,
          propertyId: mongoose.trusted({ $in: allowedPropertyIds }),
          status: mongoose.trusted({ $in: ['UNPAID', 'PARTIAL'] }),
        })
      : Promise.resolve(null),
  ]);

  const tenantFilter: Record<string, unknown> = {
    workspaceId: workspace.id,
    status: 'ACTIVE',
  };
  if (isPropertyRestricted && scopedOpenTenantIds !== null) {
    tenantFilter._id = mongoose.trusted({ $in: scopedOpenTenantIds });
  }
  const tenants = await Tenant.find(tenantFilter)
    .select('displayName phone balanceSummary')
    .lean();

  // Timeline bucket map
  const timelineMap = buildTimelineSkeleton(from, to, granularity);

  // Per-property aggregation map
  const propStats = new Map<
    string,
    {
      propertyId: string;
      propertyName: string;
      propertyCode: string;
      activeRooms: number;
      cashIn: number;
      expenses: number;
      recognizedRevenue: number;
      rentalCount: number;
      occupiedHours: number;
    }
  >();

  for (const p of properties) {
    propStats.set(p._id.toString(), {
      propertyId: p._id.toString(),
      propertyName: p.name,
      propertyCode: p.code,
      activeRooms: 0,
      cashIn: 0,
      expenses: 0,
      recognizedRevenue: 0,
      rentalCount: 0,
      occupiedHours: 0,
    });
  }

  const roomMap = new Map(
    rooms.map((r) => [
      r._id.toString(),
      {
        roomId: r._id.toString(),
        propertyId: r.propertyId.toString(),
        roomCode: r.roomCode,
        roomName: r.name,
        operationalStatus: r.operationalStatus,
        bookings: 0,
        revenue: 0,
        occupiedHours: 0,
      },
    ]),
  );

  for (const r of rooms) {
    if (r.operationalStatus !== 'INACTIVE') {
      const ps = propStats.get(r.propertyId.toString());
      if (ps) ps.activeRooms += 1;
    }
  }

  // 1. Payments (Cash In)
  let totalCashIn = 0;
  const cashInByMethod: Record<string, number> = {
    CASH: 0,
    QRIS: 0,
    BANK_TRANSFER: 0,
    DEPOSIT_TRANSFER: 0,
    OTHER: 0,
  };
  for (const p of payments) {
    totalCashIn += p.amount;
    cashInByMethod[p.method] = (cashInByMethod[p.method] ?? 0) + p.amount;
    const key = toBucketKey(p.paidAt, granularity);
    const b = timelineMap.get(key);
    if (b) b.cashIn += p.amount;
    const ps = propStats.get(p.propertyId.toString());
    if (ps) ps.cashIn += p.amount;
  }

  // 2. Expenses (Cash Out)
  let totalExpenses = 0;
  const expensesByCategory: Record<string, number> = {};
  for (const cat of EXPENSE_CATEGORIES) expensesByCategory[cat] = 0;
  for (const e of expenses) {
    totalExpenses += e.amount;
    expensesByCategory[e.category] =
      (expensesByCategory[e.category] ?? 0) + e.amount;
    const key = toBucketKey(e.expenseDate, granularity);
    const b = timelineMap.get(key);
    if (b) b.expenses += e.amount;
    const ps = propStats.get(e.propertyId.toString());
    if (ps) ps.expenses += e.amount;
  }

  // 3. Recognized Revenue (Ledger Entries)
  let roomRental = 0;
  let addons = 0;
  let fees = 0;
  let tips = 0;
  let discounts = 0;

  for (const e of ledgerEntries) {
    let delta = 0;
    if (e.entryType === 'RENTAL_CHARGE') {
      roomRental += e.amount;
      delta = e.amount;
    } else if (e.entryType === 'ADDON_CHARGE') {
      addons += e.amount;
      delta = e.amount;
    } else if (
      e.entryType === 'FEE_CHARGE' ||
      e.entryType === 'DEBIT_ADJUSTMENT'
    ) {
      fees += e.amount;
      delta = e.amount;
    } else if (e.entryType === 'OVERPAYMENT_TIP') {
      tips += e.amount;
      delta = e.amount;
    } else if (
      e.entryType === 'DISCOUNT' ||
      e.entryType === 'CREDIT_ADJUSTMENT'
    ) {
      discounts += e.amount;
      delta = -e.amount;
    } else if (e.entryType === 'REVERSAL' && e.direction === 'CREDIT') {
      roomRental -= e.amount;
      delta = -e.amount;
    }

    if (delta !== 0) {
      const key = toBucketKey(e.entryDate, granularity);
      const b = timelineMap.get(key);
      if (b) b.revenue += delta;
      const ps = propStats.get(e.propertyId.toString());
      if (ps) ps.recognizedRevenue += delta;
    }
  }

  const netRevenue = roomRental + addons + fees + tips - discounts;
  const netCashFlow = totalCashIn - totalExpenses;
  const netOperatingProfit = netRevenue - totalExpenses;
  const profitMarginPct =
    netRevenue > 0
      ? Math.round((netOperatingProfit / netRevenue) * 1000) / 10
      : 0;

  const timeline = Array.from(timelineMap.values()).map((b) => ({
    ...b,
    netCashFlow: b.cashIn - b.expenses,
  }));

  // 4. Rate Plan Mix & Occupancy Analytics
  const ratePlanMix = new Map<
    string,
    {
      name: string;
      billingUnit: string;
      segmentCount: number;
      unitCountTotal: number;
      netRevenue: number;
    }
  >();

  const periodHours = Math.max(1, (to.getTime() - from.getTime()) / 3_600_000);
  let totalOccupiedHours = 0;

  for (const r of rentals) {
    const overlapStart = Math.max(from.getTime(), r.checkInAt.getTime());
    const overlapEnd = Math.min(to.getTime(), r.checkOutAt.getTime());
    const occHours = Math.max(0, (overlapEnd - overlapStart) / 3_600_000);
    totalOccupiedHours += occHours;

    const ps = propStats.get(r.propertyId.toString());
    if (ps) {
      ps.rentalCount += 1;
      ps.occupiedHours += occHours;
    }

    const rm = roomMap.get(r.roomId.toString());
    if (rm) {
      rm.bookings += 1;
      rm.occupiedHours += occHours;
    }

    for (const seg of r.segments ?? []) {
      const segInRange =
        seg.startAt.getTime() <= to.getTime() &&
        seg.endAt.getTime() >= from.getTime();
      if (!segInRange) continue;

      const key = `${seg.ratePlanNameSnapshot}::${seg.billingUnitSnapshot}`;
      const existing = ratePlanMix.get(key) ?? {
        name: seg.ratePlanNameSnapshot,
        billingUnit: seg.billingUnitSnapshot,
        segmentCount: 0,
        unitCountTotal: 0,
        netRevenue: 0,
      };
      existing.segmentCount += 1;
      existing.unitCountTotal += seg.unitCount;
      existing.netRevenue += seg.netAmount;
      ratePlanMix.set(key, existing);

      if (rm) rm.revenue += seg.netAmount;
    }
  }

  const totalActiveRooms = Array.from(propStats.values()).reduce(
    (s, p) => s + p.activeRooms,
    0,
  );
  const periodOccupancyRate =
    totalActiveRooms > 0
      ? Math.min(
          100,
          Math.round(
            (totalOccupiedHours / (totalActiveRooms * periodHours)) * 1000,
          ) / 10,
        )
      : 0;

  const byProperty = Array.from(propStats.values()).map((ps) => {
    const occRate =
      ps.activeRooms > 0
        ? Math.min(
            100,
            Math.round(
              (ps.occupiedHours / (ps.activeRooms * periodHours)) * 1000,
            ) / 10,
          )
        : 0;
    return {
      propertyId: ps.propertyId,
      propertyName: ps.propertyName,
      propertyCode: ps.propertyCode,
      activeRooms: ps.activeRooms,
      rentalCount: ps.rentalCount,
      occupancyRate: occRate,
      cashIn: ps.cashIn,
      expenses: ps.expenses,
      netCashFlow: ps.cashIn - ps.expenses,
      recognizedRevenue: ps.recognizedRevenue,
      netOperatingProfit: ps.recognizedRevenue - ps.expenses,
    };
  });

  const topRooms = Array.from(roomMap.values())
    .map((rm) => ({
      roomId: rm.roomId,
      propertyId: rm.propertyId,
      propertyCode: propStats.get(rm.propertyId)?.propertyCode ?? '',
      roomCode: rm.roomCode,
      roomName: rm.roomName,
      bookings: rm.bookings,
      revenue: rm.revenue,
      occupancyRate: Math.min(
        100,
        Math.round((rm.occupiedHours / periodHours) * 1000) / 10,
      ),
    }))
    .sort((a, b) => b.revenue - a.revenue || b.bookings - a.bookings)
    .slice(0, 10);

  // 5. Receivables snapshot
  let totalOutstanding = 0;
  let totalCreditBalance = 0;
  let totalDepositHeld = 0;
  let overdueTenantsCount = 0;
  for (const t of tenants) {
    const out = t.balanceSummary?.outstandingBalance ?? 0;
    totalOutstanding += out;
    totalCreditBalance += t.balanceSummary?.creditBalance ?? 0;
    totalDepositHeld += t.balanceSummary?.depositHeld ?? 0;
    if (out > 0) overdueTenantsCount += 1;
  }

  return {
    period: { from, to, granularity, days: rangeDays },
    summary: {
      cashIn: totalCashIn,
      cashInByMethod,
      totalExpenses,
      expensesByCategory,
      netCashFlow,
      recognizedRevenue: {
        roomRental,
        addons,
        fees,
        tips,
        discounts,
        netRevenue,
      },
      netOperatingProfit,
      profitMarginPct,
      periodOccupancyRate,
      totalRentals: rentals.length,
      totalActiveRooms,
    },
    timeline,
    byProperty,
    byRatePlan: Array.from(ratePlanMix.values()).sort(
      (a, b) => b.netRevenue - a.netRevenue,
    ),
    topRooms,
    receivables: {
      totalOutstanding,
      totalCreditBalance,
      totalDepositHeld,
      overdueTenantsCount,
    },
  };
}

export async function exportReportCsv(input: {
  workspace: WorkspaceContext;
  actorId: string;
  dataset: ExportDataset;
  propertyId?: string;
  from?: Date;
  to?: Date;
}): Promise<{ filename: string; csv: string; rowCount: number }> {
  const { workspace, actorId, dataset, propertyId } = input;
  const { from, to } = resolveDateRange(input.from, input.to);
  const { scopeFilter, isPropertyRestricted, allowedPropertyIds } =
    buildPropertyScope(workspace, propertyId);

  const properties = await Property.find({ workspaceId: workspace.id })
    .select('name code')
    .lean();
  const propMap = new Map(properties.map((p) => [p._id.toString(), p]));

  let headers: string[] = [];
  let rows: unknown[][] = [];

  if (dataset === 'cashflow') {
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

    const tenantIds = Array.from(
      new Set(payments.map((p) => p.tenantId.toString())),
    ).map((id) => new mongoose.Types.ObjectId(id));
    const tenants =
      tenantIds.length > 0
        ? await Tenant.find({
            _id: mongoose.trusted({ $in: tenantIds }),
            workspaceId: workspace.id,
          })
            .select('displayName')
            .lean()
        : [];
    const tenantMap = new Map(tenants.map((t) => [t._id.toString(), t.displayName]));

    const combined: Array<{
      date: Date;
      row: unknown[];
    }> = [
      ...payments.map((p) => ({
        date: p.paidAt,
        row: [
          p.paidAt.toISOString(),
          'CASH_IN',
          p.receiptCode,
          propMap.get(p.propertyId.toString())?.code ?? '',
          'PAYMENT',
          `Pembayaran ${tenantMap.get(p.tenantId.toString()) ?? 'Penghuni'}`,
          p.method,
          p.amount,
          0,
          p.notes,
        ],
      })),
      ...expenses.map((e) => ({
        date: e.expenseDate,
        row: [
          e.expenseDate.toISOString(),
          'CASH_OUT',
          e.expenseCode,
          propMap.get(e.propertyId.toString())?.code ?? '',
          e.category,
          e.vendor ? `${e.description} (${e.vendor})` : e.description,
          e.method,
          0,
          e.amount,
          e.notes,
        ],
      })),
    ];
    combined.sort((a, b) => a.date.getTime() - b.date.getTime());

    headers = [
      'Tanggal_ISO',
      'Arus',
      'Kode_Dokumen',
      'Properti',
      'Kategori',
      'Deskripsi',
      'Metode',
      'Kas_Masuk_IDR',
      'Kas_Keluar_IDR',
      'Catatan',
    ];
    rows = combined.map((c) => c.row);
  } else if (dataset === 'rentals') {
    const rentals = await RentalTransaction.find({
      ...scopeFilter,
      checkInAt: mongoose.trusted({ $lte: to }),
      checkOutAt: mongoose.trusted({ $gte: from }),
    })
      .sort({ checkInAt: 1 })
      .lean();

    const [rooms, tenants] = await Promise.all([
      Room.find(scopeFilter).select('roomCode name').lean(),
      Tenant.find({ workspaceId: workspace.id }).select('displayName phone').lean(),
    ]);
    const roomMap = new Map(rooms.map((r) => [r._id.toString(), r]));
    const tenantMap = new Map(tenants.map((t) => [t._id.toString(), t]));

    headers = [
      'Kode_Transaksi',
      'Properti',
      'Kamar',
      'Penghuni',
      'Status_Sewa',
      'Auto_Renew',
      'Check_In_ISO',
      'Check_Out_ISO',
      'Paket_Tarif',
      'Total_Tagihan_IDR',
      'Total_Terbayar_IDR',
      'Status_Bayar',
    ];
    rows = rentals.map((r) => {
      const room = roomMap.get(r.roomId.toString());
      const tenant = tenantMap.get(r.tenantId.toString());
      const plans = (r.segments ?? [])
        .map((s) => s.ratePlanNameSnapshot)
        .join(' + ');
      return [
        r.transactionCode,
        propMap.get(r.propertyId.toString())?.code ?? '',
        room?.roomCode ?? '',
        tenant?.displayName ?? '',
        r.bookingStatus,
        r.autoRenew ? 'YA' : 'TIDAK',
        r.checkInAt.toISOString(),
        r.checkOutAt.toISOString(),
        plans,
        r.billingSummary?.totalBilled ?? 0,
        r.billingSummary?.totalPaid ?? 0,
        r.billingSummary?.paymentStatus ?? 'UNPAID',
      ];
    });
  } else if (dataset === 'expenses') {
    const expenses = await Expense.find({
      ...scopeFilter,
      expenseDate: mongoose.trusted({ $gte: from, $lte: to }),
    })
      .sort({ expenseDate: 1 })
      .lean();

    headers = [
      'Kode_Pengeluaran',
      'Tanggal_ISO',
      'Properti',
      'Kategori',
      'Deskripsi',
      'Vendor',
      'Metode',
      'Nominal_IDR',
      'Status',
      'Alasan_Void',
      'Catatan',
    ];
    rows = expenses.map((e) => [
      e.expenseCode,
      e.expenseDate.toISOString(),
      propMap.get(e.propertyId.toString())?.code ?? '',
      e.category,
      e.description,
      e.vendor,
      e.method,
      e.amount,
      e.status,
      e.voidReason,
      e.notes,
    ]);
  } else {
    // receivables
    const scopedTenantIds =
      isPropertyRestricted && allowedPropertyIds
        ? await ChargeAllocationState.distinct('tenantId', {
            workspaceId: workspace.id,
            propertyId: mongoose.trusted({ $in: allowedPropertyIds }),
            status: mongoose.trusted({ $in: ['UNPAID', 'PARTIAL'] }),
          })
        : null;

    const filter: Record<string, unknown> = {
      workspaceId: workspace.id,
      status: 'ACTIVE',
    };
    if (scopedTenantIds !== null) {
      filter._id = mongoose.trusted({ $in: scopedTenantIds });
    }

    const tenants = await Tenant.find(filter)
      .sort({ 'balanceSummary.outstandingBalance': -1, displayName: 1 })
      .lean();

    headers = [
      'Nama_Penghuni',
      'Telepon',
      'Status_Akun',
      'Total_Sewa_IDR',
      'Total_Addon_IDR',
      'Total_Biaya_Lain_IDR',
      'Total_Diskon_IDR',
      'Total_Pembayaran_IDR',
      'Tunggakan_Outstanding_IDR',
      'Saldo_Kredit_IDR',
      'Security_Deposit_IDR',
    ];
    rows = tenants.map((t) => [
      t.displayName,
      t.phone,
      t.balanceSummary?.accountStatus ?? 'SETTLED',
      t.balanceSummary?.totalRoomRental ?? 0,
      t.balanceSummary?.totalAddons ?? 0,
      t.balanceSummary?.totalFees ?? 0,
      t.balanceSummary?.totalDiscounts ?? 0,
      t.balanceSummary?.totalPayments ?? 0,
      t.balanceSummary?.outstandingBalance ?? 0,
      t.balanceSummary?.creditBalance ?? 0,
      t.balanceSummary?.depositHeld ?? 0,
    ]);
  }

  const csv = buildCsvDocument(headers, rows);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `bizzlab-tenant-${dataset}-${dateStamp}.csv`;

  await mongoose.connection.transaction(async (session) => {
    await recordAudit(
      {
        workspaceId: workspace.id,
        actorId,
        action: 'report.exported',
        entityType: 'report',
        entityId: new mongoose.Types.ObjectId(workspace.id),
        metadata: {
          dataset,
          rowCount: rows.length,
          propertyId: propertyId ?? null,
          from: from.toISOString(),
          to: to.toISOString(),
        },
      },
      session,
    );
  });

  return { filename, csv, rowCount: rows.length };
}
