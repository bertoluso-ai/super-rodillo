// Respuesta del rodillo en las marchas virtuales: lo rapido que sigue tus cambios de cadencia (filtro) y cada cuanto
// y con que minimo cambia la resistencia que le pedimos por Bluetooth.
export type Response = 'auto' | 'soft' | 'direct';
export const RESPONSES: Record<Response, { label: string; desc: string; intervalMs: number; deadbandW: number; gradeTc: number }> = {
  auto: { label: 'AUTO', desc: 'equilibrado: la resistencia sigue tu cadencia sin tirones', intervalMs: 150, deadbandW: 2, gradeTc: 0.25 },
  soft: { label: 'SUAVE', desc: 'resistencia mas suave, cambios graduales', intervalMs: 400, deadbandW: 4, gradeTc: 0.8 },
  direct: { label: 'DIRECTO', desc: 'la resistencia sigue cada cambio sin filtro', intervalMs: 100, deadbandW: 1, gradeTc: 0.05 },
};
export const RESPONSE_ORDER: Response[] = ['auto', 'soft', 'direct'];
