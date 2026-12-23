import { describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { parseApiEnv } from '../../config/env.js';
import { createDataStore } from '../../store/index.js';
import { attachTestAuth } from '../../test/auth-test-helper.js';
import { parseCsvRfc4180, parseXlsxWorkbook } from './export-file-parsers.test-helper.js';
import {
  buildCsvBuffer,
  buildXlsxBuffer,
  neutralizeFormula,
  type ExportTablePayload,
} from './reports-export.service.js';

async function createTestApp() {
  const store = createDataStore();
  const app = await buildApp(parseApiEnv({ NODE_ENV: 'test', LOAD_DEMO_DATA: 'false' }), {
    store,
  });
  attachTestAuth(app, store, 'ADMIN');
  return { app, store };
}

describe('Reports CSV and Excel export (/api/v1/reports/*/export)', () => {
  it('neutralizes formula injection across CSV and XLSX including leading whitespace, tabs, CR, quotes, commas, newlines, and Unicode', async () => {
    expect(neutralizeFormula('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(neutralizeFormula('+1+2')).toBe("'+1+2");
    expect(neutralizeFormula('-1+2')).toBe("'-1+2");
    expect(neutralizeFormula('@cmd')).toBe("'@cmd");
    expect(neutralizeFormula('\t=1')).toBe("'\t=1");
    expect(neutralizeFormula('\r=1')).toBe("'\r=1");
    expect(neutralizeFormula('   =HYPERLINK("x")')).toBe('\'   =HYPERLINK("x")');
    expect(neutralizeFormula('OPC 53 Cement')).toBe('OPC 53 Cement');
    expect(neutralizeFormula('125.5000')).toBe('125.5000');

    const payload: ExportTablePayload = {
      slug: 'stock-summary',
      title: 'Security Test Report',
      sheetName: 'Security Test',
      headers: ['Code', 'Text', 'Quantity', 'Value', 'Count'],
      columnWidths: [14, 40, 16, 16, 10],
      filters: { q: 'special' },
      rows: [
        ['F1', '=SUM(A1), "Quoted" सीमेंट ₹', '12.3456', 'Unavailable', 1],
        ['F2', '   +LeadingSpace\nLine2', '0.0001', '9999999999999.99', 2],
        ['F3', '\t@TabFormula\r\nLineB', '100.0000', '0.00', 3],
        ['F4', '-MinusAttack', '5.2500', '10.50', 4],
      ],
    };

    const generatedAt = '2026-12-22T12:00:00.000Z';
    const csvBuf = buildCsvBuffer(payload, generatedAt);
    expect(csvBuf.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf])); // UTF-8 BOM
    const csvRows = parseCsvRfc4180(csvBuf);
    expect(csvRows[5]).toEqual(payload.headers);
    expect(csvRows.slice(6)).toEqual([
      ['F1', '\'=SUM(A1), "Quoted" सीमेंट ₹', '12.3456', 'Unavailable', '1'],
      ['F2', "'   +LeadingSpace\nLine2", '0.0001', '9999999999999.99', '2'],
      ['F3', "'\t@TabFormula\r\nLineB", '100.0000', '0.00', '3'],
      ['F4', "'-MinusAttack", '5.2500', '10.50', '4'],
    ]);

    const xlsxBuf = await buildXlsxBuffer(payload, generatedAt);
    const wb = parseXlsxWorkbook(xlsxBuf);
    expect(wb.sheetNames).toEqual(['Security Test']);
    const headerIdx = wb.rows.findIndex((r) => r[0]?.value === 'Code');
    expect(headerIdx).toBeGreaterThanOrEqual(0);
    expect(wb.rows[headerIdx]?.map((c) => c.value)).toEqual(payload.headers);

    const dataRows = wb.rows.slice(headerIdx + 1);
    expect(dataRows).toHaveLength(4);
    expect(dataRows[0]?.[1]?.value).toBe('\'=SUM(A1), "Quoted" सीमेंट ₹');
    expect(dataRows[1]?.[1]?.value).toBe("'   +LeadingSpace\nLine2");
    expect(dataRows[2]?.[1]?.value).toBe("'\t@TabFormula\r\nLineB");
    expect(dataRows[3]?.[1]?.value).toBe("'-MinusAttack");

    // Verify exact decimals & big monetary values remain STRING cells in Excel (never floats)
    expect(dataRows[0]?.[2]).toMatchObject({ type: 's', value: '12.3456' });
    expect(dataRows[1]?.[3]).toMatchObject({ type: 's', value: '9999999999999.99' });
    expect(dataRows[0]?.[3]).toMatchObject({ type: 's', value: 'Unavailable' });
    // Integer count remains numeric
    expect(dataRows[0]?.[4]?.value).toBe('1');
  });

  it('exports valid parsed empty CSV and XLSX workbooks for all 7 reports', async () => {
    const { app } = await createTestApp();
    try {
      const specs = [
        { slug: 'stock-summary', sheet: 'Stock Summary', header0: 'Material Code' },
        { slug: 'warehouse-stock', sheet: 'Warehouse Stock', header0: 'Warehouse Code' },
        { slug: 'site-stock', sheet: 'Site Stock', header0: 'Site Code' },
        { slug: 'material-consumption', sheet: 'Material Consumption', header0: 'Site Code' },
        { slug: 'returns-wastage', sheet: 'Returns & Wastage', header0: 'Site Code' },
        { slug: 'purchases-goods-receipts', sheet: 'Purchases & GRNs', header0: 'PO Number' },
        { slug: 'stock-movements', sheet: 'Stock Movements', header0: 'Timestamp' },
      ];

      for (const spec of specs) {
        const csvRes = await app.inject({
          method: 'GET',
          url: `/api/v1/reports/${spec.slug}/export?format=csv`,
        });
        expect(csvRes.statusCode).toBe(200);
        expect(csvRes.headers['content-type']).toBe('text/csv; charset=utf-8');
        expect(csvRes.headers['content-disposition']).toMatch(
          new RegExp(`^attachment; filename="${spec.slug}-\\d{4}-\\d{2}-\\d{2}\\.csv"$`),
        );
        expect(csvRes.headers['x-content-type-options']).toBe('nosniff');
        const csvRows = parseCsvRfc4180(csvRes.rawPayload);
        expect(csvRows[2]?.[0]).toBe('Storage Mode: In-Memory Demo');
        expect(csvRows[5]?.[0]).toBe(spec.header0);
        expect(csvRows.slice(6)).toHaveLength(0);

        const xlsxRes = await app.inject({
          method: 'GET',
          url: `/api/v1/reports/${spec.slug}/export?format=xlsx`,
        });
        expect(xlsxRes.statusCode).toBe(200);
        expect(xlsxRes.headers['content-type']).toBe(
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        );
        expect(xlsxRes.headers['content-disposition']).toMatch(
          new RegExp(`^attachment; filename="${spec.slug}-\\d{4}-\\d{2}-\\d{2}\\.xlsx"$`),
        );
        const wb = parseXlsxWorkbook(xlsxRes.rawPayload);
        expect(wb.sheetNames).toEqual([spec.sheet]);
        const headerIdx = wb.rows.findIndex((r) => r[0]?.value === spec.header0);
        expect(headerIdx).toBeGreaterThanOrEqual(0);
        expect(wb.rows.slice(headerIdx + 1)).toHaveLength(0);
      }
    } finally {
      await app.close();
    }
  });

  it('reconciles parsed CSV and XLSX contents with exact decimals, unavailable valuation, currencies, and deduplicated transfers/returns', async () => {
    const { app, store } = await createTestApp();
    try {
      const cat = store.materialCategories.create({ name: 'Civil', isActive: true });
      const mat = store.materials.create({
        materialCode: 'EXP-CEM',
        name: '=HYPERLINK("http://evil.example","Cement")',
        categoryId: cat.id,
        unit: 'bag',
        isActive: true,
      });
      const uncosted = store.materials.create({
        materialCode: 'EXP-NC',
        name: '+Uncosted Sand',
        categoryId: cat.id,
        unit: 'cft',
        isActive: true,
      });
      const wh = store.warehouses.create({
        warehouseCode: 'WH-EXP',
        name: 'Main Yard',
        address: 'Plot 1',
        isActive: true,
      });
      const site = store.sites.create({
        siteCode: 'SITE-EXP',
        name: 'Site Alpha',
        address: 'Plot 2',
        status: 'ACTIVE',
      });
      const sup = store.suppliers.create({
        supplierCode: 'SUP-EXP',
        name: '@Vendor Corp',
        phone: '+91-90000-00001',
        isActive: true,
      });

      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'exp-in-1' },
        payload: {
          materialId: mat.id,
          locationType: 'WAREHOUSE',
          locationId: wh.id,
          quantity: '100.2500',
          unitCost: '385.9473',
          reason: 'Initial stock',
        },
      });
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'exp-in-nc' },
        payload: {
          materialId: uncosted.id,
          locationType: 'WAREHOUSE',
          locationId: wh.id,
          quantity: '20.0000',
          reason: 'Donation without cost',
        },
      });
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/transfers',
        headers: { 'idempotency-key': 'exp-trf-1' },
        payload: {
          materialId: mat.id,
          quantity: '25.5000',
          sourceLocationType: 'WAREHOUSE',
          sourceLocationId: wh.id,
          destinationLocationType: 'SITE',
          destinationLocationId: site.id,
          reason: 'Site dispatch',
        },
      });
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/returns',
        headers: { 'idempotency-key': 'exp-ret-1' },
        payload: {
          sourceSiteId: site.id,
          destinationWarehouseId: wh.id,
          returnDate: '2026-12-18',
          reason: 'EXCESS_MATERIAL',
          items: [{ materialId: mat.id, returnedQuantity: '5.2500' }],
        },
      });

      const poRes = await app.inject({
        method: 'POST',
        url: '/api/v1/purchase-orders',
        payload: {
          supplierId: sup.id,
          destinationLocationType: 'WAREHOUSE',
          destinationLocationId: wh.id,
          orderDate: '2026-12-10',
          currencyCode: 'USD',
          items: [
            { materialId: mat.id, unit: 'bag', orderedQuantity: '10.0000', unitCost: '5.25' },
          ],
        },
      });
      expect(poRes.statusCode).toBe(201);

      // Stock Summary parsed CSV & XLSX
      const ssCsvRows = parseCsvRfc4180(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/stock-summary/export?format=csv&sort=materialCode&order=asc',
          })
        ).rawPayload,
      ).slice(6);
      expect(ssCsvRows).toHaveLength(2);
      expect(ssCsvRows[0]?.[1]).toBe('\'=HYPERLINK("http://evil.example","Cement")');
      expect(ssCsvRows[0]?.[3]).toBe('100.2500');
      expect(ssCsvRows[0]?.[7]).toBe('385.9473');
      expect(ssCsvRows[1]?.[1]).toBe("'+Uncosted Sand");
      expect(ssCsvRows[1]?.[7]).toBe('Unavailable');
      expect(ssCsvRows[1]?.[8]).toBe('Unavailable');

      const ssWb = parseXlsxWorkbook(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/stock-summary/export?format=xlsx&sort=materialCode&order=asc',
          })
        ).rawPayload,
      );
      const ssHdrIdx = ssWb.rows.findIndex((r) => r[0]?.value === 'Material Code');
      const ssXlsxData = ssWb.rows.slice(ssHdrIdx + 1);
      expect(ssXlsxData).toHaveLength(2);
      expect(ssXlsxData[0]?.[3]).toMatchObject({ type: 's', value: '100.2500' });
      expect(ssXlsxData[0]?.[7]).toMatchObject({ type: 's', value: '385.9473' });
      expect(ssXlsxData[1]?.[8]).toMatchObject({ type: 's', value: 'Unavailable' });

      // Purchases & GRNs parsed XLSX preserves currency and neutralizes supplier
      const poWb = parseXlsxWorkbook(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/purchases-goods-receipts/export?format=xlsx',
          })
        ).rawPayload,
      );
      const poHdrIdx = poWb.rows.findIndex((r) => r[0]?.value === 'PO Number');
      const poRow = poWb.rows[poHdrIdx + 1]!;
      expect(poRow[2]?.value).toBe("'@Vendor Corp");
      expect(poRow[9]?.value).toBe('USD');
      expect(poRow[10]).toMatchObject({ type: 's', value: '52.50' });

      // Stock Movements parsed CSV & XLSX: paired transfer & return appear ONCE each
      const trfCsvRows = parseCsvRfc4180(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/stock-movements/export?format=csv&activityType=TRANSFER',
          })
        ).rawPayload,
      ).slice(6);
      expect(trfCsvRows).toHaveLength(1);
      expect(trfCsvRows[0]?.[5]).toBe('25.5000');

      const retWb = parseXlsxWorkbook(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/stock-movements/export?format=xlsx&activityType=RETURN',
          })
        ).rawPayload,
      );
      const retHdrIdx = retWb.rows.findIndex((r) => r[0]?.value === 'Timestamp');
      const retData = retWb.rows.slice(retHdrIdx + 1);
      expect(retData).toHaveLength(1);
      expect(retData[0]?.[5]).toMatchObject({ type: 's', value: '5.2500' });
    } finally {
      await app.close();
    }
  });

  it('exports ALL 105 matching records beyond a single pagination page in both CSV and XLSX', async () => {
    const { app, store } = await createTestApp();
    try {
      const cat = store.materialCategories.create({ name: 'Bulk', isActive: true });
      for (let i = 1; i <= 105; i += 1) {
        const padded = String(i).padStart(3, '0');
        store.materials.create({
          materialCode: `BULK-${padded}`,
          name: `Bulk Material ${padded}`,
          categoryId: cat.id,
          unit: 'piece',
          isActive: true,
        });
      }

      const csvRows = parseCsvRfc4180(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/stock-summary/export?format=csv&includeZeroStock=true&sort=materialCode&order=asc&page=1&limit=2',
          })
        ).rawPayload,
      ).slice(6);
      expect(csvRows).toHaveLength(105);
      expect(csvRows[0]?.[0]).toBe('BULK-001');
      expect(csvRows[104]?.[0]).toBe('BULK-105');

      const xlsxWb = parseXlsxWorkbook(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/stock-summary/export?format=xlsx&includeZeroStock=true&sort=materialCode&order=asc&page=1&limit=2',
          })
        ).rawPayload,
      );
      const hdrIdx = xlsxWb.rows.findIndex((r) => r[0]?.value === 'Material Code');
      const xlsxRows = xlsxWb.rows.slice(hdrIdx + 1);
      expect(xlsxRows).toHaveLength(105);
      expect(xlsxRows[0]?.[0]?.value).toBe('BULK-001');
      expect(xlsxRows[104]?.[0]?.value).toBe('BULK-105');

      // Filter preserved on export (search BULK-10 -> BULK-100..BULK-105 = 6 rows)
      const filteredRows = parseCsvRfc4180(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/stock-summary/export?format=csv&includeZeroStock=true&q=BULK-10',
          })
        ).rawPayload,
      ).slice(6);
      expect(filteredRows).toHaveLength(6);
    } finally {
      await app.close();
    }
  });

  it('rejects invalid format, date range, location filters, and unknown IDs', async () => {
    const { app, store } = await createTestApp();
    try {
      const wh = store.warehouses.create({
        warehouseCode: 'WH-1',
        name: 'W1',
        address: 'A',
        isActive: true,
      });
      const site = store.sites.create({
        siteCode: 'SITE-1',
        name: 'S1',
        address: 'B',
        status: 'ACTIVE',
      });

      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/stock-summary/export?format=pdf',
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/material-consumption/export?format=csv&fromDate=2026-12-20&toDate=2026-12-01',
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: `/api/v1/reports/stock-movements/export?format=xlsx&warehouseId=${wh.id}&siteId=${site.id}`,
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/warehouse-stock/export?format=csv&warehouseId=00000000-0000-4000-8000-000000000999',
          })
        ).statusCode,
      ).toBe(404);
    } finally {
      await app.close();
    }
  });
});
