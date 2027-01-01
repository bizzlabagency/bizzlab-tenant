import { apiDownloadBlob, apiRequest } from '@/lib/api/client';
import { newIdempotencyKey } from '@/lib/format';

export interface TenantBalanceSummary {
  totalRoomRental: number;
  totalAddons: number;
  totalFees: number;
  totalDiscounts: number;
  totalCharges: number;
  totalPayments: number;
  totalRefunds: number;
  totalTips: number;
  outstandingBalance: number;
  creditBalance: number;
  depositHeld: number;
  accountStatus: 'SETTLED' | 'OUTSTANDING' | 'CREDIT_BALANCE';
}

export interface TenantItem {
  id: string;
  workspaceId: string;
  displayName: string;
  phone: string;
  email: string;
  notes: string;
  tags: string[];
  status: 'ACTIVE' | 'ARCHIVED';
  hasPrivateProfile: boolean;
  balanceSummary: TenantBalanceSummary;
}

export interface LedgerLineItem {
  catalogItemId: string | null;
  nameSnapshot: string;
  qty: number;
  unitPriceSnapshot: number;
  subtotal: number;
}

export interface LedgerEntryItem {
  id: string;
  propertyId: string;
  tenantId: string;
  sequenceNo: number;
  entryDate: string;
  entryType: string;
  direction: 'DEBIT' | 'CREDIT';
  category: string;
  description: string;
  amount: number;
  runningBalanceAfter: number;
  rentalTransactionId: string | null;
  paymentId: string | null;
  reversedEntryId: string | null;
  lineItems: LedgerLineItem[];
  notes: string;
}

export interface OpenChargeItem {
  ledgerEntryId: string;
  propertyId: string;
  rentalTransactionId: string | null;
  sequenceNo: number;
  chargeDate: string;
  category: string;
  description: string;
  originalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  status: 'UNPAID' | 'PARTIAL';
}

export interface PaymentItem {
  id: string;
  propertyId: string;
  tenantId: string;
  receiptCode: string;
  amount: number;
  method: string;
  externalRef: string;
  paidAt: string;
  allocationMode: 'AUTO_FIFO' | 'MANUAL';
  overpaymentHandling: 'NONE' | 'TIP' | 'CREDIT_BALANCE';
  overpaymentAmount: number;
  ledgerEntryId: string;
  hasProof?: boolean;
  proofMime?: string | null;
  notes: string;
}

export interface DepositItem {
  id: string;
  depositCode: string;
  eventType: 'COLLECTED' | 'REFUNDED' | 'APPLIED_TO_LEDGER' | 'FORFEITED';
  amount: number;
  method: string;
  eventDate: string;
  notes: string;
}

export interface PrivateProfileItem {
  tenantId: string;
  fullLegalName: string;
  idType: 'KTP' | 'SIM' | 'PASSPORT' | 'OTHER';
  idNumber: string;
  idNumberMasked: string;
  address: string;
  dateOfBirth: string | null;
  emergencyContactName: string;
  emergencyContactPhone: string;
  hasIdDocument: boolean;
  idDocumentMime: string | null;
  submittedVia: 'STAFF_ADMIN' | 'SELF_REGISTRATION';
  submittedAt: string;
}

export interface AuditLogItem {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  changes: Record<string, { before: unknown; after: unknown }>;
  metadata: Record<string, unknown>;
  createdAt: string;
}

// --- Tenants ---
export async function listTenantsApi(
  workspaceId: string,
  params: { search?: string; accountStatus?: string } = {},
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.accountStatus) qs.set('accountStatus', params.accountStatus);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiRequest<{ tenants: TenantItem[] }>(
    `/workspaces/${workspaceId}/tenants${suffix}`,
  );
  return res.tenants;
}

export function createTenantApi(
  workspaceId: string,
  body: { displayName: string; phone?: string; email?: string; notes?: string },
) {
  return apiRequest<{ tenant: TenantItem }>(
    `/workspaces/${workspaceId}/tenants`,
    { method: 'POST', body },
  );
}

