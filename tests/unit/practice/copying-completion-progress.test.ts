import { expect, it } from 'vitest';
import {
  compareChapterCopy,
  copyingBlockCompleted,
  copyingChapterReachedEnd,
  copyingChapterCompletion,
  copyingTextCompletion,
  isOptionalCopyOnlyBlock,
  joinChapterCopyBlocks,
  joinSectionCopyBlocks,
  mergeSectionCopyIntoBlocks,
  splitChapterCopyIntoBlocks,
} from '../../../src/lib/domain/practice/copying-completion-progress';
import { buildCopyReferenceSections } from '../../../src/lib/domain/practice/copying-reference';
import { copySourceText } from '../../../src/lib/domain/practice/copying-formatting';
import diaTang from '../../../src/lib/data/scripture-copying/dia-tang.json';

it('accepts 90 percent, but not 89 percent, with no required copying of notes', () => {
  const words = Array.from({ length: 100 }, (_, index) => `từ${index}`);
  const source = words.join(' ') + ' (đọc chậm, không bắt buộc chép)';
  expect(copyingTextCompletion(source, words.slice(0, 90).join(' ')).accepted).toBe(true);
  expect(copyingTextCompletion(source, words.slice(0, 89).join(' ')).accepted).toBe(false);
  expect(copyingTextCompletion(source, words.join(' ').toUpperCase() + ' (đọc chậm)')).toMatchObject({ accepted: true, matched: 100 });
});

it('weighs the whole chapter rather than requiring perfection in every block', () => {
  const blocks = ['một hai ba bốn năm sáu bảy tám chín', 'mười'];
  expect(copyingChapterCompletion(blocks, [blocks[0], ''])).toMatchObject({ accepted: true, percent: 90 });
  expect(copyingChapterCompletion(blocks, ['', ''])).toMatchObject({ accepted: false, percent: 0 });
  expect(copyingChapterCompletion(['(3 lần)'], [''])).toMatchObject({ accepted: false });
});

it('allows a small copying mistake but does not reward unrelated or repeated filler', () => {
  const source = 'một hai ba bốn năm sáu bảy tám chín mười';
  expect(copyingTextCompletion(source, 'một hai ba bốn năm sáu bảy tám sai mười').accepted).toBe(true);
  expect(copyingTextCompletion(source, 'không liên quan gì đến kinh mẫu').accepted).toBe(false);
  expect(copyingTextCompletion(source, (source + ' ').repeat(5)).accepted).toBe(false);
});

it('detects when typing reaches the end of the sample text of a block', () => {
  const source = 'Nam Mô Bổn Sư Thích Ca Mâu Ni Phật. (1 lạy)';
  // Incomplete (only up to Ni, 8 words of 9)
  expect(copyingBlockCompleted(source, 'Nam Mô Bổn Sư Thích Ca Mâu Ni')).toBe(false);
  // Reached last word but only typed partial prefix without delimiter
  expect(copyingBlockCompleted(source, 'Nam Mô Bổn Sư Thích Ca Mâu Ni P')).toBe(false);
  // Completed with exact last word
  expect(copyingBlockCompleted(source, 'Nam Mô Bổn Sư Thích Ca Mâu Ni Phật')).toBe(true);
  // Completed with period
  expect(copyingBlockCompleted(source, 'Nam Mô Bổn Sư Thích Ca Mâu Ni Phật.')).toBe(true);
  // Completed with optional notes also copied
  expect(copyingBlockCompleted(source, 'Nam Mô Bổn Sư Thích Ca Mâu Ni Phật. (1 lạy)')).toBe(true);
  // Completed with small typo at end in a longer passage with trailing delimiter
  const tenWords = 'một hai ba bốn năm sáu bảy tám chín mười';
  expect(copyingBlockCompleted(tenWords, 'một hai ba bốn năm sáu bảy tám chín muoi.')).toBe(true);
  // Empty or unrelated
  expect(copyingBlockCompleted(source, '')).toBe(false);
  expect(copyingBlockCompleted(source, 'Văn bản hoàn toàn khác')).toBe(false);
});


