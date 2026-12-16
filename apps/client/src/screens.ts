import { createGame, step, type GameEvent, type GameState } from '@cofre/core';
import { ApiError } from './api';
import type { Sfx } from './audio';
import { lerpAngle } from './interp';
import { FixedLoop } from './loop';
import { drawDial } from './render/dial';
import { drawText, textWidth } from './render/font';
import { callPosition, drawBoard } from './render/board';
import { drawHud } from './render/hud';
import { C } from './render/palette';
import type { ClientMsg, PlayerStatus, RosterEntry } from './room';
import type { Leaderboard, Services } from './services';

export type Screen = 'title' | 'starting' | 'playing' | 'gameover' | 'ranking';

const W = 320, H = 240;
const POP_S = 0.8;
export const POP_Y = 26;
export const POP_SCALE = 2;
const FLASH_S = 0.3;
const IDLE_SPEED = 40;
const GAMEOVER_LOCK_S = 0.8;
const RANKING_BTN = { x: 123, y: 176, w: 74, h: 18 };
const HI_KEY = 'cofre.hi';
/** Nome do servidor como aparece no jogo (a fonte bitmap não tem o símbolo ™). */
const SERVER_NAME = 'LARICOS CLUB';

type Pop = { text: string; color: string; until: number };
type FinishState =
  | { kind: 'none' } | { kind: 'sending' } | { kind: 'error' }
  | { kind: 'done'; position: number | null };

function loadHi(): number {
  try { return Number(localStorage.getItem(HI_KEY)) || 0; } catch { return 0; }
}
function saveHi(v: number): void {
  try { localStorage.setItem(HI_KEY, String(v)); } catch { /* storage indisponível: só não persiste */ }
}

