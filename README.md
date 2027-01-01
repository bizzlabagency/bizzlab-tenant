<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/bizzlab-logo-white.png" />
  <source media="(prefers-color-scheme: light)" srcset="public/brand/bizzlab-logo.png" />
  <img alt="BizzLab Tenant Logo" src="public/brand/bizzlab-logo.png" width="76" />
</picture>

# BizzLab Tenant

**Multi-Tenant Property Rental & Immutable Client Ledger SaaS**  
*Built by **BizzLab Digital & Solutions***

Digitize boarding houses (*kos*), room rentals, transit pods, and serviced apartments — replacing fragmented spreadsheets with ACID-transactional rental scheduling, immutable subsidiary ledgers, automated FIFO reconciliation, encrypted PII storage, and executive analytics.

<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=111" alt="React 19" />
  <img src="https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white" alt="Express 5" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript Strict" />
  <img src="https://img.shields.io/badge/MongoDB-8_Replica_Set-47A248?style=flat-square&logo=mongodb&logoColor=white" alt="MongoDB 8 Replica Set" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Docker_%2B_Caddy-Production_Ready-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker + Caddy Ready" />
  <img src="https://img.shields.io/badge/Tests-12_Backend_%2B_Frontend_Passing-067647?style=flat-square" alt="Tests Passing" />
</p>

</div>

---

## Product Showcase

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/dashboard-executive.png" alt="Operational Dashboard — Executive Midnight" />
      <p align="center"><strong>Operational Dashboard</strong> — <em>Executive Midnight</em> theme with real-time occupancy, cash flow, receivables & overdue alerts</p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/ledger-executive.png" alt="Immutable Client Ledger — Auto-FIFO" />
      <p align="center"><strong>Immutable Client Ledger</strong> — Auto-FIFO allocation, multi-item add-ons, overpayment tips, Excel & PDF Invoice export</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/themes-obsidian-gold.png" alt="5 Signature Themes — Obsidian Gold" />
      <p align="center"><strong>5 BizzLab Signature Themes</strong> — <em>Obsidian Gold</em> active view with miniature dashboard previews & 15-second live try-on</p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/reports-aurora.png" alt="Financial Reports & P&L — Aurora Studio" />
      <p align="center"><strong>Financial Reports & Occupancy Analytics</strong> — <em>Aurora Studio</em> theme with P&L, daily trend chart, Rate Plan Mix & Excel Hub</p>
    </td>
  </tr>
</table>

---

## Core Capabilities

### Module A — Multi-Duration Rental Engine
- **Flexible Billing Models:** Hourly transit (`HOURLY`), Daily (`ROLLING_24H` & `FIXED_CHECKOUT_TIME`), Monthly (`CALENDAR_MONTH` & `FIXED_30_DAYS`), Weekly/Multi-day bundles, and custom tariffs — supporting mixed rate plans per property, room type, or individual room.
- **Extend In-Place & Segments:** Seamless stay extensions (even across different rate plans, e.g., *Solo → Sleepover* or *Daily → Deluxe*) stored as immutable pricing segments on a single booking.
- **Concurrency-Safe Room Lock:** Atomic `bookingRevision` locking inside MongoDB Replica Set transactions prevents double-booking race conditions and enforces optional turnover/cleaning buffers.
- **Operations Hub:** Room status board (`AVAILABLE`, `OCCUPIED`, `CLEANING`, `MAINTENANCE`), 14-day interactive Calendar Timeline, late check-out fees, debt check-out guard for Staff, and idempotent **Recurring Monthly Auto-Renew**.

