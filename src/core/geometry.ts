import { Atom, Bond, BondOrder, MoleculeGraph, Point, RingTemplateId } from './types';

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
    return -Math.PI / 6; // -30° upward-right
  }

  if (neighborAngles.length === 1) {
    const a = neighborAngles[0];
    // Pick ±120° zig-zag, preferring the one pointing more horizontally / away from crowding
    const cand1 = normalizeAngle(a + (2 * Math.PI) / 3);
    const cand2 = normalizeAngle(a - (2 * Math.PI) / 3);
    const p1 = { x: origin.x + Math.cos(cand1) * BOND_LENGTH, y: origin.y + Math.sin(cand1) * BOND_LENGTH };
    const p2 = { x: origin.x + Math.cos(cand2) * BOND_LENGTH, y: origin.y + Math.sin(cand2) * BOND_LENGTH };

    // Prefer candidate that stays farther from other existing atoms (avoids collisions)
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
    // Otherwise prefer the more horizontal zig-zag continuation (larger |cos|)
    return Math.abs(Math.cos(cand1)) >= Math.abs(Math.cos(cand2)) ? cand1 : cand2;
  }

  // Sort angles ascending and bisect the largest angular gap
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
  pyridine?: boolean;
  naphthalene?: boolean;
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
  pyridine:     { id: 'pyridine',     label: 'Pyridine',         shortLabel: 'Py', spec: { sides: 6, aromatic: true, pyridine: true } },
  cycloheptane: { id: 'cycloheptane', label: 'Cycloheptane (7)', shortLabel: '7', spec: { sides: 7 } },
  cyclooctane:  { id: 'cyclooctane',  label: 'Cyclooctane (8)',  shortLabel: '8', spec: { sides: 8 } },
  naphthalene:  { id: 'naphthalene',  label: 'Naphthalene',      shortLabel: 'Naph', spec: { sides: 6, aromatic: true, naphthalene: true } },
};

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
  // Perpendicular unit vector
  const nx = -uy * sideSign;
  const ny = ux * sideSign;

  // Distance from edge midpoint to polygon center
  const apothem = edgeLen / (2 * Math.tan(Math.PI / sides));
  const midX = (p0.x + p1.x) / 2;
  const midY = (p0.y + p1.y) / 2;
  const cx = midX + nx * apothem;
  const cy = midY + ny * apothem;

  const startAngle = Math.atan2(p0.y - cy, p0.x - cx);
  const nextAngle = Math.atan2(p1.y - cy, p1.x - cx);
  // Determine winding direction from p0 -> p1 around center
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
  // Classic ChemDraw orientation: point-up for 6-ring (-90°), flat-bottom for 3/4/5-ring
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

/**
 * Compute live preview & placement geometry for any cyclic ring template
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

  if (spec.naphthalene) {
    // Naphthalene = two fused benzene rings (10 atoms, 11 bonds)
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
    const rawPts: Point[] = [
      // Left ring (center at -dx, 0)
      { x: -dx, y: -r },
      { x: 0, y: -dy },
      { x: 0, y: dy },
      { x: -dx, y: r },
      { x: -2 * dx, y: dy },
      { x: -2 * dx, y: -dy },
      // Right ring additional 4 vertices (center at +dx, 0)
      { x: dx, y: -r },
      { x: 2 * dx, y: -dy },
      { x: 2 * dx, y: dy },
      { x: dx, y: r },
    ];
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const vertices = rawPts.map((pt) => {
      const rx = cx + pt.x * cosR - pt.y * sinR;
      const ry = cy + pt.x * sinR + pt.y * cosR;
      const snap = findNearestAtom({ x: rx, y: ry }, graph.atoms, SNAP_MERGE_RADIUS);
      return {
        x: snap ? snap.x : rx,
        y: snap ? snap.y : ry,
        element: snap ? snap.element : 'C',
        mergedAtomId: snap?.id,
      };
    });
    const edges: Array<{ from: number; to: number; order: BondOrder }> = [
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
    return { vertices, edges };
  }

  let pts: Point[];

  if (hoveredBond) {
    const a1 = atomMap.get(hoveredBond.from)!;
    const a2 = atomMap.get(hoveredBond.to)!;

    // Choose the side of the bond that is AWAY from existing neighbors (outward fusion!)
    const candPlus = buildPolygonOnEdge(a1, a2, spec.sides, 1);
    const candMinus = buildPolygonOnEdge(a1, a2, spec.sides, -1);

    const scoreCandidate = (cand: Point[]): number => {
      // Average minimum distance of the new vertices (indices 2..n-1) to existing atoms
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
      // Otherwise pick side toward cursor
      const midX = (a1.x + a2.x) / 2;
      const midY = (a1.y + a2.y) / 2;
      const cross = (a2.x - a1.x) * (cursor.y - midY) - (a2.y - a1.y) * (cursor.x - midX);
      pts = cross >= 0 ? candPlus : candMinus;
    }
  } else if (hoveredAtom) {
    // Attach ring sharing vertex `hoveredAtom`, pointing along optimal sprout angle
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
    const defaultEl = spec.pyridine && idx === 0 ? 'N' : 'C';
    return {
      x: snap ? snap.x : pt.x,
      y: snap ? snap.y : pt.y,
      element: snap ? snap.element : defaultEl,
      mergedAtomId: snap?.id,
    };
  });

  // Determine edges (if fused to an existing double bond, alternate kekule bonds cleanly!)
  let doubleOffset = 0;
  if (spec.aromatic && hoveredBond && hoveredBond.order === 2) {
    doubleOffset = 0; // edge 0->1 is double, so 2->3 and 4->5 are double
  } else if (spec.aromatic && hoveredBond && hoveredBond.order === 1) {
    doubleOffset = 1; // edge 0->1 is single, so 1->2, 3->4, 5->0 are double
  }

  const edges: Array<{ from: number; to: number; order: BondOrder }> = [];
  for (let i = 0; i < spec.sides; i++) {
    const next = (i + 1) % spec.sides;
    const order: BondOrder = spec.aromatic && i % 2 === doubleOffset ? 2 : 1;
    edges.push({ from: i, to: next, order });
  }

  return { vertices, edges };
}

/**
 * Compute zig-zag carbon chain points from start to cursor.
 */
export function computeChainPoints(start: Point, cursor: Point): Point[] {
  const dx = cursor.x - start.x;
  const dy = cursor.y - start.y;
  const totalDist = Math.hypot(dx, dy);
  if (totalDist < BOND_LENGTH * 0.45) return [start];

  // Snap primary axis to 30° increments
  const baseAngle = snapAngle(Math.atan2(dy, dx), 30);
  // Each zig-zag step advances along baseAngle by BOND_LENGTH * cos(30°)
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
 * Returns a map from bondId -> ring centroid point.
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

  // For each bond, run BFS shortest path from b.from to b.to without using b itself (max depth 7 => ring size <= 8)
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
  // If connected bonds are mostly to the RIGHT (sumDx > 0), put H on the LEFT (e.g. HO—C)
  return sumDx > 4;
}
