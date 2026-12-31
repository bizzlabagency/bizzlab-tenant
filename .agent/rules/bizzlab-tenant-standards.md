# BizzLab Tenant Engineering Standards

## Product
BizzLab Tenant is a Property Rental & Tenant Management SaaS under BizzLab Digital & Solutions.

## Technology
- Frontend: React + Vite + TypeScript (strict) + Tailwind CSS v4
- Backend: Node.js + Express 5 + TypeScript (strict ESM)
- Database: MongoDB + Mongoose 9 (separate DB `bizzlab_tenant`)
- Validation: Zod v4 (`z.strictObject()`)
- API: REST under `/api/v1`

## Engineering
- Prioritize security, financial integrity, and maintainability.
- Follow BizzLab CRM conventions and modular separation (Routes -> Validation/Middleware -> Services -> Models).
- Keep all monetary calculations as integer IDR on the backend only.
- Enforce ACID MongoDB transactions + `recordAudit(event, session)` for financial and security-sensitive mutations.
- Never replace real API integration with mock data.

## Security
- Enforce workspace-level (`workspaceId`) and property-level (`assignedPropertyIds`) isolation on every backend query.
- Return `404` for inaccessible workspaces/resources to prevent enumeration.
- Never trust frontend authorization or frontend-computed totals.
- Keep `LedgerEntry`, `Payment`, `PaymentAllocation`, `DepositLedger`, and `AuditLog` strictly append-only.
- Encrypt all `TenantPrivateProfile` PII fields and ID documents at rest (AES-256-GCM) and audit every PII read.
- Never expose secrets, password hashes, raw session tokens, or PII in API responses or logs.
- Keep `.env` files and private upload storage out of Git.

## Communication
- Use Bahasa Indonesia.
- Be concise and technical.
- Never claim tests passed without evidence.
