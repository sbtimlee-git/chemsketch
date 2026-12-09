import React, { useEffect, useRef, useState } from 'react';
import { Expand } from 'lucide-react';
import { getElementInfo, QUICK_ELEMENTS } from '../core/elements';
import { FUNCTIONAL_GROUP_LIST, FUNCTIONAL_GROUPS } from '../core/functionalGroups';
import { MEDCHEM_SCAFFOLD_LIST, RING_TEMPLATES } from '../core/geometry';
import { MedChemScaffoldId, RingTemplateId, ToolType } from '../core/types';
import { RingIcon } from './ToolIcons';

type FlyoutKind = 'atoms' | 'groups' | 'scaffolds';

interface LeftPaletteFlyoutsProps {
  activeTool: ToolType;
  selectedElement: string;
  selectedGroup: string;
  selectedRing: RingTemplateId;
  hasSuperatoms: boolean;
  onSelectElement: (el: string) => void;
  onSelectGroup: (groupId: string) => void;
  onSelectScaffold: (ringId: RingTemplateId) => void;
  onExpandAllGroups: () => void;
}

export const LeftPaletteFlyouts: React.FC<LeftPaletteFlyoutsProps> = ({
  activeTool,
  selectedElement,
  selectedGroup,
  selectedRing,
  hasSuperatoms,
  onSelectElement,
  onSelectGroup,
  onSelectScaffold,
  onExpandAllGroups,
}) => {
  const [openKind, setOpenKind] = useState<FlyoutKind | null>(null);
  const [flyoutTop, setFlyoutTop] = useState<number>(120);
  const [dragHoverVal, setDragHoverVal] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const flyoutRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    kind: FlyoutKind | null;
    wasAlreadyOpen: boolean;
    hoveredVal: string | null;
  }>({ active: false, kind: null, wasAlreadyOpen: false, hoveredVal: null });

  const lastScaffold: MedChemScaffoldId = (MEDCHEM_SCAFFOLD_LIST as string[]).includes(selectedRing)
    ? (selectedRing as MedChemScaffoldId)
    : 'indole';

  const activateToolOnly = (kind: FlyoutKind, value: string) => {
    if (kind === 'atoms') {
      onSelectElement(value);
    } else if (kind === 'groups') {
      onSelectGroup(value);
    } else {
      onSelectScaffold(value as RingTemplateId);
    }
  };

  const commitSelection = (kind: FlyoutKind, value: string) => {
    activateToolOnly(kind, value);
    setOpenKind(null);
    setDragHoverVal(null);
    setIsDragging(false);
  };

  const readFlyoutValAtPoint = (clientX: number, clientY: number): string | null => {
    const el = document.elementFromPoint(clientX, clientY);
    if (!el || !flyoutRef.current?.contains(el)) return null;
    const btn = (el as HTMLElement).closest<HTMLElement>('[data-flyout-val]');
    return btn?.dataset.flyoutVal ?? null;
  };

  // Global pointermove, pointerup & click-outside / Escape listeners for smooth ChemDraw press-drag-release flyouts
  useEffect(() => {
    const handleWindowPointerMove = (e: PointerEvent) => {
      if (!dragStateRef.current.active || !dragStateRef.current.kind) return;
      const val = readFlyoutValAtPoint(e.clientX, e.clientY);
      if (val !== dragStateRef.current.hoveredVal) {
        dragStateRef.current.hoveredVal = val;
        setDragHoverVal(val);
        if (val) {
          activateToolOnly(dragStateRef.current.kind, val);
        }
      }
    };

    const handleWindowPointerUp = (e: PointerEvent) => {
      if (!dragStateRef.current.active) return;
      const { kind, wasAlreadyOpen, hoveredVal } = dragStateRef.current;
      dragStateRef.current = { active: false, kind: null, wasAlreadyOpen: false, hoveredVal: null };
      setIsDragging(false);

      const finalVal = hoveredVal ?? readFlyoutValAtPoint(e.clientX, e.clientY);
      if (kind && finalVal) {
        commitSelection(kind, finalVal);
        return;
      }

      // Released without dragging onto a flyout item
      const target = e.target as Node | null;
      const releasedOnTrigger = target && containerRef.current?.contains(target);
      const releasedOnFlyout = target && flyoutRef.current?.contains(target);

      if (releasedOnTrigger) {
        // Simple click on trigger: toggle open/close (keep open if newly opened so click-users can pick!)
        if (wasAlreadyOpen) {
          setOpenKind(null);
        }
      } else if (!releasedOnFlyout) {
        setOpenKind(null);
      }
      setDragHoverVal(null);
    };

    const handleWindowPointerDown = (e: PointerEvent) => {
      if (!openKind) return;
      const target = e.target as Node | null;
      if (
        target &&
        !containerRef.current?.contains(target) &&
        !flyoutRef.current?.contains(target)
      ) {
        setOpenKind(null);
        setDragHoverVal(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openKind) {
        setOpenKind(null);
        setDragHoverVal(null);
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointerdown', handleWindowPointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointerdown', handleWindowPointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  });

  const handleTriggerPointerDown = (
    kind: FlyoutKind,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const estimatedHeight = kind === 'groups' ? 270 : kind === 'scaffolds' ? 250 : 170;
    const clampedTop = Math.max(58, Math.min(window.innerHeight - estimatedHeight - 16, rect.top - 6));

    const wasAlreadyOpen = openKind === kind;
    setFlyoutTop(clampedTop);
    setOpenKind(kind);
    setDragHoverVal(null);
    setIsDragging(true);
    dragStateRef.current = {
      active: true,
      kind,
      wasAlreadyOpen,
      hoveredVal: null,
    };

    // Also immediately activate the currently displayed tool on press
    if (kind === 'atoms') onSelectElement(selectedElement);
    else if (kind === 'groups') onSelectGroup(selectedGroup);
    else onSelectScaffold(lastScaffold);
  };

  const handleItemPointerEnter = (val: string) => {
    if (dragStateRef.current.active && dragStateRef.current.kind) {
      dragStateRef.current.hoveredVal = val;
      setDragHoverVal(val);
      activateToolOnly(dragStateRef.current.kind, val);
    }
  };

  const handleItemPointerLeave = (val: string) => {
    if (dragStateRef.current.active && dragStateRef.current.hoveredVal === val) {
      dragStateRef.current.hoveredVal = null;
      setDragHoverVal(null);
    }
  };

  const isScaffoldActive =
    activeTool === 'ring' && (MEDCHEM_SCAFFOLD_LIST as string[]).includes(selectedRing);
  const currentElInfo = getElementInfo(selectedElement);
  const currentGroupDef = FUNCTIONAL_GROUPS[selectedGroup];

  return (
    <div className="tool-section" ref={containerRef}>
      <div className="tool-section-label">확장</div>
      <div className="flyout-triggers">
        {/* 1. Atoms Flyout Trigger */}
        <button
          type="button"
          className={`flyout-trigger-btn ${activeTool === 'atom' ? 'active' : ''} ${openKind === 'atoms' ? 'is-open' : ''}`}
          onPointerDown={(e) => handleTriggerPointerDown('atoms', e)}
          title="원자 (Atoms) — 누른 채로 드래그하거나 클릭하여 원소 선택"
        >
          <span
            className="flyout-main-glyph"
            style={{ color: activeTool === 'atom' ? '#ffffff' : currentElInfo.cpkColor }}
          >
            {selectedElement}
          </span>
          <span className="flyout-sub-label">원자</span>
          <span className="flyout-corner" />
        </button>

        {/* 2. Functional Groups Flyout Trigger */}
        <button
          type="button"
          className={`flyout-trigger-btn ${activeTool === 'group' ? 'active' : ''} ${openKind === 'groups' ? 'is-open' : ''}`}
          onPointerDown={(e) => handleTriggerPointerDown('groups', e)}
          title="작용기 (Functional Groups) — 누른 채로 드래그하거나 클릭하여 선택"
        >
          <span className="flyout-main-glyph flyout-group-glyph">
            {currentGroupDef?.label ?? selectedGroup}
          </span>
          <span className="flyout-sub-label">작용기</span>
          <span className="flyout-corner" />
        </button>

        {/* 3. MedChem Heterocycle Scaffolds Flyout Trigger */}
        <button
          type="button"
          className={`flyout-trigger-btn ${isScaffoldActive ? 'active' : ''} ${openKind === 'scaffolds' ? 'is-open' : ''}`}
          onPointerDown={(e) => handleTriggerPointerDown('scaffolds', e)}
          title="헤테로고리 스캐폴드 (MedChem) — 누른 채로 드래그하거나 클릭하여 선택"
        >
          <span className="flyout-main-glyph">
            <RingIcon id={lastScaffold} />
          </span>
          <span className="flyout-sub-label">스캐폴드</span>
          <span className="flyout-corner" />
        </button>
      </div>

      {/* Floating Flyout Popover anchored right beside left toolbar */}
      {openKind && (
        <div
          ref={flyoutRef}
          className={`left-flyout-popover ${isDragging ? 'is-dragging' : ''}`}
          style={{ top: `${flyoutTop}px` }}
        >
          {openKind === 'atoms' && (
            <>
              <div className="flyout-header">
                <span>원자 선택 (Atoms)</span>
                <span className="hint-chip">드래그 후 놓기</span>
              </div>
              <div className="atom-grid">
                {QUICK_ELEMENTS.map((el) => {
                  const info = getElementInfo(el);
                  const active = activeTool === 'atom' && selectedElement === el;
                  const dragHov = dragHoverVal === el;
                  return (
                    <button
                      key={el}
                      type="button"
                      data-flyout-val={el}
                      className={`atom-btn ${active ? 'active' : ''} ${dragHov ? 'drag-hover' : ''}`}
                      style={{ '--atom-color': info.cpkColor } as React.CSSProperties}
                      onPointerEnter={() => handleItemPointerEnter(el)}
                      onPointerLeave={() => handleItemPointerLeave(el)}
                      onClick={() => commitSelection('atoms', el)}
                      title={`${info.name} (${el})`}
                    >
                      <span className="atom-symbol">{el}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {openKind === 'groups' && (
            <>
              <div className="flyout-header">
                <span>작용기 (Functional Groups)</span>
                {hasSuperatoms ? (
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => {
                      onExpandAllGroups();
                      setOpenKind(null);
                    }}
                    title="캔버스의 모든 작용기 약어를 개별 원자로 펼치기"
                  >
                    <Expand size={11} />
                    구조 펼치기
                  </button>
                ) : (
                  <span className="hint-chip">드래그 후 놓기</span>
                )}
              </div>
              <div className="group-grid">
                {FUNCTIONAL_GROUP_LIST.map((grp) => {
                  const active = activeTool === 'group' && selectedGroup === grp.id;
                  const dragHov = dragHoverVal === grp.id;
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      data-flyout-val={grp.id}
                      className={`group-btn ${active ? 'active' : ''} ${dragHov ? 'drag-hover' : ''}`}
                      onPointerEnter={() => handleItemPointerEnter(grp.id)}
                      onPointerLeave={() => handleItemPointerLeave(grp.id)}
                      onClick={() => commitSelection('groups', grp.id)}
                      title={grp.description}
                    >
                      {grp.label}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {openKind === 'scaffolds' && (
            <>
              <div className="flyout-header">
                <span>헤테로고리 스캐폴드 (MedChem)</span>
                <span className="hint-chip">드래그 후 놓기</span>
              </div>
              <div className="scaffold-grid">
                {MEDCHEM_SCAFFOLD_LIST.map((sid) => {
                  const info = RING_TEMPLATES[sid];
                  const active = activeTool === 'ring' && selectedRing === sid;
                  const dragHov = dragHoverVal === sid;
                  return (
                    <button
                      key={sid}
                      type="button"
                      data-flyout-val={sid}
                      className={`scaffold-btn ${active ? 'active' : ''} ${dragHov ? 'drag-hover' : ''}`}
                      onPointerEnter={() => handleItemPointerEnter(sid)}
                      onPointerLeave={() => handleItemPointerLeave(sid)}
                      onClick={() => commitSelection('scaffolds', sid)}
                      title={info.label}
                    >
                      <RingIcon id={sid} />
                      <span>{info.label.split(' ')[0]}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