it('reaches the final words only after typing them, ignoring optional final instructions', () => {
  const blocks = ['Nam mô Phật.', 'Tự quy y Tăng (1 lạy)', '(3 lần)'];
  expect(copyingChapterReachedEnd(blocks, ['Nam mô Phật', 'Tự quy y', ''])).toBe(false);
  expect(copyingChapterReachedEnd(blocks, ['Nam mô Phật', 'Tự quy y Tă', ''])).toBe(false);
  expect(copyingChapterReachedEnd(blocks, ['Nam mô Phật', 'TỰ QUY Y TĂNG', ''])).toBe(true);
  expect(copyingChapterReachedEnd(blocks, ['Nam mô Phật', 'Tự quy y Tăng.', ''])).toBe(true);
  expect(copyingChapterReachedEnd(['(3 lần)'], [''])).toBe(false);
});

it('treats optional zero-required-word note blocks as skippable without breaking whole-chapter threshold (B1, C2)', () => {
  expect(isOptionalCopyOnlyBlock('(3 lần)')).toBe(true);
  expect(isOptionalCopyOnlyBlock(diaTang.chapters[0].blocks[1])).toBe(true);
  expect(isOptionalCopyOnlyBlock('---o0o---')).toBe(true);
  expect(isOptionalCopyOnlyBlock('Nam mô Phật.')).toBe(false);
  expect(copyingBlockCompleted('(3 lần)', '')).toBe(true);
  expect(copyingBlockCompleted(diaTang.chapters[0].blocks[1], '')).toBe(true);
});

it('marks a long block complete when reaching the final word at >= 90% even with 1 missing earlier word (B2)', () => {
  const words = Array.from({ length: 149 }, (_, index) => `từ${index}`);
  const source = [...words, 'Phật.'].join(' ');
  const missedOne = [...words.slice(0, 10), ...words.slice(11), 'Phật.'].join(' ');
  expect(copyingTextCompletion(source, missedOne).accepted).toBe(true);
  expect(copyingBlockCompleted(source, missedOne)).toBe(true);
  // Still false if stopped before reaching final word
  expect(copyingBlockCompleted(source, words.join(' '))).toBe(false);
});

it('joins and losslessly splits continuous chapter text across all blocks within server length budgets (A5)', () => {
  const blocks = diaTang.chapters[0].blocks;
  const full = blocks.join('\n');
  const split = splitChapterCopyIntoBlocks(blocks, full);
  expect(split).toHaveLength(blocks.length);
  for (let i = 0; i < blocks.length; i++) {
    expect(split[i].length).toBeLessThanOrEqual(blocks[i].length * 2 + 1000);
  }
  expect(copyingChapterCompletion(blocks, split).accepted).toBe(true);

  // Handles skipped opening preamble when starting directly from block 19
  const part1 = 'KINH ĐỊA TẠNG BỒ TÁT BỔN NGUYỆN\nTHẦN THÔNG TRÊN CUNG TRỜI ĐAO LỢI\nPhẩm thứ nhất\n1. PHẬT HIỆN THẦN THÔNG.\nTa nghe như thế này:';
  const splitFrom19 = splitChapterCopyIntoBlocks(blocks, part1);
  expect(splitFrom19).toHaveLength(blocks.length);
  expect(splitFrom19.slice(0, 19).every(t => t === '')).toBe(true);
  expect(splitFrom19[19]).toContain('KINH ĐỊA TẠNG');
  expect(joinChapterCopyBlocks(splitFrom19)).toBe(part1);

  // Preserves double newlines between blocks when re-joining
  const twoBlocks = ['Nam mô Phật.', 'Con đảnh lễ.'];
  const doubleNewline = 'Nam mô Phật.\n\nCon đảnh lễ.';
  const twoSplit = splitChapterCopyIntoBlocks(twoBlocks, doubleNewline);
  expect(twoSplit).toHaveLength(2);
  expect(joinChapterCopyBlocks(twoSplit)).toBe(doubleNewline);

  // Aligns across large forward section jumps (> 64 words ahead) within a continuous chapter
  const jumped = `${copySourceText(blocks[0])}\nLúc đó, bất khả thuyết bất khả thuyết tất cả chư Phật và đại Bồ Tát`;
  const jumpSplit = splitChapterCopyIntoBlocks(blocks, jumped, 20);
  expect(jumpSplit[0]).toBe(`${copySourceText(blocks[0])}\n`);
  expect(jumpSplit[20]).toBe('Lúc đó, bất khả thuyết bất khả thuyết tất cả chư Phật và đại Bồ Tát');
  expect(joinChapterCopyBlocks(jumpSplit)).toBe(jumped);
});

