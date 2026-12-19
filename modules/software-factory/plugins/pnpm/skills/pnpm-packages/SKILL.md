---
name: pnpm-packages
description: "Role note for the packages of a pnpm repository."
notes_for: [developer, debugger, planner, reviewers, proposal-author, proposal-review, spec-author]
paths: ["**/package.json", "**/pnpm-lock.yaml", "**/pnpm-workspace.yaml"]
---

# pnpm packages

- The developer and the debugger add a dependency with `checks.cjs command add <package>`,
  and update with `checks.cjs command update [<package>...]` or `<package>@<version>`. A
  change to the dependencies of `package.json` comes with its change to `pnpm-lock.yaml`.
- The store of a session starts empty, so its first `add` or `update` downloads again.
- In a workspace, run no `pnpm --filter`: report the step as blocked, with the package and
  the dependency it needs.
- Run no `pnpm install`: a step of the run runs `pnpm install --frozen-lockfile`, which
  stops when `pnpm-lock.yaml` does not match `package.json`.

## Versions and requirements

- The version of a package is its `version:` under `importers:` in `pnpm-lock.yaml`, up to
  the first `(`.
- Its requirements are under `packages:`: `peerDependencies:` and `engines:`. Leave out each
  peer that `peerDependenciesMeta:` marks `optional: true`.
- For a version the project does not have, read
  `https://registry.npmjs.org/<package>/<version>`, or `/latest` for the newest.
