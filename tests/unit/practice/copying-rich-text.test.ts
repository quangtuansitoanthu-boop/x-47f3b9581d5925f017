// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { richCopyText, richCopySelection, setRichCopySelection } from '../../../src/lib/browser/copying-rich-text';
import { renderGhostRuns, renderTracedCopyRuns } from '../../../src/lib/browser/copying-layout';
import type { TypedRun } from '../../../src/lib/domain/practice/copying-typed-format';

it.each([renderGhostRuns, renderTracedCopyRuns])('keeps untouched scripture paragraphs while advancing or deleting ink without changing the full layout', render => {
  const runs: TypedRun[] = Array.from({ length: 200 }, (_, line) => ({ text: 'Nam mô Phật.\n', bold: line === 0, align: line === 0 ? 'center' : 'justify', line }));
  const target = document.createElement('div');
  render(target, runs, 10);
  const distant = target.children[150];
  render(target, runs, 11);
  expect(target.children[150]).toBe(distant);
  for (const length of [12, 13, 14, 44, 40, 0, 2599, 2600]) {
    const fresh = document.createElement('div');
    render(target, runs, length); render(fresh, runs, length);
    expect(target.innerHTML).toBe(fresh.innerHTML);
    expect(richCopyText(target)).toBe(richCopyText(fresh));
  }
});

describe('plain draft inside the formatted editor', () => {
  it('restores a long-draft caret without cloning a growing prefix for every text node', () => {
    const root = document.createElement('div');
    root.innerHTML = Array.from({ length: 160 }, (_, line) => `<div data-copy-line="${line}" ${line ? 'data-copy-break' : ''}><strong>Nam mô</strong><span> Địa Tạng</span></div>`).join('');
    document.body.append(root);
    const length = richCopyText(root).length;
    const clones = vi.spyOn(Range.prototype, 'cloneContents');
    try {
      setRichCopySelection(root, length, length);
      expect(clones).not.toHaveBeenCalled();
      expect(richCopySelection(root)).toEqual([length, length]);
      expect(clones).toHaveBeenCalledTimes(1);
    } finally { clones.mockRestore(); root.remove(); }
  });

  it('round-trips every offset across native paragraphs, formatting, placeholders and ghost futures', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const fixtures = [
      'Nam mô<div><strong>Phật</strong><br><em>Lời kinh</em></div>',
      '<div>A</div><div><br></div><div><span>B</span><em> C</em></div>',
      '<div data-copy-line="0"><span data-copy-typed>Nam\n</span></div><div data-copy-line="1"><span data-copy-typed data-copy-paragraph-start>mô</span><span data-copy-future=" Phật" contenteditable="false"></span></div>',
      '<div data-copy-line="0"><span>A</span></div><div data-copy-line="1" data-copy-break><br data-copy-placeholder></div><div data-copy-line="2" data-copy-break><strong>B</strong></div>',
    ];
    try {
      for (const html of fixtures) {
        root.innerHTML = html;
        const text = richCopyText(root);
        for (let offset = 0; offset <= text.length; offset++) {
          setRichCopySelection(root, offset, offset);
          expect(richCopySelection(root), `${html}: ${offset}`).toEqual([offset, offset]);
        }
        setRichCopySelection(root, 1, text.length);
        expect(richCopySelection(root)).toEqual([1, text.length]);
        expect(richCopyText(root)).toBe(text);
      }
    } finally { root.remove(); }
  });
  it('does not save visual paragraph breaks or formatting markup', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div data-copy-line="0" style="text-align:center"><strong>Nam mô</strong></div><div data-copy-line="1"> Phật\nLời kinh</div>';
    expect(richCopyText(root)).toBe('Nam mô Phật\nLời kinh');
    document.body.append(root);
    setRichCopySelection(root, 5, 10);
    expect(richCopySelection(root)).toEqual([5, 10]);
    root.remove();
  });
  it('keeps real Enter and ignores an empty-editor placeholder', () => {
    const root = document.createElement('div');
    root.innerHTML = '<br data-copy-placeholder>';
    expect(richCopyText(root)).toBe('');
    root.innerHTML = 'Nam mô<div>Phật<br>Lời kinh</div>';
    expect(richCopyText(root)).toBe('Nam mô\nPhật\nLời kinh');
  });
  it('retains accents, literal markup and offsets across bold runs', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div data-copy-line="0"><strong>Địa</strong><span> Tạng &lt;img&gt;</span></div>';
    document.body.append(root);
    expect(richCopyText(root)).toBe('Địa Tạng <img>');
    setRichCopySelection(root, 4, 8);
    expect(window.getSelection()?.toString()).toBe('Tạng');
    expect(richCopySelection(root)).toEqual([4, 8]);
    root.remove();
  });
  it('clamps stale review selections instead of throwing an uncaught Range error', () => {
    const root = document.createElement('div'); root.textContent = 'Nam mô Phật'; document.body.append(root);
    expect(() => setRichCopySelection(root, -10, 999)).not.toThrow();
    expect(richCopySelection(root)).toEqual([0, 11]);
    root.remove();
  });
  it('preserves Enter line breaks when WebView splits a formatted data-copy-line container (A1)', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div data-copy-line="0"><span>Nam mô</span></div><div data-copy-line="0"><span>Phật</span></div>';
    expect(richCopyText(root)).toBe('Nam mô\nPhật');
    root.innerHTML = '<div data-copy-line="0"><span>Nam mô</span></div><div data-copy-line="0"><br></div><div data-copy-line="0"><br></div>';
    expect(richCopyText(root)).toBe('Nam mô\n\n');
  });

  it('serializes data-copy-break blocks as single newlines and round-trips caret offsets across blank lines', () => {
    const root = document.createElement('div');
    document.body.append(root);
    try {
      root.innerHTML = '<div data-copy-line="0"><span>Nam mô Phật</span></div><div data-copy-line="1" data-copy-break=""><br data-copy-placeholder=""></div>';
      expect(richCopyText(root)).toBe('Nam mô Phật\n');
      setRichCopySelection(root, 12, 12);
      const line1 = root.querySelector('[data-copy-line="1"]')!;
      expect(line1.contains(window.getSelection()!.anchorNode)).toBe(true);
      expect(richCopySelection(root)).toEqual([12, 12]);

      root.innerHTML = '<div data-copy-line="0"><span>A</span></div><div data-copy-line="0" data-copy-break=""><br data-copy-placeholder=""></div><div data-copy-line="0" data-copy-break=""><span>B</span></div>';
      expect(richCopyText(root)).toBe('A\n\nB');
      for (let offset = 0; offset <= 4; offset++) {
        setRichCopySelection(root, offset, offset);
        expect(richCopySelection(root)).toEqual([offset, offset]);
      }

      root.innerHTML = '<div data-copy-line="0"><br data-copy-placeholder=""></div><div data-copy-line="1" data-copy-break=""><br data-copy-placeholder=""></div>';
      expect(richCopyText(root)).toBe('\n');
      setRichCopySelection(root, 0, 0);
      expect(richCopySelection(root)).toEqual([0, 0]);
      setRichCopySelection(root, 1, 1);
      expect(richCopySelection(root)).toEqual([1, 1]);
    } finally {
      root.remove();
    }
  });
});
