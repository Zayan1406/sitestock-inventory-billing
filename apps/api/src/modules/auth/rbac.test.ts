import { describe, expect, it } from 'vitest';
import type { UserRole } from '@inventory/shared';
import { buildApp } from '../../app.js';
import { parseApiEnv } from '../../config/env.js';
import { createDataStore } from '../../store/index.js';
import { parseCsvRfc4180, parseXlsxWorkbook } from '../reports/export-file-parsers.test-helper.js';

import { createTestSessionCookie } from '../../test/auth-test-helper.js';

async function setupRbacApp() {
  const store = createDataStore();
  const env = parseApiEnv({ NODE_ENV: 'test', LOAD_DEMO_DATA: 'false' });
  const app = await buildApp(env, { store });

  const cat = store.materialCategories.create({ name: 'Civil', isActive: true });
  const mat = store.materials.create({
    materialCode: 'RBAC-CEM',
    name: 'OPC 53 Cement',
    categoryId: cat.id,
    unit: 'bag',
    isActive: true,
  });
  const sup = store.suppliers.create({
    supplierCode: 'RBAC-SUP',
    name: 'Apex Vendor',
    phone: '+91-90000-00001',
    isActive: true,
  });
  const wh1 = store.warehouses.create({
    warehouseCode: 'RBAC-WH1',
    name: 'Yard 1',
    address: 'Plot 1',
    isActive: true,
  });
  const wh2 = store.warehouses.create({
    warehouseCode: 'RBAC-WH2',
    name: 'Yard 2',
    address: 'Plot 2',
    isActive: true,
  });
  const site = store.sites.create({
    siteCode: 'RBAC-SITE',
    name: 'Site Alpha',
    address: 'Plot 3',
    status: 'ACTIVE',
  });

  const cookies: Record<UserRole, string> = {
    ADMIN: createTestSessionCookie(store, 'ADMIN'),
    INVENTORY_MANAGER: createTestSessionCookie(store, 'INVENTORY_MANAGER'),
    WAREHOUSE_MANAGER: createTestSessionCookie(store, 'WAREHOUSE_MANAGER'),
    SITE_SUPERVISOR: createTestSessionCookie(store, 'SITE_SUPERVISOR'),
    VIEWER: createTestSessionCookie(store, 'VIEWER'),
  };

  return { app, store, cookies, cat, mat, sup, wh1, wh2, site };
}

