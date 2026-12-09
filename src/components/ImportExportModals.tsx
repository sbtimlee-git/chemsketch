import React, { useRef, useState } from 'react';
import { Check, Copy, Download, FileUp, Image, Send, X } from 'lucide-react';
import { exportToPngBlob, exportToSvgString } from '../core/svgExport';
import { ExportPayload, MoleculeGraph } from '../core/types';

interface ImportModalProps {
  onClose: () => void;
  onImportSmiles: (smiles: string, name?: string) => void;
  onImportMolfile: (molText: string) => void;
  onImportJson: (jsonText: string) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  onClose,
  onImportSmiles,
  onImportMolfile,
  onImportJson,
}) => {
  const [tab, setTab] = useState<'smiles' | 'mol' | 'file'>('smiles');
  const [smilesInput, setSmilesInput] = useState('');
  const [molInput, setMolInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSmilesSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      onImportSmiles(smilesInput);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SMILES를 불러오지 못했습니다.');
    }
  };

  const handleMolSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      onImportMolfile(molInput);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'MOL/SDF 데이터를 불러오지 못했습니다.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.json')) {
        onImportJson(text);
      } else if (lower.endsWith('.smi') || lower.endsWith('.smiles')) {
        const firstLine = text.trim().split(/\r?\n/)[0] ?? '';
        const [smi, ...rest] = firstLine.split(/\s+/);
        onImportSmiles(smi, rest.join(' ') || file.name.replace(/\.[^.]+$/, ''));
      } else {
        onImportMolfile(text);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '파일을 읽지 못했습니다.');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>구조 불러오기 (Import)</h3>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-tabs">
          <button type="button" className={tab === 'smiles' ? 'active' : ''} onClick={() => setTab('smiles')}>
            SMILES 입력
          </button>
          <button type="button" className={tab === 'mol' ? 'active' : ''} onClick={() => setTab('mol')}>
            MOL / SDF 붙여넣기
          </button>
          <button type="button" className={tab === 'file' ? 'active' : ''} onClick={() => setTab('file')}>
            파일 업로드
          </button>
        </div>

        {error && <div className="modal-error">{error}</div>}

        {tab === 'smiles' && (
          <form onSubmit={handleSmilesSubmit} className="modal-body">
            <label className="field-label">SMILES 문자열 (자동 2D 좌표 배치)</label>
            <input
              type="text"
              className="text-input mono"
              placeholder="예: CC(=O)Oc1ccccc1C(=O)O"
              value={smilesInput}
              onChange={(e) => setSmilesInput(e.target.value)}
              autoFocus
            />
            <div className="quick-chips">
              <span>빠른 테스트:</span>
              <button type="button" onClick={() => setSmilesInput('CC(=O)Oc1ccccc1C(=O)O')}>
                Aspirin
              </button>
              <button type="button" onClick={() => setSmilesInput('Cn1cnc2c1c(=O)n(C)c(=O)n2C')}>
                Caffeine
              </button>
              <button type="button" onClick={() => setSmilesInput('CC(C)Cc1ccc(C(C)C(=O)O)cc1')}>
                Ibuprofen
              </button>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn-secondary" onClick={onClose}>
                취소
              </button>
              <button type="submit" className="btn-primary">
                불러오기
              </button>
            </div>
          </form>
        )}

        {tab === 'mol' && (
          <form onSubmit={handleMolSubmit} className="modal-body">
            <label className="field-label">MDL MOLfile (V2000/V3000) 또는 SDF 텍스트</label>
            <textarea
              className="textarea-input mono"
              rows={9}
              placeholder="MOLfile 또는 SDF 블록을 붙여넣으세요..."
              value={molInput}
              onChange={(e) => setMolInput(e.target.value)}
              autoFocus
            />
            <div className="modal-footer">
              <button type="button" className="btn-secondary" onClick={onClose}>
                취소
              </button>
              <button type="submit" className="btn-primary">
                불러오기
              </button>
            </div>
          </form>
        )}

        {tab === 'file' && (
          <div className="modal-body">
            <div
              className="upload-dropzone"
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp size={28} />
              <div>
                <strong>파일 선택 (.mol, .sdf, .smi, .json)</strong>
                <p>ChemDraw, RDKit, DockStudio에서 내보낸 구조 파일을 바로 불러옵니다.</p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".mol,.sdf,.smi,.smiles,.json,.txt"
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

interface ExportModalProps {
  graph: MoleculeGraph;
  payload: ExportPayload;
  useCpkColors: boolean;
  isEmbedded: boolean;
  onSendToHost?: () => void;
  onClose: () => void;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const ExportModal: React.FC<ExportModalProps> = ({
  graph,
  payload,
  useCpkColors,
  isEmbedded,
  onSendToHost,
  onClose,
}) => {
  const [format, setFormat] = useState<'smiles' | 'mol' | 'sdf' | 'json'>('smiles');
  const [copied, setCopied] = useState(false);
  const [transparentPng, setTransparentPng] = useState(false);

  const safeBaseName = (payload.name || 'molecule').replace(/[^a-zA-Z0-9_-]/g, '_');

  const currentText =
    format === 'smiles'
      ? payload.smiles
      : format === 'mol'
      ? payload.molfile
      : format === 'sdf'
      ? payload.sdf
      : payload.json;

  const currentExt = format === 'smiles' ? 'smi' : format;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore
    }
  };

  const handleDownloadText = () => {
    const blob = new Blob([currentText], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, `${safeBaseName}.${currentExt}`);
  };

  const handleDownloadSvg = () => {
    const svg = exportToSvgString(graph, { useCpkColors, transparent: transparentPng });
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    downloadBlob(blob, `${safeBaseName}.svg`);
  };

  const handleDownloadPng = async () => {
    const blob = await exportToPngBlob(graph, {
      useCpkColors,
      transparent: transparentPng,
      scale: 3,
    });
    downloadBlob(blob, `${safeBaseName}.png`);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>구조 내보내기 (Export)</h3>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="modal-tabs">
            <button type="button" className={format === 'smiles' ? 'active' : ''} onClick={() => setFormat('smiles')}>
              SMILES (.smi)
            </button>
            <button type="button" className={format === 'mol' ? 'active' : ''} onClick={() => setFormat('mol')}>
              MOLfile V2000 (.mol)
            </button>
            <button type="button" className={format === 'sdf' ? 'active' : ''} onClick={() => setFormat('sdf')}>
              SDF (.sdf)
            </button>
            <button type="button" className={format === 'json' ? 'active' : ''} onClick={() => setFormat('json')}>
              ChemSketch JSON
            </button>
          </div>

          <textarea className="textarea-input mono" rows={8} value={currentText} readOnly />

          <div className="export-actions-row">
            <button type="button" className="btn-secondary" onClick={handleCopy} disabled={!currentText}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? '클립보드 복사됨' : '텍스트 복사'}
            </button>
            <button type="button" className="btn-primary" onClick={handleDownloadText} disabled={!currentText}>
              <Download size={14} />
              .{currentExt} 다운로드
            </button>
            {isEmbedded && onSendToHost && (
              <button
                type="button"
                className="btn-accent"
                onClick={() => {
                  onSendToHost();
                  onClose();
                }}
              >
                <Send size={14} />
                DockStudio로 전송
              </button>
            )}
          </div>

          <div className="divider" />

          <div className="image-export-bar">
            <div className="image-export-left">
              <Image size={16} />
              <div>
                <strong>이미지 내보내기 (논문·보고서용)</strong>
                <label className="checkbox-inline">
                  <input
                    type="checkbox"
                    checked={transparentPng}
                    onChange={(e) => setTransparentPng(e.target.checked)}
                  />
                  투명 배경
                </label>
              </div>
            </div>
            <div className="image-export-btns">
              <button type="button" className="btn-secondary" onClick={handleDownloadSvg} disabled={graph.atoms.length === 0}>
                SVG 벡터
              </button>
              <button type="button" className="btn-secondary" onClick={handleDownloadPng} disabled={graph.atoms.length === 0}>
                PNG 고해상도 (3x)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
