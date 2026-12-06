// Extras de carrera: metas volantes y premio de montaña, cajas sorpresa, viento, lluvia, fantasma y copa.
import { elevation } from './course';

// ---------- metas volantes y premio de montana ----------
export interface Checkpoint { d: number; kind: 'sprint' | 'kom'; label: string; order: string[]; warned: boolean; }
export const BONUS_M = [40, 25, 12]; // bonificacion en metros para los 3 primeros

export function buildCheckpoints(len: number): Checkpoint[] {
  if (!isFinite(len) || len < 12000) return [];
  const out: Checkpoint[] = [];
  const grade = (d: number) => (elevation(d + 20) - elevation(d - 20)) / 40;
  // metas volantes: punto lo mas llano cerca del 35 % (y del 70 % en rutas largas)
  const fr = len >= 35000 ? [0.33, 0.7] : [0.5];
  fr.forEach((f, i) => {
    let best = f * len, bg = 9;
    for (let d = f * len - 1500; d <= f * len + 1500; d += 50) { const g = Math.abs(grade(d)); if (g < bg) { bg = g; best = d; } }
    out.push({ d: best, kind: 'sprint', label: `META VOLANTE ${i + 1}`, order: [], warned: false });
  });
  // premio de montana: la cima mas alta (maximo local) entre el 15 % y el 90 %
  let top = -1, topE = -1e9;
  for (let d = len * 0.15; d < len * 0.9; d += 50) {
    const e = elevation(d);
    if (e > elevation(d - 600) + 15 && e > elevation(d + 600) + 15 && e > topE) { topE = e; top = d; }
  }
  if (top > 0) out.push({ d: top, kind: 'kom', label: 'PREMIO DE LA MONTAÑA', order: [], warned: false });
  return out.sort((a, b) => a.d - b.d);
}

// ---------- cajas sorpresa ----------
export type Prize = 'gel' | 'bidon' | 'viento';
export interface Item { d: number; lane: number; taken: boolean; }
export const PRIZES: Record<Prize, { name: string; desc: string }> = {
  gel: { name: 'GEL', desc: 'TURBO +50%' },
  bidon: { name: 'BIDON', desc: 'TURBO AL MAXIMO' },
  viento: { name: 'VIENTO DE COLA', desc: '+10% VELOCIDAD 12 S' },
};
export function buildItems(len: number): Item[] {
  const out: Item[] = []; if (!isFinite(len)) return out;
  for (let d = 1800; d < len - 1500; d += 2000 + Math.random() * 1200) out.push({ d, lane: (Math.random() - 0.5) * 3.2, taken: false });
  return out;
}
export const rollPrize = (): Prize => (['gel', 'gel', 'bidon', 'viento'] as Prize[])[Math.floor(Math.random() * 4)];

// ---------- viento y lluvia ----------
/** Viento de cara (+) o de cola (-) en m/s, por tramos largos y suaves. */
export function makeWind(): (d: number) => number {
  const a = Math.random() * 6.28, b = Math.random() * 6.28;
  return (d) => Math.max(-4, Math.min(4, 2.6 * Math.sin(d / 2300 + a) + 1.6 * Math.sin(d / 760 + b)));
}

// ---------- fantasma (tu mejor marca por ruta) ----------
export interface Ghost { time: number; d: number[]; } // d[i] = metros recorridos en el segundo i
const gkey = (route: string) => `rodillo.ghost.${route || 'loop'}`;
export function loadGhost(route: string): Ghost | null { try { const s = localStorage.getItem(gkey(route)); return s ? JSON.parse(s) : null; } catch { return null; } }
export function saveGhost(route: string, g: Ghost) { try { localStorage.setItem(gkey(route), JSON.stringify(g)); } catch { /* sin espacio */ } }
export function ghostAt(g: Ghost, t: number, len: number): number {
  const i = Math.floor(t); if (i >= g.d.length - 1) return len;
  return g.d[i] + (g.d[i + 1] - g.d[i]) * (t - i);
}

// ---------- copas: 4 carreras (una por mundo), se pueden dejar y retomar otro dia ----------
export const CUP_POINTS = [10, 8, 6, 4, 3, 2, 1];
export const CUP_WORLDS = ['PRADERA', 'OTOÑO', 'SOL', 'ALPES'];
/** Resultado de una carrera de la copa: clasificacion completa (id, nombre y tiempo). */
export interface CupRace { placings: { id: string; name: string; t: number }[]; date: number; }
export interface Cup {
  id: string; km: number; rivalPct: number; botIds: string[]; names: Record<string, string>; created: number;
  pts: Record<string, number>; results: CupRace[];
}
export const cupDone = (c: Cup) => c.results.length >= 4;
export const CUP_KEY = 'rodillo.cups.v1';
export function loadCups(): Cup[] { try { return JSON.parse(localStorage.getItem(CUP_KEY) ?? '[]'); } catch { return []; } }
export function saveCups(list: Cup[]) { try { localStorage.setItem(CUP_KEY, JSON.stringify(list)); } catch { /* sin espacio */ } }
export function newCup(km: number, rivalPct: number, botIds: string[]): Cup {
  const list = loadCups(), c: Cup = { id: Date.now().toString(36), km, rivalPct, botIds, names: {}, created: Date.now(), pts: {}, results: [] };
  list.push(c); saveCups(list); return c;
}
export const getCup = (id: string) => loadCups().find((c) => c.id === id) ?? null;
export function updateCup(c: Cup) { const l = loadCups(); const i = l.findIndex((x) => x.id === c.id); if (i >= 0) l[i] = c; else l.push(c); saveCups(l); }
export function deleteCup(id: string) { saveCups(loadCups().filter((c) => c.id !== id)); }
/** Anota una carrera terminada y reparte los puntos segun el puesto. */
export function recordCupRace(c: Cup, placings: { id: string; name: string; t: number }[]) {
  const sorted = [...placings].sort((a, b) => a.t - b.t);
  sorted.forEach((x, i) => { c.pts[x.id] = (c.pts[x.id] ?? 0) + (CUP_POINTS[i] ?? 0); c.names[x.id] = x.name; });
  c.results.push({ placings: sorted, date: Date.now() }); updateCup(c);
}
/** Clasificacion general ordenada (puntos; desempata el mejor puesto en la ultima carrera). */
export function cupTable(c: Cup) {
  const ids = Object.keys(c.pts);
  return ids.map((id) => ({ id, name: c.names[id] ?? id, pts: c.pts[id], pos: c.results.map((r) => r.placings.findIndex((p) => p.id === id) + 1) })).sort((a, b) => b.pts - a.pts);
}
/** Ruta de la carrera n de la copa para esa distancia (gen-<mundo>-<km>.gpx). */
export const cupRoute = (race: number, km: number) => `gen-${['pradera', 'otono', 'sol', 'alpes'][race]}-${km}.gpx`;
export const kmOfRoute = (file: string) => { const m = /-(\d+)\.gpx$/.exec(file); return m ? +m[1] : 30; };
