import {
  BUNDLED_JOURNEY_ART_SET,
  bundledChapter1,
  getJourneyPackDescriptor,
  journeyPacks,
} from '$lib/domain/dharma-journey/client-catalog';
import { journeySceneAudioUrl } from '$lib/domain/dharma-journey/audio-script';
import {
  DHARMA_JOURNEY_PACK_MAGIC,
  getPackNumberForChapter,
  parseJourneyPackHeader,
  type JourneyLesson,
  type JourneyPackDescriptor,
  type JourneyPackHeader,
  type JourneyPackHeaderEntry,
  type JourneyScene,
} from '$lib/domain/dharma-journey/types';
import { resolvePublicUpdateUrl } from './native-api';
import { isNativeApp } from './native-platform';
import { openOfflineResponseCache, type OfflineResponseCache } from './offline-response-cache';
import { publicMediaUrls } from './public-media-fallback';

export const DHARMA_JOURNEY_PACK_CACHE = 'tutam-dharma-journey-packs-v1';
export const DHARMA_JOURNEY_AUDIO_CACHE = 'tutam-dharma-journey-audio-v1';
const CACHE_ORIGIN = 'https://tutam-cache.local';

export type JourneyPackDownloadPhase = 'idle' | 'downloading' | 'ready' | 'error';

export interface JourneyPackStatusEvent {
  status: JourneyPackDownloadPhase;
  packNumber: number;
  fromChapter: number;
  toChapter: number;
  bytesDownloaded: number;
  bytesTotal: number;
  percent: number;
  offlineError?: boolean;
}

export interface EnsureJourneyPackOptions {
  signal?: AbortSignal;
  fetcher?: typeof fetch;
  descriptorOverride?: JourneyPackDescriptor;
  onSceneReady?: (lessons: JourneyLesson[]) => void;
  onSceneAssetsReady?: () => void;
  onStatus?: (event: JourneyPackStatusEvent) => void;
}

interface ActivePackState {
  promise: Promise<{ lessons: JourneyLesson[] }>;
  listeners: Set<(event: JourneyPackStatusEvent) => void>;
  lastEvent: JourneyPackStatusEvent;
}

const activeDownloads = new Map<number, ActivePackState>();

const MAX_ONLINE_RAM_SCENES = 6;
const memoryPackHeaders = new Map<number, JourneyPackHeader>();
const inflightOnlineHeaders = new Map<number, Promise<JourneyPackHeader>>();
const memoryArtBlobs = new Map<string, Blob>();
const memoryAudioBlobs = new Map<string, Blob>();
const memorySceneOrder: Array<{ sceneId: string; artPaths: string[]; hasAudio: boolean }> = [];
const inflightOnlineScenes = new Map<string, Promise<void>>();

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('tutam:memory-pressure', () => {
    memoryArtBlobs.clear();
    memoryAudioBlobs.clear();
    memorySceneOrder.length = 0;
  });
}

export function resetJourneyPackRuntimeForTests(): void {
  activeDownloads.clear();
  memoryPackHeaders.clear();
  inflightOnlineHeaders.clear();
  memoryArtBlobs.clear();
  memoryAudioBlobs.clear();
  memorySceneOrder.length = 0;
  inflightOnlineScenes.clear();
}

export function journeyOnlineArtUrl(artPath: string): string {
  const normalized = artPath.startsWith('/') ? artPath : `/${artPath}`;
  return publicMediaUrls(`https://media.quangtu.vn${normalized}`)[0];
}

export function getOnlineJourneyAudioBlob(sceneId: string): Blob | undefined {
  return memoryAudioBlobs.get(sceneId);
}

export async function waitForOnlineJourneyAudioBlob(sceneId: string): Promise<Blob | undefined> {
  const cached = memoryAudioBlobs.get(sceneId);
  if (cached) return cached;
  const inflight = inflightOnlineScenes.get(sceneId);
  if (inflight) {
    try { await inflight; } catch {}
  }
  return memoryAudioBlobs.get(sceneId);
}

function packHeaderCacheKey(sha256: string): string {
  return `${CACHE_ORIGIN}/dharma-journey/pack-header/${sha256}`;
}

function packCompleteCacheKey(sha256: string): string {
  return `${CACHE_ORIGIN}/dharma-journey/pack-complete/${sha256}`;
}

