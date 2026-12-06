// Turbo: sosten una potencia alta (>= 95 % del FTP) durante CHARGE_S segundos y obtienes un impulso de
// velocidad durante BOOST_S. Si aflojas, la carga baja despacio (un bache de unos segundos no la pierde).
export const TURBO = { threshold: 0.95, chargeS: 20, boostS: 8, mult: 1.15, decayS: 40 };

export class Turbo {
  charge = 0; boostLeft = 0; onStart: (() => void) | null = null;
  get active() { return this.boostLeft > 0; }
  extraLeft = 0; // viento de cola de una caja
  reset() { this.charge = 0; this.boostLeft = 0; this.extraLeft = 0; }
  addCharge(x: number) { this.charge = Math.min(1, this.charge + x); }
  /** Devuelve el multiplicador de velocidad. */
  update(dt: number, powerW: number, ftp: number, enabled = true): number {
    const extra = this.extraLeft > 0 ? 1.1 : 1; this.extraLeft = Math.max(0, this.extraLeft - dt);
    if (!enabled) return extra;
    if (this.boostLeft > 0) { this.boostLeft = Math.max(0, this.boostLeft - dt); return TURBO.mult; }
    if (powerW >= ftp * TURBO.threshold) this.charge += dt / TURBO.chargeS; else this.charge -= dt / TURBO.decayS;
    this.charge = Math.max(0, this.charge);
    if (this.charge >= 1) { this.charge = 0; this.boostLeft = TURBO.boostS; this.onStart?.(); return TURBO.mult; }
    return extra;
  }
}
