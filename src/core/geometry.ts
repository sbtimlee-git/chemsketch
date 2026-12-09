import { Atom, Bond, BondOrder, CanvasAnnotation, MedChemScaffoldId, MoleculeGraph, Point, RingTemplateId } from './types';

export const BOND_LENGTH = 46; // World SVG units per standard bond
export const ATOM_HIT_RADIUS = 14;
export const BOND_HIT_DISTANCE = 9;
export const SNAP_MERGE_RADIUS = 15;

export function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function normalizeAngle(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a;
}

export function snapAngle(angleRad: number, stepDeg = 15): number {
  const stepRad = (stepDeg * Math.PI) / 180;
  return Math.round(angleRad / stepRad) * stepRad;
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return dist(p, a);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

export function findNearestAtom(
  p: Point,
  atoms: Atom[],
  maxRadius = ATOM_HIT_RADIUS,
  excludeIds?: Set<string>
): Atom | null {
  let best: Atom | null = null;
  let bestD = maxRadius;
  for (const a of atoms) {
    if (excludeIds?.has(a.id)) continue;
    const d = dist(p, a);
    if (d <= bestD) {
      bestD = d;
      best = a;
    }
  }
  return best;
}

export function findNearestBond(
  p: Point,
  graph: MoleculeGraph,
  maxDistance = BOND_HIT_DISTANCE
): Bond | null {
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));
  let best: Bond | null = null;
  let bestD = maxDistance;
  for (const b of graph.bonds) {
    const a1 = atomMap.get(b.from);
    const a2 = atomMap.get(b.to);
    if (!a1 || !a2) continue;
    const d = distanceToSegment(p, a1, a2);
    if (d <= bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

export function findNearestAnnotation(
  p: Point,
  annotations: CanvasAnnotation[] | undefined
): CanvasAnnotation | null {
  if (!annotations || annotations.length === 0) return null;
  for (let i = annotations.length - 1; i >= 0; i--) {
    const ann = annotations[i];
    if (ann.type === 'plus') {
      if (dist(p, { x: ann.x, y: ann.y }) <= 16) return ann;
    } else if (ann.type === 'text') {
      const estW = Math.max(32, ann.text.length * 8.5 + 12);
      if (Math.abs(p.x - ann.x) <= estW / 2 + 6 && Math.abs(p.y - ann.y) <= 16) return ann;
    } else if (ann.type === 'arrow') {
      const d = distanceToSegment(p, { x: ann.x1, y: ann.y1 }, { x: ann.x2, y: ann.y2 });
      if (d <= 14) return ann;
      // Also allow hitting above/below condition labels
      const mid = { x: (ann.x1 + ann.x2) / 2, y: (ann.y1 + ann.y2) / 2 };
      if ((ann.labelAbove || ann.labelBelow) && Math.abs(p.x - mid.x) <= 44 && Math.abs(p.y - mid.y) <= 26) {
        return ann;
      }
    }
  }
  return null;
}

/**
 * Return exact 180° straight-line continuation angle when extending a single bond with a triple bond
 * or extending a triple bond with a single bond (sp linear geometry).
 */
export function getLinearExtensionAngle(
  atomId: string,
  graph: MoleculeGraph,
  newBondOrder: BondOrder = 1
): number | null {
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));
  const origin = atomMap.get(atomId);
  if (!origin) return null;

  const connected = graph.bonds.filter((b) => b.from === atomId || b.to === atomId);
  if (connected.length !== 1) return null;

  const existing = connected[0];
  if (newBondOrder !== 3 && existing.order !== 3) return null;

  const other = atomMap.get(existing.from === atomId ? existing.to : existing.from);
  if (!other) return null;
  const incomingAngle = Math.atan2(other.y - origin.y, other.x - origin.x);
  return normalizeAngle(incomingAngle + Math.PI);
}

/**
 * ChemDraw-style optimal sprout angle when clicking an existing atom with a bond tool.
 * Automatically uses 180° linear geometry for sp triple bonds.
 */
