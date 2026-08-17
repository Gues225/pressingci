# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

A dry-cleaning/laundry shop management app ("gestion du pressing"): clients, orders (with line items priced from a catalog of articles), payments, and staff accounts with roles. Two independent npm projects in one repo, no workspace tooling tying them together:

- `server/` — Express + TypeScript REST API, Prisma ORM, SQLite database.
- `client/` — React + TypeScript SPA (Vite), talks to the API via a `/api` dev proxy.

## Commands

Run these from inside `server/` or `client/` respectively — there is no root `package.json`.

### Backend (`server/`)
```
npm run dev              # start API with hot reload (tsx watch) on :4000
npm run build             # tsc compile to dist/
npm start                 # run compiled dist/index.js
npm run lint               # tsc --noEmit (no separate linter configured)
npm run prisma:generate    # regenerate Prisma client after schema changes
npm run prisma:migrate     # create + apply a new migration (dev)
npm run seed                # (re)seed admin user + demo articles
npm test                    # run the test suite once (vitest run)
npm run test:watch          # run tests in watch mode
```

Backend tests use a separate SQLite file (`server/tests/test.db`, gitignored) and never touch `dev.db`. `tests/globalSetup.ts` pushes the Prisma schema to it once per run; `tests/setup.ts` truncates all tables before every test. `tests/helpers.ts` has `createEmployee`/`createClient`/`createArticle` factories — `createEmployee` mints a JWT directly (via the same `JWT_SECRET` vitest injects, see `vitest.config.ts`) rather than going through `/api/auth/login`, so tests don't need a real login round-trip just to get an authenticated client. Tests run against the real `app` (from `src/app.ts`) via `supertest`, not mocks.

### Frontend (`client/`)
```
npm run dev       # Vite dev server on :5173, proxies /api -> http://localhost:4000
npm run build      # tsc -b && vite build
npm run lint        # oxlint
npm run preview     # preview a production build
npm test            # run the test suite once (vitest run, jsdom environment)
npm run test:watch  # run tests in watch mode
```

Frontend tests live in `client/tests/` (not `src/`) and are excluded from the `tsc -b` production build (`tsconfig.app.json` only includes `src`). `tests/setup.ts` registers jest-dom matchers and calls Testing Library's `cleanup()` after every test — omitting that cleanup causes leftover DOM from one test to make the next test's queries match multiple elements, which is exactly the failure mode to watch for if a new test file forgets to rely on the shared setup.

### First-time setup
`server/.env` is gitignored (see root `.gitignore`); copy `server/.env.example` to `server/.env` on a fresh clone (`DATABASE_URL`, `JWT_SECRET`, `PORT` — dev defaults are fine as-is). After `npm install` in `server/`, run `npm run prisma:migrate` then `npm run seed` to get a working admin login (`admin@pressing.local` / `admin123`) and demo articles before starting the frontend. See the root [README.md](README.md) for the full clone-to-running walkthrough.

## Architecture

