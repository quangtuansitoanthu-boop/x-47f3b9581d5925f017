import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createThemeStore } from '$lib/stores/theme.svelte';

describe('default auto theme and cream paper palette', () => {
  it('defaults createThemeStore to auto mode with cream palette and paper', () => {
    const store = createThemeStore();
    expect(store.mode).toBe('auto');
    expect(store.value).toBe('light');
    expect(store.palette).toBe('cream');
    expect(store.paper).toBe('cream');

    store.updateNativeSystemAppearance(true);
    expect(store.mode).toBe('auto');
    expect(store.value).toBe('dark');
    expect(store.paper).toBe('dark');

    store.updateNativeSystemAppearance(false);
    expect(store.mode).toBe('auto');
    expect(store.value).toBe('light');
    expect(store.palette).toBe('cream');
    expect(store.paper).toBe('cream');

    store.toggle();
    expect(store.mode).toBe('dark');
    expect(store.value).toBe('dark');
    expect(store.paper).toBe('dark');

    store.toggle();
    expect(store.mode).toBe('light');
    expect(store.value).toBe('light');
    expect(store.palette).toBe('cream');
    expect(store.paper).toBe('cream');
  });

  it('defaults app.html and +layout.svelte bootstrap to auto mode and cream palette when unset', () => {
    const appHtml = readFileSync(resolve('src/app.html'), 'utf8');
    const layout = readFileSync(resolve('src/routes/+layout.svelte'), 'utf8');

    expect(appHtml).toContain("var palette = ['white', 'cream', 'gray', 'purple'].indexOf(savedPalette) >= 0 ? savedPalette : 'cream';");
    expect(appHtml).toContain("var resolvedMode = mode === '1' ? 'dark' : mode === '0' ? 'light' : 'auto';");
    expect(appHtml).toContain("var isDark = resolvedMode === 'dark' || (resolvedMode === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);");
    expect(appHtml).toContain("document.documentElement.setAttribute('data-app-palette', isDark ? 'dark' : resolvedMode === 'auto' ? 'cream' : palette);");

    expect(layout).toContain("const palette = selectedPalette === 'white' || selectedPalette === 'cream' || selectedPalette === 'gray' || selectedPalette === 'purple' ? selectedPalette : 'cream';");
    expect(layout).toContain("theme.apply(savedTheme === '1' ? 'dark' : savedTheme === '0' ? 'light' : 'auto', palette);");
  });
});
