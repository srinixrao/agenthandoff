import { projectRoot, handoffFile, isInitialized, readNormalized, writeAtomic, UsageError } from '../utils/fsx.js';
import { decisionEntry } from '../utils/templates.js';
import { init } from './init.js';

export function decision({ cwd, title, reason, now = new Date() } = {}) {
  if (!title || !String(title).trim() || !reason || !String(reason).trim()) {
    throw new UsageError('Usage: agenthandoff decision "<title>" "<reason>"');
  }
  const root = projectRoot(cwd);
  const autoInit = !isInitialized(root);
  if (autoInit) init({ cwd: root });

  const p = handoffFile(root, 'decisions');
  const { text, eol } = readNormalized(p);
  const entry = decisionEntry(now, title, reason);
  writeAtomic(p, `${(text ?? '').replace(/\s+$/, '')}\n\n${entry}\n`, eol);
  return { root, entry, autoInit };
}
