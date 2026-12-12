import { describe, expect, it } from 'vitest';
import { buildFeedbackIssueUrl, buildFeedbackMarkdown } from '../components/FeedbackModal';
import {
  clean2DLayout,
  cleanAllMoleculesIndividually,
  cleanSelected2DLayout,
  computeFullProperties,
  computeMultiMoleculeProperties,
  evaluateLipinskiRules,
  graphToSmiles,
  isValidCasNumber,
  smilesToGraph,
} from './chemEngine';
import { computeBasicChemistry, expandSuperatoms, splitConnectedMolecules } from './chemistry';
import { ELEMENTS, PERIODIC_TABLE_ELEMENTS } from './elements';
import { parseAtomFormulaInput } from './functionalGroups';
import {
  computeEzLabelPos,
  computeOptimalSproutAngle,
  computeQuadraticBezierBounds,
  computeRingDragPreview,
  computeRingPlacement,
  createRingDragAnchor,
  distanceToSegment,
  estimateMultilineTextBounds,
  findNearestAnnotation,
  isPointInPolygon,
} from './geometry';
import {
  computeRichLineTspans,
  formatChemicalFormulaRichText,
  parseRichTextLines,
  stripRichTextTags,
} from './richText';
import {
  addAnnotation,
  addIsolatedAtom,
  addOrUpdateBond,
  adjustAtomCharge,
  applyAtomFormula,
  applyRingPreview,
  applySelectionColor,
  cloneSelection,
  cycleOrSetBond,
  deleteAtomsAndBonds,
  deleteSelection,
  deriveSelectedBonds,
  eraseAlongSegment,
  eraseAtomSmart,
  flipAtoms,
  flipSelection,
  mergeSelectionToggle,
  rotateAtoms,
  scaleSelection,
  setAtomElement,
  setAtomSuperatom,
  toggleAtomChiralMark,
  toggleAtomRadical,
} from './graphOps';
import { fromCdxml, fromMolfile, toMolfile, toSdf } from './molfile';
import {
  deserializeSmartGraph,
  embedLsbInImageData,
  extractGraphFromSvgText,
  extractLsbFromImageData,
  extractPngMetadataChunk,
  injectPngMetadataChunk,
  serializeSmartGraph,
} from './smartImage';
import {
  buildVectorDrawList,
  computeArrowRenderData,
  computeAtomSymbolDecorations,
  computeBondPrimitives,
  exportToSvgString,
  getAtomRenderLabel,
} from './svgExport';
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

  it('extends triple bonds linearly at 180° from single bonds and straightens terminal alkynes', () => {
    // Horizontal single bond c0(0,0) - c1(46,0)
    const single: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 0, y: 0, charge: 0 },
        { id: 'c1', element: 'C', x: 46, y: 0, charge: 0 },
      ],
      bonds: [{ id: 'b1', from: 'c0', to: 'c1', order: 1, stereo: 'none' }],
    };

    // Sprout a triple bond from c1 -> should go straight right (angle 0 rad = 180° from incoming left)
    const tripleAngle = computeOptimalSproutAngle('c1', single, 3);
    expect(Math.cos(tripleAngle)).toBeCloseTo(1, 5);
    expect(Math.sin(tripleAngle)).toBeCloseTo(0, 5);

    const alkyne = addOrUpdateBond(
      single,
      { atomId: 'c1', point: { x: 46, y: 0 } },
      { point: { x: 46 + Math.cos(tripleAngle) * 46, y: Math.sin(tripleAngle) * 46 } },
      3
    );
    const tipId = alkyne.atoms[2].id;
    // Sprouting a single bond from the tip of the triple bond also continues straight at 180°
    const contAngle = computeOptimalSproutAngle(tipId, alkyne, 1);
    expect(Math.cos(contAngle)).toBeCloseTo(1, 5);
    expect(Math.sin(contAngle)).toBeCloseTo(0, 5);

    // Converting a bent terminal bond (120°) to triple bond straightens it to 180°
    const bent: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 0, y: 0, charge: 0 },
        { id: 'c1', element: 'C', x: 46, y: 0, charge: 0 },
        { id: 'c2', element: 'C', x: 69, y: -39.837, charge: 0 },
      ],
      bonds: [
        { id: 'b1', from: 'c0', to: 'c1', order: 1, stereo: 'none' },
        { id: 'b2', from: 'c1', to: 'c2', order: 1, stereo: 'none' },
      ],
    };
    const straightened = cycleOrSetBond(bent, 'b2', 'triple');
    const c2 = straightened.atoms.find((a) => a.id === 'c2')!;
    expect(c2.x).toBeCloseTo(92, 1);
    expect(c2.y).toBeCloseTo(0, 1);
  });

  it('toggles explicit Carbon label display when C is input on an existing skeletal carbon', () => {
    const ethane: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 0, y: 0, charge: 0 },
        { id: 'c1', element: 'C', x: 46, y: 0, charge: 0 },
      ],
      bonds: [{ id: 'b1', from: 'c0', to: 'c1', order: 1, stereo: 'none' }],
    };

    // Initially hidden skeletal carbon
    expect(getAtomRenderLabel(ethane.atoms[1], ethane, true).visible).toBe(false);

    // Input 'C' once on existing skeletal carbon -> explicitly shows CH3
    const shown = setAtomElement(ethane, 'c1', 'C');
    const lblShown = getAtomRenderLabel(shown.atoms[1], shown, true);
    expect(lblShown.visible).toBe(true);
    expect(lblShown.text).toBe('CH₃');

    // Input 'C' again -> hides back to skeletal carbon
    const hiddenAgain = setAtomElement(shown, 'c1', 'C');
    expect(getAtomRenderLabel(hiddenAgain.atoms[1], hiddenAgain, true).visible).toBe(false);
  });

  it('preserves the carbon chain when erasing a labeled heteroatom or functional group', () => {
    const chain: MoleculeGraph = {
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

    // Mid-chain NH -> erase NH -> reverts to C-C-C chain (3 atoms, 2 bonds preserved!)
    const withNh = setAtomSuperatom(chain, 'c1', 'NH2');
    const erasedNh = eraseAtomSmart(withNh, 'c1');
    expect(erasedNh.atoms).toHaveLength(3);
    expect(erasedNh.bonds).toHaveLength(2);
    expect(erasedNh.atoms.find((a) => a.id === 'c1')!.element).toBe('C');

    // Terminal COOH -> erase COOH -> reverts to C-C-C chain (3 atoms, 2 bonds preserved!)
    const withCooh = setAtomSuperatom(chain, 'c2', 'COOH');
    const erasedCooh = eraseAtomSmart(withCooh, 'c2');
    expect(erasedCooh.atoms).toHaveLength(3);
    expect(erasedCooh.bonds).toHaveLength(2);
    expect(erasedCooh.atoms.find((a) => a.id === 'c2')!.superatom).toBeUndefined();

    // Erasing plain unlabeled carbon deletes the carbon and its bond
    const deletedCarbon = eraseAtomSmart(erasedCooh, 'c2');
    expect(deletedCarbon.atoms).toHaveLength(2);
    expect(deletedCarbon.bonds).toHaveLength(1);
  });

  it('draws acyclic double bonds with a continuous primary line connecting to adjacent vertices', () => {
    // Propene zig-zag: c0(0, 23) - c1(40, 0) = c2(80, 23)
    const propene: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 0, y: 23, charge: 0 },
        { id: 'c1', element: 'C', x: 40, y: 0, charge: 0 },
        { id: 'c2', element: 'C', x: 80, y: 23, charge: 0 },
      ],
      bonds: [
        { id: 'b1', from: 'c0', to: 'c1', order: 1, stereo: 'none' },
        { id: 'b2', from: 'c1', to: 'c2', order: 2, stereo: 'none' },
      ],
    };

    const l1 = getAtomRenderLabel(propene.atoms[1], propene, true);
    const l2 = getAtomRenderLabel(propene.atoms[2], propene, true);
    const prim = computeBondPrimitives(
      propene.bonds[1],
      propene.atoms[1],
      propene.atoms[2],
      l1,
      l2,
      new Map(),
      propene
    );

    expect(prim.lines).toHaveLength(2);
    // Primary line connects directly to c1(40,0) and c2(80,23) with zero offset step
    expect(prim.lines[0].x1).toBeCloseTo(40, 5);
    expect(prim.lines[0].y1).toBeCloseTo(0, 5);
    expect(prim.lines[0].x2).toBeCloseTo(80, 5);
    expect(prim.lines[0].y2).toBeCloseTo(23, 5);
    // Secondary line is offset inside the 120° bend (below the main line -> larger y)
    expect(prim.lines[1].y1).toBeGreaterThan(prim.lines[0].y1);
  });

  it('computes accurate wider pill dimensions for multi-character labels so bonds clip outside text', () => {
    const chain: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 0, y: 0, charge: 0 },
        { id: 'g1', element: 'C', x: 60, y: 0, charge: 0, superatom: 'COOH' },
      ],
      bonds: [{ id: 'b1', from: 'c0', to: 'g1', order: 1, stereo: 'none' }],
    };
    const l0 = getAtomRenderLabel(chain.atoms[0], chain, true);
    const l1 = getAtomRenderLabel(chain.atoms[1], chain, true);
    expect(l1.text).toBe('COOH');
    expect(l1.width).toBeGreaterThan(36);

    const prim = computeBondPrimitives(chain.bonds[0], chain.atoms[0], chain.atoms[1], l0, l1, new Map(), chain);
    // C of —COOH is anchored at x = 60 (textAnchor='start'), so bond stops neatly just left of C
    const boxLeft = 60 + l1.boxCenterOffsetX - l1.width / 2;
    expect(l1.textAnchor).toBe('start');
    expect(prim.lines[0].x2).toBeLessThan(boxLeft);
  });

  it('computes accurate IUPAC CIP (R)/(S) and (E)/(Z) stereochemical labels via OpenChemLib', () => {
    const sIbuprofen = smilesToGraph('CC(C)Cc1ccc([C@H](C)C(=O)O)cc1', '(S)-Ibuprofen');
    const ibuProps = computeFullProperties(sIbuprofen);
    expect(Object.values(ibuProps.stereo.atomStereo)).toContain('S');

    const rIbuprofen = smilesToGraph('CC(C)Cc1ccc([C@@H](C)C(=O)O)cc1', '(R)-Ibuprofen');
    const rProps = computeFullProperties(rIbuprofen);
    expect(Object.values(rProps.stereo.atomStereo)).toContain('R');

    const eResveratrol = smilesToGraph('Oc1ccc(/C=C/c2cc(O)cc(O)c2)cc1', '(E)-Resveratrol');
    const resProps = computeFullProperties(eResveratrol);
    expect(Object.values(resProps.stereo.bondStereo)).toContain('E');
  });

  it('places MedChem heterocycle and bicyclic scaffolds with exact chemical stoichiometry', () => {
    const empty: MoleculeGraph = { atoms: [], bonds: [] };

    const indole = applyRingPreview(empty, computeRingPlacement('indole', { x: 200, y: 200 }, empty));
    const indProps = computeBasicChemistry(indole);
    expect(indProps.formula).toBe('C₈H₇N');
    expect(indProps.ringCount).toBe(2);
    expect(indProps.valenceWarnings).toHaveLength(0);

    const morpholine = applyRingPreview(empty, computeRingPlacement('morpholine', { x: 200, y: 200 }, empty));
    const morProps = computeBasicChemistry(morpholine);
    expect(morProps.formula).toBe('C₄H₉NO');
    expect(morProps.ringCount).toBe(1);
    expect(morProps.valenceWarnings).toHaveLength(0);

    const quinoline = applyRingPreview(empty, computeRingPlacement('quinoline', { x: 200, y: 200 }, empty));
    const quinProps = computeBasicChemistry(quinoline);
    expect(quinProps.formula).toBe('C₉H₇N');
    expect(quinProps.ringCount).toBe(2);
    expect(quinProps.valenceWarnings).toHaveLength(0);

    const thiazole = applyRingPreview(empty, computeRingPlacement('thiazole', { x: 200, y: 200 }, empty));
    const thzProps = computeBasicChemistry(thiazole);
    expect(thzProps.formula).toBe('C₃H₃NS');
    expect(thzProps.ringCount).toBe(1);
    expect(thzProps.valenceWarnings).toHaveLength(0);
  });

  it('flips selected region while inverting wedge<->dash bonds and clones selection for copy-paste', () => {
    const graph: MoleculeGraph = {
      atoms: [
        { id: 'a1', element: 'C', x: 100, y: 100, charge: 0 },
        { id: 'a2', element: 'O', x: 146, y: 100, charge: 0 },
      ],
      bonds: [{ id: 'b1', from: 'a1', to: 'a2', order: 1, stereo: 'wedge' }],
    };

    const flipped = flipAtoms(graph, new Set(['a1', 'a2']), 'horizontal');
    expect(flipped.atoms[0].x).toBeCloseTo(146, 5);
    expect(flipped.atoms[1].x).toBeCloseTo(100, 5);
    expect(flipped.bonds[0].stereo).toBe('dash');

    const { graph: pasted, pastedAtomIds, pastedBondIds } = cloneSelection(
      graph,
      graph.atoms,
      graph.bonds,
      { x: 40, y: 20 }
    );
    expect(pasted.atoms).toHaveLength(4);
    expect(pasted.bonds).toHaveLength(2);
    expect(pastedAtomIds.size).toBe(2);
    expect(pastedBondIds.size).toBe(1);
  });

  it('exports reaction arrows, reagent conditions, text notes, and stereo labels to SVG', () => {
    let g = smilesToGraph('CC(C)Cc1ccc([C@H](C)C(=O)O)cc1', '(S)-Ibuprofen');
    g = addAnnotation(g, {
      id: 'n1',
      type: 'arrow',
      x1: 500,
      y1: 280,
      x2: 590,
      y2: 280,
      labelAbove: 'Pd/C, H₂',
      labelBelow: 'EtOH, rt',
    });
    g = addAnnotation(g, { id: 'n2', type: 'plus', x: 470, y: 280 });
    g = addAnnotation(g, { id: 'n3', type: 'text', x: 545, y: 330, text: '92% yield' });

    const props = computeFullProperties(g);
    const svg = exportToSvgString(g, { stereoLabels: props.stereo });
    expect(svg).toContain('Pd/C, H₂');
    expect(svg).toContain('EtOH, rt');
    expect(svg).toContain('92% yield');
    expect(svg).toContain('(S)');
  });

  it('preserves chirality in Isomeric SMILES, during clean2DLayout (구조 정리), and across horizontal flips', () => {
    const sIbu = smilesToGraph('CC(C)Cc1ccc([C@H](C)C(=O)O)cc1', '(S)-Ibuprofen');
    const propsBefore = computeFullProperties(sIbu);
    expect(propsBefore.smiles).toMatch(/@/);
    expect(Object.values(propsBefore.stereo.atomStereo)).toContain('S');

    // Run clean2DLayout ('구조 정리') -> chirality & @ in SMILES MUST remain intact!
    const cleaned = clean2DLayout(sIbu);
    const propsAfterClean = computeFullProperties(cleaned);
    expect(propsAfterClean.smiles).toBe(propsBefore.smiles);
    expect(Object.values(propsAfterClean.stereo.atomStereo)).toContain('S');

    // Horizontal flip preserves (S) stereochemistry and isomeric SMILES!
    const flipped = flipAtoms(sIbu, new Set(sIbu.atoms.map((a) => a.id)), 'horizontal');
    const propsAfterFlip = computeFullProperties(flipped);
    expect(propsAfterFlip.smiles).toBe(propsBefore.smiles);
    expect(Object.values(propsAfterFlip.stereo.atomStereo)).toContain('S');

    // (E)-Resveratrol keeps /C=C/ in SMILES after clean2DLayout
    const eRes = smilesToGraph('Oc1ccc(/C=C/c2cc(O)cc(O)c2)cc1', '(E)-Resveratrol');
    const cleanedRes = clean2DLayout(eRes);
    const resProps = computeFullProperties(cleanedRes);
    expect(resProps.smiles).toContain('/C=C/');
    expect(Object.values(resProps.stereo.bondStereo)).toContain('E');
  });

  it('validates official CAS Registry Numbers with check-digit verification', () => {
    expect(isValidCasNumber('50-78-2')).toBe(true); // Aspirin
    expect(isValidCasNumber('51146-56-6')).toBe(true); // (S)-Ibuprofen
    expect(isValidCasNumber('15687-27-1')).toBe(true); // Racemic Ibuprofen
    expect(isValidCasNumber('50-78-3')).toBe(false); // Wrong check digit
    expect(isValidCasNumber('not-a-cas')).toBe(false);
  });

  it('keeps the initial junction vertex fixed while rotating rings/scaffolds with exact fixed bond length', () => {
    const empty: MoleculeGraph = { atoms: [], bonds: [] };
    const anchor = createRingDragAnchor('benzene', { x: 200, y: 200 }, empty);
    expect(anchor.mode).toBe('free');
    // Vertex 0 is pinned right at the clicked junction (200, 200)
    expect(anchor.basePreview.vertices[0].x).toBeCloseTo(200, 5);
    expect(anchor.basePreview.vertices[0].y).toBeCloseTo(200, 5);

    // Drag right (outward angle = 0°) -> vertex 0 MUST stay fixed at (200, 200) while ring swings right!
    const { preview } = computeRingDragPreview(
      'benzene',
      anchor,
      { x: 280, y: 200 },
      empty,
      false
    );
    expect(preview.vertices[0].x).toBeCloseTo(200, 5);
    expect(preview.vertices[0].y).toBeCloseTo(200, 5);
    // Center of ring moved right to (246, 200) -> opposite vertex 3 is at (292, 200)
    expect(preview.vertices[3].x).toBeCloseTo(292, 1);
    expect(preview.vertices[3].y).toBeCloseTo(200, 1);
    // EVERY single edge has exact fixed length = 46px
    for (const e of preview.edges) {
      const a = preview.vertices[e.from];
      const b = preview.vertices[e.to];
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(46, 3);
    }

    // Attaching Indole to an existing atom keeps that atom strictly fixed during drag rotation & preserves exact 46px edges
    const chain: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 100, y: 200, charge: 0 },
        { id: 'c1', element: 'C', x: 146, y: 200, charge: 0 },
      ],
      bonds: [{ id: 'b1', from: 'c0', to: 'c1', order: 1, stereo: 'none' }],
    };
    const indAnchor = createRingDragAnchor('indole', { x: 146, y: 200 }, chain);
    expect(indAnchor.mode).toBe('atom');
    expect(indAnchor.atomId).toBe('c1');
    const { preview: indRot } = computeRingDragPreview('indole', indAnchor, { x: 146, y: 120 }, chain, false);
    expect(indRot.vertices[0].x).toBeCloseTo(146, 5);
    expect(indRot.vertices[0].y).toBeCloseTo(200, 5);
    expect(indRot.vertices[0].mergedAtomId).toBe('c1');
    for (const e of indRot.edges) {
      const a = indRot.vertices[e.from];
      const b = indRot.vertices[e.to];
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(46, 2);
    }

    // Attaching Pyridine to an existing Carbon atom preserves the N heteroatom!
    const pyAnchor = createRingDragAnchor('pyridine', { x: 146, y: 200 }, chain);
    const withPy = applyRingPreview(chain, pyAnchor.basePreview);
    expect(withPy.atoms.some((a) => a.element === 'N')).toBe(true);

    // Fusing onto an existing 60px bond adapts ring edge length to 60px to incorporate both atoms
    const stretched: MoleculeGraph = {
      atoms: [
        { id: 's0', element: 'C', x: 100, y: 100, charge: 0 },
        { id: 's1', element: 'C', x: 160, y: 100, charge: 0 },
      ],
      bonds: [{ id: 'sb1', from: 's0', to: 's1', order: 1, stereo: 'none' }],
    };
    const fused = computeRingPlacement('benzene', { x: 130, y: 100 }, stretched);
    const edgeLen = Math.hypot(
      fused.vertices[2].x - fused.vertices[1].x,
      fused.vertices[2].y - fused.vertices[1].y
    );
    expect(edgeLen).toBeCloseTo(60, 1);
  });

  it('selects atoms accurately inside concave and convex freehand lasso polygons', () => {
    // Concave L-shaped polygon
    const lPoly = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 40 },
      { x: 40, y: 40 },
      { x: 40, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(isPointInPolygon({ x: 20, y: 20 }, lPoly)).toBe(true);
    expect(isPointInPolygon({ x: 20, y: 80 }, lPoly)).toBe(true);
    expect(isPointInPolygon({ x: 80, y: 20 }, lPoly)).toBe(true);
    // Point in the concave cutout outside L-shape must be false!
    expect(isPointInPolygon({ x: 70, y: 70 }, lPoly)).toBe(false);
    expect(isPointInPolygon({ x: -10, y: 50 }, lPoly)).toBe(false);
  });

  it('splits disconnected molecules left-to-right and computes independent properties for each', () => {
    // Place Indole on the right (x=520) first, then Benzene on the left (x=150)
    let multi: MoleculeGraph = { atoms: [], bonds: [] };
    multi = applyRingPreview(multi, computeRingPlacement('indole', { x: 520, y: 200 }, multi));
    multi = applyRingPreview(multi, computeRingPlacement('benzene', { x: 150, y: 200 }, multi));

    const parts = splitConnectedMolecules(multi);
    expect(parts).toHaveLength(2);

    const entries = computeMultiMoleculeProperties(multi);
    expect(entries).toHaveLength(2);

    // Left-to-right sorting: #1 = Benzene (left), #2 = Indole (right)
    expect(entries[0].index).toBe(1);
    expect(entries[0].properties.formula).toBe('C₆H₆');
    expect(entries[0].properties.molecularWeight).toBeCloseTo(78.11, 1);
    expect(entries[0].atomIds).toHaveLength(6);
    expect(entries[0].properties.valenceWarnings).toHaveLength(0);

    expect(entries[1].index).toBe(2);
    expect(entries[1].properties.formula).toBe('C₈H₇N');
    expect(entries[1].properties.molecularWeight).toBeCloseTo(117.15, 1);
    expect(entries[1].atomIds).toHaveLength(9);
    expect(entries[1].properties.valenceWarnings).toHaveLength(0);
  });

  it('prunes newly-orphaned skeletal carbons (no ghost CH4) and sweeps cleanly without skipping on fast drags', () => {
    // 1. Deleting the single bond of ethane (C-C) removes both orphaned carbons (0 ghost CH4 left!)
    const ethane: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 100, y: 100, charge: 0 },
        { id: 'c1', element: 'C', x: 146, y: 100, charge: 0 },
      ],
      bonds: [{ id: 'b1', from: 'c0', to: 'c1', order: 1, stereo: 'none' }],
    };
    const afterBondDelete = deleteAtomsAndBonds(ethane, new Set(), new Set(['b1']));
    expect(afterBondDelete.atoms).toHaveLength(0);
    expect(afterBondDelete.bonds).toHaveLength(0);

    // 2. Deleting one carbon of ethane also prunes its orphaned partner (no ghost CH4!)
    const afterAtomDelete = eraseAtomSmart(ethane, 'c1');
    expect(afterAtomDelete.atoms).toHaveLength(0);
    expect(afterAtomDelete.bonds).toHaveLength(0);

    // 3. Fast single-segment swipe across a terminal OH and its bond (C-OH) leaves 0 atoms (no CH4!)
    const methanol: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 100, y: 100, charge: 0 },
        { id: 'o1', element: 'O', x: 146, y: 100, charge: 0 },
      ],
      bonds: [{ id: 'b1', from: 'c0', to: 'o1', order: 1, stereo: 'none' }],
    };
    const protectedIds = new Set<string>();
    const sweepRes = eraseAlongSegment(methanol, { x: 80, y: 100 }, { x: 170, y: 100 }, protectedIds);
    expect(sweepRes.didErase).toBe(true);
    expect(sweepRes.nextGraph.atoms).toHaveLength(0);
    expect(sweepRes.nextGraph.bonds).toHaveLength(0);

    // 4. Sweeping over a standalone isolated CH4 immediately deletes it
    const methane: MoleculeGraph = {
      atoms: [{ id: 'm0', element: 'C', x: 200, y: 200, charge: 0 }],
      bonds: [],
    };
    const ch4Res = eraseAlongSegment(methane, { x: 150, y: 200 }, { x: 260, y: 200 }, new Set());
    expect(ch4Res.didErase).toBe(true);
    expect(ch4Res.nextGraph.atoms).toHaveLength(0);

    // 5. Fast multi-pass zigzag sweep across a Benzene ring removes every atom & bond completely
    let benz: MoleculeGraph = { atoms: [], bonds: [] };
    benz = applyRingPreview(benz, computeRingPlacement('benzene', { x: 300, y: 300 }, benz));
    const xs = benz.atoms.map((a) => a.x);
    const ys = benz.atoms.map((a) => a.y);
    const minX = Math.min(...xs) - 20;
    const maxX = Math.max(...xs) + 20;
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const midY = (minY + maxY) / 2;

    const benzProt = new Set<string>();
    let cur = benz;
    cur = eraseAlongSegment(cur, { x: minX, y: minY + 12 }, { x: maxX, y: minY + 12 }, benzProt).nextGraph;
    cur = eraseAlongSegment(cur, { x: maxX, y: minY + 12 }, { x: minX, y: midY }, benzProt).nextGraph;
    cur = eraseAlongSegment(cur, { x: minX, y: midY }, { x: maxX, y: maxY - 12 }, benzProt).nextGraph;
    cur = eraseAlongSegment(cur, { x: maxX, y: maxY - 12 }, { x: minX, y: maxY - 12 }, benzProt).nextGraph;
    expect(cur.atoms).toHaveLength(0);
    expect(cur.bonds).toHaveLength(0);
  });

  it('cleans 2D coordinates for ONLY the selected region without moving unselected molecules', () => {
    // Two disconnected molecules: distorted triangle on left + benzene on right
    let multi: MoleculeGraph = {
      atoms: [
        { id: 't0', element: 'C', x: 100, y: 200, charge: 0 },
        { id: 't1', element: 'C', x: 195, y: 205, charge: 0 },
        { id: 't2', element: 'C', x: 130, y: 270, charge: 0 },
      ],
      bonds: [
        { id: 'tb1', from: 't0', to: 't1', order: 1, stereo: 'none' },
        { id: 'tb2', from: 't1', to: 't2', order: 1, stereo: 'none' },
        { id: 'tb3', from: 't2', to: 't0', order: 1, stereo: 'none' },
      ],
    };
    const benzStart = multi.atoms.length;
    multi = applyRingPreview(multi, computeRingPlacement('benzene', { x: 480, y: 240 }, multi));
    const benzBefore = multi.atoms.slice(benzStart).map((a) => ({ id: a.id, x: a.x, y: a.y }));

    // Select ONLY the left distorted triangle and run cleanSelected2DLayout
    const cleaned = cleanSelected2DLayout(multi, new Set(['t0', 't1', 't2']));

    // Unselected benzene atoms MUST stay at their exact original coordinates
    for (const prev of benzBefore) {
      const after = cleaned.atoms.find((a) => a.id === prev.id)!;
      expect(after.x).toBeCloseTo(prev.x, 5);
      expect(after.y).toBeCloseTo(prev.y, 5);
    }

    // Selected triangle should now have uniform equilateral bond lengths (~46px)
    const a0 = cleaned.atoms.find((a) => a.id === 't0')!;
    const a1 = cleaned.atoms.find((a) => a.id === 't1')!;
    const a2 = cleaned.atoms.find((a) => a.id === 't2')!;
    const d01 = Math.hypot(a1.x - a0.x, a1.y - a0.y);
    const d12 = Math.hypot(a2.x - a1.x, a2.y - a1.y);
    const d20 = Math.hypot(a0.x - a2.x, a0.y - a2.y);
    expect(d01).toBeCloseTo(d12, 1);
    expect(d12).toBeCloseTo(d20, 1);
  });

  it('centers bonded atom on vertex (N in NH2/H2N, O in OMe/MeO) and recognizes typed chemical formulas', () => {
    // 1. Horizontal chain: left(0,0) - center(46,0) - right(92,0)
    const base: MoleculeGraph = {
      atoms: [
        { id: 'left', element: 'C', x: 0, y: 0, charge: 0 },
        { id: 'mid', element: 'C', x: 46, y: 0, charge: 0 },
        { id: 'right', element: 'C', x: 92, y: 0, charge: 0 },
      ],
      bonds: [
        { id: 'b1', from: 'left', to: 'mid', order: 1, stereo: 'none' },
        { id: 'b2', from: 'mid', to: 'right', order: 1, stereo: 'none' },
      ],
    };

    // Type "OMe" on RIGHT atom (bond approaches from left) -> displays "OMe" with O centered on x=92 (textAnchor='start')
    const rOme = applyAtomFormula(base, 'right', 'OMe');
    expect(rOme.recognized).toBe(true);
    const rightLbl = getAtomRenderLabel(rOme.graph.atoms[2], rOme.graph, true);
    expect(rightLbl.text).toBe('OMe');
    expect(rightLbl.textAnchor).toBe('start');
    expect(rightLbl.textOffsetX).toBeLessThan(0); // Starts half an 'O' left of atom.x so 'O' is centered on atom.x!
    expect(rightLbl.boxCenterOffsetX).toBeGreaterThan(0);

    // Type "OMe" on LEFT atom (bond approaches from right) -> displays "MeO" with O centered on x=0 (textAnchor='end')
    const lOme = applyAtomFormula(base, 'left', 'OMe');
    expect(lOme.recognized).toBe(true);
    const leftLbl = getAtomRenderLabel(lOme.graph.atoms[0], lOme.graph, true);
    expect(leftLbl.text).toBe('MeO');
    expect(leftLbl.textAnchor).toBe('end');
    expect(leftLbl.textOffsetX).toBeGreaterThan(0); // Ends half an 'O' right of atom.x so 'O' is centered on atom.x!
    expect(leftLbl.boxCenterOffsetX).toBeLessThan(0);

    // Type "NH2" on RIGHT atom -> "NH₂" anchored on N (textAnchor='start'); on LEFT atom -> "H₂N" anchored on N (textAnchor='end')
    const rNh2 = applyAtomFormula(base, 'right', 'NH2');
    const rNh2Lbl = getAtomRenderLabel(rNh2.graph.atoms[2], rNh2.graph, true);
    expect(rNh2Lbl.text).toBe('NH₂');
    expect(rNh2Lbl.textAnchor).toBe('start');

    const lNh2 = applyAtomFormula(base, 'left', 'NH2');
    const lNh2Lbl = getAtomRenderLabel(lNh2.graph.atoms[0], lNh2.graph, true);
    expect(lNh2Lbl.text).toBe('H₂N');
    expect(lNh2Lbl.textAnchor).toBe('end');

    // Formula parser recognizes common organic groups, charges, and rejects non-chemical prose
    expect(parseAtomFormulaInput('MeO')).toEqual({ kind: 'group', groupId: 'OMe' });
    expect(parseAtomFormulaInput('Et')).toEqual({ kind: 'group', groupId: 'Et' });
    expect(parseAtomFormulaInput('O-')).toEqual({ kind: 'element', element: 'O', charge: -1, showLabel: undefined });
    expect(parseAtomFormulaInput('NH3+')).toEqual({ kind: 'element', element: 'N', charge: 1, showLabel: undefined });
    expect(parseAtomFormulaInput('85% yield')).toBeNull();

    // Formula + MW of Anisole created by typing "OMe" on a benzene substituent = C7H8O (108.14)
    let anisole: MoleculeGraph = { atoms: [], bonds: [] };
    anisole = applyRingPreview(anisole, computeRingPlacement('benzene', { x: 200, y: 200 }, anisole));
    const v0 = anisole.atoms[0];
    anisole = addOrUpdateBond(
      anisole,
      { atomId: v0.id, point: { x: v0.x, y: v0.y } },
      { point: { x: v0.x + 46, y: v0.y } },
      1
    );
    const tip = anisole.atoms[anisole.atoms.length - 1];
    anisole = applyAtomFormula(anisole, tip.id, 'OMe').graph;
    const props = computeBasicChemistry(anisole);
    expect(props.formula).toBe('C₇H₈O');
    expect(props.molecularWeight).toBeCloseTo(108.14, 1);
  });

  it('evaluates each Lipinski Rule of 5 criterion individually as Pass or Fail', () => {
    // Octadecane (C18H38): MW=254.49 (Pass), cLogP>5 (Fail), HBD=0 (Pass), HBA=0 (Pass) -> 1 violation
    const octadecane = smilesToGraph('CCCCCCCCCCCCCCCCCC', 'Octadecane');
    const octProps = computeFullProperties(octadecane);
    const octRules = evaluateLipinskiRules(octProps);
    expect(octRules).toHaveLength(4);
    expect(octProps.lipinskiViolations).toBe(1);
    expect(octRules.find((r) => r.key === 'mw')?.passed).toBe(true);
    expect(octRules.find((r) => r.key === 'clogp')?.passed).toBe(false);
    expect(octRules.find((r) => r.key === 'hbd')?.passed).toBe(true);
    expect(octRules.find((r) => r.key === 'hba')?.passed).toBe(true);

    // Aspirin: all 4 rules Pass -> 0 violations
    const aspirin = smilesToGraph('CC(=O)Oc1ccccc1C(=O)O', 'Aspirin');
    const aspProps = computeFullProperties(aspirin);
    const aspRules = evaluateLipinskiRules(aspProps);
    expect(aspProps.lipinskiViolations).toBe(0);
    expect(aspRules.every((r) => r.passed)).toBe(true);
  });

  it('places cyclobutane, cyclooctane, and bicyclic scaffolds strictly upright (zero tilt) by default', () => {
    const empty: MoleculeGraph = { atoms: [], bonds: [] };

    // Cyclobutane (4-ring): top edge v0->v1 is strictly horizontal (y0 === y1), right edge v1->v2 strictly vertical (x1 === x2)
    const sq = computeRingPlacement('cyclobutane', { x: 200, y: 200 }, empty);
    expect(sq.vertices[0].y).toBeCloseTo(sq.vertices[1].y, 4);
    expect(sq.vertices[1].x).toBeCloseTo(sq.vertices[2].x, 4);

    // Cyclooctane (8-ring): top edge v0->v1 is strictly horizontal (y0 === y1)
    const oct = computeRingPlacement('cyclooctane', { x: 200, y: 200 }, empty);
    expect(oct.vertices[0].y).toBeCloseTo(oct.vertices[1].y, 4);

    // Indole, Naphthalene, Quinoline: left outer edge (v0->v5) & shared edge (v2->v3) are strictly vertical!
    for (const id of ['indole', 'naphthalene', 'quinoline'] as const) {
      const bi = computeRingPlacement(id, { x: 200, y: 200 }, empty);
      expect(bi.vertices[0].x).toBeCloseTo(bi.vertices[5].x, 4);
      expect(bi.vertices[2].x).toBeCloseTo(bi.vertices[3].x, 4);
      expect(bi.vertices[2].y).toBeCloseTo(bi.vertices[0].y, 4);
    }
  });

  it('parses ChemDraw CDXML clipboard XML into an accurate MoleculeGraph', () => {
    const sampleCdxml = `<?xml version="1.0" encoding="UTF-8" ?>
<CDXML>
  <page id="1">
    <fragment id="2">
      <n id="3" p="100 100" />
      <n id="4" p="114.4 100" />
      <n id="5" p="121.6 87.53" Element="8" />
      <b id="6" B="3" E="4" Order="1" />
      <b id="7" B="4" E="5" Order="2" />
    </fragment>
  </page>
</CDXML>`;
    const parsed = fromCdxml(sampleCdxml);
    expect(parsed.atoms).toHaveLength(3);
    expect(parsed.bonds).toHaveLength(2);
    expect(parsed.atoms[2].element).toBe('O');
    expect(parsed.bonds[1].order).toBe(2);
    expect(computeBasicChemistry(parsed).formula).toBe('C₂H₄O');
  });

  it('aligns attached ring/scaffold centroid along single-bond continuation ray and chain virtual sprout ray', () => {
    // 1. Single bond pointing right (0°): c0(100,200) -> c1(146,200)
    const singleBond: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 100, y: 200, charge: 0 },
        { id: 'c1', element: 'C', x: 146, y: 200, charge: 0 },
      ],
      bonds: [{ id: 'b1', from: 'c0', to: 'c1', order: 1, stereo: 'none' }],
    };

    // Attach Benzene to c1 -> centroid MUST sit directly on the horizontal extension ray y=200, x > 146!
    const benzOnBond = computeRingPlacement('benzene', { x: 146, y: 200 }, singleBond);
    const benzCx = benzOnBond.vertices.reduce((s, v) => s + v.x, 0) / 6;
    const benzCy = benzOnBond.vertices.reduce((s, v) => s + v.y, 0) / 6;
    expect(benzCx).toBeGreaterThan(146);
    expect(benzCy).toBeCloseTo(200, 4);

    // Attach Indole (bicyclic scaffold) to c1 -> centroid of DIRECTLY ATTACHED 6-ring (v0..v5) sits on y=200, x > 146!
    const indOnBond = computeRingPlacement('indole', { x: 146, y: 200 }, singleBond);
    const indR1Cx = indOnBond.vertices.slice(0, 6).reduce((s, v) => s + v.x, 0) / 6;
    const indR1Cy = indOnBond.vertices.slice(0, 6).reduce((s, v) => s + v.y, 0) / 6;
    expect(indR1Cx).toBeGreaterThan(146);
    expect(indR1Cy).toBeCloseTo(200, 4);

    // 2. Carbon chain vertex c1 (120° inverted V): c0(100,223) - c1(140,200) - c2(180,223)
    //    Virtual single bond from c1 points straight UP (x=140, y < 200).
    const chainVertex: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 100, y: 223, charge: 0 },
        { id: 'c1', element: 'C', x: 140, y: 200, charge: 0 },
        { id: 'c2', element: 'C', x: 180, y: 223, charge: 0 },
      ],
      bonds: [
        { id: 'b1', from: 'c0', to: 'c1', order: 1, stereo: 'none' },
        { id: 'b2', from: 'c1', to: 'c2', order: 1, stereo: 'none' },
      ],
    };

    // Attach Cyclopentane to c1 -> centroid MUST sit directly on vertical upward ray x=140, y < 200!
    const pentOnChain = computeRingPlacement('cyclopentane', { x: 140, y: 200 }, chainVertex);
    const pentCx = pentOnChain.vertices.reduce((s, v) => s + v.x, 0) / 5;
    const pentCy = pentOnChain.vertices.reduce((s, v) => s + v.y, 0) / 5;
    expect(pentCx).toBeCloseTo(140, 4);
    expect(pentCy).toBeLessThan(200);

    // Attach Quinoline to c1 -> centroid of DIRECTLY ATTACHED 6-ring (v0..v5) sits directly on x=140, y < 200!
    const quinOnChain = computeRingPlacement('quinoline', { x: 140, y: 200 }, chainVertex);
    const quinR1Cx = quinOnChain.vertices.slice(0, 6).reduce((s, v) => s + v.x, 0) / 6;
    const quinR1Cy = quinOnChain.vertices.slice(0, 6).reduce((s, v) => s + v.y, 0) / 6;
    expect(quinR1Cx).toBeCloseTo(140, 4);
    expect(quinR1Cy).toBeLessThan(200);
  });

  it('detects chiral centers (both flat and wedge/dash assigned) and renders asterisk (*) in SVG export when enabled', () => {
    const flatIbuprofen = smilesToGraph('CC(C)Cc1ccc(C(C)C(=O)O)cc1', 'Ibuprofen');
    const flatProps = computeFullProperties(flatIbuprofen);
    expect(flatProps.stereo.chiralAtomIds).toHaveLength(1);
    expect(Object.keys(flatProps.stereo.atomStereo)).toHaveLength(0);

    const sIbuprofen = smilesToGraph('CC(C)Cc1ccc([C@H](C)C(=O)O)cc1', '(S)-Ibuprofen');
    const sProps = computeFullProperties(sIbuprofen);
    expect(sProps.stereo.chiralAtomIds).toHaveLength(1);
    expect(Object.values(sProps.stereo.atomStereo)).toContain('S');

    const tartaric = smilesToGraph('O=C(O)C(O)C(O)C(=O)O', 'Tartaric Acid');
    expect(computeFullProperties(tartaric).stereo.chiralAtomIds).toHaveLength(2);

    const aspirin = smilesToGraph('CC(=O)Oc1ccccc1C(=O)O', 'Aspirin');
    expect(computeFullProperties(aspirin).stereo.chiralAtomIds).toHaveLength(0);

    const svgOff = exportToSvgString(flatIbuprofen, {
      stereoLabels: flatProps.stereo,
      showChiralAsterisks: false,
    });
    expect(svgOff).not.toContain('>*</text>');

    const svgOn = exportToSvgString(flatIbuprofen, {
      stereoLabels: flatProps.stereo,
      showChiralAsterisks: true,
    });
    expect(svgOn).toContain('>*</text>');
  });

  it('renders symmetric miter-joined double bonds at chain bends while keeping in-chain alkenes continuous', () => {
    // 1. Carbonyl C=O perpendicular to a 120° bend: cLeft(100,223) - cMid(140,200) - oRight(180,223) with cMid=oTop(140,154)
    const carbonyl: MoleculeGraph = {
      atoms: [
        { id: 'cLeft', element: 'C', x: 100, y: 223, charge: 0 },
        { id: 'cMid', element: 'C', x: 140, y: 200, charge: 0 },
        { id: 'oRight', element: 'O', x: 180, y: 223, charge: 0 },
        { id: 'oTop', element: 'O', x: 140, y: 154, charge: 0 },
      ],
      bonds: [
        { id: 'b1', from: 'cLeft', to: 'cMid', order: 1, stereo: 'none' },
        { id: 'b2', from: 'cMid', to: 'oRight', order: 1, stereo: 'none' },
        { id: 'bCO', from: 'cMid', to: 'oTop', order: 2, stereo: 'none' },
      ],
    };

    const coPrims = computeBondPrimitives(
      carbonyl.bonds[2],
      carbonyl.atoms[1],
      carbonyl.atoms[3],
      getAtomRenderLabel(carbonyl.atoms[1], carbonyl, true),
      getAtomRenderLabel(carbonyl.atoms[3], carbonyl, true),
      new Map(),
      carbonyl
    );
    expect(coPrims.lines).toHaveLength(2);
    const [l0, l1] = coPrims.lines;
    // Strictly symmetric around vertex x=140: one line at 140 - 2.6, the other at 140 + 2.6
    expect((l0.x1 + l1.x1) / 2).toBeCloseTo(140, 4);
    expect((l0.x2 + l1.x2) / 2).toBeCloseTo(140, 4);
    expect(Math.abs(l0.x1 - l1.x1)).toBeCloseTo(5.2, 2);
    // Both parallel lines miter cleanly DOWN to touch the 120° single bonds (y1 > 200, symmetric)
    expect(l0.y1).toBeCloseTo(l1.y1, 4);
    expect(l0.y1).toBeGreaterThan(200.5);

    // 2. In-chain propene: c0(100,223) - c1(140,200) = c2(180,223) -> line 0 stays on the main bond axis (continuous)
    const propene: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 100, y: 223, charge: 0 },
        { id: 'c1', element: 'C', x: 140, y: 200, charge: 0 },
        { id: 'c2', element: 'C', x: 180, y: 223, charge: 0 },
      ],
      bonds: [
        { id: 'b1', from: 'c0', to: 'c1', order: 1, stereo: 'none' },
        { id: 'b2', from: 'c1', to: 'c2', order: 2, stereo: 'none' },
      ],
    };
    const alkenePrims = computeBondPrimitives(
      propene.bonds[1],
      propene.atoms[1],
      propene.atoms[2],
      getAtomRenderLabel(propene.atoms[1], propene, true),
      getAtomRenderLabel(propene.atoms[2], propene, true),
      new Map(),
      propene
    );
    expect(alkenePrims.lines).toHaveLength(2);
    expect(alkenePrims.lines[0].x1).toBeCloseTo(140, 4);
    expect(alkenePrims.lines[0].y1).toBeCloseTo(200, 4);
  });

  it('cleans each disconnected molecule independently in place around its own centroid when nothing is selected', () => {
    // Two disconnected distorted molecules placed far apart: left triangle (~x=130) & right square (~x=540)
    const twoDistorted: MoleculeGraph = {
      atoms: [
        { id: 'a0', element: 'C', x: 100, y: 200, charge: 0 },
        { id: 'a1', element: 'C', x: 185, y: 208, charge: 0 },
        { id: 'a2', element: 'C', x: 125, y: 268, charge: 0 },
        { id: 'b0', element: 'C', x: 500, y: 310, charge: 0 },
        { id: 'b1', element: 'C', x: 590, y: 315, charge: 0 },
        { id: 'b2', element: 'C', x: 580, y: 390, charge: 0 },
        { id: 'b3', element: 'C', x: 505, y: 375, charge: 0 },
      ],
      bonds: [
        { id: 'ab1', from: 'a0', to: 'a1', order: 1, stereo: 'none' },
        { id: 'ab2', from: 'a1', to: 'a2', order: 1, stereo: 'none' },
        { id: 'ab3', from: 'a2', to: 'a0', order: 1, stereo: 'none' },
        { id: 'bb1', from: 'b0', to: 'b1', order: 1, stereo: 'none' },
        { id: 'bb2', from: 'b1', to: 'b2', order: 1, stereo: 'none' },
        { id: 'bb3', from: 'b2', to: 'b3', order: 1, stereo: 'none' },
        { id: 'bb4', from: 'b3', to: 'b0', order: 1, stereo: 'none' },
      ],
    };

    const leftBeforeCx = (100 + 185 + 125) / 3;
    const leftBeforeCy = (200 + 208 + 268) / 3;
    const rightBeforeCx = (500 + 590 + 580 + 505) / 4;
    const rightBeforeCy = (310 + 315 + 390 + 375) / 4;

    const cleaned = cleanAllMoleculesIndividually(twoDistorted);

    // Each molecule stays centered on its OWN original centroid (not repacked together!)
    const leftAfter = cleaned.atoms.filter((a) => a.id.startsWith('a'));
    const rightAfter = cleaned.atoms.filter((a) => a.id.startsWith('b'));
    const leftAfterCx = leftAfter.reduce((s, a) => s + a.x, 0) / leftAfter.length;
    const leftAfterCy = leftAfter.reduce((s, a) => s + a.y, 0) / leftAfter.length;
    const rightAfterCx = rightAfter.reduce((s, a) => s + a.x, 0) / rightAfter.length;
    const rightAfterCy = rightAfter.reduce((s, a) => s + a.y, 0) / rightAfter.length;

    expect(leftAfterCx).toBeCloseTo(leftBeforeCx, 2);
    expect(leftAfterCy).toBeCloseTo(leftBeforeCy, 2);
    expect(rightAfterCx).toBeCloseTo(rightBeforeCx, 2);
    expect(rightAfterCy).toBeCloseTo(rightBeforeCy, 2);

    // And each molecule's own bond lengths are now regularized (~equal within each ring)
    const [la0, la1, la2] = leftAfter;
    const ld01 = Math.hypot(la1.x - la0.x, la1.y - la0.y);
    const ld12 = Math.hypot(la2.x - la1.x, la2.y - la1.y);
    expect(ld01).toBeCloseTo(ld12, 1);

    const [rb0, rb1, rb2, rb3] = rightAfter;
    const rd01 = Math.hypot(rb1.x - rb0.x, rb1.y - rb0.y);
    const rd12 = Math.hypot(rb2.x - rb1.x, rb2.y - rb1.y);
    const rd23 = Math.hypot(rb3.x - rb2.x, rb3.y - rb2.y);
    expect(rd01).toBeCloseTo(rd12, 1);
    expect(rd12).toBeCloseTo(rd23, 1);
  });

  it('merges Shift+Drag selections via XOR (adds new, deselects already-selected) and keeps bond highlights strictly synced', () => {
    // Chain c0 - c1 - c2 - c3
    const chain: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 0, y: 0, charge: 0 },
        { id: 'c1', element: 'C', x: 46, y: 0, charge: 0 },
        { id: 'c2', element: 'C', x: 92, y: 0, charge: 0 },
        { id: 'c3', element: 'C', x: 138, y: 0, charge: 0 },
      ],
      bonds: [
        { id: 'b01', from: 'c0', to: 'c1', order: 1, stereo: 'none' },
        { id: 'b12', from: 'c1', to: 'c2', order: 1, stereo: 'none' },
        { id: 'b23', from: 'c2', to: 'c3', order: 1, stereo: 'none' },
      ],
    };

    // Initial selection: {c0, c1} -> bond {b01}
    const sel1 = mergeSelectionToggle(new Set(), new Set(['c0', 'c1']), false, chain);
    expect([...sel1.atoms]).toEqual(['c0', 'c1']);
    expect([...sel1.bonds]).toEqual(['b01']);

    // Shift+Drag over {c1, c2, c3}: c1 was already selected -> deselected; c2, c3 added!
    // Resulting atoms: {c0, c2, c3} -> ONLY bond b23 has both endpoints selected (b01 & b12 NOT highlighted!)
    const sel2 = mergeSelectionToggle(sel1.atoms, new Set(['c1', 'c2', 'c3']), true, chain);
    expect(sel2.atoms.has('c0')).toBe(true);
    expect(sel2.atoms.has('c1')).toBe(false);
    expect(sel2.atoms.has('c2')).toBe(true);
    expect(sel2.atoms.has('c3')).toBe(true);
    expect([...sel2.bonds]).toEqual(['b23']);

    // Shift+Click adds c1 back -> all 4 atoms selected -> all 3 bonds cleanly highlighted!
    const all4 = new Set([...sel2.atoms, 'c1']);
    const syncedBonds = deriveSelectedBonds(chain, all4);
    expect(syncedBonds.size).toBe(3);
  });

  it('applies custom color to selected atoms and bonds, exports colored SVG, and resets cleanly', () => {
    const ethanol: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 0, y: 0, charge: 0 },
        { id: 'c1', element: 'C', x: 46, y: 0, charge: 0 },
        { id: 'o2', element: 'O', x: 92, y: 0, charge: 0 },
      ],
      bonds: [
        { id: 'b01', from: 'c0', to: 'c1', order: 1, stereo: 'none' },
        { id: 'b12', from: 'c1', to: 'o2', order: 1, stereo: 'none' },
      ],
    };

    const colored = applySelectionColor(ethanol, new Set(['c1', 'o2']), new Set(['b12']), '#9333ea');
    expect(colored.atoms[0].color).toBeUndefined();
    expect(colored.atoms[1].color).toBe('#9333ea');
    expect(colored.atoms[2].color).toBe('#9333ea');
    expect(colored.bonds[0].color).toBeUndefined();
    expect(colored.bonds[1].color).toBe('#9333ea');

    const svg = exportToSvgString(colored);
    expect(svg).toContain('stroke="#9333ea"');
    expect(svg).toContain('fill="#9333ea"');

    const reset = applySelectionColor(colored, new Set(['c1', 'o2']), new Set(['b12']), undefined);
    expect(reset.atoms[2].color).toBeUndefined();
    expect(reset.bonds[1].color).toBeUndefined();
  });

  it('supports circled charges (⊕/⊖), radicals (•) with valence/H adjustment, and manual chiral center marks (*)', () => {
    let g: MoleculeGraph = {
      atoms: [
        { id: 'c0', element: 'C', x: 100, y: 100, charge: 0 },
        { id: 'c1', element: 'C', x: 146, y: 100, charge: 0 },
      ],
      bonds: [{ id: 'b1', from: 'c0', to: 'c1', order: 1, stereo: 'none' }],
    };

    // 1. Circled positive charge ⊕ on c0
    g = adjustAtomCharge(g, 'c0', 1, 'circled');
    expect(g.atoms[0].charge).toBe(1);
    expect(g.atoms[0].chargeStyle).toBe('circled');
    const lbl0 = getAtomRenderLabel(g.atoms[0], g, true);
    const deco0 = computeAtomSymbolDecorations(g.atoms[0], lbl0, g, true);
    expect(deco0.circledCharge?.text).toBe('+');

    // 2. Radical • on c1: reduces implicit H from 3 (CH3) to 2 (CH2•) -> overall C2H5+•
    g = toggleAtomRadical(g, 'c1');
    expect(g.atoms[1].radical).toBe(1);
    const basic = computeBasicChemistry(g);
    expect(basic.valenceWarnings).toHaveLength(0);
    // c0 (C+, 1 bond -> 2 H) + c1 (C•, 1 bond -> 2 H) = C2H4
    expect(basic.formula).toBe('C₂H₄');
    const deco1 = computeAtomSymbolDecorations(g.atoms[1], getAtomRenderLabel(g.atoms[1], g, true), g, true);
    expect(deco1.radicalDots).toHaveLength(1);

    // 3. Manual chiral mark * on c1 renders in SVG even when auto showChiralAsterisks=false
    g = toggleAtomChiralMark(g, 'c1');
    expect(g.atoms[1].chiralMark).toBe(true);
    const svg = exportToSvgString(g, { showChiralAsterisks: false });
    expect(svg).toContain('>+</text>');
    expect(svg).toContain('r="2.3"');
    expect(svg).toContain('>*</text>');
  });

  it('hits Korean and English text annotations accurately across their full rendered width for single-click editing', () => {
    const g = addAnnotation(
      { atoms: [], bonds: [] },
      { id: 't1', type: 'text', x: 200, y: 150, text: '반응 조건 테스트 85%' }
    );
    // Click near center and near the left/right edges of the Korean text label
    expect(findNearestAnnotation({ x: 200, y: 150 }, g.annotations)?.id).toBe('t1');
    expect(findNearestAnnotation({ x: 255, y: 152 }, g.annotations)?.id).toBe('t1');
    expect(findNearestAnnotation({ x: 145, y: 148 }, g.annotations)?.id).toBe('t1');
    // Far outside does not hit
    expect(findNearestAnnotation({ x: 400, y: 150 }, g.annotations)).toBeNull();
  });

  it('computes identical (R)/(S) CIP parity and Isomeric SMILES whether a wedge/dash bond is drawn outgoing or incoming to a chiral center', () => {
    // 2-butanol geometry: c0(0,0) - c1(46,0) - c2(69,-40) - c3(115,-40), c1 - o4(69,40)
    const atoms = [
      { id: 'c0', element: 'C', x: 0, y: 0, charge: 0 },
      { id: 'c1', element: 'C', x: 46, y: 0, charge: 0 },
      { id: 'c2', element: 'C', x: 69, y: -40, charge: 0 },
      { id: 'c3', element: 'C', x: 115, y: -40, charge: 0 },
      { id: 'o4', element: 'O', x: 69, y: 40, charge: 0 },
    ];
    const baseBonds = [
      { id: 'b12', from: 'c1', to: 'c2', order: 1 as const, stereo: 'none' as const },
      { id: 'b23', from: 'c2', to: 'c3', order: 1 as const, stereo: 'none' as const },
      { id: 'b14', from: 'c1', to: 'o4', order: 1 as const, stereo: 'none' as const },
    ];

    const wedgeOut: MoleculeGraph = {
      atoms,
      bonds: [{ id: 'b01', from: 'c1', to: 'c0', order: 1, stereo: 'wedge' }, ...baseBonds],
    };
    const wedgeIn: MoleculeGraph = {
      atoms,
      bonds: [{ id: 'b01', from: 'c0', to: 'c1', order: 1, stereo: 'wedge' }, ...baseBonds],
    };
    const dashOut: MoleculeGraph = {
      atoms,
      bonds: [{ id: 'b01', from: 'c1', to: 'c0', order: 1, stereo: 'dash' }, ...baseBonds],
    };
    const dashIn: MoleculeGraph = {
      atoms,
      bonds: [{ id: 'b01', from: 'c0', to: 'c1', order: 1, stereo: 'dash' }, ...baseBonds],
    };

    const pWedgeOut = computeFullProperties(wedgeOut);
    const pWedgeIn = computeFullProperties(wedgeIn);
    expect(pWedgeOut.stereo.atomStereo['c1']).toBeDefined();
    expect(pWedgeIn.stereo.atomStereo['c1']).toBe(pWedgeOut.stereo.atomStereo['c1']);
    expect(pWedgeIn.smiles).toBe(pWedgeOut.smiles);
    expect(pWedgeIn.smiles).toContain('@');

    const pDashOut = computeFullProperties(dashOut);
    const pDashIn = computeFullProperties(dashIn);
    expect(pDashOut.stereo.atomStereo['c1']).toBeDefined();
    expect(pDashOut.stereo.atomStereo['c1']).not.toBe(pWedgeOut.stereo.atomStereo['c1']);
    expect(pDashIn.stereo.atomStereo['c1']).toBe(pDashOut.stereo.atomStereo['c1']);
    expect(pDashIn.smiles).toBe(pDashOut.smiles);

    // Converting an incoming plain bond (c0 -> c1) to wedge automatically puts narrow tip at higher-degree c1
    const plainIn: MoleculeGraph = {
      atoms,
      bonds: [{ id: 'b01', from: 'c0', to: 'c1', order: 1, stereo: 'none' }, ...baseBonds],
    };
    const converted = cycleOrSetBond(plainIn, 'b01', 'wedge');
    expect(converted.bonds[0].from).toBe('c1');
    expect(converted.bonds[0].to).toBe('c0');
  });

  it('supports all 6 arrow styles (straight, dashed, curved x full/half head) with curved hit-testing and SVG export', () => {
    const styles = [
      'straight',
      'straight-half',
      'dashed',
      'dashed-half',
      'curved',
      'curved-half',
    ] as const;

    let g: MoleculeGraph = { atoms: [], bonds: [], annotations: [] };
    styles.forEach((st, idx) => {
      const y = 100 + idx * 50;
      const data = computeArrowRenderData(100, y, 200, y, st);
      if (st.startsWith('dashed')) expect(data.dashArray).toBeTruthy();
      else expect(data.dashArray).toBeUndefined();
      if (st.startsWith('curved')) {
        expect(data.shaftPath).toContain(' Q ');
        expect(data.ctrlPoint).toBeDefined();
      } else {
        expect(data.shaftPath).toContain(' L ');
      }
      g = addAnnotation(g, { id: `arr_${st}`, type: 'arrow', x1: 100, y1: y, x2: 200, y2: y, style: st });
    });

    // Half-head polygon differs from full-head polygon
    expect(computeArrowRenderData(100, 100, 200, 100, 'straight').headPolygon).not.toBe(
      computeArrowRenderData(100, 100, 200, 100, 'straight-half').headPolygon
    );
    expect(computeArrowRenderData(100, 100, 200, 100, 'curved').headPolygon).not.toBe(
      computeArrowRenderData(100, 100, 200, 100, 'curved-half').headPolygon
    );

    // Hit-test along the arched apex of the curved arrow (idx=4 -> y=300, apex bowed upward ~16px)
    const curvedData = computeArrowRenderData(100, 300, 200, 300, 'curved');
    expect(findNearestAnnotation({ x: curvedData.labelX, y: curvedData.labelY }, g.annotations)?.id).toBe(
      'arr_curved'
    );

    const svg = exportToSvgString(g);
    expect(svg).toContain('stroke-dasharray="5 4"');
    expect(svg).toContain(' Q ');
  });

  it('supports multiline text annotations with full-height hit-testing and SVG <tspan> line breaks', () => {
    const g = addAnnotation(
      { atoms: [], bonds: [] },
      { id: 'multi1', type: 'text', x: 200, y: 120, text: 'Step 1: Pd/C\nStep 2: H2\n95% yield' }
    );
    // Clicking on line 1 (y=120), line 2 (y=139), and line 3 (y=158) all hit the annotation!
    expect(findNearestAnnotation({ x: 200, y: 120 }, g.annotations)?.id).toBe('multi1');
    expect(findNearestAnnotation({ x: 200, y: 139 }, g.annotations)?.id).toBe('multi1');
    expect(findNearestAnnotation({ x: 200, y: 158 }, g.annotations)?.id).toBe('multi1');

    const svg = exportToSvgString(g);
    expect(svg).toContain('<tspan');
    expect(svg).toContain('y="125.00"');
    expect(svg).toContain('y="144.00"');
    expect(svg).toContain('y="163.00"');
    expect(svg).toContain('Step 1: Pd/C');
    expect(svg).toContain('95% yield');
  });

  it('renders flush-tip 4-point half-arrows and supports custom positive/negative curveOffset with hit-testing', () => {
    // 1. Half-head arrows use 4-point flush-bottom harpoon polygons seamlessly meeting the shaft
    for (const style of ['straight-half', 'dashed-half', 'curved-half'] as const) {
      const data = computeArrowRenderData(100, 200, 220, 200, style);
      const pts = data.headPolygon.trim().split(/\s+/);
      expect(pts).toHaveLength(4);
    }

    // 2. Custom curveOffset shifts the curved arrow apex accurately in both + and - directions
    const bowedUp = computeArrowRenderData(100, 200, 220, 200, 'curved', 80);
    const bowedDown = computeArrowRenderData(100, 200, 220, 200, 'curved', -80);
    // Midpoint y=200; curveOffset=+80 -> apex y = 200 - 40 = 160; curveOffset=-80 -> apex y = 200 + 40 = 240
    expect(bowedUp.labelY).toBeCloseTo(160, 1);
    expect(bowedDown.labelY).toBeCloseTo(240, 1);

    // 3. Hit-testing respects custom negative curveOffset
    const g = addAnnotation(
      { atoms: [], bonds: [] },
      { id: 'c_neg', type: 'arrow', x1: 100, y1: 200, x2: 220, y2: 200, style: 'curved-half', curveOffset: -80 }
    );
    expect(findNearestAnnotation({ x: 160, y: 240 }, g.annotations)?.id).toBe('c_neg');
    expect(findNearestAnnotation({ x: 160, y: 160 }, g.annotations)).toBeNull();
  });

  it('produces smooth mitered wedge/dash junctions and prevents C=O from poking backward into adjacent dash bonds', () => {
    // Carboxylic acid attached via dash bond: stereocenter(0,0) --dash--> C(23,40), C=O(0,80), C-OH(69,40)
    const graph: MoleculeGraph = {
      atoms: [
        { id: 'sc', element: 'C', x: 0, y: 0, charge: 0 },
        { id: 'r1', element: 'C', x: -46, y: 0, charge: 0 },
        { id: 'co_c', element: 'C', x: 23, y: 40, charge: 0 },
        { id: 'co_o', element: 'O', x: 0, y: 80, charge: 0 },
        { id: 'oh', element: 'O', x: 69, y: 40, charge: 0 },
      ],
      bonds: [
        { id: 'br', from: 'sc', to: 'r1', order: 1, stereo: 'none' },
        { id: 'bdash', from: 'sc', to: 'co_c', order: 1, stereo: 'dash' },
        { id: 'bco', from: 'co_c', to: 'co_o', order: 2, stereo: 'none' },
        { id: 'boh', from: 'co_c', to: 'oh', order: 1, stereo: 'none' },
      ],
    };

    const ringC = new Map();
    const lSc = getAtomRenderLabel(graph.atoms[0], graph, true);
    const lC = getAtomRenderLabel(graph.atoms[2], graph, true);
    const lO = getAtomRenderLabel(graph.atoms[3], graph, true);

    // 1. Dash bond stops with breathing margin before co_c(23,40) so last hash never collides with C(=O)OH
    const dashPrim = computeBondPrimitives(graph.bonds[1], graph.atoms[0], graph.atoms[2], lSc, lC, ringC, graph);
    expect(dashPrim.lines.length).toBeGreaterThanOrEqual(4);
    const lastHash = dashPrim.lines[dashPrim.lines.length - 1];
    const lastMid = { x: (lastHash.x1 + lastHash.x2) / 2, y: (lastHash.y1 + lastHash.y2) / 2 };
    expect(Math.hypot(lastMid.x - 23, lastMid.y - 40)).toBeGreaterThan(3.5);

    // 2. C=O double bond lines do NOT poke upward past co_c (y < 39.5) into the dash bond
    const coPrim = computeBondPrimitives(graph.bonds[2], graph.atoms[2], graph.atoms[3], lC, lO, ringC, graph);
    expect(coPrim.lines).toHaveLength(2);
    for (const ln of coPrim.lines) {
      expect(ln.y1).toBeGreaterThanOrEqual(38.0);
    }

    // 3. Wedge connecting into a multi-bond skeletal carbon uses a 5-point mitered polygon through the vertex
    const wedgeGraph: MoleculeGraph = {
      ...graph,
      bonds: graph.bonds.map((b) => (b.id === 'bdash' ? { ...b, stereo: 'wedge' as const } : b)),
    };
    const wedgePrim = computeBondPrimitives(
      wedgeGraph.bonds[1],
      wedgeGraph.atoms[0],
      wedgeGraph.atoms[2],
      lSc,
      lC,
      ringC,
      wedgeGraph
    );
    expect(wedgePrim.wedgePolygon).toBeDefined();
    expect(wedgePrim.wedgePolygon!.trim().split(/\s+/)).toHaveLength(5);
  });

  it('includes all 118 Periodic Table elements (H-Og) and supports inserting any element with accurate MW', () => {
    expect(PERIODIC_TABLE_ELEMENTS).toHaveLength(118);
    const zSet = new Set(PERIODIC_TABLE_ELEMENTS.map((e) => e.atomicNumber));
    expect(zSet.size).toBe(118);
    expect(ELEMENTS['H'].atomicNumber).toBe(1);
    expect(ELEMENTS['Pt'].atomicNumber).toBe(78);
    expect(ELEMENTS['Au'].atomicNumber).toBe(79);
    expect(ELEMENTS['U'].atomicNumber).toBe(92);
    expect(ELEMENTS['Og'].atomicNumber).toBe(118);

    // Insert Palladium & Platinum atoms and verify molecular weight & formula computation
    let g: MoleculeGraph = { atoms: [], bonds: [] };
    g = addIsolatedAtom(g, { x: 100, y: 100 }, 'Pt');
    const ptProps = computeBasicChemistry(g);
    expect(ptProps.formula).toBe('Pt');
    expect(ptProps.molecularWeight).toBeCloseTo(195.08, 1);

    let gAu: MoleculeGraph = { atoms: [], bonds: [] };
    gAu = addIsolatedAtom(gAu, { x: 100, y: 100 }, 'Au');
    expect(computeBasicChemistry(gAu).molecularWeight).toBeCloseTo(196.97, 1);
  });

  it('scales ONLY selected atoms and annotations independently in X and Y without affecting unselected objects', () => {
    const graph: MoleculeGraph = {
      atoms: [
        { id: 'a1', element: 'C', x: 100, y: 100, charge: 0 },
        { id: 'a2', element: 'C', x: 200, y: 100, charge: 0 },
        { id: 'u1', element: 'C', x: 400, y: 300, charge: 0 },
      ],
      bonds: [{ id: 'b1', from: 'a1', to: 'a2', order: 1, stereo: 'none' }],
      annotations: [
        { id: 'arr1', type: 'arrow', x1: 100, y1: 200, x2: 200, y2: 200, style: 'curved', curveOffset: 40 },
        { id: 'txt1', type: 'text', x: 150, y: 260, text: '텍스트 입력 테스트', fontSize: 13.5 },
        { id: 'arr2', type: 'arrow', x1: 400, y1: 400, x2: 500, y2: 400, style: 'straight' },
      ],
    };

    // Scale selected atoms (a1, a2) + selected arrow (arr1) + selected text (txt1) horizontally 2x and vertically 1.5x around (100, 100)
    const scaled = scaleSelection(
      graph,
      new Set(['a1', 'a2']),
      new Set(['arr1', 'txt1']),
      2.0,
      1.5,
      { x: 100, y: 100 }
    );

    // Selected atoms scaled accurately
    expect(scaled.atoms.find((a) => a.id === 'a1')!.x).toBeCloseTo(100, 4);
    expect(scaled.atoms.find((a) => a.id === 'a2')!.x).toBeCloseTo(300, 4);
    // Unselected atom untouched
    expect(scaled.atoms.find((a) => a.id === 'u1')!.x).toBeCloseTo(400, 4);
    expect(scaled.atoms.find((a) => a.id === 'u1')!.y).toBeCloseTo(300, 4);

    // Selected curved arrow stretched 2x horizontally & curveOffset scaled 1.5x vertically!
    const arr1 = scaled.annotations!.find((n) => n.id === 'arr1')!;
    expect(arr1.type === 'arrow' && arr1.x2).toBeCloseTo(300, 4);
    expect(arr1.type === 'arrow' && arr1.curveOffset).toBeCloseTo(60, 2);

    // Selected text fontSize scaled smoothly
    const txt1 = scaled.annotations!.find((n) => n.id === 'txt1')!;
    expect(txt1.type === 'text' && txt1.fontSize).toBeGreaterThan(20);

    // Unselected arrow untouched
    const arr2 = scaled.annotations!.find((n) => n.id === 'arr2')!;
    expect(arr2.type === 'arrow' && arr2.x2).toBeCloseTo(500, 4);

    // Coloring and deleting selected annotations works cleanly
    const colored = applySelectionColor(scaled, new Set(), new Set(), '#dc2626', new Set(['arr1']));
    expect(colored.annotations!.find((n) => n.id === 'arr1')!.color).toBe('#dc2626');
    const deleted = deleteSelection(colored, new Set(), new Set(), new Set(['arr1']));
    expect(deleted.annotations!.some((n) => n.id === 'arr1')).toBe(false);
    expect(deleted.annotations!.some((n) => n.id === 'arr2')).toBe(true);

    // Korean placeholder width estimation is wide enough so full placeholder never truncates
    const koBounds = estimateMultilineTextBounds('텍스트 입력 (예: 85% yield)');
    expect(koBounds.width).toBeGreaterThan(180);
  });

  it('supports free 2D curved arrow bending in any direction (curveOffset + curveShift) across render, hit-test, bounds, scale, flip, and SVG export', () => {
    // Horizontal arrow from (100, 200) to (220, 200): midpoint = (160, 200)
    // Suppose user drags curvature handle freely diagonally to (230, 140) (past x2 & upward!):
    // vx = +70, vy = -60 -> curveOffset = +120, curveShift = +140
    const ad = computeArrowRenderData(100, 200, 220, 200, 'curved-half', 120, 140);
    // Curve midpoint Q(0.5) MUST match the exact dragged 2D target (230, 140)!
    expect(ad.labelX).toBeCloseTo(230, 4);
    expect(ad.labelY).toBeCloseTo(140, 4);
    expect(ad.shaftPath).not.toContain('NaN');
    expect(ad.headPolygon).not.toContain('NaN');

    // Exact quadratic Bézier bounds extend beyond x2=220 because the curve bulges right to >=230
    const bb = computeQuadraticBezierBounds(
      { x: 100, y: 200 },
      ad.ctrlPoint!,
      { x: 220, y: 200 }
    );
    expect(bb.maxX).toBeGreaterThanOrEqual(230);
    expect(bb.minY).toBeLessThanOrEqual(140);

    // Hit-testing succeeds right at the shifted 2D midpoint (230, 140)
    const graph: MoleculeGraph = {
      atoms: [],
      bonds: [],
      annotations: [
        {
          id: 'arr_2d',
          type: 'arrow',
          x1: 100,
          y1: 200,
          x2: 220,
          y2: 200,
          style: 'curved-half',
          curveOffset: 120,
          curveShift: 140,
        },
      ],
    };
    expect(findNearestAnnotation({ x: 230, y: 140 }, graph.annotations)?.id).toBe('arr_2d');

    // Scaling preserves both curveOffset (scaled by sy) and curveShift (scaled by sx)
    const scaled = scaleSelection(graph, new Set(), new Set(['arr_2d']), 1.5, 2.0, { x: 160, y: 200 });
    const sArr = scaled.annotations![0];
    expect(sArr.type === 'arrow' && sArr.curveOffset).toBeCloseTo(240, 2);
    expect(sArr.type === 'arrow' && sArr.curveShift).toBeCloseTo(210, 2);

    // Horizontal flip mirrors the asymmetric curve cleanly (x-apex mirrors across centroid, y stays at 140)
    const flippedH = flipSelection(graph, new Set(), new Set(['arr_2d']), 'horizontal');
    const fhArr = flippedH.annotations![0];
    expect(fhArr.type).toBe('arrow');
    if (fhArr.type === 'arrow') {
      const fhData = computeArrowRenderData(
        fhArr.x1,
        fhArr.y1,
        fhArr.x2,
        fhArr.y2,
        fhArr.style,
        fhArr.curveOffset,
        fhArr.curveShift
      );
      expect(fhData.labelY).toBeCloseTo(140, 2);
      // Since x1,x2 swapped horizontally, the bulge should now be shifted toward the new left end (fhArr.x2)
      expect(fhData.labelX).toBeLessThan((fhArr.x1 + fhArr.x2) / 2);
    }

    // SVG export outputs valid SVG without NaN
    const svg = exportToSvgString(graph);
    expect(svg).toContain('<path');
    expect(svg).not.toContain('NaN');
  });

  it('keeps all rings strictly regular and clash-free after smilesToGraph & clean2DLayout on bulky trityl/quaternary molecules while preserving (R)/(S) stereochemistry', () => {
    const cases: Array<{ name: string; smiles: string; expectedStereo?: 'R' | 'S' }> = [
      {
        name: 'Boc-Cys(Mmt)-OH',
        smiles: 'COc1ccc(cc1)C(c2ccccc2)(c3ccccc3)SC[C@H](NC(=O)OC(C)(C)C)C(=O)O',
        expectedStereo: 'R',
      },
      { name: 'Trityl-Cl', smiles: 'ClC(c1ccccc1)(c2ccccc2)c3ccccc3' },
      { name: 'Tetraphenylmethane', smiles: 'c1ccc(cc1)C(c2ccccc2)(c3ccccc3)c4ccccc4' },
      { name: 'Ph3P=O', smiles: 'O=P(c1ccccc1)(c2ccccc2)c3ccccc3' },
      { name: 'Naphthyl-trityl', smiles: 'COc1ccc(cc1)C(c2cccc3ccccc23)(c4ccccc4)SC' },
      {
        name: 'DMT-dT',
        smiles: 'COc1ccc(C(OC[C@H]2O[C@H](C[C@@H]2O)n3cc(C)c(=O)[nH]c3=O)(c4ccccc4)c5ccc(OC)cc5)cc1',
      },
    ];

    for (const tc of cases) {
      const g = clean2DLayout(smilesToGraph(tc.smiles, tc.name));
      const pos = new Map(g.atoms.map((a) => [a.id, a]));
      const adj = new Map<string, string[]>();
      for (const a of g.atoms) adj.set(a.id, []);
      for (const b of g.bonds) {
        adj.get(b.from)!.push(b.to);
        adj.get(b.to)!.push(b.from);
      }

      // Check every 6-membered ring in the molecule has exact regular lengths and 120° interior angles
      const seen6 = new Set<string>();
      for (const b of g.bonds) {
        // BFS shortest cycle of length 6 containing b
        const parent = new Map<string, string | null>([[b.from, null]]);
        const q = [b.from];
        while (q.length > 0) {
          const u = q.shift()!;
          for (const v of adj.get(u)!) {
            if ((u === b.from && v === b.to) || (u === b.to && v === b.from)) continue;
            if (parent.has(v)) continue;
            parent.set(v, u);
            if (v === b.to) break;
            q.push(v);
          }
        }
        if (parent.has(b.to)) {
          const cyc: string[] = [];
          let cur: string | null = b.to;
          while (cur) {
            cyc.push(cur);
            cur = parent.get(cur) ?? null;
          }
          if (cyc.length === 6) {
            const sig = [...cyc].sort().join(',');
            if (seen6.has(sig)) continue;
            seen6.add(sig);
            const lens: number[] = [];
            for (let i = 0; i < 6; i++) {
              const pPrev = pos.get(cyc[(i + 5) % 6])!;
              const pCur = pos.get(cyc[i])!;
              const pNext = pos.get(cyc[(i + 1) % 6])!;
              lens.push(Math.hypot(pNext.x - pCur.x, pNext.y - pCur.y));
              const v1x = pPrev.x - pCur.x;
              const v1y = pPrev.y - pCur.y;
              const v2x = pNext.x - pCur.x;
              const v2y = pNext.y - pCur.y;
              const cosA = Math.max(
                -1,
                Math.min(1, (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y)))
              );
              const deg = (Math.acos(cosA) * 180) / Math.PI;
              expect(Math.abs(deg - 120)).toBeLessThan(0.5);
            }
            const avgL = lens.reduce((s, l) => s + l, 0) / 6;
            for (const l of lens) {
              expect(Math.abs(l - avgL) / avgL).toBeLessThan(0.01);
            }
          }
        }
      }
      expect(seen6.size).toBeGreaterThanOrEqual(3);

      // Verify zero severe atom-atom steric collisions
      const bonded = new Set(g.bonds.map((b) => (b.from < b.to ? `${b.from}|${b.to}` : `${b.to}|${b.from}`)));
      let minNonBonded = Infinity;
      for (let i = 0; i < g.atoms.length; i++) {
        for (let j = i + 1; j < g.atoms.length; j++) {
          const a = g.atoms[i];
          const b = g.atoms[j];
          const k = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
          if (bonded.has(k)) continue;
          minNonBonded = Math.min(minNonBonded, Math.hypot(a.x - b.x, a.y - b.y));
        }
      }
      expect(minNonBonded).toBeGreaterThan(28); // >= 0.66 * BOND_LENGTH (42px)

      if (tc.expectedStereo) {
        const props = computeFullProperties(g);
        expect(Object.values(props.stereo.atomStereo)).toContain(tc.expectedStereo);
      }
    }
  });

  it('separates overlapping disconnected molecules during cleanAllMoleculesIndividually and sorts molecules top-left to bottom-right', () => {
    // 1. Two disconnected molecules intentionally placed right on top of each other
    const m1 = smilesToGraph('c1ccccc1', 'Benzene1', { x: 300, y: 300 });
    const m2 = smilesToGraph('CCCC(=O)O', 'Butyric', { x: 310, y: 310 });
    const m2Atoms = m2.atoms.map((a) => ({ ...a, id: `m2_${a.id}` }));
    const m2Bonds = m2.bonds.map((b) => ({
      ...b,
      id: `m2_${b.id}`,
      from: `m2_${b.from}`,
      to: `m2_${b.to}`,
    }));
    const overlapping: MoleculeGraph = {
      atoms: [...m1.atoms, ...m2Atoms],
      bonds: [...m1.bonds, ...m2Bonds],
    };

    const cleaned = cleanAllMoleculesIndividually(overlapping);
    const parts = splitConnectedMolecules(cleaned);
    expect(parts).toHaveLength(2);
    // Compute min atom-to-atom distance between the two separated molecules: must be cleanly separated!
    let minInterDist = Infinity;
    for (const a of parts[0].atoms) {
      for (const b of parts[1].atoms) {
        minInterDist = Math.min(minInterDist, Math.hypot(a.x - b.x, a.y - b.y));
      }
    }
    expect(minInterDist).toBeGreaterThan(40);

    // 2. Top-left -> Top-right -> Bottom-left -> Bottom-right ordering on a 2x2 grid
    const gridGraph: MoleculeGraph = {
      atoms: [
        { id: 'br', element: 'Br', x: 500, y: 400, charge: 0 }, // Bottom-right -> #4
        { id: 'bl', element: 'Cl', x: 100, y: 410, charge: 0 }, // Bottom-left  -> #3
        { id: 'tr', element: 'N', x: 500, y: 110, charge: 0 },  // Top-right    -> #2
        { id: 'tl', element: 'O', x: 100, y: 100, charge: 0 },  // Top-left     -> #1
      ],
      bonds: [],
    };
    const ordered = splitConnectedMolecules(gridGraph);
    expect(ordered.map((m) => m.atoms[0].id)).toEqual(['tl', 'tr', 'bl', 'br']);
  });

  it('places (E)/(Z) labels strictly outside double bonds with custom stereoLabelOffsets and renders rich text (bold/italic/sup/sub) to SVG', () => {
    // 1. Vertical and tilted (E)-alkenes: computeEzLabelPos must stay >= 17px away from the double bond segment!
    const alkene = smilesToGraph('C/C=C/C', 'trans-2-butene');
    const dblBond = alkene.bonds.find((b) => b.order === 2)!;
    const atomMap = new Map(alkene.atoms.map((a) => [a.id, a]));
    const a1 = atomMap.get(dblBond.from)!;
    const a2 = atomMap.get(dblBond.to)!;
    const ezPos = computeEzLabelPos(dblBond, alkene)!;
    expect(distanceToSegment(ezPos, a1, a2)).toBeGreaterThanOrEqual(17);

    // Custom stereoLabelOffsets shifts rendered position in SVG export
    const shifted: MoleculeGraph = {
      ...alkene,
      stereoLabelOffsets: { [`ez:${dblBond.id}`]: { x: 25, y: -15 } },
      annotations: [
        {
          id: 'rt1',
          type: 'text',
          x: 200,
          y: 200,
          text: '<b>H<sub>2</sub>SO<sub>4</sub></b> (10<sup>-3</sup> <i>M</i>)',
          fontSize: 16,
        },
      ],
    };
    const props = computeFullProperties(shifted);
    const svg = exportToSvgString(shifted, { stereoLabels: props.stereo, showStereoLabels: true });
    expect(svg).toContain(`x="${(ezPos.x + 25).toFixed(2)}"`);

    // 2. Rich text parsing & SVG tspan output (bold, italic, superscript, subscript, font-size)
    const lines = parseRichTextLines('<b>H<sub>2</sub>SO<sub>4</sub></b> (10<sup>-3</sup> <i>M</i>)');
    expect(lines).toHaveLength(1);
    expect(stripRichTextTags('<b>H<sub>2</sub>SO<sub>4</sub></b>')).toBe('H2SO4');
    const spans = computeRichLineTspans(lines[0], 16);
    expect(spans.some((s) => s.text === '2' && s.bold && s.dy > 0)).toBe(true);
    expect(spans.some((s) => s.text === '-3' && s.dy < 0)).toBe(true);
    expect(spans.some((s) => s.text === 'M' && s.italic)).toBe(true);
    expect(svg).toContain('font-weight="700"');
    expect(svg).toContain('font-style="italic"');
    expect(svg).toContain('font-size="16.0"');
    expect(svg).toContain('dy="');
  });

  it('auto-formats chemical formulas with subscripted digits and superscripted charge/radical symbols', () => {
    expect(formatChemicalFormulaRichText('H2SO4')).toBe('H<sub>2</sub>SO<sub>4</sub>');
    expect(formatChemicalFormulaRichText('Ca(OH)2')).toBe('Ca(OH)<sub>2</sub>');
    expect(formatChemicalFormulaRichText('NH4+')).toBe('NH<sub>4</sub><sup>+</sup>');
    expect(formatChemicalFormulaRichText('OH-')).toBe('OH<sup>-</sup>');
    expect(formatChemicalFormulaRichText('BF4-')).toBe('BF<sub>4</sub><sup>-</sup>');
    expect(formatChemicalFormulaRichText('2 H2O')).toBe('2 H<sub>2</sub>O');
    expect(formatChemicalFormulaRichText('t-BuOH')).toBe('t-BuOH');
    expect(formatChemicalFormulaRichText('H2SO4 + NaOH')).toBe(
      'H<sub>2</sub>SO<sub>4</sub> + NaOH'
    );
    expect(formatChemicalFormulaRichText('<b>C6H12O6</b>\nNH4+')).toBe(
      '<b>C<sub>6</sub>H<sub>12</sub>O<sub>6</sub></b>\nNH<sub>4</sub><sup>+</sup>'
    );
  });

  it('builds privacy-first feedback reports omitting SMILES unless explicitly opted in', () => {
    const base = {
      category: 'bug' as const,
      summary: 'Ring layout check',
      description: 'Tested on aspirin',
      smiles: 'CC(=O)Oc1ccccc1C(=O)O',
      atomCount: 13,
      bondCount: 13,
      lang: 'ko' as const,
      userAgent: 'TestBrowser/1.0',
      viewport: '1280×800',
    };

    const privateMd = buildFeedbackMarkdown({ ...base, includeSmiles: false });
    expect(privateMd).toContain('[Bug Report] Ring layout check');
    expect(privateMd).not.toContain('CC(=O)Oc1ccccc1C(=O)O');

    const optInUrl = buildFeedbackIssueUrl({ ...base, includeSmiles: true });
    expect(optInUrl).toContain('https://github.com/sbtimlee-git/chemsketch/issues/new?');
    expect(optInUrl).toContain('labels=bug');
    expect(decodeURIComponent(optInUrl)).toContain('CC(=O)Oc1ccccc1C(=O)O');
  });

  it('embeds and restores lossless MoleculeGraph via Smart PNG (iTXt + transparent & white-flattened LSB) and Smart SVG metadata', () => {
    const complexGraph: MoleculeGraph = {
      name: 'SmartRoundTrip',
      atoms: [
        { id: 'a1', element: 'C', x: 100.25, y: 120.5, charge: 0, color: '#2563eb' },
        { id: 'a2', element: 'O', x: 146.25, y: 120.5, charge: -1, chargeStyle: 'circled' },
      ],
      bonds: [{ id: 'b1', from: 'a1', to: 'a2', order: 1, stereo: 'wedge', color: '#dc2626' }],
      annotations: [
        { id: 'n1', type: 'text', x: 123, y: 90, text: '<b>H<sub>2</sub>SO<sub>4</sub></b>', fontSize: 15 },
        { id: 'n2', type: 'arrow', x1: 180, y1: 120, x2: 260, y2: 120, style: 'curved', curveOffset: -30 },
      ],
      stereoLabelOffsets: { 'rs:a1': { x: 8, y: -12 } },
    };

    const payload = serializeSmartGraph(complexGraph);

    // 1. Layer 1: PNG iTXt chunk injection & extraction on minimal valid PNG (sig + IEND)
    const minimalPng = new Uint8Array([
      137, 80, 78, 71, 13, 10, 26, 10, // PNG signature
      0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130, // IEND chunk
    ]);
    const smartPng = injectPngMetadataChunk(minimalPng, payload);
    const extractedChunk = extractPngMetadataChunk(smartPng);
    expect(extractedChunk).toBe(payload);
    const fromChunk = deserializeSmartGraph(extractedChunk!);
    expect(fromChunk?.atoms).toHaveLength(2);
    expect(fromChunk?.atoms[0].color).toBe('#2563eb');
    expect(fromChunk?.atoms[1].chargeStyle).toBe('circled');
    expect(fromChunk?.annotations).toHaveLength(2);
    expect(fromChunk?.stereoLabelOffsets?.['rs:a1']).toEqual({ x: 8, y: -12 });

    // 2. Layer 2a: Transparent PNG alpha-LSB encoding & extraction
    const w = 300;
    const h = 40;
    const transBuf = new Uint8ClampedArray(w * h * 4); // initialized to RGBA(0,0,0,0)
    const embedded = embedLsbInImageData({ width: w, height: h, data: transBuf }, payload, true);
    expect(embedded).toBe(true);
    // Visually invisible: every alpha must be <= 1
    for (let i = 3; i < transBuf.length; i += 4) {
      expect(transBuf[i]).toBeLessThanOrEqual(1);
    }
    const fromAlphaLsb = extractLsbFromImageData({ width: w, height: h, data: transBuf });
    expect(fromAlphaLsb).toBe(payload);

    // 3. Layer 2b: Simulate PowerPoint stripping iTXt AND flattening transparent PNG onto a solid white slide!
    const flattenedBuf = new Uint8ClampedArray(w * h * 4);
    for (let p = 0; p < w * h; p++) {
      const a = transBuf[p * 4 + 3] / 255;
      const composited = Math.round(0 * a + 255 * (1 - a));
      flattenedBuf[p * 4] = composited;
      flattenedBuf[p * 4 + 1] = composited;
      flattenedBuf[p * 4 + 2] = composited;
      flattenedBuf[p * 4 + 3] = 255;
    }
    const fromFlattenedLsb = extractLsbFromImageData({ width: w, height: h, data: flattenedBuf });
    expect(fromFlattenedLsb).toBe(payload);

    // 4. Layer 3: Smart SVG <metadata> round-trip
    const svg = exportToSvgString(complexGraph);
    expect(svg).toContain('<metadata id="chemsketch-data">');
    const fromSvg = extractGraphFromSvgText(svg);
    expect(fromSvg?.atoms).toHaveLength(2);
    expect(fromSvg?.bonds[0].stereo).toBe('wedge');
    expect(fromSvg?.annotations?.[0].type).toBe('text');

    // 5. Windows Native EMF Vector Draw List generation
    const vec = buildVectorDrawList(complexGraph);
    expect(vec.width).toBeGreaterThanOrEqual(100);
    expect(vec.height).toBeGreaterThanOrEqual(80);
    expect(vec.primitives.some((p) => p.kind === 'polygon')).toBe(true); // wedge & arrowhead
    expect(vec.primitives.some((p) => p.kind === 'quadBezier')).toBe(true); // curved arrow
    expect(vec.primitives.some((p) => p.kind === 'circle')).toBe(true); // circled charge
    expect(vec.primitives.some((p) => p.kind === 'text' && p.text === 'O')).toBe(true);
  });
});
