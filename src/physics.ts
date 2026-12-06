// Modelo fisico simple de ciclismo: potencia -> velocidad segun pendiente, masa y aerodinamica.
export const G = 9.81;
export const RHO = 1.225; // densidad del aire (kg/m3)

export interface RiderConfig {
  massKg: number; // ciclista + bici
  cda: number; // area aerodinamica (m2)
  crr: number; // resistencia a la rodadura
}

export const defaultRider: RiderConfig = { massKg: 80, cda: 0.32, crr: 0.004 };

/** Avanza un paso dt (s). Devuelve la nueva velocidad (m/s). grade en fraccion (0.05 = 5 %). */
export function stepSpeed(v: number, powerW: number, grade: number, cfg: RiderConfig, dt: number): number {
  const theta = Math.atan(grade);
  const vEff = Math.max(v, 1); // evita division por cero al arrancar
  const fDrive = powerW / vEff;
  const fGrav = cfg.massKg * G * Math.sin(theta);
  const fRoll = cfg.crr * cfg.massKg * G * Math.cos(theta);
  const fAero = 0.5 * RHO * cfg.cda * v * v;
  const a = (fDrive - fGrav - fRoll - fAero) / cfg.massKg;
  return Math.max(0, v + a * dt);
}
