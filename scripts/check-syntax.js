'use strict';

/**
 * Syntax-checks every JavaScript file in the project.
 * Run with: npm run check
 */

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const roots = ['src', 'test', 'scripts'];
const files = [];

function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(fullPath);
    else if (entry.isFile() && entry.name.endsWith('.js')) files.push(fullPath);
  }
}

for (const root of roots) {
  if (fs.existsSync(root)) walk(root);
}

let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    failed += 1;
    console.error(`FAIL ${file}`);
    console.error(result.stderr.trim());
  } else {
    console.log(`OK   ${file}`);
  }
}

console.log(`\n${files.length - failed}/${files.length} files passed`);
if (failed > 0) process.exitCode = 1;
