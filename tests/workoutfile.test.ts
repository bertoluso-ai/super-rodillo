import { describe, it, expect } from 'vitest';
import { parseZwo, parseMrcErg, parseWorkoutFile } from '../src/workoutfile';

const ZWO = `<workout_file><name>Prueba</name><workout>
<Warmup Duration="300" PowerLow="0.4" PowerHigh="0.7"/>
<IntervalsT Repeat="3" OnDuration="60" OffDuration="30" OnPower="1.1" OffPower="0.5"/>
<SteadyState Duration="120" Power="0.8"/>
<Cooldown Duration="240" PowerLow="0.6" PowerHigh="0.4"/>
</workout></workout_file>`;

describe('workoutfile', () => {
  it('lee un ZWO con intervalos', () => {
    const w = parseZwo(ZWO, 'x');
    expect(w.name).toBe('Prueba');
    expect(w.steps.length).toBe(1 + 3 * 2 + 1 + 1);
    expect(w.totalS).toBe(300 + 3 * 90 + 120 + 240);
    expect(w.steps[1].startPct).toBeCloseTo(1.1);
  });
  it('lee un MRC en porcentaje', () => {
    const w = parseMrcErg('[COURSE HEADER]\nVERSION = 2\nUNITS = ENGLISH\nDESCRIPTION = Mi MRC\nFILE NAME = a\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n0.00 50\n5.00 50\n5.00 100\n10.00 100\n[END COURSE DATA]', 'f', 250);
    expect(w.name).toBe('Mi MRC');
    expect(w.totalS).toBe(600);
    expect(w.steps[1].startPct).toBeCloseTo(1);
  });
  it('lee un ERG en vatios usando el FTP', () => {
    const w = parseMrcErg('[COURSE HEADER]\nMINUTES WATTS\n[END COURSE HEADER]\n[COURSE DATA]\n0 125\n4 125\n4 250\n6 250\n[END COURSE DATA]', 'f', 250);
    expect(w.steps[0].startPct).toBeCloseTo(0.5);
    expect(w.steps[1].startPct).toBeCloseTo(1);
  });
  it('rechaza ficheros que no son entrenos', () => {
    expect(() => parseWorkoutFile('hola', 'a.txt', 250)).toThrow();
    expect(() => parseZwo('<workout></workout>', 'x')).toThrow();
  });
});
