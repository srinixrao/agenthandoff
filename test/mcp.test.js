import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { tmpRepo, read, BIN } from './helpers/index.js';
import { handle } from '../src/mcp/server.js';

test('MCP handle: initialize, tools/list, notifications, unknown method', () => {
  const init = handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
  assert.equal(init.result.protocolVersion, '2025-03-26');
  assert.equal(init.result.serverInfo.name, 'agenthandoff');
  assert.equal(handle({ jsonrpc: '2.0', id: 9, method: 'initialize', params: { protocolVersion: '1999-01-01' } }).result.protocolVersion, '2025-06-18');
  assert.equal(handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const names = handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }).result.tools.map((t) => t.name);
  assert.deepEqual(names, ['get_context', 'snap', 'log_decision', 'resume_prompt']);
  assert.equal(handle({ jsonrpc: '2.0', id: 3, method: 'nope' }).error.code, -32601);
});

test('MCP tools operate on the project and report errors as isError', () => {
  const dir = tmpRepo();
  const call = (name, args) => handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { cwd: dir }).result;

  assert.match(call('get_context', {}).content[0].text, /not set up/);
  assert.match(call('snap', { note: 'via mcp' }).content[0].text, /Snapshot saved/);
  assert.match(read(dir, '.handoff/CONTEXT.md'), /via mcp/);
  assert.match(call('log_decision', { title: 'T', reason: 'R' }).content[0].text, /Logged/);
  const ctx = call('get_context', {}).content[0].text;
  assert.match(ctx, /branch main/);
  assert.match(ctx, /===== \.handoff\/DECISIONS\.md =====[\s\S]*- T/);
  assert.match(call('resume_prompt', { agent: 'codex' }).content[0].text, /AGENTS\.md already/);
  const bad = call('log_decision', { title: 'only' });
  assert.equal(bad.isError, true);
});

test('MCP server speaks newline-delimited JSON-RPC over stdio', async () => {
  const dir = tmpRepo();
  const child = spawn(process.execPath, [BIN, 'mcp'], { cwd: dir, env: { ...process.env, AGENTHANDOFF_NO_CLIPBOARD: '1' } });
  let buf = '';
  child.stdout.on('data', (d) => { buf += d; });
  const msgs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'snap', arguments: { note: 'stdio' } } },
  ];
  child.stdin.write(`${msgs.map((m) => JSON.stringify(m)).join('\n')}\nnot json\n`);
  child.stdin.end();
  const code = await new Promise((r) => child.on('close', r));
  assert.equal(code, 0);
  const lines = buf.trim().split('\n').map((l) => JSON.parse(l)); // every stdout line must be valid JSON
  assert.equal(lines.length, 3);
  assert.equal(lines[0].id, 1);
  assert.match(lines[1].result.content[0].text, /Snapshot saved/);
  assert.equal(lines[2].error.code, -32700);
});
