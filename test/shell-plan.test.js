'use strict';

const assert = require('node:assert');
const { ARCHIVE_EXTENSIONS, buildIntegrationPlan, buildLaunchCommand } = require('../src/main/shell-plan');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS  ${name}`);
}

const plan = buildIntegrationPlan({
  exePath: 'C:\\Program Files\\BT2-RAR\\BT2-RAR.exe',
  appPath: 'C:\\app',
  packaged: true,
  appDataPath: 'C:\\Users\\Test\\AppData\\Roaming'
});

function find(suffix) {
  const entry = plan.entries.find((candidate) => candidate.key.endsWith(suffix));
  assert.ok(entry, `missing registry entry ${suffix}`);
  return entry;
}

test('open-with verb is independent', () => {
  assert.strictEqual(
    find('*\\shell\\BT2-RAR.Open\\command').defaultValue,
    '"C:\\Program Files\\BT2-RAR\\BT2-RAR.exe" --open "%1"'
  );
});

test('compress verb works for files and folders', () => {
  assert.strictEqual(
    find('*\\shell\\BT2-RAR.Compress\\command').defaultValue,
    '"C:\\Program Files\\BT2-RAR\\BT2-RAR.exe" --compress "%1"'
  );
  assert.ok(find('Directory\\shell\\BT2-RAR.Compress\\command'));
  assert.strictEqual(
    find('Directory\\Background\\shell\\BT2-RAR.Compress\\command').defaultValue,
    '"C:\\Program Files\\BT2-RAR\\BT2-RAR.exe" --compress "%V"'
  );
});

test('extract verb is registered for every archive extension', () => {
  for (const extension of ARCHIVE_EXTENSIONS) {
    const entry = find(`SystemFileAssociations\\.${extension}\\shell\\BT2-RAR.Extract\\command`);
    assert.strictEqual(
      entry.defaultValue,
      '"C:\\Program Files\\BT2-RAR\\BT2-RAR.exe" --extract "%1"'
    );
  }
});

test('send-to shortcut is planned', () => {
  assert.strictEqual(plan.sendTo.path, 'C:\\Users\\Test\\AppData\\Roaming\\Microsoft\\Windows\\SendTo\\BT2-RAR.lnk');
  assert.strictEqual(plan.sendTo.options.target, 'C:\\Program Files\\BT2-RAR\\BT2-RAR.exe');
  assert.strictEqual(plan.sendTo.options.args, '--send-to');
});

test('development launch keeps the app directory', () => {
  const command = buildLaunchCommand({
    exePath: 'C:\\dev\\electron.exe',
    appPath: 'D:\\AI Projects\\BT2-RAR',
    packaged: false,
    flag: '--extract'
  });
  assert.strictEqual(command, '"C:\\dev\\electron.exe" "D:\\AI Projects\\BT2-RAR" --extract "%1"');
});

console.log(`\nResult: ${passed} passed, 0 failed`);
