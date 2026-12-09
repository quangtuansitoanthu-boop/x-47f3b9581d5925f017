import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import course from '../../../src/lib/domain/dharma-journey/course.json';
import buddhas from '../../../src/lib/data/buddhas.json';
import audioManifest from '../../../src/lib/data/dharma-journey-audio-manifest.json';
import bundledClientCourse from '../../../src/lib/domain/dharma-journey/bundled-client-course.json';
import type { JourneyLesson } from '../../../src/lib/domain/dharma-journey/content';
import { dharmaJourneyUi } from '../../../src/lib/i18n/dharma-journey';

function sha256(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

function readJpegDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 8 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buf[offset + 1];
    if (marker === 0xc0 || marker === 0xc2) {
      const height = buf.readUInt16BE(offset + 5);
      const width = buf.readUInt16BE(offset + 7);
      return { width, height };
    }
    const length = buf.readUInt16BE(offset + 2);
    if (length < 2) break;
    offset += 2 + length;
  }
  return null;
}

const KNOWN_DEFECTIVE_ART_HASHES: Record<string, string> = {
  'roi-cung-tiep.jpg': 'dbc80c714e1d57abf9f53142aae9a7f84335628d5f08f2d30a0853cb6e07d196',
  'roi-cung.jpg': '376f8b49f18441aab01b39d68efaea014d47d9918b30f2d82dd7db57865c9af0',
  'vien-man-hanh-trinh.jpg': '5cdcec3e5f29618b98bc722f5b5de16b07061a81cc01d06ac91dea76f27c09b1',
  'a-nan-bat-nuoc.jpg': '18264e12968eb8fd3d475b0a8e401486f7bd426c662434068a239ef505bf7f56',
  'canh-1.jpg': 'd5ec30f4644b871554afa1ff50f300705db16c61e21bf39940ec6d30075629af',
  'd05-dan-roi.jpg': 'ff8f01c5b4d41f62b8c79d3296bfbe9ff2ce2f1aa3222564fde7b40a956e84d2',
};

