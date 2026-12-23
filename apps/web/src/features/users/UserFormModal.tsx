import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  USER_ROLES,
  normalizedEmailSchema,
  passwordPolicySchema,
  userRoleSchema,
  type PublicUserDto,
  type UpdateUserInput,
} from '@inventory/shared';
import { EyeIcon, EyeOffIcon } from '../../components/Icons.js';
import {
  Button,
  FeedbackBanner,
  FieldError,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
} from '../../components/ui.js';
import { formatApiErrorMessage } from '../../lib/api-client.js';
import { ROLE_LABELS } from '../auth/AuthProvider.js';
import { useAllSites } from '../sites/api.js';
import { useCreateUser, useUpdateUser } from './api.js';

const createUserFormSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: normalizedEmailSchema,
  role: userRoleSchema,
  password: passwordPolicySchema,
  isActive: z.boolean(),
});

const editUserFormSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: normalizedEmailSchema,
  role: userRoleSchema,
  password: z
    .string()
    .refine(
      (val) => val === '' || passwordPolicySchema.safeParse(val).success,
      'Password must be 8+ chars with uppercase, lowercase, digit, and special character',
    ),
  isActive: z.boolean(),
});

type UserFormValues = z.infer<typeof createUserFormSchema>;

function sameSiteSelection(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  const set = new Set(left);
  return right.every((id) => set.has(id));
}

