import React, { useEffect, useRef, useState } from 'react';
import {
  Eraser,
  Expand,
  LayoutGrid,
  MousePointer2,
  PanelLeftClose,
  Type,
} from 'lucide-react';
import { getElementInfo, QUICK_ELEMENTS } from '../core/elements';
import { FUNCTIONAL_GROUP_LIST, FUNCTIONAL_GROUPS } from '../core/functionalGroups';
import { MEDCHEM_SCAFFOLD_LIST, RING_TEMPLATES } from '../core/geometry';
import { I18N } from '../core/i18n';
import {
  ArrowStyle,
  CoreRingTemplateId,
  Language,
  MedChemScaffoldId,
  RingTemplateId,
  ToolType,
} from '../core/types';
import {
  ArrowStyleIcon,
  BondDashIcon,
  BondDoubleIcon,
  BondSingleIcon,
  BondTripleIcon,
  BondWedgeIcon,
  ChainIcon,
  LassoIcon,
  RingIcon,
  SymbolIcon,
  SymbolToolId,
} from './ToolIcons';

type FlyoutKind = 'edit' | 'bonds' | 'symbols' | 'atoms' | 'groups' | 'rings' | 'scaffolds' | 'arrows';

export type EditToolId = 'select' | 'lasso' | 'erase' | 'text';

export type BondToolId =
  | 'bond-single'
  | 'bond-double'
  | 'bond-triple'
  | 'chain'
  | 'bond-wedge'
  | 'bond-dash';

const EDIT_TOOLS: EditToolId[] = ['select', 'lasso', 'erase', 'text'];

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

const ARROW_STYLES: ArrowStyle[] = [
  'straight',
  'straight-half',
  'dashed',
  'dashed-half',
  'curved',
  'curved-half',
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
  paletteExpanded: boolean;
  onTogglePaletteExpanded: () => void;
  activeTool: ToolType;
  selectedEditTool: EditToolId;
  selectedBondTool: BondToolId;
  selectedSymbolTool: SymbolToolId;
  selectedArrowStyle: ArrowStyle;
  selectedElement: string;
  selectedGroup: string;
  selectedRing: RingTemplateId;
  hasSuperatoms: boolean;
  onSelectEditTool: (tool: EditToolId) => void;
  onSelectBondTool: (tool: BondToolId) => void;
  onSelectSymbolTool: (tool: SymbolToolId) => void;
  onSelectArrowStyle: (style: ArrowStyle) => void;
  onSelectPlusTool: () => void;
  onSelectElement: (el: string) => void;
  onSelectGroup: (groupId: string) => void;
  onSelectRing: (ringId: RingTemplateId) => void;
  onSelectScaffold: (ringId: RingTemplateId) => void;
  onExpandAllGroups: () => void;
}

