import { computeImplicitHydrogens, formatCharge, getBondOrderSum, getElementInfo, toSubscript } from './elements';
import { FUNCTIONAL_GROUPS, getDynamicSuperatomLabel } from './functionalGroups';
import {
  computeCurvedArrowControlPoint,
  computeOptimalSproutAngle,
  estimateMultilineTextBounds,
  findBondRingCentroids,
  shouldPutHydrogensOnLeft,
} from './geometry';
import { ArrowStyle, Atom, Bond, MoleculeGraph, StereoLabels } from './types';

export interface RenderAtomLabel {
  text: string;
  chargeText: string;
  color: string;
  visible: boolean;
  /** Estimated pill box width in SVG world units for clean bond clipping & halos */
  width: number;
  /** Estimated pill box height in SVG world units */
  height: number;
  /** SVG text-anchor so bonded atom sits centered on (atom.x, atom.y) */
  textAnchor: 'start' | 'middle' | 'end';
  /** Horizontal offset from atom.x for <text x={atom.x + textOffsetX}> */
  textOffsetX: number;
  /** Horizontal offset from atom.x of the visual pill box center */
  boxCenterOffsetX: number;
}

const ISOLATED_H_FIRST_ELEMENTS = new Set(['O', 'S', 'Se', 'F', 'Cl', 'Br', 'I']);

export function measureTextWidth(text: string): number {
  let rawW = 0;
  for (const ch of text) {
    if ('WMOGQ'.includes(ch)) rawW += 10.4;
    else if (ch >= 'A' && ch <= 'Z') rawW += 9.2;
    else if ('iltfr-'.includes(ch)) rawW += 5.2;
    else if (ch >= 'a' && ch <= 'z') rawW += 7.8;
    else if ('₀₁₂₃₄₅₆₇₈₉'.includes(ch)) rawW += 6.4;
    else rawW += 8.2;
  }
  return rawW;
}

export function estimateLabelSize(text: string, chargeText: string): { width: number; height: number } {
  if (!text) return { width: 0, height: 0 };
  const rawW = measureTextWidth(text) + (chargeText ? chargeText.length * 6.5 : 0);
  return {
    width: Math.max(16, Math.ceil(rawW + 6)),
    height: 19,
  };
}

function buildAlignedLabel(
  text: string,
  chargeText: string,
  color: string,
  anchorSymbol: string,
  left: boolean,
  centered: boolean
): RenderAtomLabel {
  const baseW = measureTextWidth(text);
  const chargeW = chargeText ? chargeText.length * 6.5 : 0;
  const totalW = baseW + chargeW;
  const width = Math.max(16, Math.ceil(totalW + 6));
  const height = 19;

  if (centered || (text === anchorSymbol && !chargeText)) {
    return {
      text,
      chargeText,
      color,
      visible: true,
      width,
      height,
      textAnchor: 'middle',
      textOffsetX: 0,
      boxCenterOffsetX: 0,
    };
  }

  if (!left) {
    // Bond approaches from left/vertical: anchor atom is at start of label (e.g. —NH₂, —OMe, —COOH)
    const anchorW =
      anchorSymbol && text.startsWith(anchorSymbol)
        ? measureTextWidth(anchorSymbol)
        : Math.min(baseW, 12);
    return {
      text,
      chargeText,
      color,
      visible: true,
      width,
      height,
      textAnchor: 'start',
      textOffsetX: -anchorW / 2,
      boxCenterOffsetX: (totalW - anchorW) / 2,
    };
  }

  // Bond approaches from right: anchor atom is at end of label (e.g. H₂N—, MeO—, HOOC—)
  const anchorW =
    anchorSymbol && text.endsWith(anchorSymbol)
      ? measureTextWidth(anchorSymbol)
      : Math.min(baseW, 12);
  return {
    text,
    chargeText,
    color,
    visible: true,
    width,
    height,
    textAnchor: 'end',
    textOffsetX: anchorW / 2 + chargeW,
    boxCenterOffsetX: anchorW / 2 + chargeW - totalW / 2,
  };
}

const HIDDEN_LABEL: RenderAtomLabel = {
  text: '',
  chargeText: '',
  color: '#0f172a',
  visible: false,
  width: 0,
  height: 0,
  textAnchor: 'middle',
  textOffsetX: 0,
  boxCenterOffsetX: 0,
};

