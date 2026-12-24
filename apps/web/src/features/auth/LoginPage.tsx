import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginRequestSchema, type LoginRequest, type UserRole } from '@inventory/shared';
import {
  AlertIcon,
  BarcodeIcon,
  CheckCircleIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  PrinterIcon,
  ReceiptIcon,
} from '../../components/Icons.js';
import {
  Button,
  FeedbackBanner,
  FieldError,
  INPUT_CLASS,
  LABEL_CLASS,
  LoadingBlock,
} from '../../components/ui.js';
import { ApiClientError } from '../../lib/api-client.js';
import { resolveDefaultRouteForPermissions, useAuth } from './AuthProvider.js';

interface LocationState {
  from?: { pathname: string; search?: string; hash?: string };
}

const DEMO_ACCOUNTS = [
  { label: 'Admin', email: 'admin@sitestock.demo', role: 'Full access + Billing' },
  { label: 'Inventory', email: 'inventory@sitestock.demo', role: 'Stock & Billing' },
  { label: 'Warehouse', email: 'warehouse@sitestock.demo', role: 'GRN & POS' },
  { label: 'Supervisor', email: 'supervisor@sitestock.demo', role: 'Site operations' },
  { label: 'Viewer', email: 'viewer@sitestock.demo', role: 'Read-only' },
] as const;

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
    setValue,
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
    <div className="min-h-screen bg-[#F5F2EC] text-[#1E2421]">
      {/* Clean top bar */}
      <header className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1F2D2B] text-sm font-bold tracking-tight text-[#F7F4EE] ring-2 ring-[#C26D3A]/40">
            SS
          </div>
          <div>
            <p className="text-base font-bold tracking-tight text-[#1E2421]">SiteStock</p>
            <p className="text-[11px] font-medium text-[#66625B]">Inventory &amp; POS Billing</p>
          </div>
        </div>
        <div className="hidden items-center gap-5 text-xs font-medium text-[#5F5B53] sm:flex">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircleIcon className="h-3.5 w-3.5 text-[#256341]" />
            Real-time Stock Ledger
          </span>
          <span className="inline-flex items-center gap-1.5">
            <AlertIcon className="h-3.5 w-3.5 text-[#C26D3A]" />
            ≤10% Critical Alerts
          </span>
          <span className="inline-flex items-center gap-1.5">
            <PrinterIcon className="h-3.5 w-3.5 text-[#305568]" />
            Universal Machine Hub
          </span>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl items-center gap-8 px-6 pb-12 pt-2 lg:grid-cols-12 lg:gap-12 lg:pt-8">
        {/* Left Hero Showcase */}
        <section className="space-y-7 lg:col-span-7">
          <div className="relative overflow-hidden rounded-3xl bg-[#1B2826] p-8 text-[#F5F2EC] shadow-[0_24px_60px_-24px_rgba(27,40,38,0.45)] sm:p-10">
            <div
              className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-25 blur-3xl"
              style={{ background: 'radial-gradient(circle, #D98245 0%, transparent 70%)' }}
            />
            <div
              className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full opacity-20 blur-3xl"
              style={{ background: 'radial-gradient(circle, #3F7A6D 0%, transparent 70%)' }}
            />

            <div className="relative">
              <p className="text-xs font-semibold tracking-widest text-[#F2C39A] uppercase">
                Construction ERP · Live POS Billing
              </p>
              <h1 className="mt-3 text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl lg:text-[2.6rem]">
                Every bag, bar, and bill tracked in one fast ledger.
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#C7CFCB] sm:text-base">
                Run warehouses, active sites, GST invoicing, and{' '}
                <span className="font-semibold text-white">any billing machine</span> your counter
                already owns — with automatic stock deduction and instant alerts when stock hits
                10%.
              </p>

              {/* 3 Live Feature Pillars */}
              <div className="mt-7 grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl bg-[#243633] p-4 ring-1 ring-white/10">
                  <ReceiptIcon className="h-5 w-5 text-[#F2C39A]" />
                  <p className="mt-2.5 text-sm font-semibold text-white">Auto Stock Sync</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#B6C0BC]">
                    Every issued bill deducts real warehouse/site inventory and restores on void.
                  </p>
                </div>
                <div className="rounded-2xl bg-[#243633] p-4 ring-1 ring-white/10">
                  <AlertIcon className="h-5 w-5 text-[#F2A68C]" />
                  <p className="mt-2.5 text-sm font-semibold text-white">≤10% Alerts</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#B6C0BC]">
                    Instant critical banner, chime &amp; header bell the moment stock drops to 10%.
                  </p>
                </div>
                <div className="rounded-2xl bg-[#243633] p-4 ring-1 ring-white/10">
                  <BarcodeIcon className="h-5 w-5 text-[#9AD1B8]" />
                  <p className="mt-2.5 text-sm font-semibold text-white">Any Machine</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#B6C0BC]">
                    ESC/POS, USB-Serial, Bluetooth 58/80mm, Zebra ZPL, Barcode &amp; A4 GST.
                  </p>
                </div>
              </div>

              {/* Compact Metrics Strip */}
              <div className="mt-7 flex flex-wrap gap-x-8 gap-y-3 border-t border-white/10 pt-5 text-xs">
                <div>
                  <p className="text-lg font-bold text-white">12</p>
                  <p className="text-[#A8B6B2]">Machine presets</p>
                </div>
                <div>
                  <p className="text-lg font-bold text-white">9 Units</p>
                  <p className="text-[#A8B6B2]">Zero float drift (BigInt)</p>
                </div>
                <div>
                  <p className="text-lg font-bold text-white">GST Ready</p>
                  <p className="text-[#A8B6B2]">CGST / SGST / IGST</p>
                </div>
                <div>
                  <p className="text-lg font-bold text-white">5 Roles</p>
                  <p className="text-[#A8B6B2]">RBAC secured sessions</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right Sign In Card */}
        <section className="lg:col-span-5">
          <div className="rounded-3xl border border-[#E6E0D4] bg-white p-7 shadow-[0_20px_50px_-24px_rgba(30,36,33,0.18)] sm:p-9">
            <div className="mb-6 flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E6E0D4] bg-[#F5F2EC] text-[#1F2D2B]">
                <LockIcon className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-[#1E2421]">Sign in</h2>
                <p className="mt-0.5 text-xs text-[#66625B]">
                  Access your SiteStock inventory &amp; billing workspace.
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
                    className="w-full"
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
                    className={INPUT_CLASS}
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
                      className={`${INPUT_CLASS} pr-10`}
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
                  className="w-full py-2.5"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Signing in…' : 'Sign in'}
                </Button>
              </form>

              {/* Quick Demo Account Selector */}
              <div className="border-t border-[#EFECE4] pt-4">
                <p className="mb-2 text-[11px] font-medium text-[#7D786F]">
                  Quick fill demo role (email only — enter password from README):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DEMO_ACCOUNTS.map((acct) => (
                    <button
                      key={acct.email}
                      type="button"
                      title={acct.role}
                      onClick={() => {
                        setValue('email', acct.email, { shouldValidate: true });
                        const pwdInput = document.getElementById('login-password');
                        pwdInput?.focus();
                      }}
                      className="rounded-lg border border-[#E6E0D4] bg-[#FBF9F5] px-2.5 py-1 text-[11px] font-medium text-[#34423F] transition hover:border-[#C26D3A] hover:bg-[#FDF6F1] hover:text-[#A85A2D]"
                    >
                      {acct.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <p className="mt-4 text-center text-xs text-[#66625B]">
            HttpOnly cookie sessions · Demo in-memory store resets on restart.
          </p>
        </section>
      </main>
    </div>
  );
}
