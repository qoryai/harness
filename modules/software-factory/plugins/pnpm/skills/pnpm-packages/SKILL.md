---
name: pnpm-packages
description: "Role note for the packages of a pnpm repository: dependencies, the lockfile, frozen installs, workspace filters, and how to read the versions and requirements of a package."
notes_for: [developer, debugger, planner, reviewers, proposal-author, proposal-review, spec-author]
paths: ["**/package.json", "**/pnpm-lock.yaml", "**/pnpm-workspace.yaml"]
---

# pnpm packages

- The developer and the debugger add a dependency with `checks.cjs command add <package>`,
  which runs `pnpm add`: it changes `package.json` and `pnpm-lock.yaml` together. A change
  to the dependencies of `package.json` comes with its change to `pnpm-lock.yaml`.
- They update dependencies with `checks.cjs command update [<package>...]`, which runs
  `pnpm update`: with no package, it updates each one within the range of `package.json`.
- pnpm keeps its store in `/tmp/pnpm-store`, which the `pnpm` module sets for the session, so
  the packages that it downloads stay out of the checkout. The first `add` or `update` of a
  session downloads its packages again, because the store of the session starts empty.
- `add` and `update` run at the top of the checkout. In a workspace, which
  `pnpm-workspace.yaml` lists, they cannot add a dependency to one package of the
  workspace. Run no `pnpm --filter` for it: report the step as blocked, with the package
  and the dependency that it needs.
- The session runs no `pnpm install`. A step of the run installs the packages with
  `pnpm install --frozen-lockfile`, which stops when `pnpm-lock.yaml` does not match
  `package.json`.

## Versions and requirements

- The version today of a package is in `pnpm-lock.yaml`, under `importers:` and the folder
  of the project, `.` at the top, as its `version:`, up to the first `(`. The range in
  `package.json` is no version.
- The requirements of a version that the project has are in its entry under `packages:` of
  `pnpm-lock.yaml`: `peerDependencies:` lists the packages that the project must provide
  beside it, each with its range, and `engines:` the runtime it needs. Leave out each peer
  that `peerDependenciesMeta:` marks `optional: true`: the project need not provide it.
- For a version of a public package that the project does not have yet, read
  `https://registry.npmjs.org/<package>/<version>`: its `dependencies`, `peerDependencies`,
  `peerDependenciesMeta` and `engines`. `https://registry.npmjs.org/<package>/latest` has
  the newest version of a public package.
- No change command lists the packages that have a newer version. The version after comes
  from the release notes or the registry, and `checks.cjs command update` with
  `<package>@<version>` moves it.
