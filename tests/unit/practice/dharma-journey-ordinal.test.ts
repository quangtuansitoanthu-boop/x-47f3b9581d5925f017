import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import JourneySceneReading from '../../../src/lib/components/practice/dharma-journey/JourneySceneReading.svelte';
import { dharmaJourneyUi } from '../../../src/lib/i18n/dharma-journey';
import {
  formatJourneyDayLabel,
  getSceneMidArtIndex,
  journeyCourse,
} from '../../../src/lib/domain/dharma-journey/content';

describe('formatJourneyDayLabel', () => {
  it('formats Vietnamese ordinal chapter labels cleanly for unlimited chapter counts', () => {
    expect(formatJourneyDayLabel(1, 'vi', 'day')).toBe('Chương thứ nhất');
    expect(formatJourneyDayLabel(2, 'vi', 'day')).toBe('Chương thứ hai');
    expect(formatJourneyDayLabel(3, 'vi', 'day')).toBe('Chương thứ ba');
    expect(formatJourneyDayLabel(4, 'vi', 'day')).toBe('Chương thứ tư');
    expect(formatJourneyDayLabel(5, 'vi', 'day')).toBe('Chương thứ năm');
    expect(formatJourneyDayLabel(10, 'vi', 'day')).toBe('Chương thứ mười');
    expect(formatJourneyDayLabel(11, 'vi', 'day')).toBe('Chương thứ mười một');
    expect(formatJourneyDayLabel(14, 'vi', 'day')).toBe('Chương thứ mười bốn');
    expect(formatJourneyDayLabel(15, 'vi', 'day')).toBe('Chương thứ mười lăm');
    expect(formatJourneyDayLabel(20, 'vi', 'day')).toBe('Chương thứ hai mươi');
    expect(formatJourneyDayLabel(21, 'vi', 'day')).toBe('Chương thứ hai mươi mốt');
    expect(formatJourneyDayLabel(24, 'vi', 'day')).toBe('Chương thứ hai mươi tư');
    expect(formatJourneyDayLabel(25, 'vi', 'day')).toBe('Chương thứ hai mươi lăm');
    expect(formatJourneyDayLabel(36, 'vi', 'day')).toBe('Chương thứ ba mươi sáu');
    expect(formatJourneyDayLabel(45, 'vi', 'day')).toBe('Chương thứ bốn mươi lăm');
    expect(formatJourneyDayLabel(70, 'vi', 'day')).toBe('Chương thứ bảy mươi');
    expect(formatJourneyDayLabel(101, 'vi', 'day')).toBe('Chương thứ một trăm linh một');
    expect(formatJourneyDayLabel(115, 'vi', 'day')).toBe('Chương thứ một trăm mười lăm');
  });

  it('formats end-of-chapter and English labels accurately', () => {
    expect(formatJourneyDayLabel(1, 'vi', 'endDay')).toBe('Cuối chương thứ nhất');
    expect(formatJourneyDayLabel(70, 'vi', 'endDay')).toBe('Cuối chương thứ bảy mươi');
    expect(formatJourneyDayLabel(1, 'en', 'day')).toBe('Chapter 1');
    expect(formatJourneyDayLabel(70, 'en', 'endDay')).toBe('End of chapter 70');
  });
});

