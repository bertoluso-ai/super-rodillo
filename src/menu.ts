// Menus: pantalla de titulo (conexiones) y seleccion (corredor, mundo, rutina). Estilo 16 bits.
import { app, saveApp, isRace, type RaceOpts } from './state';
import { RIDERS, getRider } from './riders';
import { riderPortrait, riderSprite } from './sprites';
import { ZONES, SERIES_MIN, TOTAL_MIN, REST_MIN, REST_PCT, pctAt, stepAt, type ZoneId } from './workouts';
import { activeWorkout, customWorkout, parseWorkoutFile, setCustomWorkout } from './workoutfile';
import { ZONE_COLORS, zoneOf } from './zones';
import { catalog, applyRoute, setCustomGpx, routeProfile } from './routes';
import { fmtTime } from './hud';
import { RESPONSES, RESPONSE_ORDER } from './response';
import { ACHIEVEMENTS, loadZone, totals } from './zone';
import { identity, register, fetchTop } from './online';
import { Multi, net, newCode } from './multi';
import { genKm } from './zone';
import { MENU_SONGS, getSong, setSong } from './audio';
import { pickBotIds } from './bots';
import { loadGhost, cupRoute, loadCups, newCup, getCup, deleteCup, cupDone, cupTable, CUP_WORLDS, type Cup } from './race';
import type { Profile } from './profile';

export interface Status { text: string; ok: boolean; }
export interface MenuHooks {
  profile: Profile; saveProfile(): void; setRider(id: string): void;
  connectTrainer(): Promise<string>; connectClick(): Promise<string>; connectHrm(): Promise<string>;
  trainerReady(): boolean; trainerStatus(): Status; clickStatus(): Status; hrmStatus(): Status;
  start(): void; startOnline(inMs: number): void; startLab(): void; exportLast(): void; hasActivity(): boolean;
}

const $ = (id: string) => document.getElementById(id)!;
const WORLDS = [
  { n: 1, name: 'PRADERA', color: '#3fa84a' }, { n: 2, name: 'OTOÑO', color: '#d8742a' },
  { n: 3, name: 'SOL', color: '#c9a63a' }, { n: 4, name: 'ALPES', color: '#5a8ee0' },
];
let H: MenuHooks, routeInfo = '', tIndex = 0, screen: 'title' | 'select' | 'zone' | 'rank' = 'title';
export const noTrainerMsg = () => navigator.bluetooth ? 'CONECTA TU RODILLO PARA JUGAR' : 'ESTE NAVEGADOR NO TIENE BLUETOOTH. USA CHROME O EDGE';
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

export function showScreen(name: 'title' | 'select' | 'zone' | 'rank' | 'ride') {
  document.body.className = name; if (name !== 'ride') screen = name;
  if (name === 'title') renderTitle(); if (name === 'select') renderSelect(); if (name === 'zone') renderZone(); if (name === 'rank') renderRank();
}

// =================== TITULO ===================
let titleBg: HTMLCanvasElement | null = null;
/** Tres ciclistas cruzan la portada de izquierda a derecha, por debajo del menu, cada uno a su ritmo. */
function startTitleAnim() {
  const c = $('title-bg') as HTMLCanvasElement, g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
  const crew = [{ id: 'coppi', v: 34, x0: 40, y: 188 }, { id: 'merckx', v: 42, x0: 200, y: 194 }, { id: 'pogacar', v: 38, x0: 330, y: 200 }]; // alturas distintas: no se pisan
  const frames = new Map<string, HTMLCanvasElement[]>();
  const sprite = (id: string, f: number) => { let a = frames.get(id); if (!a) { a = [0, 1, 2, 3].map((k) => riderSprite(getRider(id), k, 0)); frames.set(id, a); } return a[f]; };
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    if (document.body.className !== 'title' || !titleBg) return;
    g.drawImage(titleBg, 0, 0);
    const span = 320 + 64;
    crew.forEach((r) => { const x = ((r.x0 + (now / 1000) * r.v) % span) - 32; g.drawImage(sprite(r.id, Math.floor(now / (110 - r.v)) % 4), Math.round(x), r.y); });
  };
  requestAnimationFrame(loop);
}
function drawTitleBg() {
  const c = $('title-bg') as HTMLCanvasElement, g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#f8e6a0'; g.fillRect(0, 0, 320, 240);
  const hill = (pts: number[][]) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = '#a8e870'; g.fill(); g.strokeStyle = '#101018'; g.lineWidth = 1; g.stroke(); };
  hill([[0, 168], [0, 150], [30, 130], [70, 168]]); hill([[60, 168], [110, 126], [160, 168]]); hill([[150, 168], [200, 120], [250, 168]]); hill([[240, 168], [290, 134], [320, 150], [320, 168]]);
  g.fillStyle = '#b4f080'; g.fillRect(0, 168, 320, 72); g.fillStyle = '#101018'; g.fillRect(0, 168, 320, 1);
  g.fillStyle = '#6cb840'; for (let i = 0; i < 36; i++) { const x = (i * 97) % 316, y = 176 + ((i * 53) % 60); g.fillRect(x, y, 1, 2); g.fillRect(x + 2, y + 1, 1, 1); g.fillRect(x - 2, y + 1, 1, 1); }
  g.strokeStyle = '#101018'; for (const [x, y] of [[30, 112], [250, 100], [292, 90]]) { g.beginPath(); g.ellipse(x, y, 7, 3, 0, 0, 7); g.stroke(); }
  titleBg = document.createElement('canvas'); titleBg.width = 320; titleBg.height = 240; titleBg.getContext('2d')!.drawImage(c, 0, 0); // fondo fijo; los ciclistas se animan encima
  for (const [id, cv] of [['merckx', 'logo-l'], ['pogacar', 'logo-r']] as const) { const t = $(cv) as HTMLCanvasElement, tg = t.getContext('2d')!; tg.clearRect(0, 0, 32, 32); tg.drawImage(riderPortrait(getRider(id)), 0, 0); }
}

