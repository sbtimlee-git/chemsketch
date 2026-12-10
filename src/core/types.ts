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

export interface ReactionArrowAnnotation {
  id: string;
  type: 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  labelAbove?: string;
  labelBelow?: string;
}

export interface PlusAnnotation {
  id: string;
  type: 'plus';
  x: number;
  y: number;
}

export interface TextAnnotation {
  id: string;
  type: 'text';
  x: number;
  y: number;
  text: string;
}

export type CanvasAnnotation = ReactionArrowAnnotation | PlusAnnotation | TextAnnotation;

export interface MoleculeGraph {
  atoms: Atom[];
  bonds: Bond[];
  annotations?: CanvasAnnotation[];
  name?: string;
}

export type CoreRingTemplateId =
  | 'cyclopropane'
  | 'cyclobutane'
  | 'cyclopentane'
  | 'cyclohexane'
  | 'cycloheptane'
  | 'cyclooctane'
  | 'benzene'
  | 'pyridine'
  | 'naphthalene';

export type MedChemScaffoldId =
  | 'piperidine'
  | 'piperazine'
  | 'morpholine'
  | 'pyrrolidine'
  | 'thf'
  | 'imidazole'
  | 'pyrazole'
  | 'thiazole'
  | 'indole'
  | 'quinoline';

export type RingTemplateId = CoreRingTemplateId | MedChemScaffoldId;

export type ToolType =
  | 'select'
  | 'lasso'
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
  | 'charge-minus'
  | 'arrow'
  | 'plus'
  | 'text';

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

export interface StereoLabels {
  atomStereo: Record<string, 'R' | 'S'>;
  bondStereo: Record<string, 'E' | 'Z'>;
  chiralAtomIds: string[];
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
  stereo: StereoLabels;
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
