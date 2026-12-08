// Entrenamientos propios cargados desde fichero: Zwift (.zwo), TrainerRoad/CompuTrainer (.mrc potencia en % del FTP, .erg en vatios).
import { buildWorkout, defaultSpec, type Step, type Workout } from './workouts';
import { app, specOf } from './state';

const MAX_S = 8 * 3600, MAX_STEPS = 600;
const num = (s: string | undefined, d = 0) => { const v = parseFloat(s ?? ''); return isFinite(v) ? v : d; };
const attrs = (tag: string) => { const o: Record<string, string> = {}; for (const m of tag.matchAll(/([A-Za-z_]+)\s*=\s*"([^"]*)"/g)) o[m[1].toLowerCase()] = m[2]; return o; };
const kindOf = (pct: number): Step['kind'] => (pct < 0.62 ? 'rest' : 'work');

function finish(name: string, steps: Step[]): Workout {
  steps = steps.filter((s) => s.durationS >= 1 && isFinite(s.startPct) && isFinite(s.endPct)).map((s) => ({ ...s, durationS: Math.round(s.durationS), startPct: Math.max(0.2, Math.min(2, s.startPct)), endPct: Math.max(0.2, Math.min(2, s.endPct)) }));
  if (!steps.length) throw new Error('el fichero no tiene pasos de potencia');
  if (steps.length > MAX_STEPS) throw new Error('demasiados pasos');
  const totalS = steps.reduce((a, s) => a + s.durationS, 0);
  if (totalS > MAX_S) throw new Error('dura mas de 8 horas');
  const work = steps.filter((s) => s.kind === 'work'), pct = work.length ? work.reduce((a, s) => a + (s.startPct + s.endPct) / 2, 0) / work.length : 0.7;
  return { id: 'file-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) + '-' + totalS, name: name.slice(0, 40), steps, totalS, reps: work.length, pct, spec: { ...defaultSpec } };
}

/** Zwift .zwo (XML). La potencia ya viene como fraccion del FTP. */
export function parseZwo(text: string, fallbackName: string): Workout {
  const name = (/<name>([\s\S]*?)<\/name>/i.exec(text)?.[1] ?? fallbackName).replace(/<!\[CDATA\[|\]\]>/g, '').trim() || fallbackName;
  const body = /<workout>([\s\S]*?)<\/workout>/i.exec(text)?.[1] ?? text, steps: Step[] = [];
  for (const m of body.matchAll(/<(Warmup|Cooldown|Ramp|SteadyState|IntervalsT|FreeRide|MaxEffort)\b([^>]*?)\/?>/gi)) {
    const t = m[1].toLowerCase(), a = attrs(m[2]), dur = num(a.duration);
    if (t === 'warmup' || t === 'cooldown' || t === 'ramp') { const lo = num(a.powerlow, t === 'cooldown' ? 0.6 : 0.4), hi = num(a.powerhigh, t === 'cooldown' ? 0.4 : 0.7); steps.push({ label: t === 'warmup' ? 'Calentamiento' : t === 'cooldown' ? 'Enfriamiento' : 'Rampa', kind: t === 'ramp' ? kindOf((lo + hi) / 2) : t, durationS: dur, startPct: lo, endPct: hi }); }
    else if (t === 'steadystate') { const p = num(a.power, 0.6); steps.push({ label: 'Pedalea', kind: kindOf(p), durationS: dur, startPct: p, endPct: p }); }
    else if (t === 'freeride') steps.push({ label: 'Libre', kind: 'rest', durationS: dur, startPct: 0.55, endPct: 0.55 });
    else if (t === 'maxeffort') steps.push({ label: 'Maximo', kind: 'work', durationS: dur, startPct: 1.3, endPct: 1.3 });
    else { // IntervalsT: Repeat × (On + Off)
      const n = Math.max(1, Math.min(100, Math.round(num(a.repeat, 1)))), on = num(a.onduration), off = num(a.offduration), pOn = num(a.onpower, 1), pOff = num(a.offpower, 0.5);
      for (let i = 1; i <= n; i++) { steps.push({ label: `Serie ${i}/${n}`, kind: 'work', durationS: on, startPct: pOn, endPct: pOn }); if (off > 0) steps.push({ label: 'Recuperación', kind: 'rest', durationS: off, startPct: pOff, endPct: pOff }); }
    }
  }
  return finish(name, steps);
}

/** MRC (potencia en % del FTP) o ERG (vatios; se convierten con tu FTP actual). Puntos tiempo(min)-valor; entre dos puntos se interpola. */
export function parseMrcErg(text: string, fallbackName: string, ftp: number): Workout {
  const lines = text.split(/\r?\n/).map((l) => l.trim()), di = lines.findIndex((l) => /^\[COURSE DATA\]/i.test(l));
  if (di < 0) throw new Error('formato MRC/ERG no reconocido');
  const header = lines.slice(0, di).join('\n'), watts = /WATTS/i.test(header) && !/PERCENT/i.test(header);
  const name = /^\s*DESCRIPTION\s*=\s*(.+)$/im.exec(header)?.[1]?.trim() || fallbackName;
  const pts: [number, number][] = [];
  for (const l of lines.slice(di + 1)) { if (l.startsWith('[')) break; const p = l.split(/[\s,;]+/).map(Number); if (p.length >= 2 && isFinite(p[0]) && isFinite(p[1])) pts.push([p[0] * 60, watts ? p[1] / ftp : p[1] / 100]); }
  const steps: Step[] = [];
  for (let i = 1; i < pts.length; i++) { const [t0, v0] = pts[i - 1], [t1, v1] = pts[i], d = t1 - t0; if (d > 0) steps.push({ label: v0 === v1 ? 'Pedalea' : 'Rampa', kind: kindOf((v0 + v1) / 2), durationS: d, startPct: v0, endPct: v1 }); }
  return finish(name, steps);
}

export function parseWorkoutFile(text: string, filename: string, ftp: number): Workout {
  const base = filename.replace(/\.[^.]+$/, ''), ext = filename.split('.').pop()?.toLowerCase();
  if (ext === 'zwo' || /<workout_file/i.test(text)) return parseZwo(text, base);
  if (ext === 'mrc' || ext === 'erg' || /\[COURSE DATA\]/i.test(text)) return parseMrcErg(text, base, ftp);
  throw new Error('formato no soportado (usa .zwo, .mrc o .erg)');
}

// ---- entreno propio guardado en el navegador ----
const KEY = 'rodillo.wofile';
let cached: Workout | null | undefined;
export function setCustomWorkout(w: Workout | null) { cached = w; if (w) localStorage.setItem(KEY, JSON.stringify(w)); else localStorage.removeItem(KEY); }
export function customWorkout(): Workout | null {
  if (cached === undefined) { try { const w = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Workout | null; cached = w && Array.isArray(w.steps) && w.steps.length ? w : null; } catch { cached = null; } }
  return cached;
}
/** El entreno que toca: el del fichero si esta elegido y cargado, y si no el generado por zona. */
export function activeWorkout(): Workout { return (app.wfile && customWorkout()) || buildWorkout(specOf()); }
