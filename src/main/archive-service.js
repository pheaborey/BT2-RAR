'use strict';

/**
 * BT2-RAR archive engine.
 * Wraps the bundled 7-Zip CLI for ZIP / RAR / TAR extraction and compression,
 * with optional password support. RAR creation additionally needs the
 * proprietary `rar` command (installed with WinRAR or the RAR CLI tools).
 */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const PASSWORD_SENTINEL = '__bt2_no_password__';
const MAX_CAPTURED_OUTPUT = 128 * 1024;
const LIST_INNER_TAR_LIMIT = 512 * 1024 * 1024; // 512 MB
const COMPRESSED_TAR_KINDS = new Set(['tar.gz', 'tgz', 'tar.bz2', 'tbz2', 'tar.xz', 'txz']);

function getSevenZipPath() {
  let binary = require('7zip-bin').path7za;
  // Binaries cannot run from inside an asar package.
  if (binary.includes('app.asar')) {
    binary = binary.replace('app.asar', 'app.asar.unpacked');
  }
  return binary;
}

const SEVEN_ZIP = getSevenZipPath();
let cachedRarPath;
let cachedUnrarPath;

function firstExisting(candidates) {
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      /* ignore */
    }
  }
  return null;
}

function pathCandidates(executable) {
  const candidates = [];
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  if (process.platform === 'win32') {
    const programFiles = process.env['ProgramFiles'] || 'C:\\Program Files';
    const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    candidates.push(
      path.join(programFiles, 'WinRAR', executable),
      path.join(programFilesX86, 'WinRAR', executable)
    );
  }
  for (const dir of pathDirs) candidates.push(path.join(dir, executable));
  return candidates;
}

function findRarBinary() {
  if (cachedRarPath !== undefined) return cachedRarPath;
  cachedRarPath = firstExisting(
    pathCandidates(process.platform === 'win32' ? 'Rar.exe' : 'rar')
  );
  return cachedRarPath;
}

function findUnrarBinary() {
  if (cachedUnrarPath !== undefined) return cachedUnrarPath;
  cachedUnrarPath = firstExisting(
    pathCandidates(process.platform === 'win32' ? 'UnRAR.exe' : 'unrar')
  );
  return cachedUnrarPath;
}

function archiveKind(filePath) {
  const lower = String(filePath || '').toLowerCase();
  if (lower.endsWith('.tar.gz')) return 'tar.gz';
  if (lower.endsWith('.tgz')) return 'tgz';
  if (lower.endsWith('.tar.bz2')) return 'tar.bz2';
  if (lower.endsWith('.tbz2')) return 'tbz2';
  if (lower.endsWith('.tar.xz')) return 'tar.xz';
  if (lower.endsWith('.txz')) return 'txz';
  const ext = path.extname(lower).replace('.', '');
  return ext || 'archive';
}

function isCompressedTar(kind) {
  return COMPRESSED_TAR_KINDS.has(kind);
}

function isPasswordError(text) {
  return /wrong password|password is incorrect|cannot open encrypted archive|enter password|data error in encrypted file|encrypted file is corrupted|checksum error in the encrypted file/i.test(
    String(text || '')
  );
}

function firstMeaningfulError(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const prioritized = lines.filter((line) =>
    /error|wrong password|cannot|not supported|denied|failed|unsupported/i.test(line)
  );
  const line = (prioritized[0] || lines[lines.length - 1] || '').replace(/^ERROR:\s*/i, '');
  return line.slice(0, 300);
}

