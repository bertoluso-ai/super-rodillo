// Carrera en vivo: conexion WebSocket con la sala (Durable Object). Cada navegador simula su propia fisica y
// manda su posicion unas 5 veces por segundo; el servidor reparte las posiciones de todos.
import { identity } from './online';

export interface Remote { id: string; alias: string; rider: string; d: number; v: number; at: number; secs: number | null; }
export interface RoomInfo { code: string; route: string; host: string | null; state: 'lobby' | 'race' | 'done'; players: { id: string; alias: string; rider: string }[]; }

export class Multi {
  me = ''; seed = 0; room: RoomInfo | null = null; remotes = new Map<string, Remote>(); oneWayMs = 60;
  onRoom: () => void = () => {}; onGo: (inMs: number) => void = () => {}; onClose: (why: string) => void = () => {};
  onDraw: (d: { gate: number; item: string; winner: string; target: string | null }) => void = () => {};
  private ws!: WebSocket; private pingTimer = 0; private lastSend = 0; closed = false;

  /** Abre (create) o entra en una sala. Resuelve cuando el servidor confirma con el estado de la sala. */
  static open(code: string, rider: string, create?: { route: string }): Promise<Multi> {
    const id = identity(); if (!id) return Promise.reject(new Error('REGISTRA UN ALIAS EN MI ZONA'));
    return new Promise((resolve, reject) => {
      const m = new Multi(); let settled = false;
      const q = `code=${code}${create ? `&create=1&route=${encodeURIComponent(create.route)}` : ''}`;
      let ws: WebSocket; try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/room?${q}`); } catch { reject(new Error('SIN CONEXION')); return; }
      m.ws = ws;
      ws.onopen = () => { ws.send(JSON.stringify({ t: 'join', secret: id.secret, rider })); m.ping(); m.pingTimer = window.setInterval(() => m.ping(), 4000); };
      ws.onmessage = (e) => {
        let d: Record<string, unknown>; try { d = JSON.parse(String(e.data)); } catch { return; }
        if (d.t === 'error') { if (!settled) { settled = true; reject(new Error(String(d.error).toUpperCase())); } else m.close(String(d.error)); return; }
        m.handle(d);
        if (d.t === 'room' && !settled) { settled = true; resolve(m); }
      };
      ws.onerror = () => { if (!settled) { settled = true; reject(new Error('SIN CONEXION CON EL SERVIDOR')); } };
      ws.onclose = () => { clearInterval(m.pingTimer); if (!settled) { settled = true; reject(new Error('SALA NO DISPONIBLE')); } else if (!m.closed) { m.closed = true; m.onClose('conexion cerrada'); } };
    });
  }
  private ping() { if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'ping', c: performance.now() })); }
  private handle(d: Record<string, unknown>) {
    const now = performance.now();
    if (d.t === 'pong') { const rtt = now - Number(d.c); if (rtt >= 0 && rtt < 5000) this.oneWayMs = this.oneWayMs * 0.6 + (rtt / 2) * 0.4; }
    else if (d.t === 'you') this.me = String(d.id);
    else if (d.t === 'room') {
      this.room = d as unknown as RoomInfo;
      for (const p of this.room.players) if (p.id !== this.me && !this.remotes.has(p.id)) this.remotes.set(p.id, { ...p, d: 0, v: 0, at: now, secs: null });
      for (const k of [...this.remotes.keys()]) if (!this.room.players.some((p) => p.id === k)) this.remotes.delete(k);
      this.onRoom();
    } else if (d.t === 'draw') this.onDraw(d as never);
    else if (d.t === 'go') { this.seed = Number(d.seed) || 0; for (const r of this.remotes.values()) { r.d = 0; r.v = 0; r.secs = null; } this.onGo(Math.max(0, Number(d.in) - this.oneWayMs)); }
    else if (d.t === 'pos') for (const p of d.p as { id: string; d: number; v: number; s: number | null }[]) { const r = this.remotes.get(p.id); if (r) { r.d = p.d; r.v = p.v; r.at = now; r.secs = p.s; } }
  }
  get isHost() { return !!this.room && this.room.host === this.me; }
  start() { this.ws.send(JSON.stringify({ t: 'start' })); }
  /** Posicion propia: como mucho 5 veces por segundo. */
  pos(d: number, v: number, now: number) { if (now - this.lastSend < 200 || this.ws.readyState !== 1) return; this.lastSend = now; this.ws.send(JSON.stringify({ t: 'pos', d: Math.round(d * 10) / 10, v: Math.round(v * 100) / 100 })); }
  fin(secs: number) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'fin', secs })); }
  close(why = '') { if (this.closed) return; this.closed = true; clearInterval(this.pingTimer); try { this.ws.close(); } catch { /* ya cerrado */ } if (why) this.onClose(why); }
  /** Posicion estimada ahora de un rival: la ultima recibida mas lo que habria avanzado desde entonces (maximo 1 s). */
  static dAt(r: Remote, now: number) { return r.d + r.v * Math.min(1, Math.max(0, (now - r.at) / 1000)); }
}
export const net: { m: Multi | null } = { m: null };
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => String.fromCharCode(65 + (b % 26))).join('');