export class App {
  screen: Screen = 'title';
  game: GameState | null = null;
  /** Ticks com clique da partida atual (enviados ao servidor para replay). */
  presses: number[] = [];
  private runId: string | null = null;
  private loop = new FixedLoop((p) => this.onStep(p));
  private time = 0;
  /** Posição do ponteiro antes do último passo, para interpolar o desenho. */
  private prevNeedle = 0;
  private idleNeedle = 0;
  private pop: Pop | null = null;
  private flashUntil = 0;
  private hi = loadHi();
  private newRecord = false;
  private gameOverAt = 0;
  private finish: FinishState = { kind: 'none' };
  private board: Leaderboard | null = null;
  private boardError = false;
  private message: string | null = null;
  private readonly notice: string | null;
  private img: ImageData;
  private room: Pick<{ send(m: ClientMsg): void }, 'send'> | null = null;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly sfx: Sfx,
    private readonly services: Services | null,
    notice: string | null = null,
  ) {
    this.img = ctx.createImageData(W, H);
    this.notice = notice;
  }

  /** Liga o envio do estado da partida para a sala da call (placar ao vivo). */
  setRoom(room: { send(m: ClientMsg): void } | null): void {
    this.room = room;
    this.sendRoom(this.screen === 'playing' ? 'playing' : this.game?.over ? 'over' : 'menu');
  }

  /** Jogadores da sala (placar ao vivo) e o id do jogador local. */
  roster: RosterEntry[] = [];
  meUid: string | null = null;
  /** Definido pelo main conforme o espaço da tela. */
  boardMode: 'side' | 'overlay' = 'overlay';
  setRoster(players: RosterEntry[], meUid: string | null): void {
    this.roster = players;
    this.meUid = meUid;
  }

  private sendRoom(status: PlayerStatus): void {
    const g = this.game;
    this.room?.send({
      type: 'state', status,
      score: status === 'menu' || !g ? 0 : g.score,
      safes: status === 'menu' || !g ? 0 : g.safes,
      lives: status === 'menu' || !g ? 3 : g.lives,
    });
  }

  /** Mensagem mostrada na tela inicial quando a última tentativa de iniciar falhou. */
  get startError(): string | null {
    return this.message;
  }

  update(dt: number): void {
    this.time += Math.min(Math.max(dt, 0), 1);
    if (this.screen === 'playing') this.loop.advance(dt);
    else this.idleNeedle = (this.idleNeedle + IDLE_SPEED * Math.min(dt, 0.1)) % 360;
  }

  press(x: number, y: number): void {
    this.sfx.unlock();
    switch (this.screen) {
      case 'title':
        if (this.services && hit(RANKING_BTN, x, y)) void this.openRanking();
        else void this.start();
        break;
      case 'playing':
        this.loop.queuePress();
        break;
      case 'gameover':
        if (this.time - this.gameOverAt < GAMEOVER_LOCK_S) return;
        if (this.services && hit(RANKING_BTN, x, y)) void this.openRanking();
        else void this.start();
        break;
      case 'ranking':
        this.screen = 'title';
        break;
      case 'starting':
        break;
    }
  }

  private async start(): Promise<void> {
    // Abrir uma run nova abandona a anterior no servidor: não começa enquanto o resultado ainda é enviado.
    if (this.finish.kind === 'sending') return;
    this.message = null;
    let seed: number;
    if (this.services) {
      this.screen = 'starting';
      try {
        const run = await this.services.startRun();
        this.runId = run.runId;
        seed = run.seed;
      } catch (e) {
        this.screen = 'title';
        this.message = startErrorMessage(e);
        return;
      }
    } else {
      this.runId = null;
      seed = (Math.random() * 2 ** 32) >>> 0;
    }
    this.game = createGame(seed);
    this.prevNeedle = this.game.needle;
    this.presses = [];
    this.loop.reset();
    this.pop = null;
    this.flashUntil = 0;
    this.newRecord = false;
    this.finish = { kind: 'none' };
    this.screen = 'playing';
    this.sendRoom('playing');
  }

  private onStep(pressed: boolean): void {
    const g = this.game;
    if (!g || g.over) return;
    if (pressed) this.presses.push(g.tick + 1);
    this.prevNeedle = g.needle;
    let changed = false;
    for (const e of step(g, pressed)) {
      this.onEvent(e);
      if (e.type !== 'tick30' && e.type !== 'gameOver') changed = true;
    }
    if (changed && !g.over) this.sendRoom('playing');
  }

  private onEvent(e: GameEvent): void {
    switch (e.type) {
      case 'tick30': this.sfx.tick(); break;
      case 'hit':
        if (e.perfect) { this.sfx.perfect(); this.showPop(e.mult > 1 ? `PERFECT x${e.mult}` : 'PERFECT', C.green); }
        else { this.sfx.hit(); this.showPop(`+${e.points}`, C.gold); }
        break;
      case 'safeOpened': this.sfx.safe(); this.showPop(`COFRE ABERTO +${e.bonus}`, C.gold); break;
      case 'miss': this.sfx.alarm(); this.flashUntil = this.time + FLASH_S; this.showPop('MISS', C.red); break;
      case 'tooLate': this.sfx.alarm(); this.flashUntil = this.time + FLASH_S; this.showPop('TOO LATE', C.red); break;
      case 'gameOver': this.onGameOver(e.score); break;
    }
  }

  private showPop(text: string, color: string): void {
    this.pop = { text, color, until: this.time + POP_S };
  }

  private onGameOver(score: number): void {
    this.sfx.gameOver();
    this.sendRoom('over');
    this.screen = 'gameover';
    this.gameOverAt = this.time;
    if (score > this.hi) { this.hi = score; this.newRecord = true; saveHi(score); }
    if (this.services && this.runId) void this.submit(this.runId, [...this.presses]);
  }

  private async submit(runId: string, presses: number[]): Promise<void> {
    this.finish = { kind: 'sending' };
    try {
      const r = await this.services!.finishRun(runId, presses);
      this.finish = { kind: 'done', position: r.position };
    } catch {
      this.finish = { kind: 'error' };
    }
  }

  private async openRanking(): Promise<void> {
    this.screen = 'ranking';
    this.board = null;
    this.boardError = false;
    try { this.board = await this.services!.leaderboard(); } catch { this.boardError = true; }
  }

  // ---------- desenho ----------

  /**
   * Ângulo do ponteiro para desenhar. A simulação anda em passos de 1/120 s, mas o monitor pode
   * rodar a 60, 75, 144 Hz...; desenhar só o último passo faz o ponteiro parar e saltar. Interpolar
   * entre os dois últimos passos deixa o movimento contínuo (atraso visual de no máximo um passo).
   */
  displayNeedle(): number {
    const g = this.game;
    if (!g) return this.idleNeedle;
    if (this.screen !== 'playing') return g.needle;
    return lerpAngle(this.prevNeedle, g.needle, this.loop.alpha);
  }

  render(): void {
    const { ctx } = this;
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);
    if (this.screen === 'ranking') return this.renderRanking();

    const g = this.game;
    const playing = this.screen === 'playing' || this.screen === 'gameover';
    this.img.data.fill(0);
    drawDial(this.img, {
      needle: playing && g ? this.displayNeedle() : this.idleNeedle,
      zoneCentre: this.screen === 'playing' && g ? g.zoneCentre : null,
      zoneWidth: g?.zoneWidth ?? 0,
      flash: Math.max(0, (this.flashUntil - this.time) / FLASH_S),
    });
    // putImageData ignora o que está embaixo, então o mostrador vai num canvas auxiliar
    dialLayer(this.img, ctx);

    drawHud(ctx, {
      score: g && playing ? g.score : 0,
      hi: this.hi,
      lives: g && playing ? g.lives : 3,
      safeNo: g && playing ? g.safes + 1 : 1,
      clicksThisSafe: g && playing ? g.clicksThisSafe : 0,
    });

    if (this.screen === 'playing' && this.pop && this.time < this.pop.until) {
      drawText(ctx, this.pop.text, 160, POP_Y, this.pop.color, POP_SCALE, 'center');
    }
    if (this.screen === 'title' || this.screen === 'starting') this.renderTitle();
    if (this.screen === 'gameover') this.renderGameOver();
    if (this.boardMode === 'overlay') drawBoard(ctx, this.roster, this.meUid, 'overlay');
  }

  private renderTitle(): void {
    const { ctx } = this;
    panel(ctx, 70, 100, 180, 52);
    drawText(ctx, 'COFRE', 160, 106, C.gold, 3, 'center');
    const blink = Math.floor(this.time * 2) % 2 === 0;
    const label = this.screen === 'starting' ? 'CONECTANDO...' : 'TOQUE PARA JOGAR';
    if (this.screen === 'starting' || blink) drawText(ctx, label, 160, 136, C.white, 1, 'center');
    const msg = this.message ?? this.notice;
    if (msg) drawText(ctx, msg, 160, 160, C.red, 1, 'center');
    if (this.services) button(ctx, RANKING_BTN, 'RANKING');
  }

  private renderGameOver(): void {
    const { ctx } = this;
    const g = this.game!;
    panel(ctx, 50, 84, 220, 86);
    drawText(ctx, 'FIM DE JOGO', 160, 90, C.red, 2, 'center');
    drawText(ctx, `${g.score} PONTOS  ${g.safes} COFRES`, 160, 112, C.white, 1, 'center');
    if (this.newRecord) drawText(ctx, 'NOVO RECORDE!', 160, 124, C.gold, 1, 'center');
    const f = this.finish;
    const line = f.kind === 'sending' ? 'ENVIANDO...' : f.kind === 'error' ? 'ERRO AO ENVIAR PONTOS'
      : f.kind === 'done' && f.position ? `RANKING ${SERVER_NAME}: #${f.position}` : '';
    if (line) drawText(ctx, line, 160, 136, f.kind === 'error' ? C.red : C.lilac, 1, 'center');
    const pos = callPosition(this.roster, this.meUid);
    if (pos) drawText(ctx, `${pos}º NA CALL`, 160, 147, C.gold, 1, 'center');
    if (this.time - this.gameOverAt >= GAMEOVER_LOCK_S && f.kind !== 'sending' && Math.floor(this.time * 2) % 2 === 0) {
      drawText(ctx, 'TOQUE PARA JOGAR', 160, 158, C.white, 1, 'center');
    }
    if (this.services) button(ctx, RANKING_BTN, 'RANKING');
    else if (this.notice) drawText(ctx, this.notice, 160, 180, C.red, 1, 'center');
  }

  private renderRanking(): void {
    const { ctx } = this;
    drawText(ctx, `RANKING ${SERVER_NAME}`, 160, 12, C.gold, 2, 'center');
    if (this.boardError) drawText(ctx, 'ERRO AO CARREGAR', 160, 110, C.red, 1, 'center');
    else if (!this.board) drawText(ctx, 'CARREGANDO...', 160, 110, C.white, 1, 'center');
    else if (this.board.top.length === 0) drawText(ctx, 'NINGUEM JOGOU AINDA', 160, 110, C.white, 1, 'center');
    else {
      this.board.top.forEach((e, i) => {
        const y = 40 + i * 16;
        const color = i === 0 ? C.gold : C.white;
        drawText(ctx, `${i + 1}.`, 40, y, C.lilac, 1, 'right');
        drawText(ctx, fit(e.username.toUpperCase(), 150), 48, y, color);
        drawText(ctx, String(e.best), 280, y, color, 1, 'right');
      });
      const me = this.board.me;
      drawText(ctx, me.position ? `VOCE: #${me.position}  ${me.best}` : 'VOCE AINDA NAO PONTUOU', 160, 210, C.lilac, 1, 'center');
    }
    drawText(ctx, 'TOQUE PARA VOLTAR', 160, 226, C.grey, 1, 'center');
  }
}

