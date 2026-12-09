import * as OCL from 'openchemlib';
import { computeBasicChemistry, expandSuperatoms, splitConnectedMolecules } from './chemistry';
import { fromMolfile, toMolfile } from './molfile';
import { MoleculeGraph, MoleculeProperties, StereoLabels } from './types';

export interface ExampleMolecule {
  id: string;
  name: string;
  koName: string;
  smiles: string;
  category: string;
}

export const EXAMPLE_MOLECULES: ExampleMolecule[] = [
  { id: 'aspirin', name: 'Aspirin', koName: '아스피린', smiles: 'CC(=O)Oc1ccccc1C(=O)O', category: 'NSAID' },
  { id: 's_ibuprofen', name: '(S)-Ibuprofen', koName: '(S)-이부프로펜', smiles: 'CC(C)Cc1ccc([C@H](C)C(=O)O)cc1', category: 'Chiral' },
  { id: 'caffeine', name: 'Caffeine', koName: '카페인', smiles: 'Cn1cnc2c1c(=O)n(C)c(=O)n2C', category: 'Alkaloid' },
  { id: 'resveratrol', name: '(E)-Resveratrol', koName: '(E)-레스베라트롤', smiles: 'Oc1ccc(/C=C/c2cc(O)cc(O)c2)cc1', category: 'E/Z Alkene' },
  { id: 'acetaminophen', name: 'Acetaminophen', koName: '아세트아미노펜', smiles: 'CC(=O)Nc1ccc(O)cc1', category: 'Analgesic' },
  { id: 'dopamine', name: 'Dopamine', koName: '도파민', smiles: 'NCCc1ccc(O)c(O)c1', category: 'Neurotransmitter' },
  { id: 'imatinib_core', name: 'Benzimidazole-Amide', koName: '약물 스캐폴드 예시', smiles: 'Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1', category: 'MedChem' },
];

export interface PubChemResult {
  name: string;
  smiles: string;
  formula?: string;
  cid?: number;
}

/**
 * Look up a compound by name or CAS number via PubChem's public CORS-enabled REST API.
 */
export async function fetchPubChemByName(query: string): Promise<PubChemResult> {
  const cleaned = query.trim();
  if (!cleaned) {
    throw new Error('화합물 이름 또는 CAS 번호를 입력해주세요.');
  }
  const encoded = encodeURIComponent(cleaned);
  const url = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encoded}/property/IsomericSMILES,CanonicalSMILES,ConnectivitySMILES,MolecularFormula,Title/JSON`;

  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new Error('PubChem 서버에 연결할 수 없습니다. 네트워크 상태를 확인해주세요.');
  }

  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(`PubChem에서 "${cleaned}" 화합물을 찾을 수 없습니다. 영문명(예: Aspirin, Oseltamivir)이나 CAS 번호로 시도해보세요.`);
    }
    throw new Error(`PubChem 검색 오류 (HTTP ${res.status})`);
  }

  const data = (await res.json()) as {
    PropertyTable?: {
      Properties?: Array<{
        CID?: number;
        IsomericSMILES?: string;
        CanonicalSMILES?: string;
        ConnectivitySMILES?: string;
        SMILES?: string;
        MolecularFormula?: string;
        Title?: string;
      }>;
    };
  };

  const prop = data.PropertyTable?.Properties?.[0];
  const smiles =
    prop?.IsomericSMILES ||
    prop?.SMILES ||
    prop?.CanonicalSMILES ||
    prop?.ConnectivitySMILES;

  if (!smiles) {
    throw new Error(`"${cleaned}"의 SMILES 구조를 가져올 수 없습니다.`);
  }

  return {
    name: prop?.Title || cleaned,
    smiles,
    formula: prop?.MolecularFormula,
    cid: prop?.CID,
  };
}

export interface IupacLookupResult {
  iupacName: string;
  title?: string;
  cid?: number;
  source: 'PubChem' | 'NCI CACTUS';
}

export interface CasLookupResult {
  casNumbers: string[];
  cid?: number;
  pubchemUrl?: string;
}

/**
 * Validate official CAS Registry Number format (XX-XX-X up to XXXXXXX-XX-X) and check digit.
 */
export function isValidCasNumber(value: string): boolean {
  const s = value.trim();
  if (!/^\d{2,7}-\d{2}-\d$/.test(s)) return false;
  const digits = s.replace(/-/g, '');
  const check = Number(digits[digits.length - 1]);
  let sum = 0;
  for (let i = 0; i < digits.length - 1; i++) {
    sum += Number(digits[digits.length - 2 - i]) * (i + 1);
  }
  return sum % 10 === check;
}

/**
 * Generate IUPAC name for a drawn molecule's isomeric SMILES.
 * Uses PubChem first (exact chiral match + CID), falling back to NCI CACTUS algorithmic naming for novel structures.
 */
export async function fetchIupacNameForSmiles(smiles: string): Promise<IupacLookupResult> {
  const cleaned = smiles.trim();
  if (!cleaned) {
    throw new Error('구조가 비어 있습니다.');
  }

  // 1. PubChem POST SMILES -> IUPACName, Title, CID
  try {
    const res = await fetch(
      'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles/property/IUPACName,Title/JSON',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `smiles=${encodeURIComponent(cleaned)}`,
      }
    );
    if (res.ok) {
      const data = (await res.json()) as {
        PropertyTable?: {
          Properties?: Array<{ CID?: number; IUPACName?: string; Title?: string }>;
        };
      };
      const prop = data.PropertyTable?.Properties?.[0];
      if (prop?.IUPACName) {
        return {
          iupacName: prop.IUPACName,
          title: prop.Title,
          cid: prop.CID,
          source: 'PubChem',
        };
      }
    }
  } catch {
    // Fall through to NCI CACTUS
  }

  // 2. Fallback: NCI CACTUS algorithmic IUPAC name generator (works for novel compounds)
  try {
    const cactusRes = await fetch(
      `https://cactus.nci.nih.gov/chemical/structure/${encodeURIComponent(cleaned)}/iupac_name`
    );
    if (cactusRes.ok) {
      const text = (await cactusRes.text()).trim();
      const firstLine = text.split(/\r?\n/)[0]?.trim();
      if (firstLine && !firstLine.toLowerCase().includes('<html')) {
        return {
          iupacName: firstLine,
          source: 'NCI CACTUS',
        };
      }
    }
  } catch {
    // Ignore network fallback error
  }

  throw new Error('IUPAC 이름을 생성할 수 없습니다.');
}

