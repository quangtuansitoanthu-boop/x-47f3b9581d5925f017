// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isTextCopyAllowed } from '$lib/browser/native-selection-guard';

describe('native selection and copy lock', () => {
  it('scopes reader-content selection to book reader (.reader-modal) and locks practice readers', () => {
    const css = readFileSync('src/lib/styles/master-shell.css', 'utf8');
    const allowStart = css.indexOf('/* Allow text selection only inside book reader surfaces');
    const lockStart = css.indexOf('/* Keep buttons, toolbars, cards, practice sutra/mantra readers, and navigation chrome non-selectable */');
    const lockEnd = css.indexOf('touch-action: manipulation;\n  -webkit-touch-callout: none;\n}', lockStart);
    const allowBlock = css.slice(allowStart, lockStart);
    expect(allowBlock).toContain('.reader-modal .reader-content');
    expect(allowBlock).not.toMatch(/^\s*\.reader-content,/mu);
    expect(allowBlock).not.toContain('.ttp-content');
    expect(allowBlock).not.toContain('.profile-dialog .reader');

    const lockBlock = css.slice(lockStart, lockEnd);
    expect(lockBlock).toContain('.tt-preview');
    expect(lockBlock).toContain('.tt-practice');
    expect(lockBlock).toContain('.ttp-content');
  });

  it('allows copy only inside book reader, PDF text, editable inputs, and explicit selectable fallbacks', () => {
    document.body.innerHTML = `
      <main>
        <p id="app-text">Trang chủ</p>
        <input id="search-input" value="tìm" />
        <textarea id="note-input">ghi chú</textarea>
        <div id="rich-edit" contenteditable="true"><span id="rich-child">nội dung</span></div>
        <div class="reader-modal"><div class="reader-content"><p id="book-prose">Lời sách</p></div></div>
        <div class="pdf-text-layer"><span id="pdf-span">PDF</span></div>
        <div class="tt-preview"><div class="reader-content"><p id="practice-sutra-preview">Kinh tu tập</p></div></div>
        <div class="tt-practice"><div class="ttp-content"><p id="practice-mantra">Thần chú</p></div></div>
        <div class="profile-dialog"><div class="reader"><p id="buddha-bio">Tiểu sử</p></div></div>
        <span class="guide-link-address" id="guide-url">https://quangtu.vn</span>
      </main>
    `;

    expect(isTextCopyAllowed(document.getElementById('search-input'))).toBe(true);
    expect(isTextCopyAllowed(document.getElementById('note-input'))).toBe(true);
    expect(isTextCopyAllowed(document.getElementById('rich-child'))).toBe(true);
    expect(isTextCopyAllowed(document.getElementById('book-prose'))).toBe(true);
    expect(isTextCopyAllowed(document.getElementById('pdf-span'))).toBe(true);
    expect(isTextCopyAllowed(document.getElementById('guide-url'))).toBe(true);

    expect(isTextCopyAllowed(document.getElementById('app-text'))).toBe(false);
    expect(isTextCopyAllowed(document.getElementById('practice-sutra-preview'))).toBe(false);
    expect(isTextCopyAllowed(document.getElementById('practice-mantra'))).toBe(false);
    expect(isTextCopyAllowed(document.getElementById('buddha-bio'))).toBe(false);
  });
});
