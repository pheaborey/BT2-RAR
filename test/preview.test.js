'use strict';

const assert = require('node:assert');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { buildPreview, PREVIEW_LIMIT } = require('../src/main/preview');

async function main() {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'bt2rar-preview-test-'));
  try {
    const khmer = 'សួស្តី BT2-RAR';
    const textPath = path.join(root, 'hello.txt');
    await fsp.writeFile(textPath, khmer, 'utf8');
    const textPreview = await buildPreview(textPath, 'docs/hello.txt');
    assert.strictEqual(textPreview.kind, 'text');
    assert.strictEqual(textPreview.content, khmer);
    assert.strictEqual(textPreview.truncated, false);

    const utf16Path = path.join(root, 'utf16.txt');
    await fsp.writeFile(
      utf16Path,
      Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Hello UTF-16', 'utf16le')])
    );
    const utf16Preview = await buildPreview(utf16Path, 'utf16.txt');
    assert.strictEqual(utf16Preview.content, 'Hello UTF-16');

    const imagePath = path.join(root, 'logo.png');
    await fsp.writeFile(imagePath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const imagePreview = await buildPreview(imagePath, 'logo.png');
    assert.strictEqual(imagePreview.kind, 'image');
    assert.ok(imagePreview.dataUrl.startsWith('data:image/png;base64,'));

    const binaryPath = path.join(root, 'data.bin');
    await fsp.writeFile(binaryPath, Buffer.from([0, 1, 2, 3, 0, 255]));
    const binaryPreview = await buildPreview(binaryPath, 'data.bin');
    assert.strictEqual(binaryPreview.kind, 'unsupported');

    const largePath = path.join(root, 'large.log');
    await fsp.writeFile(largePath, 'a'.repeat(PREVIEW_LIMIT + 500));
    const largePreview = await buildPreview(largePath, 'large.log');
    assert.strictEqual(largePreview.kind, 'text');
    assert.strictEqual(largePreview.truncated, true);
    assert.strictEqual(largePreview.content.length, PREVIEW_LIMIT);

    console.log('PASS  text, UTF-16, image, binary and truncation previews');
    console.log('\nResult: 1 passed, 0 failed');
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('FAIL  preview test');
  console.error(error.message);
  process.exitCode = 1;
});