/**
 * Search verified CAS Registry Number(s) using an IUPAC name (and optional PubChem CID).
 */
export async function fetchCasByIupacName(iupacName: string, cid?: number): Promise<CasLookupResult> {
  const cleaned = iupacName.trim();
  if (!cleaned) {
    throw new Error('IUPAC 이름이 필요합니다.');
  }

  const found = new Set<string>();
  let resolvedCid = cid;

  const extractCasFromPubChem = async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) return;
    const data = (await res.json()) as {
      InformationList?: {
        Information?: Array<{ CID?: number; Synonym?: string[] }>;
      };
    };
    const info = data.InformationList?.Information?.[0];
    if (info?.CID && !resolvedCid) resolvedCid = info.CID;
    for (const syn of info?.Synonym ?? []) {
      const trimmed = syn.trim();
      if (isValidCasNumber(trimmed)) {
        found.add(trimmed);
      }
    }
  };

  try {
    await extractCasFromPubChem(
      `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(cleaned)}/synonyms/JSON`
    );
  } catch {
    // Try CID / CACTUS fallback
  }

  if (found.size === 0 && resolvedCid) {
    try {
      await extractCasFromPubChem(
        `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${resolvedCid}/synonyms/JSON`
      );
    } catch {
      // Ignore
    }
  }

  if (found.size === 0) {
    try {
      const cRes = await fetch(
        `https://cactus.nci.nih.gov/chemical/structure/${encodeURIComponent(cleaned)}/cas`
      );
      if (cRes.ok) {
        const text = await cRes.text();
        for (const line of text.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (isValidCasNumber(trimmed)) found.add(trimmed);
        }
      }
    } catch {
      // Ignore
    }
  }

  const casNumbers = Array.from(found).slice(0, 5);
  return {
    casNumbers,
    cid: resolvedCid,
    pubchemUrl: resolvedCid ? `https://pubchem.ncbi.nlm.nih.gov/compound/${resolvedCid}` : undefined,
  };
}

/**
 * Convert a MoleculeGraph to Isomeric Canonical SMILES (preserving @/@@ chirality and E/Z double bonds).
 */