// --- Ledger, Add-ons, Payments, Deposits ---
export function getTenantLedgerApi(workspaceId: string, tenantId: string) {
  return apiRequest<{
    tenant: TenantItem;
    entries: LedgerEntryItem[];
    openCharges: OpenChargeItem[];
  }>(`/workspaces/${workspaceId}/tenants/${tenantId}/ledger`);
}

export function getTenantStatementApi(workspaceId: string, tenantId: string) {
  return apiRequest<{
    tenant: TenantItem;
    entries: LedgerEntryItem[];
    openCharges: OpenChargeItem[];
    generatedAt: string;
    whatsappSummary: string;
  }>(`/workspaces/${workspaceId}/tenants/${tenantId}/statement`);
}

export function postAddonChargeApi(
  workspaceId: string,
  tenantId: string,
  body: {
    propertyId: string;
    description?: string;
    notes?: string;
    lineItems: Array<{
      catalogItemId?: string;
      customName?: string;
      unitPrice?: number;
      qty: number;
    }>;
  },
) {
  return apiRequest<{ entry: LedgerEntryItem; tenant: TenantItem }>(
    `/workspaces/${workspaceId}/tenants/${tenantId}/charges/addon`,
    { method: 'POST', body, idempotencyKey: newIdempotencyKey('addon') },
  );
}

export function recordPaymentApi(
  workspaceId: string,
  tenantId: string,
  body: {
    propertyId: string;
    amount: number;
    method: 'CASH' | 'QRIS' | 'BANK_TRANSFER' | 'OTHER';
    externalRef?: string;
    allocationMode: 'AUTO_FIFO' | 'MANUAL';
    manualAllocations?: Array<{ targetLedgerEntryId: string; amount: number }>;
    overpaymentHandling?: 'TIP' | 'CREDIT_BALANCE';
    notes?: string;
    proofFileBase64?: string;
  },
) {
  return apiRequest<{ payment: PaymentItem; tenant: TenantItem }>(
    `/workspaces/${workspaceId}/tenants/${tenantId}/payments`,
    { method: 'POST', body, idempotencyKey: newIdempotencyKey('pay') },
  );
}

export function reverseLedgerEntryApi(
  workspaceId: string,
  tenantId: string,
  entryId: string,
  reason: string,
) {
  return apiRequest<{ tenant: TenantItem }>(
    `/workspaces/${workspaceId}/tenants/${tenantId}/ledger/${entryId}/reverse`,
    { method: 'POST', body: { reason } },
  );
}

export function listTenantDepositsApi(workspaceId: string, tenantId: string) {
  return apiRequest<{ deposits: DepositItem[] }>(
    `/workspaces/${workspaceId}/tenants/${tenantId}/deposits`,
  );
}

export function depositActionApi(
  workspaceId: string,
  tenantId: string,
  action: 'collect' | 'refund' | 'apply' | 'forfeit',
  body: {
    propertyId: string;
    amount: number;
    method?: 'CASH' | 'QRIS' | 'BANK_TRANSFER' | 'OTHER';
    notes?: string;
  },
) {
  return apiRequest<{ deposit: DepositItem; tenant: TenantItem }>(
    `/workspaces/${workspaceId}/tenants/${tenantId}/deposits/${action}`,
    { method: 'POST', body, idempotencyKey: newIdempotencyKey(`dep-${action}`) },
  );
}

// --- Payments & Receipt ---
export async function listWorkspacePaymentsApi(
  workspaceId: string,
  propertyId: string | null,
) {
  const qs = propertyId ? `?propertyId=${propertyId}` : '';
  const res = await apiRequest<{ payments: PaymentItem[] }>(
    `/workspaces/${workspaceId}/payments${qs}`,
  );
  return res.payments;
}

export function getPaymentReceiptApi(workspaceId: string, paymentId: string) {
  return apiRequest<{
    payment: PaymentItem;
    tenant: TenantItem | null;
    property: { id: string; name: string; code: string; address: string; phone: string } | null;
    allocations: Array<{
      direction: string;
      amount: number;
      description: string;
      category: string;
      entryDate: string | null;
    }>;
  }>(`/workspaces/${workspaceId}/payments/${paymentId}/receipt`);
}

