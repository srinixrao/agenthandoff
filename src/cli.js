import { parseArgs } from 'node:util';
import { NAME, VERSION, REPO_URL, DIR } from './constants.js';
import { createIO } from './utils/log.js';
import { UsageError } from './utils/fsx.js';
import { MarkerError } from './utils/markers.js';
import { fmtAge } from './utils/templates.js';
import { init } from './commands/init.js';
import { snap } from './commands/snap.js';
import { resume, validateAgent } from './commands/resume.js';
import { status } from './commands/status.js';
import { decision } from './commands/decision.js';

const HELP = `${NAME} ${VERSION} - hand off AI coding sessions between Claude Code, Codex, Cursor & co.

Usage: ${NAME} <command> [options]        (alias: handoff)

Commands
  init                       Create ${DIR}/ and wire CLAUDE.md, AGENTS.md (+ .cursorrules if present)
  snap [note]                Capture git + file state into ${DIR}/CONTEXT.md, copy resume prompt (alias: save)
  resume                     Print + copy a resume prompt for the next agent
  status                     Show setup, last snapshot and working-tree summary
  decision "<title>" "<why>" Append a decision to ${DIR}/DECISIONS.md
  mcp                        Run as an MCP server over stdio (for Claude Code, Codex, Cursor)

Options
  -a, --agent <name>   claude | codex | generic (resume, snap)   [default: generic]
      --no-copy        Do not touch the clipboard
      --force          init: overwrite ${DIR}/*.md (old files kept as .bak)
      --if-initialized snap: do nothing unless ${DIR}/ exists (for hooks)
      --cwd <dir>      Run against another directory
      --json           Machine-readable output (status, snap, resume)
  -q, --quiet          Only print essential output
  -h, --help           Show help
  -v, --version        Show version

Examples
  ${NAME} init
  ${NAME} snap "hit 5h limit mid auth-middleware refactor"
  ${NAME} resume --agent codex
  ${NAME} decision "JWT over sessions" "stateless; mobile clients"

${REPO_URL}`;

const OPTIONS = {
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
  agent: { type: 'string', short: 'a' },
  'no-copy': { type: 'boolean' },
  force: { type: 'boolean' },
  'if-initialized': { type: 'boolean' },
  cwd: { type: 'string' },
  json: { type: 'boolean' },
  quiet: { type: 'boolean', short: 'q' },
};

const ALIASES = { save: 'snap', st: 'status', d: 'decision' };

function clipLine(io, clip) {
  if (clip.copied) io.info(`${io.c.green('ok')} Resume prompt copied to clipboard ${io.c.dim(`(${clip.via})`)}`);
  else if (clip.reason === 'skipped' || clip.reason === 'disabled') io.info(io.c.dim('Clipboard skipped.'));
  else io.warn(`Clipboard unavailable (${clip.reason}). Copy the prompt with \`${NAME} resume\`.`);
}

