import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import type {
  BillDto,
  BillType,
  GstSupplyType,
  LocationType,
  MeasurementUnit,
  PaymentMethod,
  StockAlertDto,
  StockDeductionSummaryDto,
} from '@inventory/shared';
import { Button, FeedbackBanner, INPUT_CLASS, LABEL_CLASS } from '../../components/ui.js';
import {
  AlertIcon,
  ArrowRightIcon,
  BarcodeIcon,
  CheckCircleIcon,
  PlusIcon,
  PrinterIcon,
  ReceiptIcon,
  TrashIcon,
} from '../../components/Icons.js';
import {
  formatScaledMoney,
  generateIdempotencyKey,
  getTodayIsoDate,
  parseScaledMoney,
} from '../../lib/decimal.js';
import { formatCurrency, formatQuantity } from '../../lib/format.js';
import { useMaterials } from '../materials/api.js';
import { useWarehouses } from '../warehouses/api.js';
import { useSites } from '../sites/api.js';
import { useStockBalances } from '../inventory/api.js';
import { useBillingMachines, useCreateBill } from './api.js';
import { computePosLinePreview, computePosTotalsPreview } from './billing-math.js';
import { useBarcodeScannerListener } from './hardware-bridge.js';

interface DraftLine {
  key: string;
  materialId?: string | undefined;
  skuCode?: string | undefined;
  description: string;
  hsnCode?: string | undefined;
  unit: MeasurementUnit;
  quantity: string;
  unitPrice: string;
  discountPercent: number;
  taxRate: number;
  locationType?: LocationType | undefined;
  locationId?: string | undefined;
}

const GST_RATES = [0, 5, 12, 18, 28];

interface BillingPosTabProps {
  onBillCreated: (bill: BillDto, openPrint: boolean) => void;
}

function playLowStockAlertChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore audio errors on headless/muted devices
  }
}

function notifyBrowserCriticalAlerts(alerts: readonly StockAlertDto[]) {
  const critical = alerts.filter(
    (a) => a.severity === 'CRITICAL_10_PERCENT' || a.severity === 'OUT_OF_STOCK',
  );
  if (critical.length === 0) return;
  playLowStockAlertChime();
  if (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'granted'
  ) {
    const first = critical[0]!;
    new Notification('SiteStock Critical Inventory Alert (≤10%)', {
      body:
        critical.length === 1
          ? first.message
          : `${critical.length} items are at ≤10% or out of stock, including ${first.materialName}.`,
    });
  }
}

