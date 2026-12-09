import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, Expand, ExternalLink, Loader2, Search } from 'lucide-react';
import { CasLookupResult, fetchCasByIupacName, fetchIupacNameForSmiles, IupacLookupResult } from '../core/chemEngine';
import { getElementInfo, QUICK_ELEMENTS } from '../core/elements';
import { FUNCTIONAL_GROUP_LIST } from '../core/functionalGroups';
import { MEDCHEM_SCAFFOLD_LIST, RING_TEMPLATES } from '../core/geometry';
import { MoleculeProperties, RingTemplateId, ToolType } from '../core/types';
import { RingIcon } from './ToolIcons';

interface PropertiesPanelProps {
  properties: MoleculeProperties;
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

const iupacCache = new Map<string, IupacLookupResult>();
const casCache = new Map<string, CasLookupResult>();

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  properties,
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
  const [copiedSmiles, setCopiedSmiles] = useState(false);
  const [copiedIupac, setCopiedIupac] = useState(false);
  const [copiedCas, setCopiedCas] = useState<string | null>(null);

  const [iupacResult, setIupacResult] = useState<IupacLookupResult | null>(null);
  const [iupacLoading, setIupacLoading] = useState(false);
  const [iupacError, setIupacError] = useState<string | null>(null);

  const [casResult, setCasResult] = useState<CasLookupResult | null>(null);
  const [casLoading, setCasLoading] = useState(false);
  const [casSearched, setCasSearched] = useState(false);
  const [casError, setCasError] = useState<string | null>(null);

  const activeSmilesRef = useRef<string>('');

  // Auto-generate IUPAC Name (debounced) whenever the drawn structure's isomeric SMILES changes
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
  const ezCount = Object.keys(properties.stereo.bondStereo).length;

  return (
    <aside className="right-panel">
      {/* Section 1: Molecular Properties & MW */}
      <section className="panel-card">
        <div className="panel-card-header">
          <span>분자 특성 (Properties)</span>
          {properties.lipinskiViolations !== undefined && properties.heavyAtomCount > 0 && (
            <span
              className={`badge ${properties.lipinskiViolations === 0 ? 'badge-ok' : 'badge-warn'}`}
              title="Lipinski Rule of 5 (MW ≤ 500, cLogP ≤ 5, HBD ≤ 5, HBA ≤ 10)"
            >
              Ro5: {properties.lipinskiViolations === 0 ? 'Pass' : `${properties.lipinskiViolations} 위반`}
            </span>
          )}
        </div>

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

      {/* Section 2: Quick Atom Palette */}
      <section className="panel-card">
        <div className="panel-card-header">
          <span>원자 (Atoms)</span>
          <span className="hint-chip">호버 + 키보드 입력</span>
        </div>
        <div className="atom-grid">
          {QUICK_ELEMENTS.map((el) => {
            const info = getElementInfo(el);
            const active = activeTool === 'atom' && selectedElement === el;
            return (
              <button
                key={el}
                type="button"
                className={`atom-btn ${active ? 'active' : ''}`}
                style={{ '--atom-color': info.cpkColor } as React.CSSProperties}
                onClick={() => onSelectElement(el)}
                title={`${info.name} (${el}) — 원자에 마우스 올리고 '${el}' 키`}
              >
                <span className="atom-symbol">{el}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 3: Functional Groups (Superatoms) */}
      <section className="panel-card">
        <div className="panel-card-header">
          <span>작용기 (Functional Groups)</span>
          {hasSuperatoms && (
            <button
              type="button"
              className="mini-btn"
              onClick={onExpandAllGroups}
              title="모든 작용기 약어를 개별 원자로 펼치기"
            >
              <Expand size={12} />
              구조 펼치기
            </button>
          )}
        </div>
        <div className="group-grid">
          {FUNCTIONAL_GROUP_LIST.map((grp) => {
            const active = activeTool === 'group' && selectedGroup === grp.id;
            return (
              <button
                key={grp.id}
                type="button"
                className={`group-btn ${active ? 'active' : ''}`}
                onClick={() => onSelectGroup(grp.id)}
                title={`${grp.description} — 클릭 후 원자/빈 공간에 배치`}
              >
                {grp.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 4: MedChem Heterocycle Scaffolds */}
      <section className="panel-card">
        <div className="panel-card-header">
          <span>헤테로고리 스캐폴드 (MedChem)</span>
          <span className="hint-chip">축합 지원</span>
        </div>
        <div className="scaffold-grid">
          {MEDCHEM_SCAFFOLD_LIST.map((sid) => {
            const info = RING_TEMPLATES[sid];
            const active = activeTool === 'ring' && selectedRing === sid;
            return (
              <button
                key={sid}
                type="button"
                className={`scaffold-btn ${active ? 'active' : ''}`}
                onClick={() => onSelectScaffold(sid)}
                title={`${info.label} — 빈 공간 배치 또는 기존 결합에 축합`}
              >
                <RingIcon id={sid} />
                <span>{info.label.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>
      </section>
    </aside>
  );
};
