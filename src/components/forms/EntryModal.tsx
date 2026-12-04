import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Minus, Plus } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { create } from 'zustand';
import { useNavigate } from 'react-router-dom';
import { useFinance } from '@/store/finance';
import { centsToInput, formatMoney, parseMoney, splitCents } from '@/domain/money';
import { todayISO } from '@/domain/dates';
import { reserveBalance, accountBalances } from '@/domain/balances';
import type { VirtualOccurrence } from '@/domain/recurrence';
import { PAYMENT_METHODS, RECURRENCE_LABEL, type Recurrence, type Transaction, type TxKind, type TxStatus } from '@/domain/types';
import type { TxDraft } from '@/domain/validation';
import { Button, ErrorList, Field, Input, Modal, MoneyInput, Segmented, Select, Textarea, cn } from '@/components/ui';
import { toast } from '@/components/ui/feedback';

// ───────────────────────────── Estado global do modal ─────────────────────────────
interface EntryRequest {
  kind: TxKind;
  editing?: Transaction;
  occurrence?: VirtualOccurrence;
  defaults?: Partial<TxDraft>;
}
export const useEntryModal = create<{ req: EntryRequest | null; open: (r: EntryRequest) => void; close: () => void }>((set) => ({
  req: null,
  open: (req) => set({ req }),
  close: () => set({ req: null }),
}));
export const openEntry = (r: EntryRequest) => useEntryModal.getState().open(r);

const TITLES: Record<TxKind, { new: string; edit: string }> = {
  income: { new: 'Nova receita', edit: 'Editar receita' },
  expense: { new: 'Nova despesa', edit: 'Editar despesa' },
  transfer: { new: 'Transferência entre contas', edit: 'Editar transferência' },
  reserve_deposit: { new: 'Guardar na Caixinha', edit: 'Editar depósito na Caixinha' },
  reserve_withdrawal: { new: 'Retirar da Caixinha', edit: 'Editar retirada da Caixinha' },
};

type Mode = 'single' | 'recurring' | 'installments';

export function EntryModalHost() {
  const { req, close } = useEntryModal();
  return req ? <EntryForm key={req.editing?.id ?? req.occurrence?.key ?? req.kind} req={req} onClose={close} /> : null;
}

