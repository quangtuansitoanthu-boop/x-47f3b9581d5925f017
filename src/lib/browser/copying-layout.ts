import { maskParenthesizedNotes } from '../domain/practice/scripture-copying';
import type { TypedRun } from '../domain/practice/copying-typed-format';
import { copyingPageStarts } from '../domain/practice/copying-pages';
import { richCopyText } from './copying-rich-text';

const referenceRenders = new WeakMap<HTMLElement, { signature: string; length: number }>();

function appendInkText(target: HTMLElement, text: string, noteMask: string, italic = false): void {
  if (!noteMask.includes('\0')) {
    if (italic && target.tagName === 'STRONG') {
      const span = document.createElement('span');
      span.style.fontStyle = 'italic';
      span.textContent = text;
      target.append(span);
    } else {
      target.append(document.createTextNode(text));
    }
    return;
  }
  const appendPlain = (slice: string) => {
    if (!slice) return;
    if (italic && target.tagName === 'STRONG') {
      const span = document.createElement('span');
      span.style.fontStyle = 'italic';
      span.textContent = slice;
      target.append(span);
    } else {
      target.append(slice);
    }
  };
  let start = 0;
  for (const note of noteMask.matchAll(/\0+/gu)) {
    const left = note.index;
    const right = left + note[0].length;
    if (left > start) appendPlain(text.slice(start, left));
    const emphasis = document.createElement('em');
    emphasis.style.textTransform = 'none';
    if (italic) emphasis.style.fontStyle = 'italic';
    emphasis.textContent = text.slice(left, right);
    target.append(emphasis);
    start = right;
  }
  if (start < text.length) appendPlain(text.slice(start));
}

