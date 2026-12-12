'use strict';

/**
 * Verifies the reg.exe layer against a throwaway HKCU sandbox key.
 * Run with: npm test
 */

const assert = require('node:assert');
const { applyPlan, keyExists, removePlan, runReg } = require('../src/main/windows-registry');

const ROOT = 'HKCU\\Software\\BT2-RAR-Test';
const plan = {
  entries: [
    {
      key: `${ROOT}\\Open`,
      defaultValue: 'Open with BT2-RAR',
      values: { Icon: 'C:\\Program Files\\BT2-RAR\\BT2-RAR.exe' }
    },
    {
      key: `${ROOT}\\Open\\command`,
      defaultValue: '"C:\\Program Files\\BT2-RAR\\BT2-RAR.exe" --open "%1"',
      values: {}
    }
  ]
};

async function main() {
  await removePlan(plan); // clean up leftovers from a previous failed run
  await applyPlan(plan);

  assert.strictEqual(await keyExists(`${ROOT}\\Open`), true);
  assert.strictEqual(await keyExists(`${ROOT}\\Open\\command`), true);

  const command = await runReg(['query', `${ROOT}\\Open\\command`, '/ve']);
  assert.ok(command.includes('--open'), 'command value was not written');
  const icon = await runReg(['query', `${ROOT}\\Open`, '/v', 'Icon']);
  assert.ok(icon.includes('BT2-RAR.exe'), 'icon value was not written');

  await removePlan(plan);
  assert.strictEqual(await keyExists(`${ROOT}\\Open`), false);

  console.log('PASS  registry entries written and removed');
  console.log('\nResult: 1 passed, 0 failed');
}

main().catch((error) => {
  console.error('FAIL  registry sandbox test');
  console.error(error.message);
  process.exitCode = 1;
});
