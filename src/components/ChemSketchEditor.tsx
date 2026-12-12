import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FlaskConical,
  FlipHorizontal2,
  FlipVertical2,
  Maximize2,
  MessageSquarePlus,
  Paintbrush,
  Palette,
  Redo2,
  RotateCcw,
  RotateCw,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { detectEmbedConfig, setupEmbedBridge } from '../bridge/embedBridge';
import {
  blobToBase64,
  isNativeDesktopApp,
  readNativeChemClipboard,
  writeNativeChemClipboard,
} from '../bridge/nativeClipboard';
import {
  cleanAllMoleculesIndividually,
  cleanSelected2DLayout,
  computeFullProperties,
  computeMultiMoleculeProperties,
  EXAMPLE_MOLECULES,
  importMolOrSdf,
  smilesToGraph,
} from '../core/chemEngine';
import { expandSuperatoms } from '../core/chemistry';
import {
  applySelectionColor,
  cloneSelection,
  flipSelection,
  nextId,
  rotateSelection,
  scaleSelection,
} from '../core/graphOps';
import { I18N } from '../core/i18n';
import { fromCdxml, toMolfile, toSdf } from '../core/molfile';
import {
  deserializeSmartGraph,
  extractGraphFromPngBlob,
  extractGraphFromSvgText,
  serializeSmartGraph,
} from '../core/smartImage';
import { buildVectorDrawList, exportToPngBlob } from '../core/svgExport';
import {
  ArrowStyle,
  Atom,
  Bond,
  CanvasAnnotation,
  ExportPayload,
  Language,
  MoleculeGraph,
  MoleculeStereoPrefs,
  RingTemplateId,
  StereoLabels,
  ToolType,
} from '../core/types';
import { FeedbackModal } from './FeedbackModal';
import { ExportModal, ImportModal } from './ImportExportModals';
import { BondToolId, EditToolId, LeftPaletteFlyouts } from './LeftPaletteFlyouts';
import { PropertiesPanel } from './PropertiesPanel';
import { SketchCanvas, ViewportState } from './SketchCanvas';
import { SymbolToolId } from './ToolIcons';

export interface ChemSketchEditorProps {
  initialSmiles?: string;
  initialMolfile?: string;
  embedMode?: boolean;
  onChange?: (payload: ExportPayload) => void;
  onExport?: (payload: ExportPayload) => void;
}

const EMPTY_GRAPH: MoleculeGraph = { atoms: [], bonds: [], annotations: [], name: 'Untitled' };
const MAX_HISTORY = 80;
const AUTOSAVE_KEY = 'chemsketch_autosave_v1';
const LANG_STORAGE_KEY = 'chemsketch_lang_v1';
const PALETTE_EXPANDED_KEY = 'chemsketch_palette_expanded_v1';

const PRESET_COLORS = [
  { hex: '#0f172a', nameKo: '검정', nameEn: 'Black' },
  { hex: '#dc2626', nameKo: '빨강', nameEn: 'Red' },
  { hex: '#2563eb', nameKo: '파랑', nameEn: 'Blue' },
  { hex: '#16a34a', nameKo: '초록', nameEn: 'Green' },
  { hex: '#9333ea', nameKo: '보라', nameEn: 'Purple' },
  { hex: '#ea580c', nameKo: '주황', nameEn: 'Orange' },
  { hex: '#0d9488', nameKo: '청록', nameEn: 'Teal' },
  { hex: '#db2777', nameKo: '분홍', nameEn: 'Pink' },
  { hex: '#ca8a04', nameKo: '황금', nameEn: 'Amber' },
  { hex: '#64748b', nameKo: '회색', nameEn: 'Slate' },
];

