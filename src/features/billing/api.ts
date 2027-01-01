import { apiRequest } from '@/lib/api/client';
import type { UserTheme } from '@/lib/theme';

export interface PlanLimitsDto {
  label: string;
  priceMonthlyIdr: number;
  billingScope: 'account';
  maxOwnedWorkspaces: number;
  maxPropertiesPerWorkspace: number | null;
  maxActiveRoomsPerWorkspace: number | null;
  maxMembersPerWorkspace: number | null;
  canInviteMembers: boolean;
  canCustomizeTheme: boolean;
  allowedThemes: UserTheme[];
  canUsePiiVault: boolean;
  canUploadProof: boolean;
  canUseExcelImportExport: boolean;
  canUseAdvancedReports: boolean;
  canUseStockTracking: boolean;
  canUseRecurringBilling: boolean;
  invoicePdfWatermark: boolean;
}

export interface WorkspaceBillingUsage {
  account: {
    plan: 'free' | 'pro';
    planExpiresAt: string | null;
    limits: PlanLimitsDto;
  };
  workspaceOwner: {
    ownerId: string;
    isCurrentUserOwner: boolean;
    plan: 'free' | 'pro';
    planExpiresAt: string | null;
    limits: PlanLimitsDto;
  };
  usage: {
    ownedWorkspaces: number;
    properties: number;
    activeRooms: number;
    members: number;
  };
  catalog: {
    free: PlanLimitsDto;
    pro: PlanLimitsDto;
  };
  salesWhatsappNumber: string;
}

export interface AdminAccountRow {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  plan: 'free' | 'pro';
  storedPlan: 'free' | 'pro';
  planExpiresAt: string | null;
  theme: UserTheme;
  ownedWorkspaces: number;
  totalProperties: number;
  totalActiveRooms: number;
  createdAt: string | null;
}

export function getWorkspaceBillingApi(workspaceId: string) {
  return apiRequest<WorkspaceBillingUsage>(
    `/workspaces/${workspaceId}/billing`,
  );
}

export function listAdminAccountsApi(search = '') {
  const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
  return apiRequest<{ accounts: AdminAccountRow[] }>(`/admin/accounts${qs}`);
}

export function updateAdminAccountPlanApi(
  userId: string,
  body: {
    plan: 'free' | 'pro';
    durationDays?: number;
    expiresAt?: string | null;
    note?: string;
  },
) {
  return apiRequest<{
    account: {
      id: string;
      name: string;
      email: string;
      plan: 'free' | 'pro';
      planExpiresAt: string | null;
      theme: UserTheme;
    };
  }>(`/admin/accounts/${userId}/plan`, {
    method: 'PATCH',
    body,
  });
}
