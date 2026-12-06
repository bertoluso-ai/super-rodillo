import './style.css';
import { World } from './world';
import { defaultRider, stepSpeed } from './physics';
import { elevation, gradeAt } from './course';
import { FtmsTrainer, KeyboardTrainer, type Trainer } from './trainer';

const $ = (id: string) => document.getElementById(id)!;
const world = new World($('c') as HTMLCanvasElement);
const profile = ($('profile') as HTMLCanvasElement).getContext('2d')!;

let trainer: Trainer = new KeyboardTrainer();
let power = 0, cadence = 0, speed = 0, distance = 0, elapsed = 0, crank = 0, smoothGrade = 0;
function bind(t: Trainer) { trainer = t; t.onData = (d) => { power = d.powerW; cadence = d.cadenceRpm; }; }
bind(trainer);

$('btn-ble').addEventListener('click', async () => {
  if (!navigator.bluetooth) { $('status').textContent = 'Este navegador no soporta Web Bluetooth (usa Chrome o Edge)'; return; }
  try {
    const t = await FtmsTrainer.connect();
    trainer.disconnect(); bind(t);
    $('status').textContent = `Conectado: ${t.name}`;
  } catch (e) { $('status').textContent = 'No se pudo conectar: ' + (e as Error).message; }
});

function drawProfile() {
  const w = 600, h = 80, span = 4000, ctx = profile;
  ctx.clearRect(0, 0, w, h);
  const pts: number[] = []; let lo = Infinity, hi = -Infinity;
  for (let i = 0; i <= 100; i++) { const e = elevation(distance + (i / 100) * span - 400); pts.push(e); lo = Math.min(lo, e); hi = Math.max(hi, e); }
  ctx.beginPath(); ctx.moveTo(0, h);
  pts.forEach((e, i) => ctx.lineTo((i / 100) * w, h - 6 - ((e - lo) / (hi - lo || 1)) * (h - 18)));
  ctx.lineTo(w, h); ctx.closePath(); ctx.fillStyle = 'rgba(255,106,26,.75)'; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillRect((400 / span) * w - 1, 0, 2, h);
}

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const grade = gradeAt(distance);
  smoothGrade += (grade - smoothGrade) * Math.min(1, dt * 2);
  speed = stepSpeed(speed, power, smoothGrade, defaultRider, dt);
  distance += speed * dt;
  if (speed > 0 || power > 0) elapsed += dt;
  crank += (cadence / 60) * Math.PI * 2 * dt;
  trainer.setGrade(smoothGrade);

  $('power').textContent = String(Math.round(power));
  $('speed').textContent = (speed * 3.6).toFixed(1);
  $('cad').textContent = String(Math.round(cadence));
  $('grade').textContent = (smoothGrade * 100).toFixed(1);
  $('dist').textContent = (distance / 1000).toFixed(2);
  $('time').textContent = `${Math.floor(elapsed / 60)}:${String(Math.floor(elapsed % 60)).padStart(2, '0')}`;
  drawProfile();
  world.update(distance, crank);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
