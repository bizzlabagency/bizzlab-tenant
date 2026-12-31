# BizzLab Tenant

Property Rental & Tenant Management SaaS by **BizzLab Digital & Solutions**.

## Dokumentasi
- [docs/ARCHITECTURE_AND_PLAN.md](docs/ARCHITECTURE_AND_PLAN.md) — Arsitektur lengkap 7 fase & peta jalan MVP.
- [docs/OPERATIONS_RUNBOOK.md](docs/OPERATIONS_RUNBOOK.md) — Panduan production deployment, secret management, backup PII Vault, dan security matrix.

## Tech Stack
- **Frontend (`src/`):** React 19, TypeScript Strict, Vite 7, Tailwind CSS v4, React Router 7, TanStack Query 5, Lucide Icons (Design System & 3 Tema resmi BizzLab CRM).
- **Backend (`server/`):** Node.js (>=22.9), Express 5, TypeScript Strict ESM, MongoDB + Mongoose 9 (database terpisah `bizzlab_tenant`), Zod v4, Argon2id, Helmet, Pino.

## Menjalankan Secara Lokal

### 1. Backend API (`port 4001`)
```bash
cd server
cp .env.example .env   # Isi SESSION_SECRET & PII_ENCRYPTION_KEY (64 char hex, wajib berbeda!)
npm install
npm run typecheck
npm run build
npm test
npm run dev
```

### 2. Frontend App (`port 5174`, proxy `/api` → `127.0.0.1:4001`)
```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```
