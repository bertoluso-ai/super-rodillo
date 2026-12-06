// Sprites de pixel art generados por codigo: ciclista visto por detras (con animacion y inclinacion)
// y retratos para el selector. Estilo 16 bits: pocos colores y contorno oscuro.
import type { RiderDef } from './riders';

export const SPRITE_W = 32, SPRITE_H = 40;
const css = (n: number) => '#' + n.toString(16).padStart(6, '0');
const shade = (n: number, k: number) => { const f = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * k))); return (f(16) << 16) | (f(8) << 8) | f(0); };

class Px {
  c = document.createElement('canvas'); g: CanvasRenderingContext2D;
  constructor(w: number, h: number) { this.c.width = w; this.c.height = h; this.g = this.c.getContext('2d', { willReadFrequently: true })!; }
  r(x: number, y: number, w: number, h: number, col: number) { this.g.fillStyle = css(col); this.g.fillRect(x, y, w, h); }
  /** Contorno oscuro de 1 px alrededor de lo dibujado. */
  outline(col = 0x14101c) {
    const { width: W, height: H } = this.c, img = this.g.getImageData(0, 0, W, H), d = img.data, src = new Uint8ClampedArray(d);
    const a = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : src[(y * W + x) * 4 + 3]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (a(x, y) || !(a(x - 1, y) || a(x + 1, y) || a(x, y - 1) || a(x, y + 1))) continue;
      const i = (y * W + x) * 4; d[i] = (col >> 16) & 255; d[i + 1] = (col >> 8) & 255; d[i + 2] = col & 255; d[i + 3] = 255;
    }
    this.g.putImageData(img, 0, 0);
  }
}

/** Dibuja el dibujo del maillot en un rectangulo (x,y,w,h). */
function jerseyPattern(p: Px, r: RiderDef, x: number, y: number, w: number, h: number) {
  p.r(x, y, w, h, r.jersey);
  const a = r.accent, b = r.accent2 ?? r.accent;
  switch (r.pattern) {
    case 'band': p.r(x, y + Math.floor(h * 0.35), w, 2, a); if (r.accent2) p.r(x, y + Math.floor(h * 0.35) + 2, w, 1, b); break;
    case 'hoops': p.r(x, y + 1, w, 1, a); p.r(x, y + 4, w, 1, a); p.r(x, y + 7, w, 1, a); break;
    case 'split': p.r(x + Math.floor(w / 2), y, Math.ceil(w / 2), h, a); break;
    case 'mondrian': p.r(x + 1, y + 1, 3, 3, 0xd8262b); p.r(x + w - 4, y + 4, 3, 3, 0x1f4fb0); p.r(x + 2, y + 6, 2, 3, 0xf2d21b); p.r(x + Math.floor(w / 2), y, 1, h, 0x1c1c1c); break;
  }
}

/** Ciclista de espaldas. frame 0..3 = fase del pedaleo; lean -1/0/1 = inclinacion en curva. */
export function riderSprite(r: RiderDef, frame: number, lean: number): HTMLCanvasElement {
  const p = new Px(SPRITE_W, SPRITE_H), L = lean, cx = 16;
  const ph = (frame / 4) * Math.PI * 2;
  // rueda trasera (vista desde detras: tira estrecha) y sillin
  const wx = cx - 2 + L;
  p.r(wx, 25 - 0, 4, 14, 0x242430); p.r(wx + 1, 26, 2, 12, 0x6a6a78);
  p.r(cx - 3 + Math.round(L / 2), 22, 6, 3, 0x22222c);
  // piernas: muslo (pantalon) + pantorrilla (piel) + zapato; fases opuestas
  for (const s of [-1, 1]) {
    const phase = ph + (s > 0 ? Math.PI : 0), down = Math.round(3.5 + 3.5 * Math.sin(phase)); // 0..7
    const x = cx + s * 5 - 1 + Math.round(L / 2);
    p.r(x, 19, 3, 6, r.shorts);
    p.r(x, 25, 3, 2 + down, r.skin);
    p.r(x - (s > 0 ? 0 : 1), 27 + down, 4, 2, 0x202028);
  }
  // torso inclinado
  const tx = cx - 6 + L;
  p.r(tx + 1, 17, 10, 3, r.shorts);
  jerseyPattern(p, r, tx, 9, 12, 9);
  p.r(tx + 5, 17, 2, 1, shade(r.jersey, 0.75)); // costura
  p.r(tx + 2, 14, 3, 2, shade(r.jersey, 0.82)); p.r(tx + 7, 14, 3, 2, shade(r.jersey, 0.82)); // bolsillos
  // brazos y manillar
  for (const s of [-1, 1]) {
    const x = s < 0 ? tx - 2 : tx + 12;
    p.r(x, 10, 2, 5, r.jersey); p.r(x, 15, 2, 3, r.skin);
  }
  p.r(tx - 3, 18, 18, 2, 0x22222c);
  // cabeza vista desde detras: nuca con pelo, orejas y cuello
  const hx = cx - 3 + L;
  if (r.hairStyle === 'long' || r.sideburns) p.r(hx - 1, 5, 8, 6, r.hair);
  p.r(hx, 5, 6, 6, r.hairStyle === 'bald' ? r.skin : r.hair);
  p.r(hx - 1, 8, 1, 2, r.skin); p.r(hx + 6, 8, 1, 2, r.skin);
  p.r(hx + 1, 10, 4, 2, r.skin);
  if (r.head === 'helmet') { p.r(hx - 1, 2, 8, 5, r.headColor); p.r(hx + 1, 3, 1, 3, shade(r.headColor, 0.7)); p.r(hx + 4, 3, 1, 3, shade(r.headColor, 0.7)); p.r(hx - 1, 6, 8, 1, shade(r.headColor, 0.8)); }
  else { p.r(hx - 1, 3, 8, 3, r.headColor); p.r(hx - 1, 6, 8, 1, shade(r.headColor, 0.8)); }
  p.outline();
  return p.c;
}

