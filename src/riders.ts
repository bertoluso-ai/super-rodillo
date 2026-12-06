// Plantilla de corredores. Los colores de equipo son aproximados (sin logos ni marcas).
export type Pattern = 'solid' | 'band' | 'hoops' | 'mondrian' | 'split';
export type HairStyle = 'short' | 'long' | 'bald' | 'slick' | 'curly';
export interface RiderDef {
  id: string; name: string; country: string; team: string;
  jersey: number; accent: number; accent2?: number; pattern: Pattern; shorts: number;
  skin: number; hair: number; hairStyle: HairStyle;
  head: 'cap' | 'helmet'; headColor: number; glasses?: boolean; sideburns?: boolean; frame: number;
}

const FAIR = 0xf2c9a0, TAN = 0xd9a77a, OLIVE = 0xc89466;
export const RIDERS: RiderDef[] = [
  { id: 'merckx', name: 'MERCKX', country: 'BEL', team: 'Molteni', jersey: 0xf47b20, accent: 0x1c1c1c, pattern: 'band', shorts: 0x1c1c1c, skin: FAIR, hair: 0x3a2412, hairStyle: 'short', sideburns: true, head: 'cap', headColor: 0xf2f2f2, frame: 0xf47b20 },
  { id: 'anquetil', name: 'ANQUETIL', country: 'FRA', team: 'Saint-Raphaël', jersey: 0x3d7fd8, accent: 0xf2f2f2, accent2: 0xd8262b, pattern: 'band', shorts: 0x1d2a5a, skin: FAIR, hair: 0xd8b560, hairStyle: 'slick', head: 'cap', headColor: 0xf2f2f2, frame: 0xd8262b },
  { id: 'indurain', name: 'INDURAIN', country: 'ESP', team: 'Banesto', jersey: 0xf7d117, accent: 0x1f3fa0, pattern: 'band', shorts: 0x1f3fa0, skin: TAN, hair: 0x15110d, hairStyle: 'short', head: 'helmet', headColor: 0xf2f2f2, frame: 0x1f3fa0 },
  { id: 'hinault', name: 'HINAULT', country: 'FRA', team: 'La Vie Claire', jersey: 0xf2f2f2, accent: 0x1f4fb0, accent2: 0xd8262b, pattern: 'mondrian', shorts: 0x1c1c1c, skin: FAIR, hair: 0x2a1a10, hairStyle: 'short', head: 'cap', headColor: 0xf2f2f2, frame: 0xf2f2f2 },
  { id: 'pogacar', name: 'POGACAR', country: 'SLO', team: 'UAE Emirates', jersey: 0xf2f2f2, accent: 0xd22030, accent2: 0x1c1c1c, pattern: 'band', shorts: 0x1c1c1c, skin: FAIR, hair: 0x5a3a20, hairStyle: 'short', head: 'helmet', headColor: 0xd22030, glasses: true, frame: 0x1c1c1c },
  { id: 'coppi', name: 'COPPI', country: 'ITA', team: 'Bianchi', jersey: 0x7fd6e0, accent: 0xffffff, pattern: 'solid', shorts: 0x1c1c1c, skin: OLIVE, hair: 0x15110d, hairStyle: 'slick', head: 'cap', headColor: 0xffffff, frame: 0x7fd6e0 },
  { id: 'vdp', name: 'VAN DER POEL', country: 'NED', team: 'Alpecin', jersey: 0x2f6fd0, accent: 0xd22030, accent2: 0xf2f2f2, pattern: 'hoops', shorts: 0x1c1c1c, skin: FAIR, hair: 0xa8803c, hairStyle: 'short', head: 'helmet', headColor: 0xf2f2f2, glasses: true, frame: 0x2f6fd0 },
  { id: 'vanaert', name: 'VAN AERT', country: 'BEL', team: 'Visma', jersey: 0xf2d21b, accent: 0x1c1c1c, pattern: 'split', shorts: 0x1c1c1c, skin: FAIR, hair: 0x4a3018, hairStyle: 'short', head: 'helmet', headColor: 0xf2d21b, glasses: true, frame: 0x1c1c1c },
  { id: 'boonen', name: 'BOONEN', country: 'BEL', team: 'Quick-Step', jersey: 0x2a5db8, accent: 0xf2f2f2, pattern: 'band', shorts: 0x1d2a5a, skin: FAIR, hair: 0x2a1a10, hairStyle: 'short', head: 'helmet', headColor: 0xf2f2f2, frame: 0x2a5db8 },
  { id: 'cancellara', name: 'CANCELLARA', country: 'SUI', team: 'Trek', jersey: 0xd8242b, accent: 0x1c1c1c, accent2: 0xf2f2f2, pattern: 'split', shorts: 0x1c1c1c, skin: FAIR, hair: 0x2a1a10, hairStyle: 'short', head: 'helmet', headColor: 0xd8242b, frame: 0x1c1c1c },
  { id: 'valverde', name: 'VALVERDE', country: 'ESP', team: 'Movistar', jersey: 0x1b3a8a, accent: 0x3fb6e8, pattern: 'hoops', shorts: 0x1b3a8a, skin: TAN, hair: 0x15110d, hairStyle: 'short', head: 'helmet', headColor: 0x1b3a8a, frame: 0x3fb6e8 },
  { id: 'vingegaard', name: 'VINGEGAARD', country: 'DEN', team: 'Visma', jersey: 0xf2d21b, accent: 0x1c1c1c, pattern: 'band', shorts: 0x1c1c1c, skin: FAIR, hair: 0xc8a060, hairStyle: 'short', head: 'helmet', headColor: 0x1c1c1c, glasses: true, frame: 0xf2d21b },
];
export const getRider = (id: string): RiderDef => RIDERS.find((r) => r.id === id) ?? RIDERS[0];
