# How a module is laid out

A module is a folder of harness files with a `qory-module.yaml` at its root, such as
`modules/core`. This page shows how a module of this repository is laid out, for you when
you write or read one. [qory's compose format specification][spec] defines each file and
key exactly. The `README.md` of each module lists what that module contains.

## The repository

`qory.yaml` lists 3 stacks and 13 modules under `exports`, so another repository selects
each by name. This repository composes its harness from the `core` stack too, with
`extends: {path: ., stack: core}`.

```
qory.yaml                         the qory versions it supports, the exports, its harness
stacks/core/qory-stack.yaml       the core stack, and what an extending repository may add
stacks/software/qory-stack.yaml   the software stack, its workflows, what a checkout may add
stacks/authoring/qory-stack.yaml  the authoring stack, which no run composes
modules/<module>/                 a module, with a README.md that lists its parts
scripts/check.sh                  the checks of this repository
docs/                             extend.md and this page
```

The modules are `core`, `software-factory`, `browser-screens`, `harness-authoring`, and
nine technology modules: `typescript`, `react`, `nextjs`, `pnpm`, `vitest`, `playwright`,
`drizzle`, `postgresql` and `redis`. [Stacks and modules](../README.md#stacks-and-modules)
links the `README.md` of each.

## The files of a module

```
qory-module.yaml        the manifest
README.md               what the module is for and its parts, for a person
docs/                   notes for maintainers, which agents do not load
skills/<name>/SKILL.md  a skill, with its scripts and reference files
agents/<name>.md        an agent
hooks/, settings/       hook scripts, and settings fragments per runtime
AGENTS.md               an instruction section
process.yaml            the process template of a factory
check-commands.json     commands for the kinds of checks of a build plan
change-commands.json    commands that change the files of a checkout
surface-rules.json      which files of a change are screens or other surfaces
```

A module has only the files that it needs. No module of this repository has an
`AGENTS.md`, and only `software-factory` has a `process.yaml`.

Name each script of a module `.cjs`, never `.js`. Node loads a `.js` file as an ES module
when the nearest `package.json` above it sets `"type": "module"`, as a target repository
may. There `require` is not defined, so the script stops at its first `require`. Node
loads a `.cjs` file as CommonJS under any `package.json`, and no module ships a
`package.json`. Rule 12 of `scripts/check.sh` fails on each `.js` file under `modules/`.

## The manifest, qory-module.yaml

`modules/core/qory-module.yaml` sets four keys:

- `apiVersion: qory.dev/v1alpha1`, the format of the file.
- `name: core`, the name by which a stack lists the module. The composed tree contains
  the module at `modules/core`.
- `description`, which the compose report contains and `qory harness inspect` prints
  beside the module.
- `push_checks`, the checks that qory runs on a push of an artifact type: one entry per
  type, with the command and the types that the check reads. `core` checks `questions`
  and `review-comments` with `scripts/push-check.cjs`.

Other modules set more keys, such as `roles` and `provides` for the agents that fill a
role, and `scope_checks`: for a plan type, the one command that checks the paths of a
change against the plan. `software-factory` sets the same scope check for `build-plan` and
`proposal`. The section "The module manifest" of [qory's specification][spec] defines
every key.

## Skills

A skill is a folder `skills/<name>/` that contains `SKILL.md`. The folder name is the
skill's name. `SKILL.md` follows the Agent Skills layout: front matter with `name` and
`description`, then the skill's instructions. Each file in the folder is part of the
skill. The description says when to load the skill and what it contains.

### Role notes

A role note is a skill whose text the harness puts in the start of an agent. The front
matter of the skill has two more keys than `name` and `description`:

```yaml
notes_for: developer      # a role, or a list of roles
paths: ["**/*.py", "pyproject.toml"]
```

`notes_for` lists the roles whose agents get the note, and `paths` lists the files of the
work for which they get it. A note matches on paths alone: `redis-client` of `redis`
reaches a file named after Redis, such as `lib/redis.ts`, and not every file that imports a
Redis client. The technology modules ship role notes, such as `vitest-tests` of `vitest`.

## Commands and surfaces of a module

A module may ship three JSON files at its top folder. `check-commands.json` and
`change-commands.json` are lists of rows, and `surface-rules.json` is an object with
`rules` and `screens`. A new tool is data in these files and needs no change to the
harness. A schema defines the form of each file.

- `check-commands.json`: commands for the kinds of checks of a build plan, such as the
  command that runs the targeted tests. Its schema is
  `schemas/check-commands.schema.json` of `running-a-software-workflow`.
- `change-commands.json`: commands that change the files of a checkout, such as the
  command that adds a package or generates a migration. The developer and the debugger
  run them only through `checks.cjs command`. Its schema is
  `schemas/change-commands.schema.json` of `running-a-software-workflow`.
- `surface-rules.json`: which files of a change are a surface, a part of the product that
  a change can reach, such as `browser-screens`, the screens in a browser. Its schema is
  `schemas/surface-rules.schema.json` of `running-a-workflow`.

A technology module lists generic rows, such as the add of its package manager. The module
of a repository adds rows, or replaces a row of a technology module, such as an add with
the filter option of a folder of a monorepo. When two modules offer a command for one kind
or one name, the repository picks the module under `harness.extensions.software-factory`
of its `qory.yaml`: `check_commands` for a kind of check, `change_commands` for a change
command.

## Agents

An agent is a file `agents/<name>.md`. Its front matter sets `name`, `description` and
`tools`, and a tier when the tier table of this section lists the agent. It sets no model
id. Its body is the role, with the sections `## Guardrails`, `## Stop conditions` and
`## Expected output`. It loads each skill with a reference (section "References to other
entries"), never with a `skills:` key.

A role is a name that a document uses in place of an agent, such as
`${qory:agents/developer}`. A module declares the roles of its documents under `roles` of
its manifest. An agent fills a role through the `bind` of a stack, the `provides` of a
module, or the `bind` of a repository's `qory.yaml`, each layer in that order replacing the
one before. The software stack binds `explorer`, `developer` and `debugger`.

A tier is `light`, `balanced` or `thinking`, written as `model: ${qory:<tier>}`. The
compose replaces the value with the model id that the tier maps to, so the person who
composes the harness chooses the model for each tier.
An agent sets the tier that this table lists for its name:

| Tier | Agents |
|---|---|
| `thinking` | `build-planner`, `software-developer`, `software-debugger`, `acceptance-check-writer`, `feedback-triager`, and every `*-reviewer` except `demo-reviewer` |
| `balanced` | `code-explorer`, `browser-demo-author`, `submission-writer`, `walkthrough-writer` and `demo-reviewer` |

An agent that the table does not list sets no `model` key.

An agent whose front matter has a `writes` key, such as `writes: walkthrough.md` of
`walkthrough-writer`, writes only the files that the key lists, each a path below the
artifact folder of the run. The tool guard denies the agent a write of any other file.

## Factories

A module that `exports.modules` lists and that has a `process.yaml` at its root is a
factory. `software-factory` is one: its `process.yaml` is the process template that a
software-factory workspace starts with. The section "A factory's process.yaml" of
[qory's specification][spec] defines the keys.

## AGENTS.md

A module may ship an instruction section as `AGENTS.md` at its root. The compose joins
the `AGENTS.md` files of the stack's modules in the order of the stack, and writes the
result under the file name each runtime reads. In a repository that extends the `core`
stack, the compose appends the `AGENTS.md` files of that repository's modules after those
of the base stack's modules.

## References to other entries

When a document starts or loads another composed entry, write a reference:
`${qory:skills/<name>}` for a skill, `${qory:agents/<name>}` for an agent, or
`${qory:commands/<name>}` for a command. The compose replaces the reference with the name
under which the runtime registers the entry, with the prefix of a plugin where there is
one. If a reference selects a name that no module of the stack ships and the stack does
not bind, the compose stops. The section "References" of [qory's specification][spec]
defines the rules.

## The checks of this repository

`scripts/check.sh` runs the rules of this repository on the files of `modules/`, and runs
each rule on a bad file to prove that the rule fails there. The index of rules at the top
of the script states each rule and where its code is.

[spec]: https://github.com/qoryai/qory/blob/main/contracts/harness/v1/README.md
