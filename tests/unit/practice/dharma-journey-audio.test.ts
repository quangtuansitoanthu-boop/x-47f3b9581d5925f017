import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import { journeyCourse } from '../../../src/lib/domain/dharma-journey/content';
import {
  buildJourneySceneSpeechScript,
  buildJourneySceneSpeechSegments,
  estimateJourneyChapterAudioBytes,
  evaluateJourneyAudioIntegrity,
  formatAudioClock,
  journeySceneAudioKey,
  journeySceneAudioUrl,
} from '../../../src/lib/domain/dharma-journey/audio-script';
import {
  DHARMA_JOURNEY_AUDIO_CACHE,
  DHARMA_JOURNEY_BGM_PATH,
  DHARMA_JOURNEY_BGM_VOLUME,
  createJourneySceneAudioController,
  deleteJourneyChapterAudio,
  downloadJourneyChapterAudio,
  isJourneyChapterCached,
  prefetchJourneySceneAudio,
  readJourneyAudioPrefs,
  resolveJourneyScenePlayableSource,
  writeJourneyAudioAutoPlay,
  writeJourneyAudioBgm,
  writeJourneyAudioSpeed,
} from '../../../src/lib/browser/dharma-journey-audio';
import { dharmaJourneyUi } from '../../../src/lib/i18n/dharma-journey';
import JourneyAudioBar from '../../../src/lib/components/practice/dharma-journey/JourneyAudioBar.svelte';
import { readPublicMedia } from '../../../src/lib/server/http/public-media';
import { guardAuthenticatedRequest } from '../../../src/lib/server/http/request-guard';
import type { CloudflareEnvLike, R2BucketLike } from '../../../src/lib/server/cloudflare-context';
import type { InternalSession } from '../../../src/lib/server/auth/types';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); },
  };
}

function installMockCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const cachesMock = {
    open: vi.fn(async (name: string) => {
      let store = stores.get(name);
      if (!store) {
        store = new Map();
        stores.set(name, store);
      }
      return {
        match: async (key: string) => store!.get(key)?.clone(),
        put: async (key: string, res: Response) => { store!.set(key, res.clone()); },
        delete: async (key: string) => store!.delete(key),
      };
    }),
  };
  vi.stubGlobal('caches', cachesMock);
  return { stores, cachesMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Dharma Journey audio speech script domain', () => {
  it('includes title, story prose, and dictionary terms while excluding pictures and evidence', () => {
    const scene = journeyCourse[0].scenes[0];
    const segments = buildJourneySceneSpeechSegments(scene);
    const script = buildJourneySceneSpeechScript(scene);

    expect(segments.length).toBeGreaterThanOrEqual(3);
    expect(script).toContain('Quê hương Ca tỳ la vệ');
    expect(script).toContain('Tỳ kheo');
    expect(script).toContain('Phật Quang Đại Từ Điển');
    expect(script).not.toContain('·');
    // Bỏ qua caption ảnh và Đối chiếu kinh văn
    expect(script).not.toContain('Sutta Nipāta');
    expect(script).not.toContain('Trên sườn núi, Ngài kể với nhà vua');
  });

  it('produces valid non-empty scripts and R2 URLs for all 667 scenes', () => {
    const scenes = journeyCourse.flatMap((day) => day.scenes);
    expect(scenes.length).toBe(667);
    for (const scene of scenes) {
      const script = buildJourneySceneSpeechScript(scene);
      expect(script.length).toBeGreaterThan(40);
      expect(journeySceneAudioKey(scene.id)).toBe(`audio/dharma-journey/${scene.id}.m4a`);
      expect(journeySceneAudioUrl(scene.id)).toMatch(
        /^https:\/\/media\.quangtu\.vn\/audio\/dharma-journey\/[a-z0-9-]+\.m4a$/u,
      );
    }
  });

  it('estimates positive chapter bytes and formats audio clock safely', () => {
    expect(estimateJourneyChapterAudioBytes(journeyCourse[0].scenes)).toBeGreaterThan(1_000_000);
    expect(formatAudioClock(78)).toBe('01:18');
    expect(formatAudioClock(252)).toBe('04:12');
    expect(formatAudioClock(Number.NaN)).toBe('00:00');
  });
});

