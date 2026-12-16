# agent-setup-wizard: set up AGENTS.md for Claude Code, Codex and Gemini CLI in one command

```
npx agent-setup-wizard init --yes     # AGENTS.md from your repo + native wiring for each agent
npx agent-setup-wizard budget         # always-loaded tokens per agent, biggest sections
npx agent-setup-wizard doctor --max 2500
```

- **Facts from your repo.** Commands come from `package.json` scripts, `pyproject.toml`, `Cargo.toml`, `go.mod` and Makefile targets. The generated AGENTS.md (Commands, Layout, Conventions, Don't) targets 2,000 tokens or fewer. An existing AGENTS.md is never overwritten.
- **No symlinks.** Codex reads AGENTS.md natively. `CLAUDE.md` gets one line, `@AGENTS.md`. Gemini gets `context.fileName: ["AGENTS.md", ...]` merged into `.gemini/settings.json` with your other settings kept. A symlinked file is left alone.
- **A budget you can see.** `budget` follows `@imports` (with a cycle guard) in project and user instruction files and counts tokens as characters / 4. Skill descriptions and MCP tool lists are not counted. `--max N` exits 1 when an agent is over.
- **Doctor.** Checks that AGENTS.md exists, each agent is wired, and every command AGENTS.md documents still exists (package.json scripts, Makefile targets, binaries on PATH). Exit 1 on problems; use it in CI.
- **Clean uninstall.** `.agent-setup/manifest.json` records every file and key written with a hash; `uninstall` reverts exactly those and exits 3 if you edited a file since, unless `--force`.
- `skills-check <name>` scans every agent's skill folders for name collisions before you add a skill.

No skills, personas, MCP servers, memory servers or model calls are installed. Interactive prompts only when run in a terminal without `--yes`.

MIT licensed.
