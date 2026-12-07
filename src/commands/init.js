import fs from 'node:fs';
import path from 'node:path';
import { MARK, INSTRUCTION_FILES, ALWAYS_WIRED } from '../constants.js';
import { projectRoot, handoffFile, readNormalized, writeAtomic } from '../utils/fsx.js';
import { upsertBlock } from '../utils/markers.js';
import { isRepo } from '../utils/git.js';
import {
  contextTemplate, decisionsTemplate, rulesTemplate, gitignoreTemplate, injectionBody,
} from '../utils/templates.js';

/**
 * Scaffold .handoff/ and wire agent instruction files. Idempotent.
 * @returns {{root:string, git:boolean, files:{file:string, action:string}[]}}
 */
export function init({ cwd, force = false } = {}) {
  const root = projectRoot(cwd);
  const files = [];
  const rel = (p) => path.relative(root, p).split(path.sep).join('/');

  const scaffold = [
    ['context', contextTemplate()],
    ['decisions', decisionsTemplate()],
    ['rules', rulesTemplate()],
    ['gitignore', gitignoreTemplate()],
  ];
  for (const [key, content] of scaffold) {
    const p = handoffFile(root, key);
    const exists = fs.existsSync(p);
    if (exists && !force) {
      files.push({ file: rel(p), action: 'kept' });
      continue;
    }
    if (exists) fs.copyFileSync(p, `${p}.bak`);
    writeAtomic(p, content);
    files.push({ file: rel(p), action: exists ? 'overwritten (backup: .bak)' : 'created' });
  }

  for (const name of INSTRUCTION_FILES) {
    const p = path.join(root, name);
    const exists = fs.existsSync(p);
    if (!exists && !ALWAYS_WIRED.includes(name)) continue; // only wire .cursorrules if the user has one
    const { text, eol } = readNormalized(p);
    const res = upsertBlock(text ?? '', MARK.start, MARK.end, injectionBody());
    if (res.action !== 'unchanged') writeAtomic(p, res.text, eol);
    files.push({ file: name, action: !exists ? 'created' : res.action === 'appended' ? 'wired' : res.action });
  }

  return { root, git: isRepo(root), files };
}