type Icon = 'bolt' | 'gear' | 'cup';
interface TItem { sec?: { name: string; icon: Icon }; lab: string; st?: () => Status; run: () => void | Promise<void>; go?: boolean; half?: boolean; grp?: 'c' | 's' | 'n'; gap?: boolean; hidden?: () => boolean; }
let items: TItem[] = [];
function buildItems(): TItem[] {
  const conn = (fn: () => Promise<string>) => async () => {
    $('tmsg').textContent = 'CONECTANDO…';
    try { $('tmsg').textContent = (await fn()).toUpperCase(); } catch (e) { $('tmsg').textContent = ('ERROR: ' + (e as Error).message).toUpperCase(); }
    renderTitle();
  };
  return [
    { sec: { name: 'CONEXIONES', icon: 'bolt' }, lab: 'RODILLO', grp: 'c', st: () => H.trainerStatus(), run: conn(() => H.connectTrainer()) },
    { lab: 'PULSOMETRO', grp: 'c', st: () => H.hrmStatus(), run: conn(() => H.connectHrm()) },
    { lab: 'MANDO ZWIFT', grp: 'c', st: () => H.clickStatus(), run: conn(() => H.connectClick()) },
    { sec: { name: 'AJUSTES DEL RODILLO', icon: 'gear' }, lab: 'RESPUESTA', half: true, grp: 's', st: () => ({ text: RESPONSES[app.response].label, ok: true }), run: () => { app.response = RESPONSE_ORDER[(RESPONSE_ORDER.indexOf(app.response) + 1) % RESPONSE_ORDER.length]; saveApp(); $('tmsg').textContent = `RESPUESTA ${RESPONSES[app.response].label}: ${RESPONSES[app.response].desc}`.toUpperCase(); renderTitle(); } },
    { lab: 'MARCHAS', half: true, grp: 's', st: () => ({ text: app.gears === 'virt' ? 'VIRTUALES' : 'FISICAS', ok: true }), run: () => { app.gears = app.gears === 'virt' ? 'phys' : 'virt'; saveApp(); $('tmsg').textContent = (app.gears === 'virt' ? 'VIRTUALES: CAMBIAS DE MARCHA CON EL TECLADO (+ / -) O EL ZWIFT CLICK. LA MARCHA FISICA DEL RODILLO SE IGNORA' : 'FISICAS: CAMBIAS DE PINON Y PLATO EN TU RODILLO (SI TIENES CLICK CONECTADO, SE USAN LAS VIRTUALES)'); renderTitle(); } },
    { lab: 'LAB RODILLO', half: true, grp: 's', hidden: () => !location.hash.includes('lab'), run: () => { if (H.trainerReady()) H.startLab(); else $('tmsg').textContent = noTrainerMsg(); } },
    { sec: { name: 'MI PROGRESO', icon: 'cup' }, lab: 'MI ZONA', half: true, grp: 'n', run: () => showScreen('zone') },
    { lab: 'CLASIFICACION', half: true, grp: 'n', run: () => showScreen('rank') },
    { lab: 'SIGUIENTE', go: true, gap: true, run: () => { if (H.trainerReady()) showScreen('select'); else $('tmsg').textContent = noTrainerMsg(); } },
  ];
}
const ICONS: Record<Icon | 'note', { px: string[]; color: string }> = {
  bolt: { color: '#ffd23a', px: ['....###.', '...###..', '..###...', '.######.', '....##..', '...##...', '..#.....', '........'] },
  gear: { color: '#ff58d8', px: ['...##...', '.######.', '.##..##.', '###..###', '###..###', '.##..##.', '.######.', '...##...'] },
  cup: { color: '#f2b81b', px: ['########', '#.####.#', '#.####.#', '.######.', '..####..', '...##...', '...##...', '..####..'] },
  note: { color: '#7fe0ff', px: ['...####.', '...#..#.', '...#..#.', '...#..##', '.###..##', '####....', '.##.....', '........'] },
};
function pixelIcon(k: Icon | 'note'): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = 8; const g = c.getContext('2d')!, ic = ICONS[k]; g.fillStyle = ic.color;
  ic.px.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') g.fillRect(x, y, 1, 1); })); return c;
}
function renderMusic() { const b = $('t-music'); b.replaceChildren(pixelIcon('note')); const t = document.createElement('span'); t.textContent = getSong() < 0 ? 'NO' : MENU_SONGS[getSong()].name; b.appendChild(t); }
function cycleMusic() { const n = getSong() + 1; setSong(n >= MENU_SONGS.length ? -1 : n); renderMusic(); }
function renderTitle() {
  renderMusic();
  const box = $('titems'); box.replaceChildren();
  const vis = items.filter((i) => !i.hidden?.());
  tIndex = Math.min(tIndex, vis.length - 1);
  vis.forEach((it, i) => {
    if (it.sec) { const h = document.createElement('div'); h.className = 'tsec'; h.appendChild(pixelIcon(it.sec.icon)); const t = document.createElement('span'); t.textContent = it.sec.name; h.appendChild(t); box.appendChild(h); }
    const row = document.createElement('div'); row.className = 'ti' + (i === tIndex ? ' sel' : '') + (it.go ? ' go' : '') + (it.half ? ' half' : '') + (it.grp ? ` g-${it.grp}` : '') + (it.gap ? ' gap' : '');
    const st = it.st?.(); row.innerHTML = `<span class="lab">${it.lab}</span>` + (st ? `<span class="st ${st.ok ? 'ok' : ''}">${st.text}</span>` : '');
    row.onmouseenter = () => { if (tIndex !== i) { tIndex = i; box.querySelectorAll('.ti').forEach((e, k) => e.classList.toggle('sel', k === i)); } };
    row.onclick = () => it.run(); box.appendChild(row);
  });
}

