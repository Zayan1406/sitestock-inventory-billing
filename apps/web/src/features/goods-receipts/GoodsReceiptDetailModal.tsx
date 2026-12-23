import { Link } from 'react-router';
import type { GoodsReceiptDto } from '@inventory/shared';
import { Badge, Button, Modal } from '../../components/ui.js';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatEnumLabel,
  formatQuantity,
  formatUnitSymbol,
} from '../../lib/format.js';

interface GoodsReceiptDetailModalProps {
  open: boolean;
  receipt?: GoodsReceiptDto | undefined;
  poNumber?: string | undefined;
  supplierName?: string | undefined;
  destinationLabel?: string | undefined;
  onClose: () => void;
}

export function GoodsReceiptDetailModal({
  open,
  receipt,
  poNumber,
  supplierName,
  destinationLabel,
  onClose,
}: GoodsReceiptDetailModalProps) {
  if (!receipt) return null;

  return (
    <Modal
      open={open}
      title={`Goods Receipt ${receipt.grnNumber}`}
      description={`Recorded ${formatDateTime(receipt.createdAt)}`}
      maxWidthClass="max-w-2xl"
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2">
          <div>
            <p className="text-slate-500">Status</p>
            <div className="mt-1">
              <Badge tone="emerald">{formatEnumLabel(receipt.status)}</Badge>
            </div>
          </div>
          <div>
            <p className="text-slate-500">Purchase Order</p>
            <Link
              to={`/purchases/${receipt.purchaseOrderId}`}
              onClick={onClose}
              className="mt-1 inline-block font-mono font-semibold text-amber-700 hover:underline"
            >
              {poNumber ?? receipt.purchaseOrderId}
            </Link>
          </div>
          <div>
            <p className="text-slate-500">Supplier</p>
            <p className="mt-0.5 font-medium text-slate-900">{supplierName ?? '—'}</p>
          </div>
          <div>
            <p className="text-slate-500">
              Destination ({formatEnumLabel(receipt.destinationLocationType)})
            </p>
            <p className="mt-0.5 font-medium text-slate-900">{destinationLabel ?? '—'}</p>
          </div>
          <div>
            <p className="text-slate-500">Received Date</p>
            <p className="mt-0.5 font-medium text-slate-900">{formatDate(receipt.receivedDate)}</p>
          </div>
          <div>
            <p className="text-slate-500">Delivery Note No.</p>
            <p className="mt-0.5 font-mono text-slate-900">{receipt.deliveryNoteNumber ?? '—'}</p>
          </div>
        </div>

        {receipt.notes ? (
          <div className="rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs text-slate-700">
            <span className="font-semibold text-slate-500 uppercase">Notes: </span>
            {receipt.notes}
          </div>
        ) : null}

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
            <thead className="bg-slate-50 font-medium tracking-wide text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2.5">Material</th>
                <th className="px-4 py-2.5 text-right">Received Qty</th>
                <th className="px-4 py-2.5 text-right">Unit Cost Snapshot</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {receipt.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-slate-900">{item.materialNameSnapshot}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {item.materialCodeSnapshot}
                    </p>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold text-emerald-700">
                    {formatQuantity(item.receivedQuantity)} {formatUnitSymbol(item.unit)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-slate-700">
                    {formatCurrency(item.unitCostSnapshot)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          <p className="truncate font-mono text-[10px] text-slate-400">
            Idempotency Key: {receipt.idempotencyKey}
          </p>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
