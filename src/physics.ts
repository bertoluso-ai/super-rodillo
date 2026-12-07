// Modelo fisico simple de ciclismo: potencia -> velocidad segun pendiente, masa y aerodinamica.
export const G = 9.81;
export const RHO = 1.225; // densidad del aire (kg/m3)

export interface RiderConfig {
  massKg: number; // ciclista + bici
  cda: number; // area aerodinamica (m2)
  crr: number; // resistencia a la rodadura
}

/** Peso de la bici y el equipo (kg): el PESO que escribe el usuario es solo el del ciclista. */
export const BIKE_KG = 8;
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
  const fAero = 0.5 * RHO * cfg.cda * va * Math.abs(va);
  const a = (fDrive - fGrav - fRoll - fAero) / cfg.massKg;
  return Math.max(0, v + a * dt);
}

/** Potencia (W) que hay que aportar para mantener la velocidad v (m/s) en esa pendiente. */
export function powerRequired(v: number, grade: number, cfg: RiderConfig, wind = 0): number {
  const theta = Math.atan(grade);
  const f = cfg.massKg * G * Math.sin(theta) + cfg.crr * cfg.massKg * G * Math.cos(theta) + 0.5 * RHO * cfg.cda * (v + wind) * Math.abs(v + wind);
  return Math.max(0, f * v);
}
