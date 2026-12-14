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
npm start                 # run compiled dist/index.js (also serves client/dist when NODE_ENV=production — see Deployment)
npm run lint               # tsc --noEmit (no separate linter configured)
npm run prisma:generate    # regenerate Prisma client after schema changes
npm run prisma:migrate     # create + apply a new migration (dev)
npm run seed                # (re)seed admin user + demo articles
npm test                    # run the test suite once (vitest run)
npm run test:watch          # run tests in watch mode
```

Backend tests use a separate SQLite file (`server/tests/test.db`, gitignored) and never touch `dev.db`. `tests/globalSetup.ts` pushes the Prisma schema to it once per run; `tests/setup.ts` truncates all tables before every test (order matters — `session`/other FK-dependent tables before `employee`). `tests/helpers.ts` has `createEmployee`/`createClient`/`createArticle`/`createStockItem` factories — `createEmployee` creates a real `Session` row and mints a JWT for it directly (via the same `JWT_SECRET` vitest injects, see `vitest.config.ts`) rather than going through `/api/auth/login`, so tests don't need a real login round-trip just to get an authenticated client; the returned token is used via `Authorization: Bearer`, which `authenticate` accepts as an alternative to the cookie (see Session security below). Tests run against the real `app` (from `src/app.ts`) via `supertest`, not mocks. `NODE_ENV=test` (set in `vitest.config.ts`) disables the login rate limiter — see Session security.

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
`server/.env` is gitignored (see root `.gitignore`); copy `server/.env.example` to `server/.env` on a fresh clone (`DATABASE_URL`, `JWT_SECRET`, `PORT` — dev defaults are fine as-is). After `npm install` in `server/`, run `npm run prisma:migrate` then `npm run seed` to get a working admin login (`admin@pressing.local` / `admin123`, **development only** — in production the seed requires `ADMIN_EMAIL`/`ADMIN_PASSWORD` and creates nothing without them) and demo articles before starting the frontend. See the root [README.md](README.md) for the full clone-to-running walkthrough.

### CI
`.github/workflows/ci.yml` runs two independent jobs (`server`, `client`) on push to `main`/`master` and on every pull request: `npm ci`, lint (`tsc --noEmit` / `oxlint`), `npm test`, `npm run build`, then `npm audit --audit-level=high`, which fails the build on any high/critical advisory. Actions are pinned to commit SHAs rather than tags. `.github/dependabot.yml` keeps both npm projects and the workflow actions updated weekly. The server job also runs `npx prisma generate` explicitly before testing/building, rather than relying on `@prisma/client`'s postinstall hook — that hook is gated by the `allowScripts` allowlist in `server/package.json`, and the explicit step means CI doesn't silently depend on that allowlist actually firing. No secrets are needed: backend tests run against their own throwaway SQLite file, never `dev.db` (see `tests/globalSetup.ts` above).

## Architecture

### Data model (`server/prisma/schema.prisma`)
SQLite via Prisma. **SQLite has no native enum support**, so `Employee.role`, `Order.status`, and `Payment.method` are plain `String` columns — the allowed values live only in the zod schemas in `server/src/routes/*.ts` and the TypeScript union types in `client/src/types.ts`. Keep both in sync manually when changing the allowed values (there's no single source of truth enforced by the DB).

Core entities: `Employee` (role: ADMIN/GERANT/CAISSIER) → creates `Order`s; `Client` → has `Order`s; `Article` (catalog item + price) → referenced by `OrderItem`; `Order` → has many `OrderItem` (snapshots `unitPrice` from the article at creation time) and many `Payment`. `Order.reference` is a human-readable sequence (`CMD-<year>-<0001>`) generated from `prisma.order.count()` in `orders.ts` — still not atomic, so creation retries a few times on the unique-constraint collision (P2002) instead of returning a 500. `Order.status` follows an explicit state machine in `orders.ts` (`STATUS_TRANSITIONS`): forward jumps are allowed, but nothing ever leaves `LIVRE` or `ANNULE` — that is what makes the "a delivered/cancelled order can't be edited" lock hold (`PATCH` used to reopen them).

Separately, `StockItem` (consumable supplies — detergent, hangers, etc., not the client-facing `Article` catalog) holds a running `quantity`, mutated only through `StockMovement` (ENTREE/SORTIE) inside a `$transaction` in `stock.ts` — never update `StockItem.quantity` directly outside that transaction, or the movement log stops being the source of truth for how the balance got there. A SORTIE larger than the current quantity is rejected with 400. `Expense` is a flat daily-expense log (label, optional fixed-list category, amount, date, employee) with no further structure.

`ActivityLog` is a generic audit trail (`employeeId` nullable, `action`, `entityType`, `entityId`, `details`, `createdAt`) written via the fire-and-forget `logActivity()` helper in `src/activityLog.ts` — a logging failure is caught and only `console.error`'d, never allowed to fail the request it's describing. It deliberately does **not** cover `StockMovement`, which is already its own more detailed audit trail; adding entries here too would just duplicate it. `entityId` is a plain string, not a real foreign key (it points at whichever table `entityType` names), so it's left dangling on purpose if that row is later deleted — a log entry is a historical record, not a live reference. When adding a new mutation route, call `logActivity()` after the write succeeds (not before — you want the real id/details, and you don't want a log entry for a write that never happened); see any of `clients.ts`/`orders.ts`/`expenses.ts` for the pattern.

### Multi-laverie (multi-shop) scoping
The owner runs several laveries, and every business row belongs to exactly one. `Shop` (`id`, `name`, `address?`, `phone?`, `active`) is the tenant; `Client`, `Article`, `Order`, `StockItem`, `Expense` and `ActivityLog` all carry a required `shopId`, and `Employee.shopId` is required except for `ADMIN` (the owner is cross-shop by design, so it is `NULL`).

Isolation is enforced in one place, `src/shopScope.ts`:
- `resolveShop` / `shopFilter(req)` turn the request into a Prisma `where` fragment. A `GERANT`/`CAISSIER` is **pinned** to `req.auth.shopId` — an `X-Shop-Id` header is ignored for them, so a spoofed header can't reach another tenant. An `ADMIN` gets the shop named by the `X-Shop-Id` header (or `?shopId=`) and no filter at all when it names none, which is the "all laveries" consolidated view.
- `requireShop(req)` is the write-side gate: it returns the target `shopId` or throws `400 { code: "SHOP_NOT_SELECTED" }`. To keep the old single-shop deployment working, an ADMIN with no selection and exactly **one** active laverie resolves to that laverie implicitly; with two or more, an explicit selection is required. Every create/update path calls it before writing, so a row can never land in an arbitrary shop.
- `resolveShop` runs as router-level middleware on the scoped routers, so a handler reads `req.shopId` (and `shopFilter(req)`) instead of re-deriving the scope.

Scoping also covers the joins that would otherwise leak across tenants: an order's `clientId` and every `articleId` are re-read through the resolved shop before use (an order can't reference another laverie's client or price), `payments` reach their order through `order: shopFilter(req)`, the CSV exports and both PDFs are scoped, and `GET /shops/:id`-shaped reads 404 rather than 403 so ids don't leak. The PDFs print the laverie name in the header, which is what keeps two `CMD-2026-0001` documents from the same day distinguishable.

`Order.reference` and `Client.phone` are unique **per laverie** (`@@unique([shopId, reference])`, `@@unique([shopId, phone])`), and the reference counter uses `count({ where: { shopId } })` — the same client or the same daily sequence number can legitimately exist in two laveries at once.

The schema was migrated in three steps rather than one, because SQLite can't add a required column with a foreign key in a single pass: add `Shop` + nullable `shopId`, backfill every existing row onto the default `shop_principal` laverie, then tighten `shopId` to required. `seed.ts` upserts that same `shop_principal` (name overridable with `SHOP_NAME`) so a fresh clone and a migrated database converge.

### Backend request flow
`src/app.ts` builds and exports the Express `app` (all middleware + one router per resource under `/api/*`: `auth`, `clients`, `articles`, `orders`, `payments`, `employees`, `dashboard`, `stock`, `expenses`, `activity`, `shops`) without calling `.listen()`, so tests can drive it directly with `supertest`. It also owns the cross-cutting hardening: `helmet` (strict CSP with `script-src 'self'`, HSTS in production, `frameAncestors 'none'`), CORS disabled unless `CORS_ORIGINS` is set (the browser app is same-origin), `express.json({ limit: "100kb" })`, a 600-req/5-min limiter on `/api`, and an error handler that preserves body-parser's 4xx (malformed JSON, oversized body) instead of masking them as 500s. `src/index.ts` is just `app.listen(port)` plus the `dotenv/config` load — keep any env-dependent setup out of `app.ts`, or it'll run during tests too, against whatever `.env` happens to be on disk instead of the test env vars `vitest.config.ts` injects. Every router except `auth` calls `router.use(authenticate)`; some additionally call `authorize(...roles)` per-route. Both live in `src/middleware/auth.ts` — see **Session security** below for how `authenticate` actually validates a request.

**Role permission matrix.** All three roles can read everything except the employee list, which is ADMIN-only end to end (backend `authorize("ADMIN")` on the whole `employees` router, and the frontend hides the nav link for everyone else — see `Layout.tsx`). Write access is where roles diverge:
- `clients`, `orders`/`payments`, `articles` — no `authorize()` call at all; any authenticated employee (including CAISSIER) can create/edit. This is deliberate: a cashier runs the day-to-day counter workflow (take in laundry, price it from the catalog, take payment) and needs to add a walk-in client, adjust an article's price, etc. without a manager present.
- `stock`, `expenses` — mutations require `authorize("ADMIN", "GERANT")`; CAISSIER can view (`GET`) but not write. These affect the shop's finances/inventory rather than a single transaction, so they're kept to management.
- `employees` — ADMIN only, full stop; GERANT is deliberately excluded even though it can write everything else, since employee accounts (roles, passwords, deactivation) are considered above a manager's authority in this app.
- `shops` — ADMIN only. Creating, renaming, closing or reopening a laverie is a structural change to the tenant model, so a gérant can only ever be pinned to the laverie the owner assigned. `PUT /shops/:id` with `active: false` is refused for the last remaining open laverie.
- `GET /orders/export`, `/payments/export`, `/expenses/export` — `authorize("ADMIN", "GERANT")` even though the underlying list views (`GET /orders`, `GET /expenses`) are open to everyone. These are read-only, so this is the one place where CAISSIER is blocked from a `GET`: an aggregated accounting export is treated as more sensitive than seeing the same data piecemeal in the UI.
- `GET /activity` — `authorize("ADMIN")` only, stricter than the export endpoints above (GERANT included). It can surface other employees' mistakes and failed-login attempts, which feels closer to an HR/security concern than routine bookkeeping.

If you add a new resource, decide which bucket it belongs to before wiring routes — don't default to `authorize("ADMIN", "GERANT")` out of habit, since for most day-to-day-workflow resources CAISSIER should have write access too.

Validation is zod at the top of each route file; Prisma errors (e.g. unique constraint violations) are not caught specially and will surface as unhandled rejections / generic 500s.

`GET /api/orders/:id/invoice` streams a PDF (pdfkit) instead of JSON. It formats amounts with a hand-rolled thousands-separator (`formatAmount` in `orders.ts`) rather than `Number.toLocaleString("fr-FR")`, because pdfkit's built-in Helvetica font can't render the narrow no-break space that locale uses as a separator — it silently prints as a stray `/`. The frontend has no such restriction and uses `toLocaleString()` freely.

`GET /api/orders/:id/ticket` is a second, unrelated PDF: a narrow (~80mm, thermal-printer-width) drop-off receipt handed to the client when they leave their laundry, listing what was deposited and the expected ready date — deliberately no prices or payment info, since that's what `/invoice` is for. Its page height is computed from the item count before the `PDFDocument` is created (pdfkit needs a fixed size up front, unlike `/invoice` which just uses a standard page and lets content overflow onto a second page if needed).

`GET /orders/export`, `/payments/export`, `/expenses/export` stream CSV (via the shared `toCsv()` helper in `src/csv.ts`, which prefixes a UTF-8 BOM so Excel on Windows doesn't mangle accented headers/values, and neutralises spreadsheet formulas by prefixing cells that start with `=`, `+`, `-`, `@`, tab or CR with an apostrophe — client names, expense labels and notes are user input, so this is the CSV-injection defence) instead of a PDF or JSON. Each is registered *before* its resource's `GET /:id`-shaped routes where one exists — `orders.ts` has a `GET /:id`, so without that ordering `GET /orders/export` would be swallowed by `/:id` treating "export" as an order id, and silently 404 as "order not found" instead of ever reaching the export handler. `payments.ts`/`expenses.ts` don't have a conflicting `GET /:id`, so it's not load-bearing there, but the export route is still placed the same way for consistency.

`GET /api/dashboard/summary` recomputes all aggregates (revenue, amounts due, overdue orders, 7-day revenue trend, today's/this-month's expenses, low-stock count) from full-table `findMany()` calls on every request rather than maintaining running totals — fine at current data volume, would need indexes/pre-aggregation to scale.

**Timezone gotcha (already fixed once, easy to reintroduce):** "today"/"this month" bucketing in `dashboard.ts` and the default date fields in `Expenses.tsx` must use *local* calendar-day boundaries (`date.getFullYear()`/`getMonth()`/`getDate()`, see `localDateKey()` in `dashboard.ts` and `todayInputValue()` in `Expenses.tsx`), never `date.toISOString().slice(0, 10)`. `toISOString()` is UTC, so in any timezone ahead of UTC, the last few hours of the local day get bucketed into what the UTC clock still thinks is yesterday — e.g. an expense logged at 10pm local shows up under "yesterday" and vanishes from "today's expenses". This app assumes the server and its users share one timezone (a single physical shop), so local-server-time is the correct reference, not UTC.

### Frontend structure
`src/App.tsx` sets up routing: `/login` is public, everything else is nested under `Layout` (`src/components/Layout.tsx`), which renders nothing while `useAuth().initializing` is true and redirects to `/login` once it's false and `employee` is still null. `src/auth/AuthContext.tsx` holds no token at all — the session lives entirely in an httpOnly cookie the frontend can't read (see **Session security**); on mount it calls `GET /auth/me` to find out whether a valid cookie already exists, and `initializing` covers that round-trip so `Layout` doesn't redirect to `/login` before the answer comes back.

`src/api.ts` is the single fetch wrapper: it sends `credentials: "same-origin"` (so the browser attaches the session cookie) and throws `ApiError` on non-2xx responses. It also attaches `X-Shop-Id` from the active laverie stored in `localStorage` (`pressing.activeShopId`, helpers `getStoredShopId`/`storeShopId`) to **both** `api()` and `downloadFile()`, which is what makes the PDF/CSV downloads land in the right laverie too. On any `401` it also dispatches a `window` `auth:unauthorized` `CustomEvent`, which `AuthContext` listens for to clear `employee` — this is what makes a *mid-session* revocation (idle timeout aside, e.g. another admin deactivates you, or your session is pruned) take effect on the very next API call instead of only at the next full page load. All pages call `api()` directly (no data-fetching library / cache layer) — each page does its own `useEffect` + `load()` pattern and re-fetches after mutations rather than updating local state optimistically.

`AuthContext` owns the laverie selection: for an `ADMIN` it loads `GET /shops`, keeps the stored id if it still points at an open laverie, otherwise falls back to the first active one, and exposes `shops`/`activeShopId`/`selectShop`/`refreshShops`. For any other role it pins `activeShopId` to `employee.shopId` and clears the stored one, so a leftover selection from a previous admin session can't leak into a gérant's requests. `Layout.tsx` renders the switcher (owner only) or a read-only laverie badge (staff), and remounts the routed page with `<Outlet key={activeShopId ?? "all"} />` — the key swap is what makes a switch re-run every page's mount effect, so no page has to subscribe to the selection itself. `Shops.tsx` (`/laveries`, ADMIN only) is the CRUD screen; the server refuses to close the last open laverie, so the list can never become empty. When the owner is on "Toutes les laveries", `Orders.tsx` adds a `Laverie` column, since two laveries would otherwise show two identical-looking `CMD-2026-0001` references. Writes in that state are refused by the server (`SHOP_NOT_SELECTED`) and surfaced as-is by `ApiError`.

`AuthProvider` also auto-logs-out after 5 minutes of inactivity (`IDLE_TIMEOUT_MS` in `AuthContext.tsx`), tracked via `mousemove`/`keydown`/`click`/`scroll`/etc. listeners reset on each event. Unlike when this was first built, `logout()` now actually revokes the session server-side (see below), so this is a real expiry, not just a client-side redirect.

Role gating on the frontend (e.g. hiding the "Employés" nav link or the article-creation form for non-managers) is presentation-only; the actual enforcement is server-side in `authorize(...)`.

Toasts (`src/components/ToastContext.tsx`, mounted once in `App.tsx`) are the app's only success/error feedback channel outside of inline form validation — call `useToast().showToast(message, "success" | "error")` after a mutation resolves. Sorting comes in two unrelated flavors: `useSortableData` (`src/useSortableData.ts`) sorts an already-fully-loaded array client-side (used by Articles/Stock/Expenses/Employees, none of which paginate), while Clients/Orders sort server-side via `sortBy`/`sortDir` query params (see below) since sorting only the current page client-side would be misleading. Both drive the same `th.sortable` / `.sort-arrow` markup, so don't assume every sortable header behaves the same way underneath.

The layout collapses to a top bar with a hamburger toggle (`.mobile-nav-toggle`, `nav-open` class on `.sidebar`) below 768px — see the `@media (max-width: 768px)` block in `index.css`. `Layout.tsx` closes the menu on every route change via a `useLocation()`-keyed effect, so it doesn't stay open after navigating.

**Pagination is opt-in per request, not a blanket API change.** `GET /clients` and `GET /orders` respond with a plain array when called with no `page` param (used by things that need the *entire* list, like the client `<select>` in the order-creation form) and with `{ items, total, page, pageSize }` when `page` is present (used by the Clients/Orders list pages themselves). If you add a new caller of either endpoint, check which shape you're getting back — it depends entirely on whether you passed `page`, and TypeScript won't catch a mismatch since both routes are hand-typed on the frontend per call site.

### Session security
Auth went through two designs. The current one:

- **Cookie, not localStorage.** `POST /auth/login` sets an httpOnly, `SameSite=Lax` cookie (`pressing_session`, see `SESSION_COOKIE` in `middleware/auth.ts`) containing a JWT whose only claim is `{ sessionId }`. The frontend never sees the token value, which is the point — an XSS payload can no longer read it out of `localStorage`. `authenticate` also still accepts `Authorization: Bearer <token>` as an equivalent alternative path, purely so backend tests and any future non-browser API client don't need a cookie jar; the browser app itself only ever uses the cookie.
- **Revocable sessions, verified fresh on every request.** Each login creates a `Session` row; the JWT's `sessionId` just points at it. `authenticate` looks up that row (joined to `Employee`) on *every* request and builds `req.auth` from the live DB record — role, name, `active` — never from the JWT's own claims (which carry nothing but the id anyway). Deleting the `Session` row is what "logging someone out" *means* here: `POST /auth/logout` deletes the caller's own row; deactivating an employee (`PUT /employees/:id/active` with `active: false`) and resetting their password (`PUT /employees/:id/password`) both delete *all* of that employee's sessions. In every case the effect is immediate — no waiting out the token's 12h lifetime, which is exactly the gap this replaced (previously the JWT payload was trusted as-is and nothing was revocable). There's no scheduled cleanup job for expired sessions; `POST /auth/login` opportunistically deletes rows older than the session lifetime whenever it runs, which keeps the table bounded without needing a cron job.
- **Brute-force protection, two layers.** Per-account: `Employee.failedLoginAttempts`/`lockedUntil` — 5 wrong passwords locks that account for 15 minutes (`MAX_FAILED_ATTEMPTS`/`LOCKOUT_MINUTES` in `routes/auth.ts`), returned as `423`, and a *correct* password during the lockout window still gets `423`, not `200`. A successful login resets the counter. Per-IP: `express-rate-limit` on `POST /auth/login` (20/15min) as coarse defense-in-depth against spraying many different accounts from one source — this is intentionally the *secondary* mechanism; the account lockout is what tests actually exercise. The IP limiter is skipped when `NODE_ENV=test` because its in-memory counter isn't reset by the per-test DB truncation and would otherwise trip partway through a full `vitest run`.
- **Password policy and forced rotation.** `src/password.ts` is the single source of truth: 12 characters minimum, 128 maximum (bcrypt ignores anything past 72 bytes). It is applied when an admin creates an employee, when an admin resets a password, and when a user changes their own password via `POST /auth/change-password`. Login deliberately accepts any non-empty password so an account created before the policy can still log in once and upgrade. `Employee.mustChangePassword` is set by the production seed, by an admin reset, and by `seed.ts` for the legacy `admin@pressing.local` account; `authenticate` then blocks every route except `/auth/me`, `/auth/logout` and `/auth/change-password` with `403 { code: "PASSWORD_CHANGE_REQUIRED" }`, and the SPA redirects to `/change-password`.
- **No separate CSRF token.** `SameSite=Lax` already blocks the cookie from being attached to cross-site `POST`/`PUT`/`DELETE` requests (it only rides along on top-level cross-site `GET` navigation), which covers CSRF for every state-changing route in this app without extra machinery. This reasoning holds as long as mutations stay off `GET` — don't add a mutating `GET` route.
- **Same-origin by construction, in dev and in prod.** In dev the browser only ever talks to `:5173` (Vite's `/api` proxy to `:4000`); in production `app.ts` serves the client's static build itself (see **Deployment** below). Either way the browser sees one origin, so the cookie "just works" with no CORS/`credentials` configuration needed — this app deliberately avoids ever having the API and the frontend live on two different origins, specifically to sidestep cross-origin cookie complexity.

### Deployment
There's a single deployment model, all gated on `NODE_ENV=production`:

- `app.ts` mounts `express.static(client/dist)` plus a catch-all `GET *` that serves `client/dist/index.html` (for React Router's client-side routes), but only after every `/api/*` router — and after a JSON 404 handler mounted at `/api` — so an unmatched API path 404s as JSON instead of falling through to the SPA fallback and coming back as HTML.
- `index.ts` refuses to start if `JWT_SECRET` is unset or still equal to the placeholder in `.env.example` — a copy-pasted dev `.env` deployed as-is fails loudly instead of silently signing tokens with a known secret.
- `app.set("trust proxy", ...)` from `TRUST_PROXY` (defaults to 1 in production, false elsewhere) so the real client IP/protocol (not the reverse proxy's) is what the login rate limiter and the `Secure` cookie check see. A wrong value is what makes `X-Forwarded-For` spoofable, hence the explicit override.
- The session cookie's `Secure` flag means the app **only works over HTTPS** in production — there's no dev-mode bypass, so it must sit behind a TLS-terminating reverse proxy or hosting platform.
- `DATABASE_URL` must point at a persistent disk/volume — SQLite is a file, and several low-cost hosts wipe the filesystem on every redeploy/restart, which would silently reset the shop's entire database.
- A final `app.use((err, req, res, next) => ...)` error handler returns JSON for anything reaching `next(err)` (e.g. an uncaught Prisma error) — without it, Express's default handler returns an HTML error page, which every frontend caller would fail to parse as JSON.

Build/run: `npm run build` in both `client/` and `server/`, then `npx prisma migrate deploy` and `node dist/index.js` from `server/` with the env vars above set. See the root [README.md](README.md) for the full walkthrough.

**Containerized deploy (Railway).** The root `Dockerfile` builds `client/dist` in one stage, compiles the server in a second (full deps, `tsc`), and ships a third runtime stage that installs **production dependencies only** (`npm ci --omit=dev`) plus `client/dist` and `server/dist`, so the `path.join(__dirname, "..", "..", "client", "dist")` lookup in `app.ts` resolves the same way as a bare `server/dist/index.js` run. `prisma` and `tsx` are declared as production dependencies because the container migrates and seeds itself at startup. The `CMD` runs `npx prisma migrate deploy`, then the idempotent seed, then `node dist/index.js`. The process runs as the unprivileged `node` user via `su-exec`; the only root step is a `chown` of `/data`, because Railway volumes are created owned by root and SQLite could not otherwise open `prod.db`. `railway.json` points Railway at the Dockerfile builder and the `/api/health` route for its healthcheck. This setup needs a Railway volume mounted at `/data` with `DATABASE_URL=file:/data/prod.db` — SQLite on Railway's default ephemeral container disk would be wiped on every redeploy. Full step-by-step in the root [README.md](README.md#sur-railway-avec-un-nom-de-domaine-recommandé).

### Cross-cutting: status/role/method vocabularies
Because these are strings end-to-end (not DB enums), the three fixed vocabularies are duplicated in three places and must be kept consistent by hand:
- `OrderStatus`: RECU, EN_TRAITEMENT, PRET, LIVRE, ANNULE
- `Role`: ADMIN, GERANT, CAISSIER
- `PaymentMethod`: ESPECES, CARTE, MOBILE_MONEY
- `Article.category` (nullable): Lavage, Nettoyage à sec, Repassage
- `StockMovement.type`: ENTREE, SORTIE
- `Expense.category` (nullable): Fournitures, Salaires, Loyer, Électricité, Eau, Transport, Maintenance, Autre

Defined in `client/src/types.ts` (TS unions + display-label maps) and re-validated via zod enums in the matching `server/src/routes/*.ts` file.
