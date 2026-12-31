export const USER_PLANS = ['free', 'pro'] as const;
export type UserPlan = (typeof USER_PLANS)[number];

export const USER_THEMES = ['default', 'dark', 'pro'] as const;
export type UserTheme = (typeof USER_THEMES)[number];

export interface PlanLimits {
  label: string;
  maxOwnedWorkspaces: number;
  canInviteMembers: boolean;
  canCustomizeTheme: boolean;
  allowedThemes: readonly UserTheme[];
}

export const PLAN_LIMITS: Record<UserPlan, PlanLimits> = {
  free: {
    label: 'Free',
    maxOwnedWorkspaces: 1,
    canInviteMembers: true,
    canCustomizeTheme: false,
    allowedThemes: ['default'],
  },
  pro: {
    label: 'Pro',
    maxOwnedWorkspaces: 50,
    canInviteMembers: true,
    canCustomizeTheme: true,
    allowedThemes: ['default', 'dark', 'pro'],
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
        theme?: UserTheme | null;
      }
    | null
    | undefined,
  now: Date = new Date(),
): UserTheme {
  const effectivePlan = resolveEffectivePlan(user, now);
  const allowed = PLAN_LIMITS[effectivePlan].allowedThemes;
  const requested = user?.theme ?? 'default';
  return allowed.includes(requested) ? requested : 'default';
}