export function computeOptimalSproutAngle(
  atomId: string,
  graph: MoleculeGraph,
  newBondOrder: BondOrder = 1
): number {
  const linearAngle = getLinearExtensionAngle(atomId, graph, newBondOrder);
  if (linearAngle !== null) {
    return linearAngle;
  }

  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));
  const origin = atomMap.get(atomId);
  if (!origin) return -Math.PI / 6;

  const neighborAngles: number[] = [];
  for (const b of graph.bonds) {
    if (b.from === atomId || b.to === atomId) {
      const other = atomMap.get(b.from === atomId ? b.to : b.from);
      if (other) {
        neighborAngles.push(normalizeAngle(Math.atan2(other.y - origin.y, other.x - origin.x)));
      }
    }
  }

  if (neighborAngles.length === 0) {
    return -Math.PI / 6;
  }

  if (neighborAngles.length === 1) {
    const a = neighborAngles[0];
    const cand1 = normalizeAngle(a + (2 * Math.PI) / 3);
    const cand2 = normalizeAngle(a - (2 * Math.PI) / 3);
    const p1 = { x: origin.x + Math.cos(cand1) * BOND_LENGTH, y: origin.y + Math.sin(cand1) * BOND_LENGTH };
    const p2 = { x: origin.x + Math.cos(cand2) * BOND_LENGTH, y: origin.y + Math.sin(cand2) * BOND_LENGTH };

    let minD1 = Infinity;
    let minD2 = Infinity;
    for (const other of graph.atoms) {
      if (other.id === atomId) continue;
      minD1 = Math.min(minD1, dist(p1, other));
      minD2 = Math.min(minD2, dist(p2, other));
    }
    if (Math.abs(minD1 - minD2) > 4) {
      return minD1 > minD2 ? cand1 : cand2;
    }
    return Math.abs(Math.cos(cand1)) >= Math.abs(Math.cos(cand2)) ? cand1 : cand2;
  }

  neighborAngles.sort((a, b) => a - b);
  let maxGap = -1;
  let bestMid = 0;
  for (let i = 0; i < neighborAngles.length; i++) {
    const a1 = neighborAngles[i];
    const a2 = i + 1 < neighborAngles.length ? neighborAngles[i + 1] : neighborAngles[0] + Math.PI * 2;
    const gap = a2 - a1;
    if (gap > maxGap) {
      maxGap = gap;
      bestMid = normalizeAngle(a1 + gap / 2);
    }
  }
  return bestMid;
}

export interface RingPreview {
  vertices: Array<{ x: number; y: number; element: string; mergedAtomId?: string }>;
  edges: Array<{ from: number; to: number; order: BondOrder }>;
}

interface RingSpec {
  sides: number;
  aromatic?: boolean;
  heteroMap?: Record<number, string>;
  doubleEdges?: number[];
  bicyclic?: 'naphthalene' | 'quinoline' | 'indole';
}

export const RING_TEMPLATES: Record<
  RingTemplateId,
  { id: RingTemplateId; label: string; shortLabel: string; spec: RingSpec }