### Module B — Immutable Client Ledger
- **Append-Only Accounting Core:** Every rental charge, add-on purchase, payment, tip, discount, refund, and reversal is stored as a strictly sequential, immutable `LedgerEntry` serialized via per-tenant locking (`ledgerRevision`).
- **Hybrid Auto-FIFO & Manual Override:** Lump-sum payments automatically settle the oldest open charges first (with live allocation preview in UI) or allow explicit manual targeting, syncing every `RentalTransaction`'s payment status (`UNPAID`, `PARTIAL`, `PAID`) atomically.
- **Explicit Overpayment Handling:** Never loses a rupiah — cashiers explicitly classify overpayments as **Non-Refundable Tip** (`OVERPAYMENT_TIP`) or **Credit Balance** (auto-applied to the tenant's next charge).
- **Security Deposit Ledger:** Dedicated `COLLECTED → APPLIED_TO_LEDGER / REFUNDED / FORFEITED` lifecycle separated from operating revenue.

### Operations, Documents & Analytics
- **Excel Import & Multi-Sheet Export (`.xlsx`):**
  - 2-step **Import Excel** (*Preview & Validation → ACID Commit*) supporting both *Rental Transactions* and *Client Ledger* workbooks, complete with downloadable `.xlsx` templates and ZIP magic-byte validation.
  - Styled **5-Sheet Workbook Export** (*P&L Summary, Cash Flow, Rentals, Expenses, Receivables*) and **Individual Client Ledger `.xlsx`**, neutralized against OWASP Excel/CSV Formula Injection.
- **Native PDF Generation (`PDFKit`):** Downloadable A4 **Rental Invoices (`INV-...`)**, **Payment Receipts (`KWITANSI-...`)**, and **Client Account Statements** directly from the backend.
- **Optional Encrypted Transfer Proofs:** Attach optional payment/expense receipts (JPEG, PNG, WEBP, PDF up to 5 MB) validated by magic bytes, encrypted at rest with **AES-256-GCM**, and served only through workspace-authenticated endpoints.
- **Expenses, Inventory & Live Notifications:** Void-only operational expenses, P&L & occupancy analytics, append-only catalog `StockMovement` (auto-deduct on POS add-on sale, auto-restore on reversal, optional *Restock-to-Expense*), and a Live Notification Center with **1-click Direct WhatsApp (`wa.me`)** billing reminders.

### 2-Tier Privacy & PII Vault
- Separates everyday operational tenant records (nickname, phone, ledger) from sensitive legal identity records (full legal name, KTP/NIK, address, emergency contact, ID document scan).
- All PII fields & ID scans are encrypted at rest with **AES-256-GCM** using per-workspace/per-tenant/per-field **AAD** (prevents ciphertext swapping).
- Includes a public **Single-Use `#token=` Self-Registration Form (`/daftar-pribadi`)** so tenants can optionally submit their own identity data without needing an account; every admin reveal is logged to the immutable `AuditLog`.

---

## 5 BizzLab Signature Themes

| Theme | Tier | Visual Character |
| :--- | :---: | :--- |
| **Default Light** | `Free` | Clean, flat, distraction-free light interface for daily operations |
| **Dark Mode** | `Pro` | High-contrast dark workspace engineered for late-night shifts |
| **Executive Midnight** | `Pro` | Deep Midnight Navy sidebar, glowing active pills, frosted topbar, and elevated studio cards |
| **Obsidian Gold** | `Pro` | 5-star boutique hospitality palette pairing deep obsidian surfaces with Champagne Gold accents |
| **Aurora Studio** | `Pro` | Full-light vibrant workspace with tinted lavender glass sidebar, indigo-teal aura mesh, and gradient CTAs |

Free-tier users can explore all Pro themes via miniature dashboard previews and a **15-Second Live Try-On** across every page before upgrading.

---

## SaaS Subscription Plans (Per-Account)

Subscriptions attach to the **Owner's Account** — a single Pro account unlocks Pro features across all owned workspaces, properties, and team members.

| Capability | **Free (Permanent)** — `Rp 0` | **Pro Plan** — `Rp 199,000 / mo / account` |
| :--- | :---: | :---: |
| Isolated Workspaces | 1 Workspace | Up to 50 Workspaces |
| Properties per Workspace | 1 Property | Unlimited |
| Active Rooms per Workspace | **Up to 10 Rooms** | **Unlimited** |
| Team Members (4-Role RBAC + Property Scope) | Owner Only (1 User) | Unlimited (`Owner`, `Admin`, `Staff`, `Viewer`) |
| UI Themes | Default Light | All 5 Themes + Custom Studio Styling |
| Core Rentals, Client Ledger, Auto-FIFO, Deposits & WA | Unlimited | Unlimited |
| PDF Invoices, Receipts & Statements | Included *(subtle footer)* | Clean *(no watermark)* |
| CSV Export (UTF-8 BOM) | Included | Included |
| Excel `.xlsx` Import & Multi-Sheet Export | — | Included |
| Optional Encrypted Transfer Proof Upload | — | Included |
| PII Vault (AES-256-GCM + `/daftar-pribadi`) | — | Included |
| P&L Reports, Occupancy Analytics, Stock & Auto-Renew | — | Included |

> **Anti-Lockout Guarantee:** If a Pro subscription expires or downgrades, existing data is **never deleted**. Users retain full read access, settlement recording, and CSV exports; only net-new creations exceeding Free quotas or Pro-only actions are soft-gated (`403 PLAN_LIMIT_REACHED`). Includes a hidden **Super-Admin Console (`/admin/plans`)** gated by `SUPER_ADMIN_EMAILS`.

---

## System Architecture

```mermaid
flowchart LR
    Client["React 19 SPA\n(Vite 7 + Tailwind v4 + TanStack Query)"]
    Caddy["Caddy Reverse Proxy\n(Automatic HTTPS + Same-Origin)"]
    API["Express 5 API (Node 22+ TS ESM)\nHelmet • CSRF • Rate Limit • Idempotency • RBAC"]
    Engines["ACID Domain Services\nRental Engine • Ledger FIFO • Plan Enforcement\nExcelJS • PDFKit • PII Vault"]
    Mongo[("MongoDB 8 Replica Set (rs0)\nMulti-Document ACID Transactions")]
    Storage[("Encrypted Private Storage\nAES-256-GCM (KTP & Transfer Proofs)")]

    Client -->|HTTPS + HttpOnly blt_* Cookies| Caddy
    Caddy -->|/api/* & Static SPA| API
    API --> Engines
    Engines -->|Room Lock & Tenant Lock| Mongo
    Engines -->|AAD-bound Ciphertext| Storage
```

---

## Security Posture

| Control | Implementation |
| :--- | :--- |
| **Authentication** | OWASP Argon2id password hashing + anti-timing dummy hash; opaque HMAC-SHA256 sessions in `HttpOnly; SameSite=Lax` (`blt_*`) cookies with atomic refresh rotation & reuse detection |
| **CSRF & Headers** | `X-CSRF-Protection: 1` + strict `Origin` check, Helmet CSP (`frame-ancestors 'none'`), HSTS, `no-referrer`, `Permissions-Policy` |
| **Multi-Tenant Isolation** | Mandatory `workspaceId` scoping (`404` anti-enumeration for non-members), 4-role RBAC + `assignedPropertyIds` branch isolation |
| **Input & Query Hardening** | Zod v4 `z.strictObject()` (rejects unknown fields), Mongoose `strictQuery: 'throw'` + `sanitizeFilter: true` |
| **Financial Integrity** | Append-only pre-hooks on `AuditLog`, `LedgerEntry`, `Payment`, `PaymentAllocation`, `DepositLedger`, `StockMovement`; void-only `Expense`; race-free `Idempotency-Key` |
| **File & Export Safety** | Magic-byte inspection (JPEG/PNG/WEBP/PDF/XLSX), AES-256-GCM at rest, `X-Content-Type-Options: nosniff`, OWASP CSV/Excel Formula Injection neutralization |

Full security matrix & operational runbook: **[docs/OPERATIONS_RUNBOOK.md](docs/OPERATIONS_RUNBOOK.md)**

---

## Tech Stack & Repository Layout

```text
bizzlab-tenant/
├── src/                      # React 19 + TypeScript Strict + Tailwind v4 SPA
│   ├── components/           # Reusable UI primitives & 5-Theme Gallery (Mini-Preview + 15s Try-On)
│   ├── features/             # Domain modules (dashboard, rooms, rentals, tenants, ledger, payments,
│   │                         #   expenses, catalog, reports, notifications, billing, audit, pii)
│   ├── layouts/              # AppLayout (theme engine, workspace/property switchers) & AuthLayout
│   └── lib/                  # API client, IDR formatting, WhatsApp builder, file & theme stores
├── server/                   # Express 5 + TypeScript Strict ESM + Mongoose 9 API
│   ├── src/config/           # Zod env validation & per-account plan limits
│   ├── src/middleware/       # Auth, CSRF, Workspace/RBAC, Idempotency, Error handler
│   ├── src/models/           # 25 Mongoose models with append-only guards & compound indexes
│   ├── src/routes/           # REST endpoints (/api/v1/auth, /workspaces, /admin, /public)
│   ├── src/services/         # Rental engine, Ledger FIFO, Excel/PDF, PII Vault, Proof Storage, Plans
│   └── test/                 # 12 automated integration test suites (24 tests)
├── deploy/                   # Caddyfile, Docker entrypoint, secret generator, backup/restore scripts
├── docs/                     # Architecture plan, operations runbook & README screenshots
├── Dockerfile                # Hardened 3-stage non-root same-origin image
└── docker-compose.yml        # Full production stack (MongoDB 8 RS + init + App + Caddy)
```

---

## Quick Start

### Prerequisites
- **Node.js** `>= 22.9`
- **MongoDB 8** configured as a **Replica Set** (`rs0`) — required for multi-document ACID transactions.

### 1. Local Development

```bash
# Backend API (port 4001)
cd server
cp .env.example .env
# Generate distinct 64-hex SESSION_SECRET and PII_ENCRYPTION_KEY:
node ../deploy/scripts/generate-secrets.mjs

npm install
npm run db:indexes
npm run dev
```

```bash
# Frontend SPA (port 5174, proxies /api -> http://127.0.0.1:4001)
# From repository root:
npm install
npm run dev
```

### 2. Run Quality Checks & Full Test Suite

```bash
# Backend (typecheck, build & 12 integration test suites / 24 tests)
cd server
npm run typecheck && npm run build && npm test

# Frontend (typecheck, oxlint, vitest & production Vite bundle)
cd ..
npm run typecheck && npm run lint && npm test && npm run build
```

### 3. Production Deployment (Docker + MongoDB 8 RS + Automatic HTTPS)

```bash
cp .env.production.example .env.production
node deploy/scripts/generate-secrets.mjs   # Populate secrets in .env.production
docker compose --env-file .env.production up -d --build
```

See **[docs/OPERATIONS_RUNBOOK.md](docs/OPERATIONS_RUNBOOK.md)** for automated MongoDB + encrypted PII storage backup/restore scripts (`deploy/scripts/backup.sh`, `backup.ps1`, `restore.sh`), secret rotation, and health probes (`/health/live`, `/health/ready`).

---

## Documentation & Roadmap

- **[docs/ARCHITECTURE_AND_PLAN.md](docs/ARCHITECTURE_AND_PLAN.md)** — Full product architecture, domain model, and MVP/Release roadmap.
- **[docs/OPERATIONS_RUNBOOK.md](docs/OPERATIONS_RUNBOOK.md)** — Production deployment, backup/restore, security controls, and verification matrix.
- **Upcoming (Release 4):** Automated QRIS / Payment Gateway webhooks (Midtrans / Xendit) & scheduled WhatsApp/Email billing reminders.

---

<div align="center">

**Proprietary Software — © BizzLab Digital & Solutions**  
All rights reserved. Unauthorized copying, distribution, or commercial use is strictly prohibited.

</div>
