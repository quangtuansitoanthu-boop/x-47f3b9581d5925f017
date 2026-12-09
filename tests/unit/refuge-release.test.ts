import { describe, expect, it } from 'vitest';
import { refugeReleaseBlocks, refugeReleaseBlocksByLocale } from '../../src/lib/i18n/refuge-release';

describe('Short Refuge & Life Release Ritual localization', () => {
  it('returns the original Vietnamese ritual for vi and complete English + Sanskrit IAST for en', () => {
    expect(refugeReleaseBlocksByLocale('vi')).toBe(refugeReleaseBlocks);
    const en = refugeReleaseBlocksByLocale('en');
    expect(en).toHaveLength(refugeReleaseBlocks.length);
    expect(en.map((b) => b.kind)).toEqual(refugeReleaseBlocks.map((b) => b.kind));

    const combined = en.map((b) => b.text).join('\n');
    expect(combined).toContain('EASIEST WAY TO HELP SENTIENT BEINGS TAKE REFUGE IN THE THREE JEWELS');
    expect(combined).toContain('SHORT LIFE RELEASE RITUAL');
    expect(combined).toContain('Namo amitābhāya tathāgatāya');
    expect(combined).toContain('gagana-kīrtakare svāhā');
    expect(combined).not.toContain('Nam Mô A Di Đa Bà Dạ');
    expect(combined).not.toContain('Sa Bà Ha');
    expect(combined).not.toContain('Quy Y');
  });
});
