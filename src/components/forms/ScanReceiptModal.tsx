import { AlertTriangle, Camera, CreditCard, FileText, RefreshCw, ScanLine } from 'lucide-react';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { useFinance } from '@/store/finance';
import { prepareImage, readText } from '@/lib/ocr';
import { parseReceiptText } from '@/domain/receiptParse';
import { DOCUMENT_TYPE_LABEL, possibleDuplicates, scanDate, scanToDraftDefaults, type ReceiptScan } from '@/domain/receiptDraft';
import { formatMoney } from '@/domain/money';
import { formatDate, todayISO } from '@/domain/dates';
import { Badge, Button, Modal, Progress } from '@/components/ui';
import { openEntry } from './EntryModal';
import { CameraCapture, canUseLiveCamera } from './CameraCapture';

// ───────── Estado global: qualquer botão "Escanear nota" abre a câmera ─────────
const useScan = create<{ camera: boolean; file: File | null }>(() => ({ camera: false, file: null }));

/**
 * Seletor de arquivo do sistema. Com `camera`, o celular já abre direto a câmera
 * (usado quando a câmera ao vivo não está disponível, ex.: endereço sem https).
 */
export function pickReceiptFile(camera = false) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  if (camera) input.setAttribute('capture', 'environment');
  input.onchange = () => {
    const f = input.files?.[0];
    if (f) useScan.setState({ camera: false, file: f });
  };
  input.click();
}

/** "Escanear nota": abre a câmera dentro do app; se o navegador não permitir, a câmera do sistema. Chame dentro de um clique. */
export function startReceiptScan() {
  if (canUseLiveCamera()) useScan.setState({ camera: true, file: null });
  else pickReceiptFile(true);
}

export function ScanReceiptHost() {
  const { camera, file } = useScan();
  if (camera) {
    return (
      <CameraCapture
        onPhoto={(f) => useScan.setState({ camera: false, file: f })}
        onPickFile={() => pickReceiptFile(false)}
        onClose={() => useScan.setState({ camera: false })}
      />
    );
  }
  return file ? <ScanFlow key={`${file.name}-${file.size}-${file.lastModified}`} file={file} onClose={() => useScan.setState({ file: null })} /> : null;
}

type State = { step: 'reading' } | { step: 'error'; message: string } | { step: 'done'; scan: ReceiptScan };