// =================== MI ZONA ===================
const DATE = (ts: number) => { const d = new Date(ts); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
function renderZone() {
  const z = loadZone(), t = totals(z), p = H.profile;
  ($('z-mass') as HTMLInputElement).value = String(p.massKg); ($('z-ftp') as HTMLInputElement).value = String(p.ftp);
  const h = Math.floor(t.seconds / 3600), m = Math.round((t.seconds % 3600) / 60);
  $('z-stats').innerHTML = [['RODADAS', String(t.rides)], ['KM TOTALES', t.km.toFixed(1)], ['TIEMPO', `${h}H ${String(m).padStart(2, '0')}M`], ['DESNIVEL', `+${Math.round(t.gain)} M`]].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
  const mk = (c: string, n: string, v: number) => `<span class="zm"><i style="background:${c}">${n}</i><b>${v}</b></span>`;
  $('z-medals').innerHTML = `<div class="zm">${mk('#f2b81b', 'ORO', z.medals.gold)}${mk('#c0c4cc', 'PLATA', z.medals.silver)}${mk('#c07a3a', 'BRONCE', z.medals.bronze)}</div>` +
    `<div class="zm">${[20, 30, 40, 50].map((k) => mk('linear-gradient(90deg,#e03030,#f08020,#f2d21b,#3fb84a,#3fa0e8,#8a4ad8)', `${k}K`, z.rainbows[k] ?? 0)).join('')}</div>`;
  const got = ACHIEVEMENTS.filter((a) => z.ach[a.id]).length; $('z-achn').textContent = `${got}/${ACHIEVEMENTS.length}`;
  $('z-ach').innerHTML = ACHIEVEMENTS.map((a) => `<div class="ach${z.ach[a.id] ? ' got' : ''}"><i style="background:${a.color}">${a.mark}</i><span><b>${a.name}</b><small>${a.desc}</small></span></div>`).join('');
  renderAlias();
  $('z-list').innerHTML = z.rides.length ? '<div class="zr head"><span>FECHA</span><span>RUTA</span><span>TIEMPO</span><span>W/KG</span><span>PUESTO</span></div>' + z.rides.slice(0, 5).map((r) => `<div class="zr"><span>${DATE(r.ts)}</span><span>${r.routeName}</span><span>${fmtTime(r.seconds)}</span><span>${r.wkg.toFixed(1)}</span><span>${r.rank ? `${r.rank}/${r.of}` : r.done ? 'OK' : '-'}</span></div>`).join('') : '<div class="zr none">AUN NO HAS HECHO NINGUNA RODADA</div>';
}

function renderAlias() {
  const box = $('z-alias'), id = identity(); box.replaceChildren();
  if (id) { box.innerHTML = `<span>TU ALIAS: <b>${id.alias}</b></span><span class="st">TUS MARCAS DE LAS RUTAS DE 20 A 50 KM SALEN EN LA CLASIFICACION</span>`; return; }
  const inp = document.createElement('input'); inp.maxLength = 12; inp.placeholder = 'ALIAS'; inp.autocomplete = 'off';
  const b = document.createElement('button'); b.className = 'chip sel'; b.textContent = 'REGISTRAR';
  const st = document.createElement('span'); st.className = 'st'; st.textContent = '3-12 LETRAS O NUMEROS. ES PUBLICO EN LA CLASIFICACION.';
  const go = async () => { st.textContent = 'REGISTRANDO…'; try { await register(inp.value); renderAlias(); } catch (e) { st.textContent = (e as Error).message; } };
  b.onclick = go; inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); void go(); } });
  box.append(inp, b, st);
}

// =================== CLASIFICACION ONLINE ===================
const RK_WORLDS = ['pradera', 'otono', 'sol', 'alpes'], RK_NAMES = ['PRADERA', 'OTOÑO', 'SOL', 'ALPES'];
const rk = { w: 0, km: 20, by: 'time' as 'time' | 'wkg' }; let rkToken = 0;
function renderRank() {
  const sel = $('rk-sel'); sel.replaceChildren();
  const row = (label: string, opts: { t: string; on: boolean; f: () => void }[]) => {
    const r = document.createElement('div'); r.className = 'crow'; const l = document.createElement('i'); l.textContent = label; r.appendChild(l);
    opts.forEach((o) => { const b = document.createElement('button'); b.className = 'chip' + (o.on ? ' sel' : '') + (label && o.t.length > 3 ? ' long' : ''); b.textContent = o.t; b.onclick = () => { o.f(); renderRank(); }; r.appendChild(b); }); sel.appendChild(r);
  };
  row('MUNDO', RK_NAMES.map((n, i) => ({ t: n, on: rk.w === i, f: () => { rk.w = i; } })));
  row('KM', [20, 30, 40, 50].map((k) => ({ t: `${k} KM`, on: rk.km === k, f: () => { rk.km = k; } })));
  row('ORDEN', [{ t: 'TIEMPO', on: rk.by === 'time', f: () => { rk.by = 'time'; } }, { t: 'W/KG', on: rk.by === 'wkg', f: () => { rk.by = 'wkg'; } }]);
  const me = identity(); $('rk-msg').textContent = me ? `TU ALIAS: ${me.alias}` : 'PON UN ALIAS EN MI ZONA PARA SALIR EN LA CLASIFICACION';
  const list = $('rk-list'), token = ++rkToken; list.innerHTML = '<div class="rkr none">CARGANDO…</div>';
  fetchTop(`gen-${RK_WORLDS[rk.w]}-${rk.km}.gpx`, rk.by).then((r) => {
    if (token !== rkToken) return;
    const head = `<div class="rkr head"><span>#</span><span>ALIAS</span><span>${rk.by === 'time' ? 'TIEMPO' : 'W/KG'}</span><span>${rk.by === 'time' ? 'W/KG' : 'TIEMPO'}</span></div>`;
    list.innerHTML = r.rows.length ? head + r.rows.slice(0, 15).map((x, i) => { const t = fmtTime(x.seconds), w = x.wkg.toFixed(2); return `<div class="rkr${me && x.alias === me.alias ? ' me' : ''}"><span>${i + 1}</span><span>${x.alias}</span><span>${rk.by === 'time' ? t : w}</span><span>${rk.by === 'time' ? w : t}</span></div>`; }).join('') : '<div class="rkr none">NADIE HA COMPLETADO ESTA RUTA TODAVIA</div>';
  }).catch((e) => { if (token === rkToken) list.innerHTML = `<div class="rkr none">${(e as Error).message}</div>`; });
}

