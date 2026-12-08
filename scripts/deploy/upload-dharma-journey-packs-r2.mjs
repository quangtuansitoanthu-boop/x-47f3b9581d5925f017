import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const PACKS_DIR = path.join(ROOT, '.artifacts/dharma-journey-packs/v1');
const LOCAL_MANIFEST_PATH = path.join(PACKS_DIR, 'manifest.json');
const REMOTE_MANIFEST_URL = 'https://media.quangtu.vn/dharma-journey/packs/v1/manifest.json';
const CONCURRENCY = 6;

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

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

async function verifyLivePack(pack) {
  const url = `https://media.quangtu.vn/${pack.key}`;
  const res = await fetch(url, {
    headers: { Origin: 'https://localhost', Range: 'bytes=0-11' },
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status !== 206) {
    throw new Error(`Live Range check failed for ${pack.key}: status=${res.status}`);
  }
  const cors = res.headers.get('access-control-allow-origin');
  if (cors !== '*' && cors !== 'https://localhost') {
    throw new Error(`Live CORS check failed for ${pack.key}: ACAO=${cors}`);
  }
  const contentRange = res.headers.get('content-range') || '';
  const totalMatch = /\/(\d+)$/u.exec(contentRange);
  const remoteTotal = totalMatch ? Number(totalMatch[1]) : -1;
  if (remoteTotal !== pack.bytes) {
    throw new Error(`Live byte length mismatch for ${pack.key}: remote=${remoteTotal}, expected=${pack.bytes}`);
  }
  const head = Buffer.from(await res.arrayBuffer());
  if (head.subarray(0, 8).toString('ascii') !== 'TJPACK01') {
    throw new Error(`Live magic mismatch for ${pack.key}`);
  }
}

async function main() {
  if (!fs.existsSync(LOCAL_MANIFEST_PATH)) {
    throw new Error(`Missing local pack manifest: ${LOCAL_MANIFEST_PATH}. Run node scripts/build-dharma-journey-packs.mjs first.`);
  }
  const manifestBuf = fs.readFileSync(LOCAL_MANIFEST_PATH);
  const manifest = JSON.parse(manifestBuf.toString('utf8'));
  const uploadAll = process.argv.includes('--all');

  const remoteByKey = new Map();
  if (!uploadAll) {
    try {
      const res = await fetch(REMOTE_MANIFEST_URL, { signal: AbortSignal.timeout(15_000) });
      if (res.ok) {
        const remote = await res.json();
        for (const p of remote?.packs || []) {
          if (p?.key && p?.sha256) remoteByKey.set(p.key, p);
        }
      }
    } catch {
      // First upload — remote manifest does not exist yet
    }
  }

  const queue = [];
  let skipped = 0;
  for (const pack of manifest.packs) {
    const fileName = path.basename(pack.key);
    const localFile = path.join(PACKS_DIR, fileName);
    if (!fs.existsSync(localFile)) throw new Error(`Missing local pack file: ${localFile}`);
    const remote = remoteByKey.get(pack.key);
    if (remote && remote.sha256 === pack.sha256 && remote.bytes === pack.bytes) {
      skipped += 1;
      continue;
    }
    queue.push({ pack, localFile });
  }

  console.log(`=== R2 DHARMA JOURNEY 35 PACKS: ${queue.length} to upload, ${skipped} unchanged ===`);
  let done = skipped;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, queue.length)) }, async () => {
    while (queue.length) {
      const { pack, localFile } = queue.shift();
      await wranglerPut(
        pack.key,
        localFile,
        'application/octet-stream',
        'public, max-age=31536000, immutable',
      );
      await verifyLivePack(pack);
      done += 1;
      console.log(`[${done}/${manifest.packs.length}] ✓ Uploaded & live-verified ${pack.key} (${(pack.bytes / 1048576).toFixed(2)} MB)`);
    }
  }));

  // Upload and verify manifest.json last
  await wranglerPut(
    'dharma-journey/packs/v1/manifest.json',
    LOCAL_MANIFEST_PATH,
    'application/json; charset=utf-8',
    'public, max-age=300',
  );
  const manifestRes = await fetch(REMOTE_MANIFEST_URL, {
    headers: { Origin: 'https://localhost' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!manifestRes.ok) throw new Error(`Remote manifest verify failed: ${manifestRes.status}`);
  const remoteManifestBuf = Buffer.from(await manifestRes.arrayBuffer());
  if (sha256(remoteManifestBuf) !== sha256(manifestBuf)) {
    throw new Error('Remote manifest SHA-256 mismatch');
  }
  const cors = manifestRes.headers.get('access-control-allow-origin');
  if (cors !== '*' && cors !== 'https://localhost') {
    throw new Error(`Remote manifest CORS failed: ${cors}`);
  }
  console.log(`✓ Published & verified ${manifest.packs.length}/35 packs + manifest.json on https://media.quangtu.vn/dharma-journey/packs/v1/`);
}

main().catch((err) => {
  console.error('❌ R2 upload failed:', err?.message || err);
  process.exit(1);
});
