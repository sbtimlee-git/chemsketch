import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Loader2,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  CasLookupResult,
  evaluateLipinskiRules,
  fetchCasByIupacName,
  fetchIupacNameForSmiles,
  IupacLookupResult,
  MoleculeComponentEntry,
} from '../core/chemEngine';
import { I18N } from '../core/i18n';
import { Language, MoleculeProperties, MoleculeStereoPrefs } from '../core/types';

const DEFAULT_STEREO_PREFS: MoleculeStereoPrefs = {
  showRS: true,
  showEZ: true,
  showAsterisk: false,
};

interface PropertiesPanelProps {
  lang: Language;
  components: MoleculeComponentEntry[];
  getMolStereoPrefs: (atomIds: string[]) => MoleculeStereoPrefs;
  onToggleMolStereoPref: (atomIds: string[], field: keyof MoleculeStereoPrefs) => void;
  onSelectComponent?: (atomIds: string[], bondIds: string[]) => void;
}

const iupacCache = new Map<string, IupacLookupResult>();
const casCache = new Map<string, CasLookupResult>();

const EMPTY_PROPS: MoleculeProperties = {
  formula: '—',
  formulaParts: [],
  molecularWeight: 0,
  exactMass: 0,
  atomCount: 0,
  heavyAtomCount: 0,
  bondCount: 0,
  ringCount: 0,
  smiles: '',
  valenceWarnings: [],
  stereo: { atomStereo: {}, bondStereo: {}, chiralAtomIds: [] },
};

interface MoleculePropertyCardProps {
  lang: Language;
  title: string;
  properties: MoleculeProperties;
  isMulti: boolean;
  stereoPrefs: MoleculeStereoPrefs;
  onToggleStereoPref: (field: keyof MoleculeStereoPrefs) => void;
  onFocusClick?: () => void;
}

