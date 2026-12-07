// "Mi zona": historial de rodadas, logros y medallas. Todo se guarda en el navegador (localStorage).
export interface RideRec {
  id: string; ts: number; mode: 'free' | 'workout' | 'race' | 'cup'; routeId: string; routeName: string; km: number;
  seconds: number; distanceM: number; gainM: number; avgW: number; maxW: number; avgHr: number; wkg: number;
  rank: number; of: number; done: boolean;
}
export interface ZoneData { rides: RideRec[]; ach: Record<string, number>; medals: { gold: number; silver: number; bronze: number }; rainbows: Record<string, number>; }
const KEY = 'rodillo.zone.v1';

export interface Achievement { id: string; name: string; desc: string; color: string; mark: string; }
const RAIN = 'linear-gradient(90deg,#e03030,#f08020,#f2d21b,#3fb84a,#3fa0e8,#8a4ad8)';
export const ACHIEVEMENTS: Achievement[] = [
  { id: 's20', name: 'SALIDA 20 KM', desc: 'completa 20 km', color: '#3fa84a', mark: '20' },
  { id: 's30', name: 'SALIDA 30 KM', desc: 'completa 30 km', color: '#d8742a', mark: '30' },
  { id: 's40', name: 'SALIDA 40 KM', desc: 'completa 40 km', color: '#c9a63a', mark: '40' },
  { id: 's50', name: 'SALIDA 50 KM', desc: 'completa 50 km', color: '#5a8ee0', mark: '50' },
  { id: 'rutina', name: 'RUTINA CUMPLIDA', desc: 'termina un entreno', color: '#d03fa0', mark: 'W' },
  { id: 'bronce', name: 'BRONCE', desc: 'tercero en carrera', color: '#c07a3a', mark: '3' },
  { id: 'plata', name: 'PLATA', desc: 'segundo en carrera', color: '#c0c4cc', mark: '2' },
  { id: 'oro', name: 'ORO', desc: 'gana una carrera', color: '#f2b81b', mark: '1' },
  { id: 'objeto', name: 'PRIMER OBJETO', desc: 'te toca un objeto', color: '#3fe05a', mark: '?' },
  { id: 'arco20', name: 'ARCOIRIS 20', desc: 'gana copa de 20 km', color: RAIN, mark: '20' },
  { id: 'arco30', name: 'ARCOIRIS 30', desc: 'gana copa de 30 km', color: RAIN, mark: '30' },
  { id: 'arco40', name: 'ARCOIRIS 40', desc: 'gana copa de 40 km', color: RAIN, mark: '40' },
  { id: 'arco50', name: 'ARCOIRIS 50', desc: 'gana copa de 50 km', color: RAIN, mark: '50' },
];

const empty = (): ZoneData => ({ rides: [], ach: {}, medals: { gold: 0, silver: 0, bronze: 0 }, rainbows: {} });
export function loadZone(): ZoneData {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { ...empty(), ...s, medals: { ...empty().medals, ...(s.medals ?? {}) } }; } catch { return empty(); }
}
function save(z: ZoneData) { try { localStorage.setItem(KEY, JSON.stringify(z)); } catch { /* sin espacio */ } }

/** Km de las rutas propias (gen-<mundo>-<km>.gpx); null para otras rutas. */
export const genKm = (file: string): number | null => { const m = /^gen-[a-z]+-(\d+)\.gpx$/.exec(file); return m ? +m[1] : null; };

/** Desbloquea un logro; devuelve su definicion solo si es nuevo. */
export function unlock(id: string): Achievement | null {
  const z = loadZone(); if (z.ach[id]) return null;
  z.ach[id] = Date.now(); save(z); return ACHIEVEMENTS.find((a) => a.id === id) ?? null;
}

export interface RideCtx { rec: RideRec; workoutDone: boolean; cupWonKm: number | null; }
/** Guarda la rodada y devuelve los logros nuevos. */
export function recordRide(c: RideCtx): Achievement[] {
  const z = loadZone(), r = c.rec, fresh: string[] = [];
  if (r.distanceM >= 300 && r.seconds >= 30) { z.rides.unshift(r); z.rides = z.rides.slice(0, 40); }
  const got = (id: string) => { if (!z.ach[id]) { z.ach[id] = Date.now(); fresh.push(id); } };
  const gk = genKm(r.routeId);
  if (r.mode !== 'workout' && r.done && gk && [20, 30, 40, 50].includes(gk)) got('s' + gk);
  if (r.mode === 'workout' && c.workoutDone) got('rutina');
  if (r.mode === 'race' && r.done) {
    if (r.rank === 1) { z.medals.gold++; got('oro'); } else if (r.rank === 2) { z.medals.silver++; got('plata'); } else if (r.rank === 3) { z.medals.bronze++; got('bronce'); }
  }
  if (c.cupWonKm) { z.rainbows[c.cupWonKm] = (z.rainbows[c.cupWonKm] ?? 0) + 1; got('arco' + c.cupWonKm); }
  save(z);
  return fresh.map((id) => ACHIEVEMENTS.find((a) => a.id === id)!).filter(Boolean);
}

export function totals(z: ZoneData) {
  const done = z.rides;
  return { rides: done.length, km: done.reduce((a, r) => a + r.distanceM, 0) / 1000, seconds: done.reduce((a, r) => a + r.seconds, 0), gain: done.reduce((a, r) => a + r.gainM, 0) };
}
