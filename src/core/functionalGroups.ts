import { BondOrder } from './types';

export interface LocalGroupAtom {
  element: string;
  /** Local coordinates in units of bond length (1.0 = 1 bond), where attachment atom is at (0,0) and incoming bond comes from (-1, 0) */
  x: number;
  y: number;
  charge?: number;
}

export interface LocalGroupBond {
  from: number;
  to: number;
  order: BondOrder;
}

export interface FunctionalGroupDef {
  id: string;
  /** Right-facing label (bond comes from left: —COOH) */
  label: string;
  /** Left-facing label (bond comes from right: HOOC—) */
  leftLabel: string;
  description: string;
  /** Element used for coloring the group label */
  colorElement: string;
  /** Atom index 0 is ALWAYS the attachment atom */
  atoms: LocalGroupAtom[];
  bonds: LocalGroupBond[];
}

const S30 = 0.5;
const C30 = Math.sqrt(3) / 2; // ~0.866

export const FUNCTIONAL_GROUPS: Record<string, FunctionalGroupDef> = {
  OH: {
    id: 'OH',
    label: 'OH',
    leftLabel: 'HO',
    description: 'Hydroxyl (-OH)',
    colorElement: 'O',
    atoms: [{ element: 'O', x: 0, y: 0 }],
    bonds: [],
  },
  NH2: {
    id: 'NH2',
    label: 'NH₂',
    leftLabel: 'H₂N',
    description: 'Primary Amine (-NH₂)',
    colorElement: 'N',
    atoms: [{ element: 'N', x: 0, y: 0 }],
    bonds: [],
  },
  COOH: {
    id: 'COOH',
    label: 'COOH',
    leftLabel: 'HOOC',
    description: 'Carboxylic Acid (-COOH)',
    colorElement: 'O',
    atoms: [
      { element: 'C', x: 0, y: 0 },
      { element: 'O', x: S30, y: -C30 },
      { element: 'O', x: S30, y: C30 },
    ],
    bonds: [
      { from: 0, to: 1, order: 2 },
      { from: 0, to: 2, order: 1 },
    ],
  },
  CHO: {
    id: 'CHO',
    label: 'CHO',
    leftLabel: 'OHC',
    description: 'Aldehyde (-CHO)',
    colorElement: 'O',
    atoms: [
      { element: 'C', x: 0, y: 0 },
      { element: 'O', x: S30, y: -C30 },
    ],
    bonds: [{ from: 0, to: 1, order: 2 }],
  },
  CN: {
    id: 'CN',
    label: 'CN',
    leftLabel: 'NC',
    description: 'Nitrile / Cyano (-C≡N)',
    colorElement: 'N',
    atoms: [
      { element: 'C', x: 0, y: 0 },
      { element: 'N', x: 1, y: 0 },
    ],
    bonds: [{ from: 0, to: 1, order: 3 }],
  },
  NO2: {
    id: 'NO2',
    label: 'NO₂',
    leftLabel: 'O₂N',
    description: 'Nitro (-NO₂)',
    colorElement: 'N',
    atoms: [
      { element: 'N', x: 0, y: 0, charge: 1 },
      { element: 'O', x: S30, y: -C30 },
      { element: 'O', x: S30, y: C30, charge: -1 },
    ],
    bonds: [
      { from: 0, to: 1, order: 2 },
      { from: 0, to: 2, order: 1 },
    ],
  },
  OMe: {
    id: 'OMe',
    label: 'OMe',
    leftLabel: 'MeO',
    description: 'Methoxy (-OCH₃)',
    colorElement: 'O',
    atoms: [
      { element: 'O', x: 0, y: 0 },
      { element: 'C', x: S30, y: -C30 },
    ],
    bonds: [{ from: 0, to: 1, order: 1 }],
  },
  OEt: {
    id: 'OEt',
    label: 'OEt',
    leftLabel: 'EtO',
    description: 'Ethoxy (-OCH₂CH₃)',
    colorElement: 'O',
    atoms: [
      { element: 'O', x: 0, y: 0 },
      { element: 'C', x: S30, y: -C30 },
      { element: 'C', x: 1.5, y: -C30 },
    ],
    bonds: [
      { from: 0, to: 1, order: 1 },
      { from: 1, to: 2, order: 1 },
    ],
  },
  CF3: {
    id: 'CF3',
    label: 'CF₃',
    leftLabel: 'F₃C',
    description: 'Trifluoromethyl (-CF₃)',
    colorElement: 'F',
    atoms: [
      { element: 'C', x: 0, y: 0 },
      { element: 'F', x: S30, y: -C30 },
      { element: 'F', x: 1, y: 0 },
      { element: 'F', x: S30, y: C30 },
    ],
    bonds: [
      { from: 0, to: 1, order: 1 },
      { from: 0, to: 2, order: 1 },
      { from: 0, to: 3, order: 1 },
    ],
  },
  SO3H: {
    id: 'SO3H',
    label: 'SO₃H',
    leftLabel: 'HO₃S',
    description: 'Sulfonic Acid (-SO₃H)',
    colorElement: 'S',
    atoms: [
      { element: 'S', x: 0, y: 0 },
      { element: 'O', x: 0, y: -1 },
      { element: 'O', x: 0, y: 1 },
      { element: 'O', x: 1, y: 0 },
    ],
    bonds: [
      { from: 0, to: 1, order: 2 },
      { from: 0, to: 2, order: 2 },
      { from: 0, to: 3, order: 1 },
    ],
  },
  CONH2: {
    id: 'CONH2',
    label: 'CONH₂',
    leftLabel: 'H₂NOC',
    description: 'Carboxamide (-CONH₂)',
    colorElement: 'N',
    atoms: [
      { element: 'C', x: 0, y: 0 },
      { element: 'O', x: S30, y: -C30 },
      { element: 'N', x: S30, y: C30 },
    ],
    bonds: [
      { from: 0, to: 1, order: 2 },
      { from: 0, to: 2, order: 1 },
    ],
  },
  Ac: {
    id: 'Ac',
    label: 'Ac',
    leftLabel: 'Ac',
    description: 'Acetyl (-C(=O)CH₃)',
    colorElement: 'C',
    atoms: [
      { element: 'C', x: 0, y: 0 },
      { element: 'O', x: S30, y: -C30 },
      { element: 'C', x: S30, y: C30 },
    ],
    bonds: [
      { from: 0, to: 1, order: 2 },
      { from: 0, to: 2, order: 1 },
    ],
  },
  NHAc: {
    id: 'NHAc',
    label: 'NHAc',
    leftLabel: 'AcHN',
    description: 'Acetamido (-NHC(=O)CH₃)',
    colorElement: 'N',
    atoms: [
      { element: 'N', x: 0, y: 0 },
      { element: 'C', x: C30, y: S30 },
      { element: 'O', x: C30, y: S30 + 1 },
      { element: 'C', x: 2 * C30, y: 0 },
    ],
    bonds: [
      { from: 0, to: 1, order: 1 },
      { from: 1, to: 2, order: 2 },
      { from: 1, to: 3, order: 1 },
    ],
  },
  Ph: {
    id: 'Ph',
    label: 'Ph',
    leftLabel: 'Ph',
    description: 'Phenyl (-C₆H₅)',
    colorElement: 'C',
    atoms: [
      { element: 'C', x: 0, y: 0 },
      { element: 'C', x: S30, y: -C30 },
      { element: 'C', x: 1.5, y: -C30 },
      { element: 'C', x: 2.0, y: 0 },
      { element: 'C', x: 1.5, y: C30 },
      { element: 'C', x: S30, y: C30 },
    ],
    bonds: [
      { from: 0, to: 1, order: 2 },
      { from: 1, to: 2, order: 1 },
      { from: 2, to: 3, order: 2 },
      { from: 3, to: 4, order: 1 },
      { from: 4, to: 5, order: 2 },
      { from: 5, to: 0, order: 1 },
    ],
  },
  Boc: {
    id: 'Boc',
    label: 'Boc',
    leftLabel: 'Boc',
    description: 'tert-Butoxycarbonyl (-CO₂tBu)',
    colorElement: 'O',
    atoms: [
      { element: 'C', x: 0, y: 0 },
      { element: 'O', x: S30, y: -C30 },
      { element: 'O', x: S30, y: C30 },
      { element: 'C', x: 1.5, y: C30 },
      { element: 'C', x: 2.5, y: C30 },
      { element: 'C', x: 1.5, y: C30 - 1 },
      { element: 'C', x: 1.5, y: C30 + 1 },
    ],
    bonds: [
      { from: 0, to: 1, order: 2 },
      { from: 0, to: 2, order: 1 },
      { from: 2, to: 3, order: 1 },
      { from: 3, to: 4, order: 1 },
      { from: 3, to: 5, order: 1 },
      { from: 3, to: 6, order: 1 },
    ],
  },
  tBu: {
    id: 'tBu',
    label: 't-Bu',
    leftLabel: 't-Bu',
    description: 'tert-Butyl (-C(CH₃)₃)',
    colorElement: 'C',
    atoms: [
      { element: 'C', x: 0, y: 0 },
      { element: 'C', x: 1, y: 0 },
      { element: 'C', x: 0, y: -1 },
      { element: 'C', x: 0, y: 1 },
    ],
    bonds: [
      { from: 0, to: 1, order: 1 },
      { from: 0, to: 2, order: 1 },
      { from: 0, to: 3, order: 1 },
    ],
  },
  Me: {
    id: 'Me',
    label: 'Me',
    leftLabel: 'Me',
    description: 'Methyl (-CH₃)',
    colorElement: 'C',
    atoms: [{ element: 'C', x: 0, y: 0 }],
    bonds: [],
  },
  PO3H2: {
    id: 'PO3H2',
    label: 'PO₃H₂',
    leftLabel: 'H₂O₃P',
    description: 'Phosphonic Acid (-PO₃H₂)',
    colorElement: 'P',
    atoms: [
      { element: 'P', x: 0, y: 0 },
      { element: 'O', x: 0, y: -1 },
      { element: 'O', x: 1, y: 0 },
      { element: 'O', x: 0, y: 1 },
    ],
    bonds: [
      { from: 0, to: 1, order: 2 },
      { from: 0, to: 2, order: 1 },
      { from: 0, to: 3, order: 1 },
    ],
  },
};

