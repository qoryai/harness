# What a run of the software stack may read

This file lists what limits the reads of a run of the `software` stack on Claude Code and
on Codex. Paths are relative to `modules/software-factory/`. A path that starts with `qory`
is in the qory repository at commit `aec3f351`.

## Claude Code

- In a run of a read workflow, qory sets `permissions.defaultMode` to `dontAsk`
  (`qory internal/render/claude/read.go:24-25`,
  `qory internal/render/claude/review.go:136`). That mode denies, with no prompt, each tool
  call that needs a permission and that no rule of the run's settings allows.
- `settings/claude/settings.json:113` sets `blockReadsOutsideWorkingDirectories`, so Claude
  Code denies a Read call outside the working directories. In a read run, qory adds the
  artifact folder and the folder of destination clones to
  `permissions.additionalDirectories`. It allows Read and Edit in the artifact folder, and
  Read in the folder of destination clones (`qory cmd/settings_inline.go:203-216`,
  `qory internal/render/claude/read.go:50-57`).
- `modules/core/settings/claude/settings.json:77-79` adds the plugin folder,
  `$QORY_HARNESS_HOME/claude/plugin`, to `permissions.additionalDirectories`, so that a
  walled run reads `change-records.json` and `change-kinds.json` there, which the home holds
  as copies (`skills/running-a-software-workflow/SKILL.md:208-210`). No rule allows Edit
  there, so `dontAsk` denies an edit in a read run.
- In the shell, a rule of Claude Code stops a command that contains a path outside the
  working directories, or a link that leads outside them. Two reads still pass through a
  link: a glob, and a recursive read that follows links. The shell search forms of
  `run-artifacts` and `exploring-code` use neither
  (`modules/core/skills/run-artifacts/SKILL.md:29-33`,
  `skills/exploring-code/SKILL.md:76-78`).
- In a session that only reads, the agent and its subagents can read the long tool results
  that Claude Code saved in this session. The transcripts and the results of other sessions
  stay closed. After a pause, results from before it are gone: call the tool again
  (`qory docs/run.md:7741-7746` at commit `dd8b3d4b`).
- No test in `scripts/` checks `blockReadsOutsideWorkingDirectories` or the shell rule.

## Codex

Codex has no rule like `blockReadsOutsideWorkingDirectories`. In a run without a wall, only
the sandbox of Codex limits what a run reads. In a walled headless run, qory starts
`codex exec` with `--sandbox danger-full-access`, so no sandbox of Codex limits the run,
and the wall is the limit (`qory internal/render/codex/start.go:146-153`).

## Commands a read run may not run

`read_denied_commands` lists commands, each as the words that a command line starts with. The
git commands are in `qory-module.yaml`, and the others in `modules/core/qory-module.yaml`.
qory joins the two lists. It reads them from commit `68006929` on, and denies them in a
walled read run: a run in the wall whose workflow or whose documents have access `read`
(`qory docs/run.md`, "Read workflows"):

- On Codex, the run gets `rules/read-access.rules` in its Codex home, with a `forbidden`
  rule for each command. A command that matches no rule runs.
- On Claude Code, the run's settings get the deny rules `Bash(<words> *)` and
  `Bash(<words>)` for each command. A deny rule wins over an allow rule.

A run that writes, such as a Build run, does not get the list. A review session does not
get it either: on Claude Code its allow list and `dontAsk` limit it, and on Codex a review
session in a run that writes does not start.

The list denies programs that delete, move or write files; git subcommands that write or
reach a remote; git's global options before a subcommand (`-C`, `-c`, `--git-dir`,
`--work-tree`, `--exec-path`, `--namespace`), because a rule on `git push` does not match
`git -C /x push`; programs that reach the network; `sudo` and `su`. It denies package
managers and script runners whole, because a target's test or script command can run any
program. A read workflow that needs to run tests changes the list of
`core`.

A rule matches the first words of a command, so these get through: redirects such as
`> file`, a path such as `/bin/rm`, `xargs`, `sed -i`, `perl`, awk `system()`,
`find -delete`, the `=` form of git's long options (`--git-dir=/x`), and git's other global
options before a subcommand. The list is best effort. The wall is the limit: the Docker
container of a read run, with the checkout mounted read-only.

The workflows with `access: read` in `stacks/software/qory-stack.yaml` are analyze-request,
write-requirements, record-technical-decisions, draw-mockups, write-demo-scenarios,
write-specification, review-implementation, review-fast-track and review-verification.
Their skills and agents run no command on the list. They run `ls -A`, `grep -r`, `find`,
`/qory/qory` and the checks scripts.
