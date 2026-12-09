import { expandSuperatoms } from './chemistry';
import { getBondOrderSum } from './elements';
import { NATIVE_ELEMENT_GROUPS } from './functionalGroups';
import { findNearestAtom, RingPreview, SNAP_MERGE_RADIUS } from './geometry';
import { Atom, Bond, BondOrder, BondStereo, CanvasAnnotation, MoleculeGraph, Point } from './types';

let idSeq = 1;
export function nextId(prefix: 'a' | 'b' | 'n'): string {
  return `${prefix}_${Date.now().toString(36)}_${idSeq++}`;
}

/**
 * Keep superatoms valence-consistent after any bond, ring, or group edit:
 * - Single-heavy-atom groups (OH -> O, NH2 -> N) become native elements so H counts
 *   recalculate automatically (e.g. -NH2 in middle of carbon chain becomes -NH-).
 * - Terminal 'Me' becomes normal skeletal carbon once connected to >= 2 bonds.
 */
export function normalizeSuperatomsForValence(graph: MoleculeGraph): MoleculeGraph {
  let changed = false;
  const atoms = graph.atoms.map((a) => {
    if (!a.superatom) return a;
    const nativeEl = NATIVE_ELEMENT_GROUPS[a.superatom];
    if (nativeEl) {
      changed = true;
      return { ...a, element: nativeEl, superatom: undefined };
    }
    if (a.superatom === 'Me' && getBondOrderSum(a.id, graph.bonds) >= 2) {
      changed = true;
      return { ...a, element: 'C', superatom: undefined };
    }
    return a;
  });
  return changed ? { ...graph, atoms } : graph;
}

export function findBondBetween(graph: MoleculeGraph, a1: string, a2: string): Bond | undefined {
  return graph.bonds.find(
    (b) => (b.from === a1 && b.to === a2) || (b.from === a2 && b.to === a1)
  );
}

export function addOrUpdateBond(
  graph: MoleculeGraph,
  fromPosOrId: { atomId?: string; point: Point },
  toPosOrId: { atomId?: string; point: Point },
  order: BondOrder = 1,
  stereo: BondStereo = 'none'
): MoleculeGraph {
  const atoms = [...graph.atoms];
  const bonds = [...graph.bonds];

  let fromId = fromPosOrId.atomId;
  if (!fromId) {
    const existing = findNearestAtom(fromPosOrId.point, atoms, SNAP_MERGE_RADIUS);
    if (existing) {
      fromId = existing.id;
    } else {
      fromId = nextId('a');
      atoms.push({ id: fromId, element: 'C', x: fromPosOrId.point.x, y: fromPosOrId.point.y, charge: 0 });
    }
  }

  let toId = toPosOrId.atomId;
  if (!toId) {
    const existing = findNearestAtom(toPosOrId.point, atoms, SNAP_MERGE_RADIUS, new Set([fromId]));
    if (existing) {
      toId = existing.id;
    } else {
      toId = nextId('a');
      atoms.push({ id: toId, element: 'C', x: toPosOrId.point.x, y: toPosOrId.point.y, charge: 0 });
    }
  }

  if (fromId === toId) return graph;

  const existingBondIdx = bonds.findIndex(
    (b) => (b.from === fromId && b.to === toId) || (b.from === toId && b.to === fromId)
  );
  if (existingBondIdx >= 0) {
    const prev = bonds[existingBondIdx];
    bonds[existingBondIdx] = { ...prev, order, stereo };
  } else {
    bonds.push({ id: nextId('b'), from: fromId, to: toId, order, stereo });
  }

  return normalizeSuperatomsForValence({ ...graph, atoms, bonds });
}

/**
 * If a bond just became a triple bond and one endpoint is terminal (degree 1)
 * while the other endpoint has degree 2 (connected to one single neighbor bond),
 * straighten the terminal atom to 180° linear sp geometry.
 */
