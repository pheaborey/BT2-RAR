'use strict';

/**
 * Windows Explorer integration: "Open with", "Send to", "Compress with" and
 * "Extract with" entries are written to the per-user registry (HKCU), so no
 * administrator rights are required.
 */

const { app, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { buildIntegrationPlan } = require('./shell-plan');
const registry = require('./windows-registry');

function currentContext() {
  return {
    exePath: process.execPath,
    appPath: app.getAppPath(),
    packaged: app.isPackaged,
    appDataPath: app.getPath('appData')
  };
}

async function installShellIntegration() {
  if (process.platform !== 'win32') {
    return { ok: false, supported: false, error: 'Explorer integration is currently available on Windows.' };
  }

  const plan = buildIntegrationPlan(currentContext());
  await registry.applyPlan(plan);

  fs.mkdirSync(path.dirname(plan.sendTo.path), { recursive: true });
  const shortcutCreated = shell.writeShortcutLink(plan.sendTo.path, 'create', plan.sendTo.options);

  return { ok: true, supported: true, entries: plan.entries.length, sendTo: Boolean(shortcutCreated) };
}

async function removeShellIntegration() {
  if (process.platform !== 'win32') return { ok: false, supported: false };

  const plan = buildIntegrationPlan(currentContext());
  await registry.removePlan(plan);
  fs.rmSync(plan.sendTo.path, { force: true });

  return { ok: true, supported: true };
}

async function getShellIntegrationStatus() {
  if (process.platform !== 'win32') {
    return { supported: false, installed: false, platform: process.platform };
  }

  const plan = buildIntegrationPlan(currentContext());
  const keys = [
    'HKCU\\Software\\Classes\\*\\shell\\BT2-RAR.Open',
    'HKCU\\Software\\Classes\\*\\shell\\BT2-RAR.Compress',
    'HKCU\\Software\\Classes\\SystemFileAssociations\\.zip\\shell\\BT2-RAR.Extract'
  ];
  const results = [];
  for (const key of keys) results.push(await registry.keyExists(key));
  const sendTo = fs.existsSync(plan.sendTo.path);

  return {
    supported: true,
    platform: 'win32',
    installed: results.every(Boolean) && sendTo,
    open: results[0],
    compress: results[1],
    extract: results[2],
    sendTo
  };
}

module.exports = {
  getShellIntegrationStatus,
  installShellIntegration,
  removeShellIntegration
};
