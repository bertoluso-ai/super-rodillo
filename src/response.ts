// Respuesta del rodillo en las marchas virtuales: lo rapido que sigue tus cambios de cadencia (filtro) y cada cuanto
// y con que minimo cambia la resistencia que le pedimos por Bluetooth.
export type Response = 'auto' | 'soft' | 'direct';
export const RESPONSES: Record<Response, { label: string; desc: string; intervalMs: number; deadbandW: number; slewWps: number }> = {
  auto: { label: 'AUTO', desc: 'rapido al arrancar y en esprints, suave rodando', intervalMs: 150, deadbandW: 2, slewWps: 0 },
  soft: { label: 'SUAVE', desc: 'cambios graduales, sin tirones', intervalMs: 400, deadbandW: 4, slewWps: 150 },
  direct: { label: 'DIRECTO', desc: 'sigue cada cambio sin filtro', intervalMs: 100, deadbandW: 1, slewWps: 0 },
};
export const RESPONSE_ORDER: Response[] = ['auto', 'soft', 'direct'];
/** Constante de tiempo (s) del filtro de cadencia. En AUTO se adapta: cambios grandes (arranque, sprint) responden rapido. */
export function cadenceTc(mode: Response, diffRpm: number): number {
  if (mode === 'direct') return 0.15;
  if (mode === 'soft') return 1.0;
  return diffRpm >= 20 ? 0.15 : diffRpm >= 8 ? 0.35 : 0.8;
}
