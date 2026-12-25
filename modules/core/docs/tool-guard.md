# The tool guard

This file explains the limits of `hooks/tool-guard.cjs` that the code comments do not
state, and the measurements and runtime versions behind them. Paths are relative to
`modules/core/`.

## Cost of a call

The `PreToolUse` hook runs the guard before each call of a tool that it reads: a file write,
a shell command or the start of an agent. Each call costs about 30 ms, the start of `node`:
on a Mac with Node 24, a call that the guard lets run took 30.5 ms, and `node -e 0` took
27.4 ms.

## What the guard does not cover

- Only on Claude Code and Codex does the guard keep an agent to its own report, and a
  reviewer to its reports. qory writes no `tools` key into an agent file for Gemini CLI and
  Cursor, so an agent there can write any file. On Copilot CLI, qory drops Write from the
  `tools` key of an agent whose `writes` key lists no file, such as `questions-reviewer` (qory 13304f24).
  That agent's report reaches `.reports` only through the session's copy of it.
- An agent can write its report file again after `report` took it, or write the file of
  another start, such as `questions-reviewer-1.md` in place of `questions-reviewer-2.md`.
  No check compares the file with what `report` took.
- `report` checks no text of the report file, and no text that the agent returns.
- When the agent wrote no report file, the main session writes the report that the agent
  returned, on every runtime, and `report` cannot tell who wrote the file.
- A tool of an MCP server that writes files passes without a check. Verify's
  `lock --verify --version <N>` still keeps the lock for its writes.
- No guard records which agent wrote a report, on any runtime. A report needs no such
  record, because each reviewer runs in a separate session.
- A shell command of the main session is no edit, so the main session can run `qory` and
  `checks.cjs`.
- The `Skill` tool is allowed. The guard does not read the front matter of a skill, such as
  allowed tools and hooks, or a command that a skill file contains and the session runs.
  The skills of this harness have none.

## A file with the name of a locked file

In a command whose writes the guard cannot read, such as `npx vitest run <file>`, the file
name of a locked file denies the call, also when the call names another file of that name.
`checks.cjs run targeted` with only its options and paths, or with one `--row <n>` and no
path, runs: there the guard compares each path with the locked files, after links. A
folder above a locked file stays denied, and so does a path with a wildcard outside quotes
that can match a locked file or a folder above one, or that has the file name of one.

## A guard that runs past its timeout or does not start

The `PreToolUse` hook of Claude Code has a timeout of 290 seconds and the key
`onFailure: "block"` (`settings/claude/settings.json`). A guard that runs past the timeout,
such as during a slow pull of the lock, or that does not start, blocks the call on Claude
Code 2.1.295 or later. Earlier Claude Code builds drop that key, and there such a call runs.
On Codex, a guard past its timeout lets the call run too.
A change to a locked file still fails Verify's `lock --verify --version <N>`.

## The files of a module in the home

qory links each module of the home to its source, so in a linked compose the file that the
`writes` key is read from is the file of the module source
(`hooks/tool-guard.cjs:3563-3572`). A session that runs with no wall can write that file by
its real path, as its user can. A walled run, or a run that hides the harness, copies the
modules into the home, where the guard keeps them.

## Add a runtime to the guard

The guard reads each fact of a runtime from its runtime adapter,
`hooks/runtime-<runtime>.cjs`. `hooks/tool-guard.cjs:3866-3879` lists the members of a
runtime adapter. To add a runtime:

1. Add `hooks/runtime-<runtime>.cjs`. If the runtime sends and reads the same fields as
   Claude Code, take the reader of calls, the step events and the deny from
   `hooks/tool-calls.cjs`.
2. Add the entry files `hooks/tool-guard-<runtime>.cjs` and `hooks/end-gate-<runtime>.cjs`,
   which call `load` of `hooks/hook-env.cjs` first and pass the runtime adapter to
   `tool-guard.cjs` and `end-gate.cjs`.
3. Add the settings `settings/<runtime>/<file>`, whose hooks run the entry files.
4. Run the conformance suite of the runtime adapters, in `scripts/` of the harness source.
   The suite runs its 8 rules on each runtime adapter that has an entry file
   `tool-guard-<runtime>.cjs`, with the inputs in `fixtures` of the runtime adapter. Add a
   case to the suite only for a fact that no rule reads.
