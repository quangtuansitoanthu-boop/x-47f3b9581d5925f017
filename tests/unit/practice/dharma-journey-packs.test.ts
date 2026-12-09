import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import course from '../../../src/lib/domain/dharma-journey/course.json';
import audioManifest from '../../../src/lib/data/dharma-journey-audio-manifest.json';
import bundledClientCourse from '../../../src/lib/domain/dharma-journey/bundled-client-course.json';
import {
  DHARMA_JOURNEY_PACK_MAGIC,
  TOTAL_JOURNEY_PACKS,
  getPackNumberForChapter,
  parseJourneyPackHeader,
  type JourneyLesson,
  type JourneyPackHeader,
} from '../../../src/lib/domain/dharma-journey/types';
import {
  BUNDLED_JOURNEY_ART_SET,
  BUNDLED_JOURNEY_AUDIO_SET,
  bundledChapter1,
  journeyPacks,
  journeySkeleton,
} from '../../../src/lib/domain/dharma-journey/client-catalog';
import {
  DHARMA_JOURNEY_PACK_CACHE,
  cleanCompletedJourneyPacks,
  ensureJourneyChapterPack,
  isJourneyPackCached,
  resetJourneyPackRuntimeForTests,
} from '../../../src/lib/browser/dharma-journey-packs';
import {
  DHARMA_JOURNEY_AUDIO_CACHE,
  resolveJourneyScenePlayableSource,
} from '../../../src/lib/browser/dharma-journey-audio';
import { dharmaJourneyUi } from '../../../src/lib/i18n/dharma-journey';
import JourneyPackStatus from '../../../src/lib/components/practice/dharma-journey/JourneyPackStatus.svelte';
import JourneySceneReading from '../../../src/lib/components/practice/dharma-journey/JourneySceneReading.svelte';
import { readPublicMedia } from '../../../src/lib/server/http/public-media';
import type { R2BucketLike } from '../../../src/lib/server/cloudflare-context';

function sha256(buf: Uint8Array): string {
  return createHash('sha256').update(buf).digest('hex');
}

function buildSyntheticPack(headerObj: Omit<JourneyPackHeader, 'version'>, payloads: Uint8Array[]) {
  const magic = new TextEncoder().encode(DHARMA_JOURNEY_PACK_MAGIC);
  const headerBytes = new TextEncoder().encode(JSON.stringify({ version: 1, ...headerObj }));
  const lenBuf = new Uint8Array(4);
  new DataView(lenBuf.buffer).setUint32(0, headerBytes.byteLength, false);
  const totalLen = 12 + headerBytes.byteLength + payloads.reduce((s, p) => s + p.byteLength, 0);
  const out = new Uint8Array(totalLen);
  out.set(magic, 0);
  out.set(lenBuf, 8);
  out.set(headerBytes, 12);
  let pos = 12 + headerBytes.byteLength;
  for (const p of payloads) {
    out.set(p, pos);
    pos += p.byteLength;
  }
  return { bytes: out, headerTotalBytes: 12 + headerBytes.byteLength, sha256: sha256(out) };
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
        match: async (key: string | Request) => {
          const k = typeof key === 'string' ? key : key.url;
          return store!.get(k)?.clone();
        },
        put: async (key: string | Request, res: Response) => {
          const k = typeof key === 'string' ? key : key.url;
          store!.set(k, res.clone());
        },
        delete: async (key: string | Request) => {
          const k = typeof key === 'string' ? key : key.url;
          return store!.delete(k);
        },
        keys: async () => [...store!.keys()].map((url) => new Request(url)),
      };
    }),
  };
  vi.stubGlobal('caches', cachesMock);
  return { stores, cachesMock };
}