function collectAllSceneArtFiles(): string[] {
  const files: string[] = [];
  for (const day of course as JourneyLesson[]) {
    for (const scene of day.scenes) {
      files.push(scene.image.replace(/^\/dharma-journey\/art\//, ''));
      for (const block of scene.blocks) {
        if (block.kind === 'picture' && block.image) {
          files.push(block.image.replace(/^\/dharma-journey\/art\//, ''));
        }
      }
    }
  }
  return files;
}

describe('Dharma Journey artwork integrity & mobile/preview parity', () => {
  const sceneFiles = collectAllSceneArtFiles();
  const introFinalFile = dharmaJourneyUi.vi.introSlides[2]!.image.replace(/^\/dharma-journey\/art\//, '');
  const allFiles = [...sceneFiles, introFinalFile];

  it('has 2,002 valid JPEG images with unique SHA-256 hashes and no narrow strip crops', () => {
    expect(sceneFiles).toHaveLength(2001);
    expect(allFiles).toHaveLength(2002);

    const hashes = new Set<string>();
    const badDims: string[] = [];
    for (const file of allFiles) {
      const fullPath = resolve('static/dharma-journey/art', file);
      expect(existsSync(fullPath), `Missing ${file}`).toBe(true);
      const buf = readFileSync(fullPath);
      const dims = readJpegDimensions(buf);
      expect(dims, `Invalid JPEG header: ${file}`).not.toBeNull();
      if (dims && (dims.width < 400 || dims.height < 350)) {
        badDims.push(`${file} (${dims.width}x${dims.height})`);
      }
      const digest = sha256(buf);
      expect(hashes.has(digest), `Duplicate SHA-256: ${file}`).toBe(false);
      hashes.add(digest);
    }
    expect(badDims, `Narrow/invalid dimensions (${badDims.length}): ${badDims.slice(0, 10).join(', ')}`).toEqual([]);
  });

  it('replaces all known defective sample artworks', () => {
    const remainingDefective: string[] = [];
    for (const [file, badHash] of Object.entries(KNOWN_DEFECTIVE_ART_HASHES)) {
      const buf = readFileSync(resolve('static/dharma-journey/art', file));
      if (sha256(buf) === badHash) {
        remainingDefective.push(file);
      }
    }
    expect(remainingDefective).toEqual([]);
  });

  it('keeps both preview HTML files in 100% base64 parity with static/dharma-journey/art', () => {
    const previews = [
      { path: 'docs/previews/bon-canh-gap.html', regex: /<script type="application\/octet-stream" id="paint-[^"]+">([A-Za-z0-9+/=]+)<\/script>/g },
      { path: 'docs/previews/cuoc-doi-duc-phat-ban-doc.html', regex: /data:image\/jpeg;base64,([A-Za-z0-9+/=]+)/g },
    ];
    for (const preview of previews) {
      const fullPreview = resolve(preview.path);
      if (!existsSync(fullPreview)) continue;
      const html = readFileSync(fullPreview, 'utf8');
      const embedded = new Set<string>();
      for (const match of html.matchAll(preview.regex)) {
        embedded.add(match[1]!);
      }
      const missing: string[] = [];
      for (const file of sceneFiles) {
        const b64 = readFileSync(resolve('static/dharma-journey/art', file)).toString('base64');
        if (!embedded.has(b64)) {
          missing.push(file);
        }
      }
      expect(missing, `${preview.path} out-of-sync files (${missing.length}): ${missing.slice(0, 10).join(', ')}`).toEqual([]);
    }
  });

  it('keeps Android and iOS native bundles lightweight with ONLY the 42 bundled artworks and 14 Chapter 1/Intro audio files 100% SHA-256 synced', () => {
    const expectedArt = [...bundledClientCourse.bundledArtFiles].sort();
    const expectedAudio = [...bundledClientCourse.bundledAudioIds].map((id) => `${id}.m4a`).sort();
    expect(expectedArt).toHaveLength(42);
    expect(expectedAudio).toHaveLength(14);

    const nativeRoots = [
      'android/app/src/main/assets/public',
      'ios/App/App/public',
    ];
    for (const nativeRoot of nativeRoots) {
      const artDir = resolve(nativeRoot, 'dharma-journey/art');
      const audioDir = resolve(nativeRoot, 'dharma-journey/audio');
      if (!existsSync(artDir)) continue;

      const actualArt = readdirSync(artDir).filter((f) => f.endsWith('.jpg')).sort();
      expect(actualArt, `${artDir} should contain ONLY the 42 bundled artworks`).toEqual(expectedArt);
      for (const file of expectedArt) {
        const srcHash = sha256(readFileSync(resolve('static/dharma-journey/art', file)));
        const dstHash = sha256(readFileSync(resolve(artDir, file)));
        expect(dstHash, `${artDir}/${file} SHA-256 mismatch`).toBe(srcHash);
      }

      expect(existsSync(audioDir), `Missing ${audioDir}`).toBe(true);
      const actualAudio = readdirSync(audioDir).filter((f) => f.endsWith('.m4a')).sort();
      expect(actualAudio, `${audioDir} should contain ONLY the 14 bundled audio files`).toEqual(expectedAudio);
      for (const file of expectedAudio) {
        const id = file.slice(0, -4);
        const expectedHash = (audioManifest as { scenes: Record<string, { sha256: string }> }).scenes[id]?.sha256;
        const dstHash = sha256(readFileSync(resolve(audioDir, file)));
        expect(dstHash, `${audioDir}/${file} SHA-256 mismatch`).toBe(expectedHash);
      }
    }
  });

  it('uses the Lễ Phật Shakyamuni Buddha portrait for the journey completion screen across static, Android, and iOS bundles', () => {
    const shakyamuni = (buddhas as Array<{ id: string; image: string }>).find((b) => b.id === 'thich-ca-mau-ni');
    expect(shakyamuni?.image).toBe('/images/le-phat/thich-ca-mau-ni-portrait.webp');
    expect(dharmaJourneyUi.vi.completionImage).toBe(shakyamuni!.image);
    expect(dharmaJourneyUi.en.completionImage).toBe(shakyamuni!.image);

    const rel = shakyamuni!.image.replace(/^\//, '');
    const staticPath = resolve('static', rel);
    expect(existsSync(staticPath)).toBe(true);
    const expectedHash = sha256(readFileSync(staticPath));
    for (const nativeRoot of ['android/app/src/main/assets/public', 'ios/App/App/public']) {
      const nativePath = resolve(nativeRoot, rel);
      expect(existsSync(nativePath), `Missing ${nativePath}`).toBe(true);
      expect(sha256(readFileSync(nativePath))).toBe(expectedHash);
    }
  });
});
