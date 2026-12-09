import { expect, test, type Page } from '@playwright/test';
import { beginScriptureCopying, chooseCopyReference, deferStartupNotification } from './runtime-helpers';
import book from '../../src/lib/data/scripture-copying/dia-tang.json' with { type: 'json' };

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await deferStartupNotification(page);
  page.on('dialog', dialog => dialog.accept());
});

function plainSourceBlock(raw: string): string {
  return raw
    .replace(/\{align:(?:left|center|right|justify)\|([\s\S]*?)\}/gu, '$1')
    .replace(/\*\*([\s\S]*?)\*\*/gu, '$1')
    .replace(/\s*\(C\)/gu, '');
}

async function openChapter2(page: Page) {
  await page.goto('/tu-tap/chep-kinh', { waitUntil: 'domcontentloaded' });
  await beginScriptureCopying(page, 'normal');
  const alignBtn = page.locator('.editor-align-btn');
  if (await alignBtn.isVisible() && await alignBtn.getAttribute('aria-pressed') !== 'true') {
    await alignBtn.click();
    await expect(alignBtn).toHaveAttribute('aria-pressed', 'true');
  }
  await chooseCopyReference(page, 2, 2);
  await expect(page.locator('.reference-counter')).toHaveText('Phẩm 3/15');
}

test('copies 1 complete Phẩm of Kinh Địa Tạng continuously on mobile 390px without glued words, double dots, or lost progress', async ({ page }) => {
  test.setTimeout(90_000);
  const pageErrors: Error[] = [];
  page.on('pageerror', err => pageErrors.push(err));
  await openChapter2(page);

  const editor = page.getByRole('textbox', { name: 'Tự gõ bản chép của bạn', exact: true });
  await editor.focus();

  const ch2Blocks = book.chapters[1].blocks.map(plainSourceBlock);
  expect(ch2Blocks.length).toBe(8);

  // Type first block character-by-character to verify real keystrokes & formatting.
  await editor.pressSequentially(ch2Blocks[0] + '\n');
  await expect(editor.locator('[data-copy-line="0"] strong')).toContainText('KINH ĐỊA TẠNG BỒ TÁT BỔN NGUYỆN');
  await expect(editor).toContainText('PHÂN THÂN TẬP HỘI');
  await expect(editor.locator('[data-copy-line="0"]')).toHaveCSS('text-align', 'center');

  // Verify no double-dot "· ·" in mobile .session-bar when .session-local-status is hidden.
  const sessionBarText = (await page.locator('.session-bar > span').first().innerText()).replace(/\s+/g, ' ').trim();
  expect(sessionBarText).not.toContain('· ·');

  // Verify .source-line--current does not use negative box-shadow overlapping text.
  const currentLineShadow = await page.locator('.source-line--current').first().evaluate(el => getComputedStyle(el).boxShadow);
  expect(currentLineShadow).toBe('none');

  // Type blocks 1..6 via realistic insertText per paragraph/block, and final block via pressSequentially.
  for (let i = 1; i < ch2Blocks.length - 1; i++) {
    const lines = ch2Blocks[i].split('\n');
    for (const line of lines) {
      await page.keyboard.insertText(line);
      await page.keyboard.press('Enter');
    }
  }
  await editor.pressSequentially(ch2Blocks[ch2Blocks.length - 1]);

  // Verify full chapter word counter reaches 100% matched === total.
  await expect.poll(async () => {
    const stat = await page.locator('.source-sync-stat').textContent();
    const match = stat?.match(/(\d+)\/(\d+)/);
    return match ? { matched: Number(match[1]), total: Number(match[2]) } : null;
  }, { timeout: 10_000 }).toEqual(expect.objectContaining({ matched: expect.any(Number), total: expect.any(Number) }));

  const finalStat = await page.locator('.source-sync-stat').textContent();
  const match = finalStat?.match(/(\d+)\/(\d+)/);
  expect(match).not.toBeNull();
  expect(Number(match![1])).toBe(Number(match![2]));

  // Verify "Rà soát" reports complete with 0 issues.
  await page.getByRole('button', { name: 'Rà soát đoạn này', exact: true }).click();
  await expect(page.getByText('Đoạn này đã chép đúng bản kinh.')).toBeVisible();

  // Reload, re-enter the writing sheet, and verify the full Phẩm draft persists intact.
  const expectedLength = (await editor.innerText()).trim().length;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await beginScriptureCopying(page, 'normal');
  await chooseCopyReference(page, 2, 2);
  await expect(editor).toBeVisible();
  await expect.poll(async () => (await editor.innerText()).trim().length).toBeGreaterThanOrEqual(expectedLength - 5);

  // Advance to Phẩm 3 cleanly.
  const nextBtn = page.locator('.bottom-action-bar button.primary-gold.section-ready');
  await expect(nextBtn).toBeVisible();
  await expect(nextBtn).toBeEnabled();
  await nextBtn.click();
  await expect(page.locator('.reference-counter')).toHaveText('Phẩm 4/15', { timeout: 10_000 });
  await expect(page.locator('#copy-source-text')).toContainText('QUÁN CHÚNG SANH NGHIỆP DUYÊN');
  expect(pageErrors).toEqual([]);
});

