# PropertyHub

Property / plots sales management for a business that sells through **associates**. Admin console, associate portal, transactional bookings and payments, numbered PDF receipts, audit trail. INR (₹, Indian grouping), DD/MM/YYYY, Asia/Kolkata.

> **Status: all four phases built.** Open items are listed under [Known gaps](#known-gaps-phases-14) — notably RLS not yet run against real Postgres, WhatsApp/SMS provider wiring (needs your gateway), and a Marathi translation of admin screens.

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
| `npm test` | Vitest — 102 tests: money, numbering, bookings, payments, commission engine, accrual/clawback/payouts, associate isolation |
| `npm run typecheck` / `npm run lint` | tsc / ESLint |
| `npm run db:generate` | Generate a migration after editing `src/db/schema.ts` |
| `npm run db:migrate` / `db:seed` / `db:reset` | Apply migrations / seed demo / wipe + reseed (refuses if `DATABASE_URL` is set) |

### Demo logins (development only) — password `Demo@1234`
- Admin: `admin@propertyhub.demo` → `/login`
- Accounts: `accounts@propertyhub.demo` → `/login`
- Associates: `associate1@propertyhub.demo` … `associate8@propertyhub.demo` → `/associate/login` (associates 1 and 2 have received payouts; 6/7 and 3/4 show hierarchy)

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
The associate portal uses a separate data module (`src/data/portal.ts`) where the associate id comes only from the session, never from input; vouchers/statements are fetched by session id and answer 404 for anyone else's. `tests/isolation.test.ts` proves this for customers, bookings, payments, leads, commission balances and PDFs.
**Postgres Row Level Security is implemented as a second layer** (migration `drizzle/0003_rls.sql`, `src/db/rls.ts`):
- A NOLOGIN role `app_restricted` has least-privilege grants (no access to commission rules, settings, audit log, counters; no password-hash, lockout or encrypted-bank columns; read-only on money tables) and RLS policies keyed on `app.user_id` / `app.role`.
- Associate and customer data functions (`portal.ts`, `customer-portal.ts`, the scoped list/detail queries, `getBookingDetail`) are wrapped in `scoped()`: one transaction that sets those settings and does `SET LOCAL ROLE app_restricted`. Every `getDb()` inside it is then filtered **by the database**, so even a query with a forgotten `WHERE` cannot return another user's rows. Staff and system work use the privileged owner connection, which RLS does not apply to.
- `tests/rls.test.ts` proves this with raw SQL and no WHERE clauses: cross-user reads return nothing, cross-user and out-of-lane writes are rejected, secrets are unreadable, and the whole app data layer still works under the restricted role.
- **Limits, honestly:** (1) the application-layer checks remain the primary control and are kept. (2) The user id is passed via a session setting, so RLS protects against *application bugs*, not against an attacker who can already run arbitrary SQL on that connection. (3) `myTeam`, the voucher/statement generators and `customerOwnsPayment` use the privileged connection with explicit session-derived ownership checks. (4) Tested on the embedded PGlite engine only — run the migration and `tests/rls.test.ts` logic against your real Postgres/Supabase before relying on it; the migration needs permission to CREATE ROLE and GRANT. (5) Do not expose the database to clients directly (e.g. Supabase client libraries / PostgREST) — those use different roles and these policies are not written for them.

### Role / permission matrix
| Capability | Admin | Accounts | Associate | Customer |
|---|:-:|:-:|:-:|:-:|
| Inventory read / write | ✔ / ✔ | ✔ / – | ✔ / – | – |
| Customers read / write | ✔ / ✔ | ✔ / – | own only / own (via portal) | – |
| Associates, commission rules & settings | ✔ | – | – | – |
| Approve commission, payouts | ✔ | ✔ | – | – |
| Own leads, ledger, vouchers, statement | – | – | ✔ | – |
| Bookings create / cancel | ✔ / ✔ | – | – | – |
| Payments record / reverse | ✔ / ✔ | ✔ / ✔ | – | – |
| Audit log, settings, users | ✔ | – | – | – |

## Commission engine (Admin → Commission)
Configured entirely from the UI; no code changes needed. Pure logic lives in `src/lib/commission.ts` (unit-tested); DB wiring in `src/data/commission.ts`.
- **Rules**: percentage, fixed per unit, fixed per area, or slab (by units sold or sales value per financial year; *all* = reached tier applies to the whole sale, *incremental* = value bands). Scope: global / project / unit type / one associate — **most specific wins**, then latest effective date. The rule is chosen at the **booking date**.
- **Triggers**: on booking, on every payment (proportional to money received), or on milestones (e.g. 25/50/100% collected — released in steps).
- **Never rewrites history**: editing a rule publishes a *new version* and retires the old one the day before; every entry stores a snapshot of the rule used and a plain-language explanation.
- **Lifecycle**: `earned` (awaiting approval) → `payable` (approved) → `paid`; admin can `hold`/release. Auto-approve is a setting.
- **Atomic**: commission is created inside the same DB transaction as the booking/payment.
- **Clawback**: reversing a payment or cancelling a booking creates negative entries. Unpaid commission simply cancels out; already-paid commission becomes a negative payable balance that is netted against the associate's next payout.
- **Multi-level** (setting, default OFF): upline associates earn the rule's per-level override %, up to N levels. Admin sees the downline tree; an associate sees only their own data.
- **Payouts**: pays all payable entries (net of clawbacks), applies TDS from settings, numbers the voucher (`PAY/2026-27/00001`), generates a PDF voucher and an Excel statement. **TDS rate/threshold are configuration, not built-in tax law — confirm with your CA.**
- **Simulator**: enter a sale to see the rule applied and every step of the release schedule.

## Phase 3 — CRM, reports, notifications, settings
- **Leads** (Admin → Leads): board by stage (New → Contacted → Site visit → Negotiation → Booked / Lost). Admin can add, assign to an associate, move stages and **convert to customer** (idempotent; reuses an existing customer with the same mobile; the associate attribution carries over). Associates see assigned leads in their portal. Accounts staff have read-only access.
- **Reports** (Admin → Reports): sales by project / associate, collections by month, dues ageing (1–30/31–60/61–90/90+), inventory status, commission summary, lead funnel. Date-range filter, Excel and PDF export (audited). Reversed payments and cancelled bookings are excluded.
- **Settings** (admin only): company details, numbering prefixes (sequence continues; existing numbers unchanged), lead sources, message templates (`{{variables}}`, safe substitution), notification delivery log + test email. Commission/TDS settings live under Commission.
- **Notifications**: a payment email to the customer and a payout email to the associate are sent *after* the transaction commits and can never roll back or block a payment; replays of an idempotent request don't re-send. Set `SMTP_URL` (and `MAIL_FROM`) to deliver; without it messages are recorded as `logged` in the log. 
- **Daily reminders**: `POST /api/cron/reminders` with `Authorization: Bearer $CRON_SECRET` (disabled unless `CRON_SECRET` is set). Sends overdue-instalment reminders to customers with an email and follow-up digests to associates; each recipient at most once per 20 hours. Schedule it with any cron service.

## Phase 4 — customer portal, team, channels, PWA, Marathi
- **Customer portal** (`/customer`): admin enables access from the customer's page (their email is the login; a one-time password is shown once). Customers see only their own bookings, payment schedule (with overdue flags), payments and receipt PDFs, and can change password / language. Every query resolves the customer from the session; another customer's booking or receipt returns 404. Demo logins are printed by `npm run db:reset`.
- **My Team** (associate) and **Admin → Associates → Hierarchy**: when multi-level commission is ON, an associate sees their downline's *aggregate* sales and the override they earned from each member — never the downline's customers, leads or payments. When OFF, the team page says so.
- **SMS / WhatsApp**: Settings → SMS / WhatsApp switches channels on. Messages go through a generic HTTPS gateway (`SMS_GATEWAY_URL`/`WHATSAPP_GATEWAY_URL` + `_TOKEN`) that receives `{channel, to, message}` — put a small adapter for Twilio / MSG91 / Gupshup / your WhatsApp Business provider in front. Without a gateway messages are recorded as `logged`. **Not tested against any real provider.** Indian SMS needs DLT registration and WhatsApp Business needs pre-approved templates — check template wording first.
- **PWA**: web manifest + icons, installable on phones; the service worker caches only build assets and an offline page. Authenticated pages and downloads are never cached (privacy on shared devices). Generated icons are simple placeholders — replace `public/icons/*` with your logo.
- **Marathi**: portal screens (associate and customer navigation, home, commission, team, customer booking/payments, profile) are translated; a user's language is saved on their account. **Admin screens, validation messages, PDFs and emails are English only.** Translations were written by an AI and should be reviewed by a native speaker.
- **Accessibility**: skip-to-content links, labelled navigation landmarks, `aria-current`/`aria-pressed`, progress bars with values, visible focus, reduced-motion support. **No formal audit (axe/screen-reader) was run.**

## Admin quick guide
1. **Projects → New project**, then open it and **Bulk import units** (CSV: `unit_no, area, base_price` + optional `type, area_unit, facing, extra_charges`; prices in ₹).
2. **Customers → Add customer**; choose the associate who brought them (or Direct).
3. In a project's inventory map click a unit → **Book unit** (or **Hold 48h**). Pick customer, plan, token.
4. On the booking page: record payments (numbered PDF receipt), reverse with a reason, or cancel (refund computed).
5. **Payments → Overdue instalments** lists dues, oldest first. The **Dashboard** figures are computed live from these records.

## Backups & export
Production: use your Postgres provider's PITR/daily backups (Supabase: Database → Backups) and periodically `pg_dump`. Dev data lives in `.data/pglite` (delete to reset). A full admin data-export screen is planned (Phase 3 reports/exports).

## Roadmap
- ~~**Phase 4**~~ ✔ customer portal, team + hierarchy views, SMS/WhatsApp gateway channels, PWA, Marathi (portals), a11y pass.
- ~~**Phase 3**~~ ✔ leads board, reports + exports, email notifications + templates, settings, reminders job. Not done: drag-and-drop on the board (stage is changed via a dropdown), scheduled/emailed reports, saved report filters, Excel import of leads, in-app notification bell, WhatsApp/SMS (Phase 4).
- ~~**Phase 2**~~ ✔ associate portal, commission engine, simulator, clawback, payouts/vouchers, statements, isolation tests. Remaining from Phase 2: associate booking *requests* with admin approval, PDF statements (Excel only), "My Team" screen.
- **Phase 3** — leads/CRM kanban, reports + Excel/PDF export, email notifications with templates, settings screens.
- **Phase 4** — customer portal, multi-level hierarchy UI, WhatsApp/SMS adapters, scheduled reports, PWA, complete Marathi translations, 2FA, performance/a11y pass.

## Known gaps (Phases 1–4)
RLS verified only on PGlite (see above); Marathi for admin screens/PDFs/emails and a native-speaker review; real-provider testing of SMS/WhatsApp; formal accessibility audit; Playwright end-to-end tests (coverage is Vitest + manual browser checks); associate booking *requests* with admin approval; commission PDF statements (Excel only); commission list dates show entry-creation time rather than payment date; Excel import (CSV only); 2FA; forgot-password; booking-form/unit PDFs; drag-and-drop on the leads board; placeholder PWA icons.
#   w o r l d w i d e - p r o p e r t i e s - s o f t w a r e  
 