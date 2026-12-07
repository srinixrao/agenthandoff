import path from 'node:path';
import { INSTRUCTION_FILES, MARK } from '../constants.js';
import { projectRoot, isInitialized, readText } from '../utils/fsx.js';
import { hasBlock } from '../utils/markers.js';
import { liveGit, readHistory } from './state.js';

export function status({ cwd, now = new Date() } = {}) {
  const root = projectRoot(cwd);
  const instructions = INSTRUCTION_FILES.map((name) => {
    const text = readText(path.join(root, name));
    return { file: name, exists: text !== null, wired: text !== null && hasBlock(text, MARK.start, MARK.end) };
  });
  const history = readHistory(root);
  const last = history[history.length - 1] || null;
  const live = liveGit(root);
  return {
    root,
    initialized: isInitialized(root),
    instructions,
    lastSnapshot: last ? { ...last, ageMs: now.getTime() - Date.parse(last.ts) } : null,
    git: live.git,
    branch: live.branch ?? null,
    head: live.head ?? null,
    uncommitted: live.dirty ?? null,
  };
}
