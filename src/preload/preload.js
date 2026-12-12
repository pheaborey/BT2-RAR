'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld('bt2', {
  platform: process.platform,

  // Dialogs
  openArchiveDialog: () => invoke('dialog:openArchive'),
  openFilesDialog: () => invoke('dialog:openFiles'),
  openFolderDialog: () => invoke('dialog:openFolder'),
  chooseDirectory: (defaultPath) => invoke('dialog:chooseDirectory', defaultPath),
  saveArchiveDialog: (options) => invoke('dialog:saveArchive', options),
  confirmDialog: (options) => invoke('dialog:confirm', options),

  // Archive operations
  listArchive: (filePath, password) => invoke('archive:list', { filePath, password }),
  testPassword: (filePath, password) => invoke('archive:testPassword', { filePath, password }),
  extractArchive: (payload) => invoke('archive:extract', payload),
  compressArchive: (payload) => invoke('archive:compress', payload),
  cancelJob: (jobId) => invoke('archive:cancel', { jobId }),
  previewEntry: (payload) => invoke('archive:previewEntry', payload),
  openEntry: (payload) => invoke('archive:openEntry', payload),

  // App / system
  getCapabilities: () => invoke('app:capabilities'),
  getAppInfo: () => invoke('app:info'),
  pathExists: (target) => invoke('fs:exists', target),
  getPathKind: (target) => invoke('fs:kind', target),
  showItemInFolder: (target) => invoke('shell:showItem', target),
  openPath: (target) => invoke('shell:openPath', target),
  getPathForFile: (file) => webUtils.getPathForFile(file),

  // Progress events from background jobs
  onProgress: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('archive:progress', listener);
    return () => ipcRenderer.removeListener('archive:progress', listener);
  },

  // Actions launched from Explorer / Finder / a file manager
  onCliAction: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('cli:action', listener);
    return () => ipcRenderer.removeListener('cli:action', listener);
  }
});
