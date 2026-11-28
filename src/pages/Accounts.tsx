import { ArrowLeftRight, Archive, Pencil, PiggyBank, Plus, Trash2, Wallet } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useFinance } from '@/store/finance';
import { useBalances } from '@/hooks/useFinanceView';
import { formatMoney } from '@/domain/money';
import { ACCOUNT_TYPE_LABEL, type Account } from '@/domain/types';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, cn } from '@/components/ui';
import { Money } from '@/components/ui/finance';
import { confirm, toast } from '@/components/ui/feedback';
import { TransactionList } from '@/components/TransactionList';
import { AccountModal } from '@/components/forms/AccountModal';
import { openEntry } from '@/components/forms/EntryModal';

export default function Accounts() {
  const { accounts, transactions, deleteAccount } = useFinance();
  const { byAccount, available, reserve } = useBalances();
  const [params, setParams] = useSearchParams();
  const [modal, setModal] = useState<{ editing: Account | null } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  useEffect(() => {
    if (params.get('nova')) {
      setModal({ editing: null });
      setParams({}, { replace: true });
    }
  }, [params, setParams]);

  const visible = accounts.filter((a) => showArchived || !a.archived);
  const current = accounts.find((a) => a.id === selected) ?? visible[0] ?? null;
  const movements = useMemo(() => (current ? transactions.filter((t) => t.account_id === current.id || t.to_account_id === current.id) : []), [transactions, current]);
  const transfers = useMemo(() => transactions.filter((t) => t.kind === 'transfer'), [transactions]);

  async function remove(a: Account) {
    const used = transactions.some((t) => t.account_id === a.id || t.to_account_id === a.id);
    if (used) {
      toast.error('Esta conta possui movimentações. Edite e marque “Arquivar” para ocultá-la mantendo o histórico.');
      return;
    }
    if (!(await confirm({ title: 'Excluir conta', message: `Excluir a conta “${a.name}”?`, confirmLabel: 'Excluir', danger: true }))) return;
    const r = await deleteAccount(a.id);
    r.ok ? toast.success('Conta excluída.') : toast.error(r.errors[0]);
    setSelected(null);
  }

  return (
    <>
      <PageHeader
        title="Contas"
        description="Saldos calculados a partir do saldo inicial e de todas as movimentações pagas."
        actions={
          <>
            <Button variant="secondary" icon={<ArrowLeftRight className="size-4" />} onClick={() => openEntry({ kind: 'transfer' })} disabled={accounts.length < 2}>Transferir</Button>
            <Button icon={<Plus className="size-4" />} onClick={() => setModal({ editing: null })}>Nova conta</Button>
          </>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        <Card className="p-5">
          <p className="flex items-center gap-2 text-[13px] text-muted"><Wallet className="size-4" /> Disponível nas contas</p>
          <Money cents={available} tone={available < 0 ? 'neg' : 'none'} className="mt-1 block text-2xl font-semibold" />
        </Card>
        <Link to="/caixinha">
          <Card className="p-5 transition-shadow hover:shadow-[var(--shadow-pop)]">
            <p className="flex items-center gap-2 text-[13px] text-muted"><PiggyBank className="size-4" /> Na Caixinha (separado)</p>
            <p className="num mt-1 text-2xl font-semibold text-brand">{formatMoney(reserve.balance)}</p>
          </Card>
        </Link>
      </div>

      {accounts.length === 0 ? (
        <Card>
          <EmptyState icon={<Wallet className="size-5" />} title="Nenhuma conta cadastrada" description="Cadastre as contas da família com o saldo atual de cada uma." action={<Button onClick={() => setModal({ editing: null })}>Cadastrar conta</Button>} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]">
          <div className="space-y-2">
            {visible.map((a) => {
              const bal = byAccount.get(a.id) ?? 0;
              return (
                <button
                  key={a.id}
                  onClick={() => setSelected(a.id)}
                  className={cn('flex w-full items-center gap-3 rounded-xl bg-surface p-4 text-left shadow-[var(--shadow-card)] transition-all', current?.id === a.id && 'ring-2 ring-brand-600')}
                >
                  <span className="flex size-10 items-center justify-center rounded-xl text-sm font-semibold text-white" style={{ background: a.color }}>{a.name.charAt(0).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                      {a.name} {a.archived && <Badge>Arquivada</Badge>} {a.is_demo && <Badge>Exemplo</Badge>}
                    </p>
                    <p className="truncate text-xs text-muted">{ACCOUNT_TYPE_LABEL[a.type]}{a.institution ? ` · ${a.institution}` : ''}</p>
                  </div>
                  <Money cents={bal} tone={bal < 0 ? 'neg' : 'none'} className="text-sm font-semibold" />
                </button>
              );
            })}
            {accounts.some((a) => a.archived) && (
              <button onClick={() => setShowArchived((v) => !v)} className="flex items-center gap-1.5 px-2 py-1 text-xs text-muted hover:text-ink">
                <Archive className="size-3.5" /> {showArchived ? 'Ocultar arquivadas' : 'Mostrar arquivadas'}
              </button>
            )}
          </div>

          {current && (
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
                <div>
                  <p className="text-[13px] text-muted">{current.name}</p>
                  <Money cents={byAccount.get(current.id) ?? 0} className="text-2xl font-semibold" tone={(byAccount.get(current.id) ?? 0) < 0 ? 'neg' : 'none'} />
                  <p className="mt-0.5 text-xs text-muted">Saldo inicial {formatMoney(current.initial_balance_cents)} · {movements.length} movimentação(ões)</p>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setModal({ editing: current })}>Editar</Button>
                  <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => remove(current)}>Excluir</Button>
                </div>
              </div>
              <TransactionList items={movements} accountId={current.id} emptyState={<p className="px-5 py-8 text-center text-sm text-muted">Nenhuma movimentação nesta conta.</p>} />
            </Card>
          )}
        </div>
      )}

      {transfers.length > 0 && (
        <Card className="mt-6 overflow-hidden">
          <CardHeader title="Transferências entre contas" subtitle="Não contam como receita nem despesa" />
          <TransactionList items={transfers} limit={10} />
        </Card>
      )}

      {modal && <AccountModal open onClose={() => setModal(null)} editing={modal.editing} />}
    </>
  );
}
