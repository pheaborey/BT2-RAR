'use strict';

/**
 * Pure description of the Windows Explorer context menu entries.
 * Keeping this separate from Electron makes it testable without a GUI.
 */

const path = require('node:path');

const CLASSES = 'HKCU\\Software\\Classes';
const ARCHIVE_EXTENSIONS = ['zip', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'tbz2', 'xz', 'txz', '7z'];
const SHORTCUT_NAME = 'BT2-RAR.lnk';

const quote = (value) => `"${value}"`;

function buildLaunchCommand({ exePath, appPath, packaged, flag, placeholder = '%1' }) {
  const parts = [quote(exePath)];
  if (!packaged) parts.push(quote(appPath));
  parts.push(flag, quote(placeholder));
  return parts.join(' ');
}

function buildIntegrationPlan({ exePath, appPath, packaged, appDataPath }) {
  const entries = [];

  const addVerb = (key, label, flag, placeholder = '%1') => {
    entries.push({ key, defaultValue: label, values: { Icon: exePath } });
    entries.push({
      key: `${key}\\command`,
      defaultValue: buildLaunchCommand({ exePath, appPath, packaged, flag, placeholder }),
      values: {}
    });
  };

  // Each verb is registered on its own, so every action works independently.
  addVerb(`${CLASSES}\\*\\shell\\BT2-RAR.Open`, 'Open with BT2-RAR', '--open');
  addVerb(`${CLASSES}\\*\\shell\\BT2-RAR.Compress`, 'Compress with BT2-RAR', '--compress');
  addVerb(`${CLASSES}\\Directory\\shell\\BT2-RAR.Compress`, 'Compress with BT2-RAR', '--compress');
  addVerb(
    `${CLASSES}\\Directory\\Background\\shell\\BT2-RAR.Compress`,
    'Compress folder with BT2-RAR',
    '--compress',
    '%V'
  );

  for (const extension of ARCHIVE_EXTENSIONS) {
    addVerb(
      `${CLASSES}\\SystemFileAssociations\\.${extension}\\shell\\BT2-RAR.Extract`,
      'Extract with BT2-RAR',
      '--extract'
    );
  }

  return {
    entries,
    sendTo: {
      path: path.join(appDataPath, 'Microsoft', 'Windows', 'SendTo', SHORTCUT_NAME),
      options: {
        target: exePath,
        args: `${packaged ? '' : `${quote(appPath)} `}--send-to`,
        cwd: packaged ? path.dirname(exePath) : appPath,
        description: 'Send to BT2-RAR',
        icon: exePath,
        iconIndex: 0
      }
    }
  };
}

module.exports = {
  ARCHIVE_EXTENSIONS,
  CLASSES,
  SHORTCUT_NAME,
  buildIntegrationPlan,
  buildLaunchCommand
};
