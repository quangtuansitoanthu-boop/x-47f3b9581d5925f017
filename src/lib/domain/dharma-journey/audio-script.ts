import { cleanVietnameseTextForSpeech } from '$lib/components/reader/vietnamese-speech-normalizer';
import audioManifest from '$lib/data/dharma-journey-audio-manifest.json';
import type { JourneyScene } from './content';

export const DHARMA_JOURNEY_AUDIO_REMOTE_BASE = 'https://media.quangtu.vn/audio/dharma-journey';
export const DHARMA_JOURNEY_AUDIO_SPEEDS = [0.9, 1, 1.15, 1.25] as const;
export type JourneyAudioSpeed = (typeof DHARMA_JOURNEY_AUDIO_SPEEDS)[number];

interface AudioManifestSceneEntry {
  bytes?: number;
  duration?: number;
  sha256?: string;
  scriptHash?: string;
}

const manifestScenes = (audioManifest as { scenes?: Record<string, AudioManifestSceneEntry> }).scenes ?? {};

export function journeySceneAudioKey(sceneId: string): string {
  return `audio/dharma-journey/${sceneId}.m4a`;
}

export function journeySceneAudioUrl(sceneId: string): string {
  return `${DHARMA_JOURNEY_AUDIO_REMOTE_BASE}/${sceneId}.m4a`;
}

function normalizeSpokenSegment(raw: string): string {
  const withoutMiddleDot = raw.replace(/\s*·\s*/gu, ', ');
  const cleaned = cleanVietnameseTextForSpeech(withoutMiddleDot).trim();
  if (!cleaned) return '';
  return /[.?!…]$/u.test(cleaned) ? cleaned : `${cleaned}.`;
}

/**
 * Tạo danh sách đoạn văn bản giọng đọc cho một cảnh:
 * gồm Tiêu đề cảnh, Lời dẫn, các đoạn kể chuyện (p/heading/example) và khung Chú thích từ điển (term);
 * bỏ qua caption ảnh (picture) và khung Đối chiếu kinh văn (evidence).
 */
export function buildJourneySceneSpeechSegments(scene: JourneyScene): string[] {
  const segments: string[] = [];
  const push = (raw: string | undefined) => {
    if (!raw?.trim()) return;
    const normalized = normalizeSpokenSegment(raw);
    if (normalized) segments.push(normalized);
  };

  push(scene.title);
  push(scene.frame);

  for (const block of scene.blocks) {
    if (block.kind === 'picture') continue;
    if (block.kind === 'p' || block.kind === 'heading') {
      push(block.text);
    } else if (block.kind === 'example') {
      push([block.detail, block.text].filter((part) => part?.trim()).join('. '));
    } else if (block.kind === 'term') {
      const heading = block.text.replace(/\s*·\s*/gu, ': ');
      push([heading, block.detail].filter((part) => part?.trim()).join('. '));
    }
  }

  return segments;
}

export function buildJourneySceneSpeechScript(scene: JourneyScene): string {
  return buildJourneySceneSpeechSegments(scene).join('\n\n');
}

export function estimateJourneySceneAudioBytes(scene: JourneyScene): number {
  const exact = manifestScenes[scene.id]?.bytes;
  if (typeof exact === 'number' && Number.isFinite(exact) && exact > 0) return exact;
  // Ước tính ở chuẩn AAC-LC mono 28kbps twoloop (~3.600 bytes/giây) với tốc độ đọc khoan thai ~14 ký tự/giây.
  const script = buildJourneySceneSpeechScript(scene);
  return Math.max(32_000, Math.round((script.length / 14) * 3_600));
}

export function estimateJourneyChapterAudioBytes(scenes: readonly JourneyScene[]): number {
  return scenes.reduce((sum, scene) => sum + estimateJourneySceneAudioBytes(scene), 0);
}

export function formatAudioClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface DetectedSilenceSpan {
  start: number;
  end: number;
  duration: number;
}

export interface AudioIntegrityEvaluation {
  ok: boolean;
  reason?: string;
  activeDurationSec: number;
  maxSilenceSec: number;
  tailSilenceSec: number;
  charsPerActiveSec: number;
}

/**
 * Đánh giá chất lượng file giọng đọc sau khi tổng hợp TTS:
 * phát hiện lỗi mất âm đoạn sau (đuôi lặng dài), lỗ hổng im lặng giữa bài hoặc bị ngắt cụt sớm.
 */
export function evaluateJourneyAudioIntegrity(input: {
  expectedChars: number;
  totalDurationSec: number;
  silences: readonly DetectedSilenceSpan[];
}): AudioIntegrityEvaluation {
  const { expectedChars, totalDurationSec, silences } = input;
  const totalSilence = silences.reduce((sum, item) => sum + Math.max(0, item.duration), 0);
  const maxSilenceSec = silences.reduce((mx, item) => Math.max(mx, item.duration), 0);
  const last = silences.at(-1);
  const tailSilenceSec = last && Math.abs(last.end - totalDurationSec) <= 1.2 ? last.duration : 0;
  const activeDurationSec = Math.max(0, totalDurationSec - totalSilence);
  const charsPerActiveSec = activeDurationSec > 0 ? expectedChars / activeDurationSec : Number.POSITIVE_INFINITY;
  const charsPerTotalSec = totalDurationSec > 0 ? expectedChars / totalDurationSec : Number.POSITIVE_INFINITY;
  const minActiveSec = Math.max(8, expectedChars / 20);

  if (!Number.isFinite(totalDurationSec) || totalDurationSec < minActiveSec || activeDurationSec < minActiveSec) {
    return {
      ok: false,
      reason: `active-speech-too-short (${activeDurationSec.toFixed(1)}s < ${minActiveSec.toFixed(1)}s)`,
      activeDurationSec,
      maxSilenceSec,
      tailSilenceSec,
      charsPerActiveSec,
    };
  }
  if (tailSilenceSec >= 3.5) {
    return {
      ok: false,
      reason: `trailing-silence (${tailSilenceSec.toFixed(1)}s)`,
      activeDurationSec,
      maxSilenceSec,
      tailSilenceSec,
      charsPerActiveSec,
    };
  }
  if (maxSilenceSec >= 5.0) {
    return {
      ok: false,
      reason: `mid-scene-silence-gap (${maxSilenceSec.toFixed(1)}s)`,
      activeDurationSec,
      maxSilenceSec,
      tailSilenceSec,
      charsPerActiveSec,
    };
  }
  if (charsPerActiveSec > 19.5 || charsPerTotalSec < 8.5) {
    return {
      ok: false,
      reason: `abnormal-speech-rate (active=${charsPerActiveSec.toFixed(1)} cps, total=${charsPerTotalSec.toFixed(1)} cps)`,
      activeDurationSec,
      maxSilenceSec,
      tailSilenceSec,
      charsPerActiveSec,
    };
  }
  return {
    ok: true,
    activeDurationSec,
    maxSilenceSec,
    tailSilenceSec,
    charsPerActiveSec,
  };
}
