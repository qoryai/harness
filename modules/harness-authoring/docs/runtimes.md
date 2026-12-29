# Runtime facts for agents and skills

This file lists facts about the runtimes that matter when you write the agents and skills of
a harness. Paths are relative to the repository root, because the facts concern other
modules too. A path that starts with `qory` is in the qory repository at commit `b49421da`.

## Claude Code: dontAsk reaches subagents

- A subagent keeps the session's `dontAsk` mode and allow rules. In a read run, qory allows
  Read and Edit in the artifact folder (`qory cmd/settings_inline.go:207-216`). That Edit
  rule allows Write and Edit in the folder, and `dontAsk` denies them elsewhere.
- Claude Code runs its built-in read-only commands, such as `ls` and `grep`, with no rule in
  every mode, so `dontAsk` does not deny them in the main session
  (`qory internal/render/claude/review.go:60-61`). A workflow's session runs only `qory`
  commands and the read forms of `run-artifacts`
  (`modules/harness-authoring/skills/writing-skills/SKILL.md:39-40`), but that is a rule in
  the text of the skill, not an enforced limit.

## Codex: the tools key and the sandbox

- qory writes `shell_tool = false` under `[features]` for an agent whose `tools` key lists
  none of `Read`, `Grep`, `Glob`, `Bash` and `PowerShell`, or whose `disallowedTools` key lists
  `Bash` (`qory docs/harness.md:1018` at commit `f6a1b229`). Whether Codex then runs no
  command for that agent is untested.
- Codex has no setting for any other tool of an agent.
- The documentation of Codex 0.162.1 states that subagents inherit the sandbox and approval
  settings of the parent turn, so no sandbox per agent exists. A reviewer's read-only rule,
  a writer's limit to the artifact folder and the rule on web tools are only in the text of
  the agent.
- Where a sandbox of Codex applies, it limits the effects of commands and file changes for
  every agent alike. In a read run, the read-only mount of the checkout protects the
  checkout (`qory cmd/settings_inline.go:186-196`).
- In a walled headless run, qory starts `codex exec` with `--sandbox danger-full-access`,
  because every other sandbox mode fails inside the wall, and the wall limits what the
  agent changes (`qory internal/render/codex/start.go:143-150`).
- With no sandbox mode, as in a run without a wall, the default of Codex is read-only. From
  the source of Codex, a writer then could not write in the artifact folder, and
  `qory artifact push` could not write the artifact store or reach the network.
- An Explore run on Codex is untested end to end.

## Copilot CLI: the tools key

qory writes an agent's `tools` key unchanged into its Copilot agent file, with Claude Code's
tool names, such as `Read` and `Bash` (`qory internal/render/copilot/copilot.go:114-125`,
`qory internal/render/render.go:2741-2759`). No test checks whether Copilot CLI then limits
the agent to those tools.

## Which runtimes let a subagent start another

A workflow's session starts each agent itself, and no agent starts another
(`modules/harness-authoring/skills/writing-agents/SKILL.md:86-87`), because a subagent
may be unable to start another. From the documentation of each runtime, untested:

- Codex: a subagent cannot start another by default; `agents.max_depth` is 1.
- Gemini CLI and Goose: a subagent cannot start another by default.
- OpenCode: a subagent starts another only with a `task` permission.
- Claude Code: a subagent starts another only when its `tools` key lists `Agent`. No agent
  of this harness does: rule 2 of `scripts/check.sh` fails on an agent that lists `Agent`
  (`scripts/check.sh:380-384`).
