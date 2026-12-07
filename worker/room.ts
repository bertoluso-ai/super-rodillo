// Durable Object: una instancia por sala. Mantiene los WebSockets de los jugadores y reparte posiciones.
import { RoomCore } from './roomcore';

interface WS { accept(): void; send(s: string): void; close(): void; addEventListener(t: string, f: (e: { data?: unknown }) => void): void; }
interface D1Stmt { bind(...v: unknown[]): D1Stmt; first<T = Record<string, unknown>>(): Promise<T | null>; }
interface Env { DB?: { prepare(sql: string): D1Stmt }; }
declare const WebSocketPair: new () => { 0: WS; 1: WS };

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

export class Room {
  private core: RoomCore | null = null; private timer: ReturnType<typeof setInterval> | null = null; private n = 0;
  private env: Env;
  constructor(_state: unknown, env: Env) { this.env = env; }

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('upgrade') !== 'websocket') return new Response('ws', { status: 426 });
    const url = new URL(req.url), code = (url.searchParams.get('code') ?? '').toUpperCase();
    const create = url.searchParams.get('create') === '1' ? { route: url.searchParams.get('route') ?? '' } : undefined;
    const pair = new WebSocketPair(), client = pair[0], server = pair[1]; server.accept();
    if (!this.core) this.core = new RoomCore(code);
    const core = this.core, id = crypto.randomUUID(); let joined = false;
    const fail = (msg: string) => { try { server.send(JSON.stringify({ t: 'error', error: msg })); server.close(); } catch { /* ya cerrado */ } };
    server.addEventListener('message', async (e) => {
      let m: { t?: string; secret?: string; rider?: string; c?: number }; try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.t === 'ping') { server.send(JSON.stringify({ t: 'pong', c: m.c })); return; }
      if (!joined) {
        if (m.t !== 'join' || typeof m.secret !== 'string' || m.secret.length < 16 || !this.env.DB) return fail('no registrado');
        const me = await this.env.DB.prepare('SELECT alias FROM players WHERE secret_hash = ?').bind(await sha(m.secret)).first<{ alias: string }>();
        if (!me) return fail('no registrado');
        const err = core.join(id, { send: (s) => server.send(s) }, me.alias, m.rider ?? '', create);
        if (err) return fail(err);
        joined = true; this.n++;
        if (!this.timer) this.timer = setInterval(() => core.tick(Date.now()), 200);
        return;
      }
      core.onMessage(id, m as never, Date.now());
    });
    const bye = () => { if (!joined) return; joined = false; core.leave(id); if (--this.n <= 0 && this.timer) { clearInterval(this.timer); this.timer = null; } };
    server.addEventListener('close', bye); server.addEventListener('error', bye);
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }
}
