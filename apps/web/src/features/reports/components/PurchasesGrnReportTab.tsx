import { useState } from 'react';
import { PURCHASE_ORDER_STATUSES, type PurchaseOrderStatus } from '@inventory/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  INPUT_CLASS,
  LABEL_CLASS,
  LoadingBlock,
  PaginationBar,
  StatCard,
} from '../../../components/ui.js';
import { ApiClientError } from '../../../lib/api-client.js';
import { formatCurrency, formatDate, formatEnumLabel } from '../../../lib/format.js';
import { useDebouncedValue } from '../../../lib/use-debounced-value.js';
import { useAllSuppliers } from '../../suppliers/api.js';
import { usePurchasesGrnReport } from '../api.js';
import { ReportExportActions } from './ReportExportActions.js';
import {
  PoStatusBadge,
  ReportDateRangeInputs,
  ReportFiltersBar,
  UnitTotalsInline,
} from './ReportShared.js';

const PAGE_SIZE = 15;

export function PurchasesGrnReportTab() {
  const [search, setSearch] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [status, setStatus] = useState<PurchaseOrderStatus | ''>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebouncedValue(search, 250);
  const suppliers = useAllSuppliers();

  const query = usePurchasesGrnReport({
    page,
    limit: PAGE_SIZE,
    q: debouncedSearch,
    supplierId: supplierId || undefined,
    status: status || undefined,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    order: 'desc',
  });

  function resetFilters() {
    setSearch('');
    setSupplierId('');
    setStatus('');
    setFromDate('');
    setToDate('');
    setPage(1);
  }

  return (
    <div className="space-y-4">
      <ReportFiltersBar>
        <div>
          <label htmlFor="po-rpt-search" className={LABEL_CLASS}>
            Search
          </label>
          <input
            id="po-rpt-search"
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="PO #, supplier, or material…"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor="po-rpt-supplier" className={LABEL_CLASS}>
            Supplier
          </label>
          <select
            id="po-rpt-supplier"
            value={supplierId}
            onChange={(e) => {
              setSupplierId(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">All suppliers</option>
            {(suppliers.data ?? []).map((sup) => (
              <option key={sup.id} value={sup.id}>
                {sup.name} ({sup.supplierCode})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="po-rpt-status" className={LABEL_CLASS}>
            PO Status
          </label>
          <select
            id="po-rpt-status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as PurchaseOrderStatus | '');
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">All statuses</option>
            {PURCHASE_ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatEnumLabel(s)}
              </option>
            ))}
          </select>
        </div>
        <ReportDateRangeInputs
          idPrefix="po-rpt"
          fromDate={fromDate}
          toDate={toDate}
          onFromDateChange={(v) => {
            setFromDate(v);
            setPage(1);
          }}
          onToDateChange={(v) => {
            setToDate(v);
            setPage(1);
          }}
        />
        <div className="flex items-end justify-end sm:col-span-2 lg:col-span-3">
          <Button size="sm" variant="ghost" onClick={resetFilters}>
            Reset Filters
          </Button>
        </div>
      </ReportFiltersBar>

      <ReportExportActions
        slug="purchases-goods-receipts"
        filters={{
          q: debouncedSearch.trim() || undefined,
          supplierId: supplierId || undefined,
          status: status || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          order: 'desc',
        }}
      />

      {query.isLoading ? <LoadingBlock label="Loading purchase and GRN report…" /> : null}

      {query.isError ? (
        <ErrorBanner
          title="Unable to load purchase and GRN report"
          message={
            query.error instanceof ApiClientError
              ? query.error.message
              : 'An unexpected error occurred.'
          }
          onRetry={() => void query.refetch()}
        />
      ) : null}

      {query.data ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Purchase Orders"
              value={query.data.summary.totalPurchaseOrders}
              hint={`${query.data.summary.statusCounts.PARTIALLY_RECEIVED} partial · ${query.data.summary.statusCounts.RECEIVED} received`}
            />
            <StatCard label="Goods Receipts (GRNs)" value={query.data.summary.totalGoodsReceipts} />
            <StatCard
              label="Ordered vs Remaining"
              value={
                <div className="space-y-1.5">
                  <UnitTotalsInline totals={query.data.summary.orderedTotalsByUnit} />
                  <div className="text-xs font-normal text-slate-500">
                    Remaining:{' '}
                    <UnitTotalsInline totals={query.data.summary.remainingTotalsByUnit} />
                  </div>
                </div>
              }
            />
            <StatCard
              label="Totals by Currency"
              value={
                query.data.summary.totalsByCurrency.length === 0 ? (
                  <span className="text-sm font-normal text-slate-400">None</span>
                ) : (
                  <div className="space-y-1 text-sm">
                    {query.data.summary.totalsByCurrency.map((cur) => (
                      <div key={cur.currencyCode} className="font-mono">
                        <span className="font-semibold text-slate-900">
                          {formatCurrency(cur.totalOrderedValue, cur.currencyCode)}
                        </span>{' '}
                        <span className="text-xs font-normal text-slate-500">
                          ({formatCurrency(cur.totalReceivedValue, cur.currencyCode)} rec&apos;d)
                        </span>
                      </div>
                    ))}
                  </div>
                )
              }
            />
          </div>

          {query.data.summary.supplierSummary.length > 0 ? (
            <Card className="overflow-hidden">
              <div className="border-b border-slate-100 px-4 py-3">
                <h3 className="text-sm font-semibold text-slate-900">Supplier-wise Summary</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-600 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Supplier</th>
                      <th className="px-4 py-2.5 text-right">POs / GRNs</th>
                      <th className="px-4 py-2.5">Ordered Qty</th>
                      <th className="px-4 py-2.5">Received Qty</th>
                      <th className="px-4 py-2.5">Remaining Qty</th>
                      <th className="px-4 py-2.5 text-right">Value (Ordered / Received)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {query.data.summary.supplierSummary.map((sup) => (
                      <tr key={sup.supplierId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-slate-900">{sup.supplierName}</p>
                          <p className="font-mono text-xs text-slate-500">{sup.supplierCode}</p>
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-700">
                          {sup.purchaseOrderCount} / {sup.goodsReceiptCount}
                        </td>
                        <td className="px-4 py-2.5">
                          <UnitTotalsInline totals={sup.orderedTotalsByUnit} />
                        </td>
                        <td className="px-4 py-2.5">
                          <UnitTotalsInline totals={sup.receivedTotalsByUnit} />
                        </td>
                        <td className="px-4 py-2.5">
                          <UnitTotalsInline totals={sup.remainingTotalsByUnit} />
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700">
                          {sup.totalsByCurrency.map((cur) => (
                            <div key={cur.currencyCode}>
                              {formatCurrency(cur.totalOrderedValue, cur.currencyCode)} /{' '}
                              {formatCurrency(cur.totalReceivedValue, cur.currencyCode)}
                            </div>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}

          <Card className="overflow-hidden">
            {query.data.data.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No purchase orders match these filters"
                  description="Create purchase orders or adjust supplier, status, and date filters."
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      <tr>
                        <th className="px-4 py-3">PO Number</th>
                        <th className="px-4 py-3">Supplier</th>
                        <th className="px-4 py-3">Destination</th>
                        <th className="px-4 py-3">Order Date</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Ordered</th>
                        <th className="px-4 py-3">Received</th>
                        <th className="px-4 py-3">Remaining</th>
                        <th className="px-4 py-3 text-right">GRNs</th>
                        <th className="px-4 py-3 text-right">PO Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {query.data.data.map((row) => (
                        <tr key={row.purchaseOrderId} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-mono font-medium text-slate-900">
                            {row.poNumber}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{row.supplierName}</p>
                            <p className="font-mono text-xs text-slate-500">{row.supplierCode}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-slate-900">{row.destinationName}</p>
                            <p className="font-mono text-xs text-slate-500">
                              {row.destinationCode}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap text-slate-600">
                            {formatDate(row.orderDate)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <PoStatusBadge status={row.status} />
                          </td>
                          <td className="px-4 py-3">
                            <UnitTotalsInline totals={row.orderedTotalsByUnit} />
                          </td>
                          <td className="px-4 py-3">
                            <UnitTotalsInline totals={row.receivedTotalsByUnit} />
                          </td>
                          <td className="px-4 py-3">
                            <UnitTotalsInline totals={row.remainingTotalsByUnit} />
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <Badge tone={row.goodsReceiptCount > 0 ? 'emerald' : 'neutral'}>
                              {row.goodsReceiptCount} GRN{row.goodsReceiptCount === 1 ? '' : 's'}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-medium whitespace-nowrap text-slate-900">
                            <div>{formatCurrency(row.subtotal, row.currencyCode)}</div>
                            <div className="text-xs font-normal text-slate-500">
                              {formatCurrency(row.receivedValue, row.currencyCode)} rec&apos;d
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <PaginationBar
                  page={query.data.meta.page}
                  totalPages={query.data.meta.totalPages}
                  total={query.data.meta.total}
                  itemLabel="purchase orders"
                  onPageChange={setPage}
                />
              </>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