describe('Dharma Journey browser audio prefs, cache, and prefetch', () => {
  it('defaults to autoPlay=true, speed=1, bgmEnabled=true and persists updates safely', () => {
    const storage = makeMemoryStorage();
    expect(readJourneyAudioPrefs(storage)).toEqual({ autoPlay: true, speed: 1, bgmEnabled: true });
    writeJourneyAudioAutoPlay(storage, false);
    writeJourneyAudioSpeed(storage, 1.15);
    writeJourneyAudioBgm(storage, false);
    expect(readJourneyAudioPrefs(storage)).toEqual({ autoPlay: false, speed: 1.15, bgmEnabled: false });
  });

  it('overlays Nhac Thien 1 at 20% volume when narration plays and stops it on toggle/pause/dispose', () => {
    class MockAudio extends EventTarget {
      src: string;
      preload = 'none';
      loop = false;
      volume = 1;
      playbackRate = 1;
      currentTime = 0;
      duration = 120;
      paused = true;
      ended = false;
      playCount = 0;
      pauseCount = 0;
      constructor(src = '') {
        super();
        this.src = src;
        createdAudios.push(this);
      }
      play = vi.fn(async () => {
        this.paused = false;
        this.playCount += 1;
        this.dispatchEvent(new Event('play'));
      });
      pause = vi.fn(() => {
        this.paused = true;
        this.pauseCount += 1;
        this.dispatchEvent(new Event('pause'));
      });
      removeAttribute = vi.fn(() => { this.src = ''; });
      load = vi.fn();
    }
    const createdAudios: MockAudio[] = [];
    vi.stubGlobal('Audio', MockAudio);
    vi.stubGlobal('document', {
      baseURI: 'https://localhost/',
      visibilityState: 'visible',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });

    const controller = createJourneySceneAudioController({
      sceneId: 'xu-thich-ca',
      nextSceneId: null,
      initialSpeed: 1,
      autoPlay: false,
      initialBgmEnabled: true,
      onChange: () => {},
    });

    const voiceAudio = createdAudios[0];
    voiceAudio.dispatchEvent(new Event('play'));

    const bgmAudio = createdAudios.find((a) => a.src === DHARMA_JOURNEY_BGM_PATH);
    expect(bgmAudio).toBeDefined();
    expect(bgmAudio?.loop).toBe(true);
    expect(bgmAudio?.volume).toBeCloseTo(DHARMA_JOURNEY_BGM_VOLUME, 2);
    expect(DHARMA_JOURNEY_BGM_VOLUME).toBe(0.2);
    expect(bgmAudio?.paused).toBe(false);

    // Tắt nhạc nền khi giọng đọc vẫn đang phát
    controller.setBgmEnabled(false);
    expect(bgmAudio?.paused).toBe(true);

    // Bật lại nhạc nền khi giọng vẫn đang phát
    controller.setBgmEnabled(true);
    expect(bgmAudio?.paused).toBe(false);

    // Nhạc nền phải tự lặp lại nếu kết thúc vòng giữa chừng khi giọng đọc vẫn đang chạy
    bgmAudio!.paused = true;
    bgmAudio!.dispatchEvent(new Event('ended'));
    expect(bgmAudio?.paused).toBe(false);

    // Khi giọng đọc kết thúc (ended), nhạc nền tự động dừng theo
    voiceAudio.ended = true;
    voiceAudio.dispatchEvent(new Event('ended'));
    expect(bgmAudio?.paused).toBe(true);
    voiceAudio.ended = false;

    // Khi giọng đọc tạm dừng hoặc dispose, nhạc nền phải dừng theo
    voiceAudio.dispatchEvent(new Event('play'));
    expect(bgmAudio?.paused).toBe(false);
    voiceAudio.dispatchEvent(new Event('pause'));
    expect(bgmAudio?.paused).toBe(true);

    // Khóa/tắt màn hình (visibilityState = 'hidden') không được tự động tạm dừng giọng đọc
    voiceAudio.paused = false;
    voiceAudio.dispatchEvent(new Event('play'));
    expect(voiceAudio.paused).toBe(false);
    (document as unknown as { visibilityState: string }).visibilityState = 'hidden';
    const visCalls = (document.addEventListener as ReturnType<typeof vi.fn>).mock.calls.filter(
      ([type]) => type === 'visibilitychange',
    );
    for (const [, handler] of visCalls) {
      if (typeof handler === 'function') handler(new Event('visibilitychange'));
    }
    expect(voiceAudio.pauseCount).toBe(0);

    voiceAudio.dispatchEvent(new Event('play'));
    expect(bgmAudio?.paused).toBe(false);
    controller.dispose();
    expect(bgmAudio?.paused).toBe(true);
  });

  it('uses native DharmaAudio and native ambient BGM when native audio is available so playback survives lock screen', async () => {
    vi.resetModules();
    const { stores } = installMockCaches();
    const cache = await caches.open(DHARMA_JOURNEY_AUDIO_CACHE);
    await cache.put(
      journeySceneAudioUrl('d02-test'),
      new Response(new Uint8Array([1, 2, 3, 4]), { headers: { 'content-type': 'audio/mp4' } }),
    );

    const stateListeners = new Set<(state: Record<string, unknown>) => void>();
    const pluginMock = {
      selectPrincipal: vi.fn(async () => {}),
      setQueue: vi.fn(async (opts: { queueId: string }) => ({
        queueId: opts.queueId,
        trackIndex: 0,
        position: 0,
        duration: 95,
        playing: false,
        playWhenReady: false,
        buffering: false,
        ended: false,
        speed: 1,
        volume: 1,
        error: '',
        sleepRemainingMs: 0,
        sleepAtEnd: false,
      })),
      play: vi.fn(async () => ({
        queueId: lastQueueId,
        trackIndex: 0,
        position: 0,
        duration: 95,
        playing: true,
        playWhenReady: true,
        buffering: false,
        ended: false,
        speed: 1,
        volume: 1,
        error: '',
        sleepRemainingMs: 0,
        sleepAtEnd: false,
      })),
      pause: vi.fn(async () => ({
        queueId: lastQueueId,
        trackIndex: 0,
        position: 10,
        duration: 95,
        playing: false,
        playWhenReady: false,
        buffering: false,
        ended: false,
        speed: 1,
        volume: 1,
        error: '',
        sleepRemainingMs: 0,
        sleepAtEnd: false,
      })),
      stop: vi.fn(async () => ({
        queueId: '',
        trackIndex: 0,
        position: 0,
        duration: 0,
        playing: false,
        playWhenReady: false,
        buffering: false,
        ended: false,
        speed: 1,
        volume: 1,
        error: '',
        sleepRemainingMs: 0,
        sleepAtEnd: false,
      })),
      seek: vi.fn(async () => ({})),
      options: vi.fn(async () => ({})),
      sleep: vi.fn(async () => ({})),
      getState: vi.fn(async () => ({})),
      peek: vi.fn(async () => ({})),
      cacheStatus: vi.fn(async () => ({ bytes: 0 })),
      cacheChunk: vi.fn(async () => {}),
      evictCache: vi.fn(async () => {}),
      backgroundStatus: vi.fn(async () => ({ restricted: false, batteryOptimized: false })),
      openBackgroundSettings: vi.fn(async () => {}),
      practiceSound: vi.fn(async () => {}),
      addListener: vi.fn(async (_event: string, listener: (state: Record<string, unknown>) => void) => {
        stateListeners.add(listener);
        return { remove: vi.fn(async () => { stateListeners.delete(listener); }) };
      }),
    };
    let lastQueueId = '';
    pluginMock.setQueue.mockImplementation(async (opts: { queueId: string }) => {
      lastQueueId = opts.queueId;
      return {
        queueId: opts.queueId,
        trackIndex: 0,
        position: 0,
        duration: 95,
        playing: false,
        playWhenReady: false,
        buffering: false,
        ended: false,
        speed: 1,
        volume: 1,
        error: '',
        sleepRemainingMs: 0,
        sleepAtEnd: false,
      };
    });

    vi.stubGlobal('document', {
      baseURI: 'https://localhost/',
      visibilityState: 'visible',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.doMock('@capacitor/core', () => ({
      Capacitor: {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
        isPluginAvailable: (name: string) => name === 'DharmaAudio',
        registerPlugin: () => pluginMock,
      },
    }));
    vi.doMock('../../../src/lib/browser/native-platform', () => ({
      isNativeApp: () => true,
      nativePlatform: () => 'android',
    }));
    vi.doMock('../../../src/lib/browser/native-audio-principal', () => ({
      nativeAudioPlugin: pluginMock,
      nativeAudioPrincipalRevision: () => 1,
      waitForNativeAudioPrincipal: async () => {},
    }));

    const { createJourneySceneAudioController: createNativeController } = await import(
      '../../../src/lib/browser/dharma-journey-audio'
    );
    const snapshots: Array<{ status: string; fromCache: boolean }> = [];
    const ctrl = createNativeController({
      sceneId: 'd02-test',
      title: 'Cảnh thử nghiệm',
      nextSceneId: null,
      initialSpeed: 1,
      autoPlay: true,
      initialBgmEnabled: true,
      onlineOnly: false,
      onChange: (snap) => snapshots.push({ status: snap.status, fromCache: snap.fromCache }),
    });

    await vi.waitFor(() => {
      expect(pluginMock.cacheChunk).toHaveBeenCalled();
      expect(pluginMock.setQueue).toHaveBeenCalled();
      expect(pluginMock.play).toHaveBeenCalled();
    });

    const queueArgs = pluginMock.setQueue.mock.calls[0][0] as {
      albumId: string;
      tracks: Array<{ title: string; url: string }>;
    };
    expect(queueArgs.albumId).toBe('practice:dharma-journey');
    expect(queueArgs.tracks[0].title).toBe('Cảnh thử nghiệm');
    expect(queueArgs.tracks[0].url).not.toMatch(/^blob:/);
    expect(pluginMock.practiceSound).toHaveBeenCalledWith({
      channel: 'ambient',
      source: DHARMA_JOURNEY_BGM_PATH,
      volume: DHARMA_JOURNEY_BGM_VOLUME,
    });
    expect(snapshots.at(-1)).toEqual({ status: 'playing', fromCache: true });

    // Owner guard: disposing ctrl1 after ctrl2 takes over must not stop ctrl2's queue or ambient
    const ctrl2 = createNativeController({
      sceneId: 'xu-thich-ca',
      title: 'Xứ Thích Ca',
      nextSceneId: null,
      initialSpeed: 1,
      autoPlay: true,
      initialBgmEnabled: true,
      onlineOnly: false,
      onChange: () => {},
    });
    await vi.waitFor(() => {
      expect(pluginMock.setQueue).toHaveBeenCalledTimes(2);
    });
    pluginMock.stop.mockClear();
    pluginMock.practiceSound.mockClear();
    ctrl.dispose();
    await Promise.resolve();
    expect(pluginMock.stop).not.toHaveBeenCalled();
    expect(pluginMock.practiceSound).not.toHaveBeenCalledWith({ channel: 'ambient', stop: true });

    ctrl2.dispose();
    await vi.waitFor(() => {
      expect(pluginMock.stop).toHaveBeenCalledTimes(1);
    });
    expect(stores.get(DHARMA_JOURNEY_AUDIO_CACHE)?.size).toBe(1);
  });

  it('downloads chapter scenes into Cache Storage, rejects HTML fallback, serves offline with 0 fetch, and deletes cleanly', async () => {
    const { stores } = installMockCaches();
    const revokeSpy = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:dharma-test-1'),
      revokeObjectURL: revokeSpy,
    }));

    const audioBytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);
    const fetcher = vi.fn(async () => new Response(audioBytes, {
      status: 200,
      headers: { 'content-type': 'audio/mp4' },
    }));
    vi.stubGlobal('fetch', fetcher);

    const progressEvents: number[] = [];
    const controller = new AbortController();
    await downloadJourneyChapterAudio(['xu-thich-ca', 'lam-ty-ni'], controller.signal, (info) => {
      progressEvents.push(info.percent);
    });

    expect(progressEvents.at(-1)).toBe(100);
    expect(stores.get(DHARMA_JOURNEY_AUDIO_CACHE)?.size).toBe(2);
    expect(await isJourneyChapterCached(['xu-thich-ca', 'lam-ty-ni'])).toBe(true);

    fetcher.mockClear();
    const playable = await resolveJourneyScenePlayableSource('xu-thich-ca');
    expect(playable.fromCache).toBe(true);
    expect(playable.urls).toEqual(['blob:dharma-test-1']);
    expect(fetcher).not.toHaveBeenCalled();
    playable.revoke();
    expect(revokeSpy).toHaveBeenCalledWith('blob:dharma-test-1');

    await deleteJourneyChapterAudio(['xu-thich-ca', 'lam-ty-ni']);
    expect(await isJourneyChapterCached(['xu-thich-ca', 'lam-ty-ni'])).toBe(false);

    // Từ chối HTML fallback khi tải offline
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>SPA</html>', {
      status: 200,
      headers: { 'content-type': 'text/html' },
    })));
    await expect(downloadJourneyChapterAudio(['xu-thich-ca'], new AbortController().signal)).rejects.toThrow();
  });

  it('prefetches next scene into RAM without polluting persistent Cache Storage', async () => {
    const { stores } = installMockCaches();
    const audioBytes = new Uint8Array([1, 2, 3, 4]);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(audioBytes, {
      status: 200,
      headers: { 'content-type': 'audio/mp4' },
    })));

    await prefetchJourneySceneAudio('d01-me-va-vien-ngoc');
    expect(stores.get(DHARMA_JOURNEY_AUDIO_CACHE)?.size ?? 0).toBe(0);
  });
});

