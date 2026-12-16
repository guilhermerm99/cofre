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

/** Largura lógica do placar lateral e o espaço entre ele e o jogo. */
export const BOARD_W = 100;
const BOARD_GAP = 10;

export type BoardLayout =
  | { mode: 'side'; gameX: number; x: number; y: number; width: number; height: number; scale: number }
  | { mode: 'overlay' };

/**
 * Onde desenhar o placar da call: ao lado do jogo quando sobra faixa lateral suficiente (o conjunto
 * jogo + placar fica centralizado), senão sobreposto no canto do jogo.
 */
export function boardLayout(areaW: number, _areaH: number, game: Viewport): BoardLayout {
  const width = Math.round(BOARD_W * game.scale);
  const gap = Math.round(BOARD_GAP * game.scale);
  if (areaW - game.width < width + gap) return { mode: 'overlay' };
  const gameX = Math.floor((areaW - (game.width + gap + width)) / 2);
  return { mode: 'side', gameX, x: gameX + game.width + gap, y: game.y, width, height: game.height, scale: game.scale };
}
