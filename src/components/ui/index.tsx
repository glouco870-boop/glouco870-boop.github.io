import { clsx } from 'clsx';
import { Loader2, X } from 'lucide-react';
import { forwardRef, useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';

export const cn = clsx;

// ───────────────────────────── Botão ─────────────────────────────
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-600 shadow-sm',
  secondary: 'bg-surface text-ink border border-line hover:bg-subtle',
  ghost: 'text-ink-2 hover:bg-subtle',
  danger: 'bg-neg text-white hover:opacity-90',
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean; icon?: ReactNode }>(
  ({ variant = 'primary', size = 'md', loading, icon, className, children, disabled, ...rest }, ref) => (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap',
        size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  ),
);

export const IconButton = ({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) => (
  <button aria-label={label} title={label} className={cn('inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-ink transition-colors', className)} {...rest}>
    {children}
  </button>
);

// ───────────────────────────── Card ─────────────────────────────
export const Card = ({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-card)]', className)} {...rest}>
    {children}
  </div>
);

export const CardHeader = ({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) => (
  <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
    <div className="min-w-0">
      <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
      {subtitle && <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>}
    </div>
    {action}
  </div>
);

// ───────────────────────────── Formulário ─────────────────────────────
export const Field = ({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) => (
  <label className={cn('block', className)}>
    <span className="mb-1.5 block text-[13px] font-medium text-ink-2">{label}</span>
    {children}
    {hint && !error && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    {error && <span className="mt-1 block text-xs text-neg">{error}</span>}
  </label>
);

const inputBase =
  'w-full h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-faint transition-colors focus:border-brand-600 focus:outline-none focus:ring-3 focus:ring-brand-soft disabled:bg-subtle';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...rest }, ref) => (
  <input ref={ref} className={cn(inputBase, className)} {...rest} />
));

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...rest }, ref) => (
  <select ref={ref} className={cn(inputBase, 'pr-8 appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 viewBox=%270 0 24 24%27 fill=%27none%27 stroke=%27%2378716c%27 stroke-width=%272%27%3E%3Cpath d=%27m6 9 6 6 6-6%27/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_10px_center] bg-no-repeat', className)} {...rest}>
    {children}
  </select>
));

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...rest }, ref) => (
  <textarea ref={ref} className={cn(inputBase, 'h-auto min-h-[72px] py-2 resize-y', className)} {...rest} />
));

/** Campo monetário: aceita digitação livre em formato brasileiro. */
export const MoneyInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...rest }, ref) => (
  <div className="relative">
    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">R$</span>
    <input ref={ref} inputMode="decimal" autoComplete="off" placeholder="0,00" className={cn(inputBase, 'pl-9 num', className)} {...rest} />
  </div>
));

/** Grupo de botões exclusivos (ex.: Paga / Pendente). */
export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <div role="radiogroup" className={cn('inline-flex rounded-lg bg-subtle p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn('h-8 flex-1 rounded-md px-3 text-[13px] font-medium transition-all', value === o.value ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex items-center gap-3 text-sm text-ink-2">
      <span className={cn('relative h-5 w-9 rounded-full transition-colors', checked ? 'bg-brand' : 'bg-line-strong')}>
        <span className={cn('absolute top-0.5 size-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </span>
      {label}
    </button>
  );
}

/** Lista de erros de um formulário. Ao aparecer, rola até ela — no celular ficaria escondida abaixo da tela. */
export function ErrorList({ errors }: { errors: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = errors.join('|');
  useEffect(() => {
    if (key) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [key]);
  if (!errors.length) return null;
  return (
    <div ref={ref} role="alert" className="animate-shake rounded-lg border border-neg/20 bg-neg-soft px-3 py-2 text-[13px] text-neg">
      {errors.length === 1 ? errors[0] : (
        <ul className="list-disc pl-4 space-y-0.5">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
      )}
    </div>
  );
}

// ───────────────────────────── Modal / folha ─────────────────────────────
export function Modal({ open, onClose, title, children, footer, size = 'md' }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    setTimeout(() => panel.current?.querySelector<HTMLElement>('input:not([type=hidden]),select,textarea,button[type=submit]')?.focus(), 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-ink/30 backdrop-blur-[2px] animate-fade-in" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          'relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-surface shadow-[var(--shadow-pop)] animate-slide-up sm:rounded-2xl sm:animate-scale-in',
          size === 'sm' ? 'sm:max-w-sm' : size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg',
        )}
      >
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4">
          <h2 id={titleId} className="text-base font-semibold">{title}</h2>
          <IconButton label="Fechar" onClick={onClose}><X className="size-4" /></IconButton>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ───────────────────────────── Diversos ─────────────────────────────
export const Badge = ({ tone = 'neutral', children, className }: { tone?: 'neutral' | 'pos' | 'neg' | 'warn' | 'brand'; children: ReactNode; className?: string }) => (
  <span
    className={cn(
      'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
      { neutral: 'bg-subtle text-ink-2', pos: 'bg-pos-soft text-pos', neg: 'bg-neg-soft text-neg', warn: 'bg-warn-soft text-warn', brand: 'bg-brand-soft text-brand' }[tone],
      className,
    )}
  >
    {children}
  </span>
);

export const Progress = ({ value, tone = 'brand', className }: { value: number; tone?: 'brand' | 'pos' | 'warn' | 'neg'; className?: string }) => (
  <div className={cn('h-2 w-full overflow-hidden rounded-full bg-subtle', className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
    <div
      className={cn('h-full rounded-full transition-[width] duration-500 ease-out', { brand: 'bg-brand-600', pos: 'bg-pos', warn: 'bg-warn', neg: 'bg-neg' }[tone])}
      style={{ width: `${Math.min(Math.max(value, 0), 100)}%` }}
    />
  </div>
);

export const EmptyState = ({ icon, title, description, action }: { icon: ReactNode; title: string; description?: string; action?: ReactNode }) => (
  <div className="flex flex-col items-center px-6 py-12 text-center">
    <div className="mb-3 flex size-11 items-center justify-center rounded-xl bg-subtle text-muted">{icon}</div>
    <p className="text-sm font-medium">{title}</p>
    {description && <p className="mt-1 max-w-sm text-[13px] text-muted">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const PageHeader = ({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) => (
  <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
    <div>
      <h1 className="text-[22px] font-semibold tracking-tight sm:text-2xl">{title}</h1>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
    </div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </div>
);

export const Spinner = ({ label = 'Carregando…' }: { label?: string }) => (
  <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted">
    <Loader2 className="size-4 animate-spin" /> {label}
  </div>
);
