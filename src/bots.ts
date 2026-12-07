// Rivales de la carrera: ciclistas con FTP parecido al tuyo, misma fisica y un caracter segun quien sean:
// escaladores que aprietan en las subidas, rodadores que van fuertes en llano, esprinters con punta final.
// Ademas atacan de vez en cuando (hay que responder con vatios).
import { stepSpeed, draftFactor, draftAt, airDensity, type RiderConfig } from './physics';
import { gradeAt, altitude } from './course';
import { RIDERS, type RiderDef } from './riders';

export interface Style { cl: number; fl: number; sp: number; aggr: number; tag: string; }
/** cl = en subida, fl = en llano/bajada, sp = punta final y sprints, aggr = ganas de atacar. */
export const STYLES: Record<string, Style> = {
  merckx: { cl: 1.03, fl: 1.03, sp: 1.03, aggr: 1.0, tag: 'COMPLETO' },
  anquetil: { cl: 0.98, fl: 1.05, sp: 1.0, aggr: 0.8, tag: 'CRONOMAN' },
  indurain: { cl: 1.0, fl: 1.07, sp: 0.96, aggr: 0.6, tag: 'RODADOR' },
  hinault: { cl: 1.03, fl: 1.02, sp: 1.0, aggr: 1.3, tag: 'ATACANTE' },
  pogacar: { cl: 1.08, fl: 1.02, sp: 1.03, aggr: 1.5, tag: 'ESCALADOR' },
  coppi: { cl: 1.06, fl: 1.02, sp: 1.0, aggr: 1.1, tag: 'ESCALADOR' },
  vdp: { cl: 1.0, fl: 1.06, sp: 1.08, aggr: 1.3, tag: 'EXPLOSIVO' },
  vanaert: { cl: 0.97, fl: 1.07, sp: 1.06, aggr: 1.0, tag: 'RODADOR' },
  boonen: { cl: 0.95, fl: 1.05, sp: 1.1, aggr: 0.8, tag: 'ESPRINTER' },
  cancellara: { cl: 0.95, fl: 1.09, sp: 1.03, aggr: 1.0, tag: 'RODADOR' },
  valverde: { cl: 1.04, fl: 1.0, sp: 1.07, aggr: 1.1, tag: 'PUNCHER' },
  vingegaard: { cl: 1.08, fl: 1.01, sp: 0.98, aggr: 0.8, tag: 'ESCALADOR' },
};

export type Mood = 'steady' | 'easy' | 'sit' | 'push';
export interface Bot {
  def: RiderDef; style: Style; cfg: RiderConfig; ftp: number; effort: number; phase: number; lane: number;
  d: number; v: number; power: number; finishT: number | null; phase2: number;
  attackLeft: number; tired: number; nextAttack: number; hot: number; // hot: tramo de sprint/premio (esfuerzo extra)
  remote?: { id: string; alias: string }; // jugador humano de una sala online (su posicion llega por red)
  bonusS: number; fxMul: number; fxLeft: number; // efecto de objeto (jeringa, chincheta...)
  mood: Mood; moodLeft: number; wbal: number; spent: boolean; // wbal: reserva para esfuerzos por encima del FTP
}
// Nivel individual respecto al % elegido: unos mas flojos y otros mas fuertes (84-96 % si eliges 90) + forma del dia
const LEVEL = [-0.06, -0.03, 0.0, 0.03, 0.055], MASS_MUL = [1.06, 0.97, 1.0, 0.94, 1.03], LANES = [-2.3, 1.2, -0.9, 2.3, 0.2];

/** Elige rivales al azar (o los ids dados, para repetir los de una copa). */
export function pickBotIds(playerId: string, n = 5): string[] {
  return RIDERS.filter((r) => r.id !== playerId).sort(() => Math.random() - 0.5).slice(0, n).map((r) => r.id);
}
/** `ftp` = potencia media a la que compite el pelotón (tu FTP x el % elegido); cada uno se desvia de ella. */
export function makeBots(ids: string[], ftp: number, massKg: number, cda: number, crr: number): Bot[] {
  const lv = [...LEVEL].sort(() => Math.random() - 0.5);
  return ids.map((id, i) => {
    const def = RIDERS.find((r) => r.id === id)!, style = STYLES[id] ?? STYLES.merckx, form = (Math.random() - 0.5) * 0.04;
    return {
      def, style, cfg: { massKg: massKg * MASS_MUL[i], cda, crr }, ftp: ftp * (1 + lv[i] + form), effort: 1, phase: Math.random() * 6.28, lane: LANES[i],
      d: 0, v: 0, power: 0, finishT: null, phase2: 0, attackLeft: 0, tired: 0, nextAttack: 50 + Math.random() * 60 / style.aggr, hot: 0,
      mood: 'steady', moodLeft: 10 + Math.random() * 20, wbal: 1, spent: false, bonusS: 0, fxMul: 1, fxLeft: 0,
    };
  });
}

