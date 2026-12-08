/**
 * generate-dharma-journey-audio.mjs
 * Tạo giọng đọc nam ấm trầm tự nhiên (Gemini TTS / OpenAI TTS) cho 667 cảnh Tìm hiểu Phật pháp,
 * mastering qua FFmpeg sang .m4a (AAC 48kbps mono +faststart, -16 LUFS), cập nhật manifest và đẩy R2.
 *
 * Cách dùng:
 *   node scripts/generate-dharma-journey-audio.mjs --dry-run
 *   node --use-system-ca scripts/generate-dharma-journey-audio.mjs --sample [--provider=gemini|openai] [--voice=Charon|Orus|onyx]
 *   node --use-system-ca scripts/generate-dharma-journey-audio.mjs --chapter=1
 *   node --use-system-ca scripts/generate-dharma-journey-audio.mjs --all --concurrency=2
 *   node --use-system-ca scripts/generate-dharma-journey-audio.mjs --upload-r2
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const COURSE_PATH = path.join(ROOT, 'src/lib/domain/dharma-journey/course.json');
const MANIFEST_PATH = path.join(ROOT, 'src/lib/data/dharma-journey-audio-manifest.json');
const ARTIFACT_ROOT = path.join(ROOT, '.artifacts/dharma-journey-audio');
const M4A_DIR = path.join(ARTIFACT_ROOT, 'm4a');
const SAMPLE_DIR = path.join(ARTIFACT_ROOT, 'samples');
const UPLOAD_STATE_PATH = path.join(ARTIFACT_ROOT, 'upload-state.json');
const R2_BUCKET = 'quangtu';
const R2_PREFIX = 'audio/dharma-journey';
const REMOTE_BASE = `https://media.quangtu.vn/${R2_PREFIX}`;
const DEFAULT_BGM_PATH = path.join(ROOT, 'assets/audio/nhac-thien-01.m4a');

const DEFAULT_FFMPEG_PATHS = [
  'C:\\Program Files\\YT Helper\\YT Downloader\\Components\\ffmpeg.exe',
  'ffmpeg',
];
const DEFAULT_FFPROBE_PATHS = [
  'C:\\Program Files\\YT Helper\\YT Downloader\\Components\\ffprobe.exe',
  'ffprobe',
];

const GEMINI_STYLE_PROMPT =
  'Hãy đọc đoạn kể chuyện Phật pháp tiếng Việt dưới đây bằng giọng nam ấm trầm, điềm đạm, từ hòa, khoan thai, rõ chữ và ngắt nghỉ tự nhiên. Chỉ đọc nguyên văn, không thêm lời mở đầu hay nhận xét:\n\n';
const GEMINI_38_STYLE =
  'warm, deep, resonant low baritone Vietnamese male narrator, slow and unhurried storytelling pace, calm, compassionate, clear Vietnamese tones with gentle natural pauses';
const LOCKED_GEMINI_MODEL = 'gemini-2.5-flash-preview-tts';
const LOCKED_GEMINI_VOICE = 'Charon';
const ORDERED_CHARON_MODELS = [
  'gemini-2.5-flash-preview-tts',
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
];
const disabledKeyModels = new Set();
let minResetWaitSeconds = null;
let roundRobinCounter = 0;
const QUOTA_EXIT_CODE = 75;
const EXTRA_GEMINI_KEYS = [];

function sanitizeErrorMessage(raw) {
  return String(raw || '').replace(/([?&]key=)[^&\s"']+/giu, '$1[REDACTED]');
}

function decodeGeminiAudioBuffer(base64Data, mimeType) {
  const mime = String(mimeType || 'audio/wav');
  const raw = Buffer.from(base64Data, 'base64');
  const isWavHeader =
    raw.length > 44
    && raw.subarray(0, 4).toString('ascii') === 'RIFF'
    && raw.subarray(8, 12).toString('ascii') === 'WAVE';
  if (isWavHeader) return { buffer: raw, ext: 'wav' };
  if (/mpeg|mp3/iu.test(mime)) return { buffer: raw, ext: 'mp3' };
  const rateMatch = mime.match(/rate=(\d+)/iu);
  const rate = rateMatch ? Number(rateMatch[1]) : 24000;
  return { buffer: pcm16ToWav(raw, rate, 1), ext: 'wav' };
}

function parseQuotaWaitSeconds(errMsg) {
  const hms = errMsg.match(/retry(?:\s+in|Delay["':\s]+)(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/iu);
  if (hms && (hms[1] || hms[2] || hms[3])) {
    const h = Number(hms[1] || 0);
    const m = Number(hms[2] || 0);
    const s = Number(hms[3] || 0);
    const total = Math.ceil(h * 3600 + m * 60 + s);
    if (total > 0) return total;
  }
  return null;
}

function secondsUntilPacificMidnightReset() {
  // Mốc 08:05 UTC (= 15:05 giờ Việt Nam, sau nửa đêm giờ Thái Bình Dương 5 phút)
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 8, 5, 0));
  if (next.getTime() <= now.getTime() + 60_000) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return Math.max(300, Math.ceil((next.getTime() - now.getTime()) / 1000));
}

class DailyQuotaExhaustedError extends Error {
  constructor(model, waitSeconds, detail) {
    super(detail);
    this.name = 'DailyQuotaExhaustedError';
    this.model = model;
    this.waitSeconds = waitSeconds;
  }
}
const OPENAI_STYLE_INSTRUCTIONS =
  'Giọng nam tiếng Việt ấm trầm, điềm đạm, từ hòa, nhịp đọc khoan thai truyền cảm như kể chuyện Phật pháp, phát âm chuẩn dấu và ngắt nghỉ tự nhiên.';

function loadEnvFiles() {
  for (const file of ['.env', '.env.local']) {
    const fullPath = path.join(ROOT, file);
    if (!fs.existsSync(fullPath)) continue;
    for (const rawLine of fs.readFileSync(fullPath, 'utf8').split(/\r?\n/u)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (/^GEMINI_API_KEYS?(?:_\d+)?$/u.test(key)) {
        for (const part of value.split(/[\s,;]+/u)) {
          const clean = part.trim();
          if (clean && !EXTRA_GEMINI_KEYS.includes(clean)) EXTRA_GEMINI_KEYS.push(clean);
        }
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  }
}

function findBinary(candidates) {
  for (const bin of candidates) {
    if (bin.includes('\\') || bin.includes('/')) {
      if (fs.existsSync(bin)) return bin;
      continue;
    }
    const probe = spawnSync(bin, ['-version'], { stdio: 'ignore' });
    if (probe.status === 0) return bin;
  }
  return null;
}

const COMPLETION_AUDIO_SEGMENTS = [
  {
    kind: 'title',
    text: 'Chúc mừng hành giả đã viên mãn hành trình tìm hiểu cuộc đời và con đường hoằng pháp của Đức Phật',
  },
  {
    kind: 'story',
    text: 'Bởi mỗi chương học pháp đều mở lần lượt từng ngày một kèm thời gian lắng tâm suy ngẫm, một người Phật tử phải kiên trì đồng hành hơn 140 ngày mới đi trọn bảy mươi chương của hành trình này. Từ vườn Lâm-tỳ-ni rợp bóng vô-ưu, cội Bồ-đề đêm thành đạo, vườn Lộc Uyển chuyển Pháp luân cho đến rừng sa-la Câu-thi-na thanh tịnh — sự bền bỉ, nhẫn nại và lòng mến mộ Chánh pháp suốt chặng đường dài ấy thật vô cùng đáng trân quý.',
  },
  {
    kind: 'story',
    text: 'Khép lại những trang tìm hiểu cũng là lúc cánh cửa thực hành rộng mở giữa đời sống hằng ngày. Từng lời kinh nguyên văn, từng câu chuyện nhân quả và từng pháp môn căn bản bạn đã thẩm thấu qua hơn một trăm bốn mươi ngày qua đều là hạt giống trí tuệ và từ bi vững chắc, làm ngọn đèn chánh kiến soi sáng cho mỗi suy nghĩ, lời nói và việc làm thiện lành về sau.',
  },
  {
    kind: 'story',
    text: 'Trải qua hơn 140 ngày kiên trì tìm hiểu và lắng tâm suy ngẫm, quý đạo hữu hẳn đã lĩnh ngộ được không ít kiến thức chân chánh cùng vẻ đẹp thâm diệu của Phật pháp. Xin thành tâm tùy hỷ công đức tu học và chúc quý vị cùng toàn thể gia đình, thân quyến luôn thân tâm an lạc, gia đạo thuận hòa, ngày càng tinh tấn tu tập, thường xuyên làm các việc thiện lành, rộng lòng bố thí, phóng sinh hộ mạng và dứt khoát xa lìa hẳn mọi ác nghiệp. Nguyện cầu hồng ân Tam Bảo từ bi gia hộ cho quý vị khi xả bỏ thân xác này thì liền được nhẹ nhàng vãng sinh về cõi thiện đạo an lành, tiếp tục tinh tấn tu học Chánh pháp cho đến ngày hoàn toàn đạt được quả vị giải thoát!',
  },
  {
    kind: 'story',
    text: 'Ngộ Quang Từ.',
  },
];

function buildAllAudioItems(course) {
  const items = [];
  if (course[0]?.opening) {
    items.push({
      id: 'gioi-thieu',
      chapterNumber: 0,
      title: 'Lời chào mở đầu · Bước vào hành trình tìm hiểu Phật pháp',
      frame: '',
      blocks: [
        { kind: 'p', text: course[0].opening.introduction || '' },
        { kind: 'p', text: course[0].opening.invitation || '' },
      ],
    });
  }
  for (let idx = 0; idx < course.length; idx += 1) {
    for (const scene of course[idx].scenes || []) {
      items.push({ ...scene, chapterNumber: idx + 1 });
    }
  }
  items.push({
    id: 'vien-man',
    chapterNumber: course.length + 1,
    title: COMPLETION_AUDIO_SEGMENTS[0].text,
    frame: '',
    blocks: COMPLETION_AUDIO_SEGMENTS.slice(1).map((seg) => ({ kind: 'p', text: seg.text })),
  });
  return items;
}

function parseArgs(argv) {
  const args = {
    dryRun: false,
    sample: false,
    all: false,
    audit: false,
    cleanCorrupt: false,
    uploadR2: false,
    uploadEach: false,
    recompressExisting: false,
    chapter: null,
    scene: null,
    provider: null,
    voice: null,
    model: null,
    bgm: null,
    bgmVolume: 0.2,
    mixExisting: null,
    out: null,
    concurrency: 1,
    maxChars: null,
    force: false,
  };
  for (const item of argv) {
    if (item === '--dry-run') args.dryRun = true;
    else if (item === '--sample') args.sample = true;
    else if (item === '--all') args.all = true;
    else if (item === '--audit') args.audit = true;
    else if (item === '--clean-corrupt') { args.audit = true; args.cleanCorrupt = true; }
    else if (item === '--upload-r2') args.uploadR2 = true;
    else if (item === '--upload-each') args.uploadEach = true;
    else if (item === '--recompress-existing') args.recompressExisting = true;
    else if (item === '--force') args.force = true;
    else if (item === '--no-bgm') args.bgm = null;
    else if (item.startsWith('--chapter=')) args.chapter = Number(item.slice('--chapter='.length));
    else if (item.startsWith('--scene=')) args.scene = item.slice('--scene='.length).trim();
    else if (item.startsWith('--provider=')) args.provider = item.slice('--provider='.length).trim().toLowerCase();
    else if (item.startsWith('--voice=')) args.voice = item.slice('--voice='.length).trim();
    else if (item.startsWith('--model=')) args.model = item.slice('--model='.length).trim();
    else if (item.startsWith('--bgm=')) args.bgm = path.resolve(ROOT, item.slice('--bgm='.length).trim());
    else if (item.startsWith('--bgm-volume=')) args.bgmVolume = Math.max(0, Math.min(1, Number(item.slice('--bgm-volume='.length))));
    else if (item.startsWith('--mix-existing=')) args.mixExisting = path.resolve(ROOT, item.slice('--mix-existing='.length).trim());
    else if (item.startsWith('--out=')) args.out = path.resolve(ROOT, item.slice('--out='.length).trim());
    else if (item.startsWith('--concurrency=')) args.concurrency = Math.max(1, Math.min(16, Number(item.slice('--concurrency='.length)) || 1));
    else if (item.startsWith('--max-chars=')) args.maxChars = Math.max(800, Math.min(4500, Number(item.slice('--max-chars='.length)) || 1500));
  }
  return args;
}

function cleanSpeechText(raw) {
  let text = String(raw || '').normalize('NFC');
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u200B-\u200F\uFEFF]/gu, '');
  text = text.replace(/\b(\d{1,3})\.(\d{3})\b/gu, '$1$2');
  text = text.replace(/\s*·\s*/gu, ', ');
  while (/([a-zA-ZÀ-ỹ])-([a-zA-ZÀ-ỹ])/u.test(text)) {
    text = text.replace(/([a-zA-ZÀ-ỹ])-([a-zA-ZÀ-ỹ])/gu, '$1 $2');
  }
  text = text
    .replace(/\s+([,.;:!?%)}\]\u00bb”’])/gu, '$1')
    .replace(/([(\[{\u00ab“‘])\s+/gu, '$1')
    .replace(/[ \t]+/gu, ' ')
    .trim();
  if (!text) return '';
  return /[.?!…]$/u.test(text) ? text : `${text}.`;
}

function buildSceneSegments(scene) {
  const segments = [];
  const push = (raw, kind = 'story') => {
    if (!raw?.trim()) return;
    const text = cleanSpeechText(raw);
    if (text) segments.push({ kind, text });
  };
  push(scene.title, 'title');
  push(scene.frame, 'story');
  for (const block of scene.blocks || []) {
    if (block.kind === 'picture') continue;
    if (block.kind === 'p' || block.kind === 'heading') {
      push(block.text, 'story');
    } else if (block.kind === 'example') {
      push([block.detail, block.text].filter((part) => part?.trim()).join('. '), 'story');
    } else if (block.kind === 'term') {
      const heading = String(block.text || '').replace(/\s*·\s*/gu, ': ');
      push([heading, block.detail].filter((part) => part?.trim()).join('. '), 'term');
    }
  }
  return segments;
}

function packChunks(segments, maxChars = 3550) {
  const chunks = [];
  let current = null;
  for (const seg of segments) {
    const pauseBeforeMs = seg.kind === 'term' ? 700 : 450;
    if (current && current.text.length + seg.text.length + 2 <= maxChars) {
      current.text += `\n\n${seg.text}`;
    } else {
      if (current) chunks.push(current);
      current = { kind: seg.kind, pauseBeforeMs, text: seg.text };
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function sha256(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function pcm16ToWav(pcmBuffer, sampleRate = 24000, channels = 1) {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * channels * 2;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

async function synthesizeGemini38Interaction(text, { apiKey, model, voice }) {
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      model,
      input: [{
        type: 'user_input',
        content: [{
          type: 'text',
          text,
          annotations: [{ type: 'speech_metadata', style: GEMINI_38_STYLE }],
        }],
      }],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [{ voice }],
      },
    }),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const compactErr = errText.replace(/\s+/gu, ' ').trim().slice(0, 1200);
    throw new Error(sanitizeErrorMessage(`Gemini ${model} HTTP ${response.status}: ${compactErr}`));
  }
  const payload = await response.json();
  const audioItems = [];
  for (const step of payload?.steps || []) {
    if (step?.type !== 'model_output') continue;
    for (const content of step?.content || []) {
      if (content?.type === 'audio' && content?.data) audioItems.push(content);
    }
  }
  const last = audioItems.at(-1);
  if (!last?.data) {
    throw new Error(`Gemini ${model} did not return audio output`);
  }
  return decodeGeminiAudioBuffer(last.data, last.mime_type || 'audio/wav');
}

async function synthesizeGeminiGenerateContent(text, config) {
  const { apiKey, model, voice } = config;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `${GEMINI_STYLE_PROMPT}${text}` }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voice },
          },
        },
      },
    }),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const compactErr = errText.replace(/\s+/gu, ' ').trim().slice(0, 1200);
    throw new Error(sanitizeErrorMessage(`Gemini ${model} HTTP ${response.status}: ${compactErr}`));
  }
  const payload = await response.json();
  const part = payload?.candidates?.[0]?.content?.parts?.find((p) => p?.inlineData?.data);
  if (!part?.inlineData?.data) {
    throw new Error(`Gemini ${model} did not return inline audio data`);
  }
  return decodeGeminiAudioBuffer(part.inlineData.data, part.inlineData.mimeType || 'audio/L16;codec=pcm;rate=24000');
}

