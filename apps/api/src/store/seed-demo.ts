import { randomUUID } from 'node:crypto';
import type { LocationType, MeasurementUnit } from '@inventory/shared';
import type { StockLedgerBackingStore } from './in-memory-stock.js';
import type {
  Bill,
  BillingMachine,
  CrudRepository,
  Material,
  MaterialCategory,
  PrintJob,
  Site,
  Supplier,
  Warehouse,
} from './types.js';

interface SeedTargets {
  readonly materialCategories: CrudRepository<MaterialCategory>;
  readonly materials: CrudRepository<Material>;
  readonly suppliers: CrudRepository<Supplier>;
  readonly warehouses: CrudRepository<Warehouse>;
  readonly sites: CrudRepository<Site>;
  readonly stockLedger: StockLedgerBackingStore;
  readonly bills?: CrudRepository<Bill>;
  readonly billingMachines?: CrudRepository<BillingMachine>;
  readonly printJobs?: CrudRepository<PrintJob>;
}

interface OpeningStockSeed {
  readonly locationType: LocationType;
  readonly locationId: string;
  readonly materialId: string;
  readonly unit: MeasurementUnit;
  readonly quantity: string;
  readonly unitCost: string;
  readonly note: string;
}

/**
 * Seeds realistic construction master data and matching opening stock ledger records.
 *
 * IMPORTANT: Each material has a single explicit base unit. No universal density-based
 * conversion between weight (kg, metric_tonne) and volume (cft, m3, litre) is assumed.
 */
