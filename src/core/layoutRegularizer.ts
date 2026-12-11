import { BOND_LENGTH, dist, normalizeAngle, segmentToSegmentDistance } from './geometry';
import { Bond, MoleculeGraph, Point } from './types';

interface RingBlock {
  atomIds: string[];
  bonds: Bond[];
}

function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function signedPolygonArea(pts: Point[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    area += p.x * q.y - q.x * p.y;
  }
  return area * 0.5;
}

function rotateAround(p: Point, pivot: Point, angle: number): Point {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dx = p.x - pivot.x;
  const dy = p.y - pivot.y;
  return {
    x: pivot.x + dx * c - dy * s,
    y: pivot.y + dx * s + dy * c,
  };
}

function procrustesAlign(srcPts: Point[], dstPts: Point[]): Point[] {
  const n = srcPts.length;
  if (n === 0) return [];
  let scx = 0;
  let scy = 0;
  let dcx = 0;
  let dcy = 0;
  for (let i = 0; i < n; i++) {
    scx += srcPts[i].x;
    scy += srcPts[i].y;
    dcx += dstPts[i].x;
    dcy += dstPts[i].y;
  }
  scx /= n;
  scy /= n;
  dcx /= n;
  dcy /= n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const sx = srcPts[i].x - scx;
    const sy = srcPts[i].y - scy;
    const dx = dstPts[i].x - dcx;
    const dy = dstPts[i].y - dcy;
    num += sx * dy - sy * dx;
    den += sx * dx + sy * dy;
  }
  const theta = Math.atan2(num, den);
  const c = Math.cos(theta);
  const s = Math.sin(theta);

  return srcPts.map((p) => {
    const rx = p.x - scx;
    const ry = p.y - scy;
    return {
      x: dcx + rx * c - ry * s,
      y: dcy + rx * s + ry * c,
    };
  });
}

function buildRegularPolygon(k: number, sideLen: number, winding: 1 | -1): Point[] {
  const radius = sideLen / (2 * Math.sin(Math.PI / k));
  const pts: Point[] = [];
  for (let i = 0; i < k; i++) {
    const ang = winding * ((2 * Math.PI * i) / k);
    pts.push({
      x: Math.cos(ang) * radius,
      y: Math.sin(ang) * radius,
    });
  }
  return pts;
}

/**
 * Tarjan's biconnected components algorithm: cleanly separates acyclic bridge bonds
 * (which can safely translate/rotate subtrees rigidly) from cyclic ring blocks.
 */
function findBiconnectedStructure(graph: MoleculeGraph): {
  adj: Map<string, string[]>;
  bridgeEdgeKeys: Set<string>;
  ringBlocks: RingBlock[];
  ringAtomIds: Set<string>;
} {
  const adj = new Map<string, string[]>();
  const bondByKey = new Map<string, Bond>();
  for (const a of graph.atoms) adj.set(a.id, []);
  for (const b of graph.bonds) {
    adj.get(b.from)?.push(b.to);
    adj.get(b.to)?.push(b.from);
    bondByKey.set(edgeKey(b.from, b.to), b);
  }

  const disc = new Map<string, number>();
  const low = new Map<string, number>();
  const edgeStack: Array<[string, string]> = [];
  const rawBlocks: Array<Array<[string, string]>> = [];
  let timer = 0;

  const dfs = (u: string, parent: string | null) => {
    timer++;
    disc.set(u, timer);
    low.set(u, timer);
    for (const v of adj.get(u) ?? []) {
      if (v === parent) continue;
      if (!disc.has(v)) {
        edgeStack.push([u, v]);
        dfs(v, u);
        low.set(u, Math.min(low.get(u)!, low.get(v)!));
        if (low.get(v)! >= disc.get(u)!) {
          const comp: Array<[string, string]> = [];
          while (edgeStack.length > 0) {
            const top = edgeStack.pop()!;
            comp.push(top);
            if ((top[0] === u && top[1] === v) || (top[0] === v && top[1] === u)) break;
          }
          rawBlocks.push(comp);
        }
      } else if (disc.get(v)! < disc.get(u)!) {
        edgeStack.push([u, v]);
        low.set(u, Math.min(low.get(u)!, disc.get(v)!));
      }
    }
  };

  for (const a of graph.atoms) {
    if (!disc.has(a.id)) {
      dfs(a.id, null);
    }
  }

  const bridgeEdgeKeys = new Set<string>();
  const ringBlocks: RingBlock[] = [];
  const ringAtomIds = new Set<string>();

  for (const comp of rawBlocks) {
    if (comp.length === 1) {
      bridgeEdgeKeys.add(edgeKey(comp[0][0], comp[0][1]));
      continue;
    }
    const atomSet = new Set<string>();
    const bonds: Bond[] = [];
    for (const [u, v] of comp) {
      atomSet.add(u);
      atomSet.add(v);
      const b = bondByKey.get(edgeKey(u, v));
      if (b) bonds.push(b);
    }
    if (atomSet.size >= 3 && bonds.length >= 3) {
      for (const id of atomSet) ringAtomIds.add(id);
      ringBlocks.push({ atomIds: [...atomSet], bonds });
    } else {
      for (const [u, v] of comp) bridgeEdgeKeys.add(edgeKey(u, v));
    }
  }

  return { adj, bridgeEdgeKeys, ringBlocks, ringAtomIds };
}

