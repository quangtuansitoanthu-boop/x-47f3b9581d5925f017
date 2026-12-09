import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const pagePath = resolve('src/routes/tu-tap/chep-kinh/+page.svelte');
const pageSource = readFileSync(pagePath, 'utf8');

describe('Copying page TOC overflow & freeform Normal mode regressions', () => {
  it('lays out reference TOC items in a vertical flex column with auto height so 2-line titles never overflow', () => {
    expect(pageSource).toMatch(/\.copy-reference-toc-dialog nav\{[^}]*display:flex;flex-direction:column/);
    expect(pageSource).toMatch(/\.copy-reference-toc-dialog nav button\{[^}]*flex:0 0 auto;[^}]*height:auto/);
  });

  it('removes auto-align mode in Normal copying while keeping automatic reference tracking', () => {
    expect(pageSource).not.toContain('editorAutoAlign');
    expect(pageSource).not.toContain('editor-align-btn');
    expect(pageSource).not.toContain('Căn lề giống kinh mẫu');
    expect(pageSource).toContain('autoAlign={false}');
    expect(pageSource).toContain('copyingCursorPosition(activeBlockSentences, activeFollowTyped)');
  });

  it('defaults Normal copying runs to justify alignment', () => {
    expect(pageSource).toMatch(/editorTextRuns\([^)]*\)[\s\S]*?align:\s*'justify'/);
  });

  it('auto-focuses #copy-text and requests native soft keyboard when entering copying mode', () => {
    const beginStart = pageSource.indexOf('async function beginWriting(');
    const beginEnd = pageSource.indexOf('function onSelectChapter(');
    expect(beginStart).toBeGreaterThan(-1);
    expect(beginEnd).toBeGreaterThan(beginStart);
    const beginBody = pageSource.slice(beginStart, beginEnd);
    expect(beginBody).toContain('flushSync(');
    expect(beginBody).toContain('softKeyboardHidden = false');
    expect(beginBody).toContain('focusEditorForTyping');
    expect(beginBody).not.toContain('writingTitle?.');

    const selectStart = pageSource.indexOf('async function selectCopyMode(');
    const selectEnd = pageSource.indexOf('async function finishCopying(');
    expect(selectStart).toBeGreaterThan(-1);
    const selectBody = pageSource.slice(selectStart, selectEnd);
    expect(selectBody).toContain('primeMobileKeyboardGesture()');

    const nativeSystemBars = readFileSync(resolve('src/lib/browser/native-system-bars.ts'), 'utf8');
    expect(nativeSystemBars).toContain('export async function requestNativeSoftKeyboard');

    const androidPlugin = readFileSync(resolve('android/app/src/main/java/vn/quangtu/tutam/AppSystemBarsPlugin.java'), 'utf8');
    expect(androidPlugin).toContain('public void showSoftKeyboard(');
  });

  it('labels the bottom next-chapter button as Phẩm tiếp in both copying modes', () => {
    expect(pageSource).toContain("{localizeUi('Phẩm tiếp')} →");
    expect(pageSource).not.toContain("{referenceIndex + 2} →");
    expect(pageSource).not.toContain("{chapterNumber + 1} →");

    const enJson = JSON.parse(readFileSync(resolve('src/lib/i18n/copying-interface-en.json'), 'utf8'));
    expect(enJson['Phẩm tiếp']).toBe('Next chapter');
  });

  it('keeps Normal mode on the selected reference section after chooseReference and subsequent typing', () => {
    expect(pageSource).toContain('const preferredReferenceSection = $derived(');
    expect(pageSource).toMatch(/caretAtBlock[\s\S]*?preferredReferenceSection/);
    expect(pageSource).toMatch(/if \(continuous && chapter\)[\s\S]*?preferredReferenceSection/);
    expect(pageSource).toMatch(/chooseReference\([\s\S]*?caretPosition = null/);
  });

  it('provides Bookerly, Mali, Playpen Sans, Patrick Hand, and Playwrite VN (OFL) while removing NVN Grand Hotel and Alex Brush', () => {
    const fontsCss = readFileSync(resolve('src/lib/styles/copying-fonts.css'), 'utf8');
    expect(fontsCss).toContain('CopyPlaypenSans');
    expect(fontsCss).toContain('CopyPatrickHand');
    expect(fontsCss).toContain('CopyPlaywriteVN');
    expect(fontsCss).not.toContain('CopyGrandHotel');
    expect(fontsCss).not.toContain('CopyAlexBrush');
    expect(fontsCss).not.toContain('NVN-GrandHotel-VH.ttf');
    expect(fontsCss).not.toContain('AlexBrush-Regular.ttf');

    for (const id of ['reader', 'mali', 'playpen-sans', 'patrick-hand', 'playwrite-vn']) {
      expect(pageSource).toContain(`id: '${id}'`);
    }
    expect(pageSource).not.toContain("id: 'grand-hotel'");
    expect(pageSource).not.toContain("id: 'alex-brush'");

    for (const file of [
      'PlaypenSans-Variable.ttf',
      'playpen-sans-OFL.txt',
      'PatrickHand-Regular.ttf',
      'patrick-hand-OFL.txt',
      'PlaywriteVN-Variable.ttf',
      'playwrite-vn-OFL.txt',
    ]) {
      expect(existsSync(resolve('static/fonts/copying', file))).toBe(true);
    }
    for (const removed of ['NVN-GrandHotel-VH.ttf', 'AlexBrush-Regular.ttf', 'alex-brush-OFL.txt']) {
      expect(existsSync(resolve('static/fonts/copying', removed))).toBe(false);
    }
  });

  it('defaults Normal mode to Playwrite VN, Ghost mode to Playpen Sans, lineSpacing to 2x with 2.2/2.5/3x options, and refines compact options-panel', () => {
    const firstFontIdx = pageSource.indexOf("id: 'playwrite-vn'");
    const secondFontIdx = pageSource.indexOf("id: 'playpen-sans'");
    const thirdFontIdx = pageSource.indexOf("id: 'reader'");
    expect(firstFontIdx).toBeGreaterThan(-1);
    expect(secondFontIdx).toBeGreaterThan(firstFontIdx);
    expect(thirdFontIdx).toBeGreaterThan(secondFontIdx);

    expect(pageSource).toContain("bookSnapshot?.mode === 'ghost' ? 'playpen-sans' : 'playwrite-vn'");
    expect(pageSource).toContain('let lineSpacing = $state(2.2);');
    expect(pageSource).toContain('[1.5,1.8,1.9,2,2.2,2.5,3]');
    expect(pageSource).toContain('draft.previousRuns.slice(-1)');
    expect(pageSource).not.toContain('id="mobile-copy-block"');
    expect(pageSource).not.toContain('for="mobile-copy-block"');
    expect(pageSource).toContain('<div id="copy-options" class="options-panel" role="dialog"');
    expect(pageSource).toMatch(/\.options-panel\{[^}]*width:min\(372px[^}]*background:var\(--card\)/);
    expect(pageSource).toMatch(/\.options-panel>\.panel-heading\{[^}]*top:0;z-index:2;[^}]*background:var\(--card\)/);
    expect(pageSource).toMatch(/\.paper-swatch\{[^}]*width:18px;height:18px;[^}]*border-radius:50%/);
  });

  it('pins the reference scripture to top when selecting any TOC item in Normal mode and resumes auto-follow on typing', () => {
    expect(pageSource).toContain('let pinSourceToTop = $state(false);');
    expect(pageSource).toMatch(/chooseReference[\s\S]*?if \(!ghostEnabled\) \{\s*pinSourceToTop = true;/);
    expect(pageSource).toMatch(/const pinnedTop = pinSourceToTop && !ghostEnabled;[\s\S]*?if \(pinnedTop\) \{\s*panel\.scrollTop = 0;/);
    expect(pageSource).toMatch(/function input\([\s\S]*?pinSourceToTop = false;/);
  });

  it('tracks reference words in Normal mode after selecting a TOC section in a chapter with existing text', () => {
    expect(pageSource).toContain('let sectionFollowStartOffset = $state(0);');
    expect(pageSource).toMatch(/chooseReference[\s\S]*?sectionFollowStartOffset = chapterNumber === item\.chapter \? text\.length : 0;/);
    expect(pageSource).toMatch(/caretAtBlock[\s\S]*?preferredReferenceSection\.ranges[\s\S]*?sectionFollowStartOffset[\s\S]*?copyingBlockOffsetAtCaret\(sectionSources,\s*sectionTyped/);
  });

  it('preserves bookSnapshot during same-book chapter switches so Ghost mode does not flicker to Normal mode', () => {
    expect(pageSource).toMatch(/const keepSameBookSnapshot = Boolean\([\s\S]*?bookSnapshot[\s\S]*?viewScope === nextScope[\s\S]*?book\?\.id === id/);
    expect(pageSource).toContain('if (!keepSameBookSnapshot) bookSnapshot = null;');
  });

  it('starts word tracking from range.start on shared boundary blocks and heals stale block on empty chapters', () => {
    expect(pageSource).toMatch(/currentPosition = \$derived\.by\(\(\) => \{[\s\S]*?range && range\.start > 0[\s\S]*?activeBlockSentences\.slice\(firstSentence\)/);
    expect(pageSource).toMatch(/caretAtBlock[\s\S]*?sectionSources = sectionRanges\.map\(r => copySourceText\(chapter\.blocks\[r\.block\] \?\? ''\)\.slice\(r\.start, r\.end\)\)/);
    expect(pageSource).toMatch(/saved\.block > 0 && saved\.texts\.every\(t => !t\)[\s\S]*?copyReferenceDraftBlock\(/);
  });

  it('keeps editingContext stable across block boundaries in continuous Ghost mode and formats with ghostSectionSentences', () => {
    expect(pageSource).toContain('if (ghostEnabled) return formatTypedCopy(isContinuousGhost ? ghostSectionSentences : sourceSentences, value);');
    expect(pageSource).toMatch(/editingContext=\{isContinuousNormal[\s\S]*?: isContinuousGhost[\s\S]*?referenceSection\?\.id/);
  });

  it('draws :focus-visible on inner pill/chip instead of clipped 44px wrapper buttons and never forces focus onto Rà soát button on click', () => {
    expect(pageSource).toContain('.bottom-btn:focus-visible,.tool-btn.is-compact:focus-visible,.source-zoom-btn:focus-visible{outline:none}');
    expect(pageSource).toContain('.bottom-btn:focus-visible .bottom-pill,.tool-btn.is-compact:focus-visible .tool-chip,.source-zoom-btn:focus-visible .source-zoom-chip{outline:2px solid var(--gold);outline-offset:2px}');

    const reviewStart = pageSource.indexOf('function review(');
    const reviewEnd = pageSource.indexOf('function disallow(');
    expect(reviewStart).toBeGreaterThan(-1);
    expect(reviewEnd).toBeGreaterThan(reviewStart);
    const reviewBody = pageSource.slice(reviewStart, reviewEnd);
    expect(reviewBody).not.toContain('.focus(');
    expect(reviewBody).toContain('cancelAutoAdvance()');
  });

  it('guards checkTypingAutoAdvance against open overlays and cancels pending auto-advance when opening dialogs or sheets', () => {
    expect(pageSource).toContain('function hasBlockingOverlay(): boolean');
    expect(pageSource).toMatch(/function checkTypingAutoAdvance[\s\S]*?hasBlockingOverlay\(\)/);
    expect(pageSource).toMatch(/autoAdvanceTimer = setTimeout\(\(\) => \{[\s\S]*?hasBlockingOverlay\(\)/);
    expect(pageSource).toMatch(/function openSourceToc\(\) \{[\s\S]*?cancelAutoAdvance\(\);/);
    expect(pageSource).toMatch(/function openFontSheet\(\) \{[\s\S]*?cancelAutoAdvance\(\);/);
    expect(pageSource).toMatch(/function openSizeSheet\(\) \{[\s\S]*?cancelAutoAdvance\(\);/);
    expect(pageSource).toMatch(/async function toggleOptions\(\) \{[\s\S]*?cancelAutoAdvance\(\);/);
  });

  it('passes effectiveAnchorBlock() to compareChapterCopy in review() so Normal-mode review never mis-anchors Chapter 13 to shared block 9', () => {
    const reviewStart = pageSource.indexOf('function review(');
    const reviewEnd = pageSource.indexOf('function disallow(');
    const reviewBody = pageSource.slice(reviewStart, reviewEnd);
    expect(reviewBody).toContain('compareChapterCopy(chapter.blocks, text, effectiveAnchorBlock())');
    expect(reviewBody).not.toContain('compareChapterCopy(chapter.blocks, text, block)');
  });

  it('clears stale chapter text immediately on chapter/section switches and keeps ghost/source sentences rendered while loading', () => {
    expect(pageSource).toContain('function primeChapterTransitionView(');
    expect(pageSource).toMatch(/triggerAutoAdvanceBlock[\s\S]*?primeChapterTransitionView\(chapterNumber \+ 1\);/);
    expect(pageSource).toMatch(/onSelectChapter[\s\S]*?primeChapterTransitionView\(nextChapter,/);
    expect(pageSource).toMatch(/if \(isContinuousGhost\) \{\s*block = nextBlock;\s*const selection = workspace\.selectBlock\(nextBlock\);\s*syncView\(\);\s*refreshEditor\(\);\s*editor\?\.resetScroll\(\);\s*await selection;/);
    expect(pageSource).toMatch(/const sourceSentences = \$derived\.by\(\(\) => \{\s*if \(!chapter\) return \[\];/);
    expect(pageSource).toMatch(/const ghostSectionSentences = \$derived\.by\(\(\) => \{\s*if \(!ghostEnabled \|\| !book \|\| !chapter \|\| book\.id !== selected \|\| !referenceSection \|\| referenceSection\.chapter !== chapterNumber\)/);
  });

  it('prefixes Chép kinh logs in PracticeTracker so Công phu của tôi clearly shows Chép kinh: <tên bộ kinh>', () => {
    const trackerSource = readFileSync(resolve('src/lib/components/practice/tracker/PracticeTracker.svelte'), 'utf8');
    expect(trackerSource).toContain("if (log.type === 'Chép kinh')");
    expect(trackerSource).toContain('`Chép kinh: ${cleaned}`');
    expect(trackerSource).toContain('`Scripture Transcription: ${cleaned}`');
    expect(trackerSource).toContain('!practiceSpecificName(log).includes(log.note.trim())');
  });

  it('hides and marks inert the floating AudioMiniPlayer and its restore pill while copying-workspace-open is active', () => {
    expect(pageSource).toContain('.pt-mini-player,.pt-mp-restore-float');
    expect(pageSource).toContain(':global(.copying-workspace-open .pt-mini-player)');
    expect(pageSource).toContain(':global(.copying-workspace-open .pt-mp-restore-float)');
  });

  it('auto-dismisses copying banners after 10s without manual X close buttons and stacks compactly on mobile', () => {
    expect(pageSource).toContain('const COPY_BANNER_AUTO_DISMISS_MS = 10_000;');
    expect(pageSource).not.toContain('guestBannerTimer');
    expect(pageSource).not.toContain('clearGuestBannerTimer');
    expect(pageSource).not.toContain('dismissGuestBanner');
    expect(pageSource).not.toContain('guest-close-btn');

    // Auto-dismiss $effect hooks with cleanup for each banner group
    expect(pageSource).toMatch(/\$effect\(\(\)\s*=>\s*\{[\s\S]*?step !== 'write' \|\| !showGuestBanner[\s\S]*?showGuestBanner = false;[\s\S]*?COPY_BANNER_AUTO_DISMISS_MS[\s\S]*?return \(\) => clearTimeout\(timer\);/);
    expect(pageSource).toMatch(/\$effect\(\(\)\s*=>\s*\{[\s\S]*?!message \|\| networkBusy \|\| saveFeedback[\s\S]*?message = '';[\s\S]*?COPY_BANNER_AUTO_DISMISS_MS[\s\S]*?return \(\) => clearTimeout\(timer\);/);
    expect(pageSource).toMatch(/\$effect\(\(\)\s*=>\s*\{[\s\S]*?!localError \|\| !localStatus \|\| !draft[\s\S]*?localErrorBannerDismissed = true;[\s\S]*?COPY_BANNER_AUTO_DISMISS_MS[\s\S]*?return \(\) => clearTimeout\(timer\);/);
    expect(pageSource).toMatch(/\$effect\(\(\)\s*=>\s*\{[\s\S]*?\(!bookComplete && !chapterComplete\) \|\| completionError[\s\S]*?completionBannerDismissed = true;[\s\S]*?COPY_BANNER_AUTO_DISMISS_MS[\s\S]*?return \(\) => clearTimeout\(timer\);/);
    expect(pageSource).toMatch(/\$effect\(\(\)\s*=>\s*\{[\s\S]*?step !== 'choose' \|\| !showIntro[\s\S]*?dismissIntro\(\);[\s\S]*?COPY_BANNER_AUTO_DISMISS_MS[\s\S]*?return \(\) => clearTimeout\(timer\);/);

    // No manual X close button on .message, .options-message, or .guest-draft, while preserving E2E action buttons
    expect(pageSource).toContain('{#if message && !optionsOpen && !saveFeedback}<div class="message" role="status"><p>{message}</p></div>{/if}');
    expect(pageSource).toContain('{#if message}<div class="options-message" role="status"><p>{message}</p></div>{/if}');
    expect(pageSource).toContain('Tiếp tục bản chép khách trong tài khoản');
    expect(pageSource).toContain('Đã hiểu');

    // Compact responsive CSS without 18vh clipping or squeezed text on mobile
    expect(pageSource).toMatch(/\.guest-draft\{[^}]*flex-wrap:wrap[^}]*flex-shrink:0/);
    expect(pageSource).not.toMatch(/\.guest-draft\{[^}]*max-height:18vh/);
    expect(pageSource).not.toMatch(/\.message\{[^}]*max-height:18vh/);
    expect(pageSource).toMatch(/@media\(max-width:700px\)\{[\s\S]*?\.guest-draft,\.completion-banner\{flex-direction:column;align-items:stretch;gap:6px\}/);
  });
});
