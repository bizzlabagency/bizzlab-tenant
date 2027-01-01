import mongoose, { type ClientSession } from 'mongoose';

import {
  PLAN_LIMITS,
  resolveEffectivePlan,
  resolveEffectivePlanExpiresAt,
  type PlanLimits,
  type ProFeatureKey,
  type UserPlan,
} from '../config/plans.js';
import { Membership } from '../models/membership.js';
import { Property } from '../models/property.js';
import { Room } from '../models/room.js';
import { User } from '../models/user.js';
import { getWorkspaceOwnerId, Workspace } from '../models/workspace.js';
import { AppError } from '../utils/app-error.js';

export interface EffectivePlanInfo {
  ownerId: string;
  plan: UserPlan;
  planExpiresAt: Date | null;
  limits: PlanLimits;
}

export function planLimitError(
  feature: string,
  message: string,
  extra: Record<string, unknown> = {},
): AppError {
  return new AppError(403, 'PLAN_LIMIT_REACHED', message, {
    feature,
    requiredPlan: 'pro',
    ...extra,
  });
}

/**
 * Mengambil paket efektif (per-akun) milik Owner sebuah workspace.
 * Staf/Admin/Viewer yang bekerja di dalam workspace milik akun Pro otomatis menikmati fitur Pro workspace tersebut.
 */
export async function getWorkspaceEffectivePlan(
  workspaceId: string,
  session?: ClientSession,
): Promise<EffectivePlanInfo> {
  const wsQ = Workspace.findById(workspaceId).select('ownerId createdBy');
  if (session) wsQ.session(session);
  const ws = await wsQ.lean();
  if (!ws) {
    throw new AppError(404, 'NOT_FOUND', 'Workspace tidak ditemukan');
  }

  const ownerId = getWorkspaceOwnerId(ws);
  const userQ = User.findById(ownerId).select('plan planExpiresAt');
  if (session) userQ.session(session);
  const owner = await userQ.lean();

  const plan = resolveEffectivePlan(owner);
  const planExpiresAt = resolveEffectivePlanExpiresAt(owner);

  return {
    ownerId: ownerId.toString(),
    plan,
    planExpiresAt,
    limits: PLAN_LIMITS[plan],
  };
}

/**
 * Mengunci dokumen User (planLockVersion++) di dalam transaksi ACID agar kuota tidak bisa ditembus via request paralel.
 */
export async function lockAccountPlanInSession(
  ownerId: string | mongoose.Types.ObjectId,
  session: ClientSession,
): Promise<EffectivePlanInfo> {
  const owner = await User.findByIdAndUpdate(
    ownerId,
    { $inc: { planLockVersion: 1 } },
    { session, returnDocument: 'after' },
  ).select('plan planExpiresAt');

  if (!owner) {
    throw new AppError(404, 'NOT_FOUND', 'Akun pemilik tidak ditemukan');
  }

  const plan = resolveEffectivePlan(owner);
  const planExpiresAt = resolveEffectivePlanExpiresAt(owner);

  return {
    ownerId: owner._id.toString(),
    plan,
    planExpiresAt,
    limits: PLAN_LIMITS[plan],
  };
}

export async function assertCanCreateWorkspaceInSession(
  userId: mongoose.Types.ObjectId,
  session: ClientSession,
): Promise<EffectivePlanInfo> {
  const info = await lockAccountPlanInSession(userId, session);
  const ownedCount = await Workspace.countDocuments({
    $or: [{ ownerId: userId }, { ownerId: null, createdBy: userId }],
  }).session(session);

  if (ownedCount >= info.limits.maxOwnedWorkspaces) {
    throw planLimitError(
      'max_workspaces',
      `Paket ${info.limits.label} dibatasi maksimal ${info.limits.maxOwnedWorkspaces} workspace per akun. Upgrade ke Pro Plan (Rp 199.000/bulan) untuk membuat lebih banyak workspace.`,
      { current: ownedCount, limit: info.limits.maxOwnedWorkspaces },
    );
  }
  return info;
}

export async function assertCanCreatePropertyInSession(
  workspaceId: string,
  session: ClientSession,
): Promise<EffectivePlanInfo> {
  const ws = await Workspace.findById(workspaceId)
    .select('ownerId createdBy')
    .session(session)
    .lean();
  if (!ws) throw new AppError(404, 'NOT_FOUND', 'Workspace tidak ditemukan');

  const info = await lockAccountPlanInSession(getWorkspaceOwnerId(ws), session);
  if (info.limits.maxPropertiesPerWorkspace !== null) {
    const propCount = await Property.countDocuments({ workspaceId }).session(session);
    if (propCount >= info.limits.maxPropertiesPerWorkspace) {
      throw planLimitError(
        'max_properties',
        `Paket ${info.limits.label} dibatasi maksimal ${info.limits.maxPropertiesPerWorkspace} properti. Upgrade ke Pro Plan untuk mengelola properti tanpa batas.`,
        { current: propCount, limit: info.limits.maxPropertiesPerWorkspace },
      );
    }
  }
  return info;
}