export async function run(argv = process.argv.slice(2), env = {}) {
  let parsed;
  const io0 = createIO(env);
  try {
    parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  } catch (e) {
    io0.error(`${e.message}\nRun \`${NAME} --help\` for usage.`);
    return 2;
  }
  const { values: v, positionals } = parsed;
  const io = createIO({ ...env, quiet: v.quiet });
  if (v.version) { io.out(VERSION); return 0; }

  const raw = positionals[0];
  const cmd = ALIASES[raw] || raw;
  if (v.help || !cmd || cmd === 'help') { io.out(HELP); return cmd || v.help ? 0 : 2; }

  const cwd = v.cwd || process.cwd(); // empty --cwd "" (unset hook var) falls back to cwd
  const copy = !v['no-copy'];

  try {
    switch (cmd) {
      case 'init': {
        const r = init({ cwd, force: v.force });
        io.info(`${io.c.bold(NAME)} initialized in ${r.root}`);
        for (const f of r.files) io.info(`  ${f.action === 'kept' || f.action === 'unchanged' ? io.c.dim('-') : io.c.green('+')} ${f.file.padEnd(24)} ${io.c.dim(f.action)}`);
        if (!r.git) io.warn('Not a git repository: snapshots will be filesystem-only.');
        io.info(`\nNext: fill in ${DIR}/CONTEXT.md, then \`${NAME} snap\` before you switch agents.`);
        return 0;
      }
      case 'snap': {
        const agent = validateAgent(v.agent);
        const r = snap({ cwd, note: positionals.slice(1).join(' '), copy, agent, ifInitialized: v['if-initialized'] });
        if (r.skipped) return 0;
        if (v.json) { io.out(JSON.stringify({ root: r.root, snapshot: r.data, prompt: r.prompt, clipboard: r.clip }, null, 2)); return 0; }
        if (r.autoInit) io.info(io.c.dim(`(first run: created ${DIR}/ and wired CLAUDE.md / AGENTS.md)`));
        const d = r.data;
        const summary = d.git
          ? `${d.branch} @ ${d.head?.hash ?? 'no commits'} | ${d.status.staged.length} staged, ${d.status.modified.length} modified, ${d.status.untracked.length} untracked${d.status.conflicted.length ? `, ${d.status.conflicted.length} conflicted` : ''}`
          : 'filesystem-only (no git)';
        io.info(`${io.c.green('ok')} Snapshot saved  ${io.c.dim(summary)}`);
        clipLine(io, r.clip);
        io.info(`${io.c.cyan('->')} Open your next agent and paste. ${io.c.dim(`(or run \`${NAME} resume\`)`)}`);
        return 0;
      }
      case 'resume': {
        const r = resume({ cwd, agent: v.agent, copy });
        if (v.json) { io.out(JSON.stringify({ root: r.root, prompt: r.prompt, clipboard: r.clip }, null, 2)); return 0; }
        io.out(r.prompt);
        // Status goes to stderr so `resume > prompt.txt` stays clean.
        const errStream = env.stderr || process.stderr;
        const err = createIO({ stdout: errStream, stderr: errStream, quiet: v.quiet });
        err.info('');
        clipLine(err, r.clip);
        return 0;
      }
      case 'status': {
        const s = status({ cwd });
        if (v.json) { io.out(JSON.stringify(s, null, 2)); return 0; }
        const yes = io.c.green('yes');
        const no = io.c.yellow('no');
        io.out(`${io.c.bold(NAME)} status  ${io.c.dim(s.root)}`);
        io.out(`  initialized      ${s.initialized ? yes : `${no}  (run \`${NAME} init\`)`}`);
        for (const f of s.instructions) {
          const state = f.wired ? yes : f.exists ? `${no}  (exists, not wired)` : io.c.dim('absent');
          io.out(`  ${f.file.padEnd(16)} ${state}`);
        }
        io.out(`  last snapshot    ${s.lastSnapshot ? `${fmtAge(s.lastSnapshot.ageMs)} ago${s.lastSnapshot.note ? io.c.dim(` - ${s.lastSnapshot.note}`) : ''}` : io.c.dim('never')}`);
        io.out(`  branch           ${s.git ? `${s.branch}${s.head ? io.c.dim(` @ ${s.head.hash}`) : ''}` : io.c.dim('not a git repo')}`);
        if (s.git) io.out(`  uncommitted      ${s.uncommitted}`);
        return 0;
      }
      case 'decision': {
        const r = decision({ cwd, title: positionals[1], reason: positionals.slice(2).join(' ') });
        io.info(`${io.c.green('ok')} Logged to ${DIR}/DECISIONS.md`);
        io.info(io.c.dim(r.entry));
        return 0;
      }
      case 'mcp': {
        const { startServer } = await import('./mcp/server.js');
        await startServer({ cwd: v.cwd });
        return 0;
      }
      default:
        io.error(`Unknown command "${raw}". Commands: init, snap, resume, status, decision, mcp.`);
        return 2;
    }
  } catch (e) {
    // Hook mode must never block the host agent: report, then exit 0.
    const hook = v['if-initialized'];
    if (e instanceof UsageError) { io.error(e.message); return hook ? 0 : 2; }
    if (hook) { io.error(e.message); return 0; }
    if (e instanceof MarkerError) { io.error(e.message); return 1; }
    io.error(`${e.message}${process.env.AGENTHANDOFF_DEBUG ? `\n${e.stack}` : ''}`);
    return 1;
  }
}
