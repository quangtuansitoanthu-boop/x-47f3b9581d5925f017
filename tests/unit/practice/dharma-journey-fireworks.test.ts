import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  isPointInExclusionRect,
  pickSafeFireworkTarget,
  type ExclusionRect,
} from '../../../src/lib/domain/dharma-journey/fireworks-bounds';

describe('dharma journey completion fireworks bounds', () => {
  const portrait: ExclusionRect = { left: 60, top: 140, width: 270, height: 405 };

  it('detects points inside or within the exclusion padding of the Buddha portrait', () => {
    expect(isPointInExclusionRect(195, 300, portrait, 48)).toBe(true);
    expect(isPointInExclusionRect(20, 100, portrait, 48)).toBe(true); // within 48px pad of left=60, top=140
    expect(isPointInExclusionRect(195, 80, portrait, 48)).toBe(false); // 80 < 140 - 48 (92)
    expect(isPointInExclusionRect(195, 620, portrait, 48)).toBe(false); // 620 > 545 + 48 (593)
  });

  it('never picks a firework target inside the padded Buddha portrait rect', () => {
    let seed = 1;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 60; i += 1) {
      const target = pickSafeFireworkTarget(390, 844, portrait, rand);
      expect(target).not.toBeNull();
      expect(isPointInExclusionRect(target!.x, target!.y, portrait, 48)).toBe(false);
    }

    // Even when a preferred point lands inside the portrait, it is redirected outside
    const redirected = pickSafeFireworkTarget(390, 844, portrait, rand, { fx: 0.5, fy: 0.4 });
    expect(redirected).not.toBeNull();
    expect(isPointInExclusionRect(redirected!.x, redirected!.y, portrait, 48)).toBe(false);
  });

  it('returns null when the portrait covers all valid sky area, and normal coords when no portrait exists', () => {
    const huge: ExclusionRect = { left: 0, top: 0, width: 390, height: 844 };
    expect(pickSafeFireworkTarget(390, 844, huge, () => 0.5)).toBeNull();

    const free = pickSafeFireworkTarget(390, 844, null, () => 0.5, { fx: 0.2, fy: 0.22 });
    expect(free).toEqual({ x: 390 * 0.2, y: 844 * 0.22 });
  });

  it('wires portrait exclusion and frame clearRect in JourneyCompletionFireworks.svelte', () => {
    const src = readFileSync('src/lib/components/practice/dharma-journey/JourneyCompletionFireworks.svelte', 'utf8');
    expect(src).toContain('.journey-completion-art img');
    expect(src).toContain('pickSafeFireworkTarget');
    expect(src).toContain('ctx.clearRect(pr.left - 4, pr.top - 4, pr.width + 8, pr.height + 8)');
  });
});