const MoleculePropertyCard: React.FC<MoleculePropertyCardProps> = ({
  lang,
  title,
  properties,
  isMulti,
  stereoPrefs,
  onToggleStereoPref,
  onFocusClick,
}) => {
  const t = I18N[lang];
  const [copiedSmiles, setCopiedSmiles] = useState(false);
  const [copiedIupac, setCopiedIupac] = useState(false);
  const [copiedCas, setCopiedCas] = useState<string | null>(null);

  const [ro5Expanded, setRo5Expanded] = useState(false);
  const [ro5HoverPos, setRo5HoverPos] = useState<{ x: number; y: number } | null>(null);
  const [detailsExpanded, setDetailsExpanded] = useState(false);

  const [iupacResult, setIupacResult] = useState<IupacLookupResult | null>(null);
  const [iupacLoading, setIupacLoading] = useState(false);
  const [iupacError, setIupacError] = useState<string | null>(null);

  const [casResult, setCasResult] = useState<CasLookupResult | null>(null);
  const [casLoading, setCasLoading] = useState(false);
  const [casSearched, setCasSearched] = useState(false);
  const [casError, setCasError] = useState<string | null>(null);

  const activeSmilesRef = useRef<string>('');

  const ro5Rules = useMemo(
    () =>
      properties.lipinskiViolations !== undefined && properties.heavyAtomCount > 0
        ? evaluateLipinskiRules(properties)
        : [],
    [properties]
  );
  const violatedRules = useMemo(() => ro5Rules.filter((r) => !r.passed), [ro5Rules]);

  const ro5RuleLabel = (key: 'mw' | 'clogp' | 'hbd' | 'hba'): string => {
    if (key === 'mw') return t.ro5LabelMw;
    if (key === 'clogp') return t.ro5LabelClogp;
    if (key === 'hbd') return t.ro5LabelHbd;
    return t.ro5LabelHba;
  };

  useEffect(() => {
    const smi = properties.smiles.trim();
    activeSmilesRef.current = smi;
    setCasResult(null);
    setCasSearched(false);
    setCasError(null);
    setIupacLoading(false);
    setIupacError(null);

    if (!smi) {
      setIupacResult(null);
      return;
    }

    // Restore from in-session cache ONLY if the user previously clicked lookup for this exact SMILES;
    // NEVER send structures to external servers automatically.
    const cached = iupacCache.get(smi);
    if (cached) {
      setIupacResult(cached);
      const cachedCas = casCache.get(cached.iupacName);
      if (cachedCas) {
        setCasResult(cachedCas);
        setCasSearched(true);
      }
    } else {
      setIupacResult(null);
    }
  }, [properties.smiles]);

  const handleCopySmiles = async () => {
    if (!properties.smiles) return;
    try {
      await navigator.clipboard.writeText(properties.smiles);
      setCopiedSmiles(true);
      setTimeout(() => setCopiedSmiles(false), 1600);
    } catch {
      // Ignore
    }
  };

  const handleCopyIupac = async () => {
    if (!iupacResult?.iupacName) return;
    try {
      await navigator.clipboard.writeText(iupacResult.iupacName);
      setCopiedIupac(true);
      setTimeout(() => setCopiedIupac(false), 1600);
    } catch {
      // Ignore
    }
  };

  const handleCopyCas = async (cas: string) => {
    try {
      await navigator.clipboard.writeText(cas);
      setCopiedCas(cas);
      setTimeout(() => setCopiedCas((cur) => (cur === cas ? null : cur)), 1600);
    } catch {
      // Ignore
    }
  };

  const handleLookupIupacAndCas = async () => {
    const smi = properties.smiles.trim();
    if (!smi) return;

    // 1. Resolve IUPAC Name (from cache or external API on explicit click)
    let resolvedIupac = iupacCache.get(smi) ?? null;
    if (resolvedIupac) {
      setIupacResult(resolvedIupac);
      setIupacError(null);
    } else {
      setIupacLoading(true);
      setIupacError(null);
      try {
        const res = await fetchIupacNameForSmiles(smi);
        if (activeSmilesRef.current !== smi) return;
        iupacCache.set(smi, res);
        resolvedIupac = res;
        setIupacResult(res);
        setIupacError(null);
      } catch (err) {
        if (activeSmilesRef.current !== smi) return;
        setIupacResult(null);
        setIupacError(err instanceof Error ? err.message : t.iupacCannotGenerate);
        return;
      } finally {
        if (activeSmilesRef.current === smi) {
          setIupacLoading(false);
        }
      }
    }

    if (!resolvedIupac?.iupacName) return;

    // 2. Immediately resolve CAS No. as part of the same single-click lookup
    const name = resolvedIupac.iupacName;
    const cachedCas = casCache.get(name);
    if (cachedCas) {
      setCasResult(cachedCas);
      setCasSearched(true);
      setCasError(null);
      return;
    }

    setCasLoading(true);
    setCasError(null);
    try {
      const res = await fetchCasByIupacName(name, resolvedIupac.cid);
      if (activeSmilesRef.current !== smi) return;
      casCache.set(name, res);
      setCasResult(res);
      setCasSearched(true);
    } catch (err) {
      if (activeSmilesRef.current !== smi) return;
      setCasError(err instanceof Error ? err.message : t.casNoMatch);
    } finally {
      if (activeSmilesRef.current === smi) {
        setCasLoading(false);
      }
    }
  };

  const lookupBusy = iupacLoading || casLoading;
  const hasLookupOutput = Boolean(
    iupacLoading || iupacResult || iupacError || casLoading || casSearched || casError
  );

  const chiralCount = Object.keys(properties.stereo.atomStereo).length;
  const chiralCenterCount = properties.stereo.chiralAtomIds.length;
  const ezCount = Object.keys(properties.stereo.bondStereo).length;
  const hasAnyStereo = chiralCenterCount > 0 || ezCount > 0;

  const updateRo5CursorPos = (e: React.MouseEvent<HTMLButtonElement>) => {
    const tipWidth = 236;
    const tipHeight = violatedRules.length > 0 ? 74 + violatedRules.length * 22 : 78;
    const left = Math.max(12, Math.min(window.innerWidth - tipWidth - 12, e.clientX - tipWidth - 10));
    const top = Math.max(12, Math.min(window.innerHeight - tipHeight - 12, e.clientY + 14));
    setRo5HoverPos({ x: left, y: top });
  };

  return (
    <section className={`panel-card ${detailsExpanded ? 'is-details-open' : ''}`} data-mol-card>
      <div className="panel-card-header">
        {isMulti && onFocusClick ? (
          <button
            type="button"
            className="mol-card-title-btn"
            onClick={onFocusClick}
            title={t.molCardSelectTitle}
          >
            {title}
          </button>
        ) : (
          <span>{title}</span>
        )}
        {properties.lipinskiViolations !== undefined && properties.heavyAtomCount > 0 && (
          <button
            type="button"
            className={`badge badge-btn ${properties.lipinskiViolations === 0 ? 'badge-ok' : 'badge-warn'} ${ro5Expanded ? 'is-expanded' : ''}`}
            onMouseEnter={updateRo5CursorPos}
            onMouseMove={updateRo5CursorPos}
            onMouseLeave={() => setRo5HoverPos(null)}
            onClick={() => {
              setRo5Expanded((v) => !v);
              setRo5HoverPos(null);
            }}
            aria-expanded={ro5Expanded}
          >
            <span>
              {properties.lipinskiViolations === 0
                ? t.ro5Pass
                : t.ro5Violations(properties.lipinskiViolations)}
            </span>
            {ro5Expanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
          </button>
        )}
      </div>

      {/* Cursor-anchored Hover Popup explaining violated Ro5 items */}
      {ro5HoverPos && !ro5Expanded && ro5Rules.length > 0 && (
        <div
          className="ro5-hover-tooltip"
          style={{ left: `${ro5HoverPos.x}px`, top: `${ro5HoverPos.y}px` }}
          role="tooltip"
        >
          <div className="ro5-tooltip-title">
            {violatedRules.length > 0
              ? t.ro5TooltipViolations(violatedRules.length)
              : t.ro5TooltipAllPass}
          </div>
          {violatedRules.length > 0 ? (
            <ul className="ro5-tooltip-list">
              {violatedRules.map((r) => (
                <li key={r.key}>
                  <strong>{ro5RuleLabel(r.key)}</strong>: {r.valueText}{' '}
                  <span className="ro5-limit">{t.ro5Exceeds(r.limitText)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="ro5-tooltip-ok">
              MW ≤ 500 · cLogP ≤ 5.0 · HBD ≤ 5 · HBA ≤ 10
            </div>
          )}
          <div className="ro5-tooltip-hint">{t.ro5ClickHint}</div>
        </div>
      )}

      {/* Click-expanded Per-Criterion Pass/Fail Breakdown */}
      {ro5Expanded && ro5Rules.length > 0 && (
        <div className="ro5-detail-box">
          <div className="ro5-detail-header">
            <span>{t.ro5DetailTitle}</span>
            <span className="ro5-detail-summary">
              {ro5Rules.filter((r) => r.passed).length}/{ro5Rules.length} Pass
            </span>
          </div>
          <div className="ro5-detail-list">
            {ro5Rules.map((r) => (
              <div key={r.key} className={`ro5-row ${r.passed ? 'is-pass' : 'is-fail'}`}>
                <span className="ro5-row-label">{ro5RuleLabel(r.key)}</span>
                <span className="ro5-row-val mono">
                  {r.valueText} <span className="ro5-row-limit">({r.limitText})</span>
                </span>
                <span className={`ro5-pill ${r.passed ? 'ro5-pill-pass' : 'ro5-pill-fail'}`}>
                  {r.passed ? 'Pass' : 'Fail'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Compact Summary Hero (Formula & MW) — click to expand/collapse detailed properties below */}
      <button
        type="button"
        data-mol-expand-toggle
        className={`formula-hero formula-hero-toggle ${detailsExpanded ? 'is-open' : ''}`}
        onClick={() => setDetailsExpanded((v) => !v)}
        aria-expanded={detailsExpanded}
        title={detailsExpanded ? t.propsHideDetails : t.propsShowDetails}
      >
        <div className="formula-top">
          <div className="formula-value">{properties.formula}</div>
          {(chiralCount > 0 || ezCount > 0) && (
            <span className="stereo-chip" title={t.stereoChipTitle}>
              {chiralCount > 0 ? `R/S: ${chiralCount}` : ''}
              {chiralCount > 0 && ezCount > 0 ? ' · ' : ''}
              {ezCount > 0 ? `E/Z: ${ezCount}` : ''}
            </span>
          )}
        </div>
        <div className="mw-row">
          <div>
            <div className="metric-label">{t.mwLabel}</div>
            <div className="metric-value">
              {properties.molecularWeight > 0 ? `${properties.molecularWeight.toFixed(2)}` : '—'}
              {properties.molecularWeight > 0 && <span className="metric-unit"> g/mol</span>}
            </div>
          </div>
          <div>
            <div className="metric-label">{t.exactMassLabel}</div>
            <div className="metric-value mono">
              {properties.exactMass > 0 ? properties.exactMass.toFixed(4) : '—'}
            </div>
          </div>
        </div>
        <div className="formula-expand-bar">
          <span className="formula-expand-label">
            {detailsExpanded ? t.propsHideDetails : t.propsShowDetails}
          </span>
          {detailsExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </div>
      </button>

      {/* Expandable Detailed Section (Chiral/Stereo Controls, Stats Grid, Warnings, SMILES, IUPAC/CAS) */}
      {detailsExpanded && (
        <div className="mol-details-collapse" data-mol-details>
          {/* Per-Molecule Stereo Controls: independent R/S, E/Z, and * N개 buttons */}
          {hasAnyStereo && (
            <div className="chiral-center-bar">
              <div className="stereo-toggle-group">
                {chiralCount > 0 && (
                  <button
                    type="button"
                    data-rs-toggle
                    className={`rs-toggle-btn ${stereoPrefs.showRS ? 'active' : ''}`}
                    onClick={() => onToggleStereoPref('showRS')}
                    aria-pressed={stereoPrefs.showRS}
                    title={t.rsToggleTitle}
                  >
                    {stereoPrefs.showRS ? t.rsShowingBtn : t.rsShowBtn}
                  </button>
                )}
                {ezCount > 0 && (
                  <button
                    type="button"
                    data-ez-toggle
                    className={`ez-toggle-btn ${stereoPrefs.showEZ ? 'active' : ''}`}
                    onClick={() => onToggleStereoPref('showEZ')}
                    aria-pressed={stereoPrefs.showEZ}
                    title={t.ezToggleTitle}
                  >
                    {t.ezShowBtn}
                  </button>
                )}
              </div>
              {chiralCenterCount > 0 && (
                <button
                  type="button"
                  data-chiral-toggle
                  className={`chiral-toggle-btn ${stereoPrefs.showAsterisk ? 'active' : ''}`}
                  onClick={() => onToggleStereoPref('showAsterisk')}
                  aria-pressed={stereoPrefs.showAsterisk}
                  title={t.chiralToggleTooltip}
                >
                  <span className="chiral-star-glyph">*</span>
                  <span className="chiral-count-text">
                    {t.chiralCountBadge(chiralCenterCount)}
                  </span>
                </button>
              )}
            </div>
          )}

          <div className="stats-grid">
            <div className="stat-cell">
              <span className="stat-k">{t.statHeavy}</span>
              <span className="stat-v">{properties.heavyAtomCount}</span>
            </div>
            <div className="stat-cell">
              <span className="stat-k">{t.statBonds}</span>
              <span className="stat-v">{properties.bondCount}</span>
            </div>
            <div className="stat-cell">
              <span className="stat-k">{t.statRings}</span>
              <span className="stat-v">{properties.ringCount}</span>
            </div>
            <div className="stat-cell">
              <span className="stat-k">cLogP</span>
              <span className="stat-v">
                {properties.cLogP !== undefined ? properties.cLogP.toFixed(2) : '—'}
              </span>
            </div>
            <div className="stat-cell">
              <span className="stat-k">TPSA</span>
              <span className="stat-v">
                {properties.tpsa !== undefined ? properties.tpsa.toFixed(1) : '—'}
              </span>
            </div>
            <div className="stat-cell">
              <span className="stat-k">HBD/A</span>
              <span className="stat-v">
                {properties.hbd !== undefined && properties.hba !== undefined
                  ? `${properties.hbd}/${properties.hba}`
                  : '—'}
              </span>
            </div>
          </div>

          {properties.valenceWarnings.length > 0 && (
            <div className="warning-box">
              <AlertTriangle size={14} />
              <div>
                <strong>{t.valenceWarningTitle(properties.valenceWarnings.length)}</strong>
                <div className="warning-detail">{properties.valenceWarnings[0].message}</div>
              </div>
            </div>
          )}

      {/* Unified Isomeric SMILES + Manual IUPAC / CAS Lookup Card */}
      <div className="smiles-box" data-smiles-iupac-card>
        <div className="smiles-header">
          <span>Isomeric SMILES</span>
        </div>
        {properties.smiles ? (
          <button
            type="button"
            data-smiles-pill
            className="copy-pill-btn mono"
            onClick={handleCopySmiles}
            title={copiedSmiles ? t.copiedShort : t.copyShort}
          >
            <span className="copy-pill-icon">
              {copiedSmiles ? <Check size={12} /> : <Copy size={12} />}
            </span>
            <span className="copy-pill-text">{properties.smiles}</span>
          </button>
        ) : (
          <div className="iupac-muted">
            {lang === 'ko'
              ? '구조를 그리면 입체 SMILES가 자동 생성됩니다.'
              : 'Draw a structure to auto-generate Isomeric SMILES.'}
          </div>
        )}

        {/* Single Unified Manual IUPAC / CAS Lookup Button */}
        <div className="iupac-cas-footer">
          <button
            type="button"
            data-iupac-cas-btn
            className="mini-btn primary-mini cas-search-full-btn"
            onClick={handleLookupIupacAndCas}
            disabled={!properties.smiles || lookupBusy}
          >
            {lookupBusy ? <Loader2 size={12} className="spin" /> : <Search size={12} />}
            {lookupBusy ? t.iupacSearching : t.iupacLookupBtn}
          </button>
        </div>
        <div className="iupac-manual-hint">{t.iupacManualHint}</div>

        {/* Combined IUPAC Name + CAS No. Results (shown once user clicks IUPAC / CAS) */}
        {hasLookupOutput && (
          <div className="smiles-lookup-results" data-iupac-cas-results>
            <div className="lookup-section">
              <div className="smiles-header">
                <span>
                  IUPAC Name
                  {iupacResult?.source && <span className="source-tag">{iupacResult.source}</span>}
                </span>
              </div>
              <div className="iupac-text">
                {iupacLoading ? (
                  <span className="iupac-muted">
                    <Loader2 size={12} className="spin" /> {t.iupacGenerating}
                  </span>
                ) : iupacResult ? (
                  <button
                    type="button"
                    data-iupac-pill
                    className="copy-pill-btn"
                    onClick={handleCopyIupac}
                    title={copiedIupac ? t.copiedShort : t.copyShort}
                  >
                    <span className="copy-pill-icon">
                      {copiedIupac ? <Check size={12} /> : <Copy size={12} />}
                    </span>
                    <span className="copy-pill-text">{iupacResult.iupacName}</span>
                  </button>
                ) : iupacError ? (
                  <span className="iupac-muted">{t.iupacCannotGenerate}</span>
                ) : null}
              </div>
            </div>

            {(casLoading || casError || (casSearched && casResult)) && (
              <div className="cas-results" data-cas-results>
                <div className="cas-label">CAS No.</div>
                {casLoading ? (
                  <span className="iupac-muted">
                    <Loader2 size={11} className="spin" /> {t.iupacSearching}
                  </span>
                ) : casError ? (
                  <div className="cas-note">{casError}</div>
                ) : casResult && casResult.casNumbers.length > 0 ? (
                  <div className="cas-chips">
                    {casResult.casNumbers.map((cas) => (
                      <div key={cas} className="cas-chip-group">
                        <button
                          type="button"
                          className="cas-chip mono"
                          onClick={() => handleCopyCas(cas)}
                          title={t.casCopyTitle}
                        >
                          {copiedCas === cas ? <Check size={10} /> : <Copy size={10} />}
                          {cas}
                        </button>
                        <a
                          href={`https://commonchemistry.cas.org/detail?cas_rn=${encodeURIComponent(cas)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="cas-ext-link"
                          title={t.casPubchemTitle}
                        >
                          <ExternalLink size={10} />
                        </a>
                      </div>
                    ))}
                  </div>
                ) : casResult ? (
                  <div className="cas-note">
                    {t.casNoMatch}
                    {casResult.pubchemUrl && (
                      <>
                        {' '}
                        <a href={casResult.pubchemUrl} target="_blank" rel="noopener noreferrer">
                          PubChem
                        </a>
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        )}
      </div>
        </div>
      )}
    </section>
  );
};

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  lang,
  components,
  getMolStereoPrefs,
  onToggleMolStereoPref,
  onSelectComponent,
}) => {
  const t = I18N[lang];
  const isMulti = components.length > 1;

  return (
    <aside className="right-panel">
      {isMulti && (
        <div className="multi-mol-header">
          <span>{t.propsTitle}</span>
          <span className="multi-mol-count">
            {lang === 'ko' ? `총 ${components.length}개 분자` : `${components.length} Molecules`}
          </span>
        </div>
      )}

      {components.length === 0 ? (
        <MoleculePropertyCard
          lang={lang}
          title={t.propsTitle}
          properties={EMPTY_PROPS}
          isMulti={false}
          stereoPrefs={DEFAULT_STEREO_PREFS}
          onToggleStereoPref={() => {}}
        />
      ) : (
        components.map((entry) => (
          <MoleculePropertyCard
            lang={lang}
            key={`mol_${entry.index}_${entry.atomIds[0] ?? 'empty'}`}
            title={isMulti ? t.molCardTitle(entry.index) : t.propsTitle}
            properties={entry.properties}
            isMulti={isMulti}
            stereoPrefs={getMolStereoPrefs(entry.atomIds)}
            onToggleStereoPref={(field) => onToggleMolStereoPref(entry.atomIds, field)}
            onFocusClick={
              onSelectComponent
                ? () => onSelectComponent(entry.atomIds, entry.bondIds)
                : undefined
            }
          />
        ))
      )}

      {/* Persistent Local-Only Privacy Notice */}
      <div className="privacy-notice-card" data-privacy-notice>
        <div className="privacy-notice-head">
          <ShieldCheck size={14} className="privacy-shield-icon" />
          <span>{t.privacyNoticeTitle}</span>
        </div>
        <p className="privacy-notice-desc">{t.privacyNoticeDesc}</p>
        <p className="privacy-notice-ext">{t.privacyNoticeExternalNote}</p>
      </div>
    </aside>
  );
};
