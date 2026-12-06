// Importacion de GPX: lectura, remuestreo, suavizado de altitud y limite de pendiente.
// Objetivo: rutas reales que se puedan pedalear, sin picos falsos del 20-30 % por ruido en la altitud.
import type { Course } from './course';

export interface TrackPoint { lat: number; lon: number; ele: number; }
export interface ProcessOptions { maxGrade: number; /* fraccion; Infinity = fiel */ smoothM: number; }
export const defaultOptions: ProcessOptions = { maxGrade: 0.12, smoothM: 100 };
export interface ProcessedRoute { course: Course; stats: RouteStats; }
export interface RouteStats { km: number; gainM: number; rawMaxGrade: number; maxGrade: number; adjustedPct: number; }

const STEP = 10; // m entre muestras
const LATERAL_LOWPASS_M = 300;
const LATERAL_MAX = 60;

export function parseGpx(text: string): { name: string; points: TrackPoint[] } {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('GPX no válido');
  let nodes = Array.from(doc.getElementsByTagName('trkpt'));
  if (!nodes.length) nodes = Array.from(doc.getElementsByTagName('rtept'));
  const points = nodes.map((n) => ({
    lat: parseFloat(n.getAttribute('lat') ?? 'NaN'),
    lon: parseFloat(n.getAttribute('lon') ?? 'NaN'),
    ele: parseFloat(n.getElementsByTagName('ele')[0]?.textContent ?? 'NaN'),
  })).filter((p) => isFinite(p.lat) && isFinite(p.lon));
  if (points.length < 2) throw new Error('El GPX no contiene una ruta con puntos suficientes');
  const name = doc.getElementsByTagName('name')[0]?.textContent?.trim() || 'Ruta GPX';
  return { name, points };
}

const rad = Math.PI / 180;
function haversine(a: TrackPoint, b: TrackPoint) {
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/** Media movil con ventana que se estrecha en los bordes. */
function smooth(a: number[], hw: number, passes = 2): number[] {
  let cur = a;
  for (let p = 0; p < passes; p++) {
    const out = new Array<number>(cur.length);
    for (let i = 0; i < cur.length; i++) {
      const w = Math.min(hw, i, cur.length - 1 - i);
      let s = 0; for (let k = i - w; k <= i + w; k++) s += cur[k];
      out[i] = s / (2 * w + 1);
    }
    cur = out;
  }
  return cur;
}

/** Reparte los picos de pendiente entre los tramos vecinos conservando el desnivel total. */
export function capGrades(g: number[], cap: number): number[] {
  const out = g.slice();
  if (!isFinite(cap)) return out;
  for (let pass = 0; pass < 600; pass++) {
    let any = false;
    const hw = 2 + Math.floor(pass / 25);
    for (let i = 0; i < out.length; i++) {
      if (Math.abs(out[i]) <= cap) continue;
      any = true;
      const lo = Math.max(0, i - hw), hi = Math.min(out.length - 1, i + hw);
      let s = 0; for (let k = lo; k <= hi; k++) s += out[k];
      const m = s / (hi - lo + 1);
      for (let k = lo; k <= hi; k++) out[k] = m;
    }
    if (!any) return out;
  }
  return out.map((v) => Math.max(-cap, Math.min(cap, v))); // ultimo recurso en bordes
}

export function processTrack(name: string, pts: TrackPoint[], opt: ProcessOptions = defaultOptions): ProcessedRoute {
  // distancia acumulada, descartando puntos casi duplicados
  const P: TrackPoint[] = [pts[0]]; const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const d = haversine(P[P.length - 1], pts[i]);
    if (d < 0.5) continue;
    P.push(pts[i]); cum.push(cum[cum.length - 1] + d);
  }
  const total = cum[cum.length - 1];
  if (P.length < 2 || total < 100) throw new Error('La ruta es demasiado corta');
  const lat0 = P[0].lat, lon0 = P[0].lon, kx = Math.cos(lat0 * rad) * 111320, ky = 110540;
  const hasEle = P.some((p) => isFinite(p.ele) && p.ele !== 0);

  const n = Math.floor(total / STEP) + 1;
  const xs: number[] = [], ys: number[] = [], es: number[] = [], las: number[] = [], los: number[] = [];
  let j = 0, lastEle = P.find((p) => isFinite(p.ele))?.ele ?? 0;
  for (let i = 0; i < n; i++) {
    const d = i * STEP;
    while (j < P.length - 2 && cum[j + 1] < d) j++;
    const t = Math.min(1, Math.max(0, (d - cum[j]) / (cum[j + 1] - cum[j])));
    const a = P[j], b = P[j + 1];
    las.push(a.lat + (b.lat - a.lat) * t); los.push(a.lon + (b.lon - a.lon) * t);
    xs.push((a.lon + (b.lon - a.lon) * t - lon0) * kx);
    ys.push((a.lat + (b.lat - a.lat) * t - lat0) * ky);
    const ea = isFinite(a.ele) ? a.ele : lastEle, eb = isFinite(b.ele) ? b.ele : ea;
    lastEle = ea + (eb - ea) * t; es.push(hasEle ? lastEle : 0);
  }

  // altitud: suavizado y limite de pendiente
  const sm = smooth(es, Math.max(1, Math.round(opt.smoothM / STEP / 2)));
  const g0 = sm.slice(1).map((e, i) => (e - sm[i]) / STEP);
  const g1 = capGrades(g0, opt.maxGrade);
  const ele = [0]; for (const g of g1) ele.push(ele[ele.length - 1] + g * STEP);
  let gain = 0; for (let i = 1; i < ele.length; i++) gain += Math.max(0, ele[i] - ele[i - 1]);
  const maxAbs = (a: number[]) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const adjusted = g0.filter((v, i) => Math.abs(v - g1[i]) > 0.005).length / g0.length;

  // lateral: desvio del trazado respecto a su tendencia suave (curvas visibles sin que el mundo gire)
  const hwL = Math.round(LATERAL_LOWPASS_M / STEP);
  const ax = smooth(xs, hwL, 1), ay = smooth(ys, hwL, 1);
  const lat = xs.map((x, i) => {
    const a = Math.max(0, i - 5), b = Math.min(n - 1, i + 5);
    let tx = ax[b] - ax[a], ty = ay[b] - ay[a]; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L;
    const v = (x - ax[i]) * ty + (ys[i] - ay[i]) * -tx; // componente hacia la derecha
    return Math.max(-LATERAL_MAX, Math.min(LATERAL_MAX, v));
  });
  const latS = smooth(lat, 2, 2);

  const at = (arr: number[]) => (d: number) => {
    const f = Math.min(arr.length - 1, Math.max(0, d / STEP)), i = Math.floor(f);
    return i >= arr.length - 1 ? arr[arr.length - 1] : arr[i] + (arr[i + 1] - arr[i]) * (f - i);
  };
  const stats: RouteStats = { km: total / 1000, gainM: gain, rawMaxGrade: maxAbs(g0), maxGrade: maxAbs(g1), adjustedPct: adjusted };
  const course: Course = {
    name, length: (n - 1) * STEP, elevation: at(ele), lateral: at(latS), track: { xs, ys, step: STEP }, geo: { lat: las, lon: los, step: STEP }, baseElevation: hasEle ? (P.find((p) => isFinite(p.ele))?.ele ?? 0) : 0,
    info: `${stats.km.toFixed(1)} km · +${Math.round(gain)} m · pend. máx ${(stats.maxGrade * 100).toFixed(1)} %`,
  };
  return { course, stats };
}
