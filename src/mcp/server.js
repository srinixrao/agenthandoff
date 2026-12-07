// Zero-dependency MCP server (JSON-RPC 2.0, newline-delimited over stdio).
// stdout is the protocol channel: nothing else may write to it.
import readline from 'node:readline';
import path from 'node:path';
import { NAME, PKG, VERSION, DIR, LIMITS } from '../constants.js';
import { projectRoot, handoffFile, isInitialized, readText, UsageError } from '../utils/fsx.js';
import { snap } from '../commands/snap.js';
import { buildPrompt } from '../commands/resume.js';
import { decision } from '../commands/decision.js';
import { status } from '../commands/status.js';

const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05'];

const cwdProp = {
  cwd: { type: 'string', description: 'Absolute path of the project. Defaults to the directory the server was started in.' },
};

export const TOOLS = [
  {
    name: 'get_context',
    description: `Read this project's shared handoff state (${DIR}/CONTEXT.md, DECISIONS.md, RULES.md) plus a live git summary. Call at the start of a session.`,
    inputSchema: { type: 'object', properties: { ...cwdProp }, additionalProperties: false },
  },
  {
    name: 'snap',
    description: `Record a snapshot of the current git/file state into ${DIR}/CONTEXT.md. Call before ending a session or when the user is about to switch agents. Update CONTEXT.md's objective and "Immediate Next Step" first.`,
    inputSchema: {
      type: 'object',
      properties: { note: { type: 'string', description: 'Short note on where the work stands.' }, ...cwdProp },
      additionalProperties: false,
    },
  },
  {
    name: 'log_decision',
    description: `Append a settled decision to ${DIR}/DECISIONS.md so future agents do not undo it.`,
    inputSchema: {
      type: 'object',
      properties: { title: { type: 'string' }, reason: { type: 'string' }, ...cwdProp },
      required: ['title', 'reason'],
      additionalProperties: false,
    },
  },
  {
    name: 'resume_prompt',
    description: 'Build the handoff prompt to paste into another agent.',
    inputSchema: {
      type: 'object',
      properties: { agent: { type: 'string', enum: ['claude', 'codex', 'generic'] }, ...cwdProp },
      additionalProperties: false,
    },
  },
];

const clip = (s) => (s.length > LIMITS.mcpFileChars ? `${s.slice(0, LIMITS.mcpFileChars)}\n...[truncated]` : s);

function resolveCwd(args, fallback) {
  const c = args?.cwd || fallback;
  return c ? path.resolve(c) : process.cwd();
}

export function callTool(name, args = {}, fallbackCwd) {
  const cwd = resolveCwd(args, fallbackCwd);
  switch (name) {
    case 'get_context': {
      const root = projectRoot(cwd);
      if (!isInitialized(root)) {
        return `${NAME} is not set up in ${root}. Run \`npx ${PKG} init\` (or call the snap tool, which sets it up) to start tracking handoff state.`;
      }
      const s = status({ cwd: root });
      const git = s.git ? `branch ${s.branch} @ ${s.head?.hash ?? '(no commits)'}, ${s.uncommitted} uncommitted file(s)` : 'not a git repository';
      const parts = ['context', 'decisions', 'rules'].map((k) => `===== ${DIR}/${path.basename(handoffFile(root, k))} =====\n${clip(readText(handoffFile(root, k)) || '(empty)')}`);
      return `Project: ${root}\nGit: ${git}\n\n${parts.join('\n\n')}`;
    }
    case 'snap': {
      const r = snap({ cwd, note: args.note || '', copy: false });
      return `Snapshot saved to ${DIR}/CONTEXT.md.\n\nResume prompt for the next agent:\n\n${r.prompt}`;
    }
    case 'log_decision': {
      const r = decision({ cwd, title: args.title, reason: args.reason });
      return `Logged to ${DIR}/DECISIONS.md:\n${r.entry}`;
    }
    case 'resume_prompt':
      return buildPrompt({ root: projectRoot(cwd), agent: args.agent });
    default:
      throw new UsageError(`Unknown tool: ${name}`);
  }
}

/** Handle one JSON-RPC message. Returns a response object, or null for notifications. */
export function handle(msg, ctx = {}) {
  const isRequest = msg && Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== null;
  const reply = (result) => (isRequest ? { jsonrpc: '2.0', id: msg.id, result } : null);
  const fail = (code, message) => (isRequest ? { jsonrpc: '2.0', id: msg.id, error: { code, message } } : null);

  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(-32600, 'Invalid Request');

  switch (msg.method) {
    case 'initialize': {
      const asked = msg.params?.protocolVersion;
      return reply({
        protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: NAME, version: VERSION },
        instructions: `Shared handoff state lives in ${DIR}/. Call get_context at session start; call snap (after updating CONTEXT.md) before stopping.`,
      });
    }
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: TOOLS });
    case 'tools/call': {
      const { name, arguments: args } = msg.params || {};
      if (!TOOLS.some((t) => t.name === name)) return fail(-32602, `Unknown tool: ${name}`);
      try {
        return reply({ content: [{ type: 'text', text: callTool(name, args, ctx.cwd) }], isError: false });
      } catch (e) {
        return reply({ content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true });
      }
    }
    default:
      if (msg.method.startsWith('notifications/')) return null;
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}

export function startServer({ cwd, input = process.stdin, output = process.stdout } = {}) {
  const ctx = { cwd: cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd() };
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  const send = (obj) => output.write(`${JSON.stringify(obj)}\n`);
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    const res = handle(msg, ctx);
    if (res) send(res);
  });
  return new Promise((resolve) => rl.on('close', resolve));
}
