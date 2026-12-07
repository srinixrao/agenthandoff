// Thin, never-throwing wrapper around the git binary.
// Uses execFileSync (no shell) so paths/notes with quotes or spaces are safe on every OS.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { LIMITS } from '../constants.js';

export function git(args, cwd) {
  try {
    const out = execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
      // Read-only inspection: never take index locks that could clash with the user's git.
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
    });
    return { ok: true, out };
  } catch (e) {
    return {
      ok: false,
      out: e.stdout ? String(e.stdout) : '',
      err: e.stderr ? String(e.stderr) : String(e.message || e),
      missing: e.code === 'ENOENT',
    };
  }
}

const lines = (s) => s.split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean);

export function gitAvailable() {
  return !git(['--version'], process.cwd()).missing;
}

export function isRepo(cwd) {
  const r = git(['rev-parse', '--is-inside-work-tree'], cwd);
  return r.ok && r.out.trim() === 'true';
}

export function repoRoot(cwd) {
  const r = git(['rev-parse', '--show-toplevel'], cwd);
  return r.ok && r.out.trim() ? path.resolve(r.out.trim()) : null;
}

export function branch(cwd) {
  let r = git(['branch', '--show-current'], cwd);
  if (r.ok && r.out.trim()) return r.out.trim();
  if (!r.ok) {
    // git < 2.22 has no --show-current
    r = git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd);
    if (r.ok && r.out.trim() && r.out.trim() !== 'HEAD') return r.out.trim();
  }
  const sha = git(['rev-parse', '--short', 'HEAD'], cwd);
  return sha.ok ? `detached@${sha.out.trim()}` : 'unknown';
}

/** @returns {{hash:string, subject:string} | null} null when the repo has no commits */
export function head(cwd) {
  const r = git(['log', '-1', '--format=%h%x1f%s'], cwd);
  if (!r.ok || !r.out.trim()) return null;
  const [hash, subject = ''] = r.out.trim().split('\x1f');
  return { hash, subject };
}

export function recentCommits(cwd, n = LIMITS.commits) {
  const r = git(['log', `-n${n}`, '--format=%h %s'], cwd);
  return r.ok ? lines(r.out) : [];
}

/** Parse `git status --porcelain=v1 -z` into buckets. Pure, exported for tests. */
export function parsePorcelain(out) {
  const res = { staged: [], modified: [], untracked: [], conflicted: [] };
  const parts = out.split('\0');
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i];
    if (!entry || entry.length < 4) continue;
    const x = entry[0];
    const y = entry[1];
    const file = entry.slice(3);
    if (x === 'R' || x === 'C') i++; // next field is the original path
    if (x === '?' && y === '?') { res.untracked.push(file); continue; }
    if (x === '!') continue;
    if (x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D')) {
      res.conflicted.push(file);
      continue;
    }
    if (x !== ' ') res.staged.push(file);
    if (y !== ' ') res.modified.push(file);
  }
  return res;
}

export function status(cwd) {
  const r = git(['status', '--porcelain=v1', '-z'], cwd);
  return parsePorcelain(r.ok ? r.out : '');
}

export function uncommittedCount(st) {
  return new Set([...st.staged, ...st.modified, ...st.untracked, ...st.conflicted]).size;
}

function condenseStat(out) {
  const all = lines(out);
  if (all.length === 0) return '';
  const summary = all[all.length - 1];
  const files = all.slice(0, -1);
  const shown = files.slice(0, LIMITS.statLines);
  const extra = files.length - shown.length;
  return [...shown, ...(extra > 0 ? [` ... ${extra} more file(s)`] : []), summary].join('\n');
}

export function diffStat(cwd) {
  const r = git(['diff', '--stat=100'], cwd);
  return r.ok ? condenseStat(r.out) : '';
}

export function diffStatCached(cwd) {
  const r = git(['diff', '--cached', '--stat=100'], cwd);
  return r.ok ? condenseStat(r.out) : '';
}

/** Candidate files for "recently touched": dirty + untracked + files in the last few commits. */
export function candidateFiles(cwd) {
  const set = new Set();
  const a = git(['ls-files', '-z', '-m', '-o', '--exclude-standard'], cwd);
  if (a.ok) a.out.split('\0').filter(Boolean).forEach((f) => set.add(f));
  const b = git(['log', `-n${LIMITS.commits}`, '--name-only', '--format=', '-z'], cwd);
  if (b.ok) b.out.split(/[\0\n]/).map((s) => s.trim()).filter(Boolean).forEach((f) => set.add(f));
  return [...set];
}
