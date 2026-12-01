import { Camera, Check, Image as ImageIcon, RotateCcw, X, Zap, ZapOff } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/components/ui';
import { frameToVideoRect } from '@/lib/cameraFrame';

/** A câmera ao vivo só funciona em https (ou localhost) e em navegadores com getUserMedia. */
export const canUseLiveCamera = () => typeof window !== 'undefined' && window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;

type Phase = { kind: 'starting' } | { kind: 'live' } | { kind: 'error'; message: string } | { kind: 'captured'; url: string; blob: Blob };

/**
 * Tela cheia com a câmera traseira: a pessoa enquadra a nota na moldura e toca no botão.
 * A foto é recortada na moldura (menos fundo = leitura melhor) e só sai daqui quando ela toca em "Usar foto".
 */
export function CameraCapture({ onPhoto, onPickFile, onClose }: { onPhoto: (file: File) => void; onPickFile: () => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'starting' });
  const [torch, setTorch] = useState<boolean | null>(null); // null = aparelho sem flash controlável
  const [attempt, setAttempt] = useState(0);
  // A câmera "abre" antes de mandar a primeira imagem: o botão só liga quando o vídeo tem imagem de verdade.
  const [ready, setReady] = useState(false);
  const [slow, setSlow] = useState(false);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setPhase({ kind: 'starting' });
    setReady(false);
    setSlow(false);
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        const video = videoRef.current!;
        video.srcObject = stream;
        // Não espera o play(): em alguns iPhones a promessa demora ou nunca resolve, e a tela travava aqui.
        video.play().catch(() => undefined);
        const track = stream.getVideoTracks()[0];
        const caps = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
        setTorch(caps.torch ? false : null);
        setPhase({ kind: 'live' });
      } catch (e) {
        if (cancelled) return;
        const name = e instanceof DOMException ? e.name : '';
        setPhase({
          kind: 'error',
          message:
            name === 'NotAllowedError' || name === 'SecurityError'
              ? 'O acesso à câmera foi negado. Libere a câmera para este site nas configurações do navegador, ou escolha uma foto da galeria.'
              : name === 'NotFoundError' || name === 'OverconstrainedError'
                ? 'Não encontrei uma câmera neste aparelho. Escolha uma foto da galeria.'
                : name === 'NotReadableError'
                  ? 'A câmera está sendo usada por outro aplicativo. Feche-o e tente de novo.'
                  : 'Não foi possível abrir a câmera. Escolha uma foto da galeria.',
        });
      }
    })();
    return () => {
      cancelled = true;
      stop();
    };
  }, [attempt, stop]);

  // Liga o botão assim que chega a primeira imagem; se demorar, avisa e oferece a galeria.
  useEffect(() => {
    if (phase.kind !== 'live' || ready) return;
    const video = videoRef.current;
    const check = () => { if (video && video.videoWidth > 0 && video.readyState >= 2) setReady(true); };
    const events = ['loadeddata', 'playing', 'resize', 'canplay'] as const;
    events.forEach((e) => video?.addEventListener(e, check));
    const poll = window.setInterval(check, 250);
    const late = window.setTimeout(() => setSlow(true), 6000);
    check();
    return () => {
      events.forEach((e) => video?.removeEventListener(e, check));
      window.clearInterval(poll);
      window.clearTimeout(late);
    };
  }, [phase.kind, ready]);

  // Esc fecha; a tela de trás não rola enquanto a câmera está aberta.
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', k);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  useEffect(() => () => { if (phase.kind === 'captured') URL.revokeObjectURL(phase.url); }, [phase]);

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || torch == null) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  }

  async function shoot() {
    const video = videoRef.current;
    const box = boxRef.current?.getBoundingClientRect();
    const frame = frameRef.current?.getBoundingClientRect();
    if (!video || !box || !frame || !video.videoWidth) {
      setReady(false); // sem imagem ainda: volta a mostrar "Abrindo a câmera…" em vez de não fazer nada
      return;
    }
    const { sx, sy, sw, sh } = frameToVideoRect(
      { width: video.videoWidth, height: video.videoHeight },
      { width: box.width, height: box.height },
      { x: frame.left - box.left, y: frame.top - box.top, width: frame.width, height: frame.height },
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(sw);
    canvas.height = Math.round(sh);
    canvas.getContext('2d')!.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.92));
    if (!blob) return;
    navigator.vibrate?.(30);
    setPhase({ kind: 'captured', blob, url: URL.createObjectURL(blob) });
  }

  function acceptPhoto() {
    if (phase.kind !== 'captured') return;
    const file = new File([phase.blob], `nota-${Date.now()}.jpg`, { type: 'image/jpeg' });
    stop();
    onPhoto(file);
  }

  const captured = phase.kind === 'captured' ? phase : null;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label="Câmera para escanear a nota">
      {/* Topo */}
      <div className="flex items-center justify-between px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))]">
        <button onClick={onClose} aria-label="Fechar câmera" className="flex size-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20">
          <X className="size-5" />
        </button>
        <span className="text-sm font-medium">{captured ? 'A foto ficou boa?' : 'Escanear nota'}</span>
        {torch != null && !captured ? (
          <button onClick={toggleTorch} aria-label={torch ? 'Desligar lanterna' : 'Ligar lanterna'} aria-pressed={torch} className={cn('flex size-10 items-center justify-center rounded-full', torch ? 'bg-amber-300 text-black' : 'bg-white/10 hover:bg-white/20')}>
            {torch ? <Zap className="size-5" /> : <ZapOff className="size-5" />}
          </button>
        ) : (
          <span className="size-10" />
        )}
      </div>

      {/* Vídeo / foto */}
      <div ref={boxRef} className="relative flex-1 overflow-hidden">
        <video ref={videoRef} playsInline muted autoPlay className={cn('absolute inset-0 size-full object-cover', captured && 'invisible')} />
        {captured && <img src={captured.url} alt="Foto tirada da nota" className="absolute inset-0 size-full object-contain" />}

        {!captured && phase.kind !== 'error' && (
          <>
            <div
              ref={frameRef}
              className="absolute left-1/2 top-1/2 h-[72%] w-[86%] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
            />
            <p className="absolute inset-x-0 bottom-4 px-6 text-center text-[13px] text-white/90">
              {!ready
                ? slow
                  ? 'A câmera está demorando para abrir. Toque em Galeria para escolher uma foto, ou feche e tente de novo.'
                  : 'Abrindo a câmera…'
                : 'Enquadre a nota inteira na moldura, reta e com boa luz.'}
            </p>
          </>
        )}

        {phase.kind === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-8 text-center">
            <Camera className="size-10 text-white/60" />
            <p className="text-sm text-white/90">{phase.message}</p>
            <div className="flex gap-2">
              <button onClick={() => setAttempt((a) => a + 1)} className="rounded-lg bg-white/15 px-4 py-2 text-sm hover:bg-white/25">Tentar de novo</button>
              <button onClick={onPickFile} className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black">Escolher da galeria</button>
            </div>
          </div>
        )}
      </div>

      {/* Controles */}
      <div className="grid grid-cols-3 items-center px-6 pb-[max(20px,env(safe-area-inset-bottom))] pt-4">
        {captured ? (
          <>
            <button onClick={() => setPhase({ kind: 'live' })} className="flex flex-col items-center gap-1 justify-self-start text-xs text-white/90">
              <span className="flex size-12 items-center justify-center rounded-full bg-white/10"><RotateCcw className="size-5" /></span>
              Tirar outra
            </button>
            <span />
            <button onClick={acceptPhoto} className="flex flex-col items-center gap-1 justify-self-end text-xs font-medium">
              <span className="flex size-12 items-center justify-center rounded-full bg-brand"><Check className="size-6" /></span>
              Usar foto
            </button>
          </>
        ) : (
          <>
            <button onClick={onPickFile} className="flex flex-col items-center gap-1 justify-self-start text-xs text-white/90">
              <span className="flex size-12 items-center justify-center rounded-full bg-white/10"><ImageIcon className="size-5" /></span>
              Galeria
            </button>
            <button
              onClick={shoot}
              disabled={phase.kind !== 'live' || !ready}
              aria-label="Tirar foto"
              className="mx-auto flex size-[72px] items-center justify-center rounded-full border-4 border-white/90 transition-transform active:scale-90 disabled:opacity-40"
            >
              <span className="size-[56px] rounded-full bg-white" />
            </button>
            <span />
          </>
        )}
      </div>
    </div>
  );
}
