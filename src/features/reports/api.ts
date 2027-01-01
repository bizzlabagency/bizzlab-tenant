import { apiDownloadBlob, apiRequest } from '@/lib/api/client';
import { newIdempotencyKey } from '@/lib/format';

export type ExportDataset = 'cashflow' | 'rentals' | 'expenses' | 'receivables';
export type ExcelExportDataset = 'all' | ExportDataset;

export interface ExcelImportPreviewRow {
  rowNo: number;
  kind: 'RENTAL' | 'ADDON' | 'PAYMENT' | 'DISCOUNT' | 'REFUND';
  refCode: string;
  dateIso: string;
  tenantName: string;
  roomCode: string;
  rateName: string;
  description: string;
  amount: number;
  addonAmount?: number;
  paymentAmount?: number;
  warnings: string[];
  errors: string[];
}

export interface ExcelImportPreviewResult {
  detectedMode: 'TRANSACTIONS' | 'LEDGER';
  sheetName: string;
  totalRows: number;
  validCount: number;
  errorCount: number;
  warningCount: number;
  newTenants: string[];
  summary: {
    rentalCount: number;
    addonCount: number;
    paymentCount: number;
    totalRoomRental: number;
    totalAddons: number;
    totalPayments: number;
    estimatedNetBalance: number;
  };
  rows: ExcelImportPreviewRow[];
}

export interface ExcelImportCommitResult {
  detectedMode: 'TRANSACTIONS' | 'LEDGER';
  sheetName: string;
  createdTenants: number;
  createdRentals: number;
  createdAddons: number;
  createdPayments: number;
  createdAdjustments: number;
  skippedCount: number;
  skipped: Array<{ rowNo: number; refCode: string; reason: string }>;
}

export interface FinancialReportOverview {
  period: {
    from: string;
    to: string;
    granularity: 'DAY' | 'MONTH';
    days: number;
  };
  summary: {
    cashIn: number;
    cashInByMethod: Record<string, number>;
    totalExpenses: number;
    expensesByCategory: Record<string, number>;
    netCashFlow: number;
    recognizedRevenue: {
      roomRental: number;
      addons: number;
      fees: number;
      tips: number;
      discounts: number;
      netRevenue: number;
    };
    netOperatingProfit: number;
    profitMarginPct: number;
    periodOccupancyRate: number;
    totalRentals: number;
    totalActiveRooms: number;
  };
  timeline: Array<{
    bucket: string;
    cashIn: number;
    expenses: number;
    netCashFlow: number;
    revenue: number;
  }>;
  byProperty: Array<{
    propertyId: string;
    propertyName: string;
    propertyCode: string;
    activeRooms: number;
    rentalCount: number;
    occupancyRate: number;
    cashIn: number;
    expenses: number;
    netCashFlow: number;
    recognizedRevenue: number;
    netOperatingProfit: number;
  }>;
  byRatePlan: Array<{
    name: string;
    billingUnit: string;
    segmentCount: number;
    unitCountTotal: number;
    netRevenue: number;
  }>;
  topRooms: Array<{
    roomId: string;
    propertyId: string;
    propertyCode: string;
    roomCode: string;
    roomName: string;
    bookings: number;
    revenue: number;
    occupancyRate: number;
  }>;
  receivables: {
    totalOutstanding: number;
    totalCreditBalance: number;
    totalDepositHeld: number;
    overdueTenantsCount: number;
  };
}

export function getFinancialReportApi(
  workspaceId: string,
  params: { propertyId?: string | null; from: string; to: string },
) {
  const qs = new URLSearchParams({ from: params.from, to: params.to });
  if (params.propertyId) qs.set('propertyId', params.propertyId);
  return apiRequest<FinancialReportOverview>(
    `/workspaces/${workspaceId}/reports/overview?${qs.toString()}`,
  );
}

export function downloadReportCsvApi(
  workspaceId: string,
  params: {
    dataset: ExportDataset;
    propertyId?: string | null;
    from: string;
    to: string;
  },
) {
  const qs = new URLSearchParams({
    dataset: params.dataset,
    from: params.from,
    to: params.to,
  });
  if (params.propertyId) qs.set('propertyId', params.propertyId);
  return apiDownloadBlob(
    `/workspaces/${workspaceId}/reports/export?${qs.toString()}`,
  );
}

export function downloadReportExcelApi(
  workspaceId: string,
  params: {
    dataset: ExcelExportDataset;
    propertyId?: string | null;
    from: string;
    to: string;
  },
) {
  const qs = new URLSearchParams({
    dataset: params.dataset,
    from: params.from,
    to: params.to,
  });
  if (params.propertyId) qs.set('propertyId', params.propertyId);
  return apiDownloadBlob(
    `/workspaces/${workspaceId}/reports/export-excel?${qs.toString()}`,
  );
}

export function downloadImportTemplateApi(
  workspaceId: string,
  type: 'transactions' | 'ledger',
) {
  return apiDownloadBlob(
    `/workspaces/${workspaceId}/reports/import-template?type=${type}`,
  );
}

export function previewExcelImportApi(
  workspaceId: string,
  body: {
    propertyId: string;
    defaultRoomId?: string;
    defaultTenantId?: string;
    mode: 'AUTO' | 'TRANSACTIONS' | 'LEDGER';
    overpaymentHandling: 'TIP' | 'CREDIT_BALANCE';
    fileBase64: string;
    filename?: string;
  },
) {
  return apiRequest<ExcelImportPreviewResult>(
    `/workspaces/${workspaceId}/imports/excel/preview`,
    { method: 'POST', body },
  );
}

export function commitExcelImportApi(
  workspaceId: string,
  body: {
    propertyId: string;
    defaultRoomId?: string;
    defaultTenantId?: string;
    mode: 'AUTO' | 'TRANSACTIONS' | 'LEDGER';
    overpaymentHandling: 'TIP' | 'CREDIT_BALANCE';
    fileBase64: string;
    filename?: string;
  },
) {
  return apiRequest<ExcelImportCommitResult>(
    `/workspaces/${workspaceId}/imports/excel/commit`,
    {
      method: 'POST',
      body,
      idempotencyKey: newIdempotencyKey('imp'),
    },
  );
}
