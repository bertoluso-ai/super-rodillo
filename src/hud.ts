// HUD de la pantalla de ruta: panel de potencia, barra central, intervalos y minimapa.
import { itemIcon, ITEMS, EFFECT_S, type ItemId } from './items';
import { getCourse, elevation } from './course';
import { ZONE_BOUNDS, ZONE_COLORS, zoneOf } from './zones';
import type { Workout } from './workouts';

const $ = (id: string) => document.getElementById(id)!;
const cache = new Map<string, string>();
function set(id: string, v: string) { if (cache.get(id) !== v) { cache.set(id, v); $(id).textContent = v; } }
export const fmtTime = (s: number) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
const fmtDur = (s: number) => (s < 60 ? `${s}s` : s % 60 ? fmtTime(s) : `${s / 60} min`);

export interface WorkoutHud { workout: Workout; index: number; inStep: number; target: number; }
export interface HudData {
  power: number; cadence: number; hr: number; speedKmh: number; distanceM: number; gainM: number; elapsed: number; grade: number;
  avgHr: number; avgCad: number; energyKj: number; avgPower: number; ftp: number; massKg: number; gear: number; gearCount: number; gearLabel: string;
  progress: number | null; workout: WorkoutHud | null;
}

let zoomProfile = false, wIndex = -2, wRef: Workout | null = null;

export function initHud() {
  // barra de zonas con anchos proporcionales
  const bar = $('zonebar');
  ZONE_COLORS.forEach((c, i) => { const s = document.createElement('span'); s.style.flex = String(ZONE_BOUNDS[i + 1] - ZONE_BOUNDS[i]); s.style.background = c; bar.appendChild(s); });
  const mark = document.createElement('em'); mark.id = 'zone-mark'; bar.appendChild(mark);
  $('h-map').addEventListener('click', () => { zoomProfile = !zoomProfile; });
  window.addEventListener('keydown', (e) => { if ((e.key === 'v' || e.key === 'V') && !(e.target instanceof HTMLInputElement)) zoomProfile = !zoomProfile; });
}

export function resetHud() { wIndex = -2; wRef = null; cache.clear(); }

export function updateHud(d: HudData) {
  set('h-power', String(Math.round(d.power)));
  $('zone-mark').style.left = `${Math.min(d.power / d.ftp, 1.8) / 1.8 * 100}%`;
  const pw = $('h-power');
  const cls = !d.workout ? '' : Math.abs(d.power - d.workout.target) <= d.workout.target * 0.07 ? 'ok' : d.power < d.workout.target ? 'low' : 'high';
  if (pw.className !== cls) pw.className = cls;
  set('h-cad', String(Math.round(d.cadence)));
  set('h-hr', d.hr > 0 ? String(Math.round(d.hr)) : '--');
  set('h-avg', String(Math.round(d.avgPower))); set('h-hravg', d.avgHr > 0 ? String(Math.round(d.avgHr)) : '--');
  set('h-kj', String(Math.round(d.energyKj))); set('h-kcal', String(Math.round(d.energyKj * 0.239 / 0.24))); // ~24 % de eficiencia: kcal ≈ kJ
  set('h-wkg', (d.power / d.massKg).toFixed(1)); set('h-wkgavg', (d.avgPower / d.massKg).toFixed(1)); set('h-cadavg', String(Math.round(d.avgCad)));
  set('h-gear', `${d.gear}/${d.gearCount}`); set('h-gear-l', d.gearLabel);
  set('h-speed', d.speedKmh.toFixed(1));
  set('h-dist', (d.distanceM / 1000).toFixed(1));
  set('h-gain', String(Math.round(d.gainM)));
  set('h-time', fmtTime(d.elapsed));
  const prog = $('h-prog').parentElement!; prog.style.visibility = d.progress === null ? 'hidden' : 'visible';
  if (d.progress !== null) $('h-prog').style.width = `${Math.min(1, d.progress) * 100}%`;
  updateWorkout(d);
  drawMinimap(d);
}

