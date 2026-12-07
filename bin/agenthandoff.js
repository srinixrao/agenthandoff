#!/usr/bin/env node
// Entry point. Version check runs before any module that needs newer Node is loaded.
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 18 || (major === 18 && minor < 3)) {
  process.stderr.write(`agenthandoff needs Node.js >= 18.3 (you have ${process.versions.node}).\n`);
  process.exit(1);
}

const { run } = await import('../src/cli.js');
process.exitCode = await run();
