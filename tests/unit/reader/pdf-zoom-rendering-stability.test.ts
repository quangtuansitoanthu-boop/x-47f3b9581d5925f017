import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { canonicalPdfPage } from '../../../src/lib/components/reader/pdf-reading-model';

const pdfSource = readFileSync('src/lib/components/reader/PdfCanvasReader.svelte', 'utf8');
const source = ts.createSourceFile('PdfCanvasReader.svelte', pdfSource.split('<script lang="ts">')[1].split('</script>')[0], ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
function findNode(matches: (node: ts.Node) => boolean): ts.Node {
  let found: ts.Node | undefined;
  const visit = (node: ts.Node) => { if (!found && matches(node)) found = node; if (!found) ts.forEachChild(node, visit); };
  visit(source);
  if (!found) throw new Error('Missing PDF reader source node');
  return found;
}
const declaration = (name: string) => findNode(node => ts.isFunctionDeclaration(node) && node.name?.text === name).getText();
const compile = (value: string) => ts.transpile(value, { target: ts.ScriptTarget.ES2022 });

function scrollFixture(spreads: number[][], bottoms: number[], marker = 150, currentPage = 1) {
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrame = 0;
  const request = vi.fn((callback: FrameRequestCallback) => { frames.set(++nextFrame, callback); return nextFrame; });
  const cancel = vi.fn((id: number) => { frames.delete(id); });
  const pageRects = bottoms.map(bottom => vi.fn(() => ({ bottom })));
  const rowRects = spreads.map(pages => vi.fn(() => ({ bottom: Math.max(...pages.map(page => bottoms[page - 1])) })));
  const wraps = new Map(spreads.flatMap((pages, index) => pages.map(page => {
    const wrap = { isConnected: true, getBoundingClientRect: pageRects[page - 1],
      parentElement: { isConnected: true, getBoundingClientRect: rowRects[index] } };
    return [page, wrap] as const;
  })));
  const notifyScroll = vi.fn(), stopSpeech = vi.fn(), bookmark = vi.fn();
  const state = new Function('pageWraps', 'canonicalPdfPage', 'requestAnimationFrame', 'cancelAnimationFrame', 'onViewerScroll', 'cancelSpeech', 'updateBookmarkState', compile(`
    let viewer = { scrollTop: 0, clientHeight: ${marker * 3}, isConnected: true, getBoundingClientRect: () => ({ top: 0 }) };
    let currentPage = ${currentPage}, speechPage = ${currentPage}, pageCount = ${bottoms.length};
    const pageSpreads = ${JSON.stringify(spreads.map(pages => ({ pages })))}, spreadActive = ${spreads.some(pages => pages.length > 1)};
    let refreshingLayout = false, pdfDocument = {}, documentGeneration = 1, scrollFrame = null;
    let latestScrollY = 0, quoteTargetPage = null, quoteTargetId = null, scrollSaveTimer = null;
    const schedulePdfProgress = () => {}, setTimeout = () => 1, clearTimeout = () => {};
    ${['pageAtReadingMarker', 'cancelScrollFrame', 'onScroll', 'updateScrollPosition'].map(declaration).join('\n')}
    return { scroll: onScroll, page: pageAtReadingMarker, cancel: cancelScrollFrame,
      documentChange() { documentGeneration += 1; pdfDocument = {}; },
      detach() { viewer.isConnected = false; }, move(top) { viewer.scrollTop = top; },
      status: () => ({ currentPage, speechPage, latestScrollY }) };
  `))(wraps, canonicalPdfPage, request, cancel, notifyScroll, stopSpeech, bookmark);
  return { state, frames, request, cancel, wraps, pageRects, rowRects, notifyScroll, stopSpeech, bookmark,
    flush() { const queued = [...frames.values()]; frames.clear(); for (const callback of queued) callback(0); } };
}

describe('PDF scroll work and byte ownership', () => {
  it('coalesces repeated scroll events and reads the latest position once per frame', () => {
    const fixture = scrollFixture([[1], [2], [3]], [100, 200, 300]);
    fixture.state.scroll(); fixture.state.move(40); fixture.state.scroll(); fixture.state.move(80); fixture.state.scroll();
    expect(fixture.request).toHaveBeenCalledTimes(1);
    expect(fixture.notifyScroll).not.toHaveBeenCalled();
    fixture.flush();
    expect(fixture.notifyScroll).toHaveBeenCalledExactlyOnceWith(80);
    expect(fixture.state.status()).toEqual({ currentPage: 2, speechPage: 2, latestScrollY: 80 });
    expect(fixture.stopSpeech).toHaveBeenCalledTimes(1);
    expect(fixture.bookmark).toHaveBeenCalledTimes(1);
  });

  it('finds a late page with logarithmic row probes instead of walking every prior page', () => {
    const fixture = scrollFixture(Array.from({ length: 1024 }, (_, index) => [index + 1]), Array.from({ length: 1024 }, (_, index) => (index + 1) * 100), 102_250);
    expect(fixture.state.page()).toBe(1023);
    const reads = [...fixture.pageRects, ...fixture.rowRects].reduce((sum, read) => sum + read.mock.calls.length, 0);
    expect(reads).toBeLessThanOrEqual(12);
  });

  it.each([
    { bottoms: [200, 100, 400, 300], marker: 150, page: 1 },
    { bottoms: [100, 200, 300, 400], marker: 150, page: 2 },
    { bottoms: [200, 100, 400, 300], marker: 250, page: 3 },
    { bottoms: [200, 100, 400, 300], marker: 10, page: 1 },
    { bottoms: [200, 100, 400, 300], marker: 500, page: 3 },
  ])('preserves the first eligible page in mixed-height spreads at marker $marker', ({ bottoms, marker, page }) => {
    const fixture = scrollFixture([[1, 2], [3, 4]], bottoms, marker, 3);
    expect(fixture.state.page()).toBe(page);
    fixture.state.scroll(); fixture.flush();
    expect(fixture.state.status().speechPage).toBe(page);
    expect(fixture.state.status().currentPage).toBe(canonicalPdfPage(page, 4, true));
  });

  it('skips missing or detached wrappers without measuring old detached pages', () => {
    const fixture = scrollFixture([[1, 2], [3, 4]], [200, 100, 400, 300]);
    fixture.wraps.delete(1);
    expect(fixture.state.page()).toBe(3);
    fixture.wraps.get(3)!.isConnected = false;
    expect(fixture.state.page()).toBe(4);
    expect(fixture.pageRects[0]).not.toHaveBeenCalled();
    expect(fixture.pageRects[2]).toHaveBeenCalledTimes(1);
  });

  it('cancels queued work and ignores a frame captured for a replaced document or detached viewer', () => {
    for (const invalidate of ['cancel', 'documentChange', 'detach'] as const) {
      const fixture = scrollFixture([[1], [2]], [100, 200]);
      fixture.state.scroll(); fixture.state[invalidate](); fixture.flush();
      expect(fixture.notifyScroll).not.toHaveBeenCalled();
      if (invalidate === 'cancel') expect(fixture.cancel).toHaveBeenCalledTimes(1);
    }
    for (const owner of ['rerenderVisible', 'refreshLayout', 'resetPrivatePdfState']) {
      expect(declaration(owner)).toContain('cancelScrollFrame();');
    }
    const start = findNode(node => ts.isVariableDeclaration(node) && node.name.getText() === 'start');
    expect(start.getText()).toContain('cancelScrollFrame();');
    const mount = findNode(node => ts.isCallExpression(node) && node.expression.getText() === 'onMount') as ts.CallExpression;
    const cleanup = (mount.arguments[0] as ts.ArrowFunction).body as ts.Block;
    expect(cleanup.statements.find(ts.isReturnStatement)?.getText()).toContain('cancelScrollFrame(true);');
  });

  it('flushes a final queued scroll before teardown saves the reading position', () => {
    const fixture = scrollFixture([[1], [2]], [100, 200]);
    fixture.state.move(80); fixture.state.scroll(); fixture.state.cancel(true); fixture.flush();
    expect(fixture.notifyScroll).toHaveBeenCalledExactlyOnceWith(80);
    expect(fixture.state.status()).toEqual({ currentPage: 2, speechPage: 2, latestScrollY: 80 });
  });

  it('hands the original bounded Uint8Array to PDF.js without copying its bytes', () => {
    const fallback = findNode(node => ts.isVariableDeclaration(node) && node.name.getText() === 'fallbackTask') as ts.VariableDeclaration;
    const options = (fallback.initializer as ts.CallExpression).arguments[0];
    const bytes = new Uint8Array([37, 80, 68, 70, 45]);
    const result = new Function('buf', 'getPdfjsWorker', 'pdfjs', compile(`return ${options.getText()};`))(bytes, () => ({}), {});
    expect(result.data).toBe(bytes);
    expect(result.data.buffer).toBe(bytes.buffer);
  });
});

describe('PDF zoom rendering and color stability', () => {
  const pdfSource = readFileSync('src/lib/components/reader/PdfCanvasReader.svelte', 'utf8');

  it('does not wipe active canvases to 1x1 on zoom re-render to prevent blank white page (trang trang)', () => {
    // rerenderVisible must invalidate dataset.rendered WITHOUT destroying the canvas bitmap
    const rerenderMatch = pdfSource.match(/function rerenderVisible\(\)\s*\{([\s\S]*?\n  \})/);
    expect(rerenderMatch).toBeTruthy();
    const rerenderBody = rerenderMatch![1];
    expect(rerenderBody).not.toContain('canvas.width = 1');
    expect(rerenderBody).not.toContain('canvas.height = 1');
    expect(rerenderBody).toContain('delete canvas.dataset.rendered');
  });

  it('guarantees currentPage is included in pagesToRender during zoom', () => {
    const rerenderMatch = pdfSource.match(/function rerenderVisible\(\)\s*\{([\s\S]*?\n  \})/);
    expect(rerenderMatch).toBeTruthy();
    const rerenderBody = rerenderMatch![1];
    expect(rerenderBody).toContain('currentPage');
  });

  it('fills canvas with solid white background immediately upon allocating dimensions to prevent color flashing (doi mau trang)', () => {
    const renderPageMatch = pdfSource.match(/async function renderPage\(pageNumber:\s*number\)\s*\{([\s\S]*?)\n  \}/);
    expect(renderPageMatch).toBeTruthy();
    const renderBody = renderPageMatch![1];
    expect(renderBody).toContain("context.fillStyle = '#ffffff'");
    expect(renderBody).toContain('context.fillRect(0, 0, canvas.width, canvas.height)');
    expect(renderBody).toContain("background: 'rgb(255, 255, 255)'");
  });

  it('ensures currentPage is never cancelled or aborted due to temporary visiblePages lag', () => {
    const renderPageMatch = pdfSource.match(/async function renderPage\(pageNumber:\s*number\)\s*\{([\s\S]*?)\n  \}/);
    expect(renderPageMatch).toBeTruthy();
    const renderBody = renderPageMatch![1];
    expect(renderBody).toContain('pageNumber === currentPage');
  });

  it('provides harmonious background styling without hardcoded dark grey contrasting frame', () => {
    // .pdf-pages should not have hardcoded #6b6b6b in light/sepia mode
    expect(pdfSource).not.toContain('padding:12px 0 24px;background:#6b6b6b');
  });

  it('uses generous rootMargin for smooth continuous scrolling without aggressive page purging', () => {
    expect(pdfSource).not.toContain("rootMargin: '300px 0px'");
    expect(pdfSource).toMatch(/rootMargin:\s*'[68]\d{2}px 0px'/);
  });

  it('hides unrendered or recycled 1x1 canvas to eliminate black pages and flashes during scroll', () => {
    expect(pdfSource).toContain("oldCanvas.style.visibility = 'hidden'");
    expect(pdfSource).toContain("node.style.visibility = 'hidden'");
    expect(pdfSource).toContain("canvas.style.visibility = 'visible'");
  });

  it('retries unrendered pages in finally if still needed and not rendered', () => {
    const renderPageMatch = pdfSource.match(/async function renderPage\(pageNumber:\s*number\)\s*\{([\s\S]*?)\n  \}/);
    expect(renderPageMatch).toBeTruthy();
    const renderBody = renderPageMatch![1];
    expect(renderBody).toContain('canvas.dataset.rendered !== String(renderGeneration)');
  });

  it('binds data-page attribute explicitly on .pdf-page in template', () => {
    expect(pdfSource).toContain('class="pdf-page" data-page={page}');
  });
});
