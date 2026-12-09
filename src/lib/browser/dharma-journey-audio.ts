import {
  DHARMA_JOURNEY_AUDIO_SPEEDS,
  journeySceneAudioUrl,
  type JourneyAudioSpeed,
} from '$lib/domain/dharma-journey/audio-script';
import { BUNDLED_JOURNEY_AUDIO_SET } from '$lib/domain/dharma-journey/client-catalog';
import { pauseActiveAudioPlayerIfPlaying } from '$lib/stores/audio-player.svelte';
import {
  DHARMA_JOURNEY_AUDIO_CACHE,
  getOnlineJourneyAudioBlob,
  waitForOnlineJourneyAudioBlob,
} from './dharma-journey-packs';
import {
  DHARMA_JOURNEY_AUDIO_ALBUM_ID,
  NativeTalkAudio,
  cacheNativeTalk,
  evictNativeTalkCache,
  hasNativeTalkAudio,
} from './native-talk-audio';
import { hasNativePracticeSounds, playNativePracticeSound } from './practice-sound-native';
import { fetchPublicMedia, publicMediaUrls } from './public-media-fallback';
import type { StorageLike } from './storage-contract';

export { DHARMA_JOURNEY_AUDIO_CACHE };
export const DHARMA_JOURNEY_AUTOPLAY_KEY = 'tt_dharma_journey_audio_autoplay_v1';
export const DHARMA_JOURNEY_SPEED_KEY = 'tt_dharma_journey_audio_speed_v1';
export const DHARMA_JOURNEY_BGM_KEY = 'tt_dharma_journey_audio_bgm_v1';
export const DHARMA_JOURNEY_BGM_PATH = '/assets/audio/nhac-thien-01.m4a';
export const DHARMA_JOURNEY_BGM_VOLUME = 0.2;

const MAX_PREFETCH_BLOBS = 2;
const prefetchedBlobs = new Map<string, Blob>();
const inflightPrefetches = new Map<string, Promise<void>>();

let sharedBgmAudio: HTMLAudioElement | null = null;
let sharedBgmCtx: AudioContext | null = null;
let sharedBgmOwner: symbol | null = null;
let sharedBgmNative = false;
let activeNativeJourneyOwner: symbol | null = null;

export interface JourneyAudioPrefs {
  autoPlay: boolean;
  speed: JourneyAudioSpeed;
  bgmEnabled: boolean;
}

export interface JourneyPlayableAudioSource {
  urls: string[];
  fromCache: boolean;
  revoke: () => void;
}

function isAudioResponse(response: Response): boolean {
  return response.ok
    && !/text\/html|application\/(?:xhtml\+xml|json)/iu.test(response.headers.get('content-type') || '');
}

function parseSpeed(raw: string | null): JourneyAudioSpeed {
  const parsed = Number(raw);
  return (DHARMA_JOURNEY_AUDIO_SPEEDS as readonly number[]).includes(parsed)
    ? (parsed as JourneyAudioSpeed)
    : 1;
}

export function readJourneyAudioPrefs(storage: StorageLike | null | undefined): JourneyAudioPrefs {
  if (!storage) return { autoPlay: true, speed: 1, bgmEnabled: true };
  try {
    const autoPlayRaw = storage.getItem(DHARMA_JOURNEY_AUTOPLAY_KEY);
    const bgmRaw = storage.getItem(DHARMA_JOURNEY_BGM_KEY);
    return {
      autoPlay: autoPlayRaw !== '0',
      speed: parseSpeed(storage.getItem(DHARMA_JOURNEY_SPEED_KEY)),
      bgmEnabled: bgmRaw !== '0',
    };
  } catch {
    return { autoPlay: true, speed: 1, bgmEnabled: true };
  }
}

export function writeJourneyAudioBgm(storage: StorageLike | null | undefined, enabled: boolean): void {
  if (!storage) return;
  try {
    storage.setItem(DHARMA_JOURNEY_BGM_KEY, enabled ? '1' : '0');
  } catch {
    // Bỏ qua khi bộ nhớ bị hạn chế.
  }
}

