import { Copy, Database, Download, FileSpreadsheet, FileUp, FlaskConical, KeyRound, Pencil, Plus, RefreshCw, Smartphone, Tags, Trash2, Upload, Users, Wallet } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useFinance } from '@/store/finance';
import { useAuth } from '@/auth/AuthProvider';
import { supabase } from '@/lib/supabase';
import { CATEGORY_COLORS, CATEGORY_ICONS } from '@/data/defaults';
import { centsToInput, formatMoney, parseMoney } from '@/domain/money';
import type { Category, CategoryKind, Currency } from '@/domain/types';
import { exportAllExcel, exportBackup, parseBackup } from '@/lib/export';
import { Badge, Button, Card, CardHeader, ErrorList, Field, Input, Modal, MoneyInput, PageHeader, Segmented, Select, cn } from '@/components/ui';
import { CategoryIcon, iconFor } from '@/components/ui/finance';
import { confirm, toast } from '@/components/ui/feedback';
import { useBalances } from '@/hooks/useFinanceView';
import { SheetImportModal } from '@/components/forms/SheetImportModal';
import { parseExpenseSheet, type SheetMonth } from '@/domain/sheetImport';
import { readXlsxGrids } from '@/lib/xlsxGrid';
import { isIOS, promptInstall, useInstall } from '@/lib/install';

export default function Settings() {
  const { mode } = useAuth();
  useEffect(() => {
    if (window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
  }, []);
  return (
    <>
      <PageHeader title="Configurações" description="Preferências da família, categorias, membros e seus dados." />
      <div className="space-y-4">
        <InstallSection />
        <FamilySection />
        <CategoriesSection />
        <AccountsSummary />
        {mode === 'supabase' && <MembersSection />}
        {mode === 'supabase' && <PasswordSection />}
        <DataSection />
      </div>
    </>
  );
}

function InstallSection() {
  const { prompt, installed } = useInstall();
  if (installed) return null;
  const ios = isIOS();
  return (
    <Card id="instalar">
      <CardHeader
        title={<span className="flex items-center gap-2"><Smartphone className="size-4 text-muted" /> Instalar no celular</span>}
        subtitle="O app fica na tela inicial, abre em tela cheia e funciona sem internet."
        action={prompt && <Button size="sm" onClick={async () => { if (await promptInstall()) toast.success('App instalado.'); }}>Instalar</Button>}
      />
      {!prompt && (
        <ol className="list-decimal space-y-1 px-5 pb-5 pl-10 text-[13px] text-ink-2">
          {ios ? (
            <>
              <li>Abra este endereço no <b>Safari</b>.</li>
              <li>Toque em <b>Compartilhar</b> (o quadrado com a seta para cima).</li>
              <li>Escolha <b>Adicionar à Tela de Início</b> e confirme.</li>
            </>
          ) : (
            <>
              <li>Abra este endereço no <b>Chrome</b> do celular.</li>
              <li>Toque no menu <b>⋮</b> (canto superior direito).</li>
              <li>Escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li>
            </>
          )}
        </ol>
      )}
    </Card>
  );
}

function FamilySection() {
  const { household, updateHousehold } = useFinance();
  const [name, setName] = useState(household?.name ?? '');
  const [currency, setCurrency] = useState<Currency>(household?.currency ?? 'BRL');
  const [goal, setGoal] = useState(household?.monthly_savings_goal_cents ? centsToInput(household.monthly_savings_goal_cents) : '');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const g = goal.trim() ? parseMoney(goal) : 0;
    if (g == null || g < 0) return setErrors(['Meta mensal inválida.']);
    setBusy(true);
    const r = await updateHousehold({ name: name.trim(), currency, monthly_savings_goal_cents: g });
    setBusy(false);
    if (!r.ok) return setErrors(r.errors);
    setErrors([]);
    toast.success('Preferências salvas.');
  }

  return (
    <Card>
      <CardHeader title="Família" />
      <form onSubmit={submit} className="grid gap-4 px-5 pb-5 sm:grid-cols-3" noValidate>
        <Field label="Nome da família"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
        <Field label="Moeda de exibição" hint="Apenas formatação; não converte valores.">
          <Select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
            <option value="BRL">Real (R$)</option>
            <option value="USD">Dólar (US$)</option>
            <option value="EUR">Euro (€)</option>
          </Select>
        </Field>
        <Field label="Meta mensal de economia" hint="Quanto a família quer guardar por mês na Caixinha."><MoneyInput value={goal} onChange={(e) => setGoal(e.target.value)} /></Field>
        <div className="flex items-center justify-between gap-3 sm:col-span-3">
          <ErrorList errors={errors} />
          <Button type="submit" loading={busy} className="ml-auto">Salvar</Button>
        </div>
      </form>
    </Card>
  );
}