function straightenTerminalTripleBond(graph: MoleculeGraph, bondId: string): MoleculeGraph {
  const bond = graph.bonds.find((b) => b.id === bondId);
  if (!bond || bond.order !== 3) return graph;

  const degFrom = graph.bonds.filter((b) => b.from === bond.from || b.to === bond.from);
  const degTo = graph.bonds.filter((b) => b.from === bond.to || b.to === bond.to);

  let anchorId: string | null = null;
  let terminalId: string | null = null;
  let prevBond: Bond | null = null;

  if (degFrom.length === 2 && degTo.length === 1) {
    anchorId = bond.from;
    terminalId = bond.to;
    prevBond = degFrom.find((b) => b.id !== bond.id) ?? null;
  } else if (degTo.length === 2 && degFrom.length === 1) {
    anchorId = bond.to;
    terminalId = bond.from;
    prevBond = degTo.find((b) => b.id !== bond.id) ?? null;
  }

  if (!anchorId || !terminalId || !prevBond) return graph;
  const prevAtomId = prevBond.from === anchorId ? prevBond.to : prevBond.from;
  const prevAtom = graph.atoms.find((a) => a.id === prevAtomId);
  const anchorAtom = graph.atoms.find((a) => a.id === anchorId);
  const termAtom = graph.atoms.find((a) => a.id === terminalId);
  if (!prevAtom || !anchorAtom || !termAtom) return graph;

  const dx = anchorAtom.x - prevAtom.x;
  const dy = anchorAtom.y - prevAtom.y;
  const prevLen = Math.hypot(dx, dy);
  const bondLen = Math.hypot(termAtom.x - anchorAtom.x, termAtom.y - anchorAtom.y);
  if (prevLen < 1e-4 || bondLen < 1e-4) return graph;

  const ux = dx / prevLen;
  const uy = dy / prevLen;
  const nx = anchorAtom.x + ux * bondLen;
  const ny = anchorAtom.y + uy * bondLen;

  return {
    ...graph,
    atoms: graph.atoms.map((a) => (a.id === terminalId ? { ...a, x: nx, y: ny } : a)),
  };
}

export function cycleOrSetBond(
  graph: MoleculeGraph,
  bondId: string,
  toolMode: 'cycle' | 'double' | 'triple' | 'wedge' | 'dash'
): MoleculeGraph {
  let becameTriple = false;
  const bonds = graph.bonds.map((b) => {
    if (b.id !== bondId) return b;
    if (toolMode === 'cycle') {
      const nextOrder: BondOrder = b.order === 1 ? 2 : b.order === 2 ? 3 : 1;
      if (nextOrder === 3) becameTriple = true;
      return { ...b, order: nextOrder, stereo: 'none' as BondStereo };
    }
    if (toolMode === 'double') {
      return { ...b, order: (b.order === 2 ? 1 : 2) as BondOrder, stereo: 'none' as BondStereo };
    }
    if (toolMode === 'triple') {
      const nextOrder: BondOrder = b.order === 3 ? 1 : 3;
      if (nextOrder === 3) becameTriple = true;
      return { ...b, order: nextOrder, stereo: 'none' as BondStereo };
    }
    if (toolMode === 'wedge' || toolMode === 'dash') {
      if (b.stereo === toolMode) {
        // Flip wedge/dash direction on second click!
        return { ...b, from: b.to, to: b.from, order: 1 as BondOrder, stereo: toolMode };
      }
      return { ...b, order: 1 as BondOrder, stereo: toolMode };
    }
    return b;
  });
  let next = normalizeSuperatomsForValence({ ...graph, bonds });
  if (becameTriple) {
    next = straightenTerminalTripleBond(next, bondId);
  }
  return next;
}

export function applyRingPreview(graph: MoleculeGraph, preview: RingPreview): MoleculeGraph {
  const atoms = [...graph.atoms];
  const bonds = [...graph.bonds];
  const vertexAtomIds: string[] = [];

  for (const v of preview.vertices) {
    if (v.mergedAtomId) {
      vertexAtomIds.push(v.mergedAtomId);
    } else {
      const id = nextId('a');
      atoms.push({ id, element: v.element, x: v.x, y: v.y, charge: 0 });
      vertexAtomIds.push(id);
    }
  }

  for (const edge of preview.edges) {
    const a1 = vertexAtomIds[edge.from];
    const a2 = vertexAtomIds[edge.to];
    if (!a1 || !a2 || a1 === a2) continue;
    const exists = bonds.some(
      (b) => (b.from === a1 && b.to === a2) || (b.from === a2 && b.to === a1)
    );
    if (!exists) {
      bonds.push({ id: nextId('b'), from: a1, to: a2, order: edge.order, stereo: 'none' });
    }
  }

  return normalizeSuperatomsForValence({ ...graph, atoms, bonds });
}

