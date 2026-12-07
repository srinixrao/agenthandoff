import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpRepo, read, write, sh, cli, count } from './helpers/index.js';
import { init } from '../src/commands/init.js';
import { snap } from '../src/commands/snap.js';
import { parsePorcelain } from '../src/utils/git.js';

function dirtyRepo() {
  const dir = tmpRepo();
  write(dir, 'src/app.js', 'v1\n');
  sh(dir, 'add', '.');
  sh(dir, 'commit', '-q', '-m', 'add app');
  write(dir, 'src/app.js', 'v2\n');            // modified
  write(dir, 'src/new file.js', 'x\n');        // untracked (with a space)
  write(dir, 'staged.js', 's\n');
  sh(dir, 'add', 'staged.js');                 // staged
  return dir;
}

test('parsePorcelain buckets staged / modified / untracked / renames / conflicts', () => {
  const out = ['M  a.js', ' M b.js', 'MM c.js', '?? d.js', 'R  new.js', 'old.js', 'UU e.js', ''].join('\0');
  const r = parsePorcelain(out);
  assert.deepEqual(r.staged, ['a.js', 'c.js', 'new.js']);
  assert.deepEqual(r.modified, ['b.js', 'c.js']);
  assert.deepEqual(r.untracked, ['d.js']);
  assert.deepEqual(r.conflicted, ['e.js']);
});

test('snap extracts branch, HEAD, commits and categorized status', () => {
  const dir = dirtyRepo();
  init({ cwd: dir });
  const r = snap({ cwd: dir, note: 'hit 5h limit mid auth refactor', copy: false });
  const d = r.data;
  assert.equal(d.branch, 'main');
  assert.equal(d.head.subject, 'add app');
  assert.deepEqual(d.commits.map((c) => c.slice(8)), ['add app', 'initial commit']);
  assert.deepEqual(d.status.staged, ['staged.js']);
  assert.deepEqual(d.status.modified, ['src/app.js']);
  assert.ok(d.status.untracked.includes('src/new file.js'));
  assert.ok(!d.status.untracked.some((f) => f.startsWith('.handoff')), 'own files excluded');
  assert.ok(d.recent.includes('src/app.js'));
  assert.ok(!d.recent.some((f) => f.startsWith('.handoff/')));

  const ctx = read(dir, '.handoff/CONTEXT.md');
  assert.match(ctx, /hit 5h limit mid auth refactor/);
  assert.match(ctx, /`src\/app\.js`/);
  assert.match(ctx, /staged\.js \| 1 \+/);
});

test('snap replaces only the snapshot block and keeps user sections', () => {
  const dir = dirtyRepo();
  init({ cwd: dir });
  const p = path.join(dir, '.handoff/CONTEXT.md');
  const t = fs.readFileSync(p, 'utf8')
    .replace('## Current Objective\n', '## Current Objective\nShip OAuth login.\n')
    .replace('### Immediate Next Step\n', '### Immediate Next Step\n- Wire refresh tokens in src/auth.js\n');
  fs.writeFileSync(p, t);

  snap({ cwd: dir, note: 'first', copy: false });
  snap({ cwd: dir, note: 'second', copy: false });
  const ctx = fs.readFileSync(p, 'utf8');
  assert.equal(count(ctx, '<!-- AGENTHANDOFF:SNAPSHOT:START -->'), 1);
  assert.match(ctx, /Ship OAuth login\./);
  assert.match(ctx, /Wire refresh tokens/);
  assert.match(ctx, /second/);
  assert.doesNotMatch(ctx, /\*\*Note:\*\* first/);
});

test('snap re-adds the snapshot block if the user deleted the markers', () => {
  const dir = tmpRepo();
  init({ cwd: dir });
  write(dir, '.handoff/CONTEXT.md', '# Mine\n\n## Current Objective\nX\n');
  snap({ cwd: dir, copy: false });
  const ctx = read(dir, '.handoff/CONTEXT.md');
  assert.ok(ctx.startsWith('# Mine\n'));
  assert.match(ctx, /## Latest Snapshot\n\n<!-- AGENTHANDOFF:SNAPSHOT:START -->/);
});

test('snap auto-initializes, and keeps a rolling 20-entry history', () => {
  const dir = tmpRepo();
  for (let i = 0; i < 25; i++) snap({ cwd: dir, note: `n${i}`, copy: false });
  assert.ok(fs.existsSync(path.join(dir, 'AGENTS.md')));
  const lines = read(dir, '.handoff/history.log').trim().split('\n');
  assert.equal(lines.length, 20);
  assert.equal(JSON.parse(lines[0]).note, 'n5');
  assert.equal(JSON.parse(lines[19]).note, 'n24');
});

test('snap --if-initialized is a silent no-op in projects without .handoff/', () => {
  const dir = tmpRepo();
  const r = cli(dir, 'snap', '--if-initialized', '--quiet', '--no-copy', '--cwd', '', 'auto');
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
  assert.ok(!fs.existsSync(path.join(dir, '.handoff')));
});

test('snap works in a repo with no commits and on a detached HEAD', () => {
  const empty = tmpRepo({ commit: false });
  write(empty, 'a.js', '1');
  const r = snap({ cwd: empty, copy: false });
  assert.equal(r.data.head, null);
  assert.match(read(empty, '.handoff/CONTEXT.md'), /no commits yet/);

  const det = tmpRepo();
  sh(det, 'checkout', '-q', '--detach');
  assert.match(snap({ cwd: det, copy: false }).data.branch, /^detached@/);
});

test('snap CLI prints a confirmation and supports unquoted multi-word notes', () => {
  const dir = dirtyRepo();
  const r = cli(dir, 'snap', 'switching', 'to', 'codex');
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /Snapshot saved/);
  assert.match(r.stdout, /1 staged, 1 modified/);
  assert.match(read(dir, '.handoff/CONTEXT.md'), /switching to codex/);
});

test('save is an alias of snap; --json is machine-readable', () => {
  const dir = tmpRepo();
  const r = cli(dir, 'save', '--json', 'note');
  assert.equal(r.code, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.snapshot.note, 'note');
  assert.match(j.prompt, /\.handoff\/CONTEXT\.md/);
});
