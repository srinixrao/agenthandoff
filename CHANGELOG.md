# Changelog

All notable changes are documented here. This project follows [Semantic Versioning](https://semver.org).

## [0.1.0] - unreleased

### Added
- `init`, `snap` (`save`), `resume`, `status`, `decision` commands.
- Zero-dependency MCP server (`agenthandoff mcp`) with `get_context`, `snap`, `log_decision`, `resume_prompt`.
- Claude Code plugin: `/handoff`, `/resume`, auto-snapshot on `PreCompact` and `SessionEnd`.
- Cross-platform clipboard (pbcopy, PowerShell/clip, wl-copy, xclip, xsel, WSL clip.exe).
