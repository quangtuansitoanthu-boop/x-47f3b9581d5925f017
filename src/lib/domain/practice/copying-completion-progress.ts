import { compareCopy, normalizeCopyText, withoutCopyNotes, type CopyIssue } from './scripture-copying';
import { copySourceText } from './copying-formatting';

export const COPY_COMPLETION_PERCENT = 90;
const WORD_PATTERN = /[\p{L}\p{M}\p{N}]+/gu;
const stripDiacritics = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/gu, 'd');
const normWordKey = (word: string) => word.normalize('NFC').toLowerCase();

export function isOptionalCopyOnlyBlock(source: string): boolean {
  return normalizeCopyText(source).split(' ').filter(Boolean).length === 0;
}

/** Word-level coverage; review suggestions never gate saving or navigation. */
export function copyingTextCompletion(source: string, typed: string) {
  const expected = normalizeCopyText(source).split(' ').filter(Boolean);
  const actual = normalizeCopyText(typed).split(' ').filter(Boolean);
  const total = Math.max(expected.length, actual.length);
  if (!total) return { matched: 0, total: 0, accepted: true };
  if (!actual.length || !expected.length || actual.length > 640 || expected.length > 640) return { matched: 0, total, accepted: false };
  let previous = Uint16Array.from({ length: actual.length + 1 }, (_, index) => index);
  for (let i = 1; i <= expected.length; i++) {
    const row = new Uint16Array(actual.length + 1); row[0] = i;
    for (let j = 1; j <= actual.length; j++) row[j] = Math.min(
      previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (expected[i - 1] === actual[j - 1] ? 0 : 1));
    previous = row;
  }
  const matched = Math.max(0, total - previous[actual.length]);
  return { matched, total, accepted: matched * 100 >= total * COPY_COMPLETION_PERCENT };
}

// Mỗi màn giữ cache riêng; chỉ giữ bản chép mới nhất của mỗi đoạn nguồn.
export function createCopyingCompletionCache() {
  const scores = new Map<string, { typed: string; score: ReturnType<typeof copyingTextCompletion> }>();
  return {
    score(source: string, typed: string) {
      const cached = scores.get(source);
      if (cached?.typed === typed) return cached.score;
      const score = copyingTextCompletion(source, typed);
      scores.set(source, { typed, score });
      return score;
    },
    clear() { scores.clear(); },
  };
}

export function copyingChapterCompletion(blocks: string[], texts: readonly string[] = [], score = copyingTextCompletion) {
  const scores = blocks.map((source, index) => score(source, texts[index] ?? ''));
  const total = scores.reduce((sum, score) => sum + score.total, 0);
  const matched = scores.reduce((sum, score) => sum + score.matched, 0);
  return { matched, total, accepted: total > 0 && matched * 100 >= total * COPY_COMPLETION_PERCENT,
    percent: total ? Math.round(matched / total * 100) : 0 };
}

/** Determine whether the typed text has reached and completed the end of the sample scripture in a block. */
export function copyingBlockCompleted(source: string, typed: string): boolean {
  if (!source) return false;
  const expected = normalizeCopyText(source).split(' ').filter(Boolean);
  if (!expected.length) return source.trim().length > 0;
  if (!typed) return false;
  const actual = normalizeCopyText(typed).split(' ').filter(Boolean);
  const minWords = Math.max(1, Math.ceil(expected.length * COPY_COMPLETION_PERCENT / 100));
  if (actual.length < Math.min(expected.length, minWords)) return false;
  const completion = copyingTextCompletion(source, typed);
  if (!completion.accepted) return false;
  const lastExpected = expected[expected.length - 1];
  const lastActual = actual[actual.length - 1] ?? '';
  const trailingDelimiter = /[.\s,;!?…。！？]$/u.test(typed.trimEnd());
  const reachedExactEnd = (actual.length >= expected.length && actual[expected.length - 1] === lastExpected)
    || lastActual === lastExpected;
  return reachedExactEnd
    || (trailingDelimiter && (actual.length >= expected.length || stripDiacritics(lastActual) === stripDiacritics(lastExpected)));
}

/** Optional instructions do not prevent reaching the final words of a chapter. */
export function copyingChapterReachedEnd(blocks: readonly string[], texts: readonly string[]): boolean {
  for (let index = blocks.length - 1; index >= 0; index--) {
    const expected = normalizeCopyText(blocks[index]).split(' ').filter(Boolean);
    if (!expected.length) continue;
    const actual = normalizeCopyText(texts[index] ?? '').split(' ').filter(Boolean);
    const tail = expected.slice(-Math.min(2, expected.length));
    return actual.length >= tail.length && tail.every((word, offset) => word === actual[actual.length - tail.length + offset]);
  }
  return false;
}