export interface BotCtx { t: number; dt: number; finish: number; wind: number; crrMul: number; gapAhead: number; gapPlayer: number; }
const MOOD_MUL: Record<Mood, number> = { steady: 1.02, easy: 0.93, sit: 0.95, push: 1.14 };
const PACE = 0.95; // calibrado con tests/pace.test.ts: la potencia media real de los rivales coincide (±2 %) con el % elegido
const THR = 0.88; // la potencia media del rival es ~88 % de su umbral real: lo que gasta por encima sale de su reserva
/** Decide la actitud del siguiente rato segun terreno, caracter, reserva y distancia a ti. */
function chooseMood(b: Bot, g: number, c: BotCtx): Mood {
  const w: Record<Mood, number> = { steady: 0.4, easy: 0.15, sit: 0.2, push: 0.25 };
  if (g > 0.025) { w.push += b.style.cl > 1.02 ? 0.25 : 0; w.sit += b.style.cl < 1 ? 0.2 : 0; }          // escaladores aprietan, el resto aguanta
  if (g < -0.01) { w.easy += 0.3; w.push -= 0.1; }                                                       // bajando no hace falta pedalear
  if (b.style.fl > 1.05 && Math.abs(g) < 0.02) w.push += 0.15;                                           // los rodadores tiran en el llano
  if (c.gapAhead < 15) w.sit += 0.35; else w.sit = Math.max(0, w.sit - 0.15);                            // a rueda solo si hay alguien delante
  if (b.wbal < 0.35) { w.easy += 0.5; w.sit += 0.3; w.push = 0; }                                         // sin reserva: a recuperar
  if (c.gapPlayer < -250) { w.easy += 0.35; w.push *= 0.4; }                                             // ya les llevan ventaja de sobra: aflojan
  else if (c.gapPlayer > 250) { w.push += 0.35; w.easy *= 0.5; }                                         // vas muy por delante: aprietan para engancharte
  const tot = Object.values(w).reduce((a, x) => a + Math.max(0, x), 0); let x = Math.random() * tot;
  for (const k of Object.keys(w) as Mood[]) { x -= Math.max(0, w[k]); if (x <= 0) return k; }
  return 'steady';
}

/** Avanza un rival. Devuelve 'attack' el instante en que arranca un ataque. */
export function stepBot(b: Bot, c: BotCtx): 'attack' | undefined {
  const { t, dt, finish } = c;
  if (b.finishT !== null) { b.d += b.v * dt; return; } // ya llego: sigue rodando
  const g = gradeAt(b.d), climb = Math.max(-1, Math.min(1, g / 0.06));
  const terrain = g > 0.015 ? b.style.cl : b.style.fl;
  b.moodLeft -= dt; if (b.moodLeft <= 0) { b.mood = chooseMood(b, g, c); b.moodLeft = 15 + Math.random() * 60; }
  let ev: 'attack' | undefined;
  if (b.attackLeft > 0) { b.attackLeft -= dt; if (b.attackLeft <= 0) b.tired = 14; }
  else if (b.tired > 0) b.tired -= dt;
  else if (t >= b.nextAttack && b.d < finish - 2000 && b.wbal > 0.6 && !b.spent && (g > 0.02 || b.style.tag !== 'ESCALADOR')) {
    b.attackLeft = 8 + Math.random() * 5; b.nextAttack = t + (55 + Math.random() * 70) / b.style.aggr; ev = 'attack';
  }
  const surge = 1 + 0.04 * Math.sin(t / 19 + b.phase), start = t < 8 ? 1.35 : 1;
  const draft = draftAt(c.gapAhead); // a rueda de alguien (o de ti)
  let pw = b.ftp * PACE * b.effort * terrain * (1 + (climb > 0 ? 0.16 : 0.45) * climb) * MOOD_MUL[b.mood] * surge * start;
  if (b.mood === 'sit' && draft > 0.3) pw *= 0.95;          // cómodo a rueda
  if (b.attackLeft > 0) pw *= 1.22; else if (b.tired > 0) pw *= 0.93;
  if (b.hot > 0) pw = Math.max(pw, b.ftp * (0.95 + 0.25 * b.style.sp * (b.style.sp - 0.9)) * b.style.sp); // sprint / premio de montana
  if (finish - b.d < 450) pw = Math.max(pw, b.ftp * 1.1 * b.style.sp); // punta final
  // reserva: por encima del FTP se gasta, por debajo se recupera; sin reserva no pueden mantener el ritmo
  const ratio = pw / (b.ftp / THR);
  b.wbal = Math.max(0, Math.min(1, b.wbal + (ratio > 1 ? -(ratio - 1) * dt / 12 : (1 - ratio) * dt / 70)));
  if (b.wbal < 0.12) b.spent = true; else if (b.wbal > 0.45) b.spent = false;
  if (b.spent && finish - b.d > 450) pw = Math.min(pw, b.ftp * 0.95);
  if (b.fxLeft > 0) b.fxLeft -= dt;
  const phys = b.fxLeft > 0 ? pw * b.fxMul : pw; // el objeto cambia la potencia que llega a la rueda, no la reserva
  b.power = phys;
  b.v = stepSpeed(b.v, phys, g, { ...b.cfg, rho: airDensity(altitude(b.d)), cda: b.cfg.cda * (1 - 0.38 * draft * draftFactor(g)), crr: b.cfg.crr * c.crrMul }, dt, c.wind);
  b.d += b.v * dt;
  if (b.d >= finish) b.finishT = t - (b.d - finish) / Math.max(b.v, 1);
  return ev;
}
