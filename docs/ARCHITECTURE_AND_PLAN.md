# BizzLab Tenant — Architecture & Technical Development Plan

**Company:** BizzLab Digital & Solutions  
**Product:** BizzLab Tenant (Property Rental & Tenant Management System)  
**Reference Blueprint:** BizzLab CRM (same engineering standards, isolated workspace model, security architecture, and visual theme — separate codebase and MongoDB database `bizzlab_tenant`).

---

## 1. Core Product Scope (MVP — Release 1)

### Module A — Rental Transaction Management
- **Hierarchy:** `Workspace (Isolated Tenant)` → `Property (1..N)` → `RoomType (optional)` → `Room` & `Configurable RatePlan`.
- **Flexible Rate Plans:** Configurable per property, room type, or room (`HOURLY`, `DAILY`, `MONTHLY`, `CUSTOM`) with `ROLLING_24H` / `FIXED_CHECKOUT_TIME` and `CALENDAR_MONTH` / `FIXED_30_DAYS` rules (supports real cases like Kos Himeka `Solo` vs `Sleepover`, hourly transit, monthly boarding).
- **Price Snapshot Lock:** Rate plan name & prices are copied immutably into each rental segment; rate changes never alter historical transactions.
- **Anti-Overlap:** Full `Date + Time` overlap check (`existing.checkInAt < new.checkOutAt && existing.checkOutAt > new.checkInAt`) with optional turnover buffer and **Room-level locking (`bookingRevision`)** inside MongoDB ACID transactions.
- **Lifecycle:** `RESERVED` → `CHECKED_IN` → `CHECKED_OUT` (or `CANCELLED` / `NO_SHOW`), **Extend In-Place via Rate Segments**, Late Check-out grace period & fees, configurable Check-out with Unpaid Balance.
- **Hybrid Room UI:** Room Rack Grid (default) + Calendar Timeline (Hourly/Daily/Monthly) + Transaction Table.

### Module B — Client Ledger (Immutable Financial Engine)
- **Workspace-wide Tenant & Unified Ledger** (each entry tagged with `propertyId` for per-property financial reporting).
- **100% Append-Only Immutable Collections:** `LedgerEntry`, `Payment`, `PaymentAllocation`, `DepositLedger`, and `AuditLog` reject all updates and deletes via Mongoose pre-hooks; corrections use `REVERSAL / VOID`.
- **Add-on Catalog (Line Items):** Structured product & service charges (Food & Beverage, Toiletries, Laundry, Rental Items, Custom Charges).
- **Hybrid Auto-FIFO Payment Engine:** Single `Payment` event (1:1 with real Cash/QRIS/Transfer) allocates chronologically (`sequenceNo` oldest first) by default with optional Manual Allocation Override.
- **Overpayment Handling (Hybrid):** Explicit choice between **Intentional Overpayment / Tip (Non-Refundable)** and **Credit Balance (Advance Deposit)** that auto-applies to future charges.
- **Security Deposit:** Tracked separately as liability (`COLLECTED`, `REFUNDED`, `APPLIED_TO_LEDGER`, `FORFEITED`), never mixed into revenue.
- **Outputs:** Printable/PDF Payment Receipt (`PAY-YYYYMMDD-NNN`), Tenant Statement, and WhatsApp-ready summary copy.

### Tenant Data Privacy & Optional "Daftar Pribadi"
- **2-Tier Data Separation:**
  - `Tenant`: Operational/public profile (`displayName`, `phone`, `notes`, `tags`, `balanceSummary`) visible to authorized staff.
  - `TenantPrivateProfile`: Optional PII Vault stored in a separate collection with **AES-256-GCM field encryption** (`PII_ENCRYPTION_KEY`) and **envelope-encrypted private ID document storage** (`StorageAdapter`).
- **Strict PII Access Control:** Only `owner` and `admin` may decrypt/view PII or download ID files; every view/download records `tenant_pii.viewed` in `AuditLog`.
- **Optional Self-Registration (`#token=`):** Single-use, 24h-expiring, revocable HMAC-SHA256 hashed token sent via URL fragment (`/daftar-pribadi#token=...`), passed via `X-Registration-Token` header to a write-only, rate-limited public endpoint.

---

## 2. Security Architecture (Priority #1)

- **Auth & Sessions:** Argon2id password hashing + constant-time `dummyHash`; opaque stateful tokens (HMAC-SHA256 hashed) in HttpOnly `SameSite=Lax` cookies (`blt_access`, `blt_refresh`); atomic refresh token rotation with reuse/theft detection.
- **CSRF & HTTP Hardening:** `X-CSRF-Protection: 1` + strict `Origin` whitelist, Helmet CSP, `Permissions-Policy`, Pino query-string stripping + PII/secret redaction, global & endpoint-specific rate limiting.
- **Isolation & RBAC:** `requireWorkspace` (returns `404` for non-members to prevent enumeration), 4 roles (`owner`, `admin`, `staff`, `viewer`), property-level scoping (`assignedPropertyIds`), `strictQuery: 'throw'`, `sanitizeFilter: true`, Zod `z.strictObject()`.
- **Financial Concurrency:** Integer IDR only, `Idempotency-Key` (TTL 24h), `Room.bookingRevision` lock, `Tenant.ledgerRevision` lock, and mandatory `recordAudit(event, session)` inside MongoDB ACID transactions.

---

## 3. Phased Implementation Roadmap

1. **Milestone 1 — Security Core & Isolated Workspace (Backend):** Bootstrap, Auth/Sessions, CSRF/Helmet/RateLimit, Workspace + Membership (4 roles + `assignedPropertyIds`), Invitations, AuditLog, IdempotencyRecord + Security Tests.
2. **Milestone 2 — Property, Room, RatePlan & Catalog Master (Backend):** Multi-property CRUD, `requirePropertyScope`, flexible RatePlans, Add-on Catalog, DB index script + Integration Tests.
3. **Milestone 3 — Module B: Immutable Ledger, Hybrid FIFO & Deposits (Backend):** Tenant Operational Master, Append-Only `LedgerEntry`/`Payment`/`PaymentAllocation`/`DepositLedger`, Hybrid Auto-FIFO, Overpayment Tip vs Credit, Void/Reversal, Statements/Receipts + Concurrency Tests.
4. **Milestone 4 — Module A: Multi-Duration Rental Engine (Backend):** `/rentals/quote`, Room Lock anti-overlap, Booking/Check-in/Extend In-Place/Late Fee/Check-out/Cancel, Dashboard Summary & Audit Log API + Concurrency Tests.
5. **Milestone 5 — PII Vault & Public Self-Registration (Backend):** AES-256-GCM field & file encryption, `StorageAdapter`, magic-byte upload validator, single-use `#token=` registration API + Security Tests.
6. **Milestone 6 — Frontend Application (Tema BizzLab CRM):** React 19 + Tailwind v4 (`Default Light` / `Dark` / `Pro Studio`), AppLayout (`WorkspaceSwitcher` + `PropertySwitcher`), Hybrid Room Switcher, 3-Tab Tenant & Client Ledger, Mini-POS Drawer, Live FIFO Payment Modal, Print Pages, Public `/daftar-pribadi`.
7. **Milestone 7 — E2E Verification, Kos Himeka Replay & Security Audit:** Replay `DEB01–DEB38` scenario verifying exact final balance (`Rp 1,461,000`), full security checklist verification, and operations runbook.
