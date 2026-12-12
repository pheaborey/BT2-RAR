'use strict';

(() => {
  const api = window.bt2;
  const { t, applyLanguage } = window.BT2I18N;
  const SEP = api && api.platform === 'win32' ? '\\' : '/';
  const MAX_VISIBLE_ENTRIES = 400;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const state = {
    lang: 'en',
    theme: 'light',
    capabilities: { rarCreate: false },
    archive: null,
    compressItems: [],
    format: 'zip',
    outputPath: '',
    outputCustom: false,
    activeJob: null,
    activeJobKind: null,
    extractBusy: false,
    compressBusy: false,
    entryBusy: false,
    progressMax: { extract: 0, compress: 0 }
  };

  let previewState = null;

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */

  function basename(filePath) {
    const value = String(filePath || '');
    const parts = value.split(/[\\/]/);
    return parts[parts.length - 1] || value;
  }

  function dirname(filePath) {
    const value = String(filePath || '');
    const index = Math.max(value.lastIndexOf('/'), value.lastIndexOf('\\'));
    if (index < 0) return '';
    if (index === 0) return value[0];
    const dir = value.slice(0, index);
    return /^[A-Za-z]:$/.test(dir) ? dir + SEP : dir;
  }

  function joinPath(dir, name) {
    if (!dir) return name;
    const last = dir[dir.length - 1];
    if (last === '/' || last === '\\') return dir + name;
    return dir + SEP + name;
  }

  const ARCHIVE_EXTENSIONS = ['tar.gz', 'tar.bz2', 'tar.xz', 'tgz', 'tbz2', 'txz', 'zip', 'rar', 'tar', '7z', 'gz', 'bz2', 'xz'];

  function stripKnownArchiveExtension(name) {
    const lower = name.toLowerCase();
    for (const ext of ARCHIVE_EXTENSIONS) {
      if (lower.endsWith(`.${ext}`)) return name.slice(0, -(ext.length + 1));
    }
    return name;
  }

  function formatBytes(value) {
    const bytes = Number(value) || 0;
    if (bytes < 1024) return `${bytes} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let size = bytes;
    let unit = -1;
    do {
      size /= 1024;
      unit += 1;
    } while (size >= 1024 && unit < units.length - 1);
    return `${size >= 10 ? size.toFixed(0) : size.toFixed(1)} ${units[unit]}`;
  }

  function formatExtension(format) {
    return format === 'tar.gz' ? 'tar.gz' : format;
  }

  function formatLabelFromName(name) {
    const lower = String(name || '').toLowerCase();
    if (lower.endsWith('.tar.gz')) return 'TAR.GZ';
    const dot = lower.lastIndexOf('.');
    return dot >= 0 ? lower.slice(dot + 1).toUpperCase() : t('archive');
  }

  function isTarFormat(format = state.format) {
    return format === 'tar' || format === 'tar.gz';
  }

  function makeIcon(id, className = 'icon') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', className);
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#${id}`);
    svg.appendChild(use);
    return svg;
  }

  function makeJobId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return `job-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  /* ------------------------------------------------------------------ */
  /* Theme & language                                                    */
  /* ------------------------------------------------------------------ */

  function detectLanguage() {
    try {
      const stored = localStorage.getItem('bt2.lang');
      if (stored === 'en' || stored === 'km') return stored;
    } catch {
      /* ignore */
    }
    return String(navigator.language || '').toLowerCase().startsWith('km') ? 'km' : 'en';
  }

  function detectTheme() {
    try {
      const stored = localStorage.getItem('bt2.theme');
      if (stored === 'light' || stored === 'dark') return stored;
    } catch {
      /* ignore */
    }
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function setTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = state.theme;
    const toggle = $('#themeToggle');
    if (toggle) toggle.setAttribute('aria-label', t(state.theme === 'dark' ? 'themeLight' : 'themeDark'));
    try {
      localStorage.setItem('bt2.theme', state.theme);
    } catch {
      /* ignore */
    }
  }

  function setLanguage(lang) {
    state.lang = applyLanguage(lang);
    $$('.lang-switch button').forEach((button) => {
      button.classList.toggle('active', button.dataset.lang === state.lang);
    });
    setTheme(state.theme);
    refreshFormatButtons();
    updateExtractHint();
    updatePasswordMatchHint();
    renderArchive();
    renderCompressItems();
    refreshBusyLabels();
  }

  /* ------------------------------------------------------------------ */
  /* Toasts                                                              */
  /* ------------------------------------------------------------------ */

  function toast(message, type = 'info', action = null) {
    const stack = $('#toastStack');
    if (!stack) return;
    const iconId = type === 'success' ? 'i-check' : type === 'error' ? 'i-alert' : 'i-info';
    const element = document.createElement('div');
    element.className = `toast ${type}`;
    element.innerHTML = `
      <svg class="icon toast-icon"><use href="#${iconId}"></use></svg>
      <div class="toast-body"><span class="toast-message"></span></div>
      <button class="toast-close" type="button"><svg class="icon"><use href="#i-x"></use></svg></button>
    `;
    element.querySelector('.toast-message').textContent = message;

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      clearTimeout(timer);
      element.classList.add('leaving');
      setTimeout(() => element.remove(), 240);
    };
    const timer = setTimeout(dismiss, 6500);

    element.querySelector('.toast-close').addEventListener('click', dismiss);
    if (action && typeof action.onClick === 'function') {
      const actionButton = document.createElement('button');
      actionButton.type = 'button';
      actionButton.className = 'toast-action';
      actionButton.textContent = action.label;
      actionButton.addEventListener('click', () => {
        action.onClick();
        dismiss();
      });
      element.querySelector('.toast-body').appendChild(actionButton);
    }
    stack.appendChild(element);
  }

  /* ------------------------------------------------------------------ */
  /* Tabs                                                                */
  /* ------------------------------------------------------------------ */

  function switchTab(name) {
    $$('.tab').forEach((tab) => {
      const active = tab.dataset.tab === name;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    $('#panel-extract').classList.toggle('hidden', name !== 'extract');
    $('#panel-compress').classList.toggle('hidden', name !== 'compress');
  }

  /* ------------------------------------------------------------------ */
  /* Archive listing                                                     */
  /* ------------------------------------------------------------------ */

  function defaultDestination(filePath) {
    const folder = dirname(filePath);
    const name = basename(filePath);
    const stripped = stripKnownArchiveExtension(name);
    const base = stripped !== name ? stripped : `${name}-extracted`;
    return joinPath(folder, base);
  }

  function addMetaChip(container, text, extraClass = '', iconId = '') {
    const chip = document.createElement('span');
    chip.className = `meta-chip${extraClass ? ` ${extraClass}` : ''}`;
    if (iconId) chip.appendChild(makeIcon(iconId));
    chip.appendChild(document.createTextNode(text));
    container.appendChild(chip);
  }

  function emptyState(message) {
    const element = document.createElement('div');
    element.className = 'empty-state';
    element.appendChild(makeIcon('i-info'));
    const text = document.createElement('span');
    text.textContent = message;
    element.appendChild(text);
    return element;
  }

  function entryActionButton(iconId, label, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'entry-action-btn';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.appendChild(makeIcon(iconId));
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      handler();
    });
    return button;
  }

  function entryRow(entry) {
    const row = document.createElement('div');
    row.className = `entry-row${entry.isDir ? ' is-dir' : ' is-file'}`;
    row.appendChild(makeIcon(entry.isDir ? 'i-folder' : 'i-file', 'icon entry-icon'));

    const name = document.createElement('span');
    name.className = 'entry-name';
    name.textContent = entry.name;
    name.title = entry.name;
    row.appendChild(name);

    if (entry.encrypted) row.appendChild(makeIcon('i-lock', 'icon entry-lock'));

    if (!entry.isDir) {
      const size = document.createElement('span');
      size.className = 'entry-size';
      size.textContent = formatBytes(entry.size);
      row.appendChild(size);

      const actions = document.createElement('div');
      actions.className = 'entry-actions';
      actions.append(
        entryActionButton('i-eye', t('view'), () => previewEntry(entry)),
        entryActionButton('i-external', t('open'), () => openEntry(entry))
      );
      row.appendChild(actions);
      row.addEventListener('dblclick', () => previewEntry(entry));
    }
    return row;
  }

  function setEntryBusy(busy) {
    state.entryBusy = busy;
    $('#entryBusy').classList.toggle('hidden', !busy);
    $$('.entry-action-btn').forEach((button) => {
      button.disabled = busy;
    });
  }

  function handleEntryResult(result) {
    if (result && result.ok) return true;
    if (!result) {
      toast(t('errorGeneric'), 'error');
    } else if (result.wrongPassword) {
      setPasswordStatus('error', t('passwordWrong'));
      toast(t('passwordWrong'), 'error');
      $('#extractPassword').focus();
    } else if (result.needsPassword) {
      toast(t('archiveProtected'), 'error');
      $('#extractPassword').focus();
    } else if (result.cancelled) {
      toast(t('cancelled'), 'info');
    } else {
      toast(result.error || t('errorGeneric'), 'error');
    }
    return false;
  }

  async function previewEntry(entry) {
    if (!api || !state.archive || state.entryBusy) return;
    setEntryBusy(true);
    const result = await api.previewEntry({
      filePath: state.archive.path,
      entryName: entry.name,
      password: $('#extractPassword').value
    });
    setEntryBusy(false);
    if (!handleEntryResult(result)) return;
    openPreviewModal(result);
  }

  async function openEntry(entry) {
    if (!api || !state.archive || state.entryBusy) return;
    setEntryBusy(true);
    const result = await api.openEntry({
      filePath: state.archive.path,
      entryName: entry.name,
      password: $('#extractPassword').value
    });
    setEntryBusy(false);
    handleEntryResult(result);
  }

  function previewEmpty(message, iconId) {
    const element = document.createElement('div');
    element.className = 'preview-empty';
    element.appendChild(makeIcon(iconId));
    const text = document.createElement('span');
    text.textContent = message;
    element.appendChild(text);
    return element;
  }

  function openPreviewModal(result) {
    previewState = result;
    $('#previewTitle').textContent = result.name || result.entryName;
    $('#previewTitle').title = result.entryName || '';

    const meta = $('#previewMeta');
    meta.replaceChildren();
    addMetaChip(meta, formatBytes(result.size));
    if (result.entryName) addMetaChip(meta, result.entryName);

    const body = $('#previewBody');
    body.replaceChildren();
    const note = $('#previewNote');
    note.textContent = '';
    note.className = 'hint';

    if (result.kind === 'text') {
      if (result.content) {
        const pre = document.createElement('pre');
        pre.className = 'preview-text';
        pre.textContent = result.content;
        body.appendChild(pre);
      } else {
        body.appendChild(previewEmpty(t('previewEmpty'), 'i-file'));
      }
      if (result.truncated) note.textContent = t('previewTruncated');
    } else if (result.kind === 'image') {
      const image = document.createElement('img');
      image.className = 'preview-image';
      image.src = result.dataUrl;
      image.alt = result.name || '';
      body.appendChild(image);
    } else {
      const message = result.reason === 'tooLarge' ? t('previewTooLarge') : t('previewUnavailable');
      body.appendChild(previewEmpty(message, 'i-file'));
    }

    $('#previewModal').classList.remove('hidden');
    document.body.classList.add('modal-open');
    $('#closePreviewBtn').focus();
  }

  function closePreviewModal() {
    const modal = $('#previewModal');
    if (!modal || modal.classList.contains('hidden')) return;
    modal.classList.add('hidden');
    document.body.classList.remove('modal-open');
    const image = $('#previewBody img');
    if (image) image.src = '';
    $('#previewBody').replaceChildren();
    $('#previewNote').textContent = '';
    previewState = null;
  }

  function renderArchive() {
    const archive = state.archive;
    if (!archive) return;

    $('#archiveName').textContent = archive.name;
    $('#archiveName').title = archive.path;

    const meta = $('#archiveMeta');
    meta.replaceChildren();

    const listing = archive.listing;
    addMetaChip(meta, listing && listing.ok ? listing.format : formatLabelFromName(archive.name));
    if (listing && listing.archiveSize) addMetaChip(meta, formatBytes(listing.archiveSize));
    if (listing && listing.ok) {
      addMetaChip(meta, t('entriesCount', { count: listing.entries.length }));
      if (listing.hasEncryptedEntries) addMetaChip(meta, t('encryptedBadge'), 'encrypted', 'i-lock');
    } else if (listing && listing.needsPassword) {
      addMetaChip(meta, t('encryptedBadge'), 'encrypted', 'i-lock');
    }

    const list = $('#entryList');
    list.replaceChildren();

    if (!listing) {
      list.appendChild(emptyState(t('ready')));
      return;
    }
    if (!listing.ok) {
      list.appendChild(emptyState(listing.needsPassword ? t('archiveProtected') : listing.error || t('errorGeneric')));
      return;
    }
    if (listing.entries.length === 0) {
      list.appendChild(emptyState(t('archiveEmpty')));
      return;
    }

    const visible = listing.entries.slice(0, MAX_VISIBLE_ENTRIES);
    for (const entry of visible) list.appendChild(entryRow(entry));

    if (listing.entries.length > visible.length) {
      const more = document.createElement('div');
      more.className = 'entry-more';
      more.textContent = t('moreEntries', { count: listing.entries.length - visible.length });
      list.appendChild(more);
    }
  }

  function updateExtractHint() {
    const hint = $('#passwordHint');
    if (!hint) return;
    hint.className = 'hint';
    const archive = state.archive;
    if (!archive || !archive.listing) {
      hint.textContent = '';
      return;
    }
    const listing = archive.listing;
    if (!listing.ok && listing.needsPassword) {
      hint.textContent = t('archiveProtected');
      hint.classList.add('warn');
    } else if (!listing.ok) {
      hint.textContent = listing.error || t('errorGeneric');
      hint.classList.add('error');
    } else if (listing.hasEncryptedEntries) {
      hint.textContent = t('archiveHasEncryptedFiles');
      hint.classList.add('warn');
    } else {
      hint.textContent = t('noPasswordNeeded');
    }
  }

  async function refreshArchiveListing() {
    const archive = state.archive;
    if (!archive || !api) return;
    const listing = await api.listArchive(archive.path, archive.password);
    archive.listing = listing;
    renderArchive();
    updateExtractHint();
    if (!listing.ok && listing.needsPassword) {
      $('#extractPassword').focus();
    }
  }

  async function loadArchive(filePath) {
    if (!filePath) return;
    closePreviewModal();
    state.archive = { path: filePath, name: basename(filePath), password: '', listing: null };
    $('#extractPassword').value = '';
    $('#extractPassword').type = 'password';
    $('#toggleExtractPassword').querySelector('use').setAttribute('href', '#i-eye');
    $('#toggleExtractPassword').setAttribute('aria-label', t('showPassword'));
    setPasswordStatus('');
    $('#extractDest').value = defaultDestination(filePath);
    $('#extractDropzone').classList.add('hidden');
    $('#extractWorkspace').classList.remove('hidden');
    hideProgress('extract');
    await refreshArchiveListing();
  }

  async function pickArchive() {
    if (!api) return;
    const filePath = await api.openArchiveDialog();
    if (filePath) await loadArchive(filePath);
  }

  function resetPasswordVisibility(inputId, buttonId) {
    $(`#${inputId}`).type = 'password';
    const button = $(`#${buttonId}`);
    button.querySelector('use').setAttribute('href', '#i-eye');
    button.setAttribute('aria-label', t('showPassword'));
  }

  function clearExtractPassword() {
    $('#extractPassword').value = '';
    resetPasswordVisibility('extractPassword', 'toggleExtractPassword');
    setPasswordStatus('');
    $('#extractPassword').focus();
  }

  function clearArchive() {
    if (state.extractBusy) return;
    closePreviewModal();
    state.archive = null;
    $('#extractWorkspace').classList.add('hidden');
    $('#extractDropzone').classList.remove('hidden');
    $('#extractPassword').value = '';
    resetPasswordVisibility('extractPassword', 'toggleExtractPassword');
    $('#archiveName').textContent = '';
    $('#archiveMeta').replaceChildren();
    $('#entryList').replaceChildren();
    setPasswordStatus('');
    hideProgress('extract');
    $('#extractDropzone').focus();
  }

  function setPasswordStatus(kind, message) {
    const element = $('#passwordStatus');
    element.className = 'inline-status';
    element.replaceChildren();
    if (!message) return;
    if (kind) element.classList.add(kind);
    element.appendChild(makeIcon(kind === 'ok' ? 'i-check' : kind === 'error' ? 'i-alert' : 'i-info'));
    element.appendChild(document.createTextNode(message));
  }

  async function testPassword() {
    if (!api || !state.archive || state.extractBusy) return;
    const password = $('#extractPassword').value;
    if (!password) {
      if (state.archive.listing && state.archive.listing.ok && !state.archive.listing.hasEncryptedEntries) {
        setPasswordStatus('ok', t('noPasswordNeeded'));
      } else {
        setPasswordStatus('error', t('passwordMissing'));
      }
      return;
    }
    const button = $('#testPasswordBtn');
    button.disabled = true;
    setPasswordStatus('', t('testingPassword'));
    const result = await api.testPassword(state.archive.path, password);
    button.disabled = false;
    if (result.ok) {
      state.archive.password = password;
      setPasswordStatus('ok', t('passwordOk'));
      await refreshArchiveListing();
    } else if (result.wrongPassword) {
      setPasswordStatus('error', t('passwordWrong'));
    } else {
      setPasswordStatus('error', result.error || t('errorGeneric'));
    }
  }

  /* ------------------------------------------------------------------ */
  /* Progress                                                            */
  /* ------------------------------------------------------------------ */

  function progressElements(kind) {
    const prefix = kind === 'extract' ? 'extract' : 'compress';
    return {
      block: $(`#${prefix}ProgressBlock`),
      percent: $(`#${prefix}Percent`),
      bar: $(`#${prefix}Bar`),
      detail: $(`#${prefix}Detail`)
    };
  }

  function resetProgress(kind) {
    state.progressMax[kind] = 0;
    updateProgress(kind, 0, '');
  }

  function updateProgress(kind, percent, detail) {
    const elements = progressElements(kind);
    if (!elements.block) return;
    const value = Math.max(0, Math.min(100, Number(percent) || 0));
    state.progressMax[kind] = Math.max(state.progressMax[kind] || 0, value);
    const shown = state.progressMax[kind];
    elements.block.classList.remove('hidden');
    elements.percent.textContent = `${Math.round(shown)}%`;
    elements.bar.style.width = `${shown}%`;
    elements.detail.textContent = detail || '';
  }

  function finishProgress(kind) {
    updateProgress(kind, 100, '');
  }

  function hideProgress(kind) {
    const elements = progressElements(kind);
    if (!elements.block) return;
    elements.block.classList.add('hidden');
    state.progressMax[kind] = 0;
    elements.bar.style.width = '0%';
    elements.percent.textContent = '0%';
    elements.detail.textContent = '';
  }

  function subscribeProgress() {
    if (!api) return;
    api.onProgress((payload) => {
      if (!state.activeJob || payload.jobId !== state.activeJob) return;
      updateProgress(state.activeJobKind, payload.percent, payload.detail);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Extraction                                                          */
  /* ------------------------------------------------------------------ */

  function refreshBusyLabels() {
    $('#extractBtn span').textContent = state.extractBusy ? t('extracting') : t('extract');
    $('#compressBtn span').textContent = state.compressBusy ? t('compressing') : t('compress');
    $('#cancelExtractBtn span').textContent = t('cancel');
    $('#cancelCompressBtn span').textContent = t('cancel');
  }

  function setExtractBusy(busy) {
    state.extractBusy = busy;
    $('#extractBtn').disabled = busy;
    $('#cancelExtractBtn').classList.toggle('hidden', !busy);
    $('#extractPassword').disabled = busy;
    $('#testPasswordBtn').disabled = busy;
    $('#chooseDestBtn').disabled = busy;
    $('#changeArchiveBtn').disabled = busy;
    $('#clearArchiveBtn').disabled = busy;
    $('#clearPasswordBtn').disabled = busy;
    $('#extractDest').disabled = busy;
    $('#toggleExtractPassword').disabled = busy;
    refreshBusyLabels();
  }

  async function extractArchive() {
    if (!api || !state.archive || state.extractBusy) return;
    const destination = $('#extractDest').value.trim();
    if (!destination) {
      toast(t('chooseDestination'), 'error');
      return;
    }
    const password = $('#extractPassword').value;
    const jobId = makeJobId();
    state.activeJob = jobId;
    state.activeJobKind = 'extract';
    setExtractBusy(true);
    resetProgress('extract');

    const result = await api.extractArchive({
      jobId,
      filePath: state.archive.path,
      destination,
      password
    });

    state.activeJob = null;
    state.activeJobKind = null;
    setExtractBusy(false);

    if (result.ok) {
      finishProgress('extract');
      toast(t('extractSuccess'), 'success', {
        label: t('openFolder'),
        onClick: () => api.openPath(destination)
      });
      if (result.warning) toast(result.warning, 'info');
    } else if (result.cancelled) {
      hideProgress('extract');
      toast(t('cancelled'), 'info');
    } else if (result.wrongPassword) {
      hideProgress('extract');
      setPasswordStatus('error', t('passwordWrong'));
      toast(t('passwordWrong'), 'error');
      $('#extractPassword').focus();
    } else {
      hideProgress('extract');
      toast(result.error || t('errorGeneric'), 'error');
    }
  }

  async function cancelJob() {
    if (!api || !state.activeJob) return;
    await api.cancelJob(state.activeJob);
  }

  async function chooseDestination() {
    if (!api) return;
    const chosen = await api.chooseDirectory($('#extractDest').value || undefined);
    if (chosen) $('#extractDest').value = chosen;
  }

  /* ------------------------------------------------------------------ */
  /* Compression                                                         */
  /* ------------------------------------------------------------------ */

  function refreshFormatButtons() {
    $$('.format-option').forEach((button) => {
      const format = button.dataset.format;
      const unavailable = format === 'rar' && !state.capabilities.rarCreate;
      button.disabled = state.compressBusy || unavailable;
      button.classList.toggle('active', format === state.format);
      button.title = unavailable ? t('rarUnavailable') : '';
    });
  }

  function updatePasswordMatchHint() {
    const hint = $('#passwordMatchHint');
    if (!hint) return;
    hint.className = 'hint';
    if (isTarFormat()) {
      hint.textContent = t('tarNoPassword');
      hint.classList.add('warn');
      return;
    }
    const password = $('#compressPassword').value;
    const confirmation = $('#compressPasswordConfirm').value;
    if (!password && !confirmation) {
      hint.textContent = state.format === 'rar' ? t('rarPasswordHint') : t('zipPasswordHint');
    } else if (password !== confirmation) {
      hint.textContent = t('passwordMismatch');
      hint.classList.add('error');
    } else {
      hint.textContent = state.format === 'rar' ? t('rarPasswordHint') : t('zipPasswordHint');
      hint.classList.add('ok');
    }
  }

  function updatePasswordFieldsForFormat() {
    const tar = isTarFormat();
    const disabled = tar || state.compressBusy;
    $('#compressPassword').disabled = disabled;
    $('#compressPasswordConfirm').disabled = disabled;
    $('#toggleCompressPassword').disabled = disabled;
    updatePasswordMatchHint();
  }

  function setFormat(format) {
    state.format = format;
    refreshFormatButtons();
    updatePasswordFieldsForFormat();
    if (state.outputCustom && state.outputPath) {
      const base = state.outputPath.replace(/\.(zip|rar|tar|tar\.gz|tgz)$/i, '');
      state.outputPath = `${base}.${formatExtension(format)}`;
      $('#compressOutput').value = state.outputPath;
    } else {
      updateOutputPath();
    }
  }

  function updateOutputPath() {
    if (!state.compressItems.length) {
      state.outputPath = '';
      $('#compressOutput').value = '';
      return;
    }
    const first = state.compressItems[0];
    const folder = dirname(first.path);
    let base;
    if (state.compressItems.length === 1) {
      base = first.isDir ? basename(first.path) : basename(first.path).replace(/\.[^.]+$/, '');
    } else {
      base = 'BT2-archive';
    }
    if (!base) base = 'archive';
    state.outputPath = joinPath(folder, `${base}.${formatExtension(state.format)}`);
    $('#compressOutput').value = state.outputPath;
  }

  function renderCompressItems() {
    const list = $('#compressItems');
    if (!list) return;
    list.replaceChildren();
    const items = state.compressItems;
    $('#compressEmpty').classList.toggle('hidden', items.length > 0);
    $('#compressCount').textContent = String(items.length);
    $('#clearItemsBtn').disabled = state.compressBusy || items.length === 0;
    $('#compressBtn').disabled = state.compressBusy || items.length === 0;

    for (const item of items) {
      const row = document.createElement('div');
      row.className = 'entry-row';
      row.appendChild(makeIcon(item.isDir ? 'i-folder' : 'i-file', 'icon entry-icon'));

      const name = document.createElement('span');
      name.className = 'entry-name';
      name.textContent = basename(item.path);
      name.title = item.path;
      row.appendChild(name);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'remove-btn';
      remove.setAttribute('aria-label', t('remove'));
      remove.title = t('remove');
      remove.appendChild(makeIcon('i-trash'));
      remove.addEventListener('click', () => {
        if (state.compressBusy) return;
        state.compressItems = state.compressItems.filter((candidate) => candidate.path !== item.path);
        if (!state.outputCustom) updateOutputPath();
        renderCompressItems();
      });
      row.appendChild(remove);
      list.appendChild(row);
    }

    $('#compressOutput').value = state.outputPath;
  }

  async function addCompressItems(paths) {
    if (!api || state.compressBusy) return;
    let changed = false;
    for (const filePath of paths) {
      if (!filePath) continue;
      if (state.compressItems.some((item) => item.path === filePath)) continue;
      let kind = 'file';
      try {
        kind = await api.getPathKind(filePath);
      } catch {
        /* ignore */
      }
      state.compressItems.push({ path: filePath, isDir: kind === 'directory' });
      changed = true;
    }
    if (!changed) return;
    if (!state.outputCustom) updateOutputPath();
    renderCompressItems();
  }

  async function addFiles() {
    if (!api) return;
    await addCompressItems(await api.openFilesDialog());
  }

  async function addFolder() {
    if (!api) return;
    await addCompressItems(await api.openFolderDialog());
  }

  function isArchivePath(filePath) {
    const lower = String(filePath || '').toLowerCase();
    return ARCHIVE_EXTENSIONS.some((extension) => lower.endsWith(`.${extension}`));
  }

  async function handleCliAction(action) {
    if (!action || !Array.isArray(action.paths) || action.paths.length === 0) return;
    if (action.type === 'extract') {
      switchTab('extract');
      await loadArchive(action.paths[0]);
      return;
    }
    if (action.type === 'compress') {
      switchTab('compress');
      await addCompressItems(action.paths);
      return;
    }
    // "Open with" / "Send to": archives open in Extract, other files are
    // added to the Compress list.
    if (action.paths.length === 1 && isArchivePath(action.paths[0])) {
      switchTab('extract');
      await loadArchive(action.paths[0]);
    } else {
      switchTab('compress');
      await addCompressItems(action.paths);
    }
  }

  function clearItems() {
    if (state.compressBusy) return;
    state.compressItems = [];
    state.outputCustom = false;
    updateOutputPath();
    renderCompressItems();
  }

  function ensureExtension(filePath, format) {
    const extension = formatExtension(format);
    const lower = filePath.toLowerCase();
    if (format === 'tar.gz') {
      return lower.endsWith('.tar.gz') || lower.endsWith('.tgz') ? filePath : `${filePath}.tar.gz`;
    }
    return lower.endsWith(`.${extension}`) ? filePath : `${filePath}.${extension}`;
  }

  async function chooseOutput() {
    if (!api || state.compressBusy) return;
    const chosen = await api.saveArchiveDialog({
      format: state.format,
      defaultPath: state.outputPath || `archive.${formatExtension(state.format)}`
    });
    if (!chosen) return;
    state.outputPath = ensureExtension(chosen, state.format);
    state.outputCustom = true;
    $('#compressOutput').value = state.outputPath;
  }

  function setCompressBusy(busy) {
    state.compressBusy = busy;
    $('#compressBtn').disabled = busy || state.compressItems.length === 0;
    $('#cancelCompressBtn').classList.toggle('hidden', !busy);
    $('#addFilesBtn').disabled = busy;
    $('#addFolderBtn').disabled = busy;
    $('#clearItemsBtn').disabled = busy || state.compressItems.length === 0;
    $('#chooseOutputBtn').disabled = busy;
    $('#toggleCompressPassword').disabled = busy || isTarFormat();
    $('#compressPassword').disabled = busy || isTarFormat();
    $('#compressPasswordConfirm').disabled = busy || isTarFormat();
    refreshFormatButtons();
    refreshBusyLabels();
    renderCompressItems();
  }

  async function compressArchive() {
    if (!api || state.compressBusy) return;
    if (!state.compressItems.length) {
      toast(t('compressEmpty'), 'error');
      return;
    }
    if (state.format === 'rar' && !state.capabilities.rarCreate) {
      toast(t('rarUnavailable'), 'error');
      return;
    }
    if (!state.outputPath) {
      await chooseOutput();
      if (!state.outputPath) return;
    }

    const password = isTarFormat() ? '' : $('#compressPassword').value;
    if (password && password !== $('#compressPasswordConfirm').value) {
      toast(t('passwordMismatch'), 'error');
      return;
    }

    if (await api.pathExists(state.outputPath)) {
      const replace = await api.confirmDialog({
        title: t('overwriteTitle'),
        message: t('overwriteMessage'),
        detail: `${state.outputPath}\n\n${t('overwriteDetail')}`,
        confirmLabel: t('replace'),
        cancelLabel: t('keepBoth')
      });
      if (!replace) return;
    }

    const jobId = makeJobId();
    state.activeJob = jobId;
    state.activeJobKind = 'compress';
    setCompressBusy(true);
    resetProgress('compress');

    const result = await api.compressArchive({
      jobId,
      format: state.format,
      outputPath: state.outputPath,
      inputs: state.compressItems.map((item) => item.path),
      password
    });

    state.activeJob = null;
    state.activeJobKind = null;
    setCompressBusy(false);

    if (result.ok) {
      finishProgress('compress');
      toast(t('compressSuccess'), 'success', {
        label: t('openFolder'),
        onClick: () => api.showItemInFolder(result.outputPath || state.outputPath)
      });
    } else if (result.cancelled) {
      hideProgress('compress');
      toast(t('cancelled'), 'info');
    } else {
      hideProgress('compress');
      toast(result.error || t('errorGeneric'), 'error');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Password visibility                                                 */
  /* ------------------------------------------------------------------ */

  function togglePassword(inputId, button) {
    const input = $(`#${inputId}`);
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.setAttribute('aria-label', t(show ? 'hidePassword' : 'showPassword'));
    button.querySelector('use').setAttribute('href', show ? '#i-eye-off' : '#i-eye');
  }

  /* ------------------------------------------------------------------ */
  /* Drag & drop                                                         */
  /* ------------------------------------------------------------------ */

  function bindDropzone(element, onPaths) {
    if (!api) return;
    ['dragenter', 'dragover'].forEach((eventName) => {
      element.addEventListener(eventName, (event) => {
        event.preventDefault();
        event.stopPropagation();
        element.classList.add('dragover');
      });
    });
    ['dragleave', 'dragend'].forEach((eventName) => {
      element.addEventListener(eventName, (event) => {
        event.preventDefault();
        element.classList.remove('dragover');
      });
    });
    element.addEventListener('drop', (event) => {
      event.preventDefault();
      event.stopPropagation();
      element.classList.remove('dragover');
      const paths = Array.from(event.dataTransfer?.files || [])
        .map((file) => api.getPathForFile(file))
        .filter(Boolean);
      onPaths(paths);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Events                                                              */
  /* ------------------------------------------------------------------ */

  function bindCoreUi() {
    $$('.tab').forEach((tab) => tab.addEventListener('click', () => switchTab(tab.dataset.tab)));

    $$('.lang-switch button').forEach((button) =>
      button.addEventListener('click', () => setLanguage(button.dataset.lang))
    );

    $('#themeToggle').addEventListener('click', () => setTheme(state.theme === 'dark' ? 'light' : 'dark'));

    $('#toggleExtractPassword').addEventListener('click', () =>
      togglePassword('extractPassword', $('#toggleExtractPassword'))
    );
    $('#toggleCompressPassword').addEventListener('click', () =>
      togglePassword('compressPassword', $('#toggleCompressPassword'))
    );

    $('#extractPassword').addEventListener('input', () => setPasswordStatus(''));
    $('#extractPassword').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        testPassword();
      }
    });

    $('#compressPassword').addEventListener('input', updatePasswordMatchHint);
    $('#compressPasswordConfirm').addEventListener('input', updatePasswordMatchHint);

    $('#formatGrid').addEventListener('click', (event) => {
      const button = event.target.closest('.format-option');
      if (!button || button.disabled) return;
      setFormat(button.dataset.format);
    });

    $('#clearItemsBtn').addEventListener('click', clearItems);

    window.addEventListener('dragover', (event) => event.preventDefault());
    window.addEventListener('drop', (event) => event.preventDefault());
  }

  function bindBridgeUi() {
    if (!api) return;

    $('#chooseArchiveBtn').addEventListener('click', pickArchive);
    $('#changeArchiveBtn').addEventListener('click', pickArchive);
    $('#clearArchiveBtn').addEventListener('click', clearArchive);
    $('#clearPasswordBtn').addEventListener('click', clearExtractPassword);

    const extractDropzone = $('#extractDropzone');
    extractDropzone.addEventListener('click', (event) => {
      if (event.target.closest('button')) return;
      pickArchive();
    });
    extractDropzone.addEventListener('keydown', (event) => {
      if (event.target.closest('button')) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        pickArchive();
      }
    });
    bindDropzone(extractDropzone, (paths) => {
      if (paths[0]) loadArchive(paths[0]);
    });

    $('#chooseDestBtn').addEventListener('click', chooseDestination);
    $('#testPasswordBtn').addEventListener('click', testPassword);
    $('#extractBtn').addEventListener('click', extractArchive);
    $('#cancelExtractBtn').addEventListener('click', cancelJob);

    const compressDropzone = $('#compressDropzone');
    compressDropzone.addEventListener('click', (event) => {
      if (event.target.closest('button')) return;
      addFiles();
    });
    compressDropzone.addEventListener('keydown', (event) => {
      if (event.target.closest('button')) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        addFiles();
      }
    });
    bindDropzone(compressDropzone, addCompressItems);

    $('#addFilesBtn').addEventListener('click', addFiles);
    $('#addFolderBtn').addEventListener('click', addFolder);
    $('#chooseOutputBtn').addEventListener('click', chooseOutput);
    $('#compressBtn').addEventListener('click', compressArchive);
    $('#cancelCompressBtn').addEventListener('click', cancelJob);

    $('#closePreviewBtn').addEventListener('click', closePreviewModal);
    $('#closePreviewFooterBtn').addEventListener('click', closePreviewModal);
    $('#previewModal').addEventListener('click', (event) => {
      if (event.target === $('#previewModal')) closePreviewModal();
    });
    $('#openPreviewFileBtn').addEventListener('click', () => {
      if (api && previewState && previewState.extractedPath) api.openPath(previewState.extractedPath);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closePreviewModal();
    });

    let cliQueue = Promise.resolve();
    api.onCliAction((action) => {
      cliQueue = cliQueue.then(() => handleCliAction(action)).catch(() => {});
    });

    subscribeProgress();
  }

  async function loadAppInfo() {
    if (!api) return;
    try {
      const info = await api.getAppInfo();
      if (info && info.version) $('#appVersion').textContent = `v${info.version}`;
    } catch {
      /* ignore */
    }
  }

  async function loadCapabilities() {
    if (!api) return;
    try {
      state.capabilities = await api.getCapabilities();
    } catch {
      state.capabilities = { rarCreate: false };
    }
    refreshFormatButtons();
  }

  function init() {
    setTheme(detectTheme());
    setLanguage(detectLanguage());
    bindCoreUi();
    bindBridgeUi();
    loadAppInfo();
    loadCapabilities();
    renderCompressItems();
    updatePasswordFieldsForFormat();
  }

  init();
})();
