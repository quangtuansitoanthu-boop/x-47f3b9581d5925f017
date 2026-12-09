import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { optimizeMobileCovers } from '../../scripts/lib/mobile-assets.mjs';

sharp.cache(false);
const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* Windows sharp file handle cleanup */ }
    }
  }
});

describe('optimizeMobileCovers', () => {
  it('resizes and compresses large PNG/JPG/WebP covers to <= 360px wide while preserving extensions, small covers, and SVGs', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tutam-covers-'));
    tempDirs.push(root);
    const coversDir = path.join(root, 'covers');
    fs.mkdirSync(coversDir, { recursive: true });

    const width = 800;
    const height = 1000;
    const raw = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 3;
        raw[i] = (x * 13 + y * 7) & 255;
        raw[i + 1] = (x * 5 + y * 17) & 255;
        raw[i + 2] = (x * 11 + y * 3) & 255;
      }
    }

    const pngPath = path.join(coversDir, 'large-book.png');
    const jpgPath = path.join(coversDir, 'large-album.jpg');
    const webpPath = path.join(coversDir, 'large-talk.webp');
    const smallPath = path.join(coversDir, 'tiny-icon.webp');
    const svgPath = path.join(coversDir, 'vector.svg');

    await sharp(raw, { raw: { width, height, channels: 3 } }).png().toFile(pngPath);
    await sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 }).toFile(jpgPath);
    await sharp(raw, { raw: { width, height, channels: 3 } }).webp({ quality: 95 }).toFile(webpPath);
    await sharp({ create: { width: 120, height: 120, channels: 3, background: { r: 212, g: 168, b: 83 } } }).webp({ quality: 75 }).toFile(smallPath);
    fs.writeFileSync(svgPath, '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>');

    const beforePng = fs.statSync(pngPath).size;
    const beforeJpg = fs.statSync(jpgPath).size;
    const beforeWebp = fs.statSync(webpPath).size;

    const stats = await optimizeMobileCovers(root);

    expect(stats.optimizedCount).toBeGreaterThanOrEqual(3);
    expect(stats.afterBytes).toBeLessThan(stats.beforeBytes);
    expect(fs.statSync(pngPath).size).toBeLessThan(beforePng);
    expect(fs.statSync(jpgPath).size).toBeLessThan(beforeJpg);
    expect(fs.statSync(webpPath).size).toBeLessThan(beforeWebp);

    const pngMeta = await sharp(pngPath).metadata();
    const jpgMeta = await sharp(jpgPath).metadata();
    const webpMeta = await sharp(webpPath).metadata();
    const smallMeta = await sharp(smallPath).metadata();

    expect(pngMeta.format).toBe('png');
    expect(pngMeta.width).toBeLessThanOrEqual(360);
    expect(jpgMeta.format).toBe('jpeg');
    expect(jpgMeta.width).toBeLessThanOrEqual(360);
    expect(webpMeta.format).toBe('webp');
    expect(webpMeta.width).toBeLessThanOrEqual(360);
    expect(smallMeta.width).toBe(120);
    expect(fs.readFileSync(svgPath, 'utf8')).toContain('<svg');
  });
});
