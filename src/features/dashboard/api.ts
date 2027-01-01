import { apiRequest } from '@/lib/api/client';

export interface DashboardSummary {
  period: { from: string; to: string };
  occupancy: {
    totalRooms: number;
    activeRooms: number;
    occupiedRooms: number;
    reservedRooms: number;
    availableRooms: number;
    cleaningRooms: number;
    maintenanceRooms: number;
    occupancyRate: number;
  };
  operationsToday: {
    todayCheckIns: number;
    todayCheckOuts: number;
    activeRentals: number;
  };
  recognizedRevenue: {
    roomRental: number;
    addons: number;
    fees: number;
    tips: number;
    discounts: number;
    netRevenue: number;
  };
  cashCollected: {
    total: number;
    byMethod: Record<string, number>;
  };
  expenses?: {
    total: number;
    byCategory: Record<string, number>;
  };
  cashFlow?: {
    cashIn: number;
    cashOut: number;
    netCashFlow: number;
    netOperatingProfit: number;
  };
  receivables: {
    totalOutstanding: number;
    totalCreditBalance: number;
    totalDepositHeld: number;
    overdueTenantsCount: number;
    topOutstandingTenants: Array<{
      tenantId: string;
      displayName: string;
      phone: string;
      outstandingBalance: number;
    }>;
  };
}

export function getDashboardSummaryApi(
  workspaceId: string,
  propertyId: string | null,
  range?: { from?: string; to?: string },
) {
  const qs = new URLSearchParams();
  if (propertyId) qs.set('propertyId', propertyId);
  if (range?.from) qs.set('from', range.from);
  if (range?.to) qs.set('to', range.to);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest<DashboardSummary>(
    `/workspaces/${workspaceId}/dashboard/summary${suffix}`,
  );
}
