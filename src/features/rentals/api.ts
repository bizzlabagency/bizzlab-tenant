import { apiRequest } from '@/lib/api/client';
import { newIdempotencyKey } from '@/lib/format';

export type BookingStatus =
  | 'RESERVED'
  | 'CHECKED_IN'
  | 'CHECKED_OUT'
  | 'CANCELLED'
  | 'NO_SHOW';

export interface RentalSegmentItem {
  segmentId: string;
  segmentType: 'INITIAL' | 'EXTENSION';
  startAt: string;
  endAt: string;
  ratePlanId: string | null;
  ratePlanNameSnapshot: string;
  billingUnitSnapshot: string;
  unitCount: number;
  unitPriceSnapshot: number;
  subtotal: number;
  discountAmount: number;
  netAmount: number;
}

export interface RentalItem {
  id: string;
  propertyId: string;
  roomId: string;
  tenantId: string;
  transactionCode: string;
  bookingDate: string;
  checkInAt: string;
  checkOutAt: string;
  actualCheckInAt: string | null;
  actualCheckOutAt: string | null;
  bookingStatus: BookingStatus;
  autoRenew?: boolean;
  segments: RentalSegmentItem[];
  billingSummary: {
    rentalSubtotal: number;
    additionalFeesTotal: number;
    discountTotal: number;
    totalBilled: number;
    totalPaid: number;
    paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID' | 'OVERPAID';
  };
  notes: string;
}

export interface RentalQuoteResult {
  available: boolean;
  roomOperationalStatus: string;
  conflicts: Array<{
    id: string;
    transactionCode: string;
    checkInAt: string;
    checkOutAt: string;
  }>;
  pricing: {
    ratePlanNameSnapshot: string;
    billingUnitSnapshot: string;
    unitCount: number;
    unitPriceSnapshot: number;
    subtotal: number;
    discountAmount: number;
    netAmount: number;
    durationHours: number;
  };
}

export async function listRentalsApi(
  workspaceId: string,
  params: {
    propertyId?: string | null;
    tenantId?: string;
    bookingStatus?: string;
    from?: string;
    to?: string;
  } = {},
) {
  const qs = new URLSearchParams();
  if (params.propertyId) qs.set('propertyId', params.propertyId);
  if (params.tenantId) qs.set('tenantId', params.tenantId);
  if (params.bookingStatus) qs.set('bookingStatus', params.bookingStatus);
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiRequest<{ rentals: RentalItem[] }>(
    `/workspaces/${workspaceId}/rentals${suffix}`,
  );
  return res.rentals;
}

export function quoteRentalApi(
  workspaceId: string,
  body: {
    propertyId: string;
    roomId: string;
    ratePlanId?: string | null;
    checkInAt: string;
    checkOutAt: string;
    excludeRentalId?: string;
    manualUnitPrice?: number;
    discountAmount?: number;
  },
) {
  return apiRequest<RentalQuoteResult>(
    `/workspaces/${workspaceId}/rentals/quote`,
    { method: 'POST', body },
  );
}

export function createRentalApi(
  workspaceId: string,
  body: {
    propertyId: string;
    roomId: string;
    tenantId: string;
    ratePlanId?: string | null;
    checkInAt: string;
    checkOutAt: string;
    checkInImmediately: boolean;
    autoRenew?: boolean;
    discountAmount?: number;
    notes?: string;
    initialPayment?: {
      amount: number;
      method: 'CASH' | 'QRIS' | 'BANK_TRANSFER' | 'OTHER';
      overpaymentHandling?: 'TIP' | 'CREDIT_BALANCE';
    };
  },
) {
  return apiRequest<{ rental: RentalItem }>(
    `/workspaces/${workspaceId}/rentals`,
    {
      method: 'POST',
      body,
      idempotencyKey: newIdempotencyKey('rent'),
    },
  );
}

export function checkInRentalApi(workspaceId: string, rentalId: string) {
  return apiRequest<{ rental: RentalItem }>(
    `/workspaces/${workspaceId}/rentals/${rentalId}/check-in`,
    { method: 'POST', body: {} },
  );
}

export function extendRentalApi(
  workspaceId: string,
  rentalId: string,
  body: {
    newCheckOutAt: string;
    ratePlanId?: string | null;
    notes?: string;
  },
) {
  return apiRequest<{ rental: RentalItem }>(
    `/workspaces/${workspaceId}/rentals/${rentalId}/extend`,
    {
      method: 'POST',
      body,
      idempotencyKey: newIdempotencyKey('ext'),
    },
  );
}

export function addLateFeeApi(
  workspaceId: string,
  rentalId: string,
  body: { amount: number; description?: string },
) {
  return apiRequest<{ rental: RentalItem }>(
    `/workspaces/${workspaceId}/rentals/${rentalId}/late-fee`,
    {
      method: 'POST',
      body,
      idempotencyKey: newIdempotencyKey('late'),
    },
  );
}

export function checkOutRentalApi(
  workspaceId: string,
  rentalId: string,
  body: { nextRoomStatus: 'CLEANING' | 'AVAILABLE' },
) {
  return apiRequest<{ rental: RentalItem; checkedOutWithDebt: boolean }>(
    `/workspaces/${workspaceId}/rentals/${rentalId}/check-out`,
    { method: 'POST', body },
  );
}

export function cancelRentalApi(
  workspaceId: string,
  rentalId: string,
  body: { reason: string; cancellationFee?: number },
) {
  return apiRequest<{ rental: RentalItem }>(
    `/workspaces/${workspaceId}/rentals/${rentalId}/cancel`,
    { method: 'POST', body },
  );
}
