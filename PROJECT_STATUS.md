# Project Status — Construction Inventory Management System

> **Current Phase:** Task 11C — Final Code-Level Security and Inventory Integrity Audit  
> **Status:** Complete (suitable for controlled client demonstration; not production-ready)  
> **Last Updated:** 2026-12-23  
> **Modules Implemented:** Complete Full-Stack Construction Material Inventory System (in-memory demo architecture) + Reports & CSV/Excel exports + Auth, RBAC, Rate Limiting, Strict CORS, Site Assignments, Supervisor UI, E2E QA, Demo Guide & Final Audit

---

## 1. Directory & Environment Inspection

### Existing Workspace Findings

- **Directory:** `c:\projects\Inventory-management`
- **Existing Application / Starter Project:** **None.** The directory was completely empty (no source files, no `package.json`, no `.git` repository).
- **Master Requirements Document:** **Not found** inside the workspace. Architecture below is designed for a standard multi-site **construction inventory management system** covering materials, units, vendors, purchase orders, goods receipt notes (GRNs), sites/stores, stock ledger movements, inter-site transfers, vendor billing, audit logging, and role-based access control. If a separate master specification exists, share it before Task 02 so any domain-specific requirements (e.g., GST/tax rules, BOQ tracking, batch/heat numbers, offline mobile sync, multi-company tenancy) can be folded in.

### Development Environment Audit

| Tool / Runtime            | Status      | Version / Details                                       |
| :------------------------ | :---------- | :------------------------------------------------------ |
| OS                        | Installed   | Windows (PowerShell 5.1)                                |
| Node.js                   | Installed   | `v24.21.0` (`C:\Program Files\nodejs\node.exe`)         |
| npm / npx                 | Installed   | `11.19.0`                                               |
| corepack                  | Installed   | `0.36.0`                                                |
| Git                       | Installed   | `2.56.0.windows.2` (`C:\Program Files\Git\cmd\git.exe`) |
| pnpm / yarn / bun         | Not found   | Not on `PATH`                                           |
| Python                    | Unavailable | `python.exe` not accessible (system stub/alias)         |
| Docker                    | Not found   | Not on `PATH` and not in `C:\Program Files\Docker`      |
| PostgreSQL (`psql`)       | Not found   | Not on `PATH` and not in `C:\Program Files\PostgreSQL`  |
| MySQL / MariaDB / MongoDB | Not found   | Not in `C:\Program Files`                               |
| SQLite / .NET / Go / Java | Not found   | Not on `PATH`                                           |

---

## 2. Recommended Technology Stack

| Layer                   | Selection                                                                                                                                                        |
| :---------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Language & Monorepo** | TypeScript (strict mode) + **npm workspaces** (`apps/*`, `packages/*`)                                                                                           |
| **Frontend**            | **React 19 + Vite + TypeScript + Tailwind CSS** (with Radix/shadcn-style accessible primitives), **TanStack Query**, **React Router**, **React Hook Form + Zod** |
| **Backend**             | **Node.js 24 + Fastify 5 + TypeScript + Zod** (modular monolith)                                                                                                 |
| **Database**            | **PostgreSQL 16+**                                                                                                                                               |
| **ORM & Migrations**    | **Drizzle ORM + `drizzle-kit`** (explicit SQL-first migrations)                                                                                                  |
| **Decimal Arithmetic**  | `decimal.js` in app layer + PostgreSQL `NUMERIC` columns (never IEEE-754 floats)                                                                                 |
| **Authentication**      | Argon2id password hashing + short-lived JWT access tokens + rotating opaque refresh tokens (hashed in DB, HTTP-only cookies)                                     |
| **Logging & Docs**      | Pino structured logging (built into Fastify) + OpenAPI/Swagger generated from Zod schemas                                                                        |
| **Testing**             | Vitest (unit & API/DB transaction integration tests); Playwright (E2E later)                                                                                     |

---

## 3. Why This Stack Fits a Construction Inventory Application

1. **Matches the Existing Environment:** Node.js `v24.21.0` and npm `11.19.0` are already installed — zero new runtime setup required for application code.
2. **Financial-Grade Stock Integrity (PostgreSQL):** Construction inventory behaves like an accounting ledger (cement bags, TMT steel kg/MT, aggregates in cft/brass, diesel, consumables). PostgreSQL gives strict ACID transactions, row-level locking (`SELECT ... FOR UPDATE`), `NUMERIC` exact precision, foreign-key integrity, partial unique indexes, and `CHECK` constraints (`quantity > 0`, `on_hand_qty >= 0`).
3. **Explicit Transaction Control (Drizzle ORM):** Unlike heavier ORMs that obscure locking semantics, Drizzle maps closely to SQL, making `BEGIN ... SELECT ... FOR UPDATE ... INSERT ledger ... UPDATE balance ... COMMIT` straightforward, auditable, and fast, with zero native engine binaries on Windows.
4. **End-to-End Type & Validation Safety:** Sharing Zod schemas, enums, DTO types, and RBAC permission keys in `@inventory/shared` keeps purchase orders, GRNs, stock transfers, bills, and UI forms strictly synchronized.
5. **Fast, Data-Dense Operational UI:** Vite + React + TanStack Query excels at multi-site ERP dashboards (paginated ledgers, searchable material catalogs, multi-line PO/GRN forms, approval queues, printable challans) without SSR overhead for an authenticated internal app. Responsive Tailwind layouts support both office desktops and site engineers on tablets/phones.
6. **Right-Sized Architecture (Modular Monolith):** Keeps domain boundaries clean inside `apps/api/src/modules/*` while preserving single-database ACID transactions across purchasing, inventory, sites, and billing — avoiding premature microservices complexity.

---

## 4. Project Folder Structure

```text
Inventory-management/
├── .editorconfig
├── .env.example
├── .gitignore
├── docker-compose.yml              # Optional local PostgreSQL 16 setup
├── package.json                    # npm workspaces root config
├── tsconfig.base.json              # Strict shared TypeScript compiler config
├── PROJECT_STATUS.md
├── docs/
│   └── adr/                        # Future Architecture Decision Records
├── packages/
│   └── shared/                     # @inventory/shared
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts
│           ├── constants/          # Roles, permissions, movement & status enums
│           ├── schemas/            # Shared Zod validation schemas
│           └── types/              # Shared API request/response DTO types
└── apps/
    ├── api/                        # @inventory/api (Fastify modular monolith)
    │   ├── package.json
    │   ├── tsconfig.json
    │   └── src/
    │       ├── config/             # Env validation & typed configuration
    │       ├── db/
    │       │   ├── schema/         # Drizzle table definitions per domain
    │       │   └── migrations/     # Generated SQL migrations
    │       ├── lib/                # Decimal math, error classes, pagination helpers
    │       ├── plugins/            # db, auth, rbac, cors, helmet, error handler
    │       └── modules/            # Future domain modules (auth, users, sites,
    │                               # materials, vendors, purchasing, inventory,
    │                               # transfers, billing, audit, reports)
    └── web/                        # @inventory/web (React + Vite)
        ├── package.json
        ├── tsconfig.json
        └── src/
            ├── app/                # Router, providers, app shell, protected routes
            ├── components/         # Reusable UI primitives, tables, modals, forms
            ├── features/           # Feature slices mirroring backend domains
            ├── lib/                # API client, token refresh interceptor, formatters
            └── styles/             # Tailwind CSS entry & design tokens
```

---

## 5. High-Level Application Architecture

```mermaid
flowchart LR
  subgraph Client["Client Layer (Browser / Tablet)"]
    WEB["React 19 + Vite SPA\n(@inventory/web)"]
  end

  subgraph Shared["Shared Contracts"]
    SH["@inventory/shared\n(Zod schemas, enums, RBAC keys, types)"]
  end

  subgraph Server["API Layer (Modular Monolith — @inventory/api)"]
    API["Fastify 5 REST API (/api/v1)"]
    HOOKS["Auth, Site-Scoped RBAC,\nValidation, Rate Limit, Audit"]
    MODS["Domain Modules\n(auth, master data, purchasing,\ninventory ledger, billing, reports)"]
    TX["Transaction & Locking Layer\n(Drizzle + decimal.js)"]
  end

  subgraph Data["Persistence Layer"]
    PG[("PostgreSQL 16+\nACID Ledger + Constraints")]
  end

  WEB -->|"HTTPS JSON + HTTP-only Cookie"| API
  API --> HOOKS --> MODS --> TX --> PG
  SH -.-> WEB
  SH -.-> API
```

**Request Flow:** Client request -> Fastify request ID & logging -> Cookie/JWT verification -> Zod schema validation -> RBAC & site-scope guard -> Domain service (executes DB transaction when mutating state) -> Structured JSON response + audit record.

---

