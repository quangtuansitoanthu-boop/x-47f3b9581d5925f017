import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readerPath = resolve('src/lib/components/library/ReaderBoundary.svelte');
const readerSource = readFileSync(readerPath, 'utf8');

describe('ReaderBoundary .reader-resume-btn contrast on white/gray/cream/purple backgrounds', () => {
  it('uses CSS tokens on .reader-resume-btn and overrides --gold2 alongside --gold/--on-gold on white/gray/purple and cream papers', () => {
    const btnMatch = readerSource.match(/\.reader-modal \.reader-resume-btn\s*\{([^}]*)\}/);
    expect(btnMatch).not.toBeNull();
    const btnBlock = btnMatch?.[1] ?? '';
    expect(btnBlock).toContain('var(--gold2)');
    expect(btnBlock).toContain('var(--gold)');
    expect(btnBlock).toContain('color:var(--on-gold)');

    const paperMatch = readerSource.match(/\.reader-modal:is\(\.bg-white,\.bg-gray,\.bg-purple\)\s*\{([^}]*)\}/);
    expect(paperMatch).not.toBeNull();
    const paperBlock = paperMatch?.[1] ?? '';
    expect(paperBlock).toContain('--gold:var(--text)');
    expect(paperBlock).toContain('--gold2:var(--text)');
    expect(paperBlock).toContain('--on-gold:var(--reading-paper-white)');

    const creamMatch = readerSource.match(/\.reader-modal\.bg-cream\s*\{([^}]*)\}/);
    expect(creamMatch).not.toBeNull();
    const creamBlock = creamMatch?.[1] ?? '';
    expect(creamBlock).toContain('--gold2:#e0ad5a');
    expect(creamBlock).toContain('--on-gold:#24180c');
  });

  it('pairs --reading-paper-purple-ink background with --reading-paper-white text on .bg-purple', () => {
    const match = readerSource.match(/\.reader-modal\.bg-purple \.reader-resume-btn\s*\{([^}]*)\}/);
    expect(match).not.toBeNull();
    const block = match?.[1] ?? '';
    expect(block).toContain('var(--reading-paper-purple-ink)');
    expect(block).toContain('var(--reading-paper-white)');
  });
});
