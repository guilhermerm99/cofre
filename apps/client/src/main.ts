import { ApiClient } from './api';
import { Sfx } from './audio';
import { initDiscord } from './discord';
import { bindInput } from './input';
import { App } from './screens';
import type { Services } from './services';

const W = 320, H = 240;

export function boot(services: Services | null, notice: string | null = null): void {
  const view = document.getElementById('screen') as HTMLCanvasElement;
  const viewCtx = view.getContext('2d')!;
  const low = document.createElement('canvas');
  low.width = W;
  low.height = H;
  const lowCtx = low.getContext('2d')!;

  const app = new App(lowCtx, new Sfx(), services, notice);
  if (import.meta.env.DEV) (window as unknown as { __app: App }).__app = app;
  let scale = 1, ox = 0, oy = 0;
  let scanlines: CanvasPattern | null = null;

  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    view.width = Math.round(window.innerWidth * dpr);
    view.height = Math.round(window.innerHeight * dpr);
    scale = Math.max(1, Math.floor(Math.min(view.width / W, view.height / H)));
    ox = Math.floor((view.width - W * scale) / 2);
    oy = Math.floor((view.height - H * scale) / 2);
    scanlines = makeScanlines(viewCtx, scale);
  };
  resize();
  window.addEventListener('resize', resize);

  bindInput(view, (cx, cy) => {
    const r = view.getBoundingClientRect();
    const px = ((cx - r.left) / r.width) * view.width;
    const py = ((cy - r.top) / r.height) * view.height;
    return [(px - ox) / scale, (py - oy) / scale];
  }, (x, y) => app.press(x, y));

  let last = performance.now();
  const frame = (t: number) => {
    app.update((t - last) / 1000);
    last = t;
    app.render();
    viewCtx.imageSmoothingEnabled = false;
    viewCtx.fillStyle = '#160b0b';
    viewCtx.fillRect(0, 0, view.width, view.height);
    viewCtx.drawImage(low, ox, oy, W * scale, H * scale);
    if (scanlines) {
      viewCtx.fillStyle = scanlines;
      viewCtx.fillRect(ox, oy, W * scale, H * scale);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Faixas horizontais escuras, uma por linha lógica, imitando um CRT. */
function makeScanlines(ctx: CanvasRenderingContext2D, scale: number): CanvasPattern | null {
  if (scale < 2) return null;
  const tile = document.createElement('canvas');
  tile.width = 1;
  tile.height = scale;
  const t = tile.getContext('2d')!;
  t.fillStyle = 'rgba(0,0,0,0.22)';
  t.fillRect(0, scale - Math.max(1, Math.floor(scale / 3)), 1, Math.max(1, Math.floor(scale / 3)));
  return ctx.createPattern(tile, 'repeat');
}

async function start(): Promise<void> {
  try {
    const session = await initDiscord();
    boot(session ? new ApiClient({ token: session.token, reauth: session.reauth }) : null);
  } catch (e) {
    console.error('login no Discord falhou', e);
    boot(null, 'SEM RANKING: ERRO NO LOGIN');
  }
}

void start();
