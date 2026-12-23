import type { ReactNode } from 'react';
import type {
  MeasurementUnit,
  PurchaseOrderStatus,
  ReportMovementActivityType,
  SiteStatus,
} from '@inventory/shared';
import { Badge, INPUT_CLASS, LABEL_CLASS, type BadgeTone } from '../../../components/ui.js';
import {
  formatCurrency,
  formatEnumLabel,
  formatQuantity,
  formatUnitSymbol,
} from '../../../lib/format.js';

export function UnitTotalsInline({
  totals,
  emptyLabel = 'None',
}: {
  totals: ReadonlyArray<{ unit: MeasurementUnit; totalQuantity: string }>;
  emptyLabel?: string;
}) {
  if (totals.length === 0) {
    return <span className="text-sm font-normal text-slate-400">{emptyLabel}</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {totals.map((entry) => (
        <Badge key={entry.unit} tone="slate">
          {formatQuantity(entry.totalQuantity)} {formatUnitSymbol(entry.unit)}
        </Badge>
      ))}
    </div>
  );
}

export function ValuationDisplay({
  value,
  complete,
  unavailableCount,
}: {
  value: string | null;
  complete: boolean;
  unavailableCount?: number;
}) {
  if (!complete || value === null) {
    return (
      <div className="space-y-1">
        <Badge tone="amber">Unavailable</Badge>
        {unavailableCount && unavailableCount > 0 ? (
          <p className="text-xs font-normal text-amber-700">
            {unavailableCount} balance{unavailableCount === 1 ? '' : 's'} missing unit cost
          </p>
        ) : (
          <p className="text-xs font-normal text-slate-500">Cost data incomplete</p>
        )}
      </div>
    );
  }
  return <span>{formatCurrency(value)}</span>;
}

export function ReportDateRangeInputs({
  idPrefix,
  fromDate,
  toDate,
  onFromDateChange,
  onToDateChange,
}: {
  idPrefix: string;
  fromDate: string;
  toDate: string;
  onFromDateChange: (value: string) => void;
  onToDateChange: (value: string) => void;
}) {
  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}-from-date`} className={LABEL_CLASS}>
          From Date
        </label>
        <input
          id={`${idPrefix}-from-date`}
          type="date"
          value={fromDate}
          onChange={(e) => onFromDateChange(e.target.value)}
          className={INPUT_CLASS}
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-to-date`} className={LABEL_CLASS}>
          To Date
        </label>
        <input
          id={`${idPrefix}-to-date`}
          type="date"
          value={toDate}
          onChange={(e) => onToDateChange(e.target.value)}
          className={INPUT_CLASS}
        />
      </div>
    </>
  );
}

export function ReportFiltersBar({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-4">
      {children}
    </div>
  );
}

export function PoStatusBadge({ status }: { status: PurchaseOrderStatus }) {
  const toneMap: Record<PurchaseOrderStatus, BadgeTone> = {
    DRAFT: 'neutral',
    ORDERED: 'blue',
    PARTIALLY_RECEIVED: 'amber',
    RECEIVED: 'emerald',
    CANCELLED: 'rose',
  };
  return <Badge tone={toneMap[status]}>{formatEnumLabel(status)}</Badge>;
}

export function SiteStatusBadge({ status }: { status: SiteStatus }) {
  const toneMap: Record<SiteStatus, BadgeTone> = {
    PLANNED: 'blue',
    ACTIVE: 'emerald',
    ON_HOLD: 'amber',
    COMPLETED: 'slate',
    CANCELLED: 'rose',
  };
  return <Badge tone={toneMap[status]}>{formatEnumLabel(status)}</Badge>;
}

export function ActivityTypeBadge({ activityType }: { activityType: ReportMovementActivityType }) {
  const toneMap: Record<ReportMovementActivityType, BadgeTone> = {
    OPENING: 'slate',
    STOCK_IN: 'emerald',
    GRN_IN: 'emerald',
    ADJUSTMENT_IN: 'emerald',
    STOCK_OUT: 'amber',
    ISSUE_OUT: 'amber',
    ADJUSTMENT_OUT: 'amber',
    WASTAGE: 'rose',
    TRANSFER: 'blue',
    RETURN: 'indigo',
    REVERSAL: 'neutral',
  };
  return <Badge tone={toneMap[activityType]}>{formatEnumLabel(activityType)}</Badge>;
}
