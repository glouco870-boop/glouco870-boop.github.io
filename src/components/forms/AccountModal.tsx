import { useState, type FormEvent } from 'react';
import { useFinance } from '@/store/finance';
import { centsToInput, parseMoney } from '@/domain/money';
import { ACCOUNT_TYPE_LABEL, type Account, type AccountType } from '@/domain/types';
import { Button, ErrorList, Field, Input, Modal, MoneyInput, Select, Switch, cn } from '@/components/ui';
import { toast } from '@/components/ui/feedback';

const COLORS = ['#5b21b6', '#2563eb', '#0891b2', '#059669', '#ca8a04', '#ea580c', '#e11d48', '#57534e'];

export function AccountModal({ open, onClose, editing }: { open: boolean; onClose: () => void; editing?: Account | null }) {
  const saveAccount = useFinance((s) => s.saveAccount);
  const [name, setName] = useState(editing?.name ?? '');
  const [type, setType] = useState<AccountType>(editing?.type ?? 'checking');
  const [institution, setInstitution] = useState(editing?.institution ?? '');
  const [initial, setInitial] = useState(editing ? centsToInput(editing.initial_balance_cents) : '');
  const [color, setColor] = useState(editing?.color ?? COLORS[0]);
  const [archived, setArchived] = useState(editing?.archived ?? false);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const cents = initial.trim() === '' ? 0 : parseMoney(initial);
    if (cents == null) return setErrors(['Saldo inicial inválido. Use o formato 1.234,56 (negativo com “-”).']);
    setBusy(true);
    const r = await saveAccount({ name, type, institution: institution || null, initial_balance_cents: cents, color, archived }, editing?.id);
    setBusy(false);
    if (!r.ok) return setErrors(r.errors);
    toast.success(editing ? 'Conta atualizada.' : 'Conta cadastrada.');
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Editar conta' : 'Nova conta'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="account-form" loading={busy}>Salvar</Button>
        </>
      }
    >
      <form id="account-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Nome da conta" className="sm:col-span-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Nubank, Conta conjunta" maxLength={60} />
        </Field>
        <Field label="Tipo">
          <Select value={type} onChange={(e) => setType(e.target.value as AccountType)}>
            {Object.entries(ACCOUNT_TYPE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </Field>
        <Field label="Instituição">
          <Input value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="Opcional" maxLength={60} />
        </Field>
        <Field label="Saldo inicial" hint="Saldo da conta no dia em que começou a usar o app. Pode ser negativo." className="sm:col-span-2">
          <MoneyInput value={initial} onChange={(e) => setInitial(e.target.value)} />
        </Field>
        <Field label="Cor" className="sm:col-span-2">
          <div className="flex gap-2">
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Cor ${c}`} onClick={() => setColor(c)} className={cn('size-7 rounded-full ring-offset-2 transition', color === c && 'ring-2 ring-ink')} style={{ background: c }} />
            ))}
          </div>
        </Field>
        {editing && (
          <div className="sm:col-span-2">
            <Switch checked={archived} onChange={setArchived} label="Arquivar conta (oculta dos formulários, mantém o histórico)" />
          </div>
        )}
        <div className="sm:col-span-2"><ErrorList errors={errors} /></div>
        <p className="text-xs text-muted sm:col-span-2">Não informe senhas, números de cartão ou dados de acesso bancário — o app só registra valores.</p>
      </form>
    </Modal>
  );
}