// =================== SELECCION ===================
function levels(world: number): { id: string; label: string }[] {
  const l = catalog.filter((r) => (r.world ?? 1) === world).map((r) => ({ id: r.file, label: r.short ?? r.name.toUpperCase() }));
  return l;
}
function worldOfRoute(id: string): number {
  if (!id || id === 'custom') return 1;
  return catalog.find((r) => r.file === id)?.world ?? 1;
}
async function pickRoute(id: string) {
  app.routeId = id; saveApp(); routeInfo = 'CARGANDO…'; renderInfo(); renderLevels();
  routeInfo = await applyRoute(); renderInfo();
}
function renderSelect() {
  const p = H.profile;
  // corredores
  const grid = $('grid'); grid.replaceChildren();
  RIDERS.forEach((r) => {
    const b = document.createElement('button'); b.className = 'cell' + (r.id === p.rider ? ' sel' : '');
    b.style.background = hex(r.jersey) + '55'; b.appendChild(riderPortrait(r)); b.onclick = () => chooseRider(r.id); grid.appendChild(b);
  });
  renderRiderCard();
  ($('in-mass') as HTMLInputElement).value = String(p.massKg); ($('in-ftp') as HTMLInputElement).value = String(p.ftp);
  // mundos
  const w = $('worlds'); w.replaceChildren();
  WORLDS.forEach((wd) => {
    const b = document.createElement('button'); b.className = 'wbtn' + (wd.n === app.world ? ' sel' : ''); b.style.background = wd.color;
    b.innerHTML = `<b>${wd.n}</b><span>${wd.name}</span>`; b.onclick = () => { app.world = wd.n; saveApp(); renderSelect(); const first = levels(wd.n)[0]; if (first && !levels(wd.n).some((l) => l.id === app.routeId)) pickRoute(first.id); }; w.appendChild(b);
  });
  renderLevels(); renderRoutine(); renderInfo();
}
function chooseRider(id: string) {
  H.profile.rider = id; H.saveProfile(); H.setRider(id);
  $('grid').querySelectorAll('.cell').forEach((c, i) => c.classList.toggle('sel', RIDERS[i].id === id)); renderRiderCard();
}
function renderRiderCard() { const r = getRider(H.profile.rider); $('rc-name').textContent = r.name; $('rc-team').textContent = `${r.team.toUpperCase()} · ${r.country}`; }
function renderLevels() {
  const box = $('levels'); box.replaceChildren();
  levels(app.world).forEach((l, i) => {
    const b = document.createElement('button'); b.className = 'lvl' + (l.id === app.routeId ? ' sel' : ''); b.innerHTML = `<span>${l.label.replace(' +', '<br>+')}</span>`; b.title = `${app.world}-${i + 1}`;
    b.onclick = () => { if (l.id === 'custom') $('file-gpx').click(); else pickRoute(l.id); }; box.appendChild(b);
  });
}
/** Fila de ajustes con flechas (- valor +), dos por fila: mas aire que una tira de botones. */
function stepRow(cells: { l: string; list: number[]; get: () => number; set: (v: number) => void; fmt: (v: number) => string }[]) {
  const row = document.createElement('div'); row.className = 'srow';
  for (const c of cells) {
    const cell = document.createElement('div'), lab = document.createElement('i'), val = document.createElement('b'); lab.textContent = c.l;
    const idx = Math.max(0, c.list.findIndex((v) => Math.abs(v - c.get()) < 1e-6)); val.textContent = c.fmt(c.list[idx]);
    const mk = (t: string, d: number) => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = t; b.onclick = () => { c.set(c.list[Math.max(0, Math.min(c.list.length - 1, idx + d))]); saveApp(); renderRoutine(); renderInfo(); }; return b; };
    const ctl = document.createElement('div'); ctl.append(mk('-', -1), val, mk('+', 1)); cell.append(lab, ctl); row.appendChild(cell);
  }
  return row;
}
function chipRow(label: string, opts: { t: string; on: boolean; f: () => void }[]) {
  const row = document.createElement('div'); row.className = 'crow' + (label ? '' : ' full');
  if (label) { const l = document.createElement('i'); l.textContent = label; row.appendChild(l); }
  opts.forEach((o) => { const b = document.createElement('button'); b.className = 'chip' + (o.on ? ' sel' : '') + (label && o.t.length > 3 ? ' long' : ''); b.textContent = o.t; b.onclick = () => { o.f(); saveApp(); renderRoutine(); renderInfo(); }; row.appendChild(b); });
  return row;
}
// =================== CARRERA EN VIVO (SALAS) ===================
let onMsg = 'CREA UNA SALA O ENTRA CON EL CODIGO DE UN AMIGO', joinCode = '';
function renderOnlinePanel(box: HTMLElement) {
  const row = document.createElement('div'); row.className = 'crow'; const l = document.createElement('i'); l.textContent = 'SALA'; row.appendChild(l);
  const mk = (t: string, f: () => void, sel = false) => { const b = document.createElement('button'); b.className = 'chip' + (sel ? ' sel' : ''); b.textContent = t; b.onclick = f; return b; };
  const inp = document.createElement('input'); inp.className = 'codein'; inp.maxLength = 4; inp.placeholder = 'CODIGO'; inp.value = joinCode; inp.autocomplete = 'off';
  inp.addEventListener('input', () => { inp.value = inp.value.toUpperCase().replace(/[^A-Z]/g, ''); joinCode = inp.value; });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); void joinRoom(); } });
  row.append(mk('CREAR', () => void createRoom(), true), inp, mk('UNIRSE', () => void joinRoom()));
  const msg = document.createElement('div'); msg.className = 'onmsg'; msg.id = 'onmsg'; msg.textContent = identity() ? onMsg : 'PRIMERO REGISTRA UN ALIAS EN MI ZONA';
  box.append(row, msg);
}
const setOnMsg = (t: string) => { onMsg = t; const e = document.getElementById('onmsg'); if (e) e.textContent = t; };
function bindRoom(m: Multi) {
  net.m?.close(); net.m = m;
  m.onRoom = () => renderLobby();
  m.onGo = (ms) => { $('lobby').hidden = true; H.startOnline(ms); };
  m.onClose = (why) => { if (net.m === m) { net.m = null; $('lobby').hidden = true; setOnMsg(`SALA CERRADA: ${why.toUpperCase()}`); } };
  renderLobby(); $('lobby').hidden = false;
}
function guard(): boolean {
  if (!identity()) { setOnMsg('PRIMERO REGISTRA UN ALIAS EN MI ZONA'); return false; }
  if (!H.trainerReady()) { setOnMsg('CONECTA EL RODILLO PARA JUGAR'); return false; }
  return true;
}
async function createRoom() {
  if (!guard()) return;
  if (!genKm(app.routeId)) { setOnMsg('ELIGE UNA RUTA PROPIA DE 20 A 50 KM'); return; }
  setOnMsg('CREANDO SALA…');
  for (let i = 0; i < 4; i++) {
    try { bindRoom(await Multi.open(newCode(), H.profile.rider, { route: app.routeId })); setOnMsg('SALA CREADA'); return; }
    catch (e) { const t = (e as Error).message; if (!/YA HA EMPEZADO|YA ESTAS|NO EXISTE|EN USO/.test(t)) { setOnMsg(t); return; } }
  }
  setOnMsg('NO SE PUDO CREAR LA SALA, REINTENTA');
}
async function joinRoom() {
  if (!guard()) return;
  if (joinCode.length !== 4) { setOnMsg('ESCRIBE EL CODIGO DE 4 LETRAS'); return; }
  setOnMsg('ENTRANDO…');
  try { bindRoom(await Multi.open(joinCode, H.profile.rider)); setOnMsg('DENTRO DE LA SALA'); } catch (e) { setOnMsg((e as Error).message); }
}
function renderLobby() {
  const m = net.m, r = m?.room; if (!m || !r) return;
  $('lb-title').textContent = `SALA ${r.code}`;
  const route = catalog.find((x) => x.file === r.route);
  $('lb-body').innerHTML = `<div class="lbroute">${(route?.name ?? r.route).toUpperCase()} · ${genKm(r.route) ?? '?'} KM</div>` +
    r.players.map((p) => `<div class="lbp${p.id === m.me ? ' me' : ''}"><span>${p.alias}</span><em>${p.id === r.host ? 'ANFITRION' : ''}</em></div>`).join('') +
    `<div class="lbhint">${m.isHost ? 'PASA EL CODIGO A TUS AMIGOS Y PULSA INICIAR CUANDO ESTEIS TODOS' : 'ESPERANDO A QUE EL ANFITRION INICIE LA CARRERA'}</div>`;
  ($('lb-start') as HTMLButtonElement).hidden = !m.isHost;
}
function leaveRoom() { net.m?.close(); net.m = null; $('lobby').hidden = true; setOnMsg('HAS SALIDO DE LA SALA'); }

