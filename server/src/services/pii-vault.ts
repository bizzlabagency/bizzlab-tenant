import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';

import { decodeEncryptionKey, type AppEnv } from '../config/env.js';
import type { WorkspaceContext } from '../middleware/workspace.js';
import { Property } from '../models/property.js';
import { Tenant } from '../models/tenant.js';
import {
  TenantPrivateProfile,
  type PiiSubmissionSource,
  type TenantPrivateProfileDocument,
} from '../models/tenant-private-profile.js';
import { TenantRegistrationToken } from '../models/tenant-registration-token.js';
import type {
  CreateRegistrationLinkBody,
  PrivateProfileBody,
} from '../schemas/pii.js';
import {
  LocalPrivateStorageAdapter,
  type PrivateStorageAdapter,
} from '../storage/storage-adapter.js';
import { AppError } from '../utils/app-error.js';
import {
  decodeAndValidateIdDocument,
  decryptBuffer,
  decryptField,
  encryptBuffer,
  encryptField,
  maskIdNumber,
} from '../utils/pii-crypto.js';
import { recordAudit } from './audit.js';
import { assertPropertyInWorkspace } from './ledger-engine.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');
const invalidToken = () =>
  new AppError(
    410,
    'REGISTRATION_TOKEN_INVALID',
    'Tautan pendaftaran data pribadi tidak valid, sudah digunakan, atau telah kedaluwarsa',
  );

function hashRegToken(secret: string, token: string): string {
  return createHmac('sha256', secret).update(`tenant-reg:${token}`).digest('hex');
}

function getKey(env: Pick<AppEnv, 'PII_ENCRYPTION_KEY'>): Buffer {
  const key = decodeEncryptionKey(env.PII_ENCRYPTION_KEY);
  if (!key) {
    throw new Error('PII_ENCRYPTION_KEY tidak valid');
  }
  return key;
}

function fieldAad(workspaceId: string, tenantId: string, field: string): string {
  return `${workspaceId}:${tenantId}:${field}`;
}