describe('Dharma Journey R2 public media allowlist & request-guard media bucket', () => {
  it('streams valid audio/dharma-journey/*.m4a keys and rejects invalid paths without reading R2', async () => {
    const get = vi.fn().mockResolvedValue({
      size: 16,
      range: { offset: 0, length: 4 },
      body: new Response('m4aa').body,
    });
    const bucket = { get } as unknown as R2BucketLike;
    const req = new Request('https://example.test', { headers: { Range: 'bytes=0-3' } });

    expect((await readPublicMedia(req, 'audio/dharma-journey/UPPER.m4a', bucket)).status).toBe(404);
    expect((await readPublicMedia(req, 'audio/dharma-journey/../secret.m4a', bucket)).status).toBe(404);
    expect((await readPublicMedia(req, 'audio/dharma-journey/xu-thich-ca.mp3', bucket)).status).toBe(404);
    expect(get).not.toHaveBeenCalled();

    const okRes = await readPublicMedia(req, 'audio/dharma-journey/xu-thich-ca.m4a', bucket);
    expect(okRes.status).toBe(206);
    expect(okRes.headers.get('Content-Type')).toBe('audio/mp4');
    expect(get).toHaveBeenCalledTimes(1);

    expect((await readPublicMedia(req, 'dharma-journey/art/UPPER.jpg', bucket)).status).toBe(404);
    expect((await readPublicMedia(req, 'dharma-journey/art/../secret.jpg', bucket)).status).toBe(404);
    expect((await readPublicMedia(req, 'dharma-journey/art/xu-thich-ca.png', bucket)).status).toBe(404);
    const artRes = await readPublicMedia(new Request('https://example.test'), 'dharma-journey/art/xu-thich-ca.jpg', bucket);
    expect(artRes.status).toBe(200);
    expect(artRes.headers.get('Content-Type')).toBe('image/jpeg');
  });

  it('classifies /api/public-media/audio/dharma-journey/*.m4a under media client rate-limit scope', async () => {
    const keys: string[] = [];
    const env = {
      DB: { prepare: vi.fn(), batch: vi.fn() },
      RATE_LIMIT_SALT: 'salt-1',
      REQUEST_GUARD_ENABLED: 'true',
      CLIENT_RATE_LIMITER: {
        limit: vi.fn(async ({ key }: { key: string }) => {
          keys.push(key);
          return { success: true };
        }),
      },
      CLIENT_WRITE_RATE_LIMITER: { limit: vi.fn(async () => ({ success: true })) },
    } as unknown as CloudflareEnvLike;
    const session = { appUserId: 'u-1', role: 'user' } as InternalSession;

    await guardAuthenticatedRequest(
      new Request('https://quangtu.vn/api/public-media/audio/dharma-journey/xu-thich-ca.m4a'),
      env,
      'r1',
      session,
    );
    await guardAuthenticatedRequest(
      new Request('https://quangtu.vn/api/articles'),
      env,
      'r2',
      session,
    );
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);
  });
});

