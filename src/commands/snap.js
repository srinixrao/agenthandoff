import { MARK } from '../constants.js';
import { projectRoot, handoffFile, isInitialized, readNormalized, writeAtomic, recentFiles } from '../utils/fsx.js';
import { upsertBlock } from '../utils/markers.js';
import * as G from '../utils/git.js';
import { copyToClipboard } from '../utils/clipboard.js';
import { renderSnapshot, fmtLocal } from '../utils/templates.js';
import { init } from './init.js';
import { liveGit, appendHistory } from './state.js';
import { buildPrompt } from './resume.js';

export function gather(root, now, note) {
  const live = liveGit(root);
  const d = { ts: now.toISOString(), local: fmtLocal(now), note: note || '', ...live, recent: recentFiles(root) };
  if (live.git) {
    d.commits = G.recentCommits(root);
    d.diff = G.diffStat(root);
    d.diffCached = G.diffStatCached(root);
  }
  return d;
}

/**
 * Capture ground truth into CONTEXT.md + history.log and build the resume prompt.
 * @param {{cwd?:string, note?:string, now?:Date, copy?:boolean, agent?:string, ifInitialized?:boolean, clipboard?:Function}} o
 */
export function snap({
  cwd, note = '', now = new Date(), copy = true, agent = 'generic', ifInitialized = false, clipboard = copyToClipboard,
} = {}) {
  const root = projectRoot(cwd);
  let autoInit = false;
  if (!isInitialized(root)) {
    if (ifInitialized) return { root, skipped: true };
    init({ cwd: root });
    autoInit = true;
  }

  const data = gather(root, now, note);
  const ctxPath = handoffFile(root, 'context');
  const { text, eol } = readNormalized(ctxPath);
  const res = upsertBlock(text ?? '', MARK.snapStart, MARK.snapEnd, renderSnapshot(data), { heading: '## Latest Snapshot' });
  writeAtomic(ctxPath, res.text, eol);

  const counts = data.git
    ? Object.fromEntries(Object.entries(data.status).map(([k, v]) => [k, v.length]))
    : null;
  appendHistory(root, {
    ts: data.ts,
    note: data.note,
    branch: data.branch ?? null,
    head: data.head?.hash ?? null,
    counts,
  });

  const prompt = buildPrompt({ root, agent, now });
  const clip = copy ? clipboard(prompt) : { copied: false, reason: 'skipped' };
  return { root, data, prompt, clip, autoInit, skipped: false };
}
