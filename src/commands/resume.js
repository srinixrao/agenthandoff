import { AGENTS } from '../constants.js';
import { projectRoot, UsageError } from '../utils/fsx.js';
import { copyToClipboard } from '../utils/clipboard.js';
import { resumePrompt } from '../utils/templates.js';
import { liveGit, readHistory, immediateNextStep } from './state.js';

export function validateAgent(agent) {
  const a = (agent || 'generic').toLowerCase();
  if (!AGENTS.includes(a)) throw new UsageError(`Unknown --agent "${agent}". Use one of: ${AGENTS.join(', ')}.`);
  return a;
}

export function buildPrompt({ root, agent = 'generic', now = new Date() }) {
  const history = readHistory(root);
  return resumePrompt({
    agent: validateAgent(agent),
    live: liveGit(root),
    last: history[history.length - 1] || null,
    nextStep: immediateNextStep(root),
    now,
  });
}

export function resume({ cwd, agent, copy = true, now = new Date(), clipboard = copyToClipboard } = {}) {
  const root = projectRoot(cwd);
  const prompt = buildPrompt({ root, agent, now });
  const clip = copy ? clipboard(prompt) : { copied: false, reason: 'skipped' };
  return { root, prompt, clip };
}
