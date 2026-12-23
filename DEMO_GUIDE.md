# SiteStock — Client Demonstration Guide

> **Sample Demo Application Only.** All records, names, emails, GST numbers, and costs in this repository are **fictional sample data** for demonstration purposes. Data is stored strictly in **backend server memory** and is **lost whenever the API server restarts**. Do **not** enter real customer credentials or production data.

---

## 1. Project Purpose

**SiteStock** is a Construction Material Inventory Management System built to demonstrate end-to-end material tracking across multiple warehouses and construction sites:

- **Master Data:** Material categories, materials (9 construction measurement units with no unsafe density-based weight/volume conversions), suppliers, warehouses, and construction sites.
- **Procurement:** Draft, Ordered, Partially Received, Received, and Cancelled Purchase Orders (POs) and Goods Receiving Notes (GRNs).
- **Inventory Control:** Exact `BigInt` fixed-point decimal quantities (scale-4) and currency values (scale-2), atomic Stock-In / Stock-Out / Adjustments, all 4 transfer directions (`WH↔WH`, `WH↔Site`, `Site↔Site`), idempotency keys, and an immutable movement ledger.
- **Site Operations:** Construction site material consumption, unused material returns to warehouses, and damaged/spoiled/lost wastage recording.
- **Dashboard & Reports:** Live KPI summary, low-stock alerts, unit-separated totals, 7 deduplicated inventory reports, and formula-safe **CSV** and **Excel (`.xlsx`)** exports.
- **Security & Access Control:** Argon2id password hashing, HttpOnly cookie sessions, login rate limiting, explicit CORS allow-list, 5-role RBAC, and strict per-user site assignments for `SITE_SUPERVISOR`.

---

## 2. Demo Startup Instructions (Windows PowerShell)

### Prerequisites

- Node.js `>= 24.0.0` (verified on `v24.21.0`)
- npm `>= 11.0.0` (verified on `11.19.0`)
- No database, Docker, or PostgreSQL installation is required.

### First-Time Setup

```powershell
cd C:\projects\Inventory-management
npm install
```

### Start the Demo (Two Terminals)

**Terminal 1 — Backend API (`http://localhost:4000`)**

```powershell
cd C:\projects\Inventory-management
npm run dev:api
```

Wait for:

```text
INFO: Server listening at http://127.0.0.1:4000
WARN: Running with demo IN-MEMORY storage. Data is shared across users in this process and LOST on restart.
```

> **Tip for multi-role live demos:** Default login rate limiting allows `10` login attempts per `15` minutes per IP. If you expect to switch roles repeatedly during a presentation, start the API with a higher demo-only limit:
>
> ```powershell
> $env:LOGIN_RATE_LIMIT_MAX="50"; npm run dev:api
> ```

**Terminal 2 — Frontend Web App (`http://localhost:5173`)**

```powershell
cd C:\projects\Inventory-management
npm run dev:web
```

Open **http://localhost:5173** in your browser. Vite automatically proxies `/api/v1` requests to `http://localhost:4000`.

### Optional Health Check

- API Liveness: `http://localhost:4000/health/live`
- Demo Store Status: `http://localhost:4000/api/v1/system/store-status`
- OpenAPI Docs (dev only): `http://localhost:4000/api/v1/docs`

---

## 3. Demo Login Accounts & Role Permissions

When `LOAD_DEMO_DATA=true` and `NODE_ENV=development` (the default local setup), **5 sample accounts** are automatically seeded in memory on startup. **None of these accounts are seeded when `NODE_ENV=production`.** Passwords are hashed with Argon2id and are never logged.

