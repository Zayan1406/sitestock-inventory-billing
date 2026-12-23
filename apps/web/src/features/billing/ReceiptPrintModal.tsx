import { useEffect, useState } from 'react';
import type { BillDto, BillingMachineDto, RenderedReceiptResponse } from '@inventory/shared';
import { Button, FeedbackBanner, INPUT_CLASS, LABEL_CLASS, Modal } from '../../components/ui.js';
import { DownloadIcon, PrinterIcon } from '../../components/Icons.js';
import { formatCurrency, formatDate, formatQuantity } from '../../lib/format.js';
import { useBillingMachines, usePrintBill } from './api.js';
import { LANGUAGE_LABELS, PROTOCOL_LABELS } from './billing-math.js';
import {
  base64ToUint8Array,
  downloadBase64File,
  sendBytesViaWebBluetooth,
  sendBytesViaWebSerial,
  sendBytesViaWebUsb,
} from './hardware-bridge.js';

interface ReceiptPrintModalProps {
  open: boolean;
  bill: BillDto | null;
  onClose: () => void;
}

export function ReceiptPrintModal({ open, bill, onClose }: ReceiptPrintModalProps) {
  const machinesQuery = useBillingMachines();
  const printMutation = usePrintBill();

  const machines = machinesQuery.data?.data.filter((m) => m.isActive) ?? [];
  const defaultMachine = machines.find((m) => m.isDefault) ?? machines[0];

  const [selectedMachineId, setSelectedMachineId] = useState<string>('');
  const [viewMode, setViewMode] = useState<'formatted' | 'raw'>('formatted');
  const [paperOverride, setPaperOverride] = useState<'58MM' | '80MM' | 'A4'>('80MM');
  const [previewData, setPreviewData] = useState<RenderedReceiptResponse | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const [isDispatching, setIsDispatching] = useState(false);

  const selectedMachine: BillingMachineDto | undefined =
    machines.find((m) => m.id === selectedMachineId) ?? defaultMachine;

  useEffect(() => {
    if (open && defaultMachine && !selectedMachineId) {
      setSelectedMachineId(defaultMachine.id);
      if (defaultMachine.templateConfig.paperWidth === '58MM') setPaperOverride('58MM');
      else if (defaultMachine.templateConfig.paperWidth === 'A4') setPaperOverride('A4');
      else setPaperOverride('80MM');
    }
  }, [open, defaultMachine, selectedMachineId]);

  useEffect(() => {
    if (!open || !bill || !selectedMachine) return;
    let active = true;
    printMutation
      .mutateAsync({
        id: bill.id,
        input: { machineId: selectedMachine.id, jobType: 'RECEIPT_PRINT', mode: 'PREVIEW' },
      })
      .then((res) => {
        if (active) setPreviewData(res);
      })
      .catch(() => {
        if (active) setPreviewData(null);
      });
    return () => {
      active = false;
    };
  }, [open, bill?.id, selectedMachine?.id]);

  if (!bill) return null;

  async function handlePrintOrSend() {
    if (!bill || !selectedMachine) return;
    setFeedback(null);
    setIsDispatching(true);
    try {
      const protocol = selectedMachine.protocol;
      if (protocol === 'BROWSER_PRINT') {
        await printMutation.mutateAsync({
          id: bill.id,
          input: {
            machineId: selectedMachine.id,
            jobType: 'RECEIPT_PRINT',
            mode: 'CLIENT_DISPATCHED',
            clientStatus: 'SENT',
            clientMessage: `Sent to browser print dialog (${paperOverride}).`,
          },
        });
        setFeedback({
          tone: 'success',
          message: `Opened print dialog formatted for ${paperOverride} (${selectedMachine.name}).`,
        });
        setTimeout(() => window.print(), 150);
        return;
      }

      if (protocol === 'WEB_SERIAL' || protocol === 'WEB_USB' || protocol === 'WEB_BLUETOOTH') {
        const rendered =
          previewData ??
          (await printMutation.mutateAsync({
            id: bill.id,
            input: { machineId: selectedMachine.id, jobType: 'RECEIPT_PRINT', mode: 'PREVIEW' },
          }));
        const bytes = base64ToUint8Array(rendered.rawBase64);
        let msg: string;
        if (protocol === 'WEB_SERIAL') {
          msg = await sendBytesViaWebSerial(bytes, selectedMachine);
        } else if (protocol === 'WEB_USB') {
          msg = await sendBytesViaWebUsb(bytes, selectedMachine);
        } else {
          msg = await sendBytesViaWebBluetooth(bytes, selectedMachine);
        }
        await printMutation.mutateAsync({
          id: bill.id,
          input: {
            machineId: selectedMachine.id,
            jobType: 'RECEIPT_PRINT',
            mode: 'CLIENT_DISPATCHED',
            clientStatus: 'SENT',
            clientMessage: msg,
          },
        });
        setFeedback({ tone: 'success', message: msg });
        return;
      }

      if (protocol === 'FILE_EXCHANGE') {
        const res = await printMutation.mutateAsync({
          id: bill.id,
          input: { machineId: selectedMachine.id, jobType: 'EXPORT_FILE', mode: 'DOWNLOAD' },
        });
        downloadBase64File(res.rawBase64, res.filename, res.mimeType);
        setPreviewData(res);
        setFeedback({
          tone: 'success',
          message: `Downloaded ${res.filename} (${res.byteLength} bytes).`,
        });
        return;
      }

      // ESC_POS_NETWORK or HTTP_WEBHOOK or HID_SCANNER
      const res = await printMutation.mutateAsync({
        id: bill.id,
        input: { machineId: selectedMachine.id, jobType: 'RECEIPT_PRINT', mode: 'AUTO' },
      });
      setPreviewData(res);
      setFeedback({
        tone: res.job?.status === 'SENT' ? 'success' : 'info',
        message: res.job?.message ?? 'Job processed.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to print or send to machine.',
      });
    } finally {
      setIsDispatching(false);
    }
  }

  function handleDownloadRaw() {
    if (!previewData) return;
    downloadBase64File(previewData.rawBase64, previewData.filename, previewData.mimeType);
    setFeedback({
      tone: 'success',
      message: `Downloaded ${previewData.filename} (${previewData.byteLength} bytes).`,
    });
  }

  async function handleCopyPayload() {
    if (!previewData) return;
    await navigator.clipboard.writeText(previewData.textPreview);
    setFeedback({ tone: 'success', message: 'Receipt / protocol payload copied to clipboard.' });
  }

  const tpl = selectedMachine?.templateConfig;
  const widthClass =
    paperOverride === '58MM'
      ? 'max-w-[260px]'
      : paperOverride === '80MM'
        ? 'max-w-[360px]'
        : 'max-w-[700px]';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Receipt & Print — ${bill.billNumber}`}
      description="Print directly to any connected billing machine, browser printer, or export raw ESC/POS / ZPL / JSON."
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        <div className="no-print grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label htmlFor="receipt-machine-select" className={LABEL_CLASS}>
              Target Billing Machine
            </label>
            <select
              id="receipt-machine-select"
              className={INPUT_CLASS}
              value={selectedMachine?.id ?? ''}
              onChange={(e) => {
                setSelectedMachineId(e.target.value);
                const next = machines.find((m) => m.id === e.target.value);
                if (next?.templateConfig.paperWidth === '58MM') setPaperOverride('58MM');
                else if (next?.templateConfig.paperWidth === 'A4') setPaperOverride('A4');
                else setPaperOverride('80MM');
              }}
            >
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} — {PROTOCOL_LABELS[m.protocol] ?? m.protocol}
                  {m.isDefault ? ' (Default)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="receipt-paper-select" className={LABEL_CLASS}>
              Receipt Layout
            </label>
            <select
              id="receipt-paper-select"
              className={INPUT_CLASS}
              value={paperOverride}
              onChange={(e) => setPaperOverride(e.target.value as '58MM' | '80MM' | 'A4')}
            >
              <option value="58MM">58mm Thermal (2&quot;)</option>
              <option value="80MM">80mm Thermal (3&quot;)</option>
              <option value="A4">A4 GST Tax Invoice</option>
            </select>
          </div>
        </div>

        {selectedMachine ? (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6E0D4] bg-[#F5F2EC] px-3.5 py-2 text-xs text-[#4B4740]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-white px-2 py-0.5 font-medium ring-1 ring-[#DDD6C8]">
                {PROTOCOL_LABELS[selectedMachine.protocol] ?? selectedMachine.protocol}
              </span>
              <span className="rounded-md bg-white px-2 py-0.5 font-medium ring-1 ring-[#DDD6C8]">
                {LANGUAGE_LABELS[selectedMachine.commandLanguage] ??
                  selectedMachine.commandLanguage}
              </span>
              {previewData ? (
                <span className="text-[#6B7572]">{previewData.byteLength} bytes ready</span>
              ) : null}
            </div>
            <div className="inline-flex overflow-hidden rounded-lg border border-[#DCD5C7] bg-white">
              <button
                type="button"
                onClick={() => setViewMode('formatted')}
                className={`px-2.5 py-1 text-xs font-medium ${
                  viewMode === 'formatted' ? 'bg-[#1F2D2B] text-white' : 'text-[#5F5B53]'
                }`}
              >
                Visual Receipt
              </button>
              <button
                type="button"
                onClick={() => setViewMode('raw')}
                className={`px-2.5 py-1 text-xs font-medium ${
                  viewMode === 'raw' ? 'bg-[#1F2D2B] text-white' : 'text-[#5F5B53]'
                }`}
              >
                Raw Command / Text
              </button>
            </div>
          </div>
        ) : null}

        {feedback ? (
          <div className="no-print">
            <FeedbackBanner
              tone={feedback.tone}
              message={feedback.message}
              onDismiss={() => setFeedback(null)}
            />
          </div>
        ) : null}

        {viewMode === 'formatted' ? (
          <div className="flex justify-center rounded-2xl border border-[#E6E0D4] bg-[#EFECE4] p-4 sm:p-6">
            <div
              id="printable-receipt"
              className={`w-full ${widthClass} rounded-xl border border-[#DDD6C8] bg-white p-5 text-[#1E2421] shadow-sm ${
                paperOverride === 'A4' ? 'font-sans text-sm' : 'font-mono text-[12px] leading-snug'
              }`}
            >
              <div className="border-b border-dashed border-[#C7BFB0] pb-3 text-center">
                <p className={paperOverride === 'A4' ? 'text-lg font-bold' : 'text-sm font-bold'}>
                  {tpl?.businessName ?? 'SiteStock Building Supplies'}
                </p>
                {tpl?.businessAddress ? (
                  <p className="mt-0.5 text-[11px] text-[#5F5B53]">{tpl.businessAddress}</p>
                ) : null}
                {tpl?.businessGstin ? (
                  <p className="mt-0.5 text-[11px] font-medium">GSTIN: {tpl.businessGstin}</p>
                ) : null}
                {tpl?.businessPhone ? (
                  <p className="text-[11px] text-[#5F5B53]">Ph: {tpl.businessPhone}</p>
                ) : null}
                <p className="mt-1 text-[11px] font-semibold tracking-wider uppercase text-[#4B4740]">
                  {tpl?.headerText ?? 'GST TAX INVOICE'}
                </p>
              </div>

              <div className="mt-3 flex justify-between gap-2 text-[11px]">
                <div>
                  <p>
                    <span className="font-semibold">Bill:</span> {bill.billNumber}
                  </p>
                  <p>
                    <span className="font-semibold">Party:</span> {bill.partyName}
                  </p>
                  {bill.partyGstin ? <p>GSTIN: {bill.partyGstin}</p> : null}
                  {bill.partyPhone ? <p>Ph: {bill.partyPhone}</p> : null}
                </div>
                <div className="text-right">
                  <p>
                    <span className="font-semibold">Date:</span> {formatDate(bill.billDate)}
                  </p>
                  <p>
                    <span className="font-semibold">Status:</span>{' '}
                    {bill.paymentStatus.replace('_', ' ')}
                  </p>
                  {bill.externalMachineRef ? <p>Ref: {bill.externalMachineRef}</p> : null}
                </div>
              </div>

              <table className="mt-3 w-full border-t border-b border-dashed border-[#C7BFB0] text-[11px]">
                <thead>
                  <tr className="border-b border-[#E6E0D4] text-left">
                    <th className="py-1.5 pr-2">Item</th>
                    <th className="py-1.5 px-1 text-right">Qty</th>
                    {paperOverride === 'A4' ? (
                      <th className="py-1.5 px-2 text-right">Rate</th>
                    ) : null}
                    {paperOverride === 'A4' ? (
                      <th className="py-1.5 px-2 text-right">GST%</th>
                    ) : null}
                    <th className="py-1.5 pl-1 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {bill.items.map((item) => (
                    <tr key={item.id} className="border-b border-[#F2EFE9] last:border-0">
                      <td className="py-1.5 pr-2">
                        <p className="font-medium">{item.description}</p>
                        {item.hsnCode ? (
                          <p className="text-[10px] text-[#7D786F]">
                            HSN {item.hsnCode} · {item.taxRate}% GST
                          </p>
                        ) : null}
                      </td>
                      <td className="py-1.5 px-1 text-right whitespace-nowrap">
                        {formatQuantity(item.quantity)} {item.unit}
                      </td>
                      {paperOverride === 'A4' ? (
                        <td className="py-1.5 px-2 text-right whitespace-nowrap">
                          {formatCurrency(item.unitPrice, bill.currencyCode)}
                        </td>
                      ) : null}
                      {paperOverride === 'A4' ? (
                        <td className="py-1.5 px-2 text-right">{item.taxRate}%</td>
                      ) : null}
                      <td className="py-1.5 pl-1 text-right font-medium whitespace-nowrap">
                        {formatCurrency(item.lineTotal, bill.currencyCode)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="mt-3 space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{formatCurrency(bill.subtotal, bill.currencyCode)}</span>
                </div>
                {bill.discountTotal !== '0.00' ? (
                  <div className="flex justify-between text-[#256341]">
                    <span>Discount</span>
                    <span>-{formatCurrency(bill.discountTotal, bill.currencyCode)}</span>
                  </div>
                ) : null}
                {bill.supplyType === 'INTER_STATE' ? (
                  <div className="flex justify-between">
                    <span>IGST</span>
                    <span>{formatCurrency(bill.igstTotal, bill.currencyCode)}</span>
                  </div>
                ) : bill.supplyType === 'INTRA_STATE' ? (
                  <>
                    <div className="flex justify-between">
                      <span>CGST</span>
                      <span>{formatCurrency(bill.cgstTotal, bill.currencyCode)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>SGST</span>
                      <span>{formatCurrency(bill.sgstTotal, bill.currencyCode)}</span>
                    </div>
                  </>
                ) : null}
                {bill.roundOff !== '0.00' ? (
                  <div className="flex justify-between">
                    <span>Round Off</span>
                    <span>{bill.roundOff}</span>
                  </div>
                ) : null}
                <div className="flex justify-between border-t border-b border-[#1E2421] py-1.5 text-sm font-bold">
                  <span>GRAND TOTAL</span>
                  <span>{formatCurrency(bill.grandTotal, bill.currencyCode)}</span>
                </div>
                <div className="flex justify-between pt-1">
                  <span>Paid Amount</span>
                  <span>{formatCurrency(bill.paidAmount, bill.currencyCode)}</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span>Balance Due</span>
                  <span>{formatCurrency(bill.balanceDue, bill.currencyCode)}</span>
                </div>
              </div>

              {tpl?.upiId ? (
                <p className="mt-3 border-t border-dashed border-[#C7BFB0] pt-2 text-center text-[10px] text-[#5F5B53]">
                  UPI Pay: {tpl.upiId}
                </p>
              ) : null}

              <p className="mt-2 text-center text-[10px] text-[#6B7572]">
                {tpl?.footerText ?? 'Thank you for your business!'}
              </p>
            </div>
          </div>
        ) : (
          <pre className="max-h-[420px] overflow-auto rounded-2xl border border-[#2E423F] bg-[#1F2D2B] p-4 font-mono text-xs leading-relaxed text-[#E7EFEA]">
            {previewData?.textPreview ?? 'Loading protocol payload…'}
          </pre>
        )}

        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE4] pt-4">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleDownloadRaw}
              disabled={!previewData}
            >
              <DownloadIcon className="h-3.5 w-3.5" />
              Download {previewData?.filename ?? 'Raw'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleCopyPayload()}
              disabled={!previewData}
            >
              Copy Payload
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
            <Button
              variant="primary"
              onClick={() => void handlePrintOrSend()}
              disabled={!selectedMachine || isDispatching}
            >
              <PrinterIcon className="h-4 w-4" />
              {isDispatching ? 'Sending…' : 'Print / Send to Machine'}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