export function getAtomRenderLabel(
  atom: Atom,
  graph: MoleculeGraph,
  useCpkColors: boolean
): RenderAtomLabel {
  const degree = graph.bonds.reduce((acc, b) => acc + (b.from === atom.id || b.to === atom.id ? 1 : 0), 0);
  const isCircledCharge = atom.charge !== 0 && atom.chargeStyle === 'circled';

  if (atom.superatom && FUNCTIONAL_GROUPS[atom.superatom]) {
    const def = FUNCTIONAL_GROUPS[atom.superatom];
    const left = shouldPutHydrogensOnLeft(atom, graph);
    const extBondOrder = getBondOrderSum(atom.id, graph.bonds);
    const dyn = getDynamicSuperatomLabel(atom.superatom, extBondOrder, left);
    if (!dyn.visible) return HIDDEN_LABEL;
    const color = atom.color ?? (useCpkColors ? getElementInfo(def.colorElement).cpkColor : '#0f172a');
    const chargeText = isCircledCharge ? '' : formatCharge(atom.charge);
    const anchorEl = def.atoms[0]?.element ?? atom.element;
    return buildAlignedLabel(dyn.text, chargeText, color, anchorEl, left, degree === 0);
  }

  const impH = computeImplicitHydrogens(atom, graph.bonds);
  const chargeText = isCircledCharge ? '' : formatCharge(atom.charge);

  // Standard skeletal rule: hide Carbon unless isolated, plain-charged, or explicitly toggled via showLabel
  // (Circled charges ⊕/⊖ and radical dots • render cleanly right beside skeletal Carbon vertices!)
  if (atom.element === 'C' && degree > 0 && (atom.charge === 0 || isCircledCharge) && !atom.showLabel) {
    return HIDDEN_LABEL;
  }

  const info = getElementInfo(atom.element);
  const color = atom.color ?? (useCpkColors ? info.cpkColor : '#0f172a');
  const hPart = impH > 0 ? `H${impH > 1 ? toSubscript(impH) : ''}` : '';
  const left =
    degree === 0
      ? ISOLATED_H_FIRST_ELEMENTS.has(atom.element)
      : shouldPutHydrogensOnLeft(atom, graph);
  const text = hPart && left ? `${hPart}${atom.element}` : `${atom.element}${hPart}`;

  return buildAlignedLabel(text, chargeText, color, atom.element, left, degree === 0);
}

export interface AtomSymbolDecoration {
  circledCharge?: { x: number; y: number; text: string; color: string; r: number };
  radicalDots: Array<{ x: number; y: number; color: string }>;
}

/**
 * Compute publication-style positions for circled charge badges (⊕ / ⊖) and radical dots (•)
 * shared consistently between live SketchCanvas and SVG/PNG exports.
 */
export function computeAtomSymbolDecorations(
  atom: Atom,
  lbl: RenderAtomLabel,
  graph: MoleculeGraph,
  useCpkColors: boolean
): AtomSymbolDecoration {
  const defaultColor = atom.color ?? (lbl.visible ? lbl.color : useCpkColors ? '#0f172a' : '#0f172a');
  const openAng = computeOptimalSproutAngle(atom.id, graph);
  const boxCx = atom.x + lbl.boxCenterOffsetX;

  let circledCharge: AtomSymbolDecoration['circledCharge'];
  if (atom.charge !== 0 && atom.chargeStyle === 'circled') {
    const txt = formatCharge(atom.charge);
    const r = txt.length > 1 ? 6.8 : 5.6;
    const cx = lbl.visible
      ? boxCx + lbl.width / 2 + 4.5
      : atom.x + Math.cos(openAng) * 12.5;
    const cy = lbl.visible
      ? atom.y - lbl.height / 2 + 2
      : atom.y + Math.sin(openAng) * 12.5;
    circledCharge = { x: cx, y: cy, text: txt, color: defaultColor, r };
  }

  const radicalDots: Array<{ x: number; y: number; color: string }> = [];
  const rad = atom.radical ?? 0;
  if (rad > 0) {
    let rx: number;
    let ry: number;
    if (lbl.visible) {
      // Place cleanly above the label (or to upper-left if circled charge occupies upper-right)
      if (circledCharge) {
        rx = boxCx;
        ry = atom.y - lbl.height / 2 - 4;
      } else {
        rx = boxCx + lbl.width / 2 + 3;
        ry = atom.y - 6.5;
      }
    } else {
      const shiftAng = circledCharge ? openAng + 0.55 : openAng;
      rx = atom.x + Math.cos(shiftAng) * 10.5;
      ry = atom.y + Math.sin(shiftAng) * 10.5;
    }
    if (rad === 1) {
      radicalDots.push({ x: rx, y: ry, color: defaultColor });
    } else {
      radicalDots.push({ x: rx - 3.2, y: ry, color: defaultColor });
      radicalDots.push({ x: rx + 3.2, y: ry, color: defaultColor });
    }
  }

  return { circledCharge, radicalDots };
}

