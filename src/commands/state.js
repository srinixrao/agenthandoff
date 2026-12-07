// Shared readers used by snap / resume / status / mcp.
import fs from 'node:fs';
import { LIMITS, DIR } from '../constants.js';
import { handoffFile, readNormalized, readText, writeAtomic } from '../utils/fsx.js';
import * as G from '../utils/git.js';

export function liveGit(root) {
  if (!G.isRepo(root)) return { git: false, gitMissing: !G.gitAvailable() };
  // Our own state files are not "work in progress"; keep them out of the picture.
  const raw = G.status(root);
  const ours = (f) => f === `${DIR}/` || f.startsWith(`${DIR}/`);
  const status = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v.filter((f) => !ours(f))]));
  return {
    git: true,
    branch: G.branch(root),
    head: G.head(root),
    status,
    dirty: G.uncommittedCount(status),
  };
}

export function readHistory(root) {
  const raw = readText(handoffFile(root, 'history'));
  if (!raw) return [];
  return raw.split(/\r?\n/).filter(Boolean).flatMap((l) => {
    try { return [JSON.parse(l)]; } catch { return []; } // tolerate a corrupt line
  });
}

export function appendHistory(root, entry) {
  const all = [...readHistory(root), entry].slice(-LIMITS.history);
  writeAtomic(handoffFile(root, 'history'), `${all.map((e) => JSON.stringify(e)).join('\n')}\n`);
  return all.length;
}

/** Text under "### Immediate Next Step" up to the next heading, comments stripped. */
export function immediateNextStep(root) {
  const { text } = readNormalized(handoffFile(root, 'context'));
  if (!text) return '';
  const lines = text.replace(/<!--[\s\S]*?-->/g, '').split('\n');
  const start = lines.findIndex((l) => /^#{2,4}\s*Immediate Next Step\s*$/i.test(l.trim()));
  if (start === -1) return '';
  const body = [];
  for (const l of lines.slice(start + 1)) {
    if (/^#{1,6}\s/.test(l)) break;
    body.push(l);
  }
  return body
    .map((l) => l.replace(/^\s*[-*]\s*(\[[ x]\]\s*)?/, '').trim())
    .filter(Boolean)
    .join(' ');
}

export const exists = (p) => fs.existsSync(p);