export const ChemSketchEditor: React.FC<ChemSketchEditorProps> = ({
  initialSmiles,
  initialMolfile,
  embedMode,
  onChange,
  onExport,
}) => {
  const embedCfg = useMemo(() => detectEmbedConfig(), []);
  const isEmbedded = embedMode ?? embedCfg.isEmbedded;

  const [lang, setLang] = useState<Language>(() => {
    if (typeof window === 'undefined') return 'ko';
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    return saved === 'en' ? 'en' : 'ko';
  });
  const t = I18N[lang];

  const [paletteExpanded, setPaletteExpanded] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(PALETTE_EXPANDED_KEY) === 'true';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage errors
    }
  }, [lang]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(PALETTE_EXPANDED_KEY, String(paletteExpanded));
    } catch {
      // Ignore storage errors
    }
  }, [paletteExpanded]);

  const [historyState, setHistoryState] = useState<{ stack: MoleculeGraph[]; idx: number }>({
    stack: [EMPTY_GRAPH],
    idx: 0,
  });
  const history = historyState.stack;
  const historyIdx = historyState.idx;
  const graph = history[historyIdx];

  const [activeTool, setActiveTool] = useState<ToolType>('bond-single');
  const [selectedEditTool, setSelectedEditTool] = useState<EditToolId>('select');
  const [selectedBondTool, setSelectedBondTool] = useState<BondToolId>('bond-single');
  const [selectedSymbolTool, setSelectedSymbolTool] = useState<SymbolToolId>('charge-plus');
  const [selectedArrowStyle, setSelectedArrowStyle] = useState<ArrowStyle>('straight');
  const [selectedElement, setSelectedElement] = useState<string>('O');
  const [selectedGroup, setSelectedGroup] = useState<string>('COOH');
  const [selectedRing, setSelectedRing] = useState<RingTemplateId>('benzene');
  const [useCpkColors, setUseCpkColors] = useState(true);
  const [molStereoPrefs, setMolStereoPrefs] = useState<
    Array<{ atomIds: string[]; prefs: MoleculeStereoPrefs }>
  >([]);
  const [viewport, setViewport] = useState<ViewportState>({ panX: 0, panY: 0, zoom: 1 });
  const [selectedAtomIds, setSelectedAtomIds] = useState<Set<string>>(new Set());
  const [selectedBondIds, setSelectedBondIds] = useState<Set<string>>(new Set());
  const [selectedAnnIds, setSelectedAnnIds] = useState<Set<string>>(new Set());

  const [showImport, setShowImport] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [isDragOverCanvas, setIsDragOverCanvas] = useState(false);
  const [showExamples, setShowExamples] = useState(false);
  const [showCopyMenu, setShowCopyMenu] = useState(false);
  const [showColorMenu, setShowColorMenu] = useState(false);
  const [activeSwatchColor, setActiveSwatchColor] = useState('#dc2626');
  const [toast, setToast] = useState<string | null>(null);

  const canvasAreaRef = useRef<HTMLDivElement | null>(null);
  const colorMenuRef = useRef<HTMLDivElement | null>(null);
  const bridgeRef = useRef<ReturnType<typeof setupEmbedBridge> | null>(null);
  const clipboardRef = useRef<{
    atoms: Atom[];
    bonds: Bond[];
    pasteCount: number;
    mode: 'mol' | 'image';
    molSignature: string;
    pngByteSize?: number;
    wroteSystemClipboard: boolean;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2800);
  }, []);

  // Close color popover on outside click
  useEffect(() => {
    if (!showColorMenu) return;
    const onDown = (e: PointerEvent) => {
      if (colorMenuRef.current && !colorMenuRef.current.contains(e.target as Node)) {
        setShowColorMenu(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [showColorMenu]);

  const handleSetTool = useCallback((tool: ToolType) => {
    setActiveTool(tool);
    if (tool === 'pick' || tool === 'select' || tool === 'lasso' || tool === 'erase' || tool === 'text') {
      setSelectedEditTool(tool);
    } else if (
      tool === 'bond-single' ||
      tool === 'bond-double' ||
      tool === 'bond-triple' ||
      tool === 'chain' ||
      tool === 'bond-wedge' ||
      tool === 'bond-dash'
    ) {
      setSelectedBondTool(tool);
    } else if (
      tool === 'charge-plus' ||
      tool === 'charge-minus' ||
      tool === 'charge-circle-plus' ||
      tool === 'charge-circle-minus' ||
      tool === 'radical' ||
      tool === 'chiral-mark'
    ) {
      setSelectedSymbolTool(tool);
    }
  }, []);

  const getCanvasCenter = useCallback(() => {
    const rect = canvasAreaRef.current?.getBoundingClientRect();
    if (!rect) return { x: 420, y: 280 };
    return {
      x: (rect.width / 2 - viewport.panX) / viewport.zoom,
      y: (rect.height / 2 - viewport.panY) / viewport.zoom,
    };
  }, [viewport]);

  const commitGraph = useCallback((next: MoleculeGraph) => {
    setHistoryState((prev) => {
      const sliced = prev.stack.slice(0, prev.idx + 1);
      const updated = [...sliced, next];
      if (updated.length > MAX_HISTORY) {
        updated.shift();
      }
      return { stack: updated, idx: updated.length - 1 };
    });
  }, []);

  const revertLastCommit = useCallback((expectedPrevGraph?: MoleculeGraph) => {
    setHistoryState((prev) => {
      if (prev.idx <= 0) return prev;
      if (expectedPrevGraph && prev.stack[prev.idx - 1] !== expectedPrevGraph) {
        return prev;
      }
      const truncated = prev.stack.slice(0, prev.idx);
      return { stack: truncated, idx: truncated.length - 1 };
    });
  }, []);

  const fitToView = useCallback((targetGraph: MoleculeGraph) => {
    const rect = canvasAreaRef.current?.getBoundingClientRect();
    if (!rect || targetGraph.atoms.length === 0) {
      setViewport({ panX: 0, panY: 0, zoom: 1 });
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const a of targetGraph.atoms) {
      minX = Math.min(minX, a.x);
      maxX = Math.max(maxX, a.x);
      minY = Math.min(minY, a.y);
      maxY = Math.max(maxY, a.y);
    }
    const molW = Math.max(80, maxX - minX + 120);
    const molH = Math.max(80, maxY - minY + 120);
    const zoom = Math.max(0.5, Math.min(1.5, Math.min(rect.width / molW, rect.height / molH)));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    setViewport({
      zoom,
      panX: rect.width / 2 - cx * zoom,
      panY: rect.height / 2 - cy * zoom,
    });
  }, []);

  const addGraphCenteredSelected = useCallback(
    (incoming: MoleculeGraph, toastMsg?: string) => {
      const incAnns = incoming.annotations ?? [];
      if (incoming.atoms.length === 0 && incAnns.length === 0) return;

      // Compute centroid across atoms and annotations
      const pts: Array<{ x: number; y: number }> = incoming.atoms.map((a) => ({ x: a.x, y: a.y }));
      for (const ann of incAnns) {
        if (ann.type === 'arrow') {
          pts.push({ x: (ann.x1 + ann.x2) / 2, y: (ann.y1 + ann.y2) / 2 });
        } else {
          pts.push({ x: ann.x, y: ann.y });
        }
      }
      const cx = pts.reduce((s, p) => s + p.x, 0) / Math.max(1, pts.length);
      const cy = pts.reduce((s, p) => s + p.y, 0) / Math.max(1, pts.length);
      const center = getCanvasCenter();
      const offset = { x: center.x - cx, y: center.y - cy };

      const { graph: clonedGraph, pastedAtomIds, pastedBondIds } = cloneSelection(
        graph,
        incoming.atoms,
        incoming.bonds,
        offset
      );

      // Clone any annotations (text, arrows, plus) with fresh IDs and the same offset
      const pastedAnnIds = new Set<string>();
      const clonedAnns: CanvasAnnotation[] = incAnns.map((ann) => {
        const id = nextId('n');
        pastedAnnIds.add(id);
        if (ann.type === 'arrow') {
          return {
            ...ann,
            id,
            x1: ann.x1 + offset.x,
            y1: ann.y1 + offset.y,
            x2: ann.x2 + offset.x,
            y2: ann.y2 + offset.y,
          };
        }
        return {
          ...ann,
          id,
          x: ann.x + offset.x,
          y: ann.y + offset.y,
        };
      });

      const nextGraph: MoleculeGraph =
        clonedAnns.length > 0
          ? {
              ...clonedGraph,
              annotations: [...(clonedGraph.annotations ?? []), ...clonedAnns],
            }
          : clonedGraph;

      commitGraph(nextGraph);
      setSelectedAtomIds(pastedAtomIds);
      setSelectedBondIds(pastedBondIds);
      setSelectedAnnIds(pastedAnnIds);
      setActiveTool('select');
      showToast(toastMsg ?? t.toastAdded(incoming.name || 'Molecule'));
    },
    [graph, getCanvasCenter, commitGraph, showToast, t]
  );

  const loadSmiles = useCallback(
    (smi: string, name?: string) => {
      const loaded = smilesToGraph(smi, name, { x: 420, y: 280 });
      setMolStereoPrefs([]);
      commitGraph(loaded);
      setTimeout(() => fitToView(loaded), 10);
      showToast(t.toastLoaded(loaded.name ?? 'Molecule'));
    },
    [commitGraph, fitToView, showToast, t]
  );

  const loadMolfile = useCallback(
    (molText: string) => {
      const loaded = importMolOrSdf(molText, { x: 420, y: 280 });
      setMolStereoPrefs([]);
      commitGraph(loaded);
      setTimeout(() => fitToView(loaded), 10);
      showToast(t.toastLoadedMol);
    },
    [commitGraph, fitToView, showToast, t]
  );

  const loadJson = useCallback(
    (jsonText: string) => {
      const parsed = JSON.parse(jsonText) as MoleculeGraph;
      if (!Array.isArray(parsed.atoms) || !Array.isArray(parsed.bonds)) {
        throw new Error(lang === 'ko' ? '유효한 ChemSketch JSON 형식이 아닙니다.' : 'Invalid ChemSketch JSON format.');
      }
      setMolStereoPrefs([]);
      commitGraph(parsed);
      setTimeout(() => fitToView(parsed), 10);
      showToast(t.toastLoadedJson);
    },
    [commitGraph, fitToView, showToast, lang, t]
  );

  useEffect(() => {
    if (graph.atoms.length === 0) {
      setMolStereoPrefs([]);
    }
  }, [graph.atoms.length]);

  // Initial structure loading (prop -> URL ?smiles= -> localStorage autosave)
  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const urlName = params?.get('name') ?? undefined;
    const startSmiles = initialSmiles ?? embedCfg.initialSmiles;

    try {
      if (initialMolfile) {
        const g = importMolOrSdf(initialMolfile, { x: 420, y: 280 });
        setHistoryState({ stack: [g], idx: 0 });
        setTimeout(() => fitToView(g), 30);
        return;
      }
      if (startSmiles) {
        const g = smilesToGraph(startSmiles, urlName, { x: 420, y: 280 });
        setHistoryState({ stack: [g], idx: 0 });
        setTimeout(() => fitToView(g), 30);
        return;
      }
      if (!isEmbedded && typeof window !== 'undefined') {
        const saved = window.localStorage.getItem(AUTOSAVE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as MoleculeGraph;
          if (Array.isArray(parsed.atoms) && Array.isArray(parsed.bonds)) {
            if (parsed.atoms.length > 0 || (parsed.annotations?.length ?? 0) > 0) {
              setHistoryState({ stack: [parsed], idx: 0 });
              setTimeout(() => fitToView(parsed), 30);
            }
          }
        }
      }
    } catch {
      // Ignore malformed URL or storage state
    }
  }, [initialSmiles, initialMolfile, embedCfg.initialSmiles, isEmbedded, fitToView]);

  // Debounced localStorage auto-save for standalone sessions
  useEffect(() => {
    if (isEmbedded || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(graph));
      } catch {
        // Ignore quota errors
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [graph, isEmbedded]);

  // Setup DockStudio / Streamlit / iframe bridge
  useEffect(() => {
    const bridge = setupEmbedBridge((req) => {
      try {
        if (req.molfile) loadMolfile(req.molfile);
        else if (req.smiles) loadSmiles(req.smiles, req.name);
      } catch {
        // Ignore invalid host message
      }
    });
    bridgeRef.current = bridge;
    return () => bridge.cleanup();
  }, [loadMolfile, loadSmiles]);

  const moleculeComponents = useMemo(() => computeMultiMoleculeProperties(graph), [graph]);

  const properties = useMemo(() => {
    if (moleculeComponents.length === 1) {
      return moleculeComponents[0].properties;
    }
    const base = computeFullProperties(graph);
    if (moleculeComponents.length === 0) {
      return base;
    }
    const atomStereo: Record<string, 'R' | 'S'> = {};
    const bondStereo: Record<string, 'E' | 'Z'> = {};
    const chiralAtomIdSet = new Set<string>();
    for (const comp of moleculeComponents) {
      Object.assign(atomStereo, comp.properties.stereo.atomStereo);
      Object.assign(bondStereo, comp.properties.stereo.bondStereo);
      for (const cid of comp.properties.stereo.chiralAtomIds) {
        chiralAtomIdSet.add(cid);
      }
    }
    const joinedSmiles = moleculeComponents
      .map((c) => c.properties.smiles)
      .filter(Boolean)
      .join('.');
    return {
      ...base,
      smiles: joinedSmiles || base.smiles,
      valenceWarnings: moleculeComponents.flatMap((c) => c.properties.valenceWarnings),
      stereo: { atomStereo, bondStereo, chiralAtomIds: Array.from(chiralAtomIdSet) },
    };
  }, [graph, moleculeComponents]);

  const getMolStereoPrefs = useCallback(
    (atomIds: string[]): MoleculeStereoPrefs => {
      if (atomIds.length > 0 && molStereoPrefs.length > 0) {
        const set = new Set(atomIds);
        let bestOverlap = 0;
        let bestPrefs: MoleculeStereoPrefs | null = null;
        for (const entry of molStereoPrefs) {
          let overlap = 0;
          for (const id of entry.atomIds) {
            if (set.has(id)) overlap++;
          }
          if (overlap > bestOverlap) {
            bestOverlap = overlap;
            bestPrefs = entry.prefs;
          }
        }
        if (bestPrefs) return bestPrefs;
      }
      return { showRS: true, showEZ: true, showAsterisk: false };
    },
    [molStereoPrefs]
  );

  const toggleMolStereoPref = useCallback(
    (atomIds: string[], field: keyof MoleculeStereoPrefs) => {
      if (atomIds.length === 0) return;
      const targetSet = new Set(atomIds);
      const validAtomSet = new Set(graph.atoms.map((a) => a.id));
      setMolStereoPrefs((prev) => {
        // Find current prefs for this molecule (highest atom-ID overlap)
        let bestOverlap = 0;
        let current: MoleculeStereoPrefs = { showRS: true, showEZ: true, showAsterisk: false };
        for (const entry of prev) {
          let overlap = 0;
          for (const id of entry.atomIds) {
            if (targetSet.has(id)) overlap++;
          }
          if (overlap > bestOverlap) {
            bestOverlap = overlap;
            current = entry.prefs;
          }
        }
        const nextPrefs: MoleculeStereoPrefs = {
          ...current,
          [field]: !current[field],
        };
        // Remove target atoms from any other entries (handles split molecules cleanly) & prune dead atoms
        const remaining = prev
          .map((entry) => ({
            ...entry,
            atomIds: entry.atomIds.filter((id) => validAtomSet.has(id) && !targetSet.has(id)),
          }))
          .filter((entry) => entry.atomIds.length > 0);
        return [...remaining, { atomIds: [...atomIds], prefs: nextPrefs }];
      });
    },
    [graph.atoms]
  );

  const visibleStereoLabels: StereoLabels = useMemo(() => {
    const atomStereo: Record<string, 'R' | 'S'> = {};
    const bondStereo: Record<string, 'E' | 'Z'> = {};
    const chiralAtomIds: string[] = [];
    for (const comp of moleculeComponents) {
      const prefs = getMolStereoPrefs(comp.atomIds);
      if (prefs.showRS) {
        Object.assign(atomStereo, comp.properties.stereo.atomStereo);
      }
      if (prefs.showEZ) {
        Object.assign(bondStereo, comp.properties.stereo.bondStereo);
      }
      if (prefs.showAsterisk) {
        chiralAtomIds.push(...comp.properties.stereo.chiralAtomIds);
      }
    }
    return { atomStereo, bondStereo, chiralAtomIds };
  }, [moleculeComponents, getMolStereoPrefs]);

  const exportPayload: ExportPayload = useMemo(() => {
    const molfile = toMolfile(graph);
    const sdf = toSdf(graph, {
      SMILES: properties.smiles,
      Formula: properties.formula,
      MW: properties.molecularWeight.toFixed(2),
      ExactMass: properties.exactMass.toFixed(4),
    });
    return {
      smiles: properties.smiles,
      molfile,
      sdf,
      formula: properties.formula,
      molecularWeight: properties.molecularWeight,
      exactMass: properties.exactMass,
      name: graph.name || 'Untitled',
      json: JSON.stringify(graph, null, 2),
    };
  }, [graph, properties]);

  useEffect(() => {
    onChange?.(exportPayload);
    bridgeRef.current?.emitChange(exportPayload);
  }, [exportPayload, onChange]);

  const handleSendToHost = () => {
    onExport?.(exportPayload);
    bridgeRef.current?.emitExport(exportPayload);
    showToast(t.toastSentHost);
  };

  const handleShareLink = async () => {
    if (!properties.smiles || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('smiles', properties.smiles);
    if (graph.name && graph.name !== 'Untitled') {
      url.searchParams.set('name', graph.name);
    } else {
      url.searchParams.delete('name');
    }
    try {
      await navigator.clipboard.writeText(url.toString());
      showToast(t.toastShareCopied);
    } catch {
      showToast(t.toastShareFailed);
    }
  };

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  const undo = useCallback(() => {
    setHistoryState((prev) => ({ ...prev, idx: Math.max(0, prev.idx - 1) }));
  }, []);

  const redo = useCallback(() => {
    setHistoryState((prev) => ({ ...prev, idx: Math.min(prev.stack.length - 1, prev.idx + 1) }));
  }, []);

  const getCopySubGraph = useCallback((): {
    atoms: Atom[];
    bonds: Bond[];
    subGraph: MoleculeGraph;
  } | null => {
    const allAnns = graph.annotations ?? [];
    if (graph.atoms.length === 0 && allAnns.length === 0) return null;

    const hasExplicitSelection = selectedAtomIds.size > 0 || selectedAnnIds.size > 0;
    const targetAtomSet = hasExplicitSelection
      ? selectedAtomIds
      : new Set(graph.atoms.map((a) => a.id));
    const copiedAtoms = graph.atoms.filter((a) => targetAtomSet.has(a.id));
    const copiedBonds = graph.bonds.filter(
      (b) => targetAtomSet.has(b.from) && targetAtomSet.has(b.to)
    );
    const copiedAnns = hasExplicitSelection
      ? allAnns.filter((ann) => selectedAnnIds.has(ann.id))
      : allAnns;

    if (copiedAtoms.length === 0 && copiedAnns.length === 0) return null;

    const copiedBondIds = new Set(copiedBonds.map((b) => b.id));
    let copiedOffsets: MoleculeGraph['stereoLabelOffsets'];
    if (graph.stereoLabelOffsets) {
      const filtered: NonNullable<MoleculeGraph['stereoLabelOffsets']> = {};
      for (const [k, v] of Object.entries(graph.stereoLabelOffsets)) {
        const [, id] = k.split(':');
        if (targetAtomSet.has(id) || copiedBondIds.has(id)) {
          filtered[k] = v;
        }
      }
      if (Object.keys(filtered).length > 0) copiedOffsets = filtered;
    }

    return {
      atoms: copiedAtoms,
      bonds: copiedBonds,
      subGraph: {
        atoms: copiedAtoms,
        bonds: copiedBonds,
        ...(copiedAnns.length > 0 ? { annotations: copiedAnns } : {}),
        ...(copiedOffsets ? { stereoLabelOffsets: copiedOffsets } : {}),
        name: graph.name,
      },
    };
  }, [graph, selectedAtomIds, selectedAnnIds]);

  const copyStructureAsImage = useCallback(() => {
    const target = getCopySubGraph();
    if (!target) return;
    const molfile = target.atoms.length > 0 ? toMolfile(target.subGraph) : '';
    const clipEntry: {
      atoms: Atom[];
      bonds: Bond[];
      pasteCount: number;
      mode: 'mol' | 'image';
      molSignature: string;
      pngByteSize?: number;
      wroteSystemClipboard: boolean;
    } = {
      atoms: target.atoms,
      bonds: target.bonds,
      pasteCount: 0,
      mode: 'image',
      molSignature: molfile,
      wroteSystemClipboard: false,
    };
    clipboardRef.current = clipEntry;

    // Windows Desktop App (Tauri): write native Win32 EMF vector (with EMR_GDICOMMENT lossless structure)
    // + Smart PNG + ChemSketchJSON + MDLCT so PowerPoint Ctrl+C/Ctrl+V round-trips losslessly at vector quality!
    if (isNativeDesktopApp()) {
      const vectorList = buildVectorDrawList(target.subGraph, {
        useCpkColors,
        transparent: true,
        stereoLabels: visibleStereoLabels,
        showStereoLabels: true,
        showChiralAsterisks: true,
      });
      const smartJson = serializeSmartGraph(target.subGraph);

      (async () => {
        let pngBase64: string | undefined;
        try {
          const blob = await exportToPngBlob(target.subGraph, {
            useCpkColors,
            transparent: true,
            scale: 3,
            stereoLabels: visibleStereoLabels,
            showStereoLabels: true,
            showChiralAsterisks: true,
          });
          clipEntry.pngByteSize = blob.size;
          pngBase64 = await blobToBase64(blob);
        } catch {
          // Non-fatal: EMF vector + ChemSketchJSON still succeed
        }
        const res = await writeNativeChemClipboard({
          vectorList,
          smartJson,
          pngBase64,
          molfile: molfile || undefined,
        });
        if (res.ok) {
          clipEntry.wroteSystemClipboard = true;
          showToast(
            lang === 'ko'
              ? '벡터(EMF) + 구조 데이터로 복사했습니다 (PowerPoint·ChemSketch 양방향 Ctrl+C/V 지원)'
              : 'Copied Vector EMF + Structure (lossless PowerPoint & ChemSketch Ctrl+C/V)'
          );
        } else {
          showToast(t.toastPngFailed);
        }
      })();
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      const pngPromise = exportToPngBlob(target.subGraph, {
        useCpkColors,
        transparent: true,
        scale: 3,
        stereoLabels: visibleStereoLabels,
        showStereoLabels: true,
        showChiralAsterisks: true,
      }).then((blob) => {
        clipEntry.pngByteSize = blob.size;
        return blob;
      });
      navigator.clipboard
        .write([new ClipboardItem({ 'image/png': pngPromise })])
        .then(() => {
          clipEntry.wroteSystemClipboard = true;
          showToast(t.toastPngCopied);
        })
        .catch(() => {
          showToast(t.toastPngFailed);
        });
    } else {
      showToast(t.toastPngUnsupported);
    }
  }, [getCopySubGraph, useCpkColors, visibleStereoLabels, showToast, t, lang]);

  const copyStructureAsMol = useCallback(() => {
    const target = getCopySubGraph();
    if (!target || target.atoms.length === 0) return;
    const molfile = toMolfile(target.subGraph);
    const clipEntry = {
      atoms: target.atoms,
      bonds: target.bonds,
      pasteCount: 0,
      mode: 'mol' as const,
      molSignature: molfile,
      wroteSystemClipboard: false,
    };
    clipboardRef.current = clipEntry;

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(molfile)
        .then(() => {
          clipEntry.wroteSystemClipboard = true;
        })
        .catch(() => {});
    }
    showToast(t.toastMolCopied(target.atoms.length));
  }, [getCopySubGraph, showToast, t]);

  const handleDroppedFile = useCallback(
    async (file: File) => {
      const lower = file.name.toLowerCase();
      try {
        if (lower.endsWith('.png') || file.type === 'image/png' || file.type.startsWith('image/')) {
          const extracted = await extractGraphFromPngBlob(file);
          if (extracted) {
            addGraphCenteredSelected(
              extracted.graph,
              t.toastPastedSmartImage(extracted.graph.atoms.length)
            );
          } else {
            showToast(t.toastImageNoMetadataHint);
          }
          return;
        }

        const text = await file.text();
        if (lower.endsWith('.svg') || file.type === 'image/svg+xml' || text.includes('chemsketch-data')) {
          const parsedSvg = extractGraphFromSvgText(text);
          if (parsedSvg) {
            addGraphCenteredSelected(parsedSvg, t.toastPastedSmartSvg);
          } else {
            showToast(t.toastImageNoMetadataHint);
          }
          return;
        }

        if (lower.endsWith('.json')) {
          const parsed = JSON.parse(text) as MoleculeGraph;
          if (Array.isArray(parsed.atoms) && Array.isArray(parsed.bonds)) {
            addGraphCenteredSelected(parsed, t.toastLoadedJson);
            return;
          }
        } else if (lower.endsWith('.cdxml') || text.includes('<CDXML')) {
          const parsed = fromCdxml(text, getCanvasCenter());
          if (parsed.atoms.length > 0) {
            addGraphCenteredSelected(parsed, t.toastPastedCdxml);
            return;
          }
        } else if (lower.endsWith('.smi') || lower.endsWith('.smiles')) {
          const firstLine = text.trim().split(/\r?\n/)[0] ?? '';
          const [smi, ...rest] = firstLine.split(/\s+/);
          if (smi) {
            const parsed = smilesToGraph(
              smi,
              rest.join(' ') || file.name.replace(/\.[^.]+$/, ''),
              getCanvasCenter()
            );
            addGraphCenteredSelected(parsed, t.toastPastedSmiles);
            return;
          }
        } else {
          const parsed = importMolOrSdf(text, getCanvasCenter());
          if (parsed.atoms.length > 0) {
            addGraphCenteredSelected(parsed, t.toastPastedMol);
            return;
          }
        }
      } catch {
        showToast(t.toastImageNoMetadataHint);
      }
    },
    [addGraphCenteredSelected, getCanvasCenter, showToast, t]
  );

  // Global shortcuts: Undo/Redo, Unified Smart Copy/Paste (Ctrl+C -> Smart PNG, Ctrl+Shift+C -> MOL, Ctrl+V), and Tool hotkeys
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        if (graph.atoms.length === 0 && (graph.annotations?.length ?? 0) === 0) return;
        e.preventDefault();
        if (e.shiftKey) {
          copyStructureAsMol();
        } else {
          copyStructureAsImage();
        }
        return;
      }

      // Windows Desktop App (Tauri): read native Win32 EMF (EMR_GDICOMMENT), PowerPoint Art::GVML ZIP,
      // ChemSketchJSON, Smart PNG, CDXML, or MDLCT directly from OS clipboard on Ctrl+V!
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && isNativeDesktopApp()) {
        e.preventDefault();
        (async () => {
          const nativeRes = await readNativeChemClipboard();
          if (nativeRes.kind === 'smart-json' && nativeRes.payload) {
            const parsed = deserializeSmartGraph(nativeRes.payload);
            if (parsed) {
              const srcTag = nativeRes.source ? ` [${nativeRes.source}]` : '';
              addGraphCenteredSelected(
                parsed,
                lang === 'ko'
                  ? `구조를 무손실 복원했습니다 (${parsed.atoms.length}개 원자${srcTag})`
                  : `Restored structure losslessly (${parsed.atoms.length} atoms${srcTag})`
              );
              return;
            }
          }
          if (nativeRes.kind === 'cdxml' && nativeRes.payload) {
            try {
              const parsed = fromCdxml(nativeRes.payload, getCanvasCenter());
              if (parsed.atoms.length > 0) {
                addGraphCenteredSelected(parsed, t.toastPastedCdxml);
                return;
              }
            } catch {
              // Fall through
            }
          }
          if (nativeRes.kind === 'mol' && nativeRes.payload) {
            try {
              const parsed = importMolOrSdf(nativeRes.payload, getCanvasCenter());
              if (parsed.atoms.length > 0) {
                addGraphCenteredSelected(parsed, t.toastPastedMol);
                return;
              }
            } catch {
              // Fall through
            }
          }
          // Fallback: plain text (SMILES / MOL / CDXML) from system clipboard
          try {
            const text = (await navigator.clipboard.readText()).trim();
            if (text) {
              if (text.includes('<CDXML') || text.includes('<cdxml')) {
                const parsed = fromCdxml(text, getCanvasCenter());
                if (parsed.atoms.length > 0) {
                  addGraphCenteredSelected(parsed, t.toastPastedCdxml);
                  return;
                }
              }
              if (text.includes('V2000') || text.includes('V3000') || text.includes('M  END')) {
                const parsed = importMolOrSdf(text, getCanvasCenter());
                if (parsed.atoms.length > 0) {
                  addGraphCenteredSelected(parsed, t.toastPastedMol);
                  return;
                }
              }
              const firstLine = text.split(/\r?\n/)[0]?.trim() ?? '';
              const candidateSmiles = firstLine.split(/\s+/)[0] ?? '';
              if (candidateSmiles.length >= 2 && candidateSmiles.length <= 500 && !text.includes('\n')) {
                const parsed = smilesToGraph(candidateSmiles, undefined, getCanvasCenter());
                if (parsed.atoms.length > 0) {
                  addGraphCenteredSelected(parsed, t.toastPastedSmiles);
                  return;
                }
              }
            }
          } catch {
            // Ignore clipboard text errors
          }
          showToast(t.toastImageNoMetadataHint);
        })();
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        switch (e.key.toLowerCase()) {
          case 'a':
            handleSetTool('pick');
            break;
          case 'v':
            handleSetTool('select');
            break;
          case 'q':
            handleSetTool('lasso');
            break;
          case 'e':
            handleSetTool('erase');
            break;
          case 't':
            handleSetTool('text');
            break;
          case '1':
            handleSetTool('bond-single');
            break;
          case '2':
            handleSetTool('bond-double');
            break;
          case '3':
            handleSetTool('bond-triple');
            break;
          case 'w':
            handleSetTool('bond-wedge');
            break;
          case 'd':
            handleSetTool('bond-dash');
            break;
          case 'k':
            handleSetTool('chain');
            break;
        }
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      if (isNativeDesktopApp()) return;
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.isContentEditable)
      ) {
        return;
      }

      const cd = e.clipboardData;
      const plainText = cd?.getData('text/plain') ?? '';
      const trimmed = plainText.trim();
      const htmlText = cd?.getData('text/html') ?? '';
      const svgText = cd?.getData('image/svg+xml') ?? '';
      const xmlText =
        cd?.getData('chemical/x-cdxml') ||
        cd?.getData('text/xml') ||
        cd?.getData('application/xml') ||
        '';
      const molMime = cd?.getData('chemical/x-mdl-molfile') || '';
      const files = Array.from(cd?.files ?? []);
      const items = Array.from(cd?.items ?? []);
      const types = Array.from(cd?.types ?? []);
      const clip = clipboardRef.current;

      // Gather any clipboard image file (from files or items — covers Chrome/Edge/Safari & PowerPoint copy)
      let imageFile: File | null =
        files.find((f) => f.type.startsWith('image/') || f.name.toLowerCase().endsWith('.png')) ??
        null;
      if (!imageFile) {
        for (const item of items) {
          if (item.kind === 'file' && item.type.startsWith('image/')) {
            const f = item.getAsFile();
            if (f) {
              imageFile = f;
              break;
            }
          }
        }
      }

      const matchesOwnMol =
        Boolean(clip && clip.atoms.length > 0 && clip.mode === 'mol' && trimmed && trimmed === clip.molSignature.trim());
      const emptyClipboardLocalFallback =
        Boolean(
          clip &&
            clip.atoms.length > 0 &&
            !clip.wroteSystemClipboard &&
            !trimmed &&
            !xmlText.trim() &&
            !imageFile &&
            files.length === 0 &&
            types.length === 0
        );

      // Same-session fast-path for MOL copy or restricted sandbox clipboard fallback
      if (clip && (matchesOwnMol || emptyClipboardLocalFallback)) {
        e.preventDefault();
        clip.pasteCount += 1;
        const offset = { x: 30 * clip.pasteCount, y: 30 * clip.pasteCount };
        const { graph: nextGraph, pastedAtomIds, pastedBondIds } = cloneSelection(
          graph,
          clip.atoms,
          clip.bonds,
          offset
        );
        commitGraph(nextGraph);
        setSelectedAtomIds(pastedAtomIds);
        setSelectedBondIds(pastedBondIds);
        setActiveTool('select');
        showToast(t.toastPastedInternal);
        return;
      }

      // 1. Smart SVG paste (<metadata id="chemsketch-data">)
      const svgCandidate = svgText.includes('chemsketch-data')
        ? svgText
        : plainText.includes('chemsketch-data')
        ? plainText
        : htmlText.includes('chemsketch-data')
        ? htmlText
        : '';
      if (svgCandidate) {
        const parsedSvg = extractGraphFromSvgText(svgCandidate);
        if (parsedSvg) {
          e.preventDefault();
          addGraphCenteredSelected(parsedSvg, t.toastPastedSmartSvg);
          return;
        }
      }

      // 2. ChemDraw CDXML
      const cdxmlCandidate = xmlText.includes('<CDXML') || xmlText.includes('<cdxml')
        ? xmlText
        : plainText.includes('<CDXML') || plainText.includes('<cdxml')
        ? plainText
        : '';
      if (cdxmlCandidate) {
        try {
          const parsed = fromCdxml(cdxmlCandidate, getCanvasCenter());
          if (parsed.atoms.length > 0) {
            e.preventDefault();
            addGraphCenteredSelected(parsed, t.toastPastedCdxml);
            return;
          }
        } catch {
          // Ignore malformed CDXML
        }
      }

      // 3. MDL MOLfile / SDF
      const molCandidate = molMime || plainText;
      if (
        molCandidate.includes('V2000') ||
        molCandidate.includes('V3000') ||
        molCandidate.includes('M  END')
      ) {
        try {
          const parsed = importMolOrSdf(molCandidate, getCanvasCenter());
          if (parsed.atoms.length > 0) {
            e.preventDefault();
            addGraphCenteredSelected(parsed, t.toastPastedMol);
            return;
          }
        } catch {
          // Ignore malformed MOL
        }
      }

      // 4. Plain SMILES text
      if (trimmed && !imageFile) {
        const firstLine = trimmed.split(/\r?\n/)[0]?.trim() ?? '';
        const candidateSmiles = firstLine.split(/\s+/)[0] ?? '';
        if (candidateSmiles.length >= 2 && candidateSmiles.length <= 500 && !trimmed.includes('\n')) {
          try {
            const parsed = smilesToGraph(candidateSmiles, undefined, getCanvasCenter());
            if (parsed.atoms.length > 0) {
              e.preventDefault();
              addGraphCenteredSelected(parsed, t.toastPastedSmiles);
              return;
            }
          } catch {
            // Not a valid SMILES string
          }
        }
      }

      // 5. Smart PNG paste (works across tabs AND round-trip from PowerPoint via iTXt chunk or invisible LSB!)
      const isCdxBinary = types.some((tpe) => tpe.toLowerCase().includes('cdx'));
      if (imageFile) {
        e.preventDefault();
        const blobToRead = imageFile;
        extractGraphFromPngBlob(blobToRead)
          .then((extracted) => {
            if (extracted) {
              addGraphCenteredSelected(
                extracted.graph,
                t.toastPastedSmartImage(extracted.graph.atoms.length)
              );
            } else {
              showToast(isCdxBinary ? t.toastPastedCdxHint : t.toastImageNoMetadataHint);
            }
          })
          .catch(() => {
            showToast(isCdxBinary ? t.toastPastedCdxHint : t.toastImageNoMetadataHint);
          });
        return;
      }

      // 6. Fallback: HTML clipboard containing embedded data:image/png;base64,...
      const dataUrlMatch = htmlText.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/i);
      if (dataUrlMatch && dataUrlMatch[1]) {
        e.preventDefault();
        try {
          const bin = atob(dataUrlMatch[1]);
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          const pngBlob = new Blob([arr], { type: 'image/png' });
          extractGraphFromPngBlob(pngBlob)
            .then((extracted) => {
              if (extracted) {
                addGraphCenteredSelected(
                  extracted.graph,
                  t.toastPastedSmartImage(extracted.graph.atoms.length)
                );
              } else {
                showToast(t.toastImageNoMetadataHint);
              }
            })
            .catch(() => showToast(t.toastImageNoMetadataHint));
        } catch {
          showToast(t.toastImageNoMetadataHint);
        }
        return;
      }

      const hasExternalImageOrBinary =
        files.length > 0 ||
        types.some((tpe) => tpe.startsWith('image/') || tpe.toLowerCase().includes('cdx'));
      if (hasExternalImageOrBinary) {
        e.preventDefault();
        showToast(isCdxBinary ? t.toastPastedCdxHint : t.toastImageNoMetadataHint);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [
    undo,
    redo,
    graph,
    commitGraph,
    showToast,
    copyStructureAsImage,
    copyStructureAsMol,
    addGraphCenteredSelected,
    getCanvasCenter,
    handleSetTool,
    t,
  ]);

  useEffect(() => {
    const validAtoms = new Set(graph.atoms.map((a) => a.id));
    const validBonds = new Set(graph.bonds.map((b) => b.id));
    const validAnns = new Set((graph.annotations ?? []).map((n) => n.id));
    setSelectedAtomIds((prev) => {
      if (prev.size === 0) return prev;
      const filtered = new Set([...prev].filter((id) => validAtoms.has(id)));
      return filtered.size === prev.size ? prev : filtered;
    });
    setSelectedBondIds((prev) => {
      if (prev.size === 0) return prev;
      const filtered = new Set([...prev].filter((id) => validBonds.has(id)));
      return filtered.size === prev.size ? prev : filtered;
    });
    setSelectedAnnIds((prev) => {
      if (prev.size === 0) return prev;
      const filtered = new Set([...prev].filter((id) => validAnns.has(id)));
      return filtered.size === prev.size ? prev : filtered;
    });
  }, [graph]);

  const handleSelectionChange = useCallback(
    (atoms: Set<string>, bonds: Set<string>, anns?: Set<string>) => {
      setSelectedAtomIds(atoms);
      setSelectedBondIds(bonds);
      setSelectedAnnIds(anns ?? new Set());
    },
    []
  );

  const hasRotatableSelection = selectedAtomIds.size >= 2 || selectedAnnIds.size >= 1;
  const hasResizableSelection = selectedAtomIds.size >= 2 || selectedAnnIds.size >= 1;
  const hasColorableSelection =
    selectedAtomIds.size > 0 || selectedBondIds.size > 0 || selectedAnnIds.size > 0;
  const hasAnyContent = graph.atoms.length > 0 || (graph.annotations?.length ?? 0) > 0;

  const getTransformTargets = () => {
    if (hasRotatableSelection) {
      return { atomIds: selectedAtomIds, annIds: selectedAnnIds };
    }
    return {
      atomIds: new Set(graph.atoms.map((a) => a.id)),
      annIds: new Set((graph.annotations ?? []).map((n) => n.id)),
    };
  };

  const handleRotateDegrees = (deg: number) => {
    if (graph.atoms.length < 2 && (graph.annotations?.length ?? 0) === 0) return;
    const { atomIds, annIds } = getTransformTargets();
    commitGraph(rotateSelection(graph, atomIds, annIds, (deg * Math.PI) / 180));
  };

  const handleFlip = (axis: 'horizontal' | 'vertical') => {
    if (graph.atoms.length < 2 && (graph.annotations?.length ?? 0) === 0) return;
    const { atomIds, annIds } = getTransformTargets();
    commitGraph(flipSelection(graph, atomIds, annIds, axis));
  };

  const handleScaleOrZoom = (direction: 'in' | 'out') => {
    if (hasResizableSelection) {
      const factor = direction === 'in' ? 1.15 : 1 / 1.15;
      commitGraph(scaleSelection(graph, selectedAtomIds, selectedAnnIds, factor, factor));
      return;
    }
    setViewport((v) => ({
      ...v,
      zoom:
        direction === 'in'
          ? Math.min(3.5, v.zoom * 1.15)
          : Math.max(0.35, v.zoom / 1.15),
    }));
  };

  const handleApplyColor = (color: string | undefined) => {
    if (!hasColorableSelection) return;
    if (color) setActiveSwatchColor(color);
    commitGraph(applySelectionColor(graph, selectedAtomIds, selectedBondIds, color, selectedAnnIds));
    showToast(color ? t.toastColorApplied : t.toastColorReset);
    setShowColorMenu(false);
  };

  const handleClean2D = () => {
    if (graph.atoms.length === 0) return;
    try {
      const hasPartialSelection =
        selectedAtomIds.size >= 2 && selectedAtomIds.size < graph.atoms.length;
      if (hasPartialSelection) {
        const cleaned = cleanSelected2DLayout(graph, selectedAtomIds, getCanvasCenter());
        commitGraph(cleaned);
      } else {
        const cleaned = cleanAllMoleculesIndividually(graph, getCanvasCenter());
        commitGraph(cleaned);
        if (moleculeComponents.length <= 1) {
          setTimeout(() => fitToView(cleaned), 10);
        }
      }
      showToast(t.toastCleaned);
    } catch {
      showToast(t.toastCleanFailed);
    }
  };

  const handleExpandAllGroups = () => {
    const expanded = expandSuperatoms(graph);
    commitGraph(expanded);
    showToast(t.toastExpandedGroups);
  };

  const handleClear = () => {
    if (graph.atoms.length === 0 && (graph.annotations?.length ?? 0) === 0) return;
    commitGraph({ atoms: [], bonds: [], annotations: [], name: 'Untitled' });
    setSelectedAtomIds(new Set());
    setSelectedBondIds(new Set());
    setSelectedAnnIds(new Set());
    setViewport({ panX: 0, panY: 0, zoom: 1 });
  };

  const hasSuperatoms = useMemo(() => graph.atoms.some((a) => Boolean(a.superatom)), [graph.atoms]);

  return (
    <div className={`chemsketch-root ${isEmbedded ? 'is-embedded' : ''}`}>
      {/* Top Action Bar */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <div className="brand-icon">
              <FlaskConical size={16} />
            </div>
            <span className="brand-title">ChemSketch</span>
          </div>
          <input
            type="text"
            className="mol-name-input"
            value={graph.name ?? ''}
            placeholder={t.molNamePlaceholder}
            onChange={(e) => {
              const nextName = e.target.value;
              setHistoryState((prev) => ({
                ...prev,
                stack: prev.stack.map((g, i) => (i === prev.idx ? { ...g, name: nextName } : g)),
              }));
            }}
          />
        </div>

        <div className="topbar-center">
          <div className="btn-group">
            <button type="button" className="tool-chip" onClick={undo} disabled={!canUndo} title={t.undo}>
              <Undo2 size={15} />
            </button>
            <button type="button" className="tool-chip" onClick={redo} disabled={!canRedo} title={t.redo}>
              <Redo2 size={15} />
            </button>
          </div>

          <div className="btn-group" title={hasRotatableSelection ? t.rotateSelectionTitle : t.rotateAllTitle}>
            <button
              type="button"
              className={`tool-chip ${hasRotatableSelection ? 'active-soft' : ''}`}
              onClick={() => handleRotateDegrees(-30)}
              disabled={graph.atoms.length < 2 && (graph.annotations?.length ?? 0) === 0}
              title={hasRotatableSelection ? t.rotateCcwSelection : t.rotateCcwAll}
            >
              <RotateCcw size={14} />
            </button>
            <button
              type="button"
              className={`tool-chip ${hasRotatableSelection ? 'active-soft' : ''}`}
              onClick={() => handleRotateDegrees(30)}
              disabled={graph.atoms.length < 2 && (graph.annotations?.length ?? 0) === 0}
              title={hasRotatableSelection ? t.rotateCwSelection : t.rotateCwAll}
            >
              <RotateCw size={14} />
            </button>
            <button
              type="button"
              data-flip-horizontal
              className={`tool-chip ${hasRotatableSelection ? 'active-soft' : ''}`}
              onClick={() => handleFlip('horizontal')}
              disabled={graph.atoms.length < 2 && (graph.annotations?.length ?? 0) === 0}
              title={t.flipHorizontalTitle}
            >
              <FlipVertical2 size={14} />
            </button>
            <button
              type="button"
              data-flip-vertical
              className={`tool-chip ${hasRotatableSelection ? 'active-soft' : ''}`}
              onClick={() => handleFlip('vertical')}
              disabled={graph.atoms.length < 2 && (graph.annotations?.length ?? 0) === 0}
              title={t.flipVerticalTitle}
            >
              <FlipHorizontal2 size={14} />
            </button>
          </div>

          <button
            type="button"
            className={`tool-chip ${hasRotatableSelection ? 'active-soft' : ''}`}
            onClick={handleClean2D}
            disabled={graph.atoms.length === 0}
            title={
              hasRotatableSelection
                ? t.clean2DSelectionTitle
                : moleculeComponents.length > 1
                ? t.clean2DMultiTitle
                : t.clean2DSingleTitle
            }
          >
            <Sparkles size={14} />
            <span>{t.clean2D}</span>
          </button>

          <div className="btn-group">
            <button
              type="button"
              data-scale-zoom-out
              className={`tool-chip ${hasResizableSelection ? 'active-soft' : ''}`}
              onClick={() => handleScaleOrZoom('out')}
              title={hasResizableSelection ? t.scaleDownSelection : t.zoomOut}
            >
              <ZoomOut size={14} />
            </button>
            <span className="zoom-label">{Math.round(viewport.zoom * 100)}%</span>
            <button
              type="button"
              data-scale-zoom-in
              className={`tool-chip ${hasResizableSelection ? 'active-soft' : ''}`}
              onClick={() => handleScaleOrZoom('in')}
              title={hasResizableSelection ? t.scaleUpSelection : t.zoomIn}
            >
              <ZoomIn size={14} />
            </button>
            <button
              type="button"
              className="tool-chip"
              onClick={() => fitToView(graph)}
              title={t.fitToView}
            >
              <Maximize2 size={14} />
            </button>
          </div>

          <button
            type="button"
            className={`tool-chip ${useCpkColors ? 'active-soft' : ''}`}
            onClick={() => setUseCpkColors((v) => !v)}
            title={t.cpkToggleTitle}
          >
            <Palette size={14} />
            <span>{useCpkColors ? t.cpkMode : t.bwMode}</span>
          </button>

          {/* Selection Color Picker */}
          <div className="dropdown-wrap" ref={colorMenuRef}>
            <button
              type="button"
              data-color-picker-btn
              className={`tool-chip ${hasColorableSelection ? 'active-soft' : ''}`}
              onClick={() => setShowColorMenu((v) => !v)}
              disabled={!hasColorableSelection}
              title={hasColorableSelection ? t.colorTitle : t.colorTitleDisabled}
            >
              <Paintbrush size={13} />
              <span
                className="color-swatch-dot"
                style={{ backgroundColor: activeSwatchColor }}
              />
              <span>{t.colorBtn}</span>
            </button>
            {showColorMenu && hasColorableSelection && (
              <div className="dropdown-menu color-popover">
                <div className="color-popover-title">{t.colorPickerHeader}</div>
                <div className="color-swatch-grid">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      data-color-swatch={c.hex}
                      className={`color-swatch-btn ${activeSwatchColor === c.hex ? 'selected' : ''}`}
                      style={{ backgroundColor: c.hex }}
                      onClick={() => handleApplyColor(c.hex)}
                      title={lang === 'ko' ? c.nameKo : c.nameEn}
                    />
                  ))}
                </div>
                <div className="color-popover-footer">
                  <label className="color-custom-label">
                    <input
                      type="color"
                      value={activeSwatchColor}
                      onChange={(e) => handleApplyColor(e.target.value)}
                    />
                    <span>{t.colorCustomLabel}</span>
                  </label>
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => handleApplyColor(undefined)}
                  >
                    {t.colorReset}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="topbar-right">
          {/* KR / EN Language Toggle */}
          <button
            type="button"
            data-lang-toggle
            className="lang-toggle-btn"
            onClick={() => setLang((prev) => (prev === 'ko' ? 'en' : 'ko'))}
            title={t.langToggleTitle}
          >
            <span className={lang === 'ko' ? 'lang-active' : ''}>KR</span>
            <span className="lang-sep">/</span>
            <span className={lang === 'en' ? 'lang-active' : ''}>EN</span>
          </button>

          <div className="dropdown-wrap">
            <button
              type="button"
              className="tool-chip"
              onClick={() => setShowExamples((v) => !v)}
            >
              <span>{t.examples}</span>
            </button>
            {showExamples && (
              <div className="dropdown-menu" onMouseLeave={() => setShowExamples(false)}>
                {EXAMPLE_MOLECULES.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      loadSmiles(ex.smiles, ex.name);
                      setShowExamples(false);
                    }}
                  >
                    <div>
                      <strong>{ex.name}</strong>{' '}
                      {lang === 'ko' && <span className="muted">({ex.koName})</span>}
                    </div>
                    <span className="tag">{ex.category}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="dropdown-wrap">
            <button
              type="button"
              data-copy-menu-btn
              className="tool-chip"
              onClick={() => setShowCopyMenu((v) => !v)}
              disabled={!hasAnyContent}
              title={t.copyTitle}
            >
              <Copy size={14} />
              <span>{t.copy}</span>
            </button>
            {showCopyMenu && (
              <div className="dropdown-menu" onMouseLeave={() => setShowCopyMenu(false)}>
                <button
                  type="button"
                  data-copy-smart-png
                  className="dropdown-item"
                  onClick={() => {
                    copyStructureAsImage();
                    setShowCopyMenu(false);
                  }}
                >
                  <div>
                    <strong>{t.copyPngTitle}</strong>
                    <div className="muted">{t.copyPngSub}</div>
                  </div>
                  <span className="tag">Ctrl+C</span>
                </button>
                <button
                  type="button"
                  data-copy-mol
                  className="dropdown-item"
                  onClick={() => {
                    copyStructureAsMol();
                    setShowCopyMenu(false);
                  }}
                >
                  <div>
                    <strong>{t.copyMolTitle}</strong>
                    <div className="muted">{t.copyMolSub}</div>
                  </div>
                  <span className="tag">Ctrl+Shift+C</span>
                </button>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    if (properties.smiles && navigator.clipboard?.writeText) {
                      navigator.clipboard.writeText(properties.smiles).catch(() => {});
                      showToast(t.toastSmilesCopied);
                    }
                    setShowCopyMenu(false);
                  }}
                >
                  <div>
                    <strong>{t.copySmilesTitle}</strong>
                    <div className="muted">{t.copySmilesSub}</div>
                  </div>
                  <span className="tag">Text</span>
                </button>
              </div>
            )}
          </div>

          <button type="button" className="tool-chip" onClick={() => setShowImport(true)} title={t.importTitle}>
            <Upload size={14} />
            <span>{t.importBtn}</span>
          </button>

          <button
            type="button"
            className="tool-chip"
            onClick={handleShareLink}
            disabled={!properties.smiles}
            title={t.shareTitle}
          >
            <Share2 size={14} />
          </button>

          <button type="button" className="tool-chip primary-chip" onClick={() => setShowExport(true)}>
            <Download size={14} />
            <span>{t.exportBtn}</span>
          </button>

          {isEmbedded && (
            <button
              type="button"
              className="tool-chip accent-chip"
              onClick={handleSendToHost}
              disabled={graph.atoms.length === 0}
              title={t.applyToHostTitle}
            >
              <Send size={14} />
              <span>{t.applyToHost}</span>
            </button>
          )}

          <button
            type="button"
            data-feedback-btn
            className="tool-chip feedback-topbar-btn"
            onClick={() => setShowFeedback(true)}
            title={t.feedbackTitle}
          >
            <MessageSquarePlus size={14} />
            <span>{t.feedbackBtn}</span>
          </button>

          <button
            type="button"
            className="tool-chip danger-chip"
            onClick={handleClear}
            disabled={!hasAnyContent}
            title={t.clearCanvasTitle}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </header>

      {/* Main 3-Pane Workspace */}
      <div className="workspace-body">
        {/* Left Vertical Tool Palette (Flyout Mode <-> Expanded Multi-Button Mode) */}
        <LeftPaletteFlyouts
          lang={lang}
          paletteExpanded={paletteExpanded}
          onTogglePaletteExpanded={() => setPaletteExpanded((v) => !v)}
          activeTool={activeTool}
          selectedEditTool={selectedEditTool}
          selectedBondTool={selectedBondTool}
          selectedSymbolTool={selectedSymbolTool}
          selectedArrowStyle={selectedArrowStyle}
          selectedElement={selectedElement}
          selectedGroup={selectedGroup}
          selectedRing={selectedRing}
          hasSuperatoms={hasSuperatoms}
          onSelectEditTool={(editTool) => handleSetTool(editTool)}
          onSelectBondTool={(bondTool) => handleSetTool(bondTool)}
          onSelectSymbolTool={(symTool) => handleSetTool(symTool)}
          onSelectArrowStyle={(style) => {
            setSelectedArrowStyle(style);
            setActiveTool('arrow');
          }}
          onSelectPlusTool={() => handleSetTool('plus')}
          onSelectElement={(el) => {
            setSelectedElement(el);
            setActiveTool('atom');
          }}
          onSelectGroup={(grpId) => {
            setSelectedGroup(grpId);
            setActiveTool('group');
          }}
          onSelectRing={(ringId) => {
            setSelectedRing(ringId);
            setActiveTool('ring');
          }}
          onSelectScaffold={(ringId) => {
            setSelectedRing(ringId);
            setActiveTool('ring');
          }}
          onExpandAllGroups={handleExpandAllGroups}
        />

        {/* Center Interactive Drawing Canvas (supports Smart PNG/SVG/MOL/SDF/JSON drag-and-drop) */}
        <main
          className={`canvas-area ${isDragOverCanvas ? 'is-drag-over' : ''}`}
          ref={canvasAreaRef}
          onDragOver={(e) => {
            if (e.dataTransfer?.types?.includes('Files')) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
              if (!isDragOverCanvas) setIsDragOverCanvas(true);
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsDragOverCanvas(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOverCanvas(false);
            const dropped = e.dataTransfer?.files?.[0];
            if (dropped) {
              void handleDroppedFile(dropped);
            }
          }}
        >
          <SketchCanvas
            lang={lang}
            graph={graph}
            activeTool={activeTool}
            selectedElement={selectedElement}
            selectedGroup={selectedGroup}
            selectedRing={selectedRing}
            selectedArrowStyle={selectedArrowStyle}
            useCpkColors={useCpkColors}
            showStereoLabels={true}
            showChiralAsterisks={true}
            stereoLabels={visibleStereoLabels}
            valenceWarnings={properties.valenceWarnings}
            viewport={viewport}
            selectedAtomIds={selectedAtomIds}
            selectedBondIds={selectedBondIds}
            selectedAnnIds={selectedAnnIds}
            onSelectionChange={handleSelectionChange}
            onViewportChange={setViewport}
            onToolChange={handleSetTool}
            onCommitGraph={commitGraph}
            onRevertLastCommit={revertLastCommit}
          />
          {isDragOverCanvas && (
            <div className="canvas-drop-overlay" data-drop-overlay>
              <div className="canvas-drop-card">
                <Upload size={26} />
                <strong>{t.dropOverlayTitle}</strong>
                <span>{t.dropOverlaySub}</span>
              </div>
            </div>
          )}
          <div className="status-bar">
            <span>{t.toolHints[activeTool]}</span>
            <span className="status-right">{t.statusShortcutRight}</span>
          </div>
          {toast && <div className="toast-pill">{toast}</div>}
        </main>

        {/* Right Inspector: Per-Molecule Properties */}
        <PropertiesPanel
          lang={lang}
          components={moleculeComponents}
          getMolStereoPrefs={getMolStereoPrefs}
          onToggleMolStereoPref={toggleMolStereoPref}
          onSelectComponent={(atomIds, bondIds) => {
            setSelectedAtomIds(new Set(atomIds));
            setSelectedBondIds(new Set(bondIds));
            setSelectedAnnIds(new Set());
            handleSetTool('select');
          }}
        />
      </div>

      {showImport && (
        <ImportModal
          lang={lang}
          hasExistingWork={hasAnyContent}
          useCpkColors={useCpkColors}
          onClose={() => setShowImport(false)}
          onImportSmiles={loadSmiles}
          onImportMolfile={loadMolfile}
          onImportJson={loadJson}
          onAddGraph={(g) => addGraphCenteredSelected(g)}
        />
      )}

      {showExport && (
        <ExportModal
          lang={lang}
          graph={graph}
          payload={exportPayload}
          useCpkColors={useCpkColors}
          stereoLabels={visibleStereoLabels}
          showStereoLabels={true}
          showChiralAsterisks={true}
          isEmbedded={isEmbedded}
          onSendToHost={handleSendToHost}
          onClose={() => setShowExport(false)}
        />
      )}

      {showFeedback && (
        <FeedbackModal
          lang={lang}
          smiles={properties.smiles}
          atomCount={graph.atoms.length}
          bondCount={graph.bonds.length}
          onClose={() => setShowFeedback(false)}
        />
      )}
    </div>
  );
};