/**
 * Compute exact ray-vs-shifted-box clipped endpoints so bond lines stop neatly at the outer border
 * of anchor-aligned labels (e.g. pointing straight at N in —NH₂ / H₂N— and O in —OMe / MeO—).
 */
export function computeClippedBondCoords(
  a1: Atom,
  a2: Atom,
  l1: RenderAtomLabel,
  l2: RenderAtomLabel
): { x1: number; y1: number; x2: number; y2: number; ux: number; uy: number; len: number } {
  const dx = a2.x - a1.x;
  const dy = a2.y - a1.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;

  const boxPad = (lbl: RenderAtomLabel, rx: number, ry: number): number => {
    if (!lbl.visible) return 0;
    const minX = lbl.boxCenterOffsetX - lbl.width / 2 - 1.5;
    const maxX = lbl.boxCenterOffsetX + lbl.width / 2 + 1.5;
    const halfH = lbl.height / 2 + 1.0;

    let tx = Infinity;
    if (rx > 1e-4) tx = maxX > 0 ? maxX / rx : 0;
    else if (rx < -1e-4) tx = minX < 0 ? minX / rx : 0;

    const ty = Math.abs(ry) > 1e-4 ? halfH / Math.abs(ry) : Infinity;
    return Math.max(0, Math.min(tx, ty, len * 0.44));
  };

  const pad1 = boxPad(l1, ux, uy);
  const pad2 = boxPad(l2, -ux, -uy);

  return {
    x1: a1.x + ux * pad1,
    y1: a1.y + uy * pad1,
    x2: a2.x - ux * pad2,
    y2: a2.y - uy * pad2,
    ux,
    uy,
    len,
  };
}

export interface BondDrawPrimitives {
  lines: Array<{ x1: number; y1: number; x2: number; y2: number; strokeWidth?: number }>;
  wedgePolygon?: string;
}

