import { describe, it, expect } from 'vitest';
import { buildWorkout, defaultSpec } from '../src/workouts';
import { Coach } from '../src/coach';

describe('descansos ajustables', () => {
  it('por defecto el descanso es el 50 % del FTP', () => {
    const w = buildWorkout(defaultSpec), r = w.steps.find((x) => x.kind === 'rest')!;
    expect([r.startPct, r.endPct]).toEqual([0.5, 0.5]);
  });
  it('con restPct usa esa potencia en todas las recuperaciones', () => {
    const w = buildWorkout({ ...defaultSpec, restPct: 0.62 });
    expect(w.steps.filter((x) => x.kind === 'rest').every((r) => r.startPct === 0.62 && r.endPct === 0.62)).toBe(true);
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
