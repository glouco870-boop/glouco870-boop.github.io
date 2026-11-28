import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, BarChart3, CalendarClock, FlaskConical, HardDrive, LayoutGrid, LogOut, Menu, Minus, PiggyBank, Plus, ScanLine, Settings, Sunset,
  TrendingDown, TrendingUp, Wallet, X, type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useFinance } from '@/store/finance';
import { useAuth } from '@/auth/AuthProvider';
import { cn } from '@/components/ui';
import { openEntry } from '@/components/forms/EntryModal';
import { startReceiptScan } from '@/components/forms/ScanReceiptModal';
import type { TxKind } from '@/domain/types';

export const NAV: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/', label: 'Visão geral', icon: LayoutGrid },
  { to: '/receitas', label: 'Receitas', icon: TrendingUp },
  { to: '/despesas', label: 'Despesas', icon: TrendingDown },
  { to: '/contas', label: 'Contas', icon: Wallet },
  { to: '/caixinha', label: 'Caixinha da Família', icon: PiggyBank },
  { to: '/planejamento', label: 'Planejamento', icon: CalendarClock },
  { to: '/aposentadoria', label: 'Aposentadoria', icon: Sunset },
  { to: '/relatorios', label: 'Relatórios', icon: BarChart3 },
  { to: '/configuracoes', label: 'Configurações', icon: Settings },
];

const MOBILE_PRIMARY = ['/', '/despesas', '/caixinha', '/planejamento'];

const QUICK: { kind: TxKind; label: string; icon: LucideIcon; tone: string }[] = [
  { kind: 'expense', label: 'Despesa', icon: Minus, tone: 'text-neg bg-neg-soft' },
  { kind: 'income', label: 'Receita', icon: Plus, tone: 'text-pos bg-pos-soft' },
  { kind: 'reserve_deposit', label: 'Guardar na Caixinha', icon: ArrowUpRight, tone: 'text-brand bg-brand-soft' },
  { kind: 'reserve_withdrawal', label: 'Retirar da Caixinha', icon: ArrowDownLeft, tone: 'text-brand bg-brand-soft' },
  { kind: 'transfer', label: 'Transferência', icon: ArrowLeftRight, tone: 'text-ink-2 bg-subtle' },
];

function QuickMenu({ onPick, className }: { onPick: () => void; className?: string }) {
  return (
    <div className={cn('w-60 rounded-xl bg-surface p-1.5 shadow-[var(--shadow-pop)] animate-scale-in', className)} role="menu">
      <button
        role="menuitem"
        onClick={() => { startReceiptScan(); onPick(); }}
        className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-subtle"
      >
        <span className="flex size-7 items-center justify-center rounded-md bg-brand text-white"><ScanLine className="size-4" /></span>
        Escanear nota
      </button>
      <div className="mx-2.5 my-1 h-px bg-line" />
      {QUICK.map((q) => (
        <button
          key={q.kind}
          role="menuitem"
          onClick={() => { openEntry({ kind: q.kind }); onPick(); }}
          className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-subtle"
        >
          <span className={cn('flex size-7 items-center justify-center rounded-md', q.tone)}><q.icon className="size-4" /></span>
          {q.label}
        </button>
      ))}
    </div>
  );
}

function useClickOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [open, close]);
  return ref;
}

