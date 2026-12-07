<div align="center">

# agenthandoff

**Hit your rate limit? Switch AI agents without re-explaining anything.**

Hand a live coding session from Claude Code to Codex to Cursor (and back) in one command.<br>
Zero dependencies. Zero API keys. Works offline.

[![npm](https://img.shields.io/npm/v/%40srinixrao%2Fagenthandoff.svg)](https://www.npmjs.com/package/@srinixrao/agenthandoff)
[![CI](https://github.com/srinixrao/agenthandoff/actions/workflows/ci.yml/badge.svg)](https://github.com/srinixrao/agenthandoff/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen.svg)

<!-- TODO: replace with a 20-second GIF: limit hit -> handoff snap -> paste into Codex -> it just continues -->

</div>

---

## The problem

You're 2 hours into a refactor with Claude Code. You hit the 5-hour limit. You open Codex and spend 15 minutes re-explaining the goal, what's done, what you decided and why, and what's next. Then Codex "fixes" a decision you settled an hour ago.

## The fix

```bash
npx @srinixrao/agenthandoff snap "hit limit mid auth refactor"
```

That reads the real state of your repo (branch, commits, staged, modified and untracked files, diff stats, recently touched files) and writes it to `.handoff/CONTEXT.md`. It also copies a short resume prompt to your clipboard. Paste it into the next agent and it continues where the last one stopped.

No LLM call. No account. agenthandoff gathers the facts; the incoming agent does the reasoning.

---

## Install

Pick one. All of them run the same code.

| You use | Install |
|---|---|
| Any terminal | `npx @srinixrao/agenthandoff init`, or install globally with `npm i -g @srinixrao/agenthandoff` (then just type `agenthandoff` or `handoff`) |
| **Claude Code** (recommended) | `/plugin marketplace add srinixrao/agenthandoff` then `/plugin install agenthandoff@agenthandoff` |
| **Codex CLI** | Add the MCP server to `~/.codex/config.toml` ([snippet](#mcp-server-codex-cursor-others)) |
| **Cursor** | Add the MCP server to `.cursor/mcp.json` ([snippet](#mcp-server-codex-cursor-others)) |

Requires Node.js 18.3+ and (optionally) git. macOS, Linux, Windows and WSL.

## 30-second quickstart

```bash
# once per project
npx @srinixrao/agenthandoff init
```

This creates `.handoff/` and wires `CLAUDE.md` and `AGENTS.md`, so every agent reads the shared state automatically.

**When you hit a limit in Claude Code:**

```
/handoff hit 5h limit mid auth refactor
```

Claude writes down the objective, the immediate next step and any decisions it locked in while it still has the context, then snapshots git. (Without the plugin: `npx @srinixrao/agenthandoff snap "..."`.)

**In Codex (or any agent):** paste. The resume prompt is already on your clipboard:

```
You are taking over an in-progress coding session from another AI agent (handoff via agenthandoff).

Workspace: branch feat/auth @ 3f9c2a1 "add session middleware", 4 uncommitted file(s).
Last snapshot: 2m ago - "hit 5h limit mid auth refactor".
Immediate next step (from CONTEXT.md): Wire refresh-token rotation in src/auth/refresh.ts

Do this now, in order:
1. Read .handoff/CONTEXT.md, .handoff/DECISIONS.md and .handoff/RULES.md.
2. Run `git status`, `git diff` and `git diff --cached` to verify the real code state. ...
3. Reply with exactly 3 bullets: the goal, where the work stands, what you will do next.
4. Then continue immediately from "Immediate Next Step". Do not re-ask questions settled in DECISIONS.md ...
```

**Coming back later:** `npx @srinixrao/agenthandoff resume --agent claude`.

## What it creates

```
.handoff/
  CONTEXT.md     objective, blockers, immediate next step + machine-written Latest Snapshot
  DECISIONS.md   "what we decided and why", so agents stop undoing settled work
  RULES.md       stack, conventions, do-not-touch list
  history.log    last 20 snapshots (git-ignored)
CLAUDE.md        + a small delimited block pointing at .handoff/
AGENTS.md        + the same block (Codex, and others that read AGENTS.md)
.cursorrules     + the same block, only if the file already exists
```

Commit `.handoff/*.md`. The state then travels with the branch, and a teammate (human or AI) can pick it up too.

## Commands

| Command | What it does |
|---|---|
| `agenthandoff init [--force]` | Create `.handoff/` and wire instruction files. Safe to re-run: never duplicates blocks and never overwrites your edits (`--force` resets and keeps a `.bak`). |
| `agenthandoff snap [note]` | Capture git + filesystem state into CONTEXT.md, append to history, copy the resume prompt. Alias: `save`. |
| `agenthandoff resume [--agent claude\|codex\|generic]` | Print the resume prompt (stdout) and copy it. |
| `agenthandoff status` | Setup check, last snapshot age, branch, uncommitted count. |
| `agenthandoff decision "<title>" "<why>"` | Append a timestamped decision to DECISIONS.md. |
| `agenthandoff mcp` | Run as an MCP server over stdio. |

Common flags: `--no-copy`, `--json`, `--cwd <dir>`, `-q/--quiet`. `handoff` works as a short alias for `agenthandoff`.

## Claude Code plugin

The plugin adds:

- **`/handoff [note]`**: Claude updates CONTEXT.md and DECISIONS.md with what's in its head, then snapshots. This is the best handoff you can get, because the outgoing agent writes it.
- **`/resume`**: pick up a handed-off session.
- **Auto-snapshot hooks** on `PreCompact` and `SessionEnd`, so state is saved even if you forget. They only run in projects where you ran `init`, and they never block Claude.
- **MCP tools** `get_context`, `snap`, `log_decision`, `resume_prompt`.

## MCP server (Codex, Cursor, others)

**Codex**, `~/.codex/config.toml`:

```toml
[mcp_servers.agenthandoff]
command = "npx"
args = ["-y", "@srinixrao/agenthandoff", "mcp"]
```

**Cursor**, `.cursor/mcp.json`:

```json
{ "mcpServers": { "agenthandoff": { "command": "npx", "args": ["-y", "@srinixrao/agenthandoff", "mcp"] } } }
```

Each tool accepts an optional `cwd` if your client starts servers outside the project.

## Safety and privacy

- **Reads, never runs your code.** It only calls read-only git commands (`status`, `log`, `diff --stat`) with no shell, and sets `GIT_OPTIONAL_LOCKS=0` so it never contends with your git.
- **File names and stats, not file contents.** Snapshots and prompts contain paths and line counts, never your source or diffs. Nothing secret lands on your clipboard.
- **No network, no telemetry, no API keys.** Ever.
- **Never clobbers your files.** Instruction files are only touched between `<!-- AGENTHANDOFF:START/END -->` markers. Writes are atomic. Broken markers stop with a clear error instead of guessing.

## FAQ

**Why not just ask the agent to summarize?** Do that too; `/handoff` does exactly that. But an agent at its limit can't always, and summaries drift from reality. Git doesn't.

**Does it work without git?** Yes. You get a filesystem-only snapshot (recently modified files, notes).

**Monorepo or subfolder?** It always resolves to the git root.

## Contributing

Issues and PRs welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). `npm test` runs the whole suite (Node's built-in runner, no install needed).

## Sponsors

agenthandoff is free and MIT-licensed, built and maintained in spare time. Sponsorship keeps it fast, tested on every OS, and compatible with each new agent release.

**Individuals:** a [star](https://github.com/srinixrao/agenthandoff) helps other developers find it. [Sponsoring](https://github.com/sponsors/srinixrao) at any amount keeps it maintained.

**Companies:** if your team relies on agenthandoff, sponsor it and get:

- your logo and link in this section,
- priority on your bug reports and feature requests,
- a say in the roadmap (team handoff, shared rules across repos, more agents).

Start at [github.com/sponsors/srinixrao](https://github.com/sponsors/srinixrao), or open an issue titled "Sponsorship" to talk first.

<!-- sponsors:start -->
_Your logo here. Be the first sponsor._
<!-- sponsors:end -->

## Author

Created and maintained by **[Sridhar Rao](https://github.com/srinixrao)**.

MIT © Sridhar Rao
