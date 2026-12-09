import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ATOM_HIT_RADIUS,
  BOND_HIT_DISTANCE,
  BOND_LENGTH,
  computeChainPoints,
  computeOptimalSproutAngle,
  computeRingPlacement,
  dist,
  findBondRingCentroids,
  findNearestAtom,
  findNearestBond,
  getLinearExtensionAngle,
  normalizeAngle,
  RingPreview,
  SNAP_MERGE_RADIUS,
  snapAngle,
} from '../core/geometry';
import {
  addIsolatedAtom,
  addOrUpdateBond,
  adjustAtomCharge,
  applyChainPoints,
  applyRingPreview,
  cycleOrSetBond,
  deleteAtomsAndBonds,
  eraseAtomSmart,
  expandSingleSuperatom,
  getSelectionCentroid,
  rotateAtoms,
  setAtomElement,
  setAtomSuperatom,
  translateAtoms,
} from '../core/graphOps';
import { computeBondPrimitives, getAtomRenderLabel, RenderAtomLabel } from '../core/svgExport';
import {
  BondOrder,
  BondStereo,
  MoleculeGraph,
  Point,
  RingTemplateId,
  ToolType,
  ValenceWarning,
} from '../core/types';

export interface ViewportState {
  panX: number;
  panY: number;
  zoom: number;
}

interface SketchCanvasProps {
  graph: MoleculeGraph;
  activeTool: ToolType;
  selectedElement: string;
  selectedGroup: string;
  selectedRing: RingTemplateId;
  useCpkColors: boolean;
  valenceWarnings: ValenceWarning[];
  viewport: ViewportState;
  selectedAtomIds: Set<string>;
  selectedBondIds: Set<string>;
  onSelectionChange: (atoms: Set<string>, bonds: Set<string>) => void;
  onViewportChange: (vp: ViewportState) => void;
  onToolChange: (tool: ToolType) => void;
  onCommitGraph: (next: MoleculeGraph) => void;
}

interface BondDragState {
  originAtomId?: string;
  originPoint: Point;
  clickedBondId?: string;
  currentTarget: Point;
  snapTargetAtomId?: string;
  hasDragged: boolean;
}

interface ChainDragState {
  startAtomId?: string;
  startPoint: Point;
  points: Point[];
}

interface MoveDragState {
  startWorld: Point;
  baseGraph: MoleculeGraph;
  movingAtomIds: Set<string>;
  moved: boolean;
}

interface RotateDragState {
  baseGraph: MoleculeGraph;
  rotatingAtomIds: Set<string>;
  pivot: Point;
  startPointerAngle: number;
  currentDeltaRad: number;
  moved: boolean;
}

interface MarqueeState {
  start: Point;
  current: Point;
}

interface PanDragState {
  startClientX: number;
  startClientY: number;
  startPanX: number;
  startPanY: number;
}

const KEY_TO_ELEMENT: Record<string, string> = {
  c: 'C',
  n: 'N',
  o: 'O',
  s: 'S',
  p: 'P',
  f: 'F',
  b: 'B',
  i: 'I',
  h: 'H',
  l: 'Cl',
  r: 'Br',
};

const SOFT_SNAP_DEGREES = [0, 30, 45, 60, 90, 120, 135, 150, 180, -30, -45, -60, -90, -120, -135, -150, -180];

function isBondTool(tool: ToolType): boolean {
  return (
    tool === 'bond-single' ||
    tool === 'bond-double' ||
    tool === 'bond-triple' ||
    tool === 'bond-wedge' ||
    tool === 'bond-dash'
  );
}

function getBondParams(tool: ToolType): { order: BondOrder; stereo: BondStereo } {
  switch (tool) {
    case 'bond-double':
      return { order: 2, stereo: 'none' };
    case 'bond-triple':
      return { order: 3, stereo: 'none' };
    case 'bond-wedge':
      return { order: 1, stereo: 'wedge' };
    case 'bond-dash':
      return { order: 1, stereo: 'dash' };
    default:
      return { order: 1, stereo: 'none' };
  }
}