describe('Dharma Journey AudioBar SSR, CSS tokens, and iOS WebView symmetry', () => {
  it('renders JourneyAudioBar collapsed by default in SSR and stays <= 200 lines with 0 hex colors', () => {
    const scene = journeyCourse[0].scenes[0];
    const { body } = render(JourneyAudioBar, {
      props: {
        scene,
        chapterNumber: 1,
        chapterScenes: journeyCourse[0].scenes,
        nextSceneId: journeyCourse[0].scenes[1]?.id ?? null,
        copy: dharmaJourneyUi.vi,
      },
    });
    expect(body).toContain('class="journey-audio-bar"');
    expect(body).toContain('data-expanded="false"');
    expect(body).toContain('journey-audio-bgm-pill');
    expect(body).toContain('aria-pressed="true"');
    expect(body).toContain('journey-audio-drawer');

    const svelteSource = readFileSync(
      resolve('src/lib/components/practice/dharma-journey/JourneyAudioBar.svelte'),
      'utf8',
    );
    expect(svelteSource.split(/\r?\n/).length).toBeLessThanOrEqual(200);
    expect(svelteSource).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);

    const sceneReadingSource = readFileSync(
      resolve('src/lib/components/practice/dharma-journey/JourneySceneReading.svelte'),
      'utf8',
    );
    expect(sceneReadingSource).not.toContain('Có trong giọng đọc');
    expect(dharmaJourneyUi.vi.audioReading).toBe('Đang phát');
    expect(dharmaJourneyUi.vi.audioReadingOffline).toBe('Đang phát');
    expect(dharmaJourneyUi.en.audioReading).toBe('Playing');
    expect(dharmaJourneyUi.en.audioReadingOffline).toBe('Playing');
  });

  it('uses only CSS tokens in dharma-journey.css without hardcoded hex colors', () => {
    const css = readFileSync(resolve('src/lib/styles/dharma-journey.css'), 'utf8');
    expect(css).toContain('.journey-audio-bar');
    expect(css).toContain('.journey-audio-play-dot');
    expect(css).toContain('.journey-audio-mini-track');
    expect(css).toContain('.journey-audio-drawer');
    const fwIdx = css.indexOf('.journey-completion-fireworks');
    const tail = fwIdx >= 0 ? css.slice(fwIdx) : css;
    expect(tail).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('enables non-gesture inline media playback on iOS WKWebView symmetrically with Android', () => {
    const swift = readFileSync(resolve('ios/App/App/TuTapBridgeViewController.swift'), 'utf8');
    const capIos = readFileSync(
      resolve('node_modules/@capacitor/ios/Capacitor/Capacitor/CAPBridgeViewController.swift'),
      'utf8',
    );
    const androidMain = readFileSync(
      resolve('android/app/src/main/java/vn/quangtu/tutam/MainActivity.java'),
      'utf8',
    );
    expect(swift).toContain('super.webViewConfiguration(for: instanceConfiguration)');
    expect(capIos).toContain('webViewConfiguration.allowsInlineMediaPlayback = true');
    expect(capIos).toContain('webViewConfiguration.mediaTypesRequiringUserActionForPlayback = []');
    expect(androidMain).toContain('settings.setMediaPlaybackRequiresUserGesture(false);');
  });

  it('evaluates generated audio integrity and rejects silent second half, mid-scene dead gaps, and truncations', () => {
    expect(evaluateJourneyAudioIntegrity({
      expectedChars: 2150,
      totalDurationSec: 165,
      silences: [{ start: 4.1, end: 6.3, duration: 2.2 }],
    }).ok).toBe(true);

    // a-nan-hoi-ve-nhan-duyen.m4a: 4.6s đọc + 650.6s mất tiếng
    const silentTail = evaluateJourneyAudioIntegrity({
      expectedChars: 2226,
      totalDurationSec: 655.2,
      silences: [{ start: 4.6, end: 655.2, duration: 650.6 }],
    });
    expect(silentTail.ok).toBe(false);

    // tudi-06.m4a: cắt cụt ở 34.8s cho 2586 ký tự
    const truncated = evaluateJourneyAudioIntegrity({
      expectedChars: 2586,
      totalDurationSec: 34.8,
      silences: [],
    });
    expect(truncated.ok).toBe(false);

    // d32-coi-thien.m4a: lỗ hổng mất tiếng 18.5s giữa bài
    const midHole = evaluateJourneyAudioIntegrity({
      expectedChars: 2211,
      totalDurationSec: 204.6,
      silences: [{ start: 102.2, end: 120.7, duration: 18.5 }],
    });
    expect(midHole.ok).toBe(false);
  });
});
