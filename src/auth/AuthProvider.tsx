import type { Session, User } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { LocalRepository, LOCAL_HOUSEHOLD_ID } from '@/data/localRepository';
import { SupabaseRepository } from '@/data/supabaseRepository';
import { friendlyError } from '@/data/repository';
import { useFinance } from '@/store/finance';

type Phase = 'checking' | 'signed-out' | 'no-household' | 'ready';

interface AuthCtx {
  mode: 'local' | 'supabase';
  phase: Phase;
  user: User | null;
  signIn(email: string, password: string): Promise<string | null>;
  signUp(email: string, password: string): Promise<string | null>;
  resetPassword(email: string): Promise<string | null>;
  signOut(): Promise<void>;
  createHousehold(name: string, displayName: string): Promise<string | null>;
  joinHousehold(code: string, displayName: string): Promise<string | null>;
}

const Ctx = createContext<AuthCtx | null>(null);
export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth fora do AuthProvider');
  return c;
};

const translateAuth = (msg: string) => {
  if (/Invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.';
  if (/Email not confirmed/i.test(msg)) return 'Confirme seu e-mail pelo link enviado antes de entrar.';
  if (/already registered/i.test(msg)) return 'Este e-mail já está cadastrado. Faça login.';
  if (/Password should be at least/i.test(msg)) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (/rate limit/i.test(msg)) return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
  return friendlyError(msg);
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const mode = isSupabaseConfigured ? 'supabase' : 'local';
  const [phase, setPhase] = useState<Phase>('checking');
  const [user, setUser] = useState<User | null>(null);
  const init = useFinance((s) => s.init);
  const reset = useFinance((s) => s.reset);

  const resolveHousehold = useCallback(
    async (session: Session | null) => {
      if (!supabase) return;
      if (!session) {
        setUser(null);
        reset();
        setPhase('signed-out');
        return;
      }
      setUser(session.user);
      const { data, error } = await supabase.from('household_members').select('household_id').eq('user_id', session.user.id).limit(1);
      if (error) {
        setPhase('no-household');
        return;
      }
      if (!data?.length) {
        setPhase('no-household');
        return;
      }
      await init(new SupabaseRepository(supabase), data[0].household_id, session.user.id);
      setPhase('ready');
    },
    [init, reset],
  );

  useEffect(() => {
    if (mode === 'local') {
      init(new LocalRepository(), LOCAL_HOUSEHOLD_ID, null).then(() => setPhase('ready'));
      return;
    }
    let lastUserId: string | null | undefined;
    supabase!.auth.getSession().then(({ data }) => {
      lastUserId = data.session?.user.id ?? null;
      resolveHousehold(data.session);
    });
    const { data: sub } = supabase!.auth.onAuthStateChange((_event, session) => {
      const uid = session?.user.id ?? null;
      if (uid === lastUserId) return; // ignora renovação de token
      lastUserId = uid;
      resolveHousehold(session);
    });
    return () => sub.subscription.unsubscribe();
  }, [mode, init, resolveHousehold]);

  // Mantém os dados sincronizados entre os dois usuários: recarrega ao voltar para a aba.
  useEffect(() => {
    if (mode !== 'supabase' || phase !== 'ready') return;
    const onFocus = () => document.visibilityState === 'visible' && useFinance.getState().reload();
    document.addEventListener('visibilitychange', onFocus);
    return () => document.removeEventListener('visibilitychange', onFocus);
  }, [mode, phase]);

  const value: AuthCtx = {
    mode,
    phase,
    user,
    async signIn(email, password) {
      const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
      return error ? translateAuth(error.message) : null;
    },
    async signUp(email, password) {
      if (password.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
      const { data, error } = await supabase!.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: window.location.origin } });
      if (error) return translateAuth(error.message);
      if (!data.session) return 'CONFIRM_EMAIL';
      return null;
    },
    async resetPassword(email) {
      const { error } = await supabase!.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
      return error ? translateAuth(error.message) : null;
    },
    async signOut() {
      await supabase?.auth.signOut();
    },
    async createHousehold(name, displayName) {
      const { error } = await supabase!.rpc('create_household', { p_name: name, p_display_name: displayName || null });
      if (error) return translateAuth(error.message);
      const { data } = await supabase!.auth.getSession();
      await resolveHousehold(data.session);
      return null;
    },
    async joinHousehold(code, displayName) {
      const { error } = await supabase!.rpc('join_household', { p_code: code, p_display_name: displayName || null });
      if (error) return translateAuth(error.message);
      const { data } = await supabase!.auth.getSession();
      await resolveHousehold(data.session);
      return null;
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
