import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import missionImages from '../../src/lib/data/mission-book-images.json' with { type: 'json' };
import bundledJourneyCourse from '../../src/lib/domain/dharma-journey/bundled-client-course.json' with { type: 'json' };

export function isOptionalBookImage(file) {
  return file.replaceAll('\\', '/').includes(`/${missionImages.directory}/`);
}

export function removeOptionalBookImages(buildDirectory) {
  const root = path.resolve(buildDirectory);
  const target = path.resolve(root, missionImages.directory);
  if (!target.startsWith(root + path.sep)) throw new Error('Optional images outside mobile build');
  fs.rmSync(target, { recursive: true, force: true });
}

/** Chỉ giữ 42 ảnh & 14 file âm thanh Chương 1/Mở đầu trong bộ cài mobile; 1.960 ảnh Chương 2–70 tải từ 35 gói R2. */
export function pruneUnbundledDharmaJourneyAssets(buildDirectory) {
  const root = path.resolve(buildDirectory);
  const artDir = path.resolve(root, 'dharma-journey/art');
  const audioDir = path.resolve(root, 'dharma-journey/audio');
  if (!artDir.startsWith(root + path.sep) || !audioDir.startsWith(root + path.sep)) {
    throw new Error('Dharma Journey assets outside mobile build');
  }
  const allowedArt = new Set(bundledJourneyCourse.bundledArtFiles);
  const allowedAudio = new Set(bundledJourneyCourse.bundledAudioIds.map((id) => `${id}.m4a`));

  let removedArt = 0;
  if (fs.existsSync(artDir)) {
    for (const file of fs.readdirSync(artDir)) {
      if (!allowedArt.has(file)) {
        fs.rmSync(path.join(artDir, file), { recursive: true, force: true });
        removedArt += 1;
      }
    }
  }
  for (const required of allowedArt) {
    if (!fs.existsSync(path.join(artDir, required))) {
      throw new Error(`Missing bundled Dharma Journey artwork: dharma-journey/art/${required}`);
    }
  }

  let removedAudio = 0;
  if (fs.existsSync(audioDir)) {
    for (const file of fs.readdirSync(audioDir)) {
      if (!allowedAudio.has(file)) {
        fs.rmSync(path.join(audioDir, file), { recursive: true, force: true });
        removedAudio += 1;
      }
    }
  }
  for (const required of allowedAudio) {
    if (!fs.existsSync(path.join(audioDir, required))) {
      throw new Error(`Missing bundled Dharma Journey audio: dharma-journey/audio/${required}`);
    }
  }
  return { removedArt, removedAudio };
}

export function resolveMobilePlatforms(args) {
  const index = args.indexOf('--platform');
  if (index === -1 || args[index + 1] === 'all') return ['android', 'ios'];
  const value = args[index + 1];
  if (value !== 'android' && value !== 'ios') throw new Error('Expected --platform android, ios, or all');
  return [value];
}

export function copyMobileFile(from, to, io = fs) {
  if (io.existsSync(to) && io.statSync(to).isFile()
    && io.statSync(from).size === io.statSync(to).size
    && io.readFileSync(from).equals(io.readFileSync(to))) return;
  try { io.copyFileSync(from, to); }
  catch {
    try { io.writeFileSync(to, io.readFileSync(from)); }
    catch (cause) { throw new Error(`Cannot package mobile asset: ${from}`, { cause }); }
  }
}

/** A retry may recover a Windows file lock; failure must never publish stale assets. */
export function copyMobileTree(source, destination, filter, io = fs) {
  if (!io.existsSync(source)) throw new Error(`Missing mobile asset source: ${source}`);
  io.mkdirSync(destination, { recursive: true });
  for (const entry of io.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (filter && !filter(from)) continue;
    if (entry.isDirectory()) copyMobileTree(from, to, filter, io);
    else {
      // adapter-static has already emitted most files. Compare bytes rather than
      // timestamps so unchanged media need not be overwritten on Windows.
      copyMobileFile(from, to, io);
    }
  }
}

const digest = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const MANIFEST_NAME = 'mobile-assets-manifest.json';

/** Chỉ bỏ bản ảnh cũ trong output khi bản mobile và ảnh được bảo vệ đã khớp SHA. */
export function pruneSupersededBookImages(root) {
  const planFile = path.join(root, 'assets/book-content/mobile-image-variants.json');
  if (!fs.existsSync(planFile)) return 0;
  const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
  if (plan.version !== 1 || !Array.isArray(plan.superseded) || !Array.isArray(plan.protected)) throw new Error('Invalid mobile image plan');
  const directory = path.join(root, 'assets/book-content/converted');
  const resolvedRoot = fs.realpathSync(root);
  if (!fs.realpathSync(directory).startsWith(resolvedRoot + path.sep)) throw new Error('Unsafe mobile image directory');
  const protectedNames = new Set();
  const validName = name => typeof name === 'string' && /^[a-f0-9]{64}\.(?:png|jpeg|webp)$/u.test(name);
  const validHash = hash => typeof hash === 'string' && /^[a-f0-9]{64}$/u.test(hash);
  const check = (name, hash) => {
    if (!validName(name) || !validHash(hash)) throw new Error('Invalid mobile image identity');
    const file = path.join(directory, name);
    if (!fs.existsSync(file) || !fs.lstatSync(file).isFile() || digest(file) !== hash) throw new Error(`Mobile image integrity mismatch: ${name}`);
    return file;
  };
  for (const entry of plan.protected) {
    check(entry.file, entry.sha256);
    protectedNames.add(entry.file);
  }
  const removals = new Set();
  for (const entry of plan.superseded) {
    if (!validName(entry.source) || !/\.(?:png|jpeg)$/u.test(entry.source)
      || entry.target !== entry.source.replace(/\.(?:png|jpeg)$/u, '.webp') || protectedNames.has(entry.source)) throw new Error('Invalid superseded mobile image');
    check(entry.target, entry.sha256);
    const source = path.join(directory, entry.source);
    if (fs.existsSync(source)) removals.add(check(entry.source, entry.sourceSHA256));
  }
  for (const file of removals) fs.unlinkSync(file);
  return removals.size;
}

