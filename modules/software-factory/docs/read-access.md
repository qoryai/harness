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
