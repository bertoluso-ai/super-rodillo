import { buildFit } from './fit';
// Graba la actividad (1 muestra/s) y la exporta como TCX (vatios y cadencia incluidos).
export interface Sample { t: number; powerW: number; cadenceRpm: number; speedMs: number; distanceM: number; hr: number; }

/** Nombre de archivo: el titulo de la actividad (sin tildes ni signos raros) o, si no hay, la fecha. */
const fileStem = (title: string, startMs: number) => (title ? title.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w .-]+/g, '').trim() : '') || `rodillo-${new Date(startMs).toISOString().slice(0, 16).replace(/[:T]/g, '-')}`;
export class Recorder {
  samples: Sample[] = [];
  private startedAt = 0;
  private lastSec = -1;

  get start() { return this.startedAt; }
  restore(samples: Sample[], startedAt: number) { this.samples = samples; this.startedAt = startedAt; this.lastSec = samples.length ? Math.floor(samples[samples.length - 1].t) : -1; }
  clear() { this.samples = []; this.lastSec = -1; this.startedAt = 0; }
  /** Llamar cada frame con el tiempo de actividad ya acumulado. */
  tick(elapsed: number, power: number, cadence: number, speed: number, distance: number, hr = 0) {
    if (!this.samples.length) this.startedAt = Date.now() - elapsed * 1000;
    const sec = Math.floor(elapsed);
    if (sec === this.lastSec) return;
    this.lastSec = sec;
    this.samples.push({ t: elapsed, powerW: Math.round(power), cadenceRpm: Math.round(cadence), speedMs: speed, distanceM: distance, hr: Math.round(hr) });
  }

  stats() {
    const n = this.samples.length;
    const avg = n ? this.samples.reduce((s, x) => s + x.powerW, 0) / n : 0;
    const last = this.samples[n - 1];
    return { seconds: last?.t ?? 0, distanceM: last?.distanceM ?? 0, avgPower: avg, maxPower: Math.max(0, ...this.samples.map((s) => s.powerW)) };
  }

  toTcx(name: string, geo: ((d: number) => { lat: number; lon: number; alt: number }) | null = null): string {
    const st = this.stats(), start = new Date(this.startedAt);
    const kj = this.samples.reduce((s, x) => s + x.powerW, 0) / 1000; // 1 s por muestra -> kJ ~ kcal
    const pts = this.samples.map((s) => { const p = geo?.(s.distanceM); return `<Trackpoint><Time>${new Date(this.startedAt + s.t * 1000).toISOString()}</Time>` +
      (p ? `<Position><LatitudeDegrees>${p.lat.toFixed(6)}</LatitudeDegrees><LongitudeDegrees>${p.lon.toFixed(6)}</LongitudeDegrees></Position><AltitudeMeters>${p.alt.toFixed(1)}</AltitudeMeters>` : '') +
      `<DistanceMeters>${s.distanceM.toFixed(1)}</DistanceMeters>${s.hr > 0 ? `<HeartRateBpm><Value>${s.hr}</Value></HeartRateBpm>` : ''}<Cadence>${s.cadenceRpm}</Cadence>` +
      `<Extensions><TPX xmlns="http://www.garmin.com/xmlschemas/ActivityExtension/v2"><Speed>${s.speedMs.toFixed(2)}</Speed><Watts>${s.powerW}</Watts></TPX></Extensions></Trackpoint>`; }).join('');
    const esc = name.replace(/[<>&"]/g, '');
    return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="Biking"><Id>${start.toISOString()}</Id>` +
      `<Lap StartTime="${start.toISOString()}"><TotalTimeSeconds>${st.seconds.toFixed(0)}</TotalTimeSeconds><DistanceMeters>${st.distanceM.toFixed(1)}</DistanceMeters>` +
      `<Calories>${Math.round(kj)}</Calories><Intensity>Active</Intensity><TriggerMethod>Manual</TriggerMethod><Track>${pts}</Track></Lap><Notes>${esc}</Notes></Activity></Activities></TrainingCenterDatabase>`;
  }

  /** FIT como ciclismo virtual: Strava lo clasifica solo como "Virtual Ride", con mapa y perfil si la ruta tiene coordenadas. */
  downloadFit(geo: ((d: number) => { lat: number; lon: number; alt: number }) | null = null, gainM = 0, title = '') {
    const st = this.stats();
    const bytes = buildFit(this.samples, geo, { startMs: this.startedAt, gainM, avgPower: st.avgPower, maxPower: st.maxPower, name: title });
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `${fileStem(title, this.startedAt)}.fit`;
    a.click(); URL.revokeObjectURL(a.href);
  }

  download(name: string, geo: ((d: number) => { lat: number; lon: number; alt: number }) | null = null) {
    const blob = new Blob([this.toTcx(name, geo)], { type: 'application/vnd.garmin.tcx+xml' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${fileStem(name, this.startedAt)}.tcx`;
    a.click(); URL.revokeObjectURL(a.href);
  }
}
