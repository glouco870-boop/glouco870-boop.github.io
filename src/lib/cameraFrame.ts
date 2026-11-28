/**
 * O vídeo da câmera aparece na tela com `object-fit: cover` (cortado nas bordas para preencher).
 * Converte a moldura desenhada na tela para o retângulo correspondente em pixels do vídeo,
 * com uma pequena folga, sem sair dos limites da imagem.
 */
export function frameToVideoRect(
  video: { width: number; height: number },
  box: { width: number; height: number },
  frame: { x: number; y: number; width: number; height: number },
  marginPx = 12,
) {
  const scale = Math.max(box.width / video.width, box.height / video.height);
  const offX = (video.width * scale - box.width) / 2;
  const offY = (video.height * scale - box.height) / 2;
  const x0 = Math.max(0, (frame.x - marginPx + offX) / scale);
  const y0 = Math.max(0, (frame.y - marginPx + offY) / scale);
  const x1 = Math.min(video.width, (frame.x + frame.width + marginPx + offX) / scale);
  const y1 = Math.min(video.height, (frame.y + frame.height + marginPx + offY) / scale);
  return { sx: x0, sy: y0, sw: x1 - x0, sh: y1 - y0 };
}
