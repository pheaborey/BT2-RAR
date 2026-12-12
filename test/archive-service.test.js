'use strict';

/**
 * Integration tests for the BT2-RAR archive engine.
 * Run with: npm test
 */

const assert = require('node:assert');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const service = require('../src/main/archive-service');

const results = { passed: 0, failed: 0, skipped: 0 };

async function test(name, fn) {
  try {
    await fn();
    results.passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    results.failed += 1;
    console.error(`FAIL  ${name}`);
    console.error(String(error && error.stack ? error.stack : error).split('\n').slice(0, 6).join('\n'));
  }
}

function skip(name, reason) {
  results.skipped += 1;
  console.log(`SKIP  ${name} (${reason})`);
}

async function main() {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'bt2rar-test-'));
  const source = path.join(root, 'source');
  const docs = path.join(source, 'docs');
  await fsp.mkdir(path.join(docs, 'sub'), { recursive: true });

  const hello = 'Hello from BT2-RAR!\nSecond line.\n';
  const khmer = 'សួស្តី! នេះជាឯកសារសាកល្បងរបស់ BT2-RAR។\n';
  await fsp.writeFile(path.join(docs, 'hello.txt'), hello, 'utf8');
  await fsp.writeFile(path.join(docs, 'khmer.txt'), khmer, 'utf8');
  await fsp.writeFile(path.join(docs, 'sub', 'nested.txt'), 'nested content', 'utf8');

  async function extractAndVerify(archivePath, password, label) {
    const destination = path.join(root, `extracted-${label}`);
    const result = await service.extractArchive(archivePath, destination, password);
    assert.strictEqual(result.ok, true, `extract failed: ${result.error || ''}`);
    const helloOut = await fsp.readFile(path.join(destination, 'docs', 'hello.txt'), 'utf8');
    const khmerOut = await fsp.readFile(path.join(destination, 'docs', 'khmer.txt'), 'utf8');
    const nestedOut = await fsp.readFile(path.join(destination, 'docs', 'sub', 'nested.txt'), 'utf8');
    assert.strictEqual(helloOut, hello);
    assert.strictEqual(khmerOut, khmer);
    assert.strictEqual(nestedOut, 'nested content');
  }

  await test('ZIP: compress, list, extract', async () => {
    const output = path.join(root, 'out', 'plain.zip');
    const created = await service.compressArchive({ format: 'zip', outputPath: output, inputs: [docs] });
    assert.strictEqual(created.ok, true, created.error);

    const listing = await service.listArchive(output);
    assert.strictEqual(listing.ok, true, listing.error);
    const names = listing.entries.map((entry) => entry.name);
    assert.ok(names.some((name) => name.endsWith('docs/hello.txt')), `missing hello.txt in ${names.join(', ')}`);
    assert.ok(names.some((name) => name.endsWith('docs/khmer.txt')));

    await extractAndVerify(output, undefined, 'zip');
  });

  await test('ZIP: password protect, verify and extract', async () => {
    const output = path.join(root, 'out', 'locked.zip');
    const password = 'S3cret-Pass!';
    const created = await service.compressArchive({ format: 'zip', outputPath: output, inputs: [docs], password });
    assert.strictEqual(created.ok, true, created.error);

    const listing = await service.listArchive(output);
    assert.strictEqual(listing.ok, true, listing.error);
    assert.strictEqual(listing.hasEncryptedEntries, true);

    const wrong = await service.testArchivePassword(output, 'not-the-password');
    assert.strictEqual(wrong.ok, false);
    assert.strictEqual(wrong.wrongPassword, true);

    const right = await service.testArchivePassword(output, password);
    assert.strictEqual(right.ok, true, right.error);

    const badExtract = await service.extractArchive(output, path.join(root, 'bad-extract'), 'nope');
    assert.strictEqual(badExtract.ok, false);
    assert.strictEqual(badExtract.wrongPassword, true);

    await extractAndVerify(output, password, 'zip-locked');
  });

  await test('Single entry: view one file inside ZIP, TAR.GZ and password ZIP', async () => {
    const zipPath = path.join(root, 'out', 'single.zip');
    await service.compressArchive({ format: 'zip', outputPath: zipPath, inputs: [docs] });
    const zipEntry = await service.extractEntry(zipPath, 'docs/hello.txt', path.join(root, 'single-zip'), undefined);
    assert.strictEqual(zipEntry.ok, true, zipEntry.error);
    assert.strictEqual(await fsp.readFile(zipEntry.extractedPath, 'utf8'), hello);

    const tarGzPath = path.join(root, 'out', 'single.tar.gz');
    await service.compressArchive({ format: 'tar.gz', outputPath: tarGzPath, inputs: [docs] });
    const tarEntry = await service.extractEntry(tarGzPath, 'docs/khmer.txt', path.join(root, 'single-targz'), undefined);
    assert.strictEqual(tarEntry.ok, true, tarEntry.error);
    assert.strictEqual(await fsp.readFile(tarEntry.extractedPath, 'utf8'), khmer);

    const lockedPath = path.join(root, 'out', 'single-locked.zip');
    const password = 'EntryPass!';
    await service.compressArchive({ format: 'zip', outputPath: lockedPath, inputs: [docs], password });

    const wrong = await service.extractEntry(lockedPath, 'docs/hello.txt', path.join(root, 'single-wrong'), 'bad');
    assert.strictEqual(wrong.ok, false);
    assert.strictEqual(wrong.wrongPassword, true);

    const right = await service.extractEntry(lockedPath, 'docs/hello.txt', path.join(root, 'single-right'), password);
    assert.strictEqual(right.ok, true, right.error);
    assert.strictEqual(await fsp.readFile(right.extractedPath, 'utf8'), hello);
  });

  await test('TAR: compress and extract', async () => {
    const output = path.join(root, 'out', 'bundle.tar');
    const created = await service.compressArchive({ format: 'tar', outputPath: output, inputs: [docs] });
    assert.strictEqual(created.ok, true, created.error);

    const listing = await service.listArchive(output);
    assert.strictEqual(listing.ok, true, listing.error);
    assert.ok(listing.entries.length >= 3);

    await extractAndVerify(output, undefined, 'tar');
  });

  await test('TAR.GZ: compress, list inner TAR and extract', async () => {
    const output = path.join(root, 'out', 'bundle.tar.gz');
    const created = await service.compressArchive({ format: 'tar.gz', outputPath: output, inputs: [docs] });
    assert.strictEqual(created.ok, true, created.error);

    const listing = await service.listArchive(output);
    assert.strictEqual(listing.ok, true, listing.error);
    const names = listing.entries.map((entry) => entry.name);
    assert.ok(names.some((name) => name.endsWith('docs/hello.txt')), `inner tar not listed: ${names.join(', ')}`);

    await extractAndVerify(output, undefined, 'targz');
  });

  const capabilities = service.getCapabilities();
  if (capabilities.rarCreate) {
    await test('RAR: compress and extract', async () => {
      const output = path.join(root, 'out', 'bundle.rar');
      const created = await service.compressArchive({ format: 'rar', outputPath: output, inputs: [docs] });
      assert.strictEqual(created.ok, true, created.error);
      const listing = await service.listArchive(output);
      assert.strictEqual(listing.ok, true, listing.error);
      await extractAndVerify(output, undefined, 'rar');

      const single = await service.extractEntry(output, 'docs/hello.txt', path.join(root, 'single-rar'), undefined);
      assert.strictEqual(single.ok, true, single.error);
      assert.strictEqual(await fsp.readFile(single.extractedPath, 'utf8'), hello);
    });

    if (capabilities.rarExtract) {
      await test('RAR: password protect and extract', async () => {
        const output = path.join(root, 'out', 'locked.rar');
        const password = 'RarPass-123';
        const created = await service.compressArchive({
          format: 'rar',
          outputPath: output,
          inputs: [docs],
          password
        });
        assert.strictEqual(created.ok, true, created.error);

        const wrong = await service.testArchivePassword(output, 'not-the-password');
        assert.strictEqual(wrong.ok, false);

        const right = await service.testArchivePassword(output, password);
        assert.strictEqual(right.ok, true, right.error);

        await extractAndVerify(output, password, 'rar-locked');
      });
    }
  } else {
    skip('RAR: compress and extract', 'WinRAR / rar CLI not installed on this machine');
  }

  await fsp.rm(root, { recursive: true, force: true });

  console.log('');
  console.log(`Result: ${results.passed} passed, ${results.failed} failed, ${results.skipped} skipped`);
  if (results.failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