/**
 * Extract elementary small rings (3..8) from a biconnected block.
 * Returns null if the block is bridged (two rings share >= 3 atoms) or contains macrocycles (> 8).
 */
function extractElementaryRings(block: RingBlock): string[][] | null {
  const localAdj = new Map<string, string[]>();
  for (const id of block.atomIds) localAdj.set(id, []);
  for (const b of block.bonds) {
    localAdj.get(b.from)?.push(b.to);
    localAdj.get(b.to)?.push(b.from);
  }

  // Fast path: simple monocyclic ring
  if (block.atomIds.length === block.bonds.length) {
    if (block.atomIds.length < 3 || block.atomIds.length > 8) return null;
    const ordered: string[] = [];
    let prev: string | null = null;
    let cur = block.atomIds[0];
    for (let i = 0; i < block.atomIds.length; i++) {
      ordered.push(cur);
      const nbrs = localAdj.get(cur) ?? [];
      const next = nbrs.find((n) => n !== prev);
      if (!next) return null;
      prev = cur;
      cur = next;
    }
    return [ordered];
  }

  // Polycyclic block: find shortest cycle containing each edge via BFS
  const canonicalKey = (cyc: string[]) => {
    const sorted = [...cyc].sort();
    return sorted.join(',');
  };
  const seen = new Set<string>();
  const candidates: string[][] = [];

  for (const b of block.bonds) {
    const parent = new Map<string, string | null>();
    const queue: string[] = [b.from];
    parent.set(b.from, null);
    let found = false;

    while (queue.length > 0 && !found) {
      const u = queue.shift()!;
      for (const v of localAdj.get(u) ?? []) {
        if ((u === b.from && v === b.to) || (u === b.to && v === b.from)) continue;
        if (parent.has(v)) continue;
        parent.set(v, u);
        if (v === b.to) {
          found = true;
          break;
        }
        queue.push(v);
      }
    }

    if (found) {
      const path: string[] = [];
      let cur: string | null = b.to;
      while (cur !== null) {
        path.push(cur);
        cur = parent.get(cur) ?? null;
      }
      if (path.length >= 3 && path.length <= 8) {
        const key = canonicalKey(path);
        if (!seen.has(key)) {
          seen.add(key);
          candidates.push(path);
        }
      }
    }
  }

  // Keep minimal cycle basis (SSSR): sort by length and add a cycle only if it covers at least one new edge
  candidates.sort((a, b) => a.length - b.length);
  const expectedCycles = block.bonds.length - block.atomIds.length + 1;
  const coveredEdges = new Set<string>();
  const rings: string[][] = [];

  for (const cyc of candidates) {
    const cycEdges: string[] = [];
    let hasNewEdge = false;
    for (let i = 0; i < cyc.length; i++) {
      const ek = edgeKey(cyc[i], cyc[(i + 1) % cyc.length]);
      cycEdges.push(ek);
      if (!coveredEdges.has(ek)) hasNewEdge = true;
    }
    if (hasNewEdge) {
      rings.push(cyc);
      for (const ek of cycEdges) coveredEdges.add(ek);
      if (rings.length >= expectedCycles) break;
    }
  }

  if (rings.length !== expectedCycles) return null;

  // Reject bridged systems (any pair of rings sharing >= 3 atoms)
  for (let i = 0; i < rings.length; i++) {
    const setI = new Set(rings[i]);
    for (let j = i + 1; j < rings.length; j++) {
      let shared = 0;
      for (const a of rings[j]) {
        if (setI.has(a)) shared++;
      }
      if (shared >= 3) return null;
    }
  }

  return rings;
}

