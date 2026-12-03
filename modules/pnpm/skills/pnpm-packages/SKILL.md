---
name: pnpm-packages
description: "Role note for the packages of a pnpm repository: dependencies, the lockfile, frozen installs and workspace filters."
notes_for: [developer, debugger, planner, reviewers]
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
