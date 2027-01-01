export const USER_PLANS = ['free', 'pro'] as const;
export type UserPlan = (typeof USER_PLANS)[number];

export const USER_THEMES = [
  'default',
  'dark',
  'executive',
  'obsidian_gold',
  'aurora',
] as const;
export type UserTheme = (typeof USER_THEMES)[number];

export const PRO_PRICE_MONTHLY_IDR = 199_000;

export type ProFeatureKey =
  | 'pii_vault'
  | 'proof_upload'
  | 'excel_import_export'
  | 'advanced_reports'
  | 'stock_tracking'
  | 'recurring_billing'
  | 'team_members'
  | 'custom_theme';

export interface PlanLimits {
  label: string;
  priceMonthlyIdr: number;
  billingScope: 'account';
  maxOwnedWorkspaces: number;
  maxPropertiesPerWorkspace: number | null;
  maxActiveRoomsPerWorkspace: number | null;
  maxMembersPerWorkspace: number | null;
  canInviteMembers: boolean;
  canCustomizeTheme: boolean;
  allowedThemes: readonly UserTheme[];
  canUsePiiVault: boolean;
  canUploadProof: boolean;
  canUseExcelImportExport: boolean;
  canUseAdvancedReports: boolean;
  canUseStockTracking: boolean;
  canUseRecurringBilling: boolean;
  invoicePdfWatermark: boolean;
}

export const PLAN_LIMITS: Record<UserPlan, PlanLimits> = {
  free: {
    label: 'Free (Permanent)',
    priceMonthlyIdr: 0,
    billingScope: 'account',
    maxOwnedWorkspaces: 1,
    maxPropertiesPerWorkspace: 1,
    maxActiveRoomsPerWorkspace: 10,
    maxMembersPerWorkspace: 1,
    canInviteMembers: false,
    canCustomizeTheme: false,
    allowedThemes: ['default'],
    canUsePiiVault: false,
    canUploadProof: false,
    canUseExcelImportExport: false,
    canUseAdvancedReports: false,
    canUseStockTracking: false,
    canUseRecurringBilling: false,
    invoicePdfWatermark: true,
  },
  pro: {
    label: 'Pro Plan',
    priceMonthlyIdr: PRO_PRICE_MONTHLY_IDR,
    billingScope: 'account',
    maxOwnedWorkspaces: 50,
    maxPropertiesPerWorkspace: null,
    maxActiveRoomsPerWorkspace: null,
    maxMembersPerWorkspace: null,
    canInviteMembers: true,
    canCustomizeTheme: true,
    allowedThemes: ['default', 'dark', 'executive', 'obsidian_gold', 'aurora'],
    canUsePiiVault: true,
    canUploadProof: true,
    canUseExcelImportExport: true,
    canUseAdvancedReports: true,
    canUseStockTracking: true,
    canUseRecurringBilling: true,
    invoicePdfWatermark: false,
  },
};

export function resolveEffectivePlan(
  user: { plan?: UserPlan | null; planExpiresAt?: Date | null } | null | undefined,
  now: Date = new Date(),
): UserPlan {
  if (!user || user.plan !== 'pro') return 'free';
  if (user.planExpiresAt && user.planExpiresAt.getTime() <= now.getTime()) {
    return 'free';
  }
  return 'pro';
}

export function resolveEffectivePlanExpiresAt(
  user: { plan?: UserPlan | null; planExpiresAt?: Date | null } | null | undefined,
  now: Date = new Date(),
): Date | null {
  if (resolveEffectivePlan(user, now) !== 'pro') return null;
  return user?.planExpiresAt ?? null;
}

export function resolveEffectiveTheme(
  user:
    | {
        plan?: UserPlan | null;
        planExpiresAt?: Date | null;
        theme?: UserTheme | 'pro' | null;
      }
    | null
    | undefined,
  now: Date = new Date(),
): UserTheme {
  const effectivePlan = resolveEffectivePlan(user, now);
  const allowed = PLAN_LIMITS[effectivePlan].allowedThemes;
  const raw = user?.theme ?? 'default';
  const requested: UserTheme = raw === 'pro' ? 'executive' : raw;
  return allowed.includes(requested) ? requested : 'default';
}