> = {
  cyclopropane: { id: 'cyclopropane', label: 'Cyclopropane (3)', shortLabel: '3', spec: { sides: 3 } },
  cyclobutane:  { id: 'cyclobutane',  label: 'Cyclobutane (4)',  shortLabel: '4', spec: { sides: 4 } },
  cyclopentane: { id: 'cyclopentane', label: 'Cyclopentane (5)', shortLabel: '5', spec: { sides: 5 } },
  cyclohexane:  { id: 'cyclohexane',  label: 'Cyclohexane (6)',  shortLabel: '6', spec: { sides: 6 } },
  benzene:      { id: 'benzene',      label: 'Benzene',          shortLabel: 'Ph', spec: { sides: 6, aromatic: true } },
  pyridine:     { id: 'pyridine',     label: 'Pyridine',         shortLabel: 'Py', spec: { sides: 6, aromatic: true, heteroMap: { 0: 'N' } } },
  cycloheptane: { id: 'cycloheptane', label: 'Cycloheptane (7)', shortLabel: '7', spec: { sides: 7 } },
  cyclooctane:  { id: 'cyclooctane',  label: 'Cyclooctane (8)',  shortLabel: '8', spec: { sides: 8 } },
  naphthalene:  { id: 'naphthalene',  label: 'Naphthalene',      shortLabel: 'Naph', spec: { sides: 6, aromatic: true, bicyclic: 'naphthalene' } },

  // MedChem Heterocycle & Bicyclic Scaffolds
  piperidine:   { id: 'piperidine',   label: 'Piperidine',       shortLabel: 'Pip',  spec: { sides: 6, heteroMap: { 0: 'N' } } },
  piperazine:   { id: 'piperazine',   label: 'Piperazine',       shortLabel: 'Pipz', spec: { sides: 6, heteroMap: { 0: 'N', 3: 'N' } } },
  morpholine:   { id: 'morpholine',   label: 'Morpholine',       shortLabel: 'Mor',  spec: { sides: 6, heteroMap: { 0: 'N', 3: 'O' } } },
  pyrrolidine:  { id: 'pyrrolidine',  label: 'Pyrrolidine',      shortLabel: 'Pyrr', spec: { sides: 5, heteroMap: { 0: 'N' } } },
  thf:          { id: 'thf',          label: 'THF (Oxolane)',    shortLabel: 'THF',  spec: { sides: 5, heteroMap: { 0: 'O' } } },
  imidazole:    { id: 'imidazole',    label: 'Imidazole',        shortLabel: 'Imid', spec: { sides: 5, heteroMap: { 0: 'N', 2: 'N' }, doubleEdges: [1, 3] } },
  pyrazole:     { id: 'pyrazole',     label: 'Pyrazole',         shortLabel: 'Pyz',  spec: { sides: 5, heteroMap: { 0: 'N', 1: 'N' }, doubleEdges: [1, 3] } },
  thiazole:     { id: 'thiazole',     label: 'Thiazole',         shortLabel: 'Thz',  spec: { sides: 5, heteroMap: { 0: 'S', 2: 'N' }, doubleEdges: [1, 3] } },
  indole:       { id: 'indole',       label: 'Indole',           shortLabel: 'Ind',  spec: { sides: 6, aromatic: true, bicyclic: 'indole' } },
  quinoline:    { id: 'quinoline',    label: 'Quinoline',        shortLabel: 'Quin', spec: { sides: 6, aromatic: true, bicyclic: 'quinoline' } },
};

export const MEDCHEM_SCAFFOLD_LIST: MedChemScaffoldId[] = [
  'piperidine',
  'piperazine',
  'morpholine',
  'pyrrolidine',
  'thf',
  'imidazole',
  'pyrazole',
  'thiazole',
  'indole',
  'quinoline',
];

function buildPolygonOnEdge(
  p0: Point,
  p1: Point,
  sides: number,
  sideSign: 1 | -1
): Point[] {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const edgeLen = Math.hypot(dx, dy) || BOND_LENGTH;
  const ux = dx / edgeLen;
  const uy = dy / edgeLen;
  const nx = -uy * sideSign;
  const ny = ux * sideSign;

  const apothem = edgeLen / (2 * Math.tan(Math.PI / sides));
  const midX = (p0.x + p1.x) / 2;
  const midY = (p0.y + p1.y) / 2;
  const cx = midX + nx * apothem;
  const cy = midY + ny * apothem;

  const startAngle = Math.atan2(p0.y - cy, p0.x - cx);
  const nextAngle = Math.atan2(p1.y - cy, p1.x - cx);
  let delta = nextAngle - startAngle;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  const step = ((2 * Math.PI) / sides) * (delta >= 0 ? 1 : -1);

  const radius = Math.hypot(p0.x - cx, p0.y - cy);
  const pts: Point[] = [];
  for (let i = 0; i < sides; i++) {
    const a = startAngle + i * step;
    pts.push({
      x: cx + Math.cos(a) * radius,
      y: cy + Math.sin(a) * radius,
    });
  }
  return pts;
}

function buildRegularPolygonAtCenter(
  center: Point,
  sides: number,
  bondLength = BOND_LENGTH,
  rotationOffset?: number
): Point[] {
  const radius = bondLength / (2 * Math.sin(Math.PI / sides));
  const defaultRot =
    sides === 6
      ? -Math.PI / 2
      : sides === 4
      ? Math.PI / 4
      : -Math.PI / 2;
  const rot = rotationOffset ?? defaultRot;
  const pts: Point[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rot + (i * 2 * Math.PI) / sides;
    pts.push({
      x: center.x + Math.cos(a) * radius,
      y: center.y + Math.sin(a) * radius,
    });
  }
  return pts;
}