function runProcess(command, args, options = {}) {
  const { cwd, signal, onProgress } = options;
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, {
        cwd,
        signal,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });
    } catch (error) {
      resolve({ code: -1, stdout: '', stderr: String(error.message || error), spawnError: true });
      return;
    }

    let stdout = '';
    let stderr = '';
    let progressTail = '';
    let settled = false;
    const settle = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const append = (current, chunk) => {
      const text = chunk.toString('utf8');
      if (current.length >= MAX_CAPTURED_OUTPUT) return current;
      return current + text.slice(0, MAX_CAPTURED_OUTPUT - current.length);
    };

    const parseProgress = (chunk) => {
      if (!onProgress) return;
      progressTail = (progressTail + chunk.toString('utf8')).slice(-4096);
      const matches = [...progressTail.matchAll(/(\d{1,3})%/g)];
      if (!matches.length) return;
      const percent = Math.max(0, Math.min(100, Number(matches[matches.length - 1][1])));
      const lastLine = progressTail.slice(progressTail.lastIndexOf('\n') + 1).trim();
      onProgress({ percent, detail: lastLine.slice(0, 240) });
    };

    child.stdout.on('data', (chunk) => {
      stdout = append(stdout, chunk);
      parseProgress(chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderr = append(stderr, chunk);
      parseProgress(chunk);
    });
    child.on('error', (error) => {
      if (error && error.name === 'AbortError') {
        settle({ code: -2, aborted: true, stdout, stderr });
      } else {
        settle({
          code: -1,
          stdout,
          stderr: `${stderr}\n${error.message || error}`.trim(),
          spawnError: true
        });
      }
    });
    child.on('close', (code) => settle({ code, stdout, stderr }));
  });
}

function parseListOutput(stdout) {
  // 7-Zip -slt output: archive metadata first, then one blank-line separated
  // block per entry. Some versions also insert a ---------- separator between
  // entries, so a new entry starts whenever a "Path =" line appears.
  const meta = {};
  const entries = [];
  let inEntries = false;
  let current = null;

  for (const line of String(stdout || '').split(/\r?\n/)) {
    if (/^-{10,}$/.test(line.trim())) {
      inEntries = true;
      current = null;
      continue;
    }
    const match = /^([A-Za-z][A-Za-z0-9 ]*?)\s*=\s?(.*)$/.exec(line);

    if (!inEntries) {
      if (match) meta[match[1].trim()] = match[2];
      continue;
    }

    if (line.startsWith('Path = ')) {
      current = {};
      entries.push(current);
    }
    if (current && match) current[match[1].trim()] = match[2];
  }

  return {
    meta,
    entries: entries.map((values) => ({
      name: values.Path.split('\\').join('/'),
      isDir: values.Folder === '+',
      size: Number(values.Size || 0),
      packedSize: Number(values['Packed Size'] || 0),
      modified: values.Modified || '',
      encrypted: values.Encrypted === '+',
      crc: values.CRC || ''
    }))
  };
}

function parseUnrarList(stdout) {
  const entries = [];
  let current = null;
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z][A-Za-z0-9 ]*?):\s?(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1].trim();
    const value = match[2];

    if (key === 'Name') {
      current = {
        name: value.split('\\').join('/'),
        isDir: false,
        size: 0,
        packedSize: 0,
        modified: '',
        encrypted: false,
        crc: ''
      };
      entries.push(current);
      continue;
    }
    if (!current) continue;

    if (key === 'Type') current.isDir = /^dir/i.test(value);
    else if (key === 'Size') current.size = Number(value) || 0;
    else if (key === 'Packed size') current.packedSize = Number(value) || 0;
    else if (key === 'Modified') current.modified = value;
    else if (key === 'Encrypted') current.encrypted = value.trim() === '+';
    else if (key === 'Flags') current.encrypted = /encrypted/i.test(value);
    else if (key === 'CRC32') current.crc = value.trim();
  }
  return entries;
}

async function listRarWithUnrar(filePath, password, stat) {
  const unrar = findUnrarBinary();
  if (!unrar) return { ok: false, error: 'No RAR extraction tool is available.' };

  const args = ['lt', ...(password ? [`-p${password}`] : []), filePath];
  const result = await runProcess(unrar, args);
  const text = `${result.stdout}\n${result.stderr}`;

  if (result.code !== 0) {
    if (isPasswordError(text)) {
      return {
        ok: false,
        needsPassword: true,
        wrongPassword: Boolean(password),
        error: firstMeaningfulError(text) || 'This archive is password protected.'
      };
    }
    return { ok: false, error: firstMeaningfulError(text) || 'Unable to read this archive.' };
  }

  const entries = parseUnrarList(result.stdout);
  return {
    ok: true,
    format: 'RAR',
    archiveSize: stat.size,
    entries,
    hasEncryptedEntries: entries.some((entry) => entry.encrypted)
  };
}

function passwordArgs(password) {
  return [`-p${password || PASSWORD_SENTINEL}`];
}