/** Retrato frontal (32x32) para el selector. */
export function riderPortrait(r: RiderDef): HTMLCanvasElement {
  const p = new Px(32, 32);
  // hombros con maillot
  jerseyPattern(p, r, 5, 24, 22, 8);
  p.r(12, 24, 8, 2, shade(r.jersey, 0.8)); p.r(13, 22, 6, 3, r.skin);
  // cabeza
  const hx = 9, hw = 14;
  if (r.hairStyle === 'long') p.r(hx - 1, 8, hw + 2, 14, r.hair);
  p.r(hx, 7, hw, 15, r.skin);
  p.r(hx - 1, 12, 1, 4, shade(r.skin, 0.88)); p.r(hx + hw, 12, 1, 4, shade(r.skin, 0.88)); // orejas
  if (r.sideburns) { p.r(hx, 12, 2, 6, r.hair); p.r(hx + hw - 2, 12, 2, 6, r.hair); }
  // pelo
  if (r.hairStyle !== 'bald') { p.r(hx - 1, 6, hw + 2, 5, r.hair); if (r.hairStyle === 'curly') { p.r(hx - 2, 8, 2, 4, r.hair); p.r(hx + hw, 8, 2, 4, r.hair); } }
  // casco o gorra
  if (r.head === 'helmet') {
    p.r(hx - 2, 2, hw + 4, 8, r.headColor); p.r(hx - 2, 9, hw + 4, 1, shade(r.headColor, 0.78));
    for (const vx of [hx + 1, hx + 5, hx + 9]) p.r(vx, 3, 2, 5, shade(r.headColor, 0.65));
  } else {
    p.r(hx - 1, 3, hw + 2, 6, r.headColor); p.r(hx - 2, 8, hw + 4, 2, shade(r.headColor, 0.75)); p.r(hx + 3, 4, hw - 6, 1, shade(r.headColor, 1.15 > 1 ? 0.9 : 1));
  }
  // cara
  const eye = 0x1c1c24;
  if (r.glasses) { p.r(hx + 1, 12, 5, 3, 0x14141c); p.r(hx + hw - 6, 12, 5, 3, 0x14141c); p.r(hx + 6, 12, 2, 1, 0x14141c); p.r(hx + 2, 12, 1, 1, 0x6a8aa8); p.r(hx + hw - 5, 12, 1, 1, 0x6a8aa8); }
  else { p.r(hx + 3, 12, 2, 2, eye); p.r(hx + hw - 5, 12, 2, 2, eye); p.r(hx + 2, 10, 4, 1, r.hair); p.r(hx + hw - 6, 10, 4, 1, r.hair); }
  p.r(hx + 6, 15, 2, 2, shade(r.skin, 0.85)); // nariz
  p.r(hx + 4, 18, 6, 1, 0xa05050); // boca
  p.outline();
  return p.c;
}