function buildBicyclicPreview(
  kind: 'naphthalene' | 'quinoline' | 'indole',
  cursor: Point,
  graph: MoleculeGraph,
  hoveredAtom: Atom | null
): RingPreview {
  const r = BOND_LENGTH;
  const dx = Math.cos(Math.PI / 6) * r;
  const dy = Math.sin(Math.PI / 6) * r;
  let cx = cursor.x;
  let cy = cursor.y;
  let rot = 0;
  if (hoveredAtom) {
    const ang = computeOptimalSproutAngle(hoveredAtom.id, graph);
    rot = ang;
    cx = hoveredAtom.x + Math.cos(ang) * r;
    cy = hoveredAtom.y + Math.sin(ang) * r;
  }

  let rawVerts: Array<{ x: number; y: number; el: string }>;
  let edges: Array<{ from: number; to: number; order: BondOrder }>;

  if (kind === 'indole') {
    // Left benzene ring (vertices 0..5, shared vertical edge 1 -> 2 at x=0, y=-dy..+dy)
    // Right pyrrole 5-ring fused onto edge 1 (0, -dy) -> 2 (0, +dy)
    const pentEdge = buildPolygonOnEdge({ x: 0, y: -dy }, { x: 0, y: dy }, 5, -1);
    rawVerts = [
      { x: -dx, y: -r, el: 'C' },
      { x: 0, y: -dy, el: 'C' },
      { x: 0, y: dy, el: 'C' },
      { x: -dx, y: r, el: 'C' },
      { x: -2 * dx, y: dy, el: 'C' },
      { x: -2 * dx, y: -dy, el: 'C' },
      // Pyrrole 3 remaining vertices: pentEdge[2] (bottom-right), pentEdge[3] (far-right), pentEdge[4] (top-right)
      { x: pentEdge[2].x, y: pentEdge[2].y, el: 'N' },
      { x: pentEdge[3].x, y: pentEdge[3].y, el: 'C' },
      { x: pentEdge[4].x, y: pentEdge[4].y, el: 'C' },
    ];
    edges = [
      { from: 0, to: 1, order: 1 },
      { from: 1, to: 2, order: 2 },
      { from: 2, to: 3, order: 1 },
      { from: 3, to: 4, order: 2 },
      { from: 4, to: 5, order: 1 },
      { from: 5, to: 0, order: 2 },
      { from: 2, to: 6, order: 1 },
      { from: 6, to: 7, order: 1 },
      { from: 7, to: 8, order: 2 },
      { from: 8, to: 1, order: 1 },
    ];
  } else {
    // Naphthalene or Quinoline (N at vertex 9, bottom-right of pyridine ring)
    rawVerts = [
      { x: -dx, y: -r, el: 'C' },
      { x: 0, y: -dy, el: 'C' },
      { x: 0, y: dy, el: 'C' },
      { x: -dx, y: r, el: 'C' },
      { x: -2 * dx, y: dy, el: 'C' },
      { x: -2 * dx, y: -dy, el: 'C' },
      { x: dx, y: -r, el: 'C' },
      { x: 2 * dx, y: -dy, el: 'C' },
      { x: 2 * dx, y: dy, el: 'C' },
      { x: dx, y: r, el: kind === 'quinoline' ? 'N' : 'C' },
    ];
    edges = [
      { from: 0, to: 1, order: 1 },
      { from: 1, to: 2, order: 2 },
      { from: 2, to: 3, order: 1 },
      { from: 3, to: 4, order: 2 },
      { from: 4, to: 5, order: 1 },
      { from: 5, to: 0, order: 2 },
      { from: 1, to: 6, order: 1 },
      { from: 6, to: 7, order: 2 },
      { from: 7, to: 8, order: 1 },
      { from: 8, to: 9, order: 2 },
      { from: 9, to: 2, order: 1 },
    ];
  }

  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const vertices = rawVerts.map((pt) => {
    const rx = cx + pt.x * cosR - pt.y * sinR;
    const ry = cy + pt.x * sinR + pt.y * cosR;
    const snap = findNearestAtom({ x: rx, y: ry }, graph.atoms, SNAP_MERGE_RADIUS);
    return {
      x: snap ? snap.x : rx,
      y: snap ? snap.y : ry,
      element: snap ? snap.element : pt.el,
      mergedAtomId: snap?.id,
    };
  });
  return { vertices, edges };
}

/**
 * Compute live preview & placement geometry for any cyclic ring or MedChem scaffold template
 * supporting free placement, bond fusion, and atom vertex attachment.
 */
