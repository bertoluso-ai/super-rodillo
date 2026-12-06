// Catalogo de rutas (public/routes) y GPX propio; aplica la ruta elegida al recorrido activo.
import { setCourse } from './course';
import { app } from './state';
import { themeFor } from './themes';
import { parseGpx, processTrack, defaultOptions, type TrackPoint } from './gpx';

export interface RouteEntry { name: string; file: string; theme?: string; short?: string; world?: number; }
export let catalog: RouteEntry[] = [];
const CUSTOM_KEY = 'rodillo.gpx.v1';
const cache = new Map<string, { name: string; points: TrackPoint[] }>();

export async function loadCatalog() {
  try { catalog = await (await fetch(import.meta.env.BASE_URL + 'routes/index.json')).json(); } catch { catalog = []; }
}
export function routeName(id = app.routeId): string {
  if (!id) return 'Bucle de ejemplo';
  if (id === 'custom') return cache.get('custom')?.name ?? readCustom()?.name ?? 'Mi GPX';
  return catalog.find((r) => r.file === id)?.name ?? id;
}
function readCustom() { try { const s = localStorage.getItem(CUSTOM_KEY); return s ? JSON.parse(s) as { name: string; points: TrackPoint[] } : null; } catch { return null; } }

export function setCustomGpx(text: string, fileName: string) {
  const t = parseGpx(text);
  if (t.name === 'Ruta GPX') t.name = fileName.replace(/\.gpx$/i, '');
  cache.set('custom', t);
  try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(t)); } catch { /* demasiado grande para guardarla */ }
  app.routeId = 'custom';
}

/** Carga y procesa la ruta elegida. Devuelve un resumen para mostrar en el menu. */
export async function applyRoute(): Promise<string> {
  try {
    if (!app.routeId) { setCourse(null); return 'Recorrido sin fin · ideal para probar'; }
    let t = cache.get(app.routeId);
    if (!t && app.routeId === 'custom') { t = readCustom() ?? undefined; if (t) cache.set('custom', t); }
    if (!t) {
      const text = await (await fetch(import.meta.env.BASE_URL + 'routes/' + app.routeId)).text();
      t = parseGpx(text); t.name = routeName(); cache.set(app.routeId, t);
    }
    const { course, stats } = processTrack(t.name, t.points, { ...defaultOptions, maxGrade: app.maxGrade });
    course.theme = catalog.find((r) => r.file === app.routeId)?.theme;
    setCourse(course);
    const fixed = stats.adjustedPct > 0.005 ? ` · suavizado ${(stats.adjustedPct * 100).toFixed(0)} % del trazado (máx. original ${(stats.rawMaxGrade * 100).toFixed(0)} %)` : '';
    return `${course.info ?? ''}${fixed} · Paisaje: ${themeFor(course).name}`;
  } catch (e) { setCourse(null); app.routeId = ''; return 'No se pudo cargar la ruta: ' + (e as Error).message; }
}

const profCache = new Map<string, { length: number; elev: number[] }>();
/** Perfil de altitud (n muestras, m) de una ruta del catalogo, para dibujarlo en el menu. */
export async function routeProfile(file: string, n: number): Promise<{ length: number; elev: number[] } | null> {
  const key = `${file}:${n}`; const hit = profCache.get(key); if (hit) return hit;
  try {
    let t = cache.get(file);
    if (!t) { t = parseGpx(await (await fetch(import.meta.env.BASE_URL + 'routes/' + file)).text()); cache.set(file, t); }
    const { course } = processTrack(t.name, t.points, { ...defaultOptions, maxGrade: app.maxGrade });
    const elev = Array.from({ length: n }, (_, i) => course.elevation((i / (n - 1)) * course.length) + (course.baseElevation ?? 0));
    const r = { length: course.length, elev }; profCache.set(key, r); return r;
  } catch { return null; }
}
