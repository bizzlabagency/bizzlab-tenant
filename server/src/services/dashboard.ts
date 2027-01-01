import mongoose from 'mongoose';

import {
  assertPropertyAccess,
  type WorkspaceContext,
} from '../middleware/workspace.js';
import { Expense } from '../models/expense.js';
import { LedgerEntry } from '../models/ledger-entry.js';
import { Payment } from '../models/payment.js';
import { RentalTransaction } from '../models/rental-transaction.js';
import { Room } from '../models/room.js';
import { Tenant } from '../models/tenant.js';
import { AppError } from '../utils/app-error.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

export async function getDashboardSummary(
  workspace: WorkspaceContext,
  options: { propertyId?: string; from?: Date; to?: Date } = {},
) {
  const scopeFilter: Record<string, unknown> = { workspaceId: workspace.id };

  if (options.propertyId) {
    if (!OBJECT_ID_RE.test(options.propertyId)) throw notFound();
    assertPropertyAccess(workspace, options.propertyId);
    scopeFilter.propertyId = new mongoose.Types.ObjectId(options.propertyId);
  } else if (workspace.assignedPropertyIds !== null) {
    scopeFilter.propertyId = mongoose.trusted({
      $in: workspace.assignedPropertyIds.map(
        (id) => new mongoose.Types.ObjectId(id),
      ),
    });
  }

  const now = new Date();
  const startOfToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0),
  );
  const endOfToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999),
  );

  const periodFrom =
    options.from ??
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const periodTo = options.to ?? endOfToday;

  const [
    rooms,
    todayCheckIns,
    todayCheckOuts,
    activeRentals,
    ledgerEntries,
    payments,
    expenses,
    tenants,
  ] = await Promise.all([
    Room.find(scopeFilter).select('operationalStatus').lean(),
    RentalTransaction.countDocuments({
      ...scopeFilter,
      bookingStatus: mongoose.trusted({ $in: ['RESERVED', 'CHECKED_IN'] }),
      checkInAt: mongoose.trusted({ $gte: startOfToday, $lte: endOfToday }),
    }),
    RentalTransaction.countDocuments({
      ...scopeFilter,
      bookingStatus: 'CHECKED_IN',
      checkOutAt: mongoose.trusted({ $gte: startOfToday, $lte: endOfToday }),
    }),
    RentalTransaction.countDocuments({
      ...scopeFilter,
      bookingStatus: 'CHECKED_IN',
    }),
    LedgerEntry.find({
      ...scopeFilter,
      entryDate: mongoose.trusted({ $gte: periodFrom, $lte: periodTo }),
    })
      .select('entryType direction amount reversedEntryId')
      .lean(),
    Payment.find({
      ...scopeFilter,
      paidAt: mongoose.trusted({ $gte: periodFrom, $lte: periodTo }),
    })
      .select('amount method')
      .lean(),
    Expense.find({
      ...scopeFilter,
      status: 'RECORDED',
      expenseDate: mongoose.trusted({ $gte: periodFrom, $lte: periodTo }),
    })
      .select('amount category')
      .lean(),
    Tenant.find({ workspaceId: workspace.id, status: 'ACTIVE' })
      .select('displayName phone balanceSummary')
      .lean(),
  ]);

  // 1. Occupancy
  const statusCounts = {
    AVAILABLE: 0,
    RESERVED: 0,
    OCCUPIED: 0,
    CLEANING: 0,
    MAINTENANCE: 0,
    INACTIVE: 0,
  };
  for (const r of rooms) {
    statusCounts[r.operationalStatus] += 1;
  }
  const activeRooms = rooms.length - statusCounts.INACTIVE;
  const occupancyRate =
    activeRooms > 0
      ? Math.round((statusCounts.OCCUPIED / activeRooms) * 1000) / 10
      : 0;

  // 2. Recognized Revenue (period)
  let roomRental = 0;
  let addons = 0;
  let fees = 0;
  let tips = 0;
  let discounts = 0;

  for (const e of ledgerEntries) {
    if (e.entryType === 'RENTAL_CHARGE') roomRental += e.amount;
    else if (e.entryType === 'ADDON_CHARGE') addons += e.amount;
    else if (e.entryType === 'FEE_CHARGE' || e.entryType === 'DEBIT_ADJUSTMENT')
      fees += e.amount;
    else if (e.entryType === 'OVERPAYMENT_TIP') tips += e.amount;
    else if (e.entryType === 'DISCOUNT' || e.entryType === 'CREDIT_ADJUSTMENT')
      discounts += e.amount;
    else if (e.entryType === 'REVERSAL') {
      if (e.direction === 'CREDIT') roomRental -= e.amount;
    }
  }
  const netRevenue = roomRental + addons + fees + tips - discounts;

  // 3. Cash Collected (period)
  const byMethod: Record<string, number> = {
    CASH: 0,
    QRIS: 0,
    BANK_TRANSFER: 0,
    DEPOSIT_TRANSFER: 0,
    OTHER: 0,
  };
  let totalCashCollected = 0;
  for (const p of payments) {
    totalCashCollected += p.amount;
    byMethod[p.method] = (byMethod[p.method] ?? 0) + p.amount;
  }

  // 3b. Expenses & Net Cash Flow (period)
  let totalExpenses = 0;
  const expensesByCategory: Record<string, number> = {};
  for (const exp of expenses) {
    totalExpenses += exp.amount;
    expensesByCategory[exp.category] =
      (expensesByCategory[exp.category] ?? 0) + exp.amount;
  }
  const netCashFlow = totalCashCollected - totalExpenses;
  const netOperatingProfit = netRevenue - totalExpenses;

  // 4. Receivables (workspace tenants)
  let totalOutstanding = 0;
  let totalCreditBalance = 0;
  let totalDepositHeld = 0;
  const debtors: Array<{
    tenantId: string;
    displayName: string;
    phone: string;
    outstandingBalance: number;
  }> = [];

  for (const t of tenants) {
    const out = t.balanceSummary?.outstandingBalance ?? 0;
    const cred = t.balanceSummary?.creditBalance ?? 0;
    const dep = t.balanceSummary?.depositHeld ?? 0;
    totalOutstanding += out;
    totalCreditBalance += cred;
    totalDepositHeld += dep;
    if (out > 0) {
      debtors.push({
        tenantId: t._id.toString(),
        displayName: t.displayName,
        phone: t.phone,
        outstandingBalance: out,
      });
    }
  }
  debtors.sort((a, b) => b.outstandingBalance - a.outstandingBalance);

  return {
    period: { from: periodFrom, to: periodTo },
    occupancy: {
      totalRooms: rooms.length,
      activeRooms,
      occupiedRooms: statusCounts.OCCUPIED,
      reservedRooms: statusCounts.RESERVED,
      availableRooms: statusCounts.AVAILABLE,
      cleaningRooms: statusCounts.CLEANING,
      maintenanceRooms: statusCounts.MAINTENANCE,
      occupancyRate,
    },
    operationsToday: {
      todayCheckIns,
      todayCheckOuts,
      activeRentals,
    },
    recognizedRevenue: {
      roomRental,
      addons,
      fees,
      tips,
      discounts,
      netRevenue,
    },
    cashCollected: {
      total: totalCashCollected,
      byMethod,
    },
    expenses: {
      total: totalExpenses,
      byCategory: expensesByCategory,
    },
    cashFlow: {
      cashIn: totalCashCollected,
      cashOut: totalExpenses,
      netCashFlow,
      netOperatingProfit,
    },
    receivables: {
      totalOutstanding,
      totalCreditBalance,
      totalDepositHeld,
      overdueTenantsCount: debtors.length,
      topOutstandingTenants: debtors.slice(0, 10),
    },
  };
}
