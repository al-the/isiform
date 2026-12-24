#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const gitDir = path.join(rootDir, '.git');
const preCommitHook = path.join(rootDir, 'scripts', 'git-hooks', 'pre-commit');

if (!fs.existsSync(gitDir)) {
  process.exit(0);
}

try {
  if (fs.existsSync(preCommitHook)) {
    fs.chmodSync(preCommitHook, 0o755);
  }
  execFileSync('git', ['config', 'core.hooksPath', 'scripts/git-hooks'], {
    cwd: rootDir,
    stdio: 'ignore',
  });
} catch {
  // Ignore in read-only or non-git build containers
}
