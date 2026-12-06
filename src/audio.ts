// Sonido chiptune con WebAudio: dos melodias propias (menu y carrera) y efectos. Se activa con el primer toque/tecla.
let ctx: AudioContext | null = null, master: GainNode | null = null, muted = localStorage.getItem('rodillo.mute') === '1';
let song = Number(localStorage.getItem('rodillo.song') ?? '0'); // 0..4 = musiquilla del menu, -1 = sin musica
let track: 'menu' | 'race' | null = null, step = 0, timer = 0, nextT = 0;

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
// 16 pasos por compas; 0 = silencio. Melodias originales.
const SONGS = {
  menu: { bpm: 112, lead: [72,0,76,0,79,0,76,0, 74,0,77,0,81,0,77,0, 72,0,76,0,79,0,84,0, 83,0,79,0,76,0,74,0], bass: [48,0,48,0,55,0,55,0, 50,0,50,0,57,0,57,0, 48,0,48,0,55,0,55,0, 43,0,43,0,50,0,50,0] },
  race: { bpm: 150, lead: [69,69,0,72,0,76,0,72, 74,74,0,77,0,81,0,77, 76,76,0,72,0,69,0,72, 71,0,74,0,76,0,0,0], bass: [45,0,45,45,0,45,45,0, 50,0,50,50,0,50,50,0, 48,0,48,48,0,48,48,0, 43,0,43,43,0,52,0,43] },
};

type Song = { name: string; bpm: number; lead: number[]; bass: number[]; wave: OscillatorType; pulse?: boolean };
/** Cinco musiquillas originales para el menu. */
export const MENU_SONGS: Song[] = [
  { name: 'ARPEGIO', wave: 'square', ...SONGS.menu },
  { name: 'PRADERA', wave: 'square', bpm: 124,
    lead: [72,0,74,76,0,79,0,76, 74,0,72,74,0,76,0,0, 77,0,76,74,0,72,0,74, 76,0,74,72,0,67,0,0],
    bass: [48,0,48,0,55,0,48,0, 53,0,53,0,60,0,53,0, 41,0,41,0,48,0,41,0, 43,0,43,0,50,0,43,0] },
  { name: 'OTOÑO', wave: 'triangle', bpm: 92,
    lead: [69,0,0,72,0,76,0,0, 74,0,0,72,0,69,0,0, 65,0,0,69,0,72,0,0, 71,0,0,68,0,76,0,0],
    bass: [45,0,0,0,52,0,0,0, 43,0,0,0,50,0,0,0, 41,0,0,0,48,0,0,0, 40,0,0,0,47,0,0,0] },
  { name: 'SOL', wave: 'square', bpm: 134, pulse: true,
    lead: [79,0,79,83,0,86,0,83, 81,0,81,79,0,76,0,79, 79,0,79,83,0,86,0,88, 86,0,83,81,0,79,0,0],
    bass: [43,43,0,43,50,0,50,43, 48,48,0,48,55,0,55,48, 43,43,0,43,50,0,50,43, 38,38,0,38,45,0,45,38] },
  { name: 'ALPES', wave: 'sawtooth', bpm: 104,
    lead: [74,0,0,74,77,0,81,0, 79,0,0,77,76,0,74,0, 70,0,0,70,74,0,77,0, 76,0,74,73,74,0,0,0],
    bass: [38,0,38,0,45,0,38,0, 43,0,43,0,50,0,43,0, 34,0,34,0,41,0,34,0, 45,0,45,0,40,0,45,0] },
];
const cur = (): Song => track === 'menu' ? MENU_SONGS[Math.max(0, song)] : { name: 'CARRERA', wave: 'square', pulse: true, ...SONGS.race };
export const getSong = () => song;
/** Cambia la musiquilla del menu (-1 = sin musica) y la aplica al momento. */
export function setSong(i: number) {
  song = i; localStorage.setItem('rodillo.song', String(i));
  if (track) { const t = track; track = null; music(t); }
}
function ensure() {
  if (!ctx) { try { ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ctx.destination); } catch { return false; } }
  if (ctx.state === 'suspended') void ctx.resume();
  return true;
}
function tone(freq: number, t: number, dur: number, type: OscillatorType, vol: number) {
  if (!ctx || !master) return;
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function schedule() {
  if (!ctx || !track) return;
  const s = cur(), dt = 60 / s.bpm / 2; // corcheas
  while (nextT < ctx.currentTime + 0.25) {
    const i = step % s.lead.length;
    if (s.lead[i]) tone(midi(s.lead[i]), nextT, dt * 0.9, s.wave, s.wave === 'sawtooth' ? 0.05 : 0.09);
    if (s.bass[i]) tone(midi(s.bass[i]), nextT, dt * 0.95, 'triangle', 0.16);
    if (s.pulse && i % 2 === 0) tone(i % 4 === 0 ? 120 : 220, nextT, 0.04, 'square', 0.04); // pulso
    nextT += dt; step++;
  }
}
export function music(which: 'menu' | 'race' | null) {
  if (which === track) return;
  track = which; step = 0; clearInterval(timer);
  if (!which || song < 0 || !ensure() || !ctx) return;
  nextT = ctx.currentTime + 0.05; timer = window.setInterval(schedule, 80);
}
export type Sfx = 'beep' | 'go' | 'pickup' | 'turbo' | 'attack' | 'sprint' | 'finish' | 'click';
export function sfx(n: Sfx) {
  if (!ensure() || !ctx) return; const t = ctx.currentTime;
  switch (n) {
    case 'beep': tone(440, t, 0.18, 'square', 0.15); break;
    case 'go': tone(880, t, 0.5, 'square', 0.18); break;
    case 'click': tone(660, t, 0.05, 'square', 0.08); break;
    case 'pickup': [523, 659, 784].forEach((f, i) => tone(f, t + i * 0.07, 0.12, 'square', 0.12)); break;
    case 'turbo': [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.05, 0.14, 'sawtooth', 0.1)); break;
    case 'attack': tone(300, t, 0.1, 'sawtooth', 0.12); tone(240, t + 0.12, 0.2, 'sawtooth', 0.12); break;
    case 'sprint': [659, 784, 988].forEach((f, i) => tone(f, t + i * 0.09, 0.1, 'square', 0.1)); break;
    case 'finish': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, t + i * 0.12, 0.2, 'square', 0.13)); break;
  }
}
export const isMuted = () => muted;
export function toggleMute(): boolean {
  muted = !muted; localStorage.setItem('rodillo.mute', muted ? '1' : '0');
  if (master) master.gain.value = muted ? 0 : 0.5; return muted;
}
/** El navegador solo deja sonar tras un gesto del usuario. */
export function unlockAudio() { const f = () => { ensure(); if (track) { const t = track; track = null; music(t); } }; window.addEventListener('pointerdown', f, { once: true }); window.addEventListener('keydown', f, { once: true }); }
