import { Atom, Bond } from './types';

export type ElementCategory =
  | 'nonmetal'
  | 'noble'
  | 'alkali'
  | 'alkaline'
  | 'metalloid'
  | 'halogen'
  | 'post-transition'
  | 'transition'
  | 'lanthanide'
  | 'actinide';

export interface ElementInfo {
  symbol: string;
  name: string;
  atomicNumber: number;
  atomicWeight: number;
  exactMass: number;
  /** Valid neutral valences in ascending order */
  valences: number[];
  cpkColor: string;
  /** Whether implicit hydrogens are automatically added in skeletal drawings */
  organicSubset: boolean;
  /** Visual grid row in standard 18-column Periodic Table (1-7 main, 8 lanthanides, 9 actinides) */
  tableRow: number;
  /** Visual grid column in standard 18-column Periodic Table (1-18) */
  tableCol: number;
  category: ElementCategory;
}

type RawElementTuple = [
  z: number,
  symbol: string,
  name: string,
  weight: number,
  exact: number,
  valences: number[],
  color: string,
  organic: boolean,
  row: number,
  col: number,
  category: ElementCategory,
];

const RAW_PERIODIC_ELEMENTS: RawElementTuple[] = [
  // Period 1
  [1,   'H',  'Hydrogen',      1.00794,  1.007825,   [1],             '#475569', false, 1, 1,  'nonmetal'],
  [2,   'He', 'Helium',        4.002602, 4.002603,   [0],             '#0284c7', false, 1, 18, 'noble'],
  // Period 2
  [3,   'Li', 'Lithium',       6.941,    7.016004,   [1],             '#7c3aed', false, 2, 1,  'alkali'],
  [4,   'Be', 'Beryllium',     9.012182, 9.012182,   [2],             '#059669', false, 2, 2,  'alkaline'],
  [5,   'B',  'Boron',         10.811,   11.009305,  [3],             '#d97706', true,  2, 13, 'metalloid'],
  [6,   'C',  'Carbon',        12.0107,  12.000000,  [4],             '#0f172a', true,  2, 14, 'nonmetal'],
  [7,   'N',  'Nitrogen',      14.0067,  14.003074,  [3],             '#2563eb', true,  2, 15, 'nonmetal'],
  [8,   'O',  'Oxygen',        15.9994,  15.994915,  [2],             '#dc2626', true,  2, 16, 'nonmetal'],
  [9,   'F',  'Fluorine',      18.9984,  18.998403,  [1],             '#16a34a', true,  2, 17, 'halogen'],
  [10,  'Ne', 'Neon',          20.1797,  19.992440,  [0],             '#0284c7', false, 2, 18, 'noble'],
  // Period 3
  [11,  'Na', 'Sodium',        22.98977, 22.989769,  [1],             '#7c3aed', false, 3, 1,  'alkali'],
  [12,  'Mg', 'Magnesium',     24.305,   23.985042,  [2],             '#059669', false, 3, 2,  'alkaline'],
  [13,  'Al', 'Aluminum',      26.98154, 26.981539,  [3],             '#64748b', false, 3, 13, 'post-transition'],
  [14,  'Si', 'Silicon',       28.0855,  27.976927,  [4],             '#b45309', true,  3, 14, 'metalloid'],
  [15,  'P',  'Phosphorus',    30.97376, 30.973762,  [3, 5],          '#ea580c', true,  3, 15, 'nonmetal'],
  [16,  'S',  'Sulfur',        32.065,   31.972071,  [2, 4, 6],       '#ca8a04', true,  3, 16, 'nonmetal'],
  [17,  'Cl', 'Chlorine',      35.453,   34.968853,  [1],             '#15803d', true,  3, 17, 'halogen'],
  [18,  'Ar', 'Argon',         39.948,   39.962383,  [0],             '#0284c7', false, 3, 18, 'noble'],
  // Period 4
  [19,  'K',  'Potassium',     39.0983,  38.963707,  [1],             '#7c3aed', false, 4, 1,  'alkali'],
  [20,  'Ca', 'Calcium',       40.078,   39.962591,  [2],             '#059669', false, 4, 2,  'alkaline'],
  [21,  'Sc', 'Scandium',      44.95591, 44.955912,  [3],             '#475569', false, 4, 3,  'transition'],
  [22,  'Ti', 'Titanium',      47.867,   47.947946,  [2, 3, 4],       '#475569', false, 4, 4,  'transition'],
  [23,  'V',  'Vanadium',      50.9415,  50.943960,  [2, 3, 4, 5],    '#475569', false, 4, 5,  'transition'],
  [24,  'Cr', 'Chromium',      51.9961,  51.940507,  [2, 3, 6],       '#2563eb', false, 4, 6,  'transition'],
  [25,  'Mn', 'Manganese',     54.93805, 54.938045,  [2, 4, 7],       '#7c3aed', false, 4, 7,  'transition'],
  [26,  'Fe', 'Iron',          55.845,   55.934937,  [2, 3, 6],       '#c2410c', false, 4, 8,  'transition'],
  [27,  'Co', 'Cobalt',        58.93319, 58.933195,  [2, 3],          '#1d4ed8', false, 4, 9,  'transition'],
  [28,  'Ni', 'Nickel',        58.6934,  57.935343,  [2, 3, 4],       '#16a34a', false, 4, 10, 'transition'],
  [29,  'Cu', 'Copper',        63.546,   62.929597,  [1, 2],          '#b45309', false, 4, 11, 'transition'],
  [30,  'Zn', 'Zinc',          65.38,    63.929142,  [2],             '#4f46e5', false, 4, 12, 'transition'],
  [31,  'Ga', 'Gallium',       69.723,   68.925574,  [3],             '#64748b', false, 4, 13, 'post-transition'],
  [32,  'Ge', 'Germanium',     72.63,    73.921178,  [2, 4],          '#0f766e', false, 4, 14, 'metalloid'],
  [33,  'As', 'Arsenic',       74.9216,  74.921596,  [3, 5],          '#9333ea', true,  4, 15, 'metalloid'],
  [34,  'Se', 'Selenium',      78.971,   79.916521,  [2, 4, 6],       '#d97706', true,  4, 16, 'nonmetal'],
  [35,  'Br', 'Bromine',       79.904,   78.918337,  [1],             '#991b1b', true,  4, 17, 'halogen'],
  [36,  'Kr', 'Krypton',       83.798,   83.911507,  [0, 2],          '#0284c7', false, 4, 18, 'noble'],
  // Period 5
  [37,  'Rb', 'Rubidium',      85.4678,  84.911790,  [1],             '#7c3aed', false, 5, 1,  'alkali'],
  [38,  'Sr', 'Strontium',     87.62,    87.905612,  [2],             '#059669', false, 5, 2,  'alkaline'],
  [39,  'Y',  'Yttrium',       88.90585, 88.905848,  [3],             '#0891b2', false, 5, 3,  'transition'],
  [40,  'Zr', 'Zirconium',     91.224,   89.904704,  [4],             '#0891b2', false, 5, 4,  'transition'],
  [41,  'Nb', 'Niobium',       92.90638, 92.906378,  [3, 5],          '#0891b2', false, 5, 5,  'transition'],
  [42,  'Mo', 'Molybdenum',    95.95,    97.905408,  [2, 4, 6],       '#0f766e', false, 5, 6,  'transition'],
  [43,  'Tc', 'Technetium',    98.0,     97.907216,  [4, 7],          '#0f766e', false, 5, 7,  'transition'],
  [44,  'Ru', 'Ruthenium',     101.07,   101.904349, [2, 3, 4, 6, 8], '#0e7490', false, 5, 8,  'transition'],
  [45,  'Rh', 'Rhodium',       102.9055, 102.905504, [1, 3, 4],       '#0e7490', false, 5, 9,  'transition'],
  [46,  'Pd', 'Palladium',     106.42,   105.903486, [0, 2, 4],       '#0369a1', false, 5, 10, 'transition'],
  [47,  'Ag', 'Silver',        107.8682, 106.905097, [1],             '#64748b', false, 5, 11, 'transition'],
  [48,  'Cd', 'Cadmium',       112.414,  113.903358, [2],             '#b45309', false, 5, 12, 'transition'],
  [49,  'In', 'Indium',        114.818,  114.903878, [3],             '#64748b', false, 5, 13, 'post-transition'],
  [50,  'Sn', 'Tin',           118.71,   119.902195, [2, 4],          '#475569', false, 5, 14, 'post-transition'],
  [51,  'Sb', 'Antimony',      121.76,   120.903816, [3, 5],          '#7e22ce', false, 5, 15, 'metalloid'],
  [52,  'Te', 'Tellurium',     127.6,    129.906224, [2, 4, 6],       '#b45309', false, 5, 16, 'metalloid'],
  [53,  'I',  'Iodine',        126.9045, 126.904473, [1],             '#6b21a8', true,  5, 17, 'halogen'],
  [54,  'Xe', 'Xenon',         131.293,  131.904154, [0, 2, 4, 6],    '#0284c7', false, 5, 18, 'noble'],
  // Period 6 (Main)
  [55,  'Cs', 'Cesium',        132.9055, 132.905452, [1],             '#7c3aed', false, 6, 1,  'alkali'],
  [56,  'Ba', 'Barium',        137.327,  137.905247, [2],             '#059669', false, 6, 2,  'alkaline'],
  // Lanthanides (Row 8, Cols 3-17)
  [57,  'La', 'Lanthanum',     138.9055, 138.906353, [3],             '#0d9488', false, 8, 3,  'lanthanide'],
  [58,  'Ce', 'Cerium',        140.116,  139.905439, [3, 4],          '#0d9488', false, 8, 4,  'lanthanide'],
  [59,  'Pr', 'Praseodymium',  140.9077, 140.907653, [3],             '#0d9488', false, 8, 5,  'lanthanide'],
  [60,  'Nd', 'Neodymium',     144.242,  141.907723, [3],             '#0d9488', false, 8, 6,  'lanthanide'],
  [61,  'Pm', 'Promethium',    145.0,    144.912749, [3],             '#0d9488', false, 8, 7,  'lanthanide'],
  [62,  'Sm', 'Samarium',      150.36,   151.919732, [2, 3],          '#0d9488', false, 8, 8,  'lanthanide'],
  [63,  'Eu', 'Europium',      151.964,  152.921230, [2, 3],          '#0d9488', false, 8, 9,  'lanthanide'],
  [64,  'Gd', 'Gadolinium',    157.25,   157.924104, [3],             '#0d9488', false, 8, 10, 'lanthanide'],
  [65,  'Tb', 'Terbium',       158.9254, 158.925347, [3],             '#0d9488', false, 8, 11, 'lanthanide'],
  [66,  'Dy', 'Dysprosium',    162.5,    163.929175, [3],             '#0d9488', false, 8, 12, 'lanthanide'],
  [67,  'Ho', 'Holmium',       164.9303, 164.930322, [3],             '#0d9488', false, 8, 13, 'lanthanide'],
  [68,  'Er', 'Erbium',        167.259,  165.930293, [3],             '#0d9488', false, 8, 14, 'lanthanide'],
  [69,  'Tm', 'Thulium',       168.9342, 168.934213, [3],             '#0d9488', false, 8, 15, 'lanthanide'],
  [70,  'Yb', 'Ytterbium',     173.045,  173.938862, [2, 3],          '#0d9488', false, 8, 16, 'lanthanide'],
  [71,  'Lu', 'Lutetium',      174.9668, 174.940772, [3],             '#0d9488', false, 8, 17, 'lanthanide'],
  // Period 6 (d-block & p-block)
  [72,  'Hf', 'Hafnium',       178.49,   179.946550, [4],             '#0284c7', false, 6, 4,  'transition'],
  [73,  'Ta', 'Tantalum',      180.9479, 180.947996, [5],             '#0284c7', false, 6, 5,  'transition'],
  [74,  'W',  'Tungsten',      183.84,   183.950931, [2, 4, 6],       '#1d4ed8', false, 6, 6,  'transition'],
  [75,  'Re', 'Rhenium',       186.207,  186.955753, [2, 4, 7],       '#1d4ed8', false, 6, 7,  'transition'],
  [76,  'Os', 'Osmium',        190.23,   191.961481, [2, 4, 6, 8],    '#1e40af', false, 6, 8,  'transition'],
  [77,  'Ir', 'Iridium',       192.217,  192.962926, [1, 3, 4],       '#1e40af', false, 6, 9,  'transition'],
  [78,  'Pt', 'Platinum',      195.084,  194.964791, [2, 4],          '#475569', false, 6, 10, 'transition'],
  [79,  'Au', 'Gold',          196.9666, 196.966569, [1, 3],          '#ca8a04', false, 6, 11, 'transition'],
  [80,  'Hg', 'Mercury',       200.592,  201.970643, [1, 2],          '#64748b', false, 6, 12, 'transition'],
  [81,  'Tl', 'Thallium',      204.38,   204.974428, [1, 3],          '#64748b', false, 6, 13, 'post-transition'],
  [82,  'Pb', 'Lead',          207.2,    207.976652, [2, 4],          '#475569', false, 6, 14, 'post-transition'],
  [83,  'Bi', 'Bismuth',       208.9804, 208.980399, [3, 5],          '#7e22ce', false, 6, 15, 'post-transition'],
  [84,  'Po', 'Polonium',      209.0,    208.982430, [2, 4],          '#b45309', false, 6, 16, 'metalloid'],
  [85,  'At', 'Astatine',      210.0,    209.987148, [1],             '#6b21a8', false, 6, 17, 'halogen'],
  [86,  'Rn', 'Radon',         222.0,    222.017578, [0],             '#0284c7', false, 6, 18, 'noble'],
  // Period 7 (Main)
  [87,  'Fr', 'Francium',      223.0,    223.019736, [1],             '#7c3aed', false, 7, 1,  'alkali'],
  [88,  'Ra', 'Radium',        226.0,    226.025410, [2],             '#059669', false, 7, 2,  'alkaline'],
  // Actinides (Row 9, Cols 3-17)
  [89,  'Ac', 'Actinium',      227.0,    227.027752, [3],             '#db2777', false, 9, 3,  'actinide'],
  [90,  'Th', 'Thorium',       232.0377, 232.038055, [4],             '#db2777', false, 9, 4,  'actinide'],
  [91,  'Pa', 'Protactinium',  231.0359, 231.035884, [4, 5],          '#db2777', false, 9, 5,  'actinide'],
  [92,  'U',  'Uranium',       238.0289, 238.050788, [3, 4, 6],       '#db2777', false, 9, 6,  'actinide'],
  [93,  'Np', 'Neptunium',     237.0,    237.048173, [3, 4, 5],       '#db2777', false, 9, 7,  'actinide'],
  [94,  'Pu', 'Plutonium',     244.0,    244.064204, [3, 4, 6],       '#db2777', false, 9, 8,  'actinide'],
  [95,  'Am', 'Americium',     243.0,    243.061381, [3, 4],          '#db2777', false, 9, 9,  'actinide'],
  [96,  'Cm', 'Curium',        247.0,    247.070354, [3],             '#db2777', false, 9, 10, 'actinide'],
  [97,  'Bk', 'Berkelium',     247.0,    247.070307, [3, 4],          '#db2777', false, 9, 11, 'actinide'],
  [98,  'Cf', 'Californium',   251.0,    251.079587, [3],             '#db2777', false, 9, 12, 'actinide'],
  [99,  'Es', 'Einsteinium',   252.0,    252.082980, [3],             '#db2777', false, 9, 13, 'actinide'],
  [100, 'Fm', 'Fermium',       257.0,    257.095105, [3],             '#db2777', false, 9, 14, 'actinide'],
  [101, 'Md', 'Mendelevium',   258.0,    258.098431, [2, 3],          '#db2777', false, 9, 15, 'actinide'],
  [102, 'No', 'Nobelium',      259.0,    259.101030, [2, 3],          '#db2777', false, 9, 16, 'actinide'],
  [103, 'Lr', 'Lawrencium',    266.0,    266.119830, [3],             '#db2777', false, 9, 17, 'actinide'],
  // Period 7 (d-block & p-block)
  [104, 'Rf', 'Rutherfordium', 267.0,    267.121790, [4],             '#475569', false, 7, 4,  'transition'],
  [105, 'Db', 'Dubnium',       268.0,    268.125670, [5],             '#475569', false, 7, 5,  'transition'],
  [106, 'Sg', 'Seaborgium',    269.0,    269.128630, [6],             '#475569', false, 7, 6,  'transition'],
  [107, 'Bh', 'Bohrium',       270.0,    270.133360, [7],             '#475569', false, 7, 7,  'transition'],
  [108, 'Hs', 'Hassium',       277.0,    277.151900, [8],             '#475569', false, 7, 8,  'transition'],
  [109, 'Mt', 'Meitnerium',    278.0,    278.156310, [3, 6],          '#475569', false, 7, 9,  'transition'],
  [110, 'Ds', 'Darmstadtium',  281.0,    281.164510, [2, 4],          '#475569', false, 7, 10, 'transition'],
  [111, 'Rg', 'Roentgenium',   282.0,    282.169120, [1, 3],          '#475569', false, 7, 11, 'transition'],
  [112, 'Cn', 'Copernicium',   285.0,    285.177120, [2],             '#475569', false, 7, 12, 'transition'],
  [113, 'Nh', 'Nihonium',      286.0,    286.182210, [1, 3],          '#64748b', false, 7, 13, 'post-transition'],
  [114, 'Fl', 'Flerovium',     289.0,    289.190420, [2, 4],          '#64748b', false, 7, 14, 'post-transition'],
  [115, 'Mc', 'Moscovium',     290.0,    290.195980, [1, 3],          '#64748b', false, 7, 15, 'post-transition'],
  [116, 'Lv', 'Livermorium',   293.0,    293.204490, [2, 4],          '#64748b', false, 7, 16, 'post-transition'],
  [117, 'Ts', 'Tennessine',    294.0,    294.210460, [1],             '#6b21a8', false, 7, 17, 'halogen'],
  [118, 'Og', 'Oganesson',     294.0,    294.213920, [0],             '#0284c7', false, 7, 18, 'noble'],
];

