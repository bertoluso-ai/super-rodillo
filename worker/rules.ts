// Reglas del servidor: validacion de alias y de marcas. Sin dependencias, para poder probarlas en local.
export const ROUTE_RE = /^gen-(pradera|otono|sol|alpes)-(20|30|40|50)\.gpx$/;
export const ALIAS_RE = /^[A-Z0-9_]{3,12}$/;
const BAD = ['PUTA', 'PUTO', 'MIERDA', 'NAZI', 'HITLER', 'FUCK', 'SHIT', 'CABRON', 'ZORRA', 'PENE', 'POLLA'];

export function cleanAlias(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const a = raw.trim().toUpperCase().replace(/\s+/g, '_');
  if (!ALIAS_RE.test(a) || BAD.some((w) => a.includes(w))) return null;
  return a;
}
export const kmOfRoute = (route: string) => { const m = ROUTE_RE.exec(route); return m ? +m[2] : null; };

export interface ScoreIn { route: string; seconds: number; avgW: number; mass: number; mode: string; }
/** Devuelve un texto de error si la marca no es creible, o null si vale. */
export function checkScore(s: ScoreIn): string | null {
  const km = kmOfRoute(s.route); if (!km) return 'ruta no valida';
  if (![s.seconds, s.avgW, s.mass].every((v) => typeof v === 'number' && isFinite(v))) return 'datos no validos';
  if (s.mode !== 'free' && s.mode !== 'race' && s.mode !== 'online') return 'modo no valido';
  const v = km * 1000 / s.seconds; // m/s medios
  if (v > 22 || v < 1.5) return 'tiempo no creible';
  if (s.mass < 40 || s.mass > 150) return 'peso no valido';
  if (s.avgW < 30 || s.avgW > 1500) return 'potencia no valida';
  if (s.avgW / s.mass > 7.5) return 'W/kg no creible';
  return null;
}