afterEach(() => {
  resetJourneyPackRuntimeForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Dharma Journey 35-pack catalog & lightweight client bundle', () => {
  it('maps chapters 1..70 cleanly to 35 two-chapter packs and keeps bundled Chapter 1 parity', () => {
    expect(TOTAL_JOURNEY_PACKS).toBe(35);
    expect(getPackNumberForChapter(1)).toBe(1);
    expect(getPackNumberForChapter(2)).toBe(1);
    expect(getPackNumberForChapter(3)).toBe(2);
    expect(getPackNumberForChapter(4)).toBe(2);
    expect(getPackNumberForChapter(69)).toBe(35);
    expect(getPackNumberForChapter(70)).toBe(35);

    const fullCourse = course as JourneyLesson[];
    expect(journeySkeleton).toHaveLength(70);
    expect(journeySkeleton.flatMap((d) => d.scenes.map((s) => s.id))).toEqual(
      fullCourse.flatMap((d) => d.scenes.map((s) => s.id)),
    );
    expect(bundledChapter1.key).toBe(fullCourse[0].key);
    expect(bundledChapter1.scenes).toHaveLength(fullCourse[0].scenes.length);

    expect(BUNDLED_JOURNEY_ART_SET.size).toBe(42);
    for (const artUrl of BUNDLED_JOURNEY_ART_SET) {
      expect(existsSync(resolve('static', artUrl.slice(1))), `Missing bundled art ${artUrl}`).toBe(true);
    }

    expect(BUNDLED_JOURNEY_AUDIO_SET.size).toBe(14);
    for (const id of BUNDLED_JOURNEY_AUDIO_SET) {
      const fullPath = resolve('static/dharma-journey/audio', `${id}.m4a`);
      expect(existsSync(fullPath), `Missing bundled audio ${id}.m4a`).toBe(true);
      const expectedHash = (audioManifest as { scenes: Record<string, { sha256: string }> }).scenes[id]?.sha256;
      expect(sha256(readFileSync(fullPath))).toBe(expectedHash);
    }

    expect(journeyPacks).toHaveLength(35);
    for (const pack of journeyPacks) {
      expect(pack.bytes).toBeGreaterThan(1_000_000);
      expect(pack.bytes).toBeLessThan(20 * 1024 * 1024);
      expect(pack.key).toMatch(/^dharma-journey\/packs\/v1\/pack-\d{2}-[a-f0-9]{12}\.bin$/u);
    }
    expect(bundledClientCourse.version).toBe(1);
  });

  it('excludes 3.64 MB course.json from JourneyReader, JourneySceneReading, and JourneyReflection client imports', () => {
    const readerSrc = readFileSync(resolve('src/lib/components/practice/dharma-journey/JourneyReader.svelte'), 'utf8');
    const sceneSrc = readFileSync(resolve('src/lib/components/practice/dharma-journey/JourneySceneReading.svelte'), 'utf8');
    const reflectionSrc = readFileSync(resolve('src/lib/components/practice/dharma-journey/JourneyReflection.svelte'), 'utf8');
    expect(readerSrc).not.toContain('course.json');
    expect(readerSrc).not.toContain("dharma-journey/content'");
    expect(sceneSrc).not.toContain('course.json');
    expect(sceneSrc).not.toContain("dharma-journey/content'");
    expect(reflectionSrc).not.toContain("dharma-journey/content'");
  });
});

