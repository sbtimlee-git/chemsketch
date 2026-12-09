import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eraser,
  FlaskConical,
  Maximize2,
  Minus,
  MousePointer2,
  Palette,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Send,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { detectEmbedConfig, setupEmbedBridge } from '../bridge/embedBridge';
import {
  clean2DLayout,
  computeFullProperties,
  EXAMPLE_MOLECULES,
  importMolOrSdf,
  smilesToGraph,
} from '../core/chemEngine';
import { expandSuperatoms } from '../core/chemistry';
import { RING_TEMPLATES } from '../core/geometry';
import { rotateAtoms } from '../core/graphOps';
import { toMolfile, toSdf } from '../core/molfile';
import { ExportPayload, MoleculeGraph, RingTemplateId, ToolType } from '../core/types';
import { ExportModal, ImportModal } from './ImportExportModals';
import { PropertiesPanel } from './PropertiesPanel';
import { SketchCanvas, ViewportState } from './SketchCanvas';
import {
  BondDashIcon,
  BondDoubleIcon,
  BondSingleIcon,
  BondTripleIcon,
  BondWedgeIcon,
  ChainIcon,
  RingIcon,
} from './ToolIcons';

export interface ChemSketchEditorProps {
  initialSmiles?: string;
  initialMolfile?: string;
  embedMode?: boolean;
  onChange?: (payload: ExportPayload) => void;
  onExport?: (payload: ExportPayload) => void;
}

const EMPTY_GRAPH: MoleculeGraph = { atoms: [], bonds: [], name: 'Untitled' };
const MAX_HISTORY = 80;

