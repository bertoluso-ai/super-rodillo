// Logica de una sala de carrera en vivo, sin dependencias de Cloudflare (para poder probarla en local).
import { ROUTE_RE, kmOfRoute } from './rules';

export interface Conn { send(text: string): void; }
interface P { id: string; alias: string; rider: string; conn: Conn; d: number; v: number; secs: number | null; }
export const MAX_PLAYERS = 8, COUNTDOWN_MS = 5000, DNF_AFTER_MS = 180_000;

export class RoomCore {
  route = ''; hostId: string | null = null; state: 'lobby' | 'race' | 'done' = 'lobby';
  players = new Map<string, P>(); private firstFinishAt = 0; private raceStart = 0;
  code: string;
  constructor(code: string) { this.code = code; }

  private send(p: P, o: unknown) { try { p.conn.send(JSON.stringify(o)); } catch { /* conexion caida */ } }
  private broadcast(o: unknown) { const s = JSON.stringify(o); for (const p of this.players.values()) { try { p.conn.send(s); } catch { /* idem */ } } }
  snapshot() { return { t: 'room', code: this.code, route: this.route, host: this.hostId, state: this.state, players: [...this.players.values()].map((p) => ({ id: p.id, alias: p.alias, rider: p.rider })) }; }

  /** Devuelve un texto de error o null si el jugador entra. `create` solo lo manda quien abre la sala. */
  join(id: string, conn: Conn, alias: string, rider: string, create?: { route: string }): string | null {
    if (create && this.players.size) return 'codigo en uso';
    if (!this.players.size && create) { if (!ROUTE_RE.test(create.route)) return 'ruta no valida'; this.route = create.route; this.hostId = null; this.state = 'lobby'; }
    else if (!this.players.size && !this.route) return 'la sala no existe';
    if (this.state !== 'lobby') return 'la carrera ya ha empezado';
    if (this.players.size >= MAX_PLAYERS) return 'sala llena';
    for (const p of this.players.values()) if (p.alias === alias) return 'ya estas en la sala';
    const first = !this.players.size;
    this.players.set(id, { id, alias, rider: String(rider || 'merckx').slice(0, 20), conn, d: 0, v: 0, secs: null });
    if (first || !this.hostId) this.hostId = id;
    this.send(this.players.get(id)!, { t: 'you', id });
    this.broadcast(this.snapshot()); return null;
  }
  leave(id: string) {
    if (!this.players.delete(id)) return;
    if (this.hostId === id) this.hostId = this.players.keys().next().value ?? null;
    if (!this.players.size) { this.state = 'lobby'; this.route = ''; return; }
    this.broadcast(this.snapshot()); this.maybeFinish();
  }
  onMessage(id: string, m: { t?: string; d?: number; v?: number; secs?: number }, now: number) {
    const p = this.players.get(id); if (!p) return;
    if (m.t === 'start' && id === this.hostId && this.state === 'lobby') {
      this.state = 'race'; this.raceStart = now + COUNTDOWN_MS; this.firstFinishAt = 0;
      for (const q of this.players.values()) { q.d = 0; q.v = 0; q.secs = null; }
      this.broadcast(this.snapshot()); this.broadcast({ t: 'go', in: COUNTDOWN_MS });
    } else if (m.t === 'pos' && this.state === 'race' && p.secs === null) {
      const km = kmOfRoute(this.route) ?? 20;
      if (typeof m.d === 'number' && isFinite(m.d)) p.d = Math.max(p.d, Math.min(m.d, km * 1000 + 50));
      if (typeof m.v === 'number' && isFinite(m.v)) p.v = Math.max(0, Math.min(m.v, 30));
    } else if (m.t === 'fin' && this.state === 'race' && p.secs === null && typeof m.secs === 'number' && isFinite(m.secs)) {
      const km = kmOfRoute(this.route) ?? 20, since = (now - this.raceStart) / 1000;
      if (km * 1000 / m.secs > 22 || m.secs > since + 30) return; // tiempo imposible: se ignora
      p.secs = m.secs; p.d = km * 1000; if (!this.firstFinishAt) this.firstFinishAt = now; this.maybeFinish();
    }
  }
  private maybeFinish() {
    if (this.state !== 'race' || ![...this.players.values()].every((p) => p.secs !== null)) return;
    this.endRace();
  }
  private endRace() {
    this.state = 'done';
    const rows = [...this.players.values()].sort((a, b) => (a.secs ?? 1e9) - (b.secs ?? 1e9) || b.d - a.d).map((p) => ({ id: p.id, alias: p.alias, secs: p.secs }));
    this.broadcast({ t: 'results', rows });
  }
  /** Se llama ~5 veces por segundo: reparte las posiciones y cierra la carrera si alguien se ha quedado sin acabar. */
  tick(now: number) {
    if (this.state !== 'race') return;
    this.broadcast({ t: 'pos', p: [...this.players.values()].map((p) => ({ id: p.id, d: Math.round(p.d * 10) / 10, v: Math.round(p.v * 100) / 100, s: p.secs })) });
    if (this.firstFinishAt && now - this.firstFinishAt > DNF_AFTER_MS) this.endRace();
  }
}
