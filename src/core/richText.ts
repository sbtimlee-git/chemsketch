export type ScriptStyle = 'normal' | 'sup' | 'sub';

export interface RichTextRun {
  text: string;
  bold: boolean;
  italic: boolean;
  script: ScriptStyle;
}

export type RichTextLine = RichTextRun[];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function unescapeHtml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/**
 * Strip supported inline rich-text tags (<b>, <i>, <sup>, <sub>) and unescape entities
 * to get plain visible text for hit-testing and width estimation.
 */
export function stripRichTextTags(richText: string): string {
  return unescapeHtml(richText.replace(/<\/?(?:b|i|sup|sub)>/gi, ''));
}

/**
 * Parse canonical rich-text markup (`<b>`, `<i>`, `<sup>`, `<sub>` + `\n`) into lines of styled runs.
 * Backward compatible with plain text strings (escaped entities or raw text without tags).
 */
export function parseRichTextLines(
  richText: string,
  baseBold = false,
  baseItalic = false
): RichTextLine[] {
  const normalized = richText.replace(/\r\n/g, '\n');
  const rawLines = normalized.split('\n');
  const result: RichTextLine[] = [];

  // Track active formatting across lines
  let boldDepth = 0;
  let italicDepth = 0;
  let supDepth = 0;
  let subDepth = 0;

  const tokenRegex = /(<\/?(?:b|i|sup|sub)>)/gi;

  for (const rawLine of rawLines) {
    const runs: RichTextRun[] = [];
    const tokens = rawLine.split(tokenRegex);
    for (const tok of tokens) {
      if (!tok) continue;
      const lower = tok.toLowerCase();
      if (lower === '<b>') {
        boldDepth++;
        continue;
      }
      if (lower === '</b>') {
        boldDepth = Math.max(0, boldDepth - 1);
        continue;
      }
      if (lower === '<i>') {
        italicDepth++;
        continue;
      }
      if (lower === '</i>') {
        italicDepth = Math.max(0, italicDepth - 1);
        continue;
      }
      if (lower === '<sup>') {
        supDepth++;
        continue;
      }
      if (lower === '</sup>') {
        supDepth = Math.max(0, supDepth - 1);
        continue;
      }
      if (lower === '<sub>') {
        subDepth++;
        continue;
      }
      if (lower === '</sub>') {
        subDepth = Math.max(0, subDepth - 1);
        continue;
      }

      const decoded = unescapeHtml(tok);
      if (!decoded) continue;
      const script: ScriptStyle = supDepth > 0 ? 'sup' : subDepth > 0 ? 'sub' : 'normal';
      const bold = baseBold || boldDepth > 0;
      const italic = baseItalic || italicDepth > 0;
      const prev = runs[runs.length - 1];
      if (prev && prev.bold === bold && prev.italic === italic && prev.script === script) {
        prev.text += decoded;
      } else {
        runs.push({ text: decoded, bold, italic, script });
      }
    }
    result.push(runs);
  }

  return result;
}

/**
 * Safely convert canonical rich text into sanitized HTML for initializing a contentEditable editor.
 */
export function richTextToSafeHtml(richText: string): string {
  const lines = parseRichTextLines(richText);
  return lines
    .map((runs) =>
      runs
        .map((run) => {
          let html = escapeHtml(run.text);
          if (run.script === 'sup') html = `<sup>${html}</sup>`;
          else if (run.script === 'sub') html = `<sub>${html}</sub>`;
          if (run.italic) html = `<i>${html}</i>`;
          if (run.bold) html = `<b>${html}</b>`;
          return html;
        })
        .join('')
    )
    .join('<br>');
}

/**
 * Serialize a contentEditable element's DOM tree into clean, sanitized canonical rich text
 * containing only `\n`, `<b>`, `<i>`, `<sup>`, `<sub>`, and escaped entities.
 */
export function serializeEditableToRichText(root: HTMLElement): string {
  const walk = (
    node: Node,
    state: { bold: boolean; italic: boolean; script: ScriptStyle }
  ): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      const raw = (node.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
      if (!raw) return '';
      let out = escapeHtml(raw);
      if (state.script === 'sup') out = `<sup>${out}</sup>`;
      else if (state.script === 'sub') out = `<sub>${out}</sub>`;
      if (state.italic) out = `<i>${out}</i>`;
      if (state.bold) out = `<b>${out}</b>`;
      return out;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'br') return '\n';

    const nextState = { ...state };
    if (tag === 'b' || tag === 'strong') nextState.bold = true;
    if (tag === 'i' || tag === 'em') nextState.italic = true;
    if (tag === 'sup') nextState.script = 'sup';
    if (tag === 'sub') nextState.script = 'sub';

    // Also inspect inline styles browsers may insert via execCommand
    const fw = el.style?.fontWeight;
    if (fw === 'bold' || (fw && Number(fw) >= 600)) nextState.bold = true;
    if (el.style?.fontStyle === 'italic') nextState.italic = true;
    if (el.style?.verticalAlign === 'super') nextState.script = 'sup';
    if (el.style?.verticalAlign === 'sub') nextState.script = 'sub';

    const isBlock = tag === 'div' || tag === 'p';
    let inner = '';
    const children = Array.from(el.childNodes);
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      // Ignore trailing synthetic <br> inside an empty block div
      if (
        isBlock &&
        i === children.length - 1 &&
        child.nodeType === Node.ELEMENT_NODE &&
        (child as HTMLElement).tagName.toLowerCase() === 'br' &&
        children.length > 1
      ) {
        continue;
      }
      inner += walk(child, nextState);
    }

    if (isBlock && el !== root && el.previousSibling) {
      return `\n${inner}`;
    }
    return inner;
  };

  let raw = '';
  const topChildren = Array.from(root.childNodes);
  for (let i = 0; i < topChildren.length; i++) {
    const child = topChildren[i];
    // Browser often leaves a trailing <br> at the very end of contentEditable
    if (
      i === topChildren.length - 1 &&
      child.nodeType === Node.ELEMENT_NODE &&
      (child as HTMLElement).tagName.toLowerCase() === 'br'
    ) {
      continue;
    }
    raw += walk(child, { bold: false, italic: false, script: 'normal' });
  }

  // Collapse adjacent identical tags for clean storage
  return raw
    .replace(/<\/b><b>/g, '')
    .replace(/<\/i><i>/g, '')
    .replace(/<\/sup><sup>/g, '')
    .replace(/<\/sub><sub>/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/^\n+|\n+$/g, '');
}

