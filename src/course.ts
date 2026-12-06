// Recorrido activo: altitud y desplazamiento lateral en funcion de la distancia (m).
export interface Course {
  name: string;
  length: number; // m (Infinity = bucle procedural)
  elevation(d: number): number;
  lateral(d: number): number;
  info?: string;
  theme?: string; // id de bioma (themes.ts)
  baseElevation?: number; // altitud absoluta (m) del punto de partida; `elevation` es relativa
  /** Trazado en planta (m, remuestreado cada `step` m) para el minimapa. */
  track?: { xs: number[]; ys: number[]; step: number };
  /** Coordenadas reales (grados) cada `step` m, para exportar la actividad con mapa. */
  geo?: { lat: number[]; lon: number[]; step: number };
}

// Recorrido procedural por defecto: bucle de ~12 km con un puerto.
const procedural: Course = {
  name: 'Bucle de ejemplo',
  length: Infinity,
  elevation(d) {
    const x = d % 12000;
    return 40 * Math.sin(x / 700) + 120 * Math.exp(-Math.pow((x - 7000) / 1800, 2)) + 0.004 * x;
  },
  lateral: (d) => 60 * Math.sin(d / 400) + 25 * Math.sin(d / 130),
};

let current: Course = procedural;
export const setCourse = (c: Course | null) => { current = c ?? procedural; };
export const getCourse = () => current;

export const elevation = (d: number) => current.elevation(d);
export const lateral = (d: number) => current.lateral(d);
export function gradeAt(d: number): number {
  return (current.elevation(d + 5) - current.elevation(d - 5)) / 10;
}

/** Altitud absoluta (m) a la distancia d. */
export const altitude = (d: number) => (current.baseElevation ?? 0) + current.elevation(d);

export interface GeoPoint { lat: number; lon: number; alt: number; }
/** Posicion y altitud (la del juego: suavizada y con pendiente limitada) a la distancia d, o null si la ruta no tiene coordenadas. */
export function geoAt(c: Course): ((d: number) => GeoPoint) | null {
  const g = c.geo; if (!g) return null;
  const base = c.baseElevation ?? 0;
  return (d) => {
    const f = Math.min(g.lat.length - 1, Math.max(0, d / g.step)), i = Math.min(g.lat.length - 2, Math.floor(f)), t = f - i;
    return { lat: g.lat[i] + (g.lat[i + 1] - g.lat[i]) * t, lon: g.lon[i] + (g.lon[i + 1] - g.lon[i]) * t, alt: base + c.elevation(Math.min(d, c.length)) };
  };
}
