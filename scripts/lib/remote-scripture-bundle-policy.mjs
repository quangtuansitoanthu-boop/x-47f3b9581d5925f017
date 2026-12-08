import fs from 'node:fs';
import path from 'node:path';

export function remoteScriptureIds(root) {
  const file = path.join(root, 'src/lib/data/remote-scriptures-catalog.json');
  if (!fs.existsSync(file)) return new Set();
  const catalog = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (catalog.schemaVersion !== 1 || !Array.isArray(catalog.books)
    || catalog.books.some(book => typeof book.id !== 'string' || !/^[a-z0-9-]+$/u.test(book.id))) {
    throw new Error('Invalid remote scripture catalog: refusing to bundle content');
  }
  return new Set(catalog.books.map(book => book.id));
}

/** Kinh mới chỉ mang metadata trong app; không xóa dữ liệu cũ để vượt gate. */
export function assertRemoteScripturesNotBundled(root, directories = ['static']) {
  const ids = remoteScriptureIds(root);
  for (const file of ['src/lib/data/offline-bundled-articles.json', ...directories.map(directory => `${directory}/offline-bundled-articles.json`)]) {
    const target = path.join(root, file);
    if (!fs.existsSync(target)) continue;
    const articles = JSON.parse(fs.readFileSync(target, 'utf8'));
    if (!Array.isArray(articles) || articles.some(article => ids.has(article.id))) {
      throw new Error(`Remote scriptures must stay outside the bundled catalog: ${file}`);
    }
  }
  for (const directory of directories) {
    for (const language of ['chapters', 'chapters-en']) for (const id of ids) {
      const file = path.join(directory, 'offline-data', language, `${id}.json`);
      if (fs.existsSync(path.join(root, file))) throw new Error(`Remote scripture text must not ship in the app: ${file}`);
    }
    const packs = path.join(root, directory, 'scriptures/packs');
    if (fs.existsSync(packs) && fs.readdirSync(packs).length) {
      throw new Error(`Remote scripture packs must not ship in the app: ${directory}/scriptures/packs`);
    }
  }
}