export const PERIODIC_TABLE_ELEMENTS: ElementInfo[] = RAW_PERIODIC_ELEMENTS.map(
  ([atomicNumber, symbol, name, atomicWeight, exactMass, valences, cpkColor, organicSubset, tableRow, tableCol, category]) => ({
    symbol,
    name,
    atomicNumber,
    atomicWeight,
    exactMass,
    valences,
    cpkColor,
    organicSubset,
    tableRow,
    tableCol,
    category,
  })
);

export const ELEMENTS: Record<string, ElementInfo> = Object.fromEntries(
  PERIODIC_TABLE_ELEMENTS.map((el) => [el.symbol, el])
);

export const QUICK_ELEMENTS = ['C', 'N', 'O', 'S', 'P', 'F', 'Cl', 'Br', 'I', 'B', 'Si', 'H'] as const;

export function getElementInfo(symbol: string): ElementInfo {
  return (
    ELEMENTS[symbol] ?? {
      symbol,
      name: symbol,
      atomicNumber: 0,
      atomicWeight: 0,
      exactMass: 0,
      valences: [4],
      cpkColor: '#334155',
      organicSubset: false,
      tableRow: 1,
      tableCol: 1,
      category: 'nonmetal',
    }
  );
}

export function getBondOrderSum(atomId: string, bonds: Bond[]): number {
  let sum = 0;
  for (const b of bonds) {
    if (b.from === atomId || b.to === atomId) {
      sum += b.order;
    }
  }
  return sum;
}