function EntryForm({ req, onClose }: { req: EntryRequest; onClose: () => void }) {
  const { accounts, categories, transactions, saveTransaction, saveInstallments, launchOccurrence } = useFinance();
  const navigate = useNavigate();
  const editing = req.editing;
  const occ = req.occurrence;
  const src: Partial<Transaction> = editing ?? (occ ? { ...occ.template, date: occ.date } : {}) ?? {};
  const init = { ...src, ...req.defaults };

  const [kind, setKind] = useState<TxKind>(editing?.kind ?? req.kind);
  const [description, setDescription] = useState(init.description ?? '');
  const [amount, setAmount] = useState(init.amount_cents ? centsToInput(init.amount_cents) : '');
  const [date, setDate] = useState(init.date ?? todayISO());
  const activeAccounts = accounts.filter((a) => !a.archived || a.id === init.account_id || a.id === init.to_account_id);
  const [accountId, setAccountId] = useState(init.account_id ?? activeAccounts[0]?.id ?? '');
  const [toAccountId, setToAccountId] = useState(init.to_account_id ?? activeAccounts.find((a) => a.id !== (init.account_id ?? activeAccounts[0]?.id))?.id ?? '');
  const [categoryId, setCategoryId] = useState(init.category_id ?? '');
  const [paymentMethod, setPaymentMethod] = useState(init.payment_method ?? 'Pix');
  const [expenseType, setExpenseType] = useState<'fixed' | 'variable'>(init.expense_type ?? 'variable');
  const [status, setStatus] = useState<TxStatus>(occ ? 'paid' : init.status ?? 'paid');
  const [mode, setMode] = useState<Mode>(init.recurrence && init.recurrence !== 'none' && !occ ? 'recurring' : 'single');
  const [recurrence, setRecurrence] = useState<Recurrence>(init.recurrence && init.recurrence !== 'none' ? init.recurrence : 'monthly');
  const [recurrenceEnd, setRecurrenceEnd] = useState(init.recurrence_end ?? '');
  const [installments, setInstallments] = useState('2');
  const [notes, setNotes] = useState(init.notes ?? '');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const isFlow = kind === 'income' || kind === 'expense';
  const isReserve = kind === 'reserve_deposit' || kind === 'reserve_withdrawal';
  const isInstallment = !!editing?.installment_group;
  const isOccurrence = !!occ || !!editing?.recurrence_parent_id;
  const canChangeMode = isFlow && !isInstallment && !isOccurrence;
  const cats = categories.filter((c) => c.kind === (kind === 'income' ? 'income' : 'expense'));

  useEffect(() => {
    if (isFlow && categoryId && !cats.some((c) => c.id === categoryId)) setCategoryId('');
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const amountCents = parseMoney(amount);
  const balances = useMemo(() => accountBalances(accounts, transactions), [accounts, transactions]);
  const reserve = useMemo(() => reserveBalance(transactions), [transactions]);
  const parcelCount = Number(installments);
  const parcelPreview = mode === 'installments' && amountCents && parcelCount >= 2 && parcelCount <= 120 ? splitCents(amountCents, parcelCount) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (amountCents == null || amountCents <= 0) {
      setErrors(['Informe um valor válido maior que zero (ex.: 1.250,00).']);
      return;
    }
    const draft: TxDraft = {
      kind,
      description,
      amount_cents: amountCents,
      date,
      category_id: isFlow ? categoryId || null : null,
      // Vazio = o app escolhe a conta principal (ou cria a "Casa") na hora de salvar.
      account_id: (kind === 'income' || !showAccount ? accountId || activeAccounts.find((a) => !a.archived)?.id : accountId) || null,
      to_account_id: kind === 'transfer' ? toAccountId || null : null,
      payment_method: kind === 'expense' ? paymentMethod : null,
      expense_type: kind === 'expense' ? expenseType : null,
      status: isFlow ? status : 'paid',
      recurrence: mode === 'recurring' && isFlow ? recurrence : 'none',
      recurrence_end: mode === 'recurring' ? recurrenceEnd || null : null,
      recurrence_parent_id: editing?.recurrence_parent_id ?? null,
      occurrence_date: editing?.occurrence_date ?? null,
      installment_group: editing?.installment_group ?? null,
      installment_number: editing?.installment_number ?? null,
      installment_total: editing?.installment_total ?? null,
      notes: notes || null,
      is_demo: editing?.is_demo ?? false,
    };
    setBusy(true);
    const res = occ
      ? await launchOccurrence(occ, draft)
      : mode === 'installments' && !editing
        ? await saveInstallments(draft, parcelCount, status === 'paid')
        : await saveTransaction(draft, editing?.id);
    setBusy(false);
    if (!res.ok) {
      setErrors(res.errors);
      return;
    }
    toast.success(editing ? 'Lançamento atualizado.' : occ ? 'Ocorrência lançada.' : mode === 'installments' ? `${parcelCount} parcelas registradas.` : 'Lançamento registrado.');
    onClose();
  }

  // Transferência só faz sentido com duas contas; o resto funciona sem conta nenhuma (o app usa a conta "Casa").
  if (kind === 'transfer' && activeAccounts.filter((a) => !a.archived).length < 2) {
    return (
      <Modal open onClose={onClose} title={TITLES[kind].new} size="sm">
        <p className="text-sm text-ink-2">Para transferir entre contas, cadastre pelo menos duas contas (ex.: conta corrente e Nubank).</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => { setKind('expense'); }}>Voltar</Button>
          <Button onClick={() => { onClose(); navigate('/contas?nova=1'); }}>Cadastrar conta</Button>
        </div>
      </Modal>
    );
  }
  // Com uma conta só (ou nenhuma), não há o que escolher: o campo some.
  const showAccount = kind === 'transfer' || activeAccounts.filter((a) => !a.archived).length > 1 || (!!accountId && !activeAccounts.some((a) => a.id === accountId && !a.archived));

  const accountLabel =
    kind === 'expense' ? 'Conta utilizada' : kind === 'reserve_deposit' ? 'Sai da conta' : kind === 'reserve_withdrawal' ? 'Volta para a conta' : 'Conta de origem';

  return (
    <Modal
      open
      onClose={onClose}
      title={occ ? `Lançar ocorrência — ${occ.template.description}` : editing ? TITLES[kind].edit : TITLES[kind].new}
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="entry-form" loading={busy}>{editing ? 'Salvar alterações' : 'Registrar'}</Button>
        </>
      }
    >
      <form id="entry-form" onSubmit={submit} className="space-y-4" noValidate>
        {!editing && !occ && (
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
            {([
              ['expense', 'Despesa', Minus],
              ['income', 'Receita', Plus],
              ['reserve_deposit', 'Guardar', ArrowUpRight],
              ['reserve_withdrawal', 'Retirar', ArrowDownLeft],
              ['transfer', 'Transferir', ArrowLeftRight],
            ] as const).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => { setKind(k); setErrors([]); if (k !== 'income' && k !== 'expense') setMode('single'); }}
                className={cn(
                  'flex h-14 flex-col items-center justify-center gap-1 rounded-lg border text-xs font-medium transition-colors',
                  kind === k ? 'border-brand-600 bg-brand-soft text-brand' : 'border-line text-muted hover:bg-subtle',
                )}
              >
                <Icon className="size-4" />
                {label}
              </button>
            ))}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={kind === 'expense' ? 'Nome da despesa' : 'Descrição'} className="sm:col-span-2">
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={120}
              placeholder={kind === 'income' ? 'Ex.: Salário' : kind === 'expense' ? 'Ex.: Conta de luz' : isReserve ? 'Ex.: Reserva de emergência' : 'Ex.: Envio para poupança'}
              required
            />
          </Field>
          <Field
            label={mode === 'installments' ? 'Valor total da compra' : 'Valor'}
            hint={
              kind === 'reserve_withdrawal'
                ? `Disponível na Caixinha: ${formatMoney(reserve + (editing?.kind === 'reserve_withdrawal' ? editing.amount_cents : 0))}`
                : parcelPreview
                  ? `${parcelCount}× de ${formatMoney(parcelPreview[parcelPreview.length - 1])}${parcelPreview[0] !== parcelPreview[parcelPreview.length - 1] ? ` (1ª: ${formatMoney(parcelPreview[0])})` : ''}`
                  : undefined
            }
          >
            <MoneyInput value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </Field>
          <Field label={kind === 'expense' ? (mode === 'installments' ? 'Vencimento da 1ª parcela' : 'Data / vencimento') : kind === 'income' ? 'Data de recebimento' : 'Data'}>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>

          {isFlow && (
            <Field label="Categoria">
              <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Sem categoria</option>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
          )}

          {/* Receita não pergunta a conta: entra na conta principal (ou mantém a que já tinha, ao editar). */}
          {kind !== 'income' && showAccount && (
            <Field label={accountLabel} hint={accountId && balances.has(accountId) ? `Saldo atual: ${formatMoney(balances.get(accountId)!)}` : undefined}>
              <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                {kind === 'expense' && status === 'pending' && <option value="">Definir depois</option>}
                {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            </Field>
          )}

          {kind === 'transfer' && (
            <Field label="Conta de destino">
              <Select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
                <option value="">Selecione…</option>
                {activeAccounts.filter((a) => a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            </Field>
          )}

          {kind === 'expense' && (
            <>
              <Field label="Forma de pagamento">
                <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                  {PAYMENT_METHODS.map((p) => <option key={p}>{p}</option>)}
                </Select>
              </Field>
              <Field label="Tipo">
                <Segmented value={expenseType} onChange={setExpenseType} className="w-full" options={[{ value: 'fixed', label: 'Fixa' }, { value: 'variable', label: 'Variável' }]} />
              </Field>
            </>
          )}

          {isFlow && (
            <Field label={mode === 'installments' ? 'Status da 1ª parcela' : 'Status'}>
              <Segmented
                value={status}
                onChange={setStatus}
                className="w-full"
                options={kind === 'income' ? [{ value: 'paid', label: 'Recebida' }, { value: 'pending', label: 'A receber' }] : [{ value: 'paid', label: 'Paga' }, { value: 'pending', label: 'Pendente' }]}
              />
            </Field>
          )}
        </div>

        {canChangeMode && (
          <div className="space-y-3 rounded-xl border border-line bg-canvas/60 p-3">
            <Segmented
              value={mode}
              onChange={setMode}
              className="w-full"
              options={[
                { value: 'single', label: 'Única' },
                { value: 'recurring', label: 'Recorrente' },
                ...(kind === 'expense' && !editing ? [{ value: 'installments' as Mode, label: 'Parcelada' }] : []),
              ]}
            />
            {mode === 'recurring' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Repetir">
                  <Select value={recurrence} onChange={(e) => setRecurrence(e.target.value as Recurrence)}>
                    {(['weekly', 'monthly', 'yearly'] as const).map((r) => <option key={r} value={r}>{RECURRENCE_LABEL[r]}</option>)}
                  </Select>
                </Field>
                <Field label="Até (opcional)">
                  <Input type="date" value={recurrenceEnd} onChange={(e) => setRecurrenceEnd(e.target.value)} />
                </Field>
                <p className="text-xs text-muted sm:col-span-2">
                  Este lançamento é registrado uma vez. As próximas ocorrências aparecem como <strong>previstas</strong> e só entram no saldo quando você clicar em “Lançar” — nada é duplicado automaticamente.
                </p>
              </div>
            )}
            {mode === 'installments' && (
              <Field label="Número de parcelas" hint="As parcelas seguintes são criadas como pendentes, uma por mês.">
                <Input type="number" min={2} max={120} value={installments} onChange={(e) => setInstallments(e.target.value)} />
              </Field>
            )}
          </div>
        )}
        {isInstallment && <p className="text-xs text-muted">Parcela {editing!.installment_number} de {editing!.installment_total}. Alterações valem apenas para esta parcela.</p>}
        {isOccurrence && <p className="text-xs text-muted">Ocorrência de um lançamento recorrente.</p>}

        <Field label="Observações">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} placeholder="Opcional" />
        </Field>

        {isReserve && (
          <p className="rounded-lg bg-brand-soft px-3 py-2 text-xs text-brand">
            {kind === 'reserve_deposit'
              ? 'O valor sai da conta escolhida e passa a ser contado na Caixinha. Não é contabilizado como despesa.'
              : 'O valor sai da Caixinha e volta para a conta escolhida. Não é contabilizado como receita.'}
          </p>
        )}
        {kind === 'transfer' && <p className="rounded-lg bg-subtle px-3 py-2 text-xs text-ink-2">Transferências entre contas próprias não entram como receita nem despesa.</p>}

        <ErrorList errors={errors} />
      </form>
    </Modal>
  );
}
