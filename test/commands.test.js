import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpRepo, tmpDir, read, write, cli, fixedNow } from './helpers/index.js';
import { init } from '../src/commands/init.js';
import { snap } from '../src/commands/snap.js';
import { decision } from '../src/commands/decision.js';
import { resume } from '../src/commands/resume.js';
import { status } from '../src/commands/status.js';
import { upsertBlock, readBlock } from '../src/utils/markers.js';
import { fmtAge } from '../src/utils/templates.js';

// ---- decision ----
test('decision appends timestamped entries in order', () => {
  const dir = tmpRepo();
  init({ cwd: dir });
  decision({ cwd: dir, title: 'JWT over sessions', reason: 'stateless; mobile clients', now: fixedNow });
  decision({ cwd: dir, title: 'Postgres', reason: 'need\nrelational\ndata', now: fixedNow });
  const t = read(dir, '.handoff/DECISIONS.md');
  assert.match(t, /^# Decisions/);
  assert.match(t, /### \d{4}-\d\d-\d\d \d\d:\d\d - JWT over sessions\n\*\*Why:\*\* stateless; mobile clients/);
  assert.match(t, /\*\*Why:\*\* need relational data/, 'newlines flattened');
  assert.ok(t.indexOf('JWT') < t.indexOf('Postgres'));
});

test('decision CLI rejects missing arguments with exit 2', () => {
  const dir = tmpRepo();
  assert.equal(cli(dir, 'decision', 'only-title').code, 2);
  assert.equal(cli(dir, 'decision').code, 2);
  const ok = cli(dir, 'decision', 'Use pnpm', 'workspace support');
  assert.equal(ok.code, 0, ok.stderr);
  assert.match(read(dir, '.handoff/DECISIONS.md'), /Use pnpm/);
});

// ---- resume ----
test('resume prompt contains every required instruction', () => {
  const dir = tmpRepo();
  init({ cwd: dir });
  const p = path.join(dir, '.handoff/CONTEXT.md');
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('### Immediate Next Step\n', '### Immediate Next Step\n- Add rate limiting to /login\n'));
  snap({ cwd: dir, note: 'limit hit', copy: false });
  const { prompt, clip } = resume({ cwd: dir, copy: false });
  for (const needle of ['.handoff/CONTEXT.md', '.handoff/DECISIONS.md', '.handoff/RULES.md', 'git status', 'git diff', 'exactly 3 bullets', 'Immediate Next Step', 'branch main', '"limit hit"', 'Add rate limiting to /login']) {
    assert.ok(prompt.includes(needle), `missing: ${needle}`);
  }
  assert.equal(clip.copied, false);
  assert.ok(prompt.length < 1500, `prompt should stay small (${prompt.length})`);
  assert.match(prompt, /^[\x20-\x7e\n]*$/, 'ASCII only for clipboard safety');
});

test('resume tailors the prompt per agent and validates --agent', () => {
  const dir = tmpRepo();
  init({ cwd: dir });
  assert.match(resume({ cwd: dir, agent: 'claude', copy: false }).prompt, /CLAUDE\.md already/);
  assert.match(resume({ cwd: dir, agent: 'codex', copy: false }).prompt, /AGENTS\.md already/);
  const bad = cli(dir, 'resume', '--agent', 'gpt9');
  assert.equal(bad.code, 2);
  assert.match(bad.stderr, /Unknown --agent/);
});

test('resume warns when the snapshot is stale', () => {
  const dir = tmpRepo();
  snap({ cwd: dir, copy: false, now: new Date(Date.now() - 5 * 3600e3) });
  assert.match(resume({ cwd: dir, copy: false }).prompt, /WARNING: the snapshot is old/);
});

test('resume CLI prints the prompt on stdout and status on stderr', () => {
  const dir = tmpRepo();
  init({ cwd: dir });
  const r = cli(dir, 'resume');
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^You are taking over/);
  assert.doesNotMatch(r.stdout, /Clipboard/);
  assert.match(r.stderr, /Clipboard skipped/);
});

// ---- status ----
test('status reports wiring, last snapshot and uncommitted count', () => {
  const dir = tmpRepo();
  assert.equal(status({ cwd: dir }).initialized, false);
  snap({ cwd: dir, note: 'x', copy: false });
  write(dir, 'dirty.js', '1');
  const s = status({ cwd: dir });
  assert.equal(s.initialized, true);
  assert.deepEqual(s.instructions.map((i) => [i.file, i.wired]), [['CLAUDE.md', true], ['AGENTS.md', true], ['.cursorrules', false]]);
  assert.equal(s.branch, 'main');
  assert.equal(s.lastSnapshot.note, 'x');
  assert.equal(s.uncommitted, 3); // CLAUDE.md, AGENTS.md, dirty.js — .handoff/ excluded
  const r = cli(dir, 'status');
  assert.equal(r.code, 0);
  assert.match(r.stdout, /last snapshot\s+\d+s ago - x/);
});

// ---- non-git fallback ----
test('everything works outside a git repository', () => {
  const dir = tmpDir();
  write(dir, 'notes.txt', 'hello');
  write(dir, 'node_modules/pkg/index.js', 'ignored');
  assert.equal(cli(dir, 'init', '-q').code, 0);
  const s = cli(dir, 'snap', 'offline work');
  assert.equal(s.code, 0, s.stderr);
  assert.match(s.stdout, /filesystem-only/);
  const ctx = read(dir, '.handoff/CONTEXT.md');
  assert.match(ctx, /not a git repository/);
  assert.match(ctx, /`notes\.txt`/);
  assert.doesNotMatch(ctx, /node_modules/);
  const st = cli(dir, 'status');
  assert.equal(st.code, 0);
  assert.match(st.stdout, /not a git repo/);
  assert.match(cli(dir, 'resume').stdout, /not a git repository/);
});

// ---- CLI surface ----
test('CLI: help, version, unknown command and unknown flag', () => {
  const dir = tmpDir();
  assert.match(cli(dir, '--help').stdout, /Usage: agenthandoff/);
  assert.match(cli(dir, '-v').stdout, /^\d+\.\d+\.\d+/);
  assert.equal(cli(dir).code, 2);
  assert.equal(cli(dir, 'frobnicate').code, 2);
  assert.equal(cli(dir, 'status', '--bogus').code, 2);
  assert.equal(cli(dir, 'status', '--cwd', path.join(dir, 'nope')).code, 2);
});

// ---- utils ----
test('upsertBlock appends, replaces, and reports unchanged', () => {
  const a = upsertBlock('hello\n', '<s>', '<e>', 'one');
  assert.equal(a.action, 'appended');
  assert.equal(a.text, 'hello\n\n<s>\none\n<e>\n');
  const b = upsertBlock(a.text, '<s>', '<e>', 'two');
  assert.equal(b.action, 'updated');
  assert.equal(readBlock(b.text, '<s>', '<e>'), 'two');
  assert.equal(upsertBlock(b.text, '<s>', '<e>', 'two').action, 'unchanged');
  assert.equal(upsertBlock('', '<s>', '<e>', 'x').text, '<s>\nx\n<e>\n');
  assert.throws(() => upsertBlock('<s>\n<s>\n<e>', '<s>', '<e>', 'x'), /more than once/);
});

test('fmtAge formats durations', () => {
  assert.equal(fmtAge(5000), '5s');
  assert.equal(fmtAge(125000), '2m');
  assert.equal(fmtAge(3 * 3600e3 + 60e3), '3h 1m');
  assert.equal(fmtAge(5 * 86400e3), '5d');
});
