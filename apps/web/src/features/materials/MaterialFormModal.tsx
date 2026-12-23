import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  MEASUREMENT_UNITS,
  UNIT_DEFINITIONS,
  type CategoryDto,
  type MaterialDto,
} from '@inventory/shared';
import {
  Button,
  FeedbackBanner,
  FieldError,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
} from '../../components/ui.js';
import { ApiClientError } from '../../lib/api-client.js';
import { formatEnumLabel } from '../../lib/format.js';
import { useCreateMaterial, useUpdateMaterial } from './api.js';
import {
  buildCreateMaterialPayload,
  buildUpdateMaterialPayload,
  getMaterialFormDefaults,
  materialFormSchema,
  type MaterialFormValues,
} from './schema.js';

interface MaterialFormModalProps {
  open: boolean;
  material?: MaterialDto | undefined;
  categories: CategoryDto[];
  categoriesLoading: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function MaterialFormModal({
  open,
  material,
  categories,
  categoriesLoading,
  onClose,
  onSuccess,
}: MaterialFormModalProps) {
  const isEditing = Boolean(material);
  const createMutation = useCreateMaterial();
  const updateMutation = useUpdateMaterial();
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);

  const isPending = createMutation.isPending || updateMutation.isPending;
  const selectableCategories = categories.filter(
    (category) => category.isActive || category.id === material?.categoryId,
  );
  const firstActiveCategoryId = categories.find((c) => c.isActive)?.id ?? '';

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<MaterialFormValues>({
    resolver: zodResolver(materialFormSchema),
    defaultValues: getMaterialFormDefaults(material, firstActiveCategoryId),
  });

  const selectedUnit = watch('unit');

  useEffect(() => {
    if (open) {
      reset(getMaterialFormDefaults(material, firstActiveCategoryId));
      setSubmitError(undefined);
    }
  }, [open, material, firstActiveCategoryId, reset]);

  async function onSubmit(values: MaterialFormValues) {
    if (isPending) return;
    setSubmitError(undefined);

    try {
      if (material) {
        const payload = buildUpdateMaterialPayload(values, material);
        if (!payload) {
          onClose();
          return;
        }
        const updated = await updateMutation.mutateAsync({ id: material.id, input: payload });
        onSuccess(`Material "${updated.materialCode} — ${updated.name}" updated.`);
      } else {
        const payload = buildCreateMaterialPayload(values);
        const created = await createMutation.mutateAsync(payload);
        onSuccess(`Material "${created.materialCode} — ${created.name}" created.`);
      }
      onClose();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setSubmitError(error.message);
      } else {
        setSubmitError('An unexpected error occurred while saving the material.');
      }
    }
  }

  const noCategoriesAvailable = !categoriesLoading && selectableCategories.length === 0;

  return (
    <Modal
      open={open}
      title={isEditing ? 'Edit Material' : 'Add Material'}
      description={
        isEditing
          ? 'Update material details, category, unit, reorder level, or active status.'
          : 'Register a new construction material using a supported measurement unit.'
      }
      maxWidthClass="max-w-xl"
      onClose={isPending ? () => undefined : onClose}
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
        {submitError ? <FeedbackBanner tone="error" message={submitError} /> : null}

        {noCategoriesAvailable ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            No active material categories exist yet.{' '}
            <Link
              to="/inventory/categories"
              onClick={onClose}
              className="font-semibold underline hover:text-amber-700"
            >
              Create a category first
            </Link>{' '}
            before adding a material.
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="material-code" className={LABEL_CLASS}>
              Material Code <span className="text-rose-500">*</span>
            </label>
            <input
              id="material-code"
              type="text"
              maxLength={50}
              placeholder="e.g. CEM-OPC-53"
              disabled={isPending}
              className={`${INPUT_CLASS} font-mono`}
              {...register('materialCode')}
            />
            <FieldError message={errors.materialCode?.message} />
          </div>

          <div>
            <label htmlFor="material-unit" className={LABEL_CLASS}>
              Measurement Unit <span className="text-rose-500">*</span>
            </label>
            <select
              id="material-unit"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('unit')}
            >
              {MEASUREMENT_UNITS.map((unitCode) => {
                const def = UNIT_DEFINITIONS[unitCode];
                return (
                  <option key={unitCode} value={unitCode}>
                    {def.label} ({def.symbol}) — {formatEnumLabel(def.dimension)}
                  </option>
                );
              })}
            </select>
            <FieldError message={errors.unit?.message} />
          </div>
        </div>

        <div>
          <label htmlFor="material-name" className={LABEL_CLASS}>
            Material Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="material-name"
            type="text"
            maxLength={150}
            placeholder="e.g. OPC 53 Grade Cement (50kg Bag)"
            disabled={isPending}
            className={INPUT_CLASS}
            {...register('name')}
          />
          <FieldError message={errors.name?.message} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="material-category" className={LABEL_CLASS}>
              Category <span className="text-rose-500">*</span>
            </label>
            <select
              id="material-category"
              disabled={isPending || categoriesLoading || noCategoriesAvailable}
              className={INPUT_CLASS}
              {...register('categoryId')}
            >
              <option value="">Select a category…</option>
              {selectableCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                  {category.isActive ? '' : ' (Inactive)'}
                </option>
              ))}
            </select>
            <FieldError message={errors.categoryId?.message} />
          </div>

          <div>
            <label htmlFor="material-reorder-level" className={LABEL_CLASS}>
              Reorder Level ({UNIT_DEFINITIONS[selectedUnit]?.symbol ?? selectedUnit})
            </label>
            <input
              id="material-reorder-level"
              type="text"
              inputMode="decimal"
              placeholder="e.g. 50 or 12.5000"
              disabled={isPending}
              className={`${INPUT_CLASS} font-mono`}
              {...register('reorderLevel')}
            />
            {material?.reorderLevel ? (
              <p className="mt-1 text-[11px] text-slate-500">
                Leave as-is or enter a non-negative decimal (clearing an existing reorder level is
                not supported by the current API).
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-slate-500">
                Optional non-negative decimal (up to 4 decimal places).
              </p>
            )}
            <FieldError message={errors.reorderLevel?.message} />
          </div>
        </div>

        <div>
          <label htmlFor="material-description" className={LABEL_CLASS}>
            Description
          </label>
          <textarea
            id="material-description"
            rows={3}
            maxLength={500}
            placeholder="Optional specification, grade, or packaging notes"
            disabled={isPending}
            className={INPUT_CLASS}
            {...register('description')}
          />
          <FieldError message={errors.description?.message} />
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
          <input
            type="checkbox"
            disabled={isPending}
            className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500"
            {...register('isActive')}
          />
          <span className="text-sm font-medium text-slate-800">Active</span>
          <span className="text-xs text-slate-500">
            Inactive materials cannot be selected in new transactions
          </span>
        </label>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={isPending || noCategoriesAvailable}>
            {isPending ? 'Saving…' : isEditing ? 'Save Changes' : 'Create Material'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