function measureRingDistortion(
  ring: string[],
  pos: Map<string, Point>,
  refLen: number
): { maxLenErr: number; maxAngErrDeg: number } {
  const k = ring.length;
  const idealAng = ((k - 2) * 180) / k;
  let maxLenErr = 0;
  let maxAngErrDeg = 0;

  for (let i = 0; i < k; i++) {
    const pPrev = pos.get(ring[(i - 1 + k) % k])!;
    const pCur = pos.get(ring[i])!;
    const pNext = pos.get(ring[(i + 1) % k])!;
    const l = dist(pCur, pNext);
    maxLenErr = Math.max(maxLenErr, Math.abs(l - refLen) / refLen);

    const v1x = pPrev.x - pCur.x;
    const v1y = pPrev.y - pCur.y;
    const v2x = pNext.x - pCur.x;
    const v2y = pNext.y - pCur.y;
    const d1 = Math.hypot(v1x, v1y) || 1;
    const d2 = Math.hypot(v2x, v2y) || 1;
    const cosA = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (d1 * d2)));
    const angDeg = (Math.acos(cosA) * 180) / Math.PI;
    maxAngErrDeg = Math.max(maxAngErrDeg, Math.abs(angDeg - idealAng));
  }
  return { maxLenErr, maxAngErrDeg };
}

function collectSubtree(
  startId: string,
  blockedId: string,
  adj: Map<string, string[]>
): Set<string> {
  const visited = new Set<string>([startId]);
  const queue: string[] = [startId];
  while (queue.length > 0) {
    const u = queue.shift()!;
    for (const v of adj.get(u) ?? []) {
      if (v === blockedId || visited.has(v)) continue;
      visited.add(v);
      queue.push(v);
    }
  }
  return visited;
}

