import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderPracticeContent } from '$lib/domain/practice/content';
import { renderReaderContent } from '$lib/components/reader/content-renderer';

describe('PracticePreview UI harmony & malformed aligned bold normalization', () => {
  it('removes orphan ** lines and rejoins split aligned bold headings in scripture content', () => {
    const sample = [
      '{align:center|NAM-MÔ HƯƠNG-VÂN-CÁI BỒ-TÁT. (3 lần)}',
      '{align:justify|**}',
      '{align:center|**TỊNH KHẨU NGHIỆP CHÂN-NGÔN**}',
      '{align:center|**}',
      '{align:center|ÁN THỔ-ĐỊA CHÂN-NGÔN**}',
    ].join('\n');

    const practiceHtml = renderPracticeContent(sample);
    const readerHtml = renderReaderContent(sample);

    for (const html of [practiceHtml, readerHtml]) {
      expect(html).not.toContain('**');
      expect(html).toContain('<strong>TỊNH KHẨU NGHIỆP CHÂN-NGÔN</strong>');
      expect(html).toContain('<span class="tt-content__line tt-content__line--center"><strong>ÁN THỔ-ĐỊA CHÂN-NGÔN</strong></span>');
    }
  });

  it('syncs top SiteHeader (.qts-nav) with active PracticePreview paper while keeping practice/chapter hidden', () => {
    const masterShell = readFileSync('src/lib/styles/master-shell.css', 'utf8');
    const globalCss = readFileSync('src/lib/styles/global.css', 'utf8');

    for (const bg of ['white', 'cream', 'gray', 'dark', 'purple']) {
      expect(masterShell).toMatch(new RegExp(`\\.tt-preview\\[data-read-bg='${bg}'\\]\\)\\s*:is\\(\\.tt-topbar,\\s*\\.qts-nav\\)`));
    }
    expect(masterShell).toMatch(/:root:has\(\.tt-preview\[data-read-bg\]\)\s*\.qts-nav\s*\{[^}]*--reading-chrome-paper/s);
    expect(masterShell).toContain(':root:has(.tt-practice, .tt-chapter-reader) .qts-nav { display: none !important; }');
    expect(globalCss).toMatch(/:root\[data-native-app='true'\]:has\(\.tt-preview\[data-read-bg\]\)\s*\.qts-nav\s*\{[^}]*var\(--reading-chrome-paper,\s*var\(--bg\)\)\s*!important/s);
  });

  it('harmonizes PracticePreview cards/tools with reading paper and wires scroll-aware ReaderToolsPanel', () => {
    const preview = readFileSync('src/lib/components/practice/reader/PracticePreview.svelte', 'utf8');
    const toolbar = readFileSync('src/lib/components/reader/ReaderToolbar.svelte', 'utf8');
    const panel = readFileSync('src/lib/components/reader/ReaderToolsPanel.svelte', 'utf8');

    expect(preview).toContain('data-read-bg={isReadingChapter || isSingleTextScripture ? background : (themeStore?.paper ?? readBackground)}');
    expect(preview).toContain('windowScroll={true}');
    expect(preview).toContain('scrollElement={scrollArea}');
    expect(preview).not.toContain('rgba(255,255,255,.7)');
    expect(preview).not.toContain('rgba(255,255,255,.68)');
    expect(preview).toMatch(/\.tt-preview\s*:global\(\.reader-tools-toggle\)\s*\{[^}]*var\(--preview-paper/s);

    expect(toolbar).toContain('windowScroll?: boolean');
    expect(toolbar).toContain('<ReaderToolsPanel {scrollElement} {windowScroll}>');
    expect(panel).toContain('windowScroll = false');
    expect(panel).toContain('class:scroll-aware={isScrollAware}');
  });
});