function packArtCacheKey(artPath: string): string {
  return `${CACHE_ORIGIN}${artPath.startsWith('/') ? artPath : `/${artPath}`}`;
}

function entryCacheTarget(entry: JourneyPackHeaderEntry): { isAudio: boolean; key: string } {
  if (entry.kind === 'audio') {
    return { isAudio: true, key: journeySceneAudioUrl(entry.sceneId) };
  }
  return { isAudio: false, key: packArtCacheKey(entry.path ?? '') };
}

function directPackFetch(input: RequestInfo | URL, init?: RequestInit, customFetcher?: typeof fetch): Promise<Response> {
  if (customFetcher) return customFetcher(input, init);
  if (isNativeApp() && typeof window !== 'undefined') {
    const original = (window as Window & { CapacitorWebFetch?: typeof fetch }).CapacitorWebFetch;
    if (typeof original === 'function') return original.call(window, input, init);
  }
  return fetch(input, init);
}

async function fetchPackWithFallback(
  key: string,
  init: RequestInit,
  customFetcher?: typeof fetch,
): Promise<Response> {
  const cdnUrl = `https://media.quangtu.vn/${key}`;
  const proxyUrl = resolvePublicUpdateUrl(`/api/public-media/${key}`);
  try {
    const res = await directPackFetch(cdnUrl, init, customFetcher);
    const isHtml = res.headers.get('content-type')?.toLowerCase().includes('text/html') ?? false;
    if ((res.ok && !isHtml) || init.signal?.aborted || proxyUrl === cdnUrl) return res;
    await res.body?.cancel().catch(() => undefined);
  } catch (err) {
    if (init.signal?.aborted || proxyUrl === cdnUrl) throw err;
  }
  return directPackFetch(proxyUrl, init, customFetcher);
}

async function readCachedHeader(packCache: OfflineResponseCache, sha256: string): Promise<JourneyPackHeader | null> {
  const res = await packCache.match(packHeaderCacheKey(sha256));
  if (!res) return null;
  try {
    return (await res.json()) as JourneyPackHeader;
  } catch {
    return null;
  }
}

export async function isJourneyPackCached(
  packNumber: number,
  descriptorOverride?: JourneyPackDescriptor,
): Promise<boolean> {
  const descriptor = descriptorOverride ?? getJourneyPackDescriptor(packNumber);
  if (!descriptor) return false;
  try {
    const packCache = await openOfflineResponseCache(DHARMA_JOURNEY_PACK_CACHE);
    const done = await packCache.match(packCompleteCacheKey(descriptor.sha256));
    if (!done) return false;
    const header = await readCachedHeader(packCache, descriptor.sha256);
    return Boolean(header && header.lessons.length > 0);
  } catch {
    return false;
  }
}

export async function getCachedJourneyPackNumbers(
  descriptors: readonly JourneyPackDescriptor[] = journeyPacks,
): Promise<Set<number>> {
  const result = new Set<number>();
  try {
    const packCache = await openOfflineResponseCache(DHARMA_JOURNEY_PACK_CACHE);
    await Promise.all(descriptors.map(async (descriptor) => {
      const done = await packCache.match(packCompleteCacheKey(descriptor.sha256));
      if (done) result.add(descriptor.pack);
    }));
  } catch {
    // Ignore storage unavailability
  }
  return result;
}

export async function loadCachedJourneyPackLessons(
  packNumber: number,
  descriptorOverride?: JourneyPackDescriptor,
): Promise<JourneyLesson[] | null> {
  const descriptor = descriptorOverride ?? getJourneyPackDescriptor(packNumber);
  if (!descriptor) return null;
  try {
    const packCache = await openOfflineResponseCache(DHARMA_JOURNEY_PACK_CACHE);
    const header = await readCachedHeader(packCache, descriptor.sha256);
    return header?.lessons ?? null;
  } catch {
    return null;
  }
}

async function writeEntryToCache(
  entry: JourneyPackHeaderEntry,
  bytes: Uint8Array,
  packCache: OfflineResponseCache,
  audioCache: OfflineResponseCache,
): Promise<void> {
  const target = entryCacheTarget(entry);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const response = new Response(copy.buffer, {
    status: 200,
    headers: { 'content-type': entry.mime },
  });
  if (target.isAudio) {
    await audioCache.put(target.key, response);
  } else {
    await packCache.put(target.key, response);
  }
}

