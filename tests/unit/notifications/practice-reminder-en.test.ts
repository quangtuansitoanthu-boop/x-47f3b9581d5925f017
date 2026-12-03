import { describe, expect, it } from 'vitest';
import { localizeDefaultScheduleText } from '../../../src/lib/browser/practice-reminder-service';

describe('English localization for default practice reminder schedule text', () => {
  it('translates default Vietnamese schedule labels and practices in English mode', () => {
    expect(localizeDefaultScheduleText('Thời khóa sáng', true)).toBe('Morning Practice');
    expect(localizeDefaultScheduleText('Thời khóa tối', true)).toBe('Evening Practice');
    expect(localizeDefaultScheduleText('Lễ Phật & Kinh sáng', true)).toBe('Prostrations & Morning Sutra');
    expect(localizeDefaultScheduleText('Tụng kinh & Niệm Phật', true)).toBe('Sutra Chanting & Buddha Recitation');
    expect(localizeDefaultScheduleText('Thời khóa thêm', true)).toBe('Custom Session');
    expect(localizeDefaultScheduleText('Thiền trưa & Trì chú', true)).toBe('Noon Meditation & Mantras');
  });

  it('preserves user-customized names and Vietnamese mode unchanged', () => {
    expect(localizeDefaultScheduleText('Lễ Phật & Kinh sáng', false)).toBe('Lễ Phật & Kinh sáng');
    expect(localizeDefaultScheduleText('My Custom Chanting', true)).toBe('My Custom Chanting');
  });
});
