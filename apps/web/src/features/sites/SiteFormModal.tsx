import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { SITE_STATUSES, type SiteDto } from '@inventory/shared';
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
import { useCreateSite, useUpdateSite } from './api.js';
import {
  buildCreateSitePayload,
  buildUpdateSitePayload,
  getSiteFormDefaults,
  siteFormSchema,
  type SiteFormValues,
} from './schema.js';

interface SiteFormModalProps {
  open: boolean;
  site?: SiteDto | undefined;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function SiteFormModal({ open, site, onClose, onSuccess }: SiteFormModalProps) {
  const isEditing = Boolean(site);
  const createMutation = useCreateSite();
  const updateMutation = useUpdateSite();
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);

  const isPending = createMutation.isPending || updateMutation.isPending;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SiteFormValues>({
    resolver: zodResolver(siteFormSchema),
    defaultValues: getSiteFormDefaults(site),
  });

  useEffect(() => {
    if (open) {
      reset(getSiteFormDefaults(site));
      setSubmitError(undefined);
    }
  }, [open, site, reset]);

  async function onSubmit(values: SiteFormValues) {
    if (isPending) return;
    setSubmitError(undefined);

    try {
      if (site) {
        const payload = buildUpdateSitePayload(values, site);
        if (!payload) {
          onClose();
          return;
        }
        const updated = await updateMutation.mutateAsync({ id: site.id, input: payload });
        onSuccess(`Construction site "${updated.siteCode} — ${updated.name}" updated.`);
      } else {
        const payload = buildCreateSitePayload(values);
        const created = await createMutation.mutateAsync(payload);
        onSuccess(`Construction site "${created.siteCode} — ${created.name}" created.`);
      }
      onClose();
    } catch (error) {
      setSubmitError(
        error instanceof ApiClientError
          ? error.message
          : 'An unexpected error occurred while saving the construction site.',
      );
    }
  }

  return (
    <Modal
      open={open}
      title={isEditing ? 'Edit Construction Site' : 'Add Construction Site'}
      description={
        isEditing
          ? 'Update site details, project dates, contact information, or lifecycle status.'
          : 'Register a new construction project site.'
      }
      maxWidthClass="max-w-xl"
      onClose={isPending ? () => undefined : onClose}
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
        {submitError ? <FeedbackBanner tone="error" message={submitError} /> : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="site-code" className={LABEL_CLASS}>
              Site Code <span className="text-rose-500">*</span>
            </label>
            <input
              id="site-code"
              type="text"
              maxLength={50}
              placeholder="e.g. SITE-TOWER-A"
              disabled={isPending}
              className={`${INPUT_CLASS} font-mono`}
              {...register('siteCode')}
            />
            <FieldError message={errors.siteCode?.message} />
          </div>

          <div>
            <label htmlFor="site-status" className={LABEL_CLASS}>
              Status <span className="text-rose-500">*</span>
            </label>
            <select
              id="site-status"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('status')}
            >
              {SITE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {formatEnumLabel(status)}
                </option>
              ))}
            </select>
            <FieldError message={errors.status?.message} />
          </div>
        </div>

        <div>
          <label htmlFor="site-name" className={LABEL_CLASS}>
            Site Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="site-name"
            type="text"
            maxLength={150}
            placeholder="e.g. Skyline Residency — Tower A"
            disabled={isPending}
            className={INPUT_CLASS}
            {...register('name')}
          />
          <FieldError message={errors.name?.message} />
        </div>

        <div>
          <label htmlFor="site-address" className={LABEL_CLASS}>
            Address <span className="text-rose-500">*</span>
          </label>
          <textarea
            id="site-address"
            rows={2}
            maxLength={300}
            placeholder="Project location address"
            disabled={isPending}
            className={INPUT_CLASS}
            {...register('address')}
          />
          <FieldError message={errors.address?.message} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="site-city" className={LABEL_CLASS}>
              City
            </label>
            <input
              id="site-city"
              type="text"
              maxLength={100}
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('city')}
            />
            <FieldError message={errors.city?.message} />
          </div>

          <div>
            <label htmlFor="site-state" className={LABEL_CLASS}>
              State
            </label>
            <input
              id="site-state"
              type="text"
              maxLength={100}
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('state')}
            />
            <FieldError message={errors.state?.message} />
          </div>

          <div>
            <label htmlFor="site-pincode" className={LABEL_CLASS}>
              Pincode
            </label>
            <input
              id="site-pincode"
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
            <label htmlFor="site-manager" className={LABEL_CLASS}>
              Site Manager
            </label>
            <input
              id="site-manager"
              type="text"
              maxLength={100}
              placeholder="Assigned site engineer / manager"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('siteManager')}
            />
            <FieldError message={errors.siteManager?.message} />
          </div>

          <div>
            <label htmlFor="site-contact-number" className={LABEL_CLASS}>
              Contact Number
            </label>
            <input
              id="site-contact-number"
              type="tel"
              maxLength={20}
              placeholder="e.g. +91 98765 11111"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('contactNumber')}
            />
            {site?.contactNumber ? (
              <p className="mt-1 text-[11px] text-slate-500">
                Clearing an existing contact number is not supported by the current API.
              </p>
            ) : null}
            <FieldError message={errors.contactNumber?.message} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="site-start-date" className={LABEL_CLASS}>
              Start Date
            </label>
            <input
              id="site-start-date"
              type="date"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('startDate')}
            />
            {site?.startDate ? (
              <p className="mt-1 text-[11px] text-slate-500">
                Clearing an existing date is not supported by the current API.
              </p>
            ) : null}
            <FieldError message={errors.startDate?.message} />
          </div>

          <div>
            <label htmlFor="site-end-date" className={LABEL_CLASS}>
              Expected End Date
            </label>
            <input
              id="site-end-date"
              type="date"
              disabled={isPending}
              className={INPUT_CLASS}
              {...register('expectedEndDate')}
            />
            {site?.expectedEndDate ? (
              <p className="mt-1 text-[11px] text-slate-500">
                Clearing an existing date is not supported by the current API.
              </p>
            ) : null}
            <FieldError message={errors.expectedEndDate?.message} />
          </div>
        </div>

        <div>
          <label htmlFor="site-description" className={LABEL_CLASS}>
            Description
          </label>
          <textarea
            id="site-description"
            rows={2}
            maxLength={500}
            placeholder="Optional project scope or delivery instructions"
            disabled={isPending}
            className={INPUT_CLASS}
            {...register('description')}
          />
          <FieldError message={errors.description?.message} />
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? 'Saving…' : isEditing ? 'Save Changes' : 'Create Site'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