| Role                                        | Email                       | Password         | Site Scope                               | What You Can Demonstrate                                                                                                                                                      |
| :------------------------------------------ | :-------------------------- | :--------------- | :--------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Administrator** (`ADMIN`)                 | `admin@sitestock.demo`      | `Admin@12345`    | All warehouses & sites                   | Full system access, user management (`/admin/users`), site assignment UI, all inventory/PO/GRN/report/export actions                                                          |
| **Inventory Manager** (`INVENTORY_MANAGER`) | `inventory@sitestock.demo`  | `DemoInv@12345`  | All warehouses & sites                   | All inventory, master data, PO/GRN, dashboard, reports & exports; **no** `/admin/users` access                                                                                |
| **Warehouse Manager** (`WAREHOUSE_MANAGER`) | `warehouse@sitestock.demo`  | `DemoWh@12345`   | Warehouses only                          | Warehouses, warehouse stock ops/transfers, GRNs for warehouses, warehouse reports/exports; **blocked** from sites                                                             |
| **Site Supervisor** (`SITE_SUPERVISOR`)     | `supervisor@sitestock.demo` | `DemoSite@12345` | `SITE-SKY` & `SITE-MTR` (2 active sites) | Assigned sites view, consumption, wastage, return history, `SITE→SITE` transfers, site movement ledger; **blocked** from dashboard, warehouses, purchasing, reports & exports |
| **Viewer** (`VIEWER`)                       | `viewer@sitestock.demo`     | `DemoView@12345` | Warehouses only (read-only)              | Read-only catalog, warehouses, dashboard & reports; **no** create/edit/delete, **no** sites, **no** exports                                                                   |

_(You can override the default admin email/password via `DEMO_ADMIN_EMAIL` and `DEMO_ADMIN_PASSWORD` in a local `.env` file copied from `.env.example`.)_

---

## 4. Sample Data Overview (Fictional Records)

On startup (`LOAD_DEMO_DATA=true`), the API loads the following consistent dataset once:

- **7 Categories:** Cement & Binders, Steel & Reinforcement, Aggregates & Sand, Bricks & Blocks, Paints & Chemicals, Flooring & Waterproofing, **Plumbing & Pipes**
- **13 Materials across all 9 construction units** (`bag`, `metric_tonne`, `kg`, `cft`, `m3`, `piece`, `litre`, `sq_ft`, `sq_m`):
  - **Normal stock examples:** OPC 53 Cement (`850 bag`), PPC Cement (`420 bag`), TMT Rebar 12mm (`24.5 metric_tonne`), Binding Wire (`650 kg`), M-Sand (`2,400 cft`), Crushed Aggregate 20mm (`145.75 m³`), AAC Blocks (`3,200 pcs`), Exterior Primer (`180 L`), Vitrified Tiles (`4,500 sq ft`), SBS Membrane (`480.25 sq m`)
  - **Low-stock alert examples (2):**
    - `MAT-MSN-002` — Red Clay Bricks: **`1,200 / 2,000 pcs`** at `WH-CTR`
    - `MAT-PLM-001` — UPVC SWR Pipe 110mm: **`45 / 80 pcs`** at `SITE-MTR`
  - **Zero-stock example (1):**
    - `MAT-PLM-002` — CPVC Hot Water Pipe 25mm (`0 / 100 pcs`; no opening balance row — also triggers a low-stock alert, appears when toggling **"Include zero-stock materials"** in Reports → Stock Summary, and is ready to receive via PO/GRN)
- **4 Suppliers:** `SUP-001` Apex Cement Distributors, `SUP-002` Bharat Steel Corporation, `SUP-003` Deccan Aggregates & Sand, `SUP-004` Prism Building Supplies (all using `.example.com` emails)
- **2 Warehouses:** `WH-CTR` Central Main Yard (Pune), `WH-NTH` North Corridor Depot (Nashik)
- **3 Construction Sites:** `SITE-SKY` Skyline Residency Tower A (`ACTIVE`), `SITE-MTR` Metro Link Package 4 (`ACTIVE`), `SITE-RIV` Riverside Commercial Hub (`ON_HOLD`)
- **12 Opening Stock Balances & 12 Matching `OPENING` Movements** — exact sum of opening movements equals every balance (`INR` sample costs, complete valuation = **`₹2,911,115.00`**)

---

## 5. Repeatable Step-by-Step Demonstration Workflow

Start from a freshly booted API so starting numbers match the table below.