async function synthesizeGeminiChunk(text, config) {
  if (config.model.startsWith('gemini-3.8-')) {
    return synthesizeGemini38Interaction(text, config);
  }
  if (config.model.startsWith('gemini-3.1-')) {
    try {
      return await synthesizeGeminiGenerateContent(text, config);
    } catch (err) {
      if (!/HTTP 40[04]/iu.test(String(err?.message || ''))) throw err;
      return synthesizeGemini38Interaction(text, config);
    }
  }
  return synthesizeGeminiGenerateContent(text, config);
}

async function synthesizeOpenAiChunk(text, { apiKey, model, voice }) {
  const response = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      voice,
      input: text,
      response_format: 'wav',
      instructions: OPENAI_STYLE_INSTRUCTIONS,
    }),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`OpenAI TTS HTTP ${response.status}: ${errText.slice(0, 300)}`);
  }
  return { buffer: Buffer.from(await response.arrayBuffer()), ext: 'wav' };
}

function probeDuration(ffprobeBin, filePath) {
  if (!ffprobeBin) return 0;
  const raw = execFileSync(ffprobeBin, [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath,
  ], { encoding: 'utf8' }).trim();
  return Number(raw) || 0;
}

function inspectAudioIntegrity(ffmpegBin, filePath, expectedChars) {
  const res = spawnSync(
    ffmpegBin,
    ['-hide_banner', '-i', filePath, '-af', 'silencedetect=noise=-42dB:d=1.8', '-f', 'null', '-'],
    { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 },
  );
  const out = String(res.stderr || '');
  const durMatch = out.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/u);
  const totalDur = durMatch
    ? Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3])
    : 0;
  const silences = [];
  const re = /silence_start:\s*([0-9.]+)[\s\S]*?silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)/gu;
  let m;
  while ((m = re.exec(out)) !== null) {
    silences.push({ start: Number(m[1]), end: Number(m[2]), duration: Number(m[3]) });
  }
  const starts = [...out.matchAll(/silence_start:\s*([0-9.]+)/gu)].map((x) => Number(x[1]));
  if (starts.length > silences.length) {
    const lastStart = starts.at(-1);
    if (totalDur > lastStart) silences.push({ start: lastStart, end: totalDur, duration: totalDur - lastStart });
  }
  const totalSil = silences.reduce((s, x) => s + Math.max(0, x.duration), 0);
  const maxSil = silences.reduce((mx, x) => Math.max(mx, x.duration), 0);
  const last = silences.at(-1);
  const tailSil = last && Math.abs(last.end - totalDur) <= 1.2 ? last.duration : 0;
  const activeDur = Math.max(0, totalDur - totalSil);
  const cpsActive = activeDur > 0 ? expectedChars / activeDur : 999;
  const cpsTotal = totalDur > 0 ? expectedChars / totalDur : 999;
  const minActive = Math.max(8, expectedChars / 20);

  if (!Number.isFinite(totalDur) || totalDur < minActive || activeDur < minActive) {
    return { ok: false, reason: `đọc thiếu (${activeDur.toFixed(1)}s < ${minActive.toFixed(1)}s)`, totalDur, activeDur, maxSil, tailSil };
  }
  if (tailSil >= 3.5) {
    return { ok: false, reason: `mất âm/im lặng cuối bài (${tailSil.toFixed(1)}s)`, totalDur, activeDur, maxSil, tailSil };
  }
  if (maxSil >= 5.0) {
    return { ok: false, reason: `lỗ hổng mất âm giữa bài (${maxSil.toFixed(1)}s)`, totalDur, activeDur, maxSil, tailSil };
  }
  if (cpsActive > 19.5 || cpsTotal < 8.5) {
    return { ok: false, reason: `tốc độ bất thường (${cpsActive.toFixed(1)} / ${cpsTotal.toFixed(1)} cps)`, totalDur, activeDur, maxSil, tailSil };
  }
  return { ok: true, totalDur, activeDur, maxSil, tailSil };
}