async function hasEntryInCache(
  entry: JourneyPackHeaderEntry,
  packCache: OfflineResponseCache,
  audioCache: OfflineResponseCache,
): Promise<boolean> {
  const target = entryCacheTarget(entry);
  const hit = target.isAudio ? await audioCache.match(target.key) : await packCache.match(target.key);
  return Boolean(hit);
}

class ChunkAccumulator {
  private chunks: Uint8Array[] = [];
  private total = 0;

  push(chunk: Uint8Array): void {
    if (!chunk.byteLength) return;
    this.chunks.push(chunk);
    this.total += chunk.byteLength;
  }

  get length(): number {
    return this.total;
  }

  peek(count: number): Uint8Array {
    const out = new Uint8Array(Math.min(count, this.total));
    let pos = 0;
    for (const c of this.chunks) {
      const need = out.byteLength - pos;
      if (need <= 0) break;
      const take = Math.min(need, c.byteLength);
      out.set(c.subarray(0, take), pos);
      pos += take;
    }
    return out;
  }

  consume(count: number): Uint8Array {
    const out = new Uint8Array(count);
    let pos = 0;
    while (pos < count && this.chunks.length) {
      const head = this.chunks[0];
      const need = count - pos;
      if (head.byteLength <= need) {
        out.set(head, pos);
        pos += head.byteLength;
        this.chunks.shift();
      } else {
        out.set(head.subarray(0, need), pos);
        this.chunks[0] = head.subarray(need);
        pos += need;
      }
    }
    this.total -= count;
    return out;
  }
}

function sceneEntriesFor(header: JourneyPackHeader, sceneId: string | null): JourneyPackHeaderEntry[] {
  if (!sceneId) return [];
  return header.entries.filter((e) => e.sceneId === sceneId);
}

async function fetchTargetedSceneEntries(
  descriptor: JourneyPackDescriptor,
  header: JourneyPackHeader,
  sceneId: string,
  packCache: OfflineResponseCache,
  audioCache: OfflineResponseCache,
  fetcher?: typeof fetch,
  signal?: AbortSignal,
): Promise<void> {
  const targets = sceneEntriesFor(header, sceneId);
  if (!targets.length) return;
  const missing: JourneyPackHeaderEntry[] = [];
  for (const entry of targets) {
    if (!await hasEntryInCache(entry, packCache, audioCache)) missing.push(entry);
  }
  if (!missing.length) return;
  const minOffset = Math.min(...missing.map((e) => e.offset));
  const maxEnd = Math.max(...missing.map((e) => e.offset + e.bytes));
  const rangeStart = descriptor.headerTotalBytes + minOffset;
  const rangeEnd = descriptor.headerTotalBytes + maxEnd - 1;
  const res = await fetchPackWithFallback(
    descriptor.key,
    { signal, credentials: 'omit', headers: { Range: `bytes=${rangeStart}-${rangeEnd}` } },
    fetcher,
  );
  if (!res.ok) return;
  const buf = new Uint8Array(await res.arrayBuffer());
  const baseOffset = res.status === 206 ? minOffset : -descriptor.headerTotalBytes;
  for (const entry of missing) {
    const localStart = entry.offset - baseOffset;
    if (localStart >= 0 && localStart + entry.bytes <= buf.byteLength) {
      await writeEntryToCache(entry, buf.subarray(localStart, localStart + entry.bytes), packCache, audioCache);
    }
  }
}