/** Join stored per-block texts into one continuous editable chapter sheet without adding stray whitespace. */
export function joinChapterCopyBlocks(texts: readonly string[]): string {
  let lastNonEmpty = texts.length - 1;
  while (lastNonEmpty >= 0 && !(texts[lastNonEmpty] ?? '').length) lastNonEmpty--;
  if (lastNonEmpty < 0) return '';
  let joined = '';
  for (let i = 0; i <= lastNonEmpty; i++) {
    const chunk = texts[i] ?? '';
    if (!chunk) continue;
    if (!joined) {
      joined = chunk;
      continue;
    }
    if (/\s$/u.test(joined) || /^\s/u.test(chunk)) joined += chunk;
    else joined += '\n' + chunk;
  }
  return joined;
}

function advanceBlockBoundaryCut(text: string, from: number): number {
  let end = from;
  while (end < text.length && /[.,!?;:…“”"’']/u.test(text[end])) end++;
  const trailingNote = text.slice(end).match(/^[ \t]*(?:\([^)\n]*\)|（[^）\n]*）)[.,!?;:…“”"’']*/u);
  if (trailingNote) end += trailingNote[0].length;
  if (end < text.length) {
    if (text[end] === '\r' && text[end + 1] === '\n') end += 2;
    else if (text[end] === '\n') end += 1;
    else {
      let ws = end;
      while (ws < text.length && /[ \t]/u.test(text[ws])) ws++;
      if (ws > end) end = text[ws] === '\n' ? ws + 1 : ws;
    }
  }
  return end;
}

const chapterIndexes = new WeakMap<readonly string[], {
  sources: string[];
  expected: Array<{ block: number; key: string; baseKey: string }>;
  blockWordStart: number[];
  blockWordCount: number[];
}>();

function chapterWordIndex(blocks: readonly string[]) {
  const cached = chapterIndexes.get(blocks);
  if (cached && cached.sources.length === blocks.length && blocks.every((text, i) => text === cached.sources[i])) {
    return cached;
  }
  const expected: Array<{ block: number; key: string; baseKey: string }> = [];
  const blockWordStart = new Array<number>(blocks.length).fill(0);
  const blockWordCount = new Array<number>(blocks.length).fill(0);
  for (let b = 0; b < blocks.length; b++) {
    blockWordStart[b] = expected.length;
    const words = normalizeCopyText(blocks[b]).split(' ').filter(Boolean);
    blockWordCount[b] = words.length;
    for (const w of words) {
      expected.push({ block: b, key: w, baseKey: stripDiacritics(w) });
    }
  }
  const index = { sources: [...blocks], expected, blockWordStart, blockWordCount };
  chapterIndexes.set(blocks, index);
  return index;
}

let lastSplitArgs: { blocks: readonly string[]; fullText: string; anchorBlock: number; result: string[] } | null = null;

/** Map a continuous chapter draft back into exact per-block slices compatible with the existing D1/worker contract. */
export function splitChapterCopyIntoBlocks(blocks: readonly string[], fullText: string, anchorBlock = 0): string[] {
  if (lastSplitArgs && lastSplitArgs.blocks === blocks && lastSplitArgs.fullText === fullText && lastSplitArgs.anchorBlock === anchorBlock) {
    return lastSplitArgs.result.slice();
  }
  const result = computeSplitChapterCopyIntoBlocks(blocks, fullText, anchorBlock);
  lastSplitArgs = { blocks, fullText, anchorBlock, result };
  return result.slice();
}

function computeSplitChapterCopyIntoBlocks(blocks: readonly string[], fullText: string, anchorBlock = 0): string[] {
  if (!blocks.length) return [];
  if (!fullText) return blocks.map(() => '');
  const firstRequired = Math.max(0, blocks.findIndex(b => !isOptionalCopyOnlyBlock(b)));
  const fallbackAnchor = anchorBlock >= 0 && anchorBlock < blocks.length && !isOptionalCopyOnlyBlock(blocks[anchorBlock])
    ? anchorBlock
    : firstRequired;
  const { expected, blockWordStart, blockWordCount } = chapterWordIndex(blocks);
  const masked = withoutCopyNotes(fullText, ' ');
  const typedWords = [...masked.matchAll(WORD_PATTERN)].map(m => {
    const key = normWordKey(m[0]);
    return {
      key,
      baseKey: stripDiacritics(key),
      start: m.index!,
      end: m.index! + m[0].length,
    };
  });
  if (!expected.length || !typedWords.length) {
    return blocks.map((_, idx) => (idx === fallbackAnchor ? fullText : ''));
  }

  let cursor = blockWordStart[fallbackAnchor] ?? 0;
  const anchorBlockEnd = cursor + blockWordCount[fallbackAnchor];
  const anchorProbeEnd = Math.min(expected.length, Math.max(anchorBlockEnd, cursor + 12));
  let firstWindow = -1;
  let firstBaseWindow = -1;
  for (let idx = cursor; idx < anchorProbeEnd; idx++) {
    const entry = expected[idx];
    if (entry.key === typedWords[0].key) { firstWindow = idx; break; }
    if (firstBaseWindow < 0 && entry.baseKey === typedWords[0].baseKey) firstBaseWindow = idx;
  }
  if (firstWindow >= 0) {
    cursor = firstWindow;
  } else if (firstBaseWindow >= 0) {
    cursor = firstBaseWindow;
  } else if (typedWords.length >= 2) {
    let bestAnchor = -1;
    let bestLen = 0;
    const probeMax = Math.min(16, typedWords.length);
    for (let idx = 0; idx + 1 < expected.length; idx++) {
      const entry = expected[idx];
      if (entry.key !== typedWords[0].key && entry.baseKey !== typedWords[0].baseKey) continue;
      let len = 0;
      while (len < probeMax && idx + len < expected.length) {
        const cur = expected[idx + len];
        const tw = typedWords[len];
        if (cur.key !== tw.key && cur.baseKey !== tw.baseKey) break;
        len++;
      }
      const matchedBlock = entry.block;
      const atBlockStart = idx === blockWordStart[matchedBlock];
      const qualifies = atBlockStart
        ? (len >= 4 || (blockWordCount[matchedBlock] >= 2 && len >= blockWordCount[matchedBlock]))
        : len >= 8;
      if (qualifies && len > bestLen) {
        bestLen = len;
        bestAnchor = idx;
      }
    }
    if (bestAnchor >= 0) cursor = bestAnchor;
  }

  const blockEndChar = new Array<number | undefined>(blocks.length);
  let firstMatched = blocks.length;
  let lastMatched = -1;
  for (let t = 0; t < typedWords.length && cursor < expected.length; t++) {
    const word = typedWords[t];
    let found = -1;
    let baseFound = -1;
    const wordWindowEnd = Math.min(expected.length, cursor + 12);
    for (let idx = cursor; idx < wordWindowEnd; idx++) {
      const entry = expected[idx];
      if (entry.key === word.key) { found = idx; break; }
      if (baseFound < 0 && entry.baseKey === word.baseKey) baseFound = idx;
    }
    if (found < 0 && baseFound >= 0) found = baseFound;
    if (found < 0 && t + 1 < typedWords.length) {
      const nextWord = typedWords[t + 1];
      const pairWindowEnd = Math.min(expected.length, cursor + 64);
      let pairBaseFound = -1;
      for (let idx = cursor; idx + 1 < pairWindowEnd; idx++) {
        const firstEntry = expected[idx];
        if (firstEntry.key === word.key) {
          if (expected[idx + 1].key === nextWord.key) { found = idx; break; }
        }
        if (pairBaseFound < 0 && firstEntry.baseKey === word.baseKey && expected[idx + 1].baseKey === nextWord.baseKey) {
          pairBaseFound = idx;
        }
      }
      if (found < 0 && pairBaseFound >= 0) found = pairBaseFound;
    }
    if (found < 0 && t + 1 < typedWords.length) {
      const w0 = word.key;
      const b0 = word.baseKey;
      for (let idx = cursor; idx + 1 < expected.length; idx++) {
        const entry = expected[idx];
        if (entry.key !== w0 && entry.baseKey !== b0) continue;
        const matchedBlock = entry.block;
        const atStart = idx === blockWordStart[matchedBlock];
        let run = 0;
        while (run < 8 && t + run < typedWords.length && idx + run < expected.length) {
          const cur = expected[idx + run];
          const tw = typedWords[t + run];
          if (cur.key !== tw.key && cur.baseKey !== tw.baseKey) break;
          run++;
        }
        if ((atStart && (run >= 4 || (blockWordCount[matchedBlock] >= 2 && run >= blockWordCount[matchedBlock]))) || run >= 8) {
          found = idx;
          break;
        }
      }
    }
    if (found < 0 && t === typedWords.length - 1 && word.end === fullText.length) {
      const nextExpected = expected[cursor];
      if (nextExpected && (nextExpected.key.startsWith(word.key) || nextExpected.baseKey.startsWith(word.baseKey))) {
        found = cursor;
      }
    }
    if (found >= 0) {
      const b = expected[found].block;
      if (b < firstMatched) firstMatched = b;
      if (b > lastMatched) lastMatched = b;
      blockEndChar[b] = word.end;
      cursor = found + 1;
    }
  }

  if (lastMatched < 0) {
    return blocks.map((_, idx) => (idx === fallbackAnchor ? fullText : ''));
  }

  const result = blocks.map(() => '');
  let prevCut = 0;
  for (let b = firstMatched; b <= lastMatched; b++) {
    if (b === lastMatched) {
      result[b] = fullText.slice(prevCut);
      prevCut = fullText.length;
      break;
    }
    const endPos = blockEndChar[b];
    if (endPos === undefined) continue;
    const cut = Math.max(prevCut, advanceBlockBoundaryCut(fullText, endPos));
    result[b] = fullText.slice(prevCut, cut);
    prevCut = cut;
  }

  // Respect server block max length (blocks[i].length * 2 + 1000) without dropping user text when spillable.
  for (let b = 0; b < result.length; b++) {
    const limit = blocks[b].length * 2 + 1000;
    if (result[b].length > limit) {
      const overflow = result[b].slice(limit);
      result[b] = result[b].slice(0, limit);
      if (b + 1 < result.length) result[b + 1] = overflow + result[b + 1];
    }
  }
  return result;
}

export interface SectionBlockRange {
  readonly block: number;
  readonly start: number;
  readonly end: number;
}

function isFullChapterRanges(blocks: readonly string[], ranges?: readonly SectionBlockRange[]): boolean {
  if (!ranges?.length || ranges.length !== blocks.length) return false;
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    if (r.block !== i || r.start !== 0 || r.end < copySourceText(blocks[i] ?? '').length) return false;
  }
  return true;
}

/** Join only the typed slices belonging to a TOC section, handling shared boundary blocks. */
export function joinSectionCopyBlocks(
  blocks: readonly string[],
  texts: readonly string[],
  ranges?: readonly SectionBlockRange[],
): string {
  if (!ranges?.length || isFullChapterRanges(blocks, ranges)) {
    return joinChapterCopyBlocks(texts);
  }
  const extracted = ranges.map(r => {
    const saved = texts[r.block] ?? '';
    if (!saved) return '';
    const fullSrc = copySourceText(blocks[r.block] ?? '');
    if (r.start === 0 && r.end >= fullSrc.length) return saved;
    const parts = r.start === 0
      ? [fullSrc.slice(0, r.end), fullSrc.slice(r.end)]
      : [fullSrc.slice(0, r.start), fullSrc.slice(r.start, r.end)];
    const split = splitChapterCopyIntoBlocks(parts, saved, r.start === 0 ? 0 : 1);
    return split[r.start === 0 ? 0 : 1] ?? '';
  });
  return joinChapterCopyBlocks(extracted);
}

/** Merge edited continuous section text back into chapter blocks without overwriting other sections on shared boundary blocks. */
export function mergeSectionCopyIntoBlocks(
  blocks: readonly string[],
  existingTexts: readonly string[],
  sectionText: string,
  ranges?: readonly SectionBlockRange[],
  anchorBlock = 0,
  split = splitChapterCopyIntoBlocks,
): string[] {
  if (!ranges?.length || isFullChapterRanges(blocks, ranges)) {
    return split(blocks, sectionText, anchorBlock);
  }
  const rangeSources = ranges.map(r => copySourceText(blocks[r.block] ?? '').slice(r.start, r.end));
  const localAnchor = Math.max(0, ranges.findIndex(r => r.block === anchorBlock));
  const rangeSlices = split(rangeSources, sectionText, localAnchor);
  const next = blocks.map((_, i) => existingTexts[i] ?? '');

  for (let idx = 0; idx < ranges.length; idx++) {
    const r = ranges[idx];
    const slice = rangeSlices[idx] ?? '';
    const fullSrc = copySourceText(blocks[r.block] ?? '');
    if (r.start === 0 && r.end >= fullSrc.length) {
      next[r.block] = slice;
    } else {
      const existing = existingTexts[r.block] ?? '';
      const parts = r.start === 0
        ? [fullSrc.slice(0, r.end), fullSrc.slice(r.end)]
        : [fullSrc.slice(0, r.start), fullSrc.slice(r.start, r.end)];
      const existingParts = existing ? [...split(parts, existing, r.start === 0 ? 0 : 1)] : ['', ''];
      if (r.start === 0) existingParts[0] = slice;
      else existingParts[1] = slice;
      next[r.block] = joinChapterCopyBlocks(existingParts);
    }
  }

  for (let b = 0; b < next.length; b++) {
    const limit = (blocks[b]?.length ?? 0) * 2 + 1000;
    if (next[b].length > limit) {
      const overflow = next[b].slice(limit);
      next[b] = next[b].slice(0, limit);
      if (b + 1 < next.length) next[b + 1] = overflow + next[b + 1];
    }
  }
  return next;
}

/** Resolve which block contains a caret offset inside joined continuous chapter copy and that block's typed prefix. */
export function copyingBlockOffsetAtCaret(
  blocks: readonly string[],
  fullText: string,
  caretOffset: number,
  anchorBlock = 0,
  precomputedSlices?: string[],
): { block: number; typed: string } {
  const clamped = Math.max(0, Math.min(fullText.length, caretOffset));
  const slices = precomputedSlices ?? splitChapterCopyIntoBlocks(blocks, fullText, anchorBlock);
  let consumed = 0;
  const firstRequired = Math.max(0, blocks.findIndex(b => !isOptionalCopyOnlyBlock(b)));
  let fallback = anchorBlock >= 0 && anchorBlock < blocks.length && !isOptionalCopyOnlyBlock(blocks[anchorBlock])
    ? anchorBlock : firstRequired;
  for (let i = 0; i < slices.length; i++) {
    const slice = slices[i];
    if (!slice) continue;
    fallback = i;
    const end = consumed + slice.length;
    if (clamped <= end) {
      return { block: i, typed: slice.slice(0, Math.max(0, clamped - consumed)) };
    }
    consumed = end;
  }
  return { block: fallback, typed: slices[fallback] ?? '' };
}

/** Review continuous chapter text block-by-block so long chapters stay fast and aggregate exact offsets. */
export function compareChapterCopy(
  blocks: readonly string[],
  fullText: string,
  anchorBlock = 0,
): { complete: boolean; issues: CopyIssue[] } {
  if (!blocks.length) return { complete: false, issues: [] };
  const slices = splitChapterCopyIntoBlocks(blocks, fullText, anchorBlock);
  let firstTouched = slices.findIndex(s => s.length > 0);
  let lastTouched = -1;
  for (let i = slices.length - 1; i >= 0; i--) {
    if (slices[i].length > 0) { lastTouched = i; break; }
  }
  if (lastTouched < 0) {
    const startBlock = Math.max(0, Math.min(anchorBlock, blocks.length - 1));
    return compareCopy(blocks[startBlock], '', false);
  }
  const issues: CopyIssue[] = [];
  let complete = true;
  let offset = 0;
  for (let b = 0; b <= lastTouched; b++) {
    const slice = slices[b];
    if (b >= firstTouched && (!isOptionalCopyOnlyBlock(blocks[b]) || slice.length > 0)) {
      let expectedSource = blocks[b];
      if (b === firstTouched && slice.trim()) {
        const expectedWords = [...withoutCopyNotes(expectedSource, ' ').matchAll(WORD_PATTERN)];
        const actualWords = [...withoutCopyNotes(slice, ' ').matchAll(WORD_PATTERN)].slice(0, 4);
        if (actualWords.length >= 3 && expectedWords.length > 0) {
          const w0 = normWordKey(actualWords[0][0]);
          const firstMatch = expectedWords.findIndex(w => normWordKey(w[0]) === w0);
          if (firstMatch < 0 || firstMatch > 6) {
            const matchIdx = expectedWords.findIndex((_, idx) => idx + 2 < expectedWords.length
              && normWordKey(expectedWords[idx][0]) === w0
              && normWordKey(expectedWords[idx + 1][0]) === normWordKey(actualWords[1][0])
              && normWordKey(expectedWords[idx + 2][0]) === normWordKey(actualWords[2][0]));
            if (matchIdx > 0) expectedSource = expectedSource.slice(expectedWords[matchIdx].index!);
          }
        }
      }
      const res = compareCopy(expectedSource, slice, b < lastTouched);
      if (!res.complete) complete = false;
      for (const issue of res.issues) {
        issues.push({ ...issue, start: issue.start + offset, end: issue.end + offset });
      }
    }
    offset += slice.length;
  }
  if (lastTouched < blocks.length - 1 && blocks.slice(lastTouched + 1).some(b => !isOptionalCopyOnlyBlock(b))) {
    complete = false;
  }
  return { complete: complete && issues.length === 0, issues };
}
