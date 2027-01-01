import { apiDownloadBlob, apiRequest } from '@/lib/api/client';
import { newIdempotencyKey } from '@/lib/format';

export type ExpenseCategory =
  | 'UTILITIES'
  | 'INTERNET'
  | 'RESTOCK_INVENTORY'
  | 'MAINTENANCE'
  | 'SALARY'
  | 'SUPPLIES'
  | 'TAX_LICENSE'
  | 'OTHER';

export type ExpenseMethod = 'CASH' | 'QRIS' | 'BANK_TRANSFER' | 'OTHER';

export interface ExpenseItem {
  id: string;
  propertyId: string;
  expenseCode: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  method: ExpenseMethod;
  expenseDate: string;
  vendor: string;
  notes: string;
  hasProof?: boolean;
  proofMime?: string | null;
  status: 'RECORDED' | 'VOIDED';
  voidedAt: string | null;
  voidReason: string;
  createdAt: string | null;
}

export interface ExpenseCashFlowSummary {
  period: { from: string; to: string };
  totalCashIn: number;
  totalExpenses: number;
  netCashFlow: number;
  recognizedRevenue: number;
  netOperatingProfit: number;
  expenseCount: number;
  byCategory: Record<string, number>;
  byMethod: Record<string, number>;
}

export interface StockMovementItem {
  id: string;
  propertyId: string;
  catalogItemId: string;
  movementType:
    | 'RESTOCK'
    | 'SALE_DEDUCTION'
    | 'REVERSAL_RESTORE'
    | 'ADJUSTMENT';
  quantityDelta: number;
  stockAfter: number;
  unitCostSnapshot: number;
  linkedLedgerEntryId: string | null;
  linkedExpenseId: string | null;
  notes: string;
  createdAt: string | null;
}

export interface DueRecurringRental {
  rentalId: string;
  transactionCode: string;
  propertyId: string;
  propertyName: string;
  roomId: string;
  roomCode: string;
  tenantId: string;
  tenantName: string;
  tenantPhone: string;
  currentCheckOutAt: string;
  nextCheckOutAt: string;
  ratePlanId: string | null;
  ratePlanName: string;
  estimatedAmount: number;
  isOverdue: boolean;
}

export interface WorkspaceNotifications {
  generatedAt: string;
  totalBadge: number;
  counts: {
    overstayOrCheckoutDue: number;
    overdueDebt: number;
    lowStock: number;
    recurringDue: number;
  };
  items: {
    overstayOrCheckoutDue: Array<{
      rentalId: string;
      transactionCode: string;
      propertyId: string;
      propertyName: string;
      roomId: string;
      roomCode: string;
      tenantId: string;
      tenantName: string;
      tenantPhone: string;
      checkOutAt: string;
      isOverstay: boolean;
      severity: 'CRITICAL' | 'WARNING';
    }>;
    overdueDebt: Array<{
      tenantId: string;
      displayName: string;
      phone: string;
      outstandingBalance: number;
      totalCharges: number;
      totalPayments: number;
      whatsappReminderText: string;
    }>;
    lowStock: Array<{
      catalogItemId: string;
      propertyId: string;
      propertyName: string;
      name: string;
      category: string;
      unitLabel: string;
      stockQuantity: number;
      lowStockThreshold: number;
      isOutOfStock: boolean;
    }>;
    recurringDue: DueRecurringRental[];
  };
}

export async function listExpensesApi(
  workspaceId: string,
  params: {
    propertyId?: string | null;
    category?: string;
    status?: string;
  } = {},
) {
  const qs = new URLSearchParams();
  if (params.propertyId) qs.set('propertyId', params.propertyId);
  if (params.category) qs.set('category', params.category);
  if (params.status) qs.set('status', params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiRequest<{ expenses: ExpenseItem[] }>(
    `/workspaces/${workspaceId}/expenses${suffix}`,
  );
  return res.expenses;
}

export function getExpenseSummaryApi(
  workspaceId: string,
  propertyId?: string | null,
) {
  const qs = propertyId ? `?propertyId=${propertyId}` : '';
  return apiRequest<ExpenseCashFlowSummary>(
    `/workspaces/${workspaceId}/expenses/summary${qs}`,
  );
}

export function createExpenseApi(
  workspaceId: string,
  body: {
    propertyId: string;
    category: ExpenseCategory;
    description: string;
    amount: number;
    method: ExpenseMethod;
    expenseDate?: string;
    vendor?: string;
    notes?: string;
    proofFileBase64?: string;
  },
) {
  return apiRequest<{ expense: ExpenseItem }>(
    `/workspaces/${workspaceId}/expenses`,
    {
      method: 'POST',
      body,
      idempotencyKey: newIdempotencyKey('exp'),
    },
  );
}

export function voidExpenseApi(
  workspaceId: string,
  expenseId: string,
  reason: string,
) {
  return apiRequest<{ expense: ExpenseItem }>(
    `/workspaces/${workspaceId}/expenses/${expenseId}/void`,
    {
      method: 'POST',
      body: { reason },
    },
  );
}

export function adjustCatalogStockApi(
  workspaceId: string,
  propertyId: string,
  catalogItemId: string,
  body: {
    movementType: 'RESTOCK' | 'ADJUSTMENT';
    quantityDelta: number;
    unitCost?: number;
    recordAsExpense?: boolean;
    expenseMethod?: ExpenseMethod;
    vendor?: string;
    notes?: string;
    proofFileBase64?: string;
  },
) {
  return apiRequest<{
    item: unknown;
    movement: StockMovementItem;
    expense: ExpenseItem | null;
  }>(
    `/workspaces/${workspaceId}/properties/${propertyId}/catalog-items/${catalogItemId}/stock`,
    {
      method: 'POST',
      body,
      idempotencyKey: newIdempotencyKey('stk'),
    },
  );
}

export async function listStockMovementsApi(
  workspaceId: string,
  propertyId: string,
  catalogItemId: string,
) {
  const res = await apiRequest<{ movements: StockMovementItem[] }>(
    `/workspaces/${workspaceId}/properties/${propertyId}/catalog-items/${catalogItemId}/stock-movements`,
  );
  return res.movements;
}

export function runRecurringBillingApi(
  workspaceId: string,
  body: { propertyId?: string; leadDays?: number; rentalIds?: string[] } = {},
) {
  return apiRequest<{
    processedCount: number;
    billedCount: number;
    skippedCount: number;
    billed: Array<{
      rentalId: string;
      transactionCode: string;
      tenantName: string;
      roomCode: string;
      chargedAmount: number;
    }>;
    skipped: Array<{
      rentalId: string;
      transactionCode: string;
      tenantName: string;
      reason: string;
    }>;
  }>(`/workspaces/${workspaceId}/rentals/recurring/run`, {
    method: 'POST',
    body,
  });
}

export function getNotificationsApi(
  workspaceId: string,
  propertyId?: string | null,
) {
  const qs = propertyId ? `?propertyId=${propertyId}` : '';
  return apiRequest<WorkspaceNotifications>(
    `/workspaces/${workspaceId}/notifications${qs}`,
  );
}

export function downloadExpenseProofApi(
  workspaceId: string,
  expenseId: string,
  download = false,
) {
  const qs = download ? '?download=1' : '';
  return apiDownloadBlob(
    `/workspaces/${workspaceId}/expenses/${expenseId}/proof${qs}`,
  );
}
