import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import JourneyCompletionFireworks from '../../../src/lib/components/practice/dharma-journey/JourneyCompletionFireworks.svelte';

describe('Dharma Journey full-screen continuous gold & 7-color tinsel fireworks', () => {
  it('renders an aria-hidden fireworks canvas cleanly during SSR without touching browser globals', () => {
    const { body } = render(JourneyCompletionFireworks);
    expect(body).toContain('<canvas');
    expect(body).toContain('class="journey-completion-fireworks"');
    expect(body).toContain('aria-hidden="true"');
  });

  it('wires JourneyCompletionFireworks in JourneyReader completion view without spinning border or stars around the image', () => {
    const readerSource = readFileSync(
      resolve('src/lib/components/practice/dharma-journey/JourneyReader.svelte'),
      'utf8',
    );
    expect(readerSource).toContain("import JourneyCompletionFireworks from './JourneyCompletionFireworks.svelte'");
    expect(readerSource).toContain('<JourneyCompletionFireworks />');
    expect(readerSource).not.toContain('journey-completion-art-frame');
    expect(readerSource).not.toContain('journey-completion-star');
  });

  it('styles .journey-completion-fireworks as a full-screen fixed viewport overlay without image-frame spin', () => {
    const css = readFileSync(resolve('src/lib/styles/dharma-journey.css'), 'utf8');
    expect(css).toContain('.journey-completion-fireworks');
    expect(css).toContain('position: fixed');
    expect(css).toContain('width: 100vw');
    expect(css).toContain('width: 100dvw');
    expect(css).toContain('height: 100vh');
    expect(css).toContain('height: 100dvh');
    expect(css).toContain('pointer-events: none');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).not.toContain('journey-completion-art-frame');
    expect(css).not.toContain('journeyCompletionGlintSpin');
    expect(css).not.toContain('journey-completion-star');

    const startIdx = css.indexOf('.journey-completion-fireworks');
    const newBlock = startIdx >= 0 ? css.slice(startIdx) : '';
    expect(newBlock).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('portals full-screen canvas to document.body, follows scrolling, stays <= 200 lines, and avoids hardcoded hex colors', () => {
    const src = readFileSync(
      resolve('src/lib/components/practice/dharma-journey/JourneyCompletionFireworks.svelte'),
      'utf8',
    );
    expect(src.split(/\r?\n/).length).toBeLessThanOrEqual(200);
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(src).toContain('document.body.appendChild');
    expect(src).toContain('canvasEl.remove()');
    expect(src).toContain('innerWidth');
    expect(src).toContain('innerHeight');
    expect(src).toContain("'scroll'");
    expect(src).toContain('requestAnimationFrame');
    expect(src).toContain('cancelAnimationFrame');
    expect(src).toContain('prefers-reduced-motion');
    expect(src).toContain('visibilitychange');
  });
});
