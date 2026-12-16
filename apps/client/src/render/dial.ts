import { angleDelta, PERFECT_FRACTION } from '@cofre/core';
import { C } from './palette';

export const DIAL_CX = 160;
export const DIAL_CY = 126;
export const DIAL_R = 84;

const RIM_W = 6;
const ZONE_OUTER = DIAL_R - RIM_W - 3;
const ZONE_INNER = ZONE_OUTER - 12;
const NEEDLE_LEN = DIAL_R - RIM_W - 18;
const HUB = 6;

export type DialView = {
  needle: number;
  zoneCentre: number | null;
  zoneWidth: number;
  flash: number; // 0..1
};

type RGB = readonly [number, number, number];

/**
 * Rasteriza o mostrador pixel a pixel em `img` (do tamanho do canvas lógico). Desenhar por pixel,
 * em vez de usar arc() do canvas, mantém as bordas duras de pixel art sem antialiasing.
 * Ângulos: 0° no topo, crescendo no sentido horário.
 */
export function drawDial(img: ImageData, v: DialView): void {
  const { data, width } = img;
  const r0 = DIAL_R + 2;
  const needleRad = (v.needle * Math.PI) / 180;
  const nx = Math.sin(needleRad), ny = -Math.cos(needleRad);
  const coreHalf = PERFECT_FRACTION * v.zoneWidth;

  for (let y = -r0; y <= r0; y++) {
    for (let x = -r0; x <= r0; x++) {
      const px = x + 0.5, py = y + 0.5;
      const d = Math.hypot(px, py);
      if (d > DIAL_R) continue;
      const ang = ((Math.atan2(px, -py) * 180) / Math.PI + 360) % 360;
      let col: RGB;

      if (d > DIAL_R - RIM_W) {
        // aro com chanfro: claro em cima à esquerda, escuro embaixo à direita
        const light = angleDelta(315, ang);
        col = Math.abs(light) < 100 ? C.rim : C.rimShade;
        if (d > DIAL_R - 1.2 || d < DIAL_R - RIM_W + 1) col = C.rimShade;
      } else {
        col = (y & 3) === 0 ? C.faceLine : C.face;
        // marcas a cada 30° junto ao aro
        const tickDelta = Math.abs(angleDelta(ang, Math.round(ang / 30) * 30));
        if (d > DIAL_R - RIM_W - 5 && tickDelta * (Math.PI / 180) * d < 0.9) col = C.tick;
        if (v.zoneCentre !== null && d <= ZONE_OUTER && d >= ZONE_INNER) {
          const dz = Math.abs(angleDelta(ang, v.zoneCentre));
          if (dz <= v.zoneWidth / 2) col = dz <= coreHalf ? C.zoneCore : C.zone;
        }
      }

      // ponteiro: segmento do centro até NEEDLE_LEN, com 3 px de espessura
      const along = px * nx + py * ny;
      if (along > 0 && along < NEEDLE_LEN) {
        const perp = Math.abs(px * ny - py * nx);
        if (perp < 1.6) col = perp < 0.8 ? C.needle : C.needleShade;
      }
      if (Math.abs(x) < HUB && Math.abs(y) < HUB) {
        col = Math.abs(x) < HUB - 2 && Math.abs(y) < HUB - 2 ? C.hubInner : C.hub;
      }

      if (v.flash > 0 && d <= DIAL_R - RIM_W) col = mix(col, C.flash, 0.45 * v.flash);

      const i = ((DIAL_CY + y) * width + (DIAL_CX + x)) * 4;
      data[i] = col[0]; data[i + 1] = col[1]; data[i + 2] = col[2]; data[i + 3] = 255;
    }
  }
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