/**
 * Compute adjusted target valences taking formal charge into account.
 * Examples:
 *  - N+ -> target valence 4 (NH4+, R4N+, R-NO2)
 *  - O+ -> target valence 3 (H3O+)
 *  - O- -> target valence 1 (RO-, RCOO-)
 *  - C- / C+ -> target valence 3
 *  - B- -> target valence 4 (BH4-)
 */
export function getAdjustedValences(symbol: string, charge: number): number[] {
  const info = getElementInfo(symbol);
  if (charge === 0) return info.valences;

  if (symbol === 'C' || symbol === 'Si') {
    return [Math.max(0, 4 - Math.abs(charge))];
  }
  if (symbol === 'B') {
    if (charge < 0) return [Math.max(0, 3 - charge)]; // B- => 4
    return [Math.max(0, 3 - charge)];
  }
  if (symbol === 'N' || symbol === 'P') {
    if (charge > 0) return [3 + charge]; // N+ => 4
    return [Math.max(0, 3 + charge)]; // N- => 2
  }
  if (symbol === 'O' || symbol === 'S' || symbol === 'Se') {
    if (charge > 0) return info.valences.map((v) => v + charge); // O+ => 3
    return info.valences.map((v) => Math.max(0, v + charge)); // O- => 1
  }
  if (symbol === 'F' || symbol === 'Cl' || symbol === 'Br' || symbol === 'I') {
    if (charge < 0) return [0]; // Cl- => 0 bonds
    return [1 + charge];
  }
  return info.valences.map((v) => Math.max(0, v - Math.abs(charge)));
}

