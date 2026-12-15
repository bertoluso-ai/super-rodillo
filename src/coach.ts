// Entrenador de bolsillo: una carita que suelta un consejo, un ánimo o una broma cada 2-3 minutos durante un entreno.
import type { Workout } from './workouts';

export interface CoachCtx { workout: Workout; wTime: number; index: number; cadence: number; power: number; target: number; hr: number; ftp: number; }

const MSGS = [
  'Control antidopaje: hoy vas a dar positivo en sudor. Es legal y huele a victoria.',
  'Tu único dopaje hoy es el café de antes. Y dos tostadas, que no se diga.',
  'Si te ofrecen "vitaminas" en el parking, di que no. Si te las ofrece tu abuela, son lentejas: acepta.',
  'Dicen que el pasaporte biológico lo sabe todo. Tu báscula del baño también y no por eso le haces caso.',
  'Cero sustancias, cero milagros: vatios por cabezonería. Más lento, pero sin pasar por el juzgado.',
  'Con EPO sube cualquiera. Tú subes con paciencia, que no necesita receta ni nevera.',
  'Rodillas apuntando al frente, no a la nevera. Y alineadas con el pie: no están para bailar.',
  'Manos sueltas en el manillar. Si te duelen las muñecas, estás tocando el piano, no pedaleando.',
  'Sillín muy alto y las caderas bailan; muy bajo y las rodillas protestan. Busca el punto medio, como en la vida.',
  'Espalda larga, codos blandos, mirada al frente. Tu fisio te lo agradecerá. Tu cuñado, también.',
  'Aprieta el culete al pisar: los glúteos son el motor y el resto es decoración.',
  'Si te duele el cuello, levanta la mirada. En la carretera no hay azulejos que estudiar.',
  'Pies hacia dentro o hacia fuera: tus rodillas lo saben antes que tú. Revisa las calas y no te hagas el valiente.',
  'Respira por la barriga, no por los hombros. Los hombros no tienen pulmones, qué cosas.',
  'Cadencia 90: las piernas respiran. Cadencia 60 a lo bruto: las piernas piden abogado.',
  'Pedalear a 50 rpm a todo gas no es fuerza, es ganas de lesionarte con estilo.',
  'El torque es lo que empujas, la cadencia cuántas veces lo haces, y los vatios, el producto. Matemáticas con sudor.',
  'Pedalea en círculos, no a pisotones: no estás machacando uvas.',
  'La cadencia ideal depende de ti, de la marcha y del día. O sea, de nada que puedas fingir.',
  'Un piñón menos y tu rodilla te hará un homenaje. Un piñón de más y harás un papelón.',
  'Mientras pedaleas, alguien en Internet discute si el pan con tomate lleva ajo. Tú ya has ganado.',
  'Tu móvil dice que has dado cero pasos. Tu rodilla dice que has hecho doce kilómetros. Me fío de la rodilla.',
  'Cada kilómetro de rodillo ahorra gasolina y evita multas por exceso de velocidad. Ahorras, hombre.',
  'Tu reloj lleva rato diciéndote "buen trabajo". Es la única persona que te dice algo bonito hoy.',
  'Dicen que la inteligencia artificial te quitará el trabajo. Pedalear no, que eso no se delega.',
  'En Strava todos van a 40 de media. Tú vas a 28 de verdad. Eres un valiente.',
  'El precio de la luz sube y tus vatios, por fin, también. Con suerte te da para encender la bombilla del salón.',
  'Tu gemelo digital sudaría igual de mal. Menos mal que no puede permitirse un rodillo.',
  'Los cigarros Pulmón sientan de maravilla tras una rutina con los pulmones abiertos... pero también te los puedes ahorrar.',
  'Una cerveza fría al acabar: el isotónico oficial de la Turbia. Pero primero, el último intervalo.',
  'Después de esto, el bocata de lomo con queso es medicina. Está en todos los manuales, los que nadie ha leído.',
  'Hoy quemas la tortilla de ayer. Mañana, la de hoy. Es un ciclo y se llama vida.',
  'Un vino con amigos recupera el espíritu. Los glóbulos rojos son otra historia.',
  'El rodillo no tiene cuestas abajo, pero tampoco lluvia. Y la ducha está a seis pasos.',
  'Tu bici lleva un buen rato sin avanzar un metro y tú, sin embargo, vas fenomenal.',
  'Cada gota de sudor en el suelo es una excusa menos en el sofá.',
  'El ventilador es tu mejor aliado y el único que no te juzga. Dale las gracias.',
  'Estás a salvo de pinchazos, de coches y de la suegra. Aprovecha para ir a por todas.',
  'Nadie se ha arrepentido jamás de acabar un entreno. De saltarse uno, todos.',
  'Pedalear sin moverse del sitio: el sueño de todo funcionario. Con la diferencia de que tú sudas.',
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
      msg = this.fresh(MSGS, t * 31 + this.n * 7);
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
