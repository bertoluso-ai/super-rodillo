// Servidor ligero (Cloudflare Worker + D1): alias, marcas y clasificaciones. Lo demas lo sirve como web estatica.
import { cleanAlias, checkScore, ROUTE_RE } from './rules';
export { Room } from './room';

interface D1Stmt { bind(...v: unknown[]): D1Stmt; first<T = Record<string, unknown>>(): Promise<T | null>; all<T = Record<string, unknown>>(): Promise<{ results: T[] }>; run(): Promise<unknown>; }
interface D1 { prepare(sql: string): D1Stmt; batch(s: D1Stmt[]): Promise<unknown>; }
interface Env { DB?: D1; ASSETS: { fetch(r: Request): Promise<Response> }; ROOMS?: { idFromName(n: string): unknown; get(id: unknown): { fetch(r: Request): Promise<Response> } }; }

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
let ready = false;
async function init(db: D1) {
  if (ready) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, alias TEXT UNIQUE NOT NULL, secret_hash TEXT UNIQUE NOT NULL, created INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS scores (player_id TEXT NOT NULL, route TEXT NOT NULL, best_s REAL NOT NULL, best_wkg REAL NOT NULL, avg_w REAL NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (player_id, route))'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_scores_route_s ON scores (route, best_s)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_scores_route_w ON scores (route, best_wkg)'),
  ]);
  ready = true;
}
async function playerOf(db: D1, req: Request) {
  const secret = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (secret.length < 16) return null;
  return db.prepare('SELECT id, alias FROM players WHERE secret_hash = ?').bind(await sha(secret)).first<{ id: string; alias: string }>();
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (url.pathname === '/api/room') { // carrera en vivo: el WebSocket lo atiende la sala (un Durable Object por codigo)
      const code = (url.searchParams.get('code') ?? '').toUpperCase();
      if (!env.ROOMS || !/^[A-Z]{4}$/.test(code)) return json({ error: 'sala no disponible' }, 400);
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
    }
    if (!env.DB) return json({ error: 'servidor sin base de datos' }, 503);
    const db = env.DB; await init(db);
    try {
      if (url.pathname === '/api/register' && req.method === 'POST') {
        const b = await req.json().catch(() => ({})) as { alias?: unknown; secret?: unknown };
        const alias = cleanAlias(b.alias); if (!alias) return json({ error: 'alias no valido (3-12 letras, numeros o _)' }, 400);
        if (typeof b.secret !== 'string' || b.secret.length < 16) return json({ error: 'clave no valida' }, 400);
        const sh = await sha(b.secret);
        const same = await db.prepare('SELECT alias FROM players WHERE secret_hash = ?').bind(sh).first<{ alias: string }>();
        if (same) return json({ ok: true, alias: same.alias });
        if (await db.prepare('SELECT 1 AS x FROM players WHERE alias = ?').bind(alias).first()) return json({ error: 'ese alias ya existe' }, 409);
        await db.prepare('INSERT INTO players (id, alias, secret_hash, created) VALUES (?, ?, ?, ?)').bind(crypto.randomUUID(), alias, sh, Date.now()).run();
        return json({ ok: true, alias });
      }
      if (url.pathname === '/api/score' && req.method === 'POST') {
        const me = await playerOf(db, req); if (!me) return json({ error: 'no registrado' }, 401);
        const b = await req.json().catch(() => ({})) as { route: string; seconds: number; avgW: number; mass: number; mode: string };
        const bad = checkScore(b); if (bad) return json({ error: bad }, 400);
        const wkg = b.avgW / b.mass;
        await db.prepare(`INSERT INTO scores (player_id, route, best_s, best_wkg, avg_w, ts) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT (player_id, route) DO UPDATE SET best_s = MIN(best_s, excluded.best_s), best_wkg = MAX(best_wkg, excluded.best_wkg), avg_w = CASE WHEN excluded.best_wkg > best_wkg THEN excluded.avg_w ELSE avg_w END, ts = excluded.ts`)
          .bind(me.id, b.route, b.seconds, wkg, b.avgW, Date.now()).run();
        const mine = await db.prepare('SELECT best_s, best_wkg FROM scores WHERE player_id = ? AND route = ?').bind(me.id, b.route).first<{ best_s: number; best_wkg: number }>();
        const rt = await db.prepare('SELECT COUNT(*) AS n FROM scores WHERE route = ? AND best_s < ?').bind(b.route, mine!.best_s).first<{ n: number }>();
        const rw = await db.prepare('SELECT COUNT(*) AS n FROM scores WHERE route = ? AND best_wkg > ?').bind(b.route, mine!.best_wkg).first<{ n: number }>();
        const tot = await db.prepare('SELECT COUNT(*) AS n FROM scores WHERE route = ?').bind(b.route).first<{ n: number }>();
        return json({ ok: true, alias: me.alias, rankTime: (rt?.n ?? 0) + 1, rankWkg: (rw?.n ?? 0) + 1, of: tot?.n ?? 1, bestS: mine!.best_s, bestWkg: mine!.best_wkg });
      }
      if (url.pathname === '/api/top' && req.method === 'GET') {
        const route = url.searchParams.get('route') ?? ''; if (!ROUTE_RE.test(route)) return json({ error: 'ruta no valida' }, 400);
        const by = url.searchParams.get('by') === 'wkg' ? 'wkg' : 'time';
        const order = by === 'wkg' ? 'best_wkg DESC' : 'best_s ASC';
        const rows = await db.prepare(`SELECT p.alias AS alias, s.best_s AS seconds, s.best_wkg AS wkg, s.avg_w AS avgW FROM scores s JOIN players p ON p.id = s.player_id WHERE s.route = ? ORDER BY ${order} LIMIT 20`).bind(route).all();
        const tot = await db.prepare('SELECT COUNT(*) AS n FROM scores WHERE route = ?').bind(route).first<{ n: number }>();
        return json({ route, by, total: tot?.n ?? 0, rows: rows.results });
      }
    } catch (e) { return json({ error: 'error del servidor' }, 500); }
    return json({ error: 'no encontrado' }, 404);
  },
};
