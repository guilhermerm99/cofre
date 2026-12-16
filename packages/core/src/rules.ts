// Fórmulas do minigame original (SafeCrackerGame, Act Normal), extraídas do binário.

export const START_LIVES = 3;
export const CLICKS_PER_SAFE = 4;
/** Passo fixo da simulação, em segundos. */
export const DT = 1 / 120;
/** Limite de passos por frame no cliente (equivale ao clamp de 0,05 s do original). */
export const MAX_STEPS_PER_FRAME = 6;

export const ZONE_OFFSET_MIN = 100;
export const ZONE_OFFSET_MAX = 300;
export const PERFECT_FRACTION = 0.18;

export function wrap360(a: number): number {
  // Caminho rápido para o caso comum (a em [-360, 720)): a subtração/soma de 360 é exata nessa faixa
  // (lema de Sterbenz), então o resultado é bit a bit igual ao do `%`, só que bem mais barato.
  if (a >= 0) {
    if (a < 360) return a === 0 ? 0 : a;
    if (a < 720) return a - 360;
  } else if (a >= -360) {
    const r = a + 360;
    return r === 360 ? 0 : r;
  }
  const r = a % 360;
  return r < 0 ? r + 360 : r === 0 ? 0 : r;
}

/** Menor diferença angular de `from` até `to`, em [-180, 180]. */
export function angleDelta(from: number, to: number): number {
  let d = wrap360(to - from);
  if (d > 180) d -= 360;
  return d;
}

export function speedFor(clicks: number, safes: number): number {
  return Math.min(110 + 6 * clicks + 10 * safes, 420);
}

export function zoneWidthFor(clicks: number): number {
  return Math.max(46 - 1.4 * clicks, 14);
}

export function inZone(needle: number, centre: number, width: number): boolean {
  return Math.abs(angleDelta(needle, centre)) <= width / 2;
}

export function isPerfect(needle: number, centre: number, width: number): boolean {
  return Math.abs(angleDelta(needle, centre)) <= PERFECT_FRACTION * width;
}

export function multiplierFor(perfectStreak: number): number {
  return Math.min(1 + Math.floor(perfectStreak / 3), 5);
}

/** Pontos de um acerto; `safes` é o número de cofres já abertos antes do acerto. */
export function hitPoints(safes: number, perfect: boolean, mult: number): number {
  return 10 * (safes + 1) * (perfect ? 2 : 1) * mult;
}

/** Bônus ao abrir um cofre; `safesAfter` já inclui o cofre recém-aberto. */
export function safeBonus(safesAfter: number): number {
  return 100 * safesAfter;
}
