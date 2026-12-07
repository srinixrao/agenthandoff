import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.AGENTHANDOFF_NO_CLIPBOARD = '1';

export const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../bin/agenthandoff.js');

export function tmpDir() {
  // realpath: macOS /var -> /private/var, so paths compare equal to git's toplevel
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agenthandoff-')));
}

export function sh(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

export function tmpRepo({ commit = true } = {}) {
  const dir = tmpDir();
  sh(dir, 'init', '-q');
  sh(dir, 'checkout', '-q', '-b', 'main');
  sh(dir, 'config', 'user.email', 'test@example.com');
  sh(dir, 'config', 'user.name', 'Test');
  sh(dir, 'config', 'commit.gpgsign', 'false');
  if (commit) {
    write(dir, 'README.md', '# demo\n');
    sh(dir, 'add', '.');
    sh(dir, 'commit', '-q', '-m', 'initial commit');
  }
  return dir;
}

export function write(dir, rel, text) {
  const p = path.join(dir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
  return p;
}

export const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');

export function cli(cwd, ...args) {
  const r = spawnSync(process.execPath, [BIN, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, AGENTHANDOFF_NO_CLIPBOARD: '1', NO_COLOR: '1' },
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

export const count = (haystack, needle) => haystack.split(needle).length - 1;
export const fixedNow = new Date('2026-03-01T10:00:00Z');
