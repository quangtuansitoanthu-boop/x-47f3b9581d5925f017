import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const CLIENT_COURSE_PATH = path.join(ROOT, 'src/lib/domain/dharma-journey/bundled-client-course.json');
const ART_DIR = path.join(ROOT, 'static/dharma-journey/art');
const AUDIO_DIR = path.join(ROOT, 'static/dharma-journey/audio');
const CONCURRENCY = 6;

function wranglerPut(objectKey, localFile, contentType, cacheControl) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        '--use-system-ca',
        path.join(ROOT, 'node_modules/wrangler/bin/wrangler.js'),
        'r2', 'object', 'put', `quangtu/${objectKey}`,
        '--remote',
        '--file', localFile,
        '--content-type', contentType,
        '--cache-control', cacheControl,
        '--config', 'wrangler.sveltekit.jsonc',
        '--env', 'production',
      ],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
    );
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`wrangler put failed (${code}) for ${objectKey}:\n${output}`));
    });
  });
}

async function headExists(key) {
  try {
    const res = await fetch(`https://media.quangtu.vn/${key}`, {
      method: 'HEAD',
      signal: AbortSignal.timeout(15_000),
    });
    return res.status === 200;
  } catch {
    return false;
  }
}

async function verifyHead(key, expectedBytes) {
  const res = await fetch(`https://media.quangtu.vn/${key}`, {
    method: 'HEAD',
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status !== 200) {
    throw new Error(`Live HEAD check failed for ${key}: status=${res.status}`);
  }
  const len = Number(res.headers.get('content-length') || -1);
  if (len !== expectedBytes) {
    throw new Error(`Live byte length mismatch for ${key}: remote=${len}, expected=${expectedBytes}`);
  }
}

async function main() {
  const course = JSON.parse(fs.readFileSync(CLIENT_COURSE_PATH, 'utf8'));
  const uploadAll = process.argv.includes('--all');
  const items = [];

  for (const artFile of course.bundledArtFiles || []) {
    const localFile = path.join(ART_DIR, artFile);
    if (!fs.existsSync(localFile)) throw new Error(`Missing local art file: ${localFile}`);
    items.push({
      key: `dharma-journey/art/${artFile}`,
      localFile,
      contentType: 'image/jpeg',
      bytes: fs.statSync(localFile).size,
    });
  }

  for (const audioId of course.bundledAudioIds || []) {
    const localFile = path.join(AUDIO_DIR, `${audioId}.m4a`);
    if (!fs.existsSync(localFile)) throw new Error(`Missing local audio file: ${localFile}`);
    items.push({
      key: `audio/dharma-journey/${audioId}.m4a`,
      localFile,
      contentType: 'audio/mp4',
      bytes: fs.statSync(localFile).size,
    });
  }

  const queue = [];
  let skipped = 0;
  for (const item of items) {
    if (!uploadAll && await headExists(item.key)) {
      skipped += 1;
      continue;
    }
    queue.push(item);
  }

  console.log(`=== R2 DHARMA JOURNEY CH1 MEDIA: ${queue.length} to upload, ${skipped} already live ===`);
  let done = skipped;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, queue.length)) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      await wranglerPut(item.key, item.localFile, item.contentType, 'public, max-age=86400');
      await verifyHead(item.key, item.bytes);
      done += 1;
      console.log(`[${done}/${items.length}] ✓ ${item.key} (${(item.bytes / 1024).toFixed(1)} KB)`);
    }
  }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
