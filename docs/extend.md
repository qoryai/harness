# Extend the core stack

A repository uses this harness by extending its `core` stack in the `qory.yaml` at the
repository root. qory then composes the stack's modules first, and the modules of your
repository after them.

## Add the extends block

Write the `extends` block under `harness` in your repository's `qory.yaml`:

```yaml
apiVersion: qory.dev/v1alpha1
harness:
  extends: {git: https://github.com/qoryai/harness, ref: <commit>, stack: core}
```

`stack: core` selects the stack by the name that this repository lists under `exports`
in its `qory.yaml`. The `qory` key of that file lists the qory versions the stack is
written for. On a qory outside that range, `qory harness compose` exits with status 5.

## Pin a ref

Set `ref` to a full commit id of this repository. Each compose then reads that commit.
To take a later commit, change `ref` and compose again.

If you set `ref` to a branch, such as `main`, each compose reads the branch's commit on
the remote at that moment, so the harness can change between two composes. For both
cases, read
[Branches, tags and commits](https://github.com/qoryai/qory/blob/main/docs/harness.md#branches-tags-and-commits)
in qory's documentation.

## Choose the runtime and the model

The `core` stack sets no runtime, model or provider. We suggest that your repository's `qory.yaml` does not set them either: write only `extends` there, and choose the runtime and the model each time you compose the harness. You can choose them in two places: [the flags of `qory harness compose`](https://github.com/qoryai/qory/blob/main/docs/harness.md#flags-of-compose), and [the qory configuration files](https://github.com/qoryai/qory/blob/main/docs/harness.md#the-qoryyaml-files) of the user who composes. qory makes no default choice for you. If you choose no runtime, `qory harness compose` stops, and its message suggests where to set one. If you choose no model, qory sets none, and the runtime uses the default model in its settings.

## Compose the harness

In the checkout, run:

```sh
qory harness compose --runtime <runtime>
```

Add `--model <model>` to choose a model. Add `--dry-run` to print the report and write
nothing.

`qory worktree add <branch>` adds a worktree for the branch and composes the harness
into it. `qory worktree add` has no `--runtime` or `--model` flag, so it composes for
the runtime and the model that the qory configuration files set, under
`harness.runtime` and `harness.model`. If no configuration file sets a runtime,
`qory worktree add` adds the worktree, and the compose stops with
`target.runtime is required`.

## Add modules of your repository

List the modules of your repository under `modules`, beside `extends`:

```yaml
apiVersion: qory.dev/v1alpha1
harness:
  extends: {git: https://github.com/qoryai/harness, ref: <commit>, stack: core}
  modules:
    - name: app
      source: {path: ./harness}
```

The directory `./harness` contains a `qory-module.yaml` with `name: app`. For the files
of a module, read [How a module is laid out](modules.md).

The `extending` block of `stacks/core/qory-stack.yaml` lists what such a module may
ship:

- skills, agents, commands and output styles, under `skills/`, `agents/`, `commands/`
  and `output-styles/`;
- an instruction section, `AGENTS.md`, which the compose appends after the `AGENTS.md`
  files of the base stack's modules; the `core` module ships none;
- settings fragments under `settings/<runtime>/` that set only `permissions.allow` and
  `permissions.deny`. These keys are the tool permission lists of Claude Code's
  `settings.json`, so they apply to Claude Code; put them in
  `settings/claude/settings.json`.

If your repository [binds a role](modules.md#agents) to an agent of your module with
`bind`, or your module [fills a role](modules.md#agents) with such an agent through
`provides`, add `Agent(harness:<name>)` to `permissions.allow` in
`settings/claude/settings.json` of that module, with the agent's name for `<name>`. A
workflow starts the agent of a role on Claude Code under `dontAsk`.
In a test on Claude Code 2.1.332 with a scripted API, an agent with no allow rule started
there too, and an agent with a deny rule was denied. The allow rule keeps the list of
agents complete.

A module of your repository cannot ship files under `files/`, hooks or MCP servers. If
a module ships another kind of entry, or a settings fragment sets another key, the
compose stops, and the message contains that entry or key and what the `extending` block
of the `core` stack lists. Other files in the module, such as scripts, are not entries,
and the compose accepts them. If an entry has the name
of an entry in the `core` stack, such as the skill `simple-communication`, the compose
exits with status 3. Give the entry another name.

[Extending a stack](https://github.com/qoryai/qory/blob/main/contracts/harness/v1/README.md#extending-a-stack)
in qory's compose format specification defines these rules.

If a tool of your module uses a credential, list its variable in the module, as the end of
[Use a plugin of the software factory](#use-a-plugin-of-the-software-factory) describes.

## Use a plugin of the software factory

This repository exports ten plugins of the software factory, one per tool: `typescript`,
`react`, `nextjs`, `pnpm`, `vitest`, `playwright`, `drizzle`, `postgresql`, `redis` and
`docker-compose`. Each plugin is a module for a tool of software work, so the ten sit below
the factory, in
`modules/software-factory/plugins/`. The `software` stack lists none of them. A
repository that extends the `software` stack lists the modules of its tools under
`modules`, by name:

```yaml
apiVersion: qory.dev/v1alpha1
harness:
  extends: {git: https://github.com/qoryai/harness, ref: <commit>, stack: software}
  modules:
    - source: {git: https://github.com/qoryai/harness, ref: <commit>, module: nextjs}
    - source: {git: https://github.com/qoryai/harness, ref: <commit>, module: react}
    - source: {git: https://github.com/qoryai/harness, ref: <commit>, module: typescript}
```

Use the same `<commit>` in each line. List the most specific module first, such as `nextjs`
before `react` and `typescript`: an agent gets at most 3 role notes at a start, in the
order of `role-notes.json` of the harness home, which qory writes: the modules of your
repository before those of the base stack, then in the order that your `qory.yaml` lists
them, then by the name of the note. The check writer and the check reviewer are the
exception: the notes of the checks come first, then those of the other files of their work,
each in that order. For example, with `nextjs`, `react`, `typescript` and `vitest` in that order, a
developer start for `app/orders/page.test.tsx` gets `nextjs-code`, `react-components` and
`typescript-code`, and lists `vitest-tests` as left out. The role `reviewers` is a group,
so its notes reach each reviewer that a change starts.

A module adds role notes that the agents get for the files of their work. `nextjs` adds
the reviewer `nextjs-reviewer`, and surface rules that mark its pages as screens, as "Mark
the files that are screens" describes. `typescript`, `nextjs`, `vitest` and `playwright`
offer check commands for a checkout that tracks
`pnpm-lock.yaml`, `package-lock.json` or `yarn.lock`. A command of your repository wins
over a module's command for its kind. The `README.md` of each module, linked from
[Stacks and modules](../README.md#stacks-and-modules), lists what the module ships.

If the tool of a module uses a credential, such as a token of a package registry, list the
variable in `credential-variables.json` at the top of the module folder, as
`{"credential_variables": ["NPM_TOKEN", "NPM_AUTH_*"]}`. An entry is the exact name of a
variable or a prefix that ends in `*`. An entry matches a name in any case, and a prefix
matches every name that starts with it, so keep a prefix narrow. Do not list a setting that
the app needs, such as a database password, or the app starts without it.

- `preflight`, `demo run`, `film` and `film pages` start the serve command of the app with
  no listed variable in its environment.
- Each of the four exits 3 before the app starts when a demo script types a listed variable.
  `preflight` with a `serve` command checks the setups of the scripts; the other three
  check the setups and the steps.
- In a run without a wall, the app can still read a listed variable from the environment
  of its parent process, so only the wall keeps a credential from the app.

The comment at the top of [`run-lists.cjs`][lists] describes the full list of credential
names: the floor, the file of each module, and the names that qory adds for the run.

[lists]: ../modules/software-factory/skills/running-a-software-workflow/lib/run-lists.cjs

## Add a test tool

A module offers the commands of a test tool in `check-commands.json`, as [Commands and
surfaces of a module](modules.md#commands-and-surfaces-of-a-module) describes. A test tool
is one `targeted` row of data: its command, the globs of its test files in `tests`, and its
Result file. A repository may use the rows of two modules or more, while no tracked file
matches the `tests` of two.

The checks read the Result file of a `targeted` command by its `format`, with the reader of
that format. `software-factory` ships the readers of `junit` (JUnit XML), `gotest` (the
output of `go test -json`), `libtest` (the text of `cargo test`), `tap` (TAP 13 and 14)
and `trx` (the XML of `dotnet test --logger trx`). A tool that writes another format needs
a reader in its module:

1. Write `result-readers/<format>.cjs` at the top of the module folder, beside
   `check-commands.json`. The file base is the format: lower-case letters, digits and
   hyphens.
2. Export `name`, the name of the format in a finding, `empty`, the words for a file with
   no result, and `counts(text)`, with the contract at the top of
   [`lib/result-readers.cjs`][readers].
3. Set `format` of the module's `targeted` rows to the format.

A `targeted` row may have `rerun`, the command that runs one failed test alone, such as
`go test -json -run '^{name}

A format that no composed module reads is red, and the finding lists the formats that the
modules read. Two modules that ship one format stop the run with exit 3.

[readers]: ../modules/software-factory/skills/running-a-software-workflow/lib/result-readers.cjs

## Mark the files that are screens

Build asks a member before it builds a change to a screen that no demo covers. It finds the
screens of a change by data: a module ships surface rules in `surface-rules.json` at the
top of its folder, and lists under `screens` the surfaces that people see. A tool or a
framework fits with this file alone, with no change to the code of the harness. A module of
your repository can ship the file too. For example, for an app whose pages are templates:

```json
{"rules": [
  {"glob": "**/templates/api/**", "surface": "program-interface"},
  {"glob": "**/templates/**/*.html", "surface": "browser-screens"}
], "screens": ["browser-screens"]}
```

- A glob matches a path from the top of the checkout, as `lib/globs.cjs` of
  `running-a-workflow` matches, and has no braces: write one row for each name, such as
  one for `page.tsx` and one for `page.ts`.
- In the file of one module, the first row that matches a path sets the surface of that
  path. So put a narrow glob before a wide one, as `**/templates/api/**` in the example.
- A surface is a screen when the file of any module lists it under `screens`, whichever
  module's row set the surface of a path.
- A path that no row of any module matches is unknown, and never counts as a screen file.
  The acceptance reviewer judges each unknown path of a change from the diff, and every
  path when no row matches any path of the change.
- `schemas/surface-rules.schema.json` of `running-a-workflow` defines the form. A file that
  breaks it, is no valid JSON or has more than 64 KB stops the checks that read the rules
  with exit 3 and "Fix the surface rules of a module, then compose the harness with qory
  again."

A changed file that the rules map to a screen counts at four places:

1. `plan-implementation`: a file of the Files of the build plan needs a live `Demo:`
   criterion.
2. `implement-plan`: a file that a step changes needs its path in the Files, or a folder
   cell of the Files that contains it while a live `Demo:` criterion exists. At the end of
   the session, each file of the whole change needs the same, by the Files of every
   deliverable.
3. `review-implementation`: the acceptance reviewer judges from the diff only the paths that
   no row matches, and reports each such screen change with no demo as a `blocking` finding.
4. The fast track: the session takes pictures of the changed pages with `film pages`, when
   the proposal has a `serve` row and the line `App address: <url>`.

At the first two places, a screen file with no demo ends the run with a question to a
member: add a `Demo:` criterion and its demo scenario, or undo the change to the screen.
[Commands and surfaces of a module](modules.md#commands-and-surfaces-of-a-module) and
[The verb screens](../modules/software-factory/docs/check-runners.md#the-verb-screens) give
the details.

The rules find screens of any kind. To record the demo of a screen, the stack also needs a
module that writes demo scripts for that kind of screen, such as `browser-screens` for
screens in a browser. `film pages` takes its pictures in a browser.

## Change the lists of the fast track

The `software` stack adds Explore, whose proposal states a track: the standard track or the
fast track. The fast track is allowed only for a change of one of five kinds, and never for
a change to a file of a sensitive area.
`modules/software-factory/skills/running-a-software-workflow/short-path.json` lists the id
of the fast track, `fast-track`, the kinds, and the eight sensitive areas, each with a name
and file patterns. These lists apply to a repository that changes nothing.

A repository changes the lists under `extensions` in its `qory.yaml`, under the key
`software-factory`.
`modules/software-factory/skills/running-a-software-workflow/extensions.schema.json` lists
every key of `software-factory` and its shape:

- `remove_kinds`: a list of texts.
- `remove_sensitive_areas`: a list of texts.
- `add_sensitive_areas`: a list of areas, each with `name`, a text that is not empty, and
  `patterns`, a list of at least one text that is not empty. A name and a pattern are on one
  line, with no tab, no other control character (U+0000 to U+001F and U+007F to U+009F), no
  line or paragraph separator (U+2028, U+2029) and no bidirectional control or mark
  (U+202A to U+202E, U+2066 to U+2069, U+200E, U+200F, U+061C).
- `check_commands`: for a kind of check that two modules offer commands for, such as a
  plugin of the software factory and the module of your repository, the module whose
  command counts, with the optional keys `targeted` and `serve`, each the name of a module,
  and no other key.
- `command_limits_minutes`: time limits for the checks' commands, in whole minutes, with
  the optional keys `full_suite`, `fast_checks` and `targeted_checks`, each a whole number
  from 1 to 60, and no other key.

A key that is not set changes nothing, and no key is null. For example:

```yaml
apiVersion: qory.dev/v1alpha1
harness:
  extends: {git: https://github.com/qoryai/harness, ref: <commit>, stack: software}
  extensions:
    software-factory:
      remove_kinds: [a comment]
      remove_sensitive_areas: [billing, dependencies]
      add_sensitive_areas:
        - name: dependencies
          patterns: ["**/package.json", "**/package-lock.json"]
        - name: search ranking
          patterns: ["**/search-index/**", "config/{ranking,synonyms}.yaml"]
```

- `remove_kinds` removes kinds, by their names in `short-path.json`. A proposal of a
  removed kind takes the standard track.
- `remove_sensitive_areas` removes areas, by their names in `short-path.json`. Remove
  `billing`, for example, in a repository where a change under `payments/` is normal work.
- `add_sensitive_areas` adds areas, each with a `name` and a list of `patterns`. A changed
  file that matches a pattern rules out the fast track.
- To give an area of `short-path.json` other patterns, remove it and add an area with its
  name and your patterns, as `dependencies` above.

No key adds a kind. A pattern is a glob from the repository root, without a leading `/`:
`**/` matches any number of folders, none included; `*` matches any characters except
`/`; `?` matches one such character; `{a,b}` matches one of its alternatives. A pattern
matches without regard to case. A pattern with no `/` before its last part matches only at
the root: `*.sql` matches `seed.sql` and not `db/seed.sql`, so write `**/*.sql` for any
depth. A pattern that starts with `./` or `/`, ends with `/`, has `\`, `//`, a part `.`
or `..`, or has `[` or `]` is refused, because no ref of a file matches it. Each path that
the braces of a pattern give is checked the same way, so `{.,src}/auth/**` and `{a/,b}/x`
are refused, and so is a pattern with an empty alternative, such as `config/{a,}.yaml`.
The check matches each changed file by its ref in `sources.json`, with each `\` read as
`/`, each part `.` left out, such as in `.github/./dependabot.yml`, each run of `/` as one,
and a leading `/` left out. A ref with a part `..`, also written with `\`, such as
`docs\..\.github\dependabot.yml`, is refused.

On the fast track, each ref is one file: its last part has a name and an extension, such as
`en.json` or `.env.production`. The fast track refuses a ref that ends with `/`, such as
`src/`, and a ref with no extension, such as `.`, `src`, `.github`, `config` or
`Dockerfile`, because it may be a folder. It also refuses a ref with `*`, `?`, `{`, `}`, `[`
or `]`: list each changed file by its exact path. Neither `sources.json` nor the pulled
artifacts contain the files, so the push check and `end --offline` cannot look a ref up,
and every check reads only the ref. A file with no extension takes the standard track. A
folder with a dot in its name, such as `apps/admin.site` or `config.d`, passes as a file
here; the commit proof of the fast track checks the real changed files. Only the ref itself
is matched against the patterns, so `docs/session-guide.md` is in no area by
`**/session*/**`, and `src/session/store.ts` is.

The checks read the keys from one of two files, and from no other place:

- In a run that qory starts, the push check gets `--inputs <file>` from qory, and the
  Explore session gives the same flag to `check proposal`: the path of the run's
  `inputs.json`, from the prompt. qory also writes a copy of that file at
  `$QORY_HARNESS_HOME/inputs.json`, and the end hook of the session gives `checks.cjs end`
  that copy as `--inputs` when it exists. `checks.cjs end --offline` takes the flag when
  qory gives it. With the flag, a check reads only the member `qory.harness_extensions` of
  that file, where qory copies the `extensions` of the harness report, `{}` when there are
  none. A file that is missing, cannot be read or is no valid JSON, and a file with no
  `qory` object that has a `harness_extensions` object, stop `check proposal` and the push
  check with status 3. `checks.cjs end` and `checks.cjs end --offline` give the same fix as
  a finding of the proposal draft and exit with status 1.
- Without `--inputs`, a check reads `.qory/harness-report.json`, where
  `qory harness compose` copies `extensions`, in the working folder. With no report, the
  lists of `short-path.json` apply. The end hook runs `checks.cjs end` with no `--inputs`
  when `QORY_HARNESS_HOME` is not set or not an absolute path, or when
  `$QORY_HARNESS_HOME/inputs.json` does not exist, so it then reads that report.

`check proposal`, the push check, `checks.cjs end` in the session and
`checks.cjs end --offline` apply the same rules to the lists that they read. When they read
the same file, they give one result for the fast track. Each reads and checks them for every
proposal, whatever its track, and uses them for the fast track. They check every key of
`software-factory` against `extensions.schema.json` first, with `check` of
`lib/repository-settings.cjs`, the check that the time limits of the runners use, then each
name of `short-path.json` that a key contains, each pattern, and each added area against the
areas that stay. For a key that the schema does not list, a value of another shape, a name
that `short-path.json` does not list, a pattern that cannot be read, or an added area with
the name of an area that stays, `check proposal` and the push check exit with status 3, with
the fix first; for the first of these, every finding of `check`, each with its cause on the
line after its fix. `checks.cjs end` and `checks.cjs end --offline` give that fix as a
finding of the proposal draft and exit with status 1. `check proposal` also prints one line
on stderr: `Extensions:` and the `software-factory` object that it used, or `Extensions:
none`. `proposal-writer` and `proposal-reviewer` have no shell, so the Explore session
passes them that line, unchanged, for the names of the added areas and the removed kinds. A
run without a wall can push a proposal with no push check, so the checks of the fast track
bind only walled runs.
 {classname} > out/go.json`. The run fills `{file}`,
`{classname}` and `{name}` from the fields of the failed test that the reader returns, and
passes each value as an argument, never as shell text. A failed test whose field is null
gets no rerun, and the check is red. Without `rerun`, a failed test runs again by its file.

A format that no composed module reads is red, and the finding lists the formats that the
modules read. Two modules that ship one format stop the run with exit 3.

[readers]: ../modules/software-factory/skills/running-a-software-workflow/lib/result-readers.cjs

## Mark the files that are screens

Build asks a member before it builds a change to a screen that no demo covers. It finds the
screens of a change by data: a module ships surface rules in `surface-rules.json` at the
top of its folder, and lists under `screens` the surfaces that people see. A tool or a
framework fits with this file alone, with no change to the code of the harness. A module of
your repository can ship the file too. For example, for an app whose pages are templates:

```json
{"rules": [
  {"glob": "**/templates/api/**", "surface": "program-interface"},
  {"glob": "**/templates/**/*.html", "surface": "browser-screens"}
], "screens": ["browser-screens"]}
```

- A glob matches a path from the top of the checkout, as `lib/globs.cjs` of
  `running-a-workflow` matches, and has no braces: write one row for each name, such as
  one for `page.tsx` and one for `page.ts`.
- In the file of one module, the first row that matches a path sets the surface of that
  path. So put a narrow glob before a wide one, as `**/templates/api/**` in the example.
- A surface is a screen when the file of any module lists it under `screens`, whichever
  module's row set the surface of a path.
- A path that no row of any module matches is unknown, and never counts as a screen file.
  The acceptance reviewer judges each unknown path of a change from the diff, and every
  path when no row matches any path of the change.
- `schemas/surface-rules.schema.json` of `running-a-workflow` defines the form. A file that
  breaks it, is no valid JSON or has more than 64 KB stops the checks that read the rules
  with exit 3 and "Fix the surface rules of a module, then compose the harness with qory
  again."

A changed file that the rules map to a screen counts at four places:

1. `plan-implementation`: a file of the Files of the build plan needs a live `Demo:`
   criterion.
2. `implement-plan`: a file that a step changes needs its path in the Files, or a folder
   cell of the Files that contains it while a live `Demo:` criterion exists. At the end of
   the session, each file of the whole change needs the same, by the Files of every
   deliverable.
3. `review-implementation`: the acceptance reviewer judges from the diff only the paths that
   no row matches, and reports each such screen change with no demo as a `blocking` finding.
4. The fast track: the session takes pictures of the changed pages with `film pages`, when
   the proposal has a `serve` row and the line `App address: <url>`.

At the first two places, a screen file with no demo ends the run with a question to a
member: add a `Demo:` criterion and its demo scenario, or undo the change to the screen.
[Commands and surfaces of a module](modules.md#commands-and-surfaces-of-a-module) and
[The verb screens](../modules/software-factory/docs/check-runners.md#the-verb-screens) give
the details.

The rules find screens of any kind. To record the demo of a screen, the stack also needs a
module that writes demo scripts for that kind of screen, such as `browser-screens` for
screens in a browser. `film pages` takes its pictures in a browser.

## Change the lists of the fast track

The `software` stack adds Explore, whose proposal states a track: the standard track or the
fast track. The fast track is allowed only for a change of one of five kinds, and never for
a change to a file of a sensitive area.
`modules/software-factory/skills/running-a-software-workflow/short-path.json` lists the id
of the fast track, `fast-track`, the kinds, and the eight sensitive areas, each with a name
and file patterns. These lists apply to a repository that changes nothing.

A repository changes the lists under `extensions` in its `qory.yaml`, under the key
`software-factory`.
`modules/software-factory/skills/running-a-software-workflow/extensions.schema.json` lists
every key of `software-factory` and its shape:

- `remove_kinds`: a list of texts.
- `remove_sensitive_areas`: a list of texts.
- `add_sensitive_areas`: a list of areas, each with `name`, a text that is not empty, and
  `patterns`, a list of at least one text that is not empty. A name and a pattern are on one
  line, with no tab, no other control character (U+0000 to U+001F and U+007F to U+009F), no
  line or paragraph separator (U+2028, U+2029) and no bidirectional control or mark
  (U+202A to U+202E, U+2066 to U+2069, U+200E, U+200F, U+061C).
- `check_commands`: for a kind of check that two modules offer commands for, such as a
  plugin of the software factory and the module of your repository, the module whose
  command counts, with the optional keys `targeted` and `serve`, each the name of a module,
  and no other key.
- `command_limits_minutes`: time limits for the checks' commands, in whole minutes, with
  the optional keys `full_suite`, `fast_checks` and `targeted_checks`, each a whole number
  from 1 to 60, and no other key.

A key that is not set changes nothing, and no key is null. For example:

```yaml
apiVersion: qory.dev/v1alpha1
harness:
  extends: {git: https://github.com/qoryai/harness, ref: <commit>, stack: software}
  extensions:
    software-factory:
      remove_kinds: [a comment]
      remove_sensitive_areas: [billing, dependencies]
      add_sensitive_areas:
        - name: dependencies
          patterns: ["**/package.json", "**/package-lock.json"]
        - name: search ranking
          patterns: ["**/search-index/**", "config/{ranking,synonyms}.yaml"]
```

- `remove_kinds` removes kinds, by their names in `short-path.json`. A proposal of a
  removed kind takes the standard track.
- `remove_sensitive_areas` removes areas, by their names in `short-path.json`. Remove
  `billing`, for example, in a repository where a change under `payments/` is normal work.
- `add_sensitive_areas` adds areas, each with a `name` and a list of `patterns`. A changed
  file that matches a pattern rules out the fast track.
- To give an area of `short-path.json` other patterns, remove it and add an area with its
  name and your patterns, as `dependencies` above.

No key adds a kind. A pattern is a glob from the repository root, without a leading `/`:
`**/` matches any number of folders, none included; `*` matches any characters except
`/`; `?` matches one such character; `{a,b}` matches one of its alternatives. A pattern
matches without regard to case. A pattern with no `/` before its last part matches only at
the root: `*.sql` matches `seed.sql` and not `db/seed.sql`, so write `**/*.sql` for any
depth. A pattern that starts with `./` or `/`, ends with `/`, has `\`, `//`, a part `.`
or `..`, or has `[` or `]` is refused, because no ref of a file matches it. Each path that
the braces of a pattern give is checked the same way, so `{.,src}/auth/**` and `{a/,b}/x`
are refused, and so is a pattern with an empty alternative, such as `config/{a,}.yaml`.
The check matches each changed file by its ref in `sources.json`, with each `\` read as
`/`, each part `.` left out, such as in `.github/./dependabot.yml`, each run of `/` as one,
and a leading `/` left out. A ref with a part `..`, also written with `\`, such as
`docs\..\.github\dependabot.yml`, is refused.

On the fast track, each ref is one file: its last part has a name and an extension, such as
`en.json` or `.env.production`. The fast track refuses a ref that ends with `/`, such as
`src/`, and a ref with no extension, such as `.`, `src`, `.github`, `config` or
`Dockerfile`, because it may be a folder. It also refuses a ref with `*`, `?`, `{`, `}`, `[`
or `]`: list each changed file by its exact path. Neither `sources.json` nor the pulled
artifacts contain the files, so the push check and `end --offline` cannot look a ref up,
and every check reads only the ref. A file with no extension takes the standard track. A
folder with a dot in its name, such as `apps/admin.site` or `config.d`, passes as a file
here; the commit proof of the fast track checks the real changed files. Only the ref itself
is matched against the patterns, so `docs/session-guide.md` is in no area by
`**/session*/**`, and `src/session/store.ts` is.

The checks read the keys from one of two files, and from no other place:

- In a run that qory starts, the push check gets `--inputs <file>` from qory, and the
  Explore session gives the same flag to `check proposal`: the path of the run's
  `inputs.json`, from the prompt. qory also writes a copy of that file at
  `$QORY_HARNESS_HOME/inputs.json`, and the end hook of the session gives `checks.cjs end`
  that copy as `--inputs` when it exists. `checks.cjs end --offline` takes the flag when
  qory gives it. With the flag, a check reads only the member `qory.harness_extensions` of
  that file, where qory copies the `extensions` of the harness report, `{}` when there are
  none. A file that is missing, cannot be read or is no valid JSON, and a file with no
  `qory` object that has a `harness_extensions` object, stop `check proposal` and the push
  check with status 3. `checks.cjs end` and `checks.cjs end --offline` give the same fix as
  a finding of the proposal draft and exit with status 1.
- Without `--inputs`, a check reads `.qory/harness-report.json`, where
  `qory harness compose` copies `extensions`, in the working folder. With no report, the
  lists of `short-path.json` apply. The end hook runs `checks.cjs end` with no `--inputs`
  when `QORY_HARNESS_HOME` is not set or not an absolute path, or when
  `$QORY_HARNESS_HOME/inputs.json` does not exist, so it then reads that report.

`check proposal`, the push check, `checks.cjs end` in the session and
`checks.cjs end --offline` apply the same rules to the lists that they read. When they read
the same file, they give one result for the fast track. Each reads and checks them for every
proposal, whatever its track, and uses them for the fast track. They check every key of
`software-factory` against `extensions.schema.json` first, with `check` of
`lib/repository-settings.cjs`, the check that the time limits of the runners use, then each
name of `short-path.json` that a key contains, each pattern, and each added area against the
areas that stay. For a key that the schema does not list, a value of another shape, a name
that `short-path.json` does not list, a pattern that cannot be read, or an added area with
the name of an area that stays, `check proposal` and the push check exit with status 3, with
the fix first; for the first of these, every finding of `check`, each with its cause on the
line after its fix. `checks.cjs end` and `checks.cjs end --offline` give that fix as a
finding of the proposal draft and exit with status 1. `check proposal` also prints one line
on stderr: `Extensions:` and the `software-factory` object that it used, or `Extensions:
none`. `proposal-writer` and `proposal-reviewer` have no shell, so the Explore session
passes them that line, unchanged, for the names of the added areas and the removed kinds. A
run without a wall can push a proposal with no push check, so the checks of the fast track
bind only walled runs.
