// Perfil del ciclista, persistido en localStorage.
import type { RiderConfig } from './physics';

export interface Profile extends RiderConfig { ftp: number; rider: string; }
const KEY = 'rodillo.profile.v1';
export const defaultProfile: Profile = { massKg: 80, cda: 0.32, crr: 0.004, ftp: 200, rider: 'merckx' };

export function loadProfile(): Profile {
  try { return { ...defaultProfile, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { ...defaultProfile }; }
}
export function saveProfile(p: Profile) { localStorage.setItem(KEY, JSON.stringify(p)); }
