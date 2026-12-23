import { useState } from 'react';
import type {
  BillDto,
  BillStatus,
  BillType,
  PaymentMethod,
  PaymentStatus,
} from '@inventory/shared';
import {
  Badge,
  Button,
  FeedbackBanner,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
  PaginationBar,
} from '../../components/ui.js';
import { DownloadIcon, PrinterIcon, SearchIcon, UploadIcon } from '../../components/Icons.js';
import { formatCurrency, formatDate } from '../../lib/format.js';
import { useAuth } from '../auth/AuthProvider.js';
import { PERMISSIONS } from '@inventory/shared';
import { useWarehouses } from '../warehouses/api.js';
import {
  useBillingMachines,
  useBillingSummary,
  useBills,
  useImportBills,
  useIssueBill,
  useRecordBillPayment,
  useVoidBill,
} from './api.js';

interface BillsListTabProps {
  onOpenPrint: (bill: BillDto) => void;
}

const STATUS_TONE: Record<BillStatus, 'slate' | 'blue' | 'emerald' | 'rose'> = {
  DRAFT: 'slate',
  ISSUED: 'blue',
  PAID: 'emerald',
  VOID: 'rose',
};

const PAY_TONE: Record<PaymentStatus, 'amber' | 'blue' | 'emerald' | 'slate'> = {
  UNPAID: 'amber',
  PARTIALLY_PAID: 'blue',
  PAID: 'emerald',
  REFUNDED: 'slate',
};