const RING_LIST: RingTemplateId[] = [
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
  select: '선택/이동/회전: 드래그로 선택·이동, 상단 파란 핸들 드래그로 회전(Shift: 15° 스냅), Ctrl+A 전체 선택',
  erase: '지우개: 원소/작용기 클릭 시 카본체인을 유지하며 라벨 제거, 일반 탄소 클릭 시 삭제 (우클릭: 단일결합 복귀)',
  'bond-single': '단일 결합: 클릭 시 120° 연장(삼중결합 끝에서는 180° 직선), 우클릭 시 지우개 전환',
  'bond-double': '이중 결합: 빈 공간/원자에서 이중 결합 생성, 기존 결합 클릭 시 이중 결합 토글',
  'bond-triple': '삼중 결합: 단일결합 끝에서 180° 직선으로 연장, 기존 말단 결합 클릭 시 직선 삼중결합 변환',
  'bond-wedge': '쐐기(Wedge) 입체 결합: 앞쪽 입체 결합 지정 (재클릭 시 방향 반전)',
  'bond-dash': '점선(Dash) 입체 결합: 뒤쪽 입체 결합 지정 (재클릭 시 방향 반전)',
  chain: '탄소 사슬 도구: 드래그하여 원하는 길이의 지그재그 알킬 사슬을 한 번에 그립니다',
  atom: '원자 배치: 클릭/호버+키보드로 치환 (숨겨진 탄소에 C를 한 번 더 입력하면 C/CH₃ 표기 토글)',
  group: '작용기 배치: 원자를 클릭해 작용기 치환 (결합수에 따라 NH₂→NH, OH→O 등 자동 조정)',
  ring: '고리 템플릿: 빈 공간 클릭(배치), 기존 결합 위 클릭(축합 고리), 기존 원자 위 클릭(꼭짓점 결합)',
  'charge-plus': '양전하(+): 원자를 클릭해 형식 전하 +1 증가 (암묵적 수소 자동 재계산)',
  'charge-minus': '음전하(−): 원자를 클릭해 형식 전하 −1 감소 (암묵적 수소 자동 재계산)',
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
  const [viewport, setViewport] = useState<ViewportState>({ panX: 0, panY: 0, zoom: 1 });
  const [selectedAtomIds, setSelectedAtomIds] = useState<Set<string>>(new Set());
  const [selectedBondIds, setSelectedBondIds] = useState<Set<string>>(new Set());

  const [showImport, setShowImport] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showExamples, setShowExamples] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const canvasAreaRef = useRef<HTMLDivElement | null>(null);
  const bridgeRef = useRef<ReturnType<typeof setupEmbedBridge> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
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
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIdx + 1);
      const updated = [...sliced, next];
      if (updated.length > MAX_HISTORY) {
        updated.shift();
      }
      setHistoryIdx(updated.length - 1);
      return updated;
    });
  }, [historyIdx]);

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

  const loadSmiles = useCallback(
    (smi: string, name?: string) => {
      const loaded = smilesToGraph(smi, name, { x: 420, y: 280 });
      commitGraph(loaded);
      setTimeout(() => fitToView(loaded), 10);
      showToast(`SMILES 불러오기 완료 (${loaded.name ?? 'Molecule'})`);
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

  // Initial structure loading (prop or URL ?smiles=...)
  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    const startSmiles = initialSmiles ?? embedCfg.initialSmiles;
    try {
      if (initialMolfile) {
        const g = importMolOrSdf(initialMolfile, { x: 420, y: 280 });
        setHistory([g]);
        setHistoryIdx(0);
        setTimeout(() => fitToView(g), 30);
      } else if (startSmiles) {
        const g = smilesToGraph(startSmiles, undefined, { x: 420, y: 280 });
        setHistory([g]);
        setHistoryIdx(0);
        setTimeout(() => fitToView(g), 30);
      }
    } catch {
      // Ignore malformed initial URL input
    }
  }, [initialSmiles, initialMolfile, embedCfg.initialSmiles, fitToView]);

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

  const properties = useMemo(() => computeFullProperties(graph), [graph]);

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

  // Notify host / React parent on change
  useEffect(() => {
    onChange?.(exportPayload);
    bridgeRef.current?.emitChange(exportPayload);
  }, [exportPayload, onChange]);

  const handleSendToHost = () => {
    onExport?.(exportPayload);
    bridgeRef.current?.emitExport(exportPayload);
    showToast('DockStudio / 호스트 앱으로 구조를 전송했습니다.');
  };

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  const undo = useCallback(() => {
    setHistoryIdx((idx) => Math.max(0, idx - 1));
  }, []);

  const redo = useCallback(() => {
    setHistoryIdx((idx) => Math.min(history.length - 1, idx + 1));
  }, [history.length]);

  // Global tool & Undo/Redo keyboard shortcuts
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

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        switch (e.key.toLowerCase()) {
          case 'v':
            setActiveTool('select');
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
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  // Prune selection whenever graph changes (e.g. Undo/Clear/Delete)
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

  const handleRotateDegrees = (deg: number) => {
    if (graph.atoms.length < 2) return;
    const targetIds =
      selectedAtomIds.size >= 2
        ? selectedAtomIds
        : new Set(graph.atoms.map((a) => a.id));
    const rad = (deg * Math.PI) / 180;
    commitGraph(rotateAtoms(graph, targetIds, rad));
  };

  const handleClean2D = () => {
    if (graph.atoms.length === 0) return;
    try {
      const cleaned = clean2DLayout(graph, getCanvasCenter());
      commitGraph(cleaned);
      setTimeout(() => fitToView(cleaned), 10);
      showToast('2D 좌표를 자동 정리했습니다.');
    } catch {
      showToast('좌표 정리에 실패했습니다. 구조를 확인해주세요.');
    }
  };

  const handleExpandAllGroups = () => {
    const expanded = expandSuperatoms(graph);
    commitGraph(expanded);
    showToast('모든 작용기 약어를 개별 원자로 펼쳤습니다.');
  };

  const handleClear = () => {
    if (graph.atoms.length === 0) return;
    commitGraph({ atoms: [], bonds: [], name: 'Untitled' });
    setSelectedAtomIds(new Set());
    setSelectedBondIds(new Set());
    setViewport({ panX: 0, panY: 0, zoom: 1 });
  };

  const hasSuperatoms = useMemo(() => graph.atoms.some((a) => Boolean(a.superatom)), [graph.atoms]);
  const hasRotatableSelection = selectedAtomIds.size >= 2;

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

          <div className="btn-group" title={hasRotatableSelection ? '선택 영역 회전' : '전체 구조 회전'}>
            <button
              type="button"
              className={`tool-chip ${hasRotatableSelection ? 'active-soft' : ''}`}
              onClick={() => handleRotateDegrees(-30)}
              disabled={graph.atoms.length < 2}
              title={hasRotatableSelection ? '선택 영역 반시계 30° 회전' : '전체 구조 반시계 30° 회전'}
            >
              <RotateCcw size={14} />
              <span>30°</span>
            </button>
            <button
              type="button"
              className={`tool-chip ${hasRotatableSelection ? 'active-soft' : ''}`}
              onClick={() => handleRotateDegrees(30)}
              disabled={graph.atoms.length < 2}
              title={hasRotatableSelection ? '선택 영역 시계 30° 회전' : '전체 구조 시계 30° 회전'}
            >
              <RotateCw size={14} />
              <span>30°</span>
            </button>
          </div>

          <button
            type="button"
            className="tool-chip"
            onClick={handleClean2D}
            disabled={graph.atoms.length === 0}
            title="OpenChemLib 기반 2D 구조 자동 정리"
          >
            <Sparkles size={14} />
            <span>2D 정리</span>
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
        </div>

        <div className="topbar-right">
          <div className="dropdown-wrap">
            <button
              type="button"
              className="tool-chip"
              onClick={() => setShowExamples((v) => !v)}
            >
              <span>예시 분자 ▾</span>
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

          <button type="button" className="tool-chip" onClick={() => setShowImport(true)}>
            <Upload size={14} />
            <span>불러오기</span>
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
            disabled={graph.atoms.length === 0}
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
                title="선택 / 이동 (V)"
              >
                <MousePointer2 size={16} />
              </button>
              <button
                type="button"
                className={`pal-btn ${activeTool === 'erase' ? 'active' : ''}`}
                onClick={() => setActiveTool('erase')}
                title="지우개 (E)"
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

          <div className="tool-section">
            <div className="tool-section-label">고리</div>
            <div className="tool-grid-2">
              {RING_LIST.map((rid) => {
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
            <span className="status-right">우클릭: 지우개↔단일결합 · Space+드래그: 이동 · 휠: 확대/축소</span>
          </div>
          {toast && <div className="toast-pill">{toast}</div>}
        </main>

        {/* Right Inspector & Atom/Group Palettes */}
        <PropertiesPanel
          properties={properties}
          activeTool={activeTool}
          selectedElement={selectedElement}
          selectedGroup={selectedGroup}
          hasSuperatoms={hasSuperatoms}
          onSelectElement={(el) => {
            setSelectedElement(el);
            setActiveTool('atom');
          }}
          onSelectGroup={(grpId) => {
            setSelectedGroup(grpId);
            setActiveTool('group');
          }}
          onExpandAllGroups={handleExpandAllGroups}
        />
      </div>

      {showImport && (
        <ImportModal
          onClose={() => setShowImport(false)}
          onImportSmiles={loadSmiles}
          onImportMolfile={loadMolfile}
          onImportJson={loadJson}
        />
      )}

      {showExport && (
        <ExportModal
          graph={graph}
          payload={exportPayload}
          useCpkColors={useCpkColors}
          isEmbedded={isEmbedded}
          onSendToHost={handleSendToHost}
          onClose={() => setShowExport(false)}
        />
      )}
    </div>
  );
};
