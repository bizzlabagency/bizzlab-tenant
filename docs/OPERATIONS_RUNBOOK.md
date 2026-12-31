# BizzLab Tenant — Operations & Security Runbook

## 1. Environment & Secret Management

Pastikan **BizzLab Tenant** selalu menggunakan database MongoDB dan secret yang **terpisah total** dari BizzLab CRM:

1. **Database:** MongoDB Replica Set (`bizzlab_tenant` — wajib Replica Set / MongoDB Atlas untuk transaksi ACID).
2. **Cookie Isolation:** Cookie sesi memakai prefix `blt_access` dan `blt_refresh` (tidak bentrok dengan `bl_*` milik BizzLab CRM).
3. **Generate Secrets (Wajib Terpisah):**
   ```bash
   # SESSION_SECRET (min 32 karakter)
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

   # PII_ENCRYPTION_KEY (tepat 32 byte = 64 karakter hex, WAJIB berbeda dari SESSION_SECRET)
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
4. **Never Commit Secrets:** File `.env` dan folder `server/storage/` diabaikan oleh `.gitignore`.

---

## 2. Deployment & Production Build Checklist

1. **Build Frontend (root):**
   ```bash
   npm ci
   npm run typecheck
   npm run lint
   npm run test
   npm run build
   ```
2. **Build Backend (`server/`):**
   ```bash
   cd server
   npm ci
   npm run typecheck
   npm run build
   ```
3. **Sinkronisasi Index MongoDB (sebelum start production karena `autoIndex: false` di prod):**
   ```bash
   npm run db:indexes:prod
   ```
4. **Same-Origin Production Serving:**
   Set `SERVE_WEB=true` dan `NODE_ENV=production` pada `server/.env` agar Express menyajikan hasil build Vite (`../dist`) dari origin yang sama dengan cookie `HttpOnly + Secure + SameSite=Lax`.

---

## 3. Private Storage & Backup (PII Vault)

- Dokumen KTP/Identitas disimpan terenkripsi **AES-256-GCM (per-file envelope encryption + AAD binding)** melalui `PrivateStorageAdapter` (`server/src/storage/storage-adapter.ts`).
- Untuk lingkungan lokal/VPS, backup berkala folder `PRIVATE_STORAGE_DIR` bersama snapshot MongoDB.
- Untuk skala multi-instance cloud, ganti implementasi `LocalPrivateStorageAdapter` dengan S3 / Cloudflare R2 adapter (bucket private, block public access, SSE + enkripsi aplikasi AES-256-GCM tetap aktif).
- **Kunci `PII_ENCRYPTION_KEY` wajib di-backup secara aman di Secret Manager** — kehilangan kunci menyebabkan data di `TenantPrivateProfile` dan dokumen KTP tidak dapat didekripsi.

---

## 4. Pre-Release Security Verification Matrix

| Kontrol Keamanan | Status Terverifikasi |
|---|---|
| Argon2id OWASP + anti-timing `dummyHash` | ✅ Verified (`security-core.test.js`) |
| Opaque HMAC-SHA256 sessions + atomic refresh rotation & reuse detection | ✅ Verified (`security-core.test.js`) |
| CSRF (`X-CSRF-Protection: 1` + `Origin`) + Helmet CSP + `no-referrer` | ✅ Verified (`security-core.test.js`) |
| Isolated Workspace (`404` anti-enumeration) + 4-Role RBAC + `assignedPropertyIds` | ✅ Verified (`workspace-rbac.test.js`, `master-data.test.js`) |
| `strictQuery: 'throw'` + `sanitizeFilter: true` + Zod `z.strictObject()` | ✅ Verified (seluruh suite) |
| Append-only immutable `AuditLog`, `LedgerEntry`, `Payment`, `PaymentAllocation`, `DepositLedger` | ✅ Verified (`workspace-rbac.test.js`, `ledger-engine.test.js`) |
| `Idempotency-Key` replay & payload conflict protection | ✅ Verified (`idempotency.test.js`) |
| Room Lock anti double-booking & Tenant Lock parallel ledger serialization | ✅ Verified (`rental-engine.test.js`, `ledger-engine.test.js`) |
| AES-256-GCM PII Vault + AAD tamper protection + magic-byte file guard + Single-Use `#token=` | ✅ Verified (`pii-vault.test.js`) |
| Kos Himeka full business replay (`DEB01–DEB37` → exact `Rp 1,461,000`, zero drift) | ✅ Verified (`himeka-replay.test.js`) |
