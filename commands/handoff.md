---
description: Write a handoff (objective, next step, decisions) and snapshot it so another agent can continue
argument-hint: "[note about where you stopped]"
---

The user is about to hand this session to another AI agent (rate limit, tool switch, or end of day). You still hold the reasoning; write it down so nothing is lost.

1. Update `.handoff/CONTEXT.md`. Keep it short and concrete:
   - **Current Objective**: what we are building right now.
   - **Blockers / Gotchas**: anything that wasted time or will.
   - **Immediate Next Step**: the single next action, specific enough to start without questions (file, function, command).
   Do not edit the block between the `AGENTHANDOFF:SNAPSHOT` markers; it is machine-written.
2. For every decision locked in during this session that is not yet in `.handoff/DECISIONS.md`, call the `log_decision` tool (title + why).
3. Call the `snap` tool with note: $ARGUMENTS
   (If the agenthandoff MCP tools are unavailable, run `npx @srinixrao/agenthandoff snap "$ARGUMENTS"` instead.)
4. Show the user the resume prompt the tool returned in a code block, and tell them: paste it into the next agent.