export function applyChainPoints(
  graph: MoleculeGraph,
  points: Point[],
  startAtomId?: string
): MoleculeGraph {
  if (points.length < 2) return graph;
  let current = graph;
  let prevAtomId = startAtomId;

  for (let i = 1; i < points.length; i++) {
    const fromArg = i === 1 && prevAtomId ? { atomId: prevAtomId, point: points[0] } : { atomId: prevAtomId, point: points[i - 1] };
    const snapTarget = findNearestAtom(points[i], current.atoms, SNAP_MERGE_RADIUS, prevAtomId ? new Set([prevAtomId]) : undefined);
    const toArg = snapTarget ? { atomId: snapTarget.id, point: points[i] } : { point: points[i] };

    const nextGraph = addOrUpdateBond(current, fromArg, toArg, 1, 'none');
    // Find the atom id at points[i]
    const addedTarget =
      snapTarget ??
      nextGraph.atoms[nextGraph.atoms.length - 1];
    prevAtomId = addedTarget?.id;
    current = nextGraph;
  }

  return current;
}

export function setAtomElement(graph: MoleculeGraph, atomId: string, element: string): MoleculeGraph {
  return {
    ...graph,
    atoms: graph.atoms.map((a) => {
      if (a.id !== atomId) return a;
      if (element === 'C') {
        // If already a plain Carbon, toggle explicit C display on/off;
        // if converting from heteroatom/superatom, revert to skeletal C first.
        if (a.element === 'C' && !a.superatom) {
          return { ...a, showLabel: !a.showLabel };
        }
        return { ...a, element: 'C', superatom: undefined, showLabel: false };
      }
      return { ...a, element, superatom: undefined, showLabel: undefined };
    }),
  };
}

export function setAtomSuperatom(graph: MoleculeGraph, atomId: string, groupId: string): MoleculeGraph {
  const nativeEl = NATIVE_ELEMENT_GROUPS[groupId];
  const updated: MoleculeGraph = {
    ...graph,
    atoms: graph.atoms.map((a) => {
      if (a.id !== atomId) return a;
      if (nativeEl) {
        return { ...a, element: nativeEl, superatom: undefined, charge: 0, showLabel: undefined };
      }
      return { ...a, element: 'C', superatom: groupId, charge: 0, showLabel: undefined };
    }),
  };
  return normalizeSuperatomsForValence(updated);
}

export function addIsolatedAtom(
  graph: MoleculeGraph,
  point: Point,
  element: string,
  superatom?: string
): MoleculeGraph {
  const nativeEl = superatom ? NATIVE_ELEMENT_GROUPS[superatom] : undefined;
  const atom: Atom = {
    id: nextId('a'),
    element: nativeEl ?? element,
    x: point.x,
    y: point.y,
    charge: 0,
    superatom: nativeEl ? undefined : superatom,
  };
  return { ...graph, atoms: [...graph.atoms, atom] };
}

export function adjustAtomCharge(graph: MoleculeGraph, atomId: string, delta: 1 | -1): MoleculeGraph {
  return {
    ...graph,
    atoms: graph.atoms.map((a) => {
      if (a.id !== atomId) return a;
      const nextCharge = Math.max(-3, Math.min(3, a.charge + delta));
      return { ...a, charge: nextCharge };
    }),
  };
}

/**
 * Smart erase for a single atom:
 * - If the atom is attached to the structure (degree >= 1) AND displays a heteroatom,
 *   functional group, formal charge, or explicit Carbon label, strip the label/group
 *   back to a skeletal Carbon so the underlying carbon chain remains intact.
 * - Otherwise (plain skeletal Carbon or isolated atom), delete the atom and its bonds.
 */
