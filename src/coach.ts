// Entrenador de bolsillo: una carita que suelta un consejo, un ánimo o una broma cada 2-3 minutos durante un entreno.
import type { Workout } from './workouts';

export interface CoachCtx { workout: Workout; wTime: number; index: number; cadence: number; power: number; target: number; hr: number; ftp: number; }

type Kind = 'tip' | 'joke' | 'cheer';
const TIPS = [
  'Cadencia: entre 85 y 95 rpm cansa menos las piernas. Si ves menos de 70, estás empujando en vez de girar.',
  'Torque: pedalear a 60 rpm con mucha fuerza fatiga el músculo. Más cadencia y menos fuerza gastan el corazón, no las piernas.',
  'Relaja los hombros y las manos. Apretar el manillar no da vatios, solo te cansa.',
  'Respira hondo por la barriga. Los pulmones también se entrenan.',
  'Bebe un trago ya, aunque no tengas sed. Cuando te das cuenta, vas tarde.',
  'Pedalea redondo: empuja, arrastra, levanta y pasa el punto muerto. No solo pises hacia abajo.',
  'Mantén la espalda larga y el core firme. Una pelvis estable es potencia que no se pierde.',
  'En el rodillo sudas el doble: ventilador a tope y toalla a mano.',
  'Si el pulso sube a pesar de mantener los vatios, es la deriva cardiaca: normal con calor y tiempo.',
  'Los intervalos se ganan en la primera mitad de la serie. No arranques por encima del objetivo.',
  'Mira el cuadro de potencia, no el de pulso: los vatios responden al instante y el corazón tarda en contestar.',
  'Comer algo de hidratos si pasas de una hora marca la diferencia en las últimas series.',
];
const JOKES = [
  'Dicen que los cigarros pulmón sientan de maravilla tras una rutina con los pulmones abiertos... pero también te los puedes ahorrar.',
  'El rodillo no tiene cuestas abajo, pero tampoco tiene perros. Es una ventaja.',
  'Si sudas así, ya has pagado la cerveza de después. La turbia de siempre.',
  'Tu bici lleva 40 minutos sin avanzar un metro y tú, sin embargo, vas fenomenal.',
  'Recuerda: nadie se ha arrepentido jamás de un entreno acabado. De los saltados, todos.',
  'Pedalear sin moverse del sitio: el sueño de un funcionario.',
  'Un café después y es casi como haber ganado la etapa.',
  'Esos vatios no se van a mover solos. Bueno, tú tampoco, pero pedalear sí.',
];
const pick = <T,>(a: T[], seed: number) => a[Math.abs(Math.floor(seed)) % a.length];

export class Coach {
  private next = 90; private used = new Set<string>(); private flags = new Set<string>(); private n = 0;
  reset() { this.next = 90; this.used.clear(); this.flags.clear(); this.n = 0; }

  /** Devuelve un mensaje cuando toca, o null. Se llama cada fotograma. */
  update(c: CoachCtx): string | null {
    const w = c.workout, t = c.wTime, frac = t / w.totalS, step = w.steps[c.index], works = w.steps.filter((s) => s.kind === 'work');
    const evt = (k: string, cond: boolean, msg: string) => { if (cond && !this.flags.has(k)) { this.flags.add(k); this.next = t + 120; return msg; } return null; };
    const lastWork = works.length > 1 && step?.kind === 'work' && step === works[works.length - 1];
    const firstWork = step?.kind === 'work' && step === works[0];
    const hit = evt('first', firstWork && t - this.stepStart(w, c.index) > 8, '¡Primera serie! Arranca suave, que hay muchas por delante.')
      ?? evt('last', lastWork && t - this.stepStart(w, c.index) > 8, '¡Solo te queda la última! Todo lo que tienes, ahora sin guardar nada.')
      ?? evt('half', frac > 0.5, '¡Ya llevas media sesión! Lo difícil está hecho, a partir de aquí es constancia.')
      ?? evt('cool', step?.kind === 'cooldown' && t - this.stepStart(w, c.index) > 8, 'Enfriamiento: suelta las piernas, respira y bebe. Lo has bordado.');
    if (hit) return hit;
    if (t < this.next || step?.kind === 'work' && t - this.stepStart(w, c.index) < 15) return null; // no molestar justo al empezar un intervalo
    // contexto: si hay un motivo claro, el consejo habla de eso
    let msg: string | null = null;
    if (c.cadence > 5 && c.cadence < 70 && step?.kind !== 'rest') msg = 'Cadencia baja: sube a 85-90 rpm y alivia las piernas. Un piñón menos y listo.';
    else if (step?.kind === 'work' && c.target > 0 && c.power > c.target * 1.12) msg = 'Te pasas de vatios. Ajusta al objetivo: ahorrar ahora es ganar en la última serie.';
    else if (step?.kind === 'work' && c.target > 0 && c.power > 0 && c.power < c.target * 0.9) msg = '¡Vamos, que te caes del objetivo! Una pedalada más fuerte y entras.';
    else if (c.hr > 0 && c.hr > 185) msg = 'Pulso muy alto. Si no te encuentras bien, baja un poco: no hay premio por sufrir de más.';
    else {
      const kind: Kind = this.n % 3 === 1 ? 'joke' : this.n % 3 === 2 ? 'cheer' : 'tip';
      if (kind === 'joke') msg = this.fresh(JOKES, t); else if (kind === 'tip') msg = this.fresh(TIPS, t);
      else msg = `Vas por el ${Math.round(frac * 100)} %. Bien de ritmo, ${works.length > 1 ? 'una serie más y a por la siguiente' : 'sigue así'}.`;
    }
    this.n++; this.next = t + 120 + (Math.floor(t * 7) % 60); // cada 2-3 minutos
    return msg;
  }
  private fresh(list: string[], seed: number) {
    let m = pick(list, seed); for (let i = 0; i < list.length && this.used.has(m); i++) m = list[(list.indexOf(m) + 1) % list.length];
    this.used.add(m); if (this.used.size >= list.length) this.used.clear(); return m;
  }
  private stepStart(w: Workout, index: number) { let a = 0; for (let i = 0; i < index; i++) a += w.steps[i].durationS; return a; }
}

/** Carita de 16x16 en píxeles: gorra, gafas y bigote de ciclista. */
export function paintCoachFace(cv: HTMLCanvasElement) {
  const g = cv.getContext('2d')!; g.clearRect(0, 0, 16, 16);
  const r = (c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  r('#e03030', 3, 2, 10, 4); r('#e03030', 2, 5, 12, 1); r('#fff', 7, 3, 2, 2); // gorra con visera
  r('#f0c8a0', 3, 6, 10, 8); r('#101018', 3, 7, 10, 3); r('#8fd8ff', 4, 8, 3, 1); r('#8fd8ff', 9, 8, 3, 1); // piel y gafas
  r('#101018', 6, 11, 4, 1); r('#6b3a1a', 5, 11, 6, 1); r('#fff', 6, 12, 4, 1); r('#a8503c', 6, 13, 4, 1); // bigote y sonrisa
  r('#f0c8a0', 2, 8, 1, 3); r('#f0c8a0', 13, 8, 1, 3);
}