function mixVoiceWithBgm(ffmpegBin, ffprobeBin, voiceFile, bgmFile, bgmVolume, outputPath) {
  const voiceDuration = probeDuration(ffprobeBin, voiceFile);
  const introDelaySec = 1.0;
  const outroTailSec = 2.0;
  const totalDuration = Math.max(3, voiceDuration + introDelaySec + outroTailSec);
  const fadeOutStart = Math.max(0.5, totalDuration - outroTailSec);
  const vol = Number(bgmVolume.toFixed(3));
  const filter = [
    `[0:a]adelay=${Math.round(introDelaySec * 1000)}|${Math.round(introDelaySec * 1000)},apad=pad_dur=${outroTailSec},volume=1.0,aformat=sample_rates=44100:channel_layouts=stereo[v]`,
    `[1:a]atrim=0:${totalDuration.toFixed(2)},asetpts=PTS-STARTPTS,volume=${vol},afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=${outroTailSec.toFixed(2)},aformat=sample_rates=44100:channel_layouts=stereo[b]`,
    `[v][b]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.96[out]`,
  ].join(';');

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  execFileSync(ffmpegBin, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', voiceFile,
    '-stream_loop', '-1', '-i', bgmFile,
    '-filter_complex', filter,
    '-map', '[out]',
    '-c:a', 'aac', '-b:a', '64k', '-ac', '2', '-ar', '44100',
    '-movflags', '+faststart', outputPath,
  ]);
  const duration = probeDuration(ffprobeBin, outputPath);
  const bytes = fs.statSync(outputPath).size;
  return { bytes, duration: Number(duration.toFixed(2)), sha256: sha256(fs.readFileSync(outputPath)) };
}

