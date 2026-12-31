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
) {
  const qs = propertyId ? `?propertyId=${propertyId}` : '';
  return apiRequest<DashboardSummary>(
    `/workspaces/${workspaceId}/dashboard/summary${qs}`,
  );
}
