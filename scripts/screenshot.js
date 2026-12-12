'use strict';

/**
 * Captures UI previews from a hidden Electron window.
 * Run with: npm run preview
 * Images are written to build/preview-*.png
 */

const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

ipcMain.handle('app:info', async () => ({
  name: 'BT2-RAR',
  version: '1.0.0',
  platform: process.platform,
  developer: 'Mr. PHEA BOREY',
  phone: '069 563 236'
}));
ipcMain.handle('app:capabilities', async () => ({
  platform: process.platform,
  rarCreate: true,
  rarExtract: true,
  extractFormats: ['zip', 'rar', 'tar'],
  compressFormats: ['zip', 'tar', 'tar.gz', 'rar']
}));
ipcMain.handle('archive:list', async () => ({
  ok: true,
  format: 'ZIP',
  archiveSize: 2048,
  entries: [
    { name: 'docs/hello.txt', isDir: false, size: 12, packedSize: 12, modified: '', encrypted: false, crc: '' },
    { name: 'docs/khmer.txt', isDir: false, size: 20, packedSize: 20, modified: '', encrypted: true, crc: '' },
    { name: 'docs/images', isDir: true, size: 0, packedSize: 0, modified: '', encrypted: false, crc: '' },
    { name: 'docs/images/logo.png', isDir: false, size: 4096, packedSize: 3900, modified: '', encrypted: false, crc: '' }
  ],
  hasEncryptedEntries: true
}));
ipcMain.handle('archive:previewEntry', async (_event, { entryName }) => ({
  ok: true,
  kind: 'text',
  name: entryName.split('/').pop(),
  entryName,
  size: 128,
  content: 'Hello from inside the archive!\n\nThis is a text preview rendered by BT2-RAR.\nKhmer: សួស្តីពិភពលោក',
  truncated: false,
  extractedPath: 'C:\\temp\\hello.txt'
}));
ipcMain.handle('archive:openEntry', async () => ({ ok: true, extractedPath: 'C:\\temp\\hello.txt' }));
ipcMain.handle('fs:kind', async () => 'file');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    show: false,
    width: 1160,
    height: 840,
    webPreferences: {
      preload: path.join(__dirname, '../src/preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  await window.loadFile(path.join(__dirname, '../src/renderer/index.html'));
  await wait(900);

  const buildDir = path.join(__dirname, '../build');
  fs.mkdirSync(buildDir, { recursive: true });

  const capture = async (name) => {
    const image = await window.webContents.capturePage();
    fs.writeFileSync(path.join(buildDir, `preview-${name}.png`), image.toPNG());
    console.log(`captured build/preview-${name}.png`);
  };

  await window.webContents.executeJavaScript(`document.querySelector('[data-lang="en"]').click();`);
  await wait(300);
  await capture('en-extract');

  await window.webContents.executeJavaScript(`document.querySelector('[data-lang="km"]').click();`);
  await wait(400);
  await capture('km-extract');

  await window.webContents.executeJavaScript(`document.querySelector('[data-lang="en"]').click();`);
  window.webContents.send('cli:action', { type: 'extract', paths: ['C:\\demo\\sample.zip'] });
  await wait(600);
  await capture('en-extract-loaded');

  await window.webContents.executeJavaScript(
    `document.querySelector('#entryList .entry-row .entry-action-btn').click();`
  );
  await wait(500);
  await capture('en-preview');
  await window.webContents.executeJavaScript(`document.querySelector('#closePreviewBtn').click();`);

  window.webContents.send('cli:action', { type: 'compress', paths: ['C:\\demo\\a.txt', 'C:\\demo\\b.txt'] });
  await wait(500);
  await capture('en-compress');

  app.exit(0);
});
