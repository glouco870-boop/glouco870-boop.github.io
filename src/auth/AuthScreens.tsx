import { KeyRound, LockKeyhole, Users } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button, ErrorList, Field, Input, Segmented } from '@/components/ui';
import { useAuth } from './AuthProvider';

function AuthLayout({ children, subtitle }: { children: ReactNode; subtitle: string }) {
  return (
    <div className="flex min-h-full items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm animate-scale-in">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex size-11 items-center justify-center rounded-xl bg-brand text-lg font-bold text-white">F</div>
          <h1 className="text-xl font-semibold tracking-tight">Finanças da Família</h1>
          <p className="mt-1 text-sm text-muted">{subtitle}</p>
        </div>
        <div className="rounded-2xl bg-surface p-6 shadow-[var(--shadow-card)]">{children}</div>
        <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-muted">
          <LockKeyhole className="size-3.5" /> Nunca pedimos senhas de banco ou dados de cartão.
        </p>
      </div>
    </div>
  );
}

export function LoginScreen() {
  const { signIn, signUp, resetPassword } = useAuth();
  const [tab, setTab] = useState<'in' | 'up' | 'reset'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Informe um e-mail válido.');
    setBusy(true);
    if (tab === 'reset') {
      const err = await resetPassword(email);
      setBusy(false);
      return err ? setError(err) : setInfo('Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.');
    }
    const err = tab === 'in' ? await signIn(email, password) : await signUp(email, password);
    setBusy(false);
    if (err === 'CONFIRM_EMAIL') setInfo('Conta criada! Confirme seu e-mail pelo link enviado e depois faça login.');
    else if (err) setError(err);
  }

  return (
    <AuthLayout subtitle={tab === 'up' ? 'Crie o acesso da sua família' : tab === 'reset' ? 'Recuperar acesso' : 'Entre para ver suas finanças'}>
      {tab !== 'reset' && (
        <Segmented value={tab} onChange={(v) => { setTab(v); setError(null); setInfo(null); }} className="mb-5 w-full" options={[{ value: 'in', label: 'Entrar' }, { value: 'up', label: 'Criar conta' }]} />
      )}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="E-mail">
          <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        {tab !== 'reset' && (
          <Field label="Senha" hint={tab === 'up' ? 'Mínimo de 8 caracteres.' : undefined}>
            <Input type="password" autoComplete={tab === 'up' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
          </Field>
        )}
        {error && <ErrorList errors={[error]} />}
        {info && <p className="rounded-lg bg-pos-soft px-3 py-2 text-[13px] text-pos">{info}</p>}
        <Button type="submit" className="w-full" loading={busy}>
          {tab === 'in' ? 'Entrar' : tab === 'up' ? 'Criar conta' : 'Enviar link'}
        </Button>
      </form>
      <button onClick={() => { setTab(tab === 'reset' ? 'in' : 'reset'); setError(null); setInfo(null); }} className="mt-4 w-full text-center text-[13px] text-muted hover:text-ink">
        {tab === 'reset' ? 'Voltar para o login' : 'Esqueci minha senha'}
      </button>
    </AuthLayout>
  );
}

export function OnboardingScreen() {
  const { createHousehold, joinHousehold, signOut, user } = useAuth();
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (tab === 'join' && code.trim().length < 6) return setError('Informe o código de convite.');
    setBusy(true);
    const err = tab === 'create' ? await createHousehold(name, displayName) : await joinHousehold(code, displayName);
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <AuthLayout subtitle={`Olá${user?.email ? `, ${user.email}` : ''}! Vamos configurar sua família.`}>
      <Segmented value={tab} onChange={setTab} className="mb-5 w-full" options={[{ value: 'create', label: 'Criar família' }, { value: 'join', label: 'Tenho um convite' }]} />
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Seu nome" hint="Como você aparece para o outro membro.">
          <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} />
        </Field>
        {tab === 'create' ? (
          <Field label="Nome da família">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Família Souza" maxLength={80} />
          </Field>
        ) : (
          <Field label="Código de convite" hint="Peça o código em Configurações → Membros, na conta de quem criou a família.">
            <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Ex.: A1B2C3D4" className="font-mono tracking-widest" maxLength={12} />
          </Field>
        )}
        {error && <ErrorList errors={[error]} />}
        <Button type="submit" className="w-full" loading={busy} icon={tab === 'create' ? <Users className="size-4" /> : <KeyRound className="size-4" />}>
          {tab === 'create' ? 'Criar família' : 'Entrar na família'}
        </Button>
      </form>
      <button onClick={signOut} className="mt-4 w-full text-center text-[13px] text-muted hover:text-ink">Sair</button>
    </AuthLayout>
  );
}