describe('Dharma Journey TJPACK01 streaming, Range resume, cleanup & Chapter 1 offline audio', () => {
  it('streams Nhịp 1 + Nhịp 2, caches art/audio/header, supports Range resume, and cleans old packs', async () => {
    const { stores } = installMockCaches();
    const art1 = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
    const aud1 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 1, 2]);
    const art2 = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 6]);
    const aud2 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 9, 8]);

    const lesson3: JourneyLesson = {
      key: 'day-3',
      title: 'Chương 3 test',
      question: 'Hỏi 3?',
      scenes: [{
        id: 'scene-3-1',
        title: 'Cảnh 3.1',
        book: 'Kinh test',
        image: '/dharma-journey/art/test-3-1.jpg',
        alt: 'Alt 3.1',
        blocks: [{ kind: 'p', text: 'Nội dung cảnh 3.1' }],
        evidence: [],
      }],
    };
    const lesson4: JourneyLesson = {
      key: 'day-4',
      title: 'Chương 4 test',
      question: 'Hỏi 4?',
      scenes: [{
        id: 'scene-4-1',
        title: 'Cảnh 4.1',
        book: 'Kinh test',
        image: '/dharma-journey/art/test-4-1.jpg',
        alt: 'Alt 4.1',
        blocks: [{ kind: 'p', text: 'Nội dung cảnh 4.1' }],
        evidence: [],
      }],
    };

    const entries = [
      { kind: 'art' as const, path: '/dharma-journey/art/test-3-1.jpg', sceneId: 'scene-3-1', offset: 0, bytes: art1.byteLength, mime: 'image/jpeg', sha256: sha256(art1) },
      { kind: 'audio' as const, sceneId: 'scene-3-1', offset: art1.byteLength, bytes: aud1.byteLength, mime: 'audio/mp4', sha256: sha256(aud1) },
      { kind: 'art' as const, path: '/dharma-journey/art/test-4-1.jpg', sceneId: 'scene-4-1', offset: art1.byteLength + aud1.byteLength, bytes: art2.byteLength, mime: 'image/jpeg', sha256: sha256(art2) },
      { kind: 'audio' as const, sceneId: 'scene-4-1', offset: art1.byteLength + aud1.byteLength + art2.byteLength, bytes: aud2.byteLength, mime: 'audio/mp4', sha256: sha256(aud2) },
    ];
    const packBin = buildSyntheticPack(
      { pack: 2, fromChapter: 3, toChapter: 4, lessons: [lesson3, lesson4], entries },
      [art1, aud1, art2, aud2],
    );
    expect(parseJourneyPackHeader(packBin.bytes)?.pack).toBe(2);

    const descriptor = {
      pack: 2,
      fromChapter: 3,
      toChapter: 4,
      key: `dharma-journey/packs/v1/pack-02-${packBin.sha256.slice(0, 12)}.bin`,
      bytes: packBin.bytes.byteLength,
      sha256: packBin.sha256,
      headerTotalBytes: packBin.headerTotalBytes,
    };

    const seenRanges: Array<string | null> = [];
    const customFetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      const range = headers.get('range');
      seenRanges.push(range);
      let slice = packBin.bytes;
      let status = 200;
      const respHeaders: Record<string, string> = { 'content-type': 'application/octet-stream' };
      if (range) {
        const m = /^bytes=(\d+)-(\d*)$/u.exec(range);
        const start = Number(m![1]);
        const end = m![2] ? Number(m![2]) : packBin.bytes.byteLength - 1;
        slice = packBin.bytes.subarray(start, end + 1);
        status = 206;
        respHeaders['content-range'] = `bytes ${start}-${end}/${packBin.bytes.byteLength}`;
      }
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const mid = Math.max(1, Math.floor(slice.byteLength / 2));
          controller.enqueue(slice.subarray(0, mid));
          controller.enqueue(slice.subarray(mid));
          controller.close();
        },
      });
      return new Response(stream, { status, headers: respHeaders });
    });

    const statuses: string[] = [];
    let sceneReadyCalled = false;
    const result = await ensureJourneyChapterPack(3, 'scene-3-1', {
      descriptorOverride: descriptor,
      fetcher: customFetcher as unknown as typeof fetch,
      onSceneReady: (lessons) => {
        sceneReadyCalled = lessons.some((l) => l.key === 'day-3');
      },
      onStatus: (s) => statuses.push(s.status),
    });

    expect(sceneReadyCalled).toBe(true);
    expect(result.lessons.map((l) => l.key)).toEqual(['day-3', 'day-4']);
    expect(statuses.at(-1)).toBe('ready');
    expect(await isJourneyPackCached(2, descriptor)).toBe(true);
    expect(stores.get(DHARMA_JOURNEY_AUDIO_CACHE)?.has('https://media.quangtu.vn/audio/dharma-journey/scene-3-1.m4a')).toBe(true);
    expect(stores.get(DHARMA_JOURNEY_AUDIO_CACHE)?.has('https://media.quangtu.vn/audio/dharma-journey/scene-4-1.m4a')).toBe(true);

    // Simulate interrupted download at 50%: remove completion marker + last 2 entries, keep header + first 2 entries
    const packStore = stores.get(DHARMA_JOURNEY_PACK_CACHE)!;
    const audioStore = stores.get(DHARMA_JOURNEY_AUDIO_CACHE)!;
    packStore.delete(`https://tutam-cache.local/dharma-journey/pack-complete/${descriptor.sha256}`);
    packStore.delete('https://tutam-cache.local/dharma-journey/art/test-4-1.jpg');
    audioStore.delete('https://media.quangtu.vn/audio/dharma-journey/scene-4-1.m4a');
    seenRanges.length = 0;

    await ensureJourneyChapterPack(3, 'scene-3-1', {
      descriptorOverride: descriptor,
      fetcher: customFetcher as unknown as typeof fetch,
    });
    const expectedResumeStart = packBin.headerTotalBytes + art1.byteLength + aud1.byteLength;
    expect(seenRanges[0]).toBe(`bytes=${expectedResumeStart}-`);
    expect(await isJourneyPackCached(2, descriptor)).toBe(true);

    // Clean old completed pack while keeping pack 3
    await cleanCompletedJourneyPacks({ keepPackNumbers: new Set([3]), descriptorsOverride: [descriptor] });
    expect(await isJourneyPackCached(2, descriptor)).toBe(false);
    expect(audioStore.has('https://media.quangtu.vn/audio/dharma-journey/scene-3-1.m4a')).toBe(false);
  });

  it('serves bundled Chapter 1 audio directly offline with 0 network requests', async () => {
    installMockCaches();
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const playable = await resolveJourneyScenePlayableSource('xu-thich-ca');
    expect(playable.fromCache).toBe(true);
    expect(playable.urls[0]).toBe('/dharma-journey/audio/xu-thich-ca.m4a');
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('JourneyPackStatus UI contract & R2 public-media allowlist', () => {
  it('hides the reading banner completely once download is ready and uses 0 hex colors', () => {
    const downloadingHtml = render(JourneyPackStatus, {
      props: {
        mode: 'strip',
        status: 'downloading',
        packNumber: 2,
        fromChapter: 3,
        toChapter: 4,
        bytesDownloaded: 8_000_000,
        bytesTotal: 16_000_000,
        percent: 50,
        copy: dharmaJourneyUi.vi,
      },
    }).body;
    expect(downloadingHtml).toContain('journey-pack-strip');
    expect(downloadingHtml).toContain('50%');

    const readyHtml = render(JourneyPackStatus, {
      props: {
        mode: 'strip',
        status: 'ready',
        packNumber: 2,
        fromChapter: 3,
        toChapter: 4,
        bytesDownloaded: 16_000_000,
        bytesTotal: 16_000_000,
        percent: 100,
        copy: dharmaJourneyUi.vi,
      },
    }).body;
    expect(readyHtml.replace(/<!--[\s\S]*?-->/g, '').trim()).toBe('');

    const src = readFileSync(resolve('src/lib/components/practice/dharma-journey/JourneyPackStatus.svelte'), 'utf8');
    expect(src.split(/\r?\n/).length).toBeLessThan(200);
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('allows valid dharma-journey/packs/v1 keys in readPublicMedia and rejects invalid paths', async () => {
    const get = vi.fn().mockResolvedValue({
      size: 16,
      range: { offset: 0, length: 8 },
      body: new Response('TJPACK01').body,
    });
    const bucket = { get } as unknown as R2BucketLike;
    const req = new Request('https://example.test', { headers: { Range: 'bytes=0-7' } });

    expect((await readPublicMedia(req, 'dharma-journey/packs/v1/../secret.bin', bucket)).status).toBe(404);
    expect((await readPublicMedia(req, 'dharma-journey/packs/v1/pack-02-UPPERCASE012.bin', bucket)).status).toBe(404);
    expect(get).not.toHaveBeenCalled();

    const okRes = await readPublicMedia(req, 'dharma-journey/packs/v1/pack-02-abcdef012345.bin', bucket);
    expect(okRes.status).toBe(206);
    expect(okRes.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(okRes.headers.get('Cache-Control')).toContain('immutable');
  });
});

describe('Flicker-free scene artwork rendering & blob URL stability', () => {
  it('renders a 1:1 placeholder for unbundled artworks before blob URL resolves instead of 404 static src, while rendering bundled and resolved URLs immediately', () => {
    const ch2Scene = (course as JourneyLesson[])[1].scenes[0];
    const initialHtml = render(JourneySceneReading, {
      props: {
        scene: ch2Scene,
        dayLabel: 'Chương thứ hai',
        dayTitle: 'Test',
        sceneProgress: 'Cảnh 1/10',
        copy: dharmaJourneyUi.vi,
        artUrls: new Map(),
        packManaged: true,
      },
    }).body;
    expect(initialHtml).not.toContain(`src="${ch2Scene.image}"`);
    expect(initialHtml).toContain('journey-art-placeholder');

    const resolvedHtml = render(JourneySceneReading, {
      props: {
        scene: ch2Scene,
        dayLabel: 'Chương thứ hai',
        dayTitle: 'Test',
        sceneProgress: 'Cảnh 1/10',
        copy: dharmaJourneyUi.vi,
        artUrls: new Map([[ch2Scene.image, 'blob:test-ch2-art']]),
        packManaged: true,
      },
    }).body;
    expect(resolvedHtml).toContain('src="blob:test-ch2-art"');

    const ch1Scene = (course as JourneyLesson[])[0].scenes[0];
    const ch1Html = render(JourneySceneReading, {
      props: {
        scene: ch1Scene,
        dayLabel: 'Chương thứ nhất',
        dayTitle: 'Test',
        sceneProgress: 'Cảnh 1/13',
        copy: dharmaJourneyUi.vi,
        artUrls: new Map(),
        packManaged: true,
      },
    }).body;
    expect(ch1Html).toContain(`src="${ch1Scene.image}"`);
  });

  it('pins blob URLs per scene in JourneyReader without re-revoking on packStatus progress ticks or redundant cachedPacks/loadedLessons updates', () => {
    const readerSrc = readFileSync(
      resolve('src/lib/components/practice/dharma-journey/JourneyReader.svelte'),
      'utf8',
    );
    expect(readerSrc).not.toContain('const statusTrigger = packStatus?.status');
    expect(readerSrc).toContain('const isPackReady = $derived(packStatus?.status === \'ready\')');
    expect(readerSrc).toContain('untrack(() => !cachedPacks.has(descriptor.pack))');
    expect(readerSrc).toMatch(/if\s*\(\s*changed\s*\)\s*loadedLessons\s*=\s*nextMap/);
  });

  it('calls onSceneReady immediately on pack header arrival before scene assets finish streaming, and calls onSceneAssetsReady once scene assets are cached', async () => {
    installMockCaches();
    const art1 = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
    const aud1 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 1, 2]);
    const lesson5: JourneyLesson = {
      key: 'day-5',
      title: 'Chương 5 test',
      question: 'Hỏi 5?',
      scenes: [{
        id: 'scene-5-1',
        title: 'Cảnh 5.1',
        book: 'Kinh test',
        image: '/dharma-journey/art/test-5-1.jpg',
        alt: 'Alt 5.1',
        blocks: [{ kind: 'p', text: 'Nội dung cảnh 5.1' }],
        evidence: [],
      }],
    };
    const entries = [
      { kind: 'art' as const, path: '/dharma-journey/art/test-5-1.jpg', sceneId: 'scene-5-1', offset: 0, bytes: art1.byteLength, mime: 'image/jpeg', sha256: sha256(art1) },
      { kind: 'audio' as const, sceneId: 'scene-5-1', offset: art1.byteLength, bytes: aud1.byteLength, mime: 'audio/mp4', sha256: sha256(aud1) },
    ];
    const packBin = buildSyntheticPack(
      { pack: 3, fromChapter: 5, toChapter: 6, lessons: [lesson5], entries },
      [art1, aud1],
    );
    const descriptor = {
      pack: 3,
      fromChapter: 5,
      toChapter: 6,
      key: `dharma-journey/packs/v1/pack-03-${packBin.sha256.slice(0, 12)}.bin`,
      bytes: packBin.bytes.byteLength,
      sha256: packBin.sha256,
      headerTotalBytes: packBin.headerTotalBytes,
    };

    let releaseBody!: () => void;
    const bodyGate = new Promise<void>((resolveGate) => { releaseBody = resolveGate; });
    const customFetcher = vi.fn(async () => {
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          controller.enqueue(packBin.bytes.subarray(0, packBin.headerTotalBytes));
          await bodyGate;
          controller.enqueue(packBin.bytes.subarray(packBin.headerTotalBytes));
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'content-type': 'application/octet-stream' } });
    });

    let textReady = false;
    let assetsReady = false;
    const promise = ensureJourneyChapterPack(5, 'scene-5-1', {
      descriptorOverride: descriptor,
      fetcher: customFetcher as unknown as typeof fetch,
      onSceneReady: (lessons) => { if (lessons.some((l) => l.key === 'day-5')) textReady = true; },
      onSceneAssetsReady: () => { assetsReady = true; },
    });

    await vi.waitFor(() => expect(textReady).toBe(true));
    expect(assetsReady).toBe(false);
    releaseBody();
    await promise;
    expect(assetsReady).toBe(true);
  });

  it('centers the delete-download confirmation dialog in DownloadsManagerPanel', () => {
    const panelSrc = readFileSync(
      resolve('src/lib/components/settings/DownloadsManagerPanel.svelte'),
      'utf8',
    );
    expect(panelSrc).toMatch(/\.dm-confirm-dialog\s*\{[^}]*inset:\s*0;[^}]*margin:\s*auto;/);
  });

  it('hides the downloads manager tab on Web and keeps it gated behind isNativeApp()', () => {
    const profileSrc = readFileSync(resolve('src/routes/ca-nhan/+page.svelte'), 'utf8');
    expect(profileSrc).toContain('rawTab === "downloads" && !isNativeApp()');
    expect(profileSrc).toMatch(/\{#if isNativeApp\(\)\}[\s\S]*?openTab\("downloads"\)[\s\S]*?\{\/if\}/);
    expect(profileSrc).toContain('{:else if currentTab === "downloads" && isNativeApp()}');
  });

  it('auto-plays Dharma Journey audio once pack download finishes if autoPlay is enabled and user has not paused', () => {
    const audioBarSrc = readFileSync(resolve('src/lib/components/practice/dharma-journey/JourneyAudioBar.svelte'), 'utf8');
    const sceneSrc = readFileSync(resolve('src/lib/components/practice/dharma-journey/JourneySceneReading.svelte'), 'utf8');
    const readerSrc = readFileSync(resolve('src/lib/components/practice/dharma-journey/JourneyReader.svelte'), 'utf8');
    expect(audioBarSrc).toContain('audioReadyTick');
    expect(audioBarSrc).toContain('if (!readyTick || disposed || !controller || !autoPlay || userPaused) return;');
    expect(audioBarSrc).toContain('controller.retry()');
    expect(sceneSrc).toContain('{audioReadyTick}');
    expect(readerSrc).toContain('audioReadyTick={sceneArtRevision}');
  });

  it('streams chapters 2..70 100% online via Range requests in RAM without touching Cache Storage', async () => {
    const { cachesMock } = installMockCaches();
    const art1 = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const art2 = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 4, 5, 6]);
    const aud1 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 1]);
    const aud2 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 2]);
    const lesson3: JourneyLesson = {
      key: 'day-3',
      title: 'Chương 3 online',
      question: 'Hỏi 3?',
      scenes: [
        {
          id: 'scene-3-1',
          title: 'Cảnh 3.1',
          book: 'Kinh test',
          image: '/dharma-journey/art/test-3-1.jpg',
          alt: 'Alt 3.1',
          blocks: [{ kind: 'p', text: 'Nội dung 3.1' }],
          evidence: [],
        },
        {
          id: 'scene-3-2',
          title: 'Cảnh 3.2',
          book: 'Kinh test',
          image: '/dharma-journey/art/test-3-2.jpg',
          alt: 'Alt 3.2',
          blocks: [{ kind: 'p', text: 'Nội dung 3.2' }],
          evidence: [],
        },
      ],
    };
    const o0 = 0;
    const o1 = art1.byteLength;
    const o2 = o1 + aud1.byteLength;
    const o3 = o2 + art2.byteLength;
    const entries = [
      { kind: 'art' as const, path: '/dharma-journey/art/test-3-1.jpg', sceneId: 'scene-3-1', offset: o0, bytes: art1.byteLength, mime: 'image/jpeg', sha256: sha256(art1) },
      { kind: 'audio' as const, sceneId: 'scene-3-1', offset: o1, bytes: aud1.byteLength, mime: 'audio/mp4', sha256: sha256(aud1) },
      { kind: 'art' as const, path: '/dharma-journey/art/test-3-2.jpg', sceneId: 'scene-3-2', offset: o2, bytes: art2.byteLength, mime: 'image/jpeg', sha256: sha256(art2) },
      { kind: 'audio' as const, sceneId: 'scene-3-2', offset: o3, bytes: aud2.byteLength, mime: 'audio/mp4', sha256: sha256(aud2) },
    ];
    const packBin = buildSyntheticPack({ pack: 2, fromChapter: 3, toChapter: 4, lessons: [lesson3], entries }, [art1, aud1, art2, aud2]);
    const descriptor = {
      pack: 2,
      fromChapter: 3,
      toChapter: 4,
      key: `dharma-journey/packs/v1/pack-02-${packBin.sha256.slice(0, 12)}.bin`,
      bytes: packBin.bytes.byteLength,
      sha256: packBin.sha256,
      headerTotalBytes: packBin.headerTotalBytes,
    };

    const rangesRequested: string[] = [];
    const customFetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      const range = headers.get('Range') ?? '';
      rangesRequested.push(range);
      const m = /^bytes=(\d+)-(\d+)$/u.exec(range);
      const start = m ? Number(m[1]) : 0;
      const end = m ? Number(m[2]) : packBin.bytes.byteLength - 1;
      return new Response(packBin.bytes.subarray(start, end + 1), {
        status: 206,
        headers: { 'content-type': 'application/octet-stream' },
      });
    });

    const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:online-test');
    const revokeObjectUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const { ensureJourneyChapterOnline, resolveJourneySceneArtUrls } = await import('../../../src/lib/browser/dharma-journey-packs');
    let lessonsReady = false;
    let assetsReady = false;
    const res = await ensureJourneyChapterOnline(3, 'scene-3-1', {
      descriptorOverride: descriptor,
      fetcher: customFetcher as unknown as typeof fetch,
      onSceneReady: () => { lessonsReady = true; },
      onSceneAssetsReady: () => { assetsReady = true; },
    });

    expect(lessonsReady).toBe(true);
    expect(assetsReady).toBe(true);
    expect(res.lessons[0].key).toBe('day-3');
    // Must never open Cache Storage on Web online mode
    expect(cachesMock.open).not.toHaveBeenCalled();
    // 1 Range for header + 1 Range for scene-3-1 only (NOT scene-3-2)
    expect(rangesRequested).toEqual([
      `bytes=0-${descriptor.headerTotalBytes - 1}`,
      `bytes=${descriptor.headerTotalBytes + o0}-${descriptor.headerTotalBytes + o1 + aud1.byteLength - 1}`,
    ]);

    const resolvedArt = await resolveJourneySceneArtUrls(lesson3.scenes[0], { onlineOnly: true });
    expect(resolvedArt.urls.get('/dharma-journey/art/test-3-1.jpg')).toBe('blob:online-test');
    resolvedArt.revoke();

    // Bundled Chapter 1 art resolves to online R2 URL when onlineOnly: true
    const ch1Art = await resolveJourneySceneArtUrls(bundledChapter1.scenes[0], { onlineOnly: true });
    expect(ch1Art.urls.get(bundledChapter1.scenes[0].image)).toMatch(/^https:\/\/media\.quangtu\.vn\/dharma-journey\/art\//u);

    // Chapter 2+ audio resolves from RAM blob in onlineOnly mode without Cache Storage
    const audioSource = await resolveJourneyScenePlayableSource('scene-3-1', { onlineOnly: true });
    expect(audioSource.fromCache).toBe(false);
    expect(audioSource.urls).toEqual(['blob:online-test']);
    audioSource.revoke();

    // Chapter 1 audio resolves to online R2 URL when onlineOnly: true
    const ch1Audio = await resolveJourneyScenePlayableSource(bundledChapter1.scenes[0].id, { onlineOnly: true });
    expect(ch1Audio.fromCache).toBe(false);
    expect(ch1Audio.urls[0]).toMatch(/^https:\/\/media\.quangtu\.vn\/audio\/dharma-journey\//u);

    // Re-visiting scene-3-1 makes 0 extra network requests
    customFetcher.mockClear();
    await ensureJourneyChapterOnline(3, 'scene-3-1', {
      descriptorOverride: descriptor,
      fetcher: customFetcher as unknown as typeof fetch,
    });
    expect(customFetcher).not.toHaveBeenCalled();
    expect(cachesMock.open).not.toHaveBeenCalled();
  });
});
