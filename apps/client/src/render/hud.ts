import { CLICKS_PER_SAFE, START_LIVES } from '@cofre/core';
import { drawText } from './font';
import { C } from './palette';

const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];

function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, full: boolean): void {
  ctx.fillStyle = full ? C.red : C.grey;
  HEART.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch !== '#') return;
    const edge = r === 0 || c === 0 || c === 6 || HEART[r - 1]?.[c] !== '#' || row[c - 1] !== '#' || row[c + 1] !== '#' || HEART[r + 1]?.[c] !== '#';
    if (full || edge) ctx.fillRect(x + c, y + r, 1, 1);
  }));
}

export type HudView = { score: number; hi: number; lives: number; safeNo: number; clicksThisSafe: number };

export function drawHud(ctx: CanvasRenderingContext2D, v: HudView): void {
  drawText(ctx, String(v.score), 12, 10, C.gold, 2);
  drawText(ctx, `HI ${v.hi}`, 160, 12, C.lilac, 1, 'center');
  for (let i = 0; i < START_LIVES; i++) drawHeart(ctx, 280 + i * 10, 12, i < v.lives);
  drawText(ctx, `SAFE ${v.safeNo}`, 12, 224, C.lilac);
  for (let i = 0; i < CLICKS_PER_SAFE; i++) {
    ctx.fillStyle = i < v.clicksThisSafe ? C.green : C.grey;
    ctx.fillRect(252 + i * 15, 222, 11, 11);
  }
}
