import { AlertCircle, AlertTriangle, CheckCircle2, ChevronRight, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { FinanceAlert } from '@/domain/planning';
import { cn } from '@/components/ui';

export function AlertsPanel({ alerts, emptyText = 'Tudo em ordem por aqui.' }: { alerts: FinanceAlert[]; emptyText?: string }) {
  if (!alerts.length)
    return (
      <div className="flex items-center gap-2.5 px-5 py-4 text-sm text-ink-2">
        <CheckCircle2 className="size-4 text-pos" /> {emptyText}
      </div>
    );
  return (
    <ul className="divide-y divide-line/70">
      {alerts.map((a) => {
        const Icon = a.level === 'danger' ? AlertCircle : a.level === 'warning' ? AlertTriangle : Info;
        const content = (
          <>
            <Icon className={cn('mt-0.5 size-4 shrink-0', a.level === 'danger' ? 'text-neg' : a.level === 'warning' ? 'text-warn' : 'text-brand')} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{a.title}</p>
              <p className="text-xs text-muted">{a.detail}</p>
            </div>
            {a.link && <ChevronRight className="mt-0.5 size-4 text-faint" />}
          </>
        );
        return (
          <li key={a.id}>
            {a.link ? (
              <Link to={a.link} className="flex items-start gap-3 px-5 py-3 hover:bg-canvas">{content}</Link>
            ) : (
              <div className="flex items-start gap-3 px-5 py-3">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
