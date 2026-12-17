# PropertyHub

Property / plots sales management for a business that sells through **associates**. Admin console, associate portal, transactional bookings and payments, numbered PDF receipts, audit trail. INR (₹, Indian grouping), DD/MM/YYYY, Asia/Kolkata.

> **Status: Phase 1 (Foundation) complete.** Phases 2–4 (associate portal + commission engine, CRM + reports, customer portal + extras) are not built yet — see [Roadmap](#roadmap).

## Quick start

```powershell
npm install
npm run db:reset     # creates the embedded Postgres + migrations + demo data
npm run dev          # http://localhost:3000
```

`.env.local` is created for you in dev (random secrets). For a fresh clone copy `.env.example` → `.env.local` and fill the two secrets.

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js (webpack) |
| `npm test` | Vitest (money, numbering, bookings, payments, isolation) |
| `npm run typecheck` / `npm run lint` | tsc / ESLint |
| `npm run db:generate` | Generate a migration after editing `src/db/schema.ts` |
| `npm run db:migrate` / `db:seed` / `db:reset` | Apply migrations / seed demo / wipe + reseed (refuses if `DATABASE_URL` is set) |

### Demo logins (development only) — password `Demo@1234`
- Admin: `admin@propertyhub.demo` → `/login`
- Accounts: `accounts@propertyhub.demo` → `/login`
- Associates: `associate1@propertyhub.demo` … `associate8@propertyhub.demo` → `/associate/login`

### Environment variables
| Var | Purpose |
|---|---|
| `DATABASE_URL` | Empty in dev → embedded Postgres (PGlite) in `.data/pglite`. Set to a Postgres/Supabase URL for staging/prod. |
| `SESSION_SECRET` | 32+ chars, signs session cookies. |
| `FIELD_ENCRYPTION_KEY` | 64 hex chars, AES-256-GCM key for bank details. |

### Windows note (Application Control)
If Windows blocks Next's native SWC binary ("An Application Control policy has blocked this file"), the project already falls back to the WASM build (`@next/swc-wasm-nodejs` + `postinstall` script) and uses webpack. No action needed; builds are just slower.

## Architecture

```
Browser ─► proxy.ts (cookie gate) ─► Server Components / Server Actions / Route Handlers
                                        │  requireSession / requirePermission  (rbac.ts)
                                        ▼
                                   src/data/*  ← the ONLY place that touches tables
                                    ├ scope.ts   owner-scoping predicates (associate isolation)
                                    ├ sales.ts   booking / payment / cancel / hold  (each = 1 DB transaction + audit)
                                    └ queries.ts, dashboard.ts (read models)
                                        ▼
                              Drizzle ORM ─► Postgres (PGlite in dev, any Postgres in prod)
```

Key decisions
- **Money is integer paise** everywhere; formatting only at the edge. Instalment splits preserve every paisa.
- **Transactions**: booking + instalments + token payment, and payment + allocation + status changes, succeed or fail together. Units are row-locked (`FOR UPDATE`) so a unit can't be double-booked.
- **Idempotent payments**: client idempotency keys; replays return the original receipt.
- **Sequential numbers** (`RCP/2026-27/000042`, `BK/2026-27/00029`) from a counters table inside the same transaction, per financial year.
- **Reversals, never deletes**: payments are reversed with a reason; cancelled bookings free the unit and compute refund = paid − charges.
- **Audit**: every money/status mutation writes `audit_logs` (who, what, before/after, IP).
- **Auth**: bcrypt, signed httpOnly session cookie, lockout after 5 failures, rate-limited login, `sessionVersion` for force-logout, active-status re-checked every request.

### Associate data isolation
Isolation is enforced **in the application data layer** (`src/data/scope.ts`): every customer/booking/payment read resolves the actor's visible associate ids and applies them as a SQL predicate; single-record fetches use the same predicate and answer "not found" (never "forbidden") so IDs can't be probed. Tests in `tests/sales.test.ts` prove an associate cannot fetch another associate's booking by exact ID.
Postgres Row Level Security policies are **not yet added** — planned for Phase 2 alongside the associate portal (needed if you connect directly via Supabase client libraries).

### Role / permission matrix
| Capability | Admin | Accounts | Associate | Customer |
|---|:-:|:-:|:-:|:-:|
| Inventory read / write | ✔ / ✔ | ✔ / – | ✔ / – | – |
| Customers read / write | ✔ / ✔ | ✔ / – | own only / own | – |
| Bookings create / cancel | ✔ / ✔ | – | – | – |
| Payments record / reverse | ✔ / ✔ | ✔ / ✔ | – | – |
| Audit log, settings, users | ✔ | – | – | – |

## Admin quick guide
1. **Projects → New project**, then open it and **Bulk import units** (CSV: `unit_no, area, base_price` + optional `type, area_unit, facing, extra_charges`; prices in ₹).
2. **Customers → Add customer**; choose the associate who brought them (or Direct).
3. In a project's inventory map click a unit → **Book unit** (or **Hold 48h**). Pick customer, plan, token.
4. On the booking page: record payments (numbered PDF receipt), reverse with a reason, or cancel (refund computed).
5. **Payments → Overdue instalments** lists dues, oldest first. The **Dashboard** figures are computed live from these records.

## Backups & export
Production: use your Postgres provider's PITR/daily backups (Supabase: Database → Backups) and periodically `pg_dump`. Dev data lives in `.data/pglite` (delete to reset). A full admin data-export screen is planned (Phase 3 reports/exports).

## Roadmap
- **Phase 2** — associate portal (home, leads, customers, ledger), commission rules engine + simulator + clawback + payouts/vouchers + statements, Postgres RLS, isolation tests for commission/payments.
- **Phase 3** — leads/CRM kanban, reports + Excel/PDF export, email notifications with templates, settings screens.
- **Phase 4** — customer portal, multi-level hierarchy UI, WhatsApp/SMS adapters, scheduled reports, PWA, complete Marathi translations, 2FA, performance/a11y pass.

## Known gaps in Phase 1
Marathi UI strings, PWA manifest, Excel import (CSV only), 2FA, forgot-password, settings screens, Playwright e2e tests (manual browser verification was done instead), unit/booking PDF forms.
