# Qory Harness

This repository is part of [Qory](https://github.com/qoryai/qory). Its README lists every part and how to install Qory.

This repository is the harness of the qory AI project, published as open source.
[qory](https://github.com/qoryai/qory) composes it into the files that a coding agent
reads: instructions, skills, agents, commands and settings. Repositories use the harness
by extending its `core` stack, or its `software` stack in a software-factory workspace.

With the harness, the agents of a run write plain texts for people, ask a question when
only a person can decide, and have each draft reviewed before they push it. In a
software-factory workspace, agents take a ticket through the stages Explore, Shape, Build,
Verify and Release: a proposal, a spec with acceptance criteria, a reviewed code change,
and a check that the change meets each criterion.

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
   This harness needs a runtime with agents. A runtime without them needs another harness.

The harness sets no runtime, model or provider. Choose them each time you compose, with
[the flags of `qory harness compose`](https://github.com/qoryai/qory/blob/main/docs/harness.md#flags-of-compose)
or in [the qory configuration
files](https://github.com/qoryai/qory/blob/main/docs/harness.md#the-qoryyaml-files).
In a software-factory workspace, write `stack: software` in the `extends` block. To pin
`ref` or add modules, read [Extend the core stack](docs/extend.md).

## Stacks and modules

| Name | Kind | What it gives you |
|---|---|---|
| `core` | stack | The `core` module, for any repository. |
| `software` | stack | `core`, `software-factory` and `browser-screens`, for a software-factory workspace. |
| `authoring` | stack | `harness-authoring` and `simple-communication`, to write agents and skills. |
| `core` | module | Rules for plain texts, questions, replies and reviews, and a check of each draft. |
| `software-factory` | module | The stages of a software-factory workspace, with their agents and checks. |
| `browser-screens` | module | Demo scripts that click through the screens of a web app. |
| `harness-authoring` | module | Templates for agents and skills, and an agent that reviews them. |
| `typescript`, `react`, `nextjs`, `pnpm`, `vitest`, `playwright`, `drizzle`, `postgresql`, `redis` | technology modules | Notes on one tool each, and for some tools the commands that check the code. |

Read [How a module is laid out](docs/modules.md) for what each module contains.

## Format

The files use the format `qory.dev/v1alpha1`, which
[the compose format specification](https://github.com/qoryai/qory/blob/main/contracts/harness/v1/README.md#three-files)
marks as subject to change.

## Licence

Apache License, Version 2.0; see [LICENSE](LICENSE) and [NOTICE](NOTICE). Qory is a
trademark of 8wonders GmbH; see [TRADEMARKS.md](TRADEMARKS.md).