## 6. Conceptual Database Entities & Relationships

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ SITES : operates
  USERS ||--o{ USER_ROLES : has
  ROLES ||--o{ USER_ROLES : assigned
  ROLES ||--o{ ROLE_PERMISSIONS : grants
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : included_in
  USERS ||--o{ USER_SITE_ASSIGNMENTS : scoped_to
  SITES ||--o{ USER_SITE_ASSIGNMENTS : allows
  USERS ||--o{ REFRESH_TOKENS : owns

  MATERIAL_CATEGORIES ||--o{ MATERIALS : classifies
  UNITS ||--o{ MATERIALS : base_unit
  MATERIALS ||--o{ MATERIAL_UNIT_CONVERSIONS : converts
  UNITS ||--o{ MATERIAL_UNIT_CONVERSIONS : alt_unit

  SITES ||--o{ STOCK_BALANCES : holds
  MATERIALS ||--o{ STOCK_BALANCES : tracked_in
  SITES ||--o{ STOCK_MOVEMENTS : records
  MATERIALS ||--o{ STOCK_MOVEMENTS : moved_in

  VENDORS ||--o{ PURCHASE_ORDERS : receives
  SITES ||--o{ PURCHASE_ORDERS : delivered_to
  PURCHASE_ORDERS ||--|{ PURCHASE_ORDER_ITEMS : contains
  MATERIALS ||--o{ PURCHASE_ORDER_ITEMS : ordered

  PURCHASE_ORDERS ||--o{ GOODS_RECEIPTS : fulfilled_by
  SITES ||--o{ GOODS_RECEIPTS : received_at
  GOODS_RECEIPTS ||--|{ GOODS_RECEIPT_ITEMS : contains

  SITES ||--o{ STOCK_TRANSFERS : source_site
  SITES ||--o{ STOCK_TRANSFERS : destination_site
  STOCK_TRANSFERS ||--|{ STOCK_TRANSFER_ITEMS : contains

  SITES ||--o{ MATERIAL_ISSUES : issued_from
  MATERIAL_ISSUES ||--|{ MATERIAL_ISSUE_ITEMS : contains

  VENDORS ||--o{ VENDOR_BILLS : bills
  GOODS_RECEIPTS ||--o{ VENDOR_BILLS : matched_to
  VENDOR_BILLS ||--|{ VENDOR_BILL_ITEMS : contains

  USERS ||--o{ AUDIT_LOGS : performs
```

### Core Entity Groups

- **Identity & Access:** `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_site_assignments`, `refresh_tokens`, `audit_logs`
- **Master Data:** `organizations` (optional single/multi-entity root), `sites` (projects/yards/central store), `material_categories`, `units`, `materials`, `material_unit_conversions`, `vendors`
- **Procurement:** `purchase_requisitions` (optional phase), `purchase_orders`, `purchase_order_items`, `goods_receipts` (GRN), `goods_receipt_items`
- **Inventory Ledger (Core Source of Truth):** `stock_movements` (immutable append-only), `stock_balances` (transactional current projection per `site_id + material_id`), `material_issues`, `material_issue_items`, `stock_transfers`, `stock_transfer_items`, `stock_adjustments`
- **Billing & Finance:** `vendor_bills`, `vendor_bill_items`, `vendor_payments` (3-way matching: PO <-> GRN <-> Vendor Bill)

_Design rule:_ All primary keys use UUIDs (or UUIDv7 when desired); monetary and quantity columns use `NUMERIC(14, 2)` and `NUMERIC(14, 4)` respectively; master records use soft deactivation (`is_active`) rather than hard deletion once referenced by ledger rows.

---

## 7. Proposed API Architecture

- **Style & Versioning:** RESTful JSON API prefixed under `/api/v1` (e.g., `/api/v1/auth`, `/api/v1/sites`, `/api/v1/materials`, `/api/v1/purchase-orders`, `/api/v1/goods-receipts`, `/api/v1/stock-movements`, `/api/v1/transfers`, `/api/v1/vendor-bills`).
- **Naming Conventions:** Plural kebab-case resource nouns; state-changing workflow actions as explicit sub-resources (`POST /purchase-orders/:id/approve`, `POST /goods-receipts/:id/post`, `POST /stock-movements/:id/reverse`).
- **Pagination & Filtering:** Consistent query params (`page`, `limit` capped at 100, `sort`, `q`, `siteId`, `fromDate`, `toDate`, `status`) returning `{ data: [...], meta: { page, limit, total, totalPages } }`.
- **Standard Error Envelope:**
  ```json
  {
    "error": {
      "code": "INSUFFICIENT_STOCK",
      "message": "Available stock at Site A is 12.0000 BAG; requested 20.0000 BAG.",
      "details": {},
      "requestId": "req_01J..."
    }
  }
  ```
- **Idempotency:** Write endpoints that post stock movements or bills require an `Idempotency-Key` header (persisted with unique constraint) to prevent duplicate postings from flaky site mobile connections or double-clicks.
- **Documentation & Health:** Auto-generated OpenAPI 3.1 schema (`/api/v1/docs` in non-production) plus `/health/live` and `/health/ready` (DB connectivity check).

---

## 8. Transactional Stock Movement Strategy

Inventory corruption is the #1 failure mode of construction ERP systems. Stock changes will follow strict double-entry/ledger invariants:

1. **Append-Only Immutable Ledger (`stock_movements`):**
   - Posted movements are **never updated or deleted**.
   - Every movement stores: `id`, `site_id`, `material_id`, `movement_type` (`OPENING`, `GRN_IN`, `ISSUE_OUT`, `TRANSFER_OUT`, `TRANSFER_IN`, `RETURN_IN`, `RETURN_OUT`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `REVERSAL`), `quantity_delta` (signed, in **base unit**), `unit_cost`, `reference_type`, `reference_id`, `idempotency_key`, `created_by`, `created_at`.
   - Corrections create an explicit **reversal entry** referencing the original `reversed_movement_id`, plus a new correcting entry if needed.

2. **Materialized Current Balance (`stock_balances`):**
   - Unique key: `(site_id, material_id)` holding `on_hand_qty NUMERIC(14,4)`, `avg_unit_cost NUMERIC(14,4)`, `version`, `updated_at`.
   - Database `CHECK (on_hand_qty >= 0)` enforces non-negative stock at the storage layer (preventing silent bugs).

3. **Atomic Transaction + Deadlock-Free Locking:**
   - Every posting operation runs inside a **single PostgreSQL transaction**:
     1. Validate `idempotency_key` (return existing result if already processed).
     2. Convert line quantities to the material's **base unit** using `material_unit_conversions` and `decimal.js`.
     3. Sort target `(site_id, material_id)` pairs deterministically in ascending order (prevents deadlocks during multi-item transfers/issues).
     4. Upsert missing `stock_balances` rows (`ON CONFLICT DO NOTHING`) and lock all affected rows with `SELECT ... FOR UPDATE`.
     5. Verify `on_hand_qty + quantity_delta >= 0` for outbound movements; otherwise roll back with `409 INSUFFICIENT_STOCK`.
     6. Update weighted-average cost on inbound receipts (`GRN_IN` / `OPENING`).
     7. Insert immutable `stock_movements` rows, update `stock_balances`, update parent document status (e.g., `GRN -> POSTED`), and write an `audit_logs` record.
     8. `COMMIT`. Any error triggers an automatic `ROLLBACK`.

4. **Inter-Site Transfers:**
   - Supports two-step workflow (`DRAFT -> DISPATCHED -> RECEIVED`, or `CANCELLED`) using an in-transit state so stock leaving Site A is immediately deducted while Site B only receives confirmed quantities (handling shortage/damage discrepancies explicitly instead of losing stock in transit).

---

## 9. Authentication & Role-Based Access Control (RBAC)

### Authentication

- **Password Storage:** Argon2id with per-user salt and strong memory/time parameters.
- **Session Model:**
  - Short-lived **JWT access token** (~15 min) containing `sub` (user ID), `sessionId`, and minimal metadata — sent via `Authorization: Bearer` header or HTTP-only cookie.
  - Long-lived **opaque rotating refresh token** (7 days), stored **SHA-256 hashed** in `refresh_tokens`, delivered in `HttpOnly; SameSite=Lax; Secure` cookie (with `Secure=false` only on localhost dev).
  - Rotation detects reuse: if a revoked refresh token is presented, revoke the entire token family for that user session.
- **Account Security:** Rate limiting on `/auth/login` and `/auth/refresh`, login attempt tracking, account deactivation immediately revokes active refresh tokens.

### Authorization (Permission + Site-Scoped RBAC)

- Permissions are granular strings (e.g., `sites:read`, `materials:write`, `po:create`, `po:approve`, `grn:post`, `stock:issue`, `stock:transfer`, `stock:adjust`, `bills:create`, `bills:approve`, `reports:export`, `users:manage`).
- Roles bundle permissions (initial baseline roles — customizable in DB):
  - **Super Admin / Owner:** Full org access, user/role management, approvals, audit logs.
  - **Procurement Manager:** Vendors, PO creation/approval, 3-way bill review.
  - **Storekeeper:** GRN posting, material issue, dispatch/receive transfers, stock counts at **assigned sites only**.
  - **Site Engineer:** View assigned site stock, submit material requests/issues.
  - **Accountant:** Vendor bills, payment recording, cost/valuation reports.
  - **Auditor / Viewer:** Read-only across ledgers, documents, and audit logs.
- **Site Scoping:** Every non-global query/mutation checks `user_site_assignments` unless the user holds a global scope permission (e.g., `scope:all_sites`).
- **Segregation of Duties:** Backend rules enforce that critical documents (e.g., PO approvals, stock adjustments, vendor bills) cannot be approved by the same user who created them (configurable policy).
- **Enforcement:** Frontend hides unauthorized actions for UX, while **backend Fastify route guards** are the sole security boundary.

---

## 10. Completed Setup (Task 01)

- [x] Inspected `c:\projects\Inventory-management` (confirmed empty directory, no existing app or `.git` repo)
- [x] Audited installed tools/runtimes (Node.js `v24.21.0`, npm `11.19.0`, Git `2.56.0`; flagged missing PostgreSQL/Docker/Python)
- [x] Selected and documented technology stack and rationale
- [x] Designed scalable monorepo folder structure, high-level architecture, conceptual ER diagram, API architecture, transactional stock ledger model, and auth/RBAC design
- [x] Initialized workspace configuration (`package.json`, `tsconfig.base.json`, `.gitignore`, `.editorconfig`, `.env.example`, `docker-compose.yml`)
- [x] Initialized package manifests (`apps/api`, `apps/web`, `packages/shared`) and directory skeleton (`.gitkeep` placeholders)
- [x] Initialized Git repository (`git init`)
- [x] Created `PROJECT_STATUS.md`

### Intentionally Deferred (Per Task 01 Scope)

- No npm packages installed yet (no network needed for Task 01; dependencies will be installed in Task 02 once stack/database approach is confirmed).
- No database schema/migrations written yet.
- No business/inventory modules implemented (materials, sites, purchasing, stock movements, billing, etc.).

---

## 11. Prerequisites / Open Decisions Before Task 02

1. **PostgreSQL Setup:** Neither PostgreSQL nor Docker Desktop is currently installed locally. Before database migrations run in Task 02, choose one:
   - Install **PostgreSQL 16+** locally on Windows, OR
   - Install **Docker Desktop** and run `docker compose up -d postgres`, OR
   - Use a hosted PostgreSQL instance (e.g., Neon, Supabase, RDS) and put its connection string in `.env`.
2. **Master Requirements Check:** If you have a separate master requirements document (tax/GST, multi-company, BOQ/WBS tracking, equipment/machinery rentals, batch/serial tracking, offline mobile support), share it before Task 02.

---

## 12. Recommended Next Task (Historical — From Task 01)

Superseded by Task 02A below.

---

## 13. Task 02A Development Report — Workspace Dependencies & Project Foundation

**Status:** Complete  
**Database Status:** PostgreSQL remains the planned database. No other database system was installed; no tables or migrations were created; Docker was not assumed.  
**Scope Check:** No inventory dashboard, material, supplier, warehouse, purchase, stock, authentication, or billing modules were implemented.

### 13.1 Dependencies Installed & Exact Resolved Versions

**Root (`construction-inventory-management`) — `devDependencies`:**

| Package                  | Version   | Purpose                                                                        |
| :----------------------- | :-------- | :----------------------------------------------------------------------------- |
| `typescript`             | `5.9.3`   | Compiler (`~5.9.3` pinned for `typescript-eslint` `<6.1.0` peer compatibility) |
| `@types/node`            | `24.19.5` | Matches installed Node.js `v24.21.0`                                           |
| `eslint`                 | `10.17.0` | Flat-config linter                                                             |
| `@eslint/js`             | `10.0.1`  | ESLint recommended JS rules                                                    |
| `typescript-eslint`      | `8.76.0`  | TypeScript ESLint rules & parser                                               |
| `eslint-config-prettier` | `10.2.0`  | Disables conflicting ESLint formatting rules                                   |
| `prettier`               | `3.10.3`  | Code formatter                                                                 |
| `vitest`                 | `5.1.2`   | Unit & API integration test runner                                             |

**Shared Package (`@inventory/shared` — `packages/shared`):**

| Package | Type | Version           |
| :------ | :--- | :---------------- |
| `zod`   | dep  | `4.6.7` (deduped) |

**Backend (`@inventory/api` — `apps/api`):**

| Package                     | Type   | Version                     |
| :-------------------------- | :----- | :-------------------------- |
| `@inventory/shared`         | dep    | `0.1.0` (workspace symlink) |
| `fastify`                   | dep    | `5.12.10`                   |
| `@fastify/swagger`          | dep    | `9.10.0`                    |
| `@fastify/swagger-ui`       | dep    | `6.1.5`                     |
| `fastify-type-provider-zod` | dep    | `7.0.0`                     |
| `pino`                      | dep    | `10.4.0`                    |
| `zod`                       | dep    | `4.6.7`                     |
| `pino-pretty`               | devDep | `13.2.0`                    |
| `tsx`                       | devDep | `4.23.16`                   |

**Frontend (`@inventory/web` — `apps/web`):**

| Package                 | Type   | Version                     |
| :---------------------- | :----- | :-------------------------- |
| `@inventory/shared`     | dep    | `0.1.0` (workspace symlink) |
| `react`                 | dep    | `19.3.1`                    |
| `react-dom`             | dep    | `19.3.1`                    |
| `react-router`          | dep    | `8.5.5`                     |
| `@tanstack/react-query` | dep    | `5.108.9`                   |
| `react-hook-form`       | dep    | `7.94.0`                    |
| `@hookform/resolvers`   | dep    | `7.0.24`                    |
| `zod`                   | dep    | `4.6.7` (deduped)           |
| `vite`                  | devDep | `8.4.5`                     |
| `@vitejs/plugin-react`  | devDep | `6.3.1`                     |
| `tailwindcss`           | devDep | `4.3.5`                     |
| `@tailwindcss/vite`     | devDep | `4.3.5`                     |
| `@types/react`          | devDep | `19.3.4`                    |
| `@types/react-dom`      | devDep | `19.3.0`                    |

_Audit result:_ `267` packages audited, **0 vulnerabilities**.

### 13.2 Workspace Configuration

- `npm workspaces` resolves all 3 packages cleanly (`npm ls --depth=0 --workspaces`):
  - `@inventory/api@0.1.0 -> .\apps\api`
  - `@inventory/shared@0.1.0 -> .\packages\shared`
  - `@inventory/web@0.1.0 -> .\apps\web`
- `@inventory/shared` compiles to `dist/` via `tsconfig.build.json` (excluding `*.test.ts`) and is imported directly by both `@inventory/api` and `@inventory/web`.
- `zod@4.6.7` is deduped across all workspaces.
- Root `package.json` added `"type": "module"` and keeps `"engines": { "node": ">=24.0.0", "npm": ">=11.0.0" }`.
- `.env.example` and `.gitignore` reviewed and retained (no secrets created or committed).

### 13.3 Files Created or Modified

**Modified:**

- `package.json`, `packages/shared/package.json`, `packages/shared/src/index.ts`, `apps/api/package.json`, `apps/web/package.json`, `PROJECT_STATUS.md`

**Created:**

- Lockfile & root tooling: `package-lock.json`, `eslint.config.js`, `.prettierrc.json`, `.prettierignore`
- Build configs: `packages/shared/tsconfig.build.json`, `apps/api/tsconfig.build.json`
- Shared foundation: `packages/shared/src/constants/enums.ts`, `packages/shared/src/constants/permissions.ts`, `packages/shared/src/schemas/common.ts`, `packages/shared/src/types/api.ts`, `packages/shared/src/index.test.ts`
- Backend foundation: `apps/api/src/config/env.ts`, `apps/api/src/lib/logger.ts`, `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/app.test.ts`, `apps/api/vitest.config.ts`
- Frontend foundation: `apps/web/index.html`, `apps/web/vite.config.ts`, `apps/web/src/styles/index.css`, `apps/web/src/lib/env.ts`, `apps/web/src/lib/query-client.ts`, `apps/web/src/app/App.tsx`, `apps/web/src/main.tsx`, `apps/web/src/lib/env.test.ts`, `apps/web/vitest.config.ts`

### 13.4 Development Scripts

- **Run backend independently:** `npm run dev:api` (builds `@inventory/shared`, then runs `tsx watch --env-file-if-exists=../../.env src/server.ts`)
- **Run frontend independently:** `npm run dev:web` (builds `@inventory/shared`, then runs `vite` on port `5173`)
- **Build:** `npm run build` (`build:shared`, `build:api`, `build:web` also available individually)
- **Typecheck:** `npm run typecheck` (builds shared, then runs `tsc --noEmit` across all 3 workspaces)
- **Lint:** `npm run lint` (`eslint .`)
- **Format:** `npm run format` / `npm run format:check`
- **Test:** `npm run test` (builds shared, then runs `vitest run` across all 3 workspaces)

### 13.5 Verification & Test Results

| Check                           | Result | Details                                                                                                                      |
| :------------------------------ | :----- | :--------------------------------------------------------------------------------------------------------------------------- |
| `npm install`                   | PASS   | 0 vulnerabilities                                                                                                            |
| `npm ls --depth=0 --workspaces` | PASS   | All 3 workspaces linked; `@inventory/shared` & `zod` deduped                                                                 |
| `npm run typecheck`             | PASS   | `@inventory/shared`, `@inventory/api`, `@inventory/web` exited `0`                                                           |
| `npm run build`                 | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `344ms`, Tailwind v4 bundled)                                        |
| `npm run lint`                  | PASS   | `eslint .` exited `0` (0 errors, 0 warnings)                                                                                 |
| `npm run test`                  | PASS   | 3/3 test suites, 8/8 tests passed (`shared`: 3, `api`: 3 incl. `/health/live` & OpenAPI 3.1.0 `/api/v1/docs/json`, `web`: 2) |
| `npm run format:check`          | PASS   | All formatted files verified with Prettier `3.10.3`                                                                          |
| `npx tsx --version`             | PASS   | `tsx v4.23.16` runs cleanly on `node v24.21.0`                                                                               |

### 13.6 Errors Encountered & Resolutions

1. **Sandbox network restriction on `npm view` / `npm install` (`ENOTFOUND registry.npmjs.org`):** Resolved by executing only package registry lookups and `npm install` outside the sandbox; all builds, typechecks, lint, and tests ran sandboxed.
2. **TypeScript `7.1.2` vs `typescript-eslint@8.76.0` peer conflict:** `npm view typescript-eslint peerDependencies` reported `typescript: '>=4.8.4 <6.1.0'`. Pinned `typescript` to `~5.9.3` to avoid peer dependency conflicts.
3. **Strict `exactOptionalPropertyTypes: true` error in `apps/api/src/lib/logger.ts` (`TS2769`):** `FastifyServerOptions['logger']` allows `undefined`, which failed assignment to `Fastify({...})` under `exactOptionalPropertyTypes: true`. Fixed by tightening the return type to `NonNullable<FastifyServerOptions['logger']>`.
4. **Prettier warnings in 3 initial files (`logger.ts`, `docker-compose.yml`, `PROJECT_STATUS.md`):** Fixed by running `npm run format`.

### 13.7 Remaining Issues / Notices

- **npm 11 `allowScripts` warning for `esbuild@0.28.2`:** npm warned that `esbuild@0.28.2` has an unapproved postinstall script (`node install.js`). Vite 8, Vitest 5, and `tsx v4.23.16` all executed cleanly; review with `npm install-scripts ls` if you want to approve `esbuild` explicitly.
- **PostgreSQL still not installed locally:** Expected for Task 02A. Required before Task 02B database migrations run.
- **No master requirements document found in workspace:** Same note as Task 01.

### 13.8 Recommended Next Task (Historical — From Task 02A)

Superseded by Task 02B below (client demo uses in-memory storage instead of PostgreSQL for now).

---

## 14. Task 02B Development Report — In-Memory Data Storage Foundation

**Status:** Complete  
**Storage Mode:** Centralized backend **in-memory** data store (demo only; no PostgreSQL, Drizzle, MongoDB, or other database installed or configured).  
**Scope Check:** No material/supplier/warehouse/site management UIs, stock-in/stock-out operations, dashboard, authentication, billing, or PostgreSQL integration were implemented.

### 14.1 New Architecture (Repository-Swappable)

- Business modules and API routes depend only on typed repository interfaces (`CrudRepository<T>`, `StockBalanceReadRepository`, `StockMovementReadRepository`, `DataStore`) defined in `apps/api/src/store/types.ts`.
- A single shared backend store instance (`getDataStore()`) holds all demo data in the Node.js process (not React state).
- `createDataStore()` allows isolated store instances for automated testing.
- Later, PostgreSQL/Drizzle repositories can implement the same interfaces and replace `apps/api/src/store/in-memory-*.ts` without rewriting domain/API logic.
- Centralized error handling (`apps/api/src/plugins/error-handler.ts`) and typed error classes (`apps/api/src/lib/errors.ts`) return a standard `{ error: { code, message, details?, requestId } }` envelope.

### 14.2 In-Memory Store Structure & Collections

| Collection           | Repository Surface                            | Purpose                                                                                                |
| :------------------- | :-------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| `materialCategories` | `CrudRepository<MaterialCategory>`            | Master category records                                                                                |
| `materials`          | `CrudRepository<Material>`                    | Construction materials with explicit `baseUnit` & 4-decimal `reorderLevel`                             |
| `suppliers`          | `CrudRepository<Supplier>`                    | Vendor/supplier records                                                                                |
| `warehouses`         | `CrudRepository<Warehouse>`                   | Central yard / depot locations                                                                         |
| `sites`              | `CrudRepository<Site>`                        | Construction project sites (`ACTIVE` / `ON_HOLD` / `COMPLETED`)                                        |
| `stockBalances`      | `StockBalanceReadRepository` (**read-only**)  | Current balance projection per `(locationType, locationId, materialId)`; **no generic CRUD mutations** |
| `stockMovements`     | `StockMovementReadRepository` (**read-only**) | Append-only movement audit ledger; **no update or delete operations**                                  |

**Key safety guarantees:**

- Unique IDs generated via `node:crypto` `randomUUID()` (duplicate IDs throw `ConflictError`).
- Every read and write uses `structuredClone()` so callers cannot corrupt store state by mutating returned objects.
- Exact fixed-point decimal string arithmetic (`apps/api/src/lib/quantity.ts`, `BigInt` scaled by `10^4`, matching future PostgreSQL `NUMERIC(14,4)`) prevents IEEE-754 floating-point errors.
- `stockBalances` and `stockMovements` are strictly separated; seed-only opening entries are written only through internal `StockLedgerBackingStore.seedOpeningEntry()` during store initialization, never exposed on the public `DataStore` interface.

### 14.3 Demo Seed-Data Details

Seeded **once only** via `loadDemoDataOnce()` (subsequent calls return `false` and make zero changes):

- **6 Material Categories:** Cement & Binders, Steel & Reinforcement, Aggregates & Sand, Bricks & Blocks, Paints & Chemicals, Flooring & Finishes
- **10 Materials** covering **all 9 required units** (`allowUniversalWeightVolumeConversion: false` — no universal density conversion between weight and volume assumed):
  - `bag` (pack): OPC 53 Grade Cement (50kg Bag), PPC Cement (50kg Bag)
  - `metric_tonne` (mass): TMT Rebar Fe-500D 12mm
  - `kg` (mass): Binding Wire 18 SWG
  - `cft` (volume): M-Sand (Plaster Grade)
  - `m3` (volume): Crushed Stone Aggregate 20mm
  - `piece` (count): AAC Block 600x200x150mm
  - `litre` (volume): Exterior Acrylic Primer
  - `sq_ft` (area): Vitrified Floor Tiles 600x600mm
  - `sq_m` (area): SBS Waterproofing Membrane Sheet
- **4 Suppliers**, **2 Warehouses**, **3 Construction Sites**
- **10 Opening `stockBalances` + 10 matching `OPENING` `stockMovements`** (verified exact sum equality)

### 14.4 Data Persistence & Restart Behaviour (Demo Only)

- **Held in server memory only:** All data lives inside the running Fastify Node.js process (`Map` instances).
- **Lost on restart:** Stopping or restarting the backend process wipes all changes and reloads fresh demo seed data (when `LOAD_DEMO_DATA=true`).
- **Shared across users:** All clients connected to the same backend process read from and share the same single backend store instance.
- **Not permanently saved:** Intended strictly for client demonstration; swap in a persistent PostgreSQL repository implementation for production use.

### 14.5 API Endpoints

| Method | Path                          | Purpose                                                                                                                                                                           |
| :----- | :---------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/health/live`                | Liveness check (unchanged)                                                                                                                                                        |
| `GET`  | `/api/v1/system/store-status` | Safe summary metadata (`storageMode: 'in-memory'`, `persistent: false`, `demoDataLoaded`, `initializedAt`, `notice`, and collection counts only — never exposes internal records) |
| `GET`  | `/api/v1/docs/json`           | OpenAPI `3.1.0` schema (non-production)                                                                                                                                           |

### 14.6 Files Created or Modified

**Created:**

- Shared units: `packages/shared/src/constants/units.ts`
- API helpers & error plugin: `apps/api/src/lib/errors.ts`, `apps/api/src/lib/quantity.ts`, `apps/api/src/lib/quantity.test.ts`, `apps/api/src/plugins/error-handler.ts`
- In-memory store layer: `apps/api/src/store/types.ts`, `apps/api/src/store/in-memory-collection.ts`, `apps/api/src/store/in-memory-stock.ts`, `apps/api/src/store/seed-demo.ts`, `apps/api/src/store/index.ts`, `apps/api/src/store/in-memory-store.test.ts`
- System module: `apps/api/src/modules/system/system.service.ts`, `apps/api/src/modules/system/system.routes.ts`

**Modified:**

- `packages/shared/src/schemas/common.ts`, `packages/shared/src/index.ts`
- `apps/api/src/config/env.ts`, `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/app.test.ts`
- `.env.example`, `PROJECT_STATUS.md`

### 14.7 Tests & Actual Verification Results

| Check                  | Result | Details                                                                                                                                                                                                                                       |
| :--------------------- | :----- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0` (strict + `exactOptionalPropertyTypes: true`)                                                                                                                                                               |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `351ms`)                                                                                                                                                                              |
| `npm run lint`         | PASS   | `eslint .` exited `0` (0 errors, 0 warnings)                                                                                                                                                                                                  |
| `npm run test`         | PASS   | **5/5 suites, 17/17 tests passed** (`shared`: 3, `api`: 12 incl. quantity precision, store CRUD/isolation/seed-once/unit coverage/ledger match, `/health/live`, `/api/v1/system/store-status`, 404 error envelope, OpenAPI `3.1.0`; `web`: 2) |
| `npm run format:check` | PASS   | Initial check flagged `in-memory-collection.ts` & `in-memory-stock.ts`; formatted via `npm run format` and re-verified                                                                                                                        |

### 14.8 Known Limitations

- Data is **ephemeral** (lost on every server restart) and scoped to a single Node.js process (no horizontal scaling).
- No stock transaction posting service yet (`stockBalances` and `stockMovements` are read-only outside initial seeding).
- No authentication/RBAC enforcement yet.
- No master data CRUD REST routes or UI pages yet (intentionally deferred per Task 02B scope).
- No new npm dependencies were added (no DB packages installed).

### 14.9 Recommended Next Task (Historical — From Task 02B)

Superseded by Task 03A below.

---

## 15. Task 03A Development Report — Material Category & Material Management APIs

**Status:** Complete  
**Storage Mode:** Existing centralized backend in-memory store (`getDataStore()` / `createDataStore()` for isolated tests). No PostgreSQL, Drizzle, or other database installed.  
**Scope Check:** No supplier, warehouse, site, purchase order, GRN, stock-in/out, transfer, dashboard, authentication, billing, or frontend material screens implemented.

### 15.1 Completed Category Functionality

- Full CRUD (`create`, `list`, `getById`, `update`, `delete`) using thin routes + service module (`apps/api/src/modules/categories/`).
- Fields aligned cleanly to Task 03A: `id`, `name`, `description` (optional), `isActive`, `createdAt`, `updatedAt`.
- Case-insensitive unique category name check on create and update (`409 DUPLICATE_CATEGORY_NAME`).
- Referential delete guard preventing deletion of any category referenced by existing materials (`409 CATEGORY_IN_USE`).
- Supports filtering by `isActive`, search (`q` matching name/description), sorting (`name`, `createdAt`, `updatedAt`), and pagination (`page`, `limit`).

### 15.2 Completed Material Functionality

- Full CRUD (`create`, `list`, `getById`, `update`, `delete`) using thin routes + service module (`apps/api/src/modules/materials/`).
- Fields aligned cleanly to Task 03A: `id`, `materialCode`, `name`, `categoryId`, `unit`, `description` (optional), `reorderLevel` (optional, exact 4-decimal string), `isActive`, `createdAt`, `updatedAt`.
- Reuses existing shared unit definitions (`MEASUREMENT_UNITS` in `packages/shared/src/constants/units.ts` — no duplicates).
- Case-insensitive unique `materialCode` check on create and update (`409 DUPLICATE_MATERIAL_CODE`).
- Validates `categoryId` exists in store (`400 INVALID_CATEGORY_ID`).
- Validates `unit` against supported units (`400 VALIDATION_ERROR` via Zod / `UNSUPPORTED_UNIT` guard in service).
- Rejects negative `reorderLevel` (`400`) and normalizes accepted values to 4-decimal fixed-point strings via `assertNonNegativeQuantity()`.
- Referential delete guard preventing deletion of materials referenced by `stockBalances` or `stockMovements` (`409 MATERIAL_IN_USE`).
- Supports filtering by `categoryId` and `isActive`, search (`q` matching `name` or `materialCode`), sorting (`name`, `materialCode`, `createdAt`, `updatedAt`), and pagination (`page`, `limit`).

### 15.3 API Endpoints

| Method   | Path                     | Success                | Errors              |
| :------- | :----------------------- | :--------------------- | :------------------ |
| `GET`    | `/api/v1/categories`     | `200` paginated list   | `400`               |
| `GET`    | `/api/v1/categories/:id` | `200` category         | `400`, `404`        |
| `POST`   | `/api/v1/categories`     | `201` created category | `400`, `409`        |
| `PATCH`  | `/api/v1/categories/:id` | `200` updated category | `400`, `404`, `409` |
| `DELETE` | `/api/v1/categories/:id` | `204` no content       | `400`, `404`, `409` |
| `GET`    | `/api/v1/materials`      | `200` paginated list   | `400`               |
| `GET`    | `/api/v1/materials/:id`  | `200` material         | `400`, `404`        |
| `POST`   | `/api/v1/materials`      | `201` created material | `400`, `409`        |
| `PATCH`  | `/api/v1/materials/:id`  | `200` updated material | `400`, `404`, `409` |
| `DELETE` | `/api/v1/materials/:id`  | `204` no content       | `400`, `404`, `409` |

### 15.4 Request & Response Validation Details

- Shared Zod schemas added in `packages/shared/src/schemas/categories.ts` and `packages/shared/src/schemas/materials.ts` (exported from `@inventory/shared`).
- `booleanQuerySchema` safely parses `'true' | 'false'` query strings instead of `z.coerce.boolean()`.
- `updateCategorySchema` and `updateMaterialSchema` require at least one field.
- `materialUnitSchema` reuses `z.enum(MEASUREMENT_UNITS)`.
- `reorderLevel` reuses `decimalStringSchema` (non-negative, up to 4 fractional digits).
- List endpoints return `{ data: [...], meta: { page, limit, total, totalPages } }` via reusable `apps/api/src/lib/pagination.ts`.

### 15.5 Repository Changes & Demo Data

- Extended `CrudRepository<T>` (`apps/api/src/store/types.ts` & `in-memory-collection.ts`) with reusable `findAll(predicate)` and `findOne(predicate)` returning cloned snapshots.
- Aligned `MaterialCategory` (removed unused mandatory `code`; optional `description`) and `Material` (`materialCode`, `unit`, optional `description`, optional `reorderLevel`) across store types, `seed-demo.ts`, and store tests to match the Task 03A API contract cleanly.
- Kept `stockBalances` and `stockMovements` strictly read-only on the public `DataStore` interface (untouched).
- Verified all 10 seeded materials reference valid seeded categories and demo seed data loads once only.

### 15.6 Files Created or Modified

**Created:**

- `packages/shared/src/schemas/categories.ts`, `packages/shared/src/schemas/materials.ts`
- `apps/api/src/lib/pagination.ts`
- `apps/api/src/modules/categories/categories.service.ts`, `apps/api/src/modules/categories/categories.routes.ts`, `apps/api/src/modules/categories/categories.test.ts`
- `apps/api/src/modules/materials/materials.service.ts`, `apps/api/src/modules/materials/materials.routes.ts`, `apps/api/src/modules/materials/materials.test.ts`

**Modified:**

- `packages/shared/src/index.ts`
- `apps/api/src/store/types.ts`, `apps/api/src/store/in-memory-collection.ts`, `apps/api/src/store/seed-demo.ts`, `apps/api/src/store/in-memory-store.test.ts`
- `apps/api/src/app.ts`, `PROJECT_STATUS.md`

### 15.7 Automated Test & Verification Results

| Check                  | Result | Details                                                                                                                                            |
| :--------------------- | :----- | :------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                  |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `406ms`)                                                                                   |
| `npm run lint`         | PASS   | `eslint .` exited `0` (0 errors, 0 warnings)                                                                                                       |
| `npm run test`         | PASS   | **7/7 suites, 25/25 tests passed** (`shared`: 3, `api`: 20 incl. 3 category API tests + 5 material API tests + store/quantity/app tests, `web`: 2) |
| `npm run format:check` | PASS   | Initial check flagged 4 files; formatted with `npm run format` and re-verified                                                                     |

### 15.8 Known Issues & Limitations

- Data remains **in-memory only** (lost on server restart; shared across users in the single backend process).
- Seeded materials are referenced by opening stock balances/movements, so deleting seeded materials intentionally returns `409 MATERIAL_IN_USE` (deactivate via `PATCH { isActive: false }` instead).
- No suppliers, warehouses, sites, auth/RBAC, stock transactions, or frontend UI screens yet.
- `PATCH` omits clearing optional fields back to `undefined` (setting empty string `""` works; explicit `null` clearing can be added if needed).

### 15.9 Recommended Next Task (Historical — From Task 03A)

Superseded by Task 03B below.

---

## 16. Task 03B Development Report — Supplier, Warehouse & Construction Site APIs

**Status:** Complete  
**Storage Mode:** Existing centralized backend in-memory store (`getDataStore()` / `createDataStore()` for isolated tests). No PostgreSQL, Drizzle, or other database installed.  
**Scope Check:** No purchase orders, goods receiving, stock-in/out, stock transfers, consumption, wastage, dashboard, frontend screens, authentication, billing, or supplier invoices/payments implemented.

### 16.1 Pre-Implementation Verification

- Reviewed Task 03A category/material services & tests, `CrudRepository<T>`, `paginate()`, `AppError`/`ConflictError`/`NotFoundError`, `booleanQuerySchema`, `paginationMetaSchema`, and `seed-demo.ts`.
- Added missing Task 03A test coverage: updating a material to a non-existent `categoryId` (`400 INVALID_CATEGORY_ID`) in `apps/api/src/modules/materials/materials.test.ts`, and verifying all seeded `stockBalances` reference valid seeded warehouses/sites and materials in `apps/api/src/store/in-memory-store.test.ts`.
- Left `stockBalances` and `stockMovements` repositories completely untouched and read-only.

### 16.2 Implemented Modules

1. **Supplier Management (`apps/api/src/modules/suppliers/`):**
   - Full CRUD (`list`, `getById`, `create`, `update`, `delete`).
   - Fields: `id`, `supplierCode`, `name`, `contactPerson?`, `phone`, `email?`, `address?`, `gstNumber?`, `notes?`, `isActive`, `createdAt`, `updatedAt`.
   - Case-insensitive unique `supplierCode` (`409 DUPLICATE_SUPPLIER_CODE`).
   - International-friendly `phoneSchema` validation; email format validation when supplied; `gstNumber` validated as optional trimmed string (`1..32` chars — no invented country-specific regex).
   - Search across `name`, `supplierCode`, and `phone`; `isActive` filter; sort (`name`, `supplierCode`, `createdAt`, `updatedAt`); pagination.
   - Extensible `SupplierReferenceGuard[]` hook on `deleteSupplier()` / `registerSupplierRoutes()` so future purchasing/billing modules can block deletion (`409 SUPPLIER_IN_USE`) without rewriting the service or creating unused placeholder collections now.
2. **Warehouse Management (`apps/api/src/modules/warehouses/`):**
   - Full CRUD (`list`, `getById`, `create`, `update`, `delete`).
   - Fields: `id`, `warehouseCode`, `name`, `address`, `city?`, `state?`, `pincode?`, `contactPerson?`, `phone?`, `description?`, `isActive`, `createdAt`, `updatedAt`.
   - Case-insensitive unique `warehouseCode` (`409 DUPLICATE_WAREHOUSE_CODE`).
   - Search across `name` and `warehouseCode`; `isActive` filter; sort (`name`, `warehouseCode`, `createdAt`, `updatedAt`); pagination.
   - Referential delete guard blocking deletion if `stockBalances` or `stockMovements` reference the warehouse (`409 WAREHOUSE_IN_USE`).
3. **Construction Site Management (`apps/api/src/modules/sites/`):**
   - Full CRUD (`list`, `getById`, `create`, `update`, `delete`).
   - Fields: `id`, `siteCode`, `name`, `address`, `city?`, `state?`, `pincode?`, `siteManager?`, `contactNumber?`, `startDate?`, `expectedEndDate?`, `status`, `description?`, `createdAt`, `updatedAt`.
   - Lifecycle statuses (`SITE_STATUSES` in `@inventory/shared`): `PLANNED`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `CANCELLED`.
   - Case-insensitive unique `siteCode` (`409 DUPLICATE_SITE_CODE`).
   - Real calendar date validation (`isoDateSchema`) and cross-field check ensuring `expectedEndDate >= startDate` on both create (`400 VALIDATION_ERROR`) and merged update (`400 INVALID_DATE_RANGE`).
   - Search across `name` and `siteCode`; `status` filter; sort (`name`, `siteCode`, `status`, `createdAt`, `updatedAt`); pagination.
   - Referential delete guard blocking deletion if `stockBalances` or `stockMovements` reference the site (`409 SITE_IN_USE`).

### 16.3 API Endpoints

| Method   | Path                     | Success                 | Errors              |
| :------- | :----------------------- | :---------------------- | :------------------ |
| `GET`    | `/api/v1/suppliers`      | `200` paginated list    | `400`               |
| `GET`    | `/api/v1/suppliers/:id`  | `200` supplier          | `400`, `404`        |
| `POST`   | `/api/v1/suppliers`      | `201` created supplier  | `400`, `409`        |
| `PATCH`  | `/api/v1/suppliers/:id`  | `200` updated supplier  | `400`, `404`, `409` |
| `DELETE` | `/api/v1/suppliers/:id`  | `204` no content        | `400`, `404`, `409` |
| `GET`    | `/api/v1/warehouses`     | `200` paginated list    | `400`               |
| `GET`    | `/api/v1/warehouses/:id` | `200` warehouse         | `400`, `404`        |
| `POST`   | `/api/v1/warehouses`     | `201` created warehouse | `400`, `409`        |
| `PATCH`  | `/api/v1/warehouses/:id` | `200` updated warehouse | `400`, `404`, `409` |
| `DELETE` | `/api/v1/warehouses/:id` | `204` no content        | `400`, `404`, `409` |
| `GET`    | `/api/v1/sites`          | `200` paginated list    | `400`               |
| `GET`    | `/api/v1/sites/:id`      | `200` site              | `400`, `404`        |
| `POST`   | `/api/v1/sites`          | `201` created site      | `400`, `409`        |
| `PATCH`  | `/api/v1/sites/:id`      | `200` updated site      | `400`, `404`, `409` |
| `DELETE` | `/api/v1/sites/:id`      | `204` no content        | `400`, `404`, `409` |

### 16.4 Demo Seed-Data Changes

- Preserved all 4 suppliers, 2 warehouses, 3 sites, and 10 matched opening stock balances/movements without duplication.
- Aligned seeded field names (`supplierCode`, `contactPerson`, `warehouseCode`, `siteCode`, `siteManager`, `contactNumber`, `startDate`, `expectedEndDate`, `address`, `state`, `pincode`, `description`) with the Task 03B entity contracts.
- Verified every seeded `stockBalance` references an existing warehouse or construction site and existing material.

### 16.5 Files Created or Modified

**Created:**

- `packages/shared/src/schemas/suppliers.ts`, `packages/shared/src/schemas/warehouses.ts`, `packages/shared/src/schemas/sites.ts`
- `apps/api/src/modules/suppliers/suppliers.service.ts`, `apps/api/src/modules/suppliers/suppliers.routes.ts`, `apps/api/src/modules/suppliers/suppliers.test.ts`
- `apps/api/src/modules/warehouses/warehouses.service.ts`, `apps/api/src/modules/warehouses/warehouses.routes.ts`, `apps/api/src/modules/warehouses/warehouses.test.ts`
- `apps/api/src/modules/sites/sites.service.ts`, `apps/api/src/modules/sites/sites.routes.ts`, `apps/api/src/modules/sites/sites.test.ts`

**Modified:**

- `packages/shared/src/constants/enums.ts` (added `SITE_STATUSES`), `packages/shared/src/schemas/common.ts` (added `phoneSchema`, `isoDateSchema`), `packages/shared/src/index.ts`
- `apps/api/src/store/types.ts`, `apps/api/src/store/seed-demo.ts`, `apps/api/src/store/in-memory-store.test.ts`
- `apps/api/src/modules/materials/materials.test.ts` (added `PATCH` invalid `categoryId` test)
- `apps/api/src/app.ts`, `PROJECT_STATUS.md`

### 16.6 Automated Tests & Actual Results

| Check                  | Result | Details                                                                                                                                                                     |
| :--------------------- | :----- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                           |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `256ms`)                                                                                                            |
| `npm run lint`         | PASS   | `eslint .` exited `0` (0 errors, 0 warnings)                                                                                                                                |
| `npm run test`         | PASS   | **10/10 suites, 39/39 tests passed** (`shared`: 3; `api`: 34 — store: 5, quantity: 3, app: 4, categories: 3, materials: 6, suppliers: 4, warehouses: 4, sites: 5; `web`: 2) |
| `npm run format:check` | PASS   | Initial check flagged 3 files; formatted via `npm run format` and re-verified                                                                                               |

### 16.7 Known Issues & Limitations

- Data remains **in-memory only** (lost on server restart; shared across users in the single backend process).
- Supplier reference guards are wired as extensible callbacks; no purchasing/billing collections exist yet to populate them in production runtime.
- `PATCH` omits explicit `null` clearing for optional fields (updating to a new value works cleanly).
- No stock transaction engine, dashboard, frontend master-data screens, authentication/RBAC, or billing yet.

### 16.8 Recommended Next Task (Historical — From Task 03B)

Superseded by Task 04A below.

---

## 17. Task 04A Development Report — Stock Transaction Engine & Inventory Ledger Foundation

**Status:** Complete  
**Storage Mode:** Existing centralized backend in-memory store (`getDataStore()` / `createDataStore()` for isolated tests). No PostgreSQL, Drizzle, or other database installed.  
**Scope Check:** No purchase orders, goods receiving, supplier invoices/payments, stock transfers, material returns, wastage workflows, dashboard UI, frontend stock screens, authentication, or billing implemented.

### 17.1 Stock Transaction Architecture

- Maintained strict separation between **current balances** (`stockBalances`, read-only on public `DataStore`) and **immutable audit history** (`stockMovements`, append-only & read-only on public `DataStore`).
- Added a dedicated write surface `stockTransactions: StockTransactionWriter` exposing only `applyTransaction(command)` — zero generic CRUD mutation endpoints or methods on balances or movements.
- Added `getById(id)` to `StockBalanceReadRepository` via an internal `balanceKeyById` index.
- Every balance/movement uses `(locationType: 'WAREHOUSE' | 'SITE', locationId)`, making it structurally impossible to reference both a warehouse and a site simultaneously.
- All transactions validate that the material exists and is active (`400 INVALID_MATERIAL_ID` / `409 INACTIVE_MATERIAL`), and that the selected warehouse (`isActive`) or site (`status === 'ACTIVE'`) exists and is active (`400 INVALID_LOCATION_ID` / `409 INACTIVE_LOCATION`).

### 17.2 Transaction Types & Structures

- Added `STOCK_IN` and `STOCK_OUT` to shared `STOCK_MOVEMENT_TYPES` and added `STOCK_DIRECTIONS` (`'IN' | 'OUT'`).
- Implemented three controlled operations:
  - **Stock In** (`movementType: 'STOCK_IN'`, `direction: 'IN'`): creates or increases balance; updates weighted-average unit cost via pure `BigInt` math when `unitCost` is provided.
  - **Stock Out** (`movementType: 'STOCK_OUT'`, `direction: 'OUT'`): decreases balance; rejects insufficient stock (`409 INSUFFICIENT_STOCK`).
  - **Stock Adjustment** (`ADJUSTMENT_IN` / `ADJUSTMENT_OUT`): requires mandatory `reason`; rejects negative resulting balance (`409 INSUFFICIENT_STOCK`).
- Enriched `StockMovement` with `quantity` (positive exact string), `direction` (`IN`/`OUT`), `referenceNumber?`, `reason`, `idempotencyKey?`, and `actorId?` (ready for future authentication integration without enforcing auth today).

### 17.3 API Endpoints

| Method | Path                              | Success                                                                                                                                              | Errors       |
| :----- | :-------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------- | :----------- |
| `POST` | `/api/v1/inventory/stock-in`      | `201` created / `200` idempotent replay                                                                                                              | `400`, `409` |
| `POST` | `/api/v1/inventory/stock-out`     | `201` created / `200` idempotent replay                                                                                                              | `400`, `409` |
| `POST` | `/api/v1/inventory/adjustments`   | `201` created / `200` idempotent replay                                                                                                              | `400`, `409` |
| `GET`  | `/api/v1/inventory/balances`      | `200` paginated list (`materialId`, `locationType`, `warehouseId`, `siteId`, `sort`, `order`, `page`, `limit`)                                       | `400`        |
| `GET`  | `/api/v1/inventory/balances/:id`  | `200` stock balance                                                                                                                                  | `400`, `404` |
| `GET`  | `/api/v1/inventory/movements`     | `200` paginated list (`materialId`, `locationType`, `warehouseId`, `siteId`, `movementType`, `fromDate`, `toDate`, `sort`, `order`, `page`, `limit`) | `400`        |
| `GET`  | `/api/v1/inventory/movements/:id` | `200` stock movement                                                                                                                                 | `400`, `404` |

No `PATCH`, `PUT`, or `DELETE` endpoint exists for balances or movements.

### 17.4 Quantity Precision

- Reused existing fixed-point `BigInt` helpers in `apps/api/src/lib/quantity.ts` (scale = `4`, zero IEEE-754 floats).
- Added `assertPositiveQuantity()` (rejecting `0` and negative values) and `calculateWeightedAverageCost()` (pure `BigInt` half-up rounding to scale `4`).
- Preserves each material's configured base `unit` with no universal weight-to-volume conversions.

### 17.5 Idempotency, Concurrency & Consistency Guarantees

- **Idempotency:** Required on every write via `Idempotency-Key` header or body `idempotencyKey` (`400 IDEMPOTENCY_KEY_MISMATCH` if both provided and differ). Canonical payload is hashed with `SHA-256`. Exact retries return `200` with `idempotentReplay: true` without mutating balances or duplicating movements; reusing a key with a different payload returns `409 IDEMPOTENCY_KEY_CONFLICT`.
- **In-Process Concurrency Control:** `KeyedMutex` FIFO async locks serialize conflicting transactions in deterministic order (`idempotencyKey` lock -> `locationType:locationId:materialId` balance lock). Concurrent stock-out requests execute one at a time and cannot overdraw a balance.
- **Atomic In-Process Commit:** All validations execute before state mutation; balance update, immutable movement append, and idempotency record storage execute synchronously with zero `await` points between writes, preventing partial updates.
- **Single-Process Limitation:** Because this demo uses in-memory storage, transaction serialization and idempotency apply only within the single Node.js process and are lost on server restart. Multi-instance production deployments must move these invariants to PostgreSQL transactions with `SELECT ... FOR UPDATE` and unique constraints on `idempotency_key`.

### 17.6 Dashboard-Ready Summary Services (No UI/Endpoints Yet)

Added `apps/api/src/modules/inventory/inventory-summary.service.ts` providing:

- `getMaterialStockSummary(store, materialId)` (sums strictly within that material's single base unit)
- `getWarehouseStock(store, warehouseId)`
- `getSiteStock(store, siteId)`
- `getTrackedBalanceCount(store)`
- `getLowStockCandidates(store)` (compares each active material's base-unit total against its own `reorderLevel`; never sums across different units)

### 17.7 Files Created or Modified

**Created:**

- `packages/shared/src/schemas/inventory.ts`
- `apps/api/src/modules/inventory/inventory.service.ts`
- `apps/api/src/modules/inventory/inventory-summary.service.ts`
- `apps/api/src/modules/inventory/inventory.routes.ts`
- `apps/api/src/modules/inventory/inventory.test.ts`

**Modified:**

- `packages/shared/src/constants/enums.ts` (`STOCK_IN`, `STOCK_OUT`, `STOCK_DIRECTIONS`)
- `packages/shared/src/index.ts`
- `apps/api/src/lib/quantity.ts`, `apps/api/src/lib/quantity.test.ts`
- `apps/api/src/store/types.ts`, `apps/api/src/store/in-memory-stock.ts`, `apps/api/src/store/index.ts`, `apps/api/src/store/seed-demo.ts`
- `apps/api/src/app.ts`, `PROJECT_STATUS.md`

### 17.8 Automated Tests & Actual Results

| Check                  | Result | Details                                                                                                                                                                                   |
| :--------------------- | :----- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                                         |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `253ms`)                                                                                                                          |
| `npm run lint`         | PASS   | `eslint .` exited `0` (0 errors, 0 warnings)                                                                                                                                              |
| `npm run test`         | PASS   | **11/11 suites, 48/48 tests passed** (`shared`: 3; `api`: 43 — store: 5, quantity: 4, app: 4, categories: 3, materials: 6, suppliers: 4, warehouses: 4, sites: 5, inventory: 8; `web`: 2) |
| `npm run format:check` | PASS   | Initial check flagged 2 files; formatted via `npm run format` and re-verified                                                                                                             |

### 17.9 Known Limitations

- In-memory storage only (lost on server restart; single-process mutex does not coordinate multiple server instances).
- No transfers between warehouses and sites, purchase orders, GRNs, returns, wastage, authentication/RBAC, billing, or frontend UI yet.
- Weighted-average unit cost is tracked on inbound receipts with `unitCost`; outbound movements record the current average cost without FIFO/LIFO lot tracking.

### 17.10 Recommended Next Task (Historical — From Task 04A)

Superseded by Task 04B below.

---

## 18. Task 04B Development Report — Stock Transfer Management

**Status:** Complete  
**Storage Mode:** Existing centralized backend in-memory store (`getDataStore()` / `createDataStore()` for isolated tests). No PostgreSQL, Drizzle, or other database installed.  
**Scope Check:** No purchase orders, goods receiving, supplier invoices/payments, material consumption workflows, returns, wastage, approval workflows, in-transit tracking, dashboard UI, frontend screens, authentication, or billing implemented.

### 18.1 Transfer Architecture & Supported Combinations

- Extended the existing `StockLedgerBackingStore` and `StockTransactionWriter` with `applyTransfer(command)` — zero duplicate stock calculation engines or duplicate balance stores.
- Supports all four immediate completed transfer combinations:
  1. Warehouse → Warehouse
  2. Warehouse → Construction Site
  3. Construction Site → Warehouse
  4. Construction Site → Construction Site
- Added a read-only public `stockTransfers: StockTransferReadRepository` (`list`, `findAll`, `getById`, `count`). Transfer records are created **only** inside `applyTransfer()` and have **no** generic create/update/delete routes or methods.

### 18.2 Transfer Data Model

- Fields: `id`, `transferNumber` (`TRF-000001`, ...), `materialId`, `quantity` (4-decimal exact string), `unit`, `sourceLocationType`, `sourceLocationId`, `sourceWarehouseId?` / `sourceSiteId?` (mutually exclusive), `destinationLocationType`, `destinationLocationId`, `destinationWarehouseId?` / `destinationSiteId?` (mutually exclusive), `reason`, `notes?`, `status: 'COMPLETED'`, `idempotencyKey`, `transferOutMovementId`, `transferInMovementId`, `createdAt`, `actorId?`.
- Transfers are immutable once completed (`status: 'COMPLETED'`).

### 18.3 Paired Ledger Movement Integration

Every successful transfer atomically appends **two** immutable movements:

- `TRANSFER_OUT` (`direction: 'OUT'`, `quantityDelta: -qty`, source location, `referenceType: 'TRANSFER'`, `referenceId: transfer.id`, `referenceNumber: transfer.transferNumber`, `idempotencyKey: '<key>:OUT'`).
- `TRANSFER_IN` (`direction: 'IN'`, `quantityDelta: +qty`, destination location, `referenceType: 'TRANSFER'`, `referenceId: transfer.id`, `referenceNumber: transfer.transferNumber`, `idempotencyKey: '<key>:IN'`).
- Both carry the same material, exact absolute quantity, and source weighted-average `unitCost` (destination weighted-average cost updates via pure `BigInt` math).

### 18.4 Atomicity, Deadlock-Free Locking & Idempotency

- Extended `KeyedMutex` with `runExclusiveSorted(keys, fn)` acquiring locks in strict global total order:
  1. `idempotencyLocks.runExclusive(idempotencyKey)`
  2. `balanceLocks.runExclusiveSorted([sourceKey, destinationKey])`
- Both `applyTransaction()` (stock-in, stock-out, adjustments) and `applyTransfer()` share the **exact same `idempotencyLocks`, `balanceLocks`, and `idempotencyRecords`**, preventing:
  - deadlocks on opposite-direction transfers (`A → B` vs `B → A`),
  - race conditions between transfers and concurrent stock-in/stock-out operations,
  - negative source stock under concurrent requests,
  - cross-operation `Idempotency-Key` collisions (`kind: 'TRANSACTION' | 'TRANSFER'`).
- All 5 writes (source balance, destination balance, `TRANSFER_OUT` movement, `TRANSFER_IN` movement, immutable transfer record + sequence + idempotency record) execute synchronously with zero `await` points between writes.
- Validation failures (missing/inactive material, missing/inactive warehouse or non-`ACTIVE` site, same source & destination, zero/negative quantity, insufficient source stock) occur before any state mutation, leaving balances, movements, and transfers untouched.
- Exact retries return `200` with `idempotentReplay: true`; reusing a key with a different payload (or across transaction vs transfer) returns `409 IDEMPOTENCY_KEY_CONFLICT`.

### 18.5 API Endpoints

| Method | Path                              | Success                                                                                                                                                                                                                      | Errors       |
| :----- | :-------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------- |
| `POST` | `/api/v1/inventory/transfers`     | `201` completed / `200` idempotent replay                                                                                                                                                                                    | `400`, `409` |
| `GET`  | `/api/v1/inventory/transfers`     | `200` paginated list (`materialId`, `sourceLocationType`/`sourceWarehouseId`/`sourceSiteId`, `destinationLocationType`/`destinationWarehouseId`/`destinationSiteId`, `fromDate`, `toDate`, `sort`, `order`, `page`, `limit`) | `400`        |
| `GET`  | `/api/v1/inventory/transfers/:id` | `200` transfer record                                                                                                                                                                                                        | `400`, `404` |

No `PATCH`, `PUT`, or `DELETE` endpoints exist for transfers. `GET /api/v1/system/store-status` now includes `collections.stockTransfers`.

### 18.6 Files Created or Modified

**Created:**

- `packages/shared/src/schemas/transfers.ts`
- `apps/api/src/modules/inventory/transfers.service.ts`
- `apps/api/src/modules/inventory/transfers.test.ts`

**Modified:**

- `packages/shared/src/schemas/common.ts` (added `stockTransfers` count to `storeStatusResponseSchema`)
- `packages/shared/src/index.ts`
- `apps/api/src/store/types.ts`, `apps/api/src/store/in-memory-stock.ts`, `apps/api/src/store/index.ts`
- `apps/api/src/modules/inventory/inventory.service.ts` (exported shared validators), `apps/api/src/modules/inventory/inventory.routes.ts` (registered transfer routes)
- `apps/api/src/app.test.ts`, `apps/api/src/store/in-memory-store.test.ts` (updated expected `stockTransfers: 0` count)
- `PROJECT_STATUS.md`

### 18.7 Automated Tests & Actual Results

| Check                  | Result | Details                                                                                                                                                                                                 |
| :--------------------- | :----- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                                                       |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `238ms`)                                                                                                                                        |
| `npm run lint`         | PASS   | `eslint .` exited `0` (0 errors, 0 warnings)                                                                                                                                                            |
| `npm run test`         | PASS   | **12/12 suites, 54/54 tests passed** (`shared`: 3; `api`: 49 — store: 5, quantity: 4, app: 4, categories: 3, materials: 6, suppliers: 4, warehouses: 4, sites: 5, inventory: 8, transfers: 6; `web`: 2) |
| `npm run format:check` | PASS   | `0` formatting issues across all files                                                                                                                                                                  |

### 18.8 Known Issues & In-Memory Limitations

- **Single-process memory only:** Locks, transfer sequence numbers, idempotency records, balances, movements, and transfer history live inside the single Node.js process and are **lost on server restart**. Multi-instance deployments require PostgreSQL transactions (`SELECT ... FOR UPDATE` in sorted key order + unique constraints on `idempotency_key` and `transfer_number`).
- No approval workflow, in-transit tracking, purchasing/GRN, returns, wastage, dashboard UI, frontend screens, auth/RBAC, or billing yet.

### 18.9 Recommended Next Task (Historical — From Task 04B)

Superseded by Task 04C below.

---

## 19. Task 04C Development Report — Purchase Order Management APIs

**Status:** Complete  
**Storage Mode:** Existing centralized backend in-memory store (`getDataStore()` / `createDataStore()` for isolated tests). No PostgreSQL, Drizzle, MongoDB, SQLite, or other database installed.  
**Scope Check:** No Goods Receiving (GRN), stock-in/out from POs, supplier invoices/payments, tax/GST, accounting, purchase approvals, frontend screens, dashboard, authentication, or billing implemented.

### 19.1 Purchase Order Entity & Relationships

- **`PurchaseOrder`:** `id`, `poNumber` (sequential `PO-000001`, ...), `supplierId`, `destinationLocationType` (`WAREHOUSE` | `SITE`), `destinationLocationId`, `orderDate`, `expectedDeliveryDate?`, `status` (`DRAFT` | `ORDERED` | `CANCELLED`), `currencyCode` (3-letter uppercase ISO, default `INR`), `notes?`, `items[]`, `subtotal` (scale-`2` exact decimal string), `createdAt`, `updatedAt`, `actorId?`.
- **`PurchaseOrderItem`:** `id`, `materialId`, `materialCodeSnapshot`, `materialNameSnapshot`, `unit`, `orderedQuantity` (scale-`4` positive decimal string), `unitCost` (scale-`4` non-negative decimal string), `lineTotal` (scale-`2` exact decimal string).
- Snapshots preserve `materialCode`, `materialName`, and `unit` at order time so historical POs stay accurate even after master-data renames.
- **Stock Isolation:** Purchase Orders are **never** stock transactions. Zero changes occur in `stockBalances` or `stockMovements` when creating, editing, ordering, or cancelling a PO.

### 19.2 Repository & Service Implementation

- Added `PurchaseOrderBackingStore` (`apps/api/src/store/in-memory-purchase-orders.ts`) exposing:
  - `purchaseOrders: PurchaseOrderReadRepository` (read-only: `list`, `findAll`, `getById`, `count`)
  - `purchaseOrderWriter: PurchaseOrderWriter` (scoped lifecycle boundary: `createDraft`, `updateDraft`, `markOrdered`, `cancel` — no generic delete or arbitrary status overwrite)
- Wired the existing `SupplierReferenceGuard[]` in `apps/api/src/app.ts` so deleting any supplier referenced by a PO returns `409 SUPPLIER_IN_USE`.
- Added extensible `PurchaseOrderReceiptGuard[]` on `cancelPurchaseOrder()` / `registerPurchaseOrderRoutes()` ready for Task 04D GRN receipt checks (`409 PURCHASE_ORDER_HAS_RECEIPTS`).
- Reused existing `assertActiveLocation()`, `resolveActiveMaterial()`, `resolveLocationFilter()`, `paginate()`, `AppError`/`ConflictError`/`NotFoundError`, and `quantity.ts`.

### 19.3 Status Transition Rules

- New POs always start as **`DRAFT`**.
- `DRAFT` → editable via `PATCH`, orderable via `POST /order` → `ORDERED`, cancellable via `POST /cancel` → `CANCELLED`.
- `ORDERED` → **not editable** (`409 PURCHASE_ORDER_NOT_EDITABLE`), cannot be re-ordered (`409`), cancellable only if no goods have been received (`receiptGuards`).
- `CANCELLED` → terminal state; cannot be edited, ordered, or cancelled again (`409`).

### 19.4 Decimal Calculation Approach

- Added pure `BigInt` monetary helper `apps/api/src/lib/money.ts` (`MONEY_SCALE = 2`, half-up rounding).
- `calculateLineTotal(orderedQuantity, unitCost)` multiplies scale-`4` quantity × scale-`4` unit cost (scale `8`) and rounds half-up to scale `2`.
- `sumMoneyTotals(totals)` sums line totals strictly via `BigInt`. Zero IEEE-754 floating-point math.
- All decimal values are returned as strings in API responses and recalculated whenever a `DRAFT` PO is updated.

### 19.5 API Endpoints

| Method  | Path                                 | Behavior                                                                                                                                                                                                                                                | Status Codes               |
| :------ | :----------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------- |
| `POST`  | `/api/v1/purchase-orders`            | Create `DRAFT` PO                                                                                                                                                                                                                                       | `201`, `400`, `409`        |
| `GET`   | `/api/v1/purchase-orders`            | List with `supplierId`, `status`, `destinationLocationType`/`destinationWarehouseId`/`destinationSiteId`, `fromDate`/`toDate`, `q` (PO number, supplier name/code), `sort` (`orderDate`, `poNumber`, `subtotal`, `createdAt`), `order`, `page`, `limit` | `200`, `400`               |
| `GET`   | `/api/v1/purchase-orders/:id`        | Get full PO with items & totals                                                                                                                                                                                                                         | `200`, `400`, `404`        |
| `PATCH` | `/api/v1/purchase-orders/:id`        | Update `DRAFT` PO only (validates merged final state)                                                                                                                                                                                                   | `200`, `400`, `404`, `409` |
| `POST`  | `/api/v1/purchase-orders/:id/order`  | Transition `DRAFT` → `ORDERED` (re-validates refs)                                                                                                                                                                                                      | `200`, `400`, `404`, `409` |
| `POST`  | `/api/v1/purchase-orders/:id/cancel` | Cancel `DRAFT` or unreceived `ORDERED` PO                                                                                                                                                                                                               | `200`, `400`, `404`, `409` |

No `PUT` or `DELETE` routes exist. `GET /api/v1/system/store-status` now includes `collections.purchaseOrders`.

### 19.6 Files Created or Modified

**Created:**

- `packages/shared/src/schemas/purchase-orders.ts`
- `apps/api/src/lib/money.ts`, `apps/api/src/lib/money.test.ts`
- `apps/api/src/store/in-memory-purchase-orders.ts`
- `apps/api/src/modules/purchase-orders/purchase-orders.service.ts`
- `apps/api/src/modules/purchase-orders/purchase-orders.routes.ts`
- `apps/api/src/modules/purchase-orders/purchase-orders.test.ts`

**Modified:**

- `packages/shared/src/constants/enums.ts` (`PURCHASE_ORDER_STATUSES`), `packages/shared/src/schemas/common.ts` (`purchaseOrders` count), `packages/shared/src/index.ts`
- `apps/api/src/store/types.ts`, `apps/api/src/store/index.ts`
- `apps/api/src/app.ts` (registered PO routes + wired supplier reference guard)
- `apps/api/src/app.test.ts`, `apps/api/src/store/in-memory-store.test.ts` (`purchaseOrders: 0` count)
- `PROJECT_STATUS.md`

### 19.7 Automated Test & Verification Results

| Check                  | Result | Details                                                                                                                                                                                                                               |
| :--------------------- | :----- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0` (after fixing `readonly PurchaseOrderItem[]` → `PurchaseOrderItem[]` in `store/types.ts` for Zod inferred type compatibility)                                                                       |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `244ms`)                                                                                                                                                                      |
| `npm run lint`         | PASS   | `eslint .` exited `0` (0 errors, 0 warnings)                                                                                                                                                                                          |
| `npm run test`         | PASS   | **14/14 suites, 61/61 tests passed** (`shared`: 3; `api`: 56 — store: 5, quantity: 4, money: 3, app: 4, categories: 3, materials: 6, suppliers: 4, warehouses: 4, sites: 5, inventory: 8, transfers: 6, purchase-orders: 4; `web`: 2) |
| `npm run format:check` | PASS   | Initial check flagged 5 files; formatted via `npm run format` and re-verified                                                                                                                                                         |

### 19.8 Known Limitations

- In-memory storage only (POs, sequential `poNumber`, and all state reset on server restart).
- No Goods Receiving / GRN receipt tracking yet (`receiptGuards` is ready as an extension point).
- No tax/GST, invoices, payments, approval workflow, authentication/RBAC, or frontend UI yet.

### 19.9 Recommended Next Task (Historical — From Task 04C)

Superseded by Task 04D below.

---

## 20. Task 04D Development Report — Goods Receiving (GRN) Management APIs

**Status:** Complete  
**Storage Mode:** Existing centralized backend in-memory store (`getDataStore()` / `createDataStore()` for isolated tests). No PostgreSQL, Drizzle, MongoDB, SQLite, or other database installed.  
**Scope Check:** No supplier invoices/vendor bills, payments, GST/tax calculations, accounting, approvals, over-receiving, quality inspection, consumption, returns, wastage, frontend screens, dashboard, authentication, or billing implemented.

### 20.1 GRN Entity & PO Receiving Tracking

- **`GoodsReceipt`:** `id`, `grnNumber` (sequential `GRN-000001`, ...), `purchaseOrderId`, `supplierId` (snapshot from PO), `destinationLocationType`, `destinationLocationId` (always sourced from PO — client cannot override), `receivedDate`, `deliveryNoteNumber?`, `notes?`, `status: 'COMPLETED'` (immutable), `idempotencyKey`, `items[]`, `createdAt`, `actorId?`.
- **`GoodsReceiptItem`:** `id`, `purchaseOrderItemId`, `materialId`, `materialCodeSnapshot`, `materialNameSnapshot`, `unit`, `receivedQuantity` (scale-`4` positive decimal string), `unitCostSnapshot`.
- **PO Item Tracking:** Every `PurchaseOrderItem` now maintains `orderedQuantity`, `receivedQuantity` (starts `'0.0000'`), and `remainingQuantity` (`orderedQuantity - receivedQuantity`, exact `BigInt` math).
- **`GET /api/v1/purchase-orders/:id`** now returns `purchaseOrderDetailSchema` including `items[].receivedQuantity`, `items[].remainingQuantity`, current `status`, and `receiptHistory[]`.

### 20.2 Extended PO Status Transitions

- Statuses: `DRAFT`, `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED`.
- Receiving allowed **only** against `ORDERED` or `PARTIALLY_RECEIVED` POs (`409 INVALID_PO_STATUS_FOR_RECEIPT` for `DRAFT`, `RECEIVED`, or `CANCELLED`).
- Partial receipt moves status → `PARTIALLY_RECEIVED`; receiving all remaining quantities across every line moves status → `RECEIVED`.
- PO cancellation is blocked (`409 PURCHASE_ORDER_HAS_RECEIPTS`) when status is `PARTIALLY_RECEIVED` / `RECEIVED` OR when `PurchaseOrderReceiptGuard[]` reports any linked GRN (wired in `apps/api/src/app.ts`).

### 20.3 Atomic Multi-Item Transaction & Deadlock-Free Locking

- Extracted shared `KeyedMutex` to `apps/api/src/lib/keyed-mutex.ts`.
- All inventory, transfer, PO lifecycle, and GRN operations coordinate under one global lock hierarchy:
  1. `idempotencyLocks` (`idempotencyKey`)
  2. `purchaseOrderLocks` (`purchaseOrderId`) — shared by `updatePurchaseOrder`, `markPurchaseOrderOrdered`, `cancelPurchaseOrder`, and `applyGoodsReceiptAtomic`
  3. `balanceLocks` (`runExclusiveSorted([balanceKeys...])`) — shared by `applyTransaction`, `applyTransfer`, and `applyGoodsReceiptAtomic`
- Every validation (PO state, active destination location, active materials, valid/unique PO items, unit match, positive qty, remaining qty check) completes **before** any mutation.
- Commit writes destination stock balances, weighted-average cost (`BigInt` half-up), `STOCK_IN` movements, immutable GRN record + sequence, PO item received/remaining quantities + status, and idempotency record **synchronously in one uninterrupted event-loop turn** (zero partial state on failure).
- **Idempotency:** Shared `idempotencyRecords` namespace (`kind: 'TRANSACTION' | 'TRANSFER' | 'GOODS_RECEIPT'`). Exact sequential or concurrent retries return `200` with `idempotentReplay: true`; key reuse with a different payload (or across operation kinds) returns `409 IDEMPOTENCY_KEY_CONFLICT`.

### 20.4 Stock Movement Integration

- Each GRN item appends an immutable `STOCK_IN` movement (`direction: 'IN'`, `referenceType: 'GOODS_RECEIPT'`, `referenceId: grn.id`, `referenceNumber: grn.grnNumber`, `unitCost: poItem.unitCost`, `actorId?`).
- Weighted-average cost on the destination balance updates using the existing pure `BigInt` `calculateWeightedAverageCost()`.

### 20.5 API Endpoints

| Method | Path                          | Behavior                                                                                                                                                                                                                 | Status Codes                               |
| :----- | :---------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------- |
| `POST` | `/api/v1/goods-receipts`      | Post atomic GRN against `ORDERED` / `PARTIALLY_RECEIVED` PO                                                                                                                                                              | `201` created / `200` replay, `400`, `409` |
| `GET`  | `/api/v1/goods-receipts`      | List with `purchaseOrderId`, `supplierId`, `materialId`, `destinationLocationType`/`destinationWarehouseId`/`destinationSiteId`, `fromDate`/`toDate`, `q` (GRN number / delivery note), `sort`, `order`, `page`, `limit` | `200`, `400`                               |
| `GET`  | `/api/v1/goods-receipts/:id`  | Get complete GRN details                                                                                                                                                                                                 | `200`, `400`, `404`                        |
| `GET`  | `/api/v1/purchase-orders/:id` | Extended with `receivedQuantity`, `remainingQuantity`, and `receiptHistory`                                                                                                                                              | `200`, `400`, `404`                        |

`goodsReceipts` is exposed strictly read-only (`list`, `findAll`, `getById`, `count`); no `PATCH`/`PUT`/`DELETE` routes exist. `GET /api/v1/system/store-status` now includes `collections.goodsReceipts`.

### 20.6 Files Created or Modified

**Created:**

- `packages/shared/src/schemas/goods-receipts.ts`
- `apps/api/src/lib/keyed-mutex.ts`
- `apps/api/src/store/in-memory-goods-receipts.ts`
- `apps/api/src/modules/goods-receipts/goods-receipts.service.ts`
- `apps/api/src/modules/goods-receipts/goods-receipts.routes.ts`
- `apps/api/src/modules/goods-receipts/goods-receipts.test.ts`

**Modified:**

- `packages/shared/src/constants/enums.ts` (`PARTIALLY_RECEIVED`, `RECEIVED`), `packages/shared/src/schemas/purchase-orders.ts` (`receivedQuantity`, `remainingQuantity`), `packages/shared/src/schemas/common.ts` (`goodsReceipts` count), `packages/shared/src/index.ts`
- `apps/api/src/store/types.ts`, `apps/api/src/store/in-memory-purchase-orders.ts`, `apps/api/src/store/in-memory-stock.ts`, `apps/api/src/store/index.ts`
- `apps/api/src/modules/inventory/inventory.routes.ts` (exported `resolveIdempotencyKey`)
- `apps/api/src/modules/purchase-orders/purchase-orders.service.ts`, `apps/api/src/modules/purchase-orders/purchase-orders.routes.ts`, `apps/api/src/modules/purchase-orders/purchase-orders.test.ts`
- `apps/api/src/app.ts` (registered GRN routes + wired `PurchaseOrderReceiptGuard[]`)
- `apps/api/src/app.test.ts`, `apps/api/src/store/in-memory-store.test.ts` (`goodsReceipts: 0`)
- `PROJECT_STATUS.md`

### 20.7 Automated Test & Verification Results

| Check                  | Result | Details                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| :--------------------- | :----- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `244ms`)                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `npm run lint`         | PASS   | `eslint .` exited `0` (0 errors, 0 warnings)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `npm run test`         | PASS   | **15/15 suites, 67/67 tests passed** (`shared`: 3; `api`: 62 — store: 5, quantity: 4, money: 3, app: 4, categories: 3, materials: 6, suppliers: 4, warehouses: 4, sites: 5, inventory: 8, transfers: 6, purchase-orders: 4, goods-receipts: 6 covering partial/full/site/multi-item receipts, invalid states/over-receipt/atomicity, sequential & concurrent idempotency, concurrent over-receipt race, GRN vs stock-out/transfer coordination, GRN vs PO cancel race, cancellation guard, and filters/pagination; `web`: 2) |
| `npm run format:check` | PASS   | Initial check flagged 2 files; formatted via `npm run format` and re-verified                                                                                                                                                                                                                                                                                                                                                                                                                                                |

### 20.8 Known Limitations

- **In-memory single-process only:** Locks, sequences (`PO-`, `GRN-`, `TRF-`), idempotency records, balances, movements, POs, and GRNs live in the single Node.js process and are **lost on server restart**. Production multi-instance deployments require PostgreSQL transactions (`SELECT ... FOR UPDATE`), unique constraints on `idempotency_key`, and foreign keys.
- No frontend UI screens, dashboard, authentication/RBAC, billing/vendor invoices, GST/taxes, quality rejection, consumption, returns, or wastage workflows yet.

### 20.9 Recommended Next Task (Historical — From Task 04D)

Superseded by Task 05A below.

---

## 21. Task 05A Development Report — Material Consumption Management APIs

**Status:** Complete  
**Storage Mode:** Existing centralized backend in-memory store (`getDataStore()` / `createDataStore()` for isolated tests). No PostgreSQL, Drizzle, MongoDB, SQLite, or other database installed.  
**Scope Check:** No material returns, wastage management, supplier invoices/payments, accounting/GST, frontend screens, dashboard, authentication, or billing implemented.

### 21.1 Consumption Entity & Relationships

- **`MaterialConsumption`:** `id`, `consumptionNumber` (sequential `CON-000001`, ...), `siteId` (must exist with `status: 'ACTIVE'`), `consumptionDate`, `workDescription?`, `referenceNumber?`, `notes?`, `status: 'COMPLETED'` (immutable), `idempotencyKey`, `items[]`, `createdAt`, `actorId?`.
- **`MaterialConsumptionItem`:** `id`, `materialId`, `materialCodeSnapshot`, `materialNameSnapshot`, `unit`, `consumedQuantity` (scale-`4` positive exact decimal string), `reason?`, `movementId` (direct link to immutable `STOCK_OUT` movement).
- Added read-only `materialConsumptions: MaterialConsumptionReadRepository` (`list`, `findAll`, `getById`, `count`) and scoped `materialConsumptionWriter: MaterialConsumptionWriter` (`applyConsumption`). No generic create/update/delete exposed.
- Updated `deleteMaterial()` in `apps/api/src/modules/materials/materials.service.ts` to block deletion when referenced by consumption history (`409 MATERIAL_IN_USE`, `hasConsumptions: true`).

### 21.2 API Endpoints

| Method | Path                                 | Behavior                                                                                                                                                                                   | Status Codes                               |
| :----- | :----------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------- |
| `POST` | `/api/v1/inventory/consumptions`     | Record atomic multi-item site consumption                                                                                                                                                  | `201` created / `200` replay, `400`, `409` |
| `GET`  | `/api/v1/inventory/consumptions`     | List with `siteId`, `materialId`, `fromDate`/`toDate`, `q` (consumption number / reference number), `sort` (`consumptionDate`, `consumptionNumber`, `createdAt`), `order`, `page`, `limit` | `200`, `400`                               |
| `GET`  | `/api/v1/inventory/consumptions/:id` | Get full consumption record with snapshots & linked `movements[]`                                                                                                                          | `200`, `400`, `404`                        |

No `PATCH`, `PUT`, or `DELETE` endpoints exist. `GET /api/v1/system/store-status` now includes `collections.materialConsumptions`.

### 21.3 Stock Deduction, Ledger Integration, Idempotency & Concurrency

- Reuses `StockLedgerBackingStore`'s exact `idempotencyLocks`, `balanceLocks`, and `idempotencyRecords` (`kind: 'TRANSACTION' | 'TRANSFER' | 'GOODS_RECEIPT' | 'CONSUMPTION'`).
- Lock order: `idempotencyKey` → deterministically sorted `SITE:<siteId>:<materialId>` balance keys.
- All validations (non-empty items, unique materials, active site, active materials, unit match, positive `BigInt` quantity, sufficient stock for every item) execute **before** any mutation.
- Single synchronous commit writes all deducted site balances (preserving `avgUnitCost`), appends immutable `STOCK_OUT` movements (`referenceType: 'CONSUMPTION'`, `referenceId: consumption.id`, `referenceNumber: consumption.consumptionNumber`, `idempotencyKey: '<key>:<itemId>'`), saves the immutable consumption record + sequence number, and stores the idempotency record.
- Exact sequential or concurrent retries return `200` with `idempotentReplay: true`; reusing a key with a different payload (or across operation kinds) returns `409 IDEMPOTENCY_KEY_CONFLICT`.

### 21.4 Files Created or Modified

**Created:**

- `packages/shared/src/schemas/consumptions.ts`
- `apps/api/src/store/in-memory-consumptions.ts`
- `apps/api/src/modules/consumptions/consumptions.service.ts`
- `apps/api/src/modules/consumptions/consumptions.routes.ts`
- `apps/api/src/modules/consumptions/consumptions.test.ts`

**Modified:**

- `packages/shared/src/schemas/common.ts` (`materialConsumptions` count), `packages/shared/src/index.ts`
- `apps/api/src/store/types.ts`, `apps/api/src/store/in-memory-stock.ts`, `apps/api/src/store/index.ts`
- `apps/api/src/modules/materials/materials.service.ts` (added consumption reference guard)
- `apps/api/src/app.ts` (registered consumption routes)
- `apps/api/src/app.test.ts`, `apps/api/src/store/in-memory-store.test.ts` (`materialConsumptions: 0`)
- `PROJECT_STATUS.md`

### 21.5 Automated Test & Verification Results

| Check                  | Result | Details                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| :--------------------- | :----- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `403ms`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `npm run lint`         | PASS   | `eslint .` exited `0` (0 errors, 0 warnings)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `npm run test`         | PASS   | **16/16 suites, 72/72 tests passed** (`shared`: 3; `api`: 67 — store: 5, quantity: 4, money: 3, app: 4, categories: 3, materials: 6, suppliers: 4, warehouses: 4, sites: 5, inventory: 8, transfers: 6, purchase-orders: 4, goods-receipts: 6, consumptions: 5 covering single/multi-item, exact decimals, `STOCK_OUT` ledger, invalid states/atomicity, sequential & concurrent idempotency, concurrent over-consumption race, coordination with transfers & GRN, filters/search/sort/pagination, and material delete guard; `web`: 2) |
| `npm run format:check` | PASS   | Initial check flagged 3 files; formatted via `npm run format` and re-verified                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

### 21.6 Known Limitations

- **In-memory single-process only:** Locks, sequences (`PO-`, `GRN-`, `TRF-`, `CON-`), idempotency records, and all collections live in the single Node.js process and are **lost on server restart**.
- No material returns, wastage management, supplier invoices/payments, GST/taxes, authentication/RBAC, dashboard, or frontend UI screens yet.

### 21.7 Recommended Next Task (Historical — From Task 05A)

Superseded by Task 05B below.

---

## 22. Task 05B Development Report — Material Returns & Wastage Management APIs

**Status:** Complete  
**Storage Mode:** Existing centralized backend in-memory store (`getDataStore()` / `createDataStore()` for isolated tests). No PostgreSQL, Drizzle, MongoDB, SQLite, or other database installed.  
**Scope Check:** No supplier returns, supplier invoices/payments, customer billing, GST/taxes/accounting, quality inspection, frontend, dashboard, authentication, or procurement changes implemented.

### 22.1 Material Return Entity & Behavior

- **`MaterialReturn`:** `id`, `returnNumber` (sequential `RET-000001`, ...), `sourceSiteId` (`ACTIVE` site), `destinationWarehouseId` (active warehouse), `returnDate`, `reason` (`UNUSED_MATERIAL` | `EXCESS_MATERIAL` | `PROJECT_COMPLETED` | `WRONG_DELIVERY` | `OTHER`), `notes?`, `status: 'COMPLETED'` (immutable), `idempotencyKey`, `items[]`, `createdAt`, `actorId?`.
- **`MaterialReturnItem`:** `id`, `materialId`, `materialCodeSnapshot`, `materialNameSnapshot`, `unit`, `returnedQuantity` (scale-`4` exact string), `movementId` (`STOCK_OUT` at source site), `destinationMovementId` (`STOCK_IN` at destination warehouse).
- **Stock & Ledger Behavior:** Deducts source site balance, adds destination warehouse balance (updating weighted-average cost via pure `BigInt` math carrying source `avgUnitCost`), appends paired immutable `STOCK_OUT` & `STOCK_IN` movements (`referenceType: 'RETURN'`, `referenceId: return.id`, `referenceNumber: return.returnNumber`), and preserves total tracked inventory quantity unchanged.

### 22.2 Material Wastage Entity & Behavior

- **`MaterialWastage`:** `id`, `wastageNumber` (sequential `WAS-000001`, ...), `siteId` (`ACTIVE` site), `wastageDate`, `reason` (`DAMAGED` | `BROKEN` | `SPOILED` | `LOST` | `HANDLING_ERROR` | `OTHER`), `description?`, `notes?`, `status: 'COMPLETED'` (immutable), `idempotencyKey`, `items[]`, `createdAt`, `actorId?`.
- **`MaterialWastageItem`:** `id`, `materialId`, `materialCodeSnapshot`, `materialNameSnapshot`, `unit`, `wastedQuantity` (scale-`4` exact string), `reason?`, `movementId` (`STOCK_OUT` movement).
- **Stock & Ledger Behavior:** Deducts site balance (preserving `avgUnitCost`), appends immutable `STOCK_OUT` movements (`referenceType: 'WASTAGE'`, `referenceId: wastage.id`, `referenceNumber: wastage.wastageNumber`), never allows negative stock, and reduces total tracked inventory quantity.

### 22.3 API Endpoints & Filters

| Method | Path                             | Behavior                                                                                                                         | Status Codes                               |
| :----- | :------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------- |
| `POST` | `/api/v1/inventory/returns`      | Record atomic site → warehouse return                                                                                            | `201` created / `200` replay, `400`, `409` |
| `GET`  | `/api/v1/inventory/returns`      | List (`siteId`, `warehouseId`, `materialId`, `reason`, `fromDate`/`toDate`, `q` return number, `sort`, `order`, `page`, `limit`) | `200`, `400`                               |
| `GET`  | `/api/v1/inventory/returns/:id`  | Details with snapshots & paired `movements[]`                                                                                    | `200`, `400`, `404`                        |
| `POST` | `/api/v1/inventory/wastages`     | Record atomic site wastage                                                                                                       | `201` created / `200` replay, `400`, `409` |
| `GET`  | `/api/v1/inventory/wastages`     | List (`siteId`, `materialId`, `reason`, `fromDate`/`toDate`, `q` wastage number, `sort`, `order`, `page`, `limit`)               | `200`, `400`                               |
| `GET`  | `/api/v1/inventory/wastages/:id` | Details with snapshots & linked `movements[]`                                                                                    | `200`, `400`, `404`                        |

`materialReturns` and `materialWastages` are strictly read-only on `DataStore`; no `PATCH`/`PUT`/`DELETE` routes exist. `GET /api/v1/system/store-status` now includes `collections.materialReturns` and `collections.materialWastages`.

### 22.4 Idempotency, Atomicity & Concurrency Design

- Reuses `StockLedgerBackingStore`'s shared `idempotencyLocks`, `balanceLocks`, and `idempotencyRecords` (`kind: 'TRANSACTION' | 'TRANSFER' | 'GOODS_RECEIPT' | 'CONSUMPTION' | 'RETURN' | 'WASTAGE'`).
- Lock order: `idempotencyKey` → deterministically sorted balance keys (both site + warehouse keys for returns; site keys for wastage).
- Full validation across every line runs before any mutation; commits execute synchronously in one uninterrupted event-loop turn.
- Exact sequential or concurrent retries return `200` with `idempotentReplay: true`; reusing a key with a different payload or operation kind returns `409 IDEMPOTENCY_KEY_CONFLICT`.

### 22.5 Files Created or Modified

**Created:**

- `packages/shared/src/schemas/returns.ts`, `packages/shared/src/schemas/wastages.ts`
- `apps/api/src/store/in-memory-returns.ts`, `apps/api/src/store/in-memory-wastages.ts`
- `apps/api/src/modules/returns/returns.service.ts`, `apps/api/src/modules/returns/returns.routes.ts`, `apps/api/src/modules/returns/returns.test.ts`
- `apps/api/src/modules/wastages/wastages.service.ts`, `apps/api/src/modules/wastages/wastages.routes.ts`, `apps/api/src/modules/wastages/wastages.test.ts`

**Modified:**

- `packages/shared/src/constants/enums.ts` (`RETURN_REASONS`, `WASTAGE_REASONS`), `packages/shared/src/schemas/common.ts` (`materialReturns`, `materialWastages` counts), `packages/shared/src/index.ts`
- `apps/api/src/store/types.ts`, `apps/api/src/store/in-memory-stock.ts`, `apps/api/src/store/index.ts`
- `apps/api/src/app.ts` (registered return & wastage routes)
- `apps/api/src/app.test.ts`, `apps/api/src/store/in-memory-store.test.ts`
- `PROJECT_STATUS.md`

### 22.6 Automated Test & Verification Results

| Check                  | Result | Details                                                                                                                                                                                                                                                                                            |
| :--------------------- | :----- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                                                                                                                                                  |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `344ms`)                                                                                                                                                                                                                                   |
| `npm run lint`         | PASS   | `eslint .` exited `0` (0 errors, 0 warnings)                                                                                                                                                                                                                                                       |
| `npm run test`         | PASS   | **18/18 suites, 78/78 tests passed** (`shared`: 3; `api`: 73 — store: 5, quantity: 4, money: 3, app: 4, categories: 3, materials: 6, suppliers: 4, warehouses: 4, sites: 5, inventory: 8, transfers: 6, purchase-orders: 4, goods-receipts: 6, consumptions: 5, returns: 3, wastages: 3; `web`: 2) |
| `npm run format:check` | PASS   | Initial check flagged 2 files; formatted via `npm run format` and re-verified                                                                                                                                                                                                                      |

### 22.7 Known Limitations

- **In-memory single-process only:** Locks, sequences (`PO-`, `GRN-`, `TRF-`, `CON-`, `RET-`, `WAS-`), idempotency records, and all collections live in the single Node.js process and are **lost on server restart**.
- No dashboard summary APIs, frontend UI screens, authentication/RBAC, vendor invoices/payments, GST/taxes, or supplier returns yet.

### 22.8 Recommended Next Task (Historical — From Task 05B)

Superseded by Task 06A below.

---

## 23. Task 06A Development Report — Inventory Dashboard Backend Summary APIs

**Status:** Complete  
**Storage Mode:** Read-only aggregations over the existing centralized backend in-memory store. Zero new inventory transaction types, balance stores, or database packages added.  
**Scope Check:** No React dashboard UI, charts, frontend routing, authentication, billing, invoices/payments, or accounting implemented.

### 23.1 Dashboard API Endpoints & Data Sources

| Method | Path                                 | Query Params                         | Source Repositories                                                                         |
| :----- | :----------------------------------- | :----------------------------------- | :------------------------------------------------------------------------------------------ |
| `GET`  | `/api/v1/dashboard/summary`          | —                                    | `materials`, `suppliers`, `warehouses`, `sites`, `stockBalances`, `getLowStockCandidates()` |
| `GET`  | `/api/v1/dashboard/warehouse-stock`  | `warehouseId?`                       | `warehouses`, `materials`, `stockBalances`                                                  |
| `GET`  | `/api/v1/dashboard/site-stock`       | `siteId?`                            | `sites`, `materials`, `stockBalances`                                                       |
| `GET`  | `/api/v1/dashboard/purchase-summary` | `limit` (1–50, default 5)            | `purchaseOrders`, `goodsReceipts`                                                           |
| `GET`  | `/api/v1/dashboard/usage-summary`    | `siteId?`, `limit` (1–50, default 5) | `materialConsumptions`, `materialReturns`, `materialWastages`, `sites`                      |
| `GET`  | `/api/v1/dashboard/recent-activity`  | `page`, `limit` (1–100, default 20)  | `stockMovements`, `stockTransfers`, `materialReturns`, `materials`, `warehouses`, `sites`   |

### 23.2 Shared Response Schemas

Added `packages/shared/src/schemas/dashboard.ts` (exported via `@inventory/shared`) defining strict Zod schemas for all 6 endpoints using existing `decimalStringSchema`, `moneyStringSchema`, `paginationMetaSchema`, and entity schemas.

### 23.3 Calculation & Data-Accuracy Rules

- **Zero cross-unit summation:** All aggregate quantities are returned as `{ unit, totalQuantity }[]` arrays grouped strictly by `MeasurementUnit`.
- **Reliable monetary valuation (`BigInt`):** Calculates `inventoryValue` via `calculateLineTotal(onHandQty, avgUnitCost)` + `sumMoneyTotals()`. If **any** positive-quantity balance in scope has `avgUnitCost === '0.0000'`, returns `inventoryValue: null` and `valuationComplete: false` (never invents fake values).
- **Low-stock rules:** Reuses existing `getLowStockCandidates()` comparing each **active** material's combined base-unit balance across all locations against its own `reorderLevel` (same unit), attaching per-location breakdown (`locationType`, `locationId`, `locationCode`, `locationName`, `availableQty`, `unit`).
- **No double-counting paired movements:** `recent-activity` excludes raw `TRANSFER` and `RETURN` movement legs and emits **one** business-level entry per transfer (`TRF-...`) and per return line item (`RET-...`) with both `sourceLocation` and `destinationLocation`.
- **Inactive masters:** Overview counts include active materials, active suppliers, active warehouses, and `ACTIVE` sites. Default warehouse-stock/site-stock views show active warehouses/`ACTIVE` sites (explicit ID filters return the requested location).
- **Procurement clarity:** Purchase orders are counted across all 5 statuses separately from GRN counts; PO values are never reported as expenses or payments.

### 23.4 Files Created or Modified

**Created:**

- `packages/shared/src/schemas/dashboard.ts`
- `apps/api/src/modules/dashboard/dashboard.service.ts`
- `apps/api/src/modules/dashboard/dashboard.routes.ts`
- `apps/api/src/modules/dashboard/dashboard.test.ts`

**Modified:**

- `packages/shared/src/index.ts`
- `apps/api/src/app.ts` (registered dashboard routes)
- `PROJECT_STATUS.md`

### 23.5 Automated Test & Verification Results

| Check                  | Result | Details                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| :--------------------- | :----- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `299ms`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `npm run lint`         | PASS   | `eslint .` exited `0` (0 errors, 0 warnings)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `npm run test`         | PASS   | **19/19 suites, 81/81 tests passed** (`shared`: 3; `api`: 76 — store: 5, quantity: 4, money: 3, app: 4, categories: 3, materials: 6, suppliers: 4, warehouses: 4, sites: 5, inventory: 8, transfers: 6, purchase-orders: 4, goods-receipts: 6, consumptions: 5, returns: 3, wastages: 3, dashboard: 3 covering empty datasets, seeded demo summary with 9 distinct units, full lifecycle counts, low-stock, valuation completeness/incomplete `null`, purchase/GRN counts, usage totals, paired activity de-duplication & pagination; `web`: 2) |
| `npm run format:check` | PASS   | Initial check flagged 3 files; formatted via `npm run format` and re-verified                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

### 23.6 Known Limitations

- In-memory single-process demo data only (resets on server restart).
- `recent-activity` paginates in memory over all records (adequate for demo scale; would move to indexed SQL queries with PostgreSQL).
- No frontend dashboard UI, charts, authentication/RBAC, or billing yet.

### 23.7 Recommended Next Task (Historical — From Task 06A)

Superseded by Task 06B below.

---

## 24. Task 06B Development Report — React Dashboard Application Shell & API Integration

**Status:** Complete  
**Dependencies Added:** **None** (reused installed React 19, Vite 8, Tailwind v4, React Router 8, TanStack Query 5, Zod 4, and `@inventory/shared`).  
**Scope Check:** No authentication/RBAC, billing/invoices/payments, database integration, new inventory transaction types, full CRUD master-data pages, or fake dashboard data added.

### 24.1 Frontend Pages & Components Created

- **Application Shell (`apps/web/src/app/AppShell.tsx` & `App.tsx`):**
  - Responsive dark-slate sidebar (`w-64` on desktop, slide-over drawer with overlay on mobile/tablet).
  - Sticky top header with mobile menu button, breadcrumb, page title, `In-Memory Demo` status badge, and global **Refresh** button invalidating dashboard & store-status queries.
  - Persistent demo storage warning banner driven by `GET /api/v1/system/store-status`.
  - Routes:
    1. `/` — `DashboardPage` (all 5 live dashboard sections)
    2. `/inventory` — explicit `PlaceholderPage` ("Soon" badge; full catalog & stock ops deferred)
    3. `/warehouses` — live `WarehouseStockSection`
    4. `/sites` — live `SiteStockSection`
    5. `/purchases` — live `PurchaseSummarySection`
    6. `/usage` — live `UsageSummarySection`
    7. `/activity` — live paginated `RecentActivitySection`
- **Reusable UI Primitives & Icons:** `apps/web/src/components/ui.tsx` (`Card`, `StatCard`, `Badge`, `SectionHeader`, `LoadingBlock`, `ErrorBanner`, `EmptyState`, `DemoModeBanner`) and `apps/web/src/components/Icons.tsx` (lightweight inline SVGs).
- **Dashboard Sections (`apps/web/src/features/dashboard/components/`):**
  - `OverviewSection.tsx` (KPIs, unit-grouped stock totals, honest valuation displaying **Unavailable / Incomplete cost data** when `valuationComplete === false`, and low-stock table with per-location breakdown)
  - `StockOverviewSection.tsx` (`WarehouseStockSection` & `SiteStockSection` with location dropdown filters)
  - `PurchaseSummarySection.tsx` (PO counts by status, GRN count, recent POs clearly separated from physically received GRNs)
  - `UsageSummarySection.tsx` (consumption/return/wastage counts, material-wise unit-grouped totals, site-wise usage table, tabbed recent records, site filter dropdown)
  - `RecentActivitySection.tsx` (deduplicated chronological feed with source → destination flow, pagination, and rows-per-page selector)

### 24.2 API Integration, Client & TanStack Query

- **Centralized API Client (`apps/web/src/lib/api-client.ts`):** Typed `GET` wrapper using configured `VITE_API_BASE_URL` (defaults to relative `/api/v1` routed via Vite dev proxy `http://localhost:4000` in `apps/web/vite.config.ts`, avoiding CORS issues with zero extra dependencies). Parses backend `{ error: { code, message, details?, requestId? } }` envelopes into `ApiClientError` and validates every JSON response against `@inventory/shared` Zod schemas.
- **Query Hooks (`apps/web/src/features/dashboard/api.ts`):**
  - `GET /api/v1/system/store-status`
  - `GET /api/v1/dashboard/summary`
  - `GET /api/v1/dashboard/warehouse-stock`
  - `GET /api/v1/dashboard/site-stock`
  - `GET /api/v1/dashboard/purchase-summary`
  - `GET /api/v1/dashboard/usage-summary`
  - `GET /api/v1/dashboard/recent-activity`
- **Formatting Helpers (`apps/web/src/lib/format.ts`):** String-based exact quantity and currency formatters (zero float rounding), unit labels/symbols from `UNIT_DEFINITIONS`, date/datetime formatters, and enum labels.

### 24.3 Loading, Error, Empty & Responsive States

- Every dashboard section implements `isPending` spinner (`LoadingBlock`), `isError` alert with **Retry** button (`ErrorBanner`), and explicit `EmptyState` views when backend datasets are empty.
- All tables wrap in `overflow-x-auto` containers; KPI grids scale cleanly across mobile (`grid-cols-1`/`2`), tablet (`sm`/`lg`), and desktop (`xl`).

### 24.4 Files Created or Modified

**Created:**

- `apps/web/src/lib/api-client.ts`, `apps/web/src/lib/api-client.test.ts`
- `apps/web/src/lib/format.ts`, `apps/web/src/lib/format.test.ts`
- `apps/web/src/components/Icons.tsx`, `apps/web/src/components/ui.tsx`
- `apps/web/src/app/AppShell.tsx`
- `apps/web/src/features/dashboard/api.ts`, `apps/web/src/features/dashboard/DashboardPage.tsx`, `apps/web/src/features/dashboard/PlaceholderPage.tsx`
- `apps/web/src/features/dashboard/components/OverviewSection.tsx`, `StockOverviewSection.tsx`, `PurchaseSummarySection.tsx`, `UsageSummarySection.tsx`, `RecentActivitySection.tsx`

**Modified:**

- `apps/web/vite.config.ts` (added `/api` dev proxy to `http://localhost:4000`)
- `apps/web/src/lib/env.ts`, `apps/web/src/lib/env.test.ts` (relative `/api/v1` default + absolute URL support)
- `apps/web/src/lib/query-client.ts` (enabled `refetchOnWindowFocus: true`)
- `apps/web/src/styles/index.css`, `apps/web/src/app/App.tsx`, `apps/web/index.html`
- `.env.example`, `PROJECT_STATUS.md`

### 24.5 Tests & Verification Results

| Check                  | Result | Details                                                                                                                                  |
| :--------------------- | :----- | :--------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0` (after switching `isLoading` → `isPending` for TanStack Query v5 narrowing)                            |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `348ms`, Tailwind v4 CSS `25.69 kB`)                                             |
| `npm run lint`         | PASS   | `eslint .` exited `0` (0 errors, 0 warnings)                                                                                             |
| `npm run test`         | PASS   | **21/21 suites, 87/87 tests passed** (`shared`: 3; `api`: 76; `web`: 8 — `env.test.ts`: 2, `api-client.test.ts`: 4, `format.test.ts`: 2) |
| `npm run format:check` | PASS   | Formatted with `npm run format` and verified clean                                                                                       |

### 24.6 Known Limitations

- `/inventory` navigation item is an explicit placeholder (no CRUD/transaction UI screens yet).
- Backend data remains **in-memory** and resets on server restart (clearly bannered in the UI).
- No React component DOM rendering tests (jsdom/testing-library not installed to avoid unnecessary deps); frontend unit tests cover `env`, `api-client`, and `format` helpers.
- No authentication/RBAC, charts, billing, or PostgreSQL integration yet.

### 24.7 Recommended Next Task (Historical — From Task 06B)

Superseded by Task 07A below.

---

## 25. Task 07A Development Report — Material Categories & Materials Frontend Management

**Status:** Complete  
**Dependencies Added:** **None** (reused installed React 19, Vite 8, Tailwind v4, React Router 8, TanStack Query 5, React Hook Form 7, `@hookform/resolvers`, Zod 4, and `@inventory/shared`).  
**Scope Check:** Frontend-only task. Zero backend changes made. No supplier, warehouse, site CRUD UI, purchasing, GRN, stock-in/out, transfers, consumption/returns/wastage UI, authentication/RBAC, billing, database integration, or fake demo data added.

### 25.1 Pages & Components Created

- **Material Categories (`apps/web/src/features/categories/`):**
  - `CategoriesPage.tsx` — Table view (name, description, active/inactive badge, last updated), debounced search (`q`), status filter (`All`/`Active`/`Inactive`), sort field (`name`/`updatedAt`/`createdAt`) & direction toggle, pagination & page-size selector (`10`/`20`/`50`), **Add Category**, **Edit**, one-click **Activate/Deactivate**, and **Delete** with confirmation dialog.
  - `CategoryFormModal.tsx` — Reusable create/edit modal with React Hook Form + Zod validation, submit disabled while pending, field-level errors, and backend error banner (`409 DUPLICATE_CATEGORY_NAME`, etc.).
  - `schema.ts` — Pure form validation schema & minimal create/PATCH payload builders (omits blank description on create; sends `description: ''` when clearing an existing description on edit).
  - `api.ts` — Typed request functions and TanStack Query hooks (`useCategories`, `useAllCategories` auto-paginating past 100 items when needed, `useCreateCategory`, `useUpdateCategory`, `useDeleteCategory`) with invalidation across `categoryKeys.all`, `dashboardKeys.all`, and `dashboardKeys.storeStatus()`.
- **Materials Catalog (`apps/web/src/features/materials/`):**
  - `MaterialsPage.tsx` — Table view (code, name + description, category name resolved from live categories API, unit label/symbol, reorder level formatted as exact decimal string, status badge), debounced search (`q` by code or name), category filter dropdown, status filter, sort (`name`/`materialCode`/`updatedAt`/`createdAt`) & direction toggle, pagination & page-size selector, **Add Material**, **Edit**, one-click **Activate/Deactivate**, and **Delete** with confirmation dialog (surfaces `409 MATERIAL_IN_USE` errors clearly).
  - `MaterialFormModal.tsx` — Reusable create/edit modal using real categories from API (`useAllCategories`, warning banner with link to `/inventory/categories` if none exist), unit dropdown populated strictly from shared `UNIT_DEFINITIONS` / `MEASUREMENT_UNITS`, exact decimal `reorderLevel` input (`decimalStringSchema`), submit guard while pending, and API error display.
  - `schema.ts` — Pure form schema reusing shared `MEASUREMENT_UNITS`, `decimalStringSchema`, and `uuidSchema`, plus minimal create/PATCH payload builders.
  - `api.ts` — Typed request functions and TanStack Query hooks (`useMaterials`, `useCreateMaterial`, `useUpdateMaterial`, `useDeleteMaterial`) invalidating `materialKeys.all`, `dashboardKeys.all`, and `dashboardKeys.storeStatus()`.
- **Reusable UI & Helper Enhancements:**
  - `apps/web/src/lib/api-client.ts` — Extended with `post()`, `patch()`, and `delete()` (`204 No Content` handling) sharing one DRY `request()` pipeline.
  - `apps/web/src/lib/use-debounced-value.ts` — Search input debounce hook (250ms) to avoid redundant API calls while typing.
  - `apps/web/src/components/ui.tsx` — Added `Button`, `FieldError`, `FeedbackBanner`, `Modal` (accessible `dialog` with Escape key close), `ConfirmDialog`, `PaginationBar`, `INPUT_CLASS`, and `LABEL_CLASS`.
  - `apps/web/src/components/Icons.tsx` — Added inline `TagIcon`, `PlusIcon`, `EditIcon`, `TrashIcon`, `SearchIcon`, and `CheckCircleIcon`.
- **Navigation & Routing:**
  - Updated `apps/web/src/app/AppShell.tsx` to replace the `"Soon"` Inventory item with **Materials** (`/inventory/materials`) and **Categories** (`/inventory/categories`), update breadcrumbs/titles, and invalidate category/material queries on global **Refresh**.
  - Updated `apps/web/src/app/App.tsx` to redirect `/inventory` → `/inventory/materials` and mount `MaterialsPage` and `CategoriesPage`.

### 25.2 Existing Backend API Endpoints Integrated

| Method   | Endpoint                 | Usage                                                                        |
| :------- | :----------------------- | :--------------------------------------------------------------------------- |
| `GET`    | `/api/v1/categories`     | Paginated category list, search (`q`), `isActive` filter, sort, and dropdown |
| `POST`   | `/api/v1/categories`     | Create category                                                              |
| `PATCH`  | `/api/v1/categories/:id` | Edit category & activate/deactivate toggle                                   |
| `DELETE` | `/api/v1/categories/:id` | Delete unused category (`204`, handles `409 CATEGORY_IN_USE`)                |
| `GET`    | `/api/v1/materials`      | Paginated material list, search (`q`), `categoryId`, `isActive`, and sort    |
| `POST`   | `/api/v1/materials`      | Create material                                                              |
| `PATCH`  | `/api/v1/materials/:id`  | Edit material & activate/deactivate toggle                                   |
| `DELETE` | `/api/v1/materials/:id`  | Delete unused material (`204`, handles `409 MATERIAL_IN_USE`)                |

### 25.3 Forms, Validation & Search/Filtering

- **Categories form:** required trimmed `name` (1–100 chars), optional trimmed `description` (≤500 chars), `isActive` boolean.
- **Materials form:** required trimmed `materialCode` (1–50 chars), required trimmed `name` (1–150 chars), required UUID `categoryId` from live API, required `unit` from `MEASUREMENT_UNITS`/`UNIT_DEFINITIONS`, optional trimmed `description` (≤500 chars), optional exact non-negative decimal `reorderLevel` (≤4 decimal places via shared `decimalStringSchema`), `isActive` boolean.
- **Observed backend nuance handled honestly:** Existing `PATCH /api/v1/materials/:id` ignores `undefined` fields and `decimalStringSchema` rejects empty strings, so clearing an existing `reorderLevel` is not supported by the backend API; the form omits blank `reorderLevel` on edit and informs the user directly.
- **Search & filters:** 250ms debounced search, status filter, category filter (materials), sort field + asc/desc toggle, page-size selector (`10`/`20`/`50`), and clear-filters empty state action.

### 25.4 Files Created or Modified

**Created:**

- `apps/web/src/lib/use-debounced-value.ts`
- `apps/web/src/features/categories/schema.ts`, `apps/web/src/features/categories/schema.test.ts`, `apps/web/src/features/categories/api.ts`, `apps/web/src/features/categories/api.test.ts`, `apps/web/src/features/categories/CategoryFormModal.tsx`, `apps/web/src/features/categories/CategoriesPage.tsx`
- `apps/web/src/features/materials/schema.ts`, `apps/web/src/features/materials/schema.test.ts`, `apps/web/src/features/materials/api.ts`, `apps/web/src/features/materials/api.test.ts`, `apps/web/src/features/materials/MaterialFormModal.tsx`, `apps/web/src/features/materials/MaterialsPage.tsx`

**Modified:**

- `apps/web/src/lib/api-client.ts`, `apps/web/src/lib/api-client.test.ts`
- `apps/web/src/components/Icons.tsx`, `apps/web/src/components/ui.tsx`
- `apps/web/src/app/AppShell.tsx`, `apps/web/src/app/App.tsx`
- `PROJECT_STATUS.md`

### 25.5 Tests & Verification Results

| Check                  | Result | Details                                                                                                                                                                                                     |
| :--------------------- | :----- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                                                           |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `493ms`, CSS `29.17 kB`, JS `526.75 kB`)                                                                                                            |
| `npm run lint`         | PASS   | Initial check flagged 2 `consistent-type-imports` errors (`CATEGORY_SORT_FIELDS`, `MATERIAL_SORT_FIELDS`); fixed and re-verified (`0` errors, `0` warnings)                                                 |
| `npm run test`         | PASS   | **25/25 suites, 103/103 tests passed** (`shared`: 3; `api`: 76; `web`: 24 — `env`: 2, `format`: 2, `api-client`: 7, `categories/schema`: 4, `categories/api`: 3, `materials/schema`: 4, `materials/api`: 2) |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                                                                                                                  |

### 25.6 Known Limitations

- Backend `PATCH /api/v1/materials/:id` does not currently support clearing an existing `reorderLevel` back to `undefined` (documented in the edit form).
- No DOM/component rendering test runner (jsdom/Testing Library) is installed; automated frontend tests cover API client CRUD/error contracts, schema validation rules, payload builders, and formatters.
- Production Vite bundle emits a `>500 kB` chunk warning (`526.75 kB` before gzip, `152.15 kB` gzipped) because routes are not yet code-split with `React.lazy`.
- In-memory backend store resets on API restart; no supplier/warehouse/site CRUD UI, stock transaction UI, auth/RBAC, or billing yet.
- `apps/web/src/features/dashboard/PlaceholderPage.tsx` is currently unused (kept untouched).

### 25.7 Recommended Next Task (Historical — From Task 07A)

Superseded by Task 07B below.

---

## 26. Task 07B Development Report — Suppliers, Warehouses & Construction Sites Frontend Management

**Status:** Complete  
**Dependencies Added:** **None** (reused existing React 19, Vite 8, Tailwind v4, React Router 8, TanStack Query 5, React Hook Form 7, `@hookform/resolvers`, Zod 4, and `@inventory/shared`).  
**Scope Check:** Frontend-only task. Zero backend changes made. No purchase orders, GRNs, stock-in/out, transfers, consumption/returns/wastage UI, authentication/RBAC, billing, invoices, payments, or database integration added.

### 26.1 Pages & Components Created

- **Suppliers (`apps/web/src/features/suppliers/`):**
  - `SuppliersPage.tsx` — Table displaying supplier code, name, contact person, phone, email, address, GST number, and status badge; debounced search (`q` matching code, name, or phone), active/inactive filter, sort (`name` / `supplierCode` / `updatedAt` / `createdAt`) & asc/desc toggle, pagination (`10` / `20` / `50`), **Add Supplier**, **Edit**, one-click **Activate/Deactivate**, and **Delete** with confirmation dialog (surfaces `409 SUPPLIER_IN_USE` errors).
  - `SupplierFormModal.tsx` — Create/edit modal using `tel` and `email` input types, required/format validation, duplicate-submit guard while pending, and backend error display (`DUPLICATE_SUPPLIER_CODE`, etc.).
  - `schema.ts` & `api.ts` — Pure validation & minimal PATCH payload builders plus TanStack Query hooks invalidating `supplierKeys.all`, `dashboardKeys.all`, and `dashboardKeys.storeStatus()`.
- **Warehouses (`apps/web/src/features/warehouses/`):**
  - `WarehousesPage.tsx` — Tabbed page (**Manage Warehouses** | **Stock Overview** reusing the existing `WarehouseStockSection` so live stock summaries stay accessible). Listing table with code, name/description, full location (address, city, state, pincode), contact person/phone, and status badge; search (`q` by code or name), status filter, sort (`name` / `warehouseCode` / `updatedAt` / `createdAt`), pagination, **Add**, **Edit**, **Activate/Deactivate**, and **Delete** with confirmation dialog (surfaces `409 WAREHOUSE_IN_USE`).
  - `WarehouseFormModal.tsx`, `schema.ts`, `api.ts` — Full CRUD hooks, minimal PATCH payloads, and query invalidation across `warehouseKeys.all`, `dashboardKeys.all`, and `dashboardKeys.storeStatus()`.
- **Construction Sites (`apps/web/src/features/sites/`):**
  - `SitesPage.tsx` — Tabbed page (**Manage Sites** | **Stock Overview** reusing the existing `SiteStockSection`). Listing table with code, name, manager/contact, location, start/expected end dates, lifecycle status badge + inline status selector strictly using backend `SITE_STATUSES` (`PLANNED`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `CANCELLED`); search (`q` by code or name), status filter, sort (`name` / `siteCode` / `status` / `updatedAt` / `createdAt`), pagination, **Add**, **Edit**, and **Delete** with confirmation dialog (surfaces `409 SITE_IN_USE`).
  - `SiteFormModal.tsx`, `schema.ts`, `api.ts` — Uses HTML `date` and `tel` inputs, validates `expectedEndDate >= startDate` matching backend rules, handles `400 INVALID_DATE_RANGE` and `409 DUPLICATE_SITE_CODE`, and invalidates `siteKeys.all`, `dashboardKeys.all`, and `dashboardKeys.storeStatus()`.
- **Navigation & Shell:**
  - Updated `apps/web/src/app/AppShell.tsx` to add **Suppliers** (`/suppliers` using existing `UsersIcon`), keep **Warehouses** (`/warehouses`) and **Construction Sites** (`/sites`), update page titles/breadcrumbs, and include `supplierKeys.all`, `warehouseKeys.all`, and `siteKeys.all` in the global **Refresh** button invalidation.
  - Updated `apps/web/src/app/App.tsx` to mount `SuppliersPage`, `WarehousesPage`, and `SitesPage`.

### 26.2 Existing Backend API Endpoints Integrated

| Method   | Endpoint                 | Usage                                                              |
| :------- | :----------------------- | :----------------------------------------------------------------- |
| `GET`    | `/api/v1/suppliers`      | Paginated list, search (`q`: name/code/phone), `isActive`, sort    |
| `POST`   | `/api/v1/suppliers`      | Create supplier                                                    |
| `PATCH`  | `/api/v1/suppliers/:id`  | Edit supplier & activate/deactivate toggle                         |
| `DELETE` | `/api/v1/suppliers/:id`  | Delete unused supplier (`204`, handles `409 SUPPLIER_IN_USE`)      |
| `GET`    | `/api/v1/warehouses`     | Paginated list, search (`q`: name/code), `isActive`, sort          |
| `POST`   | `/api/v1/warehouses`     | Create warehouse                                                   |
| `PATCH`  | `/api/v1/warehouses/:id` | Edit warehouse & activate/deactivate toggle                        |
| `DELETE` | `/api/v1/warehouses/:id` | Delete unused warehouse (`204`, handles `409 WAREHOUSE_IN_USE`)    |
| `GET`    | `/api/v1/sites`          | Paginated list, search (`q`: name/code), `status`, sort            |
| `POST`   | `/api/v1/sites`          | Create construction site                                           |
| `PATCH`  | `/api/v1/sites/:id`      | Edit site & lifecycle `status` changes (`SITE_STATUSES`)           |
| `DELETE` | `/api/v1/sites/:id`      | Delete unused construction site (`204`, handles `409 SITE_IN_USE`) |

### 26.3 Validation & Backend Nuances Handled

- Reused shared `phoneSchema`, `isoDateSchema`, `SITE_STATUSES`, and sort field constants from `@inventory/shared`.
- Observed backend `PATCH` behavior: empty strings are rejected by validated optional fields (`email` and `gstNumber` on suppliers, `phone` on warehouses, `contactNumber`, `startDate`, and `expectedEndDate` on sites). Minimal PATCH builders omit those blank values on edit and forms display a concise note when editing an existing value.
- Plain optional string fields (`contactPerson`, `address`, `notes`, `city`, `state`, `pincode`, `description`, `siteManager`) send `''` when cleared so clearing persists on the backend.

### 26.4 Files Created or Modified

**Created:**

- `apps/web/src/features/suppliers/schema.ts`, `schema.test.ts`, `api.ts`, `api.test.ts`, `SupplierFormModal.tsx`, `SuppliersPage.tsx`
- `apps/web/src/features/warehouses/schema.ts`, `schema.test.ts`, `api.ts`, `api.test.ts`, `WarehouseFormModal.tsx`, `WarehousesPage.tsx`
- `apps/web/src/features/sites/schema.ts`, `schema.test.ts`, `api.ts`, `api.test.ts`, `SiteFormModal.tsx`, `SitesPage.tsx`

**Modified:**

- `apps/web/src/app/AppShell.tsx`, `apps/web/src/app/App.tsx`, `PROJECT_STATUS.md`

### 26.5 Tests & Verification Results

| Check                  | Result | Details                                                                                                                                                                                                                                                                                 |
| :--------------------- | :----- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                                                                                                                                                                                              |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                                                                                                                                                                                        |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                                                                                                                                       |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `452ms`, CSS `29.49 kB`, JS `576.89 kB`)                                                                                                                                                                                        |
| `npm run test`         | PASS   | **31/31 suites, 118/118 tests passed** (`shared`: 1 suite / 3 tests; `api`: 17 suites / 76 tests; `web`: 13 suites / 39 tests — adding `suppliers`, `warehouses`, and `sites` schema + API contract tests covering validation, minimal PATCH, conflict codes, and `INVALID_DATE_RANGE`) |

### 26.6 Known Limitations

- Clearing existing validated optional fields (`email`, `gstNumber`, `phone`, `contactNumber`, `startDate`, `expectedEndDate`) is not supported by current backend `PATCH` schemas (clearly noted in edit modals).
- No DOM/component rendering test runner (jsdom/Testing Library) is installed; automated frontend tests cover API client CRUD/conflict contracts, validation schemas, payload builders, and formatters.
- Production Vite bundle logs a `>500 kB` chunk size warning (`576.89 kB` before gzip, `157.17 kB` gzipped) because route code-splitting (`React.lazy`) has not been added yet.
- In-memory backend store resets on server restart; no stock operations, purchasing, GRN, auth/RBAC, or billing UI yet.

### 26.7 Recommended Next Task (Historical — From Task 07B)

Superseded by Task 07C below.

---

## 27. Task 07C Development Report — Purchase Orders & Goods Receiving (GRN) Frontend

**Status:** Complete  
**Dependencies Added:** **None** (reused existing React 19, Vite 8, Tailwind v4, React Router 8, TanStack Query 5, React Hook Form 7, `@hookform/resolvers`, Zod 4, and `@inventory/shared`).  
**Scope Check:** Frontend-only task. Zero backend changes made. No stock transfers, stock adjustments, material consumption, returns, wastage, vendor payments, GST invoicing, accounting, auth/RBAC, or database integration added.

### 27.1 Pages & Components Implemented

- **Pure BigInt Decimal & Idempotency Helpers (`apps/web/src/lib/decimal.ts`):**
  - `parseScaledQuantity`, `compareQuantities`, `isPositiveQuantityString`, `calculateLineTotalPreview` (exact `BigInt` half-up rounding matching backend `apps/api/src/lib/money.ts`), `sumMoneyTotalsPreview`, `getTodayIsoDate`, and `generateIdempotencyKey`.
- **Purchase Orders (`apps/web/src/features/purchase-orders/`):**
  - `PurchaseOrdersPage.tsx` — Tabbed view (**Manage Purchase Orders** | **Dashboard Summary** reusing `PurchaseSummarySection`). Table displays PO number (linked to detail page), created timestamp, supplier code/name, destination warehouse/site, order & expected delivery dates, status badge (`DRAFT`, `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED`), exact subtotal, and status-gated actions (**View**, **Edit** for `DRAFT`, **Order** for `DRAFT`, **Receive** for `ORDERED`/`PARTIALLY_RECEIVED`, **Cancel** for `DRAFT`/`ORDERED`). Supports search (`q`), status filter, supplier filter, sort (`createdAt` / `orderDate` / `poNumber` / `subtotal`), and pagination (`10` / `20` / `50`).
  - `PurchaseOrderFormModal.tsx` — Reusable React Hook Form + `useFieldArray` modal loading active suppliers, warehouses, sites, and materials from live APIs. Supports `WAREHOUSE` or `SITE` destinations, dynamic add/remove line items, unit auto-binding from selected material, duplicate-material validation, pure `BigInt` line total & subtotal previews, duplicate-submit guard, and backend error display.
  - `PurchaseOrderDetailPage.tsx` (`/purchases/:id`) — Full PO header, supplier details, destination & currency, schedule/subtotal, lifecycle action buttons (Edit Draft, Mark as Ordered, Record Goods Receipt, Cancel Order with receipt-history guard), line items table separating **Ordered**, **Received**, and **Remaining** quantities, and complete **Receipt History (GRNs)**.
  - `schema.ts` & `api.ts` — Lifecycle guard helpers (`canEditPurchaseOrder`, `canOrderPurchaseOrder`, `canCancelPurchaseOrder`, `canReceiveAgainstPurchaseOrder`), form schemas, minimal payload builders, and TanStack Query hooks invalidating `purchaseOrderKeys.all`, `dashboardKeys.all`, and `dashboardKeys.storeStatus()`.
- **Goods Receiving / GRN (`apps/web/src/features/goods-receipts/`):**
  - `GoodsReceiptsPage.tsx` (`/goods-receipts`) — Paginated GRN list with search (`q`: GRN # or delivery note), PO filter, date range filters (`fromDate` / `toDate`), sort (`createdAt` / `receivedDate` / `grnNumber`), details modal, and **Record Goods Receipt** action (also auto-opens via `?poId=<uuid>`).
  - `RecordGoodsReceiptModal.tsx` — Two-step workflow (**Enter Quantities** → **Review & Confirm**) selecting eligible `ORDERED` / `PARTIALLY_RECEIVED` POs, showing ordered / previously received / remaining quantities per line, optional delivery note number & notes, **Fill All Remaining** shortcut, positive & `<= remainingQuantity` validation, **Refresh PO Quantities** recovery button on concurrent conflicts, and **Idempotency-Key** header management.
  - `GoodsReceiptDetailModal.tsx` — Full receipt summary, linked PO link, destination, delivery note, notes, received item snapshots, and idempotency key.
  - `schema.ts` & `api.ts` — Draft validation, `resolveSubmissionIdempotencyKey` (retains identical key on retry of the exact same payload and rotates when payload changes), and TanStack Query mutation invalidating `goodsReceiptKeys.all`, `purchaseOrderKeys.all`, `dashboardKeys.all`, and `dashboardKeys.storeStatus()`.
- **Shared Frontend Infrastructure:**
  - Extended `apps/web/src/lib/api-client.ts` `post()` with optional custom `headers` (for `Idempotency-Key`).
  - Added `fetchAll*Request` / `useAll*` hooks to `suppliers/api.ts`, `warehouses/api.ts`, `sites/api.ts`, and `materials/api.ts`.
  - Added `ClipboardCheckIcon` to `Icons.tsx`.
  - Updated `AppShell.tsx` (**Purchase Orders**, **Goods Receiving**, `/purchases/:id` breadcrumb, and global **Refresh** invalidation) and `App.tsx` routes.

### 27.2 Existing Backend Endpoints Integrated

| Method  | Endpoint                             | Usage                                                         |
| :------ | :----------------------------------- | :------------------------------------------------------------ |
| `GET`   | `/api/v1/purchase-orders`            | Paginated PO list, search, status/supplier filter, sort       |
| `GET`   | `/api/v1/purchase-orders/:id`        | PO details, ordered/received/remaining lines, receipt history |
| `POST`  | `/api/v1/purchase-orders`            | Create `DRAFT` PO                                             |
| `PATCH` | `/api/v1/purchase-orders/:id`        | Update `DRAFT` PO                                             |
| `POST`  | `/api/v1/purchase-orders/:id/order`  | Transition `DRAFT` → `ORDERED`                                |
| `POST`  | `/api/v1/purchase-orders/:id/cancel` | Cancel `DRAFT` or unreceived `ORDERED` PO                     |
| `GET`   | `/api/v1/goods-receipts`             | Paginated GRN list, search, PO/date range filter, sort        |
| `GET`   | `/api/v1/goods-receipts/:id`         | GRN details                                                   |
| `POST`  | `/api/v1/goods-receipts`             | Atomic GRN post with `Idempotency-Key` header                 |

### 27.3 Idempotency & Validation Behavior

- **GRN Idempotency:** Each new receipt payload generates a UUID-backed `Idempotency-Key` (`grn-<uuid>`). Retrying an identical failed submission reuses the exact same key (Button switches to **Retry Submission**). Modifying any field in the receipt rotates to a fresh key so stale conflict errors are avoided. Exact replays (`200`, `idempotentReplay: true`) are confirmed clearly in the success banner.
- **No floating-point math:** PO line previews, subtotals, GRN positivity checks, and `receivedQuantity <= remainingQuantity` checks all execute with pure `BigInt` helpers.
- **Backend authority:** All server conflict/validation codes (`PURCHASE_ORDER_HAS_RECEIPTS`, `INVALID_PO_STATUS_FOR_RECEIPT`, `OVER_RECEIPT_NOT_ALLOWED`, `IDEMPOTENCY_KEY_CONFLICT`, etc.) surface clearly with a one-click **Refresh PO Quantities** recovery action in the GRN modal.

### 27.4 Files Created or Modified

**Created:**

- `apps/web/src/lib/decimal.ts`, `apps/web/src/lib/decimal.test.ts`
- `apps/web/src/features/purchase-orders/schema.ts`, `schema.test.ts`, `api.ts`, `api.test.ts`, `PurchaseOrderFormModal.tsx`, `PurchaseOrdersPage.tsx`, `PurchaseOrderDetailPage.tsx`
- `apps/web/src/features/goods-receipts/schema.ts`, `schema.test.ts`, `api.ts`, `api.test.ts`, `GoodsReceiptDetailModal.tsx`, `RecordGoodsReceiptModal.tsx`, `GoodsReceiptsPage.tsx`

**Modified:**

- `apps/web/src/lib/api-client.ts`, `apps/web/src/components/Icons.tsx`, `apps/web/src/app/AppShell.tsx`, `apps/web/src/app/App.tsx`
- `apps/web/src/features/suppliers/api.ts`, `warehouses/api.ts`, `sites/api.ts`, `materials/api.ts` (added `useAll*` helpers)
- `PROJECT_STATUS.md`

### 27.5 Tests & Verification Results

| Check                  | Result | Details                                                                                                                                                                                                                                         |
| :--------------------- | :----- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                                                                                                                                                      |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                                                                                                                                                |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                                                                                               |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` in `460ms`, CSS `32.01 kB`, JS `643.53 kB`)                                                                                                                                                |
| `npm run test`         | PASS   | **36/36 suites, 130/130 tests passed** (`shared`: 1 suite / 3 tests; `api`: 17 suites / 76 tests; `web`: 18 suites / 51 tests — initial run hit a transient 5s worker-startup timeout in `apps/api/src/app.test.ts`; re-run exited `0` cleanly) |

### 27.6 Known Limitations

- Clearing an existing `expectedDeliveryDate` on a `DRAFT` PO is not supported by the current backend `PATCH` schema (noted in the edit modal).
- No DOM/component rendering test runner is installed; automated frontend tests cover pure `BigInt` decimal helpers, validation schemas, lifecycle guards, idempotency retry behavior, and API contracts.
- Production Vite bundle logs a `>500 kB` chunk warning (`643.53 kB` before gzip, `170.03 kB` gzipped) because route code-splitting (`React.lazy`) has not been added yet.
- In-memory backend store resets on server restart; no stock operations/transfers, consumption/returns/wastage UI, auth/RBAC, or billing yet.

### 27.7 Recommended Next Task (Historical — From Task 07C)

Superseded by Task 07D below.

---

## 28. Task 07D Development Report — Stock Operations & Transfer Management Frontend

**Status:** Complete  
**Dependencies Added:** **None** (reused existing React 19, Vite 8, Tailwind v4, React Router 8, TanStack Query 5, React Hook Form 7, `@hookform/resolvers`, Zod 4, and `@inventory/shared`).  
**Scope Check:** Frontend-only task. Zero backend changes made. No material consumption, returns, wastage, PO/GRN changes, auth/RBAC, billing, direct balance editing, or database integration added.

### 28.1 Pages & Components Created

- **BigInt Math Extensions (`apps/web/src/lib/decimal.ts`):**
  - Added pure `BigInt` `formatScaledQuantity`, `addQuantities`, and `subtractQuantities` (returns `{ value, negative }`) with zero float arithmetic.
- **Inventory API & Schemas (`apps/web/src/features/inventory/`):**
  - `schema.ts` — Zod form schemas & payload builders for `stock-in`, `stock-out`, `adjustments` (delta-based `direction: 'IN' | 'OUT'` matching backend contract), and `transfers` (enforces distinct source/destination locations), plus pure `BigInt` `checkSufficientBalance()`.
  - `api.ts` — Typed request functions and TanStack Query hooks (`useStockBalances`, `useStockBalanceLookup`, `useStockMovements`, `useStockTransfers`, `usePostStockIn`, `usePostStockOut`, `usePostStockAdjustment`, `usePostStockTransfer`). Every mutating POST sends the `Idempotency-Key` HTTP header and invalidates `inventoryKeys.all`, `dashboardKeys.all`, and `dashboardKeys.storeStatus()`.
- **Stock Operations (`/inventory/operations`):**
  - `StockOperationsPage.tsx` — Tabs for **Stock In**, **Stock Out**, and **Adjustments**, plus a read-only paginated **Current Stock Balances** table below.
  - `components/StockInForm.tsx` — Manual stock-in supporting active materials, `WAREHOUSE` or `SITE` destination, live destination balance lookup, optional unit cost/reference/notes, required reason, and retained `Idempotency-Key` on retry.
  - `components/StockOutForm.tsx` — Manual stock-out showing live available balance and instant `BigInt` insufficient-stock warning (backend remains final authority).
  - `components/StockAdjustmentForm.tsx` — Exact backend delta model (`IN` = `ADJUSTMENT_IN` / `OUT` = `ADJUSTMENT_OUT`), live **Before / Delta / Projected After** `BigInt` preview flagging negative results, required reason, confirmation dialog before commit, and retained `Idempotency-Key` on retry.
- **Stock Transfers (`/inventory/transfers`):**
  - `StockTransfersPage.tsx` — Transfer history table with material, source/destination type, date range filters, sort, pagination, and **New Transfer** button.
  - `StockTransferFormModal.tsx` — Supports all 4 backend-supported combinations (`WH→WH`, `WH→SITE`, `SITE→WH`, `SITE→SITE`) via a single atomic `POST /api/v1/inventory/transfers` request with source balance preview, distinct-location validation, and retained `Idempotency-Key` on retry.
- **Stock Movement Ledger (`/inventory/movements`):**
  - `StockMovementsPage.tsx` — Read-only immutable ledger table with material, location type, movement type (`STOCK_MOVEMENT_TYPES`), date range filters, sort, and pagination (zero edit or delete controls).
- **Navigation & Icons:**
  - Added `SwapIcon`, `SlidersIcon`, and `LedgerIcon` to `Icons.tsx`.
  - Updated `AppShell.tsx` (added **Stock Operations**, **Stock Transfers**, **Movement Ledger**, and invalidated `inventoryKeys.all` on global **Refresh**) and `App.tsx`.

### 28.2 Existing Backend Endpoints Integrated

| Method | Endpoint                        | Usage                                                            |
| :----- | :------------------------------ | :--------------------------------------------------------------- |
| `POST` | `/api/v1/inventory/stock-in`    | Manual stock-in (`Idempotency-Key` header)                       |
| `POST` | `/api/v1/inventory/stock-out`   | Manual stock-out (`Idempotency-Key` header)                      |
| `POST` | `/api/v1/inventory/adjustments` | Delta-based `IN`/`OUT` adjustment (`Idempotency-Key` header)     |
| `POST` | `/api/v1/inventory/transfers`   | Atomic paired transfer across WH/Site (`Idempotency-Key` header) |
| `GET`  | `/api/v1/inventory/balances`    | Balance lookup & paginated read-only balances table              |
| `GET`  | `/api/v1/inventory/movements`   | Filtered, paginated immutable movement ledger                    |
| `GET`  | `/api/v1/inventory/transfers`   | Filtered, paginated completed transfers history                  |

### 28.3 Idempotency & Safety Guarantees

- Reused `resolveSubmissionIdempotencyKey` from `features/goods-receipts/schema.ts`: identical failed submissions reuse the exact same `Idempotency-Key` (button labels switch to **Retry …**); changing any payload field automatically rotates to a fresh key; `idempotentReplay: true` responses are explicitly noted.
- Zero direct stock balance editing exists anywhere in the UI.
- All quantities and adjustment previews use pure `BigInt` scale-`4` arithmetic; no JS floats.

### 28.4 Files Created or Modified

**Created:**

- `apps/web/src/features/inventory/schema.ts`, `schema.test.ts`, `api.ts`, `api.test.ts`
- `apps/web/src/features/inventory/components/StockInForm.tsx`, `StockOutForm.tsx`, `StockAdjustmentForm.tsx`
- `apps/web/src/features/inventory/StockOperationsPage.tsx`, `StockTransferFormModal.tsx`, `StockTransfersPage.tsx`, `StockMovementsPage.tsx`

**Modified:**

- `apps/web/src/lib/decimal.ts`, `apps/web/src/lib/decimal.test.ts`
- `apps/web/src/components/Icons.tsx`, `apps/web/src/app/AppShell.tsx`, `apps/web/src/app/App.tsx`, `PROJECT_STATUS.md`

### 28.5 Tests & Verification Results

| Check                  | Result | Details                                                                                                                                                                                                 |
| :--------------------- | :----- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                                                                                                              |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                                                                                                        |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                                                       |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` verified exit `0`)                                                                                                                                 |
| `npm run test`         | PASS   | **38/38 suites, 138/138 tests passed** (`shared`: 1 suite / 3 tests; `api`: 17 suites / 76 tests; `web`: 20 suites / 59 tests — adding `inventory/schema`, `inventory/api`, and `BigInt` add/sub tests) |

### 28.6 Known Limitations

- No DOM/component rendering test runner is installed; automated frontend tests cover pure `BigInt` helpers, validation schemas, balance checks, idempotency retry/rotation, and API contracts.
- Vite production build emits a `>500 kB` chunk warning because routes are not yet code-split (`React.lazy`).
- In-memory backend store resets on server restart; no consumption, returns, wastage UI, auth/RBAC, or billing yet.

### 28.7 Recommended Next Task (Historical — From Task 07D)

Superseded by Task 07E below.

---

## 29. Task 07E Development Report — Material Consumption, Returns & Wastage Frontend

**Status:** Complete  
**Dependencies Added:** **None** (reused existing React 19, Vite 8, Tailwind v4, React Router 8, TanStack Query 5, React Hook Form 7, `@hookform/resolvers`, Zod 4, and `@inventory/shared`).  
**Scope Check:** Frontend-only task. Zero backend changes made. No new transaction types, database installation, auth/RBAC, billing, invoices, payments, or unrelated dashboard redesign added.

### 29.1 Pages & Components Created

- **Material Consumption (`/inventory/consumption` — `apps/web/src/features/consumptions/`):**
  - `ConsumptionsPage.tsx` — Table with reference (`CON-#`), created timestamp, site, material badges with exact quantities/units, consumption date, work description/notes; search (`q`), site/material/date range filters, sort (`createdAt` / `consumptionDate` / `consumptionNumber`), pagination, **Record Consumption**, and **Details**.
  - `RecordConsumptionModal.tsx` — Multi-item React Hook Form + `useFieldArray` modal loading `ACTIVE` sites and active materials, fetching all site balances in one query (`useStockBalances`) to show live available stock per line, auto-binding unit, checking duplicates & exact `BigInt` positive quantity/insufficient-stock warnings, and retaining `Idempotency-Key` on retry.
  - `ConsumptionDetailModal.tsx` — Fetches `GET /api/v1/inventory/consumptions/:id` showing item snapshots and linked `STOCK_OUT` movement count.
  - `schema.ts` & `api.ts` — Validation, payload builder, and mutation invalidating `consumptionKeys.all`, `inventoryKeys.all`, `dashboardKeys.all`, and `dashboardKeys.storeStatus()`.
- **Material Returns (`/inventory/returns` — `apps/web/src/features/returns/`):**
  - `ReturnsPage.tsx` — Table with reference (`RET-#`), source site → destination warehouse route, returned material badges, reason badge (`RETURN_REASONS`), return date; search (`q`), site/warehouse/material/reason/date range filters, sort, pagination, **Record Return**, and **Details**.
  - `RecordReturnModal.tsx` — Multi-item form enforcing `ACTIVE` source site → active warehouse, live source site balance per line, required `RETURN_REASONS` selection, exact `BigInt` validation, and retained `Idempotency-Key` on retry.
  - `ReturnDetailModal.tsx` — Fetches `GET /api/v1/inventory/returns/:id` showing paired movement count.
  - `schema.ts` & `api.ts` — Validation, payload builder, and mutation invalidating `returnKeys.all`, `inventoryKeys.all`, `dashboardKeys.all`, and `dashboardKeys.storeStatus()`.
- **Material Wastage (`/inventory/wastage` — `apps/web/src/features/wastages/`):**
  - `WastagesPage.tsx` — Table with reference (`WAS-#`), site, wasted material badges, reason badge (`WASTAGE_REASONS`), wastage date; search (`q`), site/material/reason/date range filters, sort, pagination, **Record Wastage**, and **Details**.
  - `RecordWastageModal.tsx` — Multi-item form for `ACTIVE` site with live site balance per line, required `WASTAGE_REASONS` selection, optional description/line detail/notes, exact `BigInt` validation, and retained `Idempotency-Key` on retry.
  - `WastageDetailModal.tsx` — Fetches `GET /api/v1/inventory/wastages/:id` showing linked `WASTAGE` movement count.
  - `schema.ts` & `api.ts` — Validation, payload builder, and mutation invalidating `wastageKeys.all`, `inventoryKeys.all`, `dashboardKeys.all`, and `dashboardKeys.storeStatus()`.
- **Navigation & Icons:**
  - Added `UndoIcon` and `FlameIcon` to `Icons.tsx`.
  - Updated `AppShell.tsx` (added **Material Consumption**, **Material Returns**, **Material Wastage**; renamed `/usage` to **Usage Summary**; added all 3 query keys to global **Refresh**) and `App.tsx`.

### 29.2 Existing Backend Endpoints Integrated

| Method | Endpoint                             | Usage                                                                |
| :----- | :----------------------------------- | :------------------------------------------------------------------- |
| `POST` | `/api/v1/inventory/consumptions`     | Record atomic multi-item site consumption (`Idempotency-Key` header) |
| `GET`  | `/api/v1/inventory/consumptions`     | Filtered, searchable, sorted, paginated consumption list             |
| `GET`  | `/api/v1/inventory/consumptions/:id` | Consumption detail with linked `STOCK_OUT` movements                 |
| `POST` | `/api/v1/inventory/returns`          | Record atomic site→warehouse return (`Idempotency-Key` header)       |
| `GET`  | `/api/v1/inventory/returns`          | Filtered, searchable, sorted, paginated returns list                 |
| `GET`  | `/api/v1/inventory/returns/:id`      | Return detail with paired `STOCK_OUT` / `STOCK_IN` movements         |
| `POST` | `/api/v1/inventory/wastages`         | Record atomic site wastage (`Idempotency-Key` header)                |
| `GET`  | `/api/v1/inventory/wastages`         | Filtered, searchable, sorted, paginated wastage list                 |
| `GET`  | `/api/v1/inventory/wastages/:id`     | Wastage detail with linked `WASTAGE` movements                       |

### 29.3 Transaction Safety, Validation & Cache Invalidation

- All 3 workflows are strictly immutable (no update/delete buttons exist) and submit through the existing backend atomic endpoints (zero client-side balance edits or split movement requests).
- Reused shared `resolveSubmissionIdempotencyKey` (`con-`, `ret-`, `was-` prefixes) so retries of identical failed submissions reuse the exact same `Idempotency-Key` and edited payloads rotate to a fresh key.
- Reused existing `BigInt` `checkSufficientBalance()`, `getTodayIsoDate()`, and shared Zod enums (`RETURN_REASONS`, `WASTAGE_REASONS`, `MEASUREMENT_UNITS`).
- Every successful mutation invalidates its own feature cache plus `inventoryKeys.all` (balances, movements, transfers), `dashboardKeys.all` (summary, warehouse stock, site stock, usage summary, recent activity), and `dashboardKeys.storeStatus()`.

### 29.4 Files Created or Modified

**Created:**

- `apps/web/src/features/consumptions/schema.ts`, `schema.test.ts`, `api.ts`, `api.test.ts`, `RecordConsumptionModal.tsx`, `ConsumptionDetailModal.tsx`, `ConsumptionsPage.tsx`
- `apps/web/src/features/returns/schema.ts`, `schema.test.ts`, `api.ts`, `api.test.ts`, `RecordReturnModal.tsx`, `ReturnDetailModal.tsx`, `ReturnsPage.tsx`
- `apps/web/src/features/wastages/schema.ts`, `schema.test.ts`, `api.ts`, `api.test.ts`, `RecordWastageModal.tsx`, `WastageDetailModal.tsx`, `WastagesPage.tsx`

**Modified:**

- `apps/web/src/components/Icons.tsx`, `apps/web/src/app/AppShell.tsx`, `apps/web/src/app/App.tsx`, `PROJECT_STATUS.md`

### 29.5 Tests & Verification Results

| Check                  | Result | Details                                                                                                                                                                                                  |
| :--------------------- | :----- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                                                                                                               |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                                                                                                         |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                                                        |
| `npm run build`        | PASS   | `shared` (`tsc`), `api` (`tsc`), `web` (`vite build` verified exit `0`)                                                                                                                                  |
| `npm run test`         | PASS   | **44/44 suites, 150/150 tests passed** (`shared`: 1 suite / 3 tests; `api`: 17 suites / 76 tests; `web`: 26 suites / 71 tests — adding schema & API tests for `consumptions`, `returns`, and `wastages`) |

### 29.6 Known Limitations

- No DOM/component rendering test runner is installed; automated frontend tests cover pure validation schemas, payload builders, `BigInt` decimal helpers, idempotency retry/rotation, and API contracts.
- Vite production build logs a `>500 kB` chunk warning because routes are not yet code-split (`React.lazy`).
- In-memory backend store resets on server restart; no PostgreSQL persistence, authentication/RBAC, or billing yet.
- `apps/web/src/features/dashboard/PlaceholderPage.tsx` remains unused.

### 29.7 Recommended Next Task (Historical — From Task 07E)

Superseded by Task 07F below.

---

## 30. Task 07F Development Report — Frontend QA, Component Testing & Performance Optimization

**Status:** Complete  
**Scope Check:** No PostgreSQL/Drizzle, database migrations, auth/RBAC, billing/invoices/payments, new backend transaction types, or unrelated redesigns added. Zero backend source files modified.

### 30.1 Route-Based Code Splitting & Cleanup

- Converted all route-level page imports in `apps/web/src/app/App.tsx` to `React.lazy()` wrapped in `<Suspense fallback={<LoadingBlock label="Loading page…" />}>`, keeping `AppShell` mounted persistently across navigation.
- Added `apps/web/src/components/RouteErrorBoundary.tsx` wrapping `<Suspense>` to handle lazy chunk load failures gracefully with **Try Again** and **Reload App** actions (auto-resets on route change).
- Deleted unused `apps/web/src/features/dashboard/PlaceholderPage.tsx` after confirming zero references across `apps/web/src`.
- Changed `apiClient` default `fetchImpl` in `apps/web/src/lib/api-client.ts` to `(...args) => globalThis.fetch(...args)` so runtime fetch stubbing works reliably in component tests without changing production behavior.

### 30.2 Production Bundle Comparison (Before vs After Code Splitting)

| Metric                 | Before (Task 07E)              | After (Task 07F)                                    | Improvement                                               |
| :--------------------- | :----------------------------- | :-------------------------------------------------- | :-------------------------------------------------------- |
| JS Chunks              | `1` monolithic bundle          | **`29` code-split chunks**                          | Route-level on-demand loading                             |
| Initial Entry JS       | `753.21 kB` (`184.63 kB` gzip) | **`454.23 kB` (`132.59 kB` gzip)**                  | **`-298.98 kB (-39.7%)` raw / `-52.04 kB (-28.2%)` gzip** |
| Largest Route Chunk    | N/A                            | `23.71 kB` (`4.98 kB` gzip — `StockOperationsPage`) | Shared `zod` split to `45.40 kB` (`15.69 kB` gzip)        |
| Vite `>500 kB` Warning | Present                        | **Eliminated (`0` warnings)**                       | Clean production build                                    |
| CSS Bundle             | `32.42 kB` (`6.59 kB` gzip)    | `32.25 kB` (`6.56 kB` gzip)                         | Essentially unchanged                                     |

### 30.3 Component Testing Setup & Tests Added

- **Dev Dependencies Added (`@inventory/web`):** `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom` (0 vulnerabilities).
- **Vitest Configuration (`apps/web/vitest.config.ts`):** Enabled `jsdom`, `@vitejs/plugin-react`, `setupFiles: ['./src/test/setup.ts']`, `include: ['src/**/*.test.{ts,tsx}']`, and **`pool: 'vmThreads'`** (keeps per-file isolation and reduced web suite runtime from ~55s / Windows worker starvation down to **`5.67s`**).
- **Test Helpers:** `apps/web/src/test/setup.ts`, `apps/web/src/test/render.tsx`.
- **Component Test Suites Added (12 new RTL interaction tests):**
  - `apps/web/src/app/App.test.tsx` (2 tests) — sidebar navigation, demo banner, route transition to Categories empty state, and API error banner display.
  - `apps/web/src/features/materials/MaterialFormModal.test.tsx` (1 test) — required fields, negative reorder level rejection, submit disabled while pending (duplicate-submit prevention), and successful `POST`.
  - `apps/web/src/features/purchase-orders/PurchaseOrderFormModal.test.tsx` (1 test) — empty validation, dynamic line add/remove, duplicate material rejection, and exact `BigInt` subtotal preview (`₹301.01`).
  - `apps/web/src/features/goods-receipts/RecordGoodsReceiptModal.test.tsx` (1 test) — over-receiving block, 2-step review flow, and `Idempotency-Key` header verification on `POST`.
  - `apps/web/src/features/inventory/StockOperations.test.tsx` (4 tests) — Stock-In validation, Stock-Out live insufficient-stock warning, Stock Adjustment `BigInt` before/after preview + confirmation dialog, and Transfer same-location rejection.
  - `apps/web/src/features/consumptions/UsageModals.test.tsx` (3 tests) — Consumption, Return, and Wastage required/positive validation + live site insufficient-stock warnings.

### 30.4 Live End-to-End Browser QA Results (`http://localhost:5173`)

Executed in a real browser against the running Fastify API (in-memory demo store, **0 restarts** during test run):

- **Dashboard & Navigation:** **PASS** — initial KPIs (`10` materials, `4` suppliers, `2` warehouses, `2` active sites, `10` tracked balances, `0` low stock, valuation `₹2,882,015.00`), Demo Storage Mode banner, **all 15 sidebar routes loaded**, direct URL load (`/inventory/materials`), search filtering (`CEM` → 2 materials), global **Refresh** button, and responsive mobile drawer (`390×844` open & close). **0 console errors, 0 failed API requests (`>= 400`).**

### 30.5 Live Inventory Consistency Scenarios (Exact Decimal Math)

Material: **OPC 53 Grade Cement (`MAT-CEM-001`, `bag`)** · Warehouse: **`WH-CTR`** · Site: **`SITE-MTR`**

| Scenario            | Operation                                         | Before                             | After                               | Status   |
| :------------------ | :------------------------------------------------ | :--------------------------------- | :---------------------------------- | :------- |
| **A — Stock In**    | `+25.5 bag` @ `420` (`WH-CTR`, `QA Stock In`)     | `WH-CTR: 850 bag` (`₹385.00`)      | `WH-CTR: 875.5 bag` (`₹386.01`)     | **PASS** |
| **B — Transfer**    | `10.25 bag` `WH-CTR → SITE-MTR` (`TRF-000001`)    | `WH-CTR: 875.5`, `SITE-MTR: 0`     | `WH-CTR: 865.25`, `SITE-MTR: 10.25` | **PASS** |
| **C — Consumption** | `4.5 bag` at `SITE-MTR` (`CON-000001`)            | `SITE-MTR: 10.25`                  | `SITE-MTR: 5.75`                    | **PASS** |
| **D — Return**      | `2.25 bag` `SITE-MTR → WH-CTR` (`RET-000001`)     | `SITE-MTR: 5.75`, `WH-CTR: 865.25` | `SITE-MTR: 3.5`, `WH-CTR: 867.5`    | **PASS** |
| **E — Wastage**     | `1.5 bag` at `SITE-MTR` (`WAS-000001`, `DAMAGED`) | `SITE-MTR: 3.5`                    | `SITE-MTR: 2`                       | **PASS** |

- **Conservation Check:** Starting total `bag` stock `1,270` + `25.5` (In) − `4.5` (Consumption) − `1.5` (Wastage) = **`1,289.5 bag`** (exact match on Dashboard!).
- **Ledger & Dashboard Check:** Movement ledger shows **`17` total movements** (`10` opening + `7` new entries including paired `TRANSFER_OUT`/`TRANSFER_IN` and return `STOCK_OUT`/`STOCK_IN`). Recent Activity shows **`15` deduplicated business entries**. Tracked Balances updated `10 → 11`; valuation updated `₹2,882,015.00 → ₹2,890,408.87`.

### 30.6 Checks Not Performed in This Pass

- Live browser `DELETE` conflict modal click-through (covered by backend API integration tests and frontend `api-client` / module tests).
- Cross-browser matrix (Firefox/Safari) — live QA executed in Chromium webview.

### 30.7 Final Verification Results

| Check                  | Result | Details                                                                                                                         |
| :--------------------- | :----- | :------------------------------------------------------------------------------------------------------------------------------ |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                                      |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                                |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                               |
| `npm run build`        | PASS   | `29` JS chunks, entry `454.23 kB` (`132.59 kB` gzip), `0` Vite warnings                                                         |
| `npm run test`         | PASS   | **50/50 test files, 162/162 tests** (`shared`: 3, `api`: 76, `web`: **83** across 32 suites in `5.67s` via `pool: 'vmThreads'`) |

### 30.8 Files Created, Modified & Deleted

- **Created:** `apps/web/src/components/RouteErrorBoundary.tsx`, `apps/web/src/test/setup.ts`, `apps/web/src/test/render.tsx`, `apps/web/src/app/App.test.tsx`, `apps/web/src/features/materials/MaterialFormModal.test.tsx`, `apps/web/src/features/purchase-orders/PurchaseOrderFormModal.test.tsx`, `apps/web/src/features/goods-receipts/RecordGoodsReceiptModal.test.tsx`, `apps/web/src/features/inventory/StockOperations.test.tsx`, `apps/web/src/features/consumptions/UsageModals.test.tsx`
- **Modified:** `apps/web/src/app/App.tsx`, `apps/web/src/lib/api-client.ts`, `apps/web/vitest.config.ts`, `apps/web/package.json`, `package-lock.json`, `PROJECT_STATUS.md`
- **Deleted:** `apps/web/src/features/dashboard/PlaceholderPage.tsx`

### 30.9 Recommended Next Task (Historical — From Task 07F)

Superseded by Task 08A below.

---

## 31. Task 08A Development Report — PostgreSQL and Drizzle Database Foundation

**Status:** Complete  
**Scope Check:** Database foundation only. All existing in-memory repositories, API routes, services, stock transaction writers, demo seed data, and React frontend pages remain untouched and fully operational. No PostgreSQL repository migration (Task 08B), authentication/RBAC, or billing/accounting changes were made.

### 31.1 PostgreSQL 16 Integration & Dependencies Installed (`@inventory/api`)

| Package       | Type    | Version Range | Notes                                                                                        |
| :------------ | :------ | :------------ | :------------------------------------------------------------------------------------------- |
| `drizzle-orm` | Runtime | `^0.45.4`     | Schema definitions, typed query builder, `node-postgres` adapter & migrator (`0` vulns)      |
| `pg`          | Runtime | `^8.23.1`     | `node-postgres` driver; returns PostgreSQL `NUMERIC` (OID 1700) as exact strings (`0` vulns) |
| `drizzle-kit` | Dev     | `^0.31.11`    | SQL migration generator & checker (`4` moderate dev-only transitive audit notices)           |
| `@types/pg`   | Dev     | `^8.23.1`     | TypeScript definitions for `pg`                                                              |

> **Audit Note:** Runtime dependencies (`drizzle-orm`, `pg`) reported `0` vulnerabilities. Dev-only `drizzle-kit` pulled `4 moderate` transitive vulnerabilities and deprecated `@esbuild-kit/*` warnings; `npm audit fix --force` was intentionally **not** run to avoid destructive version downgrades.

### 31.2 Drizzle Configuration & Database Scripts

- **`apps/api/drizzle.config.ts`:** `dialect: 'postgresql'`, `schema: './src/db/schema/index.ts'`, `out: './src/db/migrations'`, `strict: true`, `verbose: true`.
- **`apps/api/package.json` scripts added:**
  - `db:generate`: `drizzle-kit generate`
  - `db:migrate`: `tsx --env-file-if-exists=../../.env src/db/migrate.ts`
  - `db:check`: `drizzle-kit check`
- **`docker-compose.yml`:** Existing optional local `postgres:16-alpine` service with healthcheck preserved (Docker is not installed locally).

### 31.3 Database Connection, Environment Validation & Health Check

- **`apps/api/src/config/env.ts`:** Extended Zod env validation with `DB_POOL_MAX` (default `10`), `DB_IDLE_TIMEOUT_MS` (default `30000`), `DB_CONNECTION_TIMEOUT_MS` (default `5000`), and `DB_SSL` (default `'false'` → boolean). `DATABASE_URL` remains optional while the API runs in in-memory demo mode.
- **`.env.example`:** Documented `DB_POOL_MAX`, `DB_IDLE_TIMEOUT_MS`, `DB_CONNECTION_TIMEOUT_MS`, and `DB_SSL` with zero secrets. Actual `.env` files remain excluded by `.gitignore`.
- **`apps/api/src/db/client.ts`:** Provides `buildDatabaseConfig(env)`, `createDatabaseClient(config)` (`pg.Pool` + `drizzle(pool, { schema })`), `checkHealth()` (`SELECT 1 AS ok`), and `close()`.
- **`apps/api/src/db/migrate.ts`:** Standalone migrator using `drizzle-orm/node-postgres/migrator` pointing at `apps/api/src/db/migrations`.

### 31.4 Relational Schema Overview (19 Tables, 10 Enums)

All enums reuse `@inventory/shared` constants (`apps/api/src/db/schema/enums.ts`): `measurement_unit`, `location_type`, `site_status`, `stock_movement_type`, `stock_direction`, `purchase_order_status`, `return_reason`, `wastage_reason`, `completed_record_status`, and `idempotency_operation_kind`.

| Schema Module    | Tables                                                                                                                                            |
| :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| `master-data.ts` | `material_categories`, `materials`, `suppliers`, `warehouses`, `sites`                                                                            |
| `procurement.ts` | `purchase_orders`, `purchase_order_items`, `goods_receipts`, `goods_receipt_items`                                                                |
| `inventory.ts`   | `stock_balances`, `stock_movements` (append-only immutable ledger), `stock_transfers`, `idempotency_records`                                      |
| `usage.ts`       | `material_consumptions`, `material_consumption_items`, `material_returns`, `material_return_items`, `material_wastages`, `material_wastage_items` |

### 31.5 Exact Decimal Precision & Integrity Constraints

- **Zero floating-point columns:** All quantities, reorder levels, unit costs, and average unit costs use `NUMERIC(14, 4)`. All monetary totals (`purchase_orders.subtotal`, `purchase_order_items.line_total`) use `NUMERIC(14, 2)`.
- **Exact string driver behavior:** `pg` returns PostgreSQL `NUMERIC` values strictly as strings by default, matching the existing `BigInt` fixed-point helpers without silent conversion to JS `Number`.
- **Referential integrity:** Every foreign key across all 19 tables uses `ON DELETE RESTRICT` to prevent accidental deletion of referenced business or historical records.
- **Unique & lookup indexes:** Case-insensitive unique indexes via `lower(...)` on category names and master codes (`material_code`, `site_code`, `supplier_code`, `warehouse_code`), plus unique document numbers, `stock_balances (location_type, location_id, material_id)`, `stock_movements (idempotency_key)` (nullable unique), line-item deduplication indexes, and filter/date indexes.
- **Domain `CHECK` constraints:** Non-negative reorder levels/costs/totals/balances, positive transaction quantities, non-zero `quantity_delta`, `version >= 1`, site/PO date range checks, `received_quantity + remaining_quantity = ordered_quantity` on PO items, distinct source/destination locations and mutually-exclusive typed warehouse/site FKs on `stock_transfers`.
- **Ledger note for Task 08B:** `stock_movements_idempotency_key_uidx` is a unique index on nullable `idempotency_key`; multi-item or paired operations (transfers, GRNs, consumptions, returns, wastages) must assign unique scoped keys (e.g., `:out`/`:in`/`:item-N`) or `NULL` when persisting movements in Task 08B.

### 31.6 Generated Versioned Migration & Usage Instructions

- **SQL Migration:** `apps/api/src/db/migrations/0000_organic_king_cobra.sql` (409 lines: 10 enums, 19 tables, all FKs, indexes, and `CHECK` constraints)
- **Journal & Snapshot:** `apps/api/src/db/migrations/meta/_journal.json`, `apps/api/src/db/migrations/meta/0000_snapshot.json`
- **Apply once PostgreSQL 16 is available:**
  1. Start PostgreSQL 16 (locally or via `docker compose up -d postgres`).
  2. Set `DATABASE_URL` in `.env` (copied from `.env.example`).
  3. Run `npm run db:migrate --workspace=@inventory/api`.
  4. Verify schema consistency with `npm run db:check --workspace=@inventory/api` (and generate future schema diffs with `npm run db:generate --workspace=@inventory/api`).

### 31.7 Verification & Test Results

| Check                  | Result           | Details                                                                                                          |
| :--------------------- | :--------------- | :--------------------------------------------------------------------------------------------------------------- |
| `db:generate`          | PASS             | Generated `0000_organic_king_cobra.sql` (19 tables, 10 enums) cleanly                                            |
| `db:check`             | PASS             | `drizzle-kit check` reported schema & snapshot consistent                                                        |
| `npm run format:check` | PASS             | All matched files use Prettier code style!                                                                       |
| `npm run lint`         | PASS             | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                 |
| `npm run typecheck`    | PASS             | `shared`, `api`, `web` exited `0`                                                                                |
| `npm run build`        | PASS             | `shared`, `api`, `web` (`vite build` in `364ms`) exited `0`                                                      |
| `npm run test`         | PASS             | **51/51 test files, 167/167 tests** (`shared`: 3, `api`: **81** incl. `db.test.ts` 5 tests in `20ms`, `web`: 83) |
| Live `db:migrate`      | **NOT EXECUTED** | Neither `psql` nor `docker` is installed locally; migration was **not** run against a live PostgreSQL instance   |
| Live `checkHealth()`   | **NOT EXECUTED** | Requires a running PostgreSQL 16 instance                                                                        |

### 31.8 Known Limitations & Files Changed

- **Limitations:**
  - PostgreSQL 16 and Docker are not installed in this environment, so SQL execution against a live database (`db:migrate` and `checkHealth()`) remains unverified until a database server is available.
  - The API still runs exclusively on the in-memory repositories and demo seed data; `DATABASE_URL` is not yet wired into runtime repositories.
  - Dev-only `drizzle-kit` reports `4 moderate` transitive audit notices and deprecated `@esbuild-kit/*` warnings.
- **Created:** `apps/api/drizzle.config.ts`, `apps/api/src/db/schema/enums.ts`, `apps/api/src/db/schema/master-data.ts`, `apps/api/src/db/schema/procurement.ts`, `apps/api/src/db/schema/inventory.ts`, `apps/api/src/db/schema/usage.ts`, `apps/api/src/db/schema/index.ts`, `apps/api/src/db/client.ts`, `apps/api/src/db/migrate.ts`, `apps/api/src/db/index.ts`, `apps/api/src/db/db.test.ts`, `apps/api/src/db/migrations/0000_organic_king_cobra.sql`, `apps/api/src/db/migrations/meta/_journal.json`, `apps/api/src/db/migrations/meta/0000_snapshot.json`
- **Modified:** `apps/api/src/config/env.ts`, `.env.example`, `apps/api/package.json`, `package-lock.json`, `PROJECT_STATUS.md`

### 31.9 Recommended Next Task (Historical — Superseded)

Superseded by Task 08A-R below. Project direction is strictly demonstration-only with backend in-memory storage (no PostgreSQL, SQL, Drizzle ORM, or external database).

---

## 32. Task 08A-R Development Report — Remove SQL/Drizzle and Retain In-Memory Demo Architecture

**Status:** Complete  
**Scope Check:** Removed the unused PostgreSQL/Drizzle foundation introduced in Task 08A (plus optional `docker-compose.yml` and `POSTGRES_*` placeholders) and retained the complete backend in-memory store, repositories, transaction writers, seed data, APIs, and React frontend. No alternative database or external storage was introduced, and no business logic was altered.

### 32.1 Dependencies Removed (`@inventory/api`)

Uninstalled via `npm uninstall --workspace=@inventory/api drizzle-orm pg drizzle-kit @types/pg`:

- `drizzle-orm`
- `pg`
- `drizzle-kit`
- `@types/pg`

Result: **`28` packages removed**, **`317` packages audited**, **`0` vulnerabilities** (all 4 moderate dev-only `drizzle-kit` audit notices and `@esbuild-kit/*` deprecation warnings eliminated).

### 32.2 Files & Scripts Removed

- **Deleted:**
  - `apps/api/drizzle.config.ts`
  - `apps/api/src/db/` (entire directory: `client.ts`, `db.test.ts`, `index.ts`, `migrate.ts`, `schema/*`, `migrations/0000_organic_king_cobra.sql`, `migrations/meta/*`, and `.gitkeep` placeholders)
  - `docker-compose.yml` (contained only the optional `postgres:16-alpine` service)
  - `apps/api/dist/` (cleaned before rebuilding so no stale compiled `dist/db/` artifacts remain)
- **Modified:**
  - `apps/api/package.json` — removed `db:generate`, `db:migrate`, and `db:check` scripts and the 4 dependencies above.
  - `apps/api/src/config/env.ts` — removed `DATABASE_URL`, `DB_POOL_MAX`, `DB_IDLE_TIMEOUT_MS`, `DB_CONNECTION_TIMEOUT_MS`, and `DB_SSL`.
  - `.env.example` — removed PostgreSQL `DATABASE_URL`, `DB_*` pool/SSL settings, and `POSTGRES_*` Docker Compose variables.
  - `apps/api/src/app.test.ts` — removed obsolete `rejects non-postgres DATABASE_URL values` test.
  - `package-lock.json` — updated by `npm uninstall`.
  - `PROJECT_STATUS.md` — this report.

### 32.3 Retained Architecture & Safety Guarantees

- **In-memory data store & repositories:** `apps/api/src/store/*` untouched (`materialCategories`, `materials`, `suppliers`, `warehouses`, `sites`, `stockBalances`, `stockMovements`, `stockTransfers`, `purchaseOrders`, `goodsReceipts`, `materialConsumptions`, `materialReturns`, `materialWastages`, and demo seed loader `loadDemoDataOnce()`).
- **Precision arithmetic:** Pure `BigInt` fixed-point quantity (`scale 4`) and money (`scale 2`) helpers in `apps/api/src/lib/quantity.ts`, `apps/api/src/lib/money.ts`, and `apps/web/src/lib/decimal.ts` preserved untouched.
- **Inventory integrity:** `KeyedMutex` deterministic locking, cross-operation `Idempotency-Key` replay/conflict handling, atomic multi-item writes, and immutable append-only stock movement ledger preserved untouched.
- **API & Frontend:** All Fastify routes and all React/Vite code-split pages (`29` JS chunks) untouched.
- **Note:** Three historical doc comments mentioning future PostgreSQL compatibility remain harmlessly in `money.ts`, `quantity.ts`, and `in-memory-collection.ts`; zero active code, config, env, script, or dependency references remain.

### 32.4 Verification Results

| Check                               | Result | Details                                                                                                                                                                                                                                                                                                              |
| :---------------------------------- | :----- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Leftover DB reference scan          | PASS   | Zero active `drizzle`, `postgres`, `DATABASE_URL`, `DB_*`, `POSTGRES_*`, or `src/db` references remain                                                                                                                                                                                                               |
| `npm run format:check`              | PASS   | All matched files use Prettier code style!                                                                                                                                                                                                                                                                           |
| `npm run lint`                      | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                                                                                                                                                                                                                     |
| `npm run typecheck`                 | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                                                                                                                                                                    |
| `npm run build`                     | PASS   | `shared`, `api` (clean rebuild), `web` (`vite build` in `309ms`, `29` JS chunks, `0` warnings) exited `0`                                                                                                                                                                                                            |
| `npm run test`                      | PASS   | **50/50 test files, 161/161 tests** (`shared`: 1/3, `api`: 17/75, `web`: 32/83)                                                                                                                                                                                                                                      |
| Backend startup & `/health/live`    | PASS   | Compiled `apps/api/dist/server.js` started on `127.0.0.1:4099`; `/health/live` returned `200` `{"status":"ok","service":"@inventory/api"}`                                                                                                                                                                           |
| `/api/v1/system/store-status`       | PASS   | `storageMode: "in-memory"`, `persistent: false`, `demoDataLoaded: true`, `materials: 10`, `stockBalances: 10`, `stockMovements: 10`                                                                                                                                                                                  |
| Live in-memory inventory smoke test | PASS   | `MAT-CEM-001` at `WH-CTR`: `850.0000` → Stock In `+12.5000` = `862.5000` (`replay=false`) → Idempotent replay = `862.5000` (`replay=true`) → Transfer `2.2500` to `SITE-MTR` (`TRF-000001`, `COMPLETED`): `WH-CTR=860.2500`, `SITE-MTR=2.2500`, `balances=11`, `movements=13`, `transfers=1`; server stopped cleanly |

### 32.5 Known Limitations

- **Volatile demo storage:** All data lives in Node.js server memory and resets whenever the API process restarts.
- **Single-process concurrency:** `KeyedMutex` locking and idempotency records operate within a single backend process only.
- **Shared demo state:** Multiple users connected to the same server process share the same in-memory store.
- **No authentication/RBAC or billing:** Intentionally out of scope for the current demo build.

---

## 33. Task 08B Development Report — Inventory Reports Backend APIs

**Status:** Complete  
**Scope Check:** Backend APIs and shared Zod contracts only. No database packages installed, no frontend report pages or CSV/PDF exports added, and zero modifications to existing inventory transaction writers, repositories, or ledger immutability.

### 33.1 Report Endpoints Implemented (`/api/v1/reports/*`)

| Method | Endpoint                                   | Purpose                                                                                                                              | Key Query Parameters                                                                                                       |
| :----- | :----------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/v1/reports/stock-summary`            | Material-level stock totals, unit totals, weighted avg unit cost, valuation completeness, low-stock flags                            | `q`, `categoryId`, `unit`, `includeZeroStock`, `sort`, `order`, `page`, `limit`                                            |
| `GET`  | `/api/v1/reports/warehouse-stock`          | Stock grouped by warehouse and material with valuation & availability flags                                                          | `warehouseId`, `materialId`, `unit`, `q`, `includeZeroStock`, `order`, `page`, `limit`                                     |
| `GET`  | `/api/v1/reports/site-stock`               | Stock grouped by construction site and material with valuation & availability flags                                                  | `siteId`, `materialId`, `unit`, `q`, `includeZeroStock`, `order`, `page`, `limit`                                          |
| `GET`  | `/api/v1/reports/material-consumption`     | Consumption totals grouped by `(site, material)` plus `byMaterial` and `bySite` summaries                                            | `siteId`, `materialId`, `fromDate`, `toDate`, `q`, `order`, `page`, `limit`                                                |
| `GET`  | `/api/v1/reports/returns-wastage`          | Combined returned and wasted quantities broken down by `(site, material)`, `byMaterial`, and `bySite`                                | `siteId`, `warehouseId`, `materialId`, `fromDate`, `toDate`, `q`, `order`, `page`, `limit`                                 |
| `GET`  | `/api/v1/reports/purchases-goods-receipts` | PO line ordered/received/remaining quantities, PO status counts, multi-currency totals, GRN counts, and supplier-wise summary        | `supplierId`, `status`, `fromDate`, `toDate`, `q`, `order`, `page`, `limit`                                                |
| `GET`  | `/api/v1/reports/stock-movements`          | Deduplicated movement ledger report (paired `TRANSFER` and `RETURN` legs combined into single entries) with inflow/outflow summaries | `materialId`, `locationType`, `warehouseId`, `siteId`, `activityType`, `fromDate`, `toDate`, `q`, `order`, `page`, `limit` |

### 33.2 Shared Contracts & Safety Guarantees

- **Shared Zod contracts (`packages/shared/src/schemas/reports.ts`, re-exported from `packages/shared/src/index.ts`):** Request query schemas and typed response schemas for all 7 reports, reusing `decimalStringSchema`, `moneyStringSchema`, `isoDateSchema`, `paginationQuerySchema`, `paginationMetaSchema`, `locationRefSchema`, `unitQuantityTotalSchema`, `materialUnitSchema`, `locationTypeSchema`, `purchaseOrderStatusSchema`, and `siteStatusSchema`.
- **Exact `BigInt` decimal arithmetic:** Reuses `addQuantities`, `compareQuantities`, `parseDecimalQuantity`, `formatDecimalQuantity`, `calculateLineTotal`, and `sumMoneyTotals` (`0` JS float arithmetic). Never sums incompatible measurement units or currencies.
- **Explicit missing valuation handling:** Balances with `onHandQty > 0` and `avgUnitCost === 0` set `valuationAvailable: false` / `valuationComplete: false`, return `null` for `inventoryValue` and `weightedAvgUnitCost`, and increment `unavailableValuationBalanceCount` rather than fabricating costs.
- **Deduplicated transfer & return counting:** `GET /api/v1/reports/stock-movements` skips paired `TRANSFER` and `RETURN` ledger legs and emits one business-level entry per transfer and per return line item, matching `dashboard/recent-activity`. Wastage movements emit once with `activityType: 'WASTAGE'`.
- **Validation & error handling:** Enforces `fromDate <= toDate` (`400 INVALID_DATE_RANGE`), reuses `resolveLocationFilter` (`400 INVALID_LOCATION_FILTER`), and returns `404 NOT_FOUND` when explicit `warehouseId`, `siteId`, or `supplierId` filters do not exist.
- **Read-only guarantee:** Zero write, update, or delete routes added.

### 33.3 Files Created or Modified

- **Created:**
  - `packages/shared/src/schemas/reports.ts`
  - `apps/api/src/modules/reports/reports.service.ts`
  - `apps/api/src/modules/reports/reports.routes.ts`
  - `apps/api/src/modules/reports/reports.test.ts`
- **Modified:**
  - `packages/shared/src/index.ts`
  - `apps/api/src/app.ts`
  - `PROJECT_STATUS.md`

### 33.4 Verification & Test Results

| Check                  | Result | Details                                                                                                         |
| :--------------------- | :----- | :-------------------------------------------------------------------------------------------------------------- |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                      |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                               |
| `npm run build`        | PASS   | `shared`, `api`, `web` (`vite build` in `352ms`, `0` warnings) exited `0`                                       |
| `npm run test`         | PASS   | **51/51 test files, 168/168 tests** (`shared`: 1/3, `api`: **18/82** incl. `reports.test.ts` 7/7, `web`: 32/83) |

Tests added in `reports.test.ts` cover: empty datasets + OpenAPI path registration across all 7 endpoints, exact `BigInt` Stock Summary math/unit separation/low stock/zero-stock toggle/pagination, missing valuation (`null` + `valuationComplete: false`), warehouse & site filtering + `404` checks, consumption & returns/wastage date-range filtering + `INVALID_DATE_RANGE` + `warehouseId` scoping, purchase/GRN ordered-received-remaining + currency separation + supplier summary, and deduplicated transfer/return movement reporting (`16` raw legs → `13` entries) + `INVALID_LOCATION_FILTER`.

### 33.5 Known Limitations

- Backend APIs only — frontend report screens and CSV/PDF exports are not yet implemented.
- Data continues to live in volatile Node.js server memory (resets on restart).
- No authentication/RBAC or billing features are included in the demo build.

### 33.6 Recommended Next Task (Historical — From Task 08B)

Superseded by Task 08C below.

---

## 34. Task 08C Development Report — Inventory Reports Frontend and API Integration

**Status:** Complete  
**Scope Check:** Frontend-only implementation (zero backend, schema, transaction, or storage changes). No CSV/PDF exports, authentication/RBAC, billing, or external database added. Continues using backend in-memory demo architecture.

### 34.1 Reports Module & Navigation Implemented

- **Sidebar & routing:** Added **Reports** link (`BarChartIcon`) to `AppShell.tsx`, page title/breadcrumb (`Inventory Reports` / `Reports`), `isFetchingReports`, and `reportKeys.all` invalidation in global **Refresh**. Added lazy-loaded `/reports` route in `App.tsx`.
- **Central tabbed Reports page (`apps/web/src/features/reports/ReportsPage.tsx`):** Accessible `tablist` synced to URL `?tab=...` query param with local **Refresh Reports** button and all 7 report tabs:
  1. **Stock Summary** (`StockSummaryReportTab.tsx`) — Material, category, available qty + unit, locations, weighted avg unit cost (`Unavailable` when null), inventory value (`Unavailable` when incomplete), status (`Low Stock` / `In Stock` / `Inactive`). Filters: search, category, unit, sort/order, include zero-stock.
  2. **Warehouse Stock** (`WarehouseStockReportTab.tsx`) — Warehouse & material balances, on hand, avg cost, valuation availability, updated timestamp. Filters: search, warehouse, material, unit, include zero-stock.
  3. **Site Stock** (`SiteStockReportTab.tsx`) — Site & material balances with `SiteStatusBadge`, valuation availability, updated timestamp. Filters: search, site, material, unit, include zero-stock.
  4. **Material Consumption** (`MaterialConsumptionReportTab.tsx`) — Grouped by `(site, material)`, total consumed qty + unit, record count, date range. Filters: search, site, material, from/to dates.
  5. **Returns & Wastage** (`ReturnsWastageReportTab.tsx`) — Returned and wasted quantities displayed in separate columns plus combined total and record counts. Filters: search, site, destination warehouse (with scoping hint), material, from/to dates.
  6. **Purchase & Goods Receipts** (`PurchasesGrnReportTab.tsx`) — PO number, supplier, destination, order date, PO status badge, ordered/received/remaining unit badges, GRN count, multi-currency totals, and **Supplier-wise Summary** table. Filters: search, supplier, PO status, from/to dates.
  7. **Stock Movements** (`StockMovementsReportTab.tsx`) — Deduplicated business-level movements (`TRANSFER` and `RETURN` paired legs shown once each), inflow/outflow/transfer/return summary cards, source/destination, quantity, reference #. Filters: search, material, location (`WAREHOUSE:<id>` / `SITE:<id>` selector so mutually exclusive params are never sent together), movement/activity type, from/to dates, sort order.
- **API & Shared helpers:** `apps/web/src/features/reports/api.ts` (all 7 request functions + TanStack Query hooks with `placeholderData`) and `apps/web/src/features/reports/components/ReportShared.tsx` (`UnitTotalsInline`, `ValuationDisplay`, `ReportDateRangeInputs`, `ReportFiltersBar`, status/activity badges). Reused existing `formatQuantity` and `formatCurrency` string formatters (zero JS float math).

### 34.2 Files Created or Modified

- **Created:**
  - `apps/web/src/features/reports/api.ts`
  - `apps/web/src/features/reports/ReportsPage.tsx`
  - `apps/web/src/features/reports/components/ReportShared.tsx`
  - `apps/web/src/features/reports/components/StockSummaryReportTab.tsx`
  - `apps/web/src/features/reports/components/WarehouseStockReportTab.tsx`
  - `apps/web/src/features/reports/components/SiteStockReportTab.tsx`
  - `apps/web/src/features/reports/components/MaterialConsumptionReportTab.tsx`
  - `apps/web/src/features/reports/components/ReturnsWastageReportTab.tsx`
  - `apps/web/src/features/reports/components/PurchasesGrnReportTab.tsx`
  - `apps/web/src/features/reports/components/StockMovementsReportTab.tsx`
  - `apps/web/src/features/reports/api.test.ts`
  - `apps/web/src/features/reports/ReportsPage.test.tsx`
- **Modified:**
  - `apps/web/src/components/Icons.tsx` (`BarChartIcon`)
  - `apps/web/src/app/App.tsx` (lazy `/reports` route)
  - `apps/web/src/app/AppShell.tsx` (sidebar entry, title, refresh wiring)
  - `PROJECT_STATUS.md`

### 34.3 Verification & Test Results

| Check                  | Result | Details                                                                                                                 |
| :--------------------- | :----- | :---------------------------------------------------------------------------------------------------------------------- |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                              |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                        |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                       |
| `npm run build`        | PASS   | `shared`, `api`, `web` (`vite build` in `338ms`, lazy `ReportsPage` chunk `44.76 kB` / `7.05 kB` gzip, `0` warnings)    |
| `npm run test`         | PASS   | **53/53 test files, 172/172 tests** (`shared`: 1/3, `api`: 18/82, `web`: **34/87** incl. `reports/api` + `ReportsPage`) |

RTL/Vitest tests verify: query serialization for all 7 endpoints, sidebar navigation to `/reports`, rendering of all 7 report tabs, exact decimal formatting (`1,250.25 bag`, `400.25 bag`, `45.5 bag`, `6.25 bag`, `2.5 bag`), explicit `Unavailable` missing valuation indicators, deduplicated transfer rows (`TRF-000001` rendered once), filter preservation across server-side pagination, Reset Filters, error banner with Retry, and empty state.

### 34.4 Known Limitations

- CSV/PDF export is not yet implemented (per Task 08C scope).
- Live browser click-through of `/reports` was not executed in this pass (covered by RTL integration tests and backend report tests).
- Data resides in volatile Node.js server memory (resets on API restart).
- No authentication/RBAC or billing features are included in the demo build.

---

## 35. Task 08D Development & QA Report — Reports Integration QA, Browser Testing & Bug Fixes

**Status:** Complete  
**Scope Check:** QA, live reconciliation, live browser testing, and minimal bug fixes only. Continued using backend in-memory storage. No database, CSV/PDF exports, authentication, billing, or unrelated redesigns added.

### 35.1 Controlled Business Data Reconciliation (Expected vs Actual)

Executed live against `http://127.0.0.1:4000` (demo seed baseline: `10` materials, `6` categories, `4` suppliers, `2` warehouses, `3` sites, `10` balances, `10` movements; `MAT-CEM-001` baseline `850.0000 bag` at `WH-CTR`).

Controlled transactions posted:

1. Stock-In: `+40.5000 bag` @ `400.0000` at `WH-CTR` (`QA-IN-001`)
2. Stock-Out: `-10.2500 bag` from `WH-CTR` (`QA-OUT-001`)
3. Transfer WH → Site: `25.0000 bag` `WH-CTR → SITE-SKY` (`TRF-000001`)
4. Transfer Site → Site: `5.2500 bag` `SITE-SKY → SITE-MTR` (`TRF-000002`)
5. Material Consumption: `7.5000 bag` at `SITE-SKY` (`2026-12-15`, `QA-CON-001`)
6. Material Return: `3.2500 bag` `SITE-SKY → WH-CTR` (`2026-12-18`)
7. Material Wastage: `2.0000 bag` at `SITE-SKY` (`2026-12-19`, `DAMAGED`)
8. Purchase Order (`SUP-004`, `2026-12-10`): `60.0000 bag` @ `395.0000` (`INR`), marked `ORDERED`
9. Partial Goods Receipt (`2026-12-20`): `25.5000 bag` received against `PO-000001`
10. Uncosted material + Stock-In: `MAT-QA-NOCOST` (`15.0000 cft`, no `unitCost` → `avgUnitCost = 0.0000`)

| Check / Report Metric                              | Expected                                      | Actual                                        | Status   |
| :------------------------------------------------- | :-------------------------------------------- | :-------------------------------------------- | :------- |
| `WH-CTR` `MAT-CEM-001` balance & Warehouse Report  | `884.0000 bag`                                | `884.0000 bag`                                | **PASS** |
| `SITE-SKY` `MAT-CEM-001` balance & Site Report     | `7.0000 bag`                                  | `7.0000 bag`                                  | **PASS** |
| `SITE-MTR` `MAT-CEM-001` balance & Site Report     | `5.2500 bag`                                  | `5.2500 bag`                                  | **PASS** |
| Total `MAT-CEM-001` (transfers/return net `0`)     | `896.2500 bag`                                | `896.2500 bag`                                | **PASS** |
| Stock Summary valuation (with `MAT-QA-NOCOST`)     | `null` / `false` (`1` missing)                | `null` / `false` (`1` missing)                | **PASS** |
| Uncosted `MAT-QA-NOCOST` avg cost & value          | `null` / `null`                               | `null` / `null`                               | **PASS** |
| Material Consumption (`SITE-SKY`, `2026-12-15`)    | `7.5000 bag` (`1` rec)                        | `7.5000 bag` (`1` rec)                        | **PASS** |
| Returns & Wastage (`SITE-SKY`, `MAT-CEM-001`)      | `3.2500` ret / `2.0000` was / `5.2500` total  | `3.2500` ret / `2.0000` was / `5.2500` total  | **PASS** |
| Purchase & GRN (`PO-000001`, `PARTIALLY_RECEIVED`) | `60.0000` ord / `25.5000` rec / `34.5000` rem | `60.0000` ord / `25.5000` rec / `34.5000` rem | **PASS** |
| PO Value (`INR` subtotal / receivedValue)          | `23700.00` / `10072.50`                       | `23700.00` / `10072.50`                       | **PASS** |
| Stock Movements deduplication (`22` raw legs)      | `19` entries (`22 - 2 trf - 1 ret`)           | `19` entries                                  | **PASS** |
| Deduplicated Transfer / Return totals (`bag`)      | `30.2500` / `3.2500`                          | `30.2500` / `3.2500`                          | **PASS** |

### 35.2 API Validation, Error Handling & Pagination Checks

All passed against live `http://127.0.0.1:4000`:

- `fromDate > toDate` → `400` (`INVALID_DATE_RANGE`)
- Conflicting `warehouseId` + `siteId` → `400` (`INVALID_LOCATION_FILTER`)
- Unknown `warehouseId` / `siteId` / `supplierId` → `404` (`NOT_FOUND`)
- Invalid UUID syntax & `limit=500` → `400`
- Empty date range & empty search (`NO_MATCH_XYZ`) → `200` with `data: []`
- `sort=materialCode&order=asc&page=1/2&limit=3` → exact ascending cross-page ordering verified

### 35.3 Live Browser QA Results (`http://localhost:5173/reports`)

- **Desktop (`1280×800`):** **PASS** — Dashboard load, sidebar **Reports** navigation, all 7 tabs, URL `?tab=...` synchronization, direct URL reload on `/reports?tab=purchases-goods-receipts`, empty state search (`NO_MATCH_XYZ`), `Include zero-stock materials` toggle, Warehouse filter dropdown (`WH-NTH` narrowed `7 → 2` rows), intentional invalid date-range error banner with **Retry** button, `Reset Filters`, **Refresh Reports**, and deduplicated `Transfer` filter (`2` rows: `TRF-000001` & `TRF-000002`).
- **Mobile (`390×844`):** **PASS** — No horizontal page overflow (`body` stayed within viewport), responsive hamburger header, scrollable tab bar, stacked filters, and scrollable table wrappers.
- **Console & Network:** **`0` console errors** and **`0` unexpected failed API requests (`>= 400`)** (the sole `400` observed was the intentional invalid date-range test on `material-consumption`).

### 35.4 Bugs Found, Fixed & Regression Tests Added

1. **Scale-4 `avgUnitCost` truncation in Reports UI:** Passing 4-decimal unit costs (`385.9473`, `385.9510`) through `formatCurrency()` silently truncated them to 2 decimals (`₹385.94`, `₹385.95`).
   - **Fix:** Added pure-string `formatUnitCost()` in `apps/web/src/lib/format.ts` (min 2, max 4 significant decimals, zero floats, zero truncation) and applied it in `StockSummaryReportTab.tsx`, `WarehouseStockReportTab.tsx`, and `SiteStockReportTab.tsx`.
   - **Regression Verification:** Added `formatUnitCost` unit test in `apps/web/src/lib/format.test.ts` + assertion (`₹385.951`) in `apps/web/src/features/reports/ReportsPage.test.tsx`; re-verified live in browser (`₹385.9473` on Stock Summary, `₹385.951` on Warehouse Stock).
2. **Mobile quantity cell wrapping:** On `390×844` viewports, values like `896.25 bag` and `4,500 sq ft` wrapped onto two lines inside table cells.
   - **Fix:** Added `whitespace-nowrap` to numeric/unit/cost/date/badge cells across all 7 `*ReportTab.tsx` components.
   - **Regression Verification:** Re-verified visually on `390×844` screenshot (`final_step_38.png`) — `2,400 CFT`, `145.75 m³`, `896.25 bag`, `420 bag`, `4,500 sq ft`, `480.25 sq m`, `3,200 pcs` all render cleanly on one line.

### 35.5 Final Verification Results

| Check                  | Result | Details                                                                                                             |
| :--------------------- | :----- | :------------------------------------------------------------------------------------------------------------------ |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                          |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                    |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                   |
| `npm run build`        | PASS   | `shared`, `api`, `web` (`vite build` in `383ms`, `ReportsPage` `45.21 kB` / `7.08 kB` gzip, `0` warnings)           |
| `npm run test`         | PASS   | **53/53 test files, 173/173 tests** (`shared`: 1/3, `api`: 18/82, `web`: **34/88** incl. new `formatUnitCost` test) |

### 35.6 Remaining Limitations

- Volatile in-memory demo storage resets on API restart (all QA transactions lived strictly in memory).
- Single-process locking and idempotency records.
- No CSV/PDF export, authentication/RBAC, or billing features in this demo build.
- Cross-browser matrix (Firefox/Safari) was not executed — live QA ran in Chromium webview.

---

## 36. Task 09A Development Report — CSV and Excel Export for Inventory Reports

**Status:** Complete  
**Scope Check:** Added server-side CSV (`.csv`) and Excel (`.xlsx`) export for all 7 existing reports plus frontend Download CSV / Download Excel buttons. Continued using backend in-memory storage; zero changes to existing inventory transaction logic or report business calculations. No PDF export, authentication, billing, or database added.

### 36.1 Dependencies Added (`@inventory/api`)

| Package            | Type    | Version   | Notes                                                                                                                                                                                            |
| :----------------- | :------ | :-------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `write-excel-file` | Runtime | `^4.1.21` | Pure JS/TS `.xlsx` writer (`35` packages added, **`0` vulnerabilities**; chosen over `exceljs`, which pulled `196` packages and `3` vulnerabilities including high-severity `unzipper` Zip Slip) |

- **CSV generation:** Zero-dependency RFC 4180 serializer inside `reports-export.service.ts` with UTF-8 BOM (`\uFEFF`) and CRLF (`\r\n`) endings so Excel opens `₹`, `m³`, and Unicode labels cleanly.

### 36.2 Export Endpoints Implemented

| Method | Endpoint                                          | Formats       | Filename Pattern                                  |
| :----- | :------------------------------------------------ | :------------ | :------------------------------------------------ |
| `GET`  | `/api/v1/reports/stock-summary/export`            | `csv`, `xlsx` | `stock-summary-YYYY-MM-DD.{csv\|xlsx}`            |
| `GET`  | `/api/v1/reports/warehouse-stock/export`          | `csv`, `xlsx` | `warehouse-stock-YYYY-MM-DD.{csv\|xlsx}`          |
| `GET`  | `/api/v1/reports/site-stock/export`               | `csv`, `xlsx` | `site-stock-YYYY-MM-DD.{csv\|xlsx}`               |
| `GET`  | `/api/v1/reports/material-consumption/export`     | `csv`, `xlsx` | `material-consumption-YYYY-MM-DD.{csv\|xlsx}`     |
| `GET`  | `/api/v1/reports/returns-wastage/export`          | `csv`, `xlsx` | `returns-wastage-YYYY-MM-DD.{csv\|xlsx}`          |
| `GET`  | `/api/v1/reports/purchases-goods-receipts/export` | `csv`, `xlsx` | `purchases-goods-receipts-YYYY-MM-DD.{csv\|xlsx}` |
| `GET`  | `/api/v1/reports/stock-movements/export`          | `csv`, `xlsx` | `stock-movements-YYYY-MM-DD.{csv\|xlsx}`          |

All 7 routes reuse each report's existing Zod query schema extended with `format: z.enum(['csv', 'xlsx'])`, send `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and `Cache-Control: no-store`.

### 36.3 Data Fidelity, Full-Dataset & Security Guarantees

- **Full filtered dataset (ignores current page):** `collectAllPages()` iterates through the existing `get*Report()` service functions (`limit: 100` per batch) so every matching filtered record is exported — verified with `105` materials while requesting `page=1&limit=2`.
- **Single source of truth:** Reuses existing report service calculations directly (paired `TRANSFER` and `RETURN` legs remain deduplicated in `stock-movements/export`).
- **Exact decimal preservation (zero floats):** Quantities, scale-4 unit costs, and monetary values are exported as exact strings (`type: String, format: '@'` in Excel) so no IEEE-754 rounding or scientific notation occurs.
- **Explicit missing valuation & currency:** Missing valuation renders as `Unavailable` (never `0.00`). Currency codes (`INR`, `USD`, etc.) are included in headers/columns.
- **Metadata rows:** Every CSV and `.xlsx` includes Report Title, `Generated At` timestamp, `Storage Mode: In-Memory Demo`, and active filter summary above the bold header row.
- **Formula-injection protection (CWE-1236):** `neutralizeFormula()` prefixes any string starting with `=`, `+`, `-`, `@`, `\t`, or `\r` (even after leading spaces/tabs) with `'` across **both** CSV and Excel outputs.

### 36.4 Frontend UI (`apps/web`)

- Added `DownloadIcon` to `Icons.tsx`.
- Added `downloadReportExport()` to `apps/web/src/features/reports/api.ts` (builds filtered export URL, reuses `ApiClientError` / `apiErrorSchema` error parsing, extracts filename from `Content-Disposition`, triggers blob download and revokes object URL).
- Created reusable `apps/web/src/features/reports/components/ReportExportActions.tsx` (**Download CSV** / **Download Excel**, disabled loading state during export, dismissible success/error `FeedbackBanner`).
- Wired `<ReportExportActions>` into all 7 report tab components passing each tab's active applied filters.

### 36.5 Files Created or Modified

- **Created:**
  - `apps/api/src/modules/reports/reports-export.service.ts`
  - `apps/api/src/modules/reports/reports-export.test.ts`
  - `apps/web/src/features/reports/components/ReportExportActions.tsx`
  - `apps/web/src/features/reports/ReportExportActions.test.tsx`
- **Modified:**
  - `apps/api/package.json`, `package-lock.json` (`write-excel-file`)
  - `packages/shared/src/schemas/reports.ts`
  - `apps/api/src/modules/reports/reports.routes.ts`
  - `apps/web/src/components/Icons.tsx`
  - `apps/web/src/features/reports/api.ts`
  - All 7 `*ReportTab.tsx` components in `apps/web/src/features/reports/components/`
  - `PROJECT_STATUS.md`

### 36.6 Verification & Test Results

| Check                  | Result | Details                                                                                                                                                             |
| :--------------------- | :----- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm audit`            | PASS   | **`0` vulnerabilities** (`352` packages audited)                                                                                                                    |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                                                                          |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                                                                    |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                   |
| `npm run build`        | PASS   | `shared`, `api`, `web` (`vite build` in `346ms`, `ReportsPage` `47.31 kB` / `7.49 kB` gzip, `0` warnings)                                                           |
| `npm run test`         | PASS   | **55/55 test files, 180/180 tests** (`shared`: 1/3, `api`: **19/87** incl. `reports-export.test.ts` 5/5, `web`: **35/90** incl. `ReportExportActions.test.tsx` 2/2) |

Tests verify: formula-injection neutralization (`=`, `+`, `-`, `@`, `\t`, leading spaces), empty CSV/XLSX exports across all 7 reports (valid `PK\x03\x04` OOXML signature, headers, BOM, `nosniff`), exact scale-4 decimal/cost/currency preservation, `Unavailable` valuation, paired transfer/return deduplication (`TRF-000001` & `RET-000001` once each), multi-page full export (`105` materials ignoring `page=1&limit=2`), filter preservation (`q=BULK-10` → 6 rows), invalid format/date-range/location/unknown ID errors, and frontend export button loading/success/error states.

### 36.7 Known Limitations

- Exports run synchronously in memory (ideal for demo datasets; very large production datasets would stream rows).
- PDF export is intentionally out of scope.
- Data resides in volatile Node.js server memory (resets on restart); no auth/RBAC or billing features.
- Live browser download click-through of `.csv`/`.xlsx` files was not executed in this pass (covered by Fastify inject binary/header tests and RTL interaction tests).

---

## 37. Task 09B QA Report — CSV and Excel Export Integration QA

**Status:** Complete  
**Scope Check:** Testing, actual file parsing validation, live browser download QA, and regression test upgrades only. Zero changes to production backend/frontend source code, inventory transaction logic, or in-memory storage. No database, PDF export, authentication, or billing added.

### 37.1 Actual File Parsing Infrastructure (Zero New Dependencies)

Added `apps/api/src/modules/reports/export-file-parsers.test-helper.ts` using pure Node.js built-ins (`node:zlib`) — **zero** new npm dependencies or vulnerabilities:

- **`parseCsvRfc4180(buffer)`:** Strips UTF-8 BOM (`\uFEFF`), genuinely parses quoted fields, doubled `""` quotes, embedded commas, `\n`, and `\r\n` into exact `string[][]`.
- **`parseXlsxWorkbook(buffer)`:** Reads the ZIP central directory and inflates OOXML entries (`xl/workbook.xml`, `xl/sharedStrings.xml`, `xl/worksheets/sheet1.xml`), decodes XML entities, and returns exact worksheet names, rows, decoded cell text, and **actual Excel cell types** (`s`, `inlineStr`, `str`, numeric/null).

### 37.2 Live 14-Combination Export Matrix & Reconciliation (`http://127.0.0.1:4000`)

Populated live API with demo data plus special QA payloads: uncosted `MAT-QA-SPEC` named `=SUM(A1), "Special" सीमेंट ₹`, stock-in `12.3456` with multiline formula notes (`+Formula note\nLine 2`, `@cmd\r\nSecond line`), transfer (`20.2500 bag`), consumption (`5.5000 bag`), return (`2.2500 bag`), wastage (`1.2500 bag`), and PO + partial GRN (`40.0000` ordered / `15.5000` received).

| Report                     | CSV Rows (API Match) | XLSX Rows (API Match) | Worksheet Name         | Headers / Type / Filename                                  |  Status  |
| :------------------------- | :------------------: | :-------------------: | :--------------------- | :--------------------------------------------------------- | :------: |
| `stock-summary`            |    `11` (`= 11`)     |     `11` (`= 11`)     | `Stock Summary`        | Exact BOM, `nosniff`, dated filename                       | **PASS** |
| `warehouse-stock`          |     `7` (`= 7`)      |      `7` (`= 7`)      | `Warehouse Stock`      | Exact BOM, `nosniff`, dated filename                       | **PASS** |
| `site-stock`               |     `5` (`= 5`)      |      `5` (`= 5`)      | `Site Stock`           | Exact BOM, `nosniff`, dated filename                       | **PASS** |
| `material-consumption`     |     `1` (`= 1`)      |      `1` (`= 1`)      | `Material Consumption` | Exact BOM, `nosniff`, dated filename                       | **PASS** |
| `returns-wastage`          |     `1` (`= 1`)      |      `1` (`= 1`)      | `Returns & Wastage`    | Exact BOM, `nosniff`, dated filename                       | **PASS** |
| `purchases-goods-receipts` |     `1` (`= 1`)      |      `1` (`= 1`)      | `Purchases & GRNs`     | Exact BOM, `nosniff`, dated filename                       | **PASS** |
| `stock-movements`          |    `16` (`= 16`)     |     `16` (`= 16`)     | `Stock Movements`      | Deduplicated (`1` transfer `20.2500`, `1` return `2.2500`) | **PASS** |

- **Actual XLSX Cell Type Check (`MAT-QA-SPEC`):** `t="s"` `'=SUM(A1), "Special" सीमेंट ₹`, `t="s"` `"12.3456"` (never a JS float), integer count `t=null` `"1"`, and `t="s"` `"Unavailable"` for missing unit cost / value.
- **Security & Edge Checks:** Formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`, and leading whitespace `   +...`) neutralized with `'`, embedded quotes/commas/newlines/CRLF preserved cleanly in both CSV and XLSX, empty CSV/XLSX contain header + `0` data rows, `105` materials exported cleanly ignoring `page=1&limit=2`, `format=pdf` → `400`, `fromDate > toDate` → `400`, conflicting `warehouseId`+`siteId` → `400`, unknown `warehouseId` → `404`.
- **Test-Helper Bug Found & Fixed:** The initial cell XML regex `/<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g` in `export-file-parsers.test-helper.ts` greedily matched across self-closing empty cells; fixed with non-greedy `([^>]*?)`. Zero bugs found in production export code.

### 37.3 Live Browser Download QA (`http://localhost:5173/reports`)

Executed in Chromium against the running API (**`0` console errors**, **`0` unexpected failed requests**):

- **Stock Summary (`1280×800`):** **PASS** — Both buttons visible & enabled; downloaded `stock-summary-2026-12-22.csv` (`1,592` bytes) and `stock-summary-2026-12-22.xlsx` (`4,762` bytes); success banners verified.
- **Filter Reflection & Repeated Downloads:** **PASS** — Searching `MAT-QA-SPEC` exported `q=MAT-QA-SPEC&format=csv` (`464` bytes) twice consecutively (`stock-summary-2026-12-22_1.csv`, `_2.csv`).
- **All Remaining 6 Tabs Exercised Live:** **PASS** — `warehouse-stock` CSV (`1,395` B), `site-stock` XLSX (`4,147` B), `material-consumption` CSV (`368` B), `returns-wastage` XLSX (`3,477` B), `purchases-goods-receipts` CSV (`536` B), and `stock-movements` XLSX with `activityType=TRANSFER` filter (`3,688` B).
- **Export Error Feedback:** **PASS** — Invalid date range (`2026-12-20` to `2026-12-01`) on Material Consumption displayed `"fromDate cannot be later than toDate"` and cleanly re-enabled both buttons.
- **Mobile (`390×844`):** **PASS** — Visually verified (`final_step_14.png`): `Download CSV` and `Download Excel` sit cleanly side-by-side with zero overlap, clipping, or page overflow.

### 37.4 Files Created or Modified

- **Created:** `apps/api/src/modules/reports/export-file-parsers.test-helper.ts`
- **Modified:** `apps/api/src/modules/reports/reports-export.test.ts` (upgraded to parse real CSV/XLSX outputs across all 7 reports, formula-injection whitespace/tab/CR tests, and multi-page 105-row XLSX + CSV validation), `PROJECT_STATUS.md`

### 37.5 Final Verification Results

| Check                  | Result | Details                                                                         |
| :--------------------- | :----- | :------------------------------------------------------------------------------ |
| `npm audit`            | PASS   | **`0` vulnerabilities**                                                         |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                      |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                               |
| `npm run build`        | PASS   | `shared`, `api`, `web` (`vite build` in `328ms`, `0` warnings)                  |
| `npm run test`         | PASS   | **55/55 test files, 180/180 tests** (`shared`: 1/3, `api`: 19/87, `web`: 35/90) |

### 37.6 Known Limitations

- Exports buffer in server memory (suitable for demo workloads; large production exports would stream).
- Live QA ran in Chromium webview (Microsoft Excel desktop / LibreOffice Calc UI launch and Firefox/Safari cross-browser matrix not executed).
- Data lives in volatile Node.js server memory (resets on API restart); no PDF export, auth/RBAC, or billing features.

---

## 38. Task 10A Development Report — Authentication and RBAC Foundation (In-Memory)

**Status:** Complete  
**Scope Check:** Backend authentication foundation, session store, reusable authorization hooks, centralized 5-role permission mapping, and ADMIN-only user management APIs only. Existing inventory/master-data/procurement/dashboard/report routes remain intentionally un-gated per Task 10A scope. No frontend login UI, password reset, MFA, OAuth, billing, or database added.

### 38.1 Dependencies Added (`@inventory/api`)

| Package           | Type    | Version   | Notes                                                    |
| :---------------- | :------ | :-------- | :------------------------------------------------------- |
| `argon2`          | Runtime | `^0.45.3` | Argon2id password hashing (OWASP recommended, `0` vulns) |
| `@fastify/cookie` | Runtime | `^11.1.6` | Official Fastify cookie parsing/setting (`0` vulns)      |

### 38.2 User Model, Session Store & Password Security

- **User model (`apps/api/src/store/types.ts`):** `id`, `name`, `email` (case-insensitive unique), `passwordHash` (Argon2id), `role`, `isActive`, `createdAt`, `updatedAt`. Stored in `store.users` (`InMemoryCollection<User>`).
- **Session store (`apps/api/src/store/in-memory-sessions.ts`):** Stores opaque sessions indexed strictly by **SHA-256 hash** of the 32-byte `randomBytes` token (`rawToken` is never stored in server memory). Supports expiry checks, single-token revocation on logout, bulk user-session revocation (`deleteByUserId`) on deactivation or password change, and pruning.
- **Password hashing (`apps/api/src/lib/password.ts`):** Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`). Unknown-email login attempts run a cached dummy Argon2id verify to reduce timing-based account enumeration.
- **Secret & PII redaction:** `apps/api/src/lib/logger.ts` redacts `req.headers.authorization`, `req.headers.cookie`, `res.headers["set-cookie"]`, `req.body.password`, `*.password`, and `*.passwordHash`. `toPublicUser()` uses an explicit allow-list so `passwordHash` is never returned in any API response.
- **Volatile storage limitation:** All user accounts and active sessions live in Node.js server memory and disappear when the server process restarts.

### 38.3 Authentication Mechanism & Session Lifecycle

- **HttpOnly cookie sessions:** `POST /api/v1/auth/login` sets cookie `SESSION_COOKIE_NAME` (default `sitestock_session`) with `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when `COOKIE_SECURE=true` or `NODE_ENV=production`, and expiration `SESSION_TTL_HOURS` (default `8` hours).
- **Error semantics:** Missing/wrong email or wrong password always return generic `401 INVALID_CREDENTIALS` (`Invalid email or password`). Inactive accounts (after valid password check) return `403 ACCOUNT_INACTIVE` with no cookie issued.
- **Logout & revocation:** `POST /api/v1/auth/logout` deletes the session server-side and clears the cookie. Deactivating a user or resetting a password immediately revokes all active sessions for that user.

### 38.4 Roles & Centralized Permission Mapping (`packages/shared`)

Updated `USER_ROLES` to `['ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_MANAGER', 'SITE_SUPERVISOR', 'VIEWER']` with centralized `ROLE_PERMISSIONS`, `roleHasPermission()`, and `roleHasAnyRole()` in `packages/shared/src/constants/permissions.ts`:

| Role                | Key Permissions                                                                                                                                                          |
| :------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ADMIN`             | All system permissions incl. `users:read`, `users:manage`, `roles:manage`, `audit:read`, `scope:all_sites`, master data, PO/GRN, stock operations, reports read & export |
| `INVENTORY_MANAGER` | `scope:all_sites`, materials/vendors write, PO create/approve, GRN post, stock issue/transfer/adjust/reverse, reports read & export                                      |
| `WAREHOUSE_MANAGER` | Read master data/POs, GRN post, stock issue/transfer, reports read & export                                                                                              |
| `SITE_SUPERVISOR`   | Read sites/materials/POs/GRNs, stock issue/transfer, reports read                                                                                                        |
| `VIEWER`            | Read-only access across sites, materials, vendors, POs, GRNs, stock, and reports                                                                                         |

Reusable Fastify hooks (`apps/api/src/modules/auth/auth.middleware.ts`): `createRequireAuth()`, `createRequireRoles()`, and `createRequirePermissions()` (`401` unauthenticated, `403` insufficient role/permission).

### 38.5 New API Endpoints

| Method  | Endpoint                   | Access                | Purpose                                                                                        |
| :------ | :------------------------- | :-------------------- | :--------------------------------------------------------------------------------------------- |
| `POST`  | `/api/v1/auth/login`       | Public                | Verify credentials, create in-memory session, set HttpOnly cookie                              |
| `POST`  | `/api/v1/auth/logout`      | Public                | Revoke session server-side and clear session cookie                                            |
| `GET`   | `/api/v1/auth/me`          | Authenticated (`401`) | Return current public user, role permissions, and session expiry                               |
| `POST`  | `/api/v1/users`            | `ADMIN` (`401`/`403`) | Create user (unique case-insensitive email, password policy, Argon2id hash)                    |
| `GET`   | `/api/v1/users`            | `ADMIN` (`401`/`403`) | List users (search, `role`, `isActive`, sort, pagination; no hashes)                           |
| `GET`   | `/api/v1/users/:id`        | `ADMIN` (`401`/`403`) | Get single public user record                                                                  |
| `PATCH` | `/api/v1/users/:id`        | `ADMIN` (`401`/`403`) | Update name/email/role/password (last-active-admin guard; revokes sessions on password change) |
| `PATCH` | `/api/v1/users/:id/status` | `ADMIN` (`401`/`403`) | Activate/deactivate user (last-active-admin guard; revokes sessions on deactivate)             |

### 38.6 Development-Only Demo Administrator Account

Seeded idempotently by `ensureDemoAdminUser()` **only** when `LOAD_DEMO_DATA=true` and `NODE_ENV !== 'production'` (never seeded in production, never logged):

- **Email env var:** `DEMO_ADMIN_EMAIL` (default `admin@sitestock.demo`)
- **Password env var:** `DEMO_ADMIN_PASSWORD` (default `Admin@12345`)
- **Local usage:** `POST /api/v1/auth/login` with JSON `{ "email": "admin@sitestock.demo", "password": "<DEMO_ADMIN_PASSWORD>" }` (override defaults in `.env` for local testing).

### 38.7 Files Created or Modified

- **Created:** `packages/shared/src/schemas/auth.ts`, `apps/api/src/lib/password.ts`, `apps/api/src/store/in-memory-sessions.ts`, `apps/api/src/modules/auth/auth.middleware.ts`, `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/modules/auth/auth.routes.ts`, `apps/api/src/modules/auth/auth.test.ts`, `apps/api/src/modules/users/users.service.ts`, `apps/api/src/modules/users/users.routes.ts`
- **Modified:** `packages/shared/src/constants/enums.ts`, `packages/shared/src/constants/permissions.ts`, `packages/shared/src/index.ts`, `packages/shared/src/index.test.ts`, `apps/api/package.json`, `package-lock.json`, `apps/api/src/config/env.ts`, `apps/api/src/lib/logger.ts`, `apps/api/src/store/types.ts`, `apps/api/src/store/index.ts`, `apps/api/src/app.ts`, `.env.example`, `PROJECT_STATUS.md`

### 38.8 Verification & Test Results

| Check                  | Result | Details                                                                                                      |
| :--------------------- | :----- | :----------------------------------------------------------------------------------------------------------- |
| `npm audit`            | PASS   | **`0` vulnerabilities** (`359` packages audited)                                                             |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                   |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                             |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                            |
| `npm run build`        | PASS   | `shared`, `api`, `web` (`vite build` in `364ms`, `0` warnings)                                               |
| `npm run test`         | PASS   | **56/56 test files, 185/185 tests** (`shared`: 1/3, `api`: **20/92** incl. `auth.test.ts` 5/5, `web`: 35/90) |

Fix applied during verification: added `if (!updated) throw new NotFoundError('User', id)` narrowing in `users.service.ts` after `tsc` flagged `User | null`.

### 38.9 Known Limitations

- User accounts and sessions reside in volatile server memory and reset on restart.
- Existing inventory, master-data, purchase, dashboard, and report endpoints are **not yet protected** by auth/RBAC middleware (by design in Task 10A).
- No frontend login page, rate limiting on `/auth/login`, CSRF double-submit token (mitigated via `SameSite=Lax` cookie), password reset, MFA, or OAuth yet.

### 38.10 Recommended Next Task

> **Historical (completed in Task 10B, Section 39):** Backend route-level RBAC enforcement across all existing APIs is now complete. Remaining frontend login UI, `/api/v1/auth/login` rate limiting, and Admin Users management screen move to **Task 10C** (Section 39.8).

---

## 39. Task 10B Development Report — Route-Level RBAC Enforcement and Authorization Testing

**Status:** Complete  
**Scope Check:** Backend route-level authorization across all existing Fastify APIs, centralized permission matrix updates, site-scope enforcement, real-session test helpers, and comprehensive authorization tests only. Zero changes to inventory transaction arithmetic, idempotency, locking, or in-memory storage. No database, frontend login UI, site-assignment module, billing, or PDF export added.

### 39.1 Centralized Permission Matrix (`packages/shared/src/constants/permissions.ts`)

Added four missing central permission keys so no duplicate permission system exists:

- `WAREHOUSES_READ` (`'warehouses:read'`) and `WAREHOUSES_WRITE` (`'warehouses:write'`)
- `STOCK_IN` (`'stock:in'`)
- `DASHBOARD_READ` (`'dashboard:read'`)

Updated `ROLE_PERMISSIONS` across all five roles (`ADMIN`, `INVENTORY_MANAGER`, `WAREHOUSE_MANAGER`, `SITE_SUPERVISOR`, `VIEWER`):

| Permission Group / Key                                     | `ADMIN` | `INVENTORY_MANAGER` | `WAREHOUSE_MANAGER` | `SITE_SUPERVISOR` | `VIEWER` |
| :--------------------------------------------------------- | :-----: | :-----------------: | :-----------------: | :---------------: | :------: |
| `scope:all_sites`                                          |   Yes   |         Yes         |         No          |        No         |   Yes    |
| `users:read`, `users:manage`, `roles:manage`, `audit:read` |   Yes   |         No          |         No          |        No         |    No    |
| `sites:read`                                               |   Yes   |         Yes         |         No          |        Yes        |   Yes    |
| `sites:write`                                              |   Yes   |         Yes         |         No          |        No         |    No    |
| `warehouses:read`                                          |   Yes   |         Yes         |         Yes         |        No         |   Yes    |
| `warehouses:write`                                         |   Yes   |         Yes         |         No          |        No         |    No    |
| `materials:read`                                           |   Yes   |         Yes         |         Yes         |        Yes        |   Yes    |
| `materials:write`                                          |   Yes   |         Yes         |         No          |        No         |    No    |
| `vendors:read`                                             |   Yes   |         Yes         |         Yes         |        No         |   Yes    |
| `vendors:write`                                            |   Yes   |         Yes         |         No          |        No         |    No    |
| `po:read`                                                  |   Yes   |         Yes         |         Yes         |        Yes        |   Yes    |
| `po:create`, `po:approve`                                  |   Yes   |         Yes         |         No          |        No         |    No    |
| `grn:read`                                                 |   Yes   |         Yes         |         Yes         |        Yes        |   Yes    |
| `grn:post`                                                 |   Yes   |         Yes         |         Yes         |        No         |    No    |
| `stock:read`                                               |   Yes   |         Yes         |         Yes         |        Yes        |   Yes    |
| `stock:in`                                                 |   Yes   |         Yes         |         Yes         |        No         |    No    |
| `stock:issue`, `stock:transfer`                            |   Yes   |         Yes         |         Yes         |        Yes        |    No    |
| `stock:adjust`, `stock:reverse`                            |   Yes   |         Yes         |         No          |        No         |    No    |
| `dashboard:read`                                           |   Yes   |         Yes         |         Yes         |        No         |   Yes    |
| `reports:read`                                             |   Yes   |         Yes         |         Yes         |        Yes        |   Yes    |
| `reports:export`                                           |   Yes   |         Yes         |         Yes         |        No         |    No    |

`VIEWER` is strictly read-only across all modules (no mutations and no exports). `bills:*` keys remain reserved for out-of-scope billing and are not assigned to any role.

### 39.2 Protected vs. Public API Route Matrix

All auth/RBAC hooks run on Fastify's **`onRequest`** lifecycle hook (after `@fastify/cookie`'s default `onRequest` parser registered before routes in `app.ts`), ensuring unauthenticated requests return `401 UNAUTHORIZED` and unauthorized roles return `403 FORBIDDEN` **before** request body parsing or Zod schema validation.

**Public Routes (intentionally unauthenticated):**

- `GET /health/live`
- `GET /api/v1/system/store-status`
- `/api/v1/docs*` (Swagger UI, non-production only)
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`

**Protected Routes:**

| Module / Route Group                                                                                  | Required Hook / Permission(s)                                                  |
| :---------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------- |
| `GET /api/v1/auth/me`                                                                                 | `createRequireAuth` (`401` if no valid session)                                |
| `/api/v1/users*` (`POST`, `GET`, `GET /:id`, `PATCH /:id`, `PATCH /:id/status`)                       | `createRequireRoles(['ADMIN'])`                                                |
| `GET /api/v1/categories`, `/:id` · `POST`, `PATCH`, `DELETE`                                          | `materials:read` · `materials:write`                                           |
| `GET /api/v1/materials`, `/:id` · `POST`, `PATCH`, `DELETE`                                           | `materials:read` · `materials:write`                                           |
| `GET /api/v1/suppliers`, `/:id` · `POST`, `PATCH`, `DELETE`                                           | `vendors:read` · `vendors:write`                                               |
| `GET /api/v1/warehouses`, `/:id` · `POST`, `PATCH`, `DELETE`                                          | `warehouses:read` · `warehouses:write`                                         |
| `GET /api/v1/sites`, `/:id` · `POST`, `PATCH`, `DELETE`                                               | `sites:read` + `scope:all_sites` · `sites:write` + `scope:all_sites`           |
| `POST /api/v1/inventory/stock-in`                                                                     | `stock:in` + `assertSiteLocationAccess(locationType === 'SITE')`               |
| `POST /api/v1/inventory/stock-out`                                                                    | `stock:issue` + `assertSiteLocationAccess(locationType === 'SITE')`            |
| `POST /api/v1/inventory/adjustments`                                                                  | `stock:adjust` + `assertSiteLocationAccess(locationType === 'SITE')`           |
| `POST /api/v1/inventory/transfers`                                                                    | `stock:transfer` + `assertSiteLocationAccess(source or destination is 'SITE')` |
| `GET /api/v1/inventory/{balances,movements,transfers}` (`/` and `/:id`)                               | `stock:read`                                                                   |
| `GET /api/v1/purchase-orders`, `/:id`                                                                 | `po:read`                                                                      |
| `POST /api/v1/purchase-orders`, `PATCH /api/v1/purchase-orders/:id`                                   | `po:create`                                                                    |
| `POST /api/v1/purchase-orders/:id/order`, `POST /api/v1/purchase-orders/:id/cancel`                   | `po:approve`                                                                   |
| `GET /api/v1/goods-receipts`, `/:id` · `POST /api/v1/goods-receipts`                                  | `grn:read` · `grn:post`                                                        |
| `GET /api/v1/inventory/consumptions`, `/:id` · `POST`                                                 | `stock:read` + `scope:all_sites` · `stock:issue` + `scope:all_sites`           |
| `GET /api/v1/inventory/returns`, `/:id` · `POST`                                                      | `stock:read` + `scope:all_sites` · `stock:transfer` + `scope:all_sites`        |
| `GET /api/v1/inventory/wastages`, `/:id` · `POST`                                                     | `stock:read` + `scope:all_sites` · `stock:issue` + `scope:all_sites`           |
| `GET /api/v1/dashboard/{summary,warehouse-stock,purchase-summary,recent-activity}`                    | `dashboard:read`                                                               |
| `GET /api/v1/dashboard/{site-stock,usage-summary}`                                                    | `dashboard:read` + `scope:all_sites`                                           |
| `GET /api/v1/reports/{stock-summary,warehouse-stock,purchases-goods-receipts,stock-movements}`        | `reports:read`                                                                 |
| `GET /api/v1/reports/{site-stock,material-consumption,returns-wastage}`                               | `reports:read` + `scope:all_sites`                                             |
| `GET /api/v1/reports/{stock-summary,warehouse-stock,purchases-goods-receipts,stock-movements}/export` | `reports:export`                                                               |
| `GET /api/v1/reports/{site-stock,material-consumption,returns-wastage}/export`                        | `reports:export` + `scope:all_sites`                                           |

### 39.3 Role-Based Behavior & Site-Level Access Limitation

- **Authoritative backend enforcement:** All permissions derive strictly from the authenticated server-side session's `user.role`; forged `role: 'ADMIN'` fields in request payloads are ignored.
- **Fine-grained site-location guard:** `assertSiteLocationAccess(request, touchesSite)` in `apps/api/src/modules/auth/auth.middleware.ts` rejects any non-`scope:all_sites` user with `403 SITE_SCOPE_RESTRICTED` when `stock-in`, `stock-out`, `adjustments`, or `transfers` touch a `'SITE'` location (allowing `WAREHOUSE_MANAGER` to perform `WAREHOUSE -> WAREHOUSE` transfers while blocking `WAREHOUSE -> SITE`).
- **Explicit site-level isolation limitation:** The current `User` model (`apps/api/src/store/types.ts`) has **no `assignedSiteIds` field**, and existing services do not filter rows by assigned sites. Therefore, `SITE_SUPERVISOR` (and `WAREHOUSE_MANAGER`) are intentionally **excluded** from `scope:all_sites`, preventing unrestricted access to `/api/v1/sites`, `/api/v1/inventory/{consumptions,returns,wastages}`, `/api/v1/dashboard/{site-stock,usage-summary}`, and site/usage reports and exports (`403`). Note that shared read endpoints (`inventory/balances`, `inventory/movements`, `inventory/transfers`, `reports/stock-movements`, `dashboard/recent-activity`, `purchase-orders`, `goods-receipts`) are **not** yet row-filtered by assigned site either and require the same future change for strict multi-site isolation.
- **Minimum future change for per-site supervisor access:** Add `assignedSiteIds?: readonly string[]` to `User` (plus shared Zod user schemas and admin user management UI), pass `request.authUser` into site, balance, movement, transfer, consumption, return, wastage, dashboard, and report services, and authorize/filter site-scoped rows against `assignedSiteIds` when the user lacks `scope:all_sites`.

### 39.4 Bugs Caught & Fixed During Verification

1. **Auth hook ran in `preHandler` instead of `onRequest`:** During `rbac.test.ts`, `POST /api/v1/materials` with an incomplete payload returned `400 VALIDATION_ERROR` instead of `401 UNAUTHORIZED` because Fastify runs schema validation before `preHandler`. Moved all 15 route modules from `preHandler` to `onRequest` (running after `@fastify/cookie`'s `onRequest` parser), guaranteeing `401`/`403` before body parsing or schema validation.
2. **Stale revoked cookie in `auth.test.ts`:** After testing session revocation on password change (`whCookie` returning `401`), the final check reused the revoked `whCookie` instead of the active `VIEWER` session (`adminCookie`, demoted earlier in the same test). Updated the assertion to verify unauthenticated `401` and active `VIEWER` `200`.

### 39.5 Files Created or Modified

- **Created:**
  - `apps/api/src/test/auth-test-helper.ts` (`createTestSessionCookie`, `attachTestAuth` using real in-memory user + SHA-256 session cookie — zero middleware bypasses)
  - `apps/api/src/modules/auth/rbac.test.ts` (public probes, 22 unauthenticated `401` checks incl. invalid bodies, full 5-role permission matrix, forged `role` ignored, `WAREHOUSE_MANAGER` WH->WH vs site `403 SITE_SCOPE_RESTRICTED`, `SITE_SUPERVISOR` denied unrestricted site routes, `VIEWER` read-only + export `403`)
- **Modified:**
  - `packages/shared/src/constants/permissions.ts`, `packages/shared/src/index.test.ts`
  - `apps/api/src/modules/auth/auth.middleware.ts`, `apps/api/src/modules/auth/auth.routes.ts`, `apps/api/src/modules/auth/auth.test.ts`
  - `apps/api/src/app.ts`
  - All 13 business route files (`categories`, `materials`, `suppliers`, `warehouses`, `sites`, `inventory`, `purchase-orders`, `goods-receipts`, `consumptions`, `returns`, `wastages`, `dashboard`, `reports`) + `users.routes.ts`
  - All 15 existing API test files updated to use `attachTestAuth(app, store, 'ADMIN')` (`categories`, `materials`, `suppliers`, `warehouses`, `sites`, `inventory`, `transfers`, `purchase-orders`, `goods-receipts`, `consumptions`, `returns`, `wastages`, `dashboard`, `reports`, `reports-export`)
  - `PROJECT_STATUS.md`

### 39.6 Verification & Test Results

| Check                  | Result | Details                                                                                                                           |
| :--------------------- | :----- | :-------------------------------------------------------------------------------------------------------------------------------- |
| `npm audit`            | PASS   | **`0` vulnerabilities** (run prior to final `onRequest`/`auth.test.ts` edit; no dependencies changed)                             |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                                        |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                                  |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                 |
| `npm run build`        | PASS   | `shared`, `api`, `web` (`vite build` in `335ms`, `0` warnings)                                                                    |
| `npm run test`         | PASS   | **57/57 test files, 187/187 tests** (`shared`: 1/3, `api`: **21/94** incl. `rbac.test.ts` 2/2 & `auth.test.ts` 5/5, `web`: 35/90) |

### 39.7 Known Security & Operational Limitations

- **Frontend login UI not implemented yet:** Because Task 10B is backend-only and business APIs now enforce `401`, the existing React web app (`apps/web`) cannot fetch protected data in the browser until **Task 10C** adds the login screen and cookie session handling.
- **Volatile in-memory storage:** Users, sessions, and all inventory data disappear when the API server restarts.
- **No per-user site assignment:** `SITE_SUPERVISOR` cannot access site-specific endpoints until `assignedSiteIds` and service-level row filtering are added (see Section 39.3).
- **Additional hardening pending:** No login rate limiting on `/api/v1/auth/login`, no CSRF double-submit token beyond `SameSite=Lax` cookies, no password reset, MFA, or OAuth.
- ~~**Shared read endpoints not site-filtered**~~ — **Closed in Task 10B-R (Section 40).** Mixed warehouse/site read endpoints, cross-site summaries, site-destination GRN posting, and report exports now enforce strict site-scope isolation (`scope:all_sites` or warehouse-only filtering / `403 SITE_SCOPE_RESTRICTED`).

### 39.8 Recommended Next Task

> **Historical (remediated in Task 10B-R, Section 40):** Frontend authentication UI, rate limiting, and Admin Users screen remain next in **Task 10C** (Section 40.7).

---

## 40. Task 10B-R Development Report — Close Site-Level Read Authorization Gaps

**Status:** Complete  
**Scope Check:** Backend site-level read, GRN site-destination write, and CSV/XLSX export authorization remediation only. Zero changes to inventory transaction arithmetic, idempotency, locking, or in-memory storage. No database, frontend login UI, or `assignedSiteIds` site-assignment module added.

### 40.1 Site-Access Policy (No `assignedSiteIds` Yet)

Removed `PERMISSIONS.SCOPE_ALL_SITES` from **`VIEWER`** in `packages/shared/src/constants/permissions.ts`. Only **`ADMIN`** and **`INVENTORY_MANAGER`** hold `scope:all_sites`. Added `resolveLocationReadScope(request)` in `apps/api/src/modules/auth/auth.middleware.ts` alongside `assertSiteLocationAccess(request, touchesSite)`:

| Role                | `scope:all_sites` | `warehouses:read` | Site-Only / Cross-Site Endpoints | Mixed Location Read Endpoints                                                                | Explicit Site Filter / Site `:id` / Site GRN |
| :------------------ | :---------------: | :---------------: | :------------------------------: | :------------------------------------------------------------------------------------------- | :------------------------------------------: |
| `ADMIN`             |        Yes        |        Yes        |      Allowed (`200`/write)       | Full warehouse + site records                                                                |                   Allowed                    |
| `INVENTORY_MANAGER` |        Yes        |        Yes        |      Allowed (`200`/write)       | Full warehouse + site records                                                                |                   Allowed                    |
| `WAREHOUSE_MANAGER` |        No         |        Yes        |      `403` (incl. exports)       | Strictly **warehouse-only** (zero site IDs, codes, names, quantities, transfers, or returns) |         `403 SITE_SCOPE_RESTRICTED`          |
| `VIEWER`            |        No         |        Yes        |      `403` (incl. exports)       | Strictly **warehouse-only** read-only (`403` on all mutations & exports)                     |         `403 SITE_SCOPE_RESTRICTED`          |
| `SITE_SUPERVISOR`   |        No         |        No         |      `403` (incl. exports)       | `403 SITE_SCOPE_RESTRICTED` (no `warehouses:read` and no `assignedSiteIds`)                  |         `403 SITE_SCOPE_RESTRICTED`          |

### 40.2 Protected Endpoints & Scoping Behavior

| Endpoint Group                                                                      | Enforcement for Roles Without `scope:all_sites`                                                                                                                                                                                                         |
| :---------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/api/v1/sites` (`GET`, `/:id`, `POST`, `PATCH`, `DELETE`)                          | `403` (`scope:all_sites` required on `onRequest`)                                                                                                                                                                                                       |
| `/api/v1/inventory/consumptions`, `/returns`, `/wastages` (`GET`, `/:id`, `POST`)   | `403` (`scope:all_sites` required on `onRequest`)                                                                                                                                                                                                       |
| `GET /api/v1/inventory/balances`, `/:id`                                            | `SITE_SUPERVISOR`: `403`. `WAREHOUSE_MANAGER`/`VIEWER`: warehouse-only list; `403 SITE_SCOPE_RESTRICTED` on `locationType=SITE`, `siteId`, or site `:id`.                                                                                               |
| `GET /api/v1/inventory/movements`, `/:id`                                           | `SITE_SUPERVISOR`: `403`. `WAREHOUSE_MANAGER`/`VIEWER`: warehouse-only list; `403 SITE_SCOPE_RESTRICTED` on `locationType=SITE`, `siteId`, or site `:id`.                                                                                               |
| `GET /api/v1/inventory/transfers`, `/:id`                                           | `SITE_SUPERVISOR`: `403`. `WAREHOUSE_MANAGER`/`VIEWER`: `WAREHOUSE -> WAREHOUSE` only; `403 SITE_SCOPE_RESTRICTED` on any site filter or site-touching `:id`.                                                                                           |
| `GET /api/v1/purchase-orders`, `/:id` (+ `POST` site-destination guard)             | `SITE_SUPERVISOR`: `403`. `WAREHOUSE_MANAGER`/`VIEWER`: warehouse-destination POs only; `403 SITE_SCOPE_RESTRICTED` on site filter or site PO `:id`.                                                                                                    |
| `GET /api/v1/goods-receipts`, `/:id` & **`POST /api/v1/goods-receipts`**            | `SITE_SUPERVISOR`: `403`. `WAREHOUSE_MANAGER`/`VIEWER`: warehouse-destination GRNs only; `403 SITE_SCOPE_RESTRICTED` on site filter, site GRN `:id`, or posting GRN to a site PO.                                                                       |
| `GET /api/v1/dashboard/summary`                                                     | `403` (`scope:all_sites` required — prevents exposing `totalActiveSites`, cross-site totals, or site locations inside `lowStockSummary`).                                                                                                               |
| `GET /api/v1/dashboard/site-stock`, `GET /api/v1/dashboard/usage-summary`           | `403` (`scope:all_sites` required on `onRequest`)                                                                                                                                                                                                       |
| `GET /api/v1/dashboard/warehouse-stock`                                             | Warehouse-only (`dashboard:read` + `warehouses:read`; `SITE_SUPERVISOR` gets `403`)                                                                                                                                                                     |
| `GET /api/v1/dashboard/purchase-summary`, `GET /api/v1/dashboard/recent-activity`   | `SITE_SUPERVISOR`: `403`. `WAREHOUSE_MANAGER`/`VIEWER`: warehouse-destination POs/GRNs and warehouse-only activity (zero site movements, transfers, or returns).                                                                                        |
| `GET /api/v1/reports/stock-summary` & `/export`                                     | `403` (`scope:all_sites` required — prevents exposing cross-site totals/valuation or misleading partial totals)                                                                                                                                         |
| `GET /api/v1/reports/{site-stock,material-consumption,returns-wastage}` & `/export` | `403` (`scope:all_sites` required on `onRequest`)                                                                                                                                                                                                       |
| `GET /api/v1/reports/warehouse-stock` & `/export`                                   | Warehouse-only (`reports:read`/`reports:export` + `warehouses:read`; `SITE_SUPERVISOR` gets `403`, `VIEWER` gets `403` on export)                                                                                                                       |
| `GET /api/v1/reports/purchases-goods-receipts` & `/export`                          | `SITE_SUPERVISOR`: `403`. `WAREHOUSE_MANAGER`/`VIEWER`: warehouse-destination POs/GRNs only (identical `warehouseOnly` flag passed to CSV/XLSX export).                                                                                                 |
| `GET /api/v1/reports/stock-movements` & `/export`                                   | `SITE_SUPERVISOR`: `403`. `WAREHOUSE_MANAGER`/`VIEWER`: warehouse-only (no site legs/transfers/returns); `403 SITE_SCOPE_RESTRICTED` on `locationType=SITE`, `siteId`, `activityType=RETURN`, or `activityType=WASTAGE` (same rule on CSV/XLSX export). |

### 40.3 Files Modified

- `packages/shared/src/constants/permissions.ts`, `packages/shared/src/index.test.ts`
- `apps/api/src/modules/auth/auth.middleware.ts`, `apps/api/src/modules/auth/auth.test.ts`, `apps/api/src/modules/auth/rbac.test.ts`
- `apps/api/src/modules/inventory/inventory.service.ts`, `apps/api/src/modules/inventory/transfers.service.ts`, `apps/api/src/modules/inventory/inventory.routes.ts`
- `apps/api/src/modules/purchase-orders/purchase-orders.service.ts`, `apps/api/src/modules/purchase-orders/purchase-orders.routes.ts`
- `apps/api/src/modules/goods-receipts/goods-receipts.service.ts`, `apps/api/src/modules/goods-receipts/goods-receipts.routes.ts`
- `apps/api/src/modules/dashboard/dashboard.service.ts`, `apps/api/src/modules/dashboard/dashboard.routes.ts`
- `apps/api/src/modules/reports/reports.service.ts`, `apps/api/src/modules/reports/reports-export.service.ts`, `apps/api/src/modules/reports/reports.routes.ts`
- `PROJECT_STATUS.md`

### 40.4 Verification & Security Test Results

| Check                  | Result | Details                                                                                                                           |
| :--------------------- | :----- | :-------------------------------------------------------------------------------------------------------------------------------- |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                                        |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                                  |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                 |
| `npm run build`        | PASS   | `shared`, `api`, `web` (`vite build` exited `0` in `task-1748`; only test file `rbac.test.ts` changed afterward)                  |
| `npm run test`         | PASS   | **57/57 test files, 188/188 tests** (`shared`: 1/3, `api`: **21/95** incl. `rbac.test.ts` 3/3 & `auth.test.ts` 5/5, `web`: 35/90) |

New security test in `apps/api/src/modules/auth/rbac.test.ts` seeds real warehouse stock, site stock, WH→WH and WH→Site transfers, site consumption/return/wastage, and both warehouse- and site-destination POs + GRNs, verifying:

- `ADMIN` and `INVENTORY_MANAGER` access all site records and exports (`200`).
- `SITE_SUPERVISOR` gets `403` on all 34 tested site and mixed location-bearing read/export URLs.
- `WAREHOUSE_MANAGER` and `VIEWER` get `403 SITE_SCOPE_RESTRICTED` on all 20 explicit site filters / `:id` lookups / `RETURN` & `WASTAGE` queries, `403` on cross-site summaries (`dashboard/summary`, `reports/stock-summary`) and site-only endpoints, and strictly zero site records/IDs/codes on unfiltered mixed endpoints.
- `WAREHOUSE_MANAGER` cannot post a GRN against a site-destination PO (`403 SITE_SCOPE_RESTRICTED`).
- Parsed **CSV** (`purchases-goods-receipts`) and **XLSX** (`stock-movements`) exports for `WAREHOUSE_MANAGER` contain only warehouse records and zero site codes/POs/transfers/returns/wastage, while blocked exports return `403`.

### 40.5 Remaining Site-Assignment Limitation

The `User` model still has **no `assignedSiteIds` field**, so `SITE_SUPERVISOR` cannot view or operate on any specific assigned site yet. Once site assignments are introduced, add `assignedSiteIds?: readonly string[]` to `User` (+ shared Zod schemas and admin UI), pass the caller's allowed site IDs into services when `!hasAllSitesScope`, and replace blanket `403` denials for `SITE_SUPERVISOR` with strict `assignedSiteIds` row filtering and ownership checks.

### 40.6 Known Limitations

- **Frontend login UI not implemented yet:** Because Tasks 10B and 10B-R are backend-only, `apps/web` requires **Task 10C** to sign in and send cookie sessions (`credentials: 'include'`).
- **Volatile in-memory storage:** Users, sessions, and all inventory records reset on API restart.
- **Additional hardening pending:** No login rate limiting on `/api/v1/auth/login`, no CSRF double-submit token beyond `SameSite=Lax`, no password reset, MFA, or OAuth.

### 40.7 Recommended Next Task

> **Historical (completed in Task 10C, Section 41):** Frontend authentication UI, cookie handling, role-aware navigation/actions, and Admin Users management are now complete. Login rate limiting and site assignments remain deferred (Section 41.9).

---

## 41. Task 10C Development Report — Frontend Authentication Integration (React)

**Status:** Complete  
**Scope Check:** React authentication integration (`credentials: 'include'`, `AuthProvider`, `LoginPage`, protected routes, role-aware navigation & action gating, Admin Users management page), frontend auth/RBAC tests, and live browser QA only. Zero changes to backend auth/RBAC policy, inventory transaction logic, or in-memory storage. No database, site-assignment module, login rate limiting, billing, or PDF export added.

### 41.1 Authentication API Client & Cookie Handling

- **`apps/web/src/lib/api-client.ts`:** Updated `createApiClient()` to pass `credentials: 'include'` on every request so browser-managed HttpOnly session cookies flow automatically via the Vite `/api` same-origin proxy (no `localStorage`/`sessionStorage`, no `document.cookie` access). Added `registerUnauthorizedHandler()` / `notifyUnauthorized()` excluding `/auth/login`, `/auth/logout`, and `/auth/me` to prevent redirect loops, plus `formatApiErrorMessage()` covering `401`, `403`, `400`, `409`, `5xx`, and network errors.
- **`apps/web/src/features/reports/api.ts`:** Updated `downloadReportExport()` to send `credentials: 'include'` and invoke `notifyUnauthorized(exportPath)` on `401`.
- **`apps/web/src/features/auth/api.ts`:** Added `fetchCurrentSession()`, `loginWithCredentials()`, and `logoutSession()`, validated strictly with `@inventory/shared`'s `authSessionResponseSchema` and `logoutResponseSchema`.

### 41.2 Session Restoration, Logout & Protected Routes

- **`apps/web/src/features/auth/AuthProvider.tsx`:** Centralizes `status` (`loading` / `authenticated` / `unauthenticated` / `error`), `user`, server-provided `permissions`, `sessionExpiresAt`, `bootstrapError`, and `sessionExpiredNotice`.
  - **Startup:** Calls `GET /api/v1/auth/me` before rendering protected routes (`200` restores user, `401` marks unauthenticated, network/`5xx` shows an error+retry panel without falsely logging the user out).
  - **Session expiration:** Protected-endpoint `401` clears user state + `queryClient.clear()` once and displays `"Your session has expired. Please sign in again."` on `/login`.
  - **Logout:** Calls `POST /api/v1/auth/logout`, clears client session state and `queryClient.clear()` (preventing cached data exposure), and redirects to `/login`. If the server cannot be reached, local state/cache are still cleared and a generic banner explains logout could not be confirmed on the server.
- **`apps/web/src/features/auth/LoginPage.tsx`:** Responsive dark-slate sign-in page using React Hook Form + `zodResolver(loginRequestSchema)`, show/hide password toggle, Enter-key submission, disabled loading state, generic `"Invalid email or password."` on `401`, inactive-account feedback on `403`, network/server error feedback, and **no demo credentials displayed on screen**.
- **`apps/web/src/features/auth/RouteGuards.tsx`:** `RequireAuth` preserves the requested URL (`location.pathname + search + hash`) in router state and restores it after login (defaulting to the role's permitted home otherwise). `RequirePermission` renders an inline `AccessDeniedPanel` (`403`) without logging the user out.

### 41.3 Role-Aware Navigation & Action Gating

All checks read the server-returned `permissions` list (`PERMISSIONS.*` from `@inventory/shared`) — **zero** duplicated permission matrices in frontend components:

- **`apps/web/src/app/AppShell.tsx`:** Filters sidebar navigation strictly by `requiredPermissions` / `allowedRoles`, shows the active user's name, email, formatted role badge, and **Sign out** control (sidebar + mobile header).
  - `ADMIN`: All 18 nav links including `Users` (`/admin/users`).
  - `INVENTORY_MANAGER`: All operational, master-data, procurement, dashboard, and report links (no `Users`).
  - `WAREHOUSE_MANAGER`: Warehouse/material/supplier/PO/GRN/stock-ops/transfers/ledger/activity/reports only (no `Dashboard`, `Sites`, `Consumption`, `Returns`, `Wastage`, `Usage Summary`, or `Users`).
  - `SITE_SUPERVISOR`: Catalog read only (`Materials`, `Categories`) until `assignedSiteIds` exists — no unrestricted site links.
  - `VIEWER`: Read-only permitted links; no mutation actions, no report exports, no `Users`, and no unrestricted site routes.
- **Permission-gated actions & queries:** Gated create/edit/delete/status/transaction buttons across `CategoriesPage`, `MaterialsPage`, `SuppliersPage`, `WarehousesPage`, `SitesPage`, `PurchaseOrdersPage`, `PurchaseOrderDetailPage`, `GoodsReceiptsPage`, `StockOperationsPage`, `StockTransfersPage`, `ConsumptionsPage`, `ReturnsPage`, `WastagesPage`, and `ReportExportActions`. Restricted `SITE` / `RETURN` / `WASTAGE` filter and form options when lacking `scope:all_sites` (`StockMovementsPage`, `StockTransfersPage`, `StockInForm`, `StockOutForm`, `StockTransferFormModal`, `StockMovementsReportTab`). Filtered `ReportsPage` tabs by `scope:all_sites`. Permission-gated `useAllSites()` in `apps/web/src/features/sites/api.ts` to eliminate spurious `403` network requests for non-`scope:all_sites` roles.

### 41.4 Admin Users Management Screen (`apps/web/src/features/users/`)

- **`api.ts`:** TanStack Query hooks for `GET /api/v1/users`, `GET /api/v1/users/:id`, `POST /api/v1/users`, `PATCH /api/v1/users/:id`, and `PATCH /api/v1/users/:id/status`, validated with shared Zod schemas.
- **`UsersPage.tsx` & `UserFormModal.tsx`:** Search, role filter, status filter, sort, pagination, user creation with password-policy validation and show/hide toggle, editing name/email/role (minimal PATCH payload; optional password-change field only, zero `passwordHash` display), and activate/deactivate confirmation dialog surfacing backend conflicts (e.g. `LAST_ACTIVE_ADMIN`, `EMAIL_ALREADY_EXISTS`). Strictly restricted to `ADMIN`.

### 41.5 Bugs Caught & Fixed During Verification

1. **Two strict TypeScript errors in `apps/web`:** `AccessDeniedPanel` required `message?: string | undefined` under `exactOptionalPropertyTypes` (`RouteGuards.tsx`), and `downloadReportExport()` referenced `path` instead of `exportPath` (`reports/api.ts`). Both fixed and re-verified with `npm run typecheck`.
2. **Test updates for real `AuthProvider`:** Updated `App.test.tsx`, `ReportsPage.test.tsx`, `ReportExportActions.test.tsx`, `StockOperations.test.tsx`, `UsageModals.test.tsx`, `PurchaseOrderFormModal.test.tsx`, and `RecordGoodsReceiptModal.test.tsx` to bootstrap through real `<AuthProvider>` + mocked `/api/v1/auth/me` (zero auth context bypass).

### 41.6 Live Browser QA Results (`http://localhost:5173` → `http://localhost:4000`)

Executed end-to-end in Chromium against the running in-memory API (**15/15 steps PASS**, **`0` console errors**, **`0` unexpected HTTP 4xx/5xx responses**; screenshots withheld by host privacy policy for login/auth pages):

- Unauthenticated `/warehouses` redirected to `/login`; confirmed **no** demo credentials appear on `/login`.
- Empty validation, show/hide password toggle, and wrong-password `401` (`"Invalid email or password."`) verified.
- Mobile `390×844` `/login` layout checked (zero horizontal overflow).
- Demo admin login restored `/warehouses`; `/` loaded real demo data (`10` materials, `4` suppliers, `2` warehouses, `2` sites, `₹2,882,015.00`) and all `18` admin sidebar links including `Users`.
- Browser reload on `/` preserved the active HttpOnly cookie session.
- `/reports` showed all `7` tabs + CSV/Excel buttons; `/admin/users` listed `Demo Administrator` with no `passwordHash`, created `QA Viewer` (`viewer@sitestock.test`), and surfaced `409` `"Cannot deactivate or demote the last active administrator account"` cleanly on deactivate attempt.
- Signed out as admin, signed in as `QA Viewer` (`VIEWER`), and verified: `7` restricted links hidden, `11` permitted links visible, no mutation buttons on `/inventory/materials`, only `3` warehouse-scoped report tabs with no CSV/Excel export buttons on `/reports`, and direct `/admin/users` access rendered inline `"Access denied"` without logging out.

_(Expected HTTP 4xx responses only: initial/post-logout `/auth/me -> 401`, intentional wrong-password login `-> 401`, and intentional last-admin deactivation `-> 409`.)_

### 41.7 Files Created or Modified

- **Created:**
  - `apps/web/src/features/auth/api.ts`, `apps/web/src/features/auth/AuthProvider.tsx`, `apps/web/src/features/auth/LoginPage.tsx`, `apps/web/src/features/auth/RouteGuards.tsx`, `apps/web/src/features/auth/auth.test.tsx`
  - `apps/web/src/features/users/api.ts`, `apps/web/src/features/users/UserFormModal.tsx`, `apps/web/src/features/users/UsersPage.tsx`, `apps/web/src/features/users/UsersPage.test.tsx`
- **Modified:**
  - `apps/web/src/lib/api-client.ts`, `apps/web/src/lib/api-client.test.ts`
  - `apps/web/src/components/Icons.tsx`
  - `apps/web/src/app/App.tsx`, `apps/web/src/app/AppShell.tsx`, `apps/web/src/app/App.test.tsx`
  - `apps/web/src/test/render.tsx`
  - `apps/web/src/features/sites/api.ts`
  - `apps/web/src/features/reports/api.ts`, `apps/web/src/features/reports/ReportsPage.tsx`, `apps/web/src/features/reports/components/ReportExportActions.tsx`, `apps/web/src/features/reports/components/StockMovementsReportTab.tsx`, `apps/web/src/features/reports/ReportsPage.test.tsx`, `apps/web/src/features/reports/ReportExportActions.test.tsx`
  - `apps/web/src/features/categories/CategoriesPage.tsx`, `apps/web/src/features/materials/MaterialsPage.tsx`, `apps/web/src/features/suppliers/SuppliersPage.tsx`, `apps/web/src/features/warehouses/WarehousesPage.tsx`, `apps/web/src/features/sites/SitesPage.tsx`
  - `apps/web/src/features/purchase-orders/PurchaseOrdersPage.tsx`, `apps/web/src/features/purchase-orders/PurchaseOrderDetailPage.tsx`, `apps/web/src/features/purchase-orders/PurchaseOrderFormModal.test.tsx`
  - `apps/web/src/features/goods-receipts/GoodsReceiptsPage.tsx`, `apps/web/src/features/goods-receipts/RecordGoodsReceiptModal.test.tsx`
  - `apps/web/src/features/inventory/StockOperationsPage.tsx`, `apps/web/src/features/inventory/StockTransfersPage.tsx`, `apps/web/src/features/inventory/StockMovementsPage.tsx`, `apps/web/src/features/inventory/StockTransferFormModal.tsx`, `apps/web/src/features/inventory/components/StockInForm.tsx`, `apps/web/src/features/inventory/components/StockOutForm.tsx`, `apps/web/src/features/inventory/StockOperations.test.tsx`
  - `apps/web/src/features/consumptions/ConsumptionsPage.tsx`, `apps/web/src/features/consumptions/UsageModals.test.tsx`, `apps/web/src/features/returns/ReturnsPage.tsx`, `apps/web/src/features/wastages/WastagesPage.tsx`
  - `PROJECT_STATUS.md`

### 41.8 Verification & Test Results

| Check                  | Result | Details                                                                                                                                                                |
| :--------------------- | :----- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm audit`            | PASS   | **`0` vulnerabilities**                                                                                                                                                |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                                                                             |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                                                                       |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0` (after fixing `RouteGuards.tsx` & `reports/api.ts`)                                                                                  |
| `npm run build`        | PASS   | `shared`, `api`, `web` (`vite build` in `401ms`, `346` modules; `UsersPage` `11.98 kB` / `4.04 kB` gzip; `index` chunk `530.06 kB` warning)                            |
| `npm run test`         | PASS   | **59/59 test files, 196/196 tests** (`shared`: 1/3, `api`: 21/95 in `task-1954`; `web`: **37/98** incl. `auth.test.tsx` 6/6 & `UsersPage.test.tsx` 1/1 in `task-1965`) |

### 41.9 Known Security & Technical Limitations

- **Login rate limiting not implemented yet:** Inspected `apps/api/src/modules/auth/auth.routes.ts` and `apps/api/package.json` — no rate-limiting plugin (`@fastify/rate-limit`) or per-account lockout exists yet. Recommended as an immediate backend hardening follow-up.
- **Per-user site assignments not implemented:** `User` has no `assignedSiteIds` field yet; `SITE_SUPERVISOR` intentionally cannot see unrestricted site pages or data.
- **Volatile in-memory storage:** Users, sessions, and all inventory data disappear when the API server restarts.
- **Bundle chunk-size warning:** `apps/web` entry chunk grew to `530.06 kB` (`155.28 kB` gzip) because `LoginPage` pulls `zod` synchronously into the main bundle (lazy-loading `LoginPage` or splitting vendor chunks would clear Vite's `500 kB` advisory).
- **Additional security items deferred:** No CSRF double-submit token beyond `SameSite=Lax` cookies, no password reset, MFA, or OAuth.

### 41.10 Recommended Next Task

> **Historical (completed in Task 10D, Section 42):** Login rate limiting, strict CORS configuration, and logger/session security hardening are now complete. Remaining items move to **Task 11A / Follow-up** (Section 42.8).

---

## 42. Task 10D Development Report — Authentication Security Hardening and Login Rate Limiting

**Status:** Complete  
**Scope Check:** Backend login rate limiting, explicit CORS configuration, session/logger security review, minimal `429` error handling in `LoginPage`, and deterministic security tests only. Zero changes to inventory transaction logic, RBAC permissions, or in-memory storage. No database, site-assignment module, or billing added.

### 42.1 Dependencies Added (`@inventory/api`)

| Package               | Type    | Version   | Notes                                                         |
| :-------------------- | :------ | :-------- | :------------------------------------------------------------ |
| `@fastify/rate-limit` | Runtime | `^11.3.1` | Official Fastify 5 rate-limiting plugin (`0` vulnerabilities) |
| `@fastify/cors`       | Runtime | `^11.4.3` | Official Fastify 5 CORS plugin (`0` vulnerabilities)          |

Only `3` transitive packages added total (`362` audited, **`0` vulnerabilities**).

### 42.2 Login Rate Limiting (`POST /api/v1/auth/login`)

- Registered `@fastify/rate-limit` in `apps/api/src/app.ts` with **`global: false`** so **only** `POST /api/v1/auth/login` is rate-limited (never accidentally blocks `/api/v1/auth/logout`, `/api/v1/auth/me`, `/health/live`, or protected routes).
- **Configurable environment variables** (`apps/api/src/config/env.ts`, `.env.example`):
  - `LOGIN_RATE_LIMIT_MAX` (integer `1..1000`, default **`10`** attempts per IP per window)
  - `LOGIN_RATE_LIMIT_WINDOW_MS` (integer `100..3600000`, default **`900000`** = `15` minutes)
- Uses the default **in-memory per-IP key** (`request.ip`) — never includes email in the key or error payload, preventing account enumeration and cross-IP lockout.
- Custom `errorResponseBuilder` throws `AppError(429, 'RATE_LIMITED', ...)` so Fastify's standard `{ error: { code, message, details: { retryAfterSeconds }, requestId } }` envelope and `Retry-After` / `x-ratelimit-*` headers are preserved.
- **Limitation:** Rate-limit state resides in Node.js server memory — resets when the API process restarts and is not shared across multiple instances.

### 42.3 Session & Logger Security Review

Reviewed `auth.service.ts`, `auth.middleware.ts`, `password.ts`, `in-memory-sessions.ts`, `error-handler.ts`, and `logger.ts`:

- **Token generation:** `randomBytes(32).toString('base64url')` (`256` bits entropy) — PASS.
- **Storage:** Strictly indexed by SHA-256 hash (`createHash('sha256').update(rawToken).digest('hex')`); raw tokens never retained in memory — PASS.
- **Cookie attributes:** `HttpOnly: true`, `SameSite=Lax`, `Path=/`, `Secure` when `COOKIE_SECURE=true` or `NODE_ENV=production`, explicit `maxAge`/`expires` — PASS.
- **Lifecycle:** Session expiration checked server-side (`getByToken` deletes expired entries and `requireAuth` clears cookie), immediate invalidation on logout, and immediate `deleteByUserId` revocation on user deactivation and password change — PASS.
- **Password & error safety:** Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`), dummy Argon2id verify on unknown email, generic `401 Invalid email or password`, `toPublicUser()` allow-list projection, and generic `500 INTERNAL_SERVER_ERROR` without stack traces — PASS.
- **Logger hardening:** Extended `redact.paths` in `apps/api/src/lib/logger.ts` with `'*.token'`, `'*.rawToken'`, and `'*.sessionToken'` alongside existing `authorization`, `cookie`, `set-cookie`, `password`, and `passwordHash` redaction.

### 42.4 Cookie & CORS Security Configuration

Previously `CORS_ORIGIN` existed in `env.ts` without `@fastify/cors` registered. Now:

- `parseAllowedOrigins()` in `apps/api/src/config/env.ts` parses single or comma-separated explicit `http://` / `https://` origins, normalizes each to `URL.origin`, and **throws at startup if `*` wildcard is present**.
- `@fastify/cors` in `apps/api/src/app.ts` allows non-browser/same-origin requests with no `Origin` header (health probes, Vite `/api` proxy), reflects `Access-Control-Allow-Origin` + `Access-Control-Allow-Credentials: true` **only** for explicitly allowed origins, and omits both headers cleanly for untrusted origins (no `500`).
- Local development remains unchanged via Vite's same-origin `/api` proxy (`http://localhost:5173` → `http://localhost:4000`).

### 42.5 Frontend Integration (`LoginPage.tsx`)

Added explicit HTTP `429` handling in `apps/web/src/features/auth/LoginPage.tsx` to display the server's friendly retry message (`"Too many login attempts. Please wait ... seconds and try again."`). Pending submission locking, validation, and layout remain unchanged.

### 42.6 Files Created or Modified

- **Created:** `apps/api/src/modules/auth/auth-security.test.ts`
- **Modified:** `apps/api/package.json`, `package-lock.json`, `apps/api/src/config/env.ts`, `.env.example`, `apps/api/src/lib/logger.ts`, `apps/api/src/app.ts`, `apps/api/src/modules/auth/auth.routes.ts`, `apps/web/src/features/auth/LoginPage.tsx`, `apps/web/src/features/auth/auth.test.tsx`, `PROJECT_STATUS.md`

### 42.7 Verification & Security Test Results

| Check                  | Result | Details                                                                                                                                             |
| :--------------------- | :----- | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm audit`            | PASS   | **`0` vulnerabilities** (`362` packages audited)                                                                                                    |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                                                          |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                                                    |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                   |
| `npm run build`        | PASS   | `shared`, `api`, `web` (verified in `task-2004`; only test file `auth-security.test.ts` changed afterward)                                          |
| `npm run test`         | PASS   | **60/60 test files, 201/201 tests** (`shared`: 1/3, `api`: **22/99** incl. `auth-security.test.ts` 4/4, `web`: **37/99** incl. `auth.test.tsx` 7/7) |

Security tests cover: rate-limit success below limit, `429 RATE_LIMITED` + `Retry-After` + no email echoed, isolation from `/health/live`, `/auth/me`, and `/auth/logout`, rate-limit reset after configured window (`1500ms` window — adjusted from `150ms` after noting Argon2id verification takes ~`200ms` per call), wildcard `CORS_ORIGIN` startup rejection, allowed vs. rejected CORS origin headers, hashed token storage (raw token absent from `store.sessions`), `Secure`/`HttpOnly`/`SameSite=Lax`/`Path=/` cookie flags in production mode, deterministic session expiration (`vi.useFakeTimers()`), deactivation & password-change session revocation, logger redaction paths, and frontend HTTP `429` error rendering.

### 42.8 Known Limitations & Recommended Next Task

- **In-memory state:** Rate-limit counters, sessions, user accounts, and inventory data reset on API restart and are not shared across multiple server instances (production multi-instance deployments would use a shared store such as Redis).
- ~~**Per-user site assignments:** `User` still has no `assignedSiteIds` field; `SITE_SUPERVISOR` remains blocked from unrestricted site data.~~ — **Closed in Task 10E (Section 43).**
- **Additional hardening deferred:** No CSRF double-submit token beyond `SameSite=Lax` + explicit CORS origin checks, no per-account backoff/CAPTCHA, no password reset, MFA, or OAuth. Entry bundle remains `~530 kB` (lazy-loading `LoginPage` would remove Vite's `500 kB` advisory).

> **Historical (completed in Task 10E, Section 43):** Per-user site assignments and strict row-level enforcement for `SITE_SUPERVISOR` are now complete.

---

## 43. Task 10E Development Report — Site Supervisor Assignment and Site-Level Authorization

**Status:** Complete  
**Scope Check:** Added `assignedSiteIds` to the in-memory `User` model, shared Zod schemas, ADMIN user-management APIs & UI, and strict per-site row filtering/authorization across all site-bearing and mixed endpoints for `SITE_SUPERVISOR`. Zero changes to the existing `ROLE_PERMISSIONS` matrix, inventory transaction arithmetic, idempotency, locking, or in-memory storage. No database, billing, or unrelated modules added.

### 43.1 Shared Contracts & Backend User Model

- **`packages/shared/src/schemas/auth.ts`:** Added `assignedSiteIdsSchema` (`z.array(uuidSchema).default([])` rejecting duplicate IDs), added `assignedSiteIds` to `publicUserSchema`, and allowed optional `assignedSiteIds` on `createUserSchema` and `updateUserSchema`.
- **`apps/api/src/store/types.ts` & `auth.service.ts`:** Added `readonly assignedSiteIds: readonly string[]` to `User`. Demo admin and existing seeded users initialize to `[]`. `toPublicUser()` returns `assignedSiteIds: [...user.assignedSiteIds]` (no `passwordHash` or session data).
- **`apps/api/src/modules/users/users.service.ts`:** Added `resolveValidatedAssignedSiteIds()`:
  - Only `SITE_SUPERVISOR` accounts may hold non-empty `assignedSiteIds`; other roles receive `400 SITE_ASSIGNMENT_NOT_ALLOWED`.
  - Rejects duplicate IDs (`400 DUPLICATE_ASSIGNED_SITE`), invalid UUIDs (`400`), and nonexistent sites (`400 INVALID_SITE_ID`).
  - Prevents **newly** assigning inactive/non-`ACTIVE` sites (`409 INACTIVE_SITE`) while preserving existing assignments when updating unrelated fields.
  - Changing a user's role away from `SITE_SUPERVISOR` clears `assignedSiteIds` to `[]`.
  - Preserves all existing password, status, duplicate-email, and `LAST_ACTIVE_ADMIN` protections.
- **Immediate session effect:** `createRequireAuth()` already re-reads `store.users.getById(session.userId)` on **every** request, so any assignment change (add, switch, or clear) applies immediately to already-authenticated sessions without requiring re-login.

### 43.2 Site-Level Authorization Behavior (`auth.middleware.ts`)

Added `resolveSiteScope()`, `assertSiteIdAccess()`, and `assertLocationFilterScope()` alongside updated `resolveLocationReadScope()` and `assertSiteLocationAccess()` (zero `ROLE_PERMISSIONS` redesign):

| Role                                         | Effective Scope                                                                                                                                                                                            |
| :------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ADMIN` / `INVENTORY_MANAGER`                | Full unrestricted warehouse + all sites access (`hasAllSitesScope: true`).                                                                                                                                 |
| `WAREHOUSE_MANAGER` / `VIEWER`               | Strictly warehouse-only (`warehouseOnly: true`); any site filter/record/site-GRN returns `403 SITE_SCOPE_RESTRICTED`.                                                                                      |
| `SITE_SUPERVISOR` (assigned sites non-empty) | Strictly `allowedSiteIds` only — zero warehouse records, zero unassigned site records, `403 SITE_SCOPE_RESTRICTED` on any warehouse filter, unassigned site filter, unassigned `:id`, or unassigned write. |
| `SITE_SUPERVISOR` (`assignedSiteIds: []`)    | `403 SITE_SCOPE_RESTRICTED` on all site-specific and mixed location-bearing endpoints.                                                                                                                     |

Row-level filtering applied on omitted filters as well as explicit filters and `:id` detail endpoints across:

- `GET /api/v1/sites` & `/:id`
- `GET /api/v1/inventory/balances` & `/:id`
- `GET /api/v1/inventory/movements` & `/:id`
- `GET /api/v1/inventory/transfers` & `/:id` (strictly `SITE(assigned) -> SITE(assigned)`; WH-touching transfers excluded & `403` by ID)
- `POST /api/v1/inventory/stock-out` & `POST /api/v1/inventory/transfers` (assigned sites only; unassigned sites or warehouses → `403`)
- `POST/GET /api/v1/inventory/consumptions`, `/returns`, `/wastages` & `/:id`
- `GET /api/v1/purchase-orders` & `/:id` and `GET /api/v1/goods-receipts` & `/:id` (assigned site destinations only)
- `GET /api/v1/reports/{site-stock,material-consumption,returns-wastage,purchases-goods-receipts,stock-movements}` (filtered strictly to `allowedSiteIds`; unassigned filters & warehouse filters → `403`)
- `GET /api/v1/dashboard/*`, `GET /api/v1/reports/{stock-summary,warehouse-stock}`, and all `/api/v1/reports/*/export` (CSV/XLSX) remain `403` for `SITE_SUPERVISOR` per the unchanged `ROLE_PERMISSIONS` matrix.

### 43.3 Admin Users Frontend UI (`apps/web`)

- **`UserFormModal.tsx`:** Renders an `Assigned Construction Sites` multi-select checkbox list (with `"Clear all"` control) **strictly when `role === 'SITE_SUPERVISOR'`** and hides it for all other roles. Lists `ACTIVE` sites (plus any currently assigned site if later marked inactive). Sends minimal `assignedSiteIds` diffs on edit and clears automatically when switching roles away from `SITE_SUPERVISOR`.
- **`UsersPage.tsx`:** Displays an `Assigned Sites` column showing site names and codes (`Alpha Tower (SITE-A)`), `"None assigned"` amber badge for unassigned supervisors, and `—` for non-supervisors. Strictly ADMIN-only (`SITE_SUPERVISOR` receives inline `"Access denied"`).

### 43.4 Files Created or Modified

- **Created:** `apps/api/src/modules/auth/site-assignments.test.ts`
- **Modified:**
  - `packages/shared/src/schemas/auth.ts`
  - `apps/api/src/store/types.ts`, `apps/api/src/test/auth-test-helper.ts`
  - `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/modules/auth/auth.middleware.ts`, `apps/api/src/modules/auth/auth-security.test.ts`
  - `apps/api/src/modules/users/users.service.ts`
  - `apps/api/src/modules/sites/sites.service.ts`, `apps/api/src/modules/sites/sites.routes.ts`
  - `apps/api/src/modules/inventory/inventory.service.ts`, `apps/api/src/modules/inventory/transfers.service.ts`, `apps/api/src/modules/inventory/inventory.routes.ts`
  - `apps/api/src/modules/consumptions/consumptions.service.ts`, `apps/api/src/modules/consumptions/consumptions.routes.ts`
  - `apps/api/src/modules/returns/returns.service.ts`, `apps/api/src/modules/returns/returns.routes.ts`
  - `apps/api/src/modules/wastages/wastages.service.ts`, `apps/api/src/modules/wastages/wastages.routes.ts`
  - `apps/api/src/modules/purchase-orders/purchase-orders.service.ts`, `apps/api/src/modules/purchase-orders/purchase-orders.routes.ts`
  - `apps/api/src/modules/goods-receipts/goods-receipts.service.ts`, `apps/api/src/modules/goods-receipts/goods-receipts.routes.ts`
  - `apps/api/src/modules/reports/reports.service.ts`, `apps/api/src/modules/reports/reports.routes.ts`
  - `apps/web/src/test/render.tsx`, `apps/web/src/features/users/UserFormModal.tsx`, `apps/web/src/features/users/UsersPage.tsx`, `apps/web/src/features/users/UsersPage.test.tsx`
  - `PROJECT_STATUS.md`

### 43.5 Verification & Test Results

| Check                  | Result | Details                                                                                                                                                       |
| :--------------------- | :----- | :------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm audit`            | PASS   | **`0` vulnerabilities**                                                                                                                                       |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                                                                    |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                                                              |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                             |
| `npm run build`        | PASS   | `shared`, `api`, `web` exited `0` (verified in `task-2082`; only test file `UsersPage.test.tsx` changed afterward)                                            |
| `npm run test`         | PASS   | **61/61 test files, 204/204 tests** (`shared`: 1/3, `api`: **23/101** incl. `site-assignments.test.ts` 2/2, `web`: **37/100** incl. `UsersPage.test.tsx` 2/2) |

_(One tiny test fix applied in `UsersPage.test.tsx`: awaited `findByText('Alpha Tower (SITE-A)')` so async `sitesQuery` resolves before asserting badge text.)_

### 43.6 Remaining Limitations

- All users, sessions, site assignments, rate-limit counters, and inventory records live in volatile Node.js server memory and reset when the API server restarts.
- ~~`SITE_SUPERVISOR` navigation links for scoped pages (`Sites`, `Consumption`, `Returns`, `Wastage`, etc.) remain hidden in `AppShell` unless future UI work enables them for assigned supervisors (backend enforcement is fully active and tested).~~ — **Closed in Task 10F (Section 44).**
- `SITE_SUPERVISOR` cannot view `dashboard/*` or export CSV/XLSX reports because `ROLE_PERMISSIONS` intentionally excludes `dashboard:read` and `reports:export` (unchanged per Task 10E constraints).
- No live browser QA was re-run in this task (covered by comprehensive Fastify inject + RTL component tests).

**Recommended Next Task:** Final end-to-end multi-role live browser QA (including `INVENTORY_MANAGER`, `WAREHOUSE_MANAGER`, assigned `SITE_SUPERVISOR`, and `VIEWER`) and optional `LoginPage` lazy loading to trim the entry bundle below `500 kB`.

---

## 44. Task 10F Development Report — Site Supervisor Frontend Navigation and Assigned-Site Experience

**Status:** Complete  
**Scope Check:** Updated React navigation, route guards, API hook gating, and assigned-site selection UX so `SITE_SUPERVISOR` users can work with their assigned construction sites while honoring all existing backend permissions and site-level restrictions. Zero changes to `ROLE_PERMISSIONS`, backend authorization, inventory transaction logic, or in-memory storage. No database, billing, or unrelated features added.

### 44.1 Frontend Navigation & Route Guard Changes

- Added `allowSupervisorWithPermissions` support to `RequirePermission` (`apps/web/src/features/auth/RouteGuards.tsx`) and matching filter logic in `AppShell.tsx` so `SITE_SUPERVISOR` sees strictly scoped site-related pages without altering access for `ADMIN`, `INVENTORY_MANAGER`, `WAREHOUSE_MANAGER`, or `VIEWER`:
  - **Visible / Allowed for `SITE_SUPERVISOR`:** Materials (`/inventory/materials`), Categories (`/inventory/categories`), Construction Sites (`/sites`), Material Consumption (`/inventory/consumption`), Material Returns (`/inventory/returns`), Material Wastage (`/inventory/wastage`), Stock Transfers (`/inventory/transfers`), Movement Ledger (`/inventory/movements`).
  - **Continued Hidden / Denied (direct URLs render Access Denied):** Dashboard (`/`), Stock Operations (`/inventory/operations`), Suppliers (`/suppliers`), Warehouses (`/warehouses`), Purchase Orders (`/purchases`, `/purchases/:id`), Goods Receiving (`/goods-receipts`), Usage Summary (`/usage`), Activity History (`/activity`), Reports (`/reports`), Users (`/admin/users`).
- Updated `resolveDefaultRouteForPermissions()` (`AuthProvider.tsx`, `LoginPage.tsx`, `RouteGuards.tsx`) to land `SITE_SUPERVISOR` on `/sites` after login or from Access Denied fallback links.
- Added an assigned-site count indicator to the `AppShell` sidebar user card for `SITE_SUPERVISOR` (`No construction sites assigned`, `1 assigned construction site`, or `<N> assigned construction sites`).
- Backend RBAC and site-scope checks remain the authoritative security boundary.

### 44.2 Assigned-Site Selection & Error-Handling Experience

- Added reusable helpers and components in `apps/web/src/features/sites/assigned-site.tsx`:
  - `useSiteAccessScope()` and `resolvePreselectedSiteId()` — preselects a site **only** when a supervisor has exactly one assigned site present in the active list; requires explicit selection when multiple sites are assigned; never defaults to an unassigned site.
  - `NoAssignedSitesState` — clear empty state explaining an administrator must assign one or more construction sites before viewing or recording site activity.
  - `AssignedSitesStrip` — compact responsive banner showing assigned site badges (`SITE-A — Alpha Tower`) and highlighting the active filter.
  - `formatSiteScopeError()` — paired with an enhanced `formatApiErrorMessage()` in `apps/web/src/lib/api-client.ts`, formats `403 SITE_SCOPE_RESTRICTED` responses with clear, actionable guidance.
- Added `'info'` tone to `FeedbackBanner` in `apps/web/src/components/ui.tsx`.

### 44.3 Updated Pages, Modals & API Hooks

- **`apps/web/src/features/sites/api.ts`:** Enabled `useAllSites()` for `SITE_SUPERVISOR` when `assignedSiteIds.length > 0` (scoping query key by role & sorted assigned IDs); added `enabled` param to `useSites()`.
- **`apps/web/src/features/warehouses/api.ts`:** Gated `useAllWarehouses()` behind `PERMISSIONS.WAREHOUSES_READ` so unauthorized roles never fire `GET /api/v1/warehouses`.
- **Optional `enabled` param** added to `useConsumptions()`, `useReturns()`, `useWastages()`, `useStockMovements()`, and `useStockTransfers()` so unassigned supervisors do not trigger guaranteed `403` requests.
- **`SitesPage.tsx`:** Hides `"Stock Overview"` tab without `DASHBOARD_READ` (avoids `/dashboard/site-stock` `403`), displays `<AssignedSitesStrip />`, renders `<NoAssignedSitesState />` when 0 sites are assigned, and surfaces `formatSiteScopeError()`.
- **`ConsumptionsPage.tsx` & `RecordConsumptionModal.tsx`:** Preselects single assigned site (locked filter + preselected modal field); requires explicit site selection when multiple are assigned; hides `Record Consumption` and shows `<NoAssignedSitesState />` when 0 sites are assigned; displays clear notice if none of the assigned sites are `ACTIVE`; surfaces `403 SITE_SCOPE_RESTRICTED`.
- **`WastagesPage.tsx` & `RecordWastageModal.tsx`:** Mirrors the same assigned-site preselection, explicit multi-site selection, unassigned empty state, inactive-site warning, and `403 SITE_SCOPE_RESTRICTED` handling.
- **`ReturnsPage.tsx` & `RecordReturnModal.tsx`:** Supervisors can view and filter return history for their assigned sites without calling `GET /api/v1/warehouses`. Warehouse filter and `Record Return` initiation are withheld when the user lacks `WAREHOUSES_READ`, with an explicit informational notice explaining that warehouse-destination returns must be initiated by an authorized Warehouse Manager or Inventory Manager.
- **`StockTransfersPage.tsx` & `StockTransferFormModal.tsx`:** Scoped strictly to `SITE -> SITE` transfers for `SITE_SUPERVISOR` (no `WAREHOUSE` option, no `/warehouses` request). Preselects single assigned site as source and informs the user when fewer than two `ACTIVE` assigned sites are available; requires explicit source and destination selection when multiple sites are assigned.
- **`StockMovementsPage.tsx`:** Scoped strictly to `SITE` + assigned site filter for `SITE_SUPERVISOR` (hides warehouse option, skips `/warehouses` request, shows `<NoAssignedSitesState />` when unassigned).

### 44.4 Files Created or Modified

- **Created:**
  - `apps/web/src/features/sites/assigned-site.tsx`
  - `apps/web/src/features/sites/supervisor-experience.test.tsx`
- **Modified:**
  - `apps/web/src/lib/api-client.ts`
  - `apps/web/src/components/ui.tsx`
  - `apps/web/src/features/auth/AuthProvider.tsx`, `apps/web/src/features/auth/RouteGuards.tsx`, `apps/web/src/features/auth/LoginPage.tsx`, `apps/web/src/features/auth/auth.test.tsx`
  - `apps/web/src/app/App.tsx`, `apps/web/src/app/AppShell.tsx`
  - `apps/web/src/features/sites/api.ts`, `apps/web/src/features/sites/SitesPage.tsx`
  - `apps/web/src/features/warehouses/api.ts`
  - `apps/web/src/features/consumptions/api.ts`, `apps/web/src/features/consumptions/ConsumptionsPage.tsx`, `apps/web/src/features/consumptions/RecordConsumptionModal.tsx`
  - `apps/web/src/features/returns/api.ts`, `apps/web/src/features/returns/ReturnsPage.tsx`, `apps/web/src/features/returns/RecordReturnModal.tsx`
  - `apps/web/src/features/wastages/api.ts`, `apps/web/src/features/wastages/WastagesPage.tsx`, `apps/web/src/features/wastages/RecordWastageModal.tsx`
  - `apps/web/src/features/inventory/api.ts`, `apps/web/src/features/inventory/StockTransfersPage.tsx`, `apps/web/src/features/inventory/StockTransferFormModal.tsx`, `apps/web/src/features/inventory/StockMovementsPage.tsx`
  - `PROJECT_STATUS.md`

### 44.5 Verification & Test Results

| Check                  | Result | Details                                                                                                                                                                   |
| :--------------------- | :----- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm audit`            | PASS   | **`0` vulnerabilities** (run in `task-2202`)                                                                                                                              |
| `npm run format:check` | PASS   | All matched files use Prettier code style! (re-verified after `PROJECT_STATUS.md` edit)                                                                                   |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                                                                          |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                                                                         |
| `npm run build`        | PASS   | `shared`, `api`, `web` exited `0` (`vite build` in `366ms`; only test file `supervisor-experience.test.tsx` changed afterward)                                            |
| `npm run test`         | PASS   | **62/62 test files, 210/210 tests** (`shared`: 1/3, `api`: 23/101 from `task-2202`; `web`: **38/106** incl. `supervisor-experience.test.tsx` 6/6 and `auth.test.tsx` 7/7) |

Tests verify: supervisor navigation visibility & hidden routes, direct route denial on `/reports`, `/purchases`, and `/warehouses`, zero-assigned-site empty states without `/sites` or `/warehouses` API calls, single-site preselection & locked filter passing `siteId`, multi-site explicit selection in Consumption, Wastage, and `SITE -> SITE` Transfer modals, withholding warehouse-destination return creation without `WAREHOUSES_READ`, understandable `403 SITE_SCOPE_RESTRICTED` error handling, and unchanged `WAREHOUSE_MANAGER` and `VIEWER` navigation behavior.

### 44.6 Known Limitations

- All users, sessions, site assignments, rate-limit counters, and inventory records live in volatile Node.js server memory and reset on API restart.
- `SITE_SUPERVISOR` cannot initiate warehouse-destination returns (`POST /api/v1/inventory/returns`) from the UI because `ROLE_PERMISSIONS.SITE_SUPERVISOR` does not include `WAREHOUSES_READ` (unchanged per task constraints). They can view/filter return history for their assigned sites; initiating a return requires coordination with a `WAREHOUSE_MANAGER` or `INVENTORY_MANAGER`.
- Dashboard, purchasing, reporting, and CSV/XLSX export routes remain hidden/denied for `SITE_SUPERVISOR` per Task 10F constraints and the existing permission model.
- Live browser QA was not re-run specifically for Task 10F (coverage is provided by React Testing Library integration tests across all affected pages and modals).
- Entry bundle remains `~532 kB` (`~156 kB` gzip) because `LoginPage` imports `zod` synchronously (advisory warning only; build succeeds).

---

## 45. Task 11A QA Report — Full Application End-to-End QA and Business Workflow Validation

**Status:** Complete  
**Scope Check:** End-to-end testing, defect fixing, and regression testing only. Zero new business modules added. In-memory demo architecture preserved (no SQL/PostgreSQL/Drizzle/MongoDB). RBAC permission matrix, BigInt fixed-point arithmetic, immutable ledger, and idempotency preserved.

### 45.1 Verification Evidence by Layer

#### A. Backend API Testing (Live Running Server at `http://127.0.0.1:4000`)

Executed live end-to-end script (`qa-e2e.mjs` in conversation scratch directory) against the running Fastify dev server — **12/12 checks PASS**:

| Check / Workflow                                       | Result | Verified Evidence                                                                                                                                                                                                                                                                                                                                                                                          |
| :----------------------------------------------------- | :----- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Startup, `/health/live`, `/api/v1/system/store-status` | PASS   | `storageMode: "in-memory"`, `persistent: false`, `demoDataLoaded: true`, exact seed counts (`6` categories, `10` materials, `4` suppliers, `2` warehouses, `3` sites, `10` balances, `10` movements)                                                                                                                                                                                                       |
| API restart volatility & clean reload                  | PASS   | After stopping and restarting API, runtime categories/materials/stock/POs/GRNs/users reset cleanly to exact baseline seed counts                                                                                                                                                                                                                                                                           |
| Unauthenticated `401` guard & demo admin login         | PASS   | `GET /api/v1/materials` → `401`; `POST /api/v1/auth/login` (`admin@sitestock.demo`) → `200` HttpOnly cookie                                                                                                                                                                                                                                                                                                |
| **A. Master Data**                                     | PASS   | Create/update/search/filter/deactivate material, duplicate category & material code → `409`, referenced category & warehouse delete → `409`, unused supplier/warehouse/site delete → `204`                                                                                                                                                                                                                 |
| **B. Purchasing & Goods Receiving**                    | PASS   | Multi-item `DRAFT` PO, draft update, `ORDER`, cancelable draft PO → `CANCELLED`, partial GRN (`PARTIALLY_RECEIVED`), post-receipt cancel blocked (`409`), final GRN (`RECEIVED`); `m1 = 103.0000`                                                                                                                                                                                                          |
| **C. Inventory Operations**                            | PASS   | Stock-In (`100.2500`), idempotent replay (`200`, `idempotentReplay: true`), Stock-Out (`90.0000`), insufficient stock (`409`), `+5.5000`/`-5.5000` adjustments (`avgCost = 400.5759`)                                                                                                                                                                                                                      |
| **D. Stock Transfers (all 4 directions)**              | PASS   | `WH->WH`, `WH->Site`, `Site->Site`, `Site->WH` — total tracked quantity preserved exactly at `90.0000`                                                                                                                                                                                                                                                                                                     |
| **E. Site Operations**                                 | PASS   | Consumption (`5.2500`), insufficient consumption (`409`), return (`3.0000`), wastage (`1.7500`) — `SiteA = 10.0000`, `Total = 83.0000`                                                                                                                                                                                                                                                                     |
| **F. Dashboard & All 7 Reports**                       | PASS   | Reconciled `totalActiveMaterials=11`, `stock-summary=103.0000`, `warehouse-stock=63.0000`, `site-stock=10.0000`, `consumption=5.2500`, `return=3.0000`, `wastage=1.7500`, deduplicated `4` transfers & `1` return, `fromDate > toDate` → `400`                                                                                                                                                             |
| **G. CSV & XLSX Exports (14 combinations)**            | PASS   | All 7 reports × CSV & XLSX returned `200`, parsed with real RFC 4180 CSV & `node:zlib` OOXML XLSX parsers; verified Unicode (`सीमेंट`), exact decimal (`103.0000`), formula neutralization (`'=SUM(A1)`), and empty export                                                                                                                                                                                   |
| **RBAC — All 5 Roles & Live Active-Session Updates**   | PASS   | `INVENTORY_MANAGER` (`200` dashboard, `403` users); `WAREHOUSE_MANAGER` (`200` warehouses, `403` sites/site filter/site export); `VIEWER` (`200` read, `403` write/sites/export); `SITE_SUPERVISOR` (`SiteA` only, `403` `SiteB`/WH/dashboard/export); live reassignment (`SiteA -> SiteB`) and demotion (`INVENTORY_MANAGER -> VIEWER`) enforced immediately on existing session cookies without re-login |

#### B. Live Browser Testing (`http://localhost:5173`, Chromium via browser subagent)

Host-verified origin: `http://localhost:5173` (`blocked_origins: none`; final screenshot withheld by host because the page was a login/auth view). Note: API ran with `LOGIN_RATE_LIMIT_MAX=50` solely during this multi-role browser pass so repeated logins across 7 accounts did not hit the per-IP limit.

| Check | Role / Viewport                                                 | Result                     | Summary                                                                                                                                                                                                                                                                                                                                                                                                                |
| :---- | :-------------------------------------------------------------- | :------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `ADMIN` (`1280×800`)                                            | PASS                       | Unauthenticated `/` redirected to `/login`; Dashboard metrics loaded real data (`10` materials, `4` suppliers, `2` warehouses, `2` active sites, `₹2,887,940.00`); visited all 15 routes; downloaded `stock-summary-2026-12-23.csv` (`1,448` bytes); `/admin/users` displayed `None assigned` (`sup0`), `SITE-SKY` (`sup1`), `SITE-SKY` & `SITE-MTR` (`sup2`); reload on `/sites` kept session active; sign out worked |
| 2     | `SITE_SUPERVISOR` — 0 sites (`sup0@qa.test`, `1280×800`)        | PASS                       | Exact 8 permitted links shown, 10 restricted links hidden; landed on `/sites` with `"No construction sites assigned"` empty state and zero `403`/`500` requests; direct `/reports` & `/admin/users` showed `"Access denied"`                                                                                                                                                                                           |
| 3     | `SITE_SUPERVISOR` — 1 site (`sup1@qa.test`, `1280×800`)         | PASS (fixed UX bug #1)     | `/sites` showed only `SITE-SKY`, no `"Stock Overview"` tab, no `"Add Site"`; `/inventory/consumption` preselected & disabled `SITE-SKY`; `/inventory/returns` showed warehouse-access info banner with no warehouse filter or `"Record Return"`; `/inventory/transfers` locked types to `SITE` with `< 2` sites warning; `/inventory/movements` scoped to `SITE-SKY` without warehouse filter                          |
| 4     | `SITE_SUPERVISOR` — 2 sites (`sup2@qa.test`, `1280×800`)        | PASS (fixed UX bug #1)     | Sidebar showed `"2 assigned construction sites"`; `/sites` showed both `SITE-SKY` & `SITE-MTR`; Record Consumption modal required explicit selection; New Transfer modal listed both sites with types locked to `SITE`                                                                                                                                                                                                 |
| 5     | `VIEWER`, `WAREHOUSE_MANAGER`, `INVENTORY_MANAGER` (`1280×800`) | PASS                       | `VIEWER` landed on `/warehouses` with no `"Add Warehouse"` and hid Sites/Consumption/Users; `WAREHOUSE_MANAGER` showed Warehouses/Transfers/Reports and hid Sites/Consumption/Users; `INVENTORY_MANAGER` showed Dashboard/Sites/Purchases/Reports and hid Users                                                                                                                                                        |
| 6     | `SITE_SUPERVISOR` (`sup1@qa.test`, `390×844` mobile)            | PASS (fixed visual bug #2) | Hamburger menu navigated to `/inventory/consumption`; zero horizontal overflow (`374.67px <= 390px`); Assigned Sites strip fit inside container; signed out cleanly                                                                                                                                                                                                                                                    |

- **Console errors:** `0`
- **Unexpected HTTP `>= 400` responses:** `0` (two initial `GET /api/v1/auth/me -> 401` responses are expected unauthenticated checks doubled in Vite dev by React 19 `<StrictMode>`).

#### C. Automated Tests & Static Checks (Final Run — `task-2313`)

| Check                  | Result | Details                                                                                                                |
| :--------------------- | :----- | :--------------------------------------------------------------------------------------------------------------------- |
| `npm audit`            | PASS   | **`0` vulnerabilities**                                                                                                |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                             |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                                       |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                                      |
| `npm run build`        | PASS   | `shared`, `api`, `web` exited `0` (`vite build` in `364ms`, `index` chunk `532.32 kB` / `155.87 kB` gzip)              |
| `npm run test`         | PASS   | **62/62 test files, 211/211 tests** (`shared`: 1/3, `api`: 23/101, `web`: **38/107** incl. new logout regression test) |

#### D. Manual Inspection

- Reviewed `AuthProvider.tsx`, `RouteGuards.tsx`, `assigned-site.tsx`, startup logs (explicit in-memory data-loss warning logged on boot), and `qa-e2e.mjs` decimal/CSV/XLSX output.

### 45.2 Bugs Found, Fixed & Regression Tests Added

1. **Cross-user post-logout redirect leakage (Functional/UX — Confirmed & Fixed):**
   - **Symptom:** Signing out from a page (e.g., `/admin/users` or `/inventory/movements`) caused `RequireAuth` to capture that route in `location.state.from` before `navigate('/login')` completed, sending the _next_ user who logged in on the same tab to the previous user's route (including `"Access denied"` pages).
   - **Fix:** Added `isManualLogout` flag to `AuthProvider.tsx` (set on manual `logout()`, cleared on next `login()`), and updated `RequireAuth` in `RouteGuards.tsx` to pass `state={isManualLogout ? null : { from: location }}`. Unauthenticated deep links and `401` session expirations continue preserving `from`.
   - **Regression Test:** Added `"does not leak the previous user route after manual logout when a different role logs in"` in `apps/web/src/features/auth/auth.test.tsx`.
2. **Mobile `AssignedSitesStrip` pill text wrapping (Visual — Confirmed & Fixed):**
   - **Symptom:** At `390×844`, the dark site pill (`SITE-SKY — Skyline Residency Tower A`) wrapped tightly inside `rounded-full py-0.5`.
   - **Fix:** Changed pill styling in `apps/web/src/features/sites/assigned-site.tsx` to `inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-lg px-2.5 py-1 leading-snug` with `whitespace-nowrap` on the site code.

### 45.3 Workflows Not Directly Verified / Observations

- **UI form submission mutations in live browser:** Full CRUD/PO/GRN/transfer/consumption/return/wastage mutations were executed live against the **running API** and tested via **RTL component tests**, rather than re-submitting every single create/edit modal interactively in the browser during Task 11A.
- **Desktop Excel/LibreOffice launch & cross-browser matrix:** CSV/XLSX downloads were parsed programmatically with real RFC 4180 and `node:zlib` OOXML parsers; opening files in Microsoft Excel/LibreOffice desktop and testing Firefox/Safari were not performed.
- **Post-fix live browser re-check:** The two Task 11A fixes (`isManualLogout` redirect reset and mobile `AssignedSitesStrip` badge styling) were verified by automated regression tests, typecheck, lint, format, and production build rather than a second live browser pass.
- **Dev-mode StrictMode note:** Initial unauthenticated load fires `GET /api/v1/auth/me` twice in Vite dev due to React 19 `<StrictMode>` double-invoking effects (not present in production builds).
- **Browser DPI observation:** The browser subagent reported the sidebar collapsed and `374.67px` CSS width at `390×844` (Windows display scaling / scrollbar width), and horizontal scrolling on `/reports` tablist (`overflow-x-auto` by design).

### 45.4 Final Application Readiness Assessment

- **NOT production-ready (by design):** This application is a **demonstration-only in-memory system**. All business records, users, sessions, site assignments, and login rate-limit counters live inside a single Node.js process and are **lost on restart** and **not shared across multiple instances**.
- **Demo readiness: Strong.** Core construction inventory workflows (Master Data, Purchasing/GRN, Stock Operations, 4-direction Transfers, Site Consumption/Returns/Wastage, Dashboard, 7 deduplicated Reports, 14 formula-safe CSV/XLSX exports), 5-role RBAC, Argon2id/HttpOnly cookie auth, login rate limiting, strict CORS, and per-user site-level enforcement are implemented, reconciled with exact `BigInt` decimal arithmetic, and verified across automated tests, live API E2E QA, and live Chromium browser QA.

---

## 46. Task 11B Development Report — Client Demonstration Preparation and Demo Data Review

**Status:** Complete  
**Scope Check:** Enhanced sample demo data and development-only role accounts, verified the repeatable 13-step demonstration sequence, and created `DEMO_GUIDE.md`. Preserved existing in-memory architecture, RBAC permission matrix, inventory transaction logic, BigInt arithmetic, and zero-database constraint.

### 46.1 Demo Data Review & Enhancements (`apps/api/src/store/seed-demo.ts`)

Reviewed existing seed data (6 categories, 10 materials spanning all 9 units with zero density-based weight/volume conversions, 4 fictional `.example.com` suppliers, 2 warehouses, 3 sites including 1 `ON_HOLD`, 10 balances/movements). Identified three demo gaps: no bricks or pipes, no low-stock alerts, and no zero-stock example.

Added strictly fictional sample records:

- **1 new category:** `Plumbing & Pipes` (total: **`7` categories**).
- **3 new materials** (total: **`13` materials** across all 9 units):
  - `MAT-MSN-002` — `Red Clay Bricks (First Class)` (`Bricks & Blocks`, `piece`, reorder `2000.0000`, opening `1200.0000` @ `8.5000` at `WH-CTR` → **low-stock alert**)
  - `MAT-PLM-001` — `UPVC SWR Pipe 110mm (3m Length)` (`Plumbing & Pipes`, `piece`, reorder `80.0000`, opening `45.0000` @ `420.0000` at `SITE-MTR` → **low-stock alert**)
  - `MAT-PLM-002` — `CPVC Hot Water Pipe 25mm (3m Length)` (`Plumbing & Pipes`, `piece`, reorder `100.0000`, **zero opening stock** → zero-stock + low-stock example ready for PO/GRN demo)
- **Totals on clean startup:** `7` categories, `13` materials, `4` suppliers, `2` warehouses, `3` sites (`2` `ACTIVE`, `1` `ON_HOLD`), `12` balances, `12` matching `OPENING` movements, **`3` low-stock alerts**, exact opening valuation **`₹2,911,115.00`** (`valuationComplete: true`).

### 46.2 Development-Only Demo User Accounts (`auth.service.ts`, `app.ts`)

Added `ensureDemoRoleUsers(store, env)` — runs idempotently **only** when `LOAD_DEMO_DATA=true` and `NODE_ENV === 'development'` (never runs in `production`, never logs passwords):

| Role                | Email                       | Site Scope                           |
| :------------------ | :-------------------------- | :----------------------------------- |
| `ADMIN`             | `admin@sitestock.demo`      | All warehouses & sites (via env var) |
| `INVENTORY_MANAGER` | `inventory@sitestock.demo`  | All warehouses & sites               |
| `WAREHOUSE_MANAGER` | `warehouse@sitestock.demo`  | Warehouses only                      |
| `SITE_SUPERVISOR`   | `supervisor@sitestock.demo` | `SITE-SKY` & `SITE-MTR` (`ACTIVE`)   |
| `VIEWER`            | `viewer@sitestock.demo`     | Warehouses only (read-only)          |

_(Demo passwords are documented strictly in `DEMO_GUIDE.md` — never logged or seeded in production.)_

### 46.3 Demo Workflow Verification (13-Step Sequence)

Executed `verify-demo-guide.ts` against a fresh `NODE_ENV=development` `buildApp()` instance — confirmed exact expected outputs:

- Initial Dashboard: `INITIAL_VALUE: 2911115.00`, `INITIAL_MATERIALS: 13`, `INITIAL_BALANCES: 12`, `LOW_STOCK_COUNT: 3` (`MAT-MSN-002,MAT-PLM-001,MAT-PLM-002`).
- All 5 demo role accounts logged in cleanly (`200`).
- `PO-000001` (`100` bags @ `400.0000`, subtotal `40000.00`) → `ORDER` → partial `GRN` (`40` bags) → `PARTIALLY_RECEIVED`, `WH-CTR` **`890.0000`**, weighted-avg cost **`385.6742`**.
- Transfer (`50` bags `WH-CTR → SITE-SKY`) → Consumption (`12.5`) → Return (`5`) → Wastage (`2.5`) → final `MAT-CEM-001` company total **`875.0000`**.
- Zero-stock lookup (`includeZeroStock=true&q=MAT-PLM-002`) → **`0.0000`**.
- CSV & XLSX export → **`200`** / **`200`**.
- `SITE_SUPERVISOR` → sees `SITE-SKY,SITE-MTR`, `dashboard/summary` → **`403`**.
- `VIEWER` → `warehouses` → **`200`**, `POST /api/v1/categories` → **`403`**.

### 46.4 Documentation Created

- **`DEMO_GUIDE.md`:** Covers project purpose, Windows PowerShell startup instructions, all 5 demo login accounts & role scopes, sample data overview, step-by-step 13-step demonstration workflow with verified expected numbers, reset procedure via API restart, known limitations, and troubleshooting table.

### 46.5 Files Created or Modified

- **Created:** `DEMO_GUIDE.md`
- **Modified:**
  - `apps/api/src/store/seed-demo.ts`
  - `apps/api/src/modules/auth/auth.service.ts`
  - `apps/api/src/app.ts`
  - `apps/api/src/store/in-memory-store.test.ts`
  - `apps/api/src/app.test.ts`
  - `apps/api/src/modules/dashboard/dashboard.test.ts`
  - `apps/api/src/modules/inventory/inventory.test.ts`
  - `apps/api/src/modules/materials/materials.test.ts`
  - `apps/api/src/modules/auth/auth.test.ts`
  - `PROJECT_STATUS.md`

### 46.6 Verification Results

| Check                  | Result | Details                                                                                                                                |
| :--------------------- | :----- | :------------------------------------------------------------------------------------------------------------------------------------- |
| `npm audit`            | PASS   | **`0` vulnerabilities** (`task-2382`)                                                                                                  |
| `npm run format:check` | PASS   | All matched files use Prettier code style! (re-verified after `PROJECT_STATUS.md` edit)                                                |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings, `task-2382`)                                                                          |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0` (`task-2382`)                                                                                        |
| `npm run build`        | PASS   | `shared`, `api`, `web` exited `0` (`vite build` in `338ms`, `task-2382`)                                                               |
| `npm run test`         | PASS   | **62/62 test files, 212/212 tests** (`shared`: 1/3 in `task-2382`; `api`: **23/102** in `task-2389`; `web`: **38/107** in `task-2389`) |

_(Note: During `task-2382`, `inventory.test.ts` and `materials.test.ts` flagged the expected seed count increases — `WH-CTR` balances `4 → 5` and materials pagination `10/3 → 13/4`; both assertions were updated and re-verified cleanly in `task-2389`.)_

### 46.7 Known Limitations

- All data, users, sessions, site assignments, and rate-limit counters reside in volatile Node.js server memory (lost on API restart; single-instance only).
- This remains a **demonstration-only** system — not production-ready.
- `SITE_SUPERVISOR` cannot initiate warehouse-destination returns from the UI because `ROLE_PERMISSIONS.SITE_SUPERVISOR` excludes `WAREHOUSES_READ`.
- Default `LOGIN_RATE_LIMIT_MAX=10` per `15` minutes may be reached when switching between all 5 roles repeatedly; `DEMO_GUIDE.md` documents raising it locally for demos (`$env:LOGIN_RATE_LIMIT_MAX="50"`).

---

## 47. Task 11C Audit Report — Final Code-Level Security and Inventory Integrity Audit

**Status:** Complete  
**Scope Check:** Read-only source-code audit across inventory integrity, authentication/session security, RBAC/site-level authorization, exports/validation, and demo configuration. Zero new modules, zero database packages, zero UI redesigns.

### 47.1 Files & Modules Inspected

- **Inventory Transaction Engine & Arithmetic:** `apps/api/src/store/in-memory-stock.ts`, `apps/api/src/lib/keyed-mutex.ts`, `apps/api/src/lib/quantity.ts`, `apps/api/src/lib/money.ts`, `apps/api/src/modules/inventory/inventory.service.ts`, `apps/api/src/modules/inventory/transfers.service.ts`, `apps/api/src/modules/purchase-orders/purchase-orders.service.ts`, `apps/api/src/modules/goods-receipts/goods-receipts.service.ts`, plus full backend source scan for floating-point helpers (`parseFloat`, `Math.round`, `Math.floor`, `Math.ceil`, `toFixed`).
- **Authentication, Sessions, CORS, Logging & Errors:** `apps/api/src/lib/password.ts`, `apps/api/src/store/in-memory-sessions.ts`, `apps/api/src/lib/logger.ts`, `apps/api/src/plugins/error-handler.ts`, `apps/api/src/modules/auth/auth.routes.ts`, `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/modules/users/users.routes.ts`, `apps/api/src/modules/users/users.service.ts`, `apps/api/src/config/env.ts`, `apps/api/src/app.ts`.
- **RBAC & Site-Level Authorization:** All route handlers across all `apps/api/src/modules/**/*.routes.ts` files (`auth`, `categories`, `consumptions`, `dashboard`, `goods-receipts`, `inventory`, `materials`, `purchase-orders`, `reports`, `returns`, `sites`, `suppliers`, `system`, `users`, `warehouses`, `wastages`), `apps/api/src/modules/auth/auth.middleware.ts`, and `apps/api/src/modules/reports/reports.service.ts` (`purchases-goods-receipts`, `stock-movements` incl. `TRANSFER`/`RETURN` entries).
- **Exports & Input Validation:** `apps/api/src/modules/reports/reports-export.service.ts` (`neutralizeFormula`, `escapeCsvCell`, `buildCsvBuffer`, `buildXlsxBuffer`, `collectAllPages`), `apps/api/src/modules/reports/reports.routes.ts`.
- **Demo Configuration & Password Safety:** Full scan across non-test `apps/api/src/` for `DEMO_*PASSWORD`, hardcoded demo passwords, and `console.log`.

### 47.2 Audit Findings — Confirmed Issues, Fixes & Regression Tests

- **Confirmed Defects Found:** **`0`** (no code changes required).
- **Fixes Applied:** None (no defects confirmed; working code preserved unchanged per task constraints).
- **Regression Tests Added:** None needed for Task 11C (existing 212-test suite already covers atomicity, idempotency, concurrency/locks, BigInt math, Auth/RBAC, site isolation, rate limiting, CORS, CSV/XLSX parsing, formula injection, and demo seeding).

### 47.3 Areas Audited with No Issues Found

1. **Inventory Transaction Integrity:**
   - Global lock hierarchy (`idempotencyLocks -> purchaseOrderLocks -> deterministically sorted balanceLocks`) prevents deadlocks, lost updates, and negative stock.
   - Every transaction (`STOCK_IN`, `STOCK_OUT`, `ADJUSTMENT`, `TRANSFER`, `GRN`, `CONSUMPTION`, `RETURN`, `WASTAGE`) validates all invariants before executing a **single synchronous commit block with zero `await`s**; sequence numbers increment only after validation succeeds.
   - `structuredClone()` isolates internal store state on reads and writes.
   - SHA-256 canonical payload hashing prevents cross-operation or mismatched-payload idempotency reuse (`409 IDEMPOTENCY_KEY_CONFLICT`) while allowing identical retries (`idempotentReplay: true`) even if a material is later deactivated.
   - Pure `BigInt` fixed-point math (quantity scale-4, money scale-2) across all backend workflows; the sole `Math.ceil` in `apps/api/src/` is `totalPages` in `pagination.ts`.
2. **Authentication & Session Security:**
   - Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`) + cached dummy verify on unknown emails.
   - 32-byte `randomBytes` opaque tokens stored solely as SHA-256 hashes; raw tokens never retained in memory.
   - `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production/`COOKIE_SECURE=true`, explicit TTL expiry checked server-side.
   - `createRequireAuth()` re-reads the user record on every request (inactive users immediately blocked; password change & deactivation call `deleteByUserId()`).
   - `buildLoggerOptions()` redacts `authorization`, `cookie`, `set-cookie`, `password`, `passwordHash`, `token`, `rawToken`, and `sessionToken`.
   - `error-handler.ts` never leaks stack traces or internal secrets on `500 INTERNAL_SERVER_ERROR`.
   - `parseAllowedOrigins()` rejects `*` wildcards at startup.
   - `ensureDemoAdminUser()` never runs when `NODE_ENV === 'production'`; `ensureDemoRoleUsers()` runs strictly when `LOAD_DEMO_DATA=true && NODE_ENV === 'development'`.
3. **RBAC & Site-Level Authorization:**
   - Every protected route across all 15 route modules uses `onRequest` auth/permission hooks (verified via full scan). Only intentionally public routes (`/health/live`, `/api/v1/system/store-status`, `/api/v1/auth/login`, `/api/v1/auth/logout`) lack `onRequest`.
   - `VIEWER` cannot perform any mutation.
   - `SITE_SUPERVISOR` is strictly filtered to `allowedSiteIds` across sites, balances, movements, transfers (`SITE -> SITE` only), consumptions, returns, wastages, POs, GRNs, and reports (incl. `purchases-goods-receipts` and `stock-movements` standalone, `TRANSFER`, and `RETURN` entries).
   - Dashboard, `stock-summary`, `warehouse-stock`, and all `/export` routes remain `403` for `SITE_SUPERVISOR`.
   - Active session changes to roles and `assignedSiteIds` apply immediately on the next request.
4. **Exports & Input Validation:**
   - CWE-1236 formula-injection neutralization (`/^[\t\r ]*[=+\-@\t\r]/` → `'` prefix) applied to both CSV and XLSX.
   - RFC 4180 quoting (`/[",\r\n]/`) + UTF-8 BOM for CSV; explicit `type: String` cells in XLSX preserving exact decimals.
   - `collectAllPages()` iterates `1..totalPages` (`limit: 100`) so exports never truncate at the visible UI page.
   - `X-Content-Type-Options: nosniff` and `Cache-Control: no-store` set on all export responses.
5. **Demo Configuration & Startup:**
   - Zero `console.log` statements or password logging anywhere in non-test `apps/api/src/`.
   - Demo seed data (`7` categories, `13` materials across all `9` units, `4` suppliers, `2` warehouses, `3` sites, `12` balances/movements, `3` low-stock alerts, `1` zero-stock material) is internally consistent and documented accurately in `DEMO_GUIDE.md`.

### 47.4 Verification Results (`task-2448`)

| Check                  | Result | Details                                                                                                   |
| :--------------------- | :----- | :-------------------------------------------------------------------------------------------------------- |
| `npm audit`            | PASS   | **`0` vulnerabilities**                                                                                   |
| `npm run format:check` | PASS   | All matched files use Prettier code style!                                                                |
| `npm run lint`         | PASS   | `eslint .` exited `0` (`0` errors, `0` warnings)                                                          |
| `npm run typecheck`    | PASS   | `shared`, `api`, `web` exited `0`                                                                         |
| `npm run build`        | PASS   | `shared`, `api`, `web` exited `0` (`vite build` in `371ms`, `index` chunk `532.32 kB` / `155.87 kB` gzip) |
| `npm run test`         | PASS   | **62/62 test files, 212/212 tests** (`shared`: 1/3, `api`: **23/102**, `web`: **38/107**)                 |

### 47.5 Remaining Limitations & Controlled-Demo Suitability

- **Volatile in-memory storage (by design):** All data, users, sessions, site assignments, and login rate-limit counters reside inside a single Node.js process and reset on restart.
- **Not production-ready:** Missing persistent database, distributed rate limiting/sessions, CSRF double-submit token (mitigated via `SameSite=Lax` + explicit CORS origin checks), MFA, password reset, and OAuth.
- **Design note on `POST /api/v1/inventory/returns`:** Backend enforces `sourceSiteId` in `assignedSiteIds` for `SITE_SUPERVISOR` (consistent with Task 10E); frontend intentionally withholds return initiation for `SITE_SUPERVISOR` because they lack `WAREHOUSES_READ` (Task 10F).
- **Suitability assessment:** **YES — suitable for a controlled client demonstration** on a local or isolated demo environment using the fictional sample data and instructions in `DEMO_GUIDE.md`. Not intended for production deployment.