export function computeBondPrimitives(
  bond: Bond,
  a1: Atom,
  a2: Atom,
  l1: RenderAtomLabel,
  l2: RenderAtomLabel,
  ringCentroids: Map<string, { x: number; y: number }>,
  graph?: MoleculeGraph
): BondDrawPrimitives {
  const { x1, y1, x2, y2, ux, uy, len } = computeClippedBondCoords(a1, a2, l1, l2);
  const nx = -uy;
  const ny = ux;

  if (bond.order === 1 && bond.stereo === 'wedge') {
    const halfW = 4.2;
    const p2a = `${(x2 + nx * halfW).toFixed(2)},${(y2 + ny * halfW).toFixed(2)}`;
    const p2b = `${(x2 - nx * halfW).toFixed(2)},${(y2 - ny * halfW).toFixed(2)}`;
    const p1 = `${x1.toFixed(2)},${y1.toFixed(2)}`;
    return { lines: [], wedgePolygon: `${p1} ${p2a} ${p2b}` };
  }

  if (bond.order === 1 && bond.stereo === 'dash') {
    const steps = Math.max(4, Math.round(len / 6.5));
    const lines: Array<{ x1: number; y1: number; x2: number; y2: number; strokeWidth?: number }> = [];
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const cx = x1 + (x2 - x1) * t;
      const cy = y1 + (y2 - y1) * t;
      const halfW = 1.1 + t * 3.4;
      lines.push({
        x1: cx - nx * halfW,
        y1: cy - ny * halfW,
        x2: cx + nx * halfW,
        y2: cy + ny * halfW,
        strokeWidth: 1.5,
      });
    }
    return { lines };
  }

  if (bond.order === 2) {
    const centroid = ringCentroids.get(bond.id);
    if (centroid) {
      // Ring double bond: continuous main bond + shortened inner parallel bond toward ring centroid
      const midX = (a1.x + a2.x) / 2;
      const midY = (a1.y + a2.y) / 2;
      const dot = (centroid.x - midX) * nx + (centroid.y - midY) * ny;
      const sign = dot >= 0 ? 1 : -1;
      const offset = 5.0 * sign;
      const shorten1 = l1.visible ? 0 : Math.min(6.2, len * 0.16);
      const shorten2 = l2.visible ? 0 : Math.min(6.2, len * 0.16);
      return {
        lines: [
          { x1, y1, x2, y2 },
          {
            x1: x1 + ux * shorten1 + nx * offset,
            y1: y1 + uy * shorten1 + ny * offset,
            x2: x2 - ux * shorten2 + nx * offset,
            y2: y2 - uy * shorten2 + ny * offset,
          },
        ],
      };
    }

    // Acyclic double bond:
    // - If an endpoint sits at a chain bend with neighbors on BOTH sides (e.g. C=O carbonyl, ketone,
    //   ester, carboxylic acid, exocyclic C=C), draw TWO SYMMETRIC parallel lines centered on the vertex
    //   and miter-join each line cleanly into its adjacent single bond so neither line floats!
    // - Otherwise (in-chain alkene like C-C=C or C-C=C-C), draw a continuous main line + inner parallel line.
    let dotSum = 0;
    const nbs1: Atom[] = [];
    const nbs2: Atom[] = [];

    if (graph) {
      const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));
      for (const b of graph.bonds) {
        if (b.id === bond.id) continue;
        if (b.from === a1.id || b.to === a1.id) {
          const nb = atomMap.get(b.from === a1.id ? b.to : b.from);
          if (nb) {
            nbs1.push(nb);
            dotSum += (nb.x - a1.x) * nx + (nb.y - a1.y) * ny;
          }
        }
        if (b.from === a2.id || b.to === a2.id) {
          const nb = atomMap.get(b.from === a2.id ? b.to : b.from);
          if (nb) {
            nbs2.push(nb);
            dotSum += (nb.x - a2.x) * nx + (nb.y - a2.y) * ny;
          }
        }
      }
    }

    const hasPos1 = nbs1.some((nb) => (nb.x - a1.x) * nx + (nb.y - a1.y) * ny > 1.5);
    const hasNeg1 = nbs1.some((nb) => (nb.x - a1.x) * nx + (nb.y - a1.y) * ny < -1.5);
    const hasPos2 = nbs2.some((nb) => (nb.x - a2.x) * nx + (nb.y - a2.y) * ny > 1.5);
    const hasNeg2 = nbs2.some((nb) => (nb.x - a2.x) * nx + (nb.y - a2.y) * ny < -1.5);

    const symmetric1 = hasPos1 && hasNeg1;
    const symmetric2 = hasPos2 && hasNeg2;
    const isSymmetricJunction =
      (symmetric1 && (nbs2.length === 0 || symmetric2)) ||
      (symmetric2 && (nbs1.length === 0 || symmetric1));

    if (isSymmetricJunction) {
      const halfOff = 2.6;
      const miterShift = (
        vertex: Atom,
        nbs: Atom[],
        lbl: RenderAtomLabel,
        sideSign: 1 | -1,
        dirSign: 1 | -1
      ): number => {
        if (lbl.visible || nbs.length === 0) return 0;
        // Find neighbor on `sideSign` side of the bond and compute exact u-coordinate where
        // the offset parallel line meets that single bond line.
        let bestMeet: number | null = null;
        for (const nb of nbs) {
          const vx = nb.x - vertex.x;
          const vy = nb.y - vertex.y;
          const dN = (vx * nx + vy * ny) * sideSign;
          if (dN > 1.5) {
            const dU = (vx * ux + vy * uy) * dirSign;
            const meet = (dU / dN) * halfOff;
            if (bestMeet === null || Math.abs(meet) < Math.abs(bestMeet)) {
              bestMeet = meet;
            }
          }
        }
        if (bestMeet === null) return 0;
        return Math.max(-5, Math.min(5, bestMeet));
      };

      const s1Pos = miterShift(a1, nbs1, l1, 1, 1);
      const s1Neg = miterShift(a1, nbs1, l1, -1, 1);
      const s2Pos = miterShift(a2, nbs2, l2, 1, -1);
      const s2Neg = miterShift(a2, nbs2, l2, -1, -1);

      return {
        lines: [
          {
            x1: x1 + ux * s1Pos + nx * halfOff,
            y1: y1 + uy * s1Pos + ny * halfOff,
            x2: x2 - ux * s2Pos + nx * halfOff,
            y2: y2 - uy * s2Pos + ny * halfOff,
          },
          {
            x1: x1 + ux * s1Neg - nx * halfOff,
            y1: y1 + uy * s1Neg - ny * halfOff,
            x2: x2 - ux * s2Neg - nx * halfOff,
            y2: y2 - uy * s2Neg - ny * halfOff,
          },
        ],
      };
    }

    // In-chain acyclic double bond: continuous main line + side-offset inner line
    let sign: 1 | -1;
    if (Math.abs(dotSum) > 1.5) {
      sign = dotSum > 0 ? 1 : -1;
    } else if (Math.abs(ny) > 0.15) {
      sign = ny < 0 ? 1 : -1;
    } else {
      sign = nx < 0 ? 1 : -1;
    }

    const offset = 5.0 * sign;
    const hasSameSide1 = nbs1.some((nb) => ((nb.x - a1.x) * nx + (nb.y - a1.y) * ny) * sign > 1.5);
    const hasSameSide2 = nbs2.some((nb) => ((nb.x - a2.x) * nx + (nb.y - a2.y) * ny) * sign > 1.5);

    const shorten1 = !l1.visible && hasSameSide1 ? Math.min(6.0, len * 0.16) : 0;
    const shorten2 = !l2.visible && hasSameSide2 ? Math.min(6.0, len * 0.16) : 0;

    return {
      lines: [
        { x1, y1, x2, y2 },
        {
          x1: x1 + ux * shorten1 + nx * offset,
          y1: y1 + uy * shorten1 + ny * offset,
          x2: x2 - ux * shorten2 + nx * offset,
          y2: y2 - uy * shorten2 + ny * offset,
        },
      ],
    };
  }

  if (bond.order === 3) {
    const offset = 4.2;
    return {
      lines: [
        { x1, y1, x2, y2 },
        { x1: x1 + nx * offset, y1: y1 + ny * offset, x2: x2 + nx * offset, y2: y2 + ny * offset },
        { x1: x1 - nx * offset, y1: y1 - ny * offset, x2: x2 - nx * offset, y2: y2 - ny * offset },
      ],
    };
  }

  return { lines: [{ x1, y1, x2, y2 }] };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface ArrowRenderData {
  /** SVG path `d` for the arrow shaft (straight or quadratic Bézier) */
  shaftPath: string;
  /** SVG path `d` for full hover hit-halo */
  haloPath: string;
  /** SVG polygon points for filled arrowhead (full or half-barb fishhook) */
  headPolygon: string;
  /** Optional stroke-dasharray for dashed arrows */
  dashArray?: string;
  /** Anchor midpoint for above/below reaction condition labels */
  labelX: number;
  labelY: number;
  /** Optional quadratic control point for bounding box calculation */
  ctrlPoint?: { x: number; y: number };
}

