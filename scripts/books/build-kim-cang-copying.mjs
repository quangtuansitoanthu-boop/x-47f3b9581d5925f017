import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

const ARTICLE_ID = 'tt_1781359043077';
const MAX_WORDS_PER_BLOCK = 150;
const ALIGN_INDEX = { left: 0, center: 1, right: 2, justify: 3 };

function countWords(text) {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/u).length : 0;
}

function sha256Short(value) {
  return createHash('sha256').update(value).digest('hex').slice(0, 20);
}

/**
 * Parse `{align:...|...}` markup (including multi-line align blocks) into logical lines
 * with their effective alignment and raw inline text.
 */
function parseAlignedLines(rawContent) {
  const lines = [];
  let activeAlign = 'justify';
  for (const rawLine of rawContent.split(/\r?\n/u)) {
    let text = rawLine.trim();
    if (!text) continue;

    let align = activeAlign;
    const openMatch = text.match(/^\{align:(left|center|right|justify)\|([\s\S]*)$/u);
    if (openMatch) {
      align = openMatch[1];
      activeAlign = align;
      text = openMatch[2];
    }

    if (/\}+$/u.test(text)) {
      text = text.replace(/\}+$/u, '');
      activeAlign = 'justify';
    }

    text = text.replace(/[{}]/gu, '').trim();
    if (!text) continue;
    lines.push({ align, text });
  }
  return lines;
}

function cleanVietnameseText(text) {
  let cleaned = text
    .replace(/\(\s*C\s*\)/gu, '')
    .normalize('NFC');
  // Replace archaic letter-hyphen-letter compounds (e.g. "Pháp-giới", "A-nậu-đa-la") with spaces
  let prev = '';
  while (prev !== cleaned) {
    prev = cleaned;
    cleaned = cleaned.replace(/(\p{L})-(?=\p{L})/gu, '$1 ');
  }
  return cleaned
    .replace(/\s+([,.;:!?])/gu, '$1')
    .replace(/\s{2,}/gu, ' ')
    .trim();
}

function splitRunsByBold(rawText, cleaner) {
  const runs = [];
  let bold = false;
  let cursor = 0;
  for (const match of rawText.matchAll(/\*\*/gu)) {
    const slice = cleaner(rawText.slice(cursor, match.index));
    if (slice) runs.push({ text: slice, bold });
    bold = !bold;
    cursor = match.index + 2;
  }
  const tail = cleaner(rawText.slice(cursor));
  if (tail) runs.push({ text: tail, bold });
  return runs;
}