test('supports both mobile soft keyboard (IME + non-cancelable Space/Enter) and external hardware keyboard (Ẩn phím, Ctrl+B/I, Ctrl+End)', async ({ page }) => {
  await page.goto('/tu-tap/chep-kinh', { waitUntil: 'domcontentloaded' });
  await beginScriptureCopying(page, 'normal');
  const alignBtn = page.locator('.editor-align-btn');
  if (await alignBtn.isVisible() && await alignBtn.getAttribute('aria-pressed') !== 'true') {
    await alignBtn.click();
    await expect(alignBtn).toHaveAttribute('aria-pressed', 'true');
  }

  const editor = page.getByRole('textbox', { name: 'Tự gõ bản chép của bạn', exact: true });
  await expect(editor).toHaveAttribute('inputmode', 'text');
  await editor.focus();

  // 1) Simulate Mobile Soft Keyboard (Android Gboard IME composition + non-cancelable Space + next word).
  await page.evaluate(() => {
    const el = document.getElementById('copy-text')!;
    const ensureTextNode = () => {
      let node = el.querySelector('span, strong')?.firstChild;
      if (!node) {
        const line = el.querySelector('[data-copy-line]') ?? el;
        const span = document.createElement('span');
        node = document.createTextNode('');
        span.append(node);
        line.append(span);
      }
      return node as Text;
    };
    const commitWord = (word: string, trailing: string) => {
      el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      const node = ensureTextNode();
      node.appendData(word);
      el.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText', data: word, isComposing: true, bubbles: true }));
      el.dispatchEvent(new CompositionEvent('compositionend', { data: word, bubbles: true }));
      if (trailing) {
        el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: trailing, isComposing: false, bubbles: true, cancelable: false }));
        const latest = ensureTextNode();
        latest.appendData(trailing);
        const sel = window.getSelection()!;
        const r = document.createRange();
        r.setStart(latest, latest.length);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
        el.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: trailing, isComposing: false, bubbles: true }));
      }
    };
    commitWord('tinh', ' ');
    commitWord('khau', ' ');
    commitWord('nghiep', ' ');
    commitWord('chon', ' ');
    commitWord('ngon', ' ');
    commitWord('tu', ' ');
    commitWord('ri', '');
  });

  await expect(editor.locator('[data-copy-line="0"] strong')).toContainText('tinh khau nghiep chon ngon');
  await expect(editor.locator('[data-copy-line="1"] strong')).toContainText('tu ri');
  const rawMobile = await editor.innerText();
  expect(rawMobile).not.toMatch(/ngontu/i);

  // 2) Switch to External Hardware Keyboard mode via "Ẩn phím" (inputmode="none").
  await page.getByRole('button', { name: 'Ẩn phím', exact: true }).click();
  await expect(editor).toHaveAttribute('inputmode', 'none');

  // Toggle "Căn lề" OFF to verify external keyboard Ctrl+B / Ctrl+I formatting on selected word.
  await alignBtn.click();
  await expect(alignBtn).toHaveAttribute('aria-pressed', 'false');
  await editor.focus();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Nam');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.press('ControlOrMeta+i');
  await expect(editor.locator('strong')).toContainText('Nam');
  const italicStyle = await editor.locator('strong [style*="italic"]').last().evaluate(el => getComputedStyle(el).fontStyle);
  expect(italicStyle).toBe('italic');

  // Verify Backspace & Ctrl+Z undo work cleanly with external keyboard, and "Mở phím" restores inputmode="text".
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Backspace');
  await expect(editor).toContainText('Na');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(editor).toContainText('Nam');
  await page.getByRole('button', { name: 'Mở phím', exact: true }).click();
  await expect(editor).toHaveAttribute('inputmode', 'text');
});

