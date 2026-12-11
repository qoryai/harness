# The reviewers of a change

This file covers why `code-reviewer`, `test-reviewer` and `acceptance-reviewer` have no
`paths` key, and not an empty one, and how a review covers a run with several change
requests.

Paths are relative to `modules/software-factory/`. `qory <path>` is a file of qory at
commit `b49421da`.

## No empty paths list

An agent with no `paths` key reads every change
(`qory contracts/harness/v1/README.md:1670-1677`), so the three reviewers have no `paths`
key (`qory-module.yaml:87-88`). qory reads `paths` as one glob or a list of one glob or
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
a run that writes"). This section cites qory at commit `6a684fcf`.

- Each reviewer reads every folder, and its finding in another folder has the `file`
  `<name>: <path>` (`skills/judging-findings/SKILL.md`). `findings round` and `findings
  open` print a `file` as it is.
- `panel`, `notes` and `screens` get the paths of every folder, with no folder name. qory
  matches the `paths` of the reviewers with the same list (`readChanged` of qory's
  `cmd/reviewwire.go`), so a name there would leave out a reviewer whose report qory
  expects. The scope check of each folder compares its paths with the Files of the build
  plan the same way (`scopeCheck` of qory's `cmd/scopecheck.go`).
- `built` reads the commit of the first folder only: a row of the build ledger has no
  commit of another one. `go-back` reads the rows and the list that `screens` wrote, and
  `fixes` reads the newest verdict, so neither reads a folder.