function renderEditIcon(id: EditToolId) {
  switch (id) {
    case 'select':
      return <MousePointer2 size={16} />;
    case 'lasso':
      return <LassoIcon />;
    case 'erase':
      return <Eraser size={16} />;
    case 'text':
      return <Type size={15} />;
  }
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
  paletteExpanded,
  onTogglePaletteExpanded,
  activeTool,
  selectedEditTool,
  selectedBondTool,
  selectedSymbolTool,
  selectedArrowStyle,
  selectedElement,
  selectedGroup,
  selectedRing,
  hasSuperatoms,
  onSelectEditTool,
  onSelectBondTool,
  onSelectSymbolTool,
  onSelectArrowStyle,
  onSelectPlusTool,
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

  const editLabel = (id: EditToolId): string => {
    switch (id) {
      case 'select':
        return t.editSelect;
      case 'lasso':
        return t.editLasso;
      case 'erase':
        return t.editErase;
      case 'text':
        return t.editText;
    }
  };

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

  const arrowLabel = (id: ArrowStyle): string => {
    switch (id) {
      case 'straight':
        return t.arrowStraight;
      case 'straight-half':
        return t.arrowStraightHalf;
      case 'dashed':
        return t.arrowDashed;
      case 'dashed-half':
        return t.arrowDashedHalf;
      case 'curved':
        return t.arrowCurved;
      case 'curved-half':
        return t.arrowCurvedHalf;
    }
  };

  const activateToolOnly = (kind: FlyoutKind, value: string) => {
    if (kind === 'edit') {
      onSelectEditTool(value as EditToolId);
    } else if (kind === 'bonds') {
      onSelectBondTool(value as BondToolId);
    } else if (kind === 'symbols') {
      onSelectSymbolTool(value as SymbolToolId);
    } else if (kind === 'atoms') {
      onSelectElement(value);
    } else if (kind === 'groups') {
      onSelectGroup(value);
    } else if (kind === 'rings') {
      onSelectRing(value as RingTemplateId);
    } else if (kind === 'scaffolds') {
      onSelectScaffold(value as RingTemplateId);
    } else if (kind === 'arrows') {
      onSelectArrowStyle(value as ArrowStyle);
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
    if (kind === 'edit') onSelectEditTool(selectedEditTool);
    else if (kind === 'bonds') onSelectBondTool(selectedBondTool);
    else if (kind === 'symbols') onSelectSymbolTool(selectedSymbolTool);
    else if (kind === 'atoms') onSelectElement(selectedElement);
    else if (kind === 'groups') onSelectGroup(selectedGroup);
    else if (kind === 'rings') onSelectRing(lastCoreRing);
    else if (kind === 'scaffolds') onSelectScaffold(lastScaffold);
    else if (kind === 'arrows') onSelectArrowStyle(selectedArrowStyle);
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

  const isEditActive = (EDIT_TOOLS as ToolType[]).includes(activeTool);
  const isBondActive = (BOND_TOOLS as ToolType[]).includes(activeTool);
  const isSymbolActive = (SYMBOL_TOOLS as ToolType[]).includes(activeTool);
  const isCoreRingActive =
    activeTool === 'ring' && (CORE_RING_LIST as string[]).includes(selectedRing);
  const isScaffoldActive =
    activeTool === 'ring' && (MEDCHEM_SCAFFOLD_LIST as string[]).includes(selectedRing);
  const currentElInfo = getElementInfo(selectedElement);
  const currentGroupDef = FUNCTIONAL_GROUPS[selectedGroup];

  // EXPANDED MODE: Show all tool buttons directly on the left sidebar
  if (paletteExpanded) {
    return (
      <aside className="left-toolbar is-expanded">
        <button
          type="button"
          data-palette-mode-toggle
          className="palette-mode-btn"
          onClick={() => {
            setOpenKind(null);
            onTogglePaletteExpanded();
          }}
          title={t.paletteCollapseTitle}
        >
          <PanelLeftClose size={13} />
          <span>{t.paletteCollapseShort}</span>
        </button>

        {/* Edit */}
        <div className="tool-section">
          <div className="tool-section-label">{t.sectionEdit}</div>
          <div className="tool-grid-4">
            {EDIT_TOOLS.map((eid) => (
              <button
                key={eid}
                type="button"
                data-tool-btn={eid}
                className={`pal-btn ${activeTool === eid ? 'active' : ''}`}
                onClick={() => onSelectEditTool(eid)}
                title={editLabel(eid)}
              >
                {renderEditIcon(eid)}
              </button>
            ))}
          </div>
        </div>

        {/* Bonds */}
        <div className="tool-section">
          <div className="tool-section-label">{t.flyoutBonds}</div>
          <div className="tool-grid-3">
            {BOND_TOOLS.map((bid) => (
              <button
                key={bid}
                type="button"
                className={`pal-btn ${activeTool === bid ? 'active' : ''}`}
                onClick={() => onSelectBondTool(bid)}
                title={bondLabel(bid)}
              >
                {renderBondIcon(bid)}
              </button>
            ))}
          </div>
        </div>

        {/* Symbols */}
        <div className="tool-section">
          <div className="tool-section-label">{t.flyoutSymbols}</div>
          <div className="tool-grid-3">
            {SYMBOL_TOOLS.map((sid) => (
              <button
                key={sid}
                type="button"
                className={`pal-btn ${activeTool === sid ? 'active' : ''}`}
                onClick={() => onSelectSymbolTool(sid)}
                title={symbolLabel(sid)}
              >
                <SymbolIcon id={sid} />
              </button>
            ))}
          </div>
        </div>

        {/* Atoms */}
        <div className="tool-section">
          <div className="tool-section-label">{t.flyoutAtoms}</div>
          <div className="expanded-atom-grid">
            {QUICK_ELEMENTS.map((el) => {
              const info = getElementInfo(el);
              const active = activeTool === 'atom' && selectedElement === el;
              return (
                <button
                  key={el}
                  type="button"
                  className={`atom-btn atom-btn-sm ${active ? 'active' : ''}`}
                  style={{ '--atom-color': info.cpkColor } as React.CSSProperties}
                  onClick={() => onSelectElement(el)}
                  title={`${info.name} (${el})`}
                >
                  <span className="atom-symbol">{el}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Functional Groups */}
        <div className="tool-section">
          <div className="tool-section-label-row">
            <span>{t.flyoutGroups}</span>
            {hasSuperatoms && (
              <button
                type="button"
                className="mini-icon-link"
                onClick={onExpandAllGroups}
                title={t.expandAllGroupsTitle}
              >
                <Expand size={10} />
              </button>
            )}
          </div>
          <div className="expanded-group-grid">
            {FUNCTIONAL_GROUP_LIST.map((grp) => {
              const active = activeTool === 'group' && selectedGroup === grp.id;
              return (
                <button
                  key={grp.id}
                  type="button"
                  className={`group-btn group-btn-sm ${active ? 'active' : ''}`}
                  onClick={() => onSelectGroup(grp.id)}
                  title={grp.description}
                >
                  {grp.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Core Rings */}
        <div className="tool-section">
          <div className="tool-section-label">{t.flyoutRings}</div>
          <div className="tool-grid-3">
            {CORE_RING_LIST.map((rid) => {
              const info = RING_TEMPLATES[rid];
              const active = activeTool === 'ring' && selectedRing === rid;
              return (
                <button
                  key={rid}
                  type="button"
                  className={`pal-btn ${active ? 'active' : ''}`}
                  onClick={() => onSelectRing(rid)}
                  title={info.label}
                >
                  <RingIcon id={rid} />
                </button>
              );
            })}
          </div>
        </div>

        {/* MedChem Scaffolds */}
        <div className="tool-section">
          <div className="tool-section-label">{t.flyoutScaffolds}</div>
          <div className="tool-grid-3">
            {MEDCHEM_SCAFFOLD_LIST.map((sid) => {
              const info = RING_TEMPLATES[sid];
              const active = activeTool === 'ring' && selectedRing === sid;
              return (
                <button
                  key={sid}
                  type="button"
                  className={`pal-btn ${active ? 'active' : ''}`}
                  onClick={() => onSelectScaffold(sid)}
                  title={info.label}
                >
                  <RingIcon id={sid} />
                </button>
              );
            })}
          </div>
        </div>

        {/* Reaction Arrows (6 styles) + Plus */}
        <div className="tool-section">
          <div className="tool-section-label">{t.sectionReaction}</div>
          <div className="tool-grid-3">
            {ARROW_STYLES.map((st) => (
              <button
                key={st}
                type="button"
                data-arrow-style-btn={st}
                className={`pal-btn ${activeTool === 'arrow' && selectedArrowStyle === st ? 'active' : ''}`}
                onClick={() => onSelectArrowStyle(st)}
                title={arrowLabel(st)}
              >
                <ArrowStyleIcon styleId={st} />
              </button>
            ))}
            <button
              type="button"
              className={`pal-btn ${activeTool === 'plus' ? 'active' : ''}`}
              onClick={onSelectPlusTool}
              title={t.toolPlusTitle}
            >
              <span style={{ fontWeight: 700, fontSize: 16 }}>+</span>
            </button>
          </div>
        </div>
      </aside>
    );
  }

  // COMPACT FLYOUT MODE (DEFAULT): Unified click/drag flyouts for Edit, Draw (6), and Reaction Arrows
  return (
    <aside className="left-toolbar" ref={containerRef}>
      <button
        type="button"
        data-palette-mode-toggle
        className="palette-mode-btn"
        onClick={() => {
          setOpenKind(null);
          onTogglePaletteExpanded();
        }}
        title={t.paletteExpandTitle}
      >
        <LayoutGrid size={12} />
        <span>{t.paletteExpandShort}</span>
      </button>

      {/* 1. Edit Flyout */}
      <div className="tool-section">
        <div className="tool-section-label">{t.sectionEdit}</div>
        <div className="flyout-triggers">
          <button
            type="button"
            data-flyout-trigger="edit"
            className={`flyout-trigger-btn ${isEditActive ? 'active' : ''} ${openKind === 'edit' ? 'is-open' : ''}`}
            onPointerDown={(e) => handleTriggerPointerDown('edit', e)}
            title={t.flyoutEditTitle}
          >
            <span className="flyout-main-glyph">{renderEditIcon(selectedEditTool)}</span>
            <span className="flyout-sub-label">{t.flyoutEdit}</span>
            <span className="flyout-corner" />
          </button>
        </div>
      </div>

      {/* 2. Draw Flyouts (6 unified categories) */}
      <div className="tool-section">
        <div className="tool-section-label">{t.sectionDraw}</div>
        <div className="flyout-triggers">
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
      </div>

      {/* 3. Reaction Section: Arrows Flyout (6 styles) + Plus */}
      <div className="tool-section">
        <div className="tool-section-label">{t.sectionReaction}</div>
        <div className="flyout-triggers">
          <button
            type="button"
            data-flyout-trigger="arrows"
            className={`flyout-trigger-btn ${activeTool === 'arrow' ? 'active' : ''} ${openKind === 'arrows' ? 'is-open' : ''}`}
            onPointerDown={(e) => handleTriggerPointerDown('arrows', e)}
            title={t.flyoutArrowsTitle}
          >
            <span className="flyout-main-glyph">
              <ArrowStyleIcon styleId={selectedArrowStyle} />
            </span>
            <span className="flyout-sub-label">{t.flyoutArrows}</span>
            <span className="flyout-corner" />
          </button>
          <button
            type="button"
            className={`pal-btn pal-btn-full ${activeTool === 'plus' ? 'active' : ''}`}
            onClick={onSelectPlusTool}
            title={t.toolPlusTitle}
          >
            <span style={{ fontWeight: 700, fontSize: 16 }}>+</span>
          </button>
        </div>
      </div>

      {/* Floating Flyout Popover anchored right beside left toolbar */}
      {openKind && (
        <div
          ref={flyoutRef}
          className={`left-flyout-popover ${isDragging ? 'is-dragging' : ''}`}
          style={{ top: `${flyoutTop}px` }}
        >
          {openKind === 'edit' && (
            <>
              <div className="flyout-header">
                <span>{t.flyoutEditHeader}</span>
                <span className="hint-chip">{t.dragAndReleaseHint}</span>
              </div>
              <div className="scaffold-grid">
                {EDIT_TOOLS.map((eid) => {
                  const active = activeTool === eid;
                  const dragHov = dragHoverVal === eid;
                  return (
                    <button
                      key={eid}
                      type="button"
                      data-flyout-val={eid}
                      data-tool-btn={eid}
                      className={`scaffold-btn ${active ? 'active' : ''} ${dragHov ? 'drag-hover' : ''}`}
                      onPointerEnter={() => handleItemPointerEnter(eid)}
                      onPointerLeave={() => handleItemPointerLeave(eid)}
                      onClick={() => commitSelection('edit', eid)}
                      title={editLabel(eid)}
                    >
                      {renderEditIcon(eid)}
                      <span>{editLabel(eid)}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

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

          {openKind === 'arrows' && (
            <>
              <div className="flyout-header">
                <span>{t.flyoutArrowsHeader}</span>
                <span className="hint-chip">{t.dragAndReleaseHint}</span>
              </div>
              <div className="scaffold-grid">
                {ARROW_STYLES.map((st) => {
                  const active = activeTool === 'arrow' && selectedArrowStyle === st;
                  const dragHov = dragHoverVal === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      data-flyout-val={st}
                      data-arrow-style-btn={st}
                      className={`scaffold-btn ${active ? 'active' : ''} ${dragHov ? 'drag-hover' : ''}`}
                      onPointerEnter={() => handleItemPointerEnter(st)}
                      onPointerLeave={() => handleItemPointerLeave(st)}
                      onClick={() => commitSelection('arrows', st)}
                      title={arrowLabel(st)}
                    >
                      <ArrowStyleIcon styleId={st} />
                      <span>{arrowLabel(st)}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  );
};
