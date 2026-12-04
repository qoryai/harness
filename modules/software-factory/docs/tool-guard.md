# Limits of the tool guard in a reviewer session

This file lists where the tool guard does not confine a reviewer, and what git and the
allowed commands can still do in a reviewer's shell. The guard is
`modules/core/hooks/tool-guard.cjs`. Paths are relative to the repository root.

## Runtimes

- The guard runs only on Claude Code and on Codex, the two runtimes with an entry file
  `modules/core/hooks/tool-guard-<runtime>.cjs` (`modules/core/hooks/tool-guard.cjs:1-3`).
  On Cursor, Copilot CLI and Gemini CLI, the settings of `core` register only the
  `reports-guard` hooks and the end check (`modules/core/settings/cursor/hooks.json`,
  `modules/core/settings/copilot/hooks.json`, `modules/core/settings/gemini/settings.json`).
  So the rule on the report path does not run there, and the guard does not confine a
  reviewer agent on those runtimes.
- The rules of a reviewer session apply only when the runtime runs the core hooks and sets
  `QORY_RUN_ID` and `QORY_HARNESS_HOME` in the session
  (`modules/core/hooks/tool-guard.cjs:2471`, `:3235-3238`).
- Whether MCP calls made through the code mode of Codex reach the `PreToolUse` hook is not
  checked.

## Programs that the git configuration can start

The git configuration of the reviewed folder can start a program for a git command that the
guard allows:

- `core.fsmonitor` runs on `git status`, `git diff`, `git blame`, `git ls-files` and
  `git grep`.
- `diff.<driver>.textconv`, `diff.<driver>.command` and `diff.external` run for `git diff`,
  `git log -p`, `git show` and `git blame`.
- A hook such as `post-index-change` runs on `git status`.
- `core.pager` runs for `git log` when the output is a terminal.
- A nested `.git` at a path that the index lists as a submodule can run `core.fsmonitor`
  from the configuration of the submodule for `git status` and `git diff`.

The guard turns these off with the options of `REVIEW_GIT_OFF` and the `off` lists of
`REVIEW_GIT` (`modules/core/hooks/tool-guard.cjs:3381-3401`). These cases stay open:

- A clean filter of the attributes, `filter.<driver>.clean`, runs on `git status`,
  `git diff` and `git blame`. git has no option that turns it off.
- A textconv runs for `git blame`: `REVIEW_GIT.blame` has no `off` list
  (`modules/core/hooks/tool-guard.cjs:3401`). git 2.55.0 accepts `git blame --no-textconv`;
  whether that option stops the textconv is untested.
- A partial clone fetches missing objects over the network, unless the session sets
  `GIT_NO_LAZY_FETCH`.

The guard does not read the git configuration. A reviewer session whose working folder is a
copy with an empty git configuration and no attributes file does not have these limits.

## Commands with no time limit

The guard sets no run-time limit on an allowed command. These commands run until the tool
times out:

- A very large number as an option value hangs BSD `cut` with `-b`, `-c` or `-f`, and BSD
  `grep` with `-B` or `-C`, as in `cut -b 99999999999`.
- A pattern of `grep -E`, `find -regex` or `rg` can take unbounded time.
- A command that reads an endless file, such as `cat /dev/zero`.
- A command that reads a named pipe, by its name or inside a folder that it searches, waits
  until a writer opens the pipe: `cat pipe`, a recursive search of BSD `grep -r` or `-R`,
  and `git diff ../x/ff a.txt`, because git compares files as `diff` does when a path is
  outside the work tree.

For large input, `sort` may write temporary files under the system temporary folder, and
the guard allows that.

## Findings and patterns

- A finding's `file` has at most 300 characters
  (`modules/core/skills/running-a-workflow/lib/findings.cjs:44-45`), and `findings open`
  prints it whole, with no cut
  (`modules/core/skills/running-a-workflow/verbs/findings.cjs:91-95`).
- The rule against a `*` or `?` outside quotes covers a word that the shell expands, not a
  pattern that a command expands itself. `grep -e` and `find -name` take a pattern, so a
  quoted `*` stays a pattern.
- `diff -l` starts `pr`, and `--help` starts `man`, so the guard denies both: neither option
  is in `REVIEW_OPTIONS` (`modules/core/hooks/tool-guard.cjs:3356-3376`). The cases are in
  `SHELL_DENIED` of `scripts/tool-guard.test.js:5260` and `:5267`.
