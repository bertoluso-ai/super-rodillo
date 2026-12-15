import './style.css';
import { World } from './world';
import { G, stepSpeed, powerRequired, draftFactor, draftAt, airDensity, BIKE_KG } from './physics';
import { loadProfile, saveProfile } from './profile';
import { getRider } from './riders';
import { Recorder } from './recorder';
import { stepAt, type Workout } from './workouts';
import { activeWorkout } from './workoutfile';
import { elevation, altitude, gradeAt, getCourse, geoAt } from './course';
import { Drivetrain } from './gears';
import { Coach, paintCoachFace } from './coach';
import { ZwiftClick } from './zwiftclick';
import { HeartRateMonitor } from './hrm';
import { FtmsTrainer, KeyboardTrainer, type Trainer } from './trainer';
import { app, isRace } from './state';
import { makeBots, pickBotIds, stepBot, type Bot } from './bots';
import { buildCheckpoints, BONUS_S, makeWind, seeded, loadGhost, saveGhost, ghostAt, CUP_WORLDS, cupRoute, getCup, cupDone, cupTable, recordCupRace, type Checkpoint, type Ghost, type Cup } from './race';
import { RESPONSES } from './response';
import { recordRide, genKm, type RideRec } from './zone';
import { identity, submitScore } from './online';
import { net, Multi } from './multi';
import { buildGates, draw, itemSpeed, ITEMS, ITEM_ORDER, EFFECT_S, type Gate, type Draw, type ItemId } from './items';
import { music, sfx, toggleMute, isMuted, unlockAudio } from './audio';
import { riderPortrait } from './sprites';
import { Turbo } from './powerup';
import { applyRoute, loadCatalog } from './routes';
import { initMenu, showScreen } from './menu';
import { initHud, resetHud, updateHud, fmtTime, type WorkoutHud, updateRace, hideRace, updateTurbo, updateFx, bigText, updateRoulette, updateItemFx, type RaceRow } from './hud';

const $ = (id: string) => document.getElementById(id)!;
const world = new World($('c') as HTMLCanvasElement);
const rider = loadProfile();
const recorder = new Recorder();
const drive = new Drivetrain();
world.setRider(getRider(rider.rider));

type Phase = 'ready' | 'countdown' | 'running' | 'paused' | 'done';
let screen: 'menu' | 'ride' = 'menu', phase: Phase = 'ready';

// Pantalla interna 320x240 (4:3): 1 rem = 8 px internos, escalado al maximo que cabe.
const fit = () => { const u = Math.min(window.innerWidth / 320, window.innerHeight / 240); document.documentElement.style.fontSize = `${u * 8}px`; };
window.addEventListener('resize', fit); fit();
let workout: Workout | null = null, wTime = 0;
const coach = new Coach(), hrHist: number[] = []; let coachHide = 0, demoHr = 70, adCount = 0;
const QUIPS: string[][] = [
  ['¡Me fumaba un trujas ahora mismo!', 'Un trujas y a la sombra, qué vida.'], // cigarros pulmon
  ['Me pimplaba una birra, qué quieres que te diga.', '¡Una birra bien fría y me quedo a vivir!'], // cerveza
  ['Ese tabaco huele a descanso... Qué malo es el vicio.', 'Me fumaba uno, pero luego no subo la cuesta.'], // humero
  ['Me apetece un roncico.', 'Un roncico y a tocar el pito de la bici.'], // ron
  ['Un tintorro con el bocata, ya.', 'Esa uva me llama por mi nombre.'], // vino
  ['Un chupito del abuelo y subo el puerto.', 'Eso cura la pájara, y lo sabe todo el mundo.'], // licor
];
paintCoachFace($('coach-face') as HTMLCanvasElement);
/** Burbuja del entrenador (cara de gorra) o de tu propio ciclista. */
function say(text: string, who: 'coach' | 'rider', ms = 7000) {
  const f = $('coach-face') as HTMLCanvasElement;
  if (who === 'rider') { const g = f.getContext('2d')!; g.clearRect(0, 0, 16, 16); g.imageSmoothingEnabled = false; g.drawImage(riderPortrait(getRider(rider.rider)), 4, 3, 24, 24, 0, 0, 16, 16); } else paintCoachFace(f);
  $('coach-txt').textContent = text; $('coach').hidden = false; coachHide = performance.now() + ms;
}
let effSpeed = 0;
let bots: Bot[] = [], raceLen = 0, raceOn = false, finalRank = 0;
let cup: Cup | null = null, cdLeft = 0, goUntil = 0, drafting = 0, rain = false, isRecord = false;
let checkpoints: Checkpoint[] = [], items: Gate[] = [], windFn: (d: number) => number = () => 0;
let ghost: Ghost | null = null, ghostRec: number[] = [0];
let tunedFor: (typeof RESPONSES)[keyof typeof RESPONSES] | null = null, simSmooth = 0;
let exportGeo: ReturnType<typeof geoAt> = null; // mapa y perfil de la ultima actividad, para el TCX
interface Raffle { t: number; d: Draw; applied: boolean; lastIcon: number; }
let raffle: Raffle | null = null; const myFx: { id: ItemId | null; left: number } = { id: null, left: 0 };
const RAFFLE_SPIN = 2.4, RAFFLE_SHOW = 3.8;
const turbo = new Turbo(); turbo.onStart = () => toast('¡TURBO!', 2500);
// el juego exige rodillo Bluetooth; el teclado solo para desarrollo (abrir con #teclado)
const DEV_KEYS = location.hash === '#teclado';
const trainerReady = () => trainer instanceof FtmsTrainer || DEV_KEYS;
let trainer: Trainer = new KeyboardTrainer(), click: ZwiftClick | null = null;
let hrm: HeartRateMonitor | null = null, hr = 0, hrAt = 0;
let power = 0, cadence = 0, smoothCad = 0, speed = 0, distance = 0, elapsed = 0, crank = 0, smoothGrade = 0, gain = 0, energyJ = 0;
const bind = (t: Trainer) => { trainer = t; tunedFor = null; t.onData = (d) => { power = d.powerW; cadence = d.cadenceRpm; physSample(d.speedMs ?? 0, d.cadenceRpm); }; };
bind(trainer);

let toastTimer = 0;
function toast(text: string, ms = 4000) { const t = $('toast'); t.textContent = text; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => t.classList.remove('show'), ms); }

const TRAFFIC_MSG = { dog: '¡PERRO EN LA CARRETERA!', convertible: '¡DESCAPOTABLE! DOS RUBIAS TE SILBAN', moto: '¡MOTORISTA ADELANTANDO!', cyclists: '¡UN PELOTÓN! ADELÁNTALOS' } as const;
let virtGears = false; // true si usas marchas virtuales (Zwift Click o teclado); si no, las marchas son las fisicas de tu rodillo
function shift(dir: 1 | -1) {
  const before = drive.gear; drive.shift(dir); if (drive.gear !== before) virtGears = true;
  if (screen === 'ride' && drive.gear !== before) toast(`Marcha ${drive.gear}/${drive.count} · ${drive.label}`, 1500);
}

