import { computeImplicitHydrogens, formatCharge, getBondOrderSum, getElementInfo, toSubscript } from './elements';
import { FUNCTIONAL_GROUPS, getDynamicSuperatomLabel } from './functionalGroups';
import { findBondRingCentroids, shouldPutHydrogensOnLeft } from './geometry';
import { Atom, Bond, MoleculeGraph } from './types';

export interface RenderAtomLabel {
  text: string;
  chargeText: string;
  color: string;
  visible: boolean;
}

const ISOLATED_H_FIRST_ELEMENTS = new Set(['O', 'S', 'Se', 'F', 'Cl', 'Br', 'I']);

export function getAtomRenderLabel(
  atom: Atom,
  graph: MoleculeGraph,
  useCpkColors: boolean
): RenderAtomLabel {
  if (atom.superatom && FUNCTIONAL_GROUPS[atom.superatom]) {
    const def = FUNCTIONAL_GROUPS[atom.superatom];
    const left = shouldPutHydrogensOnLeft(atom, graph);
    const extBondOrder = getBondOrderSum(atom.id, graph.bonds);
    const dyn = getDynamicSuperatomLabel(atom.superatom, extBondOrder, left);
    const color = useCpkColors ? getElementInfo(def.colorElement).cpkColor : '#0f172a';
    return {
      text: dyn.text,
      chargeText: formatCharge(atom.charge),
      color,
      visible: dyn.visible,
    };
  }

  const degree = graph.bonds.reduce((acc, b) => acc + (b.from === atom.id || b.to === atom.id ? 1 : 0), 0);
  const impH = computeImplicitHydrogens(atom, graph.bonds);
  const chargeText = formatCharge(atom.charge);

  // Standard skeletal rule: hide Carbon unless isolated, formally charged, or explicitly toggled via showLabel
  if (atom.element === 'C' && degree > 0 && atom.charge === 0 && !atom.showLabel) {
    return { text: '', chargeText: '', color: '#0f172a', visible: false };
  }

  const info = getElementInfo(atom.element);
  const color = useCpkColors ? info.cpkColor : '#0f172a';
  const hPart = impH > 0 ? `H${impH > 1 ? toSubscript(impH) : ''}` : '';
  const left =
    degree === 0
      ? ISOLATED_H_FIRST_ELEMENTS.has(atom.element)
      : shouldPutHydrogensOnLeft(atom, graph);
  const text = hPart && left ? `${hPart}${atom.element}` : `${atom.element}${hPart}`;

  return {
    text,
    chargeText,
    color,
    visible: true,
  };
}

/**
 * Compute clipped endpoints so bond lines stop cleanly at visible atom labels without overlapping text.
 */
