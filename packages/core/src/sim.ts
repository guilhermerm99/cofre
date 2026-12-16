import { mulberry32 } from './rng';
import {
  CLICKS_PER_SAFE, DT, START_LIVES, ZONE_OFFSET_MAX, ZONE_OFFSET_MIN,
  hitPoints, inZone, isPerfect, multiplierFor, safeBonus, speedFor, wrap360, zoneWidthFor,
} from './rules';

export type GameState = {
  seed: number;
  rng: () => number;
  tick: number;
  needle: number;
  dir: 1 | -1;
  speed: number;
  zoneCentre: number;
  zoneWidth: number;
  lives: number;
  clicks: number;
  safes: number;
  clicksThisSafe: number;
  perfectStreak: number;
  score: number;
  wasInZone: boolean;
  over: boolean;
};

export type GameEvent =
  | { type: 'hit'; points: number; perfect: boolean; mult: number }
  | { type: 'miss' }
  | { type: 'tooLate' }
  | { type: 'safeOpened'; safes: number; bonus: number }
  | { type: 'tick30' }
  | { type: 'gameOver'; score: number; safes: number };

export function createGame(seed: number): GameState {
  const s: GameState = {
    seed,
    rng: mulberry32(seed),
    tick: 0,
    needle: 0,
    dir: 1,
    speed: speedFor(0, 0),
    zoneCentre: 0,
    zoneWidth: zoneWidthFor(0),
    lives: START_LIVES,
    clicks: 0,
    safes: 0,
    clicksThisSafe: 0,
    perfectStreak: 0,
    score: 0,
    wasInZone: false,
    over: false,
  };
  placeZone(s);
  return s;
}

/** Avança um passo fixo de DT. Muta `s` e devolve os eventos do passo, na ordem em que ocorreram. */
export function step(s: GameState, pressed: boolean): GameEvent[] {
  if (s.over) return [];
  const events: GameEvent[] = [];
  const before = s.needle;
  advance(s, pressed, events);
  if (Math.floor(before / 30) !== Math.floor(s.needle / 30)) events.unshift({ type: 'tick30' });
  return events;
}

/**
 * Mesmo passo que `step`, sem montar a lista de eventos. Usado pelo replay do servidor, onde o
 * custo por tick importa (limite de CPU do Worker). Faz exatamente as mesmas operações de ponto
 * flutuante, na mesma ordem, então o estado resultante é idêntico ao de `step`.
 */
export function stepQuiet(s: GameState, pressed: boolean): void {
  if (!s.over) advance(s, pressed, null);
}

function advance(s: GameState, pressed: boolean, events: GameEvent[] | null): void {
  s.needle = wrap360(s.needle + s.dir * s.speed * DT);
  s.tick++;

  const nowIn = inZone(s.needle, s.zoneCentre, s.zoneWidth);
  if (pressed) {
    if (nowIn) crack(s, events);
    else penalise(s, events, 'miss');
  } else if (s.wasInZone && !nowIn) {
    penalise(s, events, 'tooLate');
  } else {
    s.wasInZone = nowIn;
  }
}

function crack(s: GameState, events: GameEvent[] | null): void {
  const perfect = isPerfect(s.needle, s.zoneCentre, s.zoneWidth);
  s.perfectStreak = perfect ? s.perfectStreak + 1 : 0;
  const mult = multiplierFor(s.perfectStreak);
  const points = hitPoints(s.safes, perfect, mult);
  s.score += points;
  s.clicks++;
  s.clicksThisSafe++;
  events?.push({ type: 'hit', points, perfect, mult });

  if (s.clicksThisSafe >= CLICKS_PER_SAFE) {
    s.safes++;
    s.clicksThisSafe = 0;
    const bonus = safeBonus(s.safes);
    s.score += bonus;
    events?.push({ type: 'safeOpened', safes: s.safes, bonus });
  }

  s.dir = s.dir === 1 ? -1 : 1;
  s.speed = speedFor(s.clicks, s.safes);
  s.zoneWidth = zoneWidthFor(s.clicks);
  placeZone(s);
}

function penalise(s: GameState, events: GameEvent[] | null, type: 'miss' | 'tooLate'): void {
  s.lives--;
  s.perfectStreak = 0;
  events?.push({ type });
  if (s.lives <= 0) {
    s.over = true;
    events?.push({ type: 'gameOver', score: s.score, safes: s.safes });
    return;
  }
  placeZone(s);
}

function placeZone(s: GameState): void {
  const offset = ZONE_OFFSET_MIN + (ZONE_OFFSET_MAX - ZONE_OFFSET_MIN) * s.rng();
  s.zoneCentre = wrap360(s.needle + s.dir * offset);
  s.wasInZone = false;
}
