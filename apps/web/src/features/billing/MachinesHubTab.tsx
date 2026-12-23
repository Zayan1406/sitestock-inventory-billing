import { useMemo, useState } from 'react';
import {
  BILLING_COMMAND_LANGUAGES,
  BILLING_CONNECTION_PROTOCOLS,
  BILLING_MACHINE_TYPES,
  PAPER_WIDTHS,
  PERMISSIONS,
  type BillingCommandLanguage,
  type BillingConnectionProtocol,
  type BillingMachineDto,
  type BillingMachineType,
  type MachinePresetDto,
  type MachineStatus,
  type PaperWidth,
} from '@inventory/shared';
import {
  Badge,
  Button,
  FeedbackBanner,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
} from '../../components/ui.js';
import { PlusIcon, PrinterIcon, TrashIcon } from '../../components/Icons.js';
import { formatDateTime } from '../../lib/format.js';
import { useAuth } from '../auth/AuthProvider.js';
import {
  useBillingMachines,
  useCreateBillingMachine,
  useDeleteBillingMachine,
  useKickCashDrawer,
  useMachinePresets,
  usePrintJobs,
  useTestPrintMachine,
  useUpdateBillingMachine,
} from './api.js';
import { LANGUAGE_LABELS, MACHINE_TYPE_LABELS, PROTOCOL_LABELS } from './billing-math.js';
import {
  base64ToUint8Array,
  detectHardwareCapabilities,
  downloadBase64File,
  sendBytesViaWebBluetooth,
  sendBytesViaWebSerial,
  sendBytesViaWebUsb,
} from './hardware-bridge.js';

const STATUS_TONE: Record<MachineStatus, 'emerald' | 'blue' | 'amber' | 'rose' | 'slate'> = {
  ONLINE: 'emerald',
  READY: 'blue',
  OFFLINE: 'amber',
  ERROR: 'rose',
  UNKNOWN: 'slate',
};

const JOB_TONE: Record<string, 'emerald' | 'blue' | 'amber' | 'rose' | 'slate'> = {
  SENT: 'emerald',
  QUEUED: 'blue',
  DOWNLOADED: 'blue',
  SIMULATED: 'amber',
  FAILED: 'rose',
};

interface MachineFormState {
  name: string;
  manufacturer: string;
  model: string;
  machineType: BillingMachineType;
  protocol: BillingConnectionProtocol;
  commandLanguage: BillingCommandLanguage;
  locationLabel: string;
  isDefault: boolean;
  host: string;
  port: string;
  baudRate: string;
  vendorId: string;
  productId: string;
  bluetoothServiceUuid: string;
  bluetoothCharacteristicUuid: string;
  webhookUrl: string;
  authHeaderName: string;
  authTokenMasked: string;
  paperWidth: PaperWidth;
  charsPerLine: string;
  businessName: string;
  businessGstin: string;
  businessAddress: string;
  businessPhone: string;
  upiId: string;
  footerText: string;
  autoCut: boolean;
  openCashDrawer: boolean;
  beepOnPrint: boolean;
  printQrCode: boolean;
  showHsnCodes: boolean;
  notes: string;
}

const DEFAULT_FORM: MachineFormState = {
  name: '',
  manufacturer: 'Epson',
  model: 'TM-T82III',
  machineType: 'THERMAL_PRINTER',
  protocol: 'BROWSER_PRINT',
  commandLanguage: 'ESC_POS',
  locationLabel: 'Main Counter',
  isDefault: false,
  host: '192.168.1.100',
  port: '9100',
  baudRate: '9600',
  vendorId: '',
  productId: '',
  bluetoothServiceUuid: '000018f0-0000-1000-8000-00805f9b34fb',
  bluetoothCharacteristicUuid: '00002af1-0000-1000-8000-00805f9b34fb',
  webhookUrl: 'http://127.0.0.1:9191/print',
  authHeaderName: 'X-API-Key',
  authTokenMasked: '',
  paperWidth: '80MM',
  charsPerLine: '48',
  businessName: 'SiteStock Building Supplies',
  businessGstin: '27AADCS1234F1Z9',
  businessAddress: 'Plot 14, Industrial Logistics Park, Chakan, Pune',
  businessPhone: '+91-98201-22001',
  upiId: 'sitestock.billing@icici',
  footerText: 'Thank you for your business!',
  autoCut: true,
  openCashDrawer: false,
  beepOnPrint: false,
  printQrCode: true,
  showHsnCodes: true,
  notes: '',
};

