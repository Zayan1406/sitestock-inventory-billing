import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginRequestSchema, type LoginRequest } from '@inventory/shared';
import { EyeIcon, EyeOffIcon, LockIcon } from '../../components/Icons.js';
import {
  Button,
  FeedbackBanner,
  FieldError,
  INPUT_CLASS,
  LABEL_CLASS,
  LoadingBlock,
} from '../../components/ui.js';
import type { UserRole } from '@inventory/shared';
import { ApiClientError } from '../../lib/api-client.js';
import { resolveDefaultRouteForPermissions, useAuth } from './AuthProvider.js';

interface LocationState {
  from?: { pathname: string; search?: string; hash?: string };
}

function resolvePostLoginPath(
  state: LocationState | null,
  permissions: readonly string[],
  role?: UserRole,
): string {
  const from = state?.from;
  if (from?.pathname && from.pathname !== '/login') {
    return `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`;
  }
  return resolveDefaultRouteForPermissions(permissions, role);
}

export function LoginPage() {
  const {
    status,
    user,
    permissions,
    login,
    sessionExpiredNotice,
    clearSessionExpiredNotice,
    bootstrapError,
    retrySession,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = (location.state as LocationState | null) ?? null;

  const [showPassword, setShowPassword] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginRequest>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { email: '', password: '' },
  });

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F2EC] px-4 text-[#1E2421]">
        <div className="w-full max-w-md rounded-2xl border border-[#E6E0D4] bg-white p-6 shadow-[0_8px_24px_-12px_rgba(30,36,33,0.12)]">
          <LoadingBlock label="Checking session…" />
        </div>
      </div>
    );
  }

  if (status === 'authenticated') {
    return <Navigate to={resolvePostLoginPath(locationState, permissions, user?.role)} replace />;
  }

  async function onSubmit(values: LoginRequest) {
    if (isSubmitting) return;
    setSubmitError(null);
    clearSessionExpiredNotice();

    try {
      await login(values);
      // Auth state is updated; if a prior URL exists navigate directly to it.
      const target = locationState?.from?.pathname
        ? `${locationState.from.pathname}${locationState.from.search ?? ''}${locationState.from.hash ?? ''}`
        : null;
      if (target && target !== '/login') {
        navigate(target, { replace: true });
      }
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.status === 401) {
          setSubmitError('Invalid email or password.');
          return;
        }
        if (error.status === 403) {
          setSubmitError('This account is inactive. Contact an administrator for access.');
          return;
        }
        if (error.status === 429) {
          setSubmitError(
            error.message || 'Too many login attempts. Please wait a moment and try again.',
          );
          return;
        }
        if (error.status === 0) {
          setSubmitError(
            'Unable to reach the inventory API server. Check your connection and try again.',
          );
          return;
        }
        setSubmitError(error.message || 'Unable to sign in right now. Please try again.');
        return;
      }
      setSubmitError('Unable to sign in right now. Please try again.');
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F5F2EC] px-4 py-8 text-[#1E2421] sm:py-12">
      <div className="w-full max-w-4xl">
        <div className="grid overflow-hidden rounded-2xl border border-[#E6E0D4] bg-white shadow-[0_14px_40px_-20px_rgba(30,36,33,0.18)] lg:grid-cols-[5fr_6fr]">
          <div className="flex flex-col justify-between bg-[#1F2D2B] px-6 py-7 text-[#F5F2EC] sm:px-8 sm:py-9 lg:px-10 lg:py-11">
            <div>
              <div className="flex items-center gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#C26D3A] text-base font-bold tracking-tight text-white">
                  SB
                </div>
                <div>
                  <h1 className="text-xl font-semibold tracking-tight text-white">SiteStock</h1>
                  <p className="text-xs text-[#C7CFCB]">
                    Construction Material Inventory Management
                  </p>
                </div>
              </div>

              <div className="mt-8 hidden lg:block">
                <p className="max-w-xs text-lg leading-relaxed font-medium text-[#F5F2EC]">
                  Quiet precision for materials, deliveries, and active job sites.
                </p>
                <p className="mt-3 max-w-xs text-sm leading-relaxed text-[#B6C0BC]">
                  Track central warehouse stock, site allocations, supplier receipts, and movements
                  from a single ledger.
                </p>
              </div>
            </div>

            <div className="mt-10 hidden border-t border-[#314441] pt-5 lg:block">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                <div>
                  <dt className="text-[#99A6A1]">Coverage</dt>
                  <dd className="mt-0.5 font-medium text-[#F5F2EC]">Warehouses &amp; sites</dd>
                </div>
                <div>
                  <dt className="text-[#99A6A1]">Traceability</dt>
                  <dd className="mt-0.5 font-medium text-[#F5F2EC]">Full audit ledger</dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="flex flex-col justify-center bg-white p-6 text-[#1E2421] sm:p-8 lg:p-10">
            <div className="mb-6 flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E6E0D4] bg-[#F5F2EC] text-[#1F2D2B]">
                <LockIcon className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-[#1E2421]">Sign in</h2>
                <p className="mt-0.5 text-xs text-[#66625B]">
                  Use your assigned SiteStock account to access inventory operations.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              {sessionExpiredNotice ? (
                <FeedbackBanner
                  tone="error"
                  message={sessionExpiredNotice}
                  onDismiss={clearSessionExpiredNotice}
                />
              ) : null}

              {status === 'error' && bootstrapError ? (
                <div className="space-y-3">
                  <FeedbackBanner tone="error" message={bootstrapError} />
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full border-[#E6E0D4] bg-white text-[#1E2421] hover:bg-[#F5F2EC]"
                    onClick={() => void retrySession()}
                  >
                    Retry Session Check
                  </Button>
                </div>
              ) : null}

              {submitError ? (
                <FeedbackBanner
                  tone="error"
                  message={submitError}
                  onDismiss={() => setSubmitError(null)}
                />
              ) : null}

              <form
                onSubmit={(event) => {
                  void handleSubmit(onSubmit)(event);
                }}
                noValidate
                className="space-y-4"
              >
                <div>
                  <label htmlFor="login-email" className={`${LABEL_CLASS} text-[#1E2421]`}>
                    Email address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@company.com"
                    className={`${INPUT_CLASS} border-[#E6E0D4] bg-white text-[#1E2421] placeholder:text-[#9A958C] focus:border-[#C26D3A] focus:ring-[#C26D3A]/20 disabled:bg-[#F5F2EC] disabled:text-[#66625B]`}
                    disabled={isSubmitting}
                    {...register('email')}
                  />
                  <FieldError message={errors.email?.message} />
                </div>

                <div>
                  <label htmlFor="login-password" className={`${LABEL_CLASS} text-[#1E2421]`}>
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      className={`${INPUT_CLASS} border-[#E6E0D4] bg-white pr-10 text-[#1E2421] placeholder:text-[#9A958C] focus:border-[#C26D3A] focus:ring-[#C26D3A]/20 disabled:bg-[#F5F2EC] disabled:text-[#66625B]`}
                      disabled={isSubmitting}
                      {...register('password')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-[#66625B] transition hover:text-[#1E2421]"
                      tabIndex={0}
                    >
                      {showPassword ? (
                        <EyeOffIcon className="h-4 w-4" />
                      ) : (
                        <EyeIcon className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  <FieldError message={errors.password?.message} />
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full border-[#C26D3A] bg-[#C26D3A] text-white hover:border-[#A85A2D] hover:bg-[#A85A2D]"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Signing in…' : 'Sign in'}
                </Button>
              </form>
            </div>
          </div>
        </div>

        <p className="mt-5 text-center text-xs text-[#66625B]">
          Sessions are managed securely via HttpOnly cookies in server memory.
        </p>
      </div>
    </div>
  );
}