it('reviews continuous chapter text across started blocks with exact offsets (A5, B3, C1)', () => {
  const blocks = [
    'TỊNH KHẨU NGHIỆP CHƠN NGÔN',
    '(Mỗi ngày tụng 5 biến)',
    'Nam mô Địa Tạng Bồ Tát.',
  ];
  const typedWrong = 'TỊNH KHẨU NGHIỆP CHƠN NGÔN\nNam mô Địa Tang Bồ Tát.';
  const wrongReview = compareChapterCopy(blocks, typedWrong, 0);
  expect(wrongReview.complete).toBe(false);
  expect(wrongReview.issues).toHaveLength(1);
  expect(wrongReview.issues[0]).toMatchObject({ kind: 'wrong', expected: 'Tạng', actual: 'Tang' });
  expect(typedWrong.slice(wrongReview.issues[0].start, wrongReview.issues[0].end)).toBe('Tang');

  const clean = compareChapterCopy(blocks, 'TỊNH KHẨU NGHIỆP CHƠN NGÔN\nNam mô Địa Tạng Bồ Tát.', 0);
  expect(clean).toEqual({ complete: true, issues: [] });
});

it('does not throw when cursor is within 64 words of expected.length and typed text matches the final word >= 12 words ahead', () => {
  const blocks = ['Nam mô Phật.', 'Con đảnh lễ một hai ba bốn năm sáu bảy tám chín mười mười một chư Tát.'];
  // "đảnh" leaves cursor 15 words before "Tát" (expected[expected.length - 1]),
  // skipping the +12 window and hitting expected[idx + 1] in the +64 lookahead.
  const typed = 'Nam mô Phật. Con đảnh tát thêm';
  const split = splitChapterCopyIntoBlocks(blocks, typed);
  expect(split).toHaveLength(2);
  expect(joinChapterCopyBlocks(split)).toBe(typed);
});

it('joins and merges continuous section text across shared boundary blocks without overwriting adjacent sections', () => {
  const sections = buildCopyReferenceSections(diaTang as never);
  const opening = sections[0];
  const ch1 = sections[1];
  const blocks = diaTang.chapters[0].blocks;
  const full19 = copySourceText(blocks[19]);
  const openingPart19 = full19.slice(0, opening.ranges[opening.ranges.length - 1].end);
  const ch1Part19 = full19.slice(ch1.ranges[0].start, ch1.ranges[0].end);

  let texts = blocks.map(() => '');
  const openingDraft = `${copySourceText(blocks[0])}\n${openingPart19}`;
  texts = mergeSectionCopyIntoBlocks(blocks, texts, openingDraft, opening.ranges, 0);
  expect(texts[0]).toContain('TỊNH KHẨU NGHIỆP');
  expect(texts[19]).toBe(openingPart19);
  expect(joinSectionCopyBlocks(blocks, texts, opening.ranges)).toBe(openingDraft);
  expect(joinSectionCopyBlocks(blocks, texts, ch1.ranges)).toBe('');

  const ch1Draft = `${ch1Part19}\n${copySourceText(blocks[20])}`;
  texts = mergeSectionCopyIntoBlocks(blocks, texts, ch1Draft, ch1.ranges, 19);
  expect(texts[19]).toContain('Nam mô U minh');
  expect(texts[19]).toContain('KINH ĐỊA TẠNG');
  expect(texts[20]).toBe(copySourceText(blocks[20]));
  expect(joinSectionCopyBlocks(blocks, texts, opening.ranges)).toContain('Nam mô U minh');
  expect(joinSectionCopyBlocks(blocks, texts, ch1.ranges)).toContain('KINH ĐỊA TẠNG');
});
