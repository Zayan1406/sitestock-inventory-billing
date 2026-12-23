import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { PERMISSIONS, type BillDto } from '@inventory/shared';
import { PrinterIcon, ReceiptIcon } from '../../components/Icons.js';
import { useAuth } from '../auth/AuthProvider.js';
import { BillingPosTab } from './BillingPosTab.js';
import { BillsListTab } from './BillsListTab.js';
import { MachinesHubTab } from './MachinesHubTab.js';
import { ReceiptPrintModal } from './ReceiptPrintModal.js';

type BillingTab = 'pos' | 'bills' | 'machines';

export function BillingPage({ defaultTab = 'pos' }: { defaultTab?: BillingTab }) {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission(PERMISSIONS.BILLS_CREATE);
  const [searchParams, setSearchParams] = useSearchParams();

  const paramTab = searchParams.get('tab') as BillingTab | null;
  const activeTab: BillingTab =
    paramTab && ['pos', 'bills', 'machines'].includes(paramTab)
      ? paramTab === 'pos' && !canCreate
        ? 'bills'
        : paramTab
      : defaultTab === 'pos' && !canCreate
        ? 'bills'
        : defaultTab;

  const [printBill, setPrintBill] = useState<BillDto | null>(null);

  function switchTab(next: BillingTab) {
    setSearchParams({ tab: next }, { replace: true });
  }

  return (
    <div className="space-y-5">
      {/* Sub-navigation tabs */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex rounded-2xl border border-[#E6E0D4] bg-[#FBF9F5] p-1"
          role="tablist"
          aria-label="Billing sections"
        >
          {canCreate ? (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pos'}
              onClick={() => switchTab('pos')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
                activeTab === 'pos'
                  ? 'bg-[#1F2D2B] text-[#F7F4EE] shadow-xs'
                  : 'text-[#5F5B53] hover:text-[#1E2421]'
              }`}
            >
              <ReceiptIcon className="h-4 w-4" />
              POS Terminal
            </button>
          ) : null}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'bills'}
            onClick={() => switchTab('bills')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
              activeTab === 'bills'
                ? 'bg-[#1F2D2B] text-[#F7F4EE] shadow-xs'
                : 'text-[#5F5B53] hover:text-[#1E2421]'
            }`}
          >
            Invoices & Bills
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'machines'}
            onClick={() => switchTab('machines')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
              activeTab === 'machines'
                ? 'bg-[#1F2D2B] text-[#F7F4EE] shadow-xs'
                : 'text-[#5F5B53] hover:text-[#1E2421]'
            }`}
          >
            <PrinterIcon className="h-4 w-4" />
            Billing Machines
          </button>
        </div>
      </div>

      {activeTab === 'pos' && canCreate ? (
        <BillingPosTab
          onBillCreated={(bill, openPrint) => {
            if (openPrint) setPrintBill(bill);
          }}
        />
      ) : null}

      {activeTab === 'bills' ? <BillsListTab onOpenPrint={(bill) => setPrintBill(bill)} /> : null}

      {activeTab === 'machines' ? <MachinesHubTab /> : null}

      <ReceiptPrintModal
        open={Boolean(printBill)}
        bill={printBill}
        onClose={() => setPrintBill(null)}
      />
    </div>
  );
}
