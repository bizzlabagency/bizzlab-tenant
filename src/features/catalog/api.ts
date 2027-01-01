import { apiRequest } from '@/lib/api/client';

export type BillingUnit = 'HOURLY' | 'DAILY' | 'MONTHLY' | 'CUSTOM';
export type DailyRule = 'ROLLING_24H' | 'FIXED_CHECKOUT_TIME';
export type MonthlyRule = 'CALENDAR_MONTH' | 'FIXED_30_DAYS';
export type CatalogCategory =
  | 'FOOD_AND_BEVERAGE'
  | 'TOILETRIES'
  | 'LAUNDRY'
  | 'RENTAL_ITEM'
  | 'OTHER';

export interface RatePlanItem {
  id: string;
  propertyId: string;
  scope: 'PROPERTY' | 'ROOM_TYPE' | 'ROOM';
  targetId: string | null;
  name: string;
  description: string;
  billingUnit: BillingUnit;
  durationValue: number;
  basePrice: number;
  dailyRule: DailyRule;
  monthlyRule: MonthlyRule;
  lateFeePerHour: number;
  isActive: boolean;
}

export interface CatalogItem {
  id: string;
  propertyId: string;
  name: string;
  category: CatalogCategory;
  unitPrice: number;
  costPrice: number;
  unitLabel: string;
  description: string;
  trackStock: boolean;
  stockQuantity: number;
  lowStockThreshold: number;
  isLowStock: boolean;
  isActive: boolean;
}

export async function listRatePlansApi(
  workspaceId: string,
  propertyId: string,
  roomId?: string,
) {
  const qs = roomId ? `?roomId=${roomId}&activeOnly=true` : '';
  const res = await apiRequest<{ ratePlans: RatePlanItem[] }>(
    `/workspaces/${workspaceId}/properties/${propertyId}/rate-plans${qs}`,
  );
  return res.ratePlans;
}

export function createRatePlanApi(
  workspaceId: string,
  propertyId: string,
  body: {
    scope: 'PROPERTY' | 'ROOM_TYPE' | 'ROOM';
    targetId?: string | null;
    name: string;
    billingUnit: BillingUnit;
    durationValue: number;
    basePrice: number;
    dailyRule?: DailyRule;
    monthlyRule?: MonthlyRule;
    lateFeePerHour?: number;
  },
) {
  return apiRequest<{ ratePlan: RatePlanItem }>(
    `/workspaces/${workspaceId}/properties/${propertyId}/rate-plans`,
    { method: 'POST', body },
  );
}

export async function listCatalogItemsApi(
  workspaceId: string,
  propertyId: string,
) {
  const res = await apiRequest<{ catalogItems: CatalogItem[] }>(
    `/workspaces/${workspaceId}/properties/${propertyId}/catalog-items`,
  );
  return res.catalogItems;
}

export function createCatalogItemApi(
  workspaceId: string,
  propertyId: string,
  body: {
    name: string;
    category: CatalogCategory;
    unitPrice: number;
    costPrice?: number;
    unitLabel?: string;
    trackStock?: boolean;
    stockQuantity?: number;
    lowStockThreshold?: number;
  },
) {
  return apiRequest<{ catalogItem: CatalogItem }>(
    `/workspaces/${workspaceId}/properties/${propertyId}/catalog-items`,
    { method: 'POST', body },
  );
}
