'use strict';

const { fileURLToPath } = require('node:url');

/**
 * Parses command line actions used by Explorer / Finder / file manager
 * integration. Every flag is independent:
 *
 *   BT2-RAR.exe --extract "file.zip"
 *   BT2-RAR.exe --compress "file.txt" "folder"
 *   BT2-RAR.exe --open "file.rar"
 *   BT2-RAR.exe --send-to "file.zip"
 *
 * Paths without a flag are treated as --open.
 */
function parseCliArgs(argv, options = {}) {
  const { packaged = false } = options;
  const args = (Array.isArray(argv) ? argv : []).slice(packaged ? 1 : 2);
  const actions = [];
  let current = null;

  const startAction = (type) => {
    current = { type, paths: [] };
    actions.push(current);
  };
  const finishAction = () => {
    if (current && current.paths.length === 0) actions.pop();
    current = null;
  };

  for (const arg of args) {
    if (typeof arg !== 'string' || !arg) continue;

    if (arg === '--extract' || arg === '--compress' || arg === '--open' || arg === '--send-to') {
      finishAction();
      startAction(arg === '--extract' ? 'extract' : arg === '--compress' ? 'compress' : 'open');
      continue;
    }
    // Ignore Chromium / Electron switches such as --no-sandbox.
    if (arg.startsWith('--')) continue;

    let filePath = arg;
    // Linux file managers commonly pass file:// URLs.
    if (/^file:\/\//i.test(filePath)) {
      try {
        filePath = fileURLToPath(filePath);
      } catch {
        continue;
      }
    }

    if (!current) startAction('open');
    current.paths.push(filePath);
  }

  finishAction();
  return actions;
}

module.exports = { parseCliArgs };
