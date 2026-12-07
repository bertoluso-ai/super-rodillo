// Objetos al estilo Mario Kart: cada 2 km hay un sorteo entre los participantes. Dos objetos para acelerarte
// (jeringa, cafeina) y dos para frenar a un rival (chincheta, pajara). Cada efecto dura un minuto.
import { powerRequired, type RiderConfig } from './physics';

export type ItemId = 'jeringa' | 'cafeina' | 'chincheta' | 'pajara';
export interface ItemDef { id: ItemId; name: string; mul: number; good: boolean; weight: number; }
export const EFFECT_S = 60;
export const ITEMS: Record<ItemId, ItemDef> = {
  jeringa: { id: 'jeringa', name: 'JERINGA', mul: 1.4, good: true, weight: 20 },
  cafeina: { id: 'cafeina', name: 'CAFEINA', mul: 1.2, good: true, weight: 30 },
  chincheta: { id: 'chincheta', name: 'CHINCHETA', mul: 0.8, good: false, weight: 30 },
  pajara: { id: 'pajara', name: 'PAJARA', mul: 0.6, good: false, weight: 20 },
};
export const ITEM_ORDER: ItemId[] = ['jeringa', 'cafeina', 'chincheta', 'pajara'];

/** Puntos de sorteo: uno cada 2 km (el primero a los 2 km, ninguno en el ultimo kilometro). */
export interface Gate { d: number; lane: number; taken: boolean; }
export function buildGates(len: number): Gate[] {
  const out: Gate[] = []; if (!isFinite(len)) return out;
  for (let d = 2000; d <= len - 1000; d += 2000) out.push({ d, lane: (Math.random() - 0.5) * 3.2, taken: false });
  return out;
}

export function rollItem(): ItemId {
  const tot = ITEM_ORDER.reduce((a, k) => a + ITEMS[k].weight, 0); let x = Math.random() * tot;
  for (const k of ITEM_ORDER) { x -= ITEMS[k].weight; if (x <= 0) return k; }
  return 'cafeina';
}

export interface Contender { id: string; name: string; d: number; }
export interface Draw { item: ItemId; winner: Contender; target: Contender | null; }
/** Sortea objeto y ganador entre los participantes. Los objetos malos van al corredor que tiene justo delante
 *  (si el ganador va primero, al segundo): frenan a un rival, nunca al que los lanza. */
export function draw(all: Contender[]): Draw {
  const item = rollItem(), winner = all[Math.floor(Math.random() * all.length)];
  if (ITEMS[item].good) return { item, winner, target: null };
  const sorted = [...all].sort((a, b) => b.d - a.d), i = sorted.findIndex((c) => c.id === winner.id);
  const target = sorted[i > 0 ? i - 1 : 1] ?? null;
  return { item, winner, target };
}

/** Velocidad que corresponde a tener `k` veces la potencia que pedalea ahora a esa velocidad (misma pendiente y viento). */
export function itemSpeed(v: number, k: number, grade: number, cfg: RiderConfig, wind: number): number {
  if (k === 1) return v;
  const p = powerRequired(v, grade, cfg, wind);
  if (p < 5) return v * (1 + (k - 1) * 0.25); // cuesta abajo o rodando solo: efecto suave
  const target = p * k; let lo = 0, hi = Math.max(v * 2.2, 3);
  for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (powerRequired(mid, grade, cfg, wind) < target) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// ---------- iconos 16x16 dibujados con rectangulos ----------
const cache = new Map<string, HTMLCanvasElement>();
type R = [string, number, number, number, number];
const ART: Record<ItemId | 'misterio', R[]> = {
  jeringa: [['#000', 5, 5, 8, 7], ['#fff', 6, 6, 6, 5], ['#3fe05a', 7, 7, 4, 3], ['#bbb', 1, 4, 2, 9], ['#bbb', 3, 8, 3, 2], ['#000', 4, 4, 1, 9], ['#ccc', 13, 8, 3, 2], ['#000', 5, 4, 8, 1]],
  cafeina: [['#000', 2, 6, 10, 8], ['#fff', 3, 7, 8, 6], ['#6b3a1a', 3, 7, 8, 3], ['#000', 12, 8, 3, 5], ['#fff', 12, 9, 2, 3], ['#e8e8f0', 5, 3, 1, 2], ['#e8e8f0', 8, 2, 1, 3]],
  chincheta: [['#000', 3, 2, 10, 4], ['#e03030', 4, 3, 8, 2], ['#ff8a8a', 5, 3, 2, 1], ['#000', 5, 5, 6, 3], ['#c02020', 6, 5, 4, 2], ['#000', 7, 7, 2, 6], ['#ccc', 7, 8, 1, 4], ['#000', 7, 13, 2, 2]],
  pajara: [['#000', 3, 5, 9, 7], ['#c8a060', 4, 6, 7, 5], ['#000', 10, 3, 5, 6], ['#c8a060', 11, 4, 3, 4], ['#f08020', 14, 5, 2, 2], ['#000', 12, 5, 1, 1], ['#8a6a3a', 5, 7, 4, 2], ['#8a6a3a', 1, 7, 3, 2], ['#f08020', 6, 12, 1, 3], ['#f08020', 9, 12, 1, 3]],
  misterio: [['#000', 3, 2, 10, 12], ['#f2c61b', 4, 3, 8, 10], ['#000', 6, 5, 4, 1], ['#000', 9, 6, 1, 2], ['#000', 7, 8, 2, 1], ['#000', 7, 10, 2, 1]],
};
export function itemIcon(id: ItemId | 'misterio'): HTMLCanvasElement {
  let c = cache.get(id); if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d')!;
  for (const [col, x, y, w, h] of ART[id]) { g.fillStyle = col; g.fillRect(x, y, w, h); }
  cache.set(id, c); return c;
}
