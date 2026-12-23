import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { SupplierDto } from '@inventory/shared';
import {
  Button,
  FeedbackBanner,
  FieldError,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
} from '../../components/ui.js';
import { ApiClientError } from '../../lib/api-client.js';
import { useCreateSupplier, useUpdateSupplier } from './api.js';
import {
  buildCreateSupplierPayload,
  buildUpdateSupplierPayload,
  getSupplierFormDefaults,
  supplierFormSchema,
  type SupplierFormValues,
} from './schema.js';

interface SupplierFormModalProps {
  open: boolean;
  supplier?: SupplierDto | undefined;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function SupplierFormModal({ open, supplier, onClose, onSuccess }: SupplierFormModalProps) {
  const isEditing = Boolean(supplier);
  const createMutation = useCreateSupplier();
  const updateMutation = useUpdateSupplier();
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);

  const isPending = createMutation.isPending || updateMutation.isPending;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SupplierFormValues>({
    resolver: zodResolver(supplierFormSchema),
    defaultValues: getSupplierFormDefaults(supplier),
  });

  useEffect(() => {
    if (open) {
      reset(getSupplierFormDefaults(supplier));
      setSubmitError(undefined);
    }
  }, [open, supplier, reset]);

  async function onSubmit(values: SupplierFormValues) {
    if (isPending) return;
    setSubmitError(undefined);

    try {
      if (supplier) {
        const payload = buildUpdateSupplierPayload(values, supplier);
        if (!payload) {
          onClose();
          return;
        }
        const updated = await updateMutation.mutateAsync({ id: supplier.id, input: payload });
        onSuccess(`Supplier "${updated.supplierCode} — ${updated.name}" updated.`);
      } else {
        const payload = buildCreateSupplierPayload(values);
        const created = await createMutation.mutateAsync(payload);
        onSuccess(`Supplier "${created.supplierCode} — ${created.name}" created.`);
      }
      onClose();
    } catch (error) {
      setSubmitError(
        error instanceof ApiClientError
          ? error.message
          : 'An unexpected error occurred while saving the supplier.',
      );
    }
  }

  return (
    <Modal
      open={open}
      title={isEditing ? 'Edit Supplier' : 'Add Supplier'}
      description={
        isEditing
          ? 'Update supplier contact details, GST number, or active status.'
          : 'Register a construction material vendor or supplier.'
      }
      maxWidthClass="max-w-xl"
      onClose={isPending ? () => undefined : onClose}
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
        {submitError ? <FeedbackBanner tone="error" message={submitError} /> : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="supplier-code" className={LABEL_CLASS}>
              Supplier Code <span className="text-rose-500">*</span>
            </label>
            <input
              id="supplier-code"
              type="text"
              maxLength={50}
              placeholder="e.g. SUP-001"
              disabled={isPending}
              className={`${INPUT_CLASS} font-mono`}
              {...register('supplierCode')}
            />
            <FieldError message={errors.supplierCode?.message} />
          </div>

          <div>
            <label htmlFor="supplier-phone" className={LABEL_CLASS}>
              Phone <span className="text-rose-500">*</span>
            </label>
            <input
              id="supplier-phone"
              type="tel"
              maxLength={20}
              placeholder="e.g. +91 98765 43210"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('phone')}
            />
            <FieldError message={errors.phone?.message} />
          </div>
        </div>

        <div>
          <label htmlFor="supplier-name" className={LABEL_CLASS}>
            Supplier Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="supplier-name"
            type="text"
            maxLength={150}
            placeholder="e.g. Apex Building Supplies Pvt Ltd"
            disabled={isPending}
            className={INPUT_CLASS}
            {...register('name')}
          />
          <FieldError message={errors.name?.message} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="supplier-contact" className={LABEL_CLASS}>
              Contact Person
            </label>
            <input
              id="supplier-contact"
              type="text"
              maxLength={100}
              placeholder="Primary contact name"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('contactPerson')}
            />
            <FieldError message={errors.contactPerson?.message} />
          </div>

          <div>
            <label htmlFor="supplier-email" className={LABEL_CLASS}>
              Email
            </label>
            <input
              id="supplier-email"
              type="email"
              maxLength={150}
              placeholder="orders@supplier.example"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('email')}
            />
            {supplier?.email ? (
              <p className="mt-1 text-[11px] text-slate-500">
                Clearing an existing email is not supported by the current API.
              </p>
            ) : null}
            <FieldError message={errors.email?.message} />
          </div>
        </div>

        <div>
          <label htmlFor="supplier-gst" className={LABEL_CLASS}>
            GST Number
          </label>
          <input
            id="supplier-gst"
            type="text"
            maxLength={32}
            placeholder="Optional tax registration number"
            disabled={isPending}
            className={`${INPUT_CLASS} font-mono`}
            {...register('gstNumber')}
          />
          {supplier?.gstNumber ? (
            <p className="mt-1 text-[11px] text-slate-500">
              Clearing an existing GST number is not supported by the current API.
            </p>
          ) : null}
          <FieldError message={errors.gstNumber?.message} />
        </div>

        <div>
          <label htmlFor="supplier-address" className={LABEL_CLASS}>
            Address
          </label>
          <textarea
            id="supplier-address"
            rows={2}
            maxLength={300}
            placeholder="Street address, industrial area, city"
            disabled={isPending}
            className={INPUT_CLASS}
            {...register('address')}
          />
          <FieldError message={errors.address?.message} />
        </div>

        <div>
          <label htmlFor="supplier-notes" className={LABEL_CLASS}>
            Notes
          </label>
          <textarea
            id="supplier-notes"
            rows={2}
            maxLength={500}
            placeholder="Optional delivery terms or vendor notes"
            disabled={isPending}
            className={INPUT_CLASS}
            {...register('notes')}
          />
          <FieldError message={errors.notes?.message} />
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
            Inactive suppliers cannot be used on new purchase orders
          </span>
        </label>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? 'Saving…' : isEditing ? 'Save Changes' : 'Create Supplier'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