export function computeRingPlacement(
  templateId: RingTemplateId,
  cursor: Point,
  graph: MoleculeGraph
): RingPreview {
  const spec = RING_TEMPLATES[templateId].spec;
  const hoveredAtom = findNearestAtom(cursor, graph.atoms, ATOM_HIT_RADIUS + 2);
  const hoveredBond = hoveredAtom ? null : findNearestBond(cursor, graph, BOND_HIT_DISTANCE + 3);
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));

  if (spec.bicyclic) {
    return buildBicyclicPreview(spec.bicyclic, cursor, graph, hoveredAtom);
  }

  let pts: Point[];

  if (hoveredBond) {
    const a1 = atomMap.get(hoveredBond.from)!;
    const a2 = atomMap.get(hoveredBond.to)!;

    const candPlus = buildPolygonOnEdge(a1, a2, spec.sides, 1);
    const candMinus = buildPolygonOnEdge(a1, a2, spec.sides, -1);

    const scoreCandidate = (cand: Point[]): number => {
      let sum = 0;
      for (let i = 2; i < cand.length; i++) {
        let minD = Infinity;
        for (const a of graph.atoms) {
          if (a.id === a1.id || a.id === a2.id) continue;
          minD = Math.min(minD, dist(cand[i], a));
        }
        sum += minD === Infinity ? 1000 : minD;
      }
      return sum;
    };

    const sPlus = scoreCandidate(candPlus);
    const sMinus = scoreCandidate(candMinus);
    if (Math.abs(sPlus - sMinus) > 5) {
      pts = sPlus >= sMinus ? candPlus : candMinus;
    } else {
      const midX = (a1.x + a2.x) / 2;
      const midY = (a1.y + a2.y) / 2;
      const cross = (a2.x - a1.x) * (cursor.y - midY) - (a2.y - a1.y) * (cursor.x - midX);
      pts = cross >= 0 ? candPlus : candMinus;
    }
  } else if (hoveredAtom) {
    const sproutAngle = computeOptimalSproutAngle(hoveredAtom.id, graph);
    const radius = BOND_LENGTH / (2 * Math.sin(Math.PI / spec.sides));
    const center = {
      x: hoveredAtom.x + Math.cos(sproutAngle) * radius,
      y: hoveredAtom.y + Math.sin(sproutAngle) * radius,
    };
    pts = buildRegularPolygonAtCenter(center, spec.sides, BOND_LENGTH, sproutAngle + Math.PI);
  } else {
    pts = buildRegularPolygonAtCenter(cursor, spec.sides, BOND_LENGTH);
  }

  const vertices = pts.map((pt, idx) => {
    const snap = findNearestAtom(pt, graph.atoms, SNAP_MERGE_RADIUS);
    const defaultEl = spec.heteroMap?.[idx] ?? 'C';
    return {
      x: snap ? snap.x : pt.x,
      y: snap ? snap.y : pt.y,
      element: snap ? snap.element : defaultEl,
      mergedAtomId: snap?.id,
    };
  });

  let doubleOffset = 0;
  if (spec.aromatic && hoveredBond && hoveredBond.order === 2) {
    doubleOffset = 0;
  } else if (spec.aromatic && hoveredBond && hoveredBond.order === 1) {
    doubleOffset = 1;
  }

  const explicitDoubles = spec.doubleEdges ? new Set(spec.doubleEdges) : null;
  const edges: Array<{ from: number; to: number; order: BondOrder }> = [];
  for (let i = 0; i < spec.sides; i++) {
    const next = (i + 1) % spec.sides;
    let order: BondOrder = 1;
    if (explicitDoubles) {
      order = explicitDoubles.has(i) ? 2 : 1;
    } else if (spec.aromatic && i % 2 === doubleOffset) {
      order = 2;
    }
    edges.push({ from: i, to: next, order });
  }

  return { vertices, edges };
}

export interface RingDragAnchor {
  mode: 'free' | 'atom' | 'bond';
  point: Point;
  atomId?: string;
  bondId?: string;
  basePreview: RingPreview;
}

/**
 * Capture the anchor context when the user presses down with a Ring/Scaffold tool
 * so dragging can smoothly rotate (free/atom) or flip side (bond fusion).
 */
