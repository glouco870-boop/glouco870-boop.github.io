// Copia o leitor de texto (Tesseract) e o idioma português para public/ocr,
// para a leitura de notas funcionar no próprio aparelho, sem serviços externos.
// Roda sozinho antes de `npm run dev` e `npm run build`.
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'public/ocr/worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'public/ocr/core/tesseract-core-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'public/ocr/core/tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'public/ocr/core/tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz', 'public/ocr/lang/por.traineddata.gz'],
];

for (const [from, to] of files) {
  if (!existsSync(from)) throw new Error(`Arquivo não encontrado: ${from}. Rode "npm install".`);
  if (existsSync(to) && statSync(to).size === statSync(from).size) continue;
  mkdirSync(dirname(join(process.cwd(), to)), { recursive: true });
  copyFileSync(from, to);
  console.log(`ocr: ${to}`);
}
