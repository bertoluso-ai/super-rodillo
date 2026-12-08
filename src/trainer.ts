// Rodillo: interfaz comun, version simulada (teclado) y version real por Bluetooth (FTMS).
export interface TrainerData { powerW: number; cadenceRpm: number; speedMs?: number; }
export interface Trainer {
  readonly name: string;
  /** true si el rodillo acepta potencia objetivo (permite marchas virtuales). */
  readonly controllable: boolean;
  onData: (d: TrainerData) => void;
  /** Pide al rodillo la pendiente actual (fraccion). El simulado lo ignora. */
  setGrade(grade: number): void;
  /** Modo ERG: fija la potencia objetivo (W). null vuelve al modo pendiente. */
  setTargetPower(watts: number | null): void;
  disconnect(): void;
  /** Ajusta cada cuanto (ms) y con que cambio minimo (W) se envia la potencia objetivo. */
  tune?(intervalMs: number, deadbandW: number): void;
  /** Ultima potencia objetivo enviada de verdad al rodillo (para la telemetria). */
  readonly sentW?: number | null;
  /** Modo simulacion con una pendiente efectiva (la marcha virtual se traduce en pendiente). null/undefined si no lo soporta. */
  setSim?(grade: number): void;
}

export class KeyboardTrainer implements Trainer {
  name = 'Simulado (teclado)';
  readonly controllable = false;
  onData: (d: TrainerData) => void = () => {};
  private power = 0;
  private cadence = 0;
  private target: number | null = null;
  private timer: number;
  private handler = (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp') this.power = Math.min(1500, this.power + 10);
    if (e.key === 'ArrowDown') this.power = Math.max(0, this.power - 10);
    if (e.key === 'ArrowRight') this.cadence = Math.min(140, this.cadence + 2);
    if (e.key === 'ArrowLeft') this.cadence = Math.max(10, this.cadence - 2);
  };
  constructor() {
    window.addEventListener('keydown', this.handler);
    this.timer = window.setInterval(() => { const p = this.target ?? this.power; this.onData({ powerW: p, cadenceRpm: p > 0 ? (this.cadence || 60) : 0 }); }, 250);
  }
  setGrade() {}
  setTargetPower(w: number | null) { this.target = w; }
  disconnect() { window.removeEventListener('keydown', this.handler); clearInterval(this.timer); }
}

const FTMS = 0x1826, BIKE_DATA = 0x2ad2, CONTROL = 0x2ad9;

export class FtmsTrainer implements Trainer {
  name = 'Bluetooth';
  get controllable() { return !!this.control; }
  onDisconnect: () => void = () => {};
  onData: (d: TrainerData) => void = () => {};
  private control?: BluetoothRemoteGATTCharacteristic;
  private device!: BluetoothDevice;
  private lastGrade = NaN;
  private lastTarget: number | null = null;
  private lastTargetAt = 0;
  private intervalMs = 250; private deadbandW = 2;
  tune(intervalMs: number, deadbandW: number) { this.intervalMs = intervalMs; this.deadbandW = deadbandW; }
  get sentW() { return this.lastTarget; }
  private powerMin = 0; private powerMax = 4000; private pendingW: number | null = null; private sending = false;
  private queue: Promise<unknown> = Promise.resolve();
  private write(b: Uint8Array | DataView) {
    const c = this.control; if (!c) return;
    this.queue = this.queue.then(() => c.writeValueWithResponse(b as BufferSource)).catch(() => {});
  }

  static async connect(): Promise<FtmsTrainer> {
    const t = new FtmsTrainer();
    t.device = await navigator.bluetooth.requestDevice({ filters: [{ services: [FTMS] }] });
    t.name = t.device.name ?? 'Rodillo';
    // El primer intento falla a menudo ("GATT Server is disconnected"): reintentar con una pausa.
    let svc!: BluetoothRemoteGATTService, lastErr: unknown;
    for (let attempt = 0; attempt < 4 && !svc; attempt++) {
      try {
        if (attempt) await new Promise((r) => setTimeout(r, 800 * attempt));
        const server = await t.device.gatt!.connect();
        svc = await server.getPrimaryService(FTMS);
      } catch (e) { lastErr = e; try { t.device.gatt!.disconnect(); } catch { /* ya desconectado */ } }
    }
    if (!svc) throw new Error(`el rodillo corta la conexión (${(lastErr as Error)?.message ?? 'sin detalle'}). Cierra Zwift/Wahoo u otras apps que lo usen, quítalo de los dispositivos Bluetooth de Windows si está emparejado, despiértalo pedaleando y reintenta`);
    t.device.addEventListener('gattserverdisconnected', () => t.onDisconnect());
    const data = await svc.getCharacteristic(BIKE_DATA);
    await data.startNotifications();
    data.addEventListener('characteristicvaluechanged', (e) => t.parse((e.target as BluetoothRemoteGATTCharacteristic).value!));
    try { // rango de potencia que admite el rodillo (0x2AD8): sint16 min, sint16 max, uint16 paso
      const rng = await (await svc.getCharacteristic(0x2ad8)).readValue(); t.powerMin = rng.getInt16(0, true); t.powerMax = rng.getInt16(2, true);
    } catch { /* no lo expone: se queda el rango por defecto */ }
    try {
      t.control = await svc.getCharacteristic(CONTROL);
      await t.control.startNotifications().catch(() => {});
      await t.control.writeValueWithResponse(new Uint8Array([0x00])); // pedir control
      await t.control.writeValueWithResponse(new Uint8Array([0x07])); // start
    } catch { t.control = undefined; } // sin control: solo lectura de datos
    return t;
  }

