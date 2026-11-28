import { Check, Copy, Layers, MoreHorizontal, Pencil, Repeat, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFinance } from '@/store/finance';
import { formatDate, formatDateShort, todayISO } from '@/domain/dates';
import { RECURRENCE_LABEL, type Transaction } from '@/domain/types';
import { Badge, cn } from '@/components/ui';
import { CategoryIcon, Money } from '@/components/ui/finance';
import { confirm, toast } from '@/components/ui/feedback';
import { openEntry } from '@/components/forms/EntryModal';

/** Sinal do lançamento sob a ótica da família (ou de uma conta específica). */
export function signedAmount(t: Transaction, accountId?: string): number {
  if (accountId) {
    if (t.kind === 'transfer') return t.to_account_id === accountId ? t.amount_cents : -t.amount_cents;
    if (t.kind === 'income' || t.kind === 'reserve_withdrawal') return t.amount_cents;
    return -t.amount_cents;
  }
  if (t.kind === 'income') return t.amount_cents;
  if (t.kind === 'expense') return -t.amount_cents;
  if (t.kind === 'reserve_deposit') return t.amount_cents; // positivo para a Caixinha
  if (t.kind === 'reserve_withdrawal') return -t.amount_cents;
  return t.amount_cents;
}

export async function deleteWithConfirm(t: Transaction) {
  const { transactions, deleteTransactions } = useFinance.getState();
  let ids = [t.id];
  if (t.installment_group) {
    const siblings = transactions.filter((x) => x.installment_group === t.installment_group);
    const all = await confirm({
      title: 'Excluir parcelamento',
      message: `Esta é a parcela ${t.installment_number}/${t.installment_total}. Deseja excluir todas as ${siblings.length} parcelas? (Cancelar exclui apenas esta parcela.)`,
      confirmLabel: 'Excluir todas',
      danger: true,
    });
    if (all) ids = siblings.map((x) => x.id);
    else if (!(await confirm({ title: 'Excluir parcela', message: 'Excluir apenas esta parcela?', confirmLabel: 'Excluir parcela', danger: true }))) return;
  } else {
    const isTemplate = t.recurrence !== 'none';
    const ok = await confirm({
      title: 'Excluir lançamento',
      message: isTemplate
        ? `“${t.description}” é recorrente. Excluir remove o modelo e as próximas ocorrências previstas. As ocorrências já lançadas serão mantidas.`
        : `Excluir “${t.description}”? Esta ação não pode ser desfeita.`,
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
  }
  const res = await deleteTransactions(ids);
  if (res.ok) toast.success(ids.length > 1 ? `${ids.length} lançamentos excluídos.` : 'Lançamento excluído.');
  else toast.error(res.errors[0]);
}

function RowMenu({ t }: { t: Transaction }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const setStatus = useFinance((s) => s.setTransactionStatus);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);

  const toggleStatus = async () => {
    setOpen(false);
    const res = await setStatus(t.id, t.status === 'paid' ? 'pending' : 'paid');
    if (!res.ok) toast.error(res.errors[0]);
    else toast.success(t.status === 'paid' ? 'Marcado como pendente.' : t.kind === 'income' ? 'Marcada como recebida.' : 'Marcada como paga.');
  };

  return (
    <div ref={ref} className="relative">
      <button aria-label="Ações" onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }} className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-ink">
        <MoreHorizontal className="size-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-9 z-20 w-52 rounded-xl bg-surface p-1 shadow-[var(--shadow-pop)] animate-scale-in" onClick={(e) => e.stopPropagation()}>
          {(t.kind === 'expense' || t.kind === 'income') && (
            <MenuItem icon={t.status === 'paid' ? Undo2 : Check} onClick={toggleStatus}>
              {t.status === 'paid' ? 'Marcar como pendente' : t.kind === 'income' ? 'Marcar como recebida' : 'Marcar como paga'}
            </MenuItem>
          )}
          <MenuItem icon={Pencil} onClick={() => { setOpen(false); openEntry({ kind: t.kind, editing: t }); }}>Editar</MenuItem>
          {!t.installment_group && (
            <MenuItem
              icon={Copy}
              onClick={() => {
                setOpen(false);
                const { id: _id, created_at: _c, updated_at: _u, created_by: _b, household_id: _h, ...rest } = t;
                openEntry({ kind: t.kind, defaults: { ...rest, date: todayISO(), recurrence: 'none', recurrence_parent_id: null, occurrence_date: null, is_demo: false } });
              }}
            >
              Duplicar
            </MenuItem>
          )}
          <MenuItem icon={Trash2} danger onClick={() => { setOpen(false); deleteWithConfirm(t); }}>Excluir</MenuItem>
        </div>
      )}
    </div>
  );
}

