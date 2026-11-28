import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { useState } from 'react';
import { create } from 'zustand';
import { Button, Modal, cn } from './index';

// ───────────────────────────── Toasts ─────────────────────────────
type ToastTone = 'success' | 'error' | 'info';
interface Toast { id: number; tone: ToastTone; message: string }
const useToasts = create<{ toasts: Toast[]; push: (t: Omit<Toast, 'id'>) => void; dismiss: (id: number) => void }>((set, get) => ({
  toasts: [],
  push: (t) => {
    const id = Date.now() + Math.random();
    set({ toasts: [...get().toasts.slice(-3), { ...t, id }] });
    setTimeout(() => get().dismiss(id), t.tone === 'error' ? 6000 : 3500);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((x) => x.id !== id) }),
}));

export const toast = {
  success: (message: string) => useToasts.getState().push({ tone: 'success', message }),
  error: (message: string) => useToasts.getState().push({ tone: 'error', message }),
  info: (message: string) => useToasts.getState().push({ tone: 'info', message }),
};

export function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:items-end lg:pr-6">
      {toasts.map((t) => {
        const Icon = t.tone === 'success' ? CheckCircle2 : t.tone === 'error' ? XCircle : Info;
        return (
          <button
            key={t.id}
            onClick={() => dismiss(t.id)}
            className="pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-xl bg-ink px-4 py-3 text-left text-sm text-white shadow-[var(--shadow-pop)] animate-slide-up"
          >
            <Icon className={cn('mt-0.5 size-4 shrink-0', t.tone === 'success' ? 'text-emerald-400' : t.tone === 'error' ? 'text-rose-400' : 'text-violet-300')} />
            {t.message}
          </button>
        );
      })}
    </div>
  );
}

// ───────────────────────────── Confirmação ─────────────────────────────
interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  resolve: (v: boolean) => void;
}
const useConfirmStore = create<{ req: ConfirmRequest | null; set: (r: ConfirmRequest | null) => void }>((set) => ({ req: null, set: (req) => set({ req }) }));

/** Pergunta de confirmação baseada em Promise: `if (await confirm({...})) ...` */
export const confirm = (opts: Omit<ConfirmRequest, 'resolve'>) =>
  new Promise<boolean>((resolve) => useConfirmStore.getState().set({ ...opts, resolve }));

export function ConfirmHost() {
  const { req, set } = useConfirmStore();
  const [busy, setBusy] = useState(false);
  const close = (v: boolean) => {
    req?.resolve(v);
    set(null);
    setBusy(false);
  };
  return (
    <Modal
      open={!!req}
      onClose={() => close(false)}
      size="sm"
      title={
        <span className="flex items-center gap-2">
          {req?.danger && <AlertTriangle className="size-4 text-neg" />}
          {req?.title}
        </span>
      }
      footer={
        <>
          <Button variant="secondary" onClick={() => close(false)}>Cancelar</Button>
          <Button type="submit" variant={req?.danger ? 'danger' : 'primary'} loading={busy} onClick={() => { setBusy(true); close(true); }}>
            {req?.confirmLabel ?? 'Confirmar'}
          </Button>
        </>
      }
    >
      <p className="text-sm text-ink-2 whitespace-pre-line">{req?.message}</p>
    </Modal>
  );
}
