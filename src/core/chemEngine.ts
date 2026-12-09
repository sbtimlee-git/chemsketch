import * as OCL from 'openchemlib';
import { computeBasicChemistry } from './chemistry';
import { fromMolfile, toMolfile } from './molfile';
import { MoleculeGraph, MoleculeProperties } from './types';

export interface ExampleMolecule {
  id: string;
  name: string;
  koName: string;
  smiles: string;
  category: string;
}

export const EXAMPLE_MOLECULES: ExampleMolecule[] = [
  { id: 'aspirin', name: 'Aspirin', koName: '아스피린', smiles: 'CC(=O)Oc1ccccc1C(=O)O', category: 'NSAID' },
  { id: 'caffeine', name: 'Caffeine', koName: '카페인', smiles: 'Cn1cnc2c1c(=O)n(C)c(=O)n2C', category: 'Alkaloid' },
  { id: 'ibuprofen', name: 'Ibuprofen', koName: '이부프로펜', smiles: 'CC(C)Cc1ccc(C(C)C(=O)O)cc1', category: 'NSAID' },
  { id: 'acetaminophen', name: 'Acetaminophen', koName: '아세트아미노펜', smiles: 'CC(=O)Nc1ccc(O)cc1', category: 'Analgesic' },
  { id: 'dopamine', name: 'Dopamine', koName: '도파민', smiles: 'NCCc1ccc(O)c(O)c1', category: 'Neurotransmitter' },
  { id: 'imatinib_core', name: 'Benzimidazole-Amide', koName: '약물 스캐폴드 예시', smiles: 'Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1', category: 'MedChem' },
];

/**
 * Convert a MoleculeGraph to Canonical SMILES using OpenChemLib via V2000 MOLfile.
 */
export function graphToSmiles(graph: MoleculeGraph): string {
  if (graph.atoms.length === 0) return '';
  try {
    const molfile = toMolfile(graph);
    const oclMol = OCL.Molecule.fromMolfile(molfile);
    return oclMol.toSmiles();
  } catch {
    return '';
  }
}

/**
 * Parse a SMILES string and generate clean 2D coordinates onto a MoleculeGraph.
 */
export function smilesToGraph(
  smiles: string,
  name?: string,
  centerOn: { x: number; y: number } = { x: 420, y: 280 }
): MoleculeGraph {
  const cleaned = smiles.trim();
  if (!cleaned) {
    throw new Error('SMILES 문자열을 입력해주세요.');
  }
  const oclMol = OCL.Molecule.fromSmiles(cleaned);
  if (oclMol.getAllAtoms() === 0) {
    throw new Error('올바른 SMILES 구조가 아닙니다.');
  }
  oclMol.inventCoordinates();
  const molfile = oclMol.toMolfile();
  const graph = fromMolfile(molfile, centerOn);
  return {
    ...graph,
    name: name ?? graph.name ?? cleaned.slice(0, 32),
  };
}

/**
 * Parse MOLfile / SDF via OpenChemLib (handles V2000, V3000, aromatic bond kekulization).
 * Preserves existing 2D coordinates if present, or invents coordinates if all zeros.
 */
export function importMolOrSdf(
  text: string,
  centerOn: { x: number; y: number } = { x: 420, y: 280 }
): MoleculeGraph {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('빈 MOL/SDF 데이터입니다.');

  // First try OpenChemLib for V3000 & aromatic kekulization robustness
  try {
    const firstRecord = text.split('$$$$')[0];
    const titleLine = firstRecord.replace(/\r\n/g, '\n').split('\n')[0]?.trim();
    const oclMol = OCL.Molecule.fromMolfile(firstRecord);
    if (oclMol.getAllAtoms() > 0) {
      // Check if coordinates are all zero
      let hasCoords = false;
      for (let i = 0; i < oclMol.getAllAtoms(); i++) {
        if (Math.abs(oclMol.getAtomX(i)) > 1e-4 || Math.abs(oclMol.getAtomY(i)) > 1e-4) {
          hasCoords = true;
          break;
        }
      }
      if (!hasCoords) {
        oclMol.inventCoordinates();
      }
      const normalizedV2000 = oclMol.toMolfile();
      const parsed = fromMolfile(normalizedV2000, centerOn);
      return { ...parsed, name: titleLine || parsed.name };
    }
  } catch {
    // Fallback to direct V2000 parser
  }
  return fromMolfile(text, centerOn);
}

/**
 * Re-layout the current MoleculeGraph into clean publication-quality 2D coordinates.
 */
export function clean2DLayout(
  graph: MoleculeGraph,
  centerOn: { x: number; y: number } = { x: 420, y: 280 }
): MoleculeGraph {
  if (graph.atoms.length === 0) return graph;
  const molfile = toMolfile(graph);
  const oclMol = OCL.Molecule.fromMolfile(molfile);
  oclMol.inventCoordinates();
  const cleanedMol = oclMol.toMolfile();
  const laidOut = fromMolfile(cleanedMol, centerOn);
  return { ...laidOut, name: graph.name };
}

/**
 * Compute full real-time properties: basic stoichiometry + canonical SMILES + MedChem descriptors.
 */
export function computeFullProperties(graph: MoleculeGraph): MoleculeProperties {
  const basic = computeBasicChemistry(graph);
  if (graph.atoms.length === 0) {
    return {
      ...basic,
      smiles: '',
    };
  }

  let smiles = '';
  let cLogP: number | undefined;
  let tpsa: number | undefined;
  let hbd: number | undefined;
  let hba: number | undefined;
  let rotatableBonds: number | undefined;
  let lipinskiViolations: number | undefined;

  try {
    const molfile = toMolfile(graph);
    const oclMol = OCL.Molecule.fromMolfile(molfile);
    smiles = oclMol.toSmiles();
    const props = new OCL.MoleculeProperties(oclMol);
    cLogP = props.logP;
    tpsa = props.polarSurfaceArea;
    hbd = props.donorCount;
    hba = props.acceptorCount;
    rotatableBonds = props.rotatableBondCount;

    let violations = 0;
    if (basic.molecularWeight > 500) violations++;
    if (cLogP > 5) violations++;
    if (hbd > 5) violations++;
    if (hba > 10) violations++;
    lipinskiViolations = violations;
  } catch {
    // Graceful fallback if structure is partially invalid while editing
  }

  return {
    ...basic,
    smiles,
    cLogP,
    tpsa,
    hbd,
    hba,
    rotatableBonds,
    lipinskiViolations,
  };
}