export function UserFormModal({
  open,
  user,
  onClose,
  onSuccess,
}: {
  open: boolean;
  user?: PublicUserDto | undefined;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const isEditing = Boolean(user);
  const createMutation = useCreateUser();
  const updateMutation = useUpdateUser();
  const sitesQuery = useAllSites(open);
  const isPending = createMutation.isPending || updateMutation.isPending;

  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [showPassword, setShowPassword] = useState(false);
  const [selectedSiteIds, setSelectedSiteIds] = useState<string[]>([]);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<UserFormValues>({
    resolver: zodResolver(isEditing ? editUserFormSchema : createUserFormSchema),
    defaultValues: {
      name: '',
      email: '',
      role: 'VIEWER',
      password: '',
      isActive: true,
    },
  });

  const selectedRole = watch('role');
  const isSupervisorRole = selectedRole === 'SITE_SUPERVISOR';

  const assignableSites = useMemo(() => {
    const existingSet = new Set(user?.assignedSiteIds ?? []);
    return (sitesQuery.data ?? []).filter(
      (site) => site.status === 'ACTIVE' || existingSet.has(site.id),
    );
  }, [sitesQuery.data, user?.assignedSiteIds]);

  useEffect(() => {
    if (!open) return;
    setSubmitError(undefined);
    setShowPassword(false);
    setSelectedSiteIds(user?.role === 'SITE_SUPERVISOR' ? [...user.assignedSiteIds] : []);
    reset({
      name: user?.name ?? '',
      email: user?.email ?? '',
      role: user?.role ?? 'VIEWER',
      password: '',
      isActive: user?.isActive ?? true,
    });
  }, [open, reset, user]);

  function toggleSite(siteId: string) {
    setSelectedSiteIds((prev) =>
      prev.includes(siteId) ? prev.filter((id) => id !== siteId) : [...prev, siteId],
    );
  }

  async function onSubmit(values: UserFormValues) {
    if (isPending) return;
    setSubmitError(undefined);

    try {
      if (isEditing && user) {
        const patch: UpdateUserInput = {};
        if (values.name !== user.name) patch.name = values.name;
        if (values.email !== user.email) patch.email = values.email;
        if (values.role !== user.role) patch.role = values.role;
        if (values.password.length > 0) patch.password = values.password;

        if (values.role === 'SITE_SUPERVISOR') {
          if (!sameSiteSelection(selectedSiteIds, user.assignedSiteIds)) {
            patch.assignedSiteIds = selectedSiteIds;
          }
        } else if (user.assignedSiteIds.length > 0) {
          patch.assignedSiteIds = [];
        }

        if (Object.keys(patch).length === 0) {
          onClose();
          return;
        }

        const updated = await updateMutation.mutateAsync({ id: user.id, input: patch });
        onSuccess(
          patch.password
            ? `User "${updated.name}" updated. Their active sessions have been revoked.`
            : `User "${updated.name}" updated.`,
        );
        onClose();
        return;
      }

      const created = await createMutation.mutateAsync({
        name: values.name,
        email: values.email,
        role: values.role,
        assignedSiteIds: values.role === 'SITE_SUPERVISOR' ? selectedSiteIds : [],
        password: values.password,
        isActive: values.isActive,
      });
      onSuccess(`User "${created.name}" (${created.email}) created.`);
      onClose();
    } catch (error) {
      setSubmitError(
        formatApiErrorMessage(
          error,
          isEditing ? 'Unable to update user.' : 'Unable to create user.',
        ),
      );
    }
  }

  return (
    <Modal
      open={open}
      title={isEditing ? 'Edit User Account' : 'Create User Account'}
      description={
        isEditing
          ? 'Update profile details or role. Leave password blank to keep the current password.'
          : 'Provision a new SiteStock user with a role-based permission profile.'
      }
      onClose={isPending ? () => undefined : onClose}
    >
      <form
        onSubmit={(event) => {
          void handleSubmit(onSubmit)(event);
        }}
        noValidate
        className="space-y-4"
      >
        {submitError ? (
          <FeedbackBanner
            tone="error"
            message={submitError}
            onDismiss={() => setSubmitError(undefined)}
          />
        ) : null}

        <div>
          <label htmlFor="user-name" className={LABEL_CLASS}>
            Full Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="user-name"
            type="text"
            placeholder="e.g. Priya Sharma"
            className={INPUT_CLASS}
            disabled={isPending}
            {...register('name')}
          />
          <FieldError message={errors.name?.message} />
        </div>

        <div>
          <label htmlFor="user-email" className={LABEL_CLASS}>
            Email Address <span className="text-rose-500">*</span>
          </label>
          <input
            id="user-email"
            type="email"
            placeholder="name@company.com"
            className={INPUT_CLASS}
            disabled={isPending}
            {...register('email')}
          />
          <FieldError message={errors.email?.message} />
        </div>

        <div>
          <label htmlFor="user-role" className={LABEL_CLASS}>
            Role <span className="text-rose-500">*</span>
          </label>
          <select id="user-role" className={INPUT_CLASS} disabled={isPending} {...register('role')}>
            {USER_ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
          <FieldError message={errors.role?.message} />
        </div>

        {isSupervisorRole ? (
          <fieldset className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <legend className="text-xs font-semibold text-slate-700">
                Assigned Construction Sites
              </legend>
              {selectedSiteIds.length > 0 ? (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setSelectedSiteIds([])}
                  className="text-[11px] font-medium text-amber-700 hover:underline disabled:opacity-50"
                >
                  Clear all
                </button>
              ) : null}
            </div>
            {sitesQuery.isPending ? (
              <p className="text-xs text-slate-500">Loading sites…</p>
            ) : sitesQuery.isError ? (
              <p className="text-xs text-rose-600">
                Unable to load construction sites for assignment.
              </p>
            ) : assignableSites.length === 0 ? (
              <p className="text-xs text-slate-500">No active construction sites available.</p>
            ) : (
              <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {assignableSites.map((site) => {
                  const checked = selectedSiteIds.includes(site.id);
                  const isInactive = site.status !== 'ACTIVE';
                  return (
                    <label
                      key={site.id}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs ring-1 ring-slate-200 hover:bg-slate-50"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isPending}
                          onChange={() => toggleSite(site.id)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                        />
                        <span className="font-medium text-slate-800">{site.name}</span>
                        <span className="font-mono text-[11px] text-slate-500">
                          ({site.siteCode})
                        </span>
                      </span>
                      {isInactive ? (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          {site.status}
                        </span>
                      ) : null}
                    </label>
                  );
                })}
              </div>
            )}
            <p className="mt-2 text-[11px] text-slate-500">
              Supervisors can only read and operate on materials at their assigned sites. Changes
              take effect immediately on active sessions.
            </p>
          </fieldset>
        ) : null}

        <div>
          <label htmlFor="user-password" className={LABEL_CLASS}>
            {isEditing ? 'New Password (optional)' : 'Password'}{' '}
            {!isEditing ? <span className="text-rose-500">*</span> : null}
          </label>
          <div className="relative">
            <input
              id="user-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder={isEditing ? 'Leave blank to keep unchanged' : 'Enter a strong password'}
              className={`${INPUT_CLASS} pr-10`}
              disabled={isPending}
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800"
            >
              {showPassword ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
            </button>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Minimum 8 characters with uppercase, lowercase, digit, and special character.
            {isEditing ? ' Setting a new password revokes all active sessions for this user.' : ''}
          </p>
          <FieldError message={errors.password?.message} />
        </div>

        {!isEditing ? (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
              disabled={isPending}
              {...register('isActive')}
            />
            <span>Account is active and permitted to sign in</span>
          </label>
        ) : null}

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? 'Saving…' : isEditing ? 'Save Changes' : 'Create User'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
