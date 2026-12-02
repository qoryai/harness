---
name: pnpm-packages
description: "Role note for the packages of a pnpm repository: dependencies, the lockfile, frozen installs and workspace filters."
notes_for: [developer, debugger, planner, reviewers]
paths: ["**/package.json", "**/pnpm-lock.yaml", "**/pnpm-workspace.yaml"]
---

# pnpm packages

- `pnpm add <package>` adds a dependency: it changes `package.json` and `pnpm-lock.yaml`
  together. A change to the dependencies of `package.json` comes with its
  change to `pnpm-lock.yaml`.
- An install for a check is `pnpm install --frozen-lockfile`, which stops when
  `pnpm-lock.yaml` does not match `package.json`.
- In a workspace, which `pnpm-workspace.yaml` lists, the command for one package is
  `pnpm --filter <package> <command>`.