/**
 * Compute crisp SVG geometry for all 6 reaction/mechanism arrow styles:
 * - straight / straight-half (full or upper half-barb harpoon)
 * - dashed / dashed-half
 * - curved / curved-half (2e- / 1e- fishhook mechanism arrow with exact tip tangent alignment)
 */
export function computeArrowRenderData(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  style: ArrowStyle = 'straight'
): ArrowRenderData {
  const isCurved = style === 'curved' || style === 'curved-half';
  const isDashed = style === 'dashed' || style === 'dashed-half';
  const isHalf = style === 'straight-half' || style === 'dashed-half' || style === 'curved-half';
  const dashArray = isDashed ? '5 4' : undefined;

  if (isCurved) {
    const ctrl = computeCurvedArrowControlPoint(x1, y1, x2, y2);
    // Exact tangent at t = 1 of quadratic Bézier Q(t) is 2 * (P2 - ctrl)
    const tx = x2 - ctrl.x;
    const ty = y2 - ctrl.y;
    const tLen = Math.hypot(tx, ty) || 1;
    const ux = tx / tLen;
    const uy = ty / tLen;
    // Outer normal (same side as curve bow, i.e., upper/outer barb for fishhook!)
    const nx = uy;
    const ny = -ux;

    // Shorten shaft slightly before tip so arrowhead point is razor sharp
    const shaftEndX = x2 - ux * 5.5;
    const shaftEndY = y2 - uy * 5.5;
    const baseX = x2 - ux * 11;
    const baseY = y2 - uy * 11;
    const pTip = `${x2.toFixed(2)},${y2.toFixed(2)}`;
    const pOuter = `${(baseX + nx * 5.2).toFixed(2)},${(baseY + ny * 5.2).toFixed(2)}`;
    const pInner = `${(baseX - nx * 4.8).toFixed(2)},${(baseY - ny * 4.8).toFixed(2)}`;
    const pShaft = `${(x2 - ux * 8.2).toFixed(2)},${(y2 - uy * 8.2).toFixed(2)}`;

    // Midpoint at t = 0.5 on quadratic Bézier
    const apexX = 0.25 * x1 + 0.5 * ctrl.x + 0.25 * x2;
    const apexY = 0.25 * y1 + 0.5 * ctrl.y + 0.25 * y2;

    return {
      shaftPath: `M ${x1.toFixed(2)} ${y1.toFixed(2)} Q ${ctrl.x.toFixed(2)} ${ctrl.y.toFixed(2)} ${shaftEndX.toFixed(2)} ${shaftEndY.toFixed(2)}`,
      haloPath: `M ${x1.toFixed(2)} ${y1.toFixed(2)} Q ${ctrl.x.toFixed(2)} ${ctrl.y.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)}`,
      headPolygon: isHalf ? `${pTip} ${pOuter} ${pShaft}` : `${pTip} ${pOuter} ${pInner}`,
      dashArray,
      labelX: apexX,
      labelY: apexY,
      ctrlPoint: ctrl,
    };
  }

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  // Upper/left normal (for left->right arrow, points UP in SVG coords so half-harpoon barb sits cleanly on top)
  const nx = uy;
  const ny = -ux;

  const shaftEndX = x2 - ux * 6;
  const shaftEndY = y2 - uy * 6;
  const baseX = x2 - ux * 11;
  const baseY = y2 - uy * 11;
  const pTip = `${x2.toFixed(2)},${y2.toFixed(2)}`;
  const pTop = `${(baseX + nx * 5.0).toFixed(2)},${(baseY + ny * 5.0).toFixed(2)}`;
  const pBot = `${(baseX - nx * 4.6).toFixed(2)},${(baseY - ny * 4.6).toFixed(2)}`;
  const pShaft = `${(x2 - ux * 8.5).toFixed(2)},${(y2 - uy * 8.5).toFixed(2)}`;

  return {
    shaftPath: `M ${x1.toFixed(2)} ${y1.toFixed(2)} L ${shaftEndX.toFixed(2)} ${shaftEndY.toFixed(2)}`,
    haloPath: `M ${x1.toFixed(2)} ${y1.toFixed(2)} L ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    headPolygon: isHalf ? `${pTip} ${pTop} ${pShaft}` : `${pTip} ${pTop} ${pBot}`,
    dashArray,
    labelX: (x1 + x2) / 2,
    labelY: (y1 + y2) / 2,
  };
}

/**
 * Render a clean, cropped standalone SVG string suitable for publication or PNG rasterization.
 */
export function exportToSvgString(
  graph: MoleculeGraph,
  options: {
    useCpkColors?: boolean;
    transparent?: boolean;
    padding?: number;
    stereoLabels?: StereoLabels;
    showStereoLabels?: boolean;
    showChiralAsterisks?: boolean;
  } = {}
): string {
  const {
    useCpkColors = true,
    transparent = false,
    padding = 36,
    stereoLabels,
    showStereoLabels = Boolean(stereoLabels),
    showChiralAsterisks = false,
  } = options;
  const annotations = graph.annotations ?? [];
  if (graph.atoms.length === 0 && annotations.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120" viewBox="0 0 200 120"></svg>`;
  }

  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));
  const labels = new Map<string, RenderAtomLabel>();
  for (const a of graph.atoms) {
    labels.set(a.id, getAtomRenderLabel(a, graph, useCpkColors));
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const a of graph.atoms) {
    const lbl = labels.get(a.id);
    if (lbl?.visible) {
      minX = Math.min(minX, a.x + lbl.boxCenterOffsetX - lbl.width / 2);
      maxX = Math.max(maxX, a.x + lbl.boxCenterOffsetX + lbl.width / 2);
      minY = Math.min(minY, a.y - lbl.height / 2);
      maxY = Math.max(maxY, a.y + lbl.height / 2);
    } else {
      minX = Math.min(minX, a.x);
      maxX = Math.max(maxX, a.x);
      minY = Math.min(minY, a.y);
      maxY = Math.max(maxY, a.y);
    }
  }
  for (const ann of annotations) {
    if (ann.type === 'arrow') {
      const arrowData = computeArrowRenderData(ann.x1, ann.y1, ann.x2, ann.y2, ann.style ?? 'straight');
      minX = Math.min(minX, ann.x1, ann.x2, arrowData.ctrlPoint?.x ?? ann.x1);
      maxX = Math.max(maxX, ann.x1, ann.x2, arrowData.ctrlPoint?.x ?? ann.x2);
      minY = Math.min(minY, ann.y1 - 16, ann.y2 - 16, (arrowData.ctrlPoint?.y ?? ann.y1) - 12);
      maxY = Math.max(maxY, ann.y1 + 16, ann.y2 + 16, (arrowData.ctrlPoint?.y ?? ann.y2) + 12);
    } else if (ann.type === 'text') {
      const bounds = estimateMultilineTextBounds(ann.text);
      minX = Math.min(minX, ann.x - bounds.width / 2);
      maxX = Math.max(maxX, ann.x + bounds.width / 2);
      minY = Math.min(minY, ann.y - 14);
      maxY = Math.max(maxY, ann.y - 14 + bounds.height);
    } else {
      minX = Math.min(minX, ann.x - 16);
      maxX = Math.max(maxX, ann.x + 16);
      minY = Math.min(minY, ann.y - 16);
      maxY = Math.max(maxY, ann.y + 16);
    }
  }

  const vx = minX - padding;
  const vy = minY - padding;
  const vw = Math.max(120, maxX - minX + padding * 2);
  const vh = Math.max(100, maxY - minY + padding * 2);

  const ringCentroids = findBondRingCentroids(graph);

  const bondParts: string[] = [];
  for (const b of graph.bonds) {
    const a1 = atomMap.get(b.from);
    const a2 = atomMap.get(b.to);
    if (!a1 || !a2) continue;
    const l1 = labels.get(a1.id)!;
    const l2 = labels.get(a2.id)!;
    const prim = computeBondPrimitives(b, a1, a2, l1, l2, ringCentroids, graph);
    const bondStroke = b.color ?? '#0f172a';
    if (prim.wedgePolygon) {
      bondParts.push(`<polygon points="${prim.wedgePolygon}" fill="${bondStroke}" />`);
    }
    for (const ln of prim.lines) {
      bondParts.push(
        `<line x1="${ln.x1.toFixed(2)}" y1="${ln.y1.toFixed(2)}" x2="${ln.x2.toFixed(2)}" y2="${ln.y2.toFixed(2)}" stroke="${bondStroke}" stroke-width="${ln.strokeWidth ?? 1.9}" stroke-linecap="round" />`
      );
    }
  }

  const atomParts: string[] = [];
  for (const a of graph.atoms) {
    const lbl = labels.get(a.id)!;
    if (lbl.visible) {
      const rectX = a.x + lbl.boxCenterOffsetX - lbl.width / 2;
      const textX = a.x + lbl.textOffsetX;
      atomParts.push(
        `<rect x="${rectX.toFixed(2)}" y="${(a.y - lbl.height / 2).toFixed(2)}" width="${lbl.width.toFixed(2)}" height="${lbl.height.toFixed(2)}" rx="6" fill="${transparent ? 'none' : '#ffffff'}" />`,
        `<text x="${textX.toFixed(2)}" y="${(a.y + 5).toFixed(2)}" text-anchor="${lbl.textAnchor}" font-family="Inter, Arial, Helvetica, sans-serif" font-size="14" font-weight="600" fill="${lbl.color}">${escapeXml(lbl.text)}${
          lbl.chargeText ? `<tspan dy="-6" font-size="10">${escapeXml(lbl.chargeText)}</tspan>` : ''
        }</text>`
      );
    }
    const deco = computeAtomSymbolDecorations(a, lbl, graph, useCpkColors);
    if (deco.circledCharge) {
      const cc = deco.circledCharge;
      atomParts.push(
        `<circle cx="${cc.x.toFixed(2)}" cy="${cc.y.toFixed(2)}" r="${cc.r.toFixed(1)}" fill="${transparent ? '#ffffff' : '#ffffff'}" stroke="${cc.color}" stroke-width="1.2" />`,
        `<text x="${cc.x.toFixed(2)}" y="${(cc.y + 3.2).toFixed(2)}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="${cc.text.length > 1 ? '8.2' : '9.5'}" font-weight="700" fill="${cc.color}">${escapeXml(cc.text)}</text>`
      );
    }
    for (const dot of deco.radicalDots) {
      atomParts.push(
        `<circle cx="${dot.x.toFixed(2)}" cy="${dot.y.toFixed(2)}" r="2.3" fill="${dot.color}" stroke="#ffffff" stroke-width="1" />`
      );
    }
  }

  const asteriskIds = new Set<string>();
  if (stereoLabels && showChiralAsterisks) {
    for (const aid of stereoLabels.chiralAtomIds) asteriskIds.add(aid);
  }
  for (const a of graph.atoms) {
    if (a.chiralMark) asteriskIds.add(a.id);
  }

  const stereoParts: string[] = [];
  if (stereoLabels && showStereoLabels) {
    for (const [aid, tag] of Object.entries(stereoLabels.atomStereo)) {
      const a = atomMap.get(aid);
      if (!a) continue;
      const openAng = computeOptimalSproutAngle(aid, graph);
      const hasAsterisk = asteriskIds.has(aid);
      const distR = hasAsterisk ? 24 : 16;
      const sx = a.x + Math.cos(openAng) * distR;
      const sy = a.y + Math.sin(openAng) * distR + 3.5;
      stereoParts.push(
        `<text x="${sx.toFixed(2)}" y="${sy.toFixed(2)}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="10.5" font-style="italic" font-weight="700" fill="#4f46e5" stroke="#ffffff" stroke-width="3" paint-order="stroke">(${tag})</text>`
      );
    }
    for (const [bid, tag] of Object.entries(stereoLabels.bondStereo)) {
      const b = graph.bonds.find((x) => x.id === bid);
      if (!b) continue;
      const a1 = atomMap.get(b.from);
      const a2 = atomMap.get(b.to);
      if (!a1 || !a2) continue;
      const mx = (a1.x + a2.x) / 2;
      const my = (a1.y + a2.y) / 2 - 8;
      stereoParts.push(
        `<text x="${mx.toFixed(2)}" y="${my.toFixed(2)}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="10" font-style="italic" font-weight="700" fill="#0d9488">(${tag})</text>`
      );
    }
  }
  for (const aid of asteriskIds) {
    const a = atomMap.get(aid);
    if (!a) continue;
    const openAng = computeOptimalSproutAngle(aid, graph);
    const sx = a.x + Math.cos(openAng) * 12.5;
    const sy = a.y + Math.sin(openAng) * 12.5 + 5.5;
    stereoParts.push(
      `<text x="${sx.toFixed(2)}" y="${sy.toFixed(2)}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="16" font-weight="800" fill="${a.color ?? '#e11d48'}" stroke="#ffffff" stroke-width="3" paint-order="stroke">*</text>`
    );
  }

  const annParts: string[] = [];
  for (const ann of annotations) {
    if (ann.type === 'plus') {
      const c = ann.color ?? '#0f172a';
      annParts.push(
        `<line x1="${(ann.x - 8).toFixed(2)}" y1="${ann.y.toFixed(2)}" x2="${(ann.x + 8).toFixed(2)}" y2="${ann.y.toFixed(2)}" stroke="${c}" stroke-width="2" stroke-linecap="round" />`,
        `<line x1="${ann.x.toFixed(2)}" y1="${(ann.y - 8).toFixed(2)}" x2="${ann.x.toFixed(2)}" y2="${(ann.y + 8).toFixed(2)}" stroke="${c}" stroke-width="2" stroke-linecap="round" />`
      );
    } else if (ann.type === 'text') {
      const lines = ann.text.split('\n');
      const tspans = lines
        .map(
          (ln, i) =>
            `<tspan x="${ann.x.toFixed(2)}" dy="${i === 0 ? '0' : '19'}">${escapeXml(ln || ' ')}</tspan>`
        )
        .join('');
      annParts.push(
        `<text x="${ann.x.toFixed(2)}" y="${(ann.y + 5).toFixed(2)}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13.5" font-weight="600" fill="${ann.color ?? '#1e293b'}">${tspans}</text>`
      );
    } else if (ann.type === 'arrow') {
      const c = ann.color ?? '#0f172a';
      const arrowData = computeArrowRenderData(ann.x1, ann.y1, ann.x2, ann.y2, ann.style ?? 'straight');
      annParts.push(
        `<path d="${arrowData.shaftPath}" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round"${
          arrowData.dashArray ? ` stroke-dasharray="${arrowData.dashArray}"` : ''
        } />`,
        `<polygon points="${arrowData.headPolygon}" fill="${c}" />`
      );
      if (ann.labelAbove) {
        annParts.push(
          `<text x="${arrowData.labelX.toFixed(2)}" y="${(arrowData.labelY - 8).toFixed(2)}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="11.5" font-weight="600" fill="#334155">${escapeXml(ann.labelAbove)}</text>`
        );
      }
      if (ann.labelBelow) {
        annParts.push(
          `<text x="${arrowData.labelX.toFixed(2)}" y="${(arrowData.labelY + 17).toFixed(2)}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="11.5" font-weight="600" fill="#334155">${escapeXml(ann.labelBelow)}</text>`
        );
      }
    }
  }

  const bgRect = transparent
    ? ''
    : `<rect x="${vx.toFixed(2)}" y="${vy.toFixed(2)}" width="${vw.toFixed(2)}" height="${vh.toFixed(2)}" fill="#ffffff" />`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(vw)}" height="${Math.round(vh)}" viewBox="${vx.toFixed(2)} ${vy.toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}">`,
    bgRect,
    ...bondParts,
    ...atomParts,
    ...stereoParts,
    ...annParts,
    '</svg>',
  ].join('\n');
}

/**
 * Rasterize SVG string to a crisp high-DPI PNG Blob for download.
 */
export async function exportToPngBlob(
  graph: MoleculeGraph,
  options: {
    useCpkColors?: boolean;
    transparent?: boolean;
    scale?: number;
    stereoLabels?: StereoLabels;
    showStereoLabels?: boolean;
    showChiralAsterisks?: boolean;
  } = {}
): Promise<Blob> {
  const { scale = 3 } = options;
  const svgStr = exportToSvgString(graph, options);
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = (err) => reject(err);
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG 생성에 실패했습니다.'));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
