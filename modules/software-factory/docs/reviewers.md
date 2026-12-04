# The reviewers of a change

This file covers why `code-reviewer`, `test-reviewer` and `acceptance-reviewer` have no
`paths` key, and not an empty one.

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
