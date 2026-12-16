import { ApiClient } from './api';
import { Sfx } from './audio';
import { initDiscord, type DiscordSession } from './discord';
import { RoomClient, type RosterEntry } from './room';
import { bindInput } from './input';
import { App } from './screens';
import type { Services } from './services';
import { fitViewport, type Viewport } from './viewport';

const W = 320, H = 240;

export function boot(services: Services | null, notice: string | null = null, onReady?: (app: App) => void): void {
  const view = document.getElementById('screen') as HTMLCanvasElement;
  const viewCtx = view.getContext('2d')!;
  const low = document.createElement('canvas');
  low.width = W;
  low.height = H;
  const lowCtx = low.getContext('2d')!;

  const app = new App(lowCtx, new Sfx(), services, notice);
  if (import.meta.env.DEV) (window as unknown as { __app: App }).__app = app;
  onReady?.(app);
  let vp: Viewport = fitViewport(W, H);

  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    view.width = Math.round(window.innerWidth * dpr);
    view.height = Math.round(window.innerHeight * dpr);
    vp = fitViewport(view.width, view.height);
  };
  resize();
  window.addEventListener('resize', resize);

  bindInput(view, (cx, cy) => {
    const r = view.getBoundingClientRect();
    const px = ((cx - r.left) / r.width) * view.width;
    const py = ((cy - r.top) / r.height) * view.height;
    return [((px - vp.x) / vp.width) * W, ((py - vp.y) / vp.height) * H];
  }, (x, y) => app.press(x, y));

  let last = performance.now();
  const frame = (t: number) => {
    app.update((t - last) / 1000);
    last = t;
    app.render();
    viewCtx.imageSmoothingEnabled = false;
    viewCtx.fillStyle = '#3b0c14';
    viewCtx.fillRect(0, 0, view.width, view.height);
    viewCtx.drawImage(low, vp.x, vp.y, vp.width, vp.height);
    drawScanlines(viewCtx, vp);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Uma faixa escura no pé de cada linha lógica, imitando um CRT (só quando a escala permite). */
function drawScanlines(ctx: CanvasRenderingContext2D, vp: Viewport): void {
  if (vp.scale < 2) return;
  const lineH = Math.max(1, Math.round(vp.scale / 3));
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let row = 1; row <= H; row++) {
    const y = vp.y + Math.round((row * vp.height) / H) - lineH;
    ctx.fillRect(vp.x, y, vp.width, lineH);
  }
}

/** Código curto do erro de login, só com caracteres que a fonte bitmap desenha. */
function loginErrorCode(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'object' && e && 'code' in e ? `RPC ${String((e as { code: unknown }).code)}` : String(e);
  return raw.toUpperCase().normalize('NFD').replace(/[^A-Z0-9 :.\-\/]/g, '').slice(0, 34) || 'ERRO NO LOGIN';
}

/** Conecta na sala da call; falhas só deixam o placar vazio. */
function joinRoom(app: App, api: ApiClient, session: DiscordSession): void {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  const room = new RoomClient({
    getTicket: () => api.roomTicket(session.instanceId),
    url: (t) => `${scheme}://${location.host}/.proxy/api/room/${encodeURIComponent(session.instanceId)}/ws?ticket=${encodeURIComponent(t)}`,
    onRoster: (players: RosterEntry[]) => app.setRoster(players, session.userId),
  });
  app.setRoom(room);
  room.start();
}

async function start(): Promise<void> {
  try {
    const session = await initDiscord();
    if (!session) return boot(null);
    const api = new ApiClient({ token: session.token, reauth: session.reauth });
    boot(api, null, (app) => joinRoom(app, api, session));
  } catch (e) {
    console.error('login no Discord falhou', e);
    boot(null, `SEM RANKING: ${loginErrorCode(e)}`);
  }
}

void start();
