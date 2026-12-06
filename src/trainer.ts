// Rodillo: interfaz comun, version simulada (teclado) y version real por Bluetooth (FTMS).
export interface TrainerData { powerW: number; cadenceRpm: number; }
export interface Trainer {
  readonly name: string;
  onData: (d: TrainerData) => void;
  /** Pide al rodillo la pendiente actual (fraccion). El simulado lo ignora. */
  setGrade(grade: number): void;
  disconnect(): void;
}

export class KeyboardTrainer implements Trainer {
  name = 'Simulado (teclado)';
  onData: (d: TrainerData) => void = () => {};
  private power = 0;
  private cadence = 0;
  private timer: number;
  private handler = (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp') this.power = Math.min(1500, this.power + 10);
    if (e.key === 'ArrowDown') this.power = Math.max(0, this.power - 10);
    if (e.key === 'ArrowRight') this.cadence = Math.min(140, this.cadence + 2);
    if (e.key === 'ArrowLeft') this.cadence = Math.max(0, this.cadence - 2);
  };
  constructor() {
    window.addEventListener('keydown', this.handler);
    this.timer = window.setInterval(() => this.onData({ powerW: this.power, cadenceRpm: this.power > 0 ? Math.max(this.cadence, 60) : 0 }), 250);
  }
  setGrade() {}
  disconnect() { window.removeEventListener('keydown', this.handler); clearInterval(this.timer); }
}

const FTMS = 0x1826, BIKE_DATA = 0x2ad2, CONTROL = 0x2ad9;

export class FtmsTrainer implements Trainer {
  name = 'Bluetooth';
  onData: (d: TrainerData) => void = () => {};
  private control?: BluetoothRemoteGATTCharacteristic;
  private device!: BluetoothDevice;
  private lastGrade = NaN;

  static async connect(): Promise<FtmsTrainer> {
    const t = new FtmsTrainer();
    t.device = await navigator.bluetooth.requestDevice({ filters: [{ services: [FTMS] }] });
    t.name = t.device.name ?? 'Rodillo';
    const server = await t.device.gatt!.connect();
    const svc = await server.getPrimaryService(FTMS);
    const data = await svc.getCharacteristic(BIKE_DATA);
    await data.startNotifications();
    data.addEventListener('characteristicvaluechanged', (e) => t.parse((e.target as BluetoothRemoteGATTCharacteristic).value!));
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
    if (!(flags & 0x0001)) o += 2; // velocidad instantanea
    if (flags & 0x0002) o += 2; // velocidad media
    let cadence = 0, power = 0;
    if (flags & 0x0004) { cadence = v.getUint16(o, true) / 2; o += 2; }
    if (flags & 0x0008) o += 2; // cadencia media
    if (flags & 0x0010) o += 3; // distancia total
    if (flags & 0x0020) o += 2; // nivel de resistencia
    if (flags & 0x0040) { power = v.getInt16(o, true); o += 2; }
    this.onData({ powerW: Math.max(0, power), cadenceRpm: cadence });
  }

  setGrade(grade: number) {
    if (!this.control || Math.abs(grade - this.lastGrade) < 0.002) return;
    this.lastGrade = grade;
    const b = new DataView(new ArrayBuffer(7));
    b.setUint8(0, 0x11); // set indoor bike simulation
    b.setInt16(1, 0, true); // viento
    b.setInt16(3, Math.round(grade * 10000), true); // pendiente 0.01 %
    b.setUint8(5, 40); // crr 0.004
    b.setUint8(6, 51); // cw 0.51 kg/m
    this.control.writeValueWithoutResponse(b).catch(() => {});
  }
  disconnect() { this.device?.gatt?.disconnect(); }
}
