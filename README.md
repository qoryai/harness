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
   This harness needs a runtime with agents. A runtime without them needs another harness.

Choose the runtime and the model each time you compose, with the
[flags](https://github.com/qoryai/qory/blob/main/docs/harness.md#flags-of-compose) of
`qory harness compose` or in [the qory configuration
files](https://github.com/qoryai/qory/blob/main/docs/harness.md#the-qoryyaml-files).
The harness sets neither. In a software-factory workspace, write `stack: software` in the
`extends` block. To pin `ref` or add modules, read [Extend the core stack](docs/extend.md).

The harness has hooks for Claude Code, Codex, Gemini CLI, Cursor and Copilot CLI. On all
five, a hook checks the agents' texts and reports before a session ends, and a second hook
denies a write to those reports by any other tool.

## Stacks and modules

A module is a folder of skills, agents and settings. A stack is a set of modules that your
repository extends.

| Name | Kind | What it contains |
|---|---|---|
| `core` | stack | The `core` module, for any repository. |
| `software` | stack | `core`, `software-factory` and `browser-screens`. |
| `authoring` | stack | `harness-authoring`, and `simple-communication` from `core`. |
| `core` | module | Rules for plain texts, questions, replies and reviews; the hooks. |
| `software-factory` | module | The stages of software work, with their agents and checks. |
| `browser-screens` | module | An agent that writes demo scripts for web app screens. |
| `harness-authoring` | module | Templates for agents and skills, and their reviewer. |
| 9 technology modules | module | Notes for agents on one tool each. |

The nine technology modules are `typescript`, `react`, `nextjs`, `pnpm`, `vitest`,
`playwright`, `drizzle`, `postgresql` and `redis`. Some of them also have the commands that
check or change the code, and `nextjs` has a reviewer.

Read [What each module contains](docs/modules.md#what-each-module-contains), in
[How a module is laid out](docs/modules.md).

## Format

The files use the format `qory.dev/v1alpha1`, which [the compose format specification][v1]
marks as subject to change.

[v1]: https://github.com/qoryai/qory/blob/main/contracts/harness/v1/README.md#thirteen-files

## Licence

Apache License, Version 2.0; see [LICENSE](LICENSE) and [NOTICE](NOTICE). Qory is a
trademark of 8wonders GmbH; see [TRADEMARKS.md](TRADEMARKS.md).
