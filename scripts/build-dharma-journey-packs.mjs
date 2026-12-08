import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const COURSE_PATH = path.join(ROOT, 'src/lib/domain/dharma-journey/course.json');
const AUDIO_MANIFEST_PATH = path.join(ROOT, 'src/lib/data/dharma-journey-audio-manifest.json');
const ART_DIR = path.join(ROOT, 'static/dharma-journey/art');
const BUNDLED_AUDIO_DIR = path.join(ROOT, 'static/dharma-journey/audio');
const M4A_SOURCE_DIR = path.join(ROOT, '.artifacts/dharma-journey-audio/m4a');
const PACKS_OUT_DIR = path.join(ROOT, '.artifacts/dharma-journey-packs/v1');
const CLIENT_COURSE_OUT = path.join(ROOT, 'src/lib/domain/dharma-journey/bundled-client-course.json');
const MAGIC = Buffer.from('TJPACK01', 'ascii');
const EXTRA_BUNDLED_ART = ['thanh-dao.jpg', 'vien-man-hanh-trinh.jpg', 'vuon-nai.jpg'];

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function main() {
  const course = JSON.parse(fs.readFileSync(COURSE_PATH, 'utf8'));
  const audioManifest = JSON.parse(fs.readFileSync(AUDIO_MANIFEST_PATH, 'utf8'));
  if (!Array.isArray(course) || course.length !== 70) {
    throw new Error(`Expected 70 chapters in course.json, got ${course?.length}`);
  }

  // 1. Collect bundled Chapter 1 + Intro + Banner art files (42 total)
  const bundledArtSet = new Set(EXTRA_BUNDLED_ART);
  for (const scene of course[0].scenes) {
    bundledArtSet.add(path.basename(scene.image));
    for (const block of scene.blocks || []) {
      if (block.kind === 'picture' && block.image) {
        bundledArtSet.add(path.basename(block.image));
      }
    }
  }
  const bundledArtFiles = [...bundledArtSet].sort();

  // 2. Collect bundled Chapter 1 + Intro audio IDs (14 total)
  const bundledAudioIds = ['gioi-thieu', ...course[0].scenes.map((s) => s.id)].sort();
  const bundledAudioSet = new Set(bundledAudioIds);

  // Copy 14 bundled .m4a files to static/dharma-journey/audio/
  fs.mkdirSync(BUNDLED_AUDIO_DIR, { recursive: true });
  for (const existing of fs.readdirSync(BUNDLED_AUDIO_DIR)) {
    if (existing.endsWith('.m4a') && !bundledAudioSet.has(existing.slice(0, -4))) {
      fs.rmSync(path.join(BUNDLED_AUDIO_DIR, existing), { force: true });
    }
  }
  let bundledAudioBytes = 0;
  for (const id of bundledAudioIds) {
    const src = path.join(M4A_SOURCE_DIR, `${id}.m4a`);
    const dst = path.join(BUNDLED_AUDIO_DIR, `${id}.m4a`);
    const expectedHash = audioManifest.scenes?.[id]?.sha256;
    let buf;
    if (fs.existsSync(src)) {
      buf = fs.readFileSync(src);
      if (expectedHash && sha256(buf) !== expectedHash) {
        throw new Error(`SHA-256 mismatch for source audio ${id}.m4a`);
      }
      if (!fs.existsSync(dst) || !fs.readFileSync(dst).equals(buf)) {
        fs.writeFileSync(dst, buf);
      }
    } else if (fs.existsSync(dst)) {
      buf = fs.readFileSync(dst);
      if (expectedHash && sha256(buf) !== expectedHash) {
        throw new Error(`SHA-256 mismatch for bundled audio ${id}.m4a`);
      }
    } else {
      throw new Error(`Missing bundled Chapter 1/Intro audio: ${id}.m4a`);
    }
    bundledAudioBytes += buf.byteLength;
  }

  let bundledArtBytes = 0;
  for (const file of bundledArtFiles) {
    const full = path.join(ART_DIR, file);
    if (!fs.existsSync(full)) throw new Error(`Missing bundled art: ${file}`);
    bundledArtBytes += fs.statSync(full).size;
  }

  // 3. Build 35 binary packs (pack = 1..35, 2 chapters per pack)
  fs.mkdirSync(PACKS_OUT_DIR, { recursive: true });
  for (const existing of fs.readdirSync(PACKS_OUT_DIR)) {
    if (existing.endsWith('.bin')) {
      fs.rmSync(path.join(PACKS_OUT_DIR, existing), { force: true });
    }
  }

  const packDescriptors = [];
  let totalPackBytes = 0;

  for (let pack = 1; pack <= 35; pack += 1) {
    const fromChapter = (pack - 1) * 2 + 1;
    const toChapter = pack * 2;
    const packLessons = pack === 1 ? [course[1]] : [course[fromChapter - 1], course[toChapter - 1]];

    const entries = [];
    const payloadBuffers = [];
    const seenArt = new Set();
    let payloadOffset = 0;

    for (const lesson of packLessons) {
      for (const scene of lesson.scenes) {
        const artUrls = [
          scene.image,
          ...(scene.blocks || [])
            .filter((b) => b.kind === 'picture' && b.image)
            .map((b) => b.image),
        ];
        for (const artUrl of artUrls) {
          const base = path.basename(artUrl);
          if (bundledArtSet.has(base) || seenArt.has(base)) continue;
          seenArt.add(base);
          const artPath = path.join(ART_DIR, base);
          if (!fs.existsSync(artPath)) throw new Error(`Missing art file ${base} for pack ${pack}`);
          const buf = fs.readFileSync(artPath);
          entries.push({
            kind: 'art',
            path: `/dharma-journey/art/${base}`,
            sceneId: scene.id,
            offset: payloadOffset,
            bytes: buf.byteLength,
            mime: 'image/jpeg',
            sha256: sha256(buf),
          });
          payloadBuffers.push(buf);
          payloadOffset += buf.byteLength;
        }

        if (!bundledAudioSet.has(scene.id)) {
          const audioPath = path.join(M4A_SOURCE_DIR, `${scene.id}.m4a`);
          if (!fs.existsSync(audioPath)) throw new Error(`Missing audio file ${scene.id}.m4a for pack ${pack}`);
          const buf = fs.readFileSync(audioPath);
          const expectedHash = audioManifest.scenes?.[scene.id]?.sha256;
          const actualHash = sha256(buf);
          if (expectedHash && actualHash !== expectedHash) {
            throw new Error(`Audio SHA-256 mismatch for ${scene.id}.m4a`);
          }
          entries.push({
            kind: 'audio',
            sceneId: scene.id,
            offset: payloadOffset,
            bytes: buf.byteLength,
            mime: 'audio/mp4',
            sha256: actualHash,
          });
          payloadBuffers.push(buf);
          payloadOffset += buf.byteLength;
        }
      }
    }

    // Include completion narration vien-man.m4a in pack 35 (Ch.69-70)
    if (pack === 35) {
      const vienManPath = path.join(M4A_SOURCE_DIR, 'vien-man.m4a');
      if (!fs.existsSync(vienManPath)) throw new Error('Missing audio file vien-man.m4a for pack 35');
      const buf = fs.readFileSync(vienManPath);
      const expectedHash = audioManifest.scenes?.['vien-man']?.sha256;
      const actualHash = sha256(buf);
      if (expectedHash && actualHash !== expectedHash) {
        throw new Error('Audio SHA-256 mismatch for vien-man.m4a');
      }
      entries.push({
        kind: 'audio',
        sceneId: 'vien-man',
        offset: payloadOffset,
        bytes: buf.byteLength,
        mime: 'audio/mp4',
        sha256: actualHash,
      });
      payloadBuffers.push(buf);
      payloadOffset += buf.byteLength;
    }

    const headerObj = {
      version: 1,
      pack,
      fromChapter,
      toChapter,
      lessons: packLessons,
      entries,
    };
    const headerBuf = Buffer.from(JSON.stringify(headerObj), 'utf8');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(headerBuf.byteLength, 0);

    const fullPackBuf = Buffer.concat([MAGIC, lenBuf, headerBuf, ...payloadBuffers]);
    const packHash = sha256(fullPackBuf);
    const fileName = `pack-${String(pack).padStart(2, '0')}-${packHash.slice(0, 12)}.bin`;
    const key = `dharma-journey/packs/v1/${fileName}`;
    fs.writeFileSync(path.join(PACKS_OUT_DIR, fileName), fullPackBuf);

    totalPackBytes += fullPackBuf.byteLength;
    packDescriptors.push({
      pack,
      fromChapter,
      toChapter,
      key,
      bytes: fullPackBuf.byteLength,
      sha256: packHash,
      headerTotalBytes: 12 + headerBuf.byteLength,
    });
  }

  // 4. Write manifest.json in .artifacts/dharma-journey-packs/v1/
  const packManifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    packCount: packDescriptors.length,
    totalBytes: totalPackBytes,
    packs: packDescriptors,
  };
  fs.writeFileSync(
    path.join(PACKS_OUT_DIR, 'manifest.json'),
    `${JSON.stringify(packManifest, null, 2)}\n`,
    'utf8',
  );

  // 5. Write lean bundled-client-course.json
  const skeleton = course.map((day) => ({
    key: day.key,
    title: day.title,
    ...(day.previousFirstScene ? { previousFirstScene: day.previousFirstScene } : {}),
    question: day.question,
    scenes: day.scenes.map((scene) => ({ id: scene.id, title: scene.title })),
  }));
  const chapter1Bytes = Buffer.byteLength(JSON.stringify(course[0]), 'utf8');
  const bundledClientCourse = {
    version: 1,
    bundledArtFiles,
    bundledAudioIds,
    bundledBytes: bundledArtBytes + bundledAudioBytes + chapter1Bytes,
    chapter1: course[0],
    skeleton,
    packs: packDescriptors,
  };
  fs.writeFileSync(CLIENT_COURSE_OUT, `${JSON.stringify(bundledClientCourse)}\n`, 'utf8');

  console.log(JSON.stringify({
    bundledArtCount: bundledArtFiles.length,
    bundledArtMB: +(bundledArtBytes / 1048576).toFixed(2),
    bundledAudioCount: bundledAudioIds.length,
    bundledAudioMB: +(bundledAudioBytes / 1048576).toFixed(2),
    bundledTotalMB: +((bundledArtBytes + bundledAudioBytes + chapter1Bytes) / 1048576).toFixed(2),
    clientCourseKB: +(fs.statSync(CLIENT_COURSE_OUT).size / 1024).toFixed(1),
    packCount: packDescriptors.length,
    totalPacksMB: +(totalPackBytes / 1048576).toFixed(2),
    minPackMB: +(Math.min(...packDescriptors.map((p) => p.bytes)) / 1048576).toFixed(2),
    maxPackMB: +(Math.max(...packDescriptors.map((p) => p.bytes)) / 1048576).toFixed(2),
  }, null, 2));
}

main();
