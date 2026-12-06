// Biomas del mundo. Cada ruta elige uno; ademas el paisaje cambia con la altitud absoluta
// (limite del arbolado, roca y nieve).
import type { Course } from './course';

export type TreeKind = 'broadleaf' | 'conifer' | 'cypress' | 'pine' | 'poplar';
export interface Theme {
  id: string; name: string;
  sky: number; fogNear: number; fogFar: number; hemiSky: number; hemiGround: number; sun: number;
  road: number; ground: number; rock: number; snow: number;
  rockLine: number; snowLine: number; // altitud (m) donde el suelo pasa a roca y a nieve
  trees: { kind: TreeKind; colors: number[]; trunk: number; density: number; treeLine: number; size: number };
  rocks: number; // densidad base de rocas junto a la carretera (0..1)
  mountains: { color: number; cap: number | null; scale: number } | null;
}

const base: Theme = {
  id: 'default', name: 'Campiña de bloques',
  sky: 0x8ec5ff, fogNear: 150, fogFar: 900, hemiSky: 0xffffff, hemiGround: 0x446644, sun: 0xffffff,
  road: 0x3a3a40, ground: 0x4f8f3f, rock: 0x8d8f96, snow: 0xf2f6fb, rockLine: Infinity, snowLine: Infinity,
  trees: { kind: 'broadleaf', colors: [0x2d6a2d, 0x3a7d34, 0x25592a, 0x4b8a2f], trunk: 0x6b4a2b, density: 1, treeLine: Infinity, size: 1 },
  rocks: 0, mountains: { color: 0x5aa84a, cap: null, scale: 0.35 },
};
const mk = (o: Partial<Theme> & { id: string; name: string }, trees?: Partial<Theme['trees']>): Theme => ({ ...base, ...o, trees: { ...base.trees, ...trees } });

export const THEMES: Record<string, Theme> = {
  default: base,
  alpine: mk({ id: 'alpine', name: 'Alpes', sky: 0x78b4f2, fogNear: 220, fogFar: 1100, ground: 0x5a9a48, road: 0x45464c, rock: 0x8a8d96, rockLine: 2000, snowLine: 2500, rocks: 0.3,
    mountains: { color: 0x7b8494, cap: 0xffffff, scale: 1.1 } }, { kind: 'conifer', colors: [0x1f5a35, 0x246b3d, 0x1a4f2e], trunk: 0x5a3d26, density: 0.85, treeLine: 2100 }),
  tuscany: mk({ id: 'tuscany', name: 'Toscana (strade bianche)', sky: 0x9fd0ff, hemiSky: 0xfff4d6, sun: 0xfff0c8, ground: 0xc4ad55, road: 0xd8d0b8, rock: 0xb5a88a, rocks: 0.08,
    mountains: { color: 0x9aa35e, cap: null, scale: 0.4 } }, { kind: 'cypress', colors: [0x2a5a2f, 0x234d28], trunk: 0x4a3a26, density: 0.45 }),
  mediterranean: mk({ id: 'mediterranean', name: 'Sierra mediterránea', sky: 0x86c8ff, hemiSky: 0xfff2cc, sun: 0xfff0c0, ground: 0xb09a5a, road: 0x4a4846, rock: 0x9a8a70, rocks: 0.45,
    mountains: { color: 0x9c8466, cap: null, scale: 0.6 } }, { kind: 'pine', colors: [0x4a7a3a, 0x3f6a33], trunk: 0x6b4a2b, density: 0.4 }),
  autumn: mk({ id: 'autumn', name: 'Otoño en los lagos', sky: 0xa9bfd6, fogNear: 120, fogFar: 750, hemiSky: 0xfff0dd, ground: 0x7a8f3f, road: 0x3d3d44, rocks: 0.1,
    mountains: { color: 0x6d7f9a, cap: 0xe8eef5, scale: 0.8 } }, { colors: [0xd9772b, 0xc9452a, 0xe3a52e, 0x8a9a2e], density: 0.9 }),
  flanders: mk({ id: 'flanders', name: 'Flandes', sky: 0xb8c8d8, fogNear: 100, fogFar: 650, hemiSky: 0xe8eef5, ground: 0x6fae4a, road: 0x5c5750 }, { kind: 'poplar', colors: [0x5a9a3a, 0x6aab45], density: 0.6 }),
};

/** Bioma de un recorrido: el indicado por la ruta o, si no lo trae, uno deducido de su altitud. */
export function themeFor(c: Course): Theme {
  if (c.theme && THEMES[c.theme]) return THEMES[c.theme];
  if (c.track) {
    let hi = -Infinity; for (let d = 0; d < c.length; d += 200) hi = Math.max(hi, c.elevation(d));
    if ((c.baseElevation ?? 0) + hi > 1500) return THEMES.alpine;
  }
  return THEMES.default;
}