function updateWorkout(d: HudData) {
  const w = d.workout, list = $('h-wlist'), box = $('w-box');
  list.hidden = box.hidden = !w;
  if (!w) return;
  const step = w.workout.steps[w.index];
  if (wRef !== w.workout || wIndex !== w.index) { // reconstruir la lista solo al cambiar de paso
    wRef = w.workout; wIndex = w.index;
    $('wl-title').textContent = w.workout.name.toUpperCase();
    const rows = w.workout.steps.slice(Math.max(0, w.index - 1), w.index + 9).map((s, k) => {
      const i = Math.max(0, w.index - 1) + k, avg = (s.startPct + s.endPct) / 2;
      const txt = s.startPct === s.endPct ? `${fmtDur(s.durationS)} @ ${Math.round(s.startPct * d.ftp)}w` : `${fmtDur(s.durationS)} ${Math.round(s.startPct * d.ftp)}→${Math.round(s.endPct * d.ftp)}w`;
      return `<div class="wrow ${i === w.index ? 'cur' : i < w.index ? 'done' : ''}" style="background:${ZONE_COLORS[zoneOf(avg) - 1]}">${txt}</div>`;
    });
    const rest = w.workout.steps.length - (w.index + 9);
    $('wl-rows').innerHTML = rows.join('') + (rest > 0 ? `<div class="wrow" style="background:#56627c">+${rest} más</div>` : '');
  }
  set('wb-w', String(Math.round(w.target)));
  set('wb-for', step.startPct === step.endPct ? `durante ${fmtDur(step.durationS)}` : `rampa ${Math.round(step.startPct * d.ftp)}→${Math.round(step.endPct * d.ftp)} W`);
  set('wb-left', fmtTime(Math.ceil(step.durationS - w.inStep)));
  $('wb-fill').style.width = `${(w.inStep / step.durationS) * 100}%`;
  const next = w.workout.steps[w.index + 1];
  set('wb-msg', next ? `SIGUE: ${next.label.toUpperCase()} ${Math.round(next.startPct * d.ftp)}W` : 'ULTIMO TRAMO');
}

// ---------------- minimapa ----------------
const pathCache = new WeakMap<object, { px: Float32Array; py: Float32Array }>();
function projectedPath(c: NonNullable<ReturnType<typeof getCourse>['track']>, key: object, w: number, h: number) {
  let p = pathCache.get(key);
  if (!p) {
    const { xs, ys } = c; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < xs.length; i++) { x0 = Math.min(x0, xs[i]); x1 = Math.max(x1, xs[i]); y0 = Math.min(y0, ys[i]); y1 = Math.max(y1, ys[i]); }
    const pad = 4, k = Math.min((w - 2 * pad) / ((x1 - x0) || 1), (h - 2 * pad) / ((y1 - y0) || 1)), ox = (w - (x1 - x0) * k) / 2, oy = (h - (y1 - y0) * k) / 2;
    p = { px: new Float32Array(xs.map((x) => ox + (x - x0) * k)), py: new Float32Array(ys.map((y) => h - (oy + (y - y0) * k))) };
    pathCache.set(key, p);
  }
  return p;
}

function drawMinimap(d: HudData) {
  const cv = $('minimap') as HTMLCanvasElement, ctx = cv.getContext('2d')!, W = cv.width, H = cv.height;
  const course = getCourse(), len = course.length, full = isFinite(len) && !zoomProfile;
  const hasMap = !!course.track, HM = hasMap ? 30 : 0, y0 = HM;
  ctx.clearRect(0, 0, W, H);
  if (hasMap) { // mapa: papel claro con el trazado
    ctx.fillStyle = '#f0e8b8'; ctx.fillRect(0, 0, W, HM);
    const t = course.track!, p = projectedPath(t, course, W, HM), n = p.px.length, stride = Math.max(1, Math.floor(n / 600));
    const cur = Math.min(n - 1, Math.floor(d.distanceM / t.step));
    ctx.lineJoin = 'miter'; ctx.lineCap = 'butt';
    const line = (a: number, b: number, color: string, wd: number) => { ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = wd; ctx.moveTo(p.px[a], p.py[a]); for (let i = a + stride; i < b; i += stride) ctx.lineTo(p.px[i], p.py[i]); ctx.lineTo(p.px[b], p.py[b]); ctx.stroke(); };
    line(0, n - 1, '#101018', 3); line(0, n - 1, '#fff', 1); if (cur > 0) line(0, cur, '#ff4a4a', 1);
    ctx.fillStyle = '#101018'; ctx.fillRect(Math.round(p.px[0]) - 1, Math.round(p.py[0]) - 1, 3, 3);
    ctx.fillStyle = '#101018'; ctx.fillRect(Math.round(p.px[cur]) - 2, Math.round(p.py[cur]) - 2, 5, 5); ctx.fillStyle = '#ffd23a'; ctx.fillRect(Math.round(p.px[cur]) - 1, Math.round(p.py[cur]) - 1, 3, 3);
  }
  // perfil de altitud
  const ph = H - y0; ctx.fillStyle = '#101018'; ctx.fillRect(0, y0, W, ph);
  const span = full ? len : 4000, start = full ? 0 : d.distanceM - 400, N = 76, pts: number[] = []; let lo = Infinity, hi = -Infinity;
  for (let i = 0; i <= N; i++) { const e = elevation(start + (i / N) * span); pts.push(e); lo = Math.min(lo, e); hi = Math.max(hi, e); }
  const px = full ? Math.min(1, d.distanceM / len) * W : (400 / span) * W, y = (e: number) => y0 + ph - 2 - ((e - lo) / (hi - lo || 1)) * (ph - 8);
  const trace = () => { ctx.beginPath(); ctx.moveTo(0, y0 + ph); pts.forEach((e, i) => ctx.lineTo((i / N) * W, y(e))); ctx.lineTo(W, y0 + ph); ctx.closePath(); };
  trace(); ctx.fillStyle = '#3a4a8a'; ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.rect(0, y0, px, ph); ctx.clip(); trace(); ctx.fillStyle = '#4be06a'; ctx.fill(); ctx.restore();
  ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(px), y0, 1, ph);
  const g = d.grade * 100; ctx.font = '8px PS2P, monospace'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
  ctx.fillStyle = '#000'; ctx.fillText(`${g < 0 ? '-' : ''}${Math.abs(g).toFixed(0)}%`, W - 1, y0 + 2); ctx.fillStyle = '#fff'; ctx.fillText(`${g < 0 ? '-' : ''}${Math.abs(g).toFixed(0)}%`, W - 2, y0 + 1);
  set('mm-name', course.name.slice(0, 10).toUpperCase()); set('mm-km', isFinite(len) ? `${Math.round(len / 1000)}KM` : '∞');
}

