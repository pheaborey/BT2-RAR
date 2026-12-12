'use strict';

/**
 * Headless smoke test for the renderer and the CLI actions used by the
 * Explorer / Finder integration.
 * Run with: npm run smoke
 */

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');

const errors = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

ipcMain.handle('app:info', async () => ({
  name: 'BT2-RAR',
  version: '1.0.0',
  platform: process.platform,
  developer: 'Mr. PHEA BOREY',
  phone: '069 563 236'
}));
ipcMain.handle('app:capabilities', async () => ({
  platform: process.platform,
  rarCreate: false,
  rarExtract: false,
  extractFormats: ['zip', 'rar', 'tar'],
  compressFormats: ['zip', 'tar', 'tar.gz']
}));
ipcMain.handle('archive:list', async () => ({
  ok: true,
  format: 'ZIP',
  archiveSize: 2048,
  entries: [
    { name: 'docs/hello.txt', isDir: false, size: 12, packedSize: 12, modified: '', encrypted: false, crc: '' },
    { name: 'docs/khmer.txt', isDir: false, size: 20, packedSize: 20, modified: '', encrypted: true, crc: '' }
  ],
  hasEncryptedEntries: true
}));
ipcMain.handle('archive:testPassword', async () => ({ ok: true }));
ipcMain.handle('fs:kind', async () => 'file');
ipcMain.handle('archive:previewEntry', async (_event, { entryName }) => ({
  ok: true,
  kind: 'text',
  name: entryName.split('/').pop(),
  entryName,
  size: 12,
  content: 'Hello from inside the archive!',
  truncated: false,
  extractedPath: 'C:\\temp\\hello.txt'
}));
ipcMain.handle('archive:openEntry', async () => ({ ok: true, extractedPath: 'C:\\temp\\hello.txt' }));

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    show: false,
    width: 1200,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, '../src/preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  window.webContents.on('console-message', (...args) => {
    const first = args[0];
    if (first && typeof first === 'object' && 'level' in first) {
      if (String(first.level) === 'error') errors.push(first.message);
    } else if (args[1] === 3) {
      errors.push(args[2]);
    }
  });
  window.webContents.on('preload-error', (_event, preloadPath, error) => {
    errors.push(`preload error in ${preloadPath}: ${error.message}`);
  });
  window.webContents.on('did-fail-load', (_event, code, description) => {
    errors.push(`load failed (${code}): ${description}`);
  });

  try {
    await window.loadFile(path.join(__dirname, '../src/renderer/index.html'));
    await wait(600);

    const initial = await window.webContents.executeJavaScript(`({
      bridge: Boolean(window.bt2),
      i18n: Boolean(window.BT2I18N),
      title: document.title,
      tabs: document.querySelectorAll('.tab').length,
      theme: document.documentElement.dataset.theme
    })`);

    // "Extract with BT2-RAR" right-click action.
    window.webContents.send('cli:action', { type: 'extract', paths: ['C:\\demo\\sample.zip'] });
    await wait(400);
    const afterExtract = await window.webContents.executeJavaScript(`({
      workspaceVisible: !document.querySelector('#extractWorkspace').classList.contains('hidden'),
      dropzoneHidden: document.querySelector('#extractDropzone').classList.contains('hidden'),
      entryRows: document.querySelectorAll('#entryList .entry-row').length,
      archiveName: document.querySelector('#archiveName').textContent
    })`);

    // View a file inside the archive.
    await window.webContents.executeJavaScript(
      `document.querySelector('#entryList .entry-row .entry-action-btn').click();`
    );
    await wait(300);
    const afterPreview = await window.webContents.executeJavaScript(`({
      modalVisible: !document.querySelector('#previewModal').classList.contains('hidden'),
      text: document.querySelector('.preview-text')?.textContent || '',
      title: document.querySelector('#previewTitle').textContent
    })`);
    const afterPreviewClose = await window.webContents.executeJavaScript(`
      document.querySelector('#closePreviewBtn').click();
      ({
        modalHidden: document.querySelector('#previewModal').classList.contains('hidden'),
        bodyCleared: document.querySelector('#previewBody').children.length === 0
      })
    `);

    // Clear button resets the Extract tab.
    const afterClear = await window.webContents.executeJavaScript(`
      document.querySelector('#extractPassword').value = 'secret';
      document.querySelector('#clearArchiveBtn').click();
      ({
        workspaceHidden: document.querySelector('#extractWorkspace').classList.contains('hidden'),
        dropzoneVisible: !document.querySelector('#extractDropzone').classList.contains('hidden'),
        password: document.querySelector('#extractPassword').value
      })
    `);

    // "Open with BT2-RAR" on a RAR opens it in Extract.
    window.webContents.send('cli:action', { type: 'open', paths: ['C:\\demo\\again.rar'] });
    await wait(350);
    const afterOpen = await window.webContents.executeJavaScript(`({
      archiveName: document.querySelector('#archiveName').textContent,
      workspaceVisible: !document.querySelector('#extractWorkspace').classList.contains('hidden')
    })`);

    // "Compress with BT2-RAR" adds independent items.
    window.webContents.send('cli:action', { type: 'compress', paths: ['C:\\demo\\a.txt', 'C:\\demo\\b.txt'] });
    await wait(400);
    const afterCompress = await window.webContents.executeJavaScript(`({
      compressVisible: !document.querySelector('#panel-compress').classList.contains('hidden'),
      itemCount: document.querySelectorAll('#compressItems .entry-row').length,
      countPill: document.querySelector('#compressCount').textContent
    })`);

    // Bilingual UI still switches.
    const afterLanguage = await window.webContents.executeJavaScript(`
      document.querySelector('[data-lang="km"]').click();
      ({
        lang: document.documentElement.lang,
        heading: document.querySelector('[data-i18n="itemsToCompress"]').textContent
      })
    `);

    console.log('INITIAL', JSON.stringify(initial));
    console.log('EXTRACT', JSON.stringify(afterExtract));
    console.log('PREVIEW', JSON.stringify(afterPreview));
    console.log('PREVIEW CLOSE', JSON.stringify(afterPreviewClose));
    console.log('CLEAR', JSON.stringify(afterClear));
    console.log('OPEN', JSON.stringify(afterOpen));
    console.log('COMPRESS', JSON.stringify(afterCompress));
    console.log('LANGUAGE', JSON.stringify(afterLanguage));

    if (!initial.bridge) errors.push('preload bridge missing');
    if (!initial.i18n) errors.push('i18n missing');
    if (initial.tabs !== 2) errors.push('expected 2 tabs');
    if (!afterExtract.workspaceVisible) errors.push('extract action did not open the workspace');
    if (!afterExtract.dropzoneHidden) errors.push('dropzone should hide when an archive is loaded');
    if (afterExtract.entryRows !== 2) errors.push('expected 2 archive entries');
    if (afterExtract.archiveName !== 'sample.zip') errors.push('unexpected archive name');
    if (!afterPreview.modalVisible) errors.push('preview modal did not open');
    if (afterPreview.text !== 'Hello from inside the archive!') errors.push('preview content is wrong');
    if (afterPreview.title !== 'hello.txt') errors.push('preview title is wrong');
    if (!afterPreviewClose.modalHidden) errors.push('preview modal did not close');
    if (!afterPreviewClose.bodyCleared) errors.push('preview body was not cleared');
    if (!afterClear.workspaceHidden) errors.push('clear did not hide the workspace');
    if (!afterClear.dropzoneVisible) errors.push('clear did not restore the dropzone');
    if (afterClear.password !== '') errors.push('clear did not empty the password');
    if (afterOpen.archiveName !== 'again.rar') errors.push('open action did not load the RAR');
    if (!afterOpen.workspaceVisible) errors.push('open action did not show the workspace');
    if (!afterCompress.compressVisible) errors.push('compress action did not switch tabs');
    if (afterCompress.itemCount !== 2) errors.push('compress action did not add 2 items');
    if (afterCompress.countPill !== '2') errors.push('compress counter is wrong');
    if (afterLanguage.lang !== 'km') errors.push('Khmer language did not apply');
  } catch (error) {
    errors.push(error.message);
  }

  if (errors.length) {
    console.error('SMOKE TEST FAILED');
    for (const error of errors) console.error(' -', error);
    app.exit(1);
  } else {
    console.log('SMOKE TEST PASSED');
    app.exit(0);
  }
});