/**
 * Compute per-run SVG `<tspan>` baseline shift deltas (`dy`) so superscripts and subscripts
 * render identically across all browsers, SVG exports, and PowerPoint imports.
 */
export function computeRichLineTspans(
  runs: RichTextRun[],
  fontSize: number
): Array<{
  text: string;
  bold: boolean;
  italic: boolean;
  fontSize: number;
  dy: number;
}> {
  let prevShift = 0;
  return runs.map((run) => {
    const targetShift =
      run.script === 'sup'
        ? -fontSize * 0.34
        : run.script === 'sub'
        ? fontSize * 0.25
        : 0;
    const dy = targetShift - prevShift;
    prevShift = targetShift;
    return {
      text: run.text,
      bold: run.bold,
      italic: run.italic,
      fontSize: run.script === 'normal' ? fontSize : fontSize * 0.72,
      dy,
    };
  });
}

/**
 * Format chemical formula text into canonical rich text:
 * - Digits attached to chemical tokens (after letters, closing brackets, or digits) -> <sub>
 * - Charge/radical symbols (+, -, −, •, ·, ‡) attached at the end of tokens (not hyphens between
 *   letters like t-Bu, and not standalone operators surrounded by spaces like A + B) -> <sup>
 * Preserves existing <b>/<i> formatting and multiline line breaks.
 */
export function formatChemicalFormulaRichText(input: string): string {
  const lines = parseRichTextLines(input);
  const formattedLines = lines.map((runs) => {
    // Reconstruct plain line while preserving bold/italic per character
    const chars: Array<{ ch: string; bold: boolean; italic: boolean }> = [];
    for (const r of runs) {
      for (const ch of r.text) {
        chars.push({ ch, bold: r.bold, italic: r.italic });
      }
    }

    const n = chars.length;
    const styledRuns: RichTextRun[] = [];
    const isLetter = (c: string) => /[A-Za-z]/.test(c);
    const isDigit = (c: string) => /[0-9]/.test(c);
    const isCloseBracket = (c: string) => c === ')' || c === ']' || c === '}';
    const isChargeSymbol = (c: string) =>
      c === '+' || c === '-' || c === '\u2212' || c === '•' || c === '·' || c === '‡';

    let prevScript: ScriptStyle = 'normal';
    for (let i = 0; i < n; i++) {
      const { ch, bold, italic } = chars[i];
      const prevCh = i > 0 ? chars[i - 1].ch : '';
      const nextCh = i + 1 < n ? chars[i + 1].ch : '';

      let script: ScriptStyle = 'normal';
      if (isDigit(ch)) {
        // Keep leading stoichiometric numbers (at start or after whitespace, e.g. "2 H2O") normal,
        // and turn digits attached to chemical formulas/brackets/subscripts into subscript.
        if (
          prevCh &&
          (isLetter(prevCh) ||
            isCloseBracket(prevCh) ||
            (isDigit(prevCh) && prevScript === 'sub'))
        ) {
          script = 'sub';
        }
      } else if (isChargeSymbol(ch)) {
        // Keep standalone reaction "+" (preceded by space/start and followed by space/end)
        // and chemical hyphens between letters/digits like "t-Bu" or "cis-2-butene" normal.
        const isStandaloneOp = (!prevCh || /\s/.test(prevCh)) && (!nextCh || /\s/.test(nextCh));
        const isHyphen =
          ch === '-' &&
          Boolean(prevCh) &&
          Boolean(nextCh) &&
          (isLetter(prevCh) || isDigit(prevCh)) &&
          (isLetter(nextCh) || isDigit(nextCh));
        if (!isStandaloneOp && !isHyphen && prevCh && !/\s/.test(prevCh)) {
          script = 'sup';
        }
      }

      prevScript = script;
      const last = styledRuns[styledRuns.length - 1];
      if (last && last.bold === bold && last.italic === italic && last.script === script) {
        last.text += ch;
      } else {
        styledRuns.push({ text: ch, bold, italic, script });
      }
    }

    return styledRuns
      .map((run) => {
        let out = escapeHtml(run.text);
        if (run.script === 'sup') out = `<sup>${out}</sup>`;
        else if (run.script === 'sub') out = `<sub>${out}</sub>`;
        if (run.italic) out = `<i>${out}</i>`;
        if (run.bold) out = `<b>${out}</b>`;
        return out;
      })
      .join('')
      .replace(/<\/b><b>/g, '')
      .replace(/<\/i><i>/g, '')
      .replace(/<\/sup><sup>/g, '')
      .replace(/<\/sub><sub>/g, '');
  });

  return formattedLines.join('\n');
}
