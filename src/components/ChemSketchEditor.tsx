import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Copy,
  Download,
  Eraser,
  FlaskConical,
  FlipHorizontal2,
  FlipVertical2,
  Maximize2,
  Minus,
  MousePointer2,
  Palette,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { detectEmbedConfig, setupEmbedBridge } from '../bridge/embedBridge';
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
import { RING_TEMPLATES } from '../core/geometry';
import { cloneSelection, flipAtoms, rotateAtoms } from '../core/graphOps';
import { fromCdxml, toMolfile, toSdf } from '../core/molfile';
import { exportToPngBlob } from '../core/svgExport';
import { Atom, Bond, CoreRingTemplateId, ExportPayload, MoleculeGraph, RingTemplateId, ToolType } from '../core/types';
import { ExportModal, ImportModal } from './ImportExportModals';
import { LeftPaletteFlyouts } from './LeftPaletteFlyouts';
import { PropertiesPanel } from './PropertiesPanel';
import { SketchCanvas, ViewportState } from './SketchCanvas';
import {
  BondDashIcon,
  BondDoubleIcon,
  BondSingleIcon,
  BondTripleIcon,
  BondWedgeIcon,
  ChainIcon,
  LassoIcon,
  RingIcon,
} from './ToolIcons';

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

const CORE_RING_LIST: CoreRingTemplateId[] = [
  'cyclopropane',
  'cyclobutane',
  'cyclopentane',
  'cyclohexane',
  'benzene',
  'pyridine',
  'cycloheptane',
  'cyclooctane',
  'naphthalene',
];

const TOOL_HINTS: Record<ToolType, string> = {
  select: '사각 선택/이동/회전: 선택 영역 내부 아무 곳이나 드래그해 이동, 상단 파란 핸들로 회전, Ctrl+C/V 복사·붙여넣기',
  lasso: '자유형 선택(Lasso): 자유롭게 그려 영역 선택, 선택된 영역 내부 드래그로 이동·회전 (Shift: 추가 선택)',
  erase: '지우개: 클릭 또는 드래그하며 지나가는 원소·결합·작용기 연속 삭제 (우클릭: 단일결합 복귀)',
  'bond-single': '단일 결합: 클릭 시 120° 연장(삼중결합 끝은 180° 직선), 우클릭 시 지우개 전환',
  'bond-double': '이중 결합: 인접 결합과 끊김 없이 이어지는 이중 결합 생성/토글',
  'bond-triple': '삼중 결합: 단일결합 끝에서 180° 직선 연장, 말단 결합 클릭 시 직선 삼중결합 변환',
  'bond-wedge': '쐐기(Wedge) 입체 결합: 앞쪽 입체 결합 지정 (재클릭 시 방향 반전, R/S 자동 계산)',
  'bond-dash': '점선(Dash) 입체 결합: 뒤쪽 입체 결합 지정 (재클릭 시 방향 반전, R/S 자동 계산)',
  chain: '탄소 사슬 도구: 드래그하여 원하는 길이의 지그재그 알킬 사슬을 한 번에 그립니다',
  atom: '원자 배치: 클릭/호버+키보드로 치환 (숨겨진 탄소에 C를 한 번 더 입력하면 C/CH₃ 표기 토글)',
  group: '작용기 배치: 원자를 클릭해 작용기 치환 (결합수에 따라 NH₂→NH, OH→O 등 자동 조정)',
  ring: '고리/스캐폴드: 클릭 후 드래그하여 각도 조절(Shift: 자유각) · 결합선 위 드래그 시 축합 방향 전환',
  'charge-plus': '양전하(+): 원자를 클릭해 형식 전하 +1 증가 (암묵적 수소 자동 재계산)',
  'charge-minus': '음전하(−): 원자를 클릭해 형식 전하 −1 감소 (암묵적 수소 자동 재계산)',
  arrow: '반응 화살표(→): 클릭 또는 드래그로 화살표 배치, 화살표 더블클릭으로 위/아래 반응 조건 입력',
  plus: '반응 플러스(+): 클릭하여 반응물·생성물 사이에 + 기호 배치',
  text: '텍스트/화학식: 분자 원자를 클릭해 OMe·NH₂·COOH 등 화학식 입력 (빈 공간 클릭 시 텍스트 주석)',
};

