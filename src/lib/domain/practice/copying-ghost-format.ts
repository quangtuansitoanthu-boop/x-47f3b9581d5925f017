import { hasOpenCopyNote, withoutCopyNotes } from './scripture-copying';
import type { CopySourceLine } from './copying-formatting';
import { copyingUppercaseParagraphs, formatTypedCopy, type TypedRun } from './copying-typed-format';

/** Convert canonical scripture sentences into styled runs for the ghost tracing underlay. */
export function formatGhostRuns(source: CopySourceLine[]): TypedRun[] {
  const runs: TypedRun[] = [];
  const uppercase = copyingUppercaseParagraphs(source);
  source.forEach((sentence, index) => {
    const line = sentence.paragraph ?? index;
    const previous = runs[runs.length - 1];
    if (previous && previous.line !== line && !previous.text.endsWith('\n') && !sentence.parts[0]?.text.startsWith('\n')) {
      runs.push({ ...previous, text: '\n' });
    }
    for (const part of sentence.parts) {
      if (!part.text) continue;
      const last = runs[runs.length - 1];
      if (last && last.bold === part.bold && last.line === line && last.align === sentence.align && last.uppercase === (uppercase.has(line) ? true : undefined)) {
        last.text += part.text;
      } else {
        runs.push({
          text: part.text,
          bold: part.bold,
          align: sentence.align,
          line,
          ...(uppercase.has(line) ? { uppercase: true as const } : {}),
        });
      }
    }
  });
  const sourceText = runs.map(run => run.text).join('');
  const masked = withoutCopyNotes(sourceText, '\0');
  if (masked === sourceText) return runs;
  // Trim spacing introduced around a removed note while retaining paragraph breaks.
  const omitted = new Set<number>();
  // A line occupied entirely by guidance must not leave a second separator.
  for (const match of masked.matchAll(/(^|\r?\n)[ \t\0]*\0[ \t\0]*(?=\r?\n|$)/gu)) {
    const paragraphEnd = match.index + match[0].length;
    const separator = masked.slice(paragraphEnd, paragraphEnd + 2).startsWith('\r\n') ? 2 : 1;
    let end = Math.min(masked.length, paragraphEnd + separator);
    const start = paragraphEnd === masked.length ? match.index : match.index + match[1].length;
    if (paragraphEnd < masked.length) {
      while (end < masked.length && /[ \t]/u.test(masked[end])) end++;
    }
    for (let index = start; index < end; index++) omitted.add(index);
  }
  for (const match of masked.matchAll(/\0+(?:[ \t]*\0+)*/gu)) {
    let start = match.index;
    let end = start + match[0].length;
    if (start === 0 || /\s/u.test(masked[start - 1])) {
      while (/[ \t]/u.test(masked[end] ?? '')) end++;
    }
    if (end === masked.length || /[.,!?;:…\r\n。！？]/u.test(masked[end])) {
      while (start > 0 && /[ \t]/u.test(masked[start - 1])) start--;
    }
    for (let index = start; index < end; index++) omitted.add(index);
  }
  let offset = 0;
  return runs.flatMap(run => {
    const text = run.text.split('').filter((_, index) => !omitted.has(offset + index)).join('');
    offset += run.text.length;
    return text ? [{ ...run, text }] : [];
  });
}

const traceWordKey = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/gu, 'd');

interface WordSpan { start: number; end: number; key: string }