export function createRingDragAnchor(
  templateId: RingTemplateId,
  cursor: Point,
  graph: MoleculeGraph
): RingDragAnchor {
  const hoveredAtom = findNearestAtom(cursor, graph.atoms, ATOM_HIT_RADIUS + 2);
  const hoveredBond = hoveredAtom ? null : findNearestBond(cursor, graph, BOND_HIT_DISTANCE + 3);
  const basePreview = computeRingPlacement(templateId, cursor, graph);

  if (hoveredAtom) {
    return {
      mode: 'atom',
      point: { x: hoveredAtom.x, y: hoveredAtom.y },
      atomId: hoveredAtom.id,
      basePreview,
    };
  }
  if (hoveredBond) {
    const a1 = graph.atoms.find((a) => a.id === hoveredBond.from);
    const a2 = graph.atoms.find((a) => a.id === hoveredBond.to);
    const mid = a1 && a2 ? { x: (a1.x + a2.x) / 2, y: (a1.y + a2.y) / 2 } : cursor;
    return {
      mode: 'bond',
      point: mid,
      bondId: hoveredBond.id,
      basePreview,
    };
  }
  return {
    mode: 'free',
    point: cursor,
    basePreview,
  };
}

/**
 * Rotate or orient a Ring/Scaffold preview interactively while dragging after mouseDown.
 */
export function computeRingDragPreview(
  templateId: RingTemplateId,
  anchor: RingDragAnchor,
  cursor: Point,
  graph: MoleculeGraph,
  freeAngle = false
): { preview: RingPreview; angleDeg: number } {
  const spec = RING_TEMPLATES[templateId].spec;

  // Bond fusion mode: flip the fused ring to whichever side of the bond the cursor is dragged toward
  if (anchor.mode === 'bond' && anchor.bondId && !spec.bicyclic) {
    const bond = graph.bonds.find((b) => b.id === anchor.bondId);
    const a1 = bond ? graph.atoms.find((a) => a.id === bond.from) : undefined;
    const a2 = bond ? graph.atoms.find((a) => a.id === bond.to) : undefined;
    if (bond && a1 && a2) {
      const cross = (a2.x - a1.x) * (cursor.y - anchor.point.y) - (a2.y - a1.y) * (cursor.x - anchor.point.x);
      const sideSign: 1 | -1 = cross >= 0 ? 1 : -1;
      const pts = buildPolygonOnEdge(a1, a2, spec.sides, sideSign);
      const vertices = pts.map((pt, idx) => {
        const snap = findNearestAtom(pt, graph.atoms, SNAP_MERGE_RADIUS);
        const defaultEl = spec.heteroMap?.[idx] ?? 'C';
        return {
          x: snap ? snap.x : pt.x,
          y: snap ? snap.y : pt.y,
          element: snap ? snap.element : defaultEl,
          mergedAtomId: snap?.id,
        };
      });
      return {
        preview: { vertices, edges: anchor.basePreview.edges },
        angleDeg: sideSign > 0 ? 0 : 180,
      };
    }
  }

  // Free or Atom-attached mode: rotate basePreview cleanly around anchor.point!
  const baseVerts = anchor.basePreview.vertices;
  if (baseVerts.length === 0) {
    return { preview: anchor.basePreview, angleDeg: 0 };
  }

  // Reference angle of the base preview's centroid relative to anchor.point
  let cx = 0;
  let cy = 0;
  for (const v of baseVerts) {
    cx += v.x;
    cy += v.y;
  }
  cx /= baseVerts.length;
  cy /= baseVerts.length;

  const baseRefAngle =
    anchor.mode === 'atom'
      ? Math.atan2(cy - anchor.point.y, cx - anchor.point.x)
      : -Math.PI / 2;

  const rawPointerAngle = Math.atan2(cursor.y - anchor.point.y, cursor.x - anchor.point.x);
  const targetAngle = freeAngle ? rawPointerAngle : snapAngle(rawPointerAngle, 15);
  let deltaRad = targetAngle - baseRefAngle;
  while (deltaRad > Math.PI) deltaRad -= Math.PI * 2;
  while (deltaRad < -Math.PI) deltaRad += Math.PI * 2;

  const cosD = Math.cos(deltaRad);
  const sinD = Math.sin(deltaRad);

  const rotatedVertices = baseVerts.map((v) => {
    // Keep pinned anchor atom stationary
    if (anchor.mode === 'atom' && anchor.atomId && v.mergedAtomId === anchor.atomId) {
      return { ...v };
    }
    const dx = v.x - anchor.point.x;
    const dy = v.y - anchor.point.y;
    const rx = anchor.point.x + dx * cosD - dy * sinD;
    const ry = anchor.point.y + dx * sinD + dy * cosD;
    const snap = findNearestAtom({ x: rx, y: ry }, graph.atoms, SNAP_MERGE_RADIUS);
    return {
      x: snap ? snap.x : rx,
      y: snap ? snap.y : ry,
      element: snap ? snap.element : v.element,
      mergedAtomId: snap?.id,
    };
  });

  const deg = Math.round((deltaRad * 180) / Math.PI);
  return {
    preview: { vertices: rotatedVertices, edges: anchor.basePreview.edges },
    angleDeg: deg,
  };
}