export function BillsListTab({ onOpenPrint }: BillsListTabProps) {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission(PERMISSIONS.BILLS_CREATE);
  const canApprove = hasPermission(PERMISSIONS.BILLS_APPROVE);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<BillStatus | ''>('');
  const [typeFilter, setTypeFilter] = useState<BillType | ''>('');
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const [paymentBill, setPaymentBill] = useState<BillDto | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('UPI');
  const [payAmount, setPayAmount] = useState('');
  const [payRef, setPayRef] = useState('');

  const [voidTarget, setVoidTarget] = useState<BillDto | null>(null);
  const [voidReason, setVoidReason] = useState('');

  const [importOpen, setImportOpen] = useState(false);
  const [importFormat, setImportFormat] = useState<'CSV' | 'JSON'>('CSV');
  const [importContent, setImportContent] = useState(
    'billDate,partyName,ref,skuCode,description,quantity,unitPrice,taxRate,paymentMethod\n2026-12-23,Metro Civil Works,ECR-904,MAT-CEM-001,OPC 53 Grade Cement,10,425.00,28,UPI',
  );
  const [importMachineId, setImportMachineId] = useState('');
  const [importWarehouseId, setImportWarehouseId] = useState('');
  const [importDeductStock, setImportDeductStock] = useState(false);

  const summaryQuery = useBillingSummary();
  const billsQuery = useBills({
    page,
    limit: 15,
    sort: 'createdAt',
    order: 'desc',
    q: search || undefined,
    status: statusFilter || undefined,
    billType: typeFilter || undefined,
  });
  const machinesQuery = useBillingMachines();
  const warehousesQuery = useWarehouses({
    page: 1,
    limit: 50,
    sort: 'name',
    order: 'asc',
    isActive: true,
  });

  const issueMutation = useIssueBill();
  const paymentMutation = useRecordBillPayment();
  const voidMutation = useVoidBill();
  const importMutation = useImportBills();

  const summary = summaryQuery.data;
  const bills = billsQuery.data?.data ?? [];
  const meta = billsQuery.data?.meta;

  async function handleExportCsv() {
    try {
      const response = await fetch('/api/v1/billing/export', { credentials: 'include' });
      if (!response.ok) throw new Error('Failed to export bills CSV.');
      const text = await response.text();
      const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sitestock-bills.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Export failed.',
      });
    }
  }

  async function handleIssue(bill: BillDto) {
    try {
      await issueMutation.mutateAsync(bill.id);
      setFeedback({ tone: 'success', message: `${bill.billNumber} issued.` });
    } catch (err) {
      setFeedback({ tone: 'error', message: err instanceof Error ? err.message : 'Issue failed.' });
    }
  }

  async function handleRecordPayment() {
    if (!paymentBill) return;
    try {
      await paymentMutation.mutateAsync({
        id: paymentBill.id,
        input: {
          method: payMethod,
          amount: payAmount.trim(),
          referenceNumber: payRef.trim() || undefined,
        },
      });
      setFeedback({
        tone: 'success',
        message: `Recorded ₹${payAmount.trim()} payment on ${paymentBill.billNumber}.`,
      });
      setPaymentBill(null);
      setPayAmount('');
      setPayRef('');
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to record payment.',
      });
    }
  }

  async function handleVoidConfirm() {
    if (!voidTarget) return;
    try {
      await voidMutation.mutateAsync({ id: voidTarget.id, reason: voidReason.trim() });
      setFeedback({
        tone: 'success',
        message: `${voidTarget.billNumber} voided${voidTarget.stockDeducted ? ' and stock restored' : ''}.`,
      });
      setVoidTarget(null);
      setVoidReason('');
    } catch (err) {
      setFeedback({ tone: 'error', message: err instanceof Error ? err.message : 'Void failed.' });
    }
  }

  async function handleImportSubmit() {
    try {
      const result = await importMutation.mutateAsync({
        sourceMachineId: importMachineId || undefined,
        format: importFormat,
        content: importContent,
        defaultLocationType: importWarehouseId ? 'WAREHOUSE' : undefined,
        defaultLocationId: importWarehouseId || undefined,
        deductStock: importDeductStock && Boolean(importWarehouseId),
      });
      setImportOpen(false);
      setFeedback({
        tone: result.errors.length > 0 ? 'info' : 'success',
        message: `Imported ${result.importedCount} bill(s) from machine export${
          result.skippedCount > 0 ? `, skipped ${result.skippedCount}` : ''
        }.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Import failed.',
      });
    }
  }

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      {summary ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#E6E0D4] bg-white p-4">
            <p className="text-xs font-medium text-[#6B7572]">Total Billed Sales</p>
            <p className="mt-1 text-xl font-bold text-[#1E2421]">
              {formatCurrency(summary.totalSalesAmount, summary.currencyCode)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#7D786F]">
              {summary.totalBills} bills · {summary.draftBills} drafts
            </p>
          </div>
          <div className="rounded-2xl border border-[#E6E0D4] bg-white p-4">
            <p className="text-xs font-medium text-[#6B7572]">Collected Revenue</p>
            <p className="mt-1 text-xl font-bold text-[#256341]">
              {formatCurrency(summary.totalCollectedAmount, summary.currencyCode)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#7D786F]">{summary.paidBills} fully paid</p>
          </div>
          <div className="rounded-2xl border border-[#E6E0D4] bg-white p-4">
            <p className="text-xs font-medium text-[#6B7572]">Outstanding Receivables</p>
            <p className="mt-1 text-xl font-bold text-[#945614]">
              {formatCurrency(summary.totalOutstandingAmount, summary.currencyCode)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#7D786F]">
              GST collected: {formatCurrency(summary.totalTaxAmount, summary.currencyCode)}
            </p>
          </div>
          <div className="rounded-2xl border border-[#E6E0D4] bg-white p-4">
            <p className="text-xs font-medium text-[#6B7572]">Billing Machines</p>
            <p className="mt-1 text-xl font-bold text-[#1E2421]">
              {summary.connectedMachines} / {summary.totalMachines}
            </p>
            <p className="mt-0.5 text-[11px] text-[#7D786F]">
              Ready / online · {summary.recentPrintJobs} print jobs
            </p>
          </div>
        </div>
      ) : null}

      {feedback ? (
        <FeedbackBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      ) : null}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6E0D4] bg-white p-4">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#969086]" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search bill #, customer, GSTIN, machine ref…"
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>
          <select
            aria-label="Filter by bill type"
            className="rounded-xl border border-[#DDD6C8] bg-white px-3 py-2 text-xs text-[#1E2421]"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as BillType | '');
              setPage(1);
            }}
          >
            <option value="">All Types</option>
            <option value="POS_SALE">POS Sale</option>
            <option value="SITE_BILL">Site Bill</option>
            <option value="SUPPLIER_BILL">Supplier Bill</option>
          </select>
          <select
            aria-label="Filter by status"
            className="rounded-xl border border-[#DDD6C8] bg-white px-3 py-2 text-xs text-[#1E2421]"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as BillStatus | '');
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="ISSUED">Issued</option>
            <option value="PAID">Paid</option>
            <option value="VOID">Void</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCreate ? (
            <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
              <UploadIcon className="h-3.5 w-3.5" />
              Import from Machine
            </Button>
          ) : null}
          <Button variant="secondary" size="sm" onClick={() => void handleExportCsv()}>
            <DownloadIcon className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-[#E6E0D4] bg-white shadow-[0_1px_3px_rgba(30,36,33,0.04)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-[#E6E0D4] bg-[#FBF9F5] text-xs text-[#6B7572]">
              <tr>
                <th className="px-4 py-3 font-medium">Bill #</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Party / Ref</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="px-4 py-3 text-right font-medium">Balance</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2EFE9]">
              {bills.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-[#7D786F]">
                    No bills match your filters.
                  </td>
                </tr>
              ) : (
                bills.map((bill) => (
                  <tr key={bill.id} className="hover:bg-[#FBF9F5]">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#1E2421]">{bill.billNumber}</p>
                      <p className="text-[11px] text-[#7D786F]">
                        {bill.billType.replace('_', ' ')} · {bill.items.length} item(s)
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#4B4740] whitespace-nowrap">
                      {formatDate(bill.billDate)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#1E2421]">{bill.partyName}</p>
                      <p className="text-[11px] text-[#7D786F]">
                        {bill.partyGstin
                          ? `GSTIN ${bill.partyGstin}`
                          : bill.supplyType.replace('_', ' ')}
                        {bill.externalMachineRef ? ` · Ref: ${bill.externalMachineRef}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <Badge tone={STATUS_TONE[bill.status]}>{bill.status}</Badge>
                        <Badge tone={PAY_TONE[bill.paymentStatus]}>
                          {bill.paymentStatus.replace('_', ' ')}
                        </Badge>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#1E2421] whitespace-nowrap">
                      {formatCurrency(bill.grandTotal, bill.currencyCode)}
                      <p className="text-[10px] font-normal text-[#7D786F]">
                        Tax {formatCurrency(bill.taxTotal, bill.currencyCode)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-medium whitespace-nowrap">
                      {bill.balanceDue === '0.00' ? (
                        <span className="text-[#256341]">Settled</span>
                      ) : (
                        <span className="text-[#945614]">
                          {formatCurrency(bill.balanceDue, bill.currencyCode)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <Button variant="secondary" size="sm" onClick={() => onOpenPrint(bill)}>
                          <PrinterIcon className="h-3.5 w-3.5" />
                          Print
                        </Button>
                        {bill.status === 'DRAFT' && canApprove ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleIssue(bill)}
                          >
                            Issue
                          </Button>
                        ) : null}
                        {bill.status !== 'VOID' && bill.balanceDue !== '0.00' && canCreate ? (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              setPaymentBill(bill);
                              setPayAmount(bill.balanceDue);
                            }}
                          >
                            Pay
                          </Button>
                        ) : null}
                        {bill.status !== 'VOID' && canApprove ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setVoidTarget(bill)}
                            className="text-[#A33927] hover:bg-[#F9E6E2]"
                          >
                            Void
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {meta ? (
          <div className="border-t border-[#EFECE4] px-4 py-3">
            <PaginationBar
              page={meta.page}
              totalPages={meta.totalPages}
              total={meta.total}
              itemLabel="bills"
              onPageChange={setPage}
            />
          </div>
        ) : null}
      </div>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(paymentBill)}
        onClose={() => setPaymentBill(null)}
        title={`Record Payment — ${paymentBill?.billNumber ?? ''}`}
        description={
          paymentBill
            ? `Balance due: ${formatCurrency(paymentBill.balanceDue, paymentBill.currencyCode)}`
            : undefined
        }
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="pay-method-select" className={LABEL_CLASS}>
              Payment Method
            </label>
            <select
              id="pay-method-select"
              className={INPUT_CLASS}
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
            >
              <option value="UPI">UPI</option>
              <option value="CASH">Cash</option>
              <option value="CARD">Card</option>
              <option value="BANK_TRANSFER">Bank Transfer (NEFT/RTGS/IMPS)</option>
              <option value="CHEQUE">Cheque</option>
            </select>
          </div>
          <div>
            <label htmlFor="pay-amount-input" className={LABEL_CLASS}>
              Amount (₹)
            </label>
            <input
              id="pay-amount-input"
              type="text"
              className={INPUT_CLASS}
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="pay-ref-input" className={LABEL_CLASS}>
              Reference / UTR / Auth Code
            </label>
            <input
              id="pay-ref-input"
              type="text"
              className={INPUT_CLASS}
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="Optional"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setPaymentBill(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={paymentMutation.isPending || !payAmount.trim()}
              onClick={() => void handleRecordPayment()}
            >
              Save Payment
            </Button>
          </div>
        </div>
      </Modal>

      {/* Void Bill Modal */}
      <Modal
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title={`Void Bill — ${voidTarget?.billNumber ?? ''}`}
        description="Voiding marks this invoice as VOID and automatically restores any deducted inventory stock."
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="void-reason-input" className={LABEL_CLASS}>
              Reason for Voiding
            </label>
            <textarea
              id="void-reason-input"
              rows={3}
              className={INPUT_CLASS}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="e.g. Duplicate billing entry, customer cancelled dispatch…"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setVoidTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={voidMutation.isPending || voidReason.trim().length < 3}
              onClick={() => void handleVoidConfirm()}
            >
              Confirm Void
            </Button>
          </div>
        </div>
      </Modal>

      {/* Universal Import from Any Billing Machine Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Bills from Any External Billing Machine"
        description="Paste CSV or JSON sales output exported from any ECR, POS machine, Tally, Busy, Marg, or offline billing software."
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="imp-format" className={LABEL_CLASS}>
                Format
              </label>
              <select
                id="imp-format"
                className={INPUT_CLASS}
                value={importFormat}
                onChange={(e) => setImportFormat(e.target.value as 'CSV' | 'JSON')}
              >
                <option value="CSV">CSV</option>
                <option value="JSON">JSON</option>
              </select>
            </div>
            <div>
              <label htmlFor="imp-machine" className={LABEL_CLASS}>
                Source Machine
              </label>
              <select
                id="imp-machine"
                className={INPUT_CLASS}
                value={importMachineId}
                onChange={(e) => setImportMachineId(e.target.value)}
              >
                <option value="">Any / Unknown</option>
                {(machinesQuery.data?.data ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="imp-warehouse" className={LABEL_CLASS}>
                Warehouse (for stock)
              </label>
              <select
                id="imp-warehouse"
                className={INPUT_CLASS}
                value={importWarehouseId}
                onChange={(e) => setImportWarehouseId(e.target.value)}
              >
                <option value="">No warehouse</option>
                {(warehousesQuery.data?.data ?? []).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#34423F]">
            <input
              type="checkbox"
              checked={importDeductStock}
              onChange={(e) => setImportDeductStock(e.target.checked)}
              className="accent-[#C26D3A]"
            />
            <span>Automatically deduct stock when SKU matches a catalog material</span>
          </label>

          <div>
            <label htmlFor="imp-content" className={LABEL_CLASS}>
              Machine Export Content
            </label>
            <textarea
              id="imp-content"
              rows={7}
              className={`${INPUT_CLASS} font-mono text-xs`}
              value={importContent}
              onChange={(e) => setImportContent(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={importMutation.isPending || !importContent.trim()}
              onClick={() => void handleImportSubmit()}
            >
              {importMutation.isPending ? 'Importing…' : 'Import Bills'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