/** Dibuja el perfil de un entrenamiento (menu). */
export function drawWorkoutChart(cv: HTMLCanvasElement, w: Workout) {
  const ctx = cv.getContext('2d')!, W = (cv.width = 800), H = (cv.height = 100); ctx.clearRect(0, 0, W, H);
  let x = 0;
  for (const s of w.steps) {
    const sw = (s.durationS / w.totalS) * W, a = H - (s.startPct / 1.3) * H, b = H - (s.endPct / 1.3) * H;
    ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x, a); ctx.lineTo(x + sw, b); ctx.lineTo(x + sw, H); ctx.closePath();
    ctx.fillStyle = ZONE_COLORS[zoneOf((s.startPct + s.endPct) / 2) - 1]; ctx.fill(); x += sw;
  }
}

// ---- carrera y turbo ----
export interface RaceRow { name: string; gap: string; me: boolean; fx?: number; }
export function updateRace(pos: number, total: number, rows: RaceRow[]) {
  $('h-race').hidden = false;
  set('rc-pos', `POSICION ${pos}/${total}`);
  const html = rows.map((r, i) => `<div class="rr${r.me ? ' me' : ''}${r.fx ? (r.fx > 0 ? ' up' : ' down') : ''}"><i>${i + 1}</i><span>${r.name}</span><em>${r.gap}</em></div>`).join('');
  if (cache.get('rc-rows') !== html) { cache.set('rc-rows', html); $('rc-rows').innerHTML = html; }
}
export const hideRace = () => { $('h-race').hidden = true; };
export function updateTurbo(show: boolean, charge: number, active: boolean, left: number) {
  $('turbo').hidden = !show; if (!show) return;
  const f = $('turbo-fill'); f.style.width = `${(active ? left / 8 : charge) * 100}%`;
  $('turbo').className = active ? 'on' : charge > 0.01 ? 'chg' : '';
}

export function updateFx(lines: { t: string; c?: 'on' | 'good' | 'bad' }[]) {
  const html = lines.map((l) => `<div class="${l.c ?? ''}">${l.t}</div>`).join('');
  $('fx').hidden = !lines.length; if (cache.get('fx') !== html) { cache.set('fx', html); $('fx').innerHTML = html; }
}
export function bigText(text: string, small = false) {
  const b = $('big'); b.hidden = !text; if (b.textContent !== text) b.textContent = text; b.className = small ? 'sm' : '';
}

// ---------- objetos: ruleta del sorteo y efecto activo ----------
const lastIcon = new Map<string, string>();
function paintIcon(canvasId: string, icon: ItemId | 'misterio') {
  if (lastIcon.get(canvasId) === icon) return; lastIcon.set(canvasId, icon);
  const c = $(canvasId) as HTMLCanvasElement, g = c.getContext('2d')!; g.clearRect(0, 0, 16, 16); g.drawImage(itemIcon(icon), 0, 0);
}
export function updateRoulette(v: { icon: ItemId | 'misterio'; title: string; text: string; bad: boolean } | null) {
  const el = $('roulette'); el.hidden = !v; if (!v) return;
  paintIcon('rl-icon', v.icon); set('rl-title', v.title); set('rl-text', v.text); el.classList.toggle('bad', v.bad);
}
export function updateItemFx(id: ItemId | null, left: number) {
  const el = $('itemfx'); el.hidden = !id; if (!id) return;
  const it = ITEMS[id]; paintIcon('if-icon', id);
  set('if-name', `${it.name} ${it.good ? '+' : '-'}${Math.round(Math.abs(it.mul - 1) * 100)}%`);
  $('if-fill').style.width = `${Math.max(0, Math.min(1, left / EFFECT_S)) * 100}%`; el.classList.toggle('bad', !it.good);
}