export async function ensureJourneyChapterPack(
  chapterOneBased: number,
  activeSceneId: string | null,
  options: EnsureJourneyPackOptions = {},
): Promise<{ lessons: JourneyLesson[] }> {
  if (chapterOneBased <= 1 && !options.descriptorOverride) {
    options.onSceneReady?.([bundledChapter1]);
    return { lessons: [bundledChapter1] };
  }

  const packNumber = options.descriptorOverride?.pack ?? getPackNumberForChapter(chapterOneBased);
  const descriptor = options.descriptorOverride ?? getJourneyPackDescriptor(packNumber);
  if (!descriptor) throw new Error(`Unknown Dharma Journey pack: ${packNumber}`);

  const packCache = await openOfflineResponseCache(DHARMA_JOURNEY_PACK_CACHE);
  const audioCache = await openOfflineResponseCache(DHARMA_JOURNEY_AUDIO_CACHE);

  const alreadyComplete = Boolean(await packCache.match(packCompleteCacheKey(descriptor.sha256)));
  const cachedHeader = await readCachedHeader(packCache, descriptor.sha256);
  if (alreadyComplete && cachedHeader) {
    options.onSceneReady?.(cachedHeader.lessons);
    options.onSceneAssetsReady?.();
    options.onStatus?.({
      status: 'ready',
      packNumber: descriptor.pack,
      fromChapter: descriptor.fromChapter,
      toChapter: descriptor.toChapter,
      bytesDownloaded: descriptor.bytes,
      bytesTotal: descriptor.bytes,
      percent: 100,
    });
    return { lessons: cachedHeader.lessons };
  }

  // Attach to in-flight download for the same pack if already running
  const existing = activeDownloads.get(descriptor.pack);
  if (existing) {
    if (options.onStatus) {
      existing.listeners.add(options.onStatus);
      options.onStatus(existing.lastEvent);
    }
    if (cachedHeader) options.onSceneReady?.(cachedHeader.lessons);
    try {
      const res = await existing.promise;
      options.onSceneReady?.(res.lessons);
      options.onSceneAssetsReady?.();
      return res;
    } finally {
      if (options.onStatus) existing.listeners.delete(options.onStatus);
    }
  }

  const listeners = new Set<(event: JourneyPackStatusEvent) => void>();
  if (options.onStatus) listeners.add(options.onStatus);

  const initialEvent: JourneyPackStatusEvent = {
    status: 'downloading',
    packNumber: descriptor.pack,
    fromChapter: descriptor.fromChapter,
    toChapter: descriptor.toChapter,
    bytesDownloaded: 0,
    bytesTotal: descriptor.bytes,
    percent: 0,
  };

  const state: ActivePackState = {
    promise: Promise.resolve({ lessons: [] }),
    listeners,
    lastEvent: initialEvent,
  };

  const emit = (patch: Partial<JourneyPackStatusEvent>) => {
    state.lastEvent = { ...state.lastEvent, ...patch };
    for (const listener of state.listeners) listener(state.lastEvent);
  };

  const run = async (): Promise<{ lessons: JourneyLesson[] }> => {
    let header: JourneyPackHeader | null = cachedHeader;
    let firstMissingIdx = 0;
    let resumeByteOffset = 0;

    if (header) {
      while (firstMissingIdx < header.entries.length) {
        const entry = header.entries[firstMissingIdx];
        if (!await hasEntryInCache(entry, packCache, audioCache)) break;
        firstMissingIdx += 1;
      }
      if (firstMissingIdx >= header.entries.length) {
        await packCache.put(packCompleteCacheKey(descriptor.sha256), new Response('1', { headers: { 'content-type': 'text/plain' } }));
        options.onSceneReady?.(header.lessons);
        emit({ status: 'ready', bytesDownloaded: descriptor.bytes, percent: 100 });
        return { lessons: header.lessons };
      }
      resumeByteOffset = descriptor.headerTotalBytes + header.entries[firstMissingIdx].offset;
    }

    emit({
      status: 'downloading',
      bytesDownloaded: resumeByteOffset,
      bytesTotal: descriptor.bytes,
      percent: Math.min(99, Math.round((resumeByteOffset / descriptor.bytes) * 100)),
    });

    const reqHeaders: Record<string, string> = {};
    if (resumeByteOffset > 0) reqHeaders.Range = `bytes=${resumeByteOffset}-`;

    const response = await fetchPackWithFallback(
      descriptor.key,
      { signal: options.signal, credentials: 'omit', headers: reqHeaders },
      options.fetcher,
    );
    if (!response.ok || (response.status !== 200 && response.status !== 206)) {
      throw new Error(`pack_fetch_failed:${response.status}`);
    }

    const usingResume = resumeByteOffset > 0 && response.status === 206;
    let entryIndex = usingResume ? firstMissingIdx : 0;
    let headerParsed = usingResume && Boolean(header);
    let bytesWrittenTotal = usingResume ? resumeByteOffset : 0;
    let headerLenNeeded = 0;
    let headerReadyEmitted = false;
    let assetsReadyEmitted = false;

    if (headerParsed && header) {
      headerReadyEmitted = true;
      options.onSceneReady?.(header.lessons);
    }

    const maybeEmitSceneAssetsReady = async () => {
      if (assetsReadyEmitted || !header) return;
      if (!activeSceneId) {
        assetsReadyEmitted = true;
        options.onSceneAssetsReady?.();
        return;
      }
      const needed = sceneEntriesFor(header, activeSceneId);
      for (const entry of needed) {
        if (!await hasEntryInCache(entry, packCache, audioCache)) return;
      }
      assetsReadyEmitted = true;
      options.onSceneAssetsReady?.();
    };

    const acc = new ChunkAccumulator();
    let targetedJumpStarted = false;

    const drainBuffer = async () => {
      if (!headerParsed) {
        if (headerLenNeeded === 0) {
          if (acc.length < 12) return;
          const prefix = acc.peek(12);
          const magic = new TextDecoder().decode(prefix.subarray(0, 8));
          if (magic !== DHARMA_JOURNEY_PACK_MAGIC) throw new Error('pack_invalid_magic');
          headerLenNeeded = new DataView(prefix.buffer, prefix.byteOffset + 8, 4).getUint32(0, false);
        }
        if (acc.length < 12 + headerLenNeeded) return;
        const rawHeaderFrame = acc.consume(12 + headerLenNeeded);
        const parsed = parseJourneyPackHeader(rawHeaderFrame);
        if (!parsed) throw new Error('pack_invalid_header');
        header = parsed;
        headerParsed = true;
        bytesWrittenTotal = Math.max(bytesWrittenTotal, 12 + headerLenNeeded);
        await packCache.put(
          packHeaderCacheKey(descriptor.sha256),
          new Response(JSON.stringify(header), { headers: { 'content-type': 'application/json; charset=utf-8' } }),
        );
        if (!headerReadyEmitted) {
          headerReadyEmitted = true;
          options.onSceneReady?.(header.lessons);
        }
        // If user jumped to a scene far into the pack, grab its small byte slice in parallel
        if (activeSceneId && !targetedJumpStarted) {
          const targets = sceneEntriesFor(header, activeSceneId);
          const firstTargetOffset = targets[0]?.offset ?? 0;
          if (firstTargetOffset > 2 * 1024 * 1024) {
            targetedJumpStarted = true;
            void fetchTargetedSceneEntries(descriptor, header, activeSceneId, packCache, audioCache, options.fetcher, options.signal)
              .then(() => maybeEmitSceneAssetsReady())
              .catch(() => {});
          }
        }
      }

      while (header && entryIndex < header.entries.length) {
        const entry = header.entries[entryIndex];
        if (acc.length < entry.bytes) break;
        const slice = acc.consume(entry.bytes);
        await writeEntryToCache(entry, slice, packCache, audioCache);
        entryIndex += 1;
        bytesWrittenTotal = Math.min(descriptor.bytes, descriptor.headerTotalBytes + entry.offset + entry.bytes);
        await maybeEmitSceneAssetsReady();
      }
    };

    const reader = response.body?.getReader();
    let streamBytesReceived = usingResume ? resumeByteOffset : 0;
    if (reader) {
      try {
        while (true) {
          if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
          const { done, value } = await reader.read();
          if (done) break;
          acc.push(value);
          streamBytesReceived = Math.min(descriptor.bytes, streamBytesReceived + value.byteLength);
          await drainBuffer();
          emit({
            status: 'downloading',
            bytesDownloaded: Math.max(bytesWrittenTotal, streamBytesReceived),
            bytesTotal: descriptor.bytes,
            percent: Math.min(99, Math.round((Math.max(bytesWrittenTotal, streamBytesReceived) / descriptor.bytes) * 100)),
          });
        }
      } finally {
        reader.releaseLock();
      }
    } else {
      const full = new Uint8Array(await response.arrayBuffer());
      acc.push(full);
      await drainBuffer();
    }

    if (!header || entryIndex < header.entries.length) {
      throw new Error('pack_truncated');
    }

    await packCache.put(packCompleteCacheKey(descriptor.sha256), new Response('1', { headers: { 'content-type': 'text/plain' } }));
    if (!headerReadyEmitted) {
      headerReadyEmitted = true;
      options.onSceneReady?.(header.lessons);
    }
    if (!assetsReadyEmitted) {
      assetsReadyEmitted = true;
      options.onSceneAssetsReady?.();
    }
    emit({
      status: 'ready',
      bytesDownloaded: descriptor.bytes,
      bytesTotal: descriptor.bytes,
      percent: 100,
    });
    return { lessons: header.lessons };
  };

  state.promise = run().catch((err) => {
    const offlineError = typeof navigator !== 'undefined' && navigator.onLine === false;
    emit({ status: 'error', offlineError });
    throw err;
  }).finally(() => {
    if (activeDownloads.get(descriptor.pack) === state) {
      activeDownloads.delete(descriptor.pack);
    }
  });

  activeDownloads.set(descriptor.pack, state);
  return state.promise;
}