export function eraseAtomSmart(graph: MoleculeGraph, atomId: string): MoleculeGraph {
  const target = graph.atoms.find((a) => a.id === atomId);
  if (!target) return graph;

  const degree = graph.bonds.reduce(
    (acc, b) => acc + (b.from === atomId || b.to === atomId ? 1 : 0),
    0
  );
  const isLabeled =
    Boolean(target.superatom) ||
    target.element !== 'C' ||
    target.charge !== 0 ||
    Boolean(target.showLabel);

  if (degree >= 1 && isLabeled) {
    return {
      ...graph,
      atoms: graph.atoms.map((a) =>
        a.id === atomId
          ? { ...a, element: 'C', superatom: undefined, charge: 0, showLabel: false }
          : a
      ),
    };
  }

  return deleteAtomsAndBonds(graph, new Set([atomId]), new Set());
}

export function deleteAtomsAndBonds(
  graph: MoleculeGraph,
  atomIds: Set<string>,
  bondIds: Set<string>
): MoleculeGraph {
  const remainingAtoms = graph.atoms.filter((a) => !atomIds.has(a.id));
  const remainingAtomSet = new Set(remainingAtoms.map((a) => a.id));
  const remainingBonds = graph.bonds.filter(
    (b) => !bondIds.has(b.id) && remainingAtomSet.has(b.from) && remainingAtomSet.has(b.to)
  );

  return {
    ...graph,
    atoms: remainingAtoms,
    bonds: remainingBonds,
  };
}

export function translateAtoms(
  graph: MoleculeGraph,
  atomIds: Set<string>,
  dx: number,
  dy: number
): MoleculeGraph {
  if (atomIds.size === 0 || (dx === 0 && dy === 0)) return graph;
  return {
    ...graph,
    atoms: graph.atoms.map((a) =>
      atomIds.has(a.id) ? { ...a, x: a.x + dx, y: a.y + dy } : a
    ),
  };
}

export function getSelectionCentroid(graph: MoleculeGraph, atomIds: Set<string>): Point | null {
  let sx = 0;
  let sy = 0;
  let count = 0;
  for (const a of graph.atoms) {
    if (atomIds.has(a.id)) {
      sx += a.x;
      sy += a.y;
      count++;
    }
  }
  if (count === 0) return null;
  return { x: sx / count, y: sy / count };
}

/**
 * Rotate a subset of atoms (selected region) by `angleRad` around `pivot` (defaults to selection centroid).
 */
export function rotateAtoms(
  graph: MoleculeGraph,
  atomIds: Set<string>,
  angleRad: number,
  pivot?: Point
): MoleculeGraph {
  if (atomIds.size === 0 || Math.abs(angleRad) < 1e-9) return graph;
  const center = pivot ?? getSelectionCentroid(graph, atomIds);
  if (!center) return graph;
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  return {
    ...graph,
    atoms: graph.atoms.map((a) => {
      if (!atomIds.has(a.id)) return a;
      const dx = a.x - center.x;
      const dy = a.y - center.y;
      return {
        ...a,
        x: center.x + dx * cosA - dy * sinA,
        y: center.y + dx * sinA + dy * cosA,
      };
    }),
  };
}

export function expandSingleSuperatom(graph: MoleculeGraph, atomId: string): MoleculeGraph {
  const target = graph.atoms.find((a) => a.id === atomId);
  if (!target?.superatom) return graph;
  // Temporarily hide other superatoms so only target expands
  const saved = new Map<string, string>();
  const masked: MoleculeGraph = {
    ...graph,
    atoms: graph.atoms.map((a) => {
      if (a.id !== atomId && a.superatom) {
        saved.set(a.id, a.superatom);
        return { ...a, superatom: undefined };
      }
      return a;
    }),
  };
  const expanded = expandSuperatoms(masked);
  return {
    ...expanded,
    atoms: expanded.atoms.map((a) => (saved.has(a.id) ? { ...a, superatom: saved.get(a.id) } : a)),
  };
}

