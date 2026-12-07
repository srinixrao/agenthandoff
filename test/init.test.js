import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpRepo, tmpDir, read, write, cli, count } from './helpers/index.js';
import { init } from '../src/commands/init.js';

const START = '<!-- AGENTHANDOFF:START -->';

test('init creates .handoff files and wires CLAUDE.md + AGENTS.md', () => {
  const dir = tmpRepo();
  const r = init({ cwd: dir });
  for (const f of ['CONTEXT.md', 'DECISIONS.md', 'RULES.md', '.gitignore']) {
    assert.ok(fs.existsSync(path.join(dir, '.handoff', f)), f);
  }
  assert.equal(count(read(dir, 'CLAUDE.md'), START), 1);
  assert.equal(count(read(dir, 'AGENTS.md'), START), 1);
  assert.ok(!fs.existsSync(path.join(dir, '.cursorrules')), 'must not invent .cursorrules');
  assert.equal(r.git, true);
  assert.match(read(dir, '.handoff/.gitignore'), /history\.log/);
});

test('init is idempotent: byte-identical second run, no duplicate blocks', () => {
  const dir = tmpRepo();
  init({ cwd: dir });
  const snapshot = ['CLAUDE.md', 'AGENTS.md', '.handoff/CONTEXT.md'].map((f) => read(dir, f));
  const r2 = init({ cwd: dir });
  assert.deepEqual(['CLAUDE.md', 'AGENTS.md', '.handoff/CONTEXT.md'].map((f) => read(dir, f)), snapshot);
  assert.ok(r2.files.every((f) => f.action === 'kept' || f.action === 'unchanged'), JSON.stringify(r2.files));
});

test('init preserves user edits; --force overwrites with a .bak backup', () => {
  const dir = tmpRepo();
  init({ cwd: dir });
  const ctx = path.join(dir, '.handoff/CONTEXT.md');
  fs.appendFileSync(ctx, '\nMY PRECIOUS EDIT\n');
  init({ cwd: dir });
  assert.match(fs.readFileSync(ctx, 'utf8'), /MY PRECIOUS EDIT/);

  init({ cwd: dir, force: true });
  assert.doesNotMatch(fs.readFileSync(ctx, 'utf8'), /MY PRECIOUS EDIT/);
  assert.match(fs.readFileSync(`${ctx}.bak`, 'utf8'), /MY PRECIOUS EDIT/);
});

test('init keeps existing instruction-file content and wires .cursorrules when present', () => {
  const dir = tmpRepo();
  write(dir, 'CLAUDE.md', '# My rules\nUse tabs.\n');
  write(dir, '.cursorrules', 'be concise\n');
  init({ cwd: dir });
  const claude = read(dir, 'CLAUDE.md');
  assert.ok(claude.startsWith('# My rules\nUse tabs.\n'));
  assert.equal(count(claude, START), 1);
  assert.equal(count(read(dir, '.cursorrules'), START), 1);
});

test('init refreshes an outdated block in place', () => {
  const dir = tmpRepo();
  write(dir, 'AGENTS.md', `top\n\n${START}\nold stuff\n<!-- AGENTHANDOFF:END -->\n\nbottom\n`);
  init({ cwd: dir });
  const t = read(dir, 'AGENTS.md');
  assert.doesNotMatch(t, /old stuff/);
  assert.match(t, /^top\n/);
  assert.match(t, /bottom\n$/);
  assert.equal(count(t, START), 1);
});

test('init preserves CRLF line endings', () => {
  const dir = tmpRepo();
  write(dir, 'CLAUDE.md', '# Win\r\nline\r\n');
  init({ cwd: dir });
  init({ cwd: dir });
  const t = read(dir, 'CLAUDE.md');
  assert.equal(count(t, START), 1);
  assert.equal(t.replace(/\r\n/g, '').includes('\n'), false, 'no bare LF introduced');
});

test('init from a subdirectory targets the repo root', () => {
  const dir = tmpRepo();
  const sub = path.join(dir, 'src', 'deep');
  fs.mkdirSync(sub, { recursive: true });
  const r = cli(sub, 'init', '-q');
  assert.equal(r.code, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(dir, '.handoff/CONTEXT.md')));
  assert.ok(!fs.existsSync(path.join(sub, '.handoff')));
});

test('init errors clearly on a broken marker instead of guessing', () => {
  const dir = tmpDir();
  write(dir, 'CLAUDE.md', `${START}\nno end marker\n`);
  const r = cli(dir, 'init');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /only one of/);
});