function ensureSharedJourneyBgm(): HTMLAudioElement | null {
  if (sharedBgmAudio) return sharedBgmAudio;
  const AudioCtor = globalThis.Audio;
  if (!AudioCtor) return null;
  const el = new AudioCtor(DHARMA_JOURNEY_BGM_PATH);
  el.loop = true;
  el.preload = 'auto';
  // Phòng trường hợp WebView cũ bỏ qua thuộc tính loop: tự phát lại cho đến khi giọng đọc kết thúc.
  el.addEventListener('ended', () => {
    if (sharedBgmOwner !== null) {
      el.currentTime = 0;
      void el.play().catch(() => {});
    }
  });
  // Trên iOS WKWebView HTMLAudioElement.volume bị khóa read-only = 1.0 -> ưu tiên GainNode(0.2).
  let routedViaWebAudio = false;
  const AudioCtx = globalThis.AudioContext
    || (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (AudioCtx) {
    try {
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(el);
      const gain = ctx.createGain();
      gain.gain.value = DHARMA_JOURNEY_BGM_VOLUME;
      source.connect(gain);
      gain.connect(ctx.destination);
      sharedBgmCtx = ctx;
      el.volume = 1;
      routedViaWebAudio = true;
    } catch {
      routedViaWebAudio = false;
    }
  }
  if (!routedViaWebAudio) el.volume = DHARMA_JOURNEY_BGM_VOLUME;
  sharedBgmAudio = el;
  return el;
}

function syncSharedJourneyBgm(owner: symbol, shouldPlay: boolean, useNative = false): void {
  if (shouldPlay) {
    if (useNative && hasNativePracticeSounds()) {
      if (sharedBgmOwner !== owner || !sharedBgmNative) {
        sharedBgmOwner = owner;
        sharedBgmNative = true;
        playNativePracticeSound({
          channel: 'ambient',
          source: DHARMA_JOURNEY_BGM_PATH,
          volume: DHARMA_JOURNEY_BGM_VOLUME,
        });
      }
      return;
    }
    const bgm = ensureSharedJourneyBgm();
    if (!bgm) return;
    sharedBgmOwner = owner;
    sharedBgmNative = false;
    if (sharedBgmCtx?.state === 'suspended') void sharedBgmCtx.resume().catch(() => {});
    if (bgm.paused) void bgm.play().catch(() => {});
    return;
  }
  if (sharedBgmOwner === owner) {
    const wasNative = sharedBgmNative;
    sharedBgmOwner = null;
    sharedBgmNative = false;
    if (wasNative && hasNativePracticeSounds()) {
      playNativePracticeSound({ channel: 'ambient', stop: true });
      return;
    }
    try { sharedBgmAudio?.pause(); } catch {}
    if (sharedBgmCtx && sharedBgmCtx.state === 'running' && typeof sharedBgmCtx.suspend === 'function') {
      void sharedBgmCtx.suspend().catch(() => {});
    }
  }
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('tutam:memory-pressure', () => {
    prefetchedBlobs.clear();
    if (!sharedBgmOwner && sharedBgmCtx && sharedBgmCtx.state === 'running' && typeof sharedBgmCtx.suspend === 'function') {
      void sharedBgmCtx.suspend().catch(() => {});
    }
  });
}

export function writeJourneyAudioAutoPlay(storage: StorageLike | null | undefined, enabled: boolean): void {
  if (!storage) return;
  try {
    storage.setItem(DHARMA_JOURNEY_AUTOPLAY_KEY, enabled ? '1' : '0');
  } catch {
    // Bỏ qua khi bộ nhớ bị hạn chế; trình phát vẫn hoạt động trong phiên hiện tại.
  }
}

export function writeJourneyAudioSpeed(storage: StorageLike | null | undefined, speed: JourneyAudioSpeed): void {
  if (!storage) return;
  try {
    storage.setItem(DHARMA_JOURNEY_SPEED_KEY, String(speed));
  } catch {
    // Bỏ qua khi bộ nhớ bị hạn chế.
  }
}

async function readCachedSceneResponse(cache: Cache, sceneId: string): Promise<Response | undefined> {
  const key = journeySceneAudioUrl(sceneId);
  const match = await cache.match(key);
  if (match && !isAudioResponse(match)) {
    await cache.delete(key);
    return undefined;
  }
  return match;
}

export async function isJourneyChapterCached(sceneIds: readonly string[]): Promise<boolean> {
  if (!sceneIds.length || typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(DHARMA_JOURNEY_AUDIO_CACHE);
    for (const id of sceneIds) {
      if (!await readCachedSceneResponse(cache, id)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function resolveJourneyScenePlayableSource(
  sceneId: string,
  options?: { onlineOnly?: boolean },
): Promise<JourneyPlayableAudioSource> {
  if (options?.onlineOnly) {
    if (BUNDLED_JOURNEY_AUDIO_SET.has(sceneId)) {
      return {
        urls: publicMediaUrls(journeySceneAudioUrl(sceneId)),
        fromCache: false,
        revoke: () => {},
      };
    }
    const blob = getOnlineJourneyAudioBlob(sceneId) ?? await waitForOnlineJourneyAudioBlob(sceneId);
    if (blob) {
      const blobUrl = URL.createObjectURL(blob);
      return {
        urls: [blobUrl],
        fromCache: false,
        revoke: () => {
          try { URL.revokeObjectURL(blobUrl); } catch {}
        },
      };
    }
    return {
      urls: [],
      fromCache: false,
      revoke: () => {},
    };
  }

  const prefetched = prefetchedBlobs.get(sceneId);
  if (prefetched) {
    const blobUrl = URL.createObjectURL(prefetched);
    return {
      urls: [blobUrl],
      fromCache: false,
      revoke: () => {
        try { URL.revokeObjectURL(blobUrl); } catch {}
      },
    };
  }

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(DHARMA_JOURNEY_AUDIO_CACHE);
      const matched = await readCachedSceneResponse(cache, sceneId);
      if (matched) {
        const blob = await matched.blob();
        const blobUrl = URL.createObjectURL(blob);
        return {
          urls: [blobUrl],
          fromCache: true,
          revoke: () => {
            try { URL.revokeObjectURL(blobUrl); } catch {}
          },
        };
      }
    } catch {
      // Lùi về phát trực tuyến nếu Cache Storage tạm không khả dụng.
    }
  }

  if (BUNDLED_JOURNEY_AUDIO_SET.has(sceneId)) {
    return {
      urls: [`/dharma-journey/audio/${sceneId}.m4a`, ...publicMediaUrls(journeySceneAudioUrl(sceneId))],
      fromCache: true,
      revoke: () => {},
    };
  }

  return {
    urls: publicMediaUrls(journeySceneAudioUrl(sceneId)),
    fromCache: false,
    revoke: () => {},
  };
}

/** Nạp trước tối đa 2 cảnh vào RAM (không tự ghi đĩa offline khi người dùng chưa bấm tải). */
export async function prefetchJourneySceneAudio(sceneId: string, signal?: AbortSignal): Promise<void> {
  if (!sceneId || BUNDLED_JOURNEY_AUDIO_SET.has(sceneId) || prefetchedBlobs.has(sceneId) || signal?.aborted) return;
  const existing = inflightPrefetches.get(sceneId);
  if (existing) return existing;

  const task = (async () => {
    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(DHARMA_JOURNEY_AUDIO_CACHE);
        if (await readCachedSceneResponse(cache, sceneId)) return;
      } catch {}
    }
    try {
      const response = await fetchPublicMedia(journeySceneAudioUrl(sceneId), { signal, credentials: 'omit' });
      if (!isAudioResponse(response) || signal?.aborted) return;
      const blob = await response.blob();
      if (signal?.aborted) return;
      prefetchedBlobs.set(sceneId, blob);
      const maxPrefetch = globalThis.document?.documentElement?.dataset?.lowEnd === 'true' ? 1 : MAX_PREFETCH_BLOBS;
      while (prefetchedBlobs.size > maxPrefetch) {
        const oldest = prefetchedBlobs.keys().next().value;
        if (oldest) prefetchedBlobs.delete(oldest);
      }
    } catch {
      // Prefetch thất bại không ảnh hưởng luồng nghe hiện tại.
    }
  })();

  inflightPrefetches.set(sceneId, task);
  try {
    await task;
  } finally {
    if (inflightPrefetches.get(sceneId) === task) inflightPrefetches.delete(sceneId);
  }
}

export async function downloadJourneyChapterAudio(
  sceneIds: readonly string[],
  signal: AbortSignal,
  onProgress?: (info: { completed: number; total: number; percent: number }) => void,
): Promise<void> {
  if (!sceneIds.length) return;
  if (typeof caches === 'undefined') throw new Error('Cache Storage is not available');
  const cache = await caches.open(DHARMA_JOURNEY_AUDIO_CACHE);
  const total = sceneIds.length;
  let completed = 0;

  for (const sceneId of sceneIds) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const existing = await readCachedSceneResponse(cache, sceneId);
    if (!existing) {
      const url = journeySceneAudioUrl(sceneId);
      const response = await fetchPublicMedia(url, { signal, credentials: 'omit' });
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      if (!isAudioResponse(response)) {
        throw new Error(`Invalid audio response for ${sceneId} (${response.status})`);
      }
      const blob = await response.blob();
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      await cache.put(
        url,
        new Response(blob, {
          headers: { 'content-type': response.headers.get('content-type') || 'audio/mp4' },
        }),
      );
      prefetchedBlobs.delete(sceneId);
    }
    completed += 1;
    onProgress?.({ completed, total, percent: Math.round((completed / total) * 100) });
  }
}

