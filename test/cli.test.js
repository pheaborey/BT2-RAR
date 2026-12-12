'use strict';

const assert = require('node:assert');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { parseCliArgs } = require('../src/main/cli');

const packaged = { packaged: true };
const dev = { packaged: false };
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS  ${name}`);
}

test('plain path opens', () => {
  assert.deepStrictEqual(parseCliArgs(['BT2-RAR.exe', 'C:\\files\\a.zip'], packaged), [
    { type: 'open', paths: ['C:\\files\\a.zip'] }
  ]);
});

test('extract flag is independent', () => {
  assert.deepStrictEqual(parseCliArgs(['BT2-RAR.exe', '--extract', 'C:\\files\\a.rar'], packaged), [
    { type: 'extract', paths: ['C:\\files\\a.rar'] }
  ]);
});

test('compress collects multiple paths', () => {
  assert.deepStrictEqual(
    parseCliArgs(['BT2-RAR.exe', '--compress', 'C:\\files\\a.txt', 'C:\\files\\folder'], packaged),
    [{ type: 'compress', paths: ['C:\\files\\a.txt', 'C:\\files\\folder'] }]
  );
});

test('multiple actions stay independent and ordered', () => {
  assert.deepStrictEqual(
    parseCliArgs(['BT2-RAR.exe', '--extract', 'a.zip', '--compress', 'b.txt', '--open', 'c.rar'], packaged),
    [
      { type: 'extract', paths: ['a.zip'] },
      { type: 'compress', paths: ['b.txt'] },
      { type: 'open', paths: ['c.rar'] }
    ]
  );
});

test('send-to behaves like open', () => {
  assert.deepStrictEqual(parseCliArgs(['BT2-RAR.exe', '--send-to', 'x.zip'], packaged), [
    { type: 'open', paths: ['x.zip'] }
  ]);
});

test('dev argv skips electron and app directory', () => {
  assert.deepStrictEqual(
    parseCliArgs(['electron.exe', 'D:\\AI Projects\\BT2-RAR', '--compress', 'photo.jpg'], dev),
    [{ type: 'compress', paths: ['photo.jpg'] }]
  );
});

test('chromium switches are ignored', () => {
  assert.deepStrictEqual(parseCliArgs(['BT2-RAR.exe', '--no-sandbox', '--extract', 'a.tar'], packaged), [
    { type: 'extract', paths: ['a.tar'] }
  ]);
});

test('file:// URLs from Linux file managers become paths', () => {
  const original = path.join(os.tmpdir(), 'a b.zip');
  const [action] = parseCliArgs(['BT2-RAR.exe', pathToFileURL(original).href], packaged);
  assert.strictEqual(action.paths[0], original);
});

test('empty and flag-only arguments produce no actions', () => {
  assert.deepStrictEqual(parseCliArgs(['BT2-RAR.exe'], packaged), []);
  assert.deepStrictEqual(parseCliArgs(['BT2-RAR.exe', '--extract'], packaged), []);
});

console.log(`\nResult: ${passed} passed, 0 failed`);