function encodeMasterM4a(ffmpegBin, ffprobeBin, chunkFiles, outputPath, bgmOptions = null) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tutam-journey-tts-'));
  try {
    const normalizedParts = [];
    for (let i = 0; i < chunkFiles.length; i += 1) {
      const { file, pauseBeforeMs } = chunkFiles[i];
      if (i > 0 && pauseBeforeMs > 0) {
        const silFile = path.join(tmpDir, `sil-${i}.wav`);
        const silSec = (pauseBeforeMs / 1000).toFixed(2);
        execFileSync(ffmpegBin, [
          '-hide_banner', '-loglevel', 'error', '-y',
          '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono',
          '-t', silSec, '-c:a', 'pcm_s16le', silFile,
        ]);
        normalizedParts.push(silFile);
      }
      const normFile = path.join(tmpDir, `part-${i}.wav`);
      execFileSync(ffmpegBin, [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-i', file, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', normFile,
      ]);
      normalizedParts.push(normFile);
    }

    const listPath = path.join(tmpDir, 'concat.txt');
    fs.writeFileSync(
      listPath,
      normalizedParts.map((f) => `file '${f.replaceAll('\\', '/').replaceAll("'", "'\\''")}'`).join('\n'),
      'utf8',
    );
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    const voiceOnlyTarget = bgmOptions?.bgm && fs.existsSync(bgmOptions.bgm)
      ? path.join(tmpDir, 'voice-master.wav')
      : outputPath;
    execFileSync(ffmpegBin, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'concat', '-safe', '0', '-i', listPath,
      '-af', 'highpass=f=70,lowpass=f=11000,equalizer=f=175:width_type=q:width=1.2:g=1.6,loudnorm=I=-16:TP=-1.5:LRA=11,areverse,silenceremove=start_periods=1:start_silence=0.75:start_threshold=-45dB,areverse',
      ...(voiceOnlyTarget.endsWith('.wav')
        ? ['-c:a', 'pcm_s16le', '-ac', '1', '-ar', '24000']
        : ['-c:a', 'aac', '-aac_coder', 'twoloop', '-b:a', '28k', '-ac', '1', '-ar', '24000', '-movflags', '+faststart']),
      voiceOnlyTarget,
    ]);

    if (voiceOnlyTarget !== outputPath) {
      return mixVoiceWithBgm(ffmpegBin, ffprobeBin, voiceOnlyTarget, bgmOptions.bgm, bgmOptions.bgmVolume, outputPath);
    }
    const duration = probeDuration(ffprobeBin, outputPath);
    const bytes = fs.statSync(outputPath).size;
    return { bytes, duration: Number(duration.toFixed(2)), sha256: sha256(fs.readFileSync(outputPath)) };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function generateSceneAudio(scene, outPath, config, ffmpegBin, ffprobeBin) {
  const segments = buildSceneSegments(scene);
  const expectedChars = segments.reduce((sum, s) => sum + s.text.length, 0);
  // Chia đoạn ~1500 ký tự để ngăn triệt để lỗi kẹt EOS sinh khoảng lặng cuối bài trên model 2.5/3.1.
  const maxChars = config.maxChars || (config.model.startsWith('gemini-3.8-') ? 3400 : 1500);
  const chunks = packChunks(segments, maxChars);
  for (let sceneTry = 1; sceneTry <= 3; sceneTry += 1) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `tutam-scene-${scene.id}-`));
    try {
      const chunkFiles = [];
      let usedModel = config.model;
      const apiKeys = config.provider === 'gemini' ? collectGeminiApiKeys() : [config.apiKey];
      for (let i = 0; i < chunks.length; i += 1) {
        const chunk = chunks[i];
        let result;
        let lastError;
        const candidateModels = config.provider === 'gemini'
          ? [config.model, ...ORDERED_CHARON_MODELS.filter((m) => m !== config.model)]
          : [config.model];
        const candidates = [];
        const startKey = roundRobinCounter % apiKeys.length;
        roundRobinCounter += 1;
        for (const modelName of candidateModels) {
          for (let k = 0; k < apiKeys.length; k += 1) {
            const keyIdx = (startKey + k) % apiKeys.length;
            const slot = `${keyIdx}:${modelName}`;
            if (!disabledKeyModels.has(slot)) {
              candidates.push({ keyIdx, apiKey: apiKeys[keyIdx], modelName, slot });
            }
          }
        }
        outer: for (const { keyIdx, apiKey, modelName, slot } of candidates) {
          if (disabledKeyModels.has(slot)) continue;
          const tag = apiKeys.length > 1 ? `Key#${keyIdx + 1}/${modelName}` : modelName;
          for (let attempt = 1; attempt <= 12; attempt += 1) {
            try {
              result = config.provider === 'gemini'
                ? await synthesizeGeminiChunk(chunk.text, { ...config, apiKey, model: modelName })
                : await synthesizeOpenAiChunk(chunk.text, { ...config, apiKey, model: modelName });
              usedModel = modelName;
              break outer;
            } catch (err) {
              lastError = err;
              const msg = sanitizeErrorMessage(err?.message || '');
              const parsedSec = parseQuotaWaitSeconds(msg);
              const isUnsupportedModel = /HTTP 404|HTTP 400.*(?:model|not found|not supported|modality)|API_KEY_INVALID|API key not valid/iu.test(msg);
              const isDailyOrZeroQuota = /per\s*day|PerDay|RequestsPerDay|TokensPerDay|retry in \d+h|limit:\s*0\b/iu.test(msg)
                || (parsedSec !== null && parsedSec >= 300);
              if (isUnsupportedModel || isDailyOrZeroQuota) {
                const waitSec = parsedSec ? parsedSec + 120 : secondsUntilPacificMidnightReset();
                if (minResetWaitSeconds === null || waitSec < minResetWaitSeconds) {
                  minResetWaitSeconds = waitSec;
                }
                if (!disabledKeyModels.has(slot)) {
                  disabledKeyModels.add(slot);
                  console.warn(`⚠️ [${tag}] đã hết quota ngày / không khả dụng, tự chuyển sang lượt giọng Charon kế tiếp...`);
                }
                break;
              }
              const isRateLimit = /HTTP 429|RESOURCE_EXHAUSTED|quota/iu.test(msg);
              if (attempt < 12) {
                const waitSec = isRateLimit ? Math.min(75, (parsedSec || 22) + 3) : 3 * attempt;
                if (isRateLimit) {
                  console.warn(`⏳ [${tag}] chạm giới hạn phút (RPM), đợi ${waitSec}s (lần ${attempt}/12)...`);
                }
                await new Promise((r) => setTimeout(r, waitSec * 1000));
              }
            }
          }
        }
        if (!result) {
          const allExhausted = apiKeys.every((_, keyIdx) =>
            candidateModels.every((m) => disabledKeyModels.has(`${keyIdx}:${m}`)),
          );
          if (allExhausted) {
            throw new DailyQuotaExhaustedError(
              apiKeys.length > 1 ? `all-${apiKeys.length}-keys` : 'all-charon-models',
              minResetWaitSeconds || secondsUntilPacificMidnightReset(),
              lastError?.message || 'All Charon TTS models exhausted daily quota',
            );
          }
          throw lastError || new Error(`TTS failed on ${config.model}`);
        }
        const chunkPath = path.join(tmpDir, `chunk-${i}.${result.ext}`);
        fs.writeFileSync(chunkPath, result.buffer);
        chunkFiles.push({ file: chunkPath, pauseBeforeMs: chunk.pauseBeforeMs });
      }
      const meta = encodeMasterM4a(ffmpegBin, ffprobeBin, chunkFiles, outPath, {
        bgm: config.bgm,
        bgmVolume: config.bgmVolume,
      });
      const check = inspectAudioIntegrity(ffmpegBin, outPath, expectedChars);
      if (!check.ok) {
        fs.rmSync(outPath, { force: true });
        if (sceneTry < 3) {
          console.warn(`♻️ [${scene.id}] Phát hiện lỗi âm thanh (${check.reason}) — tự động tạo lại (lần ${sceneTry}/3)...`);
          continue;
        }
        throw new Error(`File ${scene.id} không đạt kiểm định âm thanh sau 3 lần thử: ${check.reason}`);
      }
      const scriptHash = sha256(segments.map((s) => s.text).join('\n\n'));
      return { ...meta, scriptHash, model: usedModel, voice: config.voice };
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
  throw new Error(`Không tạo được file đạt chuẩn cho ${scene.id}`);
}