  private parse(v: DataView) {
    const flags = v.getUint16(0, true);
    let o = 2;
    let speedMs = 0;
    if (!(flags & 0x0001)) { speedMs = v.getUint16(o, true) / 360; o += 2; } // velocidad instantanea (0,01 km/h)
    if (flags & 0x0002) o += 2; // velocidad media
    let cadence = 0, power = 0;
    if (flags & 0x0004) { cadence = v.getUint16(o, true) / 2; o += 2; }
    if (flags & 0x0008) o += 2; // cadencia media
    if (flags & 0x0010) o += 3; // distancia total
    if (flags & 0x0020) o += 2; // nivel de resistencia
    if (flags & 0x0040) { power = v.getInt16(o, true); o += 2; }
    this.onData({ powerW: Math.max(0, power), cadenceRpm: cadence, speedMs });
  }

  setGrade(grade: number) {
    if (!this.control || this.lastTarget !== null || Math.abs(grade - this.lastGrade) < 0.002) return;
    this.lastGrade = grade;
    const b = new DataView(new ArrayBuffer(7));
    b.setUint8(0, 0x11); // set indoor bike simulation
    b.setInt16(1, 0, true); // viento
    b.setInt16(3, Math.round(grade * 10000), true); // pendiente 0.01 %
    b.setUint8(5, 40); // crr 0.004
    b.setUint8(6, 20); // cw 0.20 kg/m = 0.5 * 1.225 * CdA 0.32 (unidad 0.01 kg/m)
    this.write(b);
  }
  private lastSimAt = 0;
  /** Simulacion con pendiente efectiva (marchas en modo SIM): cambia de ERG a simulacion sin esperar a ninguna otra orden. */
  setSim(grade: number) {
    if (!this.control) return;
    const now = performance.now(), g = Math.max(-0.15, Math.min(0.3, grade));
    if (now - this.lastSimAt < 150 || (this.lastTarget === null && Math.abs(g - this.lastGrade) < 0.003)) return;
    this.lastSimAt = now; this.lastTarget = null; this.lastGrade = g;
    const b = new DataView(new ArrayBuffer(7));
    b.setUint8(0, 0x11); b.setInt16(1, 0, true); b.setInt16(3, Math.round(g * 10000), true); b.setUint8(5, 0); b.setUint8(6, 0); // sin rodadura ni aire propios: el rodillo aplica solo m·g·pendiente; el resto (rodadura, aire, marcha) lo calcula el juego
    this.write(b);
  }
  setTargetPower(watts: number | null) {
    if (!this.control) return;
    const w = watts === null ? null : Math.round(watts);
    if (w === this.lastTarget) return;
    const now = performance.now();
    if (w !== null && this.lastTarget !== null && (Math.abs(w - this.lastTarget) < this.deadbandW || now - this.lastTargetAt < this.intervalMs)) return; // no saturar el BLE
    this.lastTarget = w; this.lastTargetAt = now;
    if (w === null) { this.lastGrade = NaN; return; } // setGrade retoma el control
    this.sendTarget(Math.max(this.powerMin, Math.min(this.powerMax, w)));
  }
  /** Potencia objetivo: si hay una escritura en curso solo se conserva la ultima (no se acumula una cola de valores viejos). */
  private sendTarget(w: number) {
    this.pendingW = w; if (this.sending || !this.control) return; this.sending = true;
    this.queue = this.queue.then(async () => {
      while (this.pendingW !== null && this.control) {
        const v = this.pendingW; this.pendingW = null;
        const b = new DataView(new ArrayBuffer(3)); b.setUint8(0, 0x05); b.setInt16(1, v, true); // set target power
        try { await this.control.writeValueWithResponse(b); } catch { /* se reintenta con el siguiente valor */ }
      }
      this.sending = false;
    });
  }
  disconnect() { this.device?.gatt?.disconnect(); }
}
