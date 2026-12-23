import { Badge, Button, ErrorBanner, LoadingBlock, Modal } from '../../components/ui.js';
import {
  formatDate,
  formatDateTime,
  formatEnumLabel,
  formatQuantity,
  formatUnitSymbol,
} from '../../lib/format.js';
import { useConsumptionDetail } from './api.js';

interface ConsumptionDetailModalProps {
  consumptionId?: string | undefined;
  siteLabel?: string | undefined;
  onClose: () => void;
}

export function ConsumptionDetailModal({
  consumptionId,
  siteLabel,
  onClose,
}: ConsumptionDetailModalProps) {
  const detailQuery = useConsumptionDetail(consumptionId);
  if (!consumptionId) return null;

  return (
    <Modal
      open={Boolean(consumptionId)}
      title={
        detailQuery.data
          ? `Consumption ${detailQuery.data.consumptionNumber}`
          : 'Consumption Details'
      }
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      {detailQuery.isPending ? (
        <LoadingBlock label="Loading consumption details…" />
      ) : detailQuery.isError ? (
        <ErrorBanner
          title="Unable to load consumption record"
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
              <p className="text-slate-500">Site</p>
              <p className="mt-0.5 font-medium text-slate-900">
                {siteLabel ?? 'Construction Site'}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Consumption Date</p>
              <p className="mt-0.5 font-medium text-slate-900">
                {formatDate(detailQuery.data.consumptionDate)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Reference #</p>
              <p className="mt-0.5 font-mono text-slate-900">
                {detailQuery.data.referenceNumber ?? '—'}
              </p>
            </div>
            {detailQuery.data.workDescription ? (
              <div className="sm:col-span-2">
                <p className="text-slate-500">Work Description</p>
                <p className="mt-0.5 text-slate-800">{detailQuery.data.workDescription}</p>
              </div>
            ) : null}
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
                  <th className="px-4 py-2.5 text-right">Consumed Qty</th>
                  <th className="px-4 py-2.5">Reason</th>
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
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-rose-700">
                      -{formatQuantity(item.consumedQuantity)} {formatUnitSymbol(item.unit)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{item.reason ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3">
            <p className="text-[11px] text-slate-400">
              Recorded {formatDateTime(detailQuery.data.createdAt)} ·{' '}
              {detailQuery.data.movements.length} linked STOCK_OUT movement(s)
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
