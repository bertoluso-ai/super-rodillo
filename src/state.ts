// Seleccion del usuario en el menu (persistida).
import { defaultSpec, type WorkoutSpec } from './workouts';
import type { Response } from './response';
/** Opciones de carrera: que extras estan activos y a que % de tu FTP compiten los rivales. */
export interface RaceOpts { rivalPct: number; turbo: boolean; draft: boolean; attacks: boolean; boxes: boolean; wind: boolean; rain: boolean; sprints: boolean; ghost: boolean; }
export const defaultOpts: RaceOpts = { rivalPct: 100, turbo: true, draft: true, attacks: true, boxes: true, wind: true, rain: true, sprints: true, ghost: true };
export interface AppState extends WorkoutSpec { mode: 'free' | 'workout' | 'race' | 'cup' | 'online'; routeId: string; maxGrade: number; world: number; opts: RaceOpts; cupId: string; response: Response; gears: 'phys' | 'virt'; wfile: boolean; }
const KEY = 'rodillo.app.v3';
const defaults: AppState = { ...defaultSpec, mode: 'free', routeId: '', maxGrade: 0.12, world: 1, opts: { ...defaultOpts }, cupId: '', response: 'auto', gears: 'phys', wfile: false };
export const app: AppState = (() => { try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { ...defaults, ...s, opts: { ...defaultOpts, ...(s.opts ?? {}) } }; } catch { return { ...defaults, opts: { ...defaultOpts } }; } })();
export const saveApp = () => localStorage.setItem(KEY, JSON.stringify(app));
export const specOf = (): WorkoutSpec => ({ zone: app.zone, seriesMin: app.seriesMin, totalMin: app.totalMin, pos: app.pos, restMin: app.restMin, restPct: app.restPct });
export const isRace = () => app.mode === 'race' || app.mode === 'cup';
