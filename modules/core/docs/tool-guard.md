# The tool guard and the step limit

This file explains the limits of `hooks/tool-guard.cjs` and `hooks/step-limit.cjs` that the
code comments do not state, and the measurements and runtime versions behind them. Paths
are relative to `modules/core/`.

## Cost of a call

The `PreToolUse` hook runs the guard before every tool call. Each call costs about 30 ms,
the start of `node`: on a Mac with Node 24, a call that the guard lets run took 30.5 ms,
and `node -e 0` took 27.4 ms.

## What the guard does not cover

- On Gemini CLI, Cursor and Copilot CLI, no guard protects `.step-reports` or the report
  files `.reports/<agent>-<n>.md`, so the session and any agent can write a report there.
  qory writes no `tools` key into an agent file for Gemini CLI and Cursor, so an agent
  there can write any file. On Copilot CLI, qory drops Write from the `tools` key of an
  agent whose `writes` key lists no file, such as `questions-reviewer` (qory 13304f24).
  That agent's report reaches `.reports` only through the session's copy of it.
- An agent can write its report file again after the report check, or write the file of
  another start, such as `questions-reviewer-1.md` in place of `questions-reviewer-2.md`.
  The end check then finds a report that changed after its check, or a newest report with
  no check.
- The report check reads the report file, not the text that the agent returns. The agent
  writes the text that it returns, and the session compares only the last word and the
  count of findings, which it passes to `checks.cjs report --returned`.
- When the agent wrote no report file, the main session writes the report that the agent
  returned, on every runtime, and the report check cannot tell who wrote the file. The
  guard denies the main session only a write over a report file that exists.
- A tool of an MCP server that writes files passes without a check. Verify's
  `lock --verify --version <N>` still keeps the lock for its writes.
- No guard records which agent wrote a report, on any runtime. A report needs no such
  record, because each reviewer runs in a separate session.
- A shell command of the main session is no edit, so the main session can run `qory` and
  `checks.cjs`.
- The `Skill` tool is allowed. The guard does not read the front matter of a skill, such as
  allowed tools and hooks, or a command that a skill file contains and the session runs.
  The skills of this harness have none.
- A runtime that removes the shell and network tools of a reviewer from the start does not
  depend on the guard: the guard is the second layer, and it cannot add a tool that the
  runtime does not provide.
- Two MCP servers whose ids give the same name after Codex replaces their characters rename
  the tools of both, and the guard then denies them.
- The names of the review tools of Codex, `REVIEW_MCP_PREFIX` and `REVIEW_MCP_TOOLS`
  (`hooks/tool-guard.cjs:3526-3527`), follow the source of Codex rust-v0.169.0. They were
  not run against Codex 0.169.0.

## A guard that runs past its timeout

The `PreToolUse` hook of Claude Code has a timeout of 120 seconds and the key
`onFailure: "block"` (`settings/claude/settings.json:11-12`). A guard that runs past the
timeout, such as during a slow pull of the lock, blocks the call on Claude Code 2.1.295 or
later. Earlier Claude Code builds drop that key, and there, as on Codex, such a call runs.
A change to a locked file still fails Verify's `lock --verify --version <N>`.

## The files of a module in the home

qory links each module of the home to its source, so in a linked compose the file that the
step limit and the `writes` key read is the file of the module source
(`hooks/step-limit.cjs:230-232`). A session that runs with no wall can write that file by
its real path, as its user can. A walled run, or a run that hides the harness, copies the
modules into the home, where the guard keeps them.

## The step limit on each runtime

- Claude Code: in a probe run of Claude Code 2.1.325, four reads at once gave one
  `PostToolBatch` with four calls.
- Codex: `PreModelRequest` runs before each model request, with `agent_id` and
  `agent_type` in an agent, as `core/src/session/turn.rs` of Codex 0.167.2 shows.
- On Codex, the end check of the main session also removes the counts of agents that still
  run, which sets their counts back to 0. Codex gives each agent the session id of the main
  session (`core/src/session/session.rs:700-703` of Codex 0.167.2).
- A write that fails, or that a permission rule or another hook denies, still counts as a
  write on both runtimes. The calls of `PostToolBatch` have no field that marks a failed
  call, and on Codex `PreToolUse` writes the line of a call before the call runs.
