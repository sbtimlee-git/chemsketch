import { describe, expect, it } from 'vitest';
import { clean2DLayout, computeFullProperties, graphToSmiles, smilesToGraph } from './chemEngine';
import { computeBasicChemistry, expandSuperatoms } from './chemistry';
import { computeRingPlacement } from './geometry';
import { addOrUpdateBond, applyRingPreview, setAtomSuperatom } from './graphOps';
import { fromMolfile, toMolfile, toSdf } from './molfile';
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
});