export async function assertCanCreateRoomInSession(
  workspaceId: string,
  session: ClientSession,
): Promise<EffectivePlanInfo> {
  const ws = await Workspace.findById(workspaceId)
    .select('ownerId createdBy')
    .session(session)
    .lean();
  if (!ws) throw new AppError(404, 'NOT_FOUND', 'Workspace tidak ditemukan');

  const info = await lockAccountPlanInSession(getWorkspaceOwnerId(ws), session);
  if (info.limits.maxActiveRoomsPerWorkspace !== null) {
    const activeRooms = await Room.countDocuments({
      workspaceId,
      operationalStatus: mongoose.trusted({ $ne: 'INACTIVE' }),
    }).session(session);

    if (activeRooms >= info.limits.maxActiveRoomsPerWorkspace) {
      throw planLimitError(
        'max_rooms',
        `Paket ${info.limits.label} dibatasi maksimal ${info.limits.maxActiveRoomsPerWorkspace} kamar aktif. Upgrade ke Pro Plan untuk kamar tanpa batas.`,
        { current: activeRooms, limit: info.limits.maxActiveRoomsPerWorkspace },
      );
    }
  }
  return info;
}

const FEATURE_META: Record<
  ProFeatureKey,
  { flag: keyof PlanLimits; label: string }
> = {
  pii_vault: {
    flag: 'canUsePiiVault',
    label: 'PII Vault (Data Pribadi Terenkripsi & Link Daftar Pribadi)',
  },
  proof_upload: {
    flag: 'canUploadProof',
    label: 'Upload Bukti Transfer & Nota Terenkripsi',
  },
  excel_import_export: {
    flag: 'canUseExcelImportExport',
    label: 'Import & Export Excel (.xlsx)',
  },
  advanced_reports: {
    flag: 'canUseAdvancedReports',
    label: 'Laporan Keuangan P&L & Analitik Okupansi',
  },
  stock_tracking: {
    flag: 'canUseStockTracking',
    label: 'Manajemen Stok Katalog & Restock-to-Expense',
  },
  recurring_billing: {
    flag: 'canUseRecurringBilling',
    label: 'Tagihan Bulanan Otomatis (Recurring Auto-Renew)',
  },
  team_members: {
    flag: 'canInviteMembers',
    label: 'Undang Anggota Tim & Multi-Role RBAC',
  },
  custom_theme: {
    flag: 'canCustomizeTheme',
    label: 'Tema Dark Mode & Pro Studio',
  },
};

export async function assertWorkspaceFeature(
  workspaceId: string,
  feature: ProFeatureKey,
  session?: ClientSession,
): Promise<EffectivePlanInfo> {
  const info = await getWorkspaceEffectivePlan(workspaceId, session);
  const meta = FEATURE_META[feature];
  if (!info.limits[meta.flag]) {
    throw planLimitError(
      feature,
      `Fitur ${meta.label} hanya tersedia di Pro Plan (Rp 199.000/bulan/akun).`,
    );
  }
  return info;
}

export async function getWorkspaceBillingUsage(
  workspaceId: string,
  currentUserId: string,
) {
  const wsInfo = await getWorkspaceEffectivePlan(workspaceId);
  const userDoc = await User.findById(currentUserId)
    .select('plan planExpiresAt theme')
    .lean();
  const accountPlan = resolveEffectivePlan(userDoc);
  const accountPlanExpiresAt = resolveEffectivePlanExpiresAt(userDoc);

  const [ownedWorkspaces, propertyCount, activeRoomCount, memberCount] =
    await Promise.all([
      Workspace.countDocuments({
        $or: [
          { ownerId: new mongoose.Types.ObjectId(wsInfo.ownerId) },
          {
            ownerId: null,
            createdBy: new mongoose.Types.ObjectId(wsInfo.ownerId),
          },
        ],
      }),
      Property.countDocuments({ workspaceId }),
      Room.countDocuments({
        workspaceId,
        operationalStatus: mongoose.trusted({ $ne: 'INACTIVE' }),
      }),
      Membership.countDocuments({ workspaceId }),
    ]);

  return {
    account: {
      plan: accountPlan,
      planExpiresAt: accountPlanExpiresAt,
      limits: PLAN_LIMITS[accountPlan],
    },
    workspaceOwner: {
      ownerId: wsInfo.ownerId,
      isCurrentUserOwner: wsInfo.ownerId === currentUserId,
      plan: wsInfo.plan,
      planExpiresAt: wsInfo.planExpiresAt,
      limits: wsInfo.limits,
    },
    usage: {
      ownedWorkspaces,
      properties: propertyCount,
      activeRooms: activeRoomCount,
      members: memberCount,
    },
    catalog: {
      free: PLAN_LIMITS.free,
      pro: PLAN_LIMITS.pro,
    },
  };
}
