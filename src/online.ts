// Clasificaciones online (Cloudflare Worker + D1). Sin cuenta: eliges un alias y el navegador guarda una clave secreta.
const KEY = 'rodillo.id.v1';
export interface Identity { alias: string; secret: string; }
export interface TopRow { alias: string; seconds: number; wkg: number; avgW: number; }
export interface Placement { alias: string; rankTime: number; rankWkg: number; of: number; }

export const identity = (): Identity | null => { try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return s?.alias && s?.secret ? s : null; } catch { return null; } };
const newSecret = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try { r = await fetch(path, init); } catch { throw new Error('SIN CONEXION'); }
  let data: { error?: string } & T;
  try { data = await r.json(); } catch { throw new Error('SERVIDOR NO DISPONIBLE'); }
  if (!r.ok) throw new Error((data.error ?? 'ERROR').toUpperCase());
  return data;
}
export async function register(alias: string): Promise<string> {
  const secret = identity()?.secret ?? newSecret();
  const r = await call<{ alias: string }>('/api/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ alias, secret }) });
  localStorage.setItem(KEY, JSON.stringify({ alias: r.alias, secret })); return r.alias;
}
export async function submitScore(s: { route: string; seconds: number; avgW: number; mass: number; mode: string }): Promise<Placement | null> {
  const id = identity(); if (!id) return null;
  return call<Placement>('/api/score', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${id.secret}` }, body: JSON.stringify(s) });
}
export const fetchTop = (route: string, by: 'time' | 'wkg') => call<{ total: number; rows: TopRow[] }>(`/api/top?route=${encodeURIComponent(route)}&by=${by}`);
