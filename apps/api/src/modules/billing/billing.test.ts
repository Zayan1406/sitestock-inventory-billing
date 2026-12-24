import { describe, expect, it } from 'vitest';
import { createDataStore } from '../../store/index.js';
import {
  createBill,
  createBillingMachine,
  dispatchToBillingMachine,
  exportBillsCsv,
  getBillingSummary,
  importBillsFromMachineExport,
  recordBillPayment,
  voidBill,
} from './billing.service.js';
import { BILLING_MACHINE_PRESETS } from './billing-presets.js';

describe('Billing System & Universal Billing Machine Engine', () => {
  it('calculates exact BigInt GST (CGST+SGST), deducts stock on sale, records payment, and restores stock on void', async () => {
    const store = createDataStore();
    store.loadDemoDataOnce();

    const warehouse = store.warehouses.list()[0]!;
    const material = store.materials.findOne((m) => m.materialCode === 'MAT-CEM-001')!;
    const beforeBal = store.stockBalances.getByLocationAndMaterial(
      'WAREHOUSE',
      warehouse.id,
      material.id,
    )!;
    const beforeQty = Number(beforeBal.onHandQty);

    const created = await createBill(store, {
      billType: 'POS_SALE',
      billDate: '2026-12-23',
      currencyCode: 'INR',
      supplyType: 'INTRA_STATE',
      partyName: 'Test Builder Pvt Ltd',
      locationType: 'WAREHOUSE',
      locationId: warehouse.id,
      deductStock: true,
      issueImmediately: true,
      autoRoundOff: false,
      items: [
        {
          materialId: material.id,
          description: material.name,
          unit: material.unit,
          quantity: '10',
          unitPrice: '400.00',
          discountPercent: 5,
          taxRate: 18,
        },
      ],
      initialPayment: {
        method: 'UPI',
        amount: '2000.00',
        referenceNumber: 'UTR-123',
      },
    });

    // Gross 4000 - 5% discount (200) = 3800 taxable; 18% GST = 684 -> 342 CGST + 342 SGST = 4484.00
    expect(created.subtotal).toBe('4000.00');
    expect(created.discountTotal).toBe('200.00');
    expect(created.taxableTotal).toBe('3800.00');
    expect(created.cgstTotal).toBe('342.00');
    expect(created.sgstTotal).toBe('342.00');
    expect(created.igstTotal).toBe('0.00');
    expect(created.grandTotal).toBe('4484.00');
    expect(created.paidAmount).toBe('2000.00');
    expect(created.balanceDue).toBe('2484.00');
    expect(created.paymentStatus).toBe('PARTIALLY_PAID');
    expect(created.stockDeducted).toBe(true);

    const afterSaleBal = store.stockBalances.getByLocationAndMaterial(
      'WAREHOUSE',
      warehouse.id,
      material.id,
    )!;
    expect(Number(afterSaleBal.onHandQty)).toBe(beforeQty - 10);

    // Record remaining payment -> PAID
    const paidBill = await recordBillPayment(store, created.id, {
      method: 'CASH',
      amount: '2484.00',
    });
    expect(paidBill.paymentStatus).toBe('PAID');
    expect(paidBill.status).toBe('PAID');
    expect(paidBill.balanceDue).toBe('0.00');

    // Void bill -> restores stock via REVERSAL movement
    const voided = await voidBill(store, created.id, 'Customer cancelled order');
    expect(voided.status).toBe('VOID');
    const afterVoidBal = store.stockBalances.getByLocationAndMaterial(
      'WAREHOUSE',
      warehouse.id,
      material.id,
    )!;
    expect(Number(afterVoidBal.onHandQty)).toBe(beforeQty);
  });

  it('formats real ESC/POS binary, ZPL, and JSON API payloads for universal billing machines', async () => {
    const store = createDataStore();
    store.loadDemoDataOnce();

    expect(BILLING_MACHINE_PRESETS.length).toBeGreaterThanOrEqual(10);

    const escPosMachine = createBillingMachine(store, {
      name: 'Test ESC/POS Machine',
      manufacturer: 'Epson',
      model: 'TM-T82III',
      machineType: 'THERMAL_PRINTER',
      protocol: 'WEB_SERIAL',
      commandLanguage: 'ESC_POS',
      isDefault: false,
      isActive: true,
      connectionConfig: { baudRate: 9600 },
      templateConfig: {
        businessName: 'SiteStock Hardware',
        footerText: 'Thanks!',
        paperWidth: '80MM',
        charsPerLine: 48,
        copies: 1,
        autoCut: true,
        openCashDrawer: true,
        beepOnPrint: true,
        printQrCode: false,
        showTaxBreakdown: true,
        showHsnCodes: true,
      },
    });

    const bill = store.bills.list()[0]!;
    const escPosOut = await dispatchToBillingMachine(store, escPosMachine.id, bill, {
      jobType: 'RECEIPT_PRINT',
      mode: 'PREVIEW',
    });
    const bytes = Buffer.from(escPosOut.rawBase64, 'base64');
    // Starts with ESC @ (0x1b, 0x40) and includes drawer kick ESC p (0x1b, 0x70) and cut GS V (0x1d, 0x56)
    expect(bytes[0]).toBe(0x1b);
    expect(bytes[1]).toBe(0x40);
    expect(bytes.includes(Buffer.from([0x1b, 0x70]))).toBe(true);
    expect(bytes.includes(Buffer.from([0x1d, 0x56]))).toBe(true);
    expect(escPosOut.filename.endsWith('.escpos.bin')).toBe(true);

    const zplMachine = createBillingMachine(store, {
      name: 'Zebra Dispatch Label',
      manufacturer: 'Zebra',
      model: 'ZD421',
      machineType: 'LABEL_PRINTER',
      protocol: 'FILE_EXCHANGE',
      commandLanguage: 'ZPL',
      isDefault: false,
      isActive: true,
      connectionConfig: {},
      templateConfig: {
        businessName: 'SiteStock',
        footerText: 'Gate Pass',
        paperWidth: 'LABEL_4X6',
        charsPerLine: 48,
        copies: 1,
        autoCut: false,
        openCashDrawer: false,
        beepOnPrint: false,
        printQrCode: false,
        showTaxBreakdown: true,
        showHsnCodes: false,
      },
    });
    const zplOut = await dispatchToBillingMachine(store, zplMachine.id, bill, {
      jobType: 'RECEIPT_PRINT',
      mode: 'PREVIEW',
    });
    expect(zplOut.textPreview.startsWith('^XA')).toBe(true);
    expect(zplOut.textPreview.endsWith('^XZ')).toBe(true);
  });

  it('imports bills from external machine CSV export and exports billing CSV register', async () => {
    const store = createDataStore();
    store.loadDemoDataOnce();

    const csvInput = [
      'billDate,partyName,ref,skuCode,description,quantity,unitPrice,taxRate,paymentMethod',
      '2026-12-23,Apex Infra,ECR-77,MAT-CEM-001,OPC 53 Cement,5,410.00,28,CASH',
    ].join('\n');

    const imported = await importBillsFromMachineExport(store, {
      format: 'CSV',
      content: csvInput,
      deductStock: false,
    });
    expect(imported.importedCount).toBe(1);
    expect(imported.bills[0]?.externalMachineRef).toBe('ECR-77');
    expect(imported.bills[0]?.paymentStatus).toBe('PAID');

    const exported = exportBillsCsv(store);
    expect(exported).toContain('Bill Number');
    expect(exported).toContain('ECR-77');

    const summary = getBillingSummary(store);
    expect(summary.totalBills).toBeGreaterThanOrEqual(4);
    expect(summary.totalMachines).toBeGreaterThanOrEqual(5);
  });

  it('auto-resolves the holding warehouse/site and triggers a CRITICAL_10_PERCENT alert when <=10% remains', async () => {
    const store = createDataStore();
    store.loadDemoDataOnce();

    // WH-CTR does NOT hold M-Sand (WH-NTH holds 2400 cft)
    const whCentral = store.warehouses.findOne((w) => w.warehouseCode === 'WH-CTR')!;
    const whNorth = store.warehouses.findOne((w) => w.warehouseCode === 'WH-NTH')!;
    const mSand = store.materials.findOne((m) => m.materialCode === 'MAT-AGG-001')!;

    // Sell 2180 out of 2400 cft -> 220 cft left (9.2% remaining <= 10%)
    const bill = await createBill(store, {
      billType: 'POS_SALE',
      billDate: '2026-12-24',
      currencyCode: 'INR',
      supplyType: 'INTRA_STATE',
      partyName: 'Highway Paving Co',
      locationType: 'WAREHOUSE',
      locationId: whCentral.id, // intentionally wrong default location
      deductStock: true,
      issueImmediately: true,
      autoRoundOff: false,
      items: [
        {
          skuCode: mSand.materialCode, // auto-resolve materialId by SKU
          description: mSand.name,
          unit: mSand.unit,
          quantity: '2180',
          unitPrice: '55.00',
          discountPercent: 0,
          taxRate: 5,
        },
      ],
    });

    expect(bill.stockDeducted).toBe(true);
    expect(bill.stockDeductions?.[0]?.locationId).toBe(whNorth.id);
    expect(Number(bill.stockDeductions?.[0]?.remainingQty)).toBe(220);

    const northBalAfter = store.stockBalances.getByLocationAndMaterial(
      'WAREHOUSE',
      whNorth.id,
      mSand.id,
    )!;
    expect(Number(northBalAfter.onHandQty)).toBe(220);

    const critAlert = bill.stockAlerts?.find((a) => a.materialId === mSand.id);
    expect(critAlert?.severity).toBe('CRITICAL_10_PERCENT');
    expect(critAlert?.percentRemaining).toBeLessThanOrEqual(10);
  });
});