export const SketchCanvas: React.FC<SketchCanvasProps> = ({
  graph,
  activeTool,
  selectedElement,
  selectedGroup,
  selectedRing,
  useCpkColors,
  valenceWarnings,
  viewport,
  selectedAtomIds,
  selectedBondIds,
  onSelectionChange,
  onViewportChange,
  onToolChange,
  onCommitGraph,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [cursorWorld, setCursorWorld] = useState<Point | null>(null);
  const [hoveredAtomId, setHoveredAtomId] = useState<string | null>(null);
  const [hoveredBondId, setHoveredBondId] = useState<string | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);

  const [bondDrag, setBondDrag] = useState<BondDragState | null>(null);
  const [chainDrag, setChainDrag] = useState<ChainDragState | null>(null);
  const [moveDrag, setMoveDrag] = useState<MoveDragState | null>(null);
  const [rotateDrag, setRotateDrag] = useState<RotateDragState | null>(null);
  const [liveGraphOverride, setLiveGraphOverride] = useState<MoleculeGraph | null>(null);
  const [marquee, setMarquee] = useState<MarqueeState | null>(null);
  const [panDrag, setPanDrag] = useState<PanDragState | null>(null);

  const displayGraph = liveGraphOverride ?? graph;

  const warningAtomSet = useMemo(
    () => new Set(valenceWarnings.map((w) => w.atomId)),
    [valenceWarnings]
  );

  const atomMap = useMemo(
    () => new Map(displayGraph.atoms.map((a) => [a.id, a])),
    [displayGraph.atoms]
  );

  const atomLabels = useMemo(() => {
    const map = new Map<string, RenderAtomLabel>();
    for (const a of displayGraph.atoms) {
      map.set(a.id, getAtomRenderLabel(a, displayGraph, useCpkColors));
    }
    return map;
  }, [displayGraph, useCpkColors]);

  const ringCentroids = useMemo(() => findBondRingCentroids(displayGraph), [displayGraph]);

  // Bounding box and rotate handle position when >= 2 atoms are selected
  const selectionBox = useMemo(() => {
    if (selectedAtomIds.size < 2) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let count = 0;
    for (const a of displayGraph.atoms) {
      if (!selectedAtomIds.has(a.id)) continue;
      minX = Math.min(minX, a.x);
      maxX = Math.max(maxX, a.x);
      minY = Math.min(minY, a.y);
      maxY = Math.max(maxY, a.y);
      count++;
    }
    if (count < 2) return null;
    const pad = 18;
    const x = minX - pad;
    const y = minY - pad;
    const width = maxX - minX + pad * 2;
    const height = maxY - minY + pad * 2;
    const handleX = x + width / 2;
    const handleY = y - 24;
    return { x, y, width, height, handleX, handleY };
  }, [displayGraph.atoms, selectedAtomIds]);

  // Live ghost preview for Ring tool
  const ringPreview: RingPreview | null = useMemo(() => {
    if (activeTool !== 'ring' || !cursorWorld || panDrag) return null;
    return computeRingPlacement(selectedRing, cursorWorld, displayGraph);
  }, [activeTool, selectedRing, cursorWorld, displayGraph, panDrag]);

  const clientToWorld = (clientX: number, clientY: number): Point => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - viewport.panX) / viewport.zoom,
      y: (clientY - rect.top - viewport.panY) / viewport.zoom,
    };
  };

  // Keyboard shortcuts for hovering atom substitution, Delete/Backspace, Ctrl+A, and Space panning
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        if (graph.atoms.length > 0) {
          e.preventDefault();
          onSelectionChange(
            new Set(graph.atoms.map((a) => a.id)),
            new Set(graph.bonds.map((b) => b.id))
          );
          onToolChange('select');
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedAtomIds.size === 1 && selectedBondIds.size === 0) {
          e.preventDefault();
          const [onlyId] = [...selectedAtomIds];
          onCommitGraph(eraseAtomSmart(graph, onlyId));
          onSelectionChange(new Set(), new Set());
        } else if (selectedAtomIds.size > 0 || selectedBondIds.size > 0) {
          e.preventDefault();
          onCommitGraph(deleteAtomsAndBonds(graph, selectedAtomIds, selectedBondIds));
          onSelectionChange(new Set(), new Set());
        } else if (hoveredAtomId) {
          e.preventDefault();
          onCommitGraph(eraseAtomSmart(graph, hoveredAtomId));
        } else if (hoveredBondId) {
          e.preventDefault();
          onCommitGraph(deleteAtomsAndBonds(graph, new Set(), new Set([hoveredBondId])));
          setHoveredBondId(null);
        }
        return;
      }

      if (e.key === 'Escape') {
        onSelectionChange(new Set(), new Set());
        setBondDrag(null);
        setChainDrag(null);
        setMarquee(null);
        setRotateDrag(null);
        setLiveGraphOverride(null);
        return;
      }

      // Hover + element key instant substitution (classic ChemDraw feature!)
      if (!e.ctrlKey && !e.metaKey && !e.altKey && hoveredAtomId) {
        const mappedEl = KEY_TO_ELEMENT[e.key.toLowerCase()];
        if (mappedEl) {
          e.preventDefault();
          onCommitGraph(setAtomElement(graph, hoveredAtomId, mappedEl));
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    graph,
    hoveredAtomId,
    hoveredBondId,
    selectedAtomIds,
    selectedBondIds,
    onCommitGraph,
    onSelectionChange,
    onToolChange,
  ]);

  const updateHoverTargets = (worldPt: Point) => {
    const atom = findNearestAtom(worldPt, displayGraph.atoms, ATOM_HIT_RADIUS);
    if (atom) {
      setHoveredAtomId(atom.id);
      setHoveredBondId(null);
    } else {
      setHoveredAtomId(null);
      const bond = findNearestBond(worldPt, displayGraph, BOND_HIT_DISTANCE);
      setHoveredBondId(bond?.id ?? null);
    }
  };

  /**
   * Right-click inside canvas toggles Eraser <-> Single Bond drawing cleanly.
   */
  const handleContextMenu = (e: React.MouseEvent<SVGSVGElement>) => {
    e.preventDefault();
    setBondDrag(null);
    setChainDrag(null);
    setMarquee(null);
    setRotateDrag(null);
    setLiveGraphOverride(null);
    onToolChange(activeTool === 'erase' ? 'bond-single' : 'erase');
  };

  const handleRotateHandlePointerDown = (e: React.PointerEvent<SVGGElement>) => {
    if (e.button !== 0 || selectedAtomIds.size < 2) return;
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    const pivot = getSelectionCentroid(displayGraph, selectedAtomIds);
    if (!pivot) return;
    const worldPt = clientToWorld(e.clientX, e.clientY);
    const startAngle = Math.atan2(worldPt.y - pivot.y, worldPt.x - pivot.x);
    setRotateDrag({
      baseGraph: displayGraph,
      rotatingAtomIds: new Set(selectedAtomIds),
      pivot,
      startPointerAngle: startAngle,
      currentDeltaRad: 0,
      moved: false,
    });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    // Ignore right-click here; handled by onContextMenu toggle
    if (e.button === 2) return;

    (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);

    // Middle mouse button or Space+click => Pan
    if (e.button === 1 || (e.button === 0 && spacePressed)) {
      setPanDrag({
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: viewport.panX,
        startPanY: viewport.panY,
      });
      return;
    }

    if (e.button !== 0) return;

    const worldPt = clientToWorld(e.clientX, e.clientY);
    const hitAtom = findNearestAtom(worldPt, displayGraph.atoms, ATOM_HIT_RADIUS);
    const hitBond = hitAtom ? null : findNearestBond(worldPt, displayGraph, BOND_HIT_DISTANCE);

    // 1. Ring tool: instant placement from ghost preview
    if (activeTool === 'ring') {
      const preview = computeRingPlacement(selectedRing, worldPt, displayGraph);
      onCommitGraph(applyRingPreview(displayGraph, preview));
      return;
    }

    // 2. Atom tool
    if (activeTool === 'atom') {
      if (hitAtom) {
        onCommitGraph(setAtomElement(displayGraph, hitAtom.id, selectedElement));
      } else {
        onCommitGraph(addIsolatedAtom(displayGraph, worldPt, selectedElement));
      }
      return;
    }

    // 3. Functional group (superatom) tool
    if (activeTool === 'group') {
      if (hitAtom) {
        onCommitGraph(setAtomSuperatom(displayGraph, hitAtom.id, selectedGroup));
      } else {
        onCommitGraph(addIsolatedAtom(displayGraph, worldPt, 'C', selectedGroup));
      }
      return;
    }

    // 4. Charge tools
    if (activeTool === 'charge-plus' || activeTool === 'charge-minus') {
      if (hitAtom) {
        onCommitGraph(adjustAtomCharge(displayGraph, hitAtom.id, activeTool === 'charge-plus' ? 1 : -1));
      }
      return;
    }

    // 5. Eraser tool (preserves carbon chain when erasing labeled elements/functional groups)
    if (activeTool === 'erase') {
      if (hitAtom) {
        onCommitGraph(eraseAtomSmart(displayGraph, hitAtom.id));
      } else if (hitBond) {
        onCommitGraph(deleteAtomsAndBonds(displayGraph, new Set(), new Set([hitBond.id])));
      }
      return;
    }

    // 6. Bond tools
    if (isBondTool(activeTool)) {
      if (hitAtom) {
        setBondDrag({
          originAtomId: hitAtom.id,
          originPoint: { x: hitAtom.x, y: hitAtom.y },
          currentTarget: { x: hitAtom.x, y: hitAtom.y },
          hasDragged: false,
        });
      } else if (hitBond) {
        setBondDrag({
          originPoint: worldPt,
          clickedBondId: hitBond.id,
          currentTarget: worldPt,
          hasDragged: false,
        });
      } else {
        setBondDrag({
          originPoint: worldPt,
          currentTarget: worldPt,
          hasDragged: false,
        });
      }
      return;
    }

    // 7. Zig-zag Carbon Chain tool
    if (activeTool === 'chain') {
      const startPt = hitAtom ? { x: hitAtom.x, y: hitAtom.y } : worldPt;
      setChainDrag({
        startAtomId: hitAtom?.id,
        startPoint: startPt,
        points: [startPt],
      });
      return;
    }

    // 8. Select / Move tool
    if (activeTool === 'select') {
      if (hitAtom) {
        let nextSel = new Set(selectedAtomIds);
        let nextBonds = new Set(selectedBondIds);
        if (e.shiftKey) {
          if (nextSel.has(hitAtom.id)) nextSel.delete(hitAtom.id);
          else nextSel.add(hitAtom.id);
        } else if (!nextSel.has(hitAtom.id)) {
          nextSel = new Set([hitAtom.id]);
          nextBonds = new Set();
        }
        onSelectionChange(nextSel, nextBonds);
        setMoveDrag({
          startWorld: worldPt,
          baseGraph: displayGraph,
          movingAtomIds: nextSel,
          moved: false,
        });
      } else if (hitBond) {
        const nextAtoms = new Set([hitBond.from, hitBond.to]);
        const nextBonds = new Set([hitBond.id]);
        onSelectionChange(nextAtoms, nextBonds);
        setMoveDrag({
          startWorld: worldPt,
          baseGraph: displayGraph,
          movingAtomIds: nextAtoms,
          moved: false,
        });
      } else {
        if (!e.shiftKey) {
          onSelectionChange(new Set(), new Set());
        }
        setMarquee({ start: worldPt, current: worldPt });
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (panDrag) {
      onViewportChange({
        ...viewport,
        panX: panDrag.startPanX + (e.clientX - panDrag.startClientX),
        panY: panDrag.startPanY + (e.clientY - panDrag.startClientY),
      });
      return;
    }

    const worldPt = clientToWorld(e.clientX, e.clientY);
    setCursorWorld(worldPt);

    if (rotateDrag) {
      const curAngle = Math.atan2(
        worldPt.y - rotateDrag.pivot.y,
        worldPt.x - rotateDrag.pivot.x
      );
      let deltaRad = curAngle - rotateDrag.startPointerAngle;
      while (deltaRad > Math.PI) deltaRad -= Math.PI * 2;
      while (deltaRad < -Math.PI) deltaRad += Math.PI * 2;

      if (e.shiftKey) {
        // Strict 15° snap when Shift is held
        deltaRad = snapAngle(deltaRad, 15);
      } else {
        // Gentle magnetic snap to common chemical angles (0, ±30, ±45, ±60, ±90, ...)
        const deg = (deltaRad * 180) / Math.PI;
        for (const targetDeg of SOFT_SNAP_DEGREES) {
          if (Math.abs(deg - targetDeg) <= 2.5) {
            deltaRad = (targetDeg * Math.PI) / 180;
            break;
          }
        }
      }

      setLiveGraphOverride(
        rotateAtoms(rotateDrag.baseGraph, rotateDrag.rotatingAtomIds, deltaRad, rotateDrag.pivot)
      );
      setRotateDrag({ ...rotateDrag, currentDeltaRad: deltaRad, moved: true });
      return;
    }

    if (bondDrag) {
      const dragDist = dist(bondDrag.originPoint, worldPt);
      if (dragDist >= 10) {
        const exclude = bondDrag.originAtomId ? new Set([bondDrag.originAtomId]) : undefined;
        const snapAtom = findNearestAtom(worldPt, displayGraph.atoms, SNAP_MERGE_RADIUS + 4, exclude);
        if (snapAtom) {
          setBondDrag({
            ...bondDrag,
            hasDragged: true,
            currentTarget: { x: snapAtom.x, y: snapAtom.y },
            snapTargetAtomId: snapAtom.id,
          });
        } else {
          const { order } = getBondParams(activeTool);
          const rawAngle = Math.atan2(
            worldPt.y - bondDrag.originPoint.y,
            worldPt.x - bondDrag.originPoint.x
          );
          let angle = e.shiftKey ? rawAngle : snapAngle(rawAngle, 15);

          // Magnetically snap triple bond (or single bond extending a triple bond) to exact 180° straight line
          if (!e.shiftKey && bondDrag.originAtomId) {
            const linAngle = getLinearExtensionAngle(bondDrag.originAtomId, displayGraph, order);
            if (linAngle !== null) {
              const normRaw = normalizeAngle(rawAngle);
              let diff = Math.abs(normRaw - linAngle);
              if (diff > Math.PI) diff = Math.PI * 2 - diff;
              if (diff <= (18 * Math.PI) / 180) {
                angle = linAngle;
              }
            }
          }

          const len = e.altKey ? dragDist : BOND_LENGTH;
          setBondDrag({
            ...bondDrag,
            hasDragged: true,
            currentTarget: {
              x: bondDrag.originPoint.x + Math.cos(angle) * len,
              y: bondDrag.originPoint.y + Math.sin(angle) * len,
            },
            snapTargetAtomId: undefined,
          });
        }
      }
      return;
    }

    if (chainDrag) {
      const pts = computeChainPoints(chainDrag.startPoint, worldPt);
      setChainDrag({ ...chainDrag, points: pts });
      return;
    }

    if (moveDrag) {
      const dx = worldPt.x - moveDrag.startWorld.x;
      const dy = worldPt.y - moveDrag.startWorld.y;
      if (Math.hypot(dx, dy) > 2 || moveDrag.moved) {
        setLiveGraphOverride(translateAtoms(moveDrag.baseGraph, moveDrag.movingAtomIds, dx, dy));
        if (!moveDrag.moved) {
          setMoveDrag({ ...moveDrag, moved: true });
        }
      }
      return;
    }

    if (marquee) {
      setMarquee({ ...marquee, current: worldPt });
      return;
    }

    updateHoverTargets(worldPt);
  };

  const handlePointerUp = () => {
    if (panDrag) {
      setPanDrag(null);
      return;
    }

    if (rotateDrag) {
      if (rotateDrag.moved && liveGraphOverride) {
        onCommitGraph(liveGraphOverride);
      }
      setLiveGraphOverride(null);
      setRotateDrag(null);
      return;
    }

    if (bondDrag) {
      const { order, stereo } = getBondParams(activeTool);
      if (bondDrag.hasDragged) {
        const next = addOrUpdateBond(
          displayGraph,
          { atomId: bondDrag.originAtomId, point: bondDrag.originPoint },
          { atomId: bondDrag.snapTargetAtomId, point: bondDrag.currentTarget },
          order,
          stereo
        );
        onCommitGraph(next);
      } else if (bondDrag.clickedBondId) {
        const mode =
          activeTool === 'bond-single'
            ? 'cycle'
            : activeTool === 'bond-double'
            ? 'double'
            : activeTool === 'bond-triple'
            ? 'triple'
            : activeTool === 'bond-wedge'
            ? 'wedge'
            : 'dash';
        onCommitGraph(cycleOrSetBond(displayGraph, bondDrag.clickedBondId, mode));
      } else if (bondDrag.originAtomId) {
        // Smart ChemDraw sprout on click (180° linear for triple bonds!)
        const ang = computeOptimalSproutAngle(bondDrag.originAtomId, displayGraph, order);
        const target = {
          x: bondDrag.originPoint.x + Math.cos(ang) * BOND_LENGTH,
          y: bondDrag.originPoint.y + Math.sin(ang) * BOND_LENGTH,
        };
        const snap = findNearestAtom(
          target,
          displayGraph.atoms,
          SNAP_MERGE_RADIUS,
          new Set([bondDrag.originAtomId])
        );
        onCommitGraph(
          addOrUpdateBond(
            displayGraph,
            { atomId: bondDrag.originAtomId, point: bondDrag.originPoint },
            { atomId: snap?.id, point: snap ? { x: snap.x, y: snap.y } : target },
            order,
            stereo
          )
        );
      } else {
        // Click empty space => place standard angled bond (-30 deg)
        const ang = -Math.PI / 6;
        const target = {
          x: bondDrag.originPoint.x + Math.cos(ang) * BOND_LENGTH,
          y: bondDrag.originPoint.y + Math.sin(ang) * BOND_LENGTH,
        };
        onCommitGraph(
          addOrUpdateBond(
            displayGraph,
            { point: bondDrag.originPoint },
            { point: target },
            order,
            stereo
          )
        );
      }
      setBondDrag(null);
      return;
    }

    if (chainDrag) {
      if (chainDrag.points.length >= 2) {
        onCommitGraph(applyChainPoints(displayGraph, chainDrag.points, chainDrag.startAtomId));
      }
      setChainDrag(null);
      return;
    }

    if (moveDrag) {
      if (moveDrag.moved && liveGraphOverride) {
        onCommitGraph(liveGraphOverride);
      }
      setLiveGraphOverride(null);
      setMoveDrag(null);
      return;
    }

    if (marquee) {
      const minX = Math.min(marquee.start.x, marquee.current.x);
      const maxX = Math.max(marquee.start.x, marquee.current.x);
      const minY = Math.min(marquee.start.y, marquee.current.y);
      const maxY = Math.max(marquee.start.y, marquee.current.y);
      if (maxX - minX > 4 || maxY - minY > 4) {
        const pickedAtoms = new Set<string>();
        for (const a of displayGraph.atoms) {
          if (a.x >= minX && a.x <= maxX && a.y >= minY && a.y <= maxY) {
            pickedAtoms.add(a.id);
          }
        }
        const pickedBonds = new Set<string>();
        for (const b of displayGraph.bonds) {
          if (pickedAtoms.has(b.from) && pickedAtoms.has(b.to)) {
            pickedBonds.add(b.id);
          }
        }
        onSelectionChange(pickedAtoms, pickedBonds);
      }
      setMarquee(null);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const worldPt = clientToWorld(e.clientX, e.clientY);
    const hitAtom = findNearestAtom(worldPt, displayGraph.atoms, ATOM_HIT_RADIUS);
    if (hitAtom?.superatom) {
      onCommitGraph(expandSingleSuperatom(displayGraph, hitAtom.id));
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    const nextZoom = Math.max(0.35, Math.min(3.5, viewport.zoom * factor));
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const worldX = (mx - viewport.panX) / viewport.zoom;
    const worldY = (my - viewport.panY) / viewport.zoom;
    onViewportChange({
      zoom: nextZoom,
      panX: mx - worldX * nextZoom,
      panY: my - worldY * nextZoom,
    });
  };

  const cursorClass =
    panDrag || spacePressed || rotateDrag
      ? 'cursor-grab'
      : activeTool === 'erase'
      ? 'cursor-eraser'
      : activeTool === 'select'
      ? 'cursor-default'
      : 'cursor-crosshair';

  const rotateAngleDeg = rotateDrag ? Math.round((rotateDrag.currentDeltaRad * 180) / Math.PI) : 0;

  return (
    <div className="canvas-wrapper">
      <svg
        ref={svgRef}
        className={`sketch-svg ${cursorClass}`}
        onContextMenu={handleContextMenu}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setCursorWorld(null);
          setHoveredAtomId(null);
          setHoveredBondId(null);
        }}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
      >
        {/* Subtle scientific dot grid */}
        <defs>
          <pattern
            id="chem-dot-grid"
            width={24 * viewport.zoom}
            height={24 * viewport.zoom}
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${viewport.panX % (24 * viewport.zoom)}, ${viewport.panY % (24 * viewport.zoom)})`}
          >
            <circle cx={1} cy={1} r={1} fill="#cbd5e1" opacity={0.55} />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#chem-dot-grid)" />

        <g transform={`translate(${viewport.panX}, ${viewport.panY}) scale(${viewport.zoom})`}>
          {/* 1. Render Bonds */}
          {displayGraph.bonds.map((bond) => {
            const a1 = atomMap.get(bond.from);
            const a2 = atomMap.get(bond.to);
            if (!a1 || !a2) return null;
            const l1 = atomLabels.get(a1.id)!;
            const l2 = atomLabels.get(a2.id)!;
            const prim = computeBondPrimitives(bond, a1, a2, l1, l2, ringCentroids, displayGraph);
            const isHovered = hoveredBondId === bond.id;
            const isSelected = selectedBondIds.has(bond.id);
            const highlightColor = activeTool === 'erase' ? '#ef4444' : '#3b82f6';

            return (
              <g key={bond.id}>
                {(isHovered || isSelected) && (
                  <line
                    x1={a1.x}
                    y1={a1.y}
                    x2={a2.x}
                    y2={a2.y}
                    stroke={highlightColor}
                    strokeWidth={11}
                    strokeLinecap="round"
                    opacity={isSelected ? 0.24 : 0.16}
                  />
                )}
                {prim.wedgePolygon && (
                  <polygon points={prim.wedgePolygon} fill="#0f172a" />
                )}
                {prim.lines.map((ln, idx) => (
                  <line
                    key={idx}
                    x1={ln.x1}
                    y1={ln.y1}
                    x2={ln.x2}
                    y2={ln.y2}
                    stroke="#0f172a"
                    strokeWidth={ln.strokeWidth ?? 2}
                    strokeLinecap="round"
                  />
                ))}
              </g>
            );
          })}

          {/* 2. Render Atoms (Pill/Circle Masks, Valence Warnings, Highlights, and Crisp Labels) */}
          {displayGraph.atoms.map((atom) => {
            const lbl = atomLabels.get(atom.id)!;
            const isHovered = hoveredAtomId === atom.id;
            const isSelected = selectedAtomIds.has(atom.id);
            const hasWarning = warningAtomSet.has(atom.id);
            const haloColor = activeTool === 'erase' ? '#ef4444' : '#2563eb';
            const pillW = lbl.width + 6;
            const pillH = lbl.height + 4;

            return (
              <g key={atom.id}>
                {/* White label backing drawn FIRST so halos/warnings are never sliced by opaque text masks */}
                {lbl.visible && (
                  <rect
                    x={atom.x - lbl.width / 2}
                    y={atom.y - lbl.height / 2}
                    width={lbl.width}
                    height={lbl.height}
                    rx={6}
                    fill="#ffffff"
                  />
                )}

                {/* Valence warning: clean pill for labeled atoms, compact circle for hidden skeletal carbons */}
                {hasWarning &&
                  (lbl.visible ? (
                    <rect
                      x={atom.x - pillW / 2}
                      y={atom.y - pillH / 2}
                      width={pillW}
                      height={pillH}
                      rx={pillH / 2}
                      fill="#fef2f2"
                      stroke="#ef4444"
                      strokeWidth={1.5}
                      strokeDasharray="3 2"
                    />
                  ) : (
                    <circle
                      cx={atom.x}
                      cy={atom.y}
                      r={11}
                      fill="#fef2f2"
                      stroke="#ef4444"
                      strokeWidth={1.5}
                      strokeDasharray="3 2"
                    />
                  ))}

                {/* Hover / Selection highlight: matching pill for labeled atoms, circle for skeletal vertices */}
                {(isHovered || isSelected) &&
                  (lbl.visible ? (
                    <rect
                      x={atom.x - pillW / 2}
                      y={atom.y - pillH / 2}
                      width={pillW}
                      height={pillH}
                      rx={pillH / 2}
                      fill={haloColor}
                      fillOpacity={isSelected ? 0.18 : 0.14}
                      stroke={haloColor}
                      strokeWidth={isSelected ? 1.4 : 0}
                    />
                  ) : (
                    <circle
                      cx={atom.x}
                      cy={atom.y}
                      r={isSelected ? 11 : 9.5}
                      fill={haloColor}
                      fillOpacity={isSelected ? 0.2 : 0.16}
                      stroke={haloColor}
                      strokeWidth={isSelected ? 1.4 : 0}
                    />
                  ))}

                {/* Crisp atom / functional group label always rendered ON TOP */}
                {lbl.visible && (
                  <text
                    x={atom.x}
                    y={atom.y + 5}
                    textAnchor="middle"
                    fontFamily="Inter, system-ui, -apple-system, sans-serif"
                    fontSize="14.5"
                    fontWeight="650"
                    fill={lbl.color}
                    style={{ userSelect: 'none', pointerEvents: 'none' }}
                  >
                    {lbl.text}
                    {lbl.chargeText && (
                      <tspan dy="-6" fontSize="10" fontWeight="700">
                        {lbl.chargeText}
                      </tspan>
                    )}
                  </text>
                )}
              </g>
            );
          })}

          {/* 3. Selection Bounding Box & Direct Rotate Handle */}
          {selectionBox && !marquee && (
            <g>
              <rect
                x={selectionBox.x}
                y={selectionBox.y}
                width={selectionBox.width}
                height={selectionBox.height}
                rx={6}
                fill="none"
                stroke="#2563eb"
                strokeWidth={1.2}
                strokeDasharray="4 3"
                opacity={0.7}
                style={{ pointerEvents: 'none' }}
              />
              <line
                x1={selectionBox.handleX}
                y1={selectionBox.y}
                x2={selectionBox.handleX}
                y2={selectionBox.handleY + 9}
                stroke="#2563eb"
                strokeWidth={1.4}
                opacity={0.75}
                style={{ pointerEvents: 'none' }}
              />
              <g
                className="rotate-handle"
                transform={`translate(${selectionBox.handleX}, ${selectionBox.handleY})`}
                onPointerDown={handleRotateHandlePointerDown}
                style={{ cursor: 'grab' }}
              >
                <title>드래그하여 선택 영역 회전 (Shift: 15° 스냅)</title>
                <circle cx={0} cy={0} r={10} fill="#2563eb" stroke="#ffffff" strokeWidth={2} />
                <path
                  d="M -3.5 -1 A 4 4 0 1 1 2.2 3.4 M 2.5 -3.6 L 3.8 -0.8 L 0.9 -0.6"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ pointerEvents: 'none' }}
                />
              </g>
              {rotateDrag && (
                <g style={{ pointerEvents: 'none' }}>
                  <circle
                    cx={rotateDrag.pivot.x}
                    cy={rotateDrag.pivot.y}
                    r={3.5}
                    fill="#2563eb"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                  />
                  <g transform={`translate(${selectionBox.handleX + 26}, ${selectionBox.handleY})`}>
                    <rect x={-18} y={-10} width={38} height={20} rx={10} fill="#0f172a" />
                    <text
                      x={1}
                      y={3.5}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight="700"
                      fill="#ffffff"
                    >
                      {rotateAngleDeg > 0 ? `+${rotateAngleDeg}°` : `${rotateAngleDeg}°`}
                    </text>
                  </g>
                </g>
              )}
            </g>
          )}

          {/* 4. Ghost Preview: Bond Drag */}
          {bondDrag && bondDrag.hasDragged && (
            <g opacity={0.8} style={{ pointerEvents: 'none' }}>
              <line
                x1={bondDrag.originPoint.x}
                y1={bondDrag.originPoint.y}
                x2={bondDrag.currentTarget.x}
                y2={bondDrag.currentTarget.y}
                stroke="#2563eb"
                strokeWidth={2.2}
                strokeDasharray="5 3"
                strokeLinecap="round"
              />
              <circle
                cx={bondDrag.currentTarget.x}
                cy={bondDrag.currentTarget.y}
                r={bondDrag.snapTargetAtomId ? 10 : 4}
                fill={bondDrag.snapTargetAtomId ? 'rgba(37,99,235,0.22)' : '#2563eb'}
                stroke="#2563eb"
                strokeWidth={1.6}
              />
            </g>
          )}

          {/* 5. Ghost Preview: Zig-zag Carbon Chain */}
          {chainDrag && chainDrag.points.length >= 2 && (
            <g opacity={0.85} style={{ pointerEvents: 'none' }}>
              <polyline
                points={chainDrag.points.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke="#2563eb"
                strokeWidth={2.2}
                strokeDasharray="5 3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {(() => {
                const tip = chainDrag.points[chainDrag.points.length - 1];
                return (
                  <g transform={`translate(${tip.x + 12}, ${tip.y - 12})`}>
                    <rect x={-14} y={-10} width={28} height={18} rx={9} fill="#2563eb" />
                    <text
                      x={0}
                      y={3}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight="700"
                      fill="#ffffff"
                    >
                      C{chainDrag.points.length}
                    </text>
                  </g>
                );
              })()}
            </g>
          )}

          {/* 6. Ghost Preview: Cyclic Ring Template */}
          {ringPreview && (
            <g opacity={0.62} style={{ pointerEvents: 'none' }}>
              {ringPreview.edges.map((e, idx) => {
                const p1 = ringPreview.vertices[e.from];
                const p2 = ringPreview.vertices[e.to];
                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;
                const len = Math.hypot(dx, dy) || 1;
                const nx = -dy / len;
                const ny = dx / len;
                return (
                  <g key={idx}>
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke="#2563eb"
                      strokeWidth={2}
                      strokeDasharray="4 3"
                    />
                    {e.order === 2 && (
                      <line
                        x1={p1.x + nx * 4.5}
                        y1={p1.y + ny * 4.5}
                        x2={p2.x + nx * 4.5}
                        y2={p2.y + ny * 4.5}
                        stroke="#2563eb"
                        strokeWidth={1.6}
                        strokeDasharray="4 3"
                      />
                    )}
                  </g>
                );
              })}
              {ringPreview.vertices.map((v, idx) =>
                v.mergedAtomId ? (
                  <circle
                    key={idx}
                    cx={v.x}
                    cy={v.y}
                    r={8}
                    fill="rgba(37,99,235,0.22)"
                    stroke="#2563eb"
                    strokeWidth={1.5}
                  />
                ) : v.element !== 'C' ? (
                  <text
                    key={idx}
                    x={v.x}
                    y={v.y + 4}
                    textAnchor="middle"
                    fontSize="13"
                    fontWeight="700"
                    fill="#2563eb"
                  >
                    {v.element}
                  </text>
                ) : null
              )}
            </g>
          )}

          {/* 7. Marquee Selection Box */}
          {marquee && (
            <rect
              x={Math.min(marquee.start.x, marquee.current.x)}
              y={Math.min(marquee.start.y, marquee.current.y)}
              width={Math.abs(marquee.current.x - marquee.start.x)}
              height={Math.abs(marquee.current.y - marquee.start.y)}
              fill="rgba(37, 99, 235, 0.08)"
              stroke="#2563eb"
              strokeWidth={1.2}
              strokeDasharray="4 3"
            />
          )}
        </g>
      </svg>

      {/* Empty canvas onboarding overlay */}
      {displayGraph.atoms.length === 0 && (
        <div className="empty-hint" style={{ pointerEvents: 'none' }}>
          <div className="empty-hint-title">캔버스를 클릭하거나 드래그하여 구조를 그리세요</div>
          <div className="empty-hint-sub">
            결합선 클릭·드래그 · 고리 템플릿 클릭(기존 결합 위 축합) · 우클릭: 지우개↔단일결합 전환
          </div>
        </div>
      )}
    </div>
  );
};