export function computeClippedBondCoords(
  a1: Atom,
  a2: Atom,
  l1Visible: boolean,
  l2Visible: boolean
): { x1: number; y1: number; x2: number; y2: number; ux: number; uy: number; len: number } {
  const dx = a2.x - a1.x;
  const dy = a2.y - a1.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;

  const pad1 = l1Visible ? Math.min(11, len * 0.35) : 0;
  const pad2 = l2Visible ? Math.min(11, len * 0.35) : 0;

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
  l1Visible: boolean,
  l2Visible: boolean,
  ringCentroids: Map<string, { x: number; y: number }>
): BondDrawPrimitives {
  const { x1, y1, x2, y2, ux, uy, len } = computeClippedBondCoords(a1, a2, l1Visible, l2Visible);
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
      // Inner bond offset toward ring centroid & shortened slightly for ChemDraw look
      const midX = (a1.x + a2.x) / 2;
      const midY = (a1.y + a2.y) / 2;
      const dot = (centroid.x - midX) * nx + (centroid.y - midY) * ny;
      const sign = dot >= 0 ? 1 : -1;
      const offset = 5.2 * sign;
      const shorten = Math.min(6.5, len * 0.16);
      return {
        lines: [
          { x1, y1, x2, y2 },
          {
            x1: x1 + ux * shorten + nx * offset,
            y1: y1 + uy * shorten + ny * offset,
            x2: x2 - ux * shorten + nx * offset,
            y2: y2 - uy * shorten + ny * offset,
          },
        ],
      };
    }

    // Acyclic double bond: symmetrical offset
    const offset = 2.8;
    return {
      lines: [
        { x1: x1 + nx * offset, y1: y1 + ny * offset, x2: x2 + nx * offset, y2: y2 + ny * offset },
        { x1: x1 - nx * offset, y1: y1 - ny * offset, x2: x2 - nx * offset, y2: y2 - ny * offset },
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

/**
 * Render a clean, cropped standalone SVG string suitable for publication or PNG rasterization.
 */
export function exportToSvgString(
  graph: MoleculeGraph,
  options: { useCpkColors?: boolean; transparent?: boolean; padding?: number } = {}
): string {
  const { useCpkColors = true, transparent = false, padding = 36 } = options;
  if (graph.atoms.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120" viewBox="0 0 200 120"></svg>`;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const a of graph.atoms) {
    minX = Math.min(minX, a.x);
    maxX = Math.max(maxX, a.x);
    minY = Math.min(minY, a.y);
    maxY = Math.max(maxY, a.y);
  }

  const vx = minX - padding;
  const vy = minY - padding;
  const vw = Math.max(120, maxX - minX + padding * 2);
  const vh = Math.max(100, maxY - minY + padding * 2);

  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));
  const labels = new Map<string, RenderAtomLabel>();
  for (const a of graph.atoms) {
    labels.set(a.id, getAtomRenderLabel(a, graph, useCpkColors));
  }
  const ringCentroids = findBondRingCentroids(graph);

  const bondParts: string[] = [];
  for (const b of graph.bonds) {
    const a1 = atomMap.get(b.from);
    const a2 = atomMap.get(b.to);
    if (!a1 || !a2) continue;
    const l1 = labels.get(a1.id)!;
    const l2 = labels.get(a2.id)!;
    const prim = computeBondPrimitives(b, a1, a2, l1.visible, l2.visible, ringCentroids);
    if (prim.wedgePolygon) {
      bondParts.push(`<polygon points="${prim.wedgePolygon}" fill="#0f172a" />`);
    }
    for (const ln of prim.lines) {
      bondParts.push(
        `<line x1="${ln.x1.toFixed(2)}" y1="${ln.y1.toFixed(2)}" x2="${ln.x2.toFixed(2)}" y2="${ln.y2.toFixed(2)}" stroke="#0f172a" stroke-width="${ln.strokeWidth ?? 1.9}" stroke-linecap="round" />`
      );
    }
  }

  const atomParts: string[] = [];
  for (const a of graph.atoms) {
    const lbl = labels.get(a.id)!;
    if (!lbl.visible) continue;
    const estW = Math.max(14, lbl.text.length * 8.5 + 4);
    atomParts.push(
      `<rect x="${(a.x - estW / 2).toFixed(2)}" y="${(a.y - 9).toFixed(2)}" width="${estW.toFixed(2)}" height="18" rx="4" fill="${transparent ? 'none' : '#ffffff'}" />`,
      `<text x="${a.x.toFixed(2)}" y="${(a.y + 5).toFixed(2)}" text-anchor="middle" font-family="Inter, Arial, Helvetica, sans-serif" font-size="14" font-weight="600" fill="${lbl.color}">${escapeXml(lbl.text)}${
        lbl.chargeText ? `<tspan dy="-6" font-size="10">${escapeXml(lbl.chargeText)}</tspan>` : ''
      }</text>`
    );
  }

  const bgRect = transparent
    ? ''
    : `<rect x="${vx.toFixed(2)}" y="${vy.toFixed(2)}" width="${vw.toFixed(2)}" height="${vh.toFixed(2)}" fill="#ffffff" />`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(vw)}" height="${Math.round(vh)}" viewBox="${vx.toFixed(2)} ${vy.toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}">`,
    bgRect,
    ...bondParts,
    ...atomParts,
    '</svg>',
  ].join('\n');
}

/**
 * Rasterize SVG string to a crisp high-DPI PNG Blob for download.
 */
export async function exportToPngBlob(
  graph: MoleculeGraph,
  options: { useCpkColors?: boolean; transparent?: boolean; scale?: number } = {}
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
