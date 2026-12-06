// Mando Zwift Click (BLE propio de Zwift). Protocolo por ingenieria inversa: ver comentarios.
// Servicio 0xFC82; tras suscribirse a las notificaciones se escribe "RideOn" en el punto de control.
// Los mensajes de botones empiezan por 0x37 seguido de protobuf: campo 1 = boton "+", campo 2 = boton "-";
// valor 0 = pulsado, 1 = suelto (SUPOSICION a validar con el mando real; se registra el hex en consola).
const ADVERTISED = '0000fc82-0000-1000-8000-00805f9b34fb'; // el que anuncia el mando
const SERVICE = '00000001-19ca-4651-86e5-fa29dcdd09d1'; // el servicio GATT con las caracteristicas
const MEASURE = '00000002-19ca-4651-86e5-fa29dcdd09d1';
const CONTROL = '00000003-19ca-4651-86e5-fa29dcdd09d1';
const RESPONSE = '00000004-19ca-4651-86e5-fa29dcdd09d1';

const HOLD_MS = 500, REPEAT_MS = 250; // al mantener pulsado, repite el cambio

export class ZwiftClick {
  onShift: (dir: 1 | -1) => void = () => {};
  private holds = new Map<number, { delay: number; repeat: number }>();
  onRaw: (hex: string) => void = () => {};
  name = 'Zwift Click';
  private device!: BluetoothDevice;
  private prev = new Map<number, number>();

  static async connect(): Promise<ZwiftClick> {
    const c = new ZwiftClick();
    c.device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [ADVERTISED] }, { namePrefix: 'Zwift' }, { manufacturerData: [{ companyIdentifier: 0x094a }] }],
      optionalServices: [SERVICE, ADVERTISED],
    });
    c.name = c.device.name ?? 'Zwift Click';
    const server = await c.device.gatt!.connect();
    let svc: BluetoothRemoteGATTService;
    try { svc = await server.getPrimaryService(SERVICE); }
    catch {
      const all = await server.getPrimaryServices().catch(() => []);
      console.warn('[click] servicios visibles:', all.map((x) => x.uuid));
      throw new Error('servicio no encontrado; visibles: ' + (all.map((x) => x.uuid).join(', ') || 'ninguno'));
    }
    const handler = (e: Event) => c.parse((e.target as BluetoothRemoteGATTCharacteristic).value!);
    for (const id of [MEASURE, RESPONSE]) {
      try {
        const ch = await svc.getCharacteristic(id);
        ch.addEventListener('characteristicvaluechanged', handler);
        await ch.startNotifications();
      } catch { /* algunas versiones no exponen todas */ }
    }
    const ctl = await svc.getCharacteristic(CONTROL);
    const hello = new TextEncoder().encode('RideOn');
    await ctl.writeValueWithoutResponse(hello).catch(() => ctl.writeValueWithResponse(hello));
    return c;
  }

  private parse(v: DataView) {
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ');
    console.debug('[click]', hex);
    this.onRaw(hex);
    if (bytes[0] !== 0x37) return;
    const fields = readVarints(bytes.subarray(1));
    for (const [field, value] of fields) {
      const before = this.prev.get(field);
      this.prev.set(field, value);
      if (before === undefined || before === value) continue;
      const dir = field === 1 ? 1 : field === 2 ? -1 : 0;
      if (!dir) continue;
      if (value === 0) { // pulsado: cambia ya; si se mantiene, repite
        this.onShift(dir);
        const h = { delay: 0, repeat: 0 };
        h.delay = window.setTimeout(() => { h.repeat = window.setInterval(() => this.onShift(dir), REPEAT_MS); }, HOLD_MS);
        this.holds.set(field, h);
      } else this.release(field);
    }
  }
  private release(field: number) {
    const h = this.holds.get(field); this.holds.delete(field);
    if (h) { clearTimeout(h.delay); clearInterval(h.repeat); }
  }
  disconnect() { for (const f of [...this.holds.keys()]) this.release(f); this.device?.gatt?.disconnect(); }
}

/** Lee los campos varint (wire type 0) de un mensaje protobuf plano; ignora el resto. */
function readVarints(b: Uint8Array): Map<number, number> {
  const out = new Map<number, number>();
  let i = 0;
  const varint = () => { let r = 0, s = 0; while (i < b.length) { const x = b[i++]; r += (x & 0x7f) * 2 ** s; s += 7; if (!(x & 0x80)) break; } return r; };
  while (i < b.length) {
    const tag = varint(), field = tag >> 3, wire = tag & 7;
    if (wire === 0) out.set(field, varint());
    else if (wire === 2) i += varint();
    else if (wire === 1) i += 8;
    else if (wire === 5) i += 4;
    else break;
  }
  return out;
}
