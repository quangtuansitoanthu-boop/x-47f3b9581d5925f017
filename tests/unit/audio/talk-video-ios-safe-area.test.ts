import { readFileSync } from 'node:fs';
import { webkit } from '@playwright/test';
import { describe, expect, it } from 'vitest';

function extractStyle(filePath: string): string {
  const src = readFileSync(filePath, 'utf8');
  const match = src.match(/<style[^>]*>([\s\S]*?)<\/style>/);
  return match ? match[1].replace(/:global\(([^)]+)\)/g, '$1') : '';
}

function withSafeArea(css: string, insets: { top: number; right: number; bottom: number; left: number }): string {
  return css
    .replace(/env\(\s*safe-area-inset-top\s*(?:,\s*[^)]+)?\)/g, `${insets.top}px`)
    .replace(/env\(\s*safe-area-inset-right\s*(?:,\s*[^)]+)?\)/g, `${insets.right}px`)
    .replace(/env\(\s*safe-area-inset-bottom\s*(?:,\s*[^)]+)?\)/g, `${insets.bottom}px`)
    .replace(/env\(\s*safe-area-inset-left\s*(?:,\s*[^)]+)?\)/g, `${insets.left}px`);
}

describe('iOS fullscreen talk video safe-area & overflow protection', () => {
  it('enforces safe-area insets, iOS 15 100vh/100vw fallbacks, dark surface token, and native system bars sync in source', () => {
    const viewer = readFileSync('src/lib/components/audio/TalkVideoViewer.svelte', 'utf8');
    const transport = readFileSync('src/lib/components/audio/VideoTransport.svelte', 'utf8');
    const catalog = readFileSync('src/lib/components/audio/AudioCatalog.svelte', 'utf8');
    const tokens = readFileSync('src/lib/styles/tokens.css', 'utf8');

    expect(tokens).toContain('--video-surface: var(--highlight-ink);');

    expect(transport).toContain('env(safe-area-inset-left, 0px)');
    expect(transport).toContain('env(safe-area-inset-right, 0px)');
    expect(transport).toContain('--transport-pad-left');
    expect(transport).toContain('--transport-toggle-size');
    expect(transport).toContain('.video-transport:not(.compact)');

    expect(viewer).toContain('nativeSystemBarsSurface');
    expect(viewer).toContain('inline-size: 100vh;');
    expect(viewer).toContain('block-size: 100vw;');
    expect(viewer).toContain('--transport-pad-left: max(1em, var(--app-safe-top, env(safe-area-inset-top, 0px)));');
    expect(viewer).toContain('--transport-toggle-size: 44px;');

    expect(catalog).toContain('height:100vh !important');
    expect(catalog).toContain('env(safe-area-inset-left,0px)');
    expect(catalog).toContain('env(safe-area-inset-right,0px)');
  });

  it('keeps all fullscreen Kinh Dia Tang AI controls strictly inside iPhone 15 Pro safe-area in both landscape and rotated portrait (WebKit)', async () => {
    const tokens = readFileSync('src/lib/styles/tokens.css', 'utf8');
    const viewerCss = extractStyle('src/lib/components/audio/TalkVideoViewer.svelte');
    const transportCss = extractStyle('src/lib/components/audio/VideoTransport.svelte')
      // Scope bare element selectors from VideoTransport to .video-transport to mirror Svelte scoping
      .replace(/(^|\n)\s*button\s*\{/g, '$1.video-transport button {')
      .replace(/(^|\n)\s*button:disabled\s*\{/g, '$1.video-transport button:disabled {')
      .replace(/(^|\n)\s*strong\s*\{/g, '$1.video-transport strong {')
      .replace(/(^|\n)\s*input\s*\{/g, '$1.video-transport input {')
      .replace(/(^|\n)\s*p\s*\{/g, '$1.video-transport p {');

    const browser = await webkit.launch({ headless: true });
    try {
      const scenarios = [
        { name: 'landscape', width: 852, height: 393, insets: { top: 0, right: 59, bottom: 21, left: 59 } },
        { name: 'portrait', width: 393, height: 852, insets: { top: 59, right: 0, bottom: 34, left: 0 } },
      ] as const;

      for (const scenario of scenarios) {
        const page = await browser.newPage({
          viewport: { width: scenario.width, height: scenario.height },
          isMobile: true,
          hasTouch: true,
        });
        try {
          const css = withSafeArea(`${tokens}\n${viewerCss}\n${transportCss}`, scenario.insets);
          await page.setContent(`<!doctype html>
            <html lang="vi" data-native-app="true" data-theme="dark">
            <head>
              <meta charset="utf-8" />
              <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
              <style>html,body{margin:0;padding:0;font-family:sans-serif}${css}</style>
            </head>
            <body>
              <figure class="talk-video expanded landscape">
                <div class="video-stage">
                  <div class="video-media"><video muted playsinline></video></div>
                  <button class="video-hud-reveal" type="button"></button>
                  <div class="video-topbar">
                    <button type="button" id="back-btn">Quay lại</button>
                    <button type="button" id="shrink-btn">Thu nhỏ</button>
                  </div>
                  <div class="video-caption">
                    <div class="video-transport">
                      <span class="track-count">Bài 1 / 16</span>
                      <strong id="title">PHẨM 1: THẦN THÔNG TRÊN CUNG TRỜI ĐAO LỢI (PHẦN 1)</strong>
                      <div class="seek-row" id="seek-row">
                        <span>0:15</span>
                        <input type="range" min="0" max="1800" value="15" />
                        <span>30:00</span>
                      </div>
                      <div class="transport-buttons">
                        <button type="button" id="prev-btn">⏮</button>
                        <button type="button" class="time-skip">↺</button>
                        <button type="button" class="toggle">⏸</button>
                        <button type="button" class="time-skip">↻</button>
                        <button type="button" id="next-btn">⏭</button>
                      </div>
                    </div>
                  </div>
                </div>
              </figure>
            </body></html>`);

          const metrics = await page.evaluate(() => {
            const box = (sel: string) => {
              const r = document.querySelector(sel)!.getBoundingClientRect();
              return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
            };
            return {
              stage: box('.video-stage'),
              caption: box('.video-caption'),
              transport: box('.video-transport'),
              backBtn: box('#back-btn'),
              shrinkBtn: box('#shrink-btn'),
              title: box('#title'),
              seekRow: box('#seek-row'),
              prevBtn: box('#prev-btn'),
              nextBtn: box('#next-btn'),
            };
          });

          const safeLeft = scenario.insets.left - 0.5;
          const safeTop = scenario.insets.top - 0.5;
          const safeRight = scenario.width - scenario.insets.right + 0.5;
          const safeBottom = scenario.height - scenario.insets.bottom + 0.5;

          for (const key of ['backBtn', 'shrinkBtn', 'title', 'seekRow', 'prevBtn', 'nextBtn'] as const) {
            const r = metrics[key];
            expect(r.left, `${scenario.name} ${key}.left`).toBeGreaterThanOrEqual(safeLeft);
            expect(r.top, `${scenario.name} ${key}.top`).toBeGreaterThanOrEqual(safeTop);
            expect(r.right, `${scenario.name} ${key}.right`).toBeLessThanOrEqual(safeRight);
            expect(r.bottom, `${scenario.name} ${key}.bottom`).toBeLessThanOrEqual(safeBottom);
          }

          if (scenario.name === 'landscape') {
            expect(metrics.transport.width).toBeCloseTo(scenario.width, 0);
          } else {
            // Rotated 90deg: transport spans full physical height (852px) edge-to-edge without gradient cutoff
            expect(metrics.transport.height).toBeCloseTo(scenario.height, 0);
            expect(metrics.caption.width).toBeLessThanOrEqual(165);
          }
        } finally {
          await page.close();
        }
      }
    } finally {
      await browser.close();
    }
  }, 30_000);
});