export async function deleteJourneyChapterAudio(sceneIds: readonly string[]): Promise<void> {
  for (const sceneId of sceneIds) prefetchedBlobs.delete(sceneId);
  if (hasNativeTalkAudio()) {
    void evictNativeTalkCache(sceneIds.map(journeySceneAudioUrl)).catch(() => {});
  }
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(DHARMA_JOURNEY_AUDIO_CACHE);
    await Promise.all(sceneIds.map((sceneId) => cache.delete(journeySceneAudioUrl(sceneId))));
  } catch {
    // Bỏ qua nếu bộ nhớ cache không khả dụng.
  }
}

async function resolveJourneySceneNativeSource(
  sceneId: string,
  isCurrent: () => boolean,
): Promise<{ urls: string[]; fromCache: boolean }> {
  const canonicalUrl = journeySceneAudioUrl(sceneId);
  if (BUNDLED_JOURNEY_AUDIO_SET.has(sceneId)) {
    return {
      urls: [`/dharma-journey/audio/${sceneId}.m4a`, ...publicMediaUrls(canonicalUrl)],
      fromCache: true,
    };
  }
  const prefetched = prefetchedBlobs.get(sceneId);
  if (prefetched) {
    try {
      await cacheNativeTalk(canonicalUrl, prefetched, undefined, isCurrent);
    } catch {
      // Lùi về stream trực tiếp nếu cache native tạm lỗi.
    }
    return { urls: publicMediaUrls(canonicalUrl), fromCache: false };
  }
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(DHARMA_JOURNEY_AUDIO_CACHE);
      const matched = await readCachedSceneResponse(cache, sceneId);
      if (matched) {
        const blob = await matched.blob();
        if (isCurrent()) {
          await cacheNativeTalk(canonicalUrl, blob, undefined, isCurrent);
        }
        return { urls: publicMediaUrls(canonicalUrl), fromCache: true };
      }
    } catch {
      // Lùi về stream trực tiếp nếu Cache Storage / cache native tạm lỗi.
    }
  }
  return { urls: publicMediaUrls(canonicalUrl), fromCache: false };
}

