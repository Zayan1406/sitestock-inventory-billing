import type {
  BillStatus,
  BillType,
  BillingCommandLanguage,
  BillingConnectionProtocol,
  BillingMachineType,
  GstSupplyType,
  LocationType,
  MachineStatus,
  MeasurementUnit,
  PaperWidth,
  PaymentMethod,
  PaymentStatus,
  PrintJobStatus,
  PrintJobType,
  PurchaseOrderStatus,
  ReturnReason,
  SiteStatus,
  StockDirection,
  StockMovementType,
  UserRole,
  WastageReason,
} from '@inventory/shared';

export interface BaseEntity {
  readonly id: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type CreateEntityInput<T extends BaseEntity> = Omit<T, 'id' | 'createdAt' | 'updatedAt'> & {
  readonly id?: string;
};

export type UpdateEntityInput<T extends BaseEntity> = Partial<
  Omit<T, 'id' | 'createdAt' | 'updatedAt'>
>;

export interface MaterialCategory extends BaseEntity {
  readonly name: string;
  readonly description?: string | undefined;
  readonly isActive: boolean;
}

export interface Material extends BaseEntity {
  readonly materialCode: string;
  readonly name: string;
  readonly categoryId: string;
  readonly unit: MeasurementUnit;
  readonly description?: string | undefined;
  /** Exact decimal string (4 decimals) in unit; never an IEEE-754 float. */
  readonly reorderLevel?: string | undefined;
  readonly isActive: boolean;
}

export interface Supplier extends BaseEntity {
  readonly supplierCode: string;
  readonly name: string;
  readonly contactPerson?: string | undefined;
  readonly phone: string;
  readonly email?: string | undefined;
  readonly address?: string | undefined;
  readonly gstNumber?: string | undefined;
  readonly notes?: string | undefined;
  readonly isActive: boolean;
}

export interface Warehouse extends BaseEntity {
  readonly warehouseCode: string;
  readonly name: string;
  readonly address: string;
  readonly city?: string | undefined;
  readonly state?: string | undefined;
  readonly pincode?: string | undefined;
  readonly contactPerson?: string | undefined;
  readonly phone?: string | undefined;
  readonly description?: string | undefined;
  readonly isActive: boolean;
}

export interface Site extends BaseEntity {
  readonly siteCode: string;
  readonly name: string;
  readonly address: string;
  readonly city?: string | undefined;
  readonly state?: string | undefined;
  readonly pincode?: string | undefined;
  readonly siteManager?: string | undefined;
  readonly contactNumber?: string | undefined;
  readonly startDate?: string | undefined;
  readonly expectedEndDate?: string | undefined;
  readonly status: SiteStatus;
  readonly description?: string | undefined;
}

export interface User extends BaseEntity {
  readonly name: string;
  readonly email: string;
  /** Argon2id password hash; never returned in API responses or logged. */
  readonly passwordHash: string;
  readonly role: UserRole;
  /** Only SITE_SUPERVISOR accounts may hold assigned construction site IDs; other roles stay empty. */
  readonly assignedSiteIds: readonly string[];
  readonly isActive: boolean;
}

export interface Session {
  /** SHA-256 hex digest of the raw opaque session token. */
  readonly id: string;
  readonly userId: string;
  readonly createdAt: string;
  readonly expiresAt: string;
}

export interface SessionStore {
  create(rawToken: string, userId: string, ttlMs: number): Session;
  getByToken(rawToken: string): Session | undefined;
  deleteByToken(rawToken: string): boolean;
  deleteByUserId(userId: string): number;
  pruneExpired(): number;
  count(): number;
}

/**
 * Current stock balance projection per (locationType, locationId, materialId).
 * Separate from StockMovement ledger; cannot be modified via generic CRUD.
 */
export interface StockBalance {
  readonly id: string;
  readonly locationType: LocationType;
  readonly locationId: string;
  readonly materialId: string;
  readonly unit: MeasurementUnit;
  /** Exact non-negative decimal string (scale 4) in material base unit. */
  readonly onHandQty: string;
  /** Exact non-negative decimal string (scale 4) for weighted average unit cost. */
  readonly avgUnitCost: string;
  readonly version: number;
  readonly updatedAt: string;
}

/**
 * Immutable append-only inventory movement audit record.
 * Never updated or deleted; future corrections use explicit REVERSAL entries.
 */
export interface StockMovement {
  readonly id: string;
  readonly locationType: LocationType;
  readonly locationId: string;
  readonly materialId: string;
  readonly movementType: StockMovementType;
  readonly direction: StockDirection;
  readonly unit: MeasurementUnit;
  /** Unsigned positive exact decimal string (scale 4) in material base unit. */
  readonly quantity: string;
  /** Signed exact decimal string (scale 4) in material base unit. */
  readonly quantityDelta: string;
  /** Exact decimal string (scale 4) for unit cost at time of posting. */
  readonly unitCost: string;
  readonly referenceType: string;
  readonly referenceId: string;
  readonly referenceNumber?: string | undefined;
  readonly reason: string;
  readonly note: string;
  readonly idempotencyKey?: string | undefined;
  readonly actorId?: string | undefined;
  readonly createdAt: string;
}

export interface StockTransactionWriteCommand {
  readonly materialId: string;
  readonly locationType: LocationType;
  readonly locationId: string;
  readonly unit: MeasurementUnit;
  readonly movementType: StockMovementType;
  readonly direction: StockDirection;
  /** Positive exact decimal string (scale 4). */
  readonly quantity: string;
  /** Optional non-negative unit cost (used on inbound movements). */
  readonly unitCost?: string | undefined;
  readonly referenceType: string;
  readonly referenceId?: string | undefined;
  readonly referenceNumber?: string | undefined;
  readonly reason: string;
  readonly note: string;
  readonly idempotencyKey: string;
  readonly actorId?: string | undefined;
}

export interface StockTransactionResult {
  readonly balance: StockBalance;
  readonly movement: StockMovement;
  readonly idempotentReplay: boolean;
}

export interface StockTransfer {
  readonly id: string;
  readonly transferNumber: string;
  readonly materialId: string;
  readonly quantity: string;
  readonly unit: MeasurementUnit;
  readonly sourceLocationType: LocationType;
  readonly sourceLocationId: string;
  readonly sourceWarehouseId?: string | undefined;
  readonly sourceSiteId?: string | undefined;
  readonly destinationLocationType: LocationType;
  readonly destinationLocationId: string;
  readonly destinationWarehouseId?: string | undefined;
  readonly destinationSiteId?: string | undefined;
  readonly reason: string;
  readonly notes?: string | undefined;
  readonly status: 'COMPLETED';
  readonly idempotencyKey: string;
  readonly transferOutMovementId: string;
  readonly transferInMovementId: string;
  readonly createdAt: string;
  readonly actorId?: string | undefined;
}

export interface StockTransferWriteCommand {
  readonly materialId: string;
  readonly unit: MeasurementUnit;
  readonly quantity: string;
  readonly sourceLocationType: LocationType;
  readonly sourceLocationId: string;
  readonly destinationLocationType: LocationType;
  readonly destinationLocationId: string;
  readonly reason: string;
  readonly notes?: string | undefined;
  readonly idempotencyKey: string;
  readonly actorId?: string | undefined;
}

export interface StockTransferResult {
  readonly transfer: StockTransfer;
  readonly sourceBalance: StockBalance;
  readonly destinationBalance: StockBalance;
  readonly transferOutMovement: StockMovement;
  readonly transferInMovement: StockMovement;
  readonly idempotentReplay: boolean;
}

/**
 * Read-only public repository surface for immutable completed stock transfers.
 * Transfers can only be created via StockTransactionWriter.applyTransfer().
 */
export interface StockTransferReadRepository {
  list(): StockTransfer[];
  findAll(predicate: (item: StockTransfer) => boolean): StockTransfer[];
  getById(id: string): StockTransfer | null;
  count(): number;
}

/**
 * Dedicated transactional write interface for stock operations.
 * Generic CRUD mutations on balances, movements, or transfers are intentionally disallowed.
 */
export interface StockTransactionWriter {
  applyTransaction(command: StockTransactionWriteCommand): Promise<StockTransactionResult>;
  applyTransfer(command: StockTransferWriteCommand): Promise<StockTransferResult>;
}

export interface CrudRepository<T extends BaseEntity> {
  list(): T[];
  findAll(predicate: (item: T) => boolean): T[];
  findOne(predicate: (item: T) => boolean): T | null;
  getById(id: string): T | null;
  exists(id: string): boolean;
  count(): number;
  create(input: CreateEntityInput<T>): T;
  update(id: string, patch: UpdateEntityInput<T>): T | null;
  delete(id: string): boolean;
}

/**
 * Read-only public repository surface for StockBalance.
 * Stock mutations must occur through dedicated future inventory transaction services.
 */
export interface StockBalanceReadRepository {
  list(): StockBalance[];
  getById(id: string): StockBalance | null;
  getByLocationAndMaterial(
    locationType: LocationType,
    locationId: string,
    materialId: string,
  ): StockBalance | null;
  listByLocation(locationType: LocationType, locationId: string): StockBalance[];
  listByMaterial(materialId: string): StockBalance[];
  count(): number;
}

/**
 * Read-only public repository surface for StockMovement audit history.
 * Movements are append-only; no update or delete operations are exposed.
 */
export interface StockMovementReadRepository {
  list(): StockMovement[];
  getById(id: string): StockMovement | null;
  listByLocation(locationType: LocationType, locationId: string): StockMovement[];
  listByMaterial(materialId: string): StockMovement[];
  count(): number;
}

export interface PurchaseOrderItem {
  readonly id: string;
  readonly materialId: string;
  readonly materialCodeSnapshot: string;
  readonly materialNameSnapshot: string;
  readonly unit: MeasurementUnit;
  readonly orderedQuantity: string;
  readonly receivedQuantity: string;
  readonly remainingQuantity: string;
  readonly unitCost: string;
  readonly lineTotal: string;
}

export interface PurchaseOrder extends BaseEntity {
  readonly poNumber: string;
  readonly supplierId: string;
  readonly destinationLocationType: LocationType;
  readonly destinationLocationId: string;
  readonly orderDate: string;
  readonly expectedDeliveryDate?: string | undefined;
  readonly status: PurchaseOrderStatus;
  readonly currencyCode: string;
  readonly notes?: string | undefined;
  readonly items: PurchaseOrderItem[];
  readonly subtotal: string;
  readonly actorId?: string | undefined;
}

export type CreatePurchaseOrderRecordInput = Omit<
  PurchaseOrder,
  'id' | 'poNumber' | 'createdAt' | 'updatedAt' | 'status'
>;

export type ReplacePurchaseOrderDraftInput = Omit<
  PurchaseOrder,
  'id' | 'poNumber' | 'createdAt' | 'updatedAt' | 'status'
>;

/**
 * Read-only public repository surface for Purchase Orders.
 * Writes are performed strictly through PurchaseOrderWriter.
 */
export interface PurchaseOrderReadRepository {
  list(): PurchaseOrder[];
  findAll(predicate: (item: PurchaseOrder) => boolean): PurchaseOrder[];
  getById(id: string): PurchaseOrder | null;
  count(): number;
}

/**
 * Dedicated write boundary for Purchase Order lifecycle operations.
 * No generic delete or arbitrary status overwrite is exposed.
 */
export interface GoodsReceiptItem {
  readonly id: string;
  readonly purchaseOrderItemId: string;
  readonly materialId: string;
  readonly materialCodeSnapshot: string;
  readonly materialNameSnapshot: string;
  readonly unit: MeasurementUnit;
  readonly receivedQuantity: string;
  readonly unitCostSnapshot: string;
}

export interface GoodsReceipt {
  readonly id: string;
  readonly grnNumber: string;
  readonly purchaseOrderId: string;
  readonly supplierId: string;
  readonly destinationLocationType: LocationType;
  readonly destinationLocationId: string;
  readonly receivedDate: string;
  readonly deliveryNoteNumber?: string | undefined;
  readonly notes?: string | undefined;
  readonly status: 'COMPLETED';
  readonly idempotencyKey: string;
  readonly items: GoodsReceiptItem[];
  readonly createdAt: string;
  readonly actorId?: string | undefined;
}

export interface GoodsReceiptWriteItem {
  readonly purchaseOrderItemId: string;
  readonly unit?: MeasurementUnit | undefined;
  readonly receivedQuantity: string;
}

export interface GoodsReceiptWriteCommand {
  readonly purchaseOrderId: string;
  readonly receivedDate: string;
  readonly deliveryNoteNumber?: string | undefined;
  readonly notes?: string | undefined;
  readonly items: GoodsReceiptWriteItem[];
  readonly idempotencyKey: string;
  readonly actorId?: string | undefined;
  readonly validateBeforeCommit: (po: PurchaseOrder) => void;
}

export interface GoodsReceiptResult {
  readonly goodsReceipt: GoodsReceipt;
  readonly purchaseOrder: PurchaseOrder;
  readonly balances: StockBalance[];
  readonly movements: StockMovement[];
  readonly idempotentReplay: boolean;
}

/**
 * Read-only public repository surface for immutable Goods Receipt Notes (GRNs).
 * GRNs can only be created through GoodsReceiptWriter.applyGoodsReceipt().
 */
export interface GoodsReceiptReadRepository {
  list(): GoodsReceipt[];
  findAll(predicate: (item: GoodsReceipt) => boolean): GoodsReceipt[];
  getById(id: string): GoodsReceipt | null;
  count(): number;
}

export interface GoodsReceiptWriter {
  applyGoodsReceipt(command: GoodsReceiptWriteCommand): Promise<GoodsReceiptResult>;
}

export interface MaterialConsumptionItem {
  readonly id: string;
  readonly materialId: string;
  readonly materialCodeSnapshot: string;
  readonly materialNameSnapshot: string;
  readonly unit: MeasurementUnit;
  readonly consumedQuantity: string;
  readonly reason?: string | undefined;
  readonly movementId: string;
}

export interface MaterialConsumption {
  readonly id: string;
  readonly consumptionNumber: string;
  readonly siteId: string;
  readonly consumptionDate: string;
  readonly workDescription?: string | undefined;
  readonly referenceNumber?: string | undefined;
  readonly notes?: string | undefined;
  readonly status: 'COMPLETED';
  readonly idempotencyKey: string;
  readonly items: MaterialConsumptionItem[];
  readonly createdAt: string;
  readonly actorId?: string | undefined;
}

export interface MaterialConsumptionWriteItem {
  readonly materialId: string;
  readonly unit?: MeasurementUnit | undefined;
  readonly consumedQuantity: string;
  readonly reason?: string | undefined;
}

export interface ResolvedConsumptionItem {
  readonly materialId: string;
  readonly materialCodeSnapshot: string;
  readonly materialNameSnapshot: string;
  readonly unit: MeasurementUnit;
  readonly consumedQuantity: string;
  readonly reason?: string | undefined;
}

export interface MaterialConsumptionWriteCommand {
  readonly siteId: string;
  readonly consumptionDate: string;
  readonly workDescription?: string | undefined;
  readonly referenceNumber?: string | undefined;
  readonly notes?: string | undefined;
  readonly items: MaterialConsumptionWriteItem[];
  readonly idempotencyKey: string;
  readonly actorId?: string | undefined;
  readonly validateAndResolve: () => ResolvedConsumptionItem[];
}

export interface MaterialConsumptionResult {
  readonly consumption: MaterialConsumption;
  readonly movements: StockMovement[];
  readonly idempotentReplay: boolean;
}

/**
 * Read-only public repository surface for immutable Material Consumption records.
 * Consumptions can only be created through MaterialConsumptionWriter.applyConsumption().
 */
export interface MaterialConsumptionReadRepository {
  list(): MaterialConsumption[];
  findAll(predicate: (item: MaterialConsumption) => boolean): MaterialConsumption[];
  getById(id: string): MaterialConsumption | null;
  count(): number;
}

export interface MaterialConsumptionWriter {
  applyConsumption(command: MaterialConsumptionWriteCommand): Promise<MaterialConsumptionResult>;
}

export interface MaterialReturnItem {
  readonly id: string;
  readonly materialId: string;
  readonly materialCodeSnapshot: string;
  readonly materialNameSnapshot: string;
  readonly unit: MeasurementUnit;
  readonly returnedQuantity: string;
  /** Outbound STOCK_OUT movement at the source site. */
  readonly movementId: string;
  /** Inbound STOCK_IN movement at the destination warehouse. */
  readonly destinationMovementId: string;
}

export interface MaterialReturn {
  readonly id: string;
  readonly returnNumber: string;
  readonly sourceSiteId: string;
  readonly destinationWarehouseId: string;
  readonly returnDate: string;
  readonly reason: ReturnReason;
  readonly notes?: string | undefined;
  readonly status: 'COMPLETED';
  readonly idempotencyKey: string;
  readonly items: MaterialReturnItem[];
  readonly createdAt: string;
  readonly actorId?: string | undefined;
}

export interface MaterialReturnWriteItem {
  readonly materialId: string;
  readonly unit?: MeasurementUnit | undefined;
  readonly returnedQuantity: string;
}

export interface ResolvedReturnItem {
  readonly materialId: string;
  readonly materialCodeSnapshot: string;
  readonly materialNameSnapshot: string;
  readonly unit: MeasurementUnit;
  readonly returnedQuantity: string;
}

export interface MaterialReturnWriteCommand {
  readonly sourceSiteId: string;
  readonly destinationWarehouseId: string;
  readonly returnDate: string;
  readonly reason: ReturnReason;
  readonly notes?: string | undefined;
  readonly items: MaterialReturnWriteItem[];
  readonly idempotencyKey: string;
  readonly actorId?: string | undefined;
  readonly validateAndResolve: () => ResolvedReturnItem[];
}

export interface MaterialReturnResult {
  readonly materialReturn: MaterialReturn;
  readonly movements: StockMovement[];
  readonly idempotentReplay: boolean;
}

/**
 * Read-only public repository surface for immutable Material Return records.
 * Returns can only be created through MaterialReturnWriter.applyReturn().
 */
export interface MaterialReturnReadRepository {
  list(): MaterialReturn[];
  findAll(predicate: (item: MaterialReturn) => boolean): MaterialReturn[];
  getById(id: string): MaterialReturn | null;
  count(): number;
}

export interface MaterialReturnWriter {
  applyReturn(command: MaterialReturnWriteCommand): Promise<MaterialReturnResult>;
}

export interface MaterialWastageItem {
  readonly id: string;
  readonly materialId: string;
  readonly materialCodeSnapshot: string;
  readonly materialNameSnapshot: string;
  readonly unit: MeasurementUnit;
  readonly wastedQuantity: string;
  readonly reason?: string | undefined;
  readonly movementId: string;
}

export interface MaterialWastage {
  readonly id: string;
  readonly wastageNumber: string;
  readonly siteId: string;
  readonly wastageDate: string;
  readonly reason: WastageReason;
  readonly description?: string | undefined;
  readonly notes?: string | undefined;
  readonly status: 'COMPLETED';
  readonly idempotencyKey: string;
  readonly items: MaterialWastageItem[];
  readonly createdAt: string;
  readonly actorId?: string | undefined;
}

export interface MaterialWastageWriteItem {
  readonly materialId: string;
  readonly unit?: MeasurementUnit | undefined;
  readonly wastedQuantity: string;
  readonly reason?: string | undefined;
}

export interface ResolvedWastageItem {
  readonly materialId: string;
  readonly materialCodeSnapshot: string;
  readonly materialNameSnapshot: string;
  readonly unit: MeasurementUnit;
  readonly wastedQuantity: string;
  readonly reason?: string | undefined;
}

export interface MaterialWastageWriteCommand {
  readonly siteId: string;
  readonly wastageDate: string;
  readonly reason: WastageReason;
  readonly description?: string | undefined;
  readonly notes?: string | undefined;
  readonly items: MaterialWastageWriteItem[];
  readonly idempotencyKey: string;
  readonly actorId?: string | undefined;
  readonly validateAndResolve: () => ResolvedWastageItem[];
}

export interface MaterialWastageResult {
  readonly wastage: MaterialWastage;
  readonly movements: StockMovement[];
  readonly idempotentReplay: boolean;
}

/**
 * Read-only public repository surface for immutable Material Wastage records.
 * Wastages can only be created through MaterialWastageWriter.applyWastage().
 */
export interface MaterialWastageReadRepository {
  list(): MaterialWastage[];
  findAll(predicate: (item: MaterialWastage) => boolean): MaterialWastage[];
  getById(id: string): MaterialWastage | null;
  count(): number;
}

export interface MaterialWastageWriter {
  applyWastage(command: MaterialWastageWriteCommand): Promise<MaterialWastageResult>;
}

export interface PurchaseOrderWriter {
  createDraft(input: CreatePurchaseOrderRecordInput): PurchaseOrder;
  updateDraft(id: string, input: ReplacePurchaseOrderDraftInput): PurchaseOrder | null;
  markOrdered(id: string): PurchaseOrder | null;
  cancel(id: string): PurchaseOrder | null;
  runExclusive<T>(purchaseOrderId: string, fn: () => Promise<T> | T): Promise<T>;
}

export interface BillItem {
  readonly id: string;
  readonly materialId?: string | undefined;
  readonly skuCode?: string | undefined;
  readonly description: string;
  readonly hsnCode?: string | undefined;
  readonly unit: MeasurementUnit;
  readonly quantity: string;
  readonly unitPrice: string;
  readonly discountPercent: number;
  readonly discountAmount: string;
  readonly taxableAmount: string;
  readonly taxRate: number;
  readonly cgstAmount: string;
  readonly sgstAmount: string;
  readonly igstAmount: string;
  readonly taxAmount: string;
  readonly lineTotal: string;
  readonly movementId?: string | undefined;
  readonly locationType?: LocationType | undefined;
  readonly locationId?: string | undefined;
}

export interface BillPayment {
  readonly id: string;
  readonly method: PaymentMethod;
  readonly amount: string;
  readonly referenceNumber?: string | undefined;
  readonly paidAt: string;
  readonly note?: string | undefined;
  readonly recordedBy?: string | undefined;
}

export interface Bill extends BaseEntity {
  readonly billNumber: string;
  readonly billType: BillType;
  readonly status: BillStatus;
  readonly paymentStatus: PaymentStatus;
  readonly billDate: string;
  readonly dueDate?: string | undefined;
  readonly currencyCode: string;
  readonly supplyType: GstSupplyType;
  readonly partyName: string;
  readonly partyPhone?: string | undefined;
  readonly partyEmail?: string | undefined;
  readonly partyGstin?: string | undefined;
  readonly partyAddress?: string | undefined;
  readonly locationType?: LocationType | undefined;
  readonly locationId?: string | undefined;
  readonly siteId?: string | undefined;
  readonly supplierId?: string | undefined;
  readonly purchaseOrderId?: string | undefined;
  readonly sourceMachineId?: string | undefined;
  readonly externalMachineRef?: string | undefined;
  readonly deductStock: boolean;
  readonly stockDeducted: boolean;
  readonly items: BillItem[];
  readonly payments: BillPayment[];
  readonly subtotal: string;
  readonly discountTotal: string;
  readonly taxableTotal: string;
  readonly cgstTotal: string;
  readonly sgstTotal: string;
  readonly igstTotal: string;
  readonly taxTotal: string;
  readonly roundOff: string;
  readonly grandTotal: string;
  readonly paidAmount: string;
  readonly balanceDue: string;
  readonly notes?: string | undefined;
  readonly voidReason?: string | undefined;
  readonly actorId?: string | undefined;
  readonly approvedBy?: string | undefined;
  readonly approvedAt?: string | undefined;
  readonly idempotencyKey?: string | undefined;
}

export interface MachineConnectionConfigRecord {
  readonly host?: string | undefined;
  readonly port?: number | undefined;
  readonly timeoutMs?: number | undefined;
  readonly baudRate?: number | undefined;
  readonly dataBits?: 7 | 8 | undefined;
  readonly stopBits?: 1 | 2 | undefined;
  readonly parity?: 'none' | 'even' | 'odd' | undefined;
  readonly vendorId?: string | undefined;
  readonly productId?: string | undefined;
  readonly bluetoothServiceUuid?: string | undefined;
  readonly bluetoothCharacteristicUuid?: string | undefined;
  readonly webhookUrl?: string | undefined;
  readonly httpMethod?: 'POST' | 'PUT' | undefined;
  readonly authHeaderName?: string | undefined;
  readonly authTokenMasked?: string | undefined;
  readonly scannerPrefix?: string | undefined;
  readonly scannerSuffix?: 'ENTER' | 'TAB' | 'NONE' | undefined;
  readonly maxKeyIntervalMs?: number | undefined;
  readonly exportFormat?: 'CSV' | 'JSON' | 'TXT' | 'BIN' | 'ZPL' | undefined;
  readonly delimiter?: string | undefined;
}

export interface MachineTemplateConfigRecord {
  readonly businessName: string;
  readonly businessGstin?: string | undefined;
  readonly businessAddress?: string | undefined;
  readonly businessPhone?: string | undefined;
  readonly upiId?: string | undefined;
  readonly headerText?: string | undefined;
  readonly footerText: string;
  readonly paperWidth: PaperWidth;
  readonly charsPerLine: number;
  readonly copies: number;
  readonly autoCut: boolean;
  readonly openCashDrawer: boolean;
  readonly beepOnPrint: boolean;
  readonly printQrCode: boolean;
  readonly showTaxBreakdown: boolean;
  readonly showHsnCodes: boolean;
}

export interface BillingMachine extends BaseEntity {
  readonly name: string;
  readonly manufacturer: string;
  readonly model: string;
  readonly machineType: BillingMachineType;
  readonly protocol: BillingConnectionProtocol;
  readonly commandLanguage: BillingCommandLanguage;
  readonly locationLabel?: string | undefined;
  readonly isDefault: boolean;
  readonly isActive: boolean;
  readonly status: MachineStatus;
  readonly lastSeenAt?: string | undefined;
  readonly lastError?: string | undefined;
  readonly connectionConfig: MachineConnectionConfigRecord;
  readonly templateConfig: MachineTemplateConfigRecord;
  readonly notes?: string | undefined;
}

export interface PrintJob extends BaseEntity {
  readonly machineId: string;
  readonly machineName: string;
  readonly billId?: string | undefined;
  readonly billNumber?: string | undefined;
  readonly jobType: PrintJobType;
  readonly protocol: BillingConnectionProtocol;
  readonly commandLanguage: BillingCommandLanguage;
  readonly status: PrintJobStatus;
  readonly payloadBytes: number;
  readonly payloadPreview: string;
  readonly message?: string | undefined;
  readonly actorId?: string | undefined;
}

export interface DataStoreCollectionCounts {
  readonly materialCategories: number;
  readonly materials: number;
  readonly suppliers: number;
  readonly warehouses: number;
  readonly sites: number;
  readonly stockBalances: number;
  readonly stockMovements: number;
  readonly stockTransfers: number;
  readonly purchaseOrders: number;
  readonly goodsReceipts: number;
  readonly materialConsumptions: number;
  readonly materialReturns: number;
  readonly materialWastages: number;
  readonly bills: number;
  readonly billingMachines: number;
  readonly printJobs: number;
}

export interface DataStoreStatus {
  readonly storageMode: 'in-memory';
  readonly persistent: false;
  readonly demoDataLoaded: boolean;
  readonly initializedAt: string | null;
  readonly notice: string;
  readonly collections: DataStoreCollectionCounts;
}

export interface DataStore {
  readonly materialCategories: CrudRepository<MaterialCategory>;
  readonly materials: CrudRepository<Material>;
  readonly suppliers: CrudRepository<Supplier>;
  readonly warehouses: CrudRepository<Warehouse>;
  readonly sites: CrudRepository<Site>;
  readonly stockBalances: StockBalanceReadRepository;
  readonly stockMovements: StockMovementReadRepository;
  readonly stockTransfers: StockTransferReadRepository;
  readonly stockTransactions: StockTransactionWriter;
  readonly purchaseOrders: PurchaseOrderReadRepository;
  readonly purchaseOrderWriter: PurchaseOrderWriter;
  readonly goodsReceipts: GoodsReceiptReadRepository;
  readonly goodsReceiptWriter: GoodsReceiptWriter;
  readonly materialConsumptions: MaterialConsumptionReadRepository;
  readonly materialConsumptionWriter: MaterialConsumptionWriter;
  readonly materialReturns: MaterialReturnReadRepository;
  readonly materialReturnWriter: MaterialReturnWriter;
  readonly materialWastages: MaterialWastageReadRepository;
  readonly materialWastageWriter: MaterialWastageWriter;
  readonly bills: CrudRepository<Bill>;
  readonly billingMachines: CrudRepository<BillingMachine>;
  readonly printJobs: CrudRepository<PrintJob>;
  readonly users: CrudRepository<User>;
  readonly sessions: SessionStore;
  loadDemoDataOnce(): boolean;
  getStatus(): DataStoreStatus;
}