// --- PII Vault & Registration Link ---
export function getRegistrationLinkStatusApi(
  workspaceId: string,
  tenantId: string,
) {
  return apiRequest<{
    hasPrivateProfile: boolean;
    hasActiveLink: boolean;
    expiresAt: string | null;
  }>(`/workspaces/${workspaceId}/tenants/${tenantId}/registration-link`);
}

export function createRegistrationLinkApi(
  workspaceId: string,
  tenantId: string,
  propertyId: string,
) {
  return apiRequest<{ link: string; expiresAt: string }>(
    `/workspaces/${workspaceId}/tenants/${tenantId}/registration-link`,
    { method: 'POST', body: { propertyId, ttlHours: 24 } },
  );
}

export function revokeRegistrationLinkApi(
  workspaceId: string,
  tenantId: string,
) {
  return apiRequest<void>(
    `/workspaces/${workspaceId}/tenants/${tenantId}/registration-link`,
    { method: 'DELETE' },
  );
}

export function getPrivateProfileApi(workspaceId: string, tenantId: string) {
  return apiRequest<{ privateProfile: PrivateProfileItem | null }>(
    `/workspaces/${workspaceId}/tenants/${tenantId}/private-profile`,
  );
}

export function downloadIdDocumentApi(workspaceId: string, tenantId: string) {
  return apiDownloadBlob(
    `/workspaces/${workspaceId}/tenants/${tenantId}/private-profile/id-document`,
  );
}

// --- Public Self-Registration (#token= via X-Registration-Token) ---
export function verifyPublicRegistrationApi(token: string) {
  return apiRequest<{
    valid: boolean;
    propertyName: string;
    tenantDisplayName: string;
    expiresAt: string;
  }>('/public/tenant-registration/verify', {
    method: 'GET',
    headers: { 'X-Registration-Token': token },
    skipAuthRefresh: true,
  });
}

export function submitPublicRegistrationApi(
  token: string,
  body: {
    fullLegalName: string;
    idType: 'KTP' | 'SIM' | 'PASSPORT' | 'OTHER';
    idNumber: string;
    address?: string;
    dateOfBirth?: string | null;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    idDocumentBase64?: string;
  },
) {
  return apiRequest<{ submitted: boolean }>(
    '/public/tenant-registration/submit',
    {
      method: 'POST',
      body,
      headers: { 'X-Registration-Token': token },
      skipAuthRefresh: true,
    },
  );
}

// --- Audit Logs ---
export async function listAuditLogsApi(workspaceId: string, limit = 100) {
  const res = await apiRequest<{ auditLogs: AuditLogItem[] }>(
    `/workspaces/${workspaceId}/audit-logs?limit=${limit}`,
  );
  return res.auditLogs;
}

// --- Excel, Invoice PDF & Proof Downloads ---
export function downloadTenantExcelApi(workspaceId: string, tenantId: string) {
  return apiDownloadBlob(
    `/workspaces/${workspaceId}/tenants/${tenantId}/export-excel`,
  );
}

export function downloadTenantStatementPdfApi(
  workspaceId: string,
  tenantId: string,
) {
  return apiDownloadBlob(
    `/workspaces/${workspaceId}/tenants/${tenantId}/statement.pdf`,
  );
}

export function downloadRentalInvoicePdfApi(
  workspaceId: string,
  rentalId: string,
) {
  return apiDownloadBlob(
    `/workspaces/${workspaceId}/rentals/${rentalId}/invoice.pdf`,
  );
}

export function downloadPaymentReceiptPdfApi(
  workspaceId: string,
  paymentId: string,
) {
  return apiDownloadBlob(
    `/workspaces/${workspaceId}/payments/${paymentId}/receipt.pdf`,
  );
}

export function downloadPaymentProofApi(
  workspaceId: string,
  paymentId: string,
  download = false,
) {
  const qs = download ? '?download=1' : '';
  return apiDownloadBlob(
    `/workspaces/${workspaceId}/payments/${paymentId}/proof${qs}`,
  );
}
