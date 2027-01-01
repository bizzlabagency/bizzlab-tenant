import mongoose from 'mongoose';

import {
  assertPropertyAccess,
  type WorkspaceContext,
} from '../middleware/workspace.js';
import { CatalogItem } from '../models/catalog-item.js';
import { ChargeAllocationState } from '../models/charge-allocation-state.js';
import { Property } from '../models/property.js';
import { RentalTransaction } from '../models/rental-transaction.js';
import { Room } from '../models/room.js';
import { Tenant } from '../models/tenant.js';
import { AppError } from '../utils/app-error.js';
import { listDueRecurringRentals } from './recurring-billing.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

const fmtIdr = (v: number) =>
  `Rp ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(v)}`;

export async function getWorkspaceNotifications(
  workspace: WorkspaceContext,
  options: { propertyId?: string } = {},
) {
  const scopeFilter: Record<string, unknown> = { workspaceId: workspace.id };
  let isPropertyRestricted = false;
  let restrictedPropertyIds: mongoose.Types.ObjectId[] | null = null;

  if (options.propertyId) {
    if (!OBJECT_ID_RE.test(options.propertyId)) throw notFound();
    assertPropertyAccess(workspace, options.propertyId);
    const oid = new mongoose.Types.ObjectId(options.propertyId);
    scopeFilter.propertyId = oid;
    isPropertyRestricted = true;
    restrictedPropertyIds = [oid];
  } else if (workspace.assignedPropertyIds !== null) {
    const oids = workspace.assignedPropertyIds.map(
      (id) => new mongoose.Types.ObjectId(id),
    );
    scopeFilter.propertyId = mongoose.trusted({ $in: oids });
    isPropertyRestricted = true;
    restrictedPropertyIds = oids;
  }

  const now = new Date();
  const endOfToday = new Date(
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

  const [
    dueCheckOutRentals,
    trackedCatalogItems,
    recurringDue,
    properties,
    scopedOpenTenantIds,
  ] = await Promise.all([
    RentalTransaction.find({
      ...scopeFilter,
      bookingStatus: 'CHECKED_IN',
      checkOutAt: mongoose.trusted({ $lte: endOfToday }),
    })
      .sort({ checkOutAt: 1 })
      .limit(100)
      .lean(),
    CatalogItem.find({
      ...scopeFilter,
      isActive: true,
      trackStock: true,
    })
      .sort({ stockQuantity: 1, name: 1 })
      .lean(),
    listDueRecurringRentals(workspace, {
      propertyId: options.propertyId,
      leadDays: 3,
    }),
    Property.find({ workspaceId: workspace.id }).select('name code').lean(),
    isPropertyRestricted && restrictedPropertyIds
      ? ChargeAllocationState.distinct('tenantId', {
          workspaceId: workspace.id,
          propertyId: mongoose.trusted({ $in: restrictedPropertyIds }),
          status: mongoose.trusted({ $in: ['UNPAID', 'PARTIAL'] }),
        })
      : Promise.resolve(null),
  ]);

  const propMap = new Map(properties.map((p) => [p._id.toString(), p]));

  // 1. Overstay / Check-out Hari Ini
  const roomIds = Array.from(
    new Set(dueCheckOutRentals.map((r) => r.roomId.toString())),
  ).map((id) => new mongoose.Types.ObjectId(id));
  const checkOutTenantIds = Array.from(
    new Set(dueCheckOutRentals.map((r) => r.tenantId.toString())),
  ).map((id) => new mongoose.Types.ObjectId(id));

  const tenantFilter: Record<string, unknown> = {
    workspaceId: workspace.id,
    status: 'ACTIVE',
    'balanceSummary.outstandingBalance': mongoose.trusted({ $gt: 0 }),
  };
  if (isPropertyRestricted && scopedOpenTenantIds !== null) {
    tenantFilter._id = mongoose.trusted({ $in: scopedOpenTenantIds });
  }

  const [rooms, checkOutTenants, debtorTenants] = await Promise.all([
    roomIds.length > 0
      ? Room.find({
          _id: mongoose.trusted({ $in: roomIds }),
          workspaceId: workspace.id,
        })
          .select('roomCode name')
          .lean()
      : Promise.resolve([]),
    checkOutTenantIds.length > 0
      ? Tenant.find({
          _id: mongoose.trusted({ $in: checkOutTenantIds }),
          workspaceId: workspace.id,
        })
          .select('displayName phone')
          .lean()
      : Promise.resolve([]),
    Tenant.find(tenantFilter)
      .sort({ 'balanceSummary.outstandingBalance': -1 })
      .limit(100)
      .select('displayName phone balanceSummary')
      .lean(),
  ]);

  const roomMap = new Map(rooms.map((r) => [r._id.toString(), r]));
  const checkOutTenantMap = new Map(
    checkOutTenants.map((t) => [t._id.toString(), t]),
  );

  const overstayOrCheckoutDue = dueCheckOutRentals.map((r) => {
    const room = roomMap.get(r.roomId.toString());
    const tenant = checkOutTenantMap.get(r.tenantId.toString());
    const prop = propMap.get(r.propertyId.toString());
    const isOverstay = r.checkOutAt.getTime() < now.getTime();
    return {
      rentalId: r._id.toString(),
      transactionCode: r.transactionCode,
      propertyId: r.propertyId.toString(),
      propertyName: prop?.name ?? '',
      roomId: r.roomId.toString(),
      roomCode: room?.roomCode ?? '',
      tenantId: r.tenantId.toString(),
      tenantName: tenant?.displayName ?? '',
      tenantPhone: tenant?.phone ?? '',
      checkOutAt: r.checkOutAt,
      isOverstay,
      severity: isOverstay ? ('CRITICAL' as const) : ('WARNING' as const),
    };
  });

  // 2. Tunggakan Penghuni + Template Pengingat WhatsApp
  const overdueDebt = debtorTenants.map((t) => {
    const outstanding = t.balanceSummary?.outstandingBalance ?? 0;
    const whatsappReminderText = [
      `Halo Kak ${t.displayName},`,
      `Mohon izin mengingatkan rincian sisa tagihan kos saat ini sebesar *${fmtIdr(outstanding)}*.`,
      `Jika sudah melakukan transfer/pembayaran, mohon kirimkan bukti pembayarannya ya Kak. Terima kasih!`,
    ].join('\n');

    return {
      tenantId: t._id.toString(),
      displayName: t.displayName,
      phone: t.phone,
      outstandingBalance: outstanding,
      totalCharges: t.balanceSummary?.totalCharges ?? 0,
      totalPayments: t.balanceSummary?.totalPayments ?? 0,
      whatsappReminderText,
    };
  });

  // 3. Stok Katalog Menipis / Habis
  const lowStock = trackedCatalogItems
    .filter((item) => item.stockQuantity <= item.lowStockThreshold)
    .map((item) => {
      const prop = propMap.get(item.propertyId.toString());
      return {
        catalogItemId: item._id.toString(),
        propertyId: item.propertyId.toString(),
        propertyName: prop?.name ?? '',
        name: item.name,
        category: item.category,
        unitLabel: item.unitLabel,
        stockQuantity: item.stockQuantity,
        lowStockThreshold: item.lowStockThreshold,
        isOutOfStock: item.stockQuantity === 0,
      };
    });

  const counts = {
    overstayOrCheckoutDue: overstayOrCheckoutDue.length,
    overdueDebt: overdueDebt.length,
    lowStock: lowStock.length,
    recurringDue: recurringDue.length,
  };

  const totalBadge =
    counts.overstayOrCheckoutDue +
    counts.overdueDebt +
    counts.lowStock +
    counts.recurringDue;

  return {
    generatedAt: now.toISOString(),
    totalBadge,
    counts,
    items: {
      overstayOrCheckoutDue,
      overdueDebt,
      lowStock,
      recurringDue,
    },
  };
}
