import { Badge, Button, ErrorBanner, LoadingBlock, Modal } from '../../components/ui.js';
import {
  formatDate,
  formatDateTime,
  formatEnumLabel,
  formatQuantity,
  formatUnitSymbol,
} from '../../lib/format.js';
import { useReturnDetail } from './api.js';

interface ReturnDetailModalProps {
  returnId?: string | undefined;
  siteLabel?: string | undefined;
  warehouseLabel?: string | undefined;
  onClose: () => void;
}

export function ReturnDetailModal({
  returnId,
  siteLabel,
  warehouseLabel,
  onClose,
}: ReturnDetailModalProps) {
  const detailQuery = useReturnDetail(returnId);
  if (!returnId) return null;

  return (
    <Modal
      open={Boolean(returnId)}
      title={
        detailQuery.data ? `Material Return ${detailQuery.data.returnNumber}` : 'Return Details'
      }
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      {detailQuery.isPending ? (
        <LoadingBlock label="Loading return details…" />
      ) : detailQuery.isError ? (
        <ErrorBanner
          title="Unable to load return record"
          message={detailQuery.error.message}
          onRetry={() => void detailQuery.refetch()}
        />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2">
            <div>
              <p className="text-slate-500">Status</p>
              <div className="mt-1">
                <Badge tone="emerald">{formatEnumLabel(detailQuery.data.status)}</Badge>
              </div>
            </div>
            <div>
              <p className="text-slate-500">Reason</p>
              <div className="mt-1">
                <Badge tone="blue">{formatEnumLabel(detailQuery.data.reason)}</Badge>
              </div>
            </div>
            <div>
              <p className="text-slate-500">Source Site</p>
              <p className="mt-0.5 font-medium text-slate-900">{siteLabel ?? 'Site'}</p>
            </div>
            <div>
              <p className="text-slate-500">Destination Warehouse</p>
              <p className="mt-0.5 font-medium text-slate-900">{warehouseLabel ?? 'Warehouse'}</p>
            </div>
            <div>
              <p className="text-slate-500">Return Date</p>
              <p className="mt-0.5 font-medium text-slate-900">
                {formatDate(detailQuery.data.returnDate)}
              </p>
            </div>
            {detailQuery.data.notes ? (
              <div className="sm:col-span-2">
                <p className="text-slate-500">Notes</p>
                <p className="mt-0.5 text-slate-800">{detailQuery.data.notes}</p>
              </div>
            ) : null}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
              <thead className="bg-slate-50 font-medium tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Material</th>
                  <th className="px-4 py-2.5 text-right">Returned Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {detailQuery.data.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-slate-900">{item.materialNameSnapshot}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {item.materialCodeSnapshot}
                      </p>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-sky-700">
                      {formatQuantity(item.returnedQuantity)} {formatUnitSymbol(item.unit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3">
            <p className="text-[11px] text-slate-400">
              Recorded {formatDateTime(detailQuery.data.createdAt)} ·{' '}
              {detailQuery.data.movements.length} paired ledger movement(s)
            </p>
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
