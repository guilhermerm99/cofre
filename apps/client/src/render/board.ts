import { START_LIVES } from '@cofre/core';
import type { RosterEntry } from '../room';
import { drawText, textWidth } from './font';
import { C } from './palette';

const SKULL = ['.#####.', '#######', '#.#.#.#', '#######', '.#.#.#.', '.#####.'];
const MINI_HEART = ['##.##', '#####', '.###.', '..#..'];
const NAME_CHARS = 10;
const OVERLAY_MAX = 4;
/** Topo do placar sobreposto: abaixo do texto de aviso do jogo (y 26 a 40). */
export const OVERLAY_Y = 44;

function sprite(ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number, color: string): void {
  ctx.fillStyle = color;
  rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') ctx.fillRect(x + c, y + r, 1, 1); }));
}

/** Posição do jogador entre quem já terminou a partida na sala; null se ainda joga, fora da sala ou sozinho. */
export function callPosition(roster: RosterEntry[], meUid: string | null): number | null {
  if (!meUid) return null;
  const done = roster.filter((p) => p.status === 'over').sort((a, b) => b.score - a.score);
  if (done.length < 2) return null;
  const i = done.findIndex((p) => p.uid === meUid);
  return i < 0 ? null : i + 1;
}

const shortName = (n: string) => {
  const up = n.toUpperCase().normalize('NFD').replace(/[^A-Z0-9 .\-]/g, '').trim() || '?';
  return up.length > NAME_CHARS ? up.slice(0, NAME_CHARS - 1) + '.' : up;
};

/** Estado à direita da linha: corações (jogando), caveira (fim) ou MENU. */
function drawStatus(ctx: CanvasRenderingContext2D, p: RosterEntry, right: number, y: number): void {
  if (p.status === 'over') return sprite(ctx, SKULL, right - 7, y, C.grey);
  if (p.status === 'menu') return drawText(ctx, 'MENU', right, y, C.grey, 1, 'right');
  for (let i = 0; i < START_LIVES; i++) sprite(ctx, MINI_HEART, right - (START_LIVES - i) * 7 + 1, y + 1, i < p.lives ? C.red : C.grey);
}

/**
 * Placar da call. `side`: canvas próprio de 100x240 lógicos ao lado do jogo. `overlay`: canto superior
 * direito do canvas do jogo, até 4 linhas. Não desenha nada com menos de 2 pessoas na sala.
 */
export function drawBoard(ctx: CanvasRenderingContext2D, roster: RosterEntry[], meUid: string | null, mode: 'side' | 'overlay'): void {
  if (roster.length < 2) return;
  if (mode === 'side') {
    ctx.fillStyle = C.bgDark;
    ctx.fillRect(0, 0, 100, 240);
    drawText(ctx, 'NA CALL', 50, 8, C.gold, 1, 'center');
    roster.slice(0, 9).forEach((p, i) => {
      const y = 26 + i * 24;
      const color = p.uid === meUid ? C.gold : C.white;
      drawText(ctx, `${i + 1}.${shortName(p.name)}`, 4, y, color);
      drawText(ctx, p.status === 'menu' ? '-' : String(p.score), 4, y + 10, p.status === 'over' ? C.grey : C.lilac);
      drawStatus(ctx, p, 96, y + 10);
    });
    return;
  }
  const rows = roster.slice(0, OVERLAY_MAX);
  const w = 104, h = 6 + rows.length * 10;
  const x = 320 - w - 4, y = OVERLAY_Y;
  ctx.fillStyle = 'rgba(22,11,11,0.78)';
  ctx.fillRect(x, y, w, h);
  rows.forEach((p, i) => {
    const ry = y + 4 + i * 10;
    const name = shortName(p.name).slice(0, 6);
    drawText(ctx, name, x + 3, ry, p.uid === meUid ? C.gold : C.white);
    const score = p.status === 'menu' ? '-' : String(p.score);
    drawText(ctx, score, x + 3 + textWidth('XXXXXX') + 4, ry, C.lilac);
    drawStatus(ctx, p, x + w - 3, ry);
  });
}