/** SHA khi sao chép không phát hiện fallback HTML và client thuộc hai lượt build khác nhau. */
export function verifyMobileBootstrap(root) {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const { version } = JSON.parse(fs.readFileSync(path.join(root, '_app/version.json'), 'utf8'));
  if (typeof version !== 'string' || !version) throw new Error('Mobile bootstrap version missing');
  // Cùng thuật toán djb2 của SvelteKit utils/hash.js đang cài.
  let hash = 5381;
  for (let index = version.length; index > 0;) hash = (hash * 33) ^ version.charCodeAt(--index);
  const expected = `__sveltekit_${(hash >>> 0).toString(36)}`;
  const declared = new Set([...html.matchAll(/\b(__sveltekit_[a-z0-9]+)\s*=\s*\{/gu)].map(match => match[1]));
  const readers = new Set();
  const walk = directory => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && entry.name.endsWith('.js')) {
        const code = fs.readFileSync(file, 'utf8');
        // Chỉ đọc payload thực, bỏ qua global SvelteKit khác như service worker.
        for (const match of code.matchAll(/\bglobalThis\.(__sveltekit_[a-z0-9]+)\.data\b/gu)) readers.add(match[1]);
      }
    }
  };
  walk(path.join(root, '_app/immutable'));
  if (declared.size !== 1 || !declared.has(expected) || readers.size !== 1 || !readers.has(expected)) {
    throw new Error(`Mobile bootstrap mismatch: version expects ${expected}; HTML ${[...declared].join(',') || 'missing'}; client ${[...readers].join(',') || 'missing'}`);
  }
  return expected.slice('__sveltekit_'.length);
}

export function createAssetManifest(root, required = ['index.html']) {
  for (const name of required) {
    const file = path.join(root, name);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile() || fs.statSync(file).size === 0) {
      throw new Error(`Missing required mobile asset: ${name}`);
    }
  }
  const files = [];
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      // Android's AAPT ignoreAssetsPattern excludes dot paths. The shared
      // manifest must describe resources present inside the final APK too.
      if (entry.name.startsWith('.')) continue;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile()) {
        const relative = path.relative(root, file).split(path.sep).join('/');
        if (relative !== MANIFEST_NAME) files.push({ path: relative, bytes: fs.statSync(file).size, sha256: digest(file) });
      }
    }
  };
  walk(root);
  return { version: 1, files: files.sort((a, b) => a.path.localeCompare(b.path)) };
}

export function verifyAssetManifest(root, manifest) {
  const resolvedRoot = path.resolve(root);
  for (const entry of manifest.files) {
    const file = path.resolve(root, entry.path);
    if (!file.startsWith(resolvedRoot + path.sep) || !fs.existsSync(file)
      || !fs.statSync(file).isFile() || fs.statSync(file).size !== entry.bytes || digest(file) !== entry.sha256) {
      throw new Error(`Mobile asset integrity check failed: ${entry.path}`);
    }
  }
  return manifest.files.length;
}

const COVER_FORMATS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

/** Nén ảnh bìa sách & album riêng trong build mobile (<= 360px), giữ nguyên ảnh gốc cho Web. */
export async function optimizeMobileCovers(buildDirectory, { maxWidth = 360, maxHeight = 540 } = {}) {
  const root = path.resolve(buildDirectory);
  const coversDir = path.resolve(root, 'covers');
  if (!coversDir.startsWith(root + path.sep) || !fs.existsSync(coversDir)) {
    return { scanned: 0, optimizedCount: 0, beforeBytes: 0, afterBytes: 0 };
  }

  let scanned = 0;
  let optimizedCount = 0;
  let beforeBytes = 0;
  let afterBytes = 0;

  const walk = async (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(file);
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!COVER_FORMATS.has(ext)) continue;

      const origSize = fs.statSync(file).size;
      scanned += 1;
      beforeBytes += origSize;

      try {
        const input = fs.readFileSync(file);
        const pipeline = sharp(input, { failOn: 'none' })
          .rotate()
          .resize({ width: maxWidth, height: maxHeight, fit: 'inside', withoutEnlargement: true });

        let out;
        if (ext === '.webp') out = await pipeline.webp({ quality: 75, effort: 4 }).toBuffer();
        else if (ext === '.png') out = await pipeline.png({ palette: true, quality: 80, compressionLevel: 9 }).toBuffer();
        else out = await pipeline.jpeg({ quality: 76, mozjpeg: true }).toBuffer();

        if (out.length > 0 && out.length < origSize) {
          fs.writeFileSync(file, out);
          optimizedCount += 1;
          afterBytes += out.length;
        } else {
          afterBytes += origSize;
        }
      } catch {
        afterBytes += origSize;
      }
    }
  };

  await walk(coversDir);
  return { scanned, optimizedCount, beforeBytes, afterBytes };
}
