import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { OriginTag, Severity } from '../../types/repo';

/* ── Card ────────────────────────────────────────────── */
export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-lg border border-line bg-card p-5 shadow-card transition-colors duration-150 ${className}`}
    >
      {children}
    </div>
  );
}

/* ── SectionHeader ───────────────────────────────────── */
export function SectionHeader({
  icon,
  title,
  subtitle,
  badge,
  actions,
}: {
  icon?: React.ReactNode;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between pb-4 mb-5 border-b border-line">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          {icon && (
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-line bg-subtle text-accent shrink-0">
              {icon}
            </span>
          )}
          <h1 className="font-display text-xl font-semibold tracking-tight text-fg truncate">
            {title}
          </h1>
          {badge}
        </div>
        {subtitle && (
          <p className="mt-1 text-sm text-fg-muted leading-relaxed">{subtitle}</p>
        )}
      </div>
      {actions && (
        <div className="flex items-center gap-2 flex-wrap shrink-0">{actions}</div>
      )}
    </div>
  );
}

/* ── Badge ───────────────────────────────────────────── */
export function Badge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'accent' | 'secondary' | 'success' | 'warning' | 'danger';
  className?: string;
}) {
  const tones = {
    neutral: 'border-line bg-subtle text-fg-muted',
    accent: 'border-accent/25 bg-accent-soft text-accent',
    secondary: 'border-secondary/25 bg-secondary-soft text-secondary',
    success: 'border-success/25 bg-success/10 text-success',
    warning: 'border-warning/30 bg-warning/10 text-warning',
    danger: 'border-danger/30 bg-danger/10 text-danger',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function OriginBadge({ origin }: { origin: OriginTag }) {
  if (origin === 'verified') {
    return (
      <Badge tone="success">
        <ShieldCheck className="h-3 w-3" />
        Verified
      </Badge>
    );
  }
  return (
    <Badge tone="secondary">
      <Sparkles className="h-3 w-3" />
      AI Suggestion
    </Badge>
  );
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const map: Record<Severity, 'danger' | 'warning' | 'accent' | 'neutral'> = {
    critical: 'danger',
    high: 'danger',
    medium: 'warning',
    low: 'accent',
    info: 'neutral',
  };
  return (
    <Badge tone={map[severity]} className="uppercase tracking-wider text-[10px] font-semibold">
      {severity}
    </Badge>
  );
}

/* ── Button ──────────────────────────────────────────── */
export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium rounded-md transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-1 focus-visible:ring-offset-app whitespace-nowrap';
  const variants = {
    primary: 'bg-accent text-white hover:bg-accent-hover border border-transparent',
    secondary: 'bg-card text-fg border border-line hover:bg-subtle hover:border-line-strong',
    ghost: 'bg-transparent text-fg-muted border border-transparent hover:text-fg hover:bg-subtle',
    danger: 'bg-danger/10 text-danger border border-danger/25 hover:bg-danger/15',
  };
  const sizes = {
    sm: 'h-8 px-2.5 text-xs',
    md: 'h-9 px-3.5 text-sm',
    lg: 'h-10 px-4 text-sm',
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
}

/* ── Input ───────────────────────────────────────────── */
export function Input({
  icon,
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { icon?: React.ReactNode }) {
  return (
    <div className="relative w-full">
      {icon && (
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle">
          {icon}
        </span>
      )}
      <input
        className={`h-9 w-full rounded-md border border-line bg-card ${
          icon ? 'pl-9' : 'pl-3'
        } pr-3 text-sm text-fg placeholder:text-fg-subtle transition-colors duration-150 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-50 ${className}`}
        {...props}
      />
    </div>
  );
}

/* ── Tabs ────────────────────────────────────────────── */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  className = '',
}: {
  items: Array<{ id: T; label: string; count?: number }>;
  value: T;
  onChange: (next: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={`inline-flex items-center gap-0.5 rounded-md border border-line bg-subtle p-0.5 flex-wrap ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-xs font-medium capitalize transition-all duration-150 ${
              active
                ? 'bg-card text-fg shadow-card'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            {item.label}
            {typeof item.count === 'number' && (
              <span className="text-[10px] font-mono text-fg-subtle">{item.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ── Dropdown ────────────────────────────────────────── */
export function Dropdown({
  trigger,
  children,
  align = 'right',
}: {
  trigger: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative inline-block">
      <div onClick={() => setOpen((v) => !v)}>{trigger}</div>
      {open && (
        <div
          className={`absolute top-full mt-1.5 z-40 min-w-[168px] rounded-lg border border-line bg-card p-1 shadow-popover ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/* ── Modal ───────────────────────────────────────────── */
export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative z-10 w-full max-w-lg rounded-lg border border-line bg-card p-5 shadow-popover"
      >
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-line">
          <h3 className="font-display text-base font-semibold text-fg">{title}</h3>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-fg-muted hover:bg-subtle hover:text-fg"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ── Tooltip ─────────────────────────────────────────── */
export function Tooltip({
  label,
  children,
  show = true,
}: {
  label: string;
  children: React.ReactNode;
  show?: boolean;
}) {
  if (!show) return <>{children}</>;
  return (
    <div className="relative group flex items-center">
      {children}
      <div
        role="tooltip"
        className="pointer-events-none fixed lg:absolute left-full ml-2.5 z-50 hidden group-hover:block rounded-md border border-line bg-card px-2 py-1 text-xs font-medium text-fg shadow-popover whitespace-nowrap"
      >
        {label}
      </div>
    </div>
  );
}

/* ── Table wrapper ───────────────────────────────────── */
export function TableContainer({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`overflow-x-auto rounded-lg border border-line bg-card ${className}`}>
      {children}
    </div>
  );
}

/* ── Skeleton loaders ────────────────────────────────── */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton rounded-md ${className}`} />;
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading analysis">
      <div className="flex items-center justify-between pb-4 border-b border-line">
        <div className="space-y-2">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-8 w-24" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i} className="space-y-2.5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-3 w-32" />
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card className="xl:col-span-2 h-72 flex flex-col justify-between">
          <Skeleton className="h-4 w-44" />
          <div className="space-y-3">
            {[85, 62, 48, 30, 18].map((w, i) => (
              <div key={i} className="skeleton h-6 rounded-md" style={{ width: `${w}%` }} />
            ))}
          </div>
        </Card>
        <Card className="h-72 space-y-3">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-5/6" />
          <Skeleton className="h-3.5 w-2/3" />
          <Skeleton className="h-3.5 w-4/5" />
        </Card>
      </div>
    </div>
  );
}

/* ── EmptyState ──────────────────────────────────────── */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <Card className="p-10 flex flex-col items-center justify-center text-center max-w-lg mx-auto my-8">
      <div className="h-11 w-11 rounded-lg border border-line bg-subtle flex items-center justify-center text-fg-muted mb-4">
        {icon}
      </div>
      <h3 className="font-display text-base font-semibold text-fg">{title}</h3>
      <p className="mt-1.5 text-sm text-fg-muted leading-relaxed">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </Card>
  );
}

/* ── ErrorBanner ─────────────────────────────────────── */
export function ErrorBanner({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-sm text-danger"
    >
      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
      <div className="flex-1 leading-relaxed">{message}</div>
      {onDismiss && (
        <button
          onClick={onDismiss}
          className="text-xs font-medium hover:underline shrink-0"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

/* ── LoadingPanel ────────────────────────────────────── */
export function LoadingPanel({
  title,
  subtitle,
  progress,
}: {
  title: string;
  subtitle?: string;
  progress?: number;
}) {
  return (
    <Card className="p-8 flex flex-col items-center justify-center text-center max-w-md mx-auto my-8">
      <Loader2 className="h-6 w-6 text-accent animate-spin mb-3" />
      <h3 className="font-display text-sm font-semibold text-fg">{title}</h3>
      {subtitle && <p className="mt-1 text-xs text-fg-muted leading-relaxed">{subtitle}</p>}
      {typeof progress === 'number' && (
        <div className="mt-4 w-full max-w-xs h-1.5 rounded-full bg-subtle overflow-hidden">
          <div
            className="h-full bg-accent transition-all duration-300"
            style={{ width: `${Math.min(100, Math.max(5, progress))}%` }}
          />
        </div>
      )}
    </Card>
  );
}

/* ── AINotConfiguredNotice ───────────────────────────── */
export function AINotConfiguredNotice({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`rounded-lg border border-secondary/25 bg-secondary-soft text-fg ${
        compact ? 'px-3.5 py-2.5 text-xs' : 'px-4 py-3 text-sm'
      } flex items-start gap-2.5`}
    >
      <Sparkles className="h-4 w-4 text-secondary shrink-0 mt-0.5" />
      <div className="leading-relaxed text-fg-muted">
        <span className="font-medium text-fg">AI provider not configured on server.</span>{' '}
        All deterministic static modules run with verified GitHub data. To enable AI insights, explainer narratives, chat, triage, and AI docs, add{' '}
        <code className="font-mono text-[11px] bg-card px-1.5 py-0.5 rounded border border-line text-fg">
          GROQ_API_KEY
        </code>
        ,{' '}
        <code className="font-mono text-[11px] bg-card px-1.5 py-0.5 rounded border border-line text-fg">
          GEMINI_API_KEY
        </code>
        , or{' '}
        <code className="font-mono text-[11px] bg-card px-1.5 py-0.5 rounded border border-line text-fg">
          OPENAI_API_KEY
        </code>{' '}
        to <code className="font-mono text-[11px]">.env</code>.
      </div>
    </div>
  );
}

/* ── Toast ───────────────────────────────────────────── */
export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-lg border border-line bg-card px-3.5 py-2.5 text-sm font-medium text-fg shadow-popover"
    >
      <CheckCircle2 className="h-4 w-4 text-success shrink-0" />
      {message}
    </div>
  );
}
