import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { AlertIcon, CheckCircleIcon, CloseIcon, RefreshIcon } from './Icons.js';

export type BadgeTone = 'neutral' | 'blue' | 'emerald' | 'amber' | 'rose' | 'slate' | 'indigo';

export const INPUT_CLASS =
  'w-full rounded-xl border border-[#DDD6C8] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1E2421] shadow-[0_1px_2px_rgba(30,36,33,0.03)] transition placeholder:text-[#969086] focus:border-[#C26D3A] focus:ring-2 focus:ring-[#C26D3A]/15 focus:outline-none disabled:cursor-not-allowed disabled:bg-[#F5F2EC] disabled:text-[#7D786F]';

export const LABEL_CLASS = 'mb-1.5 block text-sm font-medium text-[#4B4740]';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

const BUTTON_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#C26D3A] text-white hover:bg-[#A85A2D] border-[#C26D3A] shadow-[0_1px_2px_rgba(30,36,33,0.08)]',
  secondary:
    'bg-[#FFFFFF] text-[#2B302D] hover:bg-[#F2EFE9] border-[#DCD5C7] shadow-[0_1px_2px_rgba(30,36,33,0.03)]',
  danger:
    'bg-[#B3402E] text-white hover:bg-[#963425] border-[#B3402E] shadow-[0_1px_2px_rgba(30,36,33,0.08)]',
  ghost: 'bg-transparent text-[#5C5850] hover:bg-[#EFECE4] hover:text-[#1E2421] border-transparent',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
}) {
  const sizeClass = size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm';
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${sizeClass} ${BUTTON_CLASSES[variant]} ${className}`}
      {...props}
    />
  );
}

export function FieldError({ message }: { message?: string | undefined }) {
  if (!message) return null;
  return (
    <p className="mt-1.5 text-xs font-medium text-[#A33927]" role="alert">
      {message}
    </p>
  );
}

export function FeedbackBanner({
  tone,
  message,
  onDismiss,
}: {
  tone: 'success' | 'error' | 'info';
  message: string;
  onDismiss?: () => void;
}) {
  const isSuccess = tone === 'success';
  const isInfo = tone === 'info';
  const containerClass = isSuccess
    ? 'border-[#C9E0D1] bg-[#E7F2EB] text-[#1F4F35]'
    : isInfo
      ? 'border-[#CBD8DF] bg-[#E8EEF2] text-[#284757]'
      : 'border-[#EBCAC3] bg-[#F9E6E2] text-[#842E20]';
  const dismissClass = isSuccess
    ? 'text-[#256341] hover:bg-[#D6E9DD]'
    : isInfo
      ? 'text-[#305568] hover:bg-[#D8E3EA]'
      : 'text-[#A33927] hover:bg-[#F2D5CF]';
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${containerClass}`}
    >
      <div className="flex items-start gap-2.5">
        {isSuccess ? (
          <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#256341]" />
        ) : (
          <AlertIcon
            className={`mt-0.5 h-4 w-4 shrink-0 ${isInfo ? 'text-[#305568]' : 'text-[#A33927]'}`}
          />
        )}
        <p>{message}</p>
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className={`rounded-lg p-0.5 transition ${dismissClass}`}
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  description?: string | undefined;
  onClose: () => void;
  children: ReactNode;
  maxWidthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className="fixed inset-0 bg-[#1E2421]/35" onClick={onClose} aria-hidden="true" />
      <div
        className={`relative z-10 w-full ${maxWidthClass} max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E6E0D4] bg-[#FFFFFF] shadow-[0_12px_36px_rgba(30,36,33,0.14)]`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#EFECE4] px-6 py-4">
          <div>
            <h3 id="modal-title" className="text-base font-semibold text-[#1E2421]">
              {title}
            </h3>
            {description ? <p className="mt-0.5 text-sm text-[#66625B]">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1 text-[#7D786F] transition hover:bg-[#EFECE4] hover:text-[#1E2421]"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  isPending = false,
  errorMessage,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  isPending?: boolean;
  errorMessage?: string | undefined;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={isPending ? () => undefined : onCancel}>
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-[#5F5B53]">{message}</p>
        {errorMessage ? <FeedbackBanner tone="error" message={errorMessage} /> : null}
        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onCancel} disabled={isPending}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm} disabled={isPending}>
            {isPending ? 'Deleting…' : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function PaginationBar({
  page,
  totalPages,
  total,
  itemLabel = 'entries',
  onPageChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
}) {
  const safeTotalPages = Math.max(1, totalPages);
  return (
    <div className="flex flex-col gap-3 border-t border-[#EFECE4] px-5 py-3 text-xs text-[#66625B] sm:flex-row sm:items-center sm:justify-between">
      <p>
        Showing page <span className="font-semibold tabular-nums text-[#1E2421]">{page}</span> of{' '}
        <span className="font-semibold tabular-nums text-[#1E2421]">{safeTotalPages}</span> (
        <span className="tabular-nums">{total}</span> total {itemLabel})
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="rounded-xl border border-[#DCD5C7] bg-[#FFFFFF] px-3 py-1.5 font-medium text-[#2B302D] transition hover:bg-[#F2EFE9] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Previous
        </button>
        <button
          type="button"
          disabled={page >= safeTotalPages}
          onClick={() => onPageChange(page + 1)}
          className="rounded-xl border border-[#DCD5C7] bg-[#FFFFFF] px-3 py-1.5 font-medium text-[#2B302D] transition hover:bg-[#F2EFE9] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Next
        </button>
      </div>
    </div>
  );
}

const BADGE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-[#EFECE4] text-[#4F4B44]',
  slate: 'bg-[#EFECE4] text-[#4F4B44]',
  blue: 'bg-[#E8EEF2] text-[#305568]',
  indigo: 'bg-[#EEECE8] text-[#494640]',
  emerald: 'bg-[#E7F2EB] text-[#256341]',
  amber: 'bg-[#FBF0DC] text-[#945614]',
  rose: 'bg-[#F9E6E2] text-[#A33927]',
};

export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${BADGE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}

export function Card({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={`rounded-2xl border border-[#E6E0D4] bg-[#FFFFFF] shadow-[0_1px_2px_rgba(30,36,33,0.04)] ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-[#1E2421]">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-sm text-[#66625B]">{subtitle}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'default',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: 'default' | 'amber' | 'emerald';
}) {
  const iconTileClass =
    tone === 'amber'
      ? 'bg-[#FBF0DC] text-[#945614]'
      : tone === 'emerald'
        ? 'bg-[#E7F2EB] text-[#256341]'
        : 'bg-[#EFECE4] text-[#5F5B53]';

  return (
    <div className="rounded-2xl border border-[#E6E0D4] bg-[#FFFFFF] p-5 shadow-[0_1px_2px_rgba(30,36,33,0.04)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[#5F5B53]">{label}</p>
          <div className="mt-2 text-3xl font-semibold tracking-tight tabular-nums text-[#1E2421]">
            {value}
          </div>
        </div>
        {icon ? (
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconTileClass}`}
          >
            {icon}
          </span>
        ) : null}
      </div>
      {hint ? <div className="mt-2 text-xs text-[#7D786F]">{hint}</div> : null}
    </div>
  );
}

export function LoadingBlock({ label = 'Loading data…' }: { label?: string }) {
  return (
    <Card className="p-6">
      <div className="flex items-center gap-3 text-sm text-[#66625B]" role="status">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#E6E0D4] border-t-[#C26D3A]" />
        <span>{label}</span>
      </div>
    </Card>
  );
}

export function ErrorBanner({
  title = 'Failed to load data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className="flex flex-col gap-3 rounded-2xl border border-[#EBCAC3] bg-[#F9E6E2] p-4 text-sm text-[#842E20] sm:flex-row sm:items-center sm:justify-between"
      role="alert"
    >
      <div className="flex items-start gap-2.5">
        <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#A33927]" />
        <div>
          <p className="font-medium">{title}</p>
          <p className="mt-0.5 text-[#963425]">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-[#DFB5AC] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#A33927] transition hover:bg-[#F5E8E5] sm:self-auto"
        >
          <RefreshIcon className="h-3.5 w-3.5" />
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#DDD6C8] bg-[#F5F2EC]/60 px-6 py-8 text-center">
      <p className="text-sm font-medium text-[#4B4740]">{title}</p>
      {description ? <p className="mt-1 text-xs text-[#7D786F]">{description}</p> : null}
    </div>
  );
}

export function DemoModeBanner({ notice }: { notice: string }) {
  return (
    <div className="mb-5 inline-flex max-w-full items-center gap-2 rounded-full border border-[#E2DBCE] bg-[#EFECE4] px-3.5 py-1.5 text-xs text-[#5A564E]">
      <AlertIcon className="h-3.5 w-3.5 shrink-0 text-[#7D786F]" />
      <p className="truncate">
        <span className="font-medium text-[#4B4740]">Demo storage:</span> {notice}
      </p>
    </div>
  );
}
