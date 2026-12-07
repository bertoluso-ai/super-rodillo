// Calibracion de los rivales: simula cada ruta sin jugador ni viento y mide la potencia media REAL de cada rival
// frente al ritmo que indican las opciones («RIVALES x % de tu FTP»). La media debe coincidir con ese ritmo.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { processTrack } from '../src/gpx';
import { setCourse } from '../src/course';
import { makeBots, stepBot, pickBotIds } from '../src/bots';

function loadRoute(file: string) {
  const txt = readFileSync(`public/routes/${file}`, 'utf-8');
  const pts = [...txt.matchAll(/<trkpt lat="([-\d.]+)" lon="([-\d.]+)"><ele>([-\d.]+)<\/ele>/g)].map((m) => ({ lat: +m[1], lon: +m[2], ele: +m[3] }));
  return processTrack(file, pts).course;
}
/** Una carrera de 5 rivales. Devuelve potencia media / ritmo elegido y el tiempo del primero. */
function race(file: string, ftp: number, pct: number) {
  const course = loadRoute(file); setCourse(course);
  const target = ftp * pct / 100, bots = makeBots(pickBotIds('merckx'), target, 75, 0.32, 0.004), len = course.length, dt = 0.25;
  const eSum = bots.map(() => 0), tSum = bots.map(() => 0);
  for (let t = 0; t < 4 * 3600 && bots.some((b) => b.finishT === null); t += dt) {
    bots.forEach((b, i) => {
      if (b.finishT !== null) return;
      let gap = 99; for (const o of bots) if (o !== b && o.d > b.d && o.d - b.d < gap) gap = o.d - b.d;
      stepBot(b, { t, dt, finish: len, wind: 0, crrMul: 1, gapAhead: gap, gapPlayer: 0 });
      eSum[i] += b.power * dt; tSum[i] += dt;
    });
  }
  const ratio = eSum.reduce((a, e, i) => a + e / tSum[i], 0) / bots.length / target;
  return { ratio, first: Math.min(...bots.map((b) => b.finishT ?? 1e9)) };
}

describe('ritmo de los rivales', () => {
  for (const file of ['gen-pradera-30.gpx', 'gen-otono-30.gpx', 'gen-alpes-30.gpx']) {
    it(`${file}: la potencia media coincide con el % elegido`, () => {
      const rs = Array.from({ length: 6 }, () => race(file, 255, 80)), mean = rs.reduce((a, r) => a + r.ratio, 0) / rs.length;
      console.log(file, 'ratio medio', mean.toFixed(3), 'tiempo del primero (min)', (rs.reduce((a, r) => a + r.first, 0) / rs.length / 60).toFixed(1));
      expect(mean).toBeGreaterThan(0.95); expect(mean).toBeLessThan(1.05);
    });
  }
});
