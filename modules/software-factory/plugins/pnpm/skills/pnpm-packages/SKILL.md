---
name: pnpm-packages
description: "Role note for the packages of a pnpm repository."
notes_for: [developer, debugger, planner, reviewers, proposal-author, proposal-review, spec-author]
paths: ["**/package.json", "**/pnpm-lock.yaml", "**/pnpm-workspace.yaml"]
---

# pnpm packages

- The developer and the debugger add a dependency with `checks.cjs command add <package>`,
  and move one with `checks.cjs command update-pnpm <package>@<version>`. A change to the
  dependencies of `package.json` comes with its change to `pnpm-lock.yaml`.
- After an edit of a `package.json` or `pnpm-workspace.yaml`, such as `packageManager`, run
  `checks.cjs command lock-pnpm`. In a workspace, add a dependency of one package so, and run
  no `pnpm --filter`.
- The store of a session starts empty, so its first `add` or install downloads again.
- Run no `pnpm install`: a step of the run runs `pnpm install --frozen-lockfile`, which
  stops when `pnpm-lock.yaml` does not match `package.json`.

## Versions and requirements

- The version of a package is its `version:` under `importers:` in `pnpm-lock.yaml`, up to
  the first `(`.
- Its requirements are under `packages:`: `peerDependencies:` and `engines:`. Leave out each
  peer that `peerDependenciesMeta:` marks `optional: true`.
- For a version the project does not have, read
  `https://registry.npmjs.org/<package>/<version>`, or `/latest` for the newest.