export function computeImplicitHydrogens(atom: Atom, bonds: Bond[]): number {
  if (atom.superatom) return 0; // Handled by functional group expansion
  const info = getElementInfo(atom.element);
  if (!info.organicSubset) return 0;

  const bondOrderSum = getBondOrderSum(atom.id, bonds);
  const rad = atom.radical ?? 0;
  const valences = getAdjustedValences(atom.element, atom.charge);

  // Pick the smallest valid valence >= bondOrderSum + radical electrons
  for (const v of valences) {
    if (bondOrderSum + rad <= v) {
      return v - bondOrderSum - rad;
    }
  }
  return 0;
}

export function checkAtomValence(
  atom: Atom,
  bonds: Bond[],
  superatomMaxExternalValence?: number
): { valid: boolean; bondOrderSum: number; maxValence: number } {
  const bondOrderSum = getBondOrderSum(atom.id, bonds);
  const rad = atom.radical ?? 0;
  if (atom.superatom) {
    const maxValence = superatomMaxExternalValence ?? 1;
    return { valid: bondOrderSum + rad <= maxValence, bondOrderSum, maxValence };
  }
  const valences = getAdjustedValences(atom.element, atom.charge);
  const maxValence = Math.max(...valences, 0);
  return {
    valid: bondOrderSum + rad <= maxValence,
    bondOrderSum,
    maxValence,
  };
}

export function toSubscript(n: number): string {
  const map: Record<string, string> = {
    '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
    '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  };
  return String(n)
    .split('')
    .map((ch) => map[ch] ?? ch)
    .join('');
}

export function formatCharge(charge: number): string {
  if (charge === 0) return '';
  if (charge === 1) return '+';
  if (charge === -1) return '−';
  return charge > 0 ? `${charge}+` : `${Math.abs(charge)}−`;
}
