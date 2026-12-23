# SiteStock — Construction Material Inventory Management

A clean, role-based Construction Material Inventory Management System built as a TypeScript monorepo (`React 19 + Vite + Tailwind CSS v4`, `Fastify 5 + Zod`, `npm workspaces`).

> **Demo Mode (In-Memory Storage):** This project currently uses a centralized **backend in-memory data store** for demonstration purposes (no database required). Sample data resets whenever the API server restarts.

---

## Quick Start (After Cloning)

### Prerequisites

- **Node.js** `>= 24.0.0`
- **npm** `>= 11.0.0`

### 1. Install dependencies

```bash
npm install
```

### 2. Optional environment config

No `.env` file is required to run locally — defaults work out of the box.  
To customize ports, CORS origins, or demo admin credentials:

```powershell
Copy-Item .env.example .env
```

### 3. Run backend & frontend (two terminals)

**Terminal 1 — API (`http://localhost:4000`)**

```bash
npm run dev:api
```

**Terminal 2 — Web App (`http://localhost:5173`)**

```bash
npm run dev:web
```

Open **http://localhost:5173** in your browser. Vite proxies `/api/v1` requests to `http://localhost:4000`.

---

## Demo Login Accounts

Automatically seeded in development mode (`NODE_ENV=development` and `LOAD_DEMO_DATA=true`):

| Role                                        | Email                       | Password         |
| :------------------------------------------ | :-------------------------- | :--------------- |
| **Admin** (`ADMIN`)                         | `admin@sitestock.demo`      | `Admin@12345`    |
| **Inventory Manager** (`INVENTORY_MANAGER`) | `inventory@sitestock.demo`  | `DemoInv@12345`  |
| **Warehouse Manager** (`WAREHOUSE_MANAGER`) | `warehouse@sitestock.demo`  | `DemoWh@12345`   |
| **Site Supervisor** (`SITE_SUPERVISOR`)     | `supervisor@sitestock.demo` | `DemoSite@12345` |
| **Viewer** (`VIEWER`)                       | `viewer@sitestock.demo`     | `DemoView@12345` |

See [`DEMO_GUIDE.md`](./DEMO_GUIDE.md) for the full 13-step walkthrough and troubleshooting.

---

## Workspace Structure

```text
apps/
  api/          Fastify 5 REST API, Argon2id auth, RBAC, BigInt stock ledger, CSV/XLSX exports
  web/          React 19 + Vite + Tailwind CSS v4 frontend (warm architectural theme)
packages/
  shared/       Shared Zod schemas, enums, units, and permission definitions
```

---

## Useful Commands

| Command                | Purpose                                             |
| :--------------------- | :-------------------------------------------------- |
| `npm run dev:api`      | Build shared package & start API dev server         |
| `npm run dev:web`      | Build shared package & start Vite dev server        |
| `npm run build`        | Build `shared`, `api`, and `web`                    |
| `npm run typecheck`    | Run TypeScript checks across all workspaces         |
| `npm run lint`         | Run ESLint across the monorepo                      |
| `npm run format:check` | Check Prettier formatting                           |
| `npm run test`         | Run Vitest suites across `shared`, `api`, and `web` |

---

## Current Status & Documentation

- [`DEMO_GUIDE.md`](./DEMO_GUIDE.md) — Startup, demo accounts, 13-step client demo script, reset instructions
- [`PROJECT_STATUS.md`](./PROJECT_STATUS.md) — Complete task-by-task architecture, audit, and verification history

_(Note: This is a demonstration-only in-memory system. Do not enter real customer credentials or production data.)_