// ---------------- conexiones ----------------
async function connectTrainer() {
  if (!navigator.bluetooth) throw new Error('este navegador no soporta Web Bluetooth (usa Chrome o Edge)');
  const t = await FtmsTrainer.connect();
  trainer.disconnect(); bind(t);
  t.onDisconnect = () => { toast('Rodillo desconectado: vuelve a conectarlo desde el menú', 6000); trainer = new KeyboardTrainer(); bind(trainer); };
  return `Conectado: ${t.name}${t.controllable ? '' : ' (solo lectura: sin control de resistencia)'}`;
}
async function connectClick() {
  if (!navigator.bluetooth) throw new Error('este navegador no soporta Web Bluetooth (usa Chrome o Edge)');
  click?.disconnect();
  click = await ZwiftClick.connect();
  click.onShift = shift;
  click.onRaw = (hex) => { if (screen === 'menu') $('tmsg').textContent = `CLICK: ${hex}`.toUpperCase(); };
  return `Conectado: ${click.name}`;
}
async function connectHrm() {
  if (!navigator.bluetooth) throw new Error('este navegador no soporta Web Bluetooth (usa Chrome o Edge)');
  hrm?.disconnect();
  const h = await HeartRateMonitor.connect();
  h.onBpm = (b) => { hr = b; hrAt = performance.now(); };
  h.onDisconnect = () => { hr = 0; if (hrm === h) { hrm = null; toast('Pulsómetro desconectado', 5000); } };
  hrm = h;
  return `Conectado: ${h.name}`;
}
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.key === '+' || e.key === 'PageUp') shift(1);
  if (e.key === '-' || e.key === 'PageDown') shift(-1);
  if (screen === 'ride' && (e.code === 'Space' || e.key === 'Escape')) { e.preventDefault(); togglePause(); }
});

