'use strict';

const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const service = require('./archive-service');
const { parseCliArgs } = require('./cli');
const { buildPreview } = require('./preview');
const shellIntegration = require('./shell-integration');

const jobs = new Map();
const previewTempDirs = new Set();
const pendingCliActions = [];
let rendererReady = false;
let mainWindow = null;

function createPreviewTempDir() {
  const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'bt2rar-view-'));
  previewTempDirs.add(dir);
  return dir;
}

function dispatchCliActions(actions) {
  if (!actions || actions.length === 0) return;
  if (!mainWindow || mainWindow.webContents.isDestroyed() || !rendererReady) {
    pendingCliActions.push(...actions);
    return;
  }
  for (const action of actions) mainWindow.webContents.send('cli:action', action);
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function flushCliActions() {
  if (!mainWindow || mainWindow.webContents.isDestroyed()) return;
  rendererReady = true;
  while (pendingCliActions.length > 0) {
    mainWindow.webContents.send('cli:action', pendingCliActions.shift());
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1160,
    height: 840,
    minWidth: 920,
    minHeight: 660,
    show: false,
    title: 'BT2-RAR',
    backgroundColor: '#eef5ef',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '../../assets/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  rendererReady = false;
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('did-finish-load', flushCliActions);

  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
}

function windowFromEvent(event) {
  return BrowserWindow.fromWebContents(event.sender) || mainWindow;
}

function registerIpc() {
  ipcMain.handle('dialog:openArchive', async (event) => {
    const result = await dialog.showOpenDialog(windowFromEvent(event), {
      title: 'Open archive',
      properties: ['openFile'],
      filters: [
        { name: 'Archives', extensions: ['zip', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'tbz2', 'xz', 'txz', '7z'] },
        { name: 'All files', extensions: ['*'] }
      ]
    });
    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('dialog:openFiles', async (event) => {
    const result = await dialog.showOpenDialog(windowFromEvent(event), {
      title: 'Add files',
      properties: ['openFile', 'multiSelections']
    });
    return result.canceled ? [] : result.filePaths;
  });

  ipcMain.handle('dialog:openFolder', async (event) => {
    const result = await dialog.showOpenDialog(windowFromEvent(event), {
      title: 'Add folder',
      properties: ['openDirectory', 'multiSelections']
    });
    return result.canceled ? [] : result.filePaths;
  });

  ipcMain.handle('dialog:chooseDirectory', async (event, defaultPath) => {
    const result = await dialog.showOpenDialog(windowFromEvent(event), {
      title: 'Choose destination folder',
      defaultPath: defaultPath || app.getPath('downloads'),
      properties: ['openDirectory', 'createDirectory']
    });
    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('dialog:saveArchive', async (event, options = {}) => {
    const filtersByFormat = {
      zip: [{ name: 'ZIP archive', extensions: ['zip'] }],
      rar: [{ name: 'RAR archive', extensions: ['rar'] }],
      tar: [{ name: 'TAR archive', extensions: ['tar'] }],
      'tar.gz': [{ name: 'TAR.GZ archive', extensions: ['tar.gz', 'tgz'] }]
    };
    const result = await dialog.showSaveDialog(windowFromEvent(event), {
      title: 'Save archive as',
      defaultPath: options.defaultPath,
      filters: filtersByFormat[options.format] || [{ name: 'All files', extensions: ['*'] }]
    });
    return result.canceled ? null : result.filePath;
  });

  ipcMain.handle('dialog:confirm', async (event, options = {}) => {
    const result = await dialog.showMessageBox(windowFromEvent(event), {
      type: 'warning',
      title: options.title || 'BT2-RAR',
      message: options.message || '',
      detail: options.detail || '',
      buttons: [options.confirmLabel || 'Continue', options.cancelLabel || 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      noLink: true
    });
    return result.response === 0;
  });

  ipcMain.handle('fs:exists', async (_event, target) => {
    try {
      await fs.promises.access(target);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('fs:kind', async (_event, target) => {
    try {
      const stat = await fs.promises.stat(target);
      return stat.isDirectory() ? 'directory' : 'file';
    } catch {
      return 'unknown';
    }
  });

  ipcMain.handle('shell:showItem', (_event, target) => {
    shell.showItemInFolder(target);
    return true;
  });

  ipcMain.handle('shell:openPath', async (_event, target) => shell.openPath(target));

  ipcMain.handle('archive:list', async (_event, { filePath, password }) => service.listArchive(filePath, password));

  ipcMain.handle('archive:testPassword', async (_event, { filePath, password }) =>
    service.testArchivePassword(filePath, password)
  );

  ipcMain.handle('archive:extract', async (event, payload = {}) => {
    const { jobId, filePath, destination, password } = payload;
    if (!jobId || !filePath || !destination) return { ok: false, error: 'Missing extraction details.' };
    const controller = new AbortController();
    jobs.set(jobId, controller);
    try {
      return await service.extractArchive(filePath, destination, password, {
        signal: controller.signal,
        onProgress: (progress) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('archive:progress', { jobId, ...progress });
          }
        }
      });
    } finally {
      jobs.delete(jobId);
    }
  });

  ipcMain.handle('archive:compress', async (event, payload = {}) => {
    const { jobId, format, outputPath, inputs, password } = payload;
    if (!jobId || !format || !outputPath || !Array.isArray(inputs) || inputs.length === 0) {
      return { ok: false, error: 'Missing compression details.' };
    }
    const controller = new AbortController();
    jobs.set(jobId, controller);
    try {
      return await service.compressArchive({
        format,
        outputPath,
        inputs,
        password,
        signal: controller.signal,
        onProgress: (progress) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('archive:progress', { jobId, ...progress });
          }
        }
      });
    } finally {
      jobs.delete(jobId);
    }
  });

  ipcMain.handle('archive:cancel', (_event, { jobId }) => {
    const controller = jobs.get(jobId);
    if (!controller) return false;
    controller.abort();
    return true;
  });

  ipcMain.handle('archive:previewEntry', async (_event, payload = {}) => {
    const { filePath, entryName, password } = payload;
    if (!filePath || !entryName) return { ok: false, error: 'Missing file details.' };
    const destination = createPreviewTempDir();
    const extracted = await service.extractEntry(filePath, entryName, destination, password);
    if (!extracted.ok) return extracted;
    try {
      return await buildPreview(extracted.extractedPath, entryName);
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('archive:openEntry', async (_event, payload = {}) => {
    const { filePath, entryName, password } = payload;
    if (!filePath || !entryName) return { ok: false, error: 'Missing file details.' };
    const destination = createPreviewTempDir();
    const extracted = await service.extractEntry(filePath, entryName, destination, password);
    if (!extracted.ok) return extracted;
    const openError = await shell.openPath(extracted.extractedPath);
    if (openError) return { ok: false, error: openError, extractedPath: extracted.extractedPath };
    return { ok: true, extractedPath: extracted.extractedPath };
  });

  ipcMain.handle('app:capabilities', async () => service.getCapabilities());

  ipcMain.handle('app:info', async () => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform,
    developer: 'Mr. PHEA BOREY',
    phone: '069 563 236'
  }));
}

const hasLock = app.requestSingleInstanceLock();
if (!hasLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    dispatchCliActions(parseCliArgs(argv, { packaged: app.isPackaged }));
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    dispatchCliActions([{ type: 'open', paths: [filePath] }]);
  });

  app.whenReady().then(() => {
    registerIpc();
    createWindow();
    dispatchCliActions(parseCliArgs(process.argv, { packaged: app.isPackaged }));

    if (process.platform === 'win32' && app.isPackaged) {
      shellIntegration
        .installShellIntegration()
        .catch((error) => console.error('Failed to install Explorer integration:', error));
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  for (const controller of jobs.values()) controller.abort();
  jobs.clear();

  for (const dir of previewTempDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
  previewTempDirs.clear();
});
