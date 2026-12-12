'use strict';

/**
 * Thin wrapper around reg.exe. Kept free of Electron so it can be tested
 * directly with a sandbox registry key.
 */

const { execFile } = require('node:child_process');

function runReg(args) {
  return new Promise((resolve, reject) => {
    execFile('reg.exe', args, { windowsHide: true }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(String(stderr || stdout || error.message).trim()));
      } else {
        resolve(stdout);
      }
    });
  });
}

async function writeEntry(entry) {
  await runReg(['add', entry.key, '/ve', '/t', 'REG_SZ', '/d', entry.defaultValue, '/f']);
  for (const [name, value] of Object.entries(entry.values || {})) {
    await runReg(['add', entry.key, '/v', name, '/t', 'REG_SZ', '/d', value, '/f']);
  }
}

async function applyPlan(plan) {
  for (const entry of plan.entries) await writeEntry(entry);
}

async function removePlan(plan) {
  const keys = [...new Set(plan.entries.map((entry) => entry.key))].sort((a, b) => b.length - a.length);
  for (const key of keys) {
    await runReg(['delete', key, '/f']).catch(() => {});
  }
}

async function keyExists(key) {
  try {
    await runReg(['query', key]);
    return true;
  } catch {
    return false;
  }
}

module.exports = { applyPlan, keyExists, removePlan, runReg, writeEntry };