export function AppShell() {
  const household = useFinance((s) => s.household);
  const hasDemo = useFinance((s) => s.transactions.some((t) => t.is_demo) || s.accounts.some((a) => a.is_demo));
  const { mode, signOut, user } = useAuth();
  const [quickOpen, setQuickOpen] = useState(false);
  const [mobileQuick, setMobileQuick] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const quickRef = useClickOutside(quickOpen, () => setQuickOpen(false));
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setMoreOpen(false);
    setQuickOpen(false);
    setMobileQuick(false);
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  // Atalho de teclado: "N" abre novo lançamento
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key.toLowerCase() === 'n' && !e.metaKey && !e.ctrlKey && !['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) && !document.querySelector('[role=dialog]')) {
        e.preventDefault();
        openEntry({ kind: 'expense' });
      }
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, []);

  return (
    <div className="min-h-full lg:pl-64">
      {/* ── Barra lateral (desktop) ── */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-canvas px-3 py-4 lg:flex">
        <div className="mb-5 flex items-center gap-2.5 px-2">
          <div className="flex size-8 items-center justify-center rounded-[9px] bg-brand text-sm font-bold text-white">{household?.name.charAt(0).toUpperCase() ?? 'F'}</div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{household?.name}</p>
            <p className="truncate text-xs text-muted">{mode === 'local' ? 'Modo local' : user?.email}</p>
          </div>
        </div>

        <div ref={quickRef} className="relative mb-4 px-1">
          <button
            onClick={() => setQuickOpen((v) => !v)}
            aria-expanded={quickOpen}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-brand text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-600"
          >
            <Plus className="size-4" /> Novo lançamento
            <kbd className="ml-1 rounded bg-white/15 px-1.5 text-[10px] font-medium">N</kbd>
          </button>
          {quickOpen && <QuickMenu className="absolute left-1 top-12 z-40" onPick={() => setQuickOpen(false)} />}
        </div>

        <nav className="flex flex-1 flex-col gap-0.5" aria-label="Navegação principal">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              className={({ isActive }) =>
                cn('flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm transition-colors', isActive ? 'bg-surface font-medium text-ink shadow-[var(--shadow-card)]' : 'text-ink-2 hover:bg-subtle')
              }
            >
              {({ isActive }) => (
                <>
                  <n.icon className={cn('size-[18px]', isActive ? 'text-brand' : 'text-muted')} strokeWidth={1.8} />
                  {n.label}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {mode === 'supabase' ? (
          <button onClick={signOut} className="flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm text-ink-2 hover:bg-subtle">
            <LogOut className="size-[18px] text-muted" strokeWidth={1.8} /> Sair
          </button>
        ) : (
          <div className="flex items-start gap-2 rounded-lg bg-subtle p-2.5 text-xs text-muted">
            <HardDrive className="mt-0.5 size-3.5 shrink-0" />
            Dados salvos apenas neste navegador. Configure o Supabase para login e compartilhamento.
          </div>
        )}
      </aside>

      {/* ── Topo (celular) ── */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-canvas/90 px-4 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-lg bg-brand text-xs font-bold text-white">{household?.name.charAt(0).toUpperCase()}</div>
          <span className="text-sm font-semibold">{household?.name}</span>
        </div>
        <button aria-label="Configurações" onClick={() => navigate('/configuracoes')} className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-subtle">
          <Settings className="size-5" />
        </button>
      </header>

      {hasDemo && (
        <div className="flex items-center justify-center gap-2 border-b border-warn/20 bg-warn-soft px-4 py-2 text-xs text-warn">
          <FlaskConical className="size-3.5 shrink-0" />
          <span>Há <strong>dados de demonstração</strong> misturados. Remova-os em</span>
          <NavLink to="/configuracoes#dados" className="font-medium underline">Configurações</NavLink>
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-5 sm:px-6 lg:px-10 lg:pb-12 lg:pt-8" key={location.pathname}>
        <div className="animate-fade-in">
          <Outlet />
        </div>
      </main>

      {/* ── Navegação inferior (celular) ── */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Navegação">
        <div className="grid grid-cols-5">
          {NAV.filter((n) => MOBILE_PRIMARY.includes(n.to)).slice(0, 2).map((n) => <MobileTab key={n.to} {...n} />)}
          <div className="flex items-center justify-center">
            <button
              aria-label="Novo lançamento"
              onClick={() => setMobileQuick((v) => !v)}
              className="-mt-6 flex size-13 items-center justify-center rounded-full bg-brand text-white shadow-lg shadow-brand/30 transition-transform active:scale-95"
            >
              {mobileQuick ? <X className="size-6" /> : <Plus className="size-6" />}
            </button>
          </div>
          {NAV.filter((n) => MOBILE_PRIMARY.includes(n.to)).slice(2, 3).map((n) => <MobileTab key={n.to} {...n} label="Caixinha" />)}
          <button onClick={() => setMoreOpen(true)} className="flex h-16 flex-col items-center justify-center gap-1 text-[11px] text-muted">
            <Menu className="size-5" strokeWidth={1.8} /> Mais
          </button>
        </div>
      </nav>

      {mobileQuick && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setMobileQuick(false)}>
          <div className="absolute inset-0 bg-ink/20 animate-fade-in" />
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2" onClick={(e) => e.stopPropagation()}>
            <QuickMenu onPick={() => setMobileQuick(false)} />
          </div>
        </div>
      )}

      {moreOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/30 animate-fade-in" onClick={() => setMoreOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-surface p-3 pb-[max(16px,env(safe-area-inset-bottom))] animate-slide-up">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong" />
            <div className="grid grid-cols-3 gap-2">
              {NAV.map((n) => (
                <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => cn('flex flex-col items-center gap-1.5 rounded-xl px-2 py-3 text-center text-xs', isActive ? 'bg-brand-soft text-brand' : 'text-ink-2 hover:bg-subtle')}>
                  <n.icon className="size-5" strokeWidth={1.8} />
                  {n.label}
                </NavLink>
              ))}
            </div>
            {mode === 'supabase' && (
              <button onClick={signOut} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm text-ink-2 hover:bg-subtle">
                <LogOut className="size-4" /> Sair
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MobileTab({ to, label, icon: Icon }: { to: string; label: string; icon: LucideIcon }) {
  return (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => cn('flex h-16 flex-col items-center justify-center gap-1 text-[11px]', isActive ? 'text-brand font-medium' : 'text-muted')}>
      <Icon className="size-5" strokeWidth={1.8} />
      {label}
    </NavLink>
  );
}
