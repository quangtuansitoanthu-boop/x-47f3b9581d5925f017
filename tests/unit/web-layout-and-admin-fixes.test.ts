import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Web layout and admin editing regressions', () => {
  it('prevents WeeklyLunarStrip from overflowing its column on desktop home layout', () => {
    const home = readFileSync('src/routes/+page.svelte', 'utf8');
    expect(home).toContain('@container (min-width: 780px)');
    expect(home).not.toContain('@container (min-width: 640px)');
    expect(home).toContain('minmax(370px, 1fr)');
    expect(home).toContain('@media (max-width: 840px)');
  });

  it('prevents HomeDivinationLinks titles from truncating in the narrow PC right column', () => {
    const divination = readFileSync('src/lib/components/home/HomeDivinationLinks.svelte', 'utf8');
    expect(divination).toContain('container-type: inline-size');
    expect(divination).toContain('@media (min-width: 541px)');
    expect(divination).toContain('@container (max-width: 480px)');
    expect(divination).toContain('grid-template-columns: minmax(0, 1fr)');
  });

  it('wires inline Web admin album editing and desktop 2-column grid on /phap-thoai', () => {
    const talksPage = readFileSync('src/routes/phap-thoai/+page.svelte', 'utf8');
    const catalog = readFileSync('src/lib/components/audio/AudioCatalog.svelte', 'utf8');

    expect(talksPage).toContain('isNativeAdminReadOnly');
    expect(talksPage).toContain('AudioAdminPanel');
    expect(talksPage).toContain('showTools={false}');
    expect(talksPage).toContain('showManualAction={false}');
    expect(talksPage).toContain('onEdit={(album) => openAlbumEditor(album.id)}');
    expect(talksPage).toContain('onOfflineChanged={refreshClientCollections}');
    expect(talksPage).toContain('@media (min-width: 1200px)');
    expect(talksPage).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');

    expect(catalog).toContain('.pt-card-edit{position:static;z-index:6;min-width:44px;min-height:44px;');
    expect(catalog).not.toContain('.pt-card-edit{position:absolute;');
  });

  it('restores search and filter toolbars in admin talk, book, and practice managers', () => {
    for (const file of [
      'src/lib/components/admin/talks/AdminTalkManager.svelte',
      'src/lib/components/admin/books/BookManager.svelte',
      'src/lib/components/admin/practice/AdminPracticeManager.svelte',
    ]) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).toContain('class="admin-inventory-toolbar"');
      expect(source, file).toContain('bind:value={query}');
      expect(source, file).toContain('<select');
      expect(source, file).toContain('admin-approval-nav');
      expect(source, file).toContain('!readOnly');
    }
  });

  it('mounts lazy admin create/import modals on /kinh-sach and cleans removed CKEditor optimizeDeps', () => {
    const kinhSach = readFileSync('src/routes/kinh-sach/+page.svelte', 'utf8');
    const viteConfig = readFileSync('vite.config.ts', 'utf8');

    expect(kinhSach).toContain('invalidateArticleState');
    expect(kinhSach).toContain('ArticleAdminModal.svelte');
    expect(kinhSach).toContain('ImportJsonModal.svelte');
    expect(kinhSach).toContain('{#if editingArticle && canManage}');
    expect(kinhSach).toContain('{#if importJsonOpen && canManage}');
    expect(viteConfig).not.toContain('@ckeditor/ckeditor5-build-decoupled-document');
  });

  it('prevents root scrollbar viewport desync and right-edge clipping on mobile web / Chrome iPhone emulation', () => {
    const globalCss = readFileSync('src/lib/styles/global.css', 'utf8');
    const shellCss = readFileSync('src/lib/styles/master-shell.css', 'utf8');
    const masterShell = readFileSync('src/lib/components/layout/MasterShell.svelte', 'utf8');

    // Touch-device scrollbar hiding on web must not mutate :root/html/body scrollbars.
    expect(globalCss).toMatch(/@media\s*\(hover:\s*none\)\s*and\s*\(pointer:\s*coarse\)\s*\{\s*body\s+\*/s);
    expect(globalCss).toContain('body *::-webkit-scrollbar');
    expect(globalCss).toContain(":root[data-native-app='true'] * {");

    // Web html/body keep standard root viewport overflow propagation; native WebView overrides stay scoped.
    expect(shellCss).toMatch(/html\s*\{[^}]*overflow-x:\s*hidden;[^}]*\}/s);
    expect(shellCss).not.toMatch(/html\s*\{[^}]*overflow-y:\s*auto;/s);
    expect(shellCss).not.toMatch(/\nbody\s*\{[^}]*overflow-x:\s*clip;/s);
    expect(shellCss).toMatch(/:root\[data-native-app='true'\]\s*\{\s*overflow-y:\s*auto;/s);
    expect(shellCss).toMatch(/:root\[data-native-app='true'\]\s+body\s*\{[^}]*overflow-x:\s*clip;/s);

    // Web shell and bottom nav clamp to --mobile-vv-width when Chrome DevTools desyncs layoutWidth vs visualViewport.
    expect(shellCss).toContain(":root:not([data-native-app='true']) .qts-shell");
    expect(shellCss).toContain('max-width: var(--mobile-vv-width, 100%);');
    expect(shellCss).toContain(":root:not([data-native-app='true']):not([data-narrow-screen='true']) .qts-bottom-nav");

    expect(masterShell).toContain('window.visualViewport');
    expect(masterShell).toContain('--mobile-vv-width');
    expect(masterShell).toContain("vv?.addEventListener('resize', sync)");
    expect(masterShell).toContain("vv?.removeEventListener('resize', sync)");
  });
});
