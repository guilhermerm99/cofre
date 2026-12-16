export const LOGICAL_W = 320;
export const LOGICAL_H = 240;

export type Viewport = { scale: number; x: number; y: number; width: number; height: number };

/**
 * Maior retângulo 4:3 que cabe na área, centralizado. A escala pode ser fracionária: a imagem é
 * ampliada sem suavização, então os pixels continuam duros; em escalas altas, a pequena diferença
 * de largura entre colunas não aparece, e a tela fica do tamanho da Activity.
 */
export function fitViewport(areaW: number, areaH: number): Viewport {
  const scale = Math.max(0.01, Math.min(areaW / LOGICAL_W, areaH / LOGICAL_H));
  const width = Math.min(areaW, Math.round(LOGICAL_W * scale)) || 1;
  const height = Math.min(areaH, Math.round(LOGICAL_H * scale)) || 1;
  return { scale, width, height, x: Math.floor((areaW - width) / 2), y: Math.floor((areaH - height) / 2) };
}