describe('Route-level RBAC enforcement across all modules and roles', () => {
  it('keeps public probes accessible while returning 401 for unauthenticated protected endpoints', async () => {
    const { app, mat, wh1, site } = await setupRbacApp();
    try {
      expect((await app.inject({ method: 'GET', url: '/health/live' })).statusCode).toBe(200);
      expect(
        (await app.inject({ method: 'GET', url: '/api/v1/system/store-status' })).statusCode,
      ).toBe(200);

      const protectedCalls: Array<{ method: 'GET' | 'POST'; url: string; payload?: object }> = [
        { method: 'GET', url: '/api/v1/categories' },
        { method: 'POST', url: '/api/v1/categories', payload: { name: 'X' } },
        { method: 'GET', url: '/api/v1/materials' },
        { method: 'POST', url: '/api/v1/materials', payload: { materialCode: 'M' } },
        { method: 'GET', url: '/api/v1/suppliers' },
        { method: 'GET', url: '/api/v1/warehouses' },
        { method: 'GET', url: '/api/v1/sites' },
        { method: 'GET', url: '/api/v1/inventory/balances' },
        { method: 'GET', url: '/api/v1/inventory/movements' },
        { method: 'GET', url: '/api/v1/inventory/transfers' },
        {
          method: 'POST',
          url: '/api/v1/inventory/stock-in',
          payload: {
            materialId: mat.id,
            locationType: 'WAREHOUSE',
            locationId: wh1.id,
            quantity: '1',
            reason: 'r',
          },
        },
        { method: 'GET', url: '/api/v1/purchase-orders' },
        { method: 'GET', url: '/api/v1/goods-receipts' },
        { method: 'GET', url: '/api/v1/inventory/consumptions' },
        {
          method: 'POST',
          url: '/api/v1/inventory/consumptions',
          payload: { siteId: site.id, consumptionDate: '2026-12-22', items: [] },
        },
        { method: 'GET', url: '/api/v1/inventory/returns' },
        { method: 'GET', url: '/api/v1/inventory/wastages' },
        { method: 'GET', url: '/api/v1/dashboard/summary' },
        { method: 'GET', url: '/api/v1/dashboard/site-stock' },
        { method: 'GET', url: '/api/v1/reports/stock-summary' },
        { method: 'GET', url: '/api/v1/reports/stock-summary/export?format=csv' },
        { method: 'GET', url: '/api/v1/users' },
      ];

      for (const call of protectedCalls) {
        const res = await app.inject({
          method: call.method,
          url: call.url,
          ...(call.payload ? { payload: call.payload } : {}),
        });
        expect(res.statusCode, `${call.method} ${call.url} should be 401`).toBe(401);
      }
    } finally {
      await app.close();
    }
  });

  it('enforces full permission matrix across ADMIN, INVENTORY_MANAGER, WAREHOUSE_MANAGER, SITE_SUPERVISOR, and VIEWER', async () => {
    const { app, cookies, cat, mat, sup, wh1, wh2, site } = await setupRbacApp();
    try {
      const hit = (
        role: UserRole,
        method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
        url: string,
        payload?: object,
        headers?: Record<string, string>,
      ) =>
        app.inject({
          method,
          url,
          ...(payload !== undefined ? { payload } : {}),
          headers: { cookie: cookies[role], ...(headers ?? {}) },
        });

      // --- Seed initial warehouse stock via ADMIN ---
      const inRes = await hit(
        'ADMIN',
        'POST',
        '/api/v1/inventory/stock-in',
        {
          materialId: mat.id,
          locationType: 'WAREHOUSE',
          locationId: wh1.id,
          quantity: '100.0000',
          unitCost: '400.0000',
          reason: 'RBAC seed',
        },
        { 'idempotency-key': 'rbac-seed-in' },
      );
      expect(inRes.statusCode).toBe(201);

      // --- User Management: ADMIN only ---
      expect((await hit('ADMIN', 'GET', '/api/v1/users')).statusCode).toBe(200);
      for (const role of [
        'INVENTORY_MANAGER',
        'WAREHOUSE_MANAGER',
        'SITE_SUPERVISOR',
        'VIEWER',
      ] as const) {
        expect((await hit(role, 'GET', '/api/v1/users')).statusCode, `${role} GET /users`).toBe(
          403,
        );
      }

      // --- Master data writes: ADMIN & INVENTORY_MANAGER only ---
      const catPayload = { name: 'Aggregates', isActive: true };
      expect(
        (await hit('INVENTORY_MANAGER', 'POST', '/api/v1/categories', catPayload)).statusCode,
      ).toBe(201);
      for (const role of ['WAREHOUSE_MANAGER', 'SITE_SUPERVISOR', 'VIEWER'] as const) {
        expect(
          (await hit(role, 'POST', '/api/v1/categories', { name: `Cat-${role}` })).statusCode,
        ).toBe(403);
        expect(
          (
            await hit(role, 'POST', '/api/v1/materials', {
              materialCode: `MAT-${role}`,
              name: 'Denied',
              categoryId: cat.id,
              unit: 'bag',
            })
          ).statusCode,
        ).toBe(403);
        expect(
          (
            await hit(role, 'POST', '/api/v1/suppliers', {
              supplierCode: `SUP-${role}`,
              name: 'Denied',
              phone: '+91-90000-00009',
            })
          ).statusCode,
        ).toBe(403);
        expect(
          (
            await hit(role, 'POST', '/api/v1/warehouses', {
              warehouseCode: `WH-${role}`,
              name: 'Denied',
              address: 'Addr',
            })
          ).statusCode,
        ).toBe(403);
      }

      // --- Forged role in request body is ignored (server derives role strictly from session) ---
      expect(
        (
          await hit('VIEWER', 'POST', '/api/v1/categories', {
            name: 'SpoofAttempt',
            role: 'ADMIN',
          })
        ).statusCode,
      ).toBe(403);

      // --- Inventory operations ---
      // WAREHOUSE_MANAGER can stock-in, stock-out, and transfer WH->WH
      expect(
        (
          await hit(
            'WAREHOUSE_MANAGER',
            'POST',
            '/api/v1/inventory/stock-in',
            {
              materialId: mat.id,
              locationType: 'WAREHOUSE',
              locationId: wh1.id,
              quantity: '10.0000',
              reason: 'WH receipt',
            },
            { 'idempotency-key': 'rbac-wm-in' },
          )
        ).statusCode,
      ).toBe(201);
      expect(
        (
          await hit(
            'WAREHOUSE_MANAGER',
            'POST',
            '/api/v1/inventory/transfers',
            {
              materialId: mat.id,
              quantity: '5.0000',
              sourceLocationType: 'WAREHOUSE',
              sourceLocationId: wh1.id,
              destinationLocationType: 'WAREHOUSE',
              destinationLocationId: wh2.id,
              reason: 'WH to WH transfer',
            },
            { 'idempotency-key': 'rbac-wm-trf-wh' },
          )
        ).statusCode,
      ).toBe(201);

      // WAREHOUSE_MANAGER CANNOT adjust stock or transfer to a SITE (no SCOPE_ALL_SITES)
      expect(
        (
          await hit(
            'WAREHOUSE_MANAGER',
            'POST',
            '/api/v1/inventory/adjustments',
            {
              materialId: mat.id,
              locationType: 'WAREHOUSE',
              locationId: wh1.id,
              direction: 'IN',
              quantity: '1.0000',
              reason: 'Unauthorized adjust',
            },
            { 'idempotency-key': 'rbac-wm-adj' },
          )
        ).statusCode,
      ).toBe(403);
      const wmSiteTrf = await hit(
        'WAREHOUSE_MANAGER',
        'POST',
        '/api/v1/inventory/transfers',
        {
          materialId: mat.id,
          quantity: '1.0000',
          sourceLocationType: 'WAREHOUSE',
          sourceLocationId: wh1.id,
          destinationLocationType: 'SITE',
          destinationLocationId: site.id,
          reason: 'Site scope restricted',
        },
        { 'idempotency-key': 'rbac-wm-trf-site' },
      );
      expect(wmSiteTrf.statusCode).toBe(403);
      expect(wmSiteTrf.json().error.code).toBe('SITE_SCOPE_RESTRICTED');

      // SITE_SUPERVISOR CANNOT access unrestricted sites, consumptions, returns, wastages, or site reports
      expect((await hit('SITE_SUPERVISOR', 'GET', '/api/v1/sites')).statusCode).toBe(403);
      expect(
        (await hit('SITE_SUPERVISOR', 'GET', '/api/v1/inventory/consumptions')).statusCode,
      ).toBe(403);
      expect((await hit('SITE_SUPERVISOR', 'GET', '/api/v1/inventory/returns')).statusCode).toBe(
        403,
      );
      expect((await hit('SITE_SUPERVISOR', 'GET', '/api/v1/inventory/wastages')).statusCode).toBe(
        403,
      );
      expect((await hit('SITE_SUPERVISOR', 'GET', '/api/v1/dashboard/site-stock')).statusCode).toBe(
        403,
      );
      expect((await hit('SITE_SUPERVISOR', 'GET', '/api/v1/reports/site-stock')).statusCode).toBe(
        403,
      );
      expect(
        (await hit('SITE_SUPERVISOR', 'GET', '/api/v1/reports/material-consumption')).statusCode,
      ).toBe(403);
      expect(
        (await hit('SITE_SUPERVISOR', 'GET', '/api/v1/reports/returns-wastage')).statusCode,
      ).toBe(403);
      expect(
        (
          await hit(
            'SITE_SUPERVISOR',
            'POST',
            '/api/v1/inventory/stock-out',
            {
              materialId: mat.id,
              locationType: 'SITE',
              locationId: site.id,
              quantity: '1.0000',
              reason: 'Restricted site stock-out',
            },
            { 'idempotency-key': 'rbac-ss-out-site' },
          )
        ).statusCode,
      ).toBe(403);
      // SITE_SUPERVISOR CAN read catalog materials; CANNOT read unrestricted stock summary or site/location reports
      expect((await hit('SITE_SUPERVISOR', 'GET', '/api/v1/materials')).statusCode).toBe(200);
      expect(
        (await hit('SITE_SUPERVISOR', 'GET', '/api/v1/reports/stock-summary')).statusCode,
      ).toBe(403);
      expect(
        (await hit('SITE_SUPERVISOR', 'GET', '/api/v1/reports/warehouse-stock')).statusCode,
      ).toBe(403);
      // SITE_SUPERVISOR CANNOT export reports
      expect(
        (await hit('SITE_SUPERVISOR', 'GET', '/api/v1/reports/stock-summary/export?format=csv'))
          .statusCode,
      ).toBe(403);

      // --- Procurement (PO & GRN) ---
      const poRes = await hit('INVENTORY_MANAGER', 'POST', '/api/v1/purchase-orders', {
        supplierId: sup.id,
        destinationLocationType: 'WAREHOUSE',
        destinationLocationId: wh1.id,
        orderDate: '2026-12-22',
        items: [{ materialId: mat.id, unit: 'bag', orderedQuantity: '10.0000', unitCost: '400' }],
      });
      expect(poRes.statusCode).toBe(201);
      const po = poRes.json();

      // WAREHOUSE_MANAGER CANNOT create/order POs, CAN post GRN once ordered
      expect(
        (
          await hit('WAREHOUSE_MANAGER', 'POST', '/api/v1/purchase-orders', {
            supplierId: sup.id,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: wh1.id,
            orderDate: '2026-12-22',
            items: [
              { materialId: mat.id, unit: 'bag', orderedQuantity: '5.0000', unitCost: '400' },
            ],
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (await hit('WAREHOUSE_MANAGER', 'POST', `/api/v1/purchase-orders/${po.id}/order`))
          .statusCode,
      ).toBe(403);
      expect(
        (await hit('INVENTORY_MANAGER', 'POST', `/api/v1/purchase-orders/${po.id}/order`))
          .statusCode,
      ).toBe(200);
      expect(
        (
          await hit(
            'WAREHOUSE_MANAGER',
            'POST',
            '/api/v1/goods-receipts',
            {
              purchaseOrderId: po.id,
              receivedDate: '2026-12-22',
              items: [{ purchaseOrderItemId: po.items[0].id, receivedQuantity: '5.0000' }],
            },
            { 'idempotency-key': 'rbac-wm-grn' },
          )
        ).statusCode,
      ).toBe(201);

      // --- VIEWER: read-only warehouse access allowed, unrestricted site endpoints, ALL mutations and exports denied (403) ---
      expect((await hit('VIEWER', 'GET', '/api/v1/categories')).statusCode).toBe(200);
      expect((await hit('VIEWER', 'GET', '/api/v1/materials')).statusCode).toBe(200);
      expect((await hit('VIEWER', 'GET', '/api/v1/suppliers')).statusCode).toBe(200);
      expect((await hit('VIEWER', 'GET', '/api/v1/warehouses')).statusCode).toBe(200);
      expect((await hit('VIEWER', 'GET', '/api/v1/sites')).statusCode).toBe(403);
      expect((await hit('VIEWER', 'GET', '/api/v1/inventory/balances')).statusCode).toBe(200);
      expect((await hit('VIEWER', 'GET', '/api/v1/purchase-orders')).statusCode).toBe(200);
      expect((await hit('VIEWER', 'GET', '/api/v1/dashboard/warehouse-stock')).statusCode).toBe(
        200,
      );
      expect((await hit('VIEWER', 'GET', '/api/v1/dashboard/summary')).statusCode).toBe(403);
      expect((await hit('VIEWER', 'GET', '/api/v1/reports/warehouse-stock')).statusCode).toBe(200);
      expect((await hit('VIEWER', 'GET', '/api/v1/reports/stock-summary')).statusCode).toBe(403);
      expect((await hit('VIEWER', 'GET', '/api/v1/reports/site-stock')).statusCode).toBe(403);

      expect(
        (
          await hit(
            'VIEWER',
            'POST',
            '/api/v1/inventory/stock-in',
            {
              materialId: mat.id,
              locationType: 'WAREHOUSE',
              locationId: wh1.id,
              quantity: '1.0000',
              reason: 'Viewer denied',
            },
            { 'idempotency-key': 'rbac-viewer-in' },
          )
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await hit(
            'VIEWER',
            'POST',
            '/api/v1/inventory/stock-out',
            {
              materialId: mat.id,
              locationType: 'WAREHOUSE',
              locationId: wh1.id,
              quantity: '1.0000',
              reason: 'Viewer denied',
            },
            { 'idempotency-key': 'rbac-viewer-out' },
          )
        ).statusCode,
      ).toBe(403);
      expect(
        (await hit('VIEWER', 'GET', '/api/v1/reports/stock-summary/export?format=csv')).statusCode,
      ).toBe(403);
      expect(
        (await hit('VIEWER', 'GET', '/api/v1/reports/warehouse-stock/export?format=xlsx'))
          .statusCode,
      ).toBe(403);
      // INVENTORY_MANAGER CAN export all reports including site reports
      expect(
        (await hit('INVENTORY_MANAGER', 'GET', '/api/v1/reports/site-stock/export?format=csv'))
          .statusCode,
      ).toBe(200);
    } finally {
      await app.close();
    }
  });

  it('closes site-level read and export gaps across balances, movements, transfers, POs, GRNs, dashboard, and reports', async () => {
    const { app, cookies, mat, sup, wh1, wh2, site } = await setupRbacApp();
    try {
      const hit = (
        role: UserRole,
        method: 'GET' | 'POST',
        url: string,
        payload?: object,
        headers?: Record<string, string>,
      ) =>
        app.inject({
          method,
          url,
          ...(payload !== undefined ? { payload } : {}),
          headers: { cookie: cookies[role], ...(headers ?? {}) },
        });

      // Seed both warehouse and site records via ADMIN
      const whIn = await hit(
        'ADMIN',
        'POST',
        '/api/v1/inventory/stock-in',
        {
          materialId: mat.id,
          locationType: 'WAREHOUSE',
          locationId: wh1.id,
          quantity: '100.0000',
          unitCost: '400.0000',
          reason: 'WH stock seed',
        },
        { 'idempotency-key': 'scope-wh-in' },
      );
      expect(whIn.statusCode).toBe(201);
      const whBalanceId = whIn.json().balance.id as string;
      const whMovementId = whIn.json().movement.id as string;

      const whTrf = await hit(
        'ADMIN',
        'POST',
        '/api/v1/inventory/transfers',
        {
          materialId: mat.id,
          quantity: '10.0000',
          sourceLocationType: 'WAREHOUSE',
          sourceLocationId: wh1.id,
          destinationLocationType: 'WAREHOUSE',
          destinationLocationId: wh2.id,
          reason: 'Internal WH transfer',
        },
        { 'idempotency-key': 'scope-wh-wh-trf' },
      );
      expect(whTrf.statusCode).toBe(201);
      const whTransferId = whTrf.json().transfer.id as string;

      const siteTrf = await hit(
        'ADMIN',
        'POST',
        '/api/v1/inventory/transfers',
        {
          materialId: mat.id,
          quantity: '25.0000',
          sourceLocationType: 'WAREHOUSE',
          sourceLocationId: wh1.id,
          destinationLocationType: 'SITE',
          destinationLocationId: site.id,
          reason: 'Dispatch to site',
        },
        { 'idempotency-key': 'scope-wh-site-trf' },
      );
      expect(siteTrf.statusCode).toBe(201);
      const siteTransferId = siteTrf.json().transfer.id as string;
      const siteBalanceId = siteTrf.json().destinationBalance.id as string;
      const siteMovementId = siteTrf.json().transferInMovement.id as string;

      const conRes = await hit(
        'ADMIN',
        'POST',
        '/api/v1/inventory/consumptions',
        {
          siteId: site.id,
          consumptionDate: '2026-12-22',
          workDescription: 'Footing work',
          items: [{ materialId: mat.id, unit: 'bag', consumedQuantity: '4.0000' }],
        },
        { 'idempotency-key': 'scope-con-1' },
      );
      expect(conRes.statusCode).toBe(201);
      const conId = conRes.json().consumption.id as string;

      const retRes = await hit(
        'ADMIN',
        'POST',
        '/api/v1/inventory/returns',
        {
          sourceSiteId: site.id,
          destinationWarehouseId: wh1.id,
          returnDate: '2026-12-22',
          reason: 'UNUSED_MATERIAL',
          notes: 'Unused bags',
          items: [{ materialId: mat.id, unit: 'bag', returnedQuantity: '2.0000' }],
        },
        { 'idempotency-key': 'scope-ret-1' },
      );
      expect(retRes.statusCode).toBe(201);
      const retId = retRes.json().materialReturn.id as string;

      const wasRes = await hit(
        'ADMIN',
        'POST',
        '/api/v1/inventory/wastages',
        {
          siteId: site.id,
          wastageDate: '2026-12-22',
          reason: 'DAMAGED',
          description: 'Rain damage',
          items: [{ materialId: mat.id, unit: 'bag', wastedQuantity: '1.0000' }],
        },
        { 'idempotency-key': 'scope-was-1' },
      );
      expect(wasRes.statusCode).toBe(201);
      const wasId = wasRes.json().wastage.id as string;

      // Warehouse PO + GRN and Site PO + GRN
      const whPoRes = await hit('ADMIN', 'POST', '/api/v1/purchase-orders', {
        supplierId: sup.id,
        destinationLocationType: 'WAREHOUSE',
        destinationLocationId: wh1.id,
        orderDate: '2026-12-22',
        items: [{ materialId: mat.id, unit: 'bag', orderedQuantity: '10.0000', unitCost: '400' }],
      });
      const whPo = whPoRes.json();
      expect(
        (await hit('ADMIN', 'POST', `/api/v1/purchase-orders/${whPo.id}/order`)).statusCode,
      ).toBe(200);
      const whGrnRes = await hit(
        'ADMIN',
        'POST',
        '/api/v1/goods-receipts',
        {
          purchaseOrderId: whPo.id,
          receivedDate: '2026-12-22',
          items: [{ purchaseOrderItemId: whPo.items[0].id, receivedQuantity: '5.0000' }],
        },
        { 'idempotency-key': 'scope-wh-grn' },
      );
      expect(whGrnRes.statusCode).toBe(201);
      const whGrnId = whGrnRes.json().goodsReceipt.id as string;

      const sitePoRes = await hit('ADMIN', 'POST', '/api/v1/purchase-orders', {
        supplierId: sup.id,
        destinationLocationType: 'SITE',
        destinationLocationId: site.id,
        orderDate: '2026-12-22',
        items: [{ materialId: mat.id, unit: 'bag', orderedQuantity: '10.0000', unitCost: '400' }],
      });
      const sitePo = sitePoRes.json();
      expect(
        (await hit('ADMIN', 'POST', `/api/v1/purchase-orders/${sitePo.id}/order`)).statusCode,
      ).toBe(200);
      const siteGrnRes = await hit(
        'ADMIN',
        'POST',
        '/api/v1/goods-receipts',
        {
          purchaseOrderId: sitePo.id,
          receivedDate: '2026-12-22',
          items: [{ purchaseOrderItemId: sitePo.items[0].id, receivedQuantity: '3.0000' }],
        },
        { 'idempotency-key': 'scope-site-grn' },
      );
      expect(siteGrnRes.statusCode).toBe(201);
      const siteGrnId = siteGrnRes.json().goodsReceipt.id as string;

      // 1 & 2. ADMIN and INVENTORY_MANAGER retain full access to all site records & exports
      for (const role of ['ADMIN', 'INVENTORY_MANAGER'] as const) {
        const balances = await hit(role, 'GET', `/api/v1/inventory/balances?siteId=${site.id}`);
        expect(balances.statusCode).toBe(200);
        expect(balances.json().data.some((b: { id: string }) => b.id === siteBalanceId)).toBe(true);
        expect(
          (await hit(role, 'GET', `/api/v1/inventory/transfers/${siteTransferId}`)).statusCode,
        ).toBe(200);
        expect((await hit(role, 'GET', `/api/v1/purchase-orders/${sitePo.id}`)).statusCode).toBe(
          200,
        );
        expect((await hit(role, 'GET', `/api/v1/goods-receipts/${siteGrnId}`)).statusCode).toBe(
          200,
        );
        expect((await hit(role, 'GET', '/api/v1/dashboard/summary')).statusCode).toBe(200);
        expect((await hit(role, 'GET', '/api/v1/dashboard/site-stock')).statusCode).toBe(200);
        expect((await hit(role, 'GET', '/api/v1/dashboard/usage-summary')).statusCode).toBe(200);
        expect((await hit(role, 'GET', '/api/v1/reports/stock-summary')).statusCode).toBe(200);
        const movReport = await hit(role, 'GET', '/api/v1/reports/stock-movements?limit=50');
        expect(movReport.statusCode).toBe(200);
        expect(
          movReport
            .json()
            .data.some((r: { referenceId: string }) => r.referenceId === siteTransferId),
        ).toBe(true);
        const siteCsv = await hit(role, 'GET', '/api/v1/reports/stock-movements/export?format=csv');
        expect(siteCsv.statusCode).toBe(200);
        expect(siteCsv.rawPayload.toString('utf8')).toContain('RBAC-SITE');
      }

      // 3. SITE_SUPERVISOR without assignedSiteIds gets 403 on ALL site & mixed location endpoints
      const ssDeniedUrls = [
        '/api/v1/sites',
        `/api/v1/sites/${site.id}`,
        '/api/v1/inventory/balances',
        `/api/v1/inventory/balances/${siteBalanceId}`,
        `/api/v1/inventory/balances?siteId=${site.id}`,
        '/api/v1/inventory/movements',
        `/api/v1/inventory/movements/${siteMovementId}`,
        '/api/v1/inventory/transfers',
        `/api/v1/inventory/transfers/${siteTransferId}`,
        '/api/v1/purchase-orders',
        `/api/v1/purchase-orders/${sitePo.id}`,
        '/api/v1/goods-receipts',
        `/api/v1/goods-receipts/${siteGrnId}`,
        '/api/v1/inventory/consumptions',
        `/api/v1/inventory/consumptions/${conId}`,
        '/api/v1/inventory/returns',
        `/api/v1/inventory/returns/${retId}`,
        '/api/v1/inventory/wastages',
        `/api/v1/inventory/wastages/${wasId}`,
        '/api/v1/dashboard/summary',
        '/api/v1/dashboard/site-stock',
        '/api/v1/dashboard/usage-summary',
        '/api/v1/dashboard/purchase-summary',
        '/api/v1/dashboard/recent-activity',
        '/api/v1/reports/stock-summary',
        '/api/v1/reports/warehouse-stock',
        '/api/v1/reports/site-stock',
        '/api/v1/reports/material-consumption',
        '/api/v1/reports/returns-wastage',
        '/api/v1/reports/purchases-goods-receipts',
        '/api/v1/reports/stock-movements',
        '/api/v1/reports/stock-movements/export?format=csv',
        '/api/v1/reports/purchases-goods-receipts/export?format=xlsx',
        '/api/v1/reports/site-stock/export?format=csv',
      ];
      for (const url of ssDeniedUrls) {
        const res = await hit('SITE_SUPERVISOR', 'GET', url);
        expect(res.statusCode, `SITE_SUPERVISOR GET ${url}`).toBe(403);
      }

      // 4 & 5. WAREHOUSE_MANAGER and VIEWER: warehouse records allowed, site records & filters return 403 / excluded
      for (const role of ['WAREHOUSE_MANAGER', 'VIEWER'] as const) {
        // Explicit site filters and site-record :id lookups -> 403 SITE_SCOPE_RESTRICTED
        const explicitSiteUrls = [
          `/api/v1/inventory/balances?locationType=SITE`,
          `/api/v1/inventory/balances?siteId=${site.id}`,
          `/api/v1/inventory/balances/${siteBalanceId}`,
          `/api/v1/inventory/movements?locationType=SITE`,
          `/api/v1/inventory/movements?siteId=${site.id}`,
          `/api/v1/inventory/movements/${siteMovementId}`,
          `/api/v1/inventory/transfers?sourceLocationType=SITE`,
          `/api/v1/inventory/transfers?destinationLocationType=SITE`,
          `/api/v1/inventory/transfers?destinationSiteId=${site.id}`,
          `/api/v1/inventory/transfers/${siteTransferId}`,
          `/api/v1/purchase-orders?destinationLocationType=SITE`,
          `/api/v1/purchase-orders?destinationSiteId=${site.id}`,
          `/api/v1/purchase-orders/${sitePo.id}`,
          `/api/v1/goods-receipts?destinationLocationType=SITE`,
          `/api/v1/goods-receipts?destinationSiteId=${site.id}`,
          `/api/v1/goods-receipts/${siteGrnId}`,
          '/api/v1/reports/stock-movements?locationType=SITE',
          `/api/v1/reports/stock-movements?siteId=${site.id}`,
          '/api/v1/reports/stock-movements?activityType=RETURN',
          '/api/v1/reports/stock-movements?activityType=WASTAGE',
        ];
        for (const url of explicitSiteUrls) {
          const res = await hit(role, 'GET', url);
          expect(res.statusCode, `${role} GET ${url}`).toBe(403);
          expect(res.json().error.code).toBe('SITE_SCOPE_RESTRICTED');
        }

        // Cross-site summary & purely site-specific routes -> 403
        for (const url of [
          '/api/v1/sites',
          '/api/v1/inventory/consumptions',
          '/api/v1/inventory/returns',
          '/api/v1/inventory/wastages',
          '/api/v1/dashboard/summary',
          '/api/v1/dashboard/site-stock',
          '/api/v1/dashboard/usage-summary',
          '/api/v1/reports/stock-summary',
          '/api/v1/reports/site-stock',
          '/api/v1/reports/material-consumption',
          '/api/v1/reports/returns-wastage',
        ]) {
          expect((await hit(role, 'GET', url)).statusCode, `${role} GET ${url}`).toBe(403);
        }

        // Unfiltered mixed endpoints return ONLY warehouse records (zero site leakage)
        const balRes = await hit(role, 'GET', '/api/v1/inventory/balances?limit=50');
        expect(balRes.statusCode).toBe(200);
        expect(
          balRes.json().data.every((b: { locationType: string }) => b.locationType === 'WAREHOUSE'),
        ).toBe(true);
        expect(
          (await hit(role, 'GET', `/api/v1/inventory/balances/${whBalanceId}`)).statusCode,
        ).toBe(200);

        const movRes = await hit(role, 'GET', '/api/v1/inventory/movements?limit=50');
        expect(movRes.statusCode).toBe(200);
        expect(
          movRes.json().data.every((m: { locationType: string }) => m.locationType === 'WAREHOUSE'),
        ).toBe(true);
        expect(
          (await hit(role, 'GET', `/api/v1/inventory/movements/${whMovementId}`)).statusCode,
        ).toBe(200);

        const trfRes = await hit(role, 'GET', '/api/v1/inventory/transfers?limit=50');
        expect(trfRes.statusCode).toBe(200);
        expect(
          trfRes
            .json()
            .data.every(
              (t: { sourceLocationType: string; destinationLocationType: string }) =>
                t.sourceLocationType === 'WAREHOUSE' && t.destinationLocationType === 'WAREHOUSE',
            ),
        ).toBe(true);
        expect(
          (await hit(role, 'GET', `/api/v1/inventory/transfers/${whTransferId}`)).statusCode,
        ).toBe(200);

        const poList = await hit(role, 'GET', '/api/v1/purchase-orders?limit=50');
        expect(poList.statusCode).toBe(200);
        expect(
          poList
            .json()
            .data.every(
              (p: { destinationLocationType: string }) => p.destinationLocationType === 'WAREHOUSE',
            ),
        ).toBe(true);
        expect((await hit(role, 'GET', `/api/v1/purchase-orders/${whPo.id}`)).statusCode).toBe(200);

        const grnList = await hit(role, 'GET', '/api/v1/goods-receipts?limit=50');
        expect(grnList.statusCode).toBe(200);
        expect(
          grnList
            .json()
            .data.every(
              (g: { destinationLocationType: string }) => g.destinationLocationType === 'WAREHOUSE',
            ),
        ).toBe(true);
        expect((await hit(role, 'GET', `/api/v1/goods-receipts/${whGrnId}`)).statusCode).toBe(200);

        const dashPo = await hit(role, 'GET', '/api/v1/dashboard/purchase-summary');
        expect(dashPo.statusCode).toBe(200);
        expect(dashPo.json().totalPurchaseOrders).toBe(1);
        expect(dashPo.json().totalGoodsReceipts).toBe(1);

        const dashAct = await hit(role, 'GET', '/api/v1/dashboard/recent-activity?limit=50');
        expect(dashAct.statusCode).toBe(200);
        expect(dashAct.rawPayload.toString('utf8')).not.toContain('RBAC-SITE');
        expect(dashAct.rawPayload.toString('utf8')).not.toContain(site.id);

        const poRep = await hit(role, 'GET', '/api/v1/reports/purchases-goods-receipts?limit=50');
        expect(poRep.statusCode).toBe(200);
        expect(poRep.json().summary.totalPurchaseOrders).toBe(1);
        expect(poRep.rawPayload.toString('utf8')).not.toContain('RBAC-SITE');

        const movRep = await hit(role, 'GET', '/api/v1/reports/stock-movements?limit=50');
        expect(movRep.statusCode).toBe(200);
        expect(movRep.rawPayload.toString('utf8')).not.toContain('RBAC-SITE');
        expect(movRep.rawPayload.toString('utf8')).not.toContain(site.id);
      }

      // WAREHOUSE_MANAGER cannot post GRN against a site-destination PO
      const wmSiteGrn = await hit(
        'WAREHOUSE_MANAGER',
        'POST',
        '/api/v1/goods-receipts',
        {
          purchaseOrderId: sitePo.id,
          receivedDate: '2026-12-22',
          items: [{ purchaseOrderItemId: sitePo.items[0].id, receivedQuantity: '1.0000' }],
        },
        { 'idempotency-key': 'scope-wm-site-grn' },
      );
      expect(wmSiteGrn.statusCode).toBe(403);
      expect(wmSiteGrn.json().error.code).toBe('SITE_SCOPE_RESTRICTED');

      // 6. CSV & XLSX exports enforce identical site-scope rules
      for (const blockedExport of [
        '/api/v1/reports/stock-summary/export?format=csv',
        '/api/v1/reports/site-stock/export?format=csv',
        '/api/v1/reports/material-consumption/export?format=xlsx',
        '/api/v1/reports/returns-wastage/export?format=csv',
        '/api/v1/reports/stock-movements/export?format=csv&locationType=SITE',
        `/api/v1/reports/stock-movements/export?format=xlsx&siteId=${site.id}`,
        '/api/v1/reports/stock-movements/export?format=csv&activityType=RETURN',
        '/api/v1/reports/stock-movements/export?format=xlsx&activityType=WASTAGE',
      ]) {
        expect(
          (await hit('WAREHOUSE_MANAGER', 'GET', blockedExport)).statusCode,
          `WAREHOUSE_MANAGER GET ${blockedExport}`,
        ).toBe(403);
      }

      const wmPoCsv = await hit(
        'WAREHOUSE_MANAGER',
        'GET',
        '/api/v1/reports/purchases-goods-receipts/export?format=csv',
      );
      expect(wmPoCsv.statusCode).toBe(200);
      const parsedWmPoCsv = parseCsvRfc4180(wmPoCsv.rawPayload);
      const wmPoCsvText = parsedWmPoCsv.flat().join('|');
      expect(wmPoCsvText).toContain(whPo.poNumber);
      expect(wmPoCsvText).not.toContain(sitePo.poNumber);
      expect(wmPoCsvText).not.toContain('RBAC-SITE');

      const wmMovXlsx = await hit(
        'WAREHOUSE_MANAGER',
        'GET',
        '/api/v1/reports/stock-movements/export?format=xlsx',
      );
      expect(wmMovXlsx.statusCode).toBe(200);
      const parsedWmMovXlsx = parseXlsxWorkbook(wmMovXlsx.rawPayload);
      const wmMovXlsxText = parsedWmMovXlsx.rows
        .flat()
        .map((c) => c.value)
        .join('|');
      expect(wmMovXlsxText).toContain('RBAC-WH1');
      expect(wmMovXlsxText).not.toContain('RBAC-SITE');
      expect(wmMovXlsxText).not.toContain('Dispatch to site');
      expect(wmMovXlsxText).not.toContain('Unused bags');
      expect(wmMovXlsxText).not.toContain('Rain damage');
    } finally {
      await app.close();
    }
  });
});