|  Step  | Action                                                                                                                                                                                                                           | Key Expected Result                                                                                                                                                                                                                                                                                                                                                                 |
| :----: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1**  | Open `http://localhost:5173` and sign in as **Admin** (`admin@sitestock.demo` / `Admin@12345`).                                                                                                                                  | Dashboard loads: `13` active materials, `4` suppliers, `2` warehouses, `2` active sites, `12` tracked balances, `9` distinct unit totals (never mixed), **`3` low-stock alerts** (`MAT-MSN-002`, `MAT-PLM-001`, `MAT-PLM-002`), total valuation **`₹2,911,115.00`**.                                                                                                                |
| **2**  | Visit **Materials**, **Categories**, **Suppliers**, **Warehouses**, and **Construction Sites**.                                                                                                                                  | Show `MAT-PLM-002` (zero stock), `SITE-RIV` (`ON_HOLD`), and explain that every material uses one explicit measurement unit (no density-based weight/volume guesses).                                                                                                                                                                                                               |
| **3**  | Open **Purchase Orders** → **New Purchase Order**: Supplier `SUP-001`, Destination `Warehouse → WH-CTR`, Material `MAT-CEM-001` (OPC 53 Cement), Qty `100`, Unit Cost `400.0000`. Save as Draft, then click **Mark as Ordered**. | `PO-000001` created (`subtotal: INR 40,000.00`) → status `DRAFT` → **`ORDERED`**. Stock has **not** changed yet (`WH-CTR` OPC 53 remains `850 bag`).                                                                                                                                                                                                                                |
| **4**  | Open **PO-000001** → **Receive Goods (GRN)**: receive `40` bags.                                                                                                                                                                 | `GRN-000001` created; PO status becomes **`PARTIALLY_RECEIVED`** (`ordered: 100`, `received: 40`, `remaining: 60`). Cancellation is now blocked (`409`).                                                                                                                                                                                                                            |
| **5**  | Open **Warehouses** → **Stock Overview** (or **Reports → Warehouse Stock**).                                                                                                                                                     | `WH-CTR` OPC 53 Cement increased from **`850 bag` → `890 bag`** (`avgUnitCost` updated by exact weighted-average BigInt math: `(850×385 + 40×400) / 890 = 385.6742`).                                                                                                                                                                                                               |
| **6**  | Open **Stock Transfers** → **New Transfer**: `MAT-CEM-001`, Qty `50`, Source `WH-CTR`, Destination `SITE-SKY`, Reason `"Foundation pour"`.                                                                                       | `TRF-000001` created (`COMPLETED`). `WH-CTR` drops **`890 → 840 bag`**; `SITE-SKY` gains **`50 bag`**. Total OPC 53 across company remains **`890 bag`**.                                                                                                                                                                                                                           |
| **7**  | Open **Material Consumption** → **Record Consumption**: Site `SITE-SKY`, Material `MAT-CEM-001`, Qty `12.5`.                                                                                                                     | `CON-000001` created. `SITE-SKY` OPC 53 drops **`50 → 37.5 bag`**. Total OPC 53 drops **`890 → 877.5 bag`**.                                                                                                                                                                                                                                                                        |
| **8**  | Record a **Material Return** (`SITE-SKY → WH-CTR`, `5` bags `UNUSED_MATERIAL`) and **Material Wastage** (`SITE-SKY`, `2.5` bags `DAMAGED`).                                                                                      | `RET-000001`: `SITE-SKY` **`37.5 → 32.5 bag`**, `WH-CTR` **`840 → 845 bag`** (total unchanged). `WAS-000001`: `SITE-SKY` **`32.5 → 30 bag`** (total **`875 bag`**).                                                                                                                                                                                                                 |
| **9**  | Open **Movement Ledger** (`/inventory/movements`).                                                                                                                                                                               | Shows immutable, append-only rows for `OPENING`, `GRN_IN`, `TRANSFER_OUT`/`TRANSFER_IN`, `STOCK_OUT` (consumption), `RETURN_OUT`/`RETURN_IN`, and `WASTAGE` (`STOCK_OUT`). No edit or delete actions exist.                                                                                                                                                                         |
| **10** | Review **Dashboard** and **Reports** (`/reports`).                                                                                                                                                                               | Check **Stock Summary** (toggle **"Include zero-stock materials"** to reveal `MAT-PLM-002`), **Consumption**, **Returns & Wastage**, **Purchases & GRNs**, and **Stock Movements** (verify `TRF-000001` and `RET-000001` each appear **once**, not doubled).                                                                                                                        |
| **11** | On **Reports → Stock Summary** (and **Stock Movements**), click **Download CSV** and **Download Excel**.                                                                                                                         | Browser downloads `stock-summary-YYYY-MM-DD.csv` and `.xlsx` with exact decimals, metadata header, Unicode `₹` / `m³`, and formula-injection protection.                                                                                                                                                                                                                            |
| **12** | **Sign out** and sign in as **Site Supervisor** (`supervisor@sitestock.demo` / `DemoSite@12345`).                                                                                                                                | Lands cleanly on `/sites` (does **not** leak Admin's prior route). Sidebar hides Dashboard, Warehouses, Suppliers, Purchasing, Reports, and Users. Shows only `SITE-SKY` & `SITE-MTR` (not `SITE-RIV`). Consumption requires explicit site choice. Returns show warehouse-access info banner. Transfers are locked to `SITE → SITE`. Direct URL `/reports` shows **Access denied**. |
| **13** | **Sign out** and sign in as **Viewer** (`viewer@sitestock.demo` / `DemoView@12345`).                                                                                                                                             | Lands on `/warehouses` with **no** Add/Edit/Delete buttons, **no** Sites/Consumption/Users links, and **no** CSV/Excel export actions (read-only warehouse view).                                                                                                                                                                                                                   |

_(Optional bonus step: sign back in as **Admin** → `/admin/users`, edit `supervisor@sitestock.demo` to remove `SITE-MTR`, and show that active supervisor sessions update immediately without requiring re-login.)_

---

## 6. How to Reset the Demo

Because all state lives in server memory:

1. In **Terminal 1** (running `npm run dev:api`), press **`Ctrl + C`**.
2. Restart the API:
   ```powershell
   npm run dev:api
   ```
3. Refresh your browser (`Ctrl + R`) and sign back in.

All transactions, custom master data, users, sessions, and login rate-limit counters are wiped, and the original `7` categories / `13` materials / `12` balances / `5` demo accounts reload automatically.

---

## 7. Known Limitations

- **Volatile in-memory storage (demo only):** Restarting the API erases all data and active sessions. Not suitable for production persistence or multi-instance horizontal scaling.
- **No external database:** PostgreSQL/SQL/Drizzle is intentionally excluded for this demo.
- **Site Supervisor return initiation:** `SITE_SUPERVISOR` can view return history for assigned sites, but initiating a warehouse-destination return requires `WAREHOUSES_READ` (performed by `WAREHOUSE_MANAGER`, `INVENTORY_MANAGER`, or `ADMIN`).
- **Site Supervisor dashboard/reports/exports:** Intentionally restricted per the current RBAC permission matrix.
- **Security scope:** Single-process in-memory login rate limiting; no MFA, password reset email flow, OAuth, or CSRF double-submit token beyond `SameSite=Lax` HttpOnly cookies + explicit CORS origins.
- **Exports:** Generated synchronously in memory (ideal for demo datasets).

---

## 8. Troubleshooting

| Symptom                                          | Cause                                                                         | Fix                                                                                                            |
| :----------------------------------------------- | :---------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| **"Unable to reach the inventory API server"**   | API terminal is not running or crashed                                        | Check Terminal 1 (`npm run dev:api`) and verify `http://localhost:4000/health/live` returns `{"status":"ok"}`. |
| **`429 Too many login attempts`**                | Per-IP login rate limit (`10` per `15` min) hit while switching roles         | Restart Terminal 1 with `$env:LOGIN_RATE_LIMIT_MAX="50"; npm run dev:api`.                                     |
| **Changes vanished / logged out unexpectedly**   | API restarted (including `tsx watch` auto-reload after editing backend files) | Expected for in-memory demo storage. Sign in again; seed data reloads automatically.                           |
| **Port `4000` or `5173` already in use**         | Previous dev server process still running                                     | Close the old terminal or find/stop it via `Get-NetTCPConnection -LocalPort 4000` in PowerShell.               |
| **`Access denied` when opening a URL directly**  | Current role lacks permission for that route                                  | Expected RBAC enforcement. Use the sidebar or sign in with an authorized demo account.                         |
| **Changes from another browser tab don't match** | Stale client cache                                                            | Click the **Refresh** button in the top header (all users share the same backend process state).               |
