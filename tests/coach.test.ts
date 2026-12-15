import { describe, it, expect } from 'vitest';
import { buildWorkout, defaultSpec } from '../src/workouts';
import { Coach } from '../src/coach';

describe('enfriamiento ajustable', () => {
  it('por defecto es degresivo 55 -> 40 %', () => {
    const w = buildWorkout(defaultSpec), c = w.steps[w.steps.length - 1];
    expect([c.startPct, c.endPct]).toEqual([0.55, 0.4]);
  });
  it('con coolPct es una potencia fija', () => {
    const w = buildWorkout({ ...defaultSpec, coolPct: 0.62 }), c = w.steps[w.steps.length - 1];
    expect([c.startPct, c.endPct]).toEqual([0.62, 0.62]);
  });
});

describe('entrenador', () => {
  it('avisa de la ultima serie y habla cada 2-3 minutos como mucho', () => {
    const w = buildWorkout(defaultSpec), coach = new Coach(), msgs: string[] = [];
    let acc = 0; const starts = w.steps.map((s) => { const a = acc; acc += s.durationS; return a; });
    for (let t = 0; t < w.totalS; t += 1) {
      let i = starts.findIndex((a, k) => t >= a && t < a + w.steps[k].durationS); if (i < 0) i = w.steps.length - 1;
      const m = coach.update({ workout: w, wTime: t, index: i, cadence: 90, power: 150, target: 150, hr: 140, ftp: 200 }); if (m) msgs.push(m);
    }
    expect(msgs.some((m) => m.includes('última'))).toBe(true);
    expect(msgs.length).toBeLessThanOrEqual(w.totalS / 60 / 1.5);
    expect(msgs.length).toBeGreaterThan(3);
  });
});