/**
 * Flip selected atoms horizontally or vertically around their centroid.
 * Automatically swaps wedge <-> dash stereobonds within the flipped region so 3D stereochemistry is preserved!
 */
export function flipAtoms(
  graph: MoleculeGraph,
  atomIds: Set<string>,
  axis: 'horizontal' | 'vertical'
): MoleculeGraph {
  if (atomIds.size < 2) return graph;
  const center = getSelectionCentroid(graph, atomIds);
  if (!center) return graph;

  const atoms = graph.atoms.map((a) => {
    if (!atomIds.has(a.id)) return a;
    if (axis === 'horizontal') {
      return { ...a, x: center.x - (a.x - center.x) };
    }
    return { ...a, y: center.y - (a.y - center.y) };
  });

  const bonds = graph.bonds.map((b) => {
    if (!atomIds.has(b.from) || !atomIds.has(b.to)) return b;
    if (b.stereo === 'wedge') return { ...b, stereo: 'dash' as BondStereo };
    if (b.stereo === 'dash') return { ...b, stereo: 'wedge' as BondStereo };
    return b;
  });

  return { ...graph, atoms, bonds };
}

/**
 * Clone a subset of atoms and their internal bonds (for Ctrl+C / Ctrl+V copy-paste),
 * shifted by `offset` so the pasted copy is clearly visible and ready to drag.
 */
export function cloneSelection(
  graph: MoleculeGraph,
  sourceAtoms: Atom[],
  sourceBonds: Bond[],
  offset: Point = { x: 32, y: 32 }
): { graph: MoleculeGraph; pastedAtomIds: Set<string>; pastedBondIds: Set<string> } {
  if (sourceAtoms.length === 0) {
    return { graph, pastedAtomIds: new Set(), pastedBondIds: new Set() };
  }
  const idMap = new Map<string, string>();
  const newAtoms: Atom[] = [];
  const pastedAtomIds = new Set<string>();

  for (const a of sourceAtoms) {
    const nid = nextId('a');
    idMap.set(a.id, nid);
    pastedAtomIds.add(nid);
    newAtoms.push({
      ...a,
      id: nid,
      x: a.x + offset.x,
      y: a.y + offset.y,
    });
  }

  const newBonds: Bond[] = [];
  const pastedBondIds = new Set<string>();
  for (const b of sourceBonds) {
    const nf = idMap.get(b.from);
    const nt = idMap.get(b.to);
    if (!nf || !nt) continue;
    const bid = nextId('b');
    pastedBondIds.add(bid);
    newBonds.push({ ...b, id: bid, from: nf, to: nt });
  }

  return {
    graph: {
      ...graph,
      atoms: [...graph.atoms, ...newAtoms],
      bonds: [...graph.bonds, ...newBonds],
    },
    pastedAtomIds,
    pastedBondIds,
  };
}

export function addAnnotation(graph: MoleculeGraph, ann: CanvasAnnotation): MoleculeGraph {
  return {
    ...graph,
    annotations: [...(graph.annotations ?? []), ann],
  };
}

export function updateAnnotation(
  graph: MoleculeGraph,
  annId: string,
  updater: (ann: CanvasAnnotation) => CanvasAnnotation
): MoleculeGraph {
  const list = graph.annotations ?? [];
  return {
    ...graph,
    annotations: list.map((a) => (a.id === annId ? updater(a) : a)),
  };
}

export function deleteAnnotation(graph: MoleculeGraph, annId: string): MoleculeGraph {
  const list = graph.annotations ?? [];
  return {
    ...graph,
    annotations: list.filter((a) => a.id !== annId),
  };
}

export function translateAnnotation(
  graph: MoleculeGraph,
  annId: string,
  dx: number,
  dy: number
): MoleculeGraph {
  return updateAnnotation(graph, annId, (ann) => {
    if (ann.type === 'arrow') {
      return { ...ann, x1: ann.x1 + dx, y1: ann.y1 + dy, x2: ann.x2 + dx, y2: ann.y2 + dy };
    }
    return { ...ann, x: ann.x + dx, y: ann.y + dy };
  });
}