function extractionArgs(archivePath, destination, password) {
  return [
    'x',
    archivePath,
    `-o${destination}`,
    '-y',
    '-bsp1',
    '-bso0',
    '-bse1',
    ...passwordArgs(password)
  ];
}

function scaleProgress(onProgress, from, to) {
  if (!onProgress) return undefined;
  return ({ percent, detail }) => {
    const scaled = Math.round(from + (Math.max(0, Math.min(100, percent)) / 100) * (to - from));
    onProgress({ percent: scaled, detail });
  };
}

async function extractTo(filePath, destination, password, options = {}) {
  return runProcess(SEVEN_ZIP, extractionArgs(filePath, destination, password), options);
}

async function extractRarWithUnrar(filePath, destination, password, options = {}) {
  const unrar = findUnrarBinary();
  if (!unrar) return { ok: false, error: 'No RAR extraction tool is available.' };

  const target = destination.endsWith(path.sep) ? destination : destination + path.sep;
  const args = ['x', '-o+', '-y', ...(password ? [`-p${password}`] : []), filePath, target];
  const result = await runProcess(unrar, args, options);

  if (result.code === 0 || result.code === 1) {
    options.onProgress?.({ percent: 100, detail: '' });
    return {
      ok: true,
      destination,
      warning: result.code === 1 ? 'Some files could not be extracted.' : undefined
    };
  }
  if (result.code === -2 || result.aborted) return { ok: false, cancelled: true };

  const text = `${result.stdout}\n${result.stderr}`;
  if (isPasswordError(text) || /password/i.test(text)) {
    return {
      ok: false,
      needsPassword: !password,
      wrongPassword: Boolean(password),
      error: firstMeaningfulError(text) || 'Wrong password.'
    };
  }
  return { ok: false, error: firstMeaningfulError(text) || 'Extraction failed.' };
}

/**
 * List an archive's contents. Returns { ok, entries, format, ... } or
 * { ok: false, needsPassword, wrongPassword, error }.
 */
