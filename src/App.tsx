import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { LoginScreen, OnboardingScreen } from '@/auth/AuthScreens';
import { AppShell } from '@/components/layout/AppShell';
import { EntryModalHost } from '@/components/forms/EntryModal';
import { ScanReceiptHost } from '@/components/forms/ScanReceiptModal';
import { ConfirmHost, Toaster } from '@/components/ui/feedback';
import { Button, Spinner } from '@/components/ui';
import { useFinance } from '@/store/finance';
import Dashboard from '@/pages/Dashboard';

const Incomes = lazy(() => import('@/pages/Incomes'));
const Expenses = lazy(() => import('@/pages/Expenses'));
const Accounts = lazy(() => import('@/pages/Accounts'));
const Reserve = lazy(() => import('@/pages/Reserve'));
const Planning = lazy(() => import('@/pages/Planning'));
const Retirement = lazy(() => import('@/pages/Retirement'));
const Reports = lazy(() => import('@/pages/Reports'));
const Settings = lazy(() => import('@/pages/Settings'));

function Gate() {
  const { phase } = useAuth();
  const status = useFinance((s) => s.status);
  const error = useFinance((s) => s.error);

  if (phase === 'checking') return <Spinner />;
  if (phase === 'signed-out') return <LoginScreen />;
  if (phase === 'no-household') return <OnboardingScreen />;
  if (status === 'error')
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm text-neg">Não foi possível carregar os dados: {error}</p>
        <Button variant="secondary" onClick={() => window.location.reload()}>Tentar novamente</Button>
      </div>
    );
  if (status !== 'ready') return <Spinner label="Carregando suas finanças…" />;

  return (
    <>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Dashboard />} />
          <Route path="receitas" element={<Suspense fallback={<Spinner />}><Incomes /></Suspense>} />
          <Route path="despesas" element={<Suspense fallback={<Spinner />}><Expenses /></Suspense>} />
          <Route path="contas" element={<Suspense fallback={<Spinner />}><Accounts /></Suspense>} />
          <Route path="caixinha" element={<Suspense fallback={<Spinner />}><Reserve /></Suspense>} />
          <Route path="planejamento" element={<Suspense fallback={<Spinner />}><Planning /></Suspense>} />
          <Route path="aposentadoria" element={<Suspense fallback={<Spinner />}><Retirement /></Suspense>} />
          <Route path="relatorios" element={<Suspense fallback={<Spinner />}><Reports /></Suspense>} />
          <Route path="configuracoes" element={<Suspense fallback={<Spinner />}><Settings /></Suspense>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <EntryModalHost />
      <ScanReceiptHost />
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Gate />
        <ConfirmHost />
        <Toaster />
      </AuthProvider>
    </BrowserRouter>
  );
}