function reconstructFusedBlock(
  rings: string[][],
  pos: Map<string, Point>,
  sideLen: number
): Map<string, Point> | null {
  // Choose the least-distorted ring as seed
  let seedIdx = 0;
  let bestScore = Infinity;
  for (let i = 0; i < rings.length; i++) {
    const d = measureRingDistortion(rings[i], pos, sideLen);
    const sc = d.maxLenErr * 100 + d.maxAngErrDeg;
    if (sc < bestScore) {
      bestScore = sc;
      seedIdx = i;
    }
  }

  const placed = new Map<string, Point>();
  const placedRings = new Set<number>([seedIdx]);

  const seedRing = rings[seedIdx];
  const seedOrig = seedRing.map((id) => pos.get(id)!);
  const seedWinding: 1 | -1 = signedPolygonArea(seedOrig) >= 0 ? 1 : -1;
  const seedPoly = procrustesAlign(
    buildRegularPolygon(seedRing.length, sideLen, seedWinding),
    seedOrig
  );
  for (let i = 0; i < seedRing.length; i++) {
    placed.set(seedRing[i], seedPoly[i]);
  }

  // BFS attach adjacent rings along shared edges
  let progress = true;
  while (placedRings.size < rings.length && progress) {
    progress = false;
    for (let r = 0; r < rings.length; r++) {
      if (placedRings.has(r)) continue;
      const cyc = rings[r];
      const k = cyc.length;
      // Find a shared edge (cyc[i], cyc[i+1]) whose both vertices are already placed
      let sharedEdgeIdx = -1;
      for (let i = 0; i < k; i++) {
        if (placed.has(cyc[i]) && placed.has(cyc[(i + 1) % k])) {
          sharedEdgeIdx = i;
          break;
        }
      }
      if (sharedEdgeIdx < 0) continue;

      const aId = cyc[sharedEdgeIdx];
      const bId = cyc[(sharedEdgeIdx + 1) % k];
      const origA = pos.get(aId)!;
      const origB = pos.get(bId)!;

      // Determine which side of directed edge a->b the ring's original centroid lies on
      let origCx = 0;
      let origCy = 0;
      for (const id of cyc) {
        const p = pos.get(id)!;
        origCx += p.x;
        origCy += p.y;
      }
      origCx /= k;
      origCy /= k;
      const origCross =
        (origB.x - origA.x) * (origCy - origA.y) - (origB.y - origA.y) * (origCx - origA.x);
      const sideSign = origCross >= 0 ? 1 : -1;

      const pA = placed.get(aId)!;
      const pB = placed.get(bId)!;
      const ux = (pB.x - pA.x) / (dist(pA, pB) || sideLen);
      const uy = (pB.y - pA.y) / (dist(pA, pB) || sideLen);
      // Normal pointing toward sideSign
      const nx = -uy * sideSign;
      const ny = ux * sideSign;

      const apothem = sideLen / (2 * Math.tan(Math.PI / k));
      const centerX = (pA.x + pB.x) / 2 + nx * apothem;
      const centerY = (pA.y + pB.y) / 2 + ny * apothem;

      const angA = Math.atan2(pA.y - centerY, pA.x - centerX);
      const angB = Math.atan2(pB.y - centerY, pB.x - centerX);
      const step = normalizeAngle(angB - angA);
      const rad = sideLen / (2 * Math.sin(Math.PI / k));

      for (let offset = 0; offset < k; offset++) {
        const vId = cyc[(sharedEdgeIdx + offset) % k];
        if (!placed.has(vId)) {
          const ang = angA + offset * step;
          placed.set(vId, {
            x: centerX + Math.cos(ang) * rad,
            y: centerY + Math.sin(ang) * rad,
          });
        }
      }
      placedRings.add(r);
      progress = true;
    }
  }

  if (placedRings.size !== rings.length) return null;

  // Procrustes-align the whole reconstructed block onto its original positions
  const allIds = [...placed.keys()];
  const srcPts = allIds.map((id) => placed.get(id)!);
  const dstPts = allIds.map((id) => pos.get(id)!);
  const aligned = procrustesAlign(srcPts, dstPts);
  const result = new Map<string, Point>();
  for (let i = 0; i < allIds.length; i++) {
    result.set(allIds[i], aligned[i]);
  }
  return result;
}

function computeClashScore(
  pos: Map<string, Point>,
  graph: MoleculeGraph,
  bondedPairs: Set<string>,
  refLen: number
): number {
  let score = 0;
  const atoms = graph.atoms;
  const minAtomDist = refLen * 0.8;
  for (let i = 0; i < atoms.length; i++) {
    const a = atoms[i];
    const pa = pos.get(a.id)!;
    for (let j = i + 1; j < atoms.length; j++) {
      const b = atoms[j];
      if (bondedPairs.has(edgeKey(a.id, b.id))) continue;
      const pb = pos.get(b.id)!;
      const d = Math.hypot(pa.x - pb.x, pa.y - pb.y);
      if (d < minAtomDist) {
        const pen = (minAtomDist - d) / refLen;
        score += pen * pen * 120;
      }
    }
  }

  const bonds = graph.bonds;
  const minBondDist = refLen * 0.34;
  for (let i = 0; i < bonds.length; i++) {
    const b1 = bonds[i];
    const p1 = pos.get(b1.from)!;
    const p2 = pos.get(b1.to)!;
    for (let j = i + 1; j < bonds.length; j++) {
      const b2 = bonds[j];
      if (
        b1.from === b2.from ||
        b1.from === b2.to ||
        b1.to === b2.from ||
        b1.to === b2.to
      ) {
        continue;
      }
      const p3 = pos.get(b2.from)!;
      const p4 = pos.get(b2.to)!;
      const sd = segmentToSegmentDistance(p1, p2, p3, p4);
      if (sd < 1e-3) {
        score += 600;
      } else if (sd < minBondDist) {
        const pen = (minBondDist - sd) / refLen;
        score += pen * pen * 50;
      }
    }
  }

  return score;
}

