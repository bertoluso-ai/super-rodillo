// Pulsometro Bluetooth (perfil estandar Heart Rate, servicio 0x180D).
const HR_SERVICE = 0x180d, HR_MEASUREMENT = 0x2a37;

export class HeartRateMonitor {
  name = 'Pulsómetro';
  onBpm: (bpm: number) => void = () => {};
  onDisconnect: () => void = () => {};
  private device!: BluetoothDevice;

  static async connect(): Promise<HeartRateMonitor> {
    const h = new HeartRateMonitor();
    h.device = await navigator.bluetooth.requestDevice({ filters: [{ services: [HR_SERVICE] }] });
    h.name = h.device.name ?? 'Pulsómetro';
    h.device.addEventListener('gattserverdisconnected', () => h.onDisconnect());
    let svc: BluetoothRemoteGATTService | undefined, lastErr: unknown;
    for (let attempt = 0; attempt < 3 && !svc; attempt++) {
      try {
        if (attempt) await new Promise((r) => setTimeout(r, 800 * attempt));
        svc = await (await h.device.gatt!.connect()).getPrimaryService(HR_SERVICE);
      } catch (e) { lastErr = e; try { h.device.gatt!.disconnect(); } catch { /* ya desconectado */ } }
    }
    if (!svc) throw new Error(`no se pudo conectar (${(lastErr as Error)?.message ?? 'sin detalle'}). Comprueba que la banda no esté conectada a otro dispositivo`);
    const ch = await svc.getCharacteristic(HR_MEASUREMENT);
    ch.addEventListener('characteristicvaluechanged', (e) => {
      const v = (e.target as BluetoothRemoteGATTCharacteristic).value!;
      h.onBpm(v.getUint8(0) & 1 ? v.getUint16(1, true) : v.getUint8(1)); // bit 0: formato de 16 bits
    });
    await ch.startNotifications();
    return h;
  }
  disconnect() { this.device?.gatt?.disconnect(); }
}