function renderRoutine() {
  const box = $('routine'); box.replaceChildren();
  const mode = (m: typeof app.mode) => () => { app.mode = m; };
  box.appendChild(chipRow('', [{ t: 'LIBRE', on: app.mode === 'free', f: mode('free') }, { t: 'ENTRENO', on: app.mode === 'workout', f: mode('workout') }, { t: 'CARRERA', on: app.mode === 'race', f: mode('race') }, { t: 'COPA', on: app.mode === 'cup', f: mode('cup') }, { t: 'ONLINE', on: app.mode === 'online', f: mode('online') }]));
  if (app.mode === 'online') renderOnlinePanel(box);
  if (app.mode === 'workout') {
    if (!app.restMin) app.restMin = 3; // el descanso automatico se quito del menu
    const cw = customWorkout();
    box.appendChild(chipRow('', [{ t: 'ZONAS', on: !app.wfile, f: () => { app.wfile = false; } }, { t: cw ? `FICHERO · ${cw.name.toUpperCase().slice(0, 18)}` : 'FICHERO…', on: app.wfile && !!cw, f: () => { if (cw && !app.wfile) app.wfile = true; else $('file-wo').click(); } }]));
  }
  if (app.mode === 'workout' && !app.wfile) {
    const zrow = chipRow('ZONA', (Object.keys(ZONES) as ZoneId[]).map((z) => ({ t: ZONES[z].short, on: app.zone === z, f: () => { app.zone = z; } }))); // el nivel va en la misma fila
    const fmtTot = (m: number) => (m < 60 ? `${m}'` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`);
    const rests = REST_MIN.filter((m) => m > 0);
    box.appendChild(stepRow([
      { l: 'SERIE', list: SERIES_MIN, get: () => app.seriesMin, set: (v) => { app.seriesMin = v; }, fmt: (v) => `${v} MIN` },
      { l: 'DESCANSO', list: rests, get: () => app.restMin, set: (v) => { app.restMin = v; }, fmt: (v) => `${v} MIN` },
    ]));
    box.appendChild(stepRow([
      { l: 'POTENCIA DESC.', list: REST_PCT, get: () => app.restPct || 0.5, set: (v) => { app.restPct = v; }, fmt: (v) => `${Math.round(v * 100)}%` },
      { l: 'TOTAL', list: TOTAL_MIN, get: () => app.totalMin, set: (v) => { app.totalMin = v; }, fmt: fmtTot },
    ]));
    const step = (d: number) => () => { app.pos = Math.max(0, Math.min(1, Math.round((app.pos + d) * 100) / 100)); };
    const mk = (t: string, f: () => void) => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = t; b.onclick = () => { f(); saveApp(); renderRoutine(); renderInfo(); }; return b; };
    const bar = document.createElement('div'); bar.className = 'lvbar'; bar.title = 'nivel dentro de la zona: abajo = limite bajo, arriba = limite alto'; const fill = document.createElement('div'); fill.style.width = `${app.pos * 100}%`; bar.appendChild(fill);
    zrow.append(mk('-', step(-0.1)), bar, mk('+', step(0.1)));
    box.insertBefore(zrow, box.children[2] ?? null); // ORIGEN (ZONAS / FICHERO) va justo debajo de los modos
  }
  if (app.mode === 'free') { // fantasma: tu mejor marca en esta ruta, elegible tambien fuera de carrera
    const g = loadGhost(app.routeId), rec = g ? fmtTime(g.time) : 'SIN MARCA';
    box.appendChild(chipRow('SOMBRA', [{ t: `SI · ${rec}`, on: app.opts.ghost, f: () => { app.opts.ghost = true; } }, { t: 'NO', on: !app.opts.ghost, f: () => { app.opts.ghost = false; } }]));
  }
  if (app.mode === 'cup') {
    const c = getCup(app.cupId), row = document.createElement('div'); row.className = 'crow'; const l = document.createElement('i'); l.textContent = 'COPA'; row.appendChild(l);
    const b = document.createElement('button'); b.className = 'chip sel'; b.style.flex = '1'; b.textContent = c ? cupLabel(c) : 'ELEGIR / NUEVA COPA'; b.onclick = openCups; row.appendChild(b); box.appendChild(row);
  }
  if (isRace()) {
    const row = document.createElement('div'); row.className = 'crow'; const l = document.createElement('i'); l.textContent = 'EXTRA'; row.appendChild(l);
    const b = document.createElement('button'); b.className = 'chip sel'; b.textContent = app.mode === 'cup' ? 'AJUSTES DE CARRERA' : `~${app.opts.rivalPct}% FTP · AJUSTES`; b.style.flex = '1'; b.onclick = openOpts; row.appendChild(b); box.appendChild(row);
  }
}
/** Vista previa del entrenamiento: potencia objetivo por zona a lo largo del tiempo (linea blanca = tu FTP). */
function drawWorkoutPreview(g: CanvasRenderingContext2D, W: number, H: number) {
  const wo = activeWorkout(), top = 1.3, usable = H - 4;
  g.clearRect(0, 0, W, H); g.fillStyle = '#0b0b1c'; g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x++) {
    const st = stepAt(wo, ((x + 0.5) / W) * wo.totalS), pct = st ? st.pct : 0.4, hgt = Math.max(1, Math.round((pct / top) * usable));
    g.fillStyle = ZONE_COLORS[zoneOf(pct) - 1]; g.fillRect(x, H - 1 - hgt, 1, hgt);
  }
  g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(0, H - 1 - Math.round((1 / top) * usable), W, 1);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, 1); g.fillRect(0, H - 1, W, 1);
}
/** Perfil de la ruta elegida, coloreado por pendiente. */
async function drawProfile() {
  const cv = $('sel-prof') as HTMLCanvasElement, g = cv.getContext('2d')!, W = cv.width, H = cv.height, id = app.routeId;
  if (app.mode === 'workout') { drawWorkoutPreview(g, W, H); return; } // en entreno se ve el entrenamiento, no la ruta
  g.clearRect(0, 0, W, H); const p = id ? await routeProfile(id, W) : null;
  if (!p || id !== app.routeId) return;
  g.clearRect(0, 0, W, H);
  // ruta completa a lo ancho; altura con escala FIJA (600 m) para que se compare la dureza entre rutas
  const RANGE = 600, w = W, lo = Math.min(...p.elev), colW = p.length / (w - 1);
  g.fillStyle = '#0b0b1c'; g.fillRect(0, 0, W, H);
  for (let x = 0; x < w; x++) {
    const e = p.elev[Math.round((x / (w - 1)) * (p.elev.length - 1))], e0 = p.elev[Math.round(((x - 1) / (w - 1)) * (p.elev.length - 1))] ?? e;
    const y = H - 3 - Math.round(((e - lo) / RANGE) * (H - 8)), gr = x ? ((e - e0) / colW) * 100 : 0;
    g.fillStyle = gr > 8 ? '#e0383e' : gr > 5 ? '#f08a28' : gr > 2 ? '#f2d21b' : gr < -2 ? '#3a6fd8' : '#3fa84a';
    g.fillRect(x, y, 1, H - y);
  }
  g.fillStyle = 'rgba(255,255,255,.18)'; // rejilla: cada 10 km y cada 100 m
  for (let k = 10; k * 1000 < p.length - 500; k += 10) g.fillRect(Math.round((k * 1000 / p.length) * (W - 1)), 0, 1, H);
  for (let m = 100; m < RANGE; m += 100) g.fillRect(0, H - 3 - Math.round((m / RANGE) * (H - 8)), W, 1);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, 1); g.fillRect(0, H - 1, W, 1);
}
const OPT_ROWS: { k: keyof RaceOpts; t: string; d: string }[] = [
  { k: 'turbo', t: 'TURBO', d: '20 s al 95 % FTP = 8 s de impulso' },
  { k: 'draft', t: 'REBUFO', d: 'a rueda de un rival gastas menos' },
  { k: 'attacks', t: 'ATAQUES', d: 'los rivales se escapan y hay que responder' },
  { k: 'boxes', t: 'OBJETOS', d: 'sorteo cada 2 km: jeringa, cafeina, chincheta, pajara' },
  { k: 'sprints', t: 'METAS Y PREMIOS', d: 'metas volantes y montaña con bonificación' },
  { k: 'wind', t: 'VIENTO', d: 'tramos de cara y de cola' },
  { k: 'rain', t: 'LLUVIA', d: 'a veces llueve: más rodadura' },
  { k: 'ghost', t: 'FANTASMA', d: 'tu mejor marca en esa ruta' },
];
function renderOpts() {
  const box = $('opts-body'); box.replaceChildren();
  const rv = document.createElement('div'); rv.className = 'orow';
  rv.innerHTML = '<i>NIVEL DE RIVALES<small>media del pelotón; cada uno varía (±6 %) y cambia de ritmo</small></i>';
  const mk = (t: string, f: () => void, on = false) => { const b = document.createElement('button'); b.className = 'chip' + (on ? ' sel' : ''); b.textContent = t; b.onclick = () => { f(); saveApp(); renderOpts(); renderRoutine(); renderInfo(); }; return b; };
  const set = (v: number) => () => { app.opts.rivalPct = v; };
  const nudge = (d: number) => () => { app.opts.rivalPct = Math.max(70, Math.min(130, app.opts.rivalPct + d)); };
  const pct = document.createElement('b'); pct.textContent = `${app.opts.rivalPct}%`;
  if (app.mode !== 'cup') rv.append(mk('1', set(90), app.opts.rivalPct === 90), mk('2', set(100), app.opts.rivalPct === 100), mk('3', set(110), app.opts.rivalPct === 110), mk('-', nudge(-5)), pct, mk('+', nudge(5)));
  if (app.mode === 'cup') { // el nivel lo fija cada copa al crearla
    const c = getCup(app.cupId);
    rv.innerHTML = `<i>NIVEL DE RIVALES<small>lo fija la copa al crearla${c ? '' : ' (aun no hay copa elegida)'}</small></i>`;
    if (c) { const f = document.createElement('b'); f.textContent = `~${c.rivalPct}%`; f.style.width = 'auto'; rv.appendChild(f); }
  }
  box.appendChild(rv);
  const sep = document.createElement('div'); sep.className = 'osep'; box.appendChild(sep);
  for (const o of OPT_ROWS) {
    const row = document.createElement('div'); row.className = 'orow'; row.innerHTML = `<i>${o.t}<small>${o.d}</small></i>`;
    const on = app.opts[o.k] as boolean, b = document.createElement('button'); b.className = 'chip ' + (on ? 'on' : 'off'); b.textContent = on ? 'SI' : 'NO';
    b.onclick = () => { (app.opts[o.k] as boolean) = !on; saveApp(); renderOpts(); }; row.appendChild(b); box.appendChild(row);
  }
}
const cupLabel = (c: Cup) => `${c.km}K · ~${c.rivalPct}% · ${cupDone(c) ? 'COMPLETA' : `${c.results.length}/4`}`;
function renderCups() {
  const list = $('cups-list'), det = $('cups-detail'); list.replaceChildren(); det.replaceChildren();
  const cups = loadCups().sort((a, b) => b.created - a.created);
  if (!cups.some((c) => c.id === app.cupId)) app.cupId = cups[0]?.id ?? '';
  if (!cups.length) list.innerHTML = '<div style="font-size:.45rem;color:#99a;padding:.4rem">SIN COPAS. PULSA NUEVA COPA PARA CREAR UNA CON EL NIVEL ELEGIDO (RUTA Y RIVALES).</div>';
  for (const c of cups) {
    const b = document.createElement('button'); b.className = 'cuprow' + (c.id === app.cupId ? ' sel' : '');
    const t = cupTable(c), me = t.findIndex((x) => x.id === 'YO');
    b.innerHTML = `<span>${cupLabel(c)}</span><em>${c.results.length ? `${me + 1}º · ${c.pts.YO ?? 0} PTS` : 'SIN EMPEZAR'}</em>`;
    b.onclick = () => { app.cupId = c.id; saveApp(); renderCups(); renderRoutine(); renderInfo(); }; list.appendChild(b);
  }
  const c = getCup(app.cupId); if (!c) return;
  const next = cupDone(c) ? 'COPA TERMINADA' : `SIGUIENTE: ${CUP_WORLDS[c.results.length]} (${c.results.length + 1}/4)`;
  det.innerHTML = `<div class="cth"><span>${next}</span>${CUP_WORLDS.map((w) => `<span>${w.slice(0, 3)}</span>`).join('')}<span>PTS</span></div>` +
    (cupTable(c).map((x) => `<div class="ctr${x.id === 'YO' ? ' me' : ''}"><span>${x.name}</span>${[0, 1, 2, 3].map((i) => `<span>${x.pos[i] ? x.pos[i] + 'º' : '-'}</span>`).join('')}<span>${x.pts}</span></div>`).join('') || '<div class="cth"><span>AUN NO HAY RESULTADOS</span></div>');
}
const nc = { km: 30, pct: 100 };
/** Modal de nueva copa: la distancia elegida vale para las 4 etapas (una por mundo). */
function renderCupNew() {
  const box = $('cupnew-body'); box.replaceChildren();
  const mk = (t: string, f: () => void, on = false) => { const b = document.createElement('button'); b.className = 'chip' + (on ? ' sel' : ''); b.textContent = t; b.onclick = () => { f(); renderCupNew(); }; return b; };
  const d = document.createElement('div'); d.className = 'orow'; d.innerHTML = '<i>DISTANCIA DE CADA ETAPA<small>la misma en los 4 mundos</small></i>';
  for (const km of [20, 30, 40, 50]) d.appendChild(mk(`${km} KM`, () => { nc.km = km; }, nc.km === km)); box.appendChild(d);
  const rv = document.createElement('div'); rv.className = 'orow'; rv.innerHTML = '<i>NIVEL DE RIVALES<small>% de tu FTP (media del pelotón)</small></i>';
  const pct = document.createElement('b'); pct.textContent = `${nc.pct}%`;
  rv.append(mk('1', () => { nc.pct = 90; }, nc.pct === 90), mk('2', () => { nc.pct = 100; }, nc.pct === 100), mk('3', () => { nc.pct = 110; }, nc.pct === 110), mk('-', () => { nc.pct = Math.max(70, nc.pct - 5); }), pct, mk('+', () => { nc.pct = Math.min(130, nc.pct + 5); }));
  box.appendChild(rv);
  const sep = document.createElement('div'); sep.className = 'osep'; box.appendChild(sep);
  CUP_WORLDS.forEach((name, i) => { const e = catalog.find((r) => r.file === cupRoute(i, nc.km)); const s = document.createElement('div'); s.className = 'stage'; s.innerHTML = `<i>${i + 1}</i><span>${name}</span><em>${e?.short ?? ''}</em>`; box.appendChild(s); });
  const hint = document.createElement('div'); hint.className = 'cuphint'; hint.textContent = 'CORRES UNA CARRERA EN CADA MUNDO, CUANDO QUIERAS. SEGUN TU PUESTO SUMAS PUNTOS.'; box.appendChild(hint);
}
function openCups() { renderCups(); $('cups').hidden = false; }
function openOpts() { renderOpts(); $('opts').hidden = false; }
function renderInfo() {
  drawProfile();
  const ftp = H.profile.ftp; let work = 'RODADA LIBRE: PEDALEA A TU RITMO';
  if (app.mode === 'workout') {
    const w = activeWorkout();
    work = app.wfile && customWorkout() ? `${w.name.toUpperCase()}\nFICHERO · ${w.steps.length} PASOS · ${fmtTime(w.totalS)}` : `${w.name.toUpperCase()} · ${Math.round(pctAt(app.zone, app.pos) * ftp)} W`;
  } else if (app.mode === 'cup') {
    const c = getCup(app.cupId);
    work = c ? (cupDone(c) ? `COPA ${c.km} KM COMPLETADA` : `COPA ${c.km} KM · CARRERA ${c.results.length + 1}/4: ${CUP_WORLDS[c.results.length]}\nRIVALES ~${c.rivalPct}% DE TU FTP`) : 'COPA: 4 CARRERAS, UNA POR MUNDO\nCREA UNA O ELIGE UNA EMPEZADA';
  } else if (app.mode === 'online') {
    work = 'ONLINE: CARRERA EN VIVO CONTRA TUS AMIGOS\nCON OBJETOS, VIENTO Y LLUVIA IGUALES PARA TODOS';
  } else if (isRace()) work = `CARRERA\nRIVALES ~${app.opts.rivalPct}% DE TU FTP (~${Math.round(ftp * app.opts.rivalPct / 100)} W)`;
  $('sel-info').textContent = `${routeInfo.toUpperCase()}\n${work}`;
  ($('sel-info') as HTMLElement).style.whiteSpace = 'pre-line';
}

// =================== ARRANQUE ===================
export async function initMenu(hooks: MenuHooks) {
  H = hooks; items = buildItems(); $('t-music').onclick = cycleMusic; drawTitleBg();
  if (!catalog.some((r) => r.file === app.routeId) && catalog.length) app.routeId = catalog[0].file; // sin bucle de prueba ni GPX propio
  app.world = worldOfRoute(app.routeId);
  $('cups-close').onclick = () => { $('cups').hidden = true; saveApp(); renderRoutine(); renderInfo(); };
  $('cups-new').onclick = () => { nc.km = nc.km || 30; nc.pct = app.opts.rivalPct; renderCupNew(); $('cupnew').hidden = false; };
  $('cupnew-cancel').onclick = () => { $('cupnew').hidden = true; };
  $('cupnew-ok').onclick = () => { const c = newCup(nc.km, nc.pct, pickBotIds(H.profile.rider)); app.cupId = c.id; saveApp(); $('cupnew').hidden = true; renderCups(); renderRoutine(); renderInfo(); };
  $('cups-del').onclick = () => { if (app.cupId && confirm('¿Borrar esta copa y sus resultados?')) { deleteCup(app.cupId); app.cupId = ''; saveApp(); renderCups(); } };
  $('opts-close').onclick = () => { $('opts').hidden = true; renderInfo(); };
  $('b-back').onclick = () => showScreen('title'); $('b-go').onclick = () => { if (app.mode === 'online') { if (net.m) { renderLobby(); $('lobby').hidden = false; } else setOnMsg('CREA UNA SALA O ENTRA CON UN CODIGO'); return; } const c = getCup(app.cupId); if (app.mode === 'cup' && (!c || cupDone(c))) openCups(); else H.start(); };
  $('lb-start').onclick = () => net.m?.start(); $('lb-leave').onclick = leaveRoom;
  $('z-back').onclick = () => showScreen('title'); $('rk-back').onclick = () => showScreen('title');
  for (const [id, key] of [['in-mass', 'massKg'], ['in-ftp', 'ftp'], ['z-mass', 'massKg'], ['z-ftp', 'ftp']] as const) $(id).addEventListener('change', (e) => { const v = parseFloat((e.target as HTMLInputElement).value); if (v > 0) { H.profile[key] = v; H.saveProfile(); renderInfo(); } });
  $('file-gpx').addEventListener('change', async (ev) => {
    const f = (ev.target as HTMLInputElement).files?.[0]; if (!f) return;
    try { setCustomGpx(await f.text(), f.name); saveApp(); routeInfo = await applyRoute(); } catch (e) { routeInfo = 'GPX: ' + (e as Error).message; }
    (ev.target as HTMLInputElement).value = ''; renderLevels(); renderInfo();
  });
  $('file-wo').addEventListener('change', async (ev) => {
    const f = (ev.target as HTMLInputElement).files?.[0]; if (!f) return;
    try { const w = parseWorkoutFile(await f.text(), f.name, H.profile.ftp); setCustomWorkout(w); app.wfile = true; saveApp(); routeInfo = `ENTRENO: ${w.name.toUpperCase()} · ${w.steps.length} PASOS`; }
    catch (e) { routeInfo = 'ENTRENO: ' + (e as Error).message.toUpperCase(); }
    (ev.target as HTMLInputElement).value = ''; renderRoutine(); renderInfo();
  });
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (!$('lobby').hidden) { if (e.key === 'Escape') { leaveRoom(); e.preventDefault(); } return; }
    if (!$('cupnew').hidden) { if (e.key === 'Escape') { $('cupnew').hidden = true; e.preventDefault(); } return; }
    if (!$('cups').hidden) { if (e.key === 'Escape' || e.key === 'Enter') { $('cups-close').click(); e.preventDefault(); } return; }
    if (!$('opts').hidden) { if (e.key === 'Escape' || e.key === 'Enter') { $('opts').hidden = true; renderInfo(); e.preventDefault(); } return; }
    if (screen === 'title' && document.body.className === 'title') {
      if (e.key === 'm' || e.key === 'M') { cycleMusic(); return; }
      const vis = items.filter((i) => !i.hidden?.());
      if (e.key === 'ArrowDown') tIndex = (tIndex + 1) % vis.length; else if (e.key === 'ArrowUp') tIndex = (tIndex + vis.length - 1) % vis.length;
      else if (e.key === 'Enter' || e.key === ' ') { vis[tIndex]?.run(); e.preventDefault(); return; } else return;
      renderTitle(); e.preventDefault();
    } else if (document.body.className === 'select') {
      const i = RIDERS.findIndex((r) => r.id === H.profile.rider);
      const mv: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 };
      if (e.key in mv) { chooseRider(RIDERS[Math.max(0, Math.min(RIDERS.length - 1, i + mv[e.key]))].id); e.preventDefault(); }
      else if (e.key === 'Enter') { H.start(); e.preventDefault(); } else if (e.key === 'Escape') showScreen('title');
    } else if ((document.body.className === 'zone' || document.body.className === 'rank') && e.key === 'Escape') showScreen('title');
  });
  routeInfo = await applyRoute();
  startTitleAnim();
  showScreen('title');
  $('tmsg').textContent = noTrainerMsg();
}