function uploadSingleFileToR2(fileName, fullPath, uploadedState) {
  const hash = sha256(fs.readFileSync(fullPath));
  if (uploadedState[fileName] === hash) return false;
  const r2Key = `${R2_BUCKET}/${R2_PREFIX}/${fileName}`;
  execFileSync(
    process.execPath,
    ['--use-system-ca', './node_modules/wrangler/bin/wrangler.js', 'r2', 'object', 'put', r2Key, `--file=${fullPath}`, '--content-type=audio/mp4', '--remote'],
    { cwd: ROOT, stdio: 'pipe' },
  );
  uploadedState[fileName] = hash;
  fs.mkdirSync(path.dirname(UPLOAD_STATE_PATH), { recursive: true });
  fs.writeFileSync(UPLOAD_STATE_PATH, JSON.stringify(uploadedState, null, 2), 'utf8');
  return true;
}

function collectGeminiApiKeys() {
  const keys = [];
  for (const file of ['.env', '.env.local']) {
    const fullPath = path.join(ROOT, file);
    if (!fs.existsSync(fullPath)) continue;
    for (const rawLine of fs.readFileSync(fullPath, 'utf8').split(/\r?\n/u)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      if (!/^GEMINI_API_KEYS?(?:_\d+)?$/u.test(key)) continue;
      let value = line.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      for (const part of value.split(/[\s,;]+/u)) {
        const clean = part.trim();
        if (clean && !keys.includes(clean)) keys.push(clean);
      }
    }
  }
  for (const [envName, envVal] of Object.entries(process.env)) {
    if (!/^GEMINI_API_KEYS?(?:_\d+)?$/u.test(envName) || !envVal) continue;
    for (const part of String(envVal).split(/[\s,;]+/u)) {
      const clean = part.trim();
      if (clean && !keys.includes(clean)) keys.push(clean);
    }
  }
  return keys;
}