### Data model (`server/prisma/schema.prisma`)
SQLite via Prisma. **SQLite has no native enum support**, so `Employee.role`, `Order.status`, and `Payment.method` are plain `String` columns — the allowed values live only in the zod schemas in `server/src/routes/*.ts` and the TypeScript union types in `client/src/types.ts`. Keep both in sync manually when changing the allowed values (there's no single source of truth enforced by the DB).

Core entities: `Employee` (role: ADMIN/GERANT/CAISSIER) → creates `Order`s; `Client` → has `Order`s; `Article` (catalog item + price) → referenced by `OrderItem`; `Order` → has many `OrderItem` (snapshots `unitPrice` from the article at creation time) and many `Payment`. `Order.reference` is a human-readable sequence (`CMD-<year>-<0001>`) generated from `prisma.order.count()` in `orders.ts` — not safe under concurrent writes, fine for the current single-process dev setup.

Separately, `StockItem` (consumable supplies — detergent, hangers, etc., not the client-facing `Article` catalog) holds a running `quantity`, mutated only through `StockMovement` (ENTREE/SORTIE) inside a `$transaction` in `stock.ts` — never update `StockItem.quantity` directly outside that transaction, or the movement log stops being the source of truth for how the balance got there. A SORTIE larger than the current quantity is rejected with 400. `Expense` is a flat daily-expense log (label, optional fixed-list category, amount, date, employee) with no further structure.

### Backend request flow
`src/app.ts` builds and exports the Express `app` (all middleware + one router per resource under `/api/*`: `auth`, `clients`, `articles`, `orders`, `payments`, `employees`, `dashboard`, `stock`, `expenses`) without calling `.listen()`, so tests can drive it directly with `supertest`. `src/index.ts` is just `app.listen(port)` plus the `dotenv/config` load — keep any env-dependent setup out of `app.ts`, or it'll run during tests too, against whatever `.env` happens to be on disk instead of the test env vars `vitest.config.ts` injects. Every router except `auth` calls `router.use(authenticate)`; write-heavy routes (`articles` mutations, all of `employees`) additionally call `authorize(...roles)`. Both live in `src/middleware/auth.ts`, which decodes the JWT into `req.auth` (`{ id, role, name }`) — there's no DB round-trip per request to re-check the employee is still active, so a deactivated employee's existing token stays valid until it expires (12h).

Validation is zod at the top of each route file; Prisma errors (e.g. unique constraint violations) are not caught specially and will surface as unhandled rejections / generic 500s.

`GET /api/orders/:id/invoice` streams a PDF (pdfkit) instead of JSON. It formats amounts with a hand-rolled thousands-separator (`formatAmount` in `orders.ts`) rather than `Number.toLocaleString("fr-FR")`, because pdfkit's built-in Helvetica font can't render the narrow no-break space that locale uses as a separator — it silently prints as a stray `/`. The frontend has no such restriction and uses `toLocaleString()` freely.

`GET /api/dashboard/summary` recomputes all aggregates (revenue, amounts due, overdue orders, 7-day revenue trend, today's/this-month's expenses, low-stock count) from full-table `findMany()` calls on every request rather than maintaining running totals — fine at current data volume, would need indexes/pre-aggregation to scale.

**Timezone gotcha (already fixed once, easy to reintroduce):** "today"/"this month" bucketing in `dashboard.ts` and the default date fields in `Expenses.tsx` must use *local* calendar-day boundaries (`date.getFullYear()`/`getMonth()`/`getDate()`, see `localDateKey()` in `dashboard.ts` and `todayInputValue()` in `Expenses.tsx`), never `date.toISOString().slice(0, 10)`. `toISOString()` is UTC, so in any timezone ahead of UTC, the last few hours of the local day get bucketed into what the UTC clock still thinks is yesterday — e.g. an expense logged at 10pm local shows up under "yesterday" and vanishes from "today's expenses". This app assumes the server and its users share one timezone (a single physical shop), so local-server-time is the correct reference, not UTC.

### Frontend structure
`src/App.tsx` sets up routing: `/login` is public, everything else is nested under `Layout` (`src/components/Layout.tsx`), which redirects to `/login` if `useAuth().employee` is null. Auth state (JWT + employee profile) lives in `src/auth/AuthContext.tsx` and is persisted to `localStorage` directly (not httpOnly cookies) — acceptable for local/dev use, worth revisiting before any real deployment.

`src/api.ts` is the single fetch wrapper: it reads the token from `localStorage`, attaches `Authorization: Bearer`, and throws `ApiError` on non-2xx responses. All pages call it directly (no data-fetching library / cache layer) — each page does its own `useEffect` + `load()` pattern and re-fetches after mutations rather than updating local state optimistically.

`AuthProvider` also auto-logs-out after 5 minutes of inactivity (`IDLE_TIMEOUT_MS` in `AuthContext.tsx`), tracked via `mousemove`/`keydown`/`click`/`scroll`/etc. listeners reset on each event. This is a client-side-only UX policy — the JWT itself is still valid server-side for its full 12h lifetime, so it's not a real session expiry, just clearing local state and forcing a re-login.

Role gating on the frontend (e.g. hiding the "Employés" nav link or the article-creation form for non-managers) is presentation-only; the actual enforcement is server-side in `authorize(...)`.

### Cross-cutting: status/role/method vocabularies
Because these are strings end-to-end (not DB enums), the three fixed vocabularies are duplicated in three places and must be kept consistent by hand:
- `OrderStatus`: RECU, EN_TRAITEMENT, PRET, LIVRE, ANNULE
- `Role`: ADMIN, GERANT, CAISSIER
- `PaymentMethod`: ESPECES, CARTE, MOBILE_MONEY
- `Article.category` (nullable): Lavage, Nettoyage à sec, Repassage
- `StockMovement.type`: ENTREE, SORTIE
- `Expense.category` (nullable): Fournitures, Salaires, Loyer, Électricité, Eau, Transport, Maintenance, Autre

Defined in `client/src/types.ts` (TS unions + display-label maps) and re-validated via zod enums in the matching `server/src/routes/*.ts` file.
