# pnpm commands

This file covers the pnpm option in the rows of the modules, the store folder, the
arguments of `add`, and which programs reach the npm registry.

Paths are relative to `modules/software-factory/plugins/pnpm/`. Paths of other modules
start at the repository root. `qory <path>` is a file of qory at commit `b49421da`.

## The option before exec

The rows that run a tool with pnpm start with
`pnpm --config.verify-deps-before-run=false exec <tool>`:

- `modules/software-factory/plugins/nextjs/check-commands.json:2`
- `modules/software-factory/plugins/vitest/check-commands.json:2`
- `modules/software-factory/plugins/playwright/check-commands.json:2`
- `modules/software-factory/plugins/drizzle/change-commands.json:2`

The option keeps `pnpm exec` from installing packages before the tool runs. pnpm 11 installs
them by default when `node_modules` does not match `pnpm-lock.yaml`, and pnpm 10 does when
the repository sets `verifyDepsBeforeRun`. The option stands before `exec`, because pnpm
passes each word after `exec` to the tool.

## The store folder

`env:` of `qory-module.yaml:9-11` sets the store folder `/tmp/pnpm-store` under two names:
`npm_config_store_dir`, which pnpm 10 reads, and `pnpm_config_store_dir`, which pnpm 11
reads. qory passes these variables to the session and to the set-up container of a run:
`qory internal/compose/compose.go:1000` adds the variables of a module to the compose,
`qory cmd/run.go:5109` and `:1306` put them in the launch of the session, and
`qory cmd/run.go:2719-2722` passes them to the set-up container. Forager builds the
variables of the set-up container, in `session.Run.SetupEnv`; that code is not checked here.

Without the variables, pnpm puts the store in `.pnpm-store` at the top of the checkout when
the checkout is on another disk than the home folder, such as a mount.

With `wall.setup` set to `outside`, the default (`qory internal/config/forager.go:386-388`),
the set-up and the session run in separate containers, each with a separate
`/tmp/pnpm-store`. Do not share the folder between the two containers. The cost is the
second download through the proxy that `skills/pnpm-packages/SKILL.md:16` describes.

A step container gets no variable of a module. The step shell sets only `HOME`, to
`/home/qory-step` (`qory cmd/steprun.go:394-399` and `:425-431`). So give the store folder in
the install command of `commands.install` in `qory.yaml`:
`pnpm install --frozen-lockfile --store-dir /tmp/pnpm-store`.
The install runs in a separate container, once in each pass of the steps, so its store is
apart from the store of the session. Each step starts from a copy of the clone and the home
folder, and the store is in neither (`qory docs/run-checks.md:735-744` at `95e7f0de`).

npm and npx read `npm_config_store_dir` too, and print a warning about an unknown setting
`store-dir`. The warning is harmless.

## Arguments of add

An argument of `add` matches the pattern of its row in `change-commands.json:2` whole, and a
call takes at most 5 arguments (`"max": 5`). Code, lines 143-156:
`modules/software-factory/skills/running-a-software-workflow/lib/change-commands.cjs`.

An argument is the name of a package of the registry, with an optional `@` and a version, a
range with no space, or a tag: `react`, `next@16.5.0`, `@types/node@^22`, `zod@>=1.2`,
`zod@latest`.

- A name has lower-case letters, digits, `.`, `_` and `-`, with an optional scope, such as
  `@types/`.
- An argument has at most 250 characters.
- The pattern matches no URL, no git address such as `user/repo`, no path, and no file
  that ends in `.tgz`, `.tar` or `.gz`, such as `pkg.tgz`.
- The pattern matches no `:`, so `file:`, `link:`, `workspace:` and an alias with `npm:`
  fail too.
- An argument that starts with `-` never reaches the pattern: the check of the arguments
  of the verb `command` stops it first. Code, lines 134-135:
  `modules/software-factory/skills/running-a-software-workflow/lib/change-commands.cjs`.

`add` runs at the top of the checkout. In a workspace whose `pnpm-workspace.yaml` lists two
or more package globs, `command add` stops with `ERR_PNPM_ADDING_TO_ROOT`.
`skills/pnpm-packages/SKILL.md` tells the developer and the debugger to add a dependency of
one package of the workspace with an edit of its `package.json`, then `lock-pnpm`.

## The registry

The module declares `egress: [registry.npmjs.org]` in `qory-module.yaml:8`. A declared host
opens nothing: Forager reports it as `harness_hosts`, to compare with the policy of the run,
and only the policy sets the hosts that the session reaches (`qory docs/run.md:1320-1327`).
When the policy allows the registry, it allows it for every program of the session. Then
`npx <package>`, `pnpm dlx <package>`, `npm install <package>` and `yarn add <package>`
download packages of the registry inside the wall too.

The guard does not stop them. It compares the command word of each shell command with the
program of each change row, `pnpm`, and the words after it with the words of the row and its
spellings. The wall and its proxy are the limit. Code:
`modules/software-factory/skills/running-a-software-workflow/lib/change-commands.cjs:9-13`,
and `runsRow` at `:292` of that file.
