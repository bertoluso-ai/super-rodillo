// Zonas de potencia (Coggan) como fraccion del FTP.
export const ZONE_COLORS = ['#9aa6b2', '#3aa7e8', '#3cc26e', '#f2c230', '#f28a2e', '#e5483c', '#a63bd6'];
export const ZONE_NAMES = ['Z1 Recuperación', 'Z2 Resistencia', 'Z3 Tempo', 'Z4 Umbral', 'Z5 VO2max', 'Z6 Anaeróbico', 'Z7 Neuromuscular'];
export const ZONE_BOUNDS = [0, 0.55, 0.75, 0.9, 1.05, 1.2, 1.5, 1.8];
export function zoneOf(pct: number): number {
  for (let i = 0; i < 7; i++) if (pct < ZONE_BOUNDS[i + 1]) return i + 1;
  return 7;
}