function splitLongParagraphRuns(runs, maxWords) {
  const fullText = runs.map(r => r.text).join(' ').replace(/\s{2,}/gu, ' ').trim();
  if (countWords(fullText) <= maxWords) {
    return [runs];
  }
  // Long paragraphs in sutras are uniform bold=false prose; split cleanly on sentence boundaries
  const uniformBold = runs.every(r => r.bold === runs[0].bold) ? runs[0].bold : false;
  const sentences = fullText.split(/(?<=[.?!…”"])\s+/u).filter(Boolean);
  const chunks = [];
  let current = [];
  let words = 0;
  for (const sentence of sentences) {
    const sw = countWords(sentence);
    if (current.length > 0 && words + sw > maxWords) {
      chunks.push([{ text: current.join(' '), bold: uniformBold }]);
      current = [sentence];
      words = sw;
    } else {
      current.push(sentence);
      words += sw;
    }
  }
  if (current.length > 0) {
    chunks.push([{ text: current.join(' '), bold: uniformBold }]);
  }
  return chunks;
}

function buildVietnameseKimCang() {
  const srcPath = path.join(repoRoot, 'static/offline-data/chapters', `${ARTICLE_ID}.json`);
  const chaptersRaw = JSON.parse(readFileSync(srcPath, 'utf8'));
  const parsed = parseAlignedLines(chaptersRaw[0].noi_dung);

  const paragraphs = [];
  // Prepend canonical uppercase title (bold centered), matching duoc-su.json convention
  paragraphs.push({
    alignIdx: ALIGN_INDEX.center,
    runs: [{ text: 'KINH KIM CANG BÁT NHÃ BA LA MẬT', bold: true }],
    paragraphIdx: 0,
  });

  let paragraphIdx = 1;
  let carryBold = false;
  for (const line of parsed) {
    const trimmed = line.text.trim();
    // Handle stray split `**` line before `ÁN THỔ-ĐỊA CHÂN-NGÔN**` or empty `**`
    if (trimmed === '**') {
      if (line.align === 'center') carryBold = true;
      continue;
    }

    let normalizedLine = trimmed;
    if (carryBold) {
      normalizedLine = `**${normalizedLine}`;
      carryBold = false;
    }
    // Ensure balanced `**` markers on each line
    const markerCount = (normalizedLine.match(/\*\*/gu) || []).length;
    if (markerCount % 2 !== 0) {
      if (normalizedLine.endsWith('**') && !normalizedLine.startsWith('**')) {
        normalizedLine = `**${normalizedLine}`;
      } else {
        normalizedLine = normalizedLine.replace(/\*\*/gu, '');
      }
    }
    // Strip any stray single asterisks
    normalizedLine = normalizedLine.replace(/(^|[^*])\*([^*]|$)/gu, '$1$2');

    const runs = splitRunsByBold(normalizedLine, cleanVietnameseText);
    if (!runs.length) continue;

    const alignIdx = ALIGN_INDEX[line.align] ?? ALIGN_INDEX.justify;
    const chunks = splitLongParagraphRuns(runs, MAX_WORDS_PER_BLOCK);
    for (const chunkRuns of chunks) {
      paragraphs.push({ alignIdx, runs: chunkRuns, paragraphIdx });
    }
    paragraphIdx++;
  }

  const blocks = [];
  const blockLayouts = [];
  let currentText = '';
  let currentLayout = [];
  let currentWords = 0;

  const flushBlock = () => {
    if (!currentText) return;
    blocks.push(currentText);
    blockLayouts.push(currentLayout);
    currentText = '';
    currentLayout = [];
    currentWords = 0;
  };

  for (const item of paragraphs) {
    const itemText = item.runs.map(r => r.text).join(' ');
    const itemWords = countWords(itemText);
    if (currentText && currentWords + itemWords > MAX_WORDS_PER_BLOCK) {
      flushBlock();
    }

    for (let i = 0; i < item.runs.length; i++) {
      const run = item.runs[i];
      const prefix = currentText ? ' ' : '';
      currentText += prefix + run.text;
      currentLayout.push([
        currentText.length,
        item.alignIdx,
        run.bold ? 1 : 0,
        item.paragraphIdx,
      ]);
    }
    currentWords += itemWords;
  }
  flushBlock();

  const chapters = [{
    number: 1,
    title: 'KINH KIM CANG BÁT NHÃ BA LA MẬT',
    blocks,
  }];

  return {
    id: 'kim-cang',
    title: 'KINH KIM CANG BÁT NHÃ BA LA MẬT',
    articleId: ARTICLE_ID,
    version: `nfc-v1-${sha256Short(JSON.stringify(chapters))}`,
    chapters,
    layouts: [blockLayouts],
  };
}

function cleanEnglishText(text) {
  return text
    .replace(/\(\s*C\s*\)/gu, '')
    .replace(/\(KIM CANG CHÂN NGÔN\)/gu, '(DIAMOND MANTRA)')
    // Strip single markdown `*` italics while preserving `**` bold markers
    .replace(/(?<!\*)\*(?!\*)/gu, '')
    .replace(/\s{2,}/gu, ' ')
    .normalize('NFC')
    .trim();
}

function splitLongEnglishLine(line, maxWords) {
  if (countWords(line) <= maxWords) return [line];
  const sentences = line.split(/(?<=[.?!’”"])\s+/u).filter(Boolean);
  const chunks = [];
  let current = [];
  let words = 0;
  for (const sentence of sentences) {
    const sw = countWords(sentence);
    if (current.length > 0 && words + sw > maxWords) {
      chunks.push(current.join(' '));
      current = [sentence];
      words = sw;
    } else {
      current.push(sentence);
      words += sw;
    }
  }
  if (current.length > 0) chunks.push(current.join(' '));
  return chunks;
}

function buildEnglishKimCang() {
  const srcPath = path.join(repoRoot, 'static/offline-data/chapters-en', `${ARTICLE_ID}.json`);
  const chaptersRaw = JSON.parse(readFileSync(srcPath, 'utf8'));
  const parsed = parseAlignedLines(chaptersRaw[0].noi_dung);

  const formattedLines = [
    '{align:center|**THE DIAMOND PERFECTION OF WISDOM SUTRA (VAJRACCHEDIKA)**}',
  ];

  for (const line of parsed) {
    let cleaned = cleanEnglishText(line.text);
    if (!cleaned || cleaned === '**') continue;
    // Ensure balanced `**` markers
    const markerCount = (cleaned.match(/\*\*/gu) || []).length;
    if (markerCount % 2 !== 0) {
      cleaned = cleaned.replace(/\*\*/gu, '');
    }

    if (line.align === 'center') {
      formattedLines.push(`{align:center|${cleaned}}`);
    } else if (line.align === 'right' || line.align === 'left') {
      formattedLines.push(`{align:${line.align}|${cleaned}}`);
    } else {
      for (const chunk of splitLongEnglishLine(cleaned, MAX_WORDS_PER_BLOCK)) {
        formattedLines.push(chunk);
      }
    }
  }

  const blocks = [];
  let currentLines = [];
  let currentWords = 0;

  for (const line of formattedLines) {
    const plainWords = countWords(line.replace(/\{align:(?:left|center|right|justify)\|/gu, '').replace(/[{}]/gu, '').replace(/\*\*/gu, ''));
    if (currentLines.length > 0 && currentWords + plainWords > MAX_WORDS_PER_BLOCK) {
      blocks.push(currentLines.join('\n'));
      currentLines = [line];
      currentWords = plainWords;
    } else {
      currentLines.push(line);
      currentWords += plainWords;
    }
  }
  if (currentLines.length > 0) {
    blocks.push(currentLines.join('\n'));
  }

  const chapters = [{
    number: 1,
    title: 'DIAMOND PERFECTION OF WISDOM SUTRA (VAJRACCHEDIKA)',
    blocks,
  }];

  return {
    id: 'kim-cang',
    title: 'DIAMOND PERFECTION OF WISDOM SUTRA',
    articleId: ARTICLE_ID,
    version: `en-v1-${sha256Short(JSON.stringify(chapters))}`,
    chapters,
  };
}

const viBook = buildVietnameseKimCang();
const enBook = buildEnglishKimCang();

const viOut = path.join(repoRoot, 'src/lib/data/scripture-copying/kim-cang.json');
const enOut = path.join(repoRoot, 'src/lib/data/scripture-copying/kim-cang-en.json');

writeFileSync(viOut, JSON.stringify(viBook), 'utf8');
writeFileSync(enOut, JSON.stringify(enBook), 'utf8');

console.log(`Built VI kim-cang.json: ${viBook.chapters[0].blocks.length} blocks, version=${viBook.version}`);
console.log(`Built EN kim-cang-en.json: ${enBook.chapters[0].blocks.length} blocks, version=${enBook.version}`);