export type JourneyPlayStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';

export interface JourneyAudioSnapshot {
  status: JourneyPlayStatus;
  currentSec: number;
  durationSec: number;
  fromCache: boolean;
  offlineError: boolean;
}

export function createJourneySceneAudioController(options: {
  sceneId: string;
  title?: string;
  nextSceneId: string | null;
  initialSpeed: JourneyAudioSpeed;
  autoPlay: boolean;
  initialBgmEnabled?: boolean;
  onlineOnly?: boolean;
  onChange: (snapshot: JourneyAudioSnapshot) => void;
}) {
  let state: JourneyAudioSnapshot = {
    status: 'idle',
    currentSec: 0,
    durationSec: 0,
    fromCache: false,
    offlineError: false,
  };
  let speed = options.initialSpeed;
  let autoPlay = options.autoPlay;
  let bgmEnabled = options.initialBgmEnabled ?? true;
  const bgmOwner = Symbol(options.sceneId);
  const useNative = !options.onlineOnly && hasNativeTalkAudio();
  let urls: string[] = [];
  let urlIndex = 0;
  let revoke = () => {};
  let prefetchTimer: ReturnType<typeof setTimeout> | null = null;
  let prefetchAbort: AbortController | null = null;
  let disposed = false;

  const nativeAudio = useNative ? new NativeTalkAudio() : null;
  const audio = useNative ? null : new Audio();
  if (audio) audio.preload = 'none';

  const emit = (patch: Partial<JourneyAudioSnapshot>) => {
    if (disposed) return;
    state = { ...state, ...patch };
    options.onChange(state);
  };

  const syncBgm = () => {
    syncSharedJourneyBgm(bgmOwner, !disposed && bgmEnabled && state.status === 'playing', useNative);
  };

  const clearPrefetch = () => {
    if (prefetchTimer) clearTimeout(prefetchTimer);
    prefetchTimer = null;
    prefetchAbort?.abort();
    prefetchAbort = null;
  };

  const schedulePrefetch = () => {
    clearPrefetch();
    if (!autoPlay || !options.nextSceneId || disposed) return;
    if (options.onlineOnly && !BUNDLED_JOURNEY_AUDIO_SET.has(options.nextSceneId)) return;
    prefetchTimer = setTimeout(() => {
      if (disposed || state.status !== 'playing' || !options.nextSceneId) return;
      prefetchAbort = new AbortController();
      void prefetchJourneySceneAudio(options.nextSceneId, prefetchAbort.signal);
    }, 3_000);
  };

  const buildNativeAlbum = (url: string) => ({
    id: DHARMA_JOURNEY_AUDIO_ALBUM_ID,
    title: 'Tìm hiểu Phật pháp',
    description: 'Tu tập cùng Quang Từ',
    artwork: '',
    tracks: [{ title: options.title || options.sceneId, url }],
  });

  async function loadAndPlay(startPlayback: boolean) {
    if (disposed) return;
    revoke();
    revoke = () => {};
    urlIndex = 0;
    emit({
      status: startPlayback ? 'loading' : 'idle',
      offlineError: typeof navigator !== 'undefined' && navigator.onLine === false,
    });
    if (nativeAudio) {
      const resolved = await resolveJourneySceneNativeSource(options.sceneId, () => !disposed);
      if (disposed) return;
      urls = resolved.urls;
      emit({ fromCache: resolved.fromCache });
      if (!urls.length) { emit({ status: 'error' }); return; }
      try {
        pauseActiveAudioPlayerIfPlaying();
        activeNativeJourneyOwner = bgmOwner;
        await nativeAudio.setQueue(buildNativeAlbum(urls[0]), 0, 0);
        if (disposed) return;
        nativeAudio.playbackRate = speed;
        if (!startPlayback) return;
        await nativeAudio.play(() => !disposed && activeNativeJourneyOwner === bgmOwner);
      } catch {
        if (!disposed) emit({ status: 'error', offlineError: typeof navigator !== 'undefined' && navigator.onLine === false });
      }
      return;
    }
    if (!audio) return;
    const resolved = await resolveJourneyScenePlayableSource(options.sceneId, { onlineOnly: options.onlineOnly });
    if (disposed) { resolved.revoke(); return; }
    revoke = resolved.revoke;
    urls = resolved.urls;
    emit({ fromCache: resolved.fromCache });
    if (!urls.length) { emit({ status: 'error' }); return; }
    audio.src = urls[0];
    audio.playbackRate = speed;
    if (!startPlayback) return;
    try {
      await audio.play();
    } catch (err) {
      if (!disposed && err instanceof DOMException && err.name === 'NotAllowedError') {
        emit({ status: 'paused' });
      }
    }
  }

  const player: EventTarget = nativeAudio ?? audio!;
  const playerDuration = () => (nativeAudio ? nativeAudio.duration : audio!.duration);
  const playerCurrentTime = () => (nativeAudio ? nativeAudio.currentTime : audio!.currentTime);
  const playerEnded = () => (nativeAudio ? nativeAudio.ended : audio!.ended);

  const onPlay = () => {
    pauseActiveAudioPlayerIfPlaying();
    emit({ status: 'playing' });
    syncBgm();
    schedulePrefetch();
  };
  const onPause = () => {
    if (!playerEnded() && state.status !== 'error') emit({ status: 'paused' });
    syncBgm();
    clearPrefetch();
  };
  const onEnded = () => {
    const dur = playerDuration();
    emit({ currentSec: Number.isFinite(dur) && dur > 0 ? dur : state.durationSec, status: 'ended' });
    syncBgm();
    clearPrefetch();
  };
  const onMeta = () => {
    if (audio) audio.playbackRate = speed;
    const dur = playerDuration();
    emit({ durationSec: Number.isFinite(dur) ? dur : 0 });
  };
  let lastEmittedSec = -1;
  let lastEmittedPct = -1;
  const onTime = () => {
    const rawTime = playerCurrentTime();
    const rawDur = playerDuration();
    const nextSec = Number.isFinite(rawTime) ? rawTime : 0;
    const wholeSec = Math.floor(nextSec);
    const dur = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : state.durationSec;
    const roundedPct = dur > 0 ? Math.round((nextSec / dur) * 100) : 0;
    if (wholeSec === lastEmittedSec && roundedPct === lastEmittedPct) return;
    lastEmittedSec = wholeSec;
    lastEmittedPct = roundedPct;
    emit({ currentSec: nextSec });
  };
  const onError = () => {
    if (disposed) return;
    if (urlIndex + 1 < urls.length) {
      urlIndex += 1;
      if (nativeAudio) {
        void (async () => {
          try {
            await nativeAudio.setQueue(buildNativeAlbum(urls[urlIndex]), 0, 0);
            if (disposed) return;
            nativeAudio.playbackRate = speed;
            await nativeAudio.play(() => !disposed && activeNativeJourneyOwner === bgmOwner);
          } catch {
            if (!disposed) emit({ status: 'error' });
          }
        })();
        return;
      }
      if (audio) {
        audio.src = urls[urlIndex];
        audio.playbackRate = speed;
        void audio.play().catch(() => emit({ status: 'error' }));
        return;
      }
    }
    emit({ status: 'error', offlineError: typeof navigator !== 'undefined' && navigator.onLine === false });
    syncBgm();
    clearPrefetch();
  };

  player.addEventListener('play', onPlay);
  player.addEventListener('pause', onPause);
  player.addEventListener('ended', onEnded);
  player.addEventListener('loadedmetadata', onMeta);
  player.addEventListener('timeupdate', onTime);
  player.addEventListener('error', onError);
  if (autoPlay) void loadAndPlay(true);

  return {
    togglePlay() {
      if (nativeAudio) {
        if (state.status === 'playing') { void nativeAudio.pause(); return; }
        if (state.status === 'error' || !nativeAudio.src) { void loadAndPlay(true); return; }
        if (state.status === 'ended') nativeAudio.currentTime = 0;
        activeNativeJourneyOwner = bgmOwner;
        void nativeAudio.play(() => !disposed && activeNativeJourneyOwner === bgmOwner).catch(() => emit({ status: 'paused' }));
        return;
      }
      if (!audio) return;
      if (state.status === 'playing') { audio.pause(); return; }
      if (state.status === 'error' || !audio.src) { void loadAndPlay(true); return; }
      if (state.status === 'ended') audio.currentTime = 0;
      void audio.play().catch(() => emit({ status: 'paused' }));
    },
    retry: () => void loadAndPlay(true),
    seek(nextSeconds: number) {
      if (state.status === 'error') return;
      const clamped = Math.max(0, Math.min(state.durationSec || nextSeconds, nextSeconds));
      if (nativeAudio) {
        nativeAudio.currentTime = clamped;
      } else if (audio) {
        audio.currentTime = clamped;
      }
      emit({ currentSec: clamped, ...(state.status === 'ended' && clamped < state.durationSec ? { status: 'paused' } : {}) });
    },
    setSpeed(next: JourneyAudioSpeed) {
      speed = next;
      if (nativeAudio) nativeAudio.playbackRate = next;
      else if (audio) audio.playbackRate = next;
    },
    setAutoPlay(next: boolean) {
      autoPlay = next;
      if (next && state.status === 'playing') schedulePrefetch();
      else if (!next) clearPrefetch();
    },
    setBgmEnabled(next: boolean) {
      bgmEnabled = next;
      syncBgm();
    },
    dispose() {
      disposed = true;
      syncSharedJourneyBgm(bgmOwner, false, useNative);
      clearPrefetch();
      player.removeEventListener('play', onPlay);
      player.removeEventListener('pause', onPause);
      player.removeEventListener('ended', onEnded);
      player.removeEventListener('loadedmetadata', onMeta);
      player.removeEventListener('timeupdate', onTime);
      player.removeEventListener('error', onError);
      if (nativeAudio) {
        if (activeNativeJourneyOwner === bgmOwner) {
          activeNativeJourneyOwner = null;
          nativeAudio.removeAttribute('src');
        }
        nativeAudio.dispose();
      } else if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      revoke();
    },
  };
}
