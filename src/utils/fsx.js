// Filesystem helpers: project root, safe writes, EOL-preserving edits, recent-file scan.
import fs from 'node:fs';
import path from 'node:path';
import { DIR, FILES, IGNORED_DIRS, LIMITS } from '../constants.js';
import { isRepo, repoRoot, candidateFiles } from './git.js';

export function projectRoot(cwd) {
  const start = path.resolve(cwd || process.cwd());
  if (!fs.existsSync(start) || !fs.statSync(start).isDirectory()) {
    throw new UsageError(`Not a directory: ${start}`);
  }
  return repoRoot(start) || start;
}

export const handoffDir = (root) => path.join(root, DIR);
export const handoffFile = (root, key) => path.join(root, DIR, FILES[key]);
export const isInitialized = (root) => fs.existsSync(handoffFile(root, 'context'));

export class UsageError extends Error {
  constructor(msg) { super(msg); this.name = 'UsageError'; }
}

export function readText(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return null; }
}

/** Read a file normalized to \n, remembering its original line ending. */
export function readNormalized(p) {
  const raw = readText(p);
  if (raw === null) return { text: null, eol: '\n' };
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  return { text: raw.replace(/\r\n/g, '\n'), eol };
}

/** Write via temp file + rename so a crash/ctrl-c never leaves a half-written file. */
export function writeAtomic(p, text, eol = '\n') {
  const data = eol === '\n' ? text : text.replace(/\n/g, eol);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, data, 'utf8');
    fs.renameSync(tmp, p);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* ignore */ }
    if (e.code === 'EPERM' || e.code === 'EBUSY' || e.code === 'EACCES') {
      fs.writeFileSync(p, data, 'utf8'); // Windows: target locked by an editor; fall back.
    } else {
      throw e;
    }
  }
}

const toPosix = (p) => p.split(path.sep).join('/');

function isIgnoredRel(rel) {
  return rel.split('/').some((seg) => IGNORED_DIRS.has(seg));
}

function walk(root) {
  const out = [];
  const stack = [{ dir: root, depth: 0 }];
  while (stack.length && out.length < LIMITS.walkFiles) {
    const { dir, depth } = stack.pop();
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (e.isSymbolicLink()) continue; // never escape the project
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!IGNORED_DIRS.has(e.name) && depth < LIMITS.walkDepth) stack.push({ dir: full, depth: depth + 1 });
      } else if (e.isFile()) {
        out.push(toPosix(path.relative(root, full)));
        if (out.length >= LIMITS.walkFiles) break;
      }
    }
  }
  return out;
}

/** Top-N files by mtime. Uses git's view (respects .gitignore) inside repos, a bounded walk otherwise. */
export function recentFiles(root, n = LIMITS.recentFiles) {
  const candidates = isRepo(root) ? candidateFiles(root) : walk(root);
  const stats = [];
  for (const rel of candidates) {
    const posix = toPosix(rel);
    if (isIgnoredRel(posix)) continue;
    try {
      const st = fs.lstatSync(path.join(root, rel));
      if (st.isFile()) stats.push({ file: posix, mtime: st.mtimeMs });
    } catch { /* deleted/renamed — skip */ }
  }
  return stats.sort((a, b) => b.mtime - a.mtime).slice(0, n).map((s) => s.file);
}
