import { describe, expect, it } from 'vitest';
import { clean2DLayout, computeFullProperties, graphToSmiles, smilesToGraph } from './chemEngine';
import { computeBasicChemistry, expandSuperatoms } from './chemistry';
import { computeRingPlacement } from './geometry';
import { addOrUpdateBond, applyRingPreview, rotateAtoms, setAtomSuperatom } from './graphOps';
import { fromMolfile, toMolfile, toSdf } from './molfile';
import { getAtomRenderLabel } from './svgExport';
import { MoleculeGraph } from './types';

describe('ChemSketch Core Chemistry Engine', () => {
  it('computes accurate Aspirin formula, MW, Exact Mass, and MedChem descriptors from SMILES', () => {
    const graph = smilesToGraph('CC(=O)Oc1ccccc1C(=O)O', 'Aspirin');
    const props = computeFullProperties(graph);

    expect(props.formula).toBe('C₉H₈O₄');
    expect(props.molecularWeight).toBeCloseTo(180.16, 1);
    expect(props.exactMass).toBeCloseTo(180.0423, 3);
    expect(props.ringCount).toBe(1);
    expect(props.heavyAtomCount).toBe(13);
    expect(props.valenceWarnings).toHaveLength(0);
    expect(props.smiles.length).toBeGreaterThan(5);
    expect(props.hba).toBeGreaterThanOrEqual(3);
    expect(props.lipinskiViolations).toBe(0);
  });

  it('places benzene ring and fuses a second benzene ring to form naphthalene (C10H8)', () => {
    let graph: MoleculeGraph = { atoms: [], bonds: [] };
    const ring1 = computeRingPlacement('benzene', { x: 200, y: 200 }, graph);
    graph = applyRingPreview(graph, ring1);

    const props1 = computeBasicChemistry(graph);
    expect(props1.formula).toBe('C₆H₆');
    expect(props1.molecularWeight).toBeCloseTo(78.11, 1);
    expect(props1.ringCount).toBe(1);

    // Fuse a second benzene onto the first bond
    const firstBond = graph.bonds[0];
    const a1 = graph.atoms.find((a) => a.id === firstBond.from)!;
    const a2 = graph.atoms.find((a) => a.id === firstBond.to)!;
    const mid = { x: (a1.x + a2.x) / 2, y: (a1.y + a2.y) / 2 };

    const ring2 = computeRingPlacement('benzene', mid, graph);
    graph = applyRingPreview(graph, ring2);

    const props2 = computeBasicChemistry(graph);
    expect(props2.formula).toBe('C₁₀H₈');
    expect(props2.molecularWeight).toBeCloseTo(128.17, 1);
    expect(props2.ringCount).toBe(2);
  });

  it('expands functional group superatoms accurately for MW, formula, and SMILES (Benzoic Acid)', () => {
    let graph: MoleculeGraph = { atoms: [], bonds: [] };
    graph = applyRingPreview(graph, computeRingPlacement('benzene', { x: 200, y: 200 }, graph));
    const anchor = graph.atoms[0];
    graph = addOrUpdateBond(
      graph,
      { atomId: anchor.id, point: { x: anchor.x, y: anchor.y } },
      { point: { x: anchor.x, y: anchor.y - 46 } },
      1
    );
    const tipAtom = graph.atoms[graph.atoms.length - 1];
    graph = setAtomSuperatom(graph, tipAtom.id, 'COOH');

    const expanded = expandSuperatoms(graph);
    expect(expanded.atoms.length).toBe(9); // 6 ring C + 1 C + 2 O

    const props = computeFullProperties(graph);
    expect(props.formula).toBe('C₇H₆O₂');
    expect(props.molecularWeight).toBeCloseTo(122.12, 1);
    expect(props.smiles).toContain('O');
  });

  it('round-trips MOLfile V2000 & SDF cleanly without losing atoms, bonds, or charges', () => {
    const graph = smilesToGraph('c1ccccc1[N+](=O)[O-]', 'Nitrobenzene');
    const mol = toMolfile(graph);
    expect(mol).toContain('V2000');
    expect(mol).toContain('M  CHG');

    const sdf = toSdf(graph, { Formula: 'C6H5NO2' });
    expect(sdf).toContain('$$$$');

    const reloaded = fromMolfile(sdf);
    expect(reloaded.atoms.length).toBe(graph.atoms.length);
    expect(reloaded.bonds.length).toBe(graph.bonds.length);

    const smiles = graphToSmiles(reloaded);
    expect(smiles.length).toBeGreaterThan(5);

    const cleaned = clean2DLayout(reloaded);
    expect(cleaned.atoms.length).toBe(reloaded.atoms.length);
  });

  it('detects valence overflow warnings on pentavalent carbon', () => {
    const graph: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 0, y: 0, charge: 0 },
        { id: 'c1', element: 'C', x: 46, y: 0, charge: 0 },
        { id: 'c2', element: 'C', x: -46, y: 0, charge: 0 },
        { id: 'c3', element: 'C', x: 0, y: 46, charge: 0 },
      ],
      bonds: [
        { id: 'b1', from: 'c0', to: 'c1', order: 2, stereo: 'none' },
        { id: 'b2', from: 'c0', to: 'c2', order: 2, stereo: 'none' },
        { id: 'b3', from: 'c0', to: 'c3', order: 1, stereo: 'none' },
      ],
    };
    const res = computeBasicChemistry(graph);
    expect(res.valenceWarnings).toHaveLength(1);
    expect(res.valenceWarnings[0].atomId).toBe('c0');
  });

  it('automatically adjusts H counts when NH2/OH/CHO/NHAc are placed in the middle of a carbon chain or extended', () => {
    // 3-carbon chain: c0 - c1 - c2
    let chain: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 0, y: 0, charge: 0 },
        { id: 'c1', element: 'C', x: 46, y: 0, charge: 0 },
        { id: 'c2', element: 'C', x: 92, y: 0, charge: 0 },
      ],
      bonds: [
        { id: 'b1', from: 'c0', to: 'c1', order: 1, stereo: 'none' },
        { id: 'b2', from: 'c1', to: 'c2', order: 1, stereo: 'none' },
      ],
    };

    // Place NH2 on middle carbon c1 -> dimethylamine (CH3-NH-CH3)
    const withNh = setAtomSuperatom(chain, 'c1', 'NH2');
    const nhAtom = withNh.atoms.find((a) => a.id === 'c1')!;
    expect(getAtomRenderLabel(nhAtom, withNh, true).text).toBe('NH');
    const nhProps = computeBasicChemistry(withNh);
    expect(nhProps.formula).toBe('C₂H₇N');
    expect(nhProps.valenceWarnings).toHaveLength(0);

    // Add a 3rd bond to c1 -> trimethylamine (N with 0 H)
    const withN = addOrUpdateBond(
      withNh,
      { atomId: 'c1', point: { x: 46, y: 0 } },
      { point: { x: 46, y: 46 } },
      1
    );
    expect(getAtomRenderLabel(withN.atoms.find((a) => a.id === 'c1')!, withN, true).text).toBe('N');
    expect(computeBasicChemistry(withN).formula).toBe('C₃H₉N');

    // Place OH on middle carbon c1 -> dimethyl ether (CH3-O-CH3)
    const withO = setAtomSuperatom(chain, 'c1', 'OH');
    expect(getAtomRenderLabel(withO.atoms.find((a) => a.id === 'c1')!, withO, true).text).toBe('O');
    expect(computeBasicChemistry(withO).formula).toBe('C₂H₆O');
    expect(computeBasicChemistry(withO).valenceWarnings).toHaveLength(0);

    // Place CHO on middle carbon c1 -> acetone carbonyl (CO) with 0 valence warnings
    const withCo = setAtomSuperatom(chain, 'c1', 'CHO');
    expect(getAtomRenderLabel(withCo.atoms.find((a) => a.id === 'c1')!, withCo, true).text).toBe('CO');
    expect(computeBasicChemistry(withCo).formula).toBe('C₃H₆O');
    expect(computeBasicChemistry(withCo).valenceWarnings).toHaveLength(0);

    // Place NHAc on middle carbon c1 -> NAc with 0 valence warnings
    const withNAc = setAtomSuperatom(chain, 'c1', 'NHAc');
    expect(getAtomRenderLabel(withNAc.atoms.find((a) => a.id === 'c1')!, withNAc, true).text).toBe('NAc');
    expect(computeBasicChemistry(withNAc).valenceWarnings).toHaveLength(0);
  });

  it('rotates only the selected atoms accurately around their centroid', () => {
    const graph: MoleculeGraph = {
      atoms: [
        { id: 'a1', element: 'C', x: 0, y: 0, charge: 0 },
        { id: 'a2', element: 'C', x: 100, y: 0, charge: 0 },
        { id: 'a3', element: 'O', x: 200, y: 50, charge: 0 },
      ],
      bonds: [{ id: 'b1', from: 'a1', to: 'a2', order: 1, stereo: 'none' }],
    };

    // Rotate a1 and a2 by +90° around their centroid (50, 0); a3 stays fixed
    const rotated = rotateAtoms(graph, new Set(['a1', 'a2']), Math.PI / 2);
    const r1 = rotated.atoms.find((a) => a.id === 'a1')!;
    const r2 = rotated.atoms.find((a) => a.id === 'a2')!;
    const r3 = rotated.atoms.find((a) => a.id === 'a3')!;

    expect(r1.x).toBeCloseTo(50, 5);
    expect(r1.y).toBeCloseTo(-50, 5);
    expect(r2.x).toBeCloseTo(50, 5);
    expect(r2.y).toBeCloseTo(50, 5);
    expect(r3.x).toBe(200);
    expect(r3.y).toBe(50);
  });
});
