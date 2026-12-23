import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { CategoryDto } from '@inventory/shared';
import {
  Button,
  FeedbackBanner,
  FieldError,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
} from '../../components/ui.js';
import { ApiClientError } from '../../lib/api-client.js';
import { useCreateCategory, useUpdateCategory } from './api.js';
import {
  buildCreateCategoryPayload,
  buildUpdateCategoryPayload,
  categoryFormSchema,
  getCategoryFormDefaults,
  type CategoryFormValues,
} from './schema.js';

interface CategoryFormModalProps {
  open: boolean;
  category?: CategoryDto | undefined;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function CategoryFormModal({ open, category, onClose, onSuccess }: CategoryFormModalProps) {
  const isEditing = Boolean(category);
  const createMutation = useCreateCategory();
  const updateMutation = useUpdateCategory();
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);

  const isPending = createMutation.isPending || updateMutation.isPending;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: getCategoryFormDefaults(category),
  });

  useEffect(() => {
    if (open) {
      reset(getCategoryFormDefaults(category));
      setSubmitError(undefined);
    }
  }, [open, category, reset]);

  async function onSubmit(values: CategoryFormValues) {
    if (isPending) return;
    setSubmitError(undefined);

    try {
      if (category) {
        const payload = buildUpdateCategoryPayload(values, category);
        if (!payload) {
          onClose();
          return;
        }
        const updated = await updateMutation.mutateAsync({ id: category.id, input: payload });
        onSuccess(`Category "${updated.name}" updated.`);
      } else {
        const payload = buildCreateCategoryPayload(values);
        const created = await createMutation.mutateAsync(payload);
        onSuccess(`Category "${created.name}" created.`);
      }
      onClose();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setSubmitError(error.message);
      } else {
        setSubmitError('An unexpected error occurred while saving the category.');
      }
    }
  }

  return (
    <Modal
      open={open}
      title={isEditing ? 'Edit Material Category' : 'Add Material Category'}
      description={
        isEditing
          ? 'Update category details or active status.'
          : 'Create a new category to organize construction materials.'
      }
      onClose={isPending ? () => undefined : onClose}
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
        {submitError ? <FeedbackBanner tone="error" message={submitError} /> : null}

        <div>
          <label htmlFor="category-name" className={LABEL_CLASS}>
            Category Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="category-name"
            type="text"
            maxLength={100}
            placeholder="e.g. Cement & Binders"
            disabled={isPending}
            className={INPUT_CLASS}
            {...register('name')}
          />
          <FieldError message={errors.name?.message} />
        </div>

        <div>
          <label htmlFor="category-description" className={LABEL_CLASS}>
            Description
          </label>
          <textarea
            id="category-description"
            rows={3}
            maxLength={500}
            placeholder="Optional description of materials in this category"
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
            Inactive categories remain visible in history
          </span>
        </label>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? 'Saving…' : isEditing ? 'Save Changes' : 'Create Category'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