export async function ensureJourneyChapterOnline(
  chapterOneBased: number,
  activeSceneId: string | null,
  options: EnsureJourneyPackOptions = {},
): Promise<{ lessons: JourneyLesson[] }> {
  if (chapterOneBased <= 1 && !options.descriptorOverride) {
    options.onSceneReady?.([bundledChapter1]);
    options.onSceneAssetsReady?.();
    return { lessons: [bundledChapter1] };
  }

  const packNumber = options.descriptorOverride?.pack ?? getPackNumberForChapter(chapterOneBased);
  const descriptor = options.descriptorOverride ?? getJourneyPackDescriptor(packNumber);
  if (!descriptor) throw new Error(`Unknown Dharma Journey pack: ${packNumber}`);

  let header = memoryPackHeaders.get(packNumber);
  if (!header) {
    let headerTask = inflightOnlineHeaders.get(packNumber);
    if (!headerTask) {
      headerTask = (async () => {
        const res = await fetchPackWithFallback(
          descriptor.key,
          { signal: options.signal, credentials: 'omit', headers: { Range: `bytes=0-${descriptor.headerTotalBytes - 1}` } },
          options.fetcher,
        );
        if (!res.ok || (res.status !== 200 && res.status !== 206)) {
          throw new Error(`pack_header_fetch_failed:${res.status}`);
        }
        const buf = new Uint8Array(await res.arrayBuffer());
        const parsed = parseJourneyPackHeader(buf.subarray(0, descriptor.headerTotalBytes));
        if (!parsed) throw new Error('pack_invalid_header');
        memoryPackHeaders.set(packNumber, parsed);
        return parsed;
      })().finally(() => {
        inflightOnlineHeaders.delete(packNumber);
      });
      inflightOnlineHeaders.set(packNumber, headerTask);
    }
    header = await headerTask;
  }

  options.onSceneReady?.(header.lessons);

  if (activeSceneId) {
    const targets = sceneEntriesFor(header, activeSceneId);
    const missing = targets.filter((e) => (e.kind === 'audio' ? !memoryAudioBlobs.has(e.sceneId) : !memoryArtBlobs.has(e.path ?? '')));
    if (missing.length > 0) {
      let sceneTask = inflightOnlineScenes.get(activeSceneId);
      if (!sceneTask) {
        sceneTask = (async () => {
          const minOffset = Math.min(...missing.map((e) => e.offset));
          const maxEnd = Math.max(...missing.map((e) => e.offset + e.bytes));
          const rangeStart = descriptor.headerTotalBytes + minOffset;
          const rangeEnd = descriptor.headerTotalBytes + maxEnd - 1;
          const res = await fetchPackWithFallback(
            descriptor.key,
            { signal: options.signal, credentials: 'omit', headers: { Range: `bytes=${rangeStart}-${rangeEnd}` } },
            options.fetcher,
          );
          if (!res.ok || (res.status !== 200 && res.status !== 206)) {
            throw new Error(`pack_scene_fetch_failed:${res.status}`);
          }
          const buf = new Uint8Array(await res.arrayBuffer());
          const baseOffset = res.status === 206 ? minOffset : -descriptor.headerTotalBytes;
          const addedArtPaths: string[] = [];
          let addedAudio = false;
          for (const entry of missing) {
            const localStart = entry.offset - baseOffset;
            if (localStart < 0 || localStart + entry.bytes > buf.byteLength) continue;
            const copy = new Uint8Array(entry.bytes);
            copy.set(buf.subarray(localStart, localStart + entry.bytes));
            const blob = new Blob([copy.buffer], { type: entry.mime });
            if (entry.kind === 'audio') {
              memoryAudioBlobs.set(entry.sceneId, blob);
              addedAudio = true;
            } else if (entry.path) {
              memoryArtBlobs.set(entry.path, blob);
              addedArtPaths.push(entry.path);
            }
          }
          const existingIdx = memorySceneOrder.findIndex((s) => s.sceneId === activeSceneId);
          if (existingIdx >= 0) memorySceneOrder.splice(existingIdx, 1);
          memorySceneOrder.push({ sceneId: activeSceneId, artPaths: addedArtPaths, hasAudio: addedAudio });
          while (memorySceneOrder.length > MAX_ONLINE_RAM_SCENES) {
            const oldest = memorySceneOrder.shift();
            if (!oldest) break;
            if (oldest.hasAudio) memoryAudioBlobs.delete(oldest.sceneId);
            for (const artPath of oldest.artPaths) memoryArtBlobs.delete(artPath);
          }
        })().finally(() => {
          inflightOnlineScenes.delete(activeSceneId);
        });
        inflightOnlineScenes.set(activeSceneId, sceneTask);
      }
      await sceneTask;
    }
    options.onSceneAssetsReady?.();
  } else {
    options.onSceneAssetsReady?.();
  }

  return { lessons: header.lessons };
}