test('keeps editor focus after closing Mục lục, updates copying fonts, and renders continuous scrollable Ghost per Mục lục section', async ({ page }) => {
  await page.goto('/tu-tap/chep-kinh', { waitUntil: 'domcontentloaded' });
  await beginScriptureCopying(page, 'ghost');

  const editor = page.getByRole('textbox', { name: 'Tự gõ bản chép của bạn', exact: true });
  await expect(editor).toHaveAttribute('data-has-ghost', 'true');
  await editor.focus();
  await expect(editor).toBeFocused();

  // 1) Verify updated font picker list: NVN Grand Hotel & Alex Brush present; 3 old fonts removed.
  await page.locator('.font-select-btn').click();
  const fontList = page.getByRole('listbox', { name: 'Danh sách phông chữ', exact: true });
  await expect(fontList.getByRole('option')).toHaveCount(4);
  await expect(fontList.getByRole('option', { name: 'NVN Grand Hotel', exact: true })).toBeVisible();
  await expect(fontList.getByRole('option', { name: 'Alex Brush', exact: true })).toBeVisible();
  await expect(fontList.getByRole('option', { name: /Hipsteria|Autogate|Brignola/ })).toHaveCount(0);
  await fontList.getByRole('option', { name: 'NVN Grand Hotel', exact: true }).click();
  await expect(editor).toBeFocused();

  // 2) Verify Phẩm 1/15 Ghost sheet contains the entire opening section (scrolls from start to CHÚ ĐẠI BI).
  const ghost = page.locator('.rich-copy-ghost');
  await expect(ghost).toContainText('TỊNH KHẨU NGHIỆP CHƠN NGÔN');
  await expect(ghost).toContainText('CHÚ ĐẠI BI');
  await expect(ghost).toContainText('Bổn Tôn Địa Tạng Bồ Tát Ma Ha Tát');
  const ghostScrollable = await editor.evaluate(el => el.scrollHeight > el.clientHeight);
  expect(ghostScrollable).toBe(true);

  // Type a few characters in Phẩm 1/15, then open Mục lục and close it — editor focus must stay active!
  await editor.pressSequentially('tinh');
  await expect(editor).toContainText('TỊNH ');

  await page.getByRole('button', { name: 'Mục lục', exact: true }).click();
  const tocDialog = page.getByRole('dialog', { name: 'Mục lục kinh mẫu', exact: true });
  await expect(tocDialog).toBeVisible();
  const tocOverflow = await tocDialog.evaluate(el => getComputedStyle(el).overflowY);
  expect(tocOverflow).toBe('hidden');
  await tocDialog.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(tocDialog).toHaveCount(0);
  await expect(editor).toBeFocused();

  // 3) Switch via Mục lục to Phẩm 2/15 (PHẨM 1) and verify the whole chapter is rendered & scrollable in Ghost,
  // while Phẩm 1/15's draft remains preserved.
  await chooseCopyReference(page, 1, 1);
  await expect(ghost).toContainText('KINH ĐỊA TẠNG BỒ TÁT BỔN NGUYỆN');
  await expect(ghost).toContainText('THẦN THÔNG TRÊN CUNG TRỜI ĐAO LỢI');
  const ch1Scrollable = await editor.evaluate(el => el.scrollHeight > el.clientHeight);
  expect(ch1Scrollable).toBe(true);
  await expect(editor).toBeFocused();

  await chooseCopyReference(page, 0, 0);
  await expect(editor).toContainText('TỊNH ');
});