export function createPiiVaultService(
  env: Pick<
    AppEnv,
    'SESSION_SECRET' | 'PII_ENCRYPTION_KEY' | 'APP_PUBLIC_URL' | 'PRIVATE_STORAGE_DIR'
  >,
  storage: PrivateStorageAdapter = new LocalPrivateStorageAdapter(
    env.PRIVATE_STORAGE_DIR,
  ),
) {
  const encryptionKey = getKey(env);

  async function saveEncryptedProfileInSession(input: {
    workspaceId: string;
    tenantId: string;
    body: PrivateProfileBody;
    submittedVia: PiiSubmissionSource;
    session: mongoose.ClientSession;
  }): Promise<{
    profile: TenantPrivateProfileDocument;
    previousFileKeyToCleanup: string | null;
    writtenFileKey: string | null;
  }> {
    const { workspaceId, tenantId, body, submittedVia, session } = input;
    const existing = await TenantPrivateProfile.findOne({
      workspaceId,
      tenantId,
    }).session(session);

    let idDocumentFileKey = existing?.idDocumentFileKey ?? null;
    let idDocumentMime = existing?.idDocumentMime ?? null;
    let previousFileKeyToCleanup: string | null = null;
    let writtenFileKey: string | null = null;

    if (body.idDocumentBase64) {
      const validated = decodeAndValidateIdDocument(body.idDocumentBase64);
      const newKey = `${randomUUID()}.enc`;
      const encryptedFile = encryptBuffer(
        encryptionKey,
        validated.buffer,
        fieldAad(workspaceId, tenantId, 'id_document'),
      );
      await storage.put(newKey, encryptedFile);
      writtenFileKey = newKey;
      if (existing?.idDocumentFileKey) {
        previousFileKeyToCleanup = existing.idDocumentFileKey;
      }
      idDocumentFileKey = newKey;
      idDocumentMime = validated.mimeType;
    }

    const encryptedPayload = {
      workspaceId,
      tenantId,
      fullLegalNameEnc: encryptField(
        encryptionKey,
        body.fullLegalName,
        fieldAad(workspaceId, tenantId, 'fullLegalName'),
      ),
      idType: body.idType,
      idNumberEnc: encryptField(
        encryptionKey,
        body.idNumber,
        fieldAad(workspaceId, tenantId, 'idNumber'),
      ),
      idNumberMasked: maskIdNumber(body.idNumber),
      addressEnc: body.address
        ? encryptField(
            encryptionKey,
            body.address,
            fieldAad(workspaceId, tenantId, 'address'),
          )
        : '',
      dateOfBirth: body.dateOfBirth ?? null,
      emergencyContactNameEnc: body.emergencyContactName
        ? encryptField(
            encryptionKey,
            body.emergencyContactName,
            fieldAad(workspaceId, tenantId, 'emergencyContactName'),
          )
        : '',
      emergencyContactPhoneEnc: body.emergencyContactPhone
        ? encryptField(
            encryptionKey,
            body.emergencyContactPhone,
            fieldAad(workspaceId, tenantId, 'emergencyContactPhone'),
          )
        : '',
      idDocumentFileKey,
      idDocumentMime,
      submittedVia,
      submittedAt: new Date(),
    };

    const profile = await TenantPrivateProfile.findOneAndUpdate(
      { workspaceId, tenantId },
      { $set: encryptedPayload },
      { upsert: true, returnDocument: 'after', session },
    );

    await Tenant.updateOne(
      { _id: tenantId, workspaceId },
      { $set: { hasPrivateProfile: true } },
      { session },
    );

    return { profile, previousFileKeyToCleanup, writtenFileKey };
  }

  return {
    /**
     * Membuat link single-use "Daftar Pribadi" (/daftar-pribadi#token=...).
     * Token mentah hanya dikembalikan sekali; DB hanya menyimpan HMAC-SHA256 hash.
     */
    async createRegistrationLink(input: {
      workspace: WorkspaceContext;
      tenantId: string;
      actorId: string;
      body: CreateRegistrationLinkBody;
    }) {
      const { workspace, tenantId, actorId, body } = input;
      if (!OBJECT_ID_RE.test(tenantId)) throw notFound();

      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + body.ttlHours * 3_600_000);
      const tokenId = new mongoose.Types.ObjectId();

      await mongoose.connection.transaction(async (session) => {
        const propertyId = await assertPropertyInWorkspace(
          workspace,
          body.propertyId,
          session,
        );

        const tenantExists = await Tenant.exists({
          _id: tenantId,
          workspaceId: workspace.id,
        }).session(session);
        if (!tenantExists) throw notFound();

        // Cabut link aktif sebelumnya agar hanya 1 link aktif per tenant
        await TenantRegistrationToken.updateMany(
          {
            workspaceId: workspace.id,
            tenantId,
            usedAt: null,
            revokedAt: null,
          },
          { $set: { revokedAt: new Date() } },
          { session },
        );

        await TenantRegistrationToken.create(
          [
            {
              _id: tokenId,
              workspaceId: workspace.id,
              tenantId,
              propertyId,
              tokenHash: hashRegToken(env.SESSION_SECRET, token),
              createdBy: actorId,
              expiresAt,
              usedAt: null,
              revokedAt: null,
            },
          ],
          { session },
        );

        await recordAudit(
          {
            workspaceId: workspace.id,
            actorId,
            action: 'tenant_registration.link_created',
            entityType: 'tenant',
            entityId: new mongoose.Types.ObjectId(tenantId),
            metadata: {
              propertyId: propertyId.toString(),
              expiresAt: expiresAt.toISOString(),
            },
          },
          session,
        );
      });

      return {
        link: `${env.APP_PUBLIC_URL}/daftar-pribadi#token=${token}`,
        expiresAt,
      };
    },

    async getRegistrationLinkStatus(workspaceId: string, tenantId: string) {
      if (!OBJECT_ID_RE.test(tenantId)) throw notFound();
      const tenant = await Tenant.findOne({ _id: tenantId, workspaceId })
        .select('hasPrivateProfile')
        .lean();
      if (!tenant) throw notFound();

      const active = await TenantRegistrationToken.findOne({
        workspaceId,
        tenantId,
        usedAt: null,
        revokedAt: null,
        expiresAt: mongoose.trusted({ $gt: new Date() }),
      })
        .select('expiresAt createdAt')
        .lean();

      return {
        hasPrivateProfile: Boolean(tenant.hasPrivateProfile),
        hasActiveLink: Boolean(active),
        expiresAt: active?.expiresAt ?? null,
      };
    },

    async revokeRegistrationLink(input: {
      workspaceId: string;
      tenantId: string;
      actorId: string;
    }) {
      const { workspaceId, tenantId, actorId } = input;
      if (!OBJECT_ID_RE.test(tenantId)) throw notFound();

      await mongoose.connection.transaction(async (session) => {
        const tenantExists = await Tenant.exists({
          _id: tenantId,
          workspaceId,
        }).session(session);
        if (!tenantExists) throw notFound();

        await TenantRegistrationToken.updateMany(
          { workspaceId, tenantId, usedAt: null, revokedAt: null },
          { $set: { revokedAt: new Date() } },
          { session },
        );

        await recordAudit(
          {
            workspaceId,
            actorId,
            action: 'tenant_registration.link_revoked',
            entityType: 'tenant',
            entityId: new mongoose.Types.ObjectId(tenantId),
          },
          session,
        );
      });
    },

    /**
     * Public Write-Only Verify: HANYA mengembalikan nama properti & displayName (NOL data PII!).
     */
    async verifyPublicRegistrationToken(rawToken: string) {
      const tokenHash = hashRegToken(env.SESSION_SECRET, rawToken);
      const record = await TenantRegistrationToken.findOne({
        tokenHash,
        usedAt: null,
        revokedAt: null,
        expiresAt: mongoose.trusted({ $gt: new Date() }),
      }).lean();

      if (!record) throw invalidToken();

      const [tenant, property] = await Promise.all([
        Tenant.findOne({
          _id: record.tenantId,
          workspaceId: record.workspaceId,
        })
          .select('displayName')
          .lean(),
        Property.findOne({
          _id: record.propertyId,
          workspaceId: record.workspaceId,
        })
          .select('name')
          .lean(),
      ]);

      if (!tenant || !property) throw invalidToken();

      return {
        valid: true,
        propertyName: property.name,
        tenantDisplayName: tenant.displayName,
        expiresAt: record.expiresAt,
      };
    },

    /**
     * Public Write-Only Submit: Hanguskan token secara atomik (Single-Use), enkripsi PII,
     * simpan ke PII Vault, dan catat AuditLog tanpa PII.
     */
    async submitPublicRegistration(rawToken: string, body: PrivateProfileBody) {
      const tokenHash = hashRegToken(env.SESSION_SECRET, rawToken);
      let cleanupFileKey: string | null = null;
      let writtenFileKey: string | null = null;

      try {
        await mongoose.connection.transaction(async (session) => {
          // Klaim token secara atomik agar mustahil dipakai dua kali (race-safe)
          const claimed = await TenantRegistrationToken.findOneAndUpdate(
            {
              tokenHash,
              usedAt: null,
              revokedAt: null,
              expiresAt: mongoose.trusted({ $gt: new Date() }),
            },
            { $set: { usedAt: new Date() } },
            { returnDocument: 'after', session },
          );

          if (!claimed) throw invalidToken();

          const workspaceId = claimed.workspaceId.toString();
          const tenantId = claimed.tenantId.toString();

          const saved = await saveEncryptedProfileInSession({
            workspaceId,
            tenantId,
            body,
            submittedVia: 'SELF_REGISTRATION',
            session,
          });

          cleanupFileKey = saved.previousFileKeyToCleanup;
          writtenFileKey = saved.writtenFileKey;

          await recordAudit(
            {
              workspaceId: claimed.workspaceId,
              actorId: null,
              action: 'tenant_pii.self_registered',
              entityType: 'tenant_private_profile',
              entityId: saved.profile._id,
              metadata: {
                tenantId,
                source: 'SELF_REGISTRATION',
                hasDocument: Boolean(saved.profile.idDocumentFileKey),
              },
            },
            session,
          );
        });
      } catch (err) {
        if (writtenFileKey) {
          await storage.delete(writtenFileKey).catch(() => {});
        }
        throw err;
      }

      if (cleanupFileKey) {
        await storage.delete(cleanupFileKey).catch(() => {});
      }

      return { submitted: true };
    },

    /**
     * KHUSUS Owner/Admin: Membuka & mendekripsi Data Pribadi + WAJIB mencatat AuditLog.
     */
    async getPrivateProfileForAdmin(input: {
      workspaceId: string;
      tenantId: string;
      actorId: string;
    }) {
      const { workspaceId, tenantId, actorId } = input;
      if (!OBJECT_ID_RE.test(tenantId)) throw notFound();

      let profileDoc: TenantPrivateProfileDocument | null = null;

      await mongoose.connection.transaction(async (session) => {
        const tenantExists = await Tenant.exists({
          _id: tenantId,
          workspaceId,
        }).session(session);
        if (!tenantExists) throw notFound();

        profileDoc = await TenantPrivateProfile.findOne({
          workspaceId,
          tenantId,
        }).session(session);

        if (profileDoc) {
          await recordAudit(
            {
              workspaceId,
              actorId,
              action: 'tenant_pii.viewed',
              entityType: 'tenant_private_profile',
              entityId: profileDoc._id,
              metadata: { tenantId },
            },
            session,
          );
        }
      });

      if (!profileDoc) {
        return { privateProfile: null };
      }

      const p = profileDoc as TenantPrivateProfileDocument;
      return {
        privateProfile: {
          tenantId,
          fullLegalName: decryptField(
            encryptionKey,
            p.fullLegalNameEnc,
            fieldAad(workspaceId, tenantId, 'fullLegalName'),
          ),
          idType: p.idType,
          idNumber: decryptField(
            encryptionKey,
            p.idNumberEnc,
            fieldAad(workspaceId, tenantId, 'idNumber'),
          ),
          idNumberMasked: p.idNumberMasked,
          address: decryptField(
            encryptionKey,
            p.addressEnc,
            fieldAad(workspaceId, tenantId, 'address'),
          ),
          dateOfBirth: p.dateOfBirth,
          emergencyContactName: decryptField(
            encryptionKey,
            p.emergencyContactNameEnc,
            fieldAad(workspaceId, tenantId, 'emergencyContactName'),
          ),
          emergencyContactPhone: decryptField(
            encryptionKey,
            p.emergencyContactPhoneEnc,
            fieldAad(workspaceId, tenantId, 'emergencyContactPhone'),
          ),
          hasIdDocument: Boolean(p.idDocumentFileKey),
          idDocumentMime: p.idDocumentMime,
          submittedVia: p.submittedVia,
          submittedAt: p.submittedAt,
        },
      };
    },

    /**
     * KHUSUS Owner/Admin: Menyimpan/memperbarui Data Pribadi secara langsung.
     */
    async upsertPrivateProfileByAdmin(input: {
      workspaceId: string;
      tenantId: string;
      actorId: string;
      body: PrivateProfileBody;
    }) {
      const { workspaceId, tenantId, actorId, body } = input;
      if (!OBJECT_ID_RE.test(tenantId)) throw notFound();

      let cleanupFileKey: string | null = null;
      let writtenFileKey: string | null = null;
      let masked = '';

      try {
        await mongoose.connection.transaction(async (session) => {
          const tenantExists = await Tenant.exists({
            _id: tenantId,
            workspaceId,
          }).session(session);
          if (!tenantExists) throw notFound();

          const saved = await saveEncryptedProfileInSession({
            workspaceId,
            tenantId,
            body,
            submittedVia: 'STAFF_ADMIN',
            session,
          });
          cleanupFileKey = saved.previousFileKeyToCleanup;
          writtenFileKey = saved.writtenFileKey;
          masked = saved.profile.idNumberMasked;

          await recordAudit(
            {
              workspaceId,
              actorId,
              action: 'tenant_pii.updated',
              entityType: 'tenant_private_profile',
              entityId: saved.profile._id,
              metadata: {
                tenantId,
                idType: body.idType,
                hasDocument: Boolean(saved.profile.idDocumentFileKey),
              },
            },
            session,
          );
        });
      } catch (err) {
        if (writtenFileKey) {
          await storage.delete(writtenFileKey).catch(() => {});
        }
        throw err;
      }

      if (cleanupFileKey) {
        await storage.delete(cleanupFileKey).catch(() => {});
      }

      return { saved: true, idNumberMasked: masked };
    },

    /**
     * KHUSUS Owner/Admin: Mendekripsi & mengunduh file dokumen KTP + WAJIB AuditLog.
     */
    async downloadIdDocumentForAdmin(input: {
      workspaceId: string;
      tenantId: string;
      actorId: string;
    }) {
      const { workspaceId, tenantId, actorId } = input;
      if (!OBJECT_ID_RE.test(tenantId)) throw notFound();

      let fileKey: string | null = null;
      let mimeType: string | null = null;

      await mongoose.connection.transaction(async (session) => {
        const profile = await TenantPrivateProfile.findOne({
          workspaceId,
          tenantId,
        }).session(session);

        if (!profile || !profile.idDocumentFileKey || !profile.idDocumentMime) {
          throw notFound();
        }

        fileKey = profile.idDocumentFileKey;
        mimeType = profile.idDocumentMime;

        await recordAudit(
          {
            workspaceId,
            actorId,
            action: 'tenant_pii.document_downloaded',
            entityType: 'tenant_private_profile',
            entityId: profile._id,
            metadata: { tenantId, mimeType },
          },
          session,
        );
      });

      const encrypted = await storage.get(fileKey!);
      const buffer = decryptBuffer(
        encryptionKey,
        encrypted,
        fieldAad(workspaceId, tenantId, 'id_document'),
      );

      const ext =
        mimeType === 'application/pdf'
          ? 'pdf'
          : mimeType === 'image/png'
            ? 'png'
            : mimeType === 'image/webp'
              ? 'webp'
              : 'jpg';

      return {
        buffer,
        mimeType: mimeType!,
        filename: `tenant-${tenantId}-id.${ext}`,
      };
    },
  };
}
