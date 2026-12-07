import { describe, it, expect } from 'vitest';
import { stepSpeed, powerRequired, draftAt, draftFactor, airDensity } from '../src/physics';
import { itemSpeed } from '../src/items';
import { RoomCore } from '../worker/roomcore';

const cfg = { massKg: 75, cda: 0.32, crr: 0.004 };

describe('fisica', () => {
  it('stepSpeed converge a la velocidad donde powerRequired(v) = P', () => {
    for (const [P, g] of [[200, 0], [250, 0.04], [150, -0.02]] as const) {
      let v = 5; for (let i = 0; i < 20000; i++) v = stepSpeed(v, P, g, cfg, 0.05);
      expect(powerRequired(v, g, cfg)).toBeCloseTo(P, 0);
    }
  });
  it('25 km/h al 4 % con 75 kg pide unos 235-290 W sin viento', () => {
    const p = powerRequired(25 / 3.6, 0.04, cfg); expect(p).toBeGreaterThan(235); expect(p).toBeLessThan(300);
  });
  it('mas altitud = menos aire = menos potencia', () => {
    expect(powerRequired(12, 0, { ...cfg, rho: airDensity(1000) })).toBeLessThan(powerRequired(12, 0, cfg));
  });
  it('rebufo: maximo cerca, cero lejos o a la par, menos en subida', () => {
    expect(draftAt(1)).toBe(1); expect(draftAt(0)).toBe(0); expect(draftAt(10)).toBe(0); expect(draftAt(5)).toBeLessThan(draftAt(3));
    expect(draftFactor(0)).toBe(1); expect(draftFactor(0.04)).toBeCloseTo(0.5); expect(draftFactor(0.1)).toBe(0.15);
  });
  it('itemSpeed es monotono con el multiplicador y vale v con k = 1', () => {
    const v = 7; expect(itemSpeed(v, 1, 0.03, cfg, 0)).toBe(v);
    const a = itemSpeed(v, 0.6, 0.03, cfg, 0), b = itemSpeed(v, 1.2, 0.03, cfg, 0), c = itemSpeed(v, 1.4, 0.03, cfg, 0);
    expect(a).toBeLessThan(v); expect(b).toBeGreaterThan(v); expect(c).toBeGreaterThan(b);
    expect(powerRequired(c, 0.03, cfg)).toBeCloseTo(1.4 * powerRequired(v, 0.03, cfg), 0);
  });
});

describe('sala online', () => {
  const conn = () => { const m: string[] = []; return { send: (t: string) => m.push(t), m }; };
  it('crear, unirse, iniciar y repartir sorteos', () => {
    const r = new RoomCore('ABCD'), a = conn(), b = conn();
    expect(r.join('a', a, 'ANA', 'merckx', { route: 'gen-pradera-20.gpx' })).toBeNull();
    expect(r.join('b', b, 'BEN', 'pogacar')).toBeNull();
    expect(r.join('c', conn(), 'BEN', 'x')).toBe('ya estas en la sala');
    r.onMessage('b', { t: 'start' }, 0); expect(r.state).toBe('lobby'); // solo el anfitrion inicia
    r.onMessage('a', { t: 'start' }, 0); expect(r.state).toBe('race');
    r.onMessage('a', { t: 'pos', d: 2100, v: 10 }, 1000); r.tick(1000);
    expect(a.m.some((x) => JSON.parse(x).t === 'draw')).toBe(true);
    expect(JSON.parse(a.m.find((x) => JSON.parse(x).t === 'go')!).seed).toBeTypeOf('number');
  });
  it('rechaza tiempos imposibles', () => {
    const r = new RoomCore('ABCD'); r.join('a', conn(), 'ANA', 'merckx', { route: 'gen-pradera-20.gpx' });
    r.onMessage('a', { t: 'start' }, 0); r.onMessage('a', { t: 'fin', secs: 100 }, 6000);
    expect(r.players.get('a')!.secs).toBeNull();
  });
});
