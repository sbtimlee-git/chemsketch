import React, { useMemo, useState } from 'react';
import { Bug, Check, Copy, ExternalLink, Lightbulb, MessageSquare, ShieldCheck, X } from 'lucide-react';
import { I18N } from '../core/i18n';
import { Language } from '../core/types';

export type FeedbackCategory = 'bug' | 'feature' | 'ux';

export const GITHUB_REPO_URL = 'https://github.com/sbtimlee-git/chemsketch';
export const APP_VERSION = 'v1.0.0';

export interface FeedbackReportInput {
  category: FeedbackCategory;
  summary: string;
  description: string;
  includeSmiles: boolean;
  smiles?: string;
  atomCount: number;
  bondCount: number;
  lang: Language;
  userAgent: string;
  viewport: string;
}

export function buildFeedbackMarkdown(input: FeedbackReportInput): string {
  const catTag =
    input.category === 'bug'
      ? 'Bug Report'
      : input.category === 'feature'
      ? 'Feature Request'
      : 'UX Feedback';
  const lines: string[] = [
    `## [${catTag}] ${input.summary.trim() || '(No summary)'}`,
    '',
    '### Details',
    input.description.trim() || '_No additional description provided._',
    '',
    '### Environment',
    `- **App Version**: \`${APP_VERSION}\``,
    `- **Language**: \`${input.lang.toUpperCase()}\``,
    `- **Viewport**: \`${input.viewport}\``,
    `- **Canvas**: ${input.atomCount} atoms, ${input.bondCount} bonds`,
    `- **User-Agent**: \`${input.userAgent}\``,
  ];

  if (input.includeSmiles && input.smiles && input.smiles.trim()) {
    lines.push('', '### Attached Structure (Opt-in SMILES)', '```text', input.smiles.trim(), '```');
  }

  return lines.join('\n');
}

export function buildFeedbackIssueUrl(input: FeedbackReportInput): string {
  const prefix =
    input.category === 'bug' ? '[Bug]' : input.category === 'feature' ? '[Feature]' : '[UX]';
  const title = `${prefix} ${input.summary.trim() || (input.lang === 'ko' ? '사용자 피드백' : 'User Feedback')}`;
  const label =
    input.category === 'bug' ? 'bug' : input.category === 'feature' ? 'enhancement' : 'feedback';
  const body = buildFeedbackMarkdown(input);
  const params = new URLSearchParams({
    title,
    body,
    labels: label,
  });
  return `${GITHUB_REPO_URL}/issues/new?${params.toString()}`;
}

interface FeedbackModalProps {
  lang: Language;
  smiles: string;
  atomCount: number;
  bondCount: number;
  onClose: () => void;
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  lang,
  smiles,
  atomCount,
  bondCount,
  onClose,
}) => {
  const t = I18N[lang];
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  // Privacy-first default: NEVER attach chemical structures unless explicitly opted in
  const [includeSmiles, setIncludeSmiles] = useState(false);
  const [copied, setCopied] = useState(false);

  const envInfo = useMemo(() => {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown';
    const vp =
      typeof window !== 'undefined' ? `${window.innerWidth}×${window.innerHeight}` : 'unknown';
    return { ua, vp };
  }, []);

  const reportInput: FeedbackReportInput = {
    category,
    summary,
    description,
    includeSmiles: includeSmiles && Boolean(smiles.trim()),
    smiles,
    atomCount,
    bondCount,
    lang,
    userAgent: envInfo.ua,
    viewport: envInfo.vp,
  };

  const handleOpenGithub = () => {
    const url = buildFeedbackIssueUrl(reportInput);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleCopyReport = async () => {
    const md = buildFeedbackMarkdown(reportInput);
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div
        className="modal-card feedback-modal-card"
        data-feedback-modal
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h3>{t.feedbackModalTitle}</h3>
            <p className="feedback-subtitle">{t.feedbackModalSubtitle}</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body feedback-body">
          {/* Category Selector */}
          <div className="feedback-cat-row" role="radiogroup">
            <button
              type="button"
              data-feedback-cat="bug"
              className={`feedback-cat-btn ${category === 'bug' ? 'active' : ''}`}
              onClick={() => setCategory('bug')}
            >
              <Bug size={14} />
              <span>{t.feedbackCatBug}</span>
            </button>
            <button
              type="button"
              data-feedback-cat="feature"
              className={`feedback-cat-btn ${category === 'feature' ? 'active' : ''}`}
              onClick={() => setCategory('feature')}
            >
              <Lightbulb size={14} />
              <span>{t.feedbackCatFeature}</span>
            </button>
            <button
              type="button"
              data-feedback-cat="ux"
              className={`feedback-cat-btn ${category === 'ux' ? 'active' : ''}`}
              onClick={() => setCategory('ux')}
            >
              <MessageSquare size={14} />
              <span>{t.feedbackCatUx}</span>
            </button>
          </div>

          <label className="field-label">{t.feedbackSummaryLabel}</label>
          <input
            type="text"
            data-feedback-summary
            className="text-input"
            placeholder={t.feedbackSummaryPlaceholder}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            autoFocus
          />

          <label className="field-label">{t.feedbackDescLabel}</label>
          <textarea
            data-feedback-desc
            className="text-area feedback-textarea"
            rows={4}
            placeholder={t.feedbackDescPlaceholder}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          {/* Privacy-first Opt-in Structure Attachment */}
          <label className={`feedback-optin ${!smiles.trim() ? 'is-disabled' : ''}`}>
            <input
              type="checkbox"
              data-feedback-include-smiles
              checked={includeSmiles && Boolean(smiles.trim())}
              disabled={!smiles.trim()}
              onChange={(e) => setIncludeSmiles(e.target.checked)}
            />
            <div>
              <div className="feedback-optin-title">{t.feedbackIncludeSmiles}</div>
              <div className="feedback-optin-warn">
                <ShieldCheck size={12} />
                <span>{t.feedbackIncludeSmilesWarn}</span>
              </div>
            </div>
          </label>

          {/* Auto-collected Diagnostics Summary */}
          <div className="feedback-env-box">
            <div className="feedback-env-title">{t.feedbackEnvLabel}</div>
            <div className="feedback-env-meta mono">
              {APP_VERSION} · {lang.toUpperCase()} · {envInfo.vp} · {atomCount} atoms / {bondCount}{' '}
              bonds
            </div>
          </div>

          {/* Primary & Secondary Actions */}
          <div className="feedback-actions">
            <button
              type="button"
              data-feedback-copy-btn
              className="tool-chip feedback-copy-btn"
              onClick={handleCopyReport}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? t.feedbackCopied : t.feedbackCopyReport}</span>
            </button>
            <button
              type="button"
              data-feedback-github-btn
              className="primary-btn feedback-github-btn"
              onClick={handleOpenGithub}
            >
              <ExternalLink size={14} />
              <span>{t.feedbackSubmitGithub}</span>
            </button>
          </div>

          <div className="feedback-license-footer">
            <a
              href={`${GITHUB_REPO_URL}/blob/main/THIRD_PARTY_NOTICES.md`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t.feedbackOpenSourceNote}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