export async function resolveJourneySceneArtUrls(
  scene: JourneyScene,
  options?: { onlineOnly?: boolean },
): Promise<{ urls: Map<string, string>; revoke: () => void }> {
  const artPaths = [
    scene.image,
    ...scene.blocks.filter((b) => b.kind === 'picture' && b.image).map((b) => b.image!),
  ];
  const urls = new Map<string, string>();
  const createdBlobs: string[] = [];

  if (options?.onlineOnly) {
    for (const artPath of artPaths) {
      if (urls.has(artPath)) continue;
      if (BUNDLED_JOURNEY_ART_SET.has(artPath)) {
        urls.set(artPath, journeyOnlineArtUrl(artPath));
        continue;
      }
      const ramBlob = memoryArtBlobs.get(artPath);
      if (ramBlob) {
        const blobUrl = URL.createObjectURL(ramBlob);
        createdBlobs.push(blobUrl);
        urls.set(artPath, blobUrl);
      }
    }
    return {
      urls,
      revoke: () => {
        for (const blobUrl of createdBlobs) {
          try { URL.revokeObjectURL(blobUrl); } catch {}
        }
      },
    };
  }

  let packCache: OfflineResponseCache | null = null;
  for (const artPath of artPaths) {
    if (urls.has(artPath)) continue;
    if (BUNDLED_JOURNEY_ART_SET.has(artPath)) {
      urls.set(artPath, artPath);
      continue;
    }
    try {
      packCache ??= await openOfflineResponseCache(DHARMA_JOURNEY_PACK_CACHE);
      const match = await packCache.match(packArtCacheKey(artPath));
      if (match) {
        const blob = await match.blob();
        const blobUrl = URL.createObjectURL(blob);
        createdBlobs.push(blobUrl);
        urls.set(artPath, blobUrl);
      }
    } catch {
      // Fallback to static path if cache unavailable
    }
  }

  return {
    urls,
    revoke: () => {
      for (const blobUrl of createdBlobs) {
        try { URL.revokeObjectURL(blobUrl); } catch {}
      }
    },
  };
}

