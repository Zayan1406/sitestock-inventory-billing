import { describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { parseApiEnv } from '../../config/env.js';
import { createDataStore } from '../../store/index.js';
import { createTestSessionCookie } from '../../test/auth-test-helper.js';

async function setupSiteAssignmentFixture() {
  const store = createDataStore();
  const env = parseApiEnv({ NODE_ENV: 'test', LOAD_DEMO_DATA: 'false' });
  const app = await buildApp(env, { store });

  const cat = store.materialCategories.create({ name: 'Civil', isActive: true });
  const mat = store.materials.create({
    materialCode: 'CEM-SA',
    name: 'OPC 53 Cement',
    categoryId: cat.id,
    unit: 'bag',
    isActive: true,
  });
  const sup = store.suppliers.create({
    supplierCode: 'SUP-SA',
    name: 'Apex Vendor',
    phone: '+91-90000-00001',
    isActive: true,
  });
  const wh = store.warehouses.create({
    warehouseCode: 'WH-SA',
    name: 'Central Yard',
    address: 'Plot 1',
    isActive: true,
  });
  const siteA = store.sites.create({
    siteCode: 'SITE-ALPHA',
    name: 'Alpha Tower',
    address: 'North Rd',
    status: 'ACTIVE',
  });
  const siteA2 = store.sites.create({
    siteCode: 'SITE-ALPHA2',
    name: 'Alpha Annex',
    address: 'North Rd 2',
    status: 'ACTIVE',
  });
  const siteB = store.sites.create({
    siteCode: 'SITE-BETA',
    name: 'Beta Bridge',
    address: 'South Rd',
    status: 'ACTIVE',
  });
  const inactiveSite = store.sites.create({
    siteCode: 'SITE-PLAN',
    name: 'Planned Site',
    address: 'West Rd',
    status: 'PLANNED',
  });

  const adminCookie = createTestSessionCookie(store, 'ADMIN');
  const hit = (
    cookie: string,
    method: 'GET' | 'POST' | 'PATCH',
    url: string,
    payload?: object,
    headers?: Record<string, string>,
  ) =>
    app.inject({
      method,
      url,
      ...(payload !== undefined ? { payload } : {}),
      headers: { cookie, ...(headers ?? {}) },
    });

  // Seed warehouse stock + transfers to Site A, Site A2, and Site B
  await hit(
    adminCookie,
    'POST',
    '/api/v1/inventory/stock-in',
    {
      materialId: mat.id,
      locationType: 'WAREHOUSE',
      locationId: wh.id,
      quantity: '200.0000',
      unitCost: '400.0000',
      reason: 'Seed WH',
    },
    { 'idempotency-key': 'sa-wh-in' },
  );
  const trfToA = (
    await hit(
      adminCookie,
      'POST',
      '/api/v1/inventory/transfers',
      {
        materialId: mat.id,
        quantity: '50.0000',
        sourceLocationType: 'WAREHOUSE',
        sourceLocationId: wh.id,
        destinationLocationType: 'SITE',
        destinationLocationId: siteA.id,
        reason: 'To Alpha',
      },
      { 'idempotency-key': 'sa-trf-a' },
    )
  ).json();
  const trfToB = (
    await hit(
      adminCookie,
      'POST',
      '/api/v1/inventory/transfers',
      {
        materialId: mat.id,
        quantity: '40.0000',
        sourceLocationType: 'WAREHOUSE',
        sourceLocationId: wh.id,
        destinationLocationType: 'SITE',
        destinationLocationId: siteB.id,
        reason: 'To Beta',
      },
      { 'idempotency-key': 'sa-trf-b' },
    )
  ).json();
  const trfAtoA2 = (
    await hit(
      adminCookie,
      'POST',
      '/api/v1/inventory/transfers',
      {
        materialId: mat.id,
        quantity: '5.0000',
        sourceLocationType: 'SITE',
        sourceLocationId: siteA.id,
        destinationLocationType: 'SITE',
        destinationLocationId: siteA2.id,
        reason: 'Alpha internal',
      },
      { 'idempotency-key': 'sa-trf-a-a2' },
    )
  ).json();

  // Seed consumption, return, wastage on Site A & Site B
  const conA = (
    await hit(
      adminCookie,
      'POST',
      '/api/v1/inventory/consumptions',
      {
        siteId: siteA.id,
        consumptionDate: '2026-12-22',
        items: [{ materialId: mat.id, unit: 'bag', consumedQuantity: '2.0000' }],
      },
      { 'idempotency-key': 'sa-con-a' },
    )
  ).json().consumption;
  const conB = (
    await hit(
      adminCookie,
      'POST',
      '/api/v1/inventory/consumptions',
      {
        siteId: siteB.id,
        consumptionDate: '2026-12-22',
        items: [{ materialId: mat.id, unit: 'bag', consumedQuantity: '3.0000' }],
      },
      { 'idempotency-key': 'sa-con-b' },
    )
  ).json().consumption;
  const retA = (
    await hit(
      adminCookie,
      'POST',
      '/api/v1/inventory/returns',
      {
        sourceSiteId: siteA.id,
        destinationWarehouseId: wh.id,
        returnDate: '2026-12-22',
        reason: 'UNUSED_MATERIAL',
        items: [{ materialId: mat.id, unit: 'bag', returnedQuantity: '1.0000' }],
      },
      { 'idempotency-key': 'sa-ret-a' },
    )
  ).json().materialReturn;
  const retB = (
    await hit(
      adminCookie,
      'POST',
      '/api/v1/inventory/returns',
      {
        sourceSiteId: siteB.id,
        destinationWarehouseId: wh.id,
        returnDate: '2026-12-22',
        reason: 'UNUSED_MATERIAL',
        items: [{ materialId: mat.id, unit: 'bag', returnedQuantity: '2.0000' }],
      },
      { 'idempotency-key': 'sa-ret-b' },
    )
  ).json().materialReturn;
  const wasA = (
    await hit(
      adminCookie,
      'POST',
      '/api/v1/inventory/wastages',
      {
        siteId: siteA.id,
        wastageDate: '2026-12-22',
        reason: 'DAMAGED',
        items: [{ materialId: mat.id, unit: 'bag', wastedQuantity: '1.0000' }],
      },
      { 'idempotency-key': 'sa-was-a' },
    )
  ).json().wastage;
  const wasB = (
    await hit(
      adminCookie,
      'POST',
      '/api/v1/inventory/wastages',
      {
        siteId: siteB.id,
        wastageDate: '2026-12-22',
        reason: 'DAMAGED',
        items: [{ materialId: mat.id, unit: 'bag', wastedQuantity: '1.0000' }],
      },
      { 'idempotency-key': 'sa-was-b' },
    )
  ).json().wastage;

  // Seed WH PO, Site A PO + GRN, Site B PO + GRN
  const createOrderedPo = async (locationType: 'WAREHOUSE' | 'SITE', locationId: string) => {
    const po = (
      await hit(adminCookie, 'POST', '/api/v1/purchase-orders', {
        supplierId: sup.id,
        destinationLocationType: locationType,
        destinationLocationId: locationId,
        orderDate: '2026-12-22',
        items: [{ materialId: mat.id, unit: 'bag', orderedQuantity: '10.0000', unitCost: '400' }],
      })
    ).json();
    await hit(adminCookie, 'POST', `/api/v1/purchase-orders/${po.id}/order`);
    return po;
  };
  const poWh = await createOrderedPo('WAREHOUSE', wh.id);
  const poA = await createOrderedPo('SITE', siteA.id);
  const poB = await createOrderedPo('SITE', siteB.id);

  const grnA = (
    await hit(
      adminCookie,
      'POST',
      '/api/v1/goods-receipts',
      {
        purchaseOrderId: poA.id,
        receivedDate: '2026-12-22',
        items: [{ purchaseOrderItemId: poA.items[0].id, receivedQuantity: '4.0000' }],
      },
      { 'idempotency-key': 'sa-grn-a' },
    )
  ).json().goodsReceipt;
  const grnB = (
    await hit(
      adminCookie,
      'POST',
      '/api/v1/goods-receipts',
      {
        purchaseOrderId: poB.id,
        receivedDate: '2026-12-22',
        items: [{ purchaseOrderItemId: poB.items[0].id, receivedQuantity: '2.0000' }],
      },
      { 'idempotency-key': 'sa-grn-b' },
    )
  ).json().goodsReceipt;

  return {
    app,
    store,
    adminCookie,
    hit,
    mat,
    wh,
    siteA,
    siteA2,
    siteB,
    inactiveSite,
    trfToA,
    trfToB,
    trfAtoA2,
    conA,
    conB,
    retA,
    retB,
    wasA,
    wasB,
    poWh,
    poA,
    poB,
    grnA,
    grnB,
  };
}

describe('Task 10E — Site Supervisor Assignment & Strict Site-Level Authorization', () => {
  it('validates site assignments on create/update/clear and rejects invalid, duplicate, inactive, nonexistent, or non-supervisor assignments', async () => {
    const f = await setupSiteAssignmentFixture();
    try {
      // Valid SITE_SUPERVISOR creation with multiple active sites
      const created = await f.hit(f.adminCookie, 'POST', '/api/v1/users', {
        name: 'Supervisor Alpha',
        email: 'sup-alpha@sitestock.test',
        password: 'Super!2026',
        role: 'SITE_SUPERVISOR',
        assignedSiteIds: [f.siteA.id, f.siteA2.id],
      });
      expect(created.statusCode).toBe(201);
      expect(created.json().assignedSiteIds).toEqual([f.siteA.id, f.siteA2.id]);
      expect(created.json()).not.toHaveProperty('passwordHash');
      const supId = created.json().id as string;

      // Reject duplicate site IDs
      expect(
        (
          await f.hit(f.adminCookie, 'PATCH', `/api/v1/users/${supId}`, {
            assignedSiteIds: [f.siteA.id, f.siteA.id],
          })
        ).statusCode,
      ).toBe(400);

      // Reject invalid UUID
      expect(
        (
          await f.hit(f.adminCookie, 'PATCH', `/api/v1/users/${supId}`, {
            assignedSiteIds: ['not-a-uuid'],
          })
        ).statusCode,
      ).toBe(400);

      // Reject nonexistent site ID
      const missingSite = await f.hit(f.adminCookie, 'PATCH', `/api/v1/users/${supId}`, {
        assignedSiteIds: ['00000000-0000-4000-8000-000000000099'],
      });
      expect(missingSite.statusCode).toBe(400);
      expect(missingSite.json().error.code).toBe('INVALID_SITE_ID');

      // Reject newly assigning inactive (PLANNED) site
      const inactiveRes = await f.hit(f.adminCookie, 'PATCH', `/api/v1/users/${supId}`, {
        assignedSiteIds: [f.siteA.id, f.inactiveSite.id],
      });
      expect(inactiveRes.statusCode).toBe(409);
      expect(inactiveRes.json().error.code).toBe('INACTIVE_SITE');

      // Reject non-empty assignedSiteIds for non-supervisor roles
      for (const role of ['ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_MANAGER', 'VIEWER'] as const) {
        const res = await f.hit(f.adminCookie, 'POST', '/api/v1/users', {
          name: `Bad ${role}`,
          email: `bad-${role.toLowerCase()}@sitestock.test`,
          password: 'Valid!2026',
          role,
          assignedSiteIds: [f.siteA.id],
        });
        expect(res.statusCode, `${role} should reject assignedSiteIds`).toBe(400);
        expect(res.json().error.code).toBe('SITE_ASSIGNMENT_NOT_ALLOWED');
      }

      // Clear assignments
      const cleared = await f.hit(f.adminCookie, 'PATCH', `/api/v1/users/${supId}`, {
        assignedSiteIds: [],
      });
      expect(cleared.statusCode).toBe(200);
      expect(cleared.json().assignedSiteIds).toEqual([]);

      // Re-assign then change role away from SITE_SUPERVISOR -> automatically clears assignments
      await f.hit(f.adminCookie, 'PATCH', `/api/v1/users/${supId}`, {
        assignedSiteIds: [f.siteA.id],
      });
      const promoted = await f.hit(f.adminCookie, 'PATCH', `/api/v1/users/${supId}`, {
        role: 'VIEWER',
      });
      expect(promoted.statusCode).toBe(200);
      expect(promoted.json().assignedSiteIds).toEqual([]);
    } finally {
      await f.app.close();
    }
  });

  it('enforces strict site-level read/write isolation, prevents leakage on omitted filters & reports, and applies assignment changes immediately to active sessions', async () => {
    const f = await setupSiteAssignmentFixture();
    try {
      // Create SITE_SUPERVISOR assigned ONLY to siteA and siteA2
      const supRes = await f.hit(f.adminCookie, 'POST', '/api/v1/users', {
        name: 'Alpha Supervisor',
        email: 'alpha@sitestock.test',
        password: 'Super!2026',
        role: 'SITE_SUPERVISOR',
        assignedSiteIds: [f.siteA.id, f.siteA2.id],
      });
      expect(supRes.statusCode).toBe(201);
      const supId = supRes.json().id as string;

      const loginRes = await f.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'alpha@sitestock.test', password: 'Super!2026' },
      });
      expect(loginRes.statusCode).toBe(200);
      expect(loginRes.json().user.assignedSiteIds).toEqual([f.siteA.id, f.siteA2.id]);
      const supCookie = String(loginRes.headers['set-cookie']).split(';')[0] ?? '';

      // --- Assigned sites & records succeed (omitted filters NEVER leak Site B or WH) ---
      const sitesList = await f.hit(supCookie, 'GET', '/api/v1/sites');
      expect(sitesList.statusCode).toBe(200);
      expect(
        sitesList
          .json()
          .data.map((s: { id: string }) => s.id)
          .sort(),
      ).toEqual([f.siteA.id, f.siteA2.id].sort());
      expect((await f.hit(supCookie, 'GET', `/api/v1/sites/${f.siteA.id}`)).statusCode).toBe(200);
      expect((await f.hit(supCookie, 'GET', `/api/v1/sites/${f.siteB.id}`)).statusCode).toBe(403);

      const balances = await f.hit(supCookie, 'GET', '/api/v1/inventory/balances?limit=50');
      expect(balances.statusCode).toBe(200);
      expect(
        balances
          .json()
          .data.every(
            (b: { locationType: string; locationId: string }) =>
              b.locationType === 'SITE' &&
              (b.locationId === f.siteA.id || b.locationId === f.siteA2.id),
          ),
      ).toBe(true);
      expect(
        (await f.hit(supCookie, 'GET', `/api/v1/inventory/balances?siteId=${f.siteB.id}`))
          .statusCode,
      ).toBe(403);
      expect(
        (await f.hit(supCookie, 'GET', `/api/v1/inventory/balances?locationType=WAREHOUSE`))
          .statusCode,
      ).toBe(403);
      expect(
        (
          await f.hit(
            supCookie,
            'GET',
            `/api/v1/inventory/balances/${f.trfToB.destinationBalance.id}`,
          )
        ).statusCode,
      ).toBe(403);

      const movements = await f.hit(supCookie, 'GET', '/api/v1/inventory/movements?limit=50');
      expect(movements.statusCode).toBe(200);
      expect(movements.rawPayload.toString('utf8')).not.toContain(f.siteB.id);
      expect(movements.rawPayload.toString('utf8')).not.toContain(f.wh.id);

      const transfers = await f.hit(supCookie, 'GET', '/api/v1/inventory/transfers?limit=50');
      expect(transfers.statusCode).toBe(200);
      expect(transfers.json().data.map((t: { id: string }) => t.id)).toEqual([
        f.trfAtoA2.transfer.id,
      ]);
      expect(
        (await f.hit(supCookie, 'GET', `/api/v1/inventory/transfers/${f.trfToB.transfer.id}`))
          .statusCode,
      ).toBe(403);
      expect(
        (await f.hit(supCookie, 'GET', `/api/v1/inventory/transfers/${f.trfToA.transfer.id}`))
          .statusCode,
      ).toBe(403);

      // Consumptions, returns, wastages: assigned site allowed, unassigned site blocked
      expect(
        (await f.hit(supCookie, 'GET', '/api/v1/inventory/consumptions'))
          .json()
          .data.map((c: { id: string }) => c.id),
      ).toEqual([f.conA.id]);
      expect(
        (await f.hit(supCookie, 'GET', `/api/v1/inventory/consumptions/${f.conB.id}`)).statusCode,
      ).toBe(403);
      expect(
        (await f.hit(supCookie, 'GET', '/api/v1/inventory/returns'))
          .json()
          .data.map((r: { id: string }) => r.id),
      ).toEqual([f.retA.id]);
      expect(
        (await f.hit(supCookie, 'GET', `/api/v1/inventory/returns/${f.retB.id}`)).statusCode,
      ).toBe(403);
      expect(
        (await f.hit(supCookie, 'GET', '/api/v1/inventory/wastages'))
          .json()
          .data.map((w: { id: string }) => w.id),
      ).toEqual([f.wasA.id]);
      expect(
        (await f.hit(supCookie, 'GET', `/api/v1/inventory/wastages/${f.wasB.id}`)).statusCode,
      ).toBe(403);

      // POs & GRNs: only assigned site destinations visible
      const poList = await f.hit(supCookie, 'GET', '/api/v1/purchase-orders?limit=50');
      expect(poList.statusCode).toBe(200);
      expect(poList.json().data.map((p: { id: string }) => p.id)).toEqual([f.poA.id]);
      expect(
        (await f.hit(supCookie, 'GET', `/api/v1/purchase-orders/${f.poB.id}`)).statusCode,
      ).toBe(403);
      expect(
        (await f.hit(supCookie, 'GET', `/api/v1/purchase-orders/${f.poWh.id}`)).statusCode,
      ).toBe(403);

      const grnList = await f.hit(supCookie, 'GET', '/api/v1/goods-receipts?limit=50');
      expect(grnList.statusCode).toBe(200);
      expect(grnList.json().data.map((g: { id: string }) => g.id)).toEqual([f.grnA.id]);
      expect(
        (await f.hit(supCookie, 'GET', `/api/v1/goods-receipts/${f.grnB.id}`)).statusCode,
      ).toBe(403);

      // Permitted stock ops at assigned sites succeed; unassigned sites & warehouses return 403
      expect(
        (
          await f.hit(
            supCookie,
            'POST',
            '/api/v1/inventory/stock-out',
            {
              materialId: f.mat.id,
              locationType: 'SITE',
              locationId: f.siteA.id,
              quantity: '1.0000',
              reason: 'Allowed issue',
            },
            { 'idempotency-key': 'sup-ok-out' },
          )
        ).statusCode,
      ).toBe(201);
      expect(
        (
          await f.hit(
            supCookie,
            'POST',
            '/api/v1/inventory/stock-out',
            {
              materialId: f.mat.id,
              locationType: 'SITE',
              locationId: f.siteB.id,
              quantity: '1.0000',
              reason: 'Blocked issue',
            },
            { 'idempotency-key': 'sup-bad-out-b' },
          )
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await f.hit(
            supCookie,
            'POST',
            '/api/v1/inventory/stock-out',
            {
              materialId: f.mat.id,
              locationType: 'WAREHOUSE',
              locationId: f.wh.id,
              quantity: '1.0000',
              reason: 'Blocked WH issue',
            },
            { 'idempotency-key': 'sup-bad-out-wh' },
          )
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await f.hit(
            supCookie,
            'POST',
            '/api/v1/inventory/consumptions',
            {
              siteId: f.siteA.id,
              consumptionDate: '2026-12-22',
              items: [{ materialId: f.mat.id, unit: 'bag', consumedQuantity: '1.0000' }],
            },
            { 'idempotency-key': 'sup-ok-con' },
          )
        ).statusCode,
      ).toBe(201);
      expect(
        (
          await f.hit(
            supCookie,
            'POST',
            '/api/v1/inventory/consumptions',
            {
              siteId: f.siteB.id,
              consumptionDate: '2026-12-22',
              items: [{ materialId: f.mat.id, unit: 'bag', consumedQuantity: '1.0000' }],
            },
            { 'idempotency-key': 'sup-bad-con-b' },
          )
        ).statusCode,
      ).toBe(403);

      // Reports: scoped site reports contain ONLY siteA/siteA2 (zero Site B); exports & dashboard remain 403
      expect((await f.hit(supCookie, 'GET', '/api/v1/dashboard/summary')).statusCode).toBe(403);
      expect((await f.hit(supCookie, 'GET', '/api/v1/dashboard/site-stock')).statusCode).toBe(403);
      expect((await f.hit(supCookie, 'GET', '/api/v1/reports/stock-summary')).statusCode).toBe(403);
      expect((await f.hit(supCookie, 'GET', '/api/v1/reports/warehouse-stock')).statusCode).toBe(
        403,
      );
      expect(
        (await f.hit(supCookie, 'GET', '/api/v1/reports/site-stock/export?format=csv')).statusCode,
      ).toBe(403);
      expect(
        (await f.hit(supCookie, 'GET', '/api/v1/reports/material-consumption/export?format=xlsx'))
          .statusCode,
      ).toBe(403);

      for (const reportUrl of [
        '/api/v1/reports/site-stock?limit=50',
        '/api/v1/reports/material-consumption?limit=50',
        '/api/v1/reports/returns-wastage?limit=50',
        '/api/v1/reports/purchases-goods-receipts?limit=50',
        '/api/v1/reports/stock-movements?limit=50',
      ]) {
        const res = await f.hit(supCookie, 'GET', reportUrl);
        expect(res.statusCode, `SUP GET ${reportUrl}`).toBe(200);
        const body = res.rawPayload.toString('utf8');
        expect(body, `${reportUrl} must not leak Site B`).not.toContain('SITE-BETA');
        expect(body, `${reportUrl} must not leak Site B id`).not.toContain(f.siteB.id);
      }

      // Unassigned filter on reports returns 403
      expect(
        (await f.hit(supCookie, 'GET', `/api/v1/reports/site-stock?siteId=${f.siteB.id}`))
          .statusCode,
      ).toBe(403);
      expect(
        (await f.hit(supCookie, 'GET', `/api/v1/reports/stock-movements?warehouseId=${f.wh.id}`))
          .statusCode,
      ).toBe(403);

      // --- Immediate effect on already-authenticated active session ---
      // Admin switches supervisor from [siteA, siteA2] -> [siteB] WITHOUT re-login
      await f.hit(f.adminCookie, 'PATCH', `/api/v1/users/${supId}`, {
        assignedSiteIds: [f.siteB.id],
      });
      expect((await f.hit(supCookie, 'GET', `/api/v1/sites/${f.siteA.id}`)).statusCode).toBe(403);
      expect((await f.hit(supCookie, 'GET', `/api/v1/sites/${f.siteB.id}`)).statusCode).toBe(200);

      // Admin clears assignments -> immediately blocked everywhere
      await f.hit(f.adminCookie, 'PATCH', `/api/v1/users/${supId}`, {
        assignedSiteIds: [],
      });
      expect((await f.hit(supCookie, 'GET', '/api/v1/sites')).statusCode).toBe(403);
      expect((await f.hit(supCookie, 'GET', `/api/v1/sites/${f.siteB.id}`)).statusCode).toBe(403);
    } finally {
      await f.app.close();
    }
  });
});