export const ChemSketchEditor: React.FC<ChemSketchEditorProps> = ({
  initialSmiles,
  initialMolfile,
  embedMode,
  onChange,
  onExport,
}) => {
  const embedCfg = useMemo(() => detectEmbedConfig(), []);
  const isEmbedded = embedMode ?? embedCfg.isEmbedded;

  const [history, setHistory] = useState<MoleculeGraph[]>([EMPTY_GRAPH]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const graph = history[historyIdx];

  const [activeTool, setActiveTool] = useState<ToolType>('bond-single');
  const [selectedElement, setSelectedElement] = useState<string>('O');
  const [selectedGroup, setSelectedGroup] = useState<string>('COOH');
  const [selectedRing, setSelectedRing] = useState<RingTemplateId>('benzene');
  const [useCpkColors, setUseCpkColors] = useState(true);
  const [showStereoLabels, setShowStereoLabels] = useState(true);
  const [showChiralAsterisks, setShowChiralAsterisks] = useState(false);
  const [viewport, setViewport] = useState<ViewportState>({ panX: 0, panY: 0, zoom: 1 });
  const [selectedAtomIds, setSelectedAtomIds] = useState<Set<string>>(new Set());
  const [selectedBondIds, setSelectedBondIds] = useState<Set<string>>(new Set());

  const [showImport, setShowImport] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showExamples, setShowExamples] = useState(false);
  const [showCopyMenu, setShowCopyMenu] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const canvasAreaRef = useRef<HTMLDivElement | null>(null);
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

  const getCanvasCenter = useCallback(() => {
    const rect = canvasAreaRef.current?.getBoundingClientRect();
    if (!rect) return { x: 420, y: 280 };
    return {
      x: (rect.width / 2 - viewport.panX) / viewport.zoom,
      y: (rect.height / 2 - viewport.panY) / viewport.zoom,
    };
  }, [viewport]);

  const commitGraph = useCallback(
    (next: MoleculeGraph) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        const updated = [...sliced, next];
        if (updated.length > MAX_HISTORY) {
          updated.shift();
        }
        setHistoryIdx(updated.length - 1);
        return updated;
      });
    },
    [historyIdx]
  );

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
      if (incoming.atoms.length === 0) return;
      const cx = incoming.atoms.reduce((s, a) => s + a.x, 0) / incoming.atoms.length;
      const cy = incoming.atoms.reduce((s, a) => s + a.y, 0) / incoming.atoms.length;
      const center = getCanvasCenter();
      const offset = { x: center.x - cx, y: center.y - cy };

      const { graph: nextGraph, pastedAtomIds, pastedBondIds } = cloneSelection(
        graph,
        incoming.atoms,
        incoming.bonds,
        offset
      );
      commitGraph(nextGraph);
      setSelectedAtomIds(pastedAtomIds);
      setSelectedBondIds(pastedBondIds);
      setActiveTool('select');
      showToast(toastMsg ?? `구조를 추가했습니다 (${incoming.name || 'Molecule'})`);
    },
    [graph, getCanvasCenter, commitGraph, showToast]
  );

  const loadSmiles = useCallback(
    (smi: string, name?: string) => {
      const loaded = smilesToGraph(smi, name, { x: 420, y: 280 });
      commitGraph(loaded);
      setTimeout(() => fitToView(loaded), 10);
      showToast(`불러오기 완료 (${loaded.name ?? 'Molecule'})`);
    },
    [commitGraph, fitToView, showToast]
  );

  const loadMolfile = useCallback(
    (molText: string) => {
      const loaded = importMolOrSdf(molText, { x: 420, y: 280 });
      commitGraph(loaded);
      setTimeout(() => fitToView(loaded), 10);
      showToast('MOL/SDF 구조 불러오기 완료');
    },
    [commitGraph, fitToView, showToast]
  );

  const loadJson = useCallback(
    (jsonText: string) => {
      const parsed = JSON.parse(jsonText) as MoleculeGraph;
      if (!Array.isArray(parsed.atoms) || !Array.isArray(parsed.bonds)) {
        throw new Error('유효한 ChemSketch JSON 형식이 아닙니다.');
      }
      commitGraph(parsed);
      setTimeout(() => fitToView(parsed), 10);
      showToast('ChemSketch JSON 불러오기 완료');
    },
    [commitGraph, fitToView, showToast]
  );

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
        setHistory([g]);
        setHistoryIdx(0);
        setTimeout(() => fitToView(g), 30);
        return;
      }
      if (startSmiles) {
        const g = smilesToGraph(startSmiles, urlName, { x: 420, y: 280 });
        setHistory([g]);
        setHistoryIdx(0);
        setTimeout(() => fitToView(g), 30);
        return;
      }
      // Restore standalone auto-saved draft from localStorage
      if (!isEmbedded && typeof window !== 'undefined') {
        const saved = window.localStorage.getItem(AUTOSAVE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as MoleculeGraph;
          if (Array.isArray(parsed.atoms) && Array.isArray(parsed.bonds)) {
            if (parsed.atoms.length > 0 || (parsed.annotations?.length ?? 0) > 0) {
              setHistory([parsed]);
              setHistoryIdx(0);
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
    showToast('DockStudio / 호스트 앱으로 구조를 전송했습니다.');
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
      showToast('공유 링크를 클립보드에 복사했습니다!');
    } catch {
      showToast('링크 복사에 실패했습니다.');
    }
  };

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  const undo = useCallback(() => {
    setHistoryIdx((idx) => Math.max(0, idx - 1));
  }, []);

  const redo = useCallback(() => {
    setHistoryIdx((idx) => Math.min(history.length - 1, idx + 1));
  }, [history.length]);

  const getCopySubGraph = useCallback((): { atoms: Atom[]; bonds: Bond[]; subGraph: MoleculeGraph } | null => {
    if (graph.atoms.length === 0) return null;
    const targetAtomSet =
      selectedAtomIds.size > 0 ? selectedAtomIds : new Set(graph.atoms.map((a) => a.id));
    const copiedAtoms = graph.atoms.filter((a) => targetAtomSet.has(a.id));
    if (copiedAtoms.length === 0) return null;
    const copiedBonds = graph.bonds.filter(
      (b) => targetAtomSet.has(b.from) && targetAtomSet.has(b.to)
    );
    return {
      atoms: copiedAtoms,
      bonds: copiedBonds,
      subGraph: { atoms: copiedAtoms, bonds: copiedBonds, name: graph.name },
    };
  }, [graph, selectedAtomIds]);

  const copyStructureAsImage = useCallback(() => {
    const target = getCopySubGraph();
    if (!target) return;
    const molfile = toMolfile(target.subGraph);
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

    if (typeof navigator !== 'undefined' && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      // Write ONLY image/png (NO text/plain) so PowerPoint, Word, Slides, Notion ALWAYS paste an image!
      const pngPromise = exportToPngBlob(target.subGraph, {
        useCpkColors,
        transparent: true,
        scale: 3,
        stereoLabels: properties.stereo,
        showStereoLabels,
        showChiralAsterisks,
      }).then((blob) => {
        clipEntry.pngByteSize = blob.size;
        return blob;
      });
      navigator.clipboard
        .write([new ClipboardItem({ 'image/png': pngPromise })])
        .then(() => {
          clipEntry.wroteSystemClipboard = true;
          showToast('PPT / 문서용 이미지로 복사했습니다 (PowerPoint에서 Ctrl+V)');
        })
        .catch(() => {
          showToast('이미지 복사에 실패했습니다. 브라우저 클립보드 권한을 확인해주세요.');
        });
    } else {
      showToast('이 브라우저에서는 PNG 이미지 클립보드 복사를 지원하지 않습니다.');
    }
  }, [getCopySubGraph, useCpkColors, showStereoLabels, showChiralAsterisks, properties.stereo, showToast]);

  const copyStructureAsMol = useCallback(() => {
    const target = getCopySubGraph();
    if (!target) return;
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
    showToast(`${target.atoms.length}개 원자 복사됨 (ChemDraw · 내부 붙여넣기 / PPT 이미지는 Ctrl+Shift+C)`);
  }, [getCopySubGraph, showToast]);

  // Global shortcuts: Undo/Redo, Copy/Paste (Ctrl+C / Ctrl+Shift+C / Ctrl+V), and Tool hotkeys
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
        if (graph.atoms.length === 0) return;
        e.preventDefault();
        if (e.shiftKey) {
          copyStructureAsImage();
        } else {
          copyStructureAsMol();
        }
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        switch (e.key.toLowerCase()) {
          case 'v':
            setActiveTool('select');
            break;
          case 'q':
            setActiveTool('lasso');
            break;
          case 'e':
            setActiveTool('erase');
            break;
          case '1':
            setActiveTool('bond-single');
            break;
          case '2':
            setActiveTool('bond-double');
            break;
          case '3':
            setActiveTool('bond-triple');
            break;
          case 'w':
            setActiveTool('bond-wedge');
            break;
          case 'd':
            setActiveTool('bond-dash');
            break;
          case 'k':
            setActiveTool('chain');
            break;
        }
      }
    };

    // Native paste listener: strictly matches our own signature for internal paste,
    // and parses external CDXML / MDL MOL / SMILES from ChemDraw, PubChem, etc.
    const onPaste = (e: ClipboardEvent) => {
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
      const xmlText =
        cd?.getData('chemical/x-cdxml') ||
        cd?.getData('text/xml') ||
        cd?.getData('application/xml') ||
        '';
      const molMime = cd?.getData('chemical/x-mdl-molfile') || '';
      const files = Array.from(cd?.files ?? []);
      const types = Array.from(cd?.types ?? []);
      const clip = clipboardRef.current;

      // 1. Exact match to our own internal MOL copy or PNG image copy
      const matchesOwnMol =
        Boolean(clip && clip.atoms.length > 0 && clip.mode === 'mol' && trimmed && trimmed === clip.molSignature.trim());
      const matchesOwnImage =
        Boolean(
          clip &&
            clip.atoms.length > 0 &&
            clip.mode === 'image' &&
            !trimmed &&
            !xmlText.trim() &&
            files.length === 1 &&
            clip.pngByteSize !== undefined &&
            files[0].size === clip.pngByteSize
        );
      const emptyClipboardLocalFallback =
        Boolean(
          clip &&
            clip.atoms.length > 0 &&
            !clip.wroteSystemClipboard &&
            !trimmed &&
            !xmlText.trim() &&
            files.length === 0 &&
            types.length === 0
        );

      if (clip && (matchesOwnMol || matchesOwnImage || emptyClipboardLocalFallback)) {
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
        showToast('구조를 붙여넣었습니다.');
        return;
      }

      // 2. External ChemDraw CDXML (<CDXML ...>)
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
            addGraphCenteredSelected(parsed, 'ChemDraw(CDXML) 구조를 붙여넣었습니다.');
            return;
          }
        } catch {
          // Ignore malformed CDXML
        }
      }

      // 3. External MDL MOLfile / SDF (ChemDraw Copy As MOL Text, MarvinSketch, Ketcher, etc.)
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
            addGraphCenteredSelected(parsed, '외부 구조(MOL)를 붙여넣었습니다.');
            return;
          }
        } catch {
          // Ignore malformed MOL
        }
      }

      // 4. External SMILES string (ChemDraw Copy As SMILES, PubChem, RDKit, etc.)
      if (trimmed) {
        const firstLine = trimmed.split(/\r?\n/)[0]?.trim() ?? '';
        const candidateSmiles = firstLine.split(/\s+/)[0] ?? '';
        if (candidateSmiles.length >= 2 && candidateSmiles.length <= 500 && !trimmed.includes('\n')) {
          try {
            const parsed = smilesToGraph(candidateSmiles, undefined, getCanvasCenter());
            if (parsed.atoms.length > 0) {
              e.preventDefault();
              addGraphCenteredSelected(parsed, '외부 구조(SMILES)를 붙여넣었습니다.');
              return;
            }
          } catch {
            // Not a valid SMILES string
          }
        }
      }

      // 5. External binary/image-only clipboard (e.g. ChemDraw default Ctrl+C binary CDX + PNG)
      const hasExternalImageOrBinary =
        files.length > 0 ||
        types.some((t) => t.startsWith('image/') || t.toLowerCase().includes('cdx'));
      if (hasExternalImageOrBinary) {
        e.preventDefault();
        showToast(
          'ChemDraw 기본 복사(CDX)는 브라우저에서 읽을 수 없습니다. ChemDraw에서 [Copy As → SMILES / MOL Text] 후 붙여넣어 주세요.'
        );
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
  ]);

  useEffect(() => {
    const validAtoms = new Set(graph.atoms.map((a) => a.id));
    const validBonds = new Set(graph.bonds.map((b) => b.id));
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
  }, [graph]);

  const handleSelectionChange = useCallback((atoms: Set<string>, bonds: Set<string>) => {
    setSelectedAtomIds(atoms);
    setSelectedBondIds(bonds);
  }, []);

  const getTransformTargetIds = () =>
    selectedAtomIds.size >= 2 ? selectedAtomIds : new Set(graph.atoms.map((a) => a.id));

  const handleRotateDegrees = (deg: number) => {
    if (graph.atoms.length < 2) return;
    commitGraph(rotateAtoms(graph, getTransformTargetIds(), (deg * Math.PI) / 180));
  };

  const handleFlip = (axis: 'horizontal' | 'vertical') => {
    if (graph.atoms.length < 2) return;
    commitGraph(flipAtoms(graph, getTransformTargetIds(), axis));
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
      showToast('구조를 정리했습니다.');
    } catch {
      showToast('구조 정리에 실패했습니다. 구조를 확인해주세요.');
    }
  };

  const handleExpandAllGroups = () => {
    const expanded = expandSuperatoms(graph);
    commitGraph(expanded);
    showToast('모든 작용기 약어를 개별 원자로 펼쳤습니다.');
  };

  const handleClear = () => {
    if (graph.atoms.length === 0 && (graph.annotations?.length ?? 0) === 0) return;
    commitGraph({ atoms: [], bonds: [], annotations: [], name: 'Untitled' });
    setSelectedAtomIds(new Set());
    setSelectedBondIds(new Set());
    setViewport({ panX: 0, panY: 0, zoom: 1 });
  };

  const hasSuperatoms = useMemo(() => graph.atoms.some((a) => Boolean(a.superatom)), [graph.atoms]);
  const hasRotatableSelection = selectedAtomIds.size >= 2;
  const hasAnyContent = graph.atoms.length > 0 || (graph.annotations?.length ?? 0) > 0;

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
            placeholder="분자 이름..."
            onChange={(e) => {
              const nextName = e.target.value;
              setHistory((prev) =>
                prev.map((g, i) => (i === historyIdx ? { ...g, name: nextName } : g))
              );
            }}
          />
        </div>

        <div className="topbar-center">
          <div className="btn-group">
            <button type="button" className="tool-chip" onClick={undo} disabled={!canUndo} title="실행 취소 (Ctrl+Z)">
              <Undo2 size={15} />
            </button>
            <button type="button" className="tool-chip" onClick={redo} disabled={!canRedo} title="다시 실행 (Ctrl+Y)">
              <Redo2 size={15} />
            </button>
          </div>

          <div className="btn-group" title={hasRotatableSelection ? '선택 영역 회전/반전' : '전체 구조 회전/반전'}>
            <button
              type="button"
              className={`tool-chip ${hasRotatableSelection ? 'active-soft' : ''}`}
              onClick={() => handleRotateDegrees(-30)}
              disabled={graph.atoms.length < 2}
              title={hasRotatableSelection ? '선택 영역 반시계 30° 회전' : '전체 반시계 30° 회전'}
            >
              <RotateCcw size={14} />
            </button>
            <button
              type="button"
              className={`tool-chip ${hasRotatableSelection ? 'active-soft' : ''}`}
              onClick={() => handleRotateDegrees(30)}
              disabled={graph.atoms.length < 2}
              title={hasRotatableSelection ? '선택 영역 시계 30° 회전' : '전체 시계 30° 회전'}
            >
              <RotateCw size={14} />
            </button>
            <button
              type="button"
              className={`tool-chip ${hasRotatableSelection ? 'active-soft' : ''}`}
              onClick={() => handleFlip('horizontal')}
              disabled={graph.atoms.length < 2}
              title="좌우 반전 (Wedge↔Dash 입체 자동 보정)"
            >
              <FlipHorizontal2 size={14} />
            </button>
            <button
              type="button"
              className={`tool-chip ${hasRotatableSelection ? 'active-soft' : ''}`}
              onClick={() => handleFlip('vertical')}
              disabled={graph.atoms.length < 2}
              title="상하 반전 (Wedge↔Dash 입체 자동 보정)"
            >
              <FlipVertical2 size={14} />
            </button>
          </div>

          <button
            type="button"
            className={`tool-chip ${hasRotatableSelection ? 'active-soft' : ''}`}
            onClick={handleClean2D}
            disabled={graph.atoms.length === 0}
            title={
              hasRotatableSelection
                ? '선택 영역의 2D 구조 정리'
                : moleculeComponents.length > 1
                ? '각 분자를 개별적으로 제자리에서 2D 구조 정리'
                : '2D 구조 정리'
            }
          >
            <Sparkles size={14} />
            <span>구조 정리</span>
          </button>

          <div className="btn-group">
            <button
              type="button"
              className="tool-chip"
              onClick={() => setViewport((v) => ({ ...v, zoom: Math.max(0.35, v.zoom / 1.15) }))}
              title="축소"
            >
              <ZoomOut size={14} />
            </button>
            <span className="zoom-label">{Math.round(viewport.zoom * 100)}%</span>
            <button
              type="button"
              className="tool-chip"
              onClick={() => setViewport((v) => ({ ...v, zoom: Math.min(3.5, v.zoom * 1.15) }))}
              title="확대"
            >
              <ZoomIn size={14} />
            </button>
            <button
              type="button"
              className="tool-chip"
              onClick={() => fitToView(graph)}
              title="화면에 맞추기"
            >
              <Maximize2 size={14} />
            </button>
          </div>

          <button
            type="button"
            className={`tool-chip ${useCpkColors ? 'active-soft' : ''}`}
            onClick={() => setUseCpkColors((v) => !v)}
            title="CPK 원소 색상 / 흑백 논문 모드 전환"
          >
            <Palette size={14} />
            <span>{useCpkColors ? 'CPK' : '흑백'}</span>
          </button>

          <div className="btn-group">
            <button
              type="button"
              className={`tool-chip ${showStereoLabels ? 'active-soft' : ''}`}
              onClick={() => setShowStereoLabels((v) => !v)}
              title="IUPAC CIP 입체 표기 (R)/(S) 및 (E)/(Z) 표시 토글"
            >
              <span style={{ fontStyle: 'italic', fontWeight: 700 }}>R/S</span>
            </button>
            <button
              type="button"
              className={`tool-chip ${showChiralAsterisks ? 'active-soft' : ''}`}
              onClick={() => setShowChiralAsterisks((v) => !v)}
              title="Chiral Center 별표(*) 표시 토글"
              aria-pressed={showChiralAsterisks}
            >
              <span style={{ fontWeight: 800, fontSize: 15, lineHeight: 1, color: showChiralAsterisks ? '#e11d48' : undefined }}>*</span>
            </button>
          </div>
        </div>

        <div className="topbar-right">
          <div className="dropdown-wrap">
            <button
              type="button"
              className="tool-chip"
              onClick={() => setShowExamples((v) => !v)}
            >
              <span>예시 ▾</span>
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
                      <strong>{ex.name}</strong> <span className="muted">({ex.koName})</span>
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
              className="tool-chip"
              onClick={() => setShowCopyMenu((v) => !v)}
              disabled={graph.atoms.length === 0}
              title="PowerPoint 이미지 또는 ChemDraw MOL 형식으로 복사"
            >
              <Copy size={14} />
              <span>복사 ▾</span>
            </button>
            {showCopyMenu && (
              <div className="dropdown-menu" onMouseLeave={() => setShowCopyMenu(false)}>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    copyStructureAsImage();
                    setShowCopyMenu(false);
                  }}
                >
                  <div>
                    <strong>PPT / 문서 이미지 복사</strong>
                    <div className="muted">투명 배경 고해상도 PNG (PowerPoint Ctrl+V)</div>
                  </div>
                  <span className="tag">Ctrl+Shift+C</span>
                </button>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    copyStructureAsMol();
                    setShowCopyMenu(false);
                  }}
                >
                  <div>
                    <strong>ChemDraw 구조 복사</strong>
                    <div className="muted">MDL V2000 MOL (ChemDraw · 내부 붙여넣기)</div>
                  </div>
                  <span className="tag">Ctrl+C</span>
                </button>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    if (properties.smiles && navigator.clipboard?.writeText) {
                      navigator.clipboard.writeText(properties.smiles).catch(() => {});
                      showToast('Isomeric SMILES를 복사했습니다.');
                    }
                    setShowCopyMenu(false);
                  }}
                >
                  <div>
                    <strong>SMILES 복사</strong>
                    <div className="muted">입체화학 포함 Isomeric SMILES</div>
                  </div>
                  <span className="tag">Text</span>
                </button>
              </div>
            )}
          </div>

          <button type="button" className="tool-chip" onClick={() => setShowImport(true)} title="이름/CAS 검색, SMILES, MOL/SDF 불러오기">
            <Upload size={14} />
            <span>불러오기</span>
          </button>

          <button
            type="button"
            className="tool-chip"
            onClick={handleShareLink}
            disabled={!properties.smiles}
            title="현재 구조 공유 링크 복사"
          >
            <Share2 size={14} />
          </button>

          <button type="button" className="tool-chip primary-chip" onClick={() => setShowExport(true)}>
            <Download size={14} />
            <span>내보내기</span>
          </button>

          {isEmbedded && (
            <button
              type="button"
              className="tool-chip accent-chip"
              onClick={handleSendToHost}
              disabled={graph.atoms.length === 0}
              title="현재 구조를 DockStudio로 전달"
            >
              <Send size={14} />
              <span>DockStudio 적용</span>
            </button>
          )}

          <button
            type="button"
            className="tool-chip danger-chip"
            onClick={handleClear}
            disabled={!hasAnyContent}
            title="캔버스 비우기"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </header>

      {/* Main 3-Pane Workspace */}
      <div className="workspace-body">
        {/* Left Vertical Tool Palette */}
        <aside className="left-toolbar">
          <div className="tool-section">
            <div className="tool-section-label">편집</div>
            <div className="tool-grid-2">
              <button
                type="button"
                className={`pal-btn ${activeTool === 'select' ? 'active' : ''}`}
                onClick={() => setActiveTool('select')}
                title="사각 선택 / 이동 / 회전 (V)"
              >
                <MousePointer2 size={16} />
              </button>
              <button
                type="button"
                className={`pal-btn ${activeTool === 'lasso' ? 'active' : ''}`}
                onClick={() => setActiveTool('lasso')}
                title="자유형 선택 / Lasso (Q)"
              >
                <LassoIcon />
              </button>
              <button
                type="button"
                className={`pal-btn ${activeTool === 'erase' ? 'active' : ''}`}
                onClick={() => setActiveTool('erase')}
                title="지우개 — 클릭 또는 드래그 삭제 (E / 우클릭 토글)"
              >
                <Eraser size={16} />
              </button>
            </div>
          </div>

          <div className="tool-section">
            <div className="tool-section-label">결합</div>
            <div className="tool-grid-2">
              <button
                type="button"
                className={`pal-btn ${activeTool === 'bond-single' ? 'active' : ''}`}
                onClick={() => setActiveTool('bond-single')}
                title="단일 결합 (1)"
              >
                <BondSingleIcon />
              </button>
              <button
                type="button"
                className={`pal-btn ${activeTool === 'bond-double' ? 'active' : ''}`}
                onClick={() => setActiveTool('bond-double')}
                title="이중 결합 (2)"
              >
                <BondDoubleIcon />
              </button>
              <button
                type="button"
                className={`pal-btn ${activeTool === 'bond-triple' ? 'active' : ''}`}
                onClick={() => setActiveTool('bond-triple')}
                title="삼중 결합 (3)"
              >
                <BondTripleIcon />
              </button>
              <button
                type="button"
                className={`pal-btn ${activeTool === 'chain' ? 'active' : ''}`}
                onClick={() => setActiveTool('chain')}
                title="탄소 사슬 (K)"
              >
                <ChainIcon />
              </button>
              <button
                type="button"
                className={`pal-btn ${activeTool === 'bond-wedge' ? 'active' : ''}`}
                onClick={() => setActiveTool('bond-wedge')}
                title="Wedge 입체 결합 (W)"
              >
                <BondWedgeIcon />
              </button>
              <button
                type="button"
                className={`pal-btn ${activeTool === 'bond-dash' ? 'active' : ''}`}
                onClick={() => setActiveTool('bond-dash')}
                title="Dash 입체 결합 (D)"
              >
                <BondDashIcon />
              </button>
            </div>
          </div>

          <div className="tool-section">
            <div className="tool-section-label">전하</div>
            <div className="tool-grid-2">
              <button
                type="button"
                className={`pal-btn ${activeTool === 'charge-plus' ? 'active' : ''}`}
                onClick={() => setActiveTool('charge-plus')}
                title="양전하 (+)"
              >
                <Plus size={15} />
              </button>
              <button
                type="button"
                className={`pal-btn ${activeTool === 'charge-minus' ? 'active' : ''}`}
                onClick={() => setActiveTool('charge-minus')}
                title="음전하 (−)"
              >
                <Minus size={15} />
              </button>
            </div>
          </div>

          <LeftPaletteFlyouts
            activeTool={activeTool}
            selectedElement={selectedElement}
            selectedGroup={selectedGroup}
            selectedRing={selectedRing}
            hasSuperatoms={hasSuperatoms}
            onSelectElement={(el) => {
              setSelectedElement(el);
              setActiveTool('atom');
            }}
            onSelectGroup={(grpId) => {
              setSelectedGroup(grpId);
              setActiveTool('group');
            }}
            onSelectScaffold={(ringId) => {
              setSelectedRing(ringId);
              setActiveTool('ring');
            }}
            onExpandAllGroups={handleExpandAllGroups}
          />

          <div className="tool-section">
            <div className="tool-section-label">고리</div>
            <div className="tool-grid-2">
              {CORE_RING_LIST.map((rid) => {
                const info = RING_TEMPLATES[rid];
                const active = activeTool === 'ring' && selectedRing === rid;
                return (
                  <button
                    key={rid}
                    type="button"
                    className={`pal-btn ${active ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedRing(rid);
                      setActiveTool('ring');
                    }}
                    title={`${info.label} — 결합선 위 클릭 시 축합 고리`}
                  >
                    <RingIcon id={rid} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="tool-section">
            <div className="tool-section-label">반응</div>
            <div className="tool-grid-2">
              <button
                type="button"
                className={`pal-btn ${activeTool === 'arrow' ? 'active' : ''}`}
                onClick={() => setActiveTool('arrow')}
                title="반응 화살표 (→) — 더블클릭으로 조건 입력"
              >
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className={`pal-btn ${activeTool === 'plus' ? 'active' : ''}`}
                onClick={() => setActiveTool('plus')}
                title="반응 플러스 (+)"
              >
                <span style={{ fontWeight: 700, fontSize: 16 }}>+</span>
              </button>
              <button
                type="button"
                className={`pal-btn ${activeTool === 'text' ? 'active' : ''}`}
                onClick={() => setActiveTool('text')}
                title="텍스트 주석 (Text Note)"
              >
                <Type size={15} />
              </button>
            </div>
          </div>
        </aside>

        {/* Center Interactive Drawing Canvas */}
        <main className="canvas-area" ref={canvasAreaRef}>
          <SketchCanvas
            graph={graph}
            activeTool={activeTool}
            selectedElement={selectedElement}
            selectedGroup={selectedGroup}
            selectedRing={selectedRing}
            useCpkColors={useCpkColors}
            showStereoLabels={showStereoLabels}
            showChiralAsterisks={showChiralAsterisks}
            stereoLabels={properties.stereo}
            valenceWarnings={properties.valenceWarnings}
            viewport={viewport}
            selectedAtomIds={selectedAtomIds}
            selectedBondIds={selectedBondIds}
            onSelectionChange={handleSelectionChange}
            onViewportChange={setViewport}
            onToolChange={setActiveTool}
            onCommitGraph={commitGraph}
          />
          <div className="status-bar">
            <span>{TOOL_HINTS[activeTool]}</span>
            <span className="status-right">우클릭: 지우개↔단일결합 · Ctrl+C/V: 복사·붙여넣기 · 자동 저장됨</span>
          </div>
          {toast && <div className="toast-pill">{toast}</div>}
        </main>

        {/* Right Inspector: Per-Molecule Properties */}
        <PropertiesPanel
          components={moleculeComponents}
          showChiralAsterisks={showChiralAsterisks}
          onToggleChiralAsterisks={() => setShowChiralAsterisks((v) => !v)}
          onSelectComponent={(atomIds, bondIds) => {
            setSelectedAtomIds(new Set(atomIds));
            setSelectedBondIds(new Set(bondIds));
            setActiveTool('select');
          }}
        />
      </div>

      {showImport && (
        <ImportModal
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
          graph={graph}
          payload={exportPayload}
          useCpkColors={useCpkColors}
          stereoLabels={properties.stereo}
          showStereoLabels={showStereoLabels}
          showChiralAsterisks={showChiralAsterisks}
          isEmbedded={isEmbedded}
          onSendToHost={handleSendToHost}
          onClose={() => setShowExport(false)}
        />
      )}
    </div>
  );
};
