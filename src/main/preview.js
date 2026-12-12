'use strict';

/**
 * File-type detection for the in-archive preview. Text and image files are
 * previewed in the app; everything else is offered to the default app.
 */

const fs = require('node:fs');
const path = require('node:path');

const IMAGE_MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif'
};

const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.markdown', '.json', '.xml', '.csv', '.tsv', '.log', '.js', '.mjs', '.cjs',
  '.ts', '.tsx', '.jsx', '.html', '.htm', '.css', '.scss', '.less', '.ini', '.cfg', '.conf',
  '.yaml', '.yml', '.toml', '.sh', '.bash', '.zsh', '.bat', '.cmd', '.ps1', '.sql', '.py',
  '.rb', '.java', '.c', '.h', '.cpp', '.hpp', '.cs', '.go', '.rs', '.php', '.lua', '.kt',
  '.swift', '.env', '.editorconfig', '.nfo', '.srt', '.vtt'
]);

const PREVIEW_LIMIT = 1024 * 1024; // 1 MB of text
const IMAGE_LIMIT = 20 * 1024 * 1024; // 20 MB

function looksLikeText(buffer) {
  if (buffer.length === 0) return true;
  const sample = buffer.subarray(0, 4096);
  let control = 0;
  for (const byte of sample) {
    if (byte === 0) return false;
    if (byte < 7 || (byte > 13 && byte < 32)) control += 1;
  }
  return control / sample.length < 0.05;
}

function decodeText(buffer) {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.subarray(2).toString('utf16le');
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    const evenLength = buffer.length - (buffer.length % 2);
    const swapped = Buffer.from(buffer.subarray(2, evenLength));
    swapped.swap16();
    return swapped.toString('utf16le');
  }
  return buffer.toString('utf8').replace(/^\uFEFF/, '');
}

async function buildPreview(extractedPath, entryName) {
  const stat = await fs.promises.stat(extractedPath);
  const extension = path.extname(entryName).toLowerCase();
  const info = {
    ok: true,
    name: path.basename(extractedPath),
    entryName,
    size: stat.size,
    extractedPath
  };

  const mime = IMAGE_MIME_TYPES[extension];
  if (mime) {
    if (stat.size > IMAGE_LIMIT) return { ...info, kind: 'unsupported', reason: 'tooLarge' };
    const data = await fs.promises.readFile(extractedPath);
    return { ...info, kind: 'image', mime, dataUrl: `data:${mime};base64,${data.toString('base64')}` };
  }

  const handle = await fs.promises.open(extractedPath, 'r');
  let bytesRead = 0;
  const buffer = Buffer.alloc(PREVIEW_LIMIT + 1);
  try {
    ({ bytesRead } = await handle.read(buffer, 0, PREVIEW_LIMIT + 1, 0));
  } finally {
    await handle.close();
  }

  const slice = buffer.subarray(0, Math.min(bytesRead, PREVIEW_LIMIT));
  const truncated = bytesRead > PREVIEW_LIMIT;
  const hasUtf16Bom =
    slice.length >= 2 &&
    ((slice[0] === 0xff && slice[1] === 0xfe) || (slice[0] === 0xfe && slice[1] === 0xff));

  if (TEXT_EXTENSIONS.has(extension) || hasUtf16Bom || looksLikeText(slice)) {
    return { ...info, kind: 'text', content: decodeText(slice), truncated };
  }
  return { ...info, kind: 'unsupported' };
}

module.exports = {
  IMAGE_LIMIT,
  PREVIEW_LIMIT,
  buildPreview,
  decodeText,
  looksLikeText
};