const MenuItem = ({ icon: Icon, children, onClick, danger }: { icon: typeof Check; children: React.ReactNode; onClick: () => void; danger?: boolean }) => (
  <button onClick={onClick} className={cn('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-subtle', danger ? 'text-neg' : 'text-ink-2')}>
    <Icon className="size-4" /> {children}
  </button>
);

export function TransactionRow({ t, accountId, perspective = 'family' }: { t: Transaction; accountId?: string; perspective?: 'family' | 'reserve' }) {
  const categories = useFinance((s) => s.categories);
  const accounts = useFinance((s) => s.accounts);
  const cat = categories.find((c) => c.id === t.category_id);
  const acc = accounts.find((a) => a.id === t.account_id);
  const to = accounts.find((a) => a.id === t.to_account_id);
  const today = todayISO();
  const overdue = t.kind === 'expense' && t.status === 'pending' && t.date < today;
  const amount = signedAmount(t, accountId);
  const tone = t.kind === 'transfer' && !accountId ? 'none' : perspective === 'reserve' || accountId ? 'auto' : t.kind === 'income' ? 'pos' : t.kind === 'expense' ? 'none' : 'none';

  const subtitle = [
    t.kind === 'transfer' ? `${acc?.name ?? '?'} → ${to?.name ?? '?'}` : t.kind === 'reserve_deposit' ? `de ${acc?.name ?? '?'}` : t.kind === 'reserve_withdrawal' ? `para ${acc?.name ?? '?'}` : cat?.name ?? 'Sem categoria',
    t.kind !== 'transfer' && !t.kind.startsWith('reserve') ? acc?.name ?? 'Conta a definir' : null,
    t.payment_method,
  ].filter(Boolean);

  return (
    <div
      className="group flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-canvas sm:px-5"
      onClick={() => openEntry({ kind: t.kind, editing: t })}
    >
      <CategoryIcon category={cat} kind={t.kind} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="truncate text-sm font-medium">{t.description}</p>
          {t.recurrence !== 'none' && <Repeat className="size-3 shrink-0 text-muted" aria-label={RECURRENCE_LABEL[t.recurrence]} />}
          {t.installment_group && <Layers className="size-3 shrink-0 text-muted" aria-label="Parcelado" />}
        </div>
        <p className="truncate text-xs text-muted">{subtitle.join(' · ')}</p>
      </div>
      <div className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
        {t.status === 'pending' ? <Badge tone={overdue ? 'neg' : 'warn'}>{overdue ? 'Atrasada' : t.kind === 'income' ? 'A receber' : 'Pendente'}</Badge> : null}
        {t.is_demo && <Badge>Exemplo</Badge>}
      </div>
      <div className="w-24 shrink-0 text-right sm:w-32">
        <Money cents={amount} signed={tone === 'auto'} tone={tone === 'pos' ? 'pos' : tone === 'auto' ? 'auto' : 'none'} className={cn('text-sm font-medium', t.status === 'pending' && 'opacity-60')} />
        <p className="text-[11px] text-muted">{formatDateShort(t.date)}</p>
      </div>
      <RowMenu t={t} />
    </div>
  );
}

/** Lista agrupada por dia. */
export function TransactionList({ items, accountId, perspective, emptyState, limit }: { items: Transaction[]; accountId?: string; perspective?: 'family' | 'reserve'; emptyState?: React.ReactNode; limit?: number }) {
  const [shown, setShown] = useState(limit ?? 60);
  const sorted = useMemo(() => [...items].sort((a, b) => (a.date === b.date ? b.created_at.localeCompare(a.created_at) : a.date < b.date ? 1 : -1)), [items]);
  const groups = useMemo(() => {
    const g: { date: string; items: Transaction[] }[] = [];
    for (const t of sorted.slice(0, shown)) {
      const last = g[g.length - 1];
      if (last && last.date === t.date) last.items.push(t);
      else g.push({ date: t.date, items: [t] });
    }
    return g;
  }, [sorted, shown]);

  if (!items.length) return <>{emptyState}</>;
  return (
    <div>
      {groups.map((g) => (
        <div key={g.date}>
          <div className="sticky top-14 z-[1] bg-surface/95 px-4 py-1.5 text-[11px] font-medium uppercase tracking-wide text-muted backdrop-blur sm:px-5 lg:top-0">{formatDate(g.date)}</div>
          <div className="divide-y divide-line/70">{g.items.map((t) => <TransactionRow key={t.id} t={t} accountId={accountId} perspective={perspective} />)}</div>
        </div>
      ))}
      {sorted.length > shown && (
        <button onClick={() => setShown((s) => s + 100)} className="w-full border-t border-line py-3 text-[13px] font-medium text-brand hover:bg-canvas">
          Mostrar mais ({sorted.length - shown} restantes)
        </button>
      )}
    </div>
  );
}