function CategoriesSection() {
  const { categories, transactions, deleteCategory } = useFinance();
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [modal, setModal] = useState<{ editing: Category | null } | null>(null);
  const list = categories.filter((c) => c.kind === kind);

  async function remove(c: Category) {
    const used = transactions.filter((t) => t.category_id === c.id).length;
    const ok = await confirm({
      title: 'Excluir categoria',
      message: used ? `“${c.name}” é usada em ${used} lançamento(s). Eles ficarão “Sem categoria” e o orçamento desta categoria será removido.` : `Excluir “${c.name}”?`,
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    const r = await deleteCategory(c.id);
    r.ok ? toast.success('Categoria excluída.') : toast.error(r.errors[0]);
  }

  return (
    <Card id="categorias">
      <CardHeader
        title={<span className="flex items-center gap-2"><Tags className="size-4 text-muted" /> Categorias</span>}
        action={<Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => setModal({ editing: null })}>Nova</Button>}
      />
      <div className="px-5 pb-2">
        <Segmented value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Despesas' }, { value: 'income', label: 'Receitas' }]} />
      </div>
      <ul className="grid gap-1 px-3 pb-4 sm:grid-cols-2">
        {list.map((c) => (
          <li key={c.id} className="group flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-canvas">
            <CategoryIcon category={c} size="sm" />
            <span className="flex-1 truncate text-sm">{c.name}</span>
            {!c.is_default && <Badge>Personalizada</Badge>}
            <button aria-label={`Editar ${c.name}`} onClick={() => setModal({ editing: c })} className="flex size-7 items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-ink"><Pencil className="size-3.5" /></button>
            <button aria-label={`Excluir ${c.name}`} onClick={() => remove(c)} className="flex size-7 items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-neg"><Trash2 className="size-3.5" /></button>
          </li>
        ))}
      </ul>
      {modal && <CategoryModal kind={kind} editing={modal.editing} onClose={() => setModal(null)} />}
    </Card>
  );
}

function CategoryModal({ kind, editing, onClose }: { kind: CategoryKind; editing: Category | null; onClose: () => void }) {
  const saveCategory = useFinance((s) => s.saveCategory);
  const [name, setName] = useState(editing?.name ?? '');
  const [color, setColor] = useState(editing?.color ?? CATEGORY_COLORS[0]);
  const [icon, setIcon] = useState(editing?.icon ?? 'tag');
  const [errors, setErrors] = useState<string[]>([]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = await saveCategory({ name, kind: editing?.kind ?? kind, color, icon }, editing?.id);
    if (!r.ok) return setErrors(r.errors);
    toast.success(editing ? 'Categoria atualizada.' : 'Categoria criada.');
    onClose();
  }
  return (
    <Modal open onClose={onClose} title={editing ? 'Editar categoria' : `Nova categoria de ${kind === 'expense' ? 'despesa' : 'receita'}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="cat-form">Salvar</Button></>}>
      <form id="cat-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Ex.: Pets" /></Field>
        <Field label="Cor">
          <div className="flex flex-wrap gap-2">
            {CATEGORY_COLORS.map((c) => <button key={c} type="button" aria-label={`Cor ${c}`} onClick={() => setColor(c)} className={cn('size-7 rounded-full ring-offset-2', color === c && 'ring-2 ring-ink')} style={{ background: c }} />)}
          </div>
        </Field>
        <Field label="Ícone">
          <div className="grid grid-cols-9 gap-1.5">
            {CATEGORY_ICONS.map((i) => {
              const Icon = iconFor(i);
              return (
                <button key={i} type="button" aria-label={i} onClick={() => setIcon(i)} className={cn('flex aspect-square items-center justify-center rounded-lg border', icon === i ? 'border-transparent' : 'border-line text-muted hover:bg-subtle')} style={icon === i ? { background: `${color}1a`, color } : undefined}>
                  <Icon className="size-4" />
                </button>
              );
            })}
          </div>
        </Field>
        <ErrorList errors={errors} />
      </form>
    </Modal>
  );
}

function AccountsSummary() {
  const accounts = useFinance((s) => s.accounts);
  const { byAccount } = useBalances();
  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><Wallet className="size-4 text-muted" /> Contas</span>} action={<Link to="/contas" className="text-xs font-medium text-brand hover:underline">Gerenciar contas</Link>} />
      <ul className="px-5 pb-4 text-sm">
        {accounts.length === 0 && <li className="text-muted">Nenhuma conta cadastrada.</li>}
        {accounts.map((a) => (
          <li key={a.id} className="flex justify-between py-1.5">
            <span className={cn(a.archived && 'text-muted')}>{a.name}{a.archived ? ' (arquivada)' : ''}</span>
            <span className="num">{formatMoney(byAccount.get(a.id) ?? 0)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function MembersSection() {
  const { household, members, regenerateInvite, userId } = useFinance();
  return (
    <Card id="membros">
      <CardHeader title={<span className="flex items-center gap-2"><Users className="size-4 text-muted" /> Membros</span>} subtitle="Todos os membros veem e editam os mesmos dados financeiros." />
      <ul className="px-5 text-sm">
        {members.map((m) => (
          <li key={m.user_id} className="flex items-center justify-between py-1.5">
            <span>{m.display_name || 'Membro'} {m.user_id === userId && <span className="text-muted">(você)</span>}</span>
            <Badge tone={m.role === 'owner' ? 'brand' : 'neutral'}>{m.role === 'owner' ? 'Criador' : 'Membro'}</Badge>
          </li>
        ))}
      </ul>
      <div className="m-5 mt-3 rounded-xl bg-canvas p-4">
        <p className="text-[13px] text-ink-2">Para convidar a outra pessoa: ela cria uma conta no app e informa este código em “Tenho um convite”.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <code className="rounded-lg bg-surface px-3 py-2 font-mono text-base tracking-[0.2em] shadow-[var(--shadow-card)]">{household?.invite_code}</code>
          <Button size="sm" variant="secondary" icon={<Copy className="size-3.5" />} onClick={() => { navigator.clipboard?.writeText(household?.invite_code ?? ''); toast.success('Código copiado.'); }}>Copiar</Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<RefreshCw className="size-3.5" />}
            onClick={async () => {
              if (!(await confirm({ title: 'Gerar novo código', message: 'O código atual deixará de funcionar. Membros atuais não são afetados.' }))) return;
              const r = await regenerateInvite();
              r.ok ? toast.success('Novo código gerado.') : toast.error(r.errors[0]);
            }}
          >
            Gerar novo
          </Button>
        </div>
      </div>
    </Card>
  );
}

function PasswordSection() {
  const [pwd, setPwd] = useState('');
  const [pwd2, setPwd2] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pwd.length < 8) return setErrors(['A senha precisa ter pelo menos 8 caracteres.']);
    if (pwd !== pwd2) return setErrors(['As senhas não conferem.']);
    setBusy(true);
    const { error } = await supabase!.auth.updateUser({ password: pwd });
    setBusy(false);
    if (error) return setErrors([error.message]);
    setErrors([]);
    setPwd('');
    setPwd2('');
    toast.success('Senha alterada.');
  }
  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><KeyRound className="size-4 text-muted" /> Senha de acesso ao app</span>} />
      <form onSubmit={submit} className="grid gap-3 px-5 pb-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end" noValidate>
        <Field label="Nova senha"><Input type="password" autoComplete="new-password" value={pwd} onChange={(e) => setPwd(e.target.value)} /></Field>
        <Field label="Confirmar"><Input type="password" autoComplete="new-password" value={pwd2} onChange={(e) => setPwd2(e.target.value)} /></Field>
        <Button type="submit" loading={busy}>Alterar</Button>
        <div className="sm:col-span-3"><ErrorList errors={errors} /></div>
      </form>
    </Card>
  );
}

function DataSection() {
  const state = useFinance();
  const fileRef = useRef<HTMLInputElement>(null);
  const sheetRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sheetImport, setSheetImport] = useState<{ fileName: string; months: SheetMonth[] } | null>(null);

  async function openSheet(file: File) {
    setBusy('sheet');
    try {
      const sheets = await readXlsxGrids(file);
      const months = sheets.flatMap((s) => parseExpenseSheet(s.grid));
      if (!months.length) toast.error('Não encontrei blocos “PLANILHA DESPESAS - MÊS …” nesta planilha.');
      else setSheetImport({ fileName: file.name, months });
    } catch (e) {
      toast.error(`Não foi possível ler a planilha: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
      if (sheetRef.current) sheetRef.current.value = '';
    }
  }
  const hasDemo = state.transactions.some((t) => t.is_demo) || state.accounts.some((a) => a.is_demo);
  const snapshot = () => ({ household: state.household!, accounts: state.accounts, categories: state.categories, transactions: state.transactions, budgets: state.budgets, scenarios: state.scenarios });

  async function restore(file: File) {
    try {
      const parsed = parseBackup(await file.text());
      const ok = await confirm({
        title: 'Restaurar backup',
        message: `O backup contém ${parsed.data.accounts.length} conta(s) e ${parsed.data.transactions.length} lançamento(s).\n\nTODOS os dados atuais da família serão substituídos. Recomendamos baixar um backup atual antes.`,
        confirmLabel: 'Substituir e restaurar',
        danger: true,
      });
      if (!ok) return;
      setBusy('restore');
      const r = await state.restore(parsed.data);
      if (r.ok && parsed.household) await state.updateHousehold({ name: parsed.household.name, currency: parsed.household.currency, monthly_savings_goal_cents: parsed.household.monthly_savings_goal_cents, reserve_goal_cents: parsed.household.reserve_goal_cents, reserve_goal_date: parsed.household.reserve_goal_date });
      r.ok ? toast.success('Backup restaurado.') : toast.error(r.errors[0]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <Card id="dados">
      <CardHeader title={<span className="flex items-center gap-2"><Database className="size-4 text-muted" /> Seus dados</span>} subtitle="Importação, backup, restauração e exportação." />
      <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-4">
        <ActionTile icon={FileUp} title="Importar planilha" text="Despesas mensais de um .xlsx (revisa antes)." busy={busy === 'sheet'} onClick={() => sheetRef.current?.click()} />
        <input ref={sheetRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => e.target.files?.[0] && openSheet(e.target.files[0])} />
        {sheetImport && <SheetImportModal fileName={sheetImport.fileName} months={sheetImport.months} onClose={() => setSheetImport(null)} />}
        <ActionTile icon={Download} title="Baixar backup" text="Arquivo .json com todos os dados." onClick={() => { exportBackup(snapshot()); toast.success('Backup baixado.'); }} />
        <ActionTile icon={Upload} title="Restaurar backup" text="Substitui os dados atuais." busy={busy === 'restore'} onClick={() => fileRef.current?.click()} />
        <ActionTile
          icon={FileSpreadsheet}
          title="Exportar para Excel"
          text="Contas e todos os lançamentos."
          busy={busy === 'xlsx'}
          onClick={async () => {
            setBusy('xlsx');
            try { await exportAllExcel(snapshot()); } catch (e) { toast.error(String(e)); } finally { setBusy(null); }
          }}
        />
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} />
      </div>
      <div className="mx-5 mb-5 flex flex-col gap-3 rounded-xl border border-dashed border-line-strong p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <FlaskConical className="mt-0.5 size-4 text-warn" />
          <div>
            <p className="text-sm font-medium">Dados de demonstração</p>
            <p className="text-xs text-muted">Contas e lançamentos fictícios marcados como “Exemplo”, para explorar o app. Nunca se misturam silenciosamente aos reais.</p>
          </div>
        </div>
        {hasDemo ? (
          <Button
            variant="danger"
            size="sm"
            loading={busy === 'demo'}
            onClick={async () => {
              if (!(await confirm({ title: 'Remover dados de demonstração', message: 'Todos os lançamentos e contas marcados como exemplo serão excluídos.', danger: true, confirmLabel: 'Remover' }))) return;
              setBusy('demo');
              const r = await state.clearDemo();
              setBusy(null);
              r.ok ? toast.success('Dados de demonstração removidos.') : toast.info(r.errors[0]);
            }}
          >
            Remover exemplos
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            loading={busy === 'demo'}
            onClick={async () => {
              setBusy('demo');
              const r = await state.loadDemo();
              setBusy(null);
              r.ok ? toast.success('Dados de demonstração carregados.') : toast.error(r.errors[0]);
            }}
          >
            Carregar exemplos
          </Button>
        )}
      </div>
    </Card>
  );
}

function ActionTile({ icon: Icon, title, text, onClick, busy }: { icon: typeof Download; title: string; text: string; onClick: () => void; busy?: boolean }) {
  return (
    <button onClick={onClick} disabled={busy} className="flex items-start gap-3 rounded-xl border border-line p-4 text-left transition-colors hover:bg-canvas disabled:opacity-60">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">{busy ? <RefreshCw className="size-4 animate-spin" /> : <Icon className="size-4" />}</span>
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted">{text}</span>
      </span>
    </button>
  );
}