function ScanFlow({ file, onClose }: { file: File; onClose: () => void }) {
  const { categories, transactions } = useFinance();
  const [state, setState] = useState<State>({ step: 'reading' });
  const [preview, setPreview] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState(0);
  const expenseCategories = categories.filter((c) => c.kind === 'expense');

  useEffect(() => {
    let cancelled = false;
    setState({ step: 'reading' });
    setProgress(0);
    (async () => {
      try {
        const { canvas, previewUrl } = await prepareImage(file);
        if (cancelled) return;
        setPreview(previewUrl);
        const text = await readText(canvas, (p) => !cancelled && setProgress(p));
        const scan = parseReceiptText(text, expenseCategories.map((c) => c.name));
        if (!cancelled) setState({ step: 'done', scan });
      } catch (e) {
        if (!cancelled) setState({ step: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => { cancelled = true; };
  }, [file, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  function applyScan(scan: ReceiptScan) {
    onClose();
    openEntry({ kind: 'expense', defaults: scanToDraftDefaults(scan, categories, todayISO()) });
  }

  const scan = state.step === 'done' ? state.scan : null;
  const today = todayISO();
  const dups = scan ? possibleDuplicates(scan, transactions, today) : [];
  const category = scan?.suggested_category ? expenseCategories.find((c) => c.name === scan.suggested_category) : null;

  return (
    <Modal
      open
      onClose={onClose}
      title={<span className="flex items-center gap-2"><ScanLine className="size-4 text-brand" /> Escanear nota</span>}
      footer={
        state.step === 'done' ? (
          <>
            <Button variant="secondary" icon={<Camera className="size-4" />} onClick={() => { onClose(); startReceiptScan(); }}>Outra foto</Button>
            <Button onClick={() => applyScan(state.scan)}>{state.scan.readable ? 'Revisar e salvar' : 'Lançar manualmente'}</Button>
          </>
        ) : state.step === 'error' ? (
          <>
            <Button variant="secondary" onClick={onClose}>Fechar</Button>
            <Button icon={<RefreshCw className="size-4" />} onClick={() => setAttempt((a) => a + 1)}>Tentar de novo</Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        )
      }
    >
      <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
        <div className="flex h-40 items-center justify-center overflow-hidden rounded-xl bg-canvas sm:h-auto sm:min-h-44">
          {preview ? <img src={preview} alt="Documento enviado" className="max-h-56 w-full object-contain" /> : <FileText className="size-8 text-muted" />}
        </div>

        <div className="min-w-0 space-y-3">
          {state.step === 'reading' && (
            <div className="flex h-full flex-col justify-center gap-2" role="status">
              <span className="flex items-center gap-2 text-sm font-medium"><RefreshCw className="size-4 animate-spin text-brand" /> {progress < 0.3 ? 'Preparando o leitor…' : 'Lendo a nota…'}</span>
              <Progress value={progress * 100} />
              <span className="text-xs text-muted">A leitura é feita aqui no aparelho, sem enviar a foto para lugar nenhum. Na primeira vez demora um pouco mais. Nada é salvo antes de você revisar.</span>
            </div>
          )}

          {state.step === 'error' && (
            <div className="flex items-start gap-2 rounded-xl bg-neg-soft p-3 text-sm text-neg" role="alert">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> <span>{state.message}</span>
            </div>
          )}

          {scan && (
            <>
              <div>
                <Badge tone="brand">{DOCUMENT_TYPE_LABEL[scan.document_type]}</Badge>
                <p className="mt-2 truncate text-base font-medium">{scan.short_description || scan.merchant || 'Sem descrição'}</p>
                <p className="num mt-0.5 text-2xl font-semibold">{scan.total != null ? formatMoney(Math.round(scan.total * 100)) : '—'}</p>
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
                <dt className="text-muted">Data</dt><dd>{formatDate(scanDate(scan, today))}{!scan.date && <span className="text-muted"> (hoje — não encontrei na nota)</span>}</dd>
                {scan.due_date && <><dt className="text-muted">Vencimento</dt><dd>{formatDate(scan.due_date)}</dd></>}
                <dt className="text-muted">Categoria</dt><dd>{category?.name ?? <span className="text-muted">escolher ao salvar</span>}</dd>
                {scan.payment_method && <><dt className="text-muted">Pagamento</dt><dd>{scan.payment_method}</dd></>}
              </dl>

              {scan.items.length > 0 && (
                <details className="rounded-lg border border-line px-3 py-2 text-[13px]">
                  <summary className="cursor-pointer text-ink-2">{scan.items.length} item(ns) lido(s)</summary>
                  <ul className="mt-2 max-h-40 space-y-1 overflow-auto">
                    {scan.items.map((i, n) => (
                      <li key={n} className="flex justify-between gap-3"><span className="truncate">{i.description}</span><span className="num shrink-0">{formatMoney(Math.round(i.total * 100))}</span></li>
                    ))}
                  </ul>
                </details>
              )}

              {scan.document_type === 'fatura_cartao' && (
                <Notice icon={CreditCard}>
                  Isto é uma fatura de cartão. Se vocês já lançam as compras do cartão uma a uma, registre o pagamento desta fatura como <b>transferência</b> (conta → cartão), para o gasto não contar duas vezes.
                </Notice>
              )}
              {dups.length > 0 && (
                <Notice icon={AlertTriangle}>
                  Já existe despesa de mesmo valor perto desta data: {dups.map((d) => `“${d.description}” em ${formatDate(d.date)}`).join(', ')}. Confira se não é a mesma.
                </Notice>
              )}
              {scan.warnings.map((w, n) => <Notice key={n} icon={AlertTriangle}>{w}</Notice>)}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

function Notice({ icon: Icon, children }: { icon: typeof AlertTriangle; children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-ink-2">
      <Icon className="mt-0.5 size-3.5 shrink-0 text-warn" /> <span>{children}</span>
    </p>
  );
}
