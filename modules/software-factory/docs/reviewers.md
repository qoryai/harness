# The reviewers of a change

This file covers why `code-reviewer`, `test-reviewer` and `acceptance-reviewer` have no
`paths` key, and not an empty one, and how a review covers a run with several change
requests.

Paths are relative to `modules/software-factory/`. `qory <path>` is a file of qory at
commit `b49421da`.

## No empty paths list

An agent with no `paths` key reads every change
(`qory contracts/harness/v1/README.md:1670-1677`), so the three reviewers have no `paths`
key (`qory-module.yaml:103-104`). qory reads `paths` as one glob or a list of one glob or
more, so an empty list, `paths: []`, fails qory's read of the module, with this fix line
(`qory internal/module/references.go:332-351`, `:389-410`,
`qory internal/module/module.go:918`):

```
Set paths to globs, such as ["**/*.py"], or remove it.
```

## Several change requests

A run with several change requests has one folder for each pair of `collection` and
`write_path` (qory `docs/run.md`, "Work on a person's change request").
`qory.review_session` has the commit, the copy and the diff of the first folder, and its
list `repositories` has those of each other folder (qory `docs/run.md`, "A review session in
a run that writes"). This section cites qory at commit `1ce3b162`.

- Each reviewer reads every folder, and its finding in another folder has the `file`
  `<name>: <path>` (`skills/judging-findings/SKILL.md`). `findings round` and `findings
  open` print a `file` as it is.
- `panel` and `notes` get the paths of every folder, with no folder name. qory matches the
  `paths` of the reviewers with the same list (`readChanged` of qory's `cmd/reviewwire.go`),
  so a name there would leave out a reviewer whose report qory expects. The scope check of
  each folder compares its paths with the Files of the build plan the same way (`scopeCheck`
  of qory's `cmd/scopecheck.go`).
- `screens` gets a path of another folder as `<name>: <path>`
  (`skills/workflow-review-implementation/SKILL.md:127-130`). It matches the surface rules
  by the path, judges it by the Files of that folder, and keeps the name in each line, so a
  `go-back` point shows `<name>: <path>`
  (`skills/running-a-software-workflow/verbs/screens.cjs:204-237`, `:313-338`).
- `built` reads the base of the first row of each folder in the session's rows of the build
  ledger against the commit of that folder: `qory.review_session.commit` for the first
  folder, and the `commit` of its entry in `repositories` for another. A folder with no such
  entry starts the reviewers (`skills/running-a-software-workflow/verbs/built.cjs:134-161`,
  `:338`). Commits in a folder where the session has no row, such as those that qory commits
  after it, count for nothing: the next round reviews them. `go-back` reads the rows and the
  list that `screens` wrote, and `fixes` reads the newest verdict, so neither reads a
  folder.