export const FUNCTIONAL_GROUP_LIST = Object.values(FUNCTIONAL_GROUPS);

/**
 * Single-heavy-atom functional groups that map directly to a native element
 * so implicit hydrogens adjust automatically on every bond/ring/charge edit
 * (e.g., OH -> H2O / OH / O, NH2 -> NH3 / NH2 / NH / N).
 */
export const NATIVE_ELEMENT_GROUPS: Record<string, string> = {
  OH: 'O',
  NH2: 'N',
};

/**
 * Compute internal bond-order sum on the attachment atom (index 0) inside a functional group.
 */
export function getGroupInternalBondOrder(groupId: string): number {
  const def = FUNCTIONAL_GROUPS[groupId];
  if (!def) return 0;
  let sum = 0;
  for (const b of def.bonds) {
    if (b.from === 0 || b.to === 0) {
      sum += b.order;
    }
  }
  return sum;
}

/**
 * Compute dynamic display label for a superatom based on its external bond-order sum
 * so hydrogens automatically update when placed in the middle of a chain or branched.
 */
export function getDynamicSuperatomLabel(
  groupId: string,
  externalBondOrderSum: number,
  left: boolean
): { text: string; visible: boolean } {
  const def = FUNCTIONAL_GROUPS[groupId];
  if (!def) return { text: groupId, visible: true };

  if (groupId === 'OH') {
    if (externalBondOrderSum <= 0) return { text: 'H₂O', visible: true };
    if (externalBondOrderSum === 1) return { text: left ? 'HO' : 'OH', visible: true };
    return { text: 'O', visible: true };
  }

  if (groupId === 'NH2') {
    if (externalBondOrderSum <= 0) return { text: 'NH₃', visible: true };
    if (externalBondOrderSum === 1) return { text: left ? 'H₂N' : 'NH₂', visible: true };
    if (externalBondOrderSum === 2) return { text: left ? 'HN' : 'NH', visible: true };
    return { text: 'N', visible: true };
  }

  if (groupId === 'CHO') {
    if (externalBondOrderSum <= 0) return { text: 'HCHO', visible: true };
    if (externalBondOrderSum === 1) return { text: left ? 'OHC' : 'CHO', visible: true };
    return { text: 'CO', visible: true };
  }

  if (groupId === 'NHAc') {
    if (externalBondOrderSum <= 0) return { text: 'H₂NAc', visible: true };
    if (externalBondOrderSum === 1) return { text: left ? 'AcHN' : 'NHAc', visible: true };
    return { text: left ? 'AcN' : 'NAc', visible: true };
  }

  if (groupId === 'Me') {
    if (externalBondOrderSum <= 0) return { text: 'CH₄', visible: true };
    if (externalBondOrderSum === 1) return { text: 'Me', visible: true };
    return { text: '', visible: false };
  }

  return { text: left ? def.leftLabel : def.label, visible: true };
}