function resolveProviderConfig(args) {
  const geminiKeys = collectGeminiApiKeys();
  const hasGemini = geminiKeys.length > 0;
  const hasOpenAi = Boolean(process.env.OPENAI_API_KEY?.trim());
  const provider = args.provider || (hasGemini ? 'gemini' : hasOpenAi ? 'openai' : null);
  if (!provider) {
    throw new Error('Chưa tìm thấy GEMINI_API_KEY hoặc OPENAI_API_KEY trong .env / biến môi trường.');
  }
  if (provider === 'gemini') {
    if (!hasGemini) throw new Error('Thiếu GEMINI_API_KEY trong .env.');
    return {
      provider: 'gemini',
      apiKey: geminiKeys[0],
      apiKeys: geminiKeys,
      model: args.model || process.env.GEMINI_TTS_MODEL?.trim() || LOCKED_GEMINI_MODEL,
      voice: args.voice || LOCKED_GEMINI_VOICE,
    };
  }
  if (provider === 'openai') {
    if (!hasOpenAi) throw new Error('Thiếu OPENAI_API_KEY trong .env.');
    return {
      provider: 'openai',
      apiKey: process.env.OPENAI_API_KEY.trim(),
      model: args.model || process.env.OPENAI_TTS_MODEL?.trim() || 'gpt-4o-mini-tts',
      voice: args.voice || 'onyx',
    };
  }
  throw new Error(`Provider không hỗ trợ: ${provider}`);
}

async function uploadAllGeneratedToR2(concurrency = 4) {
  if (!fs.existsSync(M4A_DIR)) {
    throw new Error(`Chưa có file âm thanh tại ${M4A_DIR}`);
  }
  const uploaded = fs.existsSync(UPLOAD_STATE_PATH)
    ? JSON.parse(fs.readFileSync(UPLOAD_STATE_PATH, 'utf8'))
    : {};
  const files = fs.readdirSync(M4A_DIR).filter((f) => f.endsWith('.m4a')).sort();
  const pending = [];
  for (const file of files) {
    const fullPath = path.join(M4A_DIR, file);
    const hash = sha256(fs.readFileSync(fullPath));
    if (uploaded[file] !== hash) pending.push({ file, fullPath, hash });
  }
  console.log(`=== TẢI ${pending.length}/${files.length} FILE ÂM THANH LÊN R2 (${R2_BUCKET}/${R2_PREFIX}) ===`);
  let done = files.length - pending.length;
  for (let i = 0; i < pending.length; i += concurrency) {
    const batch = pending.slice(i, i + concurrency);
    await Promise.all(batch.map(async ({ file, fullPath, hash }) => {
      const r2Key = `${R2_BUCKET}/${R2_PREFIX}/${file}`;
      await execFileAsync(
        process.execPath,
        ['--use-system-ca', './node_modules/wrangler/bin/wrangler.js', 'r2', 'object', 'put', r2Key, `--file=${fullPath}`, '--content-type=audio/mp4', '--remote'],
        { cwd: ROOT },
      );
      uploaded[file] = hash;
      done += 1;
      console.log(`[${done}/${files.length}] ✓ Uploaded ${file}`);
    }));
    fs.mkdirSync(path.dirname(UPLOAD_STATE_PATH), { recursive: true });
    fs.writeFileSync(UPLOAD_STATE_PATH, JSON.stringify(uploaded, null, 2), 'utf8');
  }
}

