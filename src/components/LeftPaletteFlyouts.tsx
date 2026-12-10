import React, { useEffect, useRef, useState } from 'react';
import { Expand } from 'lucide-react';
import { getElementInfo, QUICK_ELEMENTS } from '../core/elements';
import { FUNCTIONAL_GROUP_LIST, FUNCTIONAL_GROUPS } from '../core/functionalGroups';
import { MEDCHEM_SCAFFOLD_LIST, RING_TEMPLATES } from '../core/geometry';
import { I18N } from '../core/i18n';
import { CoreRingTemplateId, Language, MedChemScaffoldId, RingTemplateId, ToolType } from '../core/types';
import {
  BondDashIcon,
  BondDoubleIcon,
  BondSingleIcon,
  BondTripleIcon,
  BondWedgeIcon,
  ChainIcon,
  RingIcon,
  SymbolIcon,
  SymbolToolId,
} from './ToolIcons';

type FlyoutKind = 'bonds' | 'symbols' | 'atoms' | 'groups' | 'rings' | 'scaffolds';

export type BondToolId =
  | 'bond-single'
  | 'bond-double'
  | 'bond-triple'
  | 'chain'
  | 'bond-wedge'
  | 'bond-dash';

const BOND_TOOLS: BondToolId[] = [
  'bond-single',
  'bond-double',
  'bond-triple',
  'chain',
  'bond-wedge',
  'bond-dash',
];

const SYMBOL_TOOLS: SymbolToolId[] = [
  'charge-plus',
  'charge-minus',
  'charge-circle-plus',
  'charge-circle-minus',
  'radical',
  'chiral-mark',
];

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

interface LeftPaletteFlyoutsProps {
  lang: Language;
  activeTool: ToolType;
  selectedBondTool: BondToolId;
  selectedSymbolTool: SymbolToolId;
  selectedElement: string;
  selectedGroup: string;
  selectedRing: RingTemplateId;
  hasSuperatoms: boolean;
  onSelectBondTool: (tool: BondToolId) => void;
  onSelectSymbolTool: (tool: SymbolToolId) => void;
  onSelectElement: (el: string) => void;
  onSelectGroup: (groupId: string) => void;
  onSelectRing: (ringId: RingTemplateId) => void;
  onSelectScaffold: (ringId: RingTemplateId) => void;
  onExpandAllGroups: () => void;
}

function renderBondIcon(id: BondToolId) {
  switch (id) {
    case 'bond-single':
      return <BondSingleIcon />;
    case 'bond-double':
      return <BondDoubleIcon />;
    case 'bond-triple':
      return <BondTripleIcon />;
    case 'chain':
      return <ChainIcon />;
    case 'bond-wedge':
      return <BondWedgeIcon />;
    case 'bond-dash':
      return <BondDashIcon />;
  }
}

