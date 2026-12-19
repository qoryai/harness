# What a run of the software stack may read

This file lists what limits the reads of a run of the `software` stack on Claude Code and
on Codex. Paths are relative to `modules/software-factory/`. A path that starts with `qory`
is in the qory repository at commit `b49421da`.

## Claude Code

- In a run of a read workflow, qory sets `permissions.defaultMode` to `dontAsk`
  (`qory cmd/settings_inline.go:227-247`). That mode denies, with no prompt, each tool call
  that needs a permission and that no rule of the run's settings allows.
- `settings/claude/settings.json:108` sets `blockReadsOutsideWorkingDirectories`, so Claude
  Code denies a Read call outside the working directories. In a read run, qory adds the
  artifact folder and the folder of destination clones to
  `permissions.additionalDirectories`. It allows Read and Edit in the artifact folder, and
  Read in the folder of destination clones (`qory cmd/settings_inline.go:207-216`,
  `:229-247`).
- `modules/core/settings/claude/settings.json:67-69` adds the plugin folder,
  `$QORY_HARNESS_HOME/claude/plugin`, to `permissions.additionalDirectories`, so that a
  walled run reads `change-records.json` and `change-kinds.json` there, which the home holds
  as copies (`skills/running-a-software-workflow/SKILL.md:271-273`). No rule allows Edit
  there, so `dontAsk` denies an edit in a read run.
- In the shell, a rule of Claude Code stops a command that contains a path outside the
  working directories, or a link that leads outside them. Two reads still pass through a
  link: a glob, and a recursive read that follows links. The shell search forms of
  `run-artifacts` and `exploring-code` use neither
  (`modules/core/skills/run-artifacts/SKILL.md:25-29`,
  `skills/exploring-code/SKILL.md:75-77`).
- No test in `scripts/` checks `blockReadsOutsideWorkingDirectories` or the shell rule.

## Codex

Codex has no rule like `blockReadsOutsideWorkingDirectories`. In a run without a wall, only
the sandbox of Codex limits what a run reads. In a walled headless run, qory starts
`codex exec` with `--sandbox danger-full-access`, so no sandbox of Codex limits the run,
and the wall is the limit (`qory internal/render/codex/start.go:143-150`).

## Commands a read run may not run

`read_denied_commands` in `qory-module.yaml` lists 86 commands, each as the words that a
command line starts with. qory at `f17a3511` denies them only in a run of a read workflow,
so a run of any other workflow, such as a Build run, keeps every program
(`qory docs/run.md`):

- On Codex, a walled read run gets `rules/read-access.rules` in its Codex home, with a
  `forbidden` rule for each command. A command that matches no rule runs.
- On Claude Code, the run's settings get the deny rules `Bash(<words> *)` and
  `Bash(<words>)` for each command. A deny rule wins over an allow rule.

The list denies programs that delete, move or write files; git subcommands that write or
reach a remote; git's global options before a subcommand (`-C`, `-c`, `--git-dir`,
`--work-tree`, `--exec-path`, `--namespace`), because a rule on `git push` does not match
`git -C /x push`; programs that reach the network; `sudo` and `su`. It denies package
managers and script runners whole, because a target's test or script command can run any
program. A read workflow that needs to run tests changes the list.

A rule matches the first words of a command, so these get through: redirects such as
`> file`, a path such as `/bin/rm`, `xargs`, `sed -i`, `perl`, awk `system()`,
`find -delete`, the `=` form of git's long options (`--git-dir=/x`), and git's other global
options before a subcommand. The list is best effort. The wall is the limit: the Docker
container of a read run, with the checkout mounted read-only.

The list denies nothing that `workflow-analyze-request` and its agents run: `ls -A`,
`grep -r`, `find`, `/qory/qory` and `node` with the checks scripts. They run no git command.