function recompressExistingM4aFiles(ffmpegBin, ffprobeBin, allItems) {
  if (!fs.existsSync(M4A_DIR)) {
    console.log('Chưa có file .m4a nào để nén lại.');
    return;
  }
  const byId = new Map(allItems.map((item) => [item.id, item]));
  const manifest = fs.existsSync(MANIFEST_PATH)
    ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
    : { version: 1, remoteBase: REMOTE_BASE, scenes: {} };
  manifest.scenes ??= {};

  const files = fs.readdirSync(M4A_DIR).filter((f) => f.endsWith('.m4a')).sort();
  let recompressed = 0;
  let removedBroken = 0;
  let savedBytes = 0;

  for (const file of files) {
    const id = file.slice(0, -4);
    const fullPath = path.join(M4A_DIR, file);
    let duration = 0;
    try {
      duration = probeDuration(ffprobeBin, fullPath);
    } catch {
      duration = 0;
    }
    if (!Number.isFinite(duration) || duration <= 3) {
      fs.rmSync(fullPath, { force: true });
      delete manifest.scenes[id];
      removedBroken += 1;
      console.warn(`🗑 Xóa file lỗi/dở dang: ${file}`);
      continue;
    }
    const oldBytes = fs.statSync(fullPath).size;
    const avgBitrate = (oldBytes * 8) / duration;
    const scene = byId.get(id);
    const scriptHash = scene ? sha256(buildSceneSegments(scene).map((s) => s.text).join('\n\n')) : manifest.scenes[id]?.scriptHash;
    if (avgBitrate > 36_000) {
      const tmpOut = `${fullPath}.28k.tmp.m4a`;
      execFileSync(ffmpegBin, [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-i', fullPath,
        '-af', 'lowpass=f=11000',
        '-c:a', 'aac', '-aac_coder', 'twoloop', '-b:a', '28k', '-ac', '1', '-ar', '24000',
        '-movflags', '+faststart',
        tmpOut,
      ]);
      fs.renameSync(tmpOut, fullPath);
      const newBytes = fs.statSync(fullPath).size;
      const newDuration = probeDuration(ffprobeBin, fullPath) || duration;
      manifest.scenes[id] = {
        bytes: newBytes,
        duration: Number(newDuration.toFixed(2)),
        sha256: sha256(fs.readFileSync(fullPath)),
        ...(scriptHash ? { scriptHash } : {}),
      };
      recompressed += 1;
      savedBytes += Math.max(0, oldBytes - newBytes);
      console.log(`✓ Nén lại ${file}: ${(oldBytes / 1024).toFixed(0)} KB → ${(newBytes / 1024).toFixed(0)} KB (${newDuration.toFixed(1)}s)`);
    } else if (scriptHash && manifest.scenes[id]?.scriptHash !== scriptHash) {
      manifest.scenes[id] = {
        bytes: oldBytes,
        duration: Number(duration.toFixed(2)),
        sha256: sha256(fs.readFileSync(fullPath)),
        scriptHash,
      };
    }
  }
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`=== Xong nén lại: ${recompressed} file nén về 28k twoloop (tiết kiệm ${(savedBytes / (1024 * 1024)).toFixed(2)} MB), xóa ${removedBroken} file dở ===`);
}

