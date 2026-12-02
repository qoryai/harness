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
- The row of `add` keeps the pnpm store in `/tmp/pnpm-store`, so that pnpm keeps the
  packages that it downloads off the disk of the checkout.
- An install for a check is `pnpm install --frozen-lockfile`, which stops when
  `pnpm-lock.yaml` does not match `package.json`.
- In a workspace, which `pnpm-workspace.yaml` lists, the command for one package is
  `pnpm --filter <package> <command>`.