export const LeftPaletteFlyouts: React.FC<LeftPaletteFlyoutsProps> = ({
  lang,
  activeTool,
  selectedBondTool,
  selectedSymbolTool,
  selectedElement,
  selectedGroup,
  selectedRing,
  hasSuperatoms,
  onSelectBondTool,
  onSelectSymbolTool,
  onSelectElement,
  onSelectGroup,
  onSelectRing,
  onSelectScaffold,
  onExpandAllGroups,
}) => {
  const t = I18N[lang];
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

  const lastCoreRing: CoreRingTemplateId = (CORE_RING_LIST as string[]).includes(selectedRing)
    ? (selectedRing as CoreRingTemplateId)
    : 'benzene';

  const lastScaffold: MedChemScaffoldId = (MEDCHEM_SCAFFOLD_LIST as string[]).includes(selectedRing)
    ? (selectedRing as MedChemScaffoldId)
    : 'indole';

  const bondLabel = (id: BondToolId): string => {
    switch (id) {
      case 'bond-single':
        return t.bondSingle;
      case 'bond-double':
        return t.bondDouble;
      case 'bond-triple':
        return t.bondTriple;
      case 'chain':
        return t.bondChain;
      case 'bond-wedge':
        return t.bondWedge;
      case 'bond-dash':
        return t.bondDash;
    }
  };

  const symbolLabel = (id: SymbolToolId): string => {
    switch (id) {
      case 'charge-plus':
        return t.symPlus;
      case 'charge-minus':
        return t.symMinus;
      case 'charge-circle-plus':
        return t.symCirclePlus;
      case 'charge-circle-minus':
        return t.symCircleMinus;
      case 'radical':
        return t.symRadical;
      case 'chiral-mark':
        return t.symChiral;
    }
  };

  const activateToolOnly = (kind: FlyoutKind, value: string) => {
    if (kind === 'bonds') {
      onSelectBondTool(value as BondToolId);
    } else if (kind === 'symbols') {
      onSelectSymbolTool(value as SymbolToolId);
    } else if (kind === 'atoms') {
      onSelectElement(value);
    } else if (kind === 'groups') {
      onSelectGroup(value);
    } else if (kind === 'rings') {
      onSelectRing(value as RingTemplateId);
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

      const target = e.target as Node | null;
      const releasedOnTrigger = target && containerRef.current?.contains(target);
      const releasedOnFlyout = target && flyoutRef.current?.contains(target);

      if (releasedOnTrigger) {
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
    const estimatedHeight =
      kind === 'groups'
        ? 270
        : kind === 'scaffolds'
        ? 250
        : kind === 'rings'
        ? 210
        : 170;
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

    // Immediately activate the currently displayed tool on press
    if (kind === 'bonds') onSelectBondTool(selectedBondTool);
    else if (kind === 'symbols') onSelectSymbolTool(selectedSymbolTool);
    else if (kind === 'atoms') onSelectElement(selectedElement);
    else if (kind === 'groups') onSelectGroup(selectedGroup);
    else if (kind === 'rings') onSelectRing(lastCoreRing);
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

  const isBondActive = (BOND_TOOLS as ToolType[]).includes(activeTool);
  const isSymbolActive = (SYMBOL_TOOLS as ToolType[]).includes(activeTool);
  const isCoreRingActive =
    activeTool === 'ring' && (CORE_RING_LIST as string[]).includes(selectedRing);
  const isScaffoldActive =
    activeTool === 'ring' && (MEDCHEM_SCAFFOLD_LIST as string[]).includes(selectedRing);
  const currentElInfo = getElementInfo(selectedElement);
  const currentGroupDef = FUNCTIONAL_GROUPS[selectedGroup];

  return (
    <div className="tool-section" ref={containerRef}>
      <div className="tool-section-label">{t.sectionDraw}</div>
      <div className="flyout-triggers">
        {/* 1. Bonds Flyout Trigger */}
        <button
          type="button"
          data-flyout-trigger="bonds"
          className={`flyout-trigger-btn ${isBondActive ? 'active' : ''} ${openKind === 'bonds' ? 'is-open' : ''}`}
          onPointerDown={(e) => handleTriggerPointerDown('bonds', e)}
          title={t.flyoutBondsTitle}
        >
          <span className="flyout-main-glyph">{renderBondIcon(selectedBondTool)}</span>
          <span className="flyout-sub-label">{t.flyoutBonds}</span>
          <span className="flyout-corner" />
        </button>

        {/* 2. Symbols Flyout Trigger (Charges, Circled Charges, Radical, Chiral *) */}
        <button
          type="button"
          data-flyout-trigger="symbols"
          className={`flyout-trigger-btn ${isSymbolActive ? 'active' : ''} ${openKind === 'symbols' ? 'is-open' : ''}`}
          onPointerDown={(e) => handleTriggerPointerDown('symbols', e)}
          title={t.flyoutSymbolsTitle}
        >
          <span className="flyout-main-glyph">
            <SymbolIcon id={selectedSymbolTool} />
          </span>
          <span className="flyout-sub-label">{t.flyoutSymbols}</span>
          <span className="flyout-corner" />
        </button>

        {/* 3. Atoms Flyout Trigger */}
        <button
          type="button"
          data-flyout-trigger="atoms"
          className={`flyout-trigger-btn ${activeTool === 'atom' ? 'active' : ''} ${openKind === 'atoms' ? 'is-open' : ''}`}
          onPointerDown={(e) => handleTriggerPointerDown('atoms', e)}
          title={t.flyoutAtomsTitle}
        >
          <span
            className="flyout-main-glyph"
            style={{ color: activeTool === 'atom' ? '#ffffff' : currentElInfo.cpkColor }}
          >
            {selectedElement}
          </span>
          <span className="flyout-sub-label">{t.flyoutAtoms}</span>
          <span className="flyout-corner" />
        </button>

        {/* 4. Functional Groups Flyout Trigger */}
        <button
          type="button"
          data-flyout-trigger="groups"
          className={`flyout-trigger-btn ${activeTool === 'group' ? 'active' : ''} ${openKind === 'groups' ? 'is-open' : ''}`}
          onPointerDown={(e) => handleTriggerPointerDown('groups', e)}
          title={t.flyoutGroupsTitle}
        >
          <span className="flyout-main-glyph flyout-group-glyph">
            {currentGroupDef?.label ?? selectedGroup}
          </span>
          <span className="flyout-sub-label">{t.flyoutGroups}</span>
          <span className="flyout-corner" />
        </button>

        {/* 5. Core Rings Flyout Trigger */}
        <button
          type="button"
          data-flyout-trigger="rings"
          className={`flyout-trigger-btn ${isCoreRingActive ? 'active' : ''} ${openKind === 'rings' ? 'is-open' : ''}`}
          onPointerDown={(e) => handleTriggerPointerDown('rings', e)}
          title={t.flyoutRingsTitle}
        >
          <span className="flyout-main-glyph">
            <RingIcon id={lastCoreRing} />
          </span>
          <span className="flyout-sub-label">{t.flyoutRings}</span>
          <span className="flyout-corner" />
        </button>

        {/* 6. MedChem Heterocycle Scaffolds Flyout Trigger */}
        <button
          type="button"
          data-flyout-trigger="scaffolds"
          className={`flyout-trigger-btn ${isScaffoldActive ? 'active' : ''} ${openKind === 'scaffolds' ? 'is-open' : ''}`}
          onPointerDown={(e) => handleTriggerPointerDown('scaffolds', e)}
          title={t.flyoutScaffoldsTitle}
        >
          <span className="flyout-main-glyph">
            <RingIcon id={lastScaffold} />
          </span>
          <span className="flyout-sub-label">{t.flyoutScaffolds}</span>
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
          {openKind === 'bonds' && (
            <>
              <div className="flyout-header">
                <span>{t.flyoutBondsHeader}</span>
                <span className="hint-chip">{t.dragAndReleaseHint}</span>
              </div>
              <div className="scaffold-grid">
                {BOND_TOOLS.map((bid) => {
                  const active = activeTool === bid;
                  const dragHov = dragHoverVal === bid;
                  return (
                    <button
                      key={bid}
                      type="button"
                      data-flyout-val={bid}
                      className={`scaffold-btn ${active ? 'active' : ''} ${dragHov ? 'drag-hover' : ''}`}
                      onPointerEnter={() => handleItemPointerEnter(bid)}
                      onPointerLeave={() => handleItemPointerLeave(bid)}
                      onClick={() => commitSelection('bonds', bid)}
                      title={bondLabel(bid)}
                    >
                      {renderBondIcon(bid)}
                      <span>{bondLabel(bid)}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {openKind === 'symbols' && (
            <>
              <div className="flyout-header">
                <span>{t.flyoutSymbolsHeader}</span>
                <span className="hint-chip">{t.dragAndReleaseHint}</span>
              </div>
              <div className="scaffold-grid">
                {SYMBOL_TOOLS.map((sid) => {
                  const active = activeTool === sid;
                  const dragHov = dragHoverVal === sid;
                  return (
                    <button
                      key={sid}
                      type="button"
                      data-flyout-val={sid}
                      className={`scaffold-btn ${active ? 'active' : ''} ${dragHov ? 'drag-hover' : ''}`}
                      onPointerEnter={() => handleItemPointerEnter(sid)}
                      onPointerLeave={() => handleItemPointerLeave(sid)}
                      onClick={() => commitSelection('symbols', sid)}
                      title={symbolLabel(sid)}
                    >
                      <SymbolIcon id={sid} />
                      <span>{symbolLabel(sid)}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {openKind === 'atoms' && (
            <>
              <div className="flyout-header">
                <span>{t.flyoutAtomsHeader}</span>
                <span className="hint-chip">{t.dragAndReleaseHint}</span>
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
                <span>{t.flyoutGroupsHeader}</span>
                {hasSuperatoms ? (
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => {
                      onExpandAllGroups();
                      setOpenKind(null);
                    }}
                    title={t.expandAllGroupsTitle}
                  >
                    <Expand size={11} />
                    {t.expandAllGroups}
                  </button>
                ) : (
                  <span className="hint-chip">{t.dragAndReleaseHint}</span>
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

          {openKind === 'rings' && (
            <>
              <div className="flyout-header">
                <span>{t.flyoutRingsHeader}</span>
                <span className="hint-chip">{t.dragAndReleaseHint}</span>
              </div>
              <div className="scaffold-grid">
                {CORE_RING_LIST.map((rid) => {
                  const info = RING_TEMPLATES[rid];
                  const active = activeTool === 'ring' && selectedRing === rid;
                  const dragHov = dragHoverVal === rid;
                  return (
                    <button
                      key={rid}
                      type="button"
                      data-flyout-val={rid}
                      className={`scaffold-btn ${active ? 'active' : ''} ${dragHov ? 'drag-hover' : ''}`}
                      onPointerEnter={() => handleItemPointerEnter(rid)}
                      onPointerLeave={() => handleItemPointerLeave(rid)}
                      onClick={() => commitSelection('rings', rid)}
                      title={info.label}
                    >
                      <RingIcon id={rid} />
                      <span>{info.label.split(' ')[0]}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {openKind === 'scaffolds' && (
            <>
              <div className="flyout-header">
                <span>{t.flyoutScaffoldsHeader}</span>
                <span className="hint-chip">{t.dragAndReleaseHint}</span>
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