export function graphToSmiles(graph: MoleculeGraph): string {
  if (graph.atoms.length === 0) return '';
  try {
    const molfile = toMolfile(graph);
    const oclMol = OCL.Molecule.fromMolfile(molfile);
    return oclMol.toIsomericSmiles();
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
 */
export function importMolOrSdf(
  text: string,
  centerOn: { x: number; y: number } = { x: 420, y: 280 }
): MoleculeGraph {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('빈 MOL/SDF 데이터입니다.');

  try {
    const firstRecord = text.split('$$$$')[0];
    const titleLine = firstRecord.replace(/\r\n/g, '\n').split('\n')[0]?.trim();
    const oclMol = OCL.Molecule.fromMolfile(firstRecord);
    if (oclMol.getAllAtoms() > 0) {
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
 * Re-layout the current MoleculeGraph into clean publication-quality 2D coordinates
 * while strictly preserving wedge/dash chirality and E/Z stereochemistry.
 */
export function clean2DLayout(
  graph: MoleculeGraph,
  centerOn: { x: number; y: number } = { x: 420, y: 280 }
): MoleculeGraph {
  if (graph.atoms.length === 0) return graph;
  const molfile = toMolfile(graph);
  const oclMol = OCL.Molecule.fromMolfile(molfile);
  // Ensure atom/bond stereochemical parities are computed before inventing fresh 2D coordinates
  oclMol.ensureHelperArrays(OCL.Molecule.cHelperParities);
  oclMol.inventCoordinates();
  const cleanedMol = oclMol.toMolfile();
  const laidOut = fromMolfile(cleanedMol, centerOn);
  return { ...laidOut, annotations: graph.annotations, name: graph.name };
}

/**
 * Compute IUPAC Cahn-Ingold-Prelog (CIP) stereochemical labels:
 * - Chiral centers: (R) / (S)
 * - Stereogenic double bonds: (E) / (Z)
 */
export function computeStereoLabels(graph: MoleculeGraph, prebuiltOclMol?: OCL.Molecule): StereoLabels {
  const atomStereo: Record<string, 'R' | 'S'> = {};
  const bondStereo: Record<string, 'E' | 'Z'> = {};
  if (graph.atoms.length === 0) return { atomStereo, bondStereo };

  try {
    const expanded = expandSuperatoms(graph);
    const oclMol = prebuiltOclMol ?? OCL.Molecule.fromMolfile(toMolfile(graph));
    oclMol.ensureHelperArrays(OCL.Molecule.cHelperCIP);

    const originalAtomIds = new Set(graph.atoms.map((a) => a.id));
    const originalBondIds = new Set(graph.bonds.map((b) => b.id));

    const atomCount = Math.min(expanded.atoms.length, oclMol.getAllAtoms());
    for (let i = 0; i < atomCount; i++) {
      const aid = expanded.atoms[i].id;
      if (!originalAtomIds.has(aid)) continue;
      const parity = oclMol.getAtomCIPParity(i);
      if (parity === OCL.Molecule.cAtomCIPParityRorM) {
        atomStereo[aid] = 'R';
      } else if (parity === OCL.Molecule.cAtomCIPParitySorP) {
        atomStereo[aid] = 'S';
      }
    }

    const bondCount = Math.min(expanded.bonds.length, oclMol.getAllBonds());
    for (let i = 0; i < bondCount; i++) {
      const bond = expanded.bonds[i];
      if (!originalBondIds.has(bond.id) || bond.order !== 2) continue;
      const parity = oclMol.getBondCIPParity(i);
      if (parity === OCL.Molecule.cBondCIPParityEorP) {
        bondStereo[bond.id] = 'E';
      } else if (parity === OCL.Molecule.cBondCIPParityZorM) {
        bondStereo[bond.id] = 'Z';
      }
    }
  } catch {
    // Gracefully skip stereo labels on incomplete/invalid fragments
  }

  return { atomStereo, bondStereo };
}

/**
 * Compute full real-time properties: stoichiometry + canonical SMILES + MedChem descriptors + CIP stereo.
 */
export function computeFullProperties(graph: MoleculeGraph): MoleculeProperties {
  const basic = computeBasicChemistry(graph);
  if (graph.atoms.length === 0) {
    return {
      ...basic,
      smiles: '',
      stereo: { atomStereo: {}, bondStereo: {} },
    };
  }

  let smiles = '';
  let cLogP: number | undefined;
  let tpsa: number | undefined;
  let hbd: number | undefined;
  let hba: number | undefined;
  let rotatableBonds: number | undefined;
  let lipinskiViolations: number | undefined;
  let stereo: StereoLabels = { atomStereo: {}, bondStereo: {} };

  try {
    const molfile = toMolfile(graph);
    const oclMol = OCL.Molecule.fromMolfile(molfile);
    smiles = oclMol.toIsomericSmiles();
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

    stereo = computeStereoLabels(graph, oclMol);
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
    stereo,
  };
}

export interface MoleculeComponentEntry {
  index: number;
  atomIds: string[];
  bondIds: string[];
  graph: MoleculeGraph;
  properties: MoleculeProperties;
}

/**
 * Compute properties separately for every disconnected molecule on the canvas (sorted left-to-right).
 */
export function computeMultiMoleculeProperties(graph: MoleculeGraph): MoleculeComponentEntry[] {
  const components = splitConnectedMolecules(graph);
  return components.map((compGraph, idx) => ({
    index: idx + 1,
    atomIds: compGraph.atoms.map((a) => a.id),
    bondIds: compGraph.bonds.map((b) => b.id),
    graph: compGraph,
    properties: computeFullProperties(compGraph),
  }));
}