export async function cleanCompletedJourneyPacks(options: {
  keepPackNumbers: ReadonlySet<number>;
  descriptorsOverride?: readonly JourneyPackDescriptor[];
}): Promise<{ removedPacks: number; freedBytes: number }> {
  const descriptors = options.descriptorsOverride ?? journeyPacks;
  const packCache = await openOfflineResponseCache(DHARMA_JOURNEY_PACK_CACHE);
  const audioCache = await openOfflineResponseCache(DHARMA_JOURNEY_AUDIO_CACHE);

  let removedPacks = 0;
  let freedBytes = 0;

  for (const descriptor of descriptors) {
    if (options.keepPackNumbers.has(descriptor.pack)) continue;
    const header = await readCachedHeader(packCache, descriptor.sha256);
    const completed = await packCache.match(packCompleteCacheKey(descriptor.sha256));
    if (!header && !completed) continue;

    if (header) {
      for (const entry of header.entries) {
        const target = entryCacheTarget(entry);
        if (target.isAudio) {
          await audioCache.delete(target.key);
        } else {
          await packCache.delete(target.key);
        }
      }
    }
    await packCache.delete(packHeaderCacheKey(descriptor.sha256));
    await packCache.delete(packCompleteCacheKey(descriptor.sha256));
    removedPacks += 1;
    freedBytes += descriptor.bytes;
  }

  return { removedPacks, freedBytes };
}