export function MachinesHubTab() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission(PERMISSIONS.BILLS_CREATE);
  const canApprove = hasPermission(PERMISSIONS.BILLS_APPROVE);

  const capabilities = useMemo(() => detectHardwareCapabilities(), []);
  const machinesQuery = useBillingMachines();
  const presetsQuery = useMachinePresets();
  const jobsQuery = usePrintJobs();

  const createMutation = useCreateBillingMachine();
  const updateMutation = useUpdateBillingMachine();
  const deleteMutation = useDeleteBillingMachine();
  const testPrintMutation = useTestPrintMachine();
  const drawerMutation = useKickCashDrawer();

  const machines = machinesQuery.data?.data ?? [];
  const presets = presetsQuery.data?.data ?? [];
  const jobs = jobsQuery.data?.data ?? [];

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<MachineFormState>(DEFAULT_FORM);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const [previewPayload, setPreviewPayload] = useState<{
    title: string;
    content: string;
    filename: string;
    rawBase64: string;
    mimeType: string;
  } | null>(null);

  function openNewWithPreset(preset?: MachinePresetDto) {
    setEditingId(null);
    if (!preset) {
      setForm(DEFAULT_FORM);
    } else {
      setForm({
        ...DEFAULT_FORM,
        name: preset.label,
        manufacturer: preset.manufacturer,
        model: preset.model,
        machineType: preset.machineType,
        protocol: preset.protocol,
        commandLanguage: preset.commandLanguage,
        paperWidth: preset.paperWidth,
        charsPerLine: String(preset.charsPerLine),
        host: preset.connectionDefaults.host ?? '192.168.1.100',
        port: String(preset.connectionDefaults.port ?? 9100),
        baudRate: String(preset.connectionDefaults.baudRate ?? 9600),
        bluetoothServiceUuid:
          preset.connectionDefaults.bluetoothServiceUuid ?? DEFAULT_FORM.bluetoothServiceUuid,
        bluetoothCharacteristicUuid:
          preset.connectionDefaults.bluetoothCharacteristicUuid ??
          DEFAULT_FORM.bluetoothCharacteristicUuid,
        webhookUrl: preset.connectionDefaults.webhookUrl ?? DEFAULT_FORM.webhookUrl,
        authHeaderName: preset.connectionDefaults.authHeaderName ?? 'X-API-Key',
        notes: preset.description,
      });
    }
    setModalOpen(true);
  }

  function openEdit(machine: BillingMachineDto) {
    setEditingId(machine.id);
    setForm({
      name: machine.name,
      manufacturer: machine.manufacturer,
      model: machine.model,
      machineType: machine.machineType,
      protocol: machine.protocol,
      commandLanguage: machine.commandLanguage,
      locationLabel: machine.locationLabel ?? '',
      isDefault: machine.isDefault,
      host: machine.connectionConfig.host ?? '',
      port: String(machine.connectionConfig.port ?? 9100),
      baudRate: String(machine.connectionConfig.baudRate ?? 9600),
      vendorId: machine.connectionConfig.vendorId ?? '',
      productId: machine.connectionConfig.productId ?? '',
      bluetoothServiceUuid:
        machine.connectionConfig.bluetoothServiceUuid ?? DEFAULT_FORM.bluetoothServiceUuid,
      bluetoothCharacteristicUuid:
        machine.connectionConfig.bluetoothCharacteristicUuid ??
        DEFAULT_FORM.bluetoothCharacteristicUuid,
      webhookUrl: machine.connectionConfig.webhookUrl ?? '',
      authHeaderName: machine.connectionConfig.authHeaderName ?? 'X-API-Key',
      authTokenMasked: machine.connectionConfig.authTokenMasked ?? '',
      paperWidth: machine.templateConfig.paperWidth,
      charsPerLine: String(machine.templateConfig.charsPerLine),
      businessName: machine.templateConfig.businessName,
      businessGstin: machine.templateConfig.businessGstin ?? '',
      businessAddress: machine.templateConfig.businessAddress ?? '',
      businessPhone: machine.templateConfig.businessPhone ?? '',
      upiId: machine.templateConfig.upiId ?? '',
      footerText: machine.templateConfig.footerText,
      autoCut: machine.templateConfig.autoCut,
      openCashDrawer: machine.templateConfig.openCashDrawer,
      beepOnPrint: machine.templateConfig.beepOnPrint,
      printQrCode: machine.templateConfig.printQrCode,
      showHsnCodes: machine.templateConfig.showHsnCodes,
      notes: machine.notes ?? '',
    });
    setModalOpen(true);
  }

  async function handleSaveMachine() {
    setFeedback(null);
    const payload = {
      name: form.name.trim(),
      manufacturer: form.manufacturer.trim(),
      model: form.model.trim(),
      machineType: form.machineType,
      protocol: form.protocol,
      commandLanguage: form.commandLanguage,
      locationLabel: form.locationLabel.trim() || undefined,
      isDefault: form.isDefault,
      isActive: true,
      connectionConfig: {
        host: form.host.trim() || undefined,
        port: form.port ? Number(form.port) : undefined,
        baudRate: form.baudRate ? Number(form.baudRate) : undefined,
        vendorId: form.vendorId.trim() || undefined,
        productId: form.productId.trim() || undefined,
        bluetoothServiceUuid: form.bluetoothServiceUuid.trim() || undefined,
        bluetoothCharacteristicUuid: form.bluetoothCharacteristicUuid.trim() || undefined,
        webhookUrl: form.webhookUrl.trim() || undefined,
        authHeaderName: form.authHeaderName.trim() || undefined,
        authTokenMasked: form.authTokenMasked.trim() || undefined,
      },
      templateConfig: {
        businessName: form.businessName.trim() || 'SiteStock Building Supplies',
        businessGstin: form.businessGstin.trim() || undefined,
        businessAddress: form.businessAddress.trim() || undefined,
        businessPhone: form.businessPhone.trim() || undefined,
        upiId: form.upiId.trim() || undefined,
        headerText: 'GST TAX INVOICE',
        footerText: form.footerText.trim() || 'Thank you for your business!',
        paperWidth: form.paperWidth,
        charsPerLine: Number(form.charsPerLine) || 48,
        copies: 1,
        autoCut: form.autoCut,
        openCashDrawer: form.openCashDrawer,
        beepOnPrint: form.beepOnPrint,
        printQrCode: form.printQrCode,
        showTaxBreakdown: true,
        showHsnCodes: form.showHsnCodes,
      },
      notes: form.notes.trim() || undefined,
    };

    try {
      if (editingId) {
        await updateMutation.mutateAsync({ id: editingId, input: payload });
        setFeedback({ tone: 'success', message: `Updated machine profile "${form.name}".` });
      } else {
        await createMutation.mutateAsync(payload);
        setFeedback({ tone: 'success', message: `Connected machine profile "${form.name}".` });
      }
      setModalOpen(false);
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to save billing machine.',
      });
    }
  }

  async function handleTestPrint(machine: BillingMachineDto) {
    setFeedback(null);
    try {
      const res = await testPrintMutation.mutateAsync(machine.id);
      if (machine.protocol === 'WEB_SERIAL') {
        const msg = await sendBytesViaWebSerial(base64ToUint8Array(res.rawBase64), machine);
        setFeedback({ tone: 'success', message: msg });
        return;
      }
      if (machine.protocol === 'WEB_USB') {
        const msg = await sendBytesViaWebUsb(base64ToUint8Array(res.rawBase64), machine);
        setFeedback({ tone: 'success', message: msg });
        return;
      }
      if (machine.protocol === 'WEB_BLUETOOTH') {
        const msg = await sendBytesViaWebBluetooth(base64ToUint8Array(res.rawBase64), machine);
        setFeedback({ tone: 'success', message: msg });
        return;
      }
      setPreviewPayload({
        title: `Test Receipt — ${machine.name}`,
        content: res.textPreview,
        filename: res.filename,
        rawBase64: res.rawBase64,
        mimeType: res.mimeType,
      });
      setFeedback({
        tone: res.job?.status === 'SENT' ? 'success' : 'info',
        message: res.job?.message ?? 'Test receipt generated.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Test print failed.',
      });
    }
  }

  async function handleDrawerKick(machine: BillingMachineDto) {
    setFeedback(null);
    try {
      const res = await drawerMutation.mutateAsync(machine.id);
      if (machine.protocol === 'WEB_SERIAL') {
        const msg = await sendBytesViaWebSerial(base64ToUint8Array(res.rawBase64), machine);
        setFeedback({ tone: 'success', message: `Drawer kick: ${msg}` });
        return;
      }
      setFeedback({
        tone: res.job?.status === 'SENT' ? 'success' : 'info',
        message: res.job?.message ?? 'Cash drawer pulse prepared.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Cash drawer kick failed.',
      });
    }
  }

  async function handleSetDefault(machine: BillingMachineDto) {
    await updateMutation.mutateAsync({ id: machine.id, input: { isDefault: true } });
    setFeedback({
      tone: 'success',
      message: `"${machine.name}" is now your default billing machine.`,
    });
  }

  async function handleDelete(machine: BillingMachineDto) {
    await deleteMutation.mutateAsync(machine.id);
    setFeedback({ tone: 'success', message: `Removed "${machine.name}".` });
  }

  return (
    <div className="space-y-6">
      {/* Hardware Capability Banner */}
      <div className="rounded-2xl border border-[#E6E0D4] bg-white p-5 shadow-[0_1px_3px_rgba(30,36,33,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#1E2421]">
              Universal Billing Machine Connector
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-[#5F5B53]">
              Connect <strong>any billing machine</strong> — Epson, TVS, Rugtek, Star Micronics,
              Zebra, Xprinter, standalone ECRs, USB/Bluetooth barcode scanners, smart POS terminals,
              or any OS/PDF printer — using the transport your customer already owns.
            </p>
          </div>
          {canCreate ? (
            <Button variant="primary" onClick={() => openNewWithPreset()}>
              <PlusIcon className="h-4 w-4" />
              Connect Custom Machine
            </Button>
          ) : null}
        </div>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <Badge tone={capabilities.browserPrint ? 'emerald' : 'slate'}>
            OS / Browser Print: {capabilities.browserPrint ? 'Ready' : 'N/A'}
          </Badge>
          <Badge tone={capabilities.webSerial ? 'emerald' : 'amber'}>
            Web Serial (COM/RS-232): {capabilities.webSerial ? 'Supported' : 'Use Chrome/Edge'}
          </Badge>
          <Badge tone={capabilities.webUsb ? 'emerald' : 'amber'}>
            WebUSB (Direct USB): {capabilities.webUsb ? 'Supported' : 'Use Chrome/Edge'}
          </Badge>
          <Badge tone={capabilities.webBluetooth ? 'emerald' : 'amber'}>
            Web Bluetooth (58mm/80mm): {capabilities.webBluetooth ? 'Supported' : 'Use Chrome/Edge'}
          </Badge>
          <Badge tone="emerald">HID Barcode Scanner: Ready</Badge>
          <Badge tone="blue">LAN TCP :9100 / Webhook / CSV-JSON: Server Ready</Badge>
        </div>
      </div>

      {feedback ? (
        <FeedbackBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      ) : null}

      {/* Connected Machines */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[#1E2421]">
          Configured Machines ({machines.length})
        </h3>
        <div className="grid gap-4 md:grid-cols-2">
          {machines.map((machine) => (
            <div
              key={machine.id}
              className="flex flex-col justify-between rounded-2xl border border-[#E6E0D4] bg-white p-5 shadow-[0_1px_3px_rgba(30,36,33,0.04)]"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-semibold text-[#1E2421]">{machine.name}</h4>
                      {machine.isDefault ? <Badge tone="indigo">Default</Badge> : null}
                    </div>
                    <p className="mt-0.5 text-xs text-[#6B7572]">
                      {machine.manufacturer} · {machine.model}
                      {machine.locationLabel ? ` · ${machine.locationLabel}` : ''}
                    </p>
                  </div>
                  <Badge tone={STATUS_TONE[machine.status]}>{machine.status}</Badge>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                  <span className="rounded-lg bg-[#F5F2EC] px-2 py-0.5 font-medium text-[#4B4740]">
                    {MACHINE_TYPE_LABELS[machine.machineType] ?? machine.machineType}
                  </span>
                  <span className="rounded-lg bg-[#F5F2EC] px-2 py-0.5 font-medium text-[#4B4740]">
                    {PROTOCOL_LABELS[machine.protocol] ?? machine.protocol}
                  </span>
                  <span className="rounded-lg bg-[#F5F2EC] px-2 py-0.5 font-medium text-[#4B4740]">
                    {LANGUAGE_LABELS[machine.commandLanguage] ?? machine.commandLanguage}
                  </span>
                  <span className="rounded-lg bg-[#F5F2EC] px-2 py-0.5 font-medium text-[#4B4740]">
                    {machine.templateConfig.paperWidth}
                  </span>
                </div>

                {machine.protocol === 'ESC_POS_NETWORK' && machine.connectionConfig.host ? (
                  <p className="mt-2 font-mono text-xs text-[#5F5B53]">
                    tcp://{machine.connectionConfig.host}:{machine.connectionConfig.port ?? 9100}
                  </p>
                ) : machine.protocol === 'HTTP_WEBHOOK' && machine.connectionConfig.webhookUrl ? (
                  <p className="mt-2 truncate font-mono text-xs text-[#5F5B53]">
                    {machine.connectionConfig.webhookUrl}
                  </p>
                ) : machine.protocol === 'WEB_SERIAL' ? (
                  <p className="mt-2 font-mono text-xs text-[#5F5B53]">
                    COM / USB-Serial · {machine.connectionConfig.baudRate ?? 9600} baud
                  </p>
                ) : null}

                {machine.notes ? (
                  <p className="mt-2 text-xs leading-relaxed text-[#6B7572]">{machine.notes}</p>
                ) : null}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F2EFE9] pt-3">
                <div className="flex flex-wrap gap-1.5">
                  {canCreate ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleTestPrint(machine)}
                    >
                      <PrinterIcon className="h-3.5 w-3.5" />
                      Test Print
                    </Button>
                  ) : null}
                  {canCreate &&
                  (machine.commandLanguage === 'ESC_POS' ||
                    machine.commandLanguage === 'STAR_PRNT') ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleDrawerKick(machine)}
                    >
                      Open Drawer
                    </Button>
                  ) : null}
                </div>
                <div className="flex items-center gap-1">
                  {!machine.isDefault && canCreate ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleSetDefault(machine)}
                    >
                      Set Default
                    </Button>
                  ) : null}
                  {canCreate ? (
                    <Button variant="ghost" size="sm" onClick={() => openEdit(machine)}>
                      Configure
                    </Button>
                  ) : null}
                  {canApprove ? (
                    <button
                      type="button"
                      onClick={() => void handleDelete(machine)}
                      aria-label={`Delete ${machine.name}`}
                      className="rounded-lg p-1.5 text-[#7D786F] hover:bg-[#F9E6E2] hover:text-[#A33927]"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 1-Click Quick-Connect Presets */}
      {canCreate ? (
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1E2421]">
              Quick-Add Machine Presets (One Click)
            </h3>
            <p className="text-xs text-[#6B7572]">
              Pick the brand or connection type your customer uses — all protocol defaults are
              pre-filled.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => openNewWithPreset(preset)}
                className="rounded-2xl border border-[#E6E0D4] bg-[#FBF9F5] p-4 text-left transition hover:border-[#C26D3A] hover:bg-white hover:shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#C26D3A]">{preset.manufacturer}</p>
                  <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#5F5B53] ring-1 ring-[#E6E0D4]">
                    {preset.commandLanguage}
                  </span>
                </div>
                <p className="mt-1 text-sm font-semibold text-[#1E2421]">{preset.label}</p>
                <p className="mt-1 text-xs leading-relaxed text-[#6B7572]">{preset.description}</p>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Print & Sync Job Logs */}
      <section className="overflow-hidden rounded-2xl border border-[#E6E0D4] bg-white">
        <div className="border-b border-[#E6E0D4] bg-[#FBF9F5] px-5 py-3">
          <h3 className="text-sm font-semibold text-[#1E2421]">Recent Machine Jobs & Logs</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#EFECE4] text-[#6B7572]">
                <th className="px-4 py-2.5 font-medium">Time</th>
                <th className="px-4 py-2.5 font-medium">Machine</th>
                <th className="px-4 py-2.5 font-medium">Job / Bill</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2EFE9]">
              {jobs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[#7D786F]">
                    No print or sync jobs logged yet.
                  </td>
                </tr>
              ) : (
                jobs.map((job) => (
                  <tr key={job.id}>
                    <td className="px-4 py-2.5 text-[#5F5B53] whitespace-nowrap">
                      {formatDateTime(job.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[#1E2421]">{job.machineName}</td>
                    <td className="px-4 py-2.5 text-[#4B4740]">
                      {job.jobType.replace('_', ' ')}
                      {job.billNumber ? ` · ${job.billNumber}` : ''}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={JOB_TONE[job.status] ?? 'slate'}>{job.status}</Badge>
                    </td>
                    <td className="max-w-[320px] truncate px-4 py-2.5 text-[#5F5B53]">
                      {job.message ?? job.payloadPreview}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add / Edit Machine Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Configure Billing Machine' : 'Connect Billing Machine'}
        description="Configure transport protocol, printer language, and GST receipt template."
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="m-name" className={LABEL_CLASS}>
                Machine Display Name
              </label>
              <input
                id="m-name"
                type="text"
                className={INPUT_CLASS}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Counter 1 Thermal Printer"
              />
            </div>
            <div>
              <label htmlFor="m-loc" className={LABEL_CLASS}>
                Counter / Location Label
              </label>
              <input
                id="m-loc"
                type="text"
                className={INPUT_CLASS}
                value={form.locationLabel}
                onChange={(e) => setForm({ ...form, locationLabel: e.target.value })}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="m-mfg" className={LABEL_CLASS}>
                Manufacturer
              </label>
              <input
                id="m-mfg"
                type="text"
                className={INPUT_CLASS}
                value={form.manufacturer}
                onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="m-model" className={LABEL_CLASS}>
                Model
              </label>
              <input
                id="m-model"
                type="text"
                className={INPUT_CLASS}
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="m-type" className={LABEL_CLASS}>
                Device Type
              </label>
              <select
                id="m-type"
                className={INPUT_CLASS}
                value={form.machineType}
                onChange={(e) =>
                  setForm({ ...form, machineType: e.target.value as BillingMachineType })
                }
              >
                {BILLING_MACHINE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {MACHINE_TYPE_LABELS[t] ?? t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="m-protocol" className={LABEL_CLASS}>
                Connection Transport
              </label>
              <select
                id="m-protocol"
                className={INPUT_CLASS}
                value={form.protocol}
                onChange={(e) =>
                  setForm({ ...form, protocol: e.target.value as BillingConnectionProtocol })
                }
              >
                {BILLING_CONNECTION_PROTOCOLS.map((p) => (
                  <option key={p} value={p}>
                    {PROTOCOL_LABELS[p] ?? p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="m-lang" className={LABEL_CLASS}>
                Command Language
              </label>
              <select
                id="m-lang"
                className={INPUT_CLASS}
                value={form.commandLanguage}
                onChange={(e) =>
                  setForm({ ...form, commandLanguage: e.target.value as BillingCommandLanguage })
                }
              >
                {BILLING_COMMAND_LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {LANGUAGE_LABELS[l] ?? l}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Protocol-Specific Settings */}
          {form.protocol === 'ESC_POS_NETWORK' ? (
            <div className="grid gap-3 rounded-xl border border-[#E6E0D4] bg-[#FBF9F5] p-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="m-host" className={LABEL_CLASS}>
                  Printer IP / Hostname
                </label>
                <input
                  id="m-host"
                  type="text"
                  className={INPUT_CLASS}
                  value={form.host}
                  onChange={(e) => setForm({ ...form, host: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="m-port" className={LABEL_CLASS}>
                  TCP Port
                </label>
                <input
                  id="m-port"
                  type="number"
                  className={INPUT_CLASS}
                  value={form.port}
                  onChange={(e) => setForm({ ...form, port: e.target.value })}
                />
              </div>
            </div>
          ) : form.protocol === 'WEB_SERIAL' ? (
            <div className="rounded-xl border border-[#E6E0D4] bg-[#FBF9F5] p-3">
              <label htmlFor="m-baud" className={LABEL_CLASS}>
                Serial Baud Rate
              </label>
              <select
                id="m-baud"
                className={INPUT_CLASS}
                value={form.baudRate}
                onChange={(e) => setForm({ ...form, baudRate: e.target.value })}
              >
                {['9600', '19200', '38400', '57600', '115200'].map((b) => (
                  <option key={b} value={b}>
                    {b} bps
                  </option>
                ))}
              </select>
            </div>
          ) : form.protocol === 'HTTP_WEBHOOK' ? (
            <div className="grid gap-3 rounded-xl border border-[#E6E0D4] bg-[#FBF9F5] p-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="m-webhook" className={LABEL_CLASS}>
                  Webhook / Print Bridge URL
                </label>
                <input
                  id="m-webhook"
                  type="text"
                  className={INPUT_CLASS}
                  value={form.webhookUrl}
                  onChange={(e) => setForm({ ...form, webhookUrl: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="m-hdr" className={LABEL_CLASS}>
                  Auth Header
                </label>
                <input
                  id="m-hdr"
                  type="text"
                  className={INPUT_CLASS}
                  value={form.authHeaderName}
                  onChange={(e) => setForm({ ...form, authHeaderName: e.target.value })}
                />
              </div>
            </div>
          ) : form.protocol === 'WEB_BLUETOOTH' ? (
            <div className="grid gap-3 rounded-xl border border-[#E6E0D4] bg-[#FBF9F5] p-3 sm:grid-cols-2">
              <div>
                <label htmlFor="m-btsvc" className={LABEL_CLASS}>
                  GATT Service UUID
                </label>
                <input
                  id="m-btsvc"
                  type="text"
                  className={INPUT_CLASS}
                  value={form.bluetoothServiceUuid}
                  onChange={(e) => setForm({ ...form, bluetoothServiceUuid: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="m-btchr" className={LABEL_CLASS}>
                  Write Characteristic UUID
                </label>
                <input
                  id="m-btchr"
                  type="text"
                  className={INPUT_CLASS}
                  value={form.bluetoothCharacteristicUuid}
                  onChange={(e) =>
                    setForm({ ...form, bluetoothCharacteristicUuid: e.target.value })
                  }
                />
              </div>
            </div>
          ) : null}

          {/* Receipt Template */}
          <div className="space-y-3 border-t border-[#EFECE4] pt-3">
            <h4 className="text-xs font-semibold tracking-wide uppercase text-[#6B7572]">
              Receipt & Tax Invoice Template
            </h4>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="m-biz" className={LABEL_CLASS}>
                  Business Name
                </label>
                <input
                  id="m-biz"
                  type="text"
                  className={INPUT_CLASS}
                  value={form.businessName}
                  onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="m-gstin" className={LABEL_CLASS}>
                  Business GSTIN
                </label>
                <input
                  id="m-gstin"
                  type="text"
                  className={INPUT_CLASS}
                  value={form.businessGstin}
                  onChange={(e) => setForm({ ...form, businessGstin: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="m-upi" className={LABEL_CLASS}>
                  UPI ID (Receipt QR)
                </label>
                <input
                  id="m-upi"
                  type="text"
                  className={INPUT_CLASS}
                  value={form.upiId}
                  onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="m-paper" className={LABEL_CLASS}>
                  Paper Width
                </label>
                <select
                  id="m-paper"
                  className={INPUT_CLASS}
                  value={form.paperWidth}
                  onChange={(e) => {
                    const pw = e.target.value as PaperWidth;
                    setForm({
                      ...form,
                      paperWidth: pw,
                      charsPerLine: pw === '58MM' ? '32' : pw === '80MM' ? '48' : '80',
                    });
                  }}
                >
                  {PAPER_WIDTHS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="m-cols" className={LABEL_CLASS}>
                  Chars / Line
                </label>
                <input
                  id="m-cols"
                  type="number"
                  className={INPUT_CLASS}
                  value={form.charsPerLine}
                  onChange={(e) => setForm({ ...form, charsPerLine: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="m-footer" className={LABEL_CLASS}>
                  Footer Note
                </label>
                <input
                  id="m-footer"
                  type="text"
                  className={INPUT_CLASS}
                  value={form.footerText}
                  onChange={(e) => setForm({ ...form, footerText: e.target.value })}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-xs text-[#4B4740]">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={form.isDefault}
                  onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                  className="accent-[#C26D3A]"
                />
                Default machine
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={form.autoCut}
                  onChange={(e) => setForm({ ...form, autoCut: e.target.checked })}
                  className="accent-[#C26D3A]"
                />
                Auto-cut paper
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={form.openCashDrawer}
                  onChange={(e) => setForm({ ...form, openCashDrawer: e.target.checked })}
                  className="accent-[#C26D3A]"
                />
                Kick cash drawer
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={form.beepOnPrint}
                  onChange={(e) => setForm({ ...form, beepOnPrint: e.target.checked })}
                  className="accent-[#C26D3A]"
                />
                Beep on print
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={form.showHsnCodes}
                  onChange={(e) => setForm({ ...form, showHsnCodes: e.target.checked })}
                  className="accent-[#C26D3A]"
                />
                Show HSN codes
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-[#EFECE4] pt-4">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!form.name.trim() || createMutation.isPending || updateMutation.isPending}
              onClick={() => void handleSaveMachine()}
            >
              {editingId ? 'Save Changes' : 'Connect Machine'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Test Receipt Payload Modal */}
      <Modal
        open={Boolean(previewPayload)}
        onClose={() => setPreviewPayload(null)}
        title={previewPayload?.title ?? 'Test Receipt'}
        maxWidthClass="max-w-xl"
      >
        {previewPayload ? (
          <div className="space-y-4">
            <pre className="max-h-[380px] overflow-auto rounded-xl border border-[#2E423F] bg-[#1F2D2B] p-4 font-mono text-xs text-[#E7EFEA]">
              {previewPayload.content}
            </pre>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() =>
                  downloadBase64File(
                    previewPayload.rawBase64,
                    previewPayload.filename,
                    previewPayload.mimeType,
                  )
                }
              >
                Download {previewPayload.filename}
              </Button>
              <Button variant="primary" onClick={() => setPreviewPayload(null)}>
                Done
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
