export type BondOrder = 1 | 2 | 3;

export type BondStereo = 'none' | 'wedge' | 'dash';

export interface Atom {
  id: string;
  element: string;
  x: number;
  y: number;
  charge: number;
  /** Optional functional group abbreviation key (e.g. 'COOH', 'NO2', 'Ph', 'Boc') */
  superatom?: string;
  /** Force showing explicit label on skeletal Carbon atoms (e.g. CH3, CH2, CH, C) */
  showLabel?: boolean;
}

export interface Bond {
  id: string;
  from: string;
  to: string;
  order: BondOrder;
  stereo: BondStereo;
}

export interface MoleculeGraph {
  atoms: Atom[];
  bonds: Bond[];
  name?: string;
}

export type RingTemplateId =
  | 'cyclopropane'
  | 'cyclobutane'
  | 'cyclopentane'
  | 'cyclohexane'
  | 'cycloheptane'
  | 'cyclooctane'
  | 'benzene'
  | 'pyridine'
  | 'naphthalene';

export type ToolType =
  | 'select'
  | 'erase'
  | 'bond-single'
  | 'bond-double'
  | 'bond-triple'
  | 'bond-wedge'
  | 'bond-dash'
  | 'chain'
  | 'atom'
  | 'group'
  | 'ring'
  | 'charge-plus'
  | 'charge-minus';

export interface Point {
  x: number;
  y: number;
}

export interface FormulaPart {
  element: string;
  count: number;
}

export interface ValenceWarning {
  atomId: string;
  element: string;
  bondOrderSum: number;
  maxValence: number;
  message: string;
}

export interface MoleculeProperties {
  formula: string;
  formulaParts: FormulaPart[];
  molecularWeight: number;
  exactMass: number;
  atomCount: number;
  heavyAtomCount: number;
  bondCount: number;
  ringCount: number;
  smiles: string;
  cLogP?: number;
  tpsa?: number;
  hbd?: number;
  hba?: number;
  rotatableBonds?: number;
  lipinskiViolations?: number;
  valenceWarnings: ValenceWarning[];
}

export interface ExportPayload {
  smiles: string;
  molfile: string;
  sdf: string;
  formula: string;
  molecularWeight: number;
  exactMass: number;
  name: string;
  json: string;
}
