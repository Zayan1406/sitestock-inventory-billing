import { useEffect, useMemo, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { PurchaseOrderDto } from '@inventory/shared';
import { PlusIcon, TrashIcon } from '../../components/Icons.js';
import {
  Button,
  FeedbackBanner,
  FieldError,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
} from '../../components/ui.js';
import { ApiClientError } from '../../lib/api-client.js';
import { calculateLineTotalPreview, sumMoneyTotalsPreview } from '../../lib/decimal.js';
import { formatCurrency, formatUnitLabel, formatUnitSymbol } from '../../lib/format.js';
import { useAllMaterials } from '../materials/api.js';
import { useAllSites } from '../sites/api.js';
import { useAllSuppliers } from '../suppliers/api.js';
import { useAllWarehouses } from '../warehouses/api.js';
import { useCreatePurchaseOrder, useUpdatePurchaseOrder } from './api.js';
import {
  buildCreatePurchaseOrderPayload,
  buildUpdatePurchaseOrderPayload,
  createEmptyPoLine,
  getPurchaseOrderFormDefaults,
  purchaseOrderFormSchema,
  type PurchaseOrderFormValues,
} from './schema.js';

interface PurchaseOrderFormModalProps {
  open: boolean;
  purchaseOrder?: PurchaseOrderDto | undefined;
  onClose: () => void;
  onSuccess: (message: string, savedPo: PurchaseOrderDto) => void;
}

export function PurchaseOrderFormModal({
  open,
  purchaseOrder,
  onClose,
  onSuccess,
}: PurchaseOrderFormModalProps) {
  const isEditing = Boolean(purchaseOrder);
  const createMutation = useCreatePurchaseOrder();
  const updateMutation = useUpdatePurchaseOrder();
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);

  const suppliersQuery = useAllSuppliers();
  const warehousesQuery = useAllWarehouses();
  const sitesQuery = useAllSites();
  const materialsQuery = useAllMaterials();

  const isPending = createMutation.isPending || updateMutation.isPending;

  const activeSuppliers = useMemo(
    () =>
      (suppliersQuery.data ?? []).filter((s) => s.isActive || s.id === purchaseOrder?.supplierId),
    [suppliersQuery.data, purchaseOrder?.supplierId],
  );
  const activeWarehouses = useMemo(
    () =>
      (warehousesQuery.data ?? []).filter(
        (w) =>
          w.isActive ||
          (purchaseOrder?.destinationLocationType === 'WAREHOUSE' &&
            purchaseOrder.destinationLocationId === w.id),
      ),
    [warehousesQuery.data, purchaseOrder],
  );
  const activeSites = useMemo(
    () =>
      (sitesQuery.data ?? []).filter(
        (s) =>
          s.status === 'ACTIVE' ||
          (purchaseOrder?.destinationLocationType === 'SITE' &&
            purchaseOrder.destinationLocationId === s.id),
      ),
    [sitesQuery.data, purchaseOrder],
  );
  const activeMaterials = useMemo(
    () => (materialsQuery.data ?? []).filter((m) => m.isActive),
    [materialsQuery.data],
  );
  const materialById = useMemo(
    () => new Map((materialsQuery.data ?? []).map((m) => [m.id, m])),
    [materialsQuery.data],
  );

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<PurchaseOrderFormValues>({
    resolver: zodResolver(purchaseOrderFormSchema),
    defaultValues: getPurchaseOrderFormDefaults(purchaseOrder),
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'items' });

  const destinationLocationType = watch('destinationLocationType');
  const watchedItems = watch('items');
  const currencyCode = watch('currencyCode') || 'INR';

  useEffect(() => {
    if (open) {
      reset(getPurchaseOrderFormDefaults(purchaseOrder));
      setSubmitError(undefined);
    }
  }, [open, purchaseOrder, reset]);

  const linePreviews = watchedItems.map((item) =>
    calculateLineTotalPreview(item.orderedQuantity ?? '', item.unitCost ?? ''),
  );
  const subtotalPreview = sumMoneyTotalsPreview(linePreviews);

  async function onSubmit(values: PurchaseOrderFormValues) {
    if (isPending) return;
    setSubmitError(undefined);

    try {
      if (purchaseOrder) {
        const payload = buildUpdatePurchaseOrderPayload(values, purchaseOrder);
        const updated = await updateMutation.mutateAsync({
          id: purchaseOrder.id,
          input: payload,
        });
        onSuccess(`Purchase order ${updated.poNumber} updated.`, updated);
      } else {
        const payload = buildCreatePurchaseOrderPayload(values);
        const created = await createMutation.mutateAsync(payload);
        onSuccess(`Draft purchase order ${created.poNumber} created.`, created);
      }
      onClose();
    } catch (error) {
      setSubmitError(
        error instanceof ApiClientError
          ? error.message
          : 'An unexpected error occurred while saving the purchase order.',
      );
    }
  }

  return (
    <Modal
      open={open}
      title={
        isEditing
          ? `Edit Draft Purchase Order (${purchaseOrder?.poNumber})`
          : 'Create Draft Purchase Order'
      }
      description="Purchase orders start as DRAFT and do not affect stock until goods are received via GRN."
      maxWidthClass="max-w-4xl"
      onClose={isPending ? () => undefined : onClose}
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-5" noValidate>
        {submitError ? <FeedbackBanner tone="error" message={submitError} /> : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="po-supplier" className={LABEL_CLASS}>
              Supplier <span className="text-rose-500">*</span>
            </label>
            <select
              id="po-supplier"
              disabled={isPending || suppliersQuery.isPending}
              className={INPUT_CLASS}
              {...register('supplierId')}
            >
              <option value="">Select a supplier…</option>
              {activeSuppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.supplierCode} — {supplier.name}
                  {supplier.isActive ? '' : ' (Inactive)'}
                </option>
              ))}
            </select>
            <FieldError message={errors.supplierId?.message} />
          </div>

          <div>
            <label htmlFor="po-dest-type" className={LABEL_CLASS}>
              Destination Type <span className="text-rose-500">*</span>
            </label>
            <select
              id="po-dest-type"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('destinationLocationType', {
                onChange: () => {
                  setValue('destinationLocationId', '', { shouldValidate: false });
                },
              })}
            >
              <option value="WAREHOUSE">Warehouse</option>
              <option value="SITE">Construction Site</option>
            </select>
            <FieldError message={errors.destinationLocationType?.message} />
          </div>

          <div>
            <label htmlFor="po-dest-id" className={LABEL_CLASS}>
              Destination {destinationLocationType === 'WAREHOUSE' ? 'Warehouse' : 'Site'}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <select
              id="po-dest-id"
              disabled={isPending || warehousesQuery.isPending || sitesQuery.isPending}
              className={INPUT_CLASS}
              {...register('destinationLocationId')}
            >
              <option value="">
                Select a {destinationLocationType === 'WAREHOUSE' ? 'warehouse' : 'site'}…
              </option>
              {destinationLocationType === 'WAREHOUSE'
                ? activeWarehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.warehouseCode} — {warehouse.name}
                      {warehouse.isActive ? '' : ' (Inactive)'}
                    </option>
                  ))
                : activeSites.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.siteCode} — {site.name}
                      {site.status === 'ACTIVE' ? '' : ` (${site.status})`}
                    </option>
                  ))}
            </select>
            <FieldError message={errors.destinationLocationId?.message} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="po-order-date" className={LABEL_CLASS}>
              Order Date <span className="text-rose-500">*</span>
            </label>
            <input
              id="po-order-date"
              type="date"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('orderDate')}
            />
            <FieldError message={errors.orderDate?.message} />
          </div>

          <div>
            <label htmlFor="po-expected-date" className={LABEL_CLASS}>
              Expected Delivery Date
            </label>
            <input
              id="po-expected-date"
              type="date"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('expectedDeliveryDate')}
            />
            {purchaseOrder?.expectedDeliveryDate ? (
              <p className="mt-1 text-[11px] text-slate-500">
                Clearing an existing date is not supported by the current API.
              </p>
            ) : null}
            <FieldError message={errors.expectedDeliveryDate?.message} />
          </div>

          <div>
            <label htmlFor="po-currency" className={LABEL_CLASS}>
              Currency Code <span className="text-rose-500">*</span>
            </label>
            <input
              id="po-currency"
              type="text"
              maxLength={3}
              placeholder="INR"
              disabled={isPending}
              className={`${INPUT_CLASS} font-mono uppercase`}
              {...register('currencyCode')}
            />
            <FieldError message={errors.currencyCode?.message} />
          </div>
        </div>

        <div>
          <label htmlFor="po-notes" className={LABEL_CLASS}>
            Notes
          </label>
          <textarea
            id="po-notes"
            rows={2}
            maxLength={500}
            placeholder="Optional delivery instructions or supplier reference"
            disabled={isPending}
            className={INPUT_CLASS}
            {...register('notes')}
          />
          <FieldError message={errors.notes?.message} />
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">Line Items</h4>
              <p className="text-xs text-slate-500">
                Each material can appear once. Totals preview uses exact BigInt arithmetic.
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={isPending}
              onClick={() => append(createEmptyPoLine())}
            >
              <PlusIcon className="h-3.5 w-3.5" />
              Add Line
            </Button>
          </div>

          {typeof errors.items?.root?.message === 'string' ? (
            <FieldError message={errors.items.root.message} />
          ) : null}
          {typeof errors.items?.message === 'string' ? (
            <FieldError message={errors.items.message} />
          ) : null}

          <div className="space-y-3">
            {fields.map((field, index) => {
              const selectedMaterialId = watchedItems[index]?.materialId ?? '';
              const selectedMaterial = materialById.get(selectedMaterialId);
              const lineErrors = errors.items?.[index];
              const previewTotal = linePreviews[index];

              return (
                <div
                  key={field.id}
                  className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-12 sm:items-start"
                >
                  <div className="sm:col-span-5">
                    <label htmlFor={`po-item-material-${index}`} className={LABEL_CLASS}>
                      Material <span className="text-rose-500">*</span>
                    </label>
                    <select
                      id={`po-item-material-${index}`}
                      disabled={isPending || materialsQuery.isPending}
                      className={INPUT_CLASS}
                      {...register(`items.${index}.materialId`, {
                        onChange: (event) => {
                          const nextId = String((event.target as HTMLSelectElement).value);
                          const mat = materialById.get(nextId);
                          if (mat) {
                            setValue(`items.${index}.unit`, mat.unit, { shouldValidate: true });
                          }
                        },
                      })}
                    >
                      <option value="">Select material…</option>
                      {activeMaterials.map((material) => (
                        <option key={material.id} value={material.id}>
                          {material.materialCode} — {material.name} (
                          {formatUnitSymbol(material.unit)})
                        </option>
                      ))}
                      {selectedMaterial && !selectedMaterial.isActive ? (
                        <option value={selectedMaterial.id}>
                          {selectedMaterial.materialCode} — {selectedMaterial.name} (Inactive)
                        </option>
                      ) : null}
                    </select>
                    <FieldError message={lineErrors?.materialId?.message} />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor={`po-item-qty-${index}`} className={LABEL_CLASS}>
                      Qty ({selectedMaterial ? formatUnitSymbol(selectedMaterial.unit) : 'unit'})
                    </label>
                    <input
                      id={`po-item-qty-${index}`}
                      type="text"
                      inputMode="decimal"
                      placeholder="0.0000"
                      disabled={isPending}
                      className={`${INPUT_CLASS} font-mono`}
                      {...register(`items.${index}.orderedQuantity`)}
                    />
                    <FieldError message={lineErrors?.orderedQuantity?.message} />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor={`po-item-cost-${index}`} className={LABEL_CLASS}>
                      Unit Cost ({currencyCode})
                    </label>
                    <input
                      id={`po-item-cost-${index}`}
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      disabled={isPending}
                      className={`${INPUT_CLASS} font-mono`}
                      {...register(`items.${index}.unitCost`)}
                    />
                    <FieldError message={lineErrors?.unitCost?.message} />
                  </div>

                  <div className="flex items-end justify-between gap-2 sm:col-span-3 sm:pt-5">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-slate-500">
                        Line Total{' '}
                        {selectedMaterial ? `(${formatUnitLabel(selectedMaterial.unit)})` : ''}
                      </p>
                      <p className="truncate font-mono text-sm font-semibold text-slate-900">
                        {previewTotal ? formatCurrency(previewTotal, currencyCode) : '—'}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={isPending || fields.length <= 1}
                      onClick={() => remove(index)}
                      aria-label={`Remove line item ${index + 1}`}
                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-3">
            <span className="text-xs font-medium tracking-wide text-slate-500 uppercase">
              Estimated Subtotal
            </span>
            <span className="font-mono text-lg font-bold text-slate-900">
              {formatCurrency(subtotalPreview, currencyCode)}
            </span>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? 'Saving…' : isEditing ? 'Save Draft Changes' : 'Create Draft PO'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
