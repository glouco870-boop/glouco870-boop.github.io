import type { Worker } from 'tesseract.js';

/**
 * Leitura de texto no próprio aparelho (Tesseract, idioma português).
 * Os arquivos ficam em /ocr (copiados por scripts/copy-ocr-assets.mjs): nada é enviado para fora.
 * Na primeira leitura o aparelho baixa ~5 MB do próprio app; depois funciona até sem internet.
 */

let workerPromise: Promise<Worker> | null = null;
let onProgress: ((p: number) => void) | null = null;

function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker, OEM } = await import('tesseract.js');
      const base = new URL('/ocr/', window.location.origin).href;
      return createWorker('por', OEM.LSTM_ONLY, {
        workerPath: `${base}worker.min.js`,
        corePath: `${base}core/`,
        langPath: `${base}lang`,
        gzip: true,
        workerBlobURL: false,
        logger: (m) => {
          if (m.status === 'recognizing text') onProgress?.(0.3 + m.progress * 0.7);
          else if (typeof m.progress === 'number') onProgress?.(m.progress * 0.3);
        },
      });
    })().catch((e) => {
      workerPromise = null;
      throw e;
    });
  }
  return workerPromise;
}

const MAX_SIDE = 2000;
const MIN_SIDE = 1200;

/** Prepara a foto: tamanho bom para leitura, tons de cinza e mais contraste. */
export async function prepareImage(file: File): Promise<{ canvas: HTMLCanvasElement; previewUrl: string }> {
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('PDF ainda não é lido aqui. Tire um print da conta (ou uma foto) e envie a imagem.');
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new Error('Não consegui abrir esta imagem. Use JPG ou PNG (no iPhone: Ajustes → Câmera → Formatos → Mais Compatível).');
    });
    const longest = Math.max(img.naturalWidth, img.naturalHeight);
    const scale = longest > MAX_SIDE ? MAX_SIDE / longest : longest < MIN_SIDE ? MIN_SIDE / longest : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Não foi possível processar a imagem neste aparelho.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.filter = 'grayscale(1) contrast(1.35)';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { canvas, previewUrl: canvas.toDataURL('image/jpeg', 0.7) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Lê o texto da imagem. `progress` recebe de 0 a 1. */
export async function readText(canvas: HTMLCanvasElement, progress?: (p: number) => void): Promise<string> {
  onProgress = progress ?? null;
  try {
    const worker = await getWorker();
    const { data } = await worker.recognize(canvas);
    return data.text;
  } catch (e) {
    if (e instanceof Error && /fetch|network|load/i.test(e.message)) throw new Error('Não consegui carregar o leitor de notas. Conecte-se à internet uma vez para baixá-lo.');
    throw e;
  } finally {
    onProgress = null;
  }
}
