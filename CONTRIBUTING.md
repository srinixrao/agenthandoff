# Contributing

Thanks for helping. A few ground rules keep agenthandoff easy to install and safe to run.

## Principles
1. **Zero runtime dependencies.** Only Node built-ins. PRs that add a dependency will be declined unless there is no reasonable alternative.
2. **Never destroy user content.** Edit only between markers; write atomically; fail loudly on ambiguity.
3. **No network, no telemetry.**
4. **File names, not file contents** in snapshots and prompts.
5. **Works on macOS, Linux and Windows** with Node 18.3+.

## Develop
```bash
git clone https://github.com/srinixrao/agenthandoff && cd agenthandoff
npm test             # node --test, no install needed
npm link             # puts `agenthandoff` / `handoff` on your PATH
```

## Pull requests
- Add or update tests for every behaviour change (`test/*.test.js`).
- Update `CHANGELOG.md` under "unreleased".
- Keep generated prompts ASCII and short; every token costs the user.