describe('getSceneMidArtIndex & mid-scene illustration placement', () => {
  it('keeps a lone paragraph between the two illustrations even when it has a heading', () => {
    const heading = { kind: 'heading', text: 'Trong làng' } as const;
    const paragraph = { kind: 'p', text: 'Tôn giả lắng nghe.' } as const;
    const inset = { kind: 'picture', text: 'Tôn giả', image: '/inset.jpg' } as const;
    expect(getSceneMidArtIndex([heading, paragraph, inset])).toBe(0);
    expect(getSceneMidArtIndex([inset, heading, paragraph])).toBe(3);
    expect(getSceneMidArtIndex([heading, paragraph])).toBe(2);
  });

  it('places the main illustration strictly inside the body of every scene without colliding with pictures or splitting headings', () => {
    let checkedScenes = 0;
    for (const day of journeyCourse) {
      for (const scene of day.scenes) {
        checkedScenes++;
        const idx = getSceneMidArtIndex(scene.blocks);
        const paragraphIndices = scene.blocks
          .map((block, i) => (block.kind === 'p' ? i : -1))
          .filter((i) => i >= 0);
        const everyParagraphHasInset = paragraphIndices.length > 0
          && paragraphIndices.every((i) => scene.blocks[i + 1]?.kind === 'picture');
        if (everyParagraphHasInset) {
          expect(idx, `${scene.id} should place lead art before first paragraph to separate paintings`).toBe(0);
        } else {
          expect(idx, `${scene.id} should place art inside body`).toBeGreaterThanOrEqual(1);
        }
        expect(idx, `${scene.id} index within bounds`).toBeLessThanOrEqual(scene.blocks.length);
        expect(scene.blocks[idx]?.kind, `${scene.id} should not sit right before a picture block`).not.toBe('picture');
        if (idx > 0) {
          expect(scene.blocks[idx - 1]?.kind, `${scene.id} should not sit right after a picture block`).not.toBe('picture');
          expect(scene.blocks[idx - 1]?.kind, `${scene.id} should not split a heading from its paragraph`).not.toBe('heading');
        }
      }
    }
    expect(checkedScenes).toBeGreaterThanOrEqual(667);
  });

  it('renders placeholders before R2 pack art loads and both farewell-to-Vesālī paintings once artUrls resolve', () => {
    const dayIndex = journeyCourse.findIndex((d) => d.scenes.some((s) => s.id === 'd47-ngoai-thanh'));
    expect(dayIndex).toBeGreaterThanOrEqual(0);
    const day = journeyCourse[dayIndex]!;
    const scene = day.scenes.find((s) => s.id === 'd47-ngoai-thanh')!;
    expect(scene.id).toBe('d47-ngoai-thanh');
    const sources = [scene.image, ...scene.blocks.filter(block => block.kind === 'picture').map(block => block.image!)];

    // Unbundled chapter (Day 47) renders placeholders before R2 pack art resolves, preventing 404s.
    const pending = render(JourneySceneReading, { props: {
      scene, dayTitle: day.title, dayLabel: formatJourneyDayLabel(dayIndex + 1),
      chapterNumber: dayIndex + 1, sceneProgress: 'Cảnh 5/10', copy: dharmaJourneyUi.vi,
    } });
    expect(pending.body).toContain('class="journey-art-placeholder"');
    expect(pending.body).not.toContain('<img ');

    // Once R2 pack art URLs are resolved, both paintings render after the titles separated by narration.
    const { body } = render(JourneySceneReading, { props: {
      scene, dayTitle: day.title, dayLabel: formatJourneyDayLabel(dayIndex + 1),
      chapterNumber: dayIndex + 1, sceneProgress: 'Cảnh 5/10', copy: dharmaJourneyUi.vi,
      artUrls: new Map(sources.map((src) => [src, src])),
    } });
    const figures = Array.from(body.matchAll(/<figure\b[^>]*>[\s\S]*?<\/figure>/g));
    expect(figures.length).toBeGreaterThanOrEqual(2);
    expect(body.indexOf('class="journey-scene-subtitle"')).toBeGreaterThan(body.indexOf('class="journey-day-title"'));
    expect(figures[0]!.index).toBeGreaterThan(body.indexOf('class="journey-scene-subtitle"'));
    for (const src of sources) expect(figures.some(([figure]) => figure.includes(`src="${src}"`))).toBe(true);
    const afterFirstFigure = figures[0]!.index + figures[0]![0].length;
    expect(body.slice(afterFirstFigure, figures[1]!.index)).toContain('<p>');
  });
});