async function main() {
  loadEnvFiles();
  const args = parseArgs(process.argv.slice(2));
  const course = JSON.parse(fs.readFileSync(COURSE_PATH, 'utf8'));
  const allScenes = buildAllAudioItems(course);
  const ffmpegBin = findBinary(DEFAULT_FFMPEG_PATHS);
  const ffprobeBin = findBinary(DEFAULT_FFPROBE_PATHS);

  if (args.dryRun) {
    let totalChars = 0;
    let totalChunks = 0;
    for (const scene of allScenes) {
      const segments = buildSceneSegments(scene);
      const chunks = packChunks(segments, 3550);
      totalChunks += chunks.length;
      totalChars += segments.reduce((sum, s) => sum + s.text.length, 0);
    }
    const estHours = Number((totalChars / 14 / 3600).toFixed(1));
    const estMb = Math.round((totalChars / 14) * 3600 / (1024 * 1024));
    console.log(JSON.stringify({
      chapters: course.length,
      scenes: allScenes.length,
      totalChars,
      totalChunks,
      estHours,
      estMbAt28kM4a: estMb,
      ffmpeg: ffmpegBin || 'NOT_FOUND',
      ffprobe: ffprobeBin || 'NOT_FOUND',
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      hasOpenAiKey: Boolean(process.env.OPENAI_API_KEY?.trim()),
    }, null, 2));
    return;
  }

  if (args.uploadR2) {
    await uploadAllGeneratedToR2();
    return;
  }

  if (!ffmpegBin) {
    throw new Error('Không tìm thấy FFmpeg để đóng gói file .m4a.');
  }

  if (args.recompressExisting) {
    recompressExistingM4aFiles(ffmpegBin, ffprobeBin, allScenes);
    return;
  }

  if (args.audit) {
    const byId = new Map(allScenes.map((item) => [item.id, buildSceneSegments(item).reduce((s, x) => s + x.text.length, 0)]));
    const manifest = fs.existsSync(MANIFEST_PATH) ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) : { version: 1, remoteBase: REMOTE_BASE, scenes: {} };
    manifest.scenes ??= {};
    const files = fs.existsSync(M4A_DIR) ? fs.readdirSync(M4A_DIR).filter((f) => f.endsWith('.m4a')).sort() : [];
    const bad = [];
    for (const file of files) {
      const id = file.slice(0, -4);
      const full = path.join(M4A_DIR, file);
      const res = inspectAudioIntegrity(ffmpegBin, full, byId.get(id) || 0);
      if (!res.ok) {
        bad.push({ id, ...res });
        if (args.cleanCorrupt) {
          fs.rmSync(full, { force: true });
          delete manifest.scenes[id];
          console.warn(`🗑 Đã xóa file lỗi ${file}: ${res.reason}`);
        } else {
          console.warn(`❌ File lỗi ${file}: ${res.reason}`);
        }
      }
    }
    if (args.cleanCorrupt && bad.length > 0) {
      fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    }
    console.log(JSON.stringify({ scanned: files.length, corrupt: bad.length, cleanRemaining: files.length - (args.cleanCorrupt ? bad.length : 0) }, null, 2));
    if (!args.cleanCorrupt && bad.length > 0) process.exit(2);
    return;
  }

  if (args.mixExisting) {
    if (!fs.existsSync(args.mixExisting)) throw new Error(`Không tìm thấy file giọng đọc: ${args.mixExisting}`);
    if (!args.bgm || !fs.existsSync(args.bgm)) throw new Error(`Không tìm thấy file nhạc nền: ${args.bgm}`);
    const pct = Math.round(args.bgmVolume * 100);
    const outPath = args.out || path.join(SAMPLE_DIR, `xu-thich-ca-charon-nhac-thien-01-${pct}pct.m4a`);
    console.log(`Đang ghép giọng đọc (100%) + ${path.basename(args.bgm)} (${pct}%)...`);
    const meta = mixVoiceWithBgm(ffmpegBin, ffprobeBin, args.mixExisting, args.bgm, args.bgmVolume, outPath);
    console.log(`✓ Xong bản ghép: ${outPath} (${(meta.bytes / 1024).toFixed(1)} KB, ${meta.duration}s)`);
    return;
  }

  const config = { ...resolveProviderConfig(args), bgm: args.bgm, bgmVolume: args.bgmVolume, maxChars: args.maxChars };

  if (args.sample) {
    const scene = allScenes[0];
    const outPath = path.join(SAMPLE_DIR, `${scene.id}-${config.provider}-${config.voice.toLowerCase()}.m4a`);
    console.log(`Đang tạo 1 bản mẫu nghe thử (${config.provider} · giọng ${config.voice}) cho Cảnh 1 (${scene.id})...`);
    const meta = await generateSceneAudio(scene, outPath, config, ffmpegBin, ffprobeBin);
    console.log(`✓ Xong mẫu nghe thử: ${outPath} (${(meta.bytes / 1024).toFixed(1)} KB, ${meta.duration}s)`);
    return;
  }

  let targets = [];
  if (args.scene) {
    targets = allScenes.filter((s) => s.id === args.scene);
  } else if (args.chapter) {
    targets = allScenes.filter((s) => s.chapterNumber === args.chapter);
  } else if (args.all) {
    targets = allScenes;
  } else {
    console.log('Vui lòng chọn --dry-run, --sample, --chapter=<1..70>, --scene=<id>, --all hoặc --upload-r2.');
    return;
  }

  const manifest = fs.existsSync(MANIFEST_PATH)
    ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
    : { version: 1, remoteBase: REMOTE_BASE, scenes: {} };
  manifest.scenes ??= {};
  const uploadedState = fs.existsSync(UPLOAD_STATE_PATH)
    ? JSON.parse(fs.readFileSync(UPLOAD_STATE_PATH, 'utf8'))
    : {};

  let doneCount = 0;
  let cursor = 0;
  let dailyQuotaError = null;
  let fatalError = null;
  const workerCount = Math.max(1, Math.min(args.concurrency, targets.length));

  const runWorker = async (workerIdx) => {
    if (workerIdx > 0) {
      await new Promise((r) => setTimeout(r, workerIdx * 1_500));
    }
    while (!dailyQuotaError && !fatalError && cursor < targets.length) {
      const scene = targets[cursor];
      cursor += 1;
      const segments = buildSceneSegments(scene);
      const scriptHash = sha256(segments.map((s) => s.text).join('\n\n'));
      const outPath = path.join(M4A_DIR, `${scene.id}.m4a`);
      const existing = manifest.scenes[scene.id];
      const alreadyDone = !args.force && fs.existsSync(outPath)
        && existing?.scriptHash === scriptHash
        && existing?.voice === config.voice;
      if (alreadyDone) {
        if (args.uploadEach) uploadSingleFileToR2(`${scene.id}.m4a`, outPath, uploadedState);
        doneCount += 1;
        continue;
      }
      try {
        const meta = await generateSceneAudio(scene, outPath, config, ffmpegBin, ffprobeBin);
        manifest.scenes[scene.id] = meta;
        fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
        if (args.uploadEach) uploadSingleFileToR2(`${scene.id}.m4a`, outPath, uploadedState);
        doneCount += 1;
        console.log(`[${doneCount}/${targets.length}] ✓ ${scene.id} (${(meta.bytes / 1024).toFixed(0)} KB, ${meta.duration}s${args.uploadEach ? ', R2 ✓' : ''})`);
      } catch (err) {
        if (err instanceof DailyQuotaExhaustedError) {
          dailyQuotaError ??= err;
          break;
        }
        fatalError ??= err;
        break;
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, (_, idx) => runWorker(idx)));
  if (dailyQuotaError) throw dailyQuotaError;
  if (fatalError) throw fatalError;
}

main().catch((err) => {
  if (err instanceof DailyQuotaExhaustedError) {
    let completed = 0;
    try {
      const m = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
      completed = Object.keys(m.scenes || {}).length;
    } catch {}
    console.warn(`⏸ HẾT QUOTA NGÀY [${err.model}] · Đã xong ${completed}/669 · Hồi quota sau ${err.waitSeconds}s`);
    console.warn(`QUOTA_EXHAUSTED_WAIT_SEC=${err.waitSeconds}`);
    process.exit(QUOTA_EXIT_CODE);
  }
  console.error('❌ Lỗi:', sanitizeErrorMessage(err?.message || err));
  process.exit(1);
});
