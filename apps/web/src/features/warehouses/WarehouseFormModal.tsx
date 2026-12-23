import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { WarehouseDto } from '@inventory/shared';
import {
  Button,
  FeedbackBanner,
  FieldError,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
} from '../../components/ui.js';
import { ApiClientError } from '../../lib/api-client.js';
import { useCreateWarehouse, useUpdateWarehouse } from './api.js';
import {
  buildCreateWarehousePayload,
  buildUpdateWarehousePayload,
  getWarehouseFormDefaults,
  warehouseFormSchema,
  type WarehouseFormValues,
} from './schema.js';

interface WarehouseFormModalProps {
  open: boolean;
  warehouse?: WarehouseDto | undefined;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function WarehouseFormModal({
  open,
  warehouse,
  onClose,
  onSuccess,
}: WarehouseFormModalProps) {
  const isEditing = Boolean(warehouse);
  const createMutation = useCreateWarehouse();
  const updateMutation = useUpdateWarehouse();
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);

  const isPending = createMutation.isPending || updateMutation.isPending;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<WarehouseFormValues>({
    resolver: zodResolver(warehouseFormSchema),
    defaultValues: getWarehouseFormDefaults(warehouse),
  });

  useEffect(() => {
    if (open) {
      reset(getWarehouseFormDefaults(warehouse));
      setSubmitError(undefined);
    }
  }, [open, warehouse, reset]);

  async function onSubmit(values: WarehouseFormValues) {
    if (isPending) return;
    setSubmitError(undefined);

    try {
      if (warehouse) {
        const payload = buildUpdateWarehousePayload(values, warehouse);
        if (!payload) {
          onClose();
          return;
        }
        const updated = await updateMutation.mutateAsync({ id: warehouse.id, input: payload });
        onSuccess(`Warehouse "${updated.warehouseCode} — ${updated.name}" updated.`);
      } else {
        const payload = buildCreateWarehousePayload(values);
        const created = await createMutation.mutateAsync(payload);
        onSuccess(`Warehouse "${created.warehouseCode} — ${created.name}" created.`);
      }
      onClose();
    } catch (error) {
      setSubmitError(
        error instanceof ApiClientError
          ? error.message
          : 'An unexpected error occurred while saving the warehouse.',
      );
    }
  }

  return (
    <Modal
      open={open}
      title={isEditing ? 'Edit Warehouse' : 'Add Warehouse'}
      description={
        isEditing
          ? 'Update warehouse details, address, contact information, or active status.'
          : 'Register a central warehouse, store, or yard location.'
      }
      maxWidthClass="max-w-xl"
      onClose={isPending ? () => undefined : onClose}
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
        {submitError ? <FeedbackBanner tone="error" message={submitError} /> : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="warehouse-code" className={LABEL_CLASS}>
              Warehouse Code <span className="text-rose-500">*</span>
            </label>
            <input
              id="warehouse-code"
              type="text"
              maxLength={50}
              placeholder="e.g. WH-CENTRAL"
              disabled={isPending}
              className={`${INPUT_CLASS} font-mono`}
              {...register('warehouseCode')}
            />
            <FieldError message={errors.warehouseCode?.message} />
          </div>

          <div>
            <label htmlFor="warehouse-name" className={LABEL_CLASS}>
              Warehouse Name <span className="text-rose-500">*</span>
            </label>
            <input
              id="warehouse-name"
              type="text"
              maxLength={150}
              placeholder="e.g. Central Material Yard"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('name')}
            />
            <FieldError message={errors.name?.message} />
          </div>
        </div>

        <div>
          <label htmlFor="warehouse-address" className={LABEL_CLASS}>
            Address <span className="text-rose-500">*</span>
          </label>
          <textarea
            id="warehouse-address"
            rows={2}
            maxLength={300}
            placeholder="Plot number, street, industrial area"
            disabled={isPending}
            className={INPUT_CLASS}
            {...register('address')}
          />
          <FieldError message={errors.address?.message} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="warehouse-city" className={LABEL_CLASS}>
              City
            </label>
            <input
              id="warehouse-city"
              type="text"
              maxLength={100}
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('city')}
            />
            <FieldError message={errors.city?.message} />
          </div>

          <div>
            <label htmlFor="warehouse-state" className={LABEL_CLASS}>
              State
            </label>
            <input
              id="warehouse-state"
              type="text"
              maxLength={100}
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('state')}
            />
            <FieldError message={errors.state?.message} />
          </div>

          <div>
            <label htmlFor="warehouse-pincode" className={LABEL_CLASS}>
              Pincode
            </label>
            <input
              id="warehouse-pincode"
              type="text"
              maxLength={20}
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('pincode')}
            />
            <FieldError message={errors.pincode?.message} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="warehouse-contact" className={LABEL_CLASS}>
              Contact Person
            </label>
            <input
              id="warehouse-contact"
              type="text"
              maxLength={100}
              placeholder="Warehouse manager name"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('contactPerson')}
            />
            <FieldError message={errors.contactPerson?.message} />
          </div>

          <div>
            <label htmlFor="warehouse-phone" className={LABEL_CLASS}>
              Phone
            </label>
            <input
              id="warehouse-phone"
              type="tel"
              maxLength={20}
              placeholder="e.g. +91 98765 00001"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('phone')}
            />
            {warehouse?.phone ? (
              <p className="mt-1 text-[11px] text-slate-500">
                Clearing an existing phone number is not supported by the current API.
              </p>
            ) : null}
            <FieldError message={errors.phone?.message} />
          </div>
        </div>

        <div>
          <label htmlFor="warehouse-description" className={LABEL_CLASS}>
            Description
          </label>
          <textarea
            id="warehouse-description"
            rows={2}
            maxLength={500}
            placeholder="Optional capacity, storage type, or access notes"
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
            Inactive warehouses cannot receive new stock or transfers
          </span>
        </label>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? 'Saving…' : isEditing ? 'Save Changes' : 'Create Warehouse'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
