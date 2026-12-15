// Entrenamientos estructurados. Se generan a partir de: zona, duracion de la serie, duracion total y
// posicion dentro de la zona (0 = limite bajo, 1 = limite alto). Intensidades en fraccion del FTP.
export interface Step { label: string; kind: 'warmup' | 'work' | 'rest' | 'cooldown'; durationS: number; startPct: number; endPct: number; }
export interface Workout { id: string; name: string; steps: Step[]; totalS: number; reps: number; pct: number; spec: WorkoutSpec; }

export type ZoneId = 'z2' | 'z3' | 'z4' | 'z5';
export interface WorkoutSpec { zone: ZoneId; seriesMin: number; totalMin: number; pos: number; /** descanso entre series en min; 0 = automatico */ restMin: number; /** potencia de los descansos entre series (fraccion del FTP); 0 = 50 % */ restPct?: number; }

// Limites de cada zona (Coggan) como fraccion del FTP.
export const ZONES: Record<ZoneId, { name: string; short: string; lo: number; hi: number }> = {
  z2: { name: 'Z2 Resistencia', short: 'Z2', lo: 0.56, hi: 0.75 },
  z3: { name: 'Z3 Tempo', short: 'Z3', lo: 0.76, hi: 0.9 },
  z4: { name: 'Z4 Umbral', short: 'Z4', lo: 0.91, hi: 1.05 },
  z5: { name: 'Z5 VO2max', short: 'Z5', lo: 1.06, hi: 1.2 },
};
export const SERIES_MIN = [3, 4, 5, 6, 7, 8, 10, 12];
export const TOTAL_MIN = [30, 45, 60, 75, 90, 105, 120];
export const REST_MIN = [0, 1, 2, 3, 4, 5, 6, 8, 10];
export const REST_PCT = [0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75];
export const defaultSpec: WorkoutSpec = { zone: 'z3', seriesMin: 5, totalMin: 60, pos: 0.5, restMin: 3, restPct: 0.5 };

/** Intensidad (fraccion del FTP) para una posicion dentro de la zona. */
export const pctAt = (zone: ZoneId, pos: number) => ZONES[zone].lo + (ZONES[zone].hi - ZONES[zone].lo) * Math.max(0, Math.min(1, pos));
/** Descanso entre series (s): corto en las zonas bajas, proporcional a la serie en las altas. */
function restFor(zone: ZoneId, workS: number): number {
  if (zone === 'z2' || zone === 'z3') return workS >= 420 ? 180 : 120;
  return Math.max(120, Math.min(300, Math.round(workS * 0.5 / 30) * 30));
}

export function buildWorkout(spec: WorkoutSpec): Workout {
  const workS = spec.seriesMin * 60, restS = spec.restMin > 0 ? spec.restMin * 60 : restFor(spec.zone, workS), pct = pctAt(spec.zone, spec.pos);
  let warm = 300, cool = 240;
  const main = Math.max(workS, spec.totalMin * 60 - warm - cool);
  const reps = Math.max(1, Math.floor((main + restS) / (workS + restS)));
  const used = reps * workS + (reps - 1) * restS, left = Math.max(0, main - used);
  const extraWarm = Math.floor((left * 0.6) / 10) * 10;
  warm += extraWarm; cool += left - extraWarm; // el tiempo sobrante alarga calentamiento y vuelta a la calma
  const steps: Step[] = [{ label: 'Calentamiento', kind: 'warmup', durationS: warm, startPct: 0.45, endPct: 0.7 }];
  for (let i = 1; i <= reps; i++) {
    steps.push({ label: `Serie ${i}/${reps}`, kind: 'work', durationS: workS, startPct: pct, endPct: pct });
    if (i < reps) steps.push({ label: 'Recuperación', kind: 'rest', durationS: restS, startPct: spec.restPct || 0.5, endPct: spec.restPct || 0.5 });
  }
  steps.push({ label: 'Enfriamiento', kind: 'cooldown', durationS: cool, startPct: 0.55, endPct: 0.4 });
  const totalS = steps.reduce((s, x) => s + x.durationS, 0);
  return { id: `${spec.zone}-${spec.seriesMin}-${spec.totalMin}-${spec.pos.toFixed(2)}-${spec.restMin}-${spec.restPct || 0.5}`, name: `${ZONES[spec.zone].name} · ${reps}×${spec.seriesMin} min`, steps, totalS, reps, pct, spec };
}

/** Estado del entrenamiento en el instante t (s). null si ha terminado. */
export function stepAt(w: Workout, t: number): { step: Step; index: number; inStep: number; pct: number } | null {
  let acc = 0;
  for (let i = 0; i < w.steps.length; i++) {
    const s = w.steps[i];
    if (t < acc + s.durationS) {
      const inStep = t - acc;
      return { step: s, index: i, inStep, pct: s.startPct + (s.endPct - s.startPct) * (inStep / s.durationS) };
    }
    acc += s.durationS;
  }
  return null;
}