/** Texto curto (só caracteres da fonte bitmap) para a falha ao iniciar uma partida. */
function startErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return 'MUITAS PARTIDAS: ESPERE UM POUCO';
    if (e.status === 503) return 'DISCORD INSTAVEL: TENTE DE NOVO';
    if (e.status === 403) return 'SO PARA MEMBROS DO LARICOS CLUB';
    return `ERRO ${e.status} AO INICIAR`;
  }
  return 'SEM CONEXAO COM O SERVIDOR';
}

// ---------- helpers de desenho ----------

let layer: HTMLCanvasElement | OffscreenCanvas | null = null;
function dialLayer(img: ImageData, ctx: CanvasRenderingContext2D): void {
  if (!layer) {
    layer = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
  }
  const lctx = layer.getContext('2d') as CanvasRenderingContext2D;
  lctx.putImageData(img, 0, 0);
  ctx.drawImage(layer as CanvasImageSource, 0, 0);
}

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = C.frame;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = C.bgDark;
  ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
}

function button(ctx: CanvasRenderingContext2D, b: typeof RANKING_BTN, label: string): void {
  panel(ctx, b.x, b.y, b.w, b.h);
  drawText(ctx, label, b.x + b.w / 2, b.y + 6, C.lilac, 1, 'center');
}

function hit(b: typeof RANKING_BTN, x: number, y: number): boolean {
  return x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
}

/** Corta o texto para caber na largura (fonte de escala 1). */
function fit(text: string, maxW: number): string {
  let t = text;
  while (t.length > 1 && textWidth(t) > maxW) t = t.slice(0, -1);
  return t === text ? t : t.slice(0, -1) + '.';
}
