// Transmision virtual 2x12: platos 36/52 y cassette 11-34 de 12 velocidades. Se combinan los 24 desarrollos,
// se ordenan de mas ligero a mas duro y se eliminan los (casi) repetidos: el ciclista sube y baja por una
// unica lista de marchas con "+" y "-".
const CHAINRINGS = [36, 52];
const COGS = [34, 30, 27, 24, 21, 19, 17, 15, 14, 13, 12, 11];
const MIN_STEP = 1.03; // dos marchas a menos de un 3 % de diferencia cuentan como la misma
export const WHEEL_CIRCUMFERENCE = 2.1; // m (700x25c)

export interface Gear { chainring: number; cog: number; ratio: number; }

export function buildGears(): Gear[] {
  // penalizacion por cruce de cadena: plato pequeño con piñones pequeños, o grande con piñones grandes
  const cross = (g: Gear) => (g.chainring === CHAINRINGS[0] ? COGS.indexOf(g.cog) : COGS.length - 1 - COGS.indexOf(g.cog));
  const all = CHAINRINGS.flatMap((c) => COGS.map((k) => ({ chainring: c, cog: k, ratio: c / k })));
  all.sort((a, b) => a.ratio - b.ratio);
  const out: Gear[] = [];
  for (const g of all) {
    const prev = out[out.length - 1];
    if (!prev || g.ratio / prev.ratio >= MIN_STEP) out.push(g);
    else if (cross(g) < cross(prev)) out[out.length - 1] = g; // en un grupo de repetidas, la que menos cruza
  }
  return out;
}

export class Drivetrain {
  readonly gears = buildGears();
  readonly count = this.gears.length;
  gear = this.mid(); // 1..count; se empieza siempre en un desarrollo medio (~52x26)
  /** Marcha mas cercana a 52x26 (relacion 2,0). */
  mid() { let b = 1; this.gears.forEach((x, i) => { if (Math.abs(x.ratio - 2) < Math.abs(this.gears[b - 1].ratio - 2)) b = i + 1; }); return b; }
  reset() { this.gear = this.mid(); }
  private get g() { return this.gears[this.gear - 1]; }
  get ratio() { return this.g.ratio; }
  get label() { return `${this.g.chainring}×${this.g.cog}`; }
  shift(dir: 1 | -1) { this.gear = Math.min(this.count, Math.max(1, this.gear + dir)); }
  /** Velocidad (m/s) para una cadencia (rpm) en la marcha actual. */
  speedAt(cadenceRpm: number) { return (cadenceRpm / 60) * this.ratio * WHEEL_CIRCUMFERENCE; }
}
