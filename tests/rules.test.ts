import { describe, it, expect } from 'vitest';
import { checkScore, minPowerW } from '../worker/rules';

const ok = { route: 'gen-pradera-30.gpx', seconds: 3300, avgW: 200, mass: 67, mode: 'race' };
describe('validacion de marcas', () => {
  it('acepta una marca normal', () => expect(checkScore(ok)).toBeNull());
  it('rechaza un tiempo imposible para ese peso', () => expect(checkScore({ ...ok, seconds: 30 * 1000 / 18 })).not.toBeNull());
  it('rechaza vatios incoherentes con el tiempo', () => expect(checkScore({ ...ok, seconds: 30 * 1000 / 13, avgW: 60 })).toBe('potencia incoherente con el tiempo'));
  it('rechaza W/kg de ciencia ficcion y rutas ajenas', () => {
    expect(checkScore({ ...ok, avgW: 600 })).toBe('W/kg no creible');
    expect(checkScore({ ...ok, route: 'otra.gpx' })).toBe('ruta no valida');
  });
  it('la potencia minima crece con la velocidad', () => expect(minPowerW(30, 1800, 70)).toBeGreaterThan(minPowerW(30, 3600, 70)));
});
