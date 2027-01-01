# BizzLab Tenant — Production Deployment, Operations & Security Runbook

## 1. Arsitektur Produksi (Same-Origin Fullstack + MongoDB Replica Set)

Stack produksi (`docker-compose.yml`) terdiri dari 4 service di jaringan internal terisolasi:

1. **`caddy` (`caddy:2-alpine`):** Reverse proxy HTTPS otomatis (Let's Encrypt TLS + HSTS + kompresi Zstd/Gzip) pada port `80` & `443` → meneruskan ke `app:4001`.
2. **`app` (`Dockerfile` multi-stage, user non-root `node`):** Menyajikan API Express (`/api/v1/*`) dan bundle produksi React/Vite (`SERVE_WEB=true`) dari **origin yang sama** (cookie `HttpOnly + Secure + SameSite=Lax` bebas konflik CORS). Otomatis menyinkronkan indeks MongoDB sebelum start (`deploy/docker-entrypoint.sh`).
3. **`mongodb` (`mongo:8 --replSet rs0`):** Database `bizzlab_tenant` **terpisah total** dari BizzLab CRM, tanpa port publik ke host, dengan Replica Set aktif untuk transaksi ACID penuh (Ledger, FIFO, Stok, Room Lock).
4. **`mongo-init`:** Container one-shot idempotent yang menginisialisasi Replica Set `rs0` dan menunggu primary election selesai sebelum `app` menyala.

---

## 2. Panduan Deployment VPS Produksi (Ubuntu/Debian + Docker)

### Langkah 1 — Siapkan DNS & Server
1. Arahkan DNS A-Record domain Anda (mis. `tenant.bizzlab.id`) ke IP publik VPS.
2. Pastikan port firewall hanya membuka `22` (SSH), `80` (HTTP redirect), dan `443` (HTTPS). Jangan buka port `27017` atau `4001` ke publik.
3. Install Docker Engine & Docker Compose plugin.

### Langkah 2 — Generate Secret Produksi (Wajib Unik & Terpisah)
```bash
node deploy/scripts/generate-secrets.mjs --write
```
Perintah di atas membuat `.env.production` (permission `600`, otomatis diabaikan Git) berisi `SESSION_SECRET` (48-byte acak) dan `PII_ENCRYPTION_KEY` (32-byte hex terpisah).

> [!CAUTION]
> **Simpan salinan `PII_ENCRYPTION_KEY` di Password Manager / Secret Manager terpisah.** Kehilangan kunci ini menyebabkan data `TenantPrivateProfile` (NIK/KTP) dan dokumen terenkripsi di `PRIVATE_STORAGE_DIR` tidak dapat didekripsi.

### Langkah 3 — Lengkapi `.env.production`
Edit `.env.production` dan sesuaikan:
- `APP_DOMAIN=tenant.bizzlab.id`
- `APP_PUBLIC_URL=https://tenant.bizzlab.id`
- `CORS_ORIGINS=https://tenant.bizzlab.id`
- `MAIL_PROVIDER=resend`, `RESEND_API_KEY=...`, dan `MAIL_FROM=...`

### Langkah 4 — Build & Jalankan Stack Produksi
```bash
docker compose --env-file .env.production up -d --build
```

### Langkah 5 — Verifikasi Health & Readiness
```bash
docker compose ps
curl -fsS https://tenant.bizzlab.id/health/live
curl -fsS https://tenant.bizzlab.id/health/ready
```
Keduanya harus mengembalikan `{"status":"ok"}`.

---

## 3. Backup Otomatis & Disaster Recovery

### Backup Harian di Linux/VPS (Cron)
```bash
chmod +x deploy/scripts/backup.sh deploy/scripts/restore.sh

# Tambahkan ke crontab (jalan setiap hari pukul 02:30):
# 30 2 * * * cd /opt/bizzlab-tenant && ./deploy/scripts/backup.sh >> /var/log/bizzlab-tenant-backup.log 2>&1
```
Setiap backup menghasilkan folder timestamped berisi:
- `mongodb-bizzlab_tenant.archive.gz` (dump terkompresi seluruh koleksi)
- `pii-storage-private.tar.gz` (arsip dokumen KTP terenkripsi AES-256-GCM)
- `SHA256SUMS.txt` (manifest integritas)
- Retensi otomatis default **14 hari** (`RETENTION_DAYS=14`). Sangat disarankan menyinkronkan folder `backups/` ke object storage off-site (S3 / Cloudflare R2 / Backblaze B2).

### Backup di Windows Server / Lokal
```powershell
.\deploy\scripts\backup.ps1 -BackupRoot ".\backups" -RetentionDays 14
# Atau jika menggunakan Docker di Windows:
.\deploy\scripts\backup.ps1 -UseDocker -BackupRoot ".\backups"
```

### Prosedur Restore
```bash
./deploy/scripts/restore.sh ./backups/<TIMESTAMP> --confirm
```
Skrip memverifikasi `SHA256SUMS.txt` terlebih dahulu, memulihkan database MongoDB dan `pii_storage`, lalu menyinkronkan ulang seluruh 25 indeks koleksi.

---

## 4. Update & Zero-Mistake Release Checklist (Non-Docker / Manual)

1. **Frontend:** `npm ci && npm run typecheck && npm run lint && npm test && npm run build`
2. **Backend:** `cd server && npm ci && npm run typecheck && npm run build && npm test`
3. **Sync Index (wajib di produksi karena `autoIndex: false`):** `npm run db:indexes:prod`
4. **Restart Service** (`SERVE_WEB=true`, `NODE_ENV=production`, `TRUST_PROXY=1`).

---

## 5. Matriks Verifikasi Keamanan & Kualitas (MVP + Release 2 + Release 3)

| Kontrol Keamanan & Integritas | Status Terverifikasi |
|---|---|
| Argon2id OWASP + anti-timing `dummyHash` | ✅ Verified (`security-core.test.js`) |
| Opaque HMAC-SHA256 sessions (`blt_*`) + atomic refresh rotation & reuse detection | ✅ Verified (`security-core.test.js`) |
| CSRF (`X-CSRF-Protection: 1` + `Origin`) + Helmet CSP + HSTS + `no-referrer` | ✅ Verified (`security-core.test.js`) |
| Isolated Workspace (`404` anti-enumeration) + 4-Role RBAC + `assignedPropertyIds` | ✅ Verified (`workspace-rbac.test.js`, `master-data.test.js`) |
| `strictQuery: 'throw'` + `sanitizeFilter: true` + Zod `z.strictObject()` | ✅ Verified (seluruh 10 suite) |
| Append-only immutable `AuditLog`, `LedgerEntry`, `Payment`, `PaymentAllocation`, `DepositLedger`, `StockMovement` + anti hard-delete `Expense` | ✅ Verified (`workspace-rbac.test.js`, `ledger-engine.test.js`, `release2.test.js`) |
| `Idempotency-Key` race-free persistence, replay & payload conflict protection | ✅ Verified (`idempotency.test.js`) |
| Room Lock anti double-booking & Tenant Lock parallel ledger serialization | ✅ Verified (`rental-engine.test.js`, `ledger-engine.test.js`) |
| AES-256-GCM PII Vault + AAD tamper protection + magic-byte file guard + Single-Use `#token=` | ✅ Verified (`pii-vault.test.js`) |
| Kos Himeka full business replay (`DEB01–DEB37` → exact `Rp 1,461,000`, zero drift) | ✅ Verified (`himeka-replay.test.js`) |
| Release 2: Expense Void RBAC, Atomic Stock Deduction/Reversal, Idempotent Recurring Monthly Billing & Property-Isolated Notifications | ✅ Verified (`release2.test.js`) |
| Release 3: P&L/Occupancy Reports RBAC (`staff` 403, `viewer` scoped), UTF-8 BOM CSV + OWASP CSV Formula Injection neutralization & Export AuditLog | ✅ Verified (`release3.test.js`) |
| Import/Export Excel (`.xlsx`), PDF Invoices/Receipts/Statements & Optional AES-256-GCM Encrypted Transfer Proof Upload | ✅ Verified (`excel-invoice-proof.test.js`) |
| SaaS Plan Enforcement (`Free Permanent` max 10 rooms + Default Light vs `Pro Plan` Rp 199.000/bln/akun + Dark/Pro Studio + Super-Admin Console + Anti-Lockout) | ✅ Verified (`plan-enforcement.test.js`) |