export function seedDemoData(targets: SeedTargets): void {
  const catCement = targets.materialCategories.create({
    name: 'Cement & Binders',
    description: 'OPC, PPC, and specialty binding materials',
    isActive: true,
  });
  const catSteel = targets.materialCategories.create({
    name: 'Steel & Reinforcement',
    description: 'TMT rebars, structural steel, and binding wire',
    isActive: true,
  });
  const catAggregates = targets.materialCategories.create({
    name: 'Aggregates & Sand',
    description: 'Manufactured sand, river sand, and crushed stone aggregates',
    isActive: true,
  });
  const catMasonry = targets.materialCategories.create({
    name: 'Bricks & Blocks',
    description: 'AAC blocks, clay bricks, and solid concrete blocks',
    isActive: true,
  });
  const catPaints = targets.materialCategories.create({
    name: 'Paints & Chemicals',
    description: 'Primers, coatings, admixtures, and sealants',
    isActive: true,
  });
  const catFinishes = targets.materialCategories.create({
    name: 'Flooring & Waterproofing',
    description: 'Vitrified tiles, membranes, and finishing sheets',
    isActive: true,
  });
  const catPlumbing = targets.materialCategories.create({
    name: 'Plumbing & Pipes',
    description: 'UPVC, CPVC, and drainage piping materials (sample demo data)',
    isActive: true,
  });

  // Materials spanning all 9 required units:
  // kg, metric_tonne, bag, cft, m3, piece, litre, sq_ft, sq_m
  const matOpc = targets.materials.create({
    materialCode: 'MAT-CEM-001',
    name: 'OPC 53 Grade Cement (50kg Bag)',
    categoryId: catCement.id,
    unit: 'bag',
    description: 'Tracked strictly in bags (pack unit); no auto volume conversion.',
    reorderLevel: '200.0000',
    isActive: true,
  });
  const matPpc = targets.materials.create({
    materialCode: 'MAT-CEM-002',
    name: 'PPC Cement (50kg Bag)',
    categoryId: catCement.id,
    unit: 'bag',
    description: 'Portland Pozzolana Cement for plastering and masonry works.',
    reorderLevel: '150.0000',
    isActive: true,
  });
  const matTmt = targets.materials.create({
    materialCode: 'MAT-STL-001',
    name: 'TMT Rebar Fe-500D 12mm',
    categoryId: catSteel.id,
    unit: 'metric_tonne',
    description: 'Thermo-mechanically treated reinforcement steel bars.',
    reorderLevel: '5.0000',
    isActive: true,
  });
  const matWire = targets.materials.create({
    materialCode: 'MAT-STL-002',
    name: 'Binding Wire 18 SWG',
    categoryId: catSteel.id,
    unit: 'kg',
    description: 'Annealed MS binding wire for rebar tying.',
    reorderLevel: '100.0000',
    isActive: true,
  });
  const matMSand = targets.materials.create({
    materialCode: 'MAT-AGG-001',
    name: 'M-Sand (Plaster Grade)',
    categoryId: catAggregates.id,
    unit: 'cft',
    description: 'Tracked in CFT; density varies by moisture and quarry so not auto-converted.',
    reorderLevel: '500.0000',
    isActive: true,
  });
  const matAgg20 = targets.materials.create({
    materialCode: 'MAT-AGG-002',
    name: 'Crushed Stone Aggregate 20mm',
    categoryId: catAggregates.id,
    unit: 'm3',
    description: 'Coarse aggregate tracked directly in cubic metres (m³).',
    reorderLevel: '30.0000',
    isActive: true,
  });
  const matAac = targets.materials.create({
    materialCode: 'MAT-MSN-001',
    name: 'AAC Block 600x200x150mm',
    categoryId: catMasonry.id,
    unit: 'piece',
    description: 'Autoclaved aerated concrete masonry blocks.',
    reorderLevel: '500.0000',
    isActive: true,
  });
  const matPrimer = targets.materials.create({
    materialCode: 'MAT-PNT-001',
    name: 'Exterior Acrylic Primer',
    categoryId: catPaints.id,
    unit: 'litre',
    description: 'Weather-resistant exterior wall primer.',
    reorderLevel: '60.0000',
    isActive: true,
  });
  const matTiles = targets.materials.create({
    materialCode: 'MAT-FIN-001',
    name: 'Vitrified Floor Tiles 600x600mm',
    categoryId: catFinishes.id,
    unit: 'sq_ft',
    description: 'Double-charged matte finish vitrified flooring tiles.',
    reorderLevel: '800.0000',
    isActive: true,
  });
  const matMembrane = targets.materials.create({
    materialCode: 'MAT-FIN-002',
    name: 'SBS Waterproofing Membrane Sheet',
    categoryId: catFinishes.id,
    unit: 'sq_m',
    description: 'Torch-applied bituminous waterproofing sheet.',
    reorderLevel: '120.0000',
    isActive: true,
  });
  const matBricks = targets.materials.create({
    materialCode: 'MAT-MSN-002',
    name: 'Red Clay Bricks (First Class)',
    categoryId: catMasonry.id,
    unit: 'piece',
    description: 'Sample low-stock material for demo alerts (below reorder level).',
    reorderLevel: '2000.0000',
    isActive: true,
  });
  const matUpvcPipe = targets.materials.create({
    materialCode: 'MAT-PLM-001',
    name: 'UPVC SWR Pipe 110mm (3m Length)',
    categoryId: catPlumbing.id,
    unit: 'piece',
    description: 'Sample drainage pipe stocked below reorder level for demo alerts.',
    reorderLevel: '80.0000',
    isActive: true,
  });
  targets.materials.create({
    materialCode: 'MAT-PLM-002',
    name: 'CPVC Hot Water Pipe 25mm (3m Length)',
    categoryId: catPlumbing.id,
    unit: 'piece',
    description: 'Sample zero-stock material (no opening balance; ready for PO/GRN demo).',
    reorderLevel: '100.0000',
    isActive: true,
  });

  targets.suppliers.create({
    supplierCode: 'SUP-001',
    name: 'Apex Cement Distributors',
    contactPerson: 'Rohan Mehta',
    phone: '+91-98200-11001',
    email: 'orders@apexcement.example.com',
    address: 'Plot 21, Market Yard Industrial Estate, Pune',
    gstNumber: '27AAECA1234F1Z5',
    isActive: true,
  });
  targets.suppliers.create({
    supplierCode: 'SUP-002',
    name: 'Bharat Steel Corporation',
    contactPerson: 'Anita Sharma',
    phone: '+91-98200-11002',
    email: 'sales@bharatsteel.example.com',
    address: 'Unit 9, Steel Market, Kalamboli, Mumbai',
    gstNumber: '27AABCB5678G1Z2',
    isActive: true,
  });
  targets.suppliers.create({
    supplierCode: 'SUP-003',
    name: 'Deccan Aggregates & Sand',
    contactPerson: 'Vikram Kulkarni',
    phone: '+91-98200-11003',
    email: 'dispatch@deccanagg.example.com',
    address: 'Quarry Road 4, Sinnar, Nashik',
    isActive: true,
  });
  targets.suppliers.create({
    supplierCode: 'SUP-004',
    name: 'Prism Building Supplies',
    contactPerson: 'Neha Verma',
    phone: '+91-98200-11004',
    email: 'support@prismsupplies.example.com',
    address: '42 Industrial Suburb, Peenya, Bengaluru',
    isActive: true,
  });

  const whCentral = targets.warehouses.create({
    warehouseCode: 'WH-CTR',
    name: 'Central Main Yard',
    address: 'Plot 14, Industrial Logistics Park, Chakan',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '410501',
    contactPerson: 'Suresh Patil',
    phone: '+91-98201-22001',
    description: 'Primary storage yard for cement, steel, and bulk orders.',
    isActive: true,
  });
  const whNorth = targets.warehouses.create({
    warehouseCode: 'WH-NTH',
    name: 'North Corridor Depot',
    address: 'Survey 88, Highway Freight Zone',
    city: 'Nashik',
    state: 'Maharashtra',
    pincode: '422010',
    contactPerson: 'Manoj Deshmukh',
    phone: '+91-98201-22002',
    description: 'Regional aggregate and sand staging depot.',
    isActive: true,
  });

  const siteSkyline = targets.sites.create({
    siteCode: 'SITE-SKY',
    name: 'Skyline Residency Tower A',
    address: 'Sector 9, Baner Link Road',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411045',
    siteManager: 'Karan Joshi',
    contactNumber: '+91-98202-33001',
    startDate: '2026-01-15',
    expectedEndDate: '2027-06-30',
    status: 'ACTIVE',
    description: '18-storey residential tower construction.',
  });
  const siteMetro = targets.sites.create({
    siteCode: 'SITE-MTR',
    name: 'Metro Link Package 4',
    address: 'Pier Yard 12, Eastern Corridor',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400070',
    siteManager: 'Priya Nair',
    contactNumber: '+91-98202-33002',
    startDate: '2025-10-01',
    expectedEndDate: '2028-03-31',
    status: 'ACTIVE',
    description: 'Elevated viaduct and station civil works.',
  });
  targets.sites.create({
    siteCode: 'SITE-RIV',
    name: 'Riverside Commercial Hub',
    address: 'Block C, Riverfront Business District',
    city: 'Nashik',
    state: 'Maharashtra',
    pincode: '422002',
    siteManager: 'Deepak Rao',
    contactNumber: '+91-98202-33003',
    startDate: '2026-05-01',
    expectedEndDate: '2027-12-31',
    status: 'ON_HOLD',
    description: 'Commercial office complex awaiting municipal revision.',
  });

  const openingEntries: OpeningStockSeed[] = [
    {
      locationType: 'WAREHOUSE',
      locationId: whCentral.id,
      materialId: matOpc.id,
      unit: matOpc.unit,
      quantity: '850.0000',
      unitCost: '385.0000',
      note: 'Opening demo stock at Central Main Yard',
    },
    {
      locationType: 'WAREHOUSE',
      locationId: whCentral.id,
      materialId: matPpc.id,
      unit: matPpc.unit,
      quantity: '420.0000',
      unitCost: '365.0000',
      note: 'Opening demo stock at Central Main Yard',
    },
    {
      locationType: 'WAREHOUSE',
      locationId: whCentral.id,
      materialId: matTmt.id,
      unit: matTmt.unit,
      quantity: '24.5000',
      unitCost: '58500.0000',
      note: 'Opening demo steel stock at Central Main Yard',
    },
    {
      locationType: 'WAREHOUSE',
      locationId: whCentral.id,
      materialId: matWire.id,
      unit: matWire.unit,
      quantity: '650.0000',
      unitCost: '78.5000',
      note: 'Opening demo binding wire stock',
    },
    {
      locationType: 'WAREHOUSE',
      locationId: whNorth.id,
      materialId: matMSand.id,
      unit: matMSand.unit,
      quantity: '2400.0000',
      unitCost: '48.0000',
      note: 'Opening demo M-Sand stock in CFT',
    },
    {
      locationType: 'WAREHOUSE',
      locationId: whNorth.id,
      materialId: matAgg20.id,
      unit: matAgg20.unit,
      quantity: '145.7500',
      unitCost: '1150.0000',
      note: 'Opening demo 20mm aggregate stock in m3',
    },
    {
      locationType: 'SITE',
      locationId: siteSkyline.id,
      materialId: matAac.id,
      unit: matAac.unit,
      quantity: '3200.0000',
      unitCost: '62.0000',
      note: 'Opening demo AAC block stock at Skyline Residency',
    },
    {
      locationType: 'SITE',
      locationId: siteSkyline.id,
      materialId: matPrimer.id,
      unit: matPrimer.unit,
      quantity: '180.0000',
      unitCost: '245.0000',
      note: 'Opening demo primer stock at Skyline Residency',
    },
    {
      locationType: 'SITE',
      locationId: siteSkyline.id,
      materialId: matTiles.id,
      unit: matTiles.unit,
      quantity: '4500.0000',
      unitCost: '54.0000',
      note: 'Opening demo tile stock at Skyline Residency',
    },
    {
      locationType: 'SITE',
      locationId: siteMetro.id,
      materialId: matMembrane.id,
      unit: matMembrane.unit,
      quantity: '480.2500',
      unitCost: '310.0000',
      note: 'Opening demo waterproofing membrane stock at Metro Link',
    },
    {
      locationType: 'WAREHOUSE',
      locationId: whCentral.id,
      materialId: matBricks.id,
      unit: matBricks.unit,
      quantity: '1200.0000',
      unitCost: '8.5000',
      note: 'Opening demo low-stock bricks at Central Main Yard (reorder: 2000 pcs)',
    },
    {
      locationType: 'SITE',
      locationId: siteMetro.id,
      materialId: matUpvcPipe.id,
      unit: matUpvcPipe.unit,
      quantity: '45.0000',
      unitCost: '420.0000',
      note: 'Opening demo low-stock UPVC pipes at Metro Link (reorder: 80 pcs)',
    },
  ];

  const timestamp = new Date().toISOString();
  const seedReferenceId = 'DEMO_INITIAL_SEED';

  for (const entry of openingEntries) {
    targets.stockLedger.seedOpeningEntry(
      {
        id: randomUUID(),
        locationType: entry.locationType,
        locationId: entry.locationId,
        materialId: entry.materialId,
        unit: entry.unit,
        onHandQty: entry.quantity,
        avgUnitCost: entry.unitCost,
        version: 1,
        updatedAt: timestamp,
      },
      {
        id: randomUUID(),
        locationType: entry.locationType,
        locationId: entry.locationId,
        materialId: entry.materialId,
        movementType: 'OPENING',
        direction: 'IN',
        unit: entry.unit,
        quantity: entry.quantity,
        quantityDelta: entry.quantity,
        unitCost: entry.unitCost,
        referenceType: 'SEED',
        referenceId: seedReferenceId,
        reason: 'Initial demo opening balance',
        note: entry.note,
        createdAt: timestamp,
      },
    );
  }

  if (targets.billingMachines) {
    const defaultTemplate = {
      businessName: 'SiteStock Building Supplies',
      businessGstin: '27AADCS1234F1Z9',
      businessAddress: 'Plot 14, Industrial Logistics Park, Chakan, Pune 410501',
      businessPhone: '+91-98201-22001',
      upiId: 'sitestock.billing@icici',
      headerText: 'GST TAX INVOICE',
      footerText: 'Thank you for your business! Subject to Pune jurisdiction.',
      paperWidth: '80MM' as const,
      charsPerLine: 48,
      copies: 1,
      autoCut: true,
      openCashDrawer: false,
      beepOnPrint: false,
      printQrCode: true,
      showTaxBreakdown: true,
      showHsnCodes: true,
    };

    const machineBrowser = targets.billingMachines.create({
      name: 'Universal Counter Printer (Any OS / PDF)',
      manufacturer: 'Universal',
      model: 'Browser Print Engine (58mm / 80mm / A4)',
      machineType: 'DESKTOP_PRINTER',
      protocol: 'BROWSER_PRINT',
      commandLanguage: 'HTML_PRINT',
      locationLabel: 'Main Billing Desk',
      isDefault: true,
      isActive: true,
      status: 'READY',
      lastSeenAt: timestamp,
      connectionConfig: { exportFormat: 'TXT' },
      templateConfig: { ...defaultTemplate, paperWidth: '80MM' },
      notes:
        'Works immediately with any USB, Wi-Fi, Bluetooth, or LAN printer installed on your device.',
    });

    targets.billingMachines.create({
      name: 'Epson TM-T82III LAN Receipt Printer',
      manufacturer: 'Epson',
      model: 'TM-T82III',
      machineType: 'THERMAL_PRINTER',
      protocol: 'ESC_POS_NETWORK',
      commandLanguage: 'ESC_POS',
      locationLabel: 'Central Yard Gate 1',
      isDefault: false,
      isActive: true,
      status: 'UNKNOWN',
      connectionConfig: { host: '192.168.1.100', port: 9100, timeoutMs: 3500 },
      templateConfig: { ...defaultTemplate, openCashDrawer: true, beepOnPrint: true },
      notes: 'Direct raw TCP/IP ESC/POS over port 9100. Supports cash drawer kick & auto-cutter.',
    });

    targets.billingMachines.create({
      name: 'USB-Serial ECR / Thermal Machine',
      manufacturer: 'TVS Electronics',
      model: 'RP-3200 Plus / Generic COM',
      machineType: 'ECR_CASH_REGISTER',
      protocol: 'WEB_SERIAL',
      commandLanguage: 'ESC_POS',
      locationLabel: 'Dispatch Counter',
      isDefault: false,
      isActive: true,
      status: 'READY',
      connectionConfig: { baudRate: 9600, dataBits: 8, stopBits: 1, parity: 'none' },
      templateConfig: { ...defaultTemplate, paperWidth: '80MM', charsPerLine: 42 },
      notes:
        'Connect any RS-232 / USB-Serial billing machine or weighing scale directly via Chromium Web Serial.',
    });

    targets.billingMachines.create({
      name: 'Bluetooth 58mm Pocket Billing Machine',
      manufacturer: 'Rugtek',
      model: 'BP02 / Mobile Thermal',
      machineType: 'THERMAL_PRINTER',
      protocol: 'WEB_BLUETOOTH',
      commandLanguage: 'ESC_POS',
      locationLabel: 'Site Delivery Van',
      isDefault: false,
      isActive: true,
      status: 'UNKNOWN',
      connectionConfig: {
        bluetoothServiceUuid: '000018f0-0000-1000-8000-00805f9b34fb',
        bluetoothCharacteristicUuid: '00002af1-0000-1000-8000-00805f9b34fb',
      },
      templateConfig: { ...defaultTemplate, paperWidth: '58MM', charsPerLine: 32, autoCut: false },
      notes:
        'Ideal for field billing at construction sites with portable 2-inch Bluetooth printers.',
    });

    targets.billingMachines.create({
      name: 'Smart POS / Print Bridge Webhook',
      manufacturer: 'Generic API',
      model: 'REST / Pine Labs / QZ Bridge',
      machineType: 'POS_TERMINAL',
      protocol: 'HTTP_WEBHOOK',
      commandLanguage: 'JSON_API',
      locationLabel: 'Cloud / Office Bridge',
      isDefault: false,
      isActive: true,
      status: 'UNKNOWN',
      connectionConfig: {
        webhookUrl: 'http://127.0.0.1:9191/print',
        httpMethod: 'POST',
        authHeaderName: 'X-API-Key',
      },
      templateConfig: defaultTemplate,
      notes:
        'Push structured JSON invoices to any local print daemon, EDC smart POS, or ERP webhook.',
    });

    targets.billingMachines.create({
      name: 'USB Barcode Scanner (Keyboard Wedge)',
      manufacturer: 'Honeywell / Generic',
      model: 'HID 1D/2D Scanner',
      machineType: 'BARCODE_SCANNER',
      protocol: 'HID_SCANNER',
      commandLanguage: 'PLAIN_TEXT',
      locationLabel: 'Main Billing Desk',
      isDefault: false,
      isActive: true,
      status: 'ONLINE',
      lastSeenAt: timestamp,
      connectionConfig: { scannerSuffix: 'ENTER', maxKeyIntervalMs: 80 },
      templateConfig: defaultTemplate,
      notes:
        'Plug-and-play USB or Bluetooth barcode scanner. Scan any material code on the POS Billing screen.',
    });

    if (targets.bills) {
      const bill1 = targets.bills.create({
        billNumber: 'INV-000001',
        billType: 'POS_SALE',
        status: 'PAID',
        paymentStatus: 'PAID',
        billDate: '2026-12-20',
        currencyCode: 'INR',
        supplyType: 'INTRA_STATE',
        partyName: 'Shree Ganesh Contractors',
        partyPhone: '+91-98220-44112',
        partyGstin: '27AABCS4411K1Z8',
        partyAddress: 'Wakad Highway Road, Pune 411057',
        locationType: 'WAREHOUSE',
        locationId: whCentral.id,
        sourceMachineId: machineBrowser.id,
        externalMachineRef: 'POS-TERM-01',
        deductStock: true,
        stockDeducted: false,
        items: [
          {
            id: randomUUID(),
            materialId: matOpc.id,
            skuCode: matOpc.materialCode,
            description: matOpc.name,
            hsnCode: '2523',
            unit: matOpc.unit,
            quantity: '20.0000',
            unitPrice: '420.0000',
            discountPercent: 0,
            discountAmount: '0.00',
            taxableAmount: '8400.00',
            taxRate: 28,
            cgstAmount: '1176.00',
            sgstAmount: '1176.00',
            igstAmount: '0.00',
            taxAmount: '2352.00',
            lineTotal: '10752.00',
          },
          {
            id: randomUUID(),
            materialId: matWire.id,
            skuCode: matWire.materialCode,
            description: matWire.name,
            hsnCode: '7217',
            unit: matWire.unit,
            quantity: '15.0000',
            unitPrice: '92.0000',
            discountPercent: 5,
            discountAmount: '69.00',
            taxableAmount: '1311.00',
            taxRate: 18,
            cgstAmount: '117.99',
            sgstAmount: '117.99',
            igstAmount: '0.00',
            taxAmount: '235.98',
            lineTotal: '1546.98',
          },
        ],
        payments: [
          {
            id: randomUUID(),
            method: 'UPI',
            amount: '12299.00',
            referenceNumber: 'UPI/635498112044',
            paidAt: timestamp,
            note: 'Paid at Central Yard counter',
          },
        ],
        subtotal: '9780.00',
        discountTotal: '69.00',
        taxableTotal: '9711.00',
        cgstTotal: '1293.99',
        sgstTotal: '1293.99',
        igstTotal: '0.00',
        taxTotal: '2587.98',
        roundOff: '0.02',
        grandTotal: '12299.00',
        paidAmount: '12299.00',
        balanceDue: '0.00',
        notes: 'Demo settled counter sale.',
      });

      targets.bills.create({
        billNumber: 'INV-000002',
        billType: 'SITE_BILL',
        status: 'ISSUED',
        paymentStatus: 'PARTIALLY_PAID',
        billDate: '2026-12-21',
        dueDate: '2027-01-05',
        currencyCode: 'INR',
        supplyType: 'INTRA_STATE',
        partyName: 'Skyline Residency Tower A',
        partyPhone: '+91-98202-33001',
        locationType: 'SITE',
        locationId: siteSkyline.id,
        siteId: siteSkyline.id,
        deductStock: false,
        stockDeducted: false,
        items: [
          {
            id: randomUUID(),
            materialId: matAac.id,
            skuCode: matAac.materialCode,
            description: matAac.name,
            hsnCode: '6810',
            unit: matAac.unit,
            quantity: '250.0000',
            unitPrice: '68.0000',
            discountPercent: 0,
            discountAmount: '0.00',
            taxableAmount: '17000.00',
            taxRate: 12,
            cgstAmount: '1020.00',
            sgstAmount: '1020.00',
            igstAmount: '0.00',
            taxAmount: '2040.00',
            lineTotal: '19040.00',
          },
          {
            id: randomUUID(),
            materialId: matPrimer.id,
            skuCode: matPrimer.materialCode,
            description: matPrimer.name,
            hsnCode: '3209',
            unit: matPrimer.unit,
            quantity: '20.0000',
            unitPrice: '275.0000',
            discountPercent: 0,
            discountAmount: '0.00',
            taxableAmount: '5500.00',
            taxRate: 18,
            cgstAmount: '495.00',
            sgstAmount: '495.00',
            igstAmount: '0.00',
            taxAmount: '990.00',
            lineTotal: '6490.00',
          },
        ],
        payments: [
          {
            id: randomUUID(),
            method: 'BANK_TRANSFER',
            amount: '15000.00',
            referenceNumber: 'NEFT/202612210089',
            paidAt: timestamp,
            note: 'Part advance against phase-2 allocation',
          },
        ],
        subtotal: '22500.00',
        discountTotal: '0.00',
        taxableTotal: '22500.00',
        cgstTotal: '1515.00',
        sgstTotal: '1515.00',
        igstTotal: '0.00',
        taxTotal: '3030.00',
        roundOff: '0.00',
        grandTotal: '25530.00',
        paidAmount: '15000.00',
        balanceDue: '10530.00',
        notes: 'Demo site allocation invoice with partial payment.',
      });

      targets.bills.create({
        billNumber: 'INV-000003',
        billType: 'POS_SALE',
        status: 'DRAFT',
        paymentStatus: 'UNPAID',
        billDate: '2026-12-23',
        currencyCode: 'INR',
        supplyType: 'INTER_STATE',
        partyName: 'Deccan Buildtech LLP',
        partyPhone: '+91-98901-77822',
        partyGstin: '29AABCD7782L1Z4',
        locationType: 'WAREHOUSE',
        locationId: whNorth.id,
        deductStock: true,
        stockDeducted: false,
        items: [
          {
            id: randomUUID(),
            materialId: matMSand.id,
            skuCode: matMSand.materialCode,
            description: matMSand.name,
            hsnCode: '2505',
            unit: matMSand.unit,
            quantity: '150.0000',
            unitPrice: '58.0000',
            discountPercent: 0,
            discountAmount: '0.00',
            taxableAmount: '8700.00',
            taxRate: 5,
            cgstAmount: '0.00',
            sgstAmount: '0.00',
            igstAmount: '435.00',
            taxAmount: '435.00',
            lineTotal: '9135.00',
          },
        ],
        payments: [],
        subtotal: '8700.00',
        discountTotal: '0.00',
        taxableTotal: '8700.00',
        cgstTotal: '0.00',
        sgstTotal: '0.00',
        igstTotal: '435.00',
        taxTotal: '435.00',
        roundOff: '0.00',
        grandTotal: '9135.00',
        paidAmount: '0.00',
        balanceDue: '9135.00',
        notes: 'Draft inter-state IGST bill awaiting confirmation.',
      });

      if (targets.printJobs) {
        targets.printJobs.create({
          machineId: machineBrowser.id,
          machineName: machineBrowser.name,
          billId: bill1.id,
          billNumber: bill1.billNumber,
          jobType: 'RECEIPT_PRINT',
          protocol: machineBrowser.protocol,
          commandLanguage: machineBrowser.commandLanguage,
          status: 'SENT',
          payloadBytes: 842,
          payloadPreview:
            'GST TAX INVOICE | INV-000001 | Shree Ganesh Contractors | Total: ₹12,299.00',
          message: 'Initial demo receipt printed via browser print engine.',
        });
      }
    }
  }
}