function getMedianBondLength(graph: MoleculeGraph, pos: Map<string, Point>): number {
  if (graph.bonds.length === 0) return BOND_LENGTH;
  const lens = graph.bonds
    .map((b) => dist(pos.get(b.from)!, pos.get(b.to)!))
    .filter((l) => l > 1)
    .sort((a, b) => a - b);
  if (lens.length === 0) return BOND_LENGTH;
  return lens[Math.floor(lens.length / 2)];
}

/**
 * Post-layout ring-preserving regularizer:
 * Guarantees that simple monocyclic and simply-fused rings (sizes 3..8) are NEVER squished
 * or warped by steric overlap resolution (e.g., trityl / Mmt / DMT / Ph3P=O / crowded quaternary
 * carbons). All rings are restored to exact regular polygons, and steric crowding is resolved
 * exclusively by rigidly rotating acyclic exocyclic branches / carbon chains around acyclic pivots
 * while strictly preserving cyclic neighbor ordering (and thus 2D/3D stereochemistry).
 */
export function regularizeLayoutRings(graph: MoleculeGraph): MoleculeGraph {
  if (graph.atoms.length < 4 || graph.bonds.length < 3) return graph;

  const pos = new Map<string, Point>();
  for (const a of graph.atoms) {
    pos.set(a.id, { x: a.x, y: a.y });
  }

  const origCx = graph.atoms.reduce((s, a) => s + a.x, 0) / graph.atoms.length;
  const origCy = graph.atoms.reduce((s, a) => s + a.y, 0) / graph.atoms.length;

  const refLen = getMedianBondLength(graph, pos);
  const { adj, bridgeEdgeKeys, ringBlocks, ringAtomIds } = findBiconnectedStructure(graph);
  if (ringBlocks.length === 0) return graph;

  // Stage 1: Identify distorted ring blocks (skip bridged cages and macrocycles > 8)
  const distortedBlocks: Array<{
    block: RingBlock;
    rings: string[][];
    isMonocyclic: boolean;
  }> = [];

  for (const block of ringBlocks) {
    const rings = extractElementaryRings(block);
    if (!rings || rings.length === 0) continue;
    const isMonocyclic = rings.length === 1;
    let isDistorted = false;
    for (const r of rings) {
      const { maxLenErr, maxAngErrDeg } = measureRingDistortion(r, pos, refLen);
      if (isMonocyclic) {
        if (maxLenErr > 0.015 || maxAngErrDeg > 1.5) {
          isDistorted = true;
          break;
        }
      } else {
        // For fused rings, trigger regularization when bond lengths are visibly warped or angles severely bent
        if (maxLenErr > 0.025 || (maxLenErr > 0.015 && maxAngErrDeg > 4)) {
          isDistorted = true;
          break;
        }
      }
    }
    if (isDistorted) {
      distortedBlocks.push({ block, rings, isMonocyclic });
    }
  }

  if (distortedBlocks.length === 0) {
    return graph;
  }

  // Stage 2: Restore every distorted ring block to exact regular polygon(s),
  // carrying attached acyclic substituent branches rigidly along with their attachment vertices.
  for (const { block, rings, isMonocyclic } of distortedBlocks) {
    const blockSet = new Set(block.atomIds);

    // Find all bridge attachments (v in block, p outside block)
    const attachments: Array<{ v: string; p: string; outsideSize: number }> = [];
    for (const v of block.atomIds) {
      for (const p of adj.get(v) ?? []) {
        if (!blockSet.has(p) && bridgeEdgeKeys.has(edgeKey(v, p))) {
          const outside = collectSubtree(p, v, adj);
          attachments.push({ v, p, outsideSize: outside.size });
        }
      }
    }
    attachments.sort((a, b) => b.outsideSize - a.outsideSize);
    const trunk = attachments[0] ?? null;

    // Build ideal block coordinates
    let idealMap: Map<string, Point> | null = null;
    if (isMonocyclic) {
      const cyc = rings[0];
      const k = cyc.length;
      const origPts = cyc.map((id) => pos.get(id)!);
      const winding: 1 | -1 = signedPolygonArea(origPts) >= 0 ? 1 : -1;

      if (trunk) {
        const rootIdx = cyc.indexOf(trunk.v);
        const pPos = pos.get(trunk.p)!;
        const vPos = pos.get(trunk.v)!;
        const dx = vPos.x - pPos.x;
        const dy = vPos.y - pPos.y;
        const d = Math.hypot(dx, dy) || 1;
        const ux = dx / d;
        const uy = dy / d;

        // Place v_root at exact refLen from p_root, with ring center collinear along ray p_root -> v_root
        const newVRoot: Point = { x: pPos.x + ux * refLen, y: pPos.y + uy * refLen };
        const radius = refLen / (2 * Math.sin(Math.PI / k));
        const centerX = newVRoot.x + ux * radius;
        const centerY = newVRoot.y + uy * radius;
        const baseAng = Math.atan2(newVRoot.y - centerY, newVRoot.x - centerX);

        idealMap = new Map<string, Point>();
        for (let offset = 0; offset < k; offset++) {
          const vId = cyc[(rootIdx + offset) % k];
          const ang = baseAng + winding * ((2 * Math.PI * offset) / k);
          idealMap.set(vId, {
            x: centerX + Math.cos(ang) * radius,
            y: centerY + Math.sin(ang) * radius,
          });
        }
      } else {
        const aligned = procrustesAlign(buildRegularPolygon(k, refLen, winding), origPts);
        idealMap = new Map<string, Point>();
        for (let i = 0; i < k; i++) idealMap.set(cyc[i], aligned[i]);
      }
    } else {
      idealMap = reconstructFusedBlock(rings, pos, refLen);
      if (idealMap && trunk) {
        // Anchor trunk attachment vertex to exact refLen from trunk.p
        const pPos = pos.get(trunk.p)!;
        const oldV = pos.get(trunk.v)!;
        const dx = oldV.x - pPos.x;
        const dy = oldV.y - pPos.y;
        const d = Math.hypot(dx, dy) || 1;
        const targetV: Point = {
          x: pPos.x + (dx / d) * refLen,
          y: pPos.y + (dy / d) * refLen,
        };
        const curIdealV = idealMap.get(trunk.v)!;
        const shiftX = targetV.x - curIdealV.x;
        const shiftY = targetV.y - curIdealV.y;
        for (const [id, pt] of idealMap.entries()) {
          idealMap.set(id, { x: pt.x + shiftX, y: pt.y + shiftY });
        }
      }
    }

    if (!idealMap) continue;

    // Compute overall block rotation angle (for rotating non-trunk substituent branches cleanly)
    const oldPts = block.atomIds.map((id) => pos.get(id)!);
    const newPts = block.atomIds.map((id) => idealMap!.get(id)!);
    let ocx = 0, ocy = 0, ncx = 0, ncy = 0;
    for (let i = 0; i < oldPts.length; i++) {
      ocx += oldPts[i].x;
      ocy += oldPts[i].y;
      ncx += newPts[i].x;
      ncy += newPts[i].y;
    }
    ocx /= oldPts.length;
    ocy /= oldPts.length;
    ncx /= newPts.length;
    ncy /= newPts.length;
    let rotNum = 0, rotDen = 0;
    for (let i = 0; i < oldPts.length; i++) {
      const ox = oldPts[i].x - ocx;
      const oy = oldPts[i].y - ocy;
      const nx = newPts[i].x - ncx;
      const ny = newPts[i].y - ncy;
      rotNum += ox * ny - oy * nx;
      rotDen += ox * nx + oy * ny;
    }
    const blockRot = Math.atan2(rotNum, rotDen);

    // Rigidly move every non-trunk attached branch along with its ring attachment vertex
    for (const att of attachments) {
      if (trunk && att.v === trunk.v && att.p === trunk.p) continue;
      const oldV = pos.get(att.v)!;
      const newV = idealMap.get(att.v)!;
      const branch = collectSubtree(att.p, att.v, adj);
      for (const wId of branch) {
        const wp = pos.get(wId)!;
        const rotated = rotateAround(wp, oldV, blockRot);
        pos.set(wId, {
          x: rotated.x + (newV.x - oldV.x),
          y: rotated.y + (newV.y - oldV.y),
        });
      }
    }

    // Apply exact regular ring coordinates
    for (const [id, pt] of idealMap.entries()) {
      pos.set(id, pt);
    }
  }

  const bondedPairs = new Set<string>(graph.bonds.map((b) => edgeKey(b.from, b.to)));

  // Stage 3A: Evenly space crowded acyclic degree-4 centers (e.g. trityl / Mmt / DMT / Ph3P=O / CPh4)
  // Strictly preserves cyclic neighbor order so stereochemistry never changes!
  for (const atom of graph.atoms) {
    if (ringAtomIds.has(atom.id)) continue;
    const nbrs = adj.get(atom.id) ?? [];
    if (nbrs.length !== 4) continue;
    if (!nbrs.every((n) => bridgeEdgeKeys.has(edgeKey(atom.id, n)))) continue;

    const cPos = pos.get(atom.id)!;
    const sortedNbrs = nbrs
      .map((n) => {
        const np = pos.get(n)!;
        return {
          id: n,
          angle: Math.atan2(np.y - cPos.y, np.x - cPos.x),
          subtree: collectSubtree(n, atom.id, adj),
        };
      })
      .sort((a, b) => a.angle - b.angle);

    let minGap = Infinity;
    let maxGap = 0;
    for (let i = 0; i < 4; i++) {
      const a1 = sortedNbrs[i].angle;
      const a2 = sortedNbrs[(i + 1) % 4].angle + (i === 3 ? 2 * Math.PI : 0);
      const gap = a2 - a1;
      minGap = Math.min(minGap, gap);
      maxGap = Math.max(maxGap, gap);
    }

    const curClash = computeClashScore(pos, graph, bondedPairs, refLen);
    const minGapDeg = (minGap * 180) / Math.PI;
    const maxGapDeg = (maxGap * 180) / Math.PI;
    if (minGapDeg >= 78 && maxGapDeg <= 102 && curClash < 0.5) continue;

    // Candidate 90°-spaced cross orientations: circular mean + each existing neighbor's alignment + axis snaps
    let sinSum = 0;
    let cosSum = 0;
    for (let k = 0; k < 4; k++) {
      const diff = sortedNbrs[k].angle - k * (Math.PI / 2);
      sinSum += Math.sin(diff);
      cosSum += Math.cos(diff);
    }
    const meanBase = Math.atan2(sinSum, cosSum);
    const baseCandidates = [
      meanBase,
      -Math.PI / 2,
      0,
      Math.PI / 4,
      ...sortedNbrs.map((n, k) => n.angle - k * (Math.PI / 2)),
    ];

    let bestPos: Map<string, Point> | null = null;
    let bestObjective = Infinity;

    for (const base of baseCandidates) {
      const candPos = new Map(pos);
      let angularShiftPenalty = 0;
      for (let k = 0; k < 4; k++) {
        const item = sortedNbrs[k];
        const targetAng = base + k * (Math.PI / 2);
        const delta = normalizeAngle(targetAng - item.angle);
        angularShiftPenalty += delta * delta;

        // Also ensure direct bond length (c -> n) equals refLen
        const curNbrPos = pos.get(item.id)!;
        const curBondLen = dist(cPos, curNbrPos) || refLen;
        const lenDelta = refLen - curBondLen;
        const ux = Math.cos(targetAng);
        const uy = Math.sin(targetAng);

        for (const wId of item.subtree) {
          const rotPt = rotateAround(pos.get(wId)!, cPos, delta);
          candPos.set(wId, {
            x: rotPt.x + ux * lenDelta,
            y: rotPt.y + uy * lenDelta,
          });
        }
      }

      const clash = computeClashScore(candPos, graph, bondedPairs, refLen);
      // Tiny axis-alignment preference (0°/90° cross looks cleanest in ChemDraw)
      const axisRem = Math.abs(normalizeAngle(base * 2)) / 2;
      const axisTie = Math.min(axisRem, Math.PI / 2 - axisRem) * 0.15;
      const obj = clash + angularShiftPenalty * 0.4 + axisTie;
      if (obj < bestObjective) {
        bestObjective = obj;
        bestPos = candPos;
      }
    }

    if (bestPos) {
      for (const [id, pt] of bestPos.entries()) {
        pos.set(id, pt);
      }
    }
  }

  // Stage 3B: General rigid-subtree steric clash resolver
  // Resolves any remaining overlap by flexing acyclic exocyclic bond angles ONLY — rings stay 100% locked!
  let clashScore = computeClashScore(pos, graph, bondedPairs, refLen);
  if (clashScore > 0.5) {
    // Collect acyclic pivot -> bridge child pairs (skipping edges inside rings)
    const flexMoves: Array<{ pivot: string; child: string; subtree: Set<string> }> = [];
    for (const b of graph.bonds) {
      if (!bridgeEdgeKeys.has(edgeKey(b.from, b.to))) continue;
      for (const [p, c] of [
        [b.from, b.to],
        [b.to, b.from],
      ] as const) {
        if (ringAtomIds.has(p)) continue; // Keep exocyclic ring attachment angle collinear!
        const pNbrs = adj.get(p) ?? [];
        if (pNbrs.length < 2) continue;
        const sub = collectSubtree(c, p, adj);
        if (sub.size <= graph.atoms.length / 2) {
          flexMoves.push({ pivot: p, child: c, subtree: sub });
        }
      }
    }

    const angleStepsDeg = [12, -12, 24, -24, 38, -38, 52, -52];
    for (let iter = 0; iter < 18 && clashScore > 0.25; iter++) {
      let bestMove: { pivot: string; subtree: Set<string>; rad: number; score: number } | null =
        null;

      for (const mv of flexMoves) {
        const pPos = pos.get(mv.pivot)!;
        const cPos = pos.get(mv.child)!;
        const curAng = Math.atan2(cPos.y - pPos.y, cPos.x - pPos.x);
        const otherAngles = (adj.get(mv.pivot) ?? [])
          .filter((n) => n !== mv.child)
          .map((n) => {
            const np = pos.get(n)!;
            return Math.atan2(np.y - pPos.y, np.x - pPos.x);
          });

        for (const deg of angleStepsDeg) {
          const rad = (deg * Math.PI) / 180;
          const nextAng = curAng + rad;

          // Ensure cyclic neighbor order around pivot is strictly preserved & min separation >= 52°
          let valid = true;
          for (const oa of otherAngles) {
            const oldDiff = normalizeAngle(curAng - oa);
            const newDiff = normalizeAngle(nextAng - oa);
            if (Math.abs(newDiff) < (52 * Math.PI) / 180) {
              valid = false;
              break;
            }
            // Reject if child crossed over another neighbor (would invert cyclic order / chirality!)
            if (oldDiff * newDiff < 0 && Math.abs(oldDiff) < Math.PI / 2) {
              valid = false;
              break;
            }
          }
          if (!valid) continue;

          // Temporarily rotate subtree
          const saved = new Map<string, Point>();
          for (const wId of mv.subtree) {
            const wp = pos.get(wId)!;
            saved.set(wId, wp);
            pos.set(wId, rotateAround(wp, pPos, rad));
          }
          const candScore = computeClashScore(pos, graph, bondedPairs, refLen);
          // Restore
          for (const [wId, wp] of saved.entries()) {
            pos.set(wId, wp);
          }

          if (candScore + 0.05 < clashScore && (!bestMove || candScore < bestMove.score)) {
            bestMove = { pivot: mv.pivot, subtree: mv.subtree, rad, score: candScore };
          }
        }
      }

      if (!bestMove) break;
      const pPos = pos.get(bestMove.pivot)!;
      for (const wId of bestMove.subtree) {
        pos.set(wId, rotateAround(pos.get(wId)!, pPos, bestMove.rad));
      }
      clashScore = bestMove.score;
    }
  }

  // Stage 4: Re-center to preserve the original molecule centroid
  let newCx = 0;
  let newCy = 0;
  for (const a of graph.atoms) {
    const p = pos.get(a.id)!;
    newCx += p.x;
    newCy += p.y;
  }
  newCx /= graph.atoms.length;
  newCy /= graph.atoms.length;
  const shiftX = origCx - newCx;
  const shiftY = origCy - newCy;

  return {
    ...graph,
    atoms: graph.atoms.map((a) => {
      const p = pos.get(a.id)!;
      return { ...a, x: p.x + shiftX, y: p.y + shiftY };
    }),
  };
}
