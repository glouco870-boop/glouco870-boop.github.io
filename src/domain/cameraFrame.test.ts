import { describe, expect, it } from 'vitest';
import { frameToVideoRect } from '@/lib/cameraFrame';

describe('recorte da foto na moldura da câmera', () => {
  it('celular em pé com vídeo deitado (bordas laterais cortadas)', () => {
    // Vídeo 1920x1080 mostrado numa tela 390x700: escala 700/1080, sobra nas laterais.
    const r = frameToVideoRect({ width: 1920, height: 1080 }, { width: 390, height: 700 }, { x: 27, y: 98, width: 336, height: 504 }, 0);
    const scale = 700 / 1080;
    const offX = (1920 * scale - 390) / 2;
    expect(r.sx).toBeCloseTo((27 + offX) / scale, 5);
    expect(r.sy).toBeCloseTo(98 / scale, 5);
    expect(r.sw).toBeCloseTo(336 / scale, 5);
    expect(r.sh).toBeCloseTo(504 / scale, 5);
  });

  it('a moldura no centro da tela vira o centro do vídeo', () => {
    const r = frameToVideoRect({ width: 1080, height: 1920 }, { width: 390, height: 700 }, { x: 95, y: 250, width: 200, height: 200 }, 0);
    expect(r.sx + r.sw / 2).toBeCloseTo(540, 0);
    expect(r.sy + r.sh / 2).toBeCloseTo(960, 0);
  });

  it('a folga nunca sai da imagem', () => {
    const r = frameToVideoRect({ width: 1000, height: 1000 }, { width: 500, height: 500 }, { x: 0, y: 0, width: 500, height: 500 }, 20);
    expect(r).toEqual({ sx: 0, sy: 0, sw: 1000, sh: 1000 });
  });
});
