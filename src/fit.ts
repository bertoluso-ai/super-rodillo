// Exporta la actividad en formato FIT (el de Garmin) marcada como ciclismo VIRTUAL (sub_sport = virtual_activity):
// asi Strava la clasifica como "Virtual Ride" por si sola (no se puede cambiar a mano), con mapa, perfil, vatios y cadencia.
import type { Sample } from './recorder';
import type { GeoPoint } from './course';

const FIT_EPOCH = 631065600; // 1989-12-31 en segundos Unix
const STRING = 0x07, ENUM = 0x00, UINT8 = 0x02, UINT16 = 0x84, SINT32 = 0x85, UINT32 = 0x86, UINT32Z = 0x8c;
const SIZE: Record<number, number> = { [ENUM]: 1, [UINT8]: 1, [UINT16]: 2, [SINT32]: 4, [UINT32]: 4, [UINT32Z]: 4 };
const INVALID: Record<number, number> = { [ENUM]: 0xff, [UINT8]: 0xff, [UINT16]: 0xffff, [SINT32]: 0x7fffffff, [UINT32]: 0xffffffff, [UINT32Z]: 0 };

type Field = [num: number, type: number, size?: number];
class Writer {
  bytes: number[] = [];
  /** Mensaje de definicion + (mas tarde) mensajes de datos con ese tipo local. */
  define(local: number, global: number, fields: Field[]) {
    this.bytes.push(0x40 | local, 0, 0, global & 0xff, global >> 8, fields.length);
    for (const [n, t, z] of fields) this.bytes.push(n, z ?? SIZE[t], t);
  }
  data(local: number, fields: Field[], values: (number | string | null)[]) {
    this.bytes.push(local);
    fields.forEach(([, t, z], i) => {
      if (t === STRING) { const b = new TextEncoder().encode(String(values[i] ?? '')).slice(0, (z ?? 1) - 1); for (let k = 0; k < (z ?? 1); k++) this.bytes.push(b[k] ?? 0); return; }
      let v = values[i] as number | null; if (v === null || v === undefined || !isFinite(v)) v = INVALID[t];
      v = Math.round(v); const n = SIZE[t]; if (t === SINT32 && v < 0) v += 0x100000000;
      for (let b = 0; b < n; b++) this.bytes.push(Math.floor(v / 2 ** (8 * b)) & 0xff);
    });
  }
}
function crc16(data: number[], crc = 0) {
  const T = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
  for (const byte of data) {
    let t = T[crc & 0xf]; crc = (crc >> 4) & 0x0fff; crc = crc ^ t ^ T[byte & 0xf];
    t = T[crc & 0xf]; crc = (crc >> 4) & 0x0fff; crc = crc ^ t ^ T[(byte >> 4) & 0xf];
  }
  return crc;
}
const semi = (deg: number) => (deg * 2147483648) / 180;

export interface FitInfo { startMs: number; gainM: number; avgPower: number; maxPower: number; name?: string; }
export function buildFit(samples: Sample[], geo: ((d: number) => GeoPoint) | null, info: FitInfo): Uint8Array {
  const w = new Writer(), ts = (ms: number) => Math.floor(ms / 1000) - FIT_EPOCH, t0 = ts(info.startMs);
  const last = samples[samples.length - 1], total = last ? last.t : 0, dist = last ? last.distanceM : 0;
  const tEnd = ts(info.startMs + total * 1000);

  const fileId: Field[] = [[0, ENUM], [1, UINT16], [2, UINT16], [3, UINT32Z], [4, UINT32]];
  w.define(0, 0, fileId); w.data(0, fileId, [4, 255, 0, 1, t0]); // tipo 4 = actividad; fabricante 255 = desarrollo
  const ev: Field[] = [[253, UINT32], [0, ENUM], [1, ENUM]];
  w.define(1, 21, ev); w.data(1, ev, [t0, 0, 0]); // temporizador: inicio

  const rec: Field[] = [[253, UINT32], [0, SINT32], [1, SINT32], [2, UINT16], [3, UINT8], [4, UINT8], [5, UINT32], [6, UINT16], [7, UINT16]];
  w.define(2, 20, rec);
  for (const s of samples) {
    const p = geo?.(s.distanceM);
    w.data(2, rec, [ts(info.startMs + s.t * 1000), p ? semi(p.lat) : null, p ? semi(p.lon) : null, p ? (p.alt + 500) * 5 : null,
      s.hr > 0 ? s.hr : null, s.cadenceRpm, s.distanceM * 100, s.speedMs * 1000, s.powerW]);
  }
  w.data(1, ev, [tEnd, 0, 4]); // temporizador: parada

  const lap: Field[] = [[253, UINT32], [2, UINT32], [7, UINT32], [8, UINT32], [9, UINT32]];
  w.define(3, 19, lap); w.data(3, lap, [tEnd, t0, total * 1000, total * 1000, dist * 100]);
  const ses: Field[] = [[253, UINT32], [2, UINT32], [7, UINT32], [8, UINT32], [9, UINT32], [5, ENUM], [6, ENUM], [14, UINT16], [20, UINT16], [21, UINT16], [22, UINT16], [25, UINT16], [26, UINT16], [0, ENUM], [1, ENUM], [110, STRING, 40]];
  w.define(4, 18, ses);
  w.data(4, ses, [tEnd, t0, total * 1000, total * 1000, dist * 100, 2, 58, total ? (dist / total) * 1000 : 0, info.avgPower, info.maxPower, info.gainM, 0, 1, 8, 1, info.name ?? '']); // deporte 2 = ciclismo, subdeporte 58 = VIRTUAL
  const act: Field[] = [[253, UINT32], [0, UINT32], [1, UINT16], [2, ENUM], [3, ENUM], [4, ENUM]];
  w.define(5, 34, act); w.data(5, act, [tEnd, total * 1000, 1, 0, 26, 1]);

  const body = w.bytes, header = [14, 0x20, 0x54, 0x08, body.length & 0xff, (body.length >> 8) & 0xff, (body.length >> 16) & 0xff, (body.length >> 24) & 0xff, 0x2e, 0x46, 0x49, 0x54];
  const hc = crc16(header); header.push(hc & 0xff, hc >> 8);
  const out = [...header, ...body], fc = crc16(out); out.push(fc & 0xff, fc >> 8);
  return new Uint8Array(out);
}