export function renderCopyRuns(target: HTMLElement, runs: TypedRun[], start = 0, end = Infinity): void {
  referenceRenders.delete(target);
  const fragment = document.createDocumentFragment();
  const manuscript = runs.map(run => run.text).join('');
  const noteMask = /[(（]/u.test(manuscript) ? maskParenthesizedNotes(manuscript, '\0') : '';
  let group: HTMLDivElement | undefined, previousLine = -1, offset = 0;
  let activeStrong: HTMLElement | undefined;
  let activeStrongUppercase = false;
  let lastAlign: TypedRun['align'] = runs[0]?.align ?? 'left';
  let pendingBreak = false;

  const ensurePlaceholder = (lineEl: HTMLDivElement) => {
    if (!lineEl.hasChildNodes()) {
      const br = document.createElement('br');
      br.dataset.copyPlaceholder = '';
      lineEl.append(br);
    }
  };

  const openGroup = (lineNumber: number, align: TypedRun['align'], isBreak: boolean) => {
    if (group) ensurePlaceholder(group);
    group = document.createElement('div');
    group.dataset.copyLine = String(lineNumber);
    group.style.textAlign = align;
    if (isBreak) group.dataset.copyBreak = '';
    fragment.append(group);
    previousLine = lineNumber;
    activeStrong = undefined;
    activeStrongUppercase = false;
  };

  const appendSegment = (run: TypedRun, segText: string, segNoteMask: string) => {
    if (!segText || !group) return;
    if (run.bold) {
      const upper = Boolean(run.uppercase);
      if (!activeStrong) {
        activeStrong = document.createElement('strong');
        if (upper) activeStrong.style.textTransform = 'uppercase';
        activeStrongUppercase = upper;
        group.append(activeStrong);
      }
      if (upper !== activeStrongUppercase) {
        if (upper) {
          const upperSpan = document.createElement('span');
          upperSpan.style.textTransform = 'uppercase';
          if (run.italic) upperSpan.style.fontStyle = 'italic';
          appendInkText(upperSpan, segText, segNoteMask, Boolean(run.italic));
          activeStrong.append(upperSpan);
        } else {
          const normalSpan = document.createElement('span');
          normalSpan.style.textTransform = 'none';
          if (run.italic) normalSpan.style.fontStyle = 'italic';
          appendInkText(normalSpan, segText, segNoteMask, Boolean(run.italic));
          activeStrong.append(normalSpan);
        }
      } else {
        appendInkText(activeStrong, segText, segNoteMask, Boolean(run.italic));
      }
    } else {
      activeStrong = undefined;
      const span = document.createElement('span');
      if (run.italic) span.style.fontStyle = 'italic';
      if (run.uppercase) span.style.textTransform = 'uppercase';
      appendInkText(span, segText, segNoteMask, Boolean(run.italic));
      group.append(span);
    }
  };

  for (const run of runs) {
    const left = Math.max(start, offset), right = Math.min(end, offset + run.text.length);
    const text = right > left ? run.text.slice(left - offset, right - offset) : '';
    offset += run.text.length;
    if (!text) continue;
    lastAlign = run.align;
    const segments = text.split('\n');
    let noteOffset = left;
    for (let segIndex = 0; segIndex < segments.length; segIndex++) {
      const segText = segments[segIndex];
      const segNoteMask = noteMask.slice(noteOffset, noteOffset + segText.length);
      noteOffset += segText.length + 1;
      if (segIndex === 0) {
        if (!group || previousLine !== run.line || pendingBreak) {
          openGroup(run.line, run.align, pendingBreak);
          pendingBreak = false;
        }
        appendSegment(run, segText, segNoteMask);
      } else {
        if (!group) openGroup(run.line, run.align, pendingBreak);
        pendingBreak = true;
        if (segIndex < segments.length - 1 || segText) {
          openGroup(run.line, run.align, true);
          pendingBreak = false;
          appendSegment(run, segText, segNoteMask);
        }
      }
    }
  }
  if (!group || pendingBreak) {
    if (group) ensurePlaceholder(group);
    const emptyLine = document.createElement('div');
    emptyLine.dataset.copyLine = String(previousLine + 1);
    emptyLine.style.textAlign = lastAlign;
    if (pendingBreak) emptyLine.dataset.copyBreak = '';
    const br = document.createElement('br');
    br.dataset.copyPlaceholder = '';
    emptyLine.append(br);
    fragment.append(emptyLine);
  }
  target.replaceChildren(fragment);
}

/** Check whether the live editor DOM already matches renderCopyRuns output without rebuilding nodes. */
export function domMatchesCopyRuns(target: HTMLElement, runs: TypedRun[]): boolean {
  const manuscript = runs.map(run => run.text).join('');
  if (/[(（]/u.test(manuscript) || richCopyText(target) !== manuscript) return false;
  type ExpectedChild = { tag: 'STRONG' | 'SPAN'; text: string; uppercase: boolean; italic: boolean };
  type ExpectedLine = { line: number; align: TypedRun['align']; isBreak: boolean; children: ExpectedChild[]; placeholderOnly?: boolean };
  const expectedLines: ExpectedLine[] = [];
  let current: ExpectedLine | undefined;
  let activeStrong: ExpectedChild | undefined;
  let activeStrongUppercase = false;
  let lastAlign: TypedRun['align'] = runs[0]?.align ?? 'left';
  let previousLine = -1;
  let pendingBreak = false;

  const openExpectedLine = (lineNumber: number, align: TypedRun['align'], isBreak: boolean) => {
    if (current && current.children.length === 0) current.placeholderOnly = true;
    current = { line: lineNumber, align, isBreak, children: [] };
    expectedLines.push(current);
    previousLine = lineNumber;
    activeStrong = undefined;
    activeStrongUppercase = false;
  };

  for (const run of runs) {
    if (!run.text) continue;
    lastAlign = run.align;
    const segments = run.text.split('\n');
    for (let segIndex = 0; segIndex < segments.length; segIndex++) {
      const segText = segments[segIndex];
      if (segIndex === 0) {
        if (!current || previousLine !== run.line || pendingBreak) {
          openExpectedLine(run.line, run.align, pendingBreak);
          pendingBreak = false;
        }
      } else {
        if (!current) openExpectedLine(run.line, run.align, pendingBreak);
        pendingBreak = true;
        if (segIndex < segments.length - 1 || segText) {
          openExpectedLine(run.line, run.align, true);
          pendingBreak = false;
        }
      }
      if (!segText || !current) continue;
      const upper = Boolean(run.uppercase);
      const italic = Boolean(run.italic);
      if (run.bold) {
        if (!activeStrong) {
          activeStrong = { tag: 'STRONG', text: '', uppercase: upper, italic: false };
          activeStrongUppercase = upper;
          current.children.push(activeStrong);
        }
        if (upper !== activeStrongUppercase || italic) return false;
        activeStrong.text += segText;
      } else {
        activeStrong = undefined;
        current.children.push({ tag: 'SPAN', text: segText, uppercase: upper, italic });
      }
    }
  }
  if (!current || pendingBreak) {
    if (current && current.children.length === 0) current.placeholderOnly = true;
    expectedLines.push({ line: previousLine + 1, align: lastAlign, isBreak: pendingBreak, children: [], placeholderOnly: true });
  } else if (current.children.length === 0) {
    current.placeholderOnly = true;
  }
  if (target.children.length !== expectedLines.length) return false;
  for (let i = 0; i < expectedLines.length; i++) {
    const el = target.children[i] as HTMLElement;
    const exp = expectedLines[i];
    if (el.tagName !== 'DIV' || el.dataset.copyLine !== String(exp.line) || el.style.textAlign !== exp.align) return false;
    if (el.hasAttribute('data-copy-break') !== exp.isBreak) return false;
    if (exp.placeholderOnly) {
      if (el.childNodes.length !== 1) return false;
      const br = el.firstChild;
      if (!(br instanceof HTMLBRElement) || !br.hasAttribute('data-copy-placeholder')) return false;
      continue;
    }
    if (el.childNodes.length !== exp.children.length) return false;
    for (let j = 0; j < exp.children.length; j++) {
      const node = el.childNodes[j] as HTMLElement;
      const childExp = exp.children[j];
      if (node.nodeType !== Node.ELEMENT_NODE || node.tagName !== childExp.tag) return false;
      if ((node.style.textTransform === 'uppercase') !== childExp.uppercase) return false;
      if ((node.style.fontStyle === 'italic') !== childExp.italic) return false;
      if (node.childNodes.length !== 1 || node.firstChild?.nodeType !== Node.TEXT_NODE) return false;
      if (node.firstChild.textContent !== childExp.text) return false;
    }
  }
  return true;
}

export function renderGhostRuns(target: HTMLElement, runs: TypedRun[], typedLength = 0): void {
  renderReferenceRuns(target, runs, typedLength, false);
}

/** Future glyphs reserve layout through CSS only; they never become editable/saved text. */
export function renderTracedCopyRuns(target: HTMLElement, runs: TypedRun[], typedLength: number): void {
  renderReferenceRuns(target, runs, typedLength, true);
}

/** Update only non-editable [data-copy-future] placeholders during IME composition so
 *  centered/justified line widths match the ghost underlay without touching live IME ranges. */
export function syncComposingFutureRuns(target: HTMLElement, runs: TypedRun[], typedLength: number): void {
  const futureByLine = new Map<number, Array<{ text: string; bold: boolean; uppercase?: true }>>();
  let offset = 0;
  for (const run of runs) {
    if (!run.text) continue;
    const length = Math.max(0, Math.min(run.text.length, typedLength - offset));
    if (length < run.text.length) {
      const list = futureByLine.get(run.line) ?? [];
      list.push({ text: run.text.slice(length), bold: run.bold, uppercase: run.uppercase });
      futureByLine.set(run.line, list);
    }
    offset += run.text.length;
  }
  for (const lineEl of target.querySelectorAll<HTMLElement>('[data-copy-line]')) {
    const lineNum = Number(lineEl.dataset.copyLine);
    const desired = futureByLine.get(lineNum) ?? [];
    const existing = Array.from(lineEl.querySelectorAll<HTMLElement>(':scope > [data-copy-future]'));
    for (let i = 0; i < Math.max(desired.length, existing.length); i++) {
      const spec = desired[i];
      const node = existing[i];
      if (!spec) {
        node?.remove();
      } else if (node && node.tagName === (spec.bold ? 'STRONG' : 'SPAN')) {
        if (node.dataset.copyFuture !== spec.text) node.dataset.copyFuture = spec.text;
        node.style.textTransform = spec.uppercase ? 'uppercase' : '';
      } else {
        const replacement = document.createElement(spec.bold ? 'strong' : 'span');
        if (spec.uppercase) replacement.style.textTransform = 'uppercase';
        replacement.dataset.copyFuture = spec.text;
        replacement.setAttribute('contenteditable', 'false');
        replacement.setAttribute('aria-hidden', 'true');
        if (node) node.replaceWith(replacement);
        else lineEl.append(replacement);
      }
    }
  }
}

const referenceRunCache = new WeakMap<readonly TypedRun[], { signature: string; fullText: string }>();

function getRunsCacheEntry(runs: readonly TypedRun[]): { signature: string; fullText: string } {
  const cached = referenceRunCache.get(runs);
  if (cached) return cached;
  const model: TypedRun[] = [];
  let fullText = '';
  for (const run of runs) {
    fullText += run.text;
    const last = model[model.length - 1];
    if (last && last.line === run.line && last.bold === run.bold && last.align === run.align
      && last.italic === run.italic && last.uppercase === run.uppercase) last.text += run.text;
    else model.push({ ...run });
  }
  const entry = { signature: JSON.stringify(model), fullText };
  referenceRunCache.set(runs, entry);
  return entry;
}

function expandNoteBoundary(fullText: string, left: number, right: number): [number, number] {
  let depth = 0;
  let lastOpenAt = -1;
  for (let i = 0; i < left; i++) {
    const ch = fullText[i];
    if (ch === '(' || ch === '（') {
      if (depth === 0) lastOpenAt = i;
      depth++;
    } else if (ch === ')' || ch === '）') {
      depth = Math.max(0, depth - 1);
      if (depth === 0) lastOpenAt = -1;
    }
  }
  const touchedParen = /[()（）]/u.test(fullText.slice(left, right));
  if (depth === 0 && !touchedParen) return [left, right];
  const nextLeft = depth > 0 && lastOpenAt >= 0 ? lastOpenAt : left;
  let nextRight = right;
  let scanDepth = depth;
  for (let i = left; i < fullText.length; i++) {
    const ch = fullText[i];
    if (ch === '(' || ch === '（') scanDepth++;
    else if (ch === ')' || ch === '）') scanDepth = Math.max(0, scanDepth - 1);
    if (i >= right && scanDepth === 0) {
      nextRight = i + 1;
      break;
    }
    if (i >= right && i === fullText.length - 1) nextRight = fullText.length;
  }
  return [nextLeft, nextRight];
}

function renderReferenceRuns(target: HTMLElement, runs: TypedRun[], typedLength: number, ink: boolean): void {
  const { signature: baseSignature, fullText } = getRunsCacheEntry(runs);
  const signature = `${ink ? '1' : '0'}:${baseSignature}`;
  const previous = referenceRenders.get(target);
  const groups = new Map(Array.from(target.children, child => [(child as HTMLElement).dataset.copyLine, child]));
  const lines = new Set(runs.filter(run => run.text).map(run => String(run.line)));
  // Chỉ thay đoạn chứa phần chữ vừa đổi (mở rộng đúng phạm vi ngoặc đơn nếu gõ chạm ngoặc); các đoạn khác giữ nguyên DOM và vị trí.
  const partial = previous?.signature === signature && groups.size === lines.size
    && target.childNodes.length === groups.size && [...lines].every(line => groups.has(line));
  const changed = new Set<number>();
  if (partial) {
    const rawLeft = Math.min(previous.length, typedLength), rawRight = Math.max(previous.length, typedLength);
    const [left, right] = expandNoteBoundary(fullText, rawLeft, rawRight);
    let position = 0;
    for (const run of runs) {
      if (position <= right && position + run.text.length >= left) changed.add(run.line);
      position += run.text.length;
    }
  }
  const fragment = document.createDocumentFragment();
  const manuscript = typedLength ? fullText.slice(0, typedLength) : '';
  const noteMask = /[(（]/u.test(manuscript) ? maskParenthesizedNotes(manuscript, '\0') : '';
  let group: HTMLDivElement | undefined, previousLine = -1, offset = 0;
  for (const run of runs) {
    if (!run.text) continue;
    if (partial && !changed.has(run.line)) { offset += run.text.length; continue; }
    if (!group || previousLine !== run.line) {
      group = document.createElement('div'); group.dataset.copyLine = String(run.line);
      group.style.textAlign = run.align; fragment.append(group); previousLine = run.line;
    }
    const length = Math.max(0, Math.min(run.text.length, typedLength - offset));
    const nextParagraph = ink && typedLength > 0 && offset === typedLength
      && /\n[ \t]*$/u.test(manuscript) && !group.hasChildNodes();
    if (length || (ink && offset === 0) || nextParagraph) {
      const typed = document.createElement(run.bold ? 'strong' : 'span');
      if (run.uppercase) typed.style.textTransform = 'uppercase';
      const text = run.text.slice(0, length);
      appendInkText(typed, text, noteMask.slice(offset, offset + length));
      if (!ink) typed.style.visibility = 'hidden';
      else typed.dataset.copyTyped = '';
      if (nextParagraph) typed.dataset.copyParagraphStart = '';
      group.append(typed);
    }
    if (length < run.text.length) {
      const future = document.createElement(run.bold ? 'strong' : 'span');
      if (run.uppercase) future.style.textTransform = 'uppercase';
      if (ink) {
        future.dataset.copyFuture = run.text.slice(length);
        future.setAttribute('contenteditable', 'false'); future.setAttribute('aria-hidden', 'true');
      } else future.textContent = run.text.slice(length);
      group.append(future);
    }
    offset += run.text.length;
  }
  if (partial) {
    for (const group of Array.from(fragment.children)) target.replaceChild(group, groups.get((group as HTMLElement).dataset.copyLine)!);
  } else target.replaceChildren(fragment);
  referenceRenders.set(target, { signature, length: typedLength });
}
/** Measure in a hidden sibling without moving focus or changing the saved text. */
export function measureCopyPages(editor: HTMLElement, text: string, runs: TypedRun[]): number[] {
  if (!text || !editor.clientWidth || !editor.clientHeight) return [0];
  const style = getComputedStyle(editor), line = parseFloat(style.lineHeight) || 36;
  const padding = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
  // Tiny keyboard/landscape viewports use internal scrolling until there is room
  // for a writing page; never create hundreds of one-word pages.
  if (editor.clientHeight - padding < line * 2) return [0];
  const mirror = editor.cloneNode(false) as HTMLElement;
  mirror.removeAttribute('id'); mirror.removeAttribute('tabindex');
  mirror.setAttribute('aria-hidden', 'true'); mirror.setAttribute('contenteditable', 'false');
  Object.assign(mirror.style, { position: 'fixed', left: '-100000px', top: '0', visibility: 'hidden',
    pointerEvents: 'none', width: editor.clientWidth + 'px', height: 'auto', minHeight: '0',
    maxHeight: 'none', flex: 'none', overflow: 'visible', boxSizing: 'border-box', fontSize: style.fontSize });
  editor.parentElement!.append(mirror);
  try {
    const maximum = editor.clientHeight - Math.min(line, editor.clientHeight / 6);
    return copyingPageStarts(text, (start, end) => {
      renderCopyRuns(mirror, runs, start, end);
      return mirror.getBoundingClientRect().height <= maximum + 1;
    });
  } finally { mirror.remove(); }
}
