# Qory Harness

This repository is part of [Qory](https://github.com/qoryai/qory). Its README lists every part and how to install Qory.

This repository is the harness of the qory AI project, published as open source.
[qory](https://github.com/qoryai/qory) composes it into the files that a coding agent
reads: instructions, skills, agents, commands and settings. Repositories use the harness
by extending its `core` stack, or its `software` stack in a software-factory workspace.

## What you get

With the harness, agents write plain texts for people, ask you a question when only a
person can decide, and have another agent review each text before you see it.

A software-factory workspace is a Qory workspace set up for work on code. There, agents
take a ticket, one piece of work from a source such as an issue tracker, through the stages
Explore, Shape, Build and Verify: a proposal, a spec with acceptance criteria, a reviewed
code change, and a check that the change meets each criterion. In Release, a person on your
team merges the change.

## Use it

1. [Install qory](https://github.com/qoryai/qory#install).
2. Add these lines to the `qory.yaml` at the root of your repository, and replace
   `<commit>` with a full commit id of this repository:

   ```yaml
   apiVersion: qory.dev/v1alpha1
   harness:
     extends: {git: https://github.com/qoryai/harness, ref: <commit>, stack: core}
   ```

3. In your repository, run:

   ```sh
   qory harness compose --runtime <runtime>
   ```

   Replace `<runtime>` with a value from the `target.runtime` column of
   [qory's runtimes table](https://github.com/qoryai/qory/blob/main/contracts/harness/v1/README.md#runtimes).
   The `core` stack composes for each of them, but `amp` and `any` have no place for agents,
   so a compose for them leaves its agents out. A run from Qory Apiary needs a runtime with
   agents.

Choose the runtime and the model each time you compose, with the
[flags](https://github.com/qoryai/qory/blob/main/docs/harness.md#flags-of-compose) of
`qory harness compose` or in [the qory configuration
files](https://github.com/qoryai/qory/blob/main/docs/harness.md#the-qoryyaml-files).
The harness sets neither. In a software-factory workspace, write `stack: software` in the
`extends` block. The Build stage of that stack runs only on Claude Code. On the Standard
track, it also needs an image that allows [nested
Docker](https://github.com/qoryai/qory/blob/main/docs/run.md#nested-docker). Resolve conflicts
and Fix failed checks need such an image on each track. To pin `ref` or add modules, read
[Extend the core stack](docs/extend.md).

The harness has hooks for Claude Code, Codex, Gemini CLI, Cursor and Copilot CLI. On all
five, in a run from Qory Apiary, a hook checks the texts the agents wrote before a session
ends.

## Stacks and modules

A module is a folder of skills, agents and settings. A stack is a set of modules that your
repository extends.

| Name | Kind | What it contains |
|---|---|---|
| `core` | stack | The `core` module, for any repository. |
| `software` | stack | `core`, `software-factory`, `browser-screens`, `images` and `package-managers`. |
| `authoring` | stack | `harness-authoring`, and `simple-communication` from `core`. |
| [`core`][] | module | Rules for plain texts, questions, replies and reviews; the hooks. |
| [`software-factory`][] | module | The stages of software work, with agents and checks. |
| [`browser-screens`][] | module | Demo scripts and two reviewers for web app screens. |
| [`harness-authoring`][] | module | Templates for agents and skills, and their reviewer. |
| [`typescript`][] | module | Notes on TypeScript code. |
| [`react`][] | module | Notes on React components and hooks. |
| [`nextjs`][] | module | Notes on Next.js; a reviewer; commands that serve the app. |
| [`pnpm`][] | module | Notes on pnpm; a command that adds packages. |
| [`vitest`][] | module | Notes on Vitest tests; commands that run them. |
| [`playwright`][] | module | Notes on Playwright tests; a command that runs them. |
| [`drizzle`][] | module | Notes on Drizzle; a command that generates a migration. |
| [`postgresql`][] | module | Notes on changes to a PostgreSQL database. |
| [`redis`][] | module | Notes on code that uses Redis. |
| [`docker-compose`][] | module | The images that an app started with Docker Compose pulls. |
| [`images`][] | module | A command that writes a resized copy of an image. |
| [`package-managers`][] | module | Commands that move packages, for 11 package managers. |

A note is a text on one tool that an agent gets when its work has files of that tool.

[`core`]: modules/core/README.md
[`software-factory`]: modules/software-factory/README.md
[`browser-screens`]: modules/browser-screens/README.md
[`harness-authoring`]: modules/harness-authoring/README.md
[`typescript`]: modules/software-factory/plugins/typescript/README.md
[`react`]: modules/software-factory/plugins/react/README.md
[`nextjs`]: modules/software-factory/plugins/nextjs/README.md
[`pnpm`]: modules/software-factory/plugins/pnpm/README.md
[`vitest`]: modules/software-factory/plugins/vitest/README.md
[`playwright`]: modules/software-factory/plugins/playwright/README.md
[`drizzle`]: modules/software-factory/plugins/drizzle/README.md
[`postgresql`]: modules/software-factory/plugins/postgresql/README.md
[`redis`]: modules/software-factory/plugins/redis/README.md
[`docker-compose`]: modules/software-factory/plugins/docker-compose/README.md
[`images`]: modules/software-factory/plugins/images/README.md
[`package-managers`]: modules/software-factory/plugins/package-managers/README.md

Each module's README says what it contains. [docs/modules.md](docs/modules.md) shows how a
module is laid out.

## Format

The files use the format `qory.dev/v1alpha1`, which [the compose format specification][v1]
marks as subject to change.

[v1]: https://github.com/qoryai/qory/blob/main/contracts/harness/v1/README.md#fifteen-files

## Licence

Apache License, Version 2.0; see [LICENSE](LICENSE) and [NOTICE](NOTICE). Qory is a
trademark of 8wonders GmbH; see [TRADEMARKS.md](TRADEMARKS.md).
