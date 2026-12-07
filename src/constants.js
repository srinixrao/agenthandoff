// Single source of truth for names. Renaming the project = editing this file.
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export const NAME = 'agenthandoff';
export const VERSION = pkg.version;
export const PKG = pkg.name; // npm package to install/npx (scoped)
export const REPO_URL = (pkg.homepage || 'https://github.com/srinixrao/agenthandoff').replace(/#.*$/, '');

export const DIR = '.handoff';
export const FILES = Object.freeze({
  context: 'CONTEXT.md',
  decisions: 'DECISIONS.md',
  rules: 'RULES.md',
  history: 'history.log',
  gitignore: '.gitignore',
});

export const INSTRUCTION_FILES = Object.freeze(['CLAUDE.md', 'AGENTS.md', '.cursorrules']);
// Always wired (created if missing): the two agents this tool exists to bridge.
export const ALWAYS_WIRED = Object.freeze(['CLAUDE.md', 'AGENTS.md']);

export const MARK = Object.freeze({
  start: '<!-- AGENTHANDOFF:START -->',
  end: '<!-- AGENTHANDOFF:END -->',
  snapStart: '<!-- AGENTHANDOFF:SNAPSHOT:START -->',
  snapEnd: '<!-- AGENTHANDOFF:SNAPSHOT:END -->',
});

export const LIMITS = Object.freeze({
  history: 20,
  recentFiles: 8,
  commits: 5,
  listItems: 20,
  statLines: 15,
  walkFiles: 5000,
  walkDepth: 8,
  staleMs: 2 * 60 * 60 * 1000,
  mcpFileChars: 20000,
});

export const IGNORED_DIRS = Object.freeze(new Set([
  '.git', 'node_modules', DIR, 'dist', 'build', 'out', '.next', '.nuxt', '.turbo',
  '.cache', 'coverage', 'venv', '.venv', '__pycache__', 'target', 'vendor', '.idea', '.vscode',
]));

export const AGENTS = Object.freeze(['claude', 'codex', 'generic']);
