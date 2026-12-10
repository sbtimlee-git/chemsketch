import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, ChevronUp, Copy, ExternalLink, Loader2, Search } from 'lucide-react';
import {
  CasLookupResult,
  evaluateLipinskiRules,
  fetchCasByIupacName,
  fetchIupacNameForSmiles,
  IupacLookupResult,
  MoleculeComponentEntry,
} from '../core/chemEngine';
import { MoleculeProperties } from '../core/types';

interface PropertiesPanelProps {
  components: MoleculeComponentEntry[];
  showChiralAsterisks: boolean;
  onToggleChiralAsterisks: () => void;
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
  title: string;
  properties: MoleculeProperties;
  isMulti: boolean;
  showChiralAsterisks: boolean;
  onToggleChiralAsterisks: () => void;
  onFocusClick?: () => void;
}

const MoleculePropertyCard: React.FC<MoleculePropertyCardProps> = ({
  title,
  properties,
  isMulti,
  showChiralAsterisks,
  onToggleChiralAsterisks,
  onFocusClick,
}) => {
  const [copiedSmiles, setCopiedSmiles] = useState(false);
  const [copiedIupac, setCopiedIupac] = useState(false);
  const [copiedCas, setCopiedCas] = useState<string | null>(null);

  const [ro5Expanded, setRo5Expanded] = useState(false);
  const [ro5HoverPos, setRo5HoverPos] = useState<{ x: number; y: number } | null>(null);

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

  useEffect(() => {
    const smi = properties.smiles.trim();
    activeSmilesRef.current = smi;
    setCasResult(null);
    setCasSearched(false);
    setCasError(null);

    if (!smi) {
      setIupacResult(null);
      setIupacLoading(false);
      setIupacError(null);
      return;
    }

    const cached = iupacCache.get(smi);
    if (cached) {
      setIupacResult(cached);
      setIupacLoading(false);
      setIupacError(null);
      const cachedCas = casCache.get(cached.iupacName);
      if (cachedCas) {
        setCasResult(cachedCas);
        setCasSearched(true);
      }
      return;
    }

    setIupacLoading(true);
    setIupacError(null);

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetchIupacNameForSmiles(smi);
        if (activeSmilesRef.current !== smi) return;
        iupacCache.set(smi, res);
        setIupacResult(res);
        setIupacError(null);
      } catch (err) {
        if (activeSmilesRef.current !== smi) return;
        setIupacResult(null);
        setIupacError(err instanceof Error ? err.message : 'IUPAC 이름을 불러오지 못했습니다.');
      } finally {
        if (activeSmilesRef.current === smi) {
          setIupacLoading(false);
        }
      }
    }, 650);

    return () => window.clearTimeout(timer);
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

  const handleSearchCas = async () => {
    if (!iupacResult?.iupacName) return;
    const name = iupacResult.iupacName;
    const cached = casCache.get(name);
    if (cached) {
      setCasResult(cached);
      setCasSearched(true);
      setCasError(null);
      return;
    }

    setCasLoading(true);
    setCasError(null);
    try {
      const res = await fetchCasByIupacName(name, iupacResult.cid);
      casCache.set(name, res);
      setCasResult(res);
      setCasSearched(true);
    } catch (err) {
      setCasError(err instanceof Error ? err.message : 'CAS 번호 검색에 실패했습니다.');
    } finally {
      setCasLoading(false);
    }
  };

  const chiralCount = Object.keys(properties.stereo.atomStereo).length;
  const chiralCenterCount = properties.stereo.chiralAtomIds.length;
  const ezCount = Object.keys(properties.stereo.bondStereo).length;

  const updateRo5CursorPos = (e: React.MouseEvent<HTMLButtonElement>) => {
    const tipWidth = 236;
    const tipHeight = violatedRules.length > 0 ? 74 + violatedRules.length * 22 : 78;
    const left = Math.max(12, Math.min(window.innerWidth - tipWidth - 12, e.clientX - tipWidth - 10));
    const top = Math.max(12, Math.min(window.innerHeight - tipHeight - 12, e.clientY + 14));
    setRo5HoverPos({ x: left, y: top });
  };

  return (
    <section className="panel-card">
      <div className="panel-card-header">
        {isMulti && onFocusClick ? (
          <button
            type="button"
            className="mol-card-title-btn"
            onClick={onFocusClick}
            title="클릭하여 캔버스에서 이 분자 선택"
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
              Ro5: {properties.lipinskiViolations === 0 ? 'Pass' : `${properties.lipinskiViolations} 위반`}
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
              ? `Lipinski Ro5 위반 항목 (${violatedRules.length}개)`
              : 'Lipinski Rule of 5 모두 통과'}
          </div>
          {violatedRules.length > 0 ? (
            <ul className="ro5-tooltip-list">
              {violatedRules.map((r) => (
                <li key={r.key}>
                  <strong>{r.label}</strong>: {r.valueText}{' '}
                  <span className="ro5-limit">(기준 {r.limitText} 초과)</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="ro5-tooltip-ok">
              MW ≤ 500 · cLogP ≤ 5.0 · HBD ≤ 5 · HBA ≤ 10
            </div>
          )}
          <div className="ro5-tooltip-hint">클릭하면 항목별 Pass / Fail 상세 보기</div>
        </div>
      )}

      {/* Click-expanded per-item Ro5 Pass/Fail checklist */}
      {ro5Expanded && ro5Rules.length > 0 && (
        <div className="ro5-breakdown">
          <div className="ro5-breakdown-header">
            <span>Lipinski Rule of 5 항목별 평가</span>
            <span className="ro5-summary">
              {ro5Rules.filter((r) => r.passed).length}/{ro5Rules.length} Pass
            </span>
          </div>
          <div className="ro5-rows">
            {ro5Rules.map((rule) => (
              <div key={rule.key} className={`ro5-row ${rule.passed ? 'is-pass' : 'is-fail'}`}>
                <span className="ro5-row-label">{rule.label}</span>
                <span className="ro5-row-val mono">
                  {rule.valueText} <span className="ro5-row-limit">({rule.limitText})</span>
                </span>
                <span className={`ro5-pill ${rule.passed ? 'ro5-pill-pass' : 'ro5-pill-fail'}`}>
                  {rule.passed ? 'Pass' : 'Fail'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="formula-hero">
        <div className="formula-top">
          <div className="formula-value">{properties.formula}</div>
          {(chiralCount > 0 || ezCount > 0) && (
            <span className="stereo-chip" title="IUPAC CIP 입체 중심 / E·Z 이중결합">
              {chiralCount > 0 ? `R/S: ${chiralCount}` : ''}
              {chiralCount > 0 && ezCount > 0 ? ' · ' : ''}
              {ezCount > 0 ? `E/Z: ${ezCount}` : ''}
            </span>
          )}
        </div>
        <div className="mw-row">
          <div>
            <div className="metric-label">분자량 (MW)</div>
            <div className="metric-value">
              {properties.molecularWeight > 0 ? `${properties.molecularWeight.toFixed(2)}` : '—'}
              {properties.molecularWeight > 0 && <span className="metric-unit"> g/mol</span>}
            </div>
          </div>
          <div>
            <div className="metric-label">정확 질량 (Exact)</div>
            <div className="metric-value mono">
              {properties.exactMass > 0 ? properties.exactMass.toFixed(4) : '—'}
            </div>
          </div>
        </div>
      </div>

      {chiralCenterCount > 0 && (
        <div className="chiral-center-bar">
          <div className="chiral-center-info">
            <span className="chiral-star-dot">*</span>
            <span>
              Chiral Center <strong>{chiralCenterCount}개</strong>
            </span>
          </div>
          <button
            type="button"
            className={`chiral-toggle-btn ${showChiralAsterisks ? 'active' : ''}`}
            onClick={onToggleChiralAsterisks}
            aria-pressed={showChiralAsterisks}
            title="캔버스의 모든 Chiral Center 옆에 별표(*) 표시 토글"
          >
            {showChiralAsterisks ? '* 표시 중' : '* 표시'}
          </button>
        </div>
      )}

      <div className="stats-grid">
        <div className="stat-cell">
          <span className="stat-k">Heavy</span>
          <span className="stat-v">{properties.heavyAtomCount}</span>
        </div>
        <div className="stat-cell">
          <span className="stat-k">결합</span>
          <span className="stat-v">{properties.bondCount}</span>
        </div>
        <div className="stat-cell">
          <span className="stat-k">고리</span>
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
            <strong>원자가 경고 ({properties.valenceWarnings.length})</strong>
            <div className="warning-detail">{properties.valenceWarnings[0].message}</div>
          </div>
        </div>
      )}

      {/* Isomeric SMILES */}
      <div className="smiles-box">
        <div className="smiles-header">
          <span>Isomeric SMILES</span>
          <button
            type="button"
            className="mini-btn"
            onClick={handleCopySmiles}
            disabled={!properties.smiles}
            title="입체 SMILES 복사"
          >
            {copiedSmiles ? <Check size={12} /> : <Copy size={12} />}
            {copiedSmiles ? '복사됨' : '복사'}
          </button>
        </div>
        <div className="smiles-text" title={properties.smiles}>
          {properties.smiles || '구조를 그리면 입체 SMILES가 자동 생성됩니다.'}
        </div>
      </div>

      {/* IUPAC Name & CAS Number Lookup */}
      <div className="iupac-box">
        <div className="smiles-header">
          <span>
            IUPAC Name
            {iupacResult?.source && <span className="source-tag">{iupacResult.source}</span>}
          </span>
          <div className="iupac-actions">
            <button
              type="button"
              className="mini-btn"
              onClick={handleCopyIupac}
              disabled={!iupacResult?.iupacName}
              title="IUPAC 이름 복사"
            >
              {copiedIupac ? <Check size={11} /> : <Copy size={11} />}
              {copiedIupac ? '복사됨' : '복사'}
            </button>
            <button
              type="button"
              className="mini-btn primary-mini"
              onClick={handleSearchCas}
              disabled={!iupacResult?.iupacName || casLoading}
              title="생성된 IUPAC 이름으로 CAS 번호 조회"
            >
              {casLoading ? <Loader2 size={11} className="spin" /> : <Search size={11} />}
              CAS 검색
            </button>
          </div>
        </div>

        <div className="iupac-text">
          {iupacLoading ? (
            <span className="iupac-muted">
              <Loader2 size={12} className="spin" /> IUPAC 이름 생성 중...
            </span>
          ) : iupacResult ? (
            iupacResult.iupacName
          ) : iupacError ? (
            <span className="iupac-muted">{iupacError}</span>
          ) : (
            <span className="iupac-muted">구조를 그리면 IUPAC 이름이 자동 생성됩니다.</span>
          )}
        </div>

        {casError && <div className="cas-note">{casError}</div>}

        {casSearched && casResult && (
          <div className="cas-results">
            <div className="cas-label">CAS No.</div>
            {casResult.casNumbers.length > 0 ? (
              <div className="cas-chips">
                {casResult.casNumbers.map((cas) => (
                  <div key={cas} className="cas-chip-group">
                    <button
                      type="button"
                      className="cas-chip mono"
                      onClick={() => handleCopyCas(cas)}
                      title="클릭하여 CAS 번호 복사"
                    >
                      {copiedCas === cas ? <Check size={10} /> : <Copy size={10} />}
                      {cas}
                    </button>
                    <a
                      href={`https://commonchemistry.cas.org/detail?cas_rn=${encodeURIComponent(cas)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="cas-ext-link"
                      title="CAS Common Chemistry에서 열기"
                    >
                      <ExternalLink size={10} />
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <div className="cas-note">
                등록된 CAS 번호가 없습니다.
                {casResult.pubchemUrl && (
                  <>
                    {' '}
                    <a href={casResult.pubchemUrl} target="_blank" rel="noopener noreferrer">
                      PubChem 보기
                    </a>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  components,
  showChiralAsterisks,
  onToggleChiralAsterisks,
  onSelectComponent,
}) => {
  const isMulti = components.length > 1;

  return (
    <aside className="right-panel">
      {isMulti && (
        <div className="multi-mol-header">
          <span>분자 특성 (Properties)</span>
          <span className="multi-mol-count">총 {components.length}개 분자</span>
        </div>
      )}

      {components.length === 0 ? (
        <MoleculePropertyCard
          title="분자 특성 (Properties)"
          properties={EMPTY_PROPS}
          isMulti={false}
          showChiralAsterisks={showChiralAsterisks}
          onToggleChiralAsterisks={onToggleChiralAsterisks}
        />
      ) : (
        components.map((entry) => (
          <MoleculePropertyCard
            key={`mol_${entry.index}_${entry.atomIds[0] ?? 'empty'}`}
            title={isMulti ? `분자 #${entry.index}` : '분자 특성 (Properties)'}
            properties={entry.properties}
            isMulti={isMulti}
            showChiralAsterisks={showChiralAsterisks}
            onToggleChiralAsterisks={onToggleChiralAsterisks}
            onFocusClick={
              onSelectComponent
                ? () => onSelectComponent(entry.atomIds, entry.bondIds)
                : undefined
            }
          />
        ))
      )}
    </aside>
  );
};
