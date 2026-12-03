import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readerPath = resolve('src/lib/components/library/ReaderBoundary.svelte');
const readerSource = readFileSync(readerPath, 'utf8');

describe('ReaderBoundary .reader-resume-btn contrast on white/gray/purple backgrounds', () => {
  it('does not use var(--gold) in .reader-modal .reader-resume-btn background while keeping dark text', () => {
    const match = readerSource.match(/\.reader-modal \.reader-resume-btn\s*\{([^}]*)\}/);
    expect(match).not.toBeNull();
    const block = match?.[1] ?? '';
    expect(block).toContain('color:#24180c');
    expect(block).not.toContain('var(--gold)');
  });

  it('pairs --reading-paper-purple-ink background with --reading-paper-white text on .bg-purple', () => {
    const match = readerSource.match(/\.reader-modal\.bg-purple \.reader-resume-btn\s*\{([^}]*)\}/);
    expect(match).not.toBeNull();
    const block = match?.[1] ?? '';
    expect(block).toContain('var(--reading-paper-purple-ink)');
    expect(block).toContain('var(--reading-paper-white)');
  });
});
