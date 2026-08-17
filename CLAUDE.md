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
```
There is no test suite configured for the backend.

### Frontend (`client/`)
```
npm run dev       # Vite dev server on :5173, proxies /api -> http://localhost:4000
npm run build      # tsc -b && vite build
npm run lint        # oxlint
npm run preview     # preview a production build
```
There is no test suite configured for the frontend.

### First-time setup
`server/.env` is gitignored (see root `.gitignore`); copy `server/.env.example` to `server/.env` on a fresh clone (`DATABASE_URL`, `JWT_SECRET`, `PORT` — dev defaults are fine as-is). After `npm install` in `server/`, run `npm run prisma:migrate` then `npm run seed` to get a working admin login (`admin@pressing.local` / `admin123`) and demo articles before starting the frontend. See the root [README.md](README.md) for the full clone-to-running walkthrough.

## Architecture

### Data model (`server/prisma/schema.prisma`)
SQLite via Prisma. **SQLite has no native enum support**, so `Employee.role`, `Order.status`, and `Payment.method` are plain `String` columns — the allowed values live only in the zod schemas in `server/src/routes/*.ts` and the TypeScript union types in `client/src/types.ts`. Keep both in sync manually when changing the allowed values (there's no single source of truth enforced by the DB).

Core entities: `Employee` (role: ADMIN/GERANT/CAISSIER) → creates `Order`s; `Client` → has `Order`s; `Article` (catalog item + price) → referenced by `OrderItem`; `Order` → has many `OrderItem` (snapshots `unitPrice` from the article at creation time) and many `Payment`. `Order.reference` is a human-readable sequence (`CMD-<year>-<0001>`) generated from `prisma.order.count()` in `orders.ts` — not safe under concurrent writes, fine for the current single-process dev setup.

### Backend request flow
`src/index.ts` wires one router per resource under `/api/*` (`auth`, `clients`, `articles`, `orders`, `payments`, `employees`, `dashboard`). Every router except `auth` calls `router.use(authenticate)`; write-heavy routes (`articles` mutations, all of `employees`) additionally call `authorize(...roles)`. Both live in `src/middleware/auth.ts`, which decodes the JWT into `req.auth` (`{ id, role, name }`) — there's no DB round-trip per request to re-check the employee is still active, so a deactivated employee's existing token stays valid until it expires (12h).

Validation is zod at the top of each route file; Prisma errors (e.g. unique constraint violations) are not caught specially and will surface as unhandled rejections / generic 500s.

`GET /api/orders/:id/invoice` streams a PDF (pdfkit) instead of JSON. It formats amounts with a hand-rolled thousands-separator (`formatAmount` in `orders.ts`) rather than `Number.toLocaleString("fr-FR")`, because pdfkit's built-in Helvetica font can't render the narrow no-break space that locale uses as a separator — it silently prints as a stray `/`. The frontend has no such restriction and uses `toLocaleString()` freely.

`GET /api/dashboard/summary` recomputes all aggregates (revenue, amounts due, overdue orders, 7-day revenue trend) from `prisma.order.findMany()` on every call rather than maintaining running totals — fine at current data volume, would need indexes/pre-aggregation to scale.

### Frontend structure
`src/App.tsx` sets up routing: `/login` is public, everything else is nested under `Layout` (`src/components/Layout.tsx`), which redirects to `/login` if `useAuth().employee` is null. Auth state (JWT + employee profile) lives in `src/auth/AuthContext.tsx` and is persisted to `localStorage` directly (not httpOnly cookies) — acceptable for local/dev use, worth revisiting before any real deployment.

`src/api.ts` is the single fetch wrapper: it reads the token from `localStorage`, attaches `Authorization: Bearer`, and throws `ApiError` on non-2xx responses. All pages call it directly (no data-fetching library / cache layer) — each page does its own `useEffect` + `load()` pattern and re-fetches after mutations rather than updating local state optimistically.

Role gating on the frontend (e.g. hiding the "Employés" nav link or the article-creation form for non-managers) is presentation-only; the actual enforcement is server-side in `authorize(...)`.

### Cross-cutting: status/role/method vocabularies
Because these are strings end-to-end (not DB enums), the three fixed vocabularies are duplicated in three places and must be kept consistent by hand:
- `OrderStatus`: RECU, EN_TRAITEMENT, PRET, LIVRE, ANNULE
- `Role`: ADMIN, GERANT, CAISSIER
- `PaymentMethod`: ESPECES, CARTE, MOBILE_MONEY

Defined in `client/src/types.ts` (TS unions + display-label maps) and re-validated via zod enums in the matching `server/src/routes/*.ts` file.