/**
 * Ray-casting point-in-polygon check for freehand Lasso selection.
 */
export function isPointInPolygon(p: Point, polygon: Point[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersect =
      yi > p.y !== yj > p.y &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Compute zig-zag carbon chain points from start to cursor.
 */
export function computeChainPoints(start: Point, cursor: Point): Point[] {
  const dx = cursor.x - start.x;
  const dy = cursor.y - start.y;
  const totalDist = Math.hypot(dx, dy);
  if (totalDist < BOND_LENGTH * 0.45) return [start];

  const baseAngle = snapAngle(Math.atan2(dy, dx), 30);
  const stepAdvance = BOND_LENGTH * Math.cos(Math.PI / 6);
  const numBonds = Math.max(1, Math.min(24, Math.round(totalDist / stepAdvance)));

  const pts: Point[] = [{ x: start.x, y: start.y }];
  let curX = start.x;
  let curY = start.y;
  for (let i = 0; i < numBonds; i++) {
    const offset = i % 2 === 0 ? -Math.PI / 6 : Math.PI / 6;
    const ang = baseAngle + offset;
    curX += Math.cos(ang) * BOND_LENGTH;
    curY += Math.sin(ang) * BOND_LENGTH;
    pts.push({ x: curX, y: curY });
  }
  return pts;
}

/**
 * Find small rings (length 3..8) so double bonds can offset their inner line toward the ring centroid.
 */
export function findBondRingCentroids(graph: MoleculeGraph): Map<string, Point> {
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));
  const adj = new Map<string, Array<{ neighbor: string; bondId: string }>>();
  for (const a of graph.atoms) adj.set(a.id, []);
  for (const b of graph.bonds) {
    adj.get(b.from)?.push({ neighbor: b.to, bondId: b.id });
    adj.get(b.to)?.push({ neighbor: b.from, bondId: b.id });
  }

  const result = new Map<string, Point>();

  for (const b of graph.bonds) {
    if (b.order !== 2) continue;

    const queue: Array<{ node: string; path: string[] }> = [{ node: b.from, path: [b.from] }];
    const visited = new Set<string>([b.from]);
    let foundCycle: string[] | null = null;

    while (queue.length > 0 && !foundCycle) {
      const current = queue.shift()!;
      if (current.path.length >= 8) continue;

      const neighbors = adj.get(current.node) ?? [];
      for (const edge of neighbors) {
        if (edge.bondId === b.id) continue;
        if (edge.neighbor === b.to) {
          foundCycle = [...current.path, b.to];
          break;
        }
        if (!visited.has(edge.neighbor)) {
          visited.add(edge.neighbor);
          queue.push({ node: edge.neighbor, path: [...current.path, edge.neighbor] });
        }
      }
    }

    if (foundCycle && foundCycle.length >= 3) {
      let cx = 0;
      let cy = 0;
      for (const aid of foundCycle) {
        const atom = atomMap.get(aid);
        if (atom) {
          cx += atom.x;
          cy += atom.y;
        }
      }
      result.set(b.id, { x: cx / foundCycle.length, y: cy / foundCycle.length });
    }
  }

  return result;
}

/**
 * Determine whether an atom label should display hydrogens on the LEFT (e.g. HO-, H2N-)
 * or on the RIGHT (e.g. -OH, -NH2), based on the average incoming bond direction.
 */
export function shouldPutHydrogensOnLeft(atom: Atom, graph: MoleculeGraph): boolean {
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));
  let sumDx = 0;
  let count = 0;
  for (const b of graph.bonds) {
    if (b.from === atom.id || b.to === atom.id) {
      const other = atomMap.get(b.from === atom.id ? b.to : b.from);
      if (other) {
        sumDx += other.x - atom.x;
        count++;
      }
    }
  }
  if (count === 0) return false;
  return sumDx > 4;
}
