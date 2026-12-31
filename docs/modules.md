# How a module is laid out

A module is a folder of harness files with a `qory-module.yaml` at its root, such as
`modules/core`. This page shows how a module of this repository is laid out, for you when
you write or read one. [qory's compose format specification][spec] defines each file and
key exactly. The `README.md` of each module lists what that module contains.

## The repository

`qory.yaml` lists 3 stacks and 15 modules under `exports`, so another repository selects
each by name. This repository composes its harness from the `core` stack too, with
`extends: {path: ., stack: core}`.

```
qory.yaml                         the qory versions it supports, the exports, its harness
stacks/core/qory-stack.yaml       the core stack, and what an extending repository may add
stacks/software/qory-stack.yaml   the software stack, its workflows, what a checkout may add
stacks/authoring/qory-stack.yaml  the authoring stack, which no run composes
modules/<module>/                 a module, with a README.md that lists its parts
modules/software-factory/plugins/<module>/
                                  a plugin of the software factory, one per tool
scripts/check.sh                  the checks of this repository
docs/                             extend.md and this page
```

The modules are `core`, `software-factory`, `browser-screens`, `harness-authoring`, and the
twelve plugins of the software factory: `typescript`, `react`, `nextjs`, `pnpm`, `vitest`,
`playwright`, `drizzle`, `postgresql`, `redis`, `docker-compose`, `images` and
`package-managers`. The plugins of a factory are modules for its tools, and sit below the
factory, so the twelve are in `modules/software-factory/plugins/`. `exports.modules` in
`qory.yaml` lists each of them with its name and its folder, such as `{name: nextjs, path:
software-factory/plugins/nextjs}`, so a project selects it by name: `module: nextjs`. In a
run, the harness home has each module that it composes at `modules/<name>/`, wherever this
repository keeps it. [Stacks and modules](../README.md#stacks-and-modules) links the
`README.md` of each.
`scripts/check.sh` runs the rules of this repository on the files of `modules/`, and runs
each rule on a bad file to prove that the rule fails there.
The index of rules at the top of the script states each rule and where its code is.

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
surface-rules.json      which files of a change are screens or other surfaces, and the demo
                        surface
app-images.json         the image resolver of a tool that starts the app
```

A module has only the files that it needs: no module of this repository has an
`AGENTS.md`. The compose joins the `AGENTS.md` files of the stack's modules in the order of
the stack, then those of the modules of a repository that extends the stack, and writes the
result under the file name that each runtime reads. A module that `exports.modules` lists
and that has a `process.yaml` at its root is a factory. `software-factory` is the only one:
its `process.yaml` is the process template that a software-factory workspace starts with,
with the keys of the section "A factory's process.yaml" of [qory's specification][spec].

Name each script `.cjs`,
never `.js`. Node loads a `.js` file as an ES module under a `package.json` that sets
`"type": "module"`, as a target repository may, and there `require` is not defined. Rule 12
of `scripts/check.sh` fails on each `.js` file under `modules/`.

## The manifest, qory-module.yaml

`modules/core/qory-module.yaml` sets five keys: `apiVersion: qory.dev/v1alpha1`, the format
of the file; `name: core`, the name by which a stack lists the module, which the composed
tree contains at `modules/core`; `description`, which the compose report contains and
`qory harness inspect` prints; and `push_checks`, the checks that qory runs on a push of an
artifact type, each with its command and the types that it reads. `core` checks
`questions` and `review-comments` with `scripts/push-check.cjs`. The fifth key is
`read_denied_commands`, the commands that a read run may not run, such as `rm`, `curl` and
`npm`. qory joins the lists of a stack's modules, so another module lists only the commands
that `core` lacks.

Other modules set more keys, such as `roles` and `provides` (section "Agents"), and
`scope_checks`: for a plan type, the one command that checks the paths of a change against
the plan. `software-factory` sets the same scope check for `build-plan` and `proposal`. A
module can set `fetch`, a list of commands that fetch the binaries of its tool for the
installed version, such as `node_modules/.bin/playwright install chromium` of `playwright`.
`software-factory` adds the git commands to `read_denied_commands`
([`read-access.md`](../modules/software-factory/docs/read-access.md)).
The section "The module manifest" of [qory's specification][spec] defines every key.

### The push check of a module

qory starts only a program of the module that declares the check. The check itself runs in
`core`, so the module needs an entry and a skill with the program. For a type `notes` that
the skill `notes` checks, `qory-module.yaml` has:

```yaml
push_checks:
  - type: notes
    command: [skills/notes/workflow-checks.cjs, push, notes]
```

`skills/notes/workflow-checks.cjs` is executable. It exports the type, with the rules of its
check, and ends with the lines that start the check in `core`:

```js
#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

module.exports = (lib) => ({
  types: [{ type: 'notes', main: 'notes.md', words: 'notes', plural: true, reviewer: null,
    check(run, files) {
      run.did('the text');
      if (!lib.words(files.get('notes.md'))) run.find('Write the notes.\nnotes.md is empty.');
    } }],
});

if (require.main === module) {
  const skills = path.resolve(process.argv[1], '..', '..');
  const checks = path.join(skills, 'running-a-workflow', 'checks.cjs');
  const core = path.join(skills, '..', '..', 'core', 'scripts', 'push-check.cjs');
  require(fs.existsSync(checks) ? checks : core).start();
}
```

Then add the hash of the skill folder to `trusted-checks.json` of `running-a-workflow`. A
test of `scripts/checks.test.js` prints the list to set. Without the hash, every check stops
with "Remove skills/notes/workflow-checks.cjs from notes: only the stack's modules add
checks." The comment at the top of `lib/registry.cjs` of `running-a-workflow` lists all that
the file can add.

## Skills

A skill is a folder `skills/<name>/` that contains `SKILL.md`, and each file in the folder
is part of the skill. The folder name is the skill's name. `SKILL.md` follows the Agent
Skills layout: front matter with `name` and a `description` that says when to load the
skill and what it contains, then the skill's instructions.

`allowed_skills` in `qory-stack.yaml` lists the skills that a run of the stack may load:
skill names, or `["*"]` alone for every skill. A pattern such as `review-*` is no skill
name. `core` and `software` list each skill that a `Skill(harness:<name>)` rule of their
Claude settings allows. Rule 16 of `scripts/check.sh` fails on a name that no module of
the stack ships, and on a skill that the list leaves out and a module ships after the
stack's `only` and `exclude` blocks.

### Role notes

A role note is a skill whose text the harness puts in the start of an agent. Its front
matter has two more keys: `notes_for`, the role or the list of roles whose agents get the
note, such as `developer`, and `paths`, the globs of the files of the work for which they
get it, such as `["**/*.py", "pyproject.toml"]`. A glob matches a path from the top of the
folder of the run that has the file, and a folder of the work matches when a glob matches a
file below it. A note matches on paths alone:
`redis-client` of `redis` reaches a file named after Redis, such as `lib/redis.ts`, and not
every file that imports a Redis client. The plugins of the software factory ship role notes,
such as `vitest-tests` of `vitest`.

## Commands and surfaces of a module

A module may ship three JSON files at its top folder. A new tool is data in these files and
needs no change to the harness.

- `check-commands.json`, a list of rows: commands for the kinds of checks of a build plan,
  such as the targeted tests. A `targeted` row may have `passed_file`, a regular expression
  for the line that the tool prints when each test of a file passed, with the path as group
  1, such as that of `vitest`. A row may have `"unrun_listed": true` when the tool, stopped with
  `SIGINT`, writes a result file with each unrun test as skipped, such as `playwright`. Test the
  tool before you add it: a tool that lists only the tests that ran would show half a file as
  passed. With either, a run that is stopped at its limit lists the files whose tests all
  passed.
- `change-commands.json`, a list of rows: commands that change the files of a checkout,
  such as the add of a package or the generate of a migration. The developer and the
  debugger run them only through `checks.cjs command`, and `checks.cjs commands` lists them
  for the planner. A row runs a script that its module ships with `{module}`, the folder of
  the module, in its `command`, such as `sh {module}/resize-image.sh` of `images`. A row
  with an empty `when` applies to every checkout.
- `surface-rules.json`, an object with `rules` and `screens`: which files of a change are a
  surface, a part of the product that a change can reach, such as `browser-screens`, the
  screens in a browser. The file of one module of a harness may have `demo_surface`
  instead or besides: the surface that the demo scripts of Build run on. It counts only when
  core's `trusted-checks.json` has the hash of the module's folder
  ([Add a demo surface](extend.md#add-a-demo-surface)).

A module may also ship `app-images.json`, an object with `command`, the image resolver, and
`files`, the names of the top-level files of a project that the resolver reads. The
resolver lists the images that the app pulls when it starts. When the build plan has a
`serve` row, the lock writes the command as `start.resolve` of the step manifest if the
commit of the locked checks has one of `files` at its top folder. Two modules that match
stop the lock. `docker-compose` has one for Docker Compose. Another tool's resolver is
another module with this file.

A module of the harness may also ship `result-readers/<format>.cjs`, the reader of a format
of a Result file, such as `gotest`, which a `targeted` row names in `format`. The checks
script loads a reader only from a folder whose hash `trusted-checks.json` of core lists, so
a module of a repository ships none. [Add a test tool](extend.md#add-a-test-tool) describes
the file.

The replay program of a demo surface, `replay/<name>.cjs`, has the same rule: the checks run
it only from a folder `replay` whose hash that list has. [Add a demo
surface](extend.md#add-a-demo-surface) describes it.

The parser plugins of the fast-track proofs, `parsers/<id>.cjs`, and the formats of
translation files, `text-formats/<id>.cjs`, have the same rule. [Add a language to the
fast-track proofs](extend.md#add-a-language-to-the-fast-track-proofs) and [Add a format of
translation files](extend.md#add-a-format-of-translation-files) describe them.

The schemas are `check-commands.schema.json`, `change-commands.schema.json` and
`app-images.schema.json` in `schemas/` of `running-a-software-workflow`, and
`surface-rules.schema.json` in `schemas/` of `running-a-workflow`.

A plugin of the software factory lists generic rows, such as the add of its package
manager. The module of a repository adds rows, or replaces a row, such as with an add with
the filter option of a folder of a monorepo.

When two modules offer a command for one kind or one name, the repository picks the module
under `harness.extensions.software-factory` of its `qory.yaml`: `check_commands` for a kind
of check, `targeted` or `serve`, `change_commands` for a change command.

No module offers the commands of `install`, `lint`, `types`, `build` and `test`. They are
those that `commands` of the repository's `qory.yaml` sets, such as `test: npm test`, which
qory passes to the harness as `qory.commands` in `inputs.json`. A kind that is not set runs
nothing.

qory passes the `fetch` commands of the composed modules as `qory.fetch`, in the order of the
compose. The install of a locked step runs them after the install command, in the same entry.
After a change command that changed a path of its `when`, such as the lockfile after an add,
the verb `command` runs the project's install command, then them. So a row may write the
lockfile alone. The verb `run` runs them once per session, before the first
check that runs the project's tests.

The setup of a run installs the packages in a separate container, so the agent's container
may lack them. qory passes `commands.install` of the checkout's `qory.yaml` as
`qory.install`, or `""` when the checkout sets none. The verb `run` runs
`qory.install` once per session, before the first check of any kind and before the fetch,
at the top of the checkout, with the time limit of the full suite. An empty or absent
`qory.install` runs nothing. On a member's computer, a file for each session in
`.qory/runs/<run id>/` of the checkout tells that both ran, as the home folder there stays
from run to run. A failed install stops the check, and the session ends the run
with a point to run it again. A later call runs the check, and not the install again.

## Agents

An agent is a file `agents/<name>.md`. Its front matter sets `name`, `description` and
`tools`, and a tier when the tier table below lists the agent, never a model id. Its body is
the role, with the sections `## Guardrails`, `## Stop conditions` and `## Expected output`.
It loads each skill with a reference (section "References to other entries"), never with a
`skills:` key.

A role is a name that a document uses in place of an agent, such as
`${qory:agents/developer}`, and a module declares the roles of its documents under `roles`.
An agent fills a role through the `bind` of a stack, the `provides` of a module, or the
`bind` of a repository's `qory.yaml`, each layer in that order replacing the one before. The
software stack binds `explorer`, `developer` and `debugger`.

A tier is `light`, `balanced` or `thinking`, written as `model: ${qory:<tier>}`. The
compose replaces it with the model id of the tier, so the person who composes the harness
chooses the model for each tier. An agent sets the tier that this table lists for its name:

| Tier | Agents |
|---|---|
| `thinking` | `build-planner`, `software-developer`, `software-debugger`, `acceptance-check-writer`, `feedback-triager`, `criteria-checker`, and every `*-reviewer` except `demo-reviewer` |
| `balanced` | `code-explorer`, `browser-demo-author`, `submission-writer`, `walkthrough-writer` and `demo-reviewer` |

An agent that the table does not list sets no `model` key.

An agent whose front matter has a `writes` key, such as
`writes: [walkthrough.md, look-at.json]` of `walkthrough-writer`, writes only the files that
the key lists, each a path below the artifact folder of the run. The tool guard denies the
agent a write of any other file.

Each agent that can write files writes its report to the file `.reports/<agent>-<n>.md`
of the artifact folder whose path the session gives it at each start. When the agent wrote
no such file, the session writes the report that the agent returned there. A read-only
agent, such as `spec-reviewer` or `code-explorer`, lists Write in its `tools` key and has
`writes: []`. Where the tool guard runs, that report file is the one file that it writes,
and no other agent writes it. On Copilot CLI, qory leaves Write out of the agent's tools.

## References to other entries

When a document starts or loads another composed entry, write a reference:
`${qory:skills/<name>}` for a skill, `${qory:agents/<name>}` for an agent, or
`${qory:commands/<name>}` for a command. The compose replaces it with the name under which
the runtime registers the entry, with the prefix of the runtime's plugin where there is one,
such as `harness:` on Claude Code, and stops on a name that no module of the stack ships and
the stack does not bind. The section "References" of [qory's specification][spec] defines
the rules.

[spec]: https://github.com/qoryai/qory/blob/main/contracts/harness/v1/README.md