// ---------------- sesion ----------------
function resetSession() {
  recorder.clear(); resetHud(); coach.reset(); hrHist.length = 0; $('coach').hidden = true;
  speed = distance = elapsed = wTime = gain = energyJ = 0; smoothCad = 0; phase = 'ready';
  trainer.setTargetPower(null); turbo.reset(); world.setBoost(false); raffle = null; myFx.id = null; myFx.left = 0; updateRoulette(null); updateItemFx(null, 0);
  myBonus = 0; telem.length = 1; lastTel = 0; shots.length = 0; pendingShot = false; shotScore = 1; lastShotAt = 0; nextLook = 0; cdLeft = 0; drafting = 0; isRecord = false; ghostRec = [0]; effSpeed = 0; bigText('');
}
function currentWorkout(): Workout | null {
  if (app.mode !== 'workout') return null;
  return activeWorkout();
}
const online = () => app.mode === 'online';
function startRide(cdSec = 3) {
  virtGears = false; drive.reset(); simTrim = 0; pSm = 0;
  exportGeo = geoAt(getCourse()); workout = currentWorkout(); resetSession(); screen = 'ride'; showScreen('ride'); music('race'); void keepAwake(true);
  const o = app.opts, len = getCourse().length;
  raceOn = isRace() || online(); finalRank = 0; bots = []; raceLen = 0; checkpoints = []; items = []; windFn = () => 0; rain = false; ghost = null; hideRace(); updateFx([]);
  if (raceOn) {
    raceLen = isFinite(len) ? len : 20000; // la carrera mide lo que la ruta
    if (online()) { // carrera en vivo: los rivales son las personas de la sala; viento, lluvia y sorteos los reparte la sala
      const others = (net.m?.room?.players ?? []).filter((p) => p.id !== net.m!.me);
      bots = makeBots(others.map((p) => getRider(p.rider).id), rider.ftp, rider.massKg + BIKE_KG, rider.cda, rider.crr);
      bots.forEach((b, i) => { b.remote = { id: others[i].id, alias: others[i].alias }; });
      const rnd = seeded(net.m!.seed); windFn = makeWind(rnd); rain = rnd() < 0.35; items = buildGates(raceLen); // misma semilla para todos: mismo viento y lluvia
      net.m!.onDraw = (m) => {
        for (const g of items) if (g.d === m.gate) g.taken = true;
        const who = (id: string) => { const b = bots.find((x) => x.remote?.id === id); return { id: id === net.m!.me ? 'YO' : id, name: id === net.m!.me ? 'YO' : (b?.remote?.alias ?? '?'), d: id === net.m!.me ? distance : (b?.d ?? 0) }; };
        if (phase === 'running') raffle = { t: 0, d: { item: m.item as ItemId, winner: who(m.winner), target: m.target ? who(m.target) : null }, applied: false, lastIcon: -1 };
      };
    } else {
      const inCup = app.mode === 'cup' && cup, ids = inCup ? cup!.botIds : pickBotIds(rider.rider), pct = inCup ? cup!.rivalPct : o.rivalPct;
      bots = makeBots(ids, rider.ftp * (pct / 100), rider.massKg + BIKE_KG, rider.cda, rider.crr);
      if (o.sprints) checkpoints = buildCheckpoints(raceLen);
      if (o.boxes) items = buildGates(raceLen);
      if (o.wind) windFn = makeWind();
      rain = o.rain && Math.random() < 0.3;
    }
  }
  if (!workout && isFinite(len) && o.ghost && !online()) ghost = loadGhost(app.routeId);
  const defs = bots.map((b) => b.def); if (ghost) defs.push(getRider(rider.rider));
  world.setBots(defs, ghost ? defs.length - 1 : -1); world.setItems(items); world.setMarks([...checkpoints.map((c) => ({ d: c.d, label: c.label })), ...(isFinite(len) && !workout ? [{ d: raceOn ? raceLen : len, label: 'META', finish: true }] : [])]); world.setRain(rain); $('rain').hidden = !rain;
  world.setTraffic(!!workout, (k) => toast(TRAFFIC_MSG[k], 2800));
  world.setBoardCb((i) => { if (phase === 'running' && ++adCount % 2 === 1 && $('coach').hidden) { const q = QUIPS[i] ?? []; if (q.length) say(q[Math.floor(Math.random() * q.length)], 'rider', 6000); } }); // una de cada dos vallas, con la cara de tu ciclista
  if (raceOn) { phase = 'countdown'; cdLeft = cdSec; sfx('beep'); if (checkpoints.length) toast('HOY: ' + checkpoints.map((c) => `${c.kind === 'kom' ? 'MONTAÑA' : 'META VOLANTE'} KM ${(c.d / 1000).toFixed(1)}`).join(' · ') + ` · BONIF. ${BONUS_S.join('/')} S`, 7000); }
  $('summary').hidden = true; $('b-pause').textContent = 'PAUSA';
}
/** Copa guardada: corre la siguiente carrera pendiente (una por mundo). Falso si no hay copa valida. */
async function startCup(): Promise<boolean> {
  const c = getCup(app.cupId); if (!c || cupDone(c)) return false;
  cup = c; app.routeId = cupRoute(c.results.length, c.km); await applyRoute(); startRide(); return true;
}
let labPrev: { routeId: string; mode: typeof app.mode } | null = null;
function toMenu() {
  net.m?.close(); net.m = null; if (labPrev) { app.routeId = labPrev.routeId; app.mode = labPrev.mode; labPrev = null; }
  void keepAwake(false); world.setTraffic(false); trainer.setTargetPower(null); screen = 'menu'; $('summary').hidden = true; bigText(''); updateFx([]); $('rain').hidden = true; world.setRain(false); music('menu'); showScreen('select');
}
function togglePause() {
  if (online() || phase === 'countdown' || phase === 'done') return; // en una carrera en vivo no se puede pausar
  if (phase === 'running') phase = 'paused'; else if (phase === 'paused' || phase === 'ready') phase = 'running';
  $('b-pause').textContent = phase === 'paused' ? 'SIGUE' : 'PAUSA';
}
interface Row { name: string; d: number; gap: string; me: boolean; t: number; fx: number; bonus: number; }
let myBonus = 0; // segundos de bonificacion por metas volantes y premio de montana (se descuentan del tiempo final)
/** Clasificacion actual: distancia recorrida y diferencia en segundos respecto a ti. */
function standings(): Row[] {
  const v = Math.max(speed, 4);
  const all: Row[] = [{ name: 'YO', d: distance, gap: '', me: true, t: elapsed - myBonus, bonus: myBonus, fx: myFx.left > 0 && myFx.id ? (ITEMS[myFx.id].good ? 1 : -1) : 0 }, ...bots.map((b) => ({ name: b.remote?.alias ?? b.def.name, d: b.d, gap: '', me: false, bonus: b.bonusS, fx: b.fxLeft > 0 ? (b.fxMul > 1 ? 1 : -1) : 0, t: (b.finishT ?? elapsed + (raceLen - b.d) / Math.max(b.v, 3)) - b.bonusS }))];
  all.sort((a, b) => (b.d + b.bonus * v) - (a.d + a.bonus * v)); // el orden cuenta la bonificacion como metros equivalentes a tu ritmo
  for (const x of all) if (!x.me) { const s = Math.round((x.d - distance) / v + x.bonus - myBonus); x.gap = (s > 0 ? '+' : s < 0 ? '-' : '') + Math.abs(s) + 'S'; }
  return all;
}
function finish(title: string) {
  if (phase === 'done') return;
  phase = 'done'; trainer.setTargetPower(null); pendingShot = true; shotScore = 99; try { localStorage.removeItem(AUTOSAVE); } catch { /* nada */ }
  if (online() && net.m && distance >= raceLen - 5) net.m.fin(elapsed);
  const s = recorder.stats(), cad = recorder.samples.length ? recorder.samples.reduce((a, x) => a + x.cadenceRpm, 0) / recorder.samples.length : 0;
  const hrs = recorder.samples.map((x) => x.hr).filter((v) => v > 0);
  $('sm-title').textContent = title;
  const cell = (v: string, l: string) => `<div><b>${v}</b><small>${l}</small></div>`;
  $('sm-grid').innerHTML = cell(fmtTime(s.seconds), 'Tiempo') + cell((s.distanceM / 1000).toFixed(1) + ' km', 'Distancia') + cell(Math.round(gain) + ' m', 'Desnivel +') +
    (myBonus > 0 ? cell('-' + myBonus + ' s', 'Bonificacion') : '') + cell(Math.round(s.avgPower) + ' W', 'Potencia media') + cell(s.maxPower + ' W', 'Potencia máx.') + cell(Math.round(energyJ / 1000) + ' kJ', 'Trabajo') +
    cell(Math.round(cad) + ' rpm', 'Cadencia media') + (hrs.length ? cell(Math.round(hrs.reduce((a, x) => a + x, 0) / hrs.length) + ' bpm', 'Pulso medio') + cell(Math.max(...hrs) + ' bpm', 'Pulso máx.') : '') + cell((s.avgPower / rider.massKg).toFixed(2), 'W/kg medio') + cell(s.seconds > 1 ? ((s.distanceM / s.seconds) * 3.6).toFixed(1) + ' km/h' : '—', 'Vel. media');
  ($('sm-fotos') as HTMLButtonElement).disabled = !shots.length;
  ($('sm-export') as HTMLButtonElement).disabled = ($('sm-tcx') as HTMLButtonElement).disabled = !recorder.samples.length;
  const rk = $('sm-rank'), pod = $('podium') as HTMLCanvasElement, next = $('sm-next') as HTMLButtonElement;
  rk.hidden = !raceOn; pod.hidden = !raceOn; next.hidden = true; let cupWonKm: number | null = null;
  if (!raceOn) sfx('finish');
  if (raceOn) {
    const finished = distance >= raceLen - 5; // si abandonas quedas ultimo, sin tiempo
    const me = { id: 'YO', name: 'YO', def: getRider(rider.rider), t: finished ? elapsed - myBonus : Infinity };
    const rows = [me, ...bots.map((b) => ({ id: b.def.id, name: b.remote?.alias ?? b.def.name, def: b.def, t: (b.finishT ?? elapsed + (raceLen - b.d) / Math.max(b.v, 3)) - b.bonusS }))].sort((a, b) => a.t - b.t);
    finalRank = rows.findIndex((x) => x.id === 'YO') + 1;
    drawPodium(pod, rows.slice(0, 3).map((x) => x.def));
    if (finished) sfx('finish');
    if (cup) {
      const done = finished; // si abandonas, no puntua y se repite
      if (done) recordCupRace(cup, rows.map((x) => ({ id: x.id, name: x.name, t: x.t })));
      const table = cupTable(cup), last = cupDone(cup);
      $('sm-title').textContent = !done ? 'CARRERA ABANDONADA · SE REPITE' : last ? (table[0].id === 'YO' ? '¡CAMPEON DE LA COPA!' : `COPA FINAL · ${table.findIndex((x) => x.id === 'YO') + 1}º`) : `${CUP_WORLDS[cup.results.length - 1]} · ${finalRank}º DE ${rows.length}`;
      rk.innerHTML = `<div style="grid-column:span 2;color:#9ad">CARRERA ${cup.results.length}/4 · CLASIFICACION GENERAL</div>` + table.map((x, i) => `<div class="${x.id === 'YO' ? 'me' : ''}">${i + 1}. ${x.name} ${x.pts} PTS</div>`).join('');
      next.hidden = !done || last; if (done && last && table[0].id === 'YO') cupWonKm = cup.km;
    } else {
      $('sm-title').textContent = !finished ? `ABANDONO · ${finalRank}º DE ${rows.length}` : finalRank === 1 ? '¡VICTORIA!' : `¡META! ${finalRank}º DE ${rows.length}`;
      rk.innerHTML = rows.map((x, i) => `<div class="${x.id === 'YO' ? 'me' : ''}">${i + 1}. ${x.name} ${isFinite(x.t) ? fmtTime(x.t) : 'ABANDONO'}</div>`).join('');
    }
  }
  // record por ruta (alimenta al fantasma)
  const len = getCourse().length;
  if (!workout && isFinite(len) && distance >= len - 5) {
    ghostRec.push(distance); const best = loadGhost(app.routeId);
    if (!best || elapsed < best.time) { saveGhost(app.routeId, { time: elapsed, d: ghostRec.map((v) => Math.round(v)) }); isRecord = true; }
    $('sm-grid').insertAdjacentHTML('afterbegin', cell(isRecord ? '¡NUEVO!' : fmtTime(best?.time ?? elapsed), 'Record ruta'));
  }
  // historial y logros
  const lenR = getCourse().length;
  const done = workout ? wTime >= workout.totalS - 1 : raceOn ? distance >= raceLen - 5 : isFinite(lenR) && distance >= lenR - 5;
  const rec: RideRec = { id: Date.now().toString(36), ts: Date.now(), mode: app.mode, routeId: app.routeId, routeName: workout?.name ?? getCourse().name, km: distance / 1000, seconds: s.seconds, distanceM: s.distanceM, gainM: gain,
    avgW: s.avgPower, maxW: s.maxPower, avgHr: hrs.length ? hrs.reduce((a, x) => a + x, 0) / hrs.length : 0, wkg: s.avgPower / rider.massKg, rank: raceOn ? finalRank : 0, of: raceOn ? bots.length + 1 : 0, done };
  const news = recordRide({ rec, workoutDone: !!workout && done, cupWonKm });
  const ach = $('sm-ach'); ach.hidden = !news.length; ach.innerHTML = news.map((a) => `<span><i style="background:${a.color}">${a.mark}</i>${a.name}</span>`).join('');
  if (news.length) sfx('finish');
  // marca online: solo rutas propias de 20-50 km completas, en libre o carrera
  const on = $('sm-online'); on.hidden = true;
  if (rec.done && genKm(rec.routeId) && (rec.mode === 'free' || rec.mode === 'race' || rec.mode === 'online') && identity()) {
    on.hidden = false; on.textContent = 'SUBIENDO TU MARCA…';
    submitScore({ route: rec.routeId, seconds: rec.seconds, avgW: rec.avgW, mass: rider.massKg, mode: rec.mode })
      .then((p) => { if (p) on.textContent = `CLASIFICACION ${genKm(rec.routeId)} KM: TIEMPO #${p.rankTime} · W/KG #${p.rankWkg} DE ${p.of}`; })
      .catch((e) => { on.textContent = `NO SE PUDO SUBIR LA MARCA: ${(e as Error).message}`; });
  }
  $('summary').hidden = false;
}
/** Podio con los retratos de los tres primeros. */
function drawPodium(cv: HTMLCanvasElement, defs: { id: string }[]) {
  const g = cv.getContext('2d')!; g.clearRect(0, 0, cv.width, cv.height);
  const slots = [{ i: 1, x: 26, h: 16 }, { i: 0, x: 64, h: 26 }, { i: 2, x: 102, h: 10 }];
  g.font = '8px "Press Start 2P"'; g.textAlign = 'center';
  for (const s of slots) {
    const d = defs[s.i] as ReturnType<typeof getRider> | undefined; if (!d) continue;
    g.fillStyle = ['#f2b81b', '#c0c4cc', '#c07a3a'][s.i]; g.fillRect(s.x, cv.height - s.h, 32, s.h);
    g.fillStyle = '#101018'; g.fillText(String(s.i + 1), s.x + 16, cv.height - s.h + 9);
    g.drawImage(riderPortrait(d), s.x, cv.height - s.h - 32);
  }
}
/** Titulo de la actividad: "mundo - rutina" (p. ej. "Pradera 30 km - Carrera"). */
function activityTitle(): string {
  const c = cup && app.mode === 'cup' ? ` ${cup.results.length}/4` : '';
  const kind = workout ? workout.name : app.mode === 'race' ? 'Carrera' : app.mode === 'cup' ? 'Copa' + c : app.mode === 'online' ? 'Carrera online' : 'Rodada libre';
  return `${getCourse().name} - ${kind}`;
}
const exportLast = () => recorder.downloadFit(exportGeo, gain, activityTitle()); // FIT: ciclismo virtual con mapa, el que Strava reconoce como Virtual Ride
// ---- fotos de la rodada: para subirlas a mano a la actividad de Strava (el FIT no admite imagenes) ----
const shots: { b: Blob; s: number }[] = []; let pendingShot = false, shotScore = 0, lastShotAt = 0, nextLook = 0;
const MAX_SHOTS = 6;
function snap(score = 1) {
  const src = $('c') as HTMLCanvasElement, out = document.createElement('canvas'); out.width = 960; out.height = 720; const g = out.getContext('2d')!;
  g.imageSmoothingEnabled = false; g.drawImage(src, 0, 0, 960, 720);
  g.fillStyle = 'rgba(16,16,24,.85)'; g.fillRect(0, 648, 960, 72); g.fillStyle = '#f2d21b'; g.font = '22px "Press Start 2P", monospace'; g.textBaseline = 'middle';
  g.fillText('SUPER RODILLO', 20, 684); g.fillStyle = '#fff'; g.textAlign = 'right';
  g.fillText(`${(distance / 1000).toFixed(1)} KM · ${fmtTime(elapsed)} · ${Math.round(recorder.stats().avgPower)} W MEDIA`, 940, 684);
  lastShotAt = elapsed;
  out.toBlob((b) => {
    if (!b) return; shots.push({ b, s: score });
    if (shots.length > MAX_SHOTS) { let lo = 0; for (let i = 1; i < shots.length - 1; i++) if (shots[i].s < shots[lo].s) lo = i; shots.splice(lo, 1); } // se queda con las mas interesantes (la ultima, la de meta, siempre)
    ($('sm-fotos') as HTMLButtonElement).disabled = false;
  }, 'image/png');
}
/** Cada medio segundo mira si hay algo bueno que fotografiar (publico, cartel, moto, perro, pancarta, rivales); como minimo una foto cada minuto y medio. */
function photoScout(now: number) {
  if (now < nextLook || phase !== 'running') return; nextLook = now + 500;
  let v = world.interest(distance); for (const b of bots) if (Math.abs(b.d - distance) < 15) v += 1; v = Math.min(v, 6);
  const since = elapsed - lastShotAt;
  if ((v >= 3 && since > 40) || since > 90) { pendingShot = true; shotScore = v; }
}
/** Tarjeta resumen de la rodada (la misma informacion que la pantalla final), para subirla junto a las fotos. */
function summaryCard(cb: (b: Blob | null) => void) {
  const o = document.createElement('canvas'); o.width = 960; o.height = 720; const g = o.getContext('2d')!; g.imageSmoothingEnabled = false;
  g.fillStyle = '#101018'; g.fillRect(0, 0, 960, 720); g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(12, 12, 936, 696);
  g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = '#f2d21b'; g.font = '30px "Press Start 2P", monospace'; g.fillText(($('sm-title').textContent ?? '').toUpperCase().slice(0, 28), 480, 56);
  g.font = '14px "Press Start 2P", monospace'; g.fillStyle = '#99a'; g.fillText(`${activityTitle().toUpperCase().slice(0, 52)}`, 480, 96);
  const pod = $('podium') as HTMLCanvasElement; let y = 130;
  if (!pod.hidden) { g.drawImage(pod, 240, y, 480, 216); y += 232; }
  const cells = [...document.querySelectorAll('#sm-grid > div')].map((d) => [d.querySelector('b')?.textContent ?? '', d.querySelector('small')?.textContent ?? '']);
  const cols = 3, rows = Math.ceil(cells.length / cols), cw = 290, ch = Math.min(96, (640 - y) / Math.max(1, rows));
  cells.forEach(([v, l], i) => {
    const x = 40 + (i % cols) * (cw + 10), yy = y + Math.floor(i / cols) * ch;
    g.fillStyle = '#1a1a2c'; g.fillRect(x, yy, cw, ch - 10); g.strokeStyle = '#445'; g.lineWidth = 3; g.strokeRect(x, yy, cw, ch - 10);
    g.fillStyle = '#4be06a'; g.font = '24px "Press Start 2P", monospace'; g.fillText(v, x + cw / 2, yy + (ch - 10) * 0.4); g.fillStyle = '#bbb'; g.font = '11px "Press Start 2P", monospace'; g.fillText(l.toUpperCase(), x + cw / 2, yy + (ch - 10) * 0.8);
  });
  g.fillStyle = '#f2d21b'; g.font = '18px "Press Start 2P", monospace'; g.fillText('SUPER RODILLO', 480, 684);
  o.toBlob(cb, 'image/png');
}
function downloadShots() {
  const list = shots.map((x) => x.b);
  const save = () => list.forEach((b, i) => setTimeout(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `super-rodillo-${i + 1}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, i * 350));
  summaryCard((b) => { if (b) list.push(b); save(); });
}
$('sm-fotos').addEventListener('click', downloadShots);
// ---- telemetria: CSV a 4 Hz (tecla L) para ver el desfase real entre lo que se pide y lo que hace el rodillo ----
const telem: string[] = ['t_s,fase,cad_rpm,cad_filtrada,potencia_w,marcha,pendiente_pct,speed_ms,effspeed_ms,objetivo_w,enviado_w,viento_ms,rebufo,control,pend_efectiva_pct,escala_sim,rodillo_ms,r_fisica,p_objetivo_w,ajuste_pct'];
let lastTel = 0;
const SIM_REF = 2.6; // relacion (plato/pinon) con la que el rodillo reproduce la fuerza real; es una referencia, no una marcha del juego
// Relacion fisica real (plato/pinon) de tu rodillo: velocidad de la rueda del rodillo / vueltas de pedal. Se mide sola y se compensa,
// asi da igual la marcha que lleves puesta: las marchas son solo las virtuales (como con el Zwift Click).
let rPhys = SIM_REF, trainerV = 0;
function physSample(speedMs: number, cad: number) {
  trainerV = speedMs;
  if (speedMs < 1.5 || cad < 45) return;
  const r = speedMs / ((cad / 60) * 2.1); if (r < 1 || r > 7) return;
  rPhys += (r - rPhys) * 0.02;
}
let simTrim = 0, pSm = 0, pStar = 0; // correccion lenta (en pendiente) para que la potencia real iguale a la de una bici; pStar = potencia objetivo
let simScale = Math.max(0.3, Math.min(3, parseFloat(localStorage.getItem('rodillo.simscale') ?? '1') || 1));
function downloadTelemetry() {
  if (telem.length < 2) { toast('Sin telemetría: pedalea primero', 2500); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([telem.join(String.fromCharCode(10))], { type: 'text/csv' }));
  a.download = `telemetria-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
window.addEventListener('keydown', (e) => {
  if (screen !== 'ride' || e.target instanceof HTMLInputElement) return;
  if (e.key === '[' || e.key === ']') { simScale = Math.max(0.3, Math.min(3, +(simScale + (e.key === ']' ? 0.05 : -0.05)).toFixed(2))); localStorage.setItem('rodillo.simscale', String(simScale)); toast(`ESCALA SIM ${simScale.toFixed(2)}`, 1500); }
});
window.addEventListener('keydown', (e) => { if ((e.key === 'l' || e.key === 'L') && !(e.target instanceof HTMLInputElement)) downloadTelemetry(); });
// ---- autoguardado: si se recarga la pagina a mitad de rodada, se puede recuperar el FIT (tecla R) ----
const AUTOSAVE = 'rodillo.autosave.v1'; let lastSave = 0;
function autosave(now: number) {
  if (now - lastSave < 20000 || recorder.samples.length < 30) return; lastSave = now;
  try { localStorage.setItem(AUTOSAVE, JSON.stringify({ ts: Date.now(), start: recorder.start, gain, title: activityTitle(), s: recorder.samples.map((x) => [x.t, x.powerW, x.cadenceRpm, +x.speedMs.toFixed(2), Math.round(x.distanceM * 10) / 10, x.hr]) })); } catch { /* sin espacio */ }
}
function recoverRide() {
  try {
    const d = JSON.parse(localStorage.getItem(AUTOSAVE) ?? 'null'); if (!d?.s?.length) return false;
    recorder.restore(d.s.map((a: number[]) => ({ t: a[0], powerW: a[1], cadenceRpm: a[2], speedMs: a[3], distanceM: a[4], hr: a[5] })), d.start);
    recorder.downloadFit(null, d.gain ?? 0, d.title ?? ''); localStorage.removeItem(AUTOSAVE); recorder.clear(); return true;
  } catch { return false; }
}
{ const old = (() => { try { return JSON.parse(localStorage.getItem(AUTOSAVE) ?? 'null'); } catch { return null; } })();
  if (old?.s?.length > 60 && Date.now() - old.ts < 12 * 3600 * 1000) setTimeout(() => toast(`Rodada sin guardar de ${Math.round(old.s.length / 60)} min: pulsa R para descargar su FIT (sin mapa)`, 12000), 1500); else if (old) localStorage.removeItem(AUTOSAVE); }
window.addEventListener('keydown', (e) => { if ((e.key === 'r' || e.key === 'R') && screen === 'menu' && !(e.target instanceof HTMLInputElement) && !recorder.samples.length) { if (recoverRide()) toast('FIT recuperado y descargado', 4000); } });
// ---- pantalla encendida durante la rodada ----
let wakeLock: WakeLockSentinel | null = null;
async function keepAwake(on: boolean) {
  try { if (on) wakeLock = (await navigator.wakeLock?.request('screen')) ?? null; else { await wakeLock?.release(); wakeLock = null; } } catch { /* no disponible */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && screen === 'ride') void keepAwake(true); });
const exportTcx = () => recorder.download(activityTitle(), exportGeo);

$('b-pause').addEventListener('click', togglePause);
$('b-finish').addEventListener('click', () => finish('Sesión finalizada'));
$('sm-export').addEventListener('click', exportLast);
$('sm-tcx').addEventListener('click', exportTcx);
$('sm-menu').addEventListener('click', toMenu);
$('sm-next').addEventListener('click', () => { void startCup(); });
const muteLabel = () => { $('b-mute').textContent = isMuted() ? 'SIN SON' : 'SONIDO'; };
$('b-mute').addEventListener('click', () => { toggleMute(); muteLabel(); }); muteLabel();
window.addEventListener('keydown', (e) => { if ((e.key === 'm' || e.key === 'M') && !(e.target instanceof HTMLInputElement)) { toggleMute(); muteLabel(); } });

// ---------------- bucle ----------------
let last = performance.now();
const toastOnce = (text: string, ms = 2500) => toast(text, ms);
/** Cruce de metas volantes / premio: orden de llegada y bonificacion en metros. Devuelve los metros de bonificacion. */
/** Aplica el resultado del sorteo: el objeto bueno va al ganador, el malo al rival marcado. Devuelve el texto a mostrar. */
function drawText(d: Draw): string {
  const it = ITEMS[d.item], w = d.winner.id === 'YO' ? 'TU' : d.winner.name;
  if (it.good) return d.winner.id === 'YO' ? `¡TE TOCA ${it.name}! ${it.mul > 1.3 ? '+40' : '+20'}% FUERZA 1 MIN` : `${w} USA ${it.name}`;
  const t = d.target;
  if (!t) return `${w} LANZA ${it.name}`;
  return d.winner.id === 'YO' ? `LANZAS ${it.name} A ${t.name}` : t.id === 'YO' ? `¡${d.winner.name} TE LANZA ${it.name}! ${it.mul < 0.7 ? '-40' : '-20'}%` : `${w} LANZA ${it.name} A ${t.name}`;
}
function applyDraw(d: Draw) {
  const it = ITEMS[d.item], rec = it.good ? d.winner : d.target;
  if (rec) {
    if (rec.id === 'YO') { myFx.id = d.item; myFx.left = EFFECT_S; }
    else { const b = bots.find((x) => (x.remote?.id ?? x.def.id) === rec.id); if (b) { b.fxMul = it.mul; b.fxLeft = EFFECT_S; } }
  }
  const me = d.winner.id === 'YO' || d.target?.id === 'YO';
  sfx(me ? (it.good ? 'pickup' : 'attack') : 'click');
}
function crossCheckpoints(prev: number, now: number, who: string): number {
  let bonus = 0;
  for (const cp of checkpoints) if (prev < cp.d && now >= cp.d && !cp.order.includes(who)) {
    cp.order.push(who); const pos = cp.order.length, m = BONUS_S[pos - 1] ?? 0;
    if (who === 'YO') { toastOnce(`¡${cp.label}: ${pos}º!${m ? ` -${m} S` : ''}`, 3000); sfx('sprint'); }
    bonus += m;
  }
  return bonus;
}
// demo (#teclado): N activa/desactiva el avance rapido de la sesion; , y . cambian la velocidad
const DEMO_X = [2, 5, 10, 20, 60, 120]; let demoI = 2, demoFF = false;
window.addEventListener('keydown', (e) => {
  if (!DEV_KEYS || e.repeat || screen !== 'ride' || e.target instanceof HTMLInputElement) return; // e.repeat: mantener pulsada la tecla no debe activar y desactivar sin parar
  const k = e.key.toLowerCase();
  if (k === 'n') { demoFF = !demoFF; toast(demoFF ? `AVANCE RAPIDO x${DEMO_X[demoI]}` : 'AVANCE RAPIDO NO', 1500); }
  else if (k === '.' || k === ',') { demoI = Math.max(0, Math.min(DEMO_X.length - 1, demoI + (k === '.' ? 1 : -1))); toast(`AVANCE x${DEMO_X[demoI]}${demoFF ? '' : ' (pulsa N)'}`, 1500); }
});
function frame(now: number) { requestAnimationFrame(frame); tick(now); }
function tick(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (screen === 'menu') return;

  const course = getCourse(), o = app.opts;
  let hrNow = hrm && performance.now() - hrAt < 5000 ? hr : 0; // sin datos en 5 s = sin señal
  if (DEV_KEYS && !hrm) { demoHr += ((70 + power * 0.55) - demoHr) * Math.min(1, dt * 0.08); hrNow = Math.round(demoHr); } // demo (#teclado): pulso simulado
  smoothGrade += (gradeAt(distance) - smoothGrade) * Math.min(1, dt * 2);
  if (phase === 'ready' && (power > 3 || cadence > 3)) { phase = 'running'; smoothCad = cadence; } // sin filtro desde cero: responde ya
  if (phase === 'countdown') { // semaforo de salida: 3, 2, 1, ¡YA!
    const was = Math.ceil(cdLeft); cdLeft -= dt; const n = Math.ceil(cdLeft);
    if (n < was && n >= 1 && n <= 3) sfx('beep');
    if (n <= 0) { phase = 'running'; smoothCad = cadence; sfx('go'); goUntil = performance.now() + 900; }
  }

  if (phase === 'running' && workout) { wTime += dt; hrHist[Math.floor(wTime)] = hrNow; }
  if (DEV_KEYS && workout && phase === 'running' && demoFF) wTime += dt * (DEMO_X[demoI] - 1); // demo: avance rapido de la sesion
  const st = workout ? stepAt(workout, wTime) : null;
  if (phase === 'running' && workout && !st) finish('¡Entrenamiento completado!');
  else if (phase === 'running' && raceOn && distance >= raceLen) finish('¡Meta!');
  else if (phase === 'running' && !raceOn && distance >= course.length) finish('¡Ruta completada!');
  const erg = phase === 'running' && st ? st.pct * rider.ftp : null;
  // pancarta de cambio de intervalo: se coloca justo donde estaras cuando acabe el tramo, difuminada al principio
  if (phase === 'running' && workout && st) {
    const left = st.step.durationS - st.inStep, nx = workout.steps[st.index + 1];
    if (left < 12) {
      const kind = nx?.kind, color = !nx ? '#101018' : kind === 'work' ? '#c8202a' : kind === 'rest' ? '#2f7a4a' : kind === 'cooldown' ? '#1d3a6b' : '#7a5a1f';
      const label = nx ? `${nx.label.toUpperCase()} · ${Math.round(nx.startPct * rider.ftp)} W` : 'META DEL ENTRENO';
      world.setGate(distance + Math.max(effSpeed, 1) * left, (12 - left) / 6, label, color, !nx || kind === 'work');
    } else world.setGate(null);
  } else world.setGate(null);

  // condiciones: viento, lluvia y rebufo (solo en carrera)
  const wind = raceOn ? windFn(distance) : 0, crrMul = rain ? 1.25 : 1;
  drafting = 0;
  if (raceOn && (o.draft || online()) && phase === 'running') {
    let best = 99; for (const b of bots) { const gap = b.d - distance; if (gap > 0.3 && gap < 10 && gap < best) best = gap; }
    if (best < 99) drafting = draftAt(best);
  }
  const cfg = { rho: airDensity(altitude(distance)), massKg: rider.massKg + BIKE_KG, cda: rider.cda * (1 - 0.38 * drafting * draftFactor(smoothGrade)), crr: rider.crr * crrMul };

  // Marchas virtuales por SIMULACION: el rodillo recibe una pendiente efectiva y calcula el mismo la resistencia (con su volante).
  // Pendiente efectiva = la que haria que la FUERZA en el pedal fuese la de la marcha: F_rodillo = F_rueda(v, pendiente real) · (relacion / relacion_ref).
  // La velocidad del juego sale de la potencia medida (como en la vida real). Los entrenos siguen siendo ERG (potencia fija por intervalo).
  const simGear = trainer.controllable && !workout;
  let gEff = 0;
  if (simGear) {
    const virt = !!click || virtGears || app.gears === 'virt'; // con Click/teclado: marchas virtuales (la fisica se compensa); sin ellos: manda tu marcha fisica
    // La fuerza que debe sentir el pedal es la de ir A LA VELOCIDAD QUE FIJAN TU CADENCIA Y TU MARCHA (como en una bici real), no la de la velocidad
    // del juego: asi en el llano una marcha larga a mucha cadencia cuesta de verdad (antes pedaleabas a 120 rpm en la mas larga con 50 W).
    const vk = virt ? Math.min(30, drive.speedAt(cadence)) : trainerV > 1 ? trainerV : speed;
    const m = rider.massKg + BIKE_KG, th = Math.atan(smoothGrade), va = vk + wind;
    const fWheel = cfg.massKg * G * Math.sin(th) + cfg.crr * cfg.massKg * G * Math.cos(th) + 0.5 * (cfg.rho ?? 1.225) * cfg.cda * va * Math.abs(va);
    const ft = fWheel * (virt ? drive.ratio / rPhys : 1) * simScale;
    // P* solo informativa (telemetria); antes habia un lazo lento de ajuste: la potencia que una bici de verdad necesitaria a esa velocidad (P*) frente a la que medimos. Corrige lo que no sabemos
    // del rodillo (su masa interna, su volante, la marcha fisica) sin que se note en el pedaleo: constante de tiempo de unos 5 s.
    pStar = fWheel * vk * simScale; pSm += (power - pSm) * Math.min(1, dt / 1.5);
    // (el ajuste lento esta DESACTIVADO: al acelerar o esprintar la potencia medida supera a P* por la inercia, el lazo quitaba resistencia y la dejaba a cero)
    const x = ft / (m * G) + simTrim, raw = Math.tan(Math.asin(Math.max(-0.3, Math.min(0.45, x))));
    const tc = RESPONSES[app.response].gradeTc; simSmooth += (raw - simSmooth) * (tc > 0 ? Math.min(1, dt / tc) : 1); gEff = simSmooth;
  } else { simSmooth = 0; simTrim = 0; pStar = 0; }
  if (phase === 'running') {
    smoothCad = cadence; speed = stepSpeed(speed, power, smoothGrade, cfg, dt, wind);
    const before = distance, turboOn = !raceOn || (o.turbo && !online()), boost = workout ? 1 : turbo.update(dt, power, rider.ftp, turboOn); // turbo: solo fuera de los entrenos
    world.setBoost(boost > 1); if (myFx.left > 0) myFx.left -= dt;
    const vItem = myFx.left > 0 && myFx.id ? itemSpeed(speed, ITEMS[myFx.id].mul, smoothGrade, cfg, wind) : speed;
    effSpeed = vItem * boost;
    distance += effSpeed * dt; elapsed += dt; energyJ += power * dt;
    gain += Math.max(0, elevation(distance) - elevation(before));
    recorder.tick(elapsed, power, cadence, speed, distance, hrNow);
    crank += (cadence / 60) * Math.PI * 2 * dt;
    if (Math.floor(elapsed) > ghostRec.length - 1) ghostRec.push(distance);
    if (online() && net.m) net.m.pos(distance, effSpeed, now);
    if (raceOn) {
      myBonus += crossCheckpoints(before, distance, 'YO');
      for (const cp of checkpoints) { // avisos escalonados: 1,5 km, 800 m, 400 m y 150 m
        const left = cp.d - distance, marks = [1500, 800, 400, 150];
        while (cp.stage < marks.length && left > 0 && left < marks[cp.stage]) { const m = marks[cp.stage++]; toastOnce(`${cp.label} EN ${m >= 1000 ? (m / 1000).toFixed(1) + ' KM' : m + ' M'} · BONIF. ${BONUS_S.join('/')} S`, m <= 400 ? 3500 : 4500); sfx('sprint'); }
      }
      for (const it of items) if (!online() && !it.taken && before < it.d && distance >= it.d) {
        it.taken = true;
        if (!raffle) raffle = { t: 0, d: draw([{ id: 'YO', name: 'YO', d: distance }, ...bots.filter((x) => x.finishT === null).map((x) => ({ id: x.def.id, name: x.def.name, d: x.d }))]), applied: false, lastIcon: -1 };
      }
      if (raffle) { raffle.t += dt; if (raffle.t >= RAFFLE_SPIN && !raffle.applied) { raffle.applied = true; applyDraw(raffle.d); } if (raffle.t > RAFFLE_SPIN + RAFFLE_SHOW) { raffle = null; updateRoulette(null); } }
      for (const b of bots) {
        if (b.remote) { // jugador humano: posicion estimada a partir de lo ultimo que mando
          const rp = net.m?.remotes.get(b.remote.id);
          if (rp) { const target = Multi.dAt(rp, now); b.v = rp.v; b.d += (Math.max(b.d, target) - b.d) * Math.min(1, dt * 10); if (rp.secs !== null) b.finishT = rp.secs; }
          b.phase2 += (b.v / 2.1) * Math.PI * 2 * dt / 2.2; if (b.fxLeft > 0) b.fxLeft -= dt; continue;
        }
        const prev = b.d; b.hot = checkpoints.some((cp) => cp.d - b.d > 0 && cp.d - b.d < 450) ? 1 : 0;
        let gapAhead = distance > b.d ? distance - b.d : 99; for (const o2 of bots) if (o2 !== b && o2.d > b.d && o2.d - b.d < gapAhead) gapAhead = o2.d - b.d;
        const ev = stepBot(b, { t: elapsed, dt, finish: raceLen, wind: windFn(b.d), crrMul, gapAhead, gapPlayer: distance - b.d }); b.phase2 += (b.v / 2.1) * Math.PI * 2 * dt / 2.2;
        if (ev === 'attack' && o.attacks) { toastOnce(`¡ATACA ${b.def.name}!`, 2500); sfx('attack'); } else if (ev === 'attack') b.attackLeft = 0;
        b.bonusS += crossCheckpoints(prev, b.d, b.def.id);
      }
    }
  }
  const resp = RESPONSES[app.response];
  if (resp !== tunedFor) { tunedFor = resp; trainer.tune?.(resp.intervalMs, resp.deadbandW); }
  // antes de arrancar el rodillo ya esta en modo potencia (con una carga minima): al empezar no hay cambio de modo, que costaba 1-2 s
  const simOn = simGear && (phase === 'running' || phase === 'ready' || phase === 'countdown');
  let target: number | null = simOn ? null : phase === 'running' ? erg : phase === 'ready' || phase === 'countdown' ? 20 : null;
  trainer.setTargetPower(target);
  if (target === null) { if (simOn) trainer.setSim?.(phase === 'running' ? gEff : 0); else trainer.setGrade(smoothGrade); }
  document.querySelector('#h-gearbox .keys')?.classList.toggle('off', !!click); // con Click no hace falta la pista del teclado
  $('h-gearbox').classList.toggle('off', trainer.controllable && !workout && !click && !virtGears && app.gears !== 'virt'); // marchas fisicas: el indicador virtual no se usa
  if (phase === 'running') autosave(now);
  if (phase === 'running' && now - lastTel >= 250) {
    lastTel = now;
    telem.push([elapsed.toFixed(2), 'run', cadence.toFixed(1), smoothCad.toFixed(1), Math.round(power), drive.gear, (smoothGrade * 100).toFixed(2), speed.toFixed(2), effSpeed.toFixed(2), target === null ? '' : Math.round(target), trainer.sentW ?? '', wind.toFixed(2), drafting.toFixed(2), simGear ? 'SIM' : 'POT', (gEff * 100).toFixed(2), simScale.toFixed(2), trainerV.toFixed(2), rPhys.toFixed(2), pStar.toFixed(0), (simTrim * 100).toFixed(2)].join(','));
    if (telem.length > 60000) telem.splice(1, 4000);
  }

  const n = recorder.samples.length;
  let hrSum = 0, hrN = 0, cadSum = 0; for (const x of recorder.samples) { cadSum += x.cadenceRpm; if (x.hr > 0) { hrSum += x.hr; hrN++; } }
  const wh: WorkoutHud | null = workout && st ? { workout, index: st.index, inStep: st.inStep, target: st.pct * rider.ftp, wTime, hrHist } : null;
  updateHud({
    power, cadence, hr: hrNow, speedKmh: effSpeed * 3.6, avgSpeedKmh: elapsed > 5 ? (distance / elapsed) * 3.6 : 0, distanceM: distance, gainM: gain, elapsed, grade: smoothGrade,
    avgHr: hrN ? hrSum / hrN : 0, avgCad: n ? cadSum / n : 0, energyKj: energyJ / 1000, avgPower: n ? recorder.samples.reduce((a, x) => a + x.powerW, 0) / n : 0, ftp: rider.ftp, massKg: rider.massKg,
    gear: drive.gear, gearCount: drive.count, gearLabel: drive.label,
    progress: workout ? wTime / workout.totalS : isFinite(course.length) ? distance / course.length : null, workout: wh,
  });
  if (phase === 'running' && workout && st) {
    const m = coach.update({ workout, wTime, index: st.index, cadence, power, target: st.pct * rider.ftp, hr: hrNow, ftp: rider.ftp });
    if (m) { say(m, 'coach', 11000); sfx('click'); }
  }
  if (!$('coach').hidden && now > coachHide) $('coach').hidden = true;
  const cpb = $('cpbar'), nextCp = raceOn && phase === 'running' ? checkpoints.find((c) => c.d > distance && c.d - distance < 1500) : undefined;
  cpb.hidden = !nextCp; if (nextCp) { const r = nextCp.d - distance; cpb.className = (nextCp.kind === 'kom' ? 'kom ' : '') + (r < 250 ? 'flash' : ''); cpb.textContent = `${nextCp.label} · ${r >= 1000 ? (r / 1000).toFixed(1) + ' KM' : Math.round(r / 10) * 10 + ' M'} · -${BONUS_S.join('/')} S`; }
  const banner = $('banner');
  const msg = phase === 'ready' ? 'PEDALEA PARA EMPEZAR' : phase === 'paused' ? 'PAUSA' : '';
  banner.hidden = !msg; if (msg) banner.textContent = msg;
  if (phase !== 'running') effSpeed = speed;
  bigText(phase === 'countdown' ? String(Math.max(1, Math.ceil(cdLeft))) : performance.now() < goUntil ? '¡YA!' : '');
  const turboOn = (!raceOn || (o.turbo && !online())) && !workout;
  updateTurbo(screen === 'ride' && turboOn, turbo.charge, turbo.active, turbo.boostLeft);
  // panel de condiciones
  const fx: { t: string; c?: 'on' | 'good' | 'bad' }[] = [];
  if (raceOn && phase !== 'done') {
    if (o.wind || online()) fx.push({ t: Math.abs(wind) < 0.4 ? 'VIENTO: NULO' : `VIENTO ${wind > 0 ? 'DE CARA' : 'DE COLA'} ${Math.abs(wind).toFixed(0)}M/S`, c: wind > 1.5 ? 'bad' : wind < -1.5 ? 'good' : undefined });
    if (rain) fx.push({ t: 'LLUVIA', c: 'bad' });
    if (drafting * draftFactor(smoothGrade) > 0.05) fx.push({ t: `A RUEDA -${Math.round(38 * drafting * draftFactor(smoothGrade))}%`, c: 'good' });
  }
  if (turbo.extraLeft > 0) fx.push({ t: `VIENTO DE COLA ${Math.ceil(turbo.extraLeft)}S`, c: 'good' });
  if (ghost && phase !== 'done') { const gd = ghostAt(ghost, elapsed, course.length), s = Math.round((gd - distance) / Math.max(speed, 3)); fx.push({ t: `FANTASMA ${s > 0 ? '+' : s < 0 ? '-' : ''}${Math.abs(s)}S`, c: s > 0 ? 'bad' : 'good' }); }
  if (app.routeId === 'lab.gpx' && phase !== 'done') {
    fx.push({ t: 'LAB · SIMULACION', c: 'on' }); fx.push({ t: `ESCALA ${simScale.toFixed(2)} ( [ ] ) · RODILLO ${rPhys.toFixed(2)} · ${click || virtGears || app.gears === 'virt' ? 'MARCHAS VIRTUALES' : 'MARCHAS FISICAS'}` });
    fx.push({ t: `PEDAL ${Math.round(power)} W · TEORICO ${Math.round(powerRequired(speed, smoothGrade, cfg, wind))} W` });
  }
  updateFx(screen === 'ride' ? fx : []);
  updateItemFx(myFx.left > 0 ? myFx.id : null, myFx.left);
  if (raffle && screen === 'ride') {
    if (raffle.t < RAFFLE_SPIN) {
      const k = Math.floor(now / 90) % ITEM_ORDER.length; if (k !== raffle.lastIcon) { raffle.lastIcon = k; sfx('click'); }
      updateRoulette({ icon: raffle.t > RAFFLE_SPIN - 0.25 ? raffle.d.item : ITEM_ORDER[k], title: 'SORTEO', text: 'QUIEN SE LLEVA EL OBJETO...', bad: false });
    } else updateRoulette({ icon: raffle.d.item, title: ITEMS[raffle.d.item].good ? 'ACELERON' : 'FRENAZO', text: drawText(raffle.d), bad: !ITEMS[raffle.d.item].good });
  } else updateRoulette(null);
  if (raceOn) { const rows = standings(); updateRace(rows.findIndex((x) => x.me) + 1, rows.length, rows.map((x) => ({ name: x.name, gap: x.gap, me: x.me, fx: x.fx }) as RaceRow)); }
  const view = bots.map((b) => ({ d: b.d, lane: b.lane, crank: b.phase2 }));
  if (ghost) view.push({ d: ghostAt(ghost, elapsed, course.length), lane: 0.9, crank: crank });
  world.update(distance, crank, 6.5, view, items, now / 1000);
  if (screen === 'ride') photoScout(now);
  if (pendingShot) { pendingShot = false; snap(shotScore); shotScore = 1; }
}

// ---------------- arranque ----------------
initHud();
await loadCatalog();
const ok = (text: string) => ({ text: text.toUpperCase(), ok: true }), off = (text = 'SIN CONECTAR') => ({ text, ok: false });
await initMenu({
  profile: rider, saveProfile: () => saveProfile(rider), setRider: (id) => world.setRider(getRider(id)),
  connectTrainer, connectClick, connectHrm,
  startLab: async () => { if (!trainerReady()) { showScreen('title'); return; } labPrev = { routeId: app.routeId, mode: app.mode }; app.mode = 'free'; app.routeId = 'lab.gpx'; await applyRoute(); startRide(); },
  trainerReady: () => trainerReady(), trainerStatus: () => (trainer instanceof FtmsTrainer ? ok(trainer.name) : off(DEV_KEYS ? 'TECLADO' : 'SIN CONECTAR')),
  clickStatus: () => (click ? ok(click.name) : off()),
  hrmStatus: () => (hrm ? ok(hrm.name) : off()),
  start: async () => { if (!trainerReady()) { showScreen('title'); return; } if (app.mode === 'cup') { if (!(await startCup())) toast('Elige o crea una copa antes de salir', 3000); } else { await applyRoute(); startRide(); } },
  startOnline: async (inMs: number) => { const rm = net.m?.room; if (!rm) return; app.routeId = rm.route; await applyRoute(); startRide(inMs / 1000); },
  exportLast, hasActivity: () => recorder.samples.length > 0,
});
requestAnimationFrame(frame);
unlockAudio(); music('menu');