function extractWordSpans(text: string): WordSpan[] {
  return [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map(match => ({
    start: match.index!,
    end: match.index! + match[0].length,
    key: traceWordKey(match[0]),
  }));
}

/** Match typed words against canonical word boundaries without drifting across lines or Telex lengths. */
function alignCanonicalWordEnd(canonical: string, typed: string): number | null {
  const cleanTyped = withoutCopyNotes(typed, ' ');
  const typedWords = extractWordSpans(cleanTyped);
  if (!typedWords.length) return null;
  const expected = extractWordSpans(canonical);
  if (!expected.length) return null;

  const endsWithSep = typedWords[typedWords.length - 1].end < typed.length;
  const completed = endsWithSep ? typedWords : typedWords.slice(0, -1);

  let lastExpIdx = -1;
  let matchedCount = 0;

  if (completed.length > 0) {
    let prefix = 0;
    while (prefix < expected.length && prefix < completed.length && expected[prefix].key === completed[prefix].key) prefix++;
    const keep = prefix > 16 ? prefix - 8 : 0;
    const expectedSub = keep > 0
      ? expected.slice(keep, Math.min(expected.length, keep + (completed.length - keep) + 96))
      : expected;
    const completedSub = keep > 0 ? completed.slice(keep) : completed;
    const E = expectedSub.length;
    const C = completedSub.length;
    const stride = C + 1;
    const dp = new Uint16Array((E + 1) * stride);
    for (let i = 0; i <= E; i++) dp[i * stride] = i;
    for (let j = 0; j <= C; j++) dp[j] = j;
    for (let i = 1; i <= E; i++) {
      for (let j = 1; j <= C; j++) {
        const match = expectedSub[i - 1].key === completedSub[j - 1].key;
        dp[i * stride + j] = Math.min(
          dp[(i - 1) * stride + j] + 1,
          dp[i * stride + (j - 1)] + 1,
          dp[(i - 1) * stride + (j - 1)] + (match ? 0 : 1),
        );
      }
    }
    let bestI = 1;
    let bestCost = dp[stride + C];
    for (let i = 2; i <= E; i++) {
      const cost = dp[i * stride + C];
      if (cost < bestCost || (cost === bestCost && Math.abs(i - C) < Math.abs(bestI - C))) {
        bestCost = cost;
        bestI = i;
      }
    }
    let i = bestI;
    let j = C;
    while (i > 0 && j > 0) {
      const cost = dp[i * stride + j];
      if (expectedSub[i - 1].key === completedSub[j - 1].key && cost === dp[(i - 1) * stride + (j - 1)]) {
        matchedCount++;
        i--;
        j--;
      } else if (cost === dp[(i - 1) * stride + (j - 1)] + 1) {
        i--;
        j--;
      } else if (cost === dp[(i - 1) * stride + j] + 1) {
        i--;
      } else {
        j--;
      }
    }
    matchedCount += keep;
    lastExpIdx = keep + bestI - 1;
  }

  if (endsWithSep) {
    if (matchedCount === 0) return null;
    const expEnd = expected[lastExpIdx].end;
    const typedTrail = cleanTyped.slice(typedWords[typedWords.length - 1].end);
    const nextStart = lastExpIdx + 1 < expected.length ? expected[lastExpIdx + 1].start : canonical.length;
    const gap = canonical.slice(expEnd, nextStart);
    if (/\r?\n$/u.test(typedTrail)) return nextStart;
    if (/\s$/u.test(typedTrail)) {
      const trailingGap = gap.match(/^[^\r\n]*?[ \t]+/u)?.[0] ?? gap;
      return expEnd + (/\r?\n/u.test(gap) ? gap.indexOf('\n') + 1 : trailingGap.length);
    }
    // User typed trailing punctuation without whitespace: consume matching punctuation in gap.
    const punctMatch = gap.match(/^[\p{P}]+/u)?.[0] ?? '';
    return expEnd + punctMatch.length;
  }

  const active = typedWords[typedWords.length - 1];
  const candidateIdx = lastExpIdx + 1;
  if (candidateIdx >= expected.length) return canonical.length;

  const aheadIdx = matchedCount > 0
    ? expected.findIndex((w, idx) => idx >= candidateIdx && idx < candidateIdx + 4 && w.key === active.key)
    : (active.key === expected[0].key ? 0 : -1);

  if (aheadIdx >= 0) return expected[aheadIdx].end;
  if (matchedCount === 0 && active.key[0] !== expected[0].key[0]) return null;

  const target = expected[candidateIdx];
  const targetLen = target.end - target.start;
  const typedLen = active.key.length;
  // Clamp active in-progress word (e.g. raw Telex "nghieepj" -> "NGHIỆP") so it never eats the next space/word.
  if (matchedCount === 0 && !target.key.startsWith(active.key) && active.key[0] !== target.key[0]) return null;
  const rawAdvance = Math.min(typed.slice(active.start, active.end).normalize('NFC').length, targetLen);
  const advance = Math.max(Math.min(typedLen, targetLen), rawAdvance);
  return target.start + Math.min(targetLen, advance);
}

/** Share raw draft glyph metrics with the ghost; this never grants tracing eligibility. */
export function alignGhostRuns(runs: TypedRun[], typed: string): TypedRun[] | null {
  const key = (text: string) => text.normalize('NFC').toLocaleLowerCase('vi');
  const canonical = runs.map(run => run.text).join('');
  const prefix = key(typed);
  if (!canonical) return typed ? null : runs;
  // Bản chép khớp mẫu dùng nguyên bố cục nguồn; không gán dấu mở câu
  // và thụt đầu dòng sang đoạn trước khi phần chữ đã chép dài thêm.
  if (canonical.startsWith(typed)) return runs;
  const sourceEnd = (text: string, normalizedLength: number) => {
    if (!normalizedLength) return 0;
    let end = 0;
    for (const character of text) {
      end += character.length;
      if (key(text.slice(0, end)).length >= normalizedLength) {
        while (end < text.length && /\p{M}/u.test(text[end])) end++;
        return end;
      }
    }
    return text.length;
  };
  const canonicalEnd = canonical.startsWith(typed)
    ? typed.length
    : (alignCanonicalWordEnd(canonical, typed) ?? sourceEnd(canonical, prefix.length));
  const source: CopySourceLine[] = runs.map(run => ({
    paragraph: run.line, align: run.align, parts: [{ text: run.text, bold: run.bold }],
  }));
  const uppercase = new Set(runs.filter(run => run.uppercase === true).map(run => run.line));
  // Raw Telex, notes and extra words have different lengths from the reference.
  // Assign whole words to source paragraphs; never split raw glyphs by source offsets.
  const ink = formatTypedCopy(source, typed).map(({ uppercase: _computed, ...run }) => ({
    ...run, ...(uppercase.has(run.line) ? { uppercase: true as const } : {}),
  }));
  return [...ink, ...clipGhostRuns(runs, canonicalEnd)];
}

/** Clip ghost runs to an active page range without altering line groupings or alignments. */
export function clipGhostRuns(runs: TypedRun[], start = 0, end = Infinity): TypedRun[] {
  let offset = 0;
  return runs.flatMap(run => {
    const left = Math.max(start, offset), right = Math.min(end, offset + run.text.length);
    const clipped = right > left ? [{ ...run, text: run.text.slice(left - offset, right - offset) }] : [];
    offset += run.text.length;
    return clipped;
  });
}

export interface GhostTraceInput {
  key?: string;
  inputType?: string;
  isBackspace?: boolean;
}

const normalizeChar = (s: string) =>
  s.normalize('NFD')
   .replace(/\p{M}/gu, '')
   .toLowerCase()
   .replace(/đ/g, 'd');

/**
 * Calculates the next typed text slice when tracing ghost text.
 * Only advances along the canonical scripture when the user types the matching character.
 */
export function nextGhostTraceText(
  canonical: string,
  current: string,
  input: GhostTraceInput
): string {
  if (input.isBackspace) {
    if (!current) return '';
    return current.slice(0, current.length - 1);
  }

  const currentLength = current.length;
  if (currentLength >= canonical.length) return canonical;

  const typedKey = input.key ?? '';
  if (!typedKey || typedKey === '\n' || input.inputType === 'insertParagraph' || input.inputType === 'insertLineBreak') {
    if (typedKey === '\n' || input.inputType === 'insertParagraph' || input.inputType === 'insertLineBreak') {
      const remaining = canonical.slice(currentLength);
      // Advance past optional trailing punctuation/spaces leading into the line break
      // so pressing Enter at the end of a sentence (e.g. "Phật.\n") moves cleanly to the next line.
      const lineBreakMatch = remaining.match(/^([ \t\p{P}]*\r?\n+[ \t]*)/u);
      if (lineBreakMatch && lineBreakMatch[0]) {
        return canonical.slice(0, currentLength + lineBreakMatch[0].length);
      }
      const match = remaining.match(/^(\r?\n|\s)+/u);
      if (match && match[0]) {
        return canonical.slice(0, currentLength + match[0].length);
      }
    }
    return current;
  }

  const remaining = canonical.slice(currentLength);
  const nextChar = remaining[0];

  // If user typed space or punctuation, advance cleanly
  const isPunctOrSpace = /^[\s\p{P}]/u;
  if (isPunctOrSpace.test(typedKey)) {
    if (typedKey === ' ' || typedKey === '\u00a0' || typedKey === '\t') {
      // Pressing Space at punctuation + whitespace/newline (e.g. ", " or ".\n") advances
      // past both so the next word starts cleanly without sticking to punctuation.
      const spaceAdvance = remaining.match(/^([\p{P}]+[ \t]*\r?\n+[ \t]*|[\p{P}]+[ \t]+|[ \t]*\r?\n+[ \t]*|[ \t]+)/u);
      if (spaceAdvance && spaceAdvance[0]) {
        return canonical.slice(0, currentLength + spaceAdvance[0].length);
      }
      if (isPunctOrSpace.test(nextChar)) {
        return canonical.slice(0, currentLength + 1);
      }
      return current;
    }
    if (isPunctOrSpace.test(nextChar)) {
      return canonical.slice(0, currentLength + 1);
    }
    return current;
  }

  // User typed a non-space/non-punctuation character (e.g. letter)
  // Check if immediate next character matches
  if (normalizeChar(nextChar) === normalizeChar(typedKey)) {
    return canonical.slice(0, currentLength + 1);
  }

  // If next character is punctuation or whitespace, skip over it if the following letter matches
  const skipMatch = remaining.match(/^([\s\p{P}]+)(.)/u);
  if (skipMatch) {
    const skipped = skipMatch[1];
    const targetChar = skipMatch[2];
    if (normalizeChar(targetChar) === normalizeChar(typedKey)) {
      return canonical.slice(0, currentLength + skipped.length + 1);
    }
  }

  return current;
}

export interface ReconcileGhostInputOptions {
  incoming?: string;
  inputType?: string;
  isBackspace?: boolean;
  preserveDraft?: boolean;
  autoAdvance?: boolean;
}

export interface ReconcileGhostResult {
  text: string;
  mismatch: boolean;
  expectedWord?: string;
}

export interface GhostTypingState {
  text: string;
  previousKey: string;
  modifiers: string[];
  completedWord?: string;
  autoSeparator?: string;
  ambiguousLead?: string;
}

/** Chỉ cắt phần đuôi ngắn để regex cuối chuỗi chạy O(1), tránh backtrack O(N²) trên phẩm kinh dài. */
function tailSlice(value: string, maxUnits = 96): string {
  return value.length <= maxUnits ? value : value.slice(-maxUnits);
}

/** Advance only live typing over the reference's separators; never rewrite a saved prefix. */
export function advanceGhostWord(canonical: string, current: string): string {
  if (!current || !canonical.startsWith(current) || !/[\p{L}\p{M}\p{N}]$/u.test(tailSlice(current, 16))) return current;
  const separator = canonical.slice(current.length).match(/^[\s\p{P}]+/u)?.[0] ?? '';
  return current + separator;
}

/** Trạng thái bàn phím chỉ tồn tại trong lượt gõ, không áp vào bản chép đã lưu. */
export function reconcileGhostTyping(
  canonical: string,
  current: string,
  options: ReconcileGhostInputOptions,
  previous?: GhostTypingState,
): ReconcileGhostResult & { state: GhostTypingState } {
  const incoming = options.incoming ?? '';
  const state: GhostTypingState = previous?.text === current
    ? previous : { text: current, previousKey: '', modifiers: [] };
  if (incoming.length === 1 && state.autoSeparator && /^[\s\p{P}]$/u.test(incoming)) {
    const matchIndex = incoming === '\n' && state.autoSeparator.includes('\n')
      ? state.autoSeparator.indexOf('\n')
      : /\s/u.test(incoming)
        ? state.autoSeparator.search(/\s/u)
        : state.autoSeparator.indexOf(incoming);
    if (matchIndex >= 0) {
      const remaining = state.autoSeparator.slice(matchIndex + 1);
      return {
        text: current,
        mismatch: false,
        state: {
          ...state,
          autoSeparator: remaining,
          ...(remaining ? {} : { completedWord: undefined }),
        },
      };
    }
  }
  const currentTail = tailSlice(current);
  const word = currentTail.match(/[\p{L}\p{M}]+$/u)?.[0] ?? state.completedWord ?? '';
  const withinCurrentWord = /[\p{L}\p{M}\p{N}]$/u.test(tailSlice(currentTail, 16));
  const key = incoming.toLowerCase();
  let modifier = '';
  const matchesNextChar = canonical.startsWith(current) && incoming.length === 1
    && normalizeChar(canonical[current.length] ?? '') === normalizeChar(incoming);
  // Chữ hợp lệ kế tiếp trong cùng từ phải được chép, kể cả khi trùng phím dấu.
  // Số đang có trong kinh mẫu phải được chép ngay, không bị nuốt thành dấu VNI của từ trước.
  const nextCharacterMatches = matchesNextChar && (withinCurrentWord || /^\d$/u.test(incoming)
    || traceWordKey(nextExpectedGhostWord(canonical, current.length)).length === 1);
  // Hai chữ đầu khớp từ kế tiếp phải đi cùng nhau; không nuốt cả hai thành dấu của từ trước.
  if (state.ambiguousLead && !withinCurrentWord && incoming.length === 1) {
    const combined = state.ambiguousLead + incoming;
    if (!reconcileGhostInput(canonical, current, { ...options, incoming: combined }).mismatch) {
      return reconcileGhostTyping(canonical, current, { ...options, incoming: combined }, { ...state, ambiguousLead: undefined });
    }
  }
  const decomposed = word.normalize('NFD');
  const lowerDecomposed = decomposed.toLowerCase();
  if (state.previousKey && incoming.length === 1 && word && !nextCharacterMatches) {
    const tones: Record<string, string> = { s: '\u0301', '1': '\u0301', f: '\u0300', '2': '\u0300', r: '\u0309', '3': '\u0309', x: '\u0303', '4': '\u0303', j: '\u0323', '5': '\u0323' };
    if (tones[key] && decomposed.includes(tones[key])) modifier = 'tone';
    else if ((key === 'd' || key === '9') && /đ/iu.test(word)) modifier = 'stroke';
    else if ((/^[aeo]$/u.test(key) && new RegExp(`${key}\\p{M}*\\u0302`, 'u').test(lowerDecomposed)) || (key === '6' && decomposed.includes('\u0302'))) modifier = 'circumflex';
    else if ((key === 'w' || key === '7') && decomposed.includes('\u031b')) modifier = 'horn';
    else if ((key === 'w' || key === '8') && decomposed.includes('\u0306')) modifier = 'breve';
  }
  if (modifier) {
    const maxCount = modifier === 'horn' ? (decomposed.match(/\u031b/gu)?.length ?? 1) : 1;
    const usedCount = state.modifiers.filter(item => item === modifier).length;
    if (usedCount < maxCount) {
      return {
        text: current,
        mismatch: false,
        state: {
          ...state,
          modifiers: [...state.modifiers, modifier],
          ambiguousLead: !withinCurrentWord && matchesNextChar ? incoming : undefined,
        },
      };
    }
    if (!(state.ambiguousLead && !withinCurrentWord && matchesNextChar)) {
      return { text: current, mismatch: true, expectedWord: nextExpectedGhostWord(canonical, current.length), state: { ...state, ambiguousLead: undefined } };
    }
  }
  if (current === canonical && incoming.trim()) return { text: current, mismatch: true, expectedWord: '', state };
  let result = reconcileGhostInput(canonical, current, options);
  if (result.mismatch && state.ambiguousLead && incoming.length === 1) {
    const retried = reconcileGhostInput(canonical, current, { ...options, incoming: state.ambiguousLead + incoming });
    if (!retried.mismatch) result = retried;
  }
  if (result.mismatch) return { ...result, state: { ...state, ambiguousLead: undefined } };
  // Xóa, dấu câu và ranh giới khoảng trắng đều kết thúc lượt phím bổ trợ.
  const nextWord = tailSlice(result.text).match(/[\p{L}\p{M}\p{N}]+$/u)?.[0] ?? '';
  if (!nextWord || /[\s\p{P}]$/u.test(tailSlice(incoming, 16)) || result.text === current) {
    return { ...result, state: { text: result.text, previousKey: '', modifiers: [] } };
  }
  const continued = incoming.length === 1 && word && nextWord.startsWith(word) && !/[\s\p{P}]/u.test(result.text.slice(current.length));
  const modifiers = continued ? [...state.modifiers] : [];
  const incomingLastWord = tailSlice(incoming).match(/[\p{L}\p{M}]+$/u)?.[0] ?? '';
  const marks = incomingLastWord.normalize('NFD');
  if (/[\u0300\u0301\u0303\u0309\u0323]/u.test(marks)) modifiers.push('tone');
  for (const _ of marks.matchAll(/\u031b/gu)) modifiers.push('horn');
  if (marks.includes('\u0302')) modifiers.push('circumflex');
  if (marks.includes('\u0306')) modifiers.push('breve');
  if (/đ/iu.test(incomingLastWord)) modifiers.push('stroke');
  const advanced = options.autoAdvance ? advanceGhostWord(canonical, result.text) : result.text;
  return { ...result, text: advanced, state: {
    text: advanced,
    previousKey: incoming.length === 1 ? key : Array.from(incomingLastWord).at(-1)?.toLowerCase() ?? '',
    modifiers,
    ...(advanced !== result.text
      ? { completedWord: nextWord, autoSeparator: advanced.slice(result.text.length) }
      : {}),
  } };
}

export function nextExpectedGhostWord(canonical: string, currentLength: number): string {
  const remaining = canonical.slice(currentLength).replace(/^[\s\p{P}]+/u, '');
  if (!remaining) return '';
  const match = remaining.match(/^[^\s\p{P}]+/u);
  return match ? match[0] : remaining[0] ?? '';
}

/**
 * Reconciles single-char or multi-char IME input against canonical ghost scripture.
 * Matches base letters accent- and case-insensitively, snapping output to canonical casing/accents.
 */
export function reconcileGhostInput(
  canonical: string,
  current: string,
  options: ReconcileGhostInputOptions,
): ReconcileGhostResult {
  if (options.isBackspace || options.inputType === 'deleteContentBackward') {
    return {
      text: current ? current.slice(0, current.length - 1) : '',
      mismatch: false,
    };
  }

  if (current && !canonical.startsWith(current)) {
    const tailEnd = alignCanonicalWordEnd(canonical, current);
    if (tailEnd === null) {
      return {
        text: current,
        mismatch: true,
        expectedWord: nextExpectedGhostWord(canonical, 0),
      };
    }
    const res = reconcileGhostInput(canonical, canonical.slice(0, tailEnd), options);
    if (res.mismatch) {
      return {
        text: current,
        mismatch: true,
        expectedWord: res.expectedWord,
      };
    }
    let appended = res.text.slice(tailEnd);
    if (/\s$/u.test(current)) appended = appended.replace(/^[ \t]+/u, '');
    if (/[)）]$/u.test(current) && options.incoming?.startsWith(' ') && !/^\s/u.test(appended)) appended = ' ' + appended;
    return { text: current + appended, mismatch: false };
  }

  if (current.length >= canonical.length) {
    return { text: canonical, mismatch: false };
  }

  if (options.inputType === 'insertParagraph' || options.inputType === 'insertLineBreak') {
    const next = nextGhostTraceText(canonical, current, { inputType: options.inputType });
    return { text: next, mismatch: false };
  }

  const incoming = (options.incoming ?? '').normalize('NFC');
  if (!incoming) {
    return { text: current, mismatch: false };
  }

  let cursor = current;
  let advancedLetter = false;
  const isPunctOrSpace = /^[\s\p{P}]$/u;

  for (const ch of Array.from(incoming)) {
    if (/^\p{M}$/u.test(ch)) continue;
    if (cursor.length >= canonical.length) {
      if (options.preserveDraft) return { text: current, mismatch: true };
      break;
    }
    if (isPunctOrSpace.test(ch)) {
      const next = nextGhostTraceText(canonical, cursor, { key: ch, inputType: options.inputType });
      if (options.preserveDraft && next === cursor) return { text: current, mismatch: true };
      cursor = next;
      continue;
    }
    const next = nextGhostTraceText(canonical, cursor, { key: ch, inputType: options.inputType });
    if (next === cursor) {
      return {
        text: current,
        mismatch: true,
        expectedWord: nextExpectedGhostWord(canonical, current.length),
      };
    }
    cursor = next;
    advancedLetter = true;
  }

  if (!advancedLetter && cursor === current && incoming.trim().length > 0) {
    return {
      text: current,
      mismatch: true,
      expectedWord: nextExpectedGhostWord(canonical, current.length),
    };
  }

  return { text: cursor, mismatch: false };
}