export function BillingPosTab({ onBillCreated }: BillingPosTabProps) {
  const materialsQuery = useMaterials({
    page: 1,
    limit: 100,
    sort: 'name',
    order: 'asc',
    isActive: true,
  });
  const warehousesQuery = useWarehouses({
    page: 1,
    limit: 100,
    sort: 'name',
    order: 'asc',
    isActive: true,
  });
  const sitesQuery = useSites({ page: 1, limit: 100, sort: 'name', order: 'asc' });
  const machinesQuery = useBillingMachines();
  const createBillMutation = useCreateBill();

  // Fetch ALL stock balances across all warehouses and sites so POS sees every item's true stock
  const allStockBalancesQuery = useStockBalances({ page: 1, limit: 100 }, true);

  const materials = materialsQuery.data?.data ?? [];
  const warehouses = warehousesQuery.data?.data ?? [];
  const sites = sitesQuery.data?.data ?? [];
  const machines = machinesQuery.data?.data ?? [];
  const activeScanner = machines.find((m) => m.protocol === 'HID_SCANNER' && m.isActive);

  const locationNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of warehouses) map.set(`WAREHOUSE:${w.id}`, `${w.name} (${w.warehouseCode})`);
    for (const s of sites) map.set(`SITE:${s.id}`, `${s.name} (${s.siteCode})`);
    return map;
  }, [warehouses, sites]);

  const stockInfoByMaterial = useMemo(() => {
    const map = new Map<
      string,
      {
        totalQty: number;
        avgUnitCost: string;
        bestLocationType: LocationType;
        bestLocationId: string;
        locations: Array<{ locationType: LocationType; locationId: string; onHandQty: number }>;
      }
    >();
    for (const bal of allStockBalancesQuery.data?.data ?? []) {
      const qtyNum = Number(bal.onHandQty);
      if (qtyNum <= 0) continue;
      const existing = map.get(bal.materialId);
      if (!existing) {
        map.set(bal.materialId, {
          totalQty: qtyNum,
          avgUnitCost: bal.avgUnitCost,
          bestLocationType: bal.locationType,
          bestLocationId: bal.locationId,
          locations: [
            { locationType: bal.locationType, locationId: bal.locationId, onHandQty: qtyNum },
          ],
        });
      } else {
        existing.totalQty += qtyNum;
        existing.locations.push({
          locationType: bal.locationType,
          locationId: bal.locationId,
          onHandQty: qtyNum,
        });
        existing.locations.sort((a, b) => b.onHandQty - a.onHandQty);
        existing.bestLocationType = existing.locations[0]!.locationType;
        existing.bestLocationId = existing.locations[0]!.locationId;
      }
    }
    return map;
  }, [allStockBalancesQuery.data]);

  const [billType, setBillType] = useState<BillType>('POS_SALE');
  const [billDate, setBillDate] = useState(getTodayIsoDate());
  const [supplyType, setSupplyType] = useState<GstSupplyType>('INTRA_STATE');
  const [locationType, setLocationType] = useState<LocationType>('WAREHOUSE');
  const [locationId, setLocationId] = useState('');
  const [deductStock, setDeductStock] = useState(true);
  const [autoRoundOff, setAutoRoundOff] = useState(true);

  const [partyName, setPartyName] = useState('Walk-in Customer');
  const [partyPhone, setPartyPhone] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [externalMachineRef, setExternalMachineRef] = useState('');
  const [sourceMachineId, setSourceMachineId] = useState('');
  const [notes, setNotes] = useState('');

  const [barcodeInput, setBarcodeInput] = useState('');
  const [scannerEnabled, setScannerEnabled] = useState(true);
  const [lastScannedMsg, setLastScannedMsg] = useState<string | null>(null);

  const [lines, setLines] = useState<DraftLine[]>([]);
  const [collectPaymentNow, setCollectPaymentNow] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [paymentRef, setPaymentRef] = useState('');
  const [tenderedAmount, setTenderedAmount] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [lastDeductions, setLastDeductions] = useState<StockDeductionSummaryDto[]>([]);
  const [lastStockAlerts, setLastStockAlerts] = useState<StockAlertDto[]>([]);

  useEffect(() => {
    if (!locationId) {
      if (locationType === 'WAREHOUSE' && warehouses[0]) {
        setLocationId(warehouses[0].id);
      } else if (locationType === 'SITE' && sites[0]) {
        setLocationId(sites[0].id);
      }
    }
  }, [locationType, locationId, warehouses, sites]);

  useEffect(() => {
    if (!sourceMachineId && machines.length > 0) {
      const def = machines.find((m) => m.isDefault) ?? machines[0];
      if (def) setSourceMachineId(def.id);
    }
  }, [machines, sourceMachineId]);

  function addMaterialToCart(materialId: string) {
    const mat = materials.find((m) => m.id === materialId);
    if (!mat) return;
    const stockInfo = stockInfoByMaterial.get(mat.id);
    const defaultPrice = stockInfo?.avgUnitCost
      ? stockInfo.avgUnitCost.replace(/(\.\d{2})\d+$/, '$1')
      : '100.00';

    // Pick the exact location that holds this material if current default location has none
    const hasAtSelected = stockInfo?.locations.some(
      (loc) =>
        loc.locationType === locationType && loc.locationId === locationId && loc.onHandQty > 0,
    );
    const chosenLocType = hasAtSelected
      ? locationType
      : (stockInfo?.bestLocationType ?? locationType);
    const chosenLocId = hasAtSelected
      ? locationId
      : (stockInfo?.bestLocationId ?? (locationId || undefined));

    setLines((prev) => {
      const existingIdx = prev.findIndex((l) => l.materialId === mat.id);
      if (existingIdx >= 0) {
        const copy = [...prev];
        const curr = copy[existingIdx]!;
        const nextQty = (Number(curr.quantity || '0') + 1).toString();
        copy[existingIdx] = { ...curr, quantity: nextQty };
        return copy;
      }
      return [
        ...prev,
        {
          key: `${mat.id}-${Date.now()}`,
          materialId: mat.id,
          skuCode: mat.materialCode,
          description: mat.name,
          unit: mat.unit,
          quantity: '1',
          unitPrice: defaultPrice,
          discountPercent: 0,
          taxRate: 18,
          locationType: chosenLocType,
          locationId: chosenLocId,
        },
      ];
    });
  }

  function handleBarcodeSubmit(rawCode: string) {
    const code = rawCode.trim();
    if (!code) return;
    const match = materials.find(
      (m) =>
        m.materialCode.toLowerCase() === code.toLowerCase() ||
        m.name.toLowerCase().includes(code.toLowerCase()),
    );
    if (!match) {
      setLastScannedMsg(`No catalog material matched "${code}".`);
      return;
    }
    addMaterialToCart(match.id);
    setBarcodeInput('');
    setLastScannedMsg(`Added ${match.materialCode} — ${match.name}`);
  }

  useBarcodeScannerListener(
    (code) => handleBarcodeSubmit(code),
    scannerEnabled,
    activeScanner?.connectionConfig.maxKeyIntervalMs ?? 80,
  );

  function addCustomLine() {
    setLines((prev) => [
      ...prev,
      {
        key: `custom-${Date.now()}-${prev.length}`,
        description: '',
        unit: 'piece',
        quantity: '1',
        unitPrice: '0.00',
        discountPercent: 0,
        taxRate: 18,
      },
    ]);
  }

  function updateLine(key: string, patch: Partial<DraftLine>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function removeLine(key: string) {
    setLines((prev) => prev.filter((l) => l.key !== key));
  }

  const lineCalcs = useMemo(
    () =>
      lines.map((l) =>
        computePosLinePreview(l.quantity, l.unitPrice, l.discountPercent, l.taxRate, supplyType),
      ),
    [lines, supplyType],
  );

  const totals = useMemo(
    () => computePosTotalsPreview(lineCalcs, autoRoundOff),
    [lineCalcs, autoRoundOff],
  );

  const changeDue = useMemo(() => {
    if (!collectPaymentNow || !tenderedAmount.trim()) return null;
    const tendered = parseScaledMoney(tenderedAmount);
    const grand = parseScaledMoney(totals.grandTotal);
    if (tendered === null || grand === null) return null;
    if (tendered < grand) return null;
    return formatScaledMoney(tendered - grand);
  }, [collectPaymentNow, tenderedAmount, totals.grandTotal]);

  async function handleSubmit(issueImmediately: boolean, openPrint: boolean) {
    setErrorMsg(null);
    setSuccessMsg(null);
    setLastDeductions([]);
    setLastStockAlerts([]);

    if (lines.length === 0) {
      setErrorMsg('Add at least one material or line item to create a bill.');
      return;
    }
    if (lines.some((l) => !l.description.trim())) {
      setErrorMsg('Every line item needs a description.');
      return;
    }

    const payAmountStr =
      collectPaymentNow && issueImmediately
        ? tenderedAmount.trim()
          ? (() => {
              const t = parseScaledMoney(tenderedAmount);
              const g = parseScaledMoney(totals.grandTotal);
              if (t !== null && g !== null) {
                return formatScaledMoney(t > g ? g : t);
              }
              return totals.grandTotal;
            })()
          : totals.grandTotal
        : null;

    try {
      const created = await createBillMutation.mutateAsync({
        billType,
        billDate,
        currencyCode: 'INR',
        supplyType,
        partyName: partyName.trim() || 'Walk-in Customer',
        partyPhone: partyPhone.trim() || undefined,
        partyGstin: partyGstin.trim() || undefined,
        locationType: billType === 'SUPPLIER_BILL' ? undefined : locationType,
        locationId: billType === 'SUPPLIER_BILL' ? undefined : locationId || undefined,
        siteId:
          billType === 'SITE_BILL' && locationType === 'SITE' ? locationId || undefined : undefined,
        sourceMachineId: sourceMachineId || undefined,
        externalMachineRef: externalMachineRef.trim() || undefined,
        deductStock: billType !== 'SUPPLIER_BILL' && deductStock,
        issueImmediately,
        autoRoundOff,
        items: lines.map((l) => ({
          materialId: l.materialId,
          skuCode: l.skuCode || undefined,
          description: l.description.trim(),
          hsnCode: l.hsnCode || undefined,
          unit: l.unit,
          quantity: l.quantity.trim(),
          unitPrice: l.unitPrice.trim(),
          discountPercent: l.discountPercent,
          taxRate: l.taxRate,
          locationType: billType === 'SUPPLIER_BILL' ? undefined : l.locationType,
          locationId: billType === 'SUPPLIER_BILL' ? undefined : l.locationId,
        })),
        initialPayment:
          payAmountStr && payAmountStr !== '0.00'
            ? {
                method: paymentMethod,
                amount: payAmountStr,
                referenceNumber: paymentRef.trim() || undefined,
              }
            : undefined,
        notes: notes.trim() || undefined,
        idempotencyKey: generateIdempotencyKey('bill'),
      });

      setLines([]);
      setTenderedAmount('');
      setPaymentRef('');
      setExternalMachineRef('');
      setNotes('');
      setSuccessMsg(
        `Processed ${created.billNumber} (${formatCurrency(created.grandTotal, created.currencyCode)})${
          created.stockDeducted ? ' — inventory automatically deducted.' : '.'
        }`,
      );
      if (created.stockDeductions && created.stockDeductions.length > 0) {
        setLastDeductions(created.stockDeductions);
      }
      if (created.stockAlerts && created.stockAlerts.length > 0) {
        setLastStockAlerts(created.stockAlerts);
        notifyBrowserCriticalAlerts(created.stockAlerts);
      }
      onBillCreated(created, openPrint);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create bill.');
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left 8 cols */}
      <div className="space-y-4 lg:col-span-8">
        {errorMsg ? (
          <FeedbackBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
        ) : null}

        {successMsg ? (
          <div className="space-y-2 rounded-2xl border border-[#C9E0D1] bg-[#E7F2EB] p-4 text-sm text-[#1F4F35]">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircleIcon className="h-4 w-4 shrink-0 text-[#256341]" />
                <span>{successMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSuccessMsg(null);
                  setLastDeductions([]);
                }}
                className="text-xs font-medium text-[#256341] hover:underline"
              >
                Dismiss
              </button>
            </div>
            {lastDeductions.length > 0 ? (
              <div className="grid gap-1.5 pt-1 sm:grid-cols-2">
                {lastDeductions.map((d) => (
                  <div
                    key={`${d.materialId}-${d.locationId}`}
                    className="rounded-xl bg-white/80 px-3 py-1.5 text-xs text-[#1E2421]"
                  >
                    <p className="font-semibold">
                      {d.materialName}{' '}
                      <span className="font-mono text-[#6B7572]">({d.materialCode})</span>
                    </p>
                    <p className="text-[#4B4740]">
                      Stock: <span className="font-mono">{formatQuantity(d.previousQty)}</span> →{' '}
                      <span className="font-mono font-bold text-[#256341]">
                        {formatQuantity(d.remainingQty)} {d.unit}
                      </span>{' '}
                      at {d.locationName}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Immediate ≤10% Critical Low-Stock Alert Trigger Banner */}
        {lastStockAlerts.length > 0 ? (
          <div
            role="alert"
            className="rounded-2xl border border-[#E5B8AF] bg-[#FDF1EE] p-4 text-sm text-[#7A271A]"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertIcon className="mt-0.5 h-5 w-5 shrink-0 text-[#B3402E]" />
                <div className="space-y-1.5">
                  <p className="font-bold">Inventory Low-Stock Alert (≤10% Threshold)</p>
                  {lastStockAlerts.map((alert) => (
                    <div key={alert.materialId} className="text-xs">
                      <p className="font-semibold">{alert.message}</p>
                      <div className="mt-1 flex max-w-xs items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#F2D5CF]">
                          <div
                            className="h-full rounded-full bg-[#B3402E]"
                            style={{
                              width: `${Math.max(alert.percentRemaining, alert.severity === 'OUT_OF_STOCK' ? 0 : 4)}%`,
                            }}
                          />
                        </div>
                        <span className="font-mono font-bold">{alert.percentRemaining}% left</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <Link
                to="/inventory/operations?tab=in"
                className="inline-flex items-center gap-1 rounded-xl bg-[#B3402E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#963425]"
              >
                Restock Now
                <ArrowRightIcon className="h-3 w-3" />
              </Link>
            </div>
          </div>
        ) : null}

        {/* Universal Barcode / SKU Scanner Bar */}
        <div className="rounded-2xl border border-[#E6E0D4] bg-white p-4 shadow-[0_1px_3px_rgba(30,36,33,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1E2421]">
              <BarcodeIcon className="h-4 w-4 text-[#C26D3A]" />
              <span>Scan Barcode or Quick-Add Material</span>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#5F5B53]">
              <input
                type="checkbox"
                checked={scannerEnabled}
                onChange={(e) => setScannerEnabled(e.target.checked)}
                className="accent-[#C26D3A]"
              />
              <span>HID Barcode Scanner {scannerEnabled ? 'Listening' : 'Paused'}</span>
            </label>
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              handleBarcodeSubmit(barcodeInput);
            }}
          >
            <input
              type="text"
              data-barcode-input="true"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              placeholder="Scan barcode or type material code (e.g. MAT-CEM-001) and press Enter…"
              className={INPUT_CLASS}
            />
            <Button type="submit" variant="secondary">
              Add
            </Button>
          </form>
          {lastScannedMsg ? (
            <p className="mt-1.5 text-xs font-medium text-[#256341]">{lastScannedMsg}</p>
          ) : null}

          <div className="mt-3 flex flex-wrap gap-1.5">
            {materials.slice(0, 10).map((mat) => {
              const info = stockInfoByMaterial.get(mat.id);
              return (
                <button
                  key={mat.id}
                  type="button"
                  onClick={() => addMaterialToCart(mat.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E0D4] bg-[#FBF9F5] px-2.5 py-1 text-xs font-medium text-[#34423F] transition hover:border-[#C26D3A] hover:bg-[#FDF6F1]"
                >
                  <span>{mat.materialCode}</span>
                  <span className="max-w-[120px] truncate text-[#6B7572]">{mat.name}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      !info || info.totalQty <= 0
                        ? 'bg-[#F9E6E2] text-[#A33927]'
                        : 'bg-[#E7F2EB] text-[#256341]'
                    }`}
                  >
                    {info ? formatQuantity(String(info.totalQty)) : '0'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bill & Customer Metadata */}
        <div className="rounded-2xl border border-[#E6E0D4] bg-white p-4 shadow-[0_1px_3px_rgba(30,36,33,0.04)]">
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="pos-bill-type" className={LABEL_CLASS}>
                Bill Type
              </label>
              <select
                id="pos-bill-type"
                className={INPUT_CLASS}
                value={billType}
                onChange={(e) => {
                  const next = e.target.value as BillType;
                  setBillType(next);
                  // Always re-enable stock deduction when switching back from SUPPLIER_BILL
                  setDeductStock(next !== 'SUPPLIER_BILL');
                }}
              >
                <option value="POS_SALE">POS / Counter Sale</option>
                <option value="SITE_BILL">Site Project Bill</option>
                <option value="SUPPLIER_BILL">Supplier Bill (Payable)</option>
              </select>
            </div>
            <div>
              <label htmlFor="pos-bill-date" className={LABEL_CLASS}>
                Bill Date
              </label>
              <input
                id="pos-bill-date"
                type="date"
                className={INPUT_CLASS}
                value={billDate}
                onChange={(e) => setBillDate(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="pos-gst-supply" className={LABEL_CLASS}>
                GST Supply Type
              </label>
              <select
                id="pos-gst-supply"
                className={INPUT_CLASS}
                value={supplyType}
                onChange={(e) => setSupplyType(e.target.value as GstSupplyType)}
              >
                <option value="INTRA_STATE">Intra-State (CGST+SGST)</option>
                <option value="INTER_STATE">Inter-State (IGST)</option>
                <option value="EXEMPT">Tax Exempt (0%)</option>
              </select>
            </div>
            <div>
              <label htmlFor="pos-machine-source" className={LABEL_CLASS}>
                Billing Machine
              </label>
              <select
                id="pos-machine-source"
                className={INPUT_CLASS}
                value={sourceMachineId}
                onChange={(e) => setSourceMachineId(e.target.value)}
              >
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="pos-party-name" className={LABEL_CLASS}>
                Customer / Party Name
              </label>
              <input
                id="pos-party-name"
                type="text"
                className={INPUT_CLASS}
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="pos-party-phone" className={LABEL_CLASS}>
                Phone
              </label>
              <input
                id="pos-party-phone"
                type="text"
                className={INPUT_CLASS}
                placeholder="+91-..."
                value={partyPhone}
                onChange={(e) => setPartyPhone(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="pos-party-gstin" className={LABEL_CLASS}>
                GSTIN (Optional)
              </label>
              <input
                id="pos-party-gstin"
                type="text"
                className={INPUT_CLASS}
                placeholder="27AA..."
                value={partyGstin}
                onChange={(e) => setPartyGstin(e.target.value)}
              />
            </div>
          </div>

          {billType !== 'SUPPLIER_BILL' ? (
            <div className="mt-3 grid gap-3 border-t border-[#F2EFE9] pt-3 sm:grid-cols-3">
              <div>
                <label htmlFor="pos-loc-type" className={LABEL_CLASS}>
                  Default Source Type
                </label>
                <select
                  id="pos-loc-type"
                  className={INPUT_CLASS}
                  value={locationType}
                  onChange={(e) => {
                    setLocationType(e.target.value as LocationType);
                    setLocationId('');
                  }}
                >
                  <option value="WAREHOUSE">Warehouse</option>
                  <option value="SITE">Construction Site</option>
                </select>
              </div>
              <div>
                <label htmlFor="pos-loc-id" className={LABEL_CLASS}>
                  Default Dispatch Location
                </label>
                <select
                  id="pos-loc-id"
                  className={INPUT_CLASS}
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                >
                  {locationType === 'WAREHOUSE'
                    ? warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.warehouseCode})
                        </option>
                      ))
                    : sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.siteCode})
                        </option>
                      ))}
                </select>
              </div>
              <div className="flex items-end pb-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#256341]">
                  <input
                    type="checkbox"
                    checked={deductStock}
                    onChange={(e) => setDeductStock(e.target.checked)}
                    className="accent-[#256341]"
                  />
                  <span>Auto-deduct from Inventory Stock</span>
                </label>
              </div>
            </div>
          ) : null}
        </div>

        {/* Line Items */}
        <div className="rounded-2xl border border-[#E6E0D4] bg-white p-4 shadow-[0_1px_3px_rgba(30,36,33,0.04)]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#1E2421]">
              Bill Line Items ({lines.length})
            </h2>
            <div className="flex gap-2">
              <select
                aria-label="Add material from catalog"
                className="rounded-xl border border-[#DDD6C8] bg-[#FBF9F5] px-2.5 py-1.5 text-xs text-[#1E2421]"
                value=""
                onChange={(e) => {
                  if (e.target.value) addMaterialToCart(e.target.value);
                }}
              >
                <option value="">+ Select Material…</option>
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.materialCode} — {m.name} ({m.unit})
                  </option>
                ))}
              </select>
              {!deductStock || billType === 'SUPPLIER_BILL' ? (
                <Button variant="secondary" size="sm" onClick={addCustomLine}>
                  <PlusIcon className="h-3.5 w-3.5" />
                  Custom Item
                </Button>
              ) : null}
            </div>
          </div>

          {lines.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#DCD5C7] bg-[#FBF9F5] px-4 py-10 text-center">
              <ReceiptIcon className="mx-auto h-7 w-7 text-[#969086]" />
              <p className="mt-2 text-sm font-medium text-[#4B4740]">No items added yet</p>
              <p className="mt-0.5 text-xs text-[#7D786F]">
                Scan a barcode above, click a quick-add material chip, or pick from the catalog.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[660px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E6E0D4] text-[#6B7572]">
                    <th className="py-2 pr-2 font-medium">Item / Stock Source</th>
                    <th className="w-20 py-2 px-1 font-medium">Qty</th>
                    <th className="w-24 py-2 px-1 font-medium">Rate (₹)</th>
                    <th className="w-16 py-2 px-1 font-medium">Disc%</th>
                    <th className="w-20 py-2 px-1 font-medium">GST%</th>
                    <th className="w-24 py-2 pl-1 text-right font-medium">Total</th>
                    <th className="w-8 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2EFE9]">
                  {lines.map((line, idx) => {
                    const calc = lineCalcs[idx]!;
                    const info = line.materialId
                      ? stockInfoByMaterial.get(line.materialId)
                      : undefined;
                    const locLabel =
                      line.locationType && line.locationId
                        ? locationNameById.get(`${line.locationType}:${line.locationId}`)
                        : undefined;
                    return (
                      <tr key={line.key} className="align-top">
                        <td className="py-2 pr-2">
                          <input
                            type="text"
                            value={line.description}
                            onChange={(e) => updateLine(line.key, { description: e.target.value })}
                            placeholder="Item description"
                            className="w-full rounded-lg border border-[#E6E0D4] px-2 py-1 text-xs font-medium text-[#1E2421]"
                          />
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-[#7D786F]">
                            {line.skuCode ? <span>{line.skuCode}</span> : null}
                            <span>Unit: {line.unit}</span>
                            {info ? (
                              <span className="font-semibold text-[#256341]">
                                On hand: {formatQuantity(String(info.totalQty))} {line.unit}
                              </span>
                            ) : line.materialId ? (
                              <span className="font-semibold text-[#A33927]">Out of stock</span>
                            ) : null}
                            {locLabel ? (
                              <span className="rounded bg-[#F5F2EC] px-1.5 py-0.5 text-[#4B4740]">
                                From: {locLabel}
                              </span>
                            ) : null}
                            <input
                              type="text"
                              value={line.hsnCode ?? ''}
                              onChange={(e) => updateLine(line.key, { hsnCode: e.target.value })}
                              placeholder="HSN"
                              className="w-16 rounded border border-[#E6E0D4] px-1 py-0.5 text-[10px]"
                            />
                          </div>
                        </td>
                        <td className="py-2 px-1">
                          <input
                            type="text"
                            value={line.quantity}
                            onChange={(e) => updateLine(line.key, { quantity: e.target.value })}
                            className="w-full rounded-lg border border-[#DDD6C8] px-2 py-1 text-right text-xs"
                          />
                        </td>
                        <td className="py-2 px-1">
                          <input
                            type="text"
                            value={line.unitPrice}
                            onChange={(e) => updateLine(line.key, { unitPrice: e.target.value })}
                            className="w-full rounded-lg border border-[#DDD6C8] px-2 py-1 text-right text-xs"
                          />
                        </td>
                        <td className="py-2 px-1">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            value={line.discountPercent}
                            onChange={(e) =>
                              updateLine(line.key, { discountPercent: Number(e.target.value || 0) })
                            }
                            className="w-full rounded-lg border border-[#DDD6C8] px-1.5 py-1 text-right text-xs"
                          />
                        </td>
                        <td className="py-2 px-1">
                          <select
                            value={line.taxRate}
                            onChange={(e) =>
                              updateLine(line.key, { taxRate: Number(e.target.value) })
                            }
                            disabled={supplyType === 'EXEMPT'}
                            className="w-full rounded-lg border border-[#DDD6C8] px-1.5 py-1 text-xs"
                          >
                            {GST_RATES.map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 pl-1 text-right">
                          <p className="font-semibold text-[#1E2421]">
                            {formatCurrency(calc.lineTotal)}
                          </p>
                          <p className="text-[10px] text-[#7D786F]">
                            Tax: {formatCurrency(calc.taxAmount)}
                          </p>
                        </td>
                        <td className="py-2 pl-1 text-right">
                          <button
                            type="button"
                            onClick={() => removeLine(line.key)}
                            aria-label="Remove line"
                            className="rounded-lg p-1 text-[#7D786F] hover:bg-[#F9E6E2] hover:text-[#A33927]"
                          >
                            <TrashIcon className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Right 4 cols */}
      <div className="space-y-4 lg:col-span-4">
        <div className="sticky top-20 space-y-4 rounded-2xl border border-[#E6E0D4] bg-white p-5 shadow-[0_2px_8px_rgba(30,36,33,0.05)]">
          <div className="flex items-center justify-between border-b border-[#EFECE4] pb-3">
            <h2 className="text-base font-semibold text-[#1E2421]">Invoice Summary</h2>
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#5F5B53]">
              <input
                type="checkbox"
                checked={autoRoundOff}
                onChange={(e) => setAutoRoundOff(e.target.checked)}
                className="accent-[#C26D3A]"
              />
              Round off
            </label>
          </div>

          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-[#5F5B53]">
              <span>Subtotal</span>
              <span>{formatCurrency(totals.subtotal)}</span>
            </div>
            {totals.discountTotal !== '0.00' ? (
              <div className="flex justify-between text-[#256341]">
                <span>Discount</span>
                <span>-{formatCurrency(totals.discountTotal)}</span>
              </div>
            ) : null}
            <div className="flex justify-between text-[#5F5B53]">
              <span>Taxable Value</span>
              <span>{formatCurrency(totals.taxableTotal)}</span>
            </div>
            {supplyType === 'INTER_STATE' ? (
              <div className="flex justify-between text-[#5F5B53]">
                <span>IGST</span>
                <span>{formatCurrency(totals.igstTotal)}</span>
              </div>
            ) : supplyType === 'INTRA_STATE' ? (
              <>
                <div className="flex justify-between text-[#5F5B53]">
                  <span>CGST</span>
                  <span>{formatCurrency(totals.cgstTotal)}</span>
                </div>
                <div className="flex justify-between text-[#5F5B53]">
                  <span>SGST</span>
                  <span>{formatCurrency(totals.sgstTotal)}</span>
                </div>
              </>
            ) : null}
            {totals.roundOff !== '0.00' ? (
              <div className="flex justify-between text-xs text-[#7D786F]">
                <span>Round Off</span>
                <span>{totals.roundOff}</span>
              </div>
            ) : null}
            <div className="flex items-baseline justify-between border-t border-[#E6E0D4] pt-3">
              <span className="font-semibold text-[#1E2421]">Grand Total</span>
              <span className="text-2xl font-bold tracking-tight text-[#1E2421]">
                {formatCurrency(totals.grandTotal)}
              </span>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-[#E6E0D4] bg-[#FBF9F5] p-3.5">
            <label className="flex cursor-pointer items-center justify-between text-xs font-semibold text-[#1E2421]">
              <span>Collect Payment Now</span>
              <input
                type="checkbox"
                checked={collectPaymentNow}
                onChange={(e) => setCollectPaymentNow(e.target.checked)}
                className="accent-[#C26D3A]"
              />
            </label>
            {collectPaymentNow ? (
              <>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'CREDIT'] as PaymentMethod[]
                  ).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                        paymentMethod === method
                          ? 'border-[#C26D3A] bg-[#C26D3A] text-white'
                          : 'border-[#DDD6C8] bg-white text-[#4B4740] hover:bg-[#F2EFE9]'
                      }`}
                    >
                      {method === 'BANK_TRANSFER' ? 'Bank' : method}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="pos-tendered"
                      className="mb-1 block text-[11px] font-medium text-[#5F5B53]"
                    >
                      Tendered (₹)
                    </label>
                    <input
                      id="pos-tendered"
                      type="text"
                      placeholder={totals.grandTotal}
                      value={tenderedAmount}
                      onChange={(e) => setTenderedAmount(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="pos-pay-ref"
                      className="mb-1 block text-[11px] font-medium text-[#5F5B53]"
                    >
                      UTR / Auth Ref
                    </label>
                    <input
                      id="pos-pay-ref"
                      type="text"
                      placeholder="Optional"
                      value={paymentRef}
                      onChange={(e) => setPaymentRef(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                {changeDue && changeDue !== '0.00' ? (
                  <div className="flex justify-between rounded-lg bg-[#E7F2EB] px-3 py-1.5 text-xs font-semibold text-[#256341]">
                    <span>Change to Return</span>
                    <span>{formatCurrency(changeDue)}</span>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Machine / Bill Ref #"
              value={externalMachineRef}
              onChange={(e) => setExternalMachineRef(e.target.value)}
              className="rounded-xl border border-[#DDD6C8] px-3 py-2 text-xs"
            />
            <input
              type="text"
              placeholder="Notes (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="rounded-xl border border-[#DDD6C8] px-3 py-2 text-xs"
            />
          </div>

          <div className="space-y-2 pt-1">
            <Button
              variant="primary"
              className="w-full"
              disabled={createBillMutation.isPending || lines.length === 0}
              onClick={() => void handleSubmit(true, true)}
            >
              <PrinterIcon className="h-4 w-4" />
              {createBillMutation.isPending ? 'Processing…' : 'Create Bill & Print Receipt'}
            </Button>
            <Button
              variant="secondary"
              className="w-full"
              disabled={createBillMutation.isPending || lines.length === 0}
              onClick={() => void handleSubmit(false, false)}
            >
              Save as Draft
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
