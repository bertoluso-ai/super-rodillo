// Modelo fisico simple de ciclismo: potencia -> velocidad segun pendiente, masa y aerodinamica.
export const G = 9.81;
export const RHO = 1.225; // densidad del aire (kg/m3)

export interface RiderConfig {
  massKg: number; // ciclista + bici
  cda: number; // area aerodinamica (m2)
  crr: number; // resistencia a la rodadura
  rho?: number; // densidad del aire (kg/m3); por defecto RHO (nivel del mar)
}

/** Peso de la bici y el equipo (kg): el PESO que escribe el usuario es solo el del ciclista. */
export const BIKE_KG = 8;
/** Densidad del aire segun la altitud (modelo exponencial: -12 % a 1.000 m). */
export const airDensity = (altM: number) => RHO * Math.exp(-Math.max(0, altM) / 8400);
/** Rebufo segun la distancia al corredor de delante (m): maximo hasta 2 m, cae rapido y se anula a 10 m. Solo cuenta si esta por delante (> 0,3 m). */
export function draftAt(gap: number): number {
  if (gap <= 0.3 || gap >= 10) return 0;
  return gap <= 2 ? 1 : Math.pow(1 - (gap - 2) / 8, 1.5);
}
/** El rebufo vale menos cuanto mas se sube: a poca velocidad el aire pesa poco. 1 en llano/bajada, 0,5 al 4 %, 0,15 al 7 % o mas. */
export const draftFactor = (grade: number) => (grade <= 0 ? 1 : Math.max(0.15, 1 - grade / 0.08));
export const defaultRider: RiderConfig = { massKg: 80, cda: 0.32, crr: 0.004 };

/** Avanza un paso dt (s). Devuelve la nueva velocidad (m/s). grade en fraccion (0.05 = 5 %). */
export function stepSpeed(v: number, powerW: number, grade: number, cfg: RiderConfig, dt: number, wind = 0): number {
  const theta = Math.atan(grade);
  const vEff = Math.max(v, 1); // evita division por cero al arrancar
  const fDrive = powerW / vEff;
  const fGrav = cfg.massKg * G * Math.sin(theta);
  const fRoll = cfg.crr * cfg.massKg * G * Math.cos(theta);
  const va = v + wind; // viento de cara (+) o de cola (-), m/s
  const fAero = 0.5 * (cfg.rho ?? RHO) * cfg.cda * va * Math.abs(va);
  const a = (fDrive - fGrav - fRoll - fAero) / cfg.massKg;
  return Math.max(0, v + a * dt);
}

/** Potencia (W) que hay que aportar para mantener la velocidad v (m/s) en esa pendiente. */
export function powerRequired(v: number, grade: number, cfg: RiderConfig, wind = 0): number {
  const theta = Math.atan(grade);
  const f = cfg.massKg * G * Math.sin(theta) + cfg.crr * cfg.massKg * G * Math.cos(theta) + 0.5 * (cfg.rho ?? RHO) * cfg.cda * (v + wind) * Math.abs(v + wind);
  return Math.max(0, f * v);
}