let cachedCanonicalPrefix: { canonical: string; draft: string; result: { text: string; matched: boolean } } | null = null;

/**
 * Canonicalizes an existing draft prefix against canonical scripture if base letters match.
 */
export function canonicalizeGhostPrefix(
  canonical: string,
  draft: string,
): { text: string; matched: boolean } {
  if (!draft) return { text: '', matched: true };
  if (canonical.startsWith(draft)) return { text: draft, matched: true };
  if (cachedCanonicalPrefix && cachedCanonicalPrefix.canonical === canonical && cachedCanonicalPrefix.draft === draft) {
    return cachedCanonicalPrefix.result;
  }
  if (!canonical || hasOpenCopyNote(draft)) return { text: draft, matched: false };
  if (
    cachedCanonicalPrefix
    && cachedCanonicalPrefix.canonical === canonical
    && cachedCanonicalPrefix.result.matched
    && draft.startsWith(cachedCanonicalPrefix.draft)
    && !/[(（]/u.test(draft)
  ) {
    const delta = draft.slice(cachedCanonicalPrefix.draft.length);
    const inc = reconcileGhostInput(canonical, cachedCanonicalPrefix.result.text, { incoming: delta, preserveDraft: true });
    const nextResult = inc.mismatch ? { text: draft, matched: false } : { text: inc.text, matched: true };
    cachedCanonicalPrefix = { canonical, draft, result: nextResult };
    return nextResult;
  }
  let output: { text: string; matched: boolean };
  if (/[(（]/u.test(draft)) {
    const noteFree = withoutCopyNotes(draft, '').replace(/[ \t]+/gu, ' ').trimStart();
    const noteResult = reconcileGhostInput(canonical, '', { incoming: noteFree, preserveDraft: true });
    output = { text: draft, matched: !noteResult.mismatch };
  } else {
    const result = reconcileGhostInput(canonical, '', { incoming: draft, preserveDraft: true });
    output = result.mismatch ? { text: draft, matched: false } : { text: result.text, matched: true };
  }
  cachedCanonicalPrefix = { canonical, draft, result: output };
  return output;
}