async function listArchive(filePath, password) {
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch (error) {
    return { ok: false, error: error.message };
  }

  const kind = archiveKind(filePath);
  let listPath = filePath;
  let tempDir = null;

  if (isCompressedTar(kind) && stat.size <= LIST_INNER_TAR_LIMIT) {
    try {
      tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'bt2rar-list-'));
      const outer = await runProcess(SEVEN_ZIP, ['x', filePath, `-o${tempDir}`, '-y', '-bso0', '-bsp0']);
      if (outer.code === 0) {
        const inner = (await fsp.readdir(tempDir)).find((name) => name.toLowerCase().endsWith('.tar'));
        if (inner) listPath = path.join(tempDir, inner);
      }
    } catch {
      /* fall back to listing the outer archive */
    }
  }

  try {
    const result = await runProcess(SEVEN_ZIP, ['l', '-slt', ...passwordArgs(password), listPath]);
    if (result.code !== 0) {
      if (kind === 'rar' && findUnrarBinary()) {
        return await listRarWithUnrar(filePath, password, stat);
      }
      const text = `${result.stdout}\n${result.stderr}`;
      if (isPasswordError(text)) {
        return {
          ok: false,
          needsPassword: true,
          wrongPassword: Boolean(password),
          error: firstMeaningfulError(text) || 'This archive is password protected.'
        };
      }
      return { ok: false, error: firstMeaningfulError(text) || 'Unable to read this archive.' };
    }

    const { meta, entries } = parseListOutput(result.stdout);
    const hasEncryptedEntries = entries.some((entry) => entry.encrypted);
    return {
      ok: true,
      format: kind.toUpperCase(),
      archiveSize: stat.size,
      ...(meta['Physical Size'] ? { archiveSize: Number(meta['Physical Size']) || stat.size } : {}),
      entries,
      hasEncryptedEntries
    };
  } finally {
    if (tempDir) await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Verify a password against an archive. Returns { ok, wrongPassword, needsPassword, error }.
 */
async function testArchivePassword(filePath, password) {
  const unrar = archiveKind(filePath) === 'rar' ? findUnrarBinary() : null;
  const result = unrar
    ? await runProcess(unrar, ['t', ...(password ? [`-p${password}`] : []), filePath])
    : await runProcess(SEVEN_ZIP, ['t', filePath, '-bso0', '-bsp0', ...passwordArgs(password)]);

  if (result.code === 0) return { ok: true };
  if (result.code === -2 || result.aborted) return { ok: false, cancelled: true };

  const text = `${result.stdout}\n${result.stderr}`;
  if (isPasswordError(text) || (unrar && /password/i.test(text))) {
    return {
      ok: false,
      wrongPassword: Boolean(password),
      needsPassword: !password,
      error: firstMeaningfulError(text) || 'Wrong password.'
    };
  }
  return { ok: false, error: firstMeaningfulError(text) || 'The archive could not be tested.' };
}

/**
 * Extract an archive. Handles chained formats such as .tar.gz in one action.
 * Returns { ok, cancelled, wrongPassword, needsPassword, error, destination }.
 */
async function extractArchive(filePath, destination, password, options = {}) {
  const { onProgress, signal } = options;
  try {
    await fsp.mkdir(destination, { recursive: true });
  } catch (error) {
    return { ok: false, error: error.message };
  }

  const kind = archiveKind(filePath);

  if (kind === 'rar' && findUnrarBinary()) {
    return extractRarWithUnrar(filePath, destination, password, { signal, onProgress });
  }

  const handleFailure = (result, text) => {
    if (result.code === -2 || result.aborted) return { ok: false, cancelled: true };
    if (isPasswordError(text)) {
      return {
        ok: false,
        needsPassword: !password,
        wrongPassword: Boolean(password),
        error: firstMeaningfulError(text) || 'Wrong password.'
      };
    }
    return { ok: false, error: firstMeaningfulError(text) || 'Extraction failed.' };
  };

  if (isCompressedTar(kind)) {
    let tempDir;
    try {
      tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'bt2rar-extract-'));
      const outer = await extractTo(filePath, tempDir, undefined, {
        signal,
        onProgress: scaleProgress(onProgress, 0, 45)
      });
      if (outer.code !== 0 && outer.code !== 1) {
        return handleFailure(outer, `${outer.stdout}\n${outer.stderr}`);
      }
      const inner = (await fsp.readdir(tempDir)).find((name) => name.toLowerCase().endsWith('.tar'));
      if (!inner) return { ok: false, error: 'The compressed archive did not contain a TAR file.' };

      const innerResult = await extractTo(path.join(tempDir, inner), destination, undefined, {
        signal,
        onProgress: scaleProgress(onProgress, 45, 100)
      });
      if (innerResult.code !== 0 && innerResult.code !== 1) {
        return handleFailure(innerResult, `${innerResult.stdout}\n${innerResult.stderr}`);
      }
      onProgress?.({ percent: 100, detail: '' });
      return { ok: true, destination, warning: innerResult.code === 1 ? 'Some files could not be extracted.' : undefined };
    } finally {
      if (tempDir) await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  const result = await extractTo(filePath, destination, password, { signal, onProgress });
  if (result.code === 0 || result.code === 1) {
    onProgress?.({ percent: 100, detail: '' });
    return { ok: true, destination, warning: result.code === 1 ? 'Some files could not be extracted.' : undefined };
  }
  return handleFailure(result, `${result.stdout}\n${result.stderr}`);
}

function computeBaseDirectory(inputs) {
  const absolute = inputs.map((input) => path.resolve(input));
  if (absolute.length === 1) {
    return { base: path.dirname(absolute[0]), names: [path.basename(absolute[0])] };
  }

  const dirs = absolute.map((input) => {
    try {
      return fs.statSync(input).isDirectory() ? input : path.dirname(input);
    } catch {
      return path.dirname(input);
    }
  });

  let common = dirs[0];
  for (const dir of dirs.slice(1)) {
    while (common !== dir && !dir.startsWith(common + path.sep)) {
      const parent = path.dirname(common);
      if (parent === common) break;
      common = parent;
    }
  }

  const names = absolute.map((input) => path.relative(common, input));
  return { base: common, names };
}

async function extractEntryFromSingle(archivePath, entryName, destination, password) {
  const baseName = entryName.split('/').pop();
  const expectedPath = path.join(destination, baseName);
  const unrar = archiveKind(archivePath) === 'rar' ? findUnrarBinary() : null;

  const run = (filterName) =>
    unrar
      ? runProcess(unrar, [
          'e',
          '-o+',
          '-y',
          ...(password ? [`-p${password}`] : []),
          archivePath,
          destination,
          filterName
        ])
      : runProcess(SEVEN_ZIP, [
          'e',
          archivePath,
          `-o${destination}`,
          '-y',
          '-bsp0',
          '-bso0',
          '-bse1',
          ...passwordArgs(password),
          filterName
        ]);

  // RAR archives made on Windows store backslashes; ZIP/TAR usually use
  // forward slashes. Try the native form first, then the original.
  const candidates = unrar
    ? [...new Set([process.platform === 'win32' ? entryName.replace(/\//g, '\\') : entryName, entryName])]
    : [entryName];

  let result;
  for (const candidate of candidates) {
    result = await run(candidate);
    const text = `${result.stdout}\n${result.stderr}`;
    const canRetry =
      result.code !== 0 &&
      result.code !== 1 &&
      /no files to extract|no files to process/i.test(text) &&
      candidate !== candidates[candidates.length - 1];
    if (!canRetry) break;
  }

  if (result.code === 0 || result.code === 1) {
    try {
      await fsp.access(expectedPath);
      return {
        ok: true,
        extractedPath: expectedPath,
        warning: result.code === 1 ? 'The file was extracted with warnings.' : undefined
      };
    } catch {
      const files = (await fsp.readdir(destination, { withFileTypes: true })).filter((entry) => entry.isFile());
      if (files.length > 0) {
        return { ok: true, extractedPath: path.join(destination, files[0].name) };
      }
      return { ok: false, error: 'The file could not be found in the archive.' };
    }
  }

  if (result.code === -2 || result.aborted) return { ok: false, cancelled: true };

  const text = `${result.stdout}\n${result.stderr}`;
  if (isPasswordError(text) || /password/i.test(text)) {
    return {
      ok: false,
      needsPassword: !password,
      wrongPassword: Boolean(password),
      error: firstMeaningfulError(text) || 'Wrong password.'
    };
  }
  return { ok: false, error: firstMeaningfulError(text) || 'The file could not be opened.' };
}

/**
 * Extract one file from an archive into `destination` (flattened name).
 * Handles chained formats such as .tar.gz and modern RAR archives.
 */
async function extractEntry(filePath, entryName, destination, password) {
  const normalized = String(entryName || '').replace(/\\/g, '/');
  if (!normalized || normalized.endsWith('/')) return { ok: false, error: 'This entry is not a file.' };

  try {
    await fsp.mkdir(destination, { recursive: true });
  } catch (error) {
    return { ok: false, error: error.message };
  }

  if (isCompressedTar(archiveKind(filePath))) {
    let tempDir;
    try {
      tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'bt2rar-entry-'));
      const outer = await runProcess(SEVEN_ZIP, ['x', filePath, `-o${tempDir}`, '-y', '-bso0', '-bsp0']);
      if (outer.code !== 0 && outer.code !== 1) {
        return { ok: false, error: firstMeaningfulError(`${outer.stdout}\n${outer.stderr}`) || 'Could not unpack the archive.' };
      }
      const inner = (await fsp.readdir(tempDir)).find((name) => name.toLowerCase().endsWith('.tar'));
      if (!inner) return { ok: false, error: 'The compressed archive did not contain a TAR file.' };
      return await extractEntryFromSingle(path.join(tempDir, inner), normalized, destination, undefined);
    } finally {
      if (tempDir) await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  return extractEntryFromSingle(filePath, normalized, destination, password);
}

/**
 * Create an archive.
 * options: { format: 'zip'|'rar'|'tar'|'tar.gz', outputPath, inputs, password, onProgress, signal }
 * Returns { ok, outputPath, cancelled, error, code }.
 */
async function compressArchive(options) {
  const { format, outputPath, inputs, password, onProgress, signal } = options;
  const supported = new Set(['zip', 'rar', 'tar', 'tar.gz']);
  if (!supported.has(format)) return { ok: false, error: 'Unsupported archive format.' };
  if (!Array.isArray(inputs) || inputs.length === 0) return { ok: false, error: 'No files were selected.' };

  for (const input of inputs) {
    try {
      await fsp.access(input);
    } catch {
      return { ok: false, error: `File not found: ${input}` };
    }
  }

  const rarBinary = format === 'rar' ? findRarBinary() : null;
  if (format === 'rar' && !rarBinary) {
    return {
      ok: false,
      code: 'RAR_UNAVAILABLE',
      error: 'Creating RAR archives requires WinRAR (or the RAR command line tool) on this computer.'
    };
  }

  const { base, names } = computeBaseDirectory(inputs);
  const cleanNames = names.map((name) => (name.startsWith('-') ? `.${path.sep}${name}` : name));

  await fsp.mkdir(path.dirname(outputPath), { recursive: true });
  await fsp.rm(outputPath, { force: true }).catch(() => {});

  const handleFailure = (result, text) => {
    if (result.code === -2 || result.aborted) return { ok: false, cancelled: true };
    return { ok: false, error: firstMeaningfulError(text) || 'Compression failed.' };
  };

  if (format === 'tar.gz') {
    const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'bt2rar-compress-'));
    const baseName = path.basename(outputPath).replace(/\.(tar\.gz|tgz)$/i, '');
    const tarPath = path.join(tempDir, `${baseName || 'archive'}.tar`);
    try {
      const tarResult = await runProcess(
        SEVEN_ZIP,
        ['a', '-ttar', '-mx=5', '-y', '-bsp1', '-bso0', '-bse1', tarPath, ...cleanNames],
        { cwd: base, signal, onProgress: scaleProgress(onProgress, 0, 80) }
      );
      if (tarResult.code !== 0 && tarResult.code !== 1) {
        return handleFailure(tarResult, `${tarResult.stdout}\n${tarResult.stderr}`);
      }
      const gzResult = await runProcess(
        SEVEN_ZIP,
        ['a', '-tgzip', '-mx=5', '-y', '-bsp1', '-bso0', '-bse1', outputPath, tarPath],
        { signal, onProgress: scaleProgress(onProgress, 80, 100) }
      );
      if (gzResult.code !== 0 && gzResult.code !== 1) {
        return handleFailure(gzResult, `${gzResult.stdout}\n${gzResult.stderr}`);
      }
      onProgress?.({ percent: 100, detail: '' });
      return { ok: true, outputPath };
    } finally {
      await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  if (format === 'rar') {
    const args = ['a', '-r', '-ep1', '-y', outputPath, ...cleanNames];
    if (password) args.push(`-p${password}`);
    const result = await runProcess(rarBinary, args, { cwd: base, signal, onProgress });
    if (result.code !== 0) return handleFailure(result, `${result.stdout}\n${result.stderr}`);
    onProgress?.({ percent: 100, detail: '' });
    return { ok: true, outputPath };
  }

  const typeSwitch = format === 'zip' ? '-tzip' : '-ttar';
  const args = ['a', typeSwitch, '-mx=5', '-y', '-bsp1', '-bso0', '-bse1'];
  if (password && format === 'zip') args.push(`-p${password}`, '-mem=AES256');
  args.push(outputPath, ...cleanNames);

  const result = await runProcess(SEVEN_ZIP, args, { cwd: base, signal, onProgress });
  if (result.code !== 0 && result.code !== 1) {
    return handleFailure(result, `${result.stdout}\n${result.stderr}`);
  }
  onProgress?.({ percent: 100, detail: '' });
  return { ok: true, outputPath };
}

function getCapabilities() {
  return {
    platform: process.platform,
    rarCreate: Boolean(findRarBinary()),
    rarExtract: Boolean(findUnrarBinary()),
    rarBinary: findRarBinary() || null,
    unrarBinary: findUnrarBinary() || null,
    sevenZip: SEVEN_ZIP,
    // RAR extraction is handled by 7-Zip; creation needs the RAR tool.
    extractFormats: ['zip', 'rar', 'tar', 'tar.gz', '7z', 'gz', 'bz2', 'xz'],
    compressFormats: ['zip', 'tar', 'tar.gz', 'rar']
  };
}

module.exports = {
  PASSWORD_SENTINEL,
  archiveKind,
  compressArchive,
  extractArchive,
  extractEntry,
  findRarBinary,
  getCapabilities,
  listArchive,
  testArchivePassword
};
