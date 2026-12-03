# How a module is laid out

A module is a directory of harness files with a `qory-module.yaml` at its root. The
`core` module is the directory `modules/core`:

```
modules/core/
  qory-module.yaml
  skills/
    simple-communication/
      SKILL.md
      references/
        examples.md
        word-list.md
    visuals/
      SKILL.md
    run-artifacts/
      SKILL.md
    reading-the-work/
      SKILL.md
    artifact-text/
      SKILL.md
    writing-questions/
      SKILL.md
    checking-questions/
      SKILL.md
    replying-to-comments/
      SKILL.md
    reviewing-changes/
      SKILL.md
    reviewing-drafts/
      SKILL.md
    running-a-workflow/
      SKILL.md
      versions.cjs
      checks.cjs
      lib/
      types/
      verbs/
  agents/
    questions-writer.md
    questions-reviewer.md
    reply-writer.md
  hooks/
    end-gate.cjs
    end-gate-<runtime>.cjs
    reports-guard.cjs
    reports-guard-<runtime>.cjs
    runtime-<runtime>.cjs
    step-limit.cjs
    tool-calls.cjs
    tool-guard.cjs
    tool-guard-<runtime>.cjs
  settings/
    claude/settings.json
    codex/config.toml
    copilot/hooks.json
    cursor/hooks.json
    gemini/settings.json
  scripts/
    push-check.cjs
```

Name each script of a module `.cjs`, never `.js`. Node loads a `.js` file as an ES module
when the nearest `package.json` above it sets `"type": "module"`, as a target repository
may. There `require` is not defined, so the script stops at its first `require`. Node
loads a `.cjs` file as CommonJS under any `package.json`, and no module ships a
`package.json`. Rule 12 of `scripts/check.sh` fails on each `.js` file under `modules/`.

`qory.yaml` lists the module under `exports.modules`, so another repository selects it
by the name `core`.

## The manifest, qory-module.yaml

`modules/core/qory-module.yaml` sets four keys:

- `apiVersion: qory.dev/v1alpha1`, the format of the file.
- `name: core`, the module's identity. The stack lists the module by this name, and the
  composed tree contains the module at `modules/core`.
- `description`, which the report contains and `qory harness inspect` prints beside the
  module.
- `push_checks`, the checks that qory runs on a push of `questions` or `review-comments`,
  with the program `scripts/push-check.cjs`, as the section "Small workflows" lists.

A directory without `qory-module.yaml` is not a module. The manifest can contain more keys;
[the module
manifest](https://github.com/qoryai/qory/blob/main/contracts/harness/v1/README.md#the-module-manifest)
in qory's compose format specification defines them.

## Skills

A skill is a directory `skills/<name>/` that contains `SKILL.md`. The directory name is
the skill's name. `SKILL.md` follows the Agent Skills layout: front matter with `name`
and `description`, then the skill's instructions. If a directory under `skills/` has no
`SKILL.md`, the compose stops with `skills/<name> has no SKILL.md`.

A workflow's skill is named `workflow-<workflow name>`, such as `workflow-explore-a-ticket`.
`process.yaml`, the stack's `workflows` key and the words on screens keep the plain name,
`explore-a-ticket`. A workflow name has at most 55 characters. A skill that is not a
workflow's has no `workflow-` prefix.

An entry of a stack's `workflows` key sets `access`, `tier` and `plan` beside its other
members, such as `plan-the-build: {tier: thinking, access: write, plan: build-plan}`.
`access` is `read`, `write-no-push` or `write`: what a run of the workflow may do to the
checkout. `tier` is `light`, `balanced` or `thinking`: the tier whose model and effort the
workflow's session runs on. Qory Apiary resolves the model and effort of the tier, and qory
stops a compose on any other value. A workflow takes `thinking` where the session's
decisions on findings shape the result, `balanced` where the findings go to agents on the
tier `thinking` or to the checks of qory, and `light` where a script does the work. `plan`
is the artifact type whose version at the run's start sets what the session may push: each
entry with `access: write` sets `plan: build-plan`, or `plan: proposal` for
`make-a-small-change`, the session of the fast track, and a module of the stack declares the
scope check of that type under `scope_checks` (see [The manifest,
qory-module.yaml](#the-manifest-qory-moduleyaml)). In the `software` stack,
`explore-a-ticket`, `shape-a-ticket`, `write-specs`, `write-technical-decisions`,
`triage-review`, `plan-the-build`, `review-changes`, `review-a-small-change`,
`verify-a-ticket` and `review-verification` run on `thinking`, and `make-mockups`,
`write-demo-scenarios`, `write-acceptance-checks`, `implement-changes` and
`make-a-small-change` on `balanced`, and `capture-demos` on `light`: the checks script
films, encodes and records the evidence, and `demo-reviewer`, which runs on `balanced`,
judges the frames. Each entry of this repository's stacks is one line, as
`scripts/plan-the-build.test.js` reads it: the test fails on an entry with no tier, a tier
that is not one of the three, and a write entry whose `plan` is neither `build-plan` nor
`proposal`.

The compose takes the skill's directory as one entry, so every file in the directory is
composed with `SKILL.md`. The `simple-communication` skill has its longer material in
`references/examples.md` and `references/word-list.md`, and `SKILL.md` links to both files
by relative paths. The rules that a run follows from `simple-communication` are in its
`SKILL.md`. In a test on Claude Code 2.1.323 under `dontAsk`, with the `software` stack
composed and the settings that qory writes for a read run (`readRules` in
`cmd/settings_inline.go` at qory `0e02282`), a read run cannot open the two `references/`
files. The settings of `software-factory` set
`permissions.blockReadsOutsideWorkingDirectories` to `true`. The skill's folder in the
harness home is a link to the folder of the `core` module (`PlaceEntries` in
`internal/render/address.go` at qory `0e02282`), which is not a working folder of a read
run: `readRules` adds only the artifact folder to `permissions.additionalDirectories`.
Every other skill that a read run loads has all its text in `SKILL.md`, so the run opens no
text beside it; the scripts beside `SKILL.md` of `designing-mockups` and
`running-a-workflow` run through Bash. For the same reason, a text that a reader loads
alone is a small skill, not a file of a larger skill: no reference names a file inside a
skill, and no reference gives its path. `checking-proposals` and `checking-questions`
contain what a draft contains, the review steps and the check lists, so that a reviewer does
not load the writer's skill.

A skill in `core` refers to no entry of `software-factory`: the compose of the `core`
stack stops on a reference it cannot resolve. A part goes into the lowest module whose words
it needs. `core` is for every kind of workspace, so no file of `modules/core` uses a word of
software work, as rule 11 of [What the script checks](#what-the-script-checks) lists.

### Role notes

A role note is a skill whose text the harness puts in the start of an agent. The front
matter of the skill has two more keys than `name` and `description`:

```yaml
notes_for: developer      # a role, or a list of roles
paths: ["**/*.py", "pyproject.toml"]
```

`notes_for` lists the roles whose agents get the role note, and `paths` lists globs, matched
from the top of the working folder as `lib/globs.cjs` of `running-a-workflow` lists. A role
note comes from a technology module, or from a layer of a repository; with neither, an agent
starts with no role note. qory checks both keys at the compose and writes each role note,
with its roles, paths, module and layer, to `role-notes.json` in the harness home. The layer
is 0 for the nearest layer and 1 more for each step outward.

Before each start of an agent, the session runs `checks.cjs notes <agent>`, with
`--files <file>` when the work has files. When the work is the whole working folder, as for
`code-explorer` in Explore and plan-the-build, the session runs it with `--tree` in place of
`--files`. The files of the work are then those that the registry's listers list in the
working folder. The listers run in the order of the registry, only when a role note lists a
role of the agent, and the first that returns a list sets the files. `lib/tracked-files.cjs`
of `running-a-software-workflow` lists the files that `git ls-files` lists there, and
returns `null` outside a git work tree and when git does not start. Explore adds
`--inputs <input file>`, because a workspace that Explore runs in may have no repository:
with no `target` in the input file, the script reads nothing in the working folder or the
harness home, and the start gets no role note. plan-the-build adds no `--inputs`, because
qory writes no `target` to the input file of a run without a run code, such as a run from a
run key, and the checkout is still the target there. The script reads only `target` from the
input file. With no lister, the line is `No role note: no module of the stack lists files.`,
and when no lister returns a list, it is
`No role note: no module lists files in this working folder.` The files of the destinations
and of `.qory/repositories` are not on the list. The script picks the role notes whose roles
include a role of the agent and whose paths match a file of the work. It takes at most 3,
the nearest layer first and, in one layer, in the order of `role-notes.json`, and lists the
others as left out. A role note has at most 256 KB, and none of the invisible or control
characters that the draft checks list. The script writes the text of each picked role note,
in a code fence, to `.notes/<agent>-<k>.md` of the artifact folder, where `<k>` is 1 more
than the starts of the agent that the script recorded in the run. The session passes that
file to the agent. The file is outside `.reports`, because the guard of `.reports` denies a
shell command that reads it on some runtimes.

The script records each start in `.reports/note-starts.json`, under the run, with the names
of its role notes and the SHA-256 of its notes file. The guard of `.reports` keeps the
agents
from writing that record, and the SHA-256 shows a change of the notes file: `.notes/` has no
guard. When a report passes, `checks.cjs report` adds a mark to the agent's list in the
record. The agent lists the name of each role note under `Role notes read:` in its report.
`checks.cjs report` fails a report that lacks the name of a role note of any start of that
agent in the run since its last passed report, or whose notes file of such a start changed,
and so does `end --offline`. So a start without `--files`, which has no role
note, takes no role note away from an earlier start. A blocked report needs no list.

### Default check commands

A module may offer commands for the kinds of checks of a build plan, in
`check-commands.json` at the top of the module. `schemas/check-commands.schema.json` of
`running-a-software-workflow` defines the form: a list of rows, each with these members.

- `kind`: `targeted`, `lint`, `types`, `build`, `full`, `serve` or `install`.
- `when`: a list of globs. The row applies when each glob matches a file that
  `git ls-files` lists, matched as `lib/globs.cjs` of `running-a-workflow` matches.
- `command`: one line with no `|` and no backtick, so that it fits in a table cell. A
  `targeted` command may have one placeholder: `{path}`, where the paths of the test files
  go, or `{folder}`, where their folders go, as in `go test ./{folder}/...`. With neither,
  the paths go at the end of the command. A placeholder is `{path}` or `{folder}` with no
  `$` directly before it, so `${path}` and `$${path}` have none. The code that fills a
  command reads a placeholder by the same rule. A command with two placeholders, and a
  command of another kind with one, breaks the schema.
- `tests`: a list of 1 to 50 globs of the test files that the command runs, such as
  `**/*.test.ts`, matched as `when` is, so `{` is a literal character. A glob has at most
  200 characters, no `|` and no backtick, and no space at its start or end. `targeted`
  needs it. `full` may have it: the verb prints it, and no run reads it. No other kind has
  it.
- `result`: only `targeted` and `full` have it, and both need it. It is the result file that
  the command writes: `file`, a path below the top of the checkout, as `lib/runner.cjs`
  reads it, and `format`, which is `junit` for JUnit XML. `lib/runner.cjs` judges the file
  with the reader of its format in `lib/result-readers.cjs`, which has a reader for each
  format of the enum. A new format is a new reader in that file, a change to the harness: a
  module adds no reader.
- `address`: only `serve` has it, and needs it. It is the http or https address of the app.

An `install` row has the command that installs what the checks need, such as the
dependencies of a package manager. It has no `tests`, `result`, `address` or placeholder.
No build plan has the kind, so the verb `commands` prints no `install` line. The
acceptance lock writes the command into the step manifest, and qory runs it in the
repository's folder before each locked check. The module `pnpm` ships one row:

```json
[{"kind": "install", "when": ["pnpm-lock.yaml"],
  "command": "pnpm install --frozen-lockfile --store-dir /tmp/pnpm-store"}]
```

A step gets no variable of a module, so the row names in its command the store folder
that `env:` of `modules/pnpm/qory-module.yaml` sets for the set-up and the session.

The lock takes one install command per repository with a locked file. For the run's
repository, `harness.extensions.software-factory.install_command` in `qory.yaml` counts
first: one line of 1 to 1000 characters, such as `npm ci`. Else the install row of a module
counts, the first of the module that applies to the files of the lock's commit. A further
repository takes only a row, for the files of its base; the setting applies to the run's
repository only. With no setting and no row, the repository has no install command. Two
modules with a row that applies stop the lock: in the run's repository with
`Set harness.extensions.software-factory.install_command in qory.yaml to the install
command.`, so that the setting joins their commands, such as
`pnpm install --frozen-lockfile && pip install -r requirements.txt`; in a further
repository with "Report to a member: two modules offer install commands for
example/shared-ui.". The install command of a repository counts at the lock's commit: when
the harness pin of a run moves and the rows change, or the setting in `qory.yaml` changes,
`lock --verify` in Verify finds a step manifest that differs from the lock, and the checks
must be locked again.

```json
[{"kind": "targeted", "when": ["pnpm-lock.yaml"],
  "command": "pnpm exec vitest run --reporter=junit --outputFile.junit=reports/junit.xml",
  "tests": ["**/*.test.ts", "**/*.test.tsx"],
  "result": {"file": "reports/junit.xml", "format": "junit"}}]
```

A module lists one row per kind and tool, such as a package manager. Of the rows of one kind
in one module, only the first row whose `when` applies counts. A repository with two test
tools, such as one for unit tests and one for browser tests, gets the `targeted` row of the
module of each tool.

`checks.cjs commands [--inputs <path> [--only-with-target]]` reads the file of each composed
module. It finds the modules with `moduleFolders` of `lib/module-folders.cjs` of
`running-a-workflow`: the folders in `modules/` of the harness home that "The harness home
of the checks" describes, and none with no home. It reads no `QORY_HARNESS_HOME`. A
runtime's plugin folder has the skills of the modules, and none of their other files. The
verb prints one line per kind that a module offers, and for `targeted` one line per module:
`<kind> | <command> | <test files> | <result file> | <format> | module: <name>`. The test
files are the globs of `tests`, each in backticks, with a comma and a space between them.
A member that the row lacks is `none`. `App address: <url>` comes after a `serve` line.
With no line, it prints `No module offers check commands.`. A file that is no regular file,
has more than 256 KB, is no valid JSON or breaks the schema exits 3, with each finding of
the schema. A first line that names the file cuts the module name, so that the line keeps at
most 100 characters. A finding of the schema with a cut name has the whole path on its
second line: `The file is modules/<name>/check-commands.json.`. Three names or more take a
serial comma, such as `ava, jest, or vitest`.

When two modules offer one kind other than `targeted`, the repository picks one in its
`qory.yaml`:

```yaml
harness:
  extensions:
    software-factory:
      check_commands: {full: vitest}
```

Without a pick, the verb exits 1. It prints the lines of the other kinds first, then this
finding for each such kind:

```
Set harness.extensions.software-factory.check_commands.<kind> in qory.yaml to <a> or <b>.
  <a> and <b> offer <kind> check commands.
```

For `targeted`, the row of each module counts while no file that `git ls-files` lists
matches the `tests` of two modules. When a file matches the `tests` of two modules or more,
the verb needs a pick, and the pick keeps one module for every `targeted` file. The finding
has the modules of the first such file, and the file:

```
Set harness.extensions.software-factory.check_commands.targeted in qory.yaml to <a> or <b>.
  <a> and <b> offer targeted commands for the same files, such as <path>.
```

A pick of `targeted` counts also when no file matches two modules: the verb then prints the
`targeted` line of that module only. When that pick is of a module that offers no
`targeted` command, the first line of the finding is
`Remove harness.extensions.software-factory.check_commands.targeted from qory.yaml.`,
because `targeted` needs no pick there.

When the names would make the first line longer than 100 characters, it ends with
`to one module.` in their place. A pick of a module that offers no command for its kind is a
finding too, with the same first line:

```
Set harness.extensions.software-factory.check_commands.<kind> in qory.yaml to <a> or <b>.
  <c> offers no <kind> check command for this checkout.
```

When that first line has no names, the second line adds them, such as
`jest and vitest offer one.`. A pick for a kind that no module offers is a finding too, with
`No module offers <kind> check commands for this checkout.` on its second line. The
verb reads the pick from the `inputs.json` of `--inputs` in a run, else from
`.qory/harness-report.json`, as the time limits are read.

`plan-the-build` runs the verb with `--inputs` in step 3, so it reads the picks of the run,
and with no `--only-with-target`, so it reads the checkout also in a run whose `inputs.json`
has no target, such as a run from a run key. It gives the lines, unchanged, to the code
explorer and the build planner, and runs `check build-plan` with `--inputs` too, so that the
check reads the same picks. An exit with 1 ends the run before any agent starts, with a
`run_again` point for each finding. `explore-a-ticket` runs the verb after the copy of the
destinations and gives its lines to the code explorer and the proposal writer, for the
`## Commands` of the fast track. It runs the verb with `--inputs` and `--only-with-target`:
in a run with no target, where a workspace may have no repository, the verb reads no
checkout and prints `No module offers check commands: the run has no target.`. With 1, the
run goes on: the agents get the lines of the other kinds, or the line
`No module offers check commands.` when there are none, and the proposal writer gets each
finding as a point that only a person can settle, with its fix. Such a point never decides
the direction, so it never stops the push, also in a run with no number. With 2 or 3, the
run ends as a failure.
`planning-builds` and `writing-proposals` let a command of the repository win for its kind
when it meets that kind's rules; else the planner copies the module's line, with
`module: <name>` as Source.

The check of `## Commands` of a build plan and of a proposal reads the same files for each
Source `module: <name>`. The Source holds when that module offers the kind with that
command, and no pick names another module for the kind. In the check of a session, only the
first row of each module whose `when` applies to its checkout counts; when its folder is in
no checkout, a row of any `when` counts. A push check runs in a folder with no checkout, so
there a row of any `when` counts too. When two modules offer the kind and nothing picks one,
the Source may name either of them: the check takes `module: <name>` of each module that
offers the command. `end --offline` checks no such Source.

### Change commands

A module may offer commands that change the files of a checkout, such as the command that
adds a package or the one that generates a migration, in `change-commands.json` at the top
of the module, beside `check-commands.json`. The developer and the debugger write code with
Write and Edit as before, and run the tools of these commands only through
`checks.cjs command`, so a new tool is a row of its module and needs no change to the
harness. `schemas/change-commands.schema.json` of
`running-a-software-workflow` defines the form: a list of rows, each with these members.

- `name`: the name that the verb takes, such as `add`: lower-case letters, digits and `-`,
  at most 40 characters, starting with a letter.
- `when`: a list of globs, as in `check-commands.json`. The row applies when each glob
  matches a tracked file, or an untracked file that git does not ignore, such as a config
  file that the step added. Of the rows of one name in one module, only the first row that
  applies counts.
- `command`: the program and its first words, one line with no `|` and no backtick. It
  starts with the program, never with a variable such as `NAME=value`.
- `spellings`: optional, a list of other words after the program that run the same
  command, such as `i` for `install`. The tool guard denies them as it denies `command`;
  the verb runs only `command`.
- `arguments`: optional, `pattern` and `max`. Each argument of a call matches `pattern`, a
  JavaScript regular expression with the flag `u`, as a whole; `max` is from 1 to 32. A row
  without it takes no argument.
- `writes`: a list of globs of the paths that the command may change.

```json
[{"name": "add", "when": ["example.lock"], "command": "example-pm add",
  "arguments": {"pattern": "[a-z][a-z0-9-]*(@[0-9][0-9.]*)?", "max": 5},
  "writes": ["manifest.json", "example.lock"]}]
```

Every composed module offers its rows. A technology module lists generic rows, such as the
add of its package manager. The module of a repository adds rows, or replaces one of a
technology module, such as an add with the filter option of a folder of a monorepo, or a
generate that runs a script of the project with other `writes`. When two modules offer one
name for a checkout, the repository picks the module whose row runs in its `qory.yaml`, as
it picks a module for a kind of check:

```yaml
harness:
  extensions:
    software-factory:
      change_commands: {add: example-repo}
```

Without a pick, the verb exits 3 with `Report to a member: <a> and <b> both offer command
<name>.`, and runs nothing. A pick of a module that offers no row of that name for the
checkout exits 3 with `Set change_commands.<name> in qory.yaml to <a> or <b>.`, or with
`Remove change_commands.<name> from qory.yaml.` when no module offers it. The schema lists
`change_commands` with any names; `lib/change-commands.cjs` checks that each name has the
form of a name of a row and each value the form of a name of a module. The tool guard reads
the same pick from `.qory/harness-report.json` of the checkout, and its deny of a row of
that name says which row the verb runs.

`checks.cjs command <name> [<argument>...] --inputs <path>` runs one row:

1. In a session outside the wall of a run, it runs nothing and exits 3 with
   `Run command <name> in a walled run: it needs the wall's proxy.`. `walled` of
   `lib/base.cjs` of `running-a-workflow` is the one check of the wall: `/qory/qory` exists,
   which qory mounts only inside the wall. A new sign of the wall changes that function
   alone.
2. It finds the row of the name that applies to the checkout. A name that no module offers
   exits 3, with the names that the modules offer for the checkout.
3. It checks the arguments: none starts with `-`, which exits 2 before any read; more than
   `max`, an argument that does not match `pattern`, or an argument for a row with no
   `arguments`, exits 2. A `pattern` that is no regular expression is a fault of the module.
4. It runs the command in the top folder of the checkout, with each argument as a plain
   argument after it, never as shell text: `sh -c '<command> "$@"' sh <argument>...`, as
   `lib/supervise.cjs` starts a check. The command has the environment of the session, so it
   reaches the network only through the proxy of the wall, and packages come from the hosts
   that the policy of the workspace allows. Its limit is `fast_checks`, as for lint.
5. It compares the paths of the checkout before and after the command. A path counts when
   `git ls-files --cached --others --exclude-standard` lists it: each tracked file, and each
   untracked file that git does not ignore. A path that git ignores counts as none, such as
   a folder of downloaded packages that `.gitignore` lists. A path changed when its content,
   the target of its link or its presence differs, so a change that the developer made
   before the call counts as none. A path under `.qory` counts as none.
6. The call is red, exits 1, when the command exits other than 0, when HEAD moved, or when a
   changed path matches no glob of `writes`. The agent undoes the change to the first such
   path: `Undo the change to <path>: command <name> may not change it.`. A generated file
   outside `writes`, such as a migration in a new folder, gets this line too. When that path
   is untracked, in a folder at the top of the checkout with no tracked file, the second
   line adds the case of a folder of downloaded files only: report to a member that git
   should ignore it, naming the folder, as a checkout whose `.gitignore` does not list its
   folder of packages needs, also when the folder was there before the call. The agent
   changes no ignore rule of the project itself. Each first line cuts a long path, name or
   command so that it keeps at most 100 characters.

The record and the output go to `.reports/runs/` of the artifact folder, as for `run`, with
`verb: "command"`. The verb never undoes a change itself.

An add command may run the install scripts of the new package, and a generate command loads
the config of the project. Both run code inside the wall, as the tests of the project
already do, so the code gains no access that the agent lacks: the wall and its proxy hold
the network, and `writes` and `scope` hold the files. The verb passes no flag that turns
such scripts off; a module that wants one writes it into its `command`.

The tool guard holds the verb as the one way to these commands, by the type of the lock, as
for the verb `changes`:

- Only an agent of the role `developer` or `debugger`, as `roles.json` binds them
  (`software-developer` and `software-debugger` when it binds none), runs
  `checks.cjs command`. The main session and every other agent get
  `Leave checks.cjs command to the developer and the debugger.`. A `roles.json` that cannot
  be read lets no agent run it. The guard reads the verb in the text of the command, as it
  reads `changes`.
- No call of any session runs the `command` of a row directly. The guard splits each command
  of a shell call into its words, as it reads them for its other rules: through `env`, a
  variable before the command, `cd ... &&` and `sh -c`. A simple command whose command word
  has the base name of the program of the row, such as `/opt/bin/<program>`, gets
  `Run checks.cjs command <name> in place of <command>.` when the other words of the row, or
  of one of its `spellings`, come in a row from one of its first words. The guard reads the
  words after the program from the left: a word that starts with `-` is an option, and the
  word after an option may be its value or the command word. The words of the row may start
  at an option, at a word right after an option, or at the first other word, where the
  guard stops. So `<program> --silent add x` and `<program> --dir web add x` are runs, and
  `<program> exec <tool> add` and `<program> test -- add` are not. The program and the words
  of a row as arguments of another program, quoted or not, such as after `echo` or
  `git commit -m`, are no run. It reads the rows of every composed module, whatever their
  `when`.
- A `change-commands.json` that cannot be read denies every shell call with the fix of that
  file, and any other failed read of the rows denies it with
  `Report to a member: the change commands of the modules cannot be read.`. A call whose
  every command runs `checks.cjs` passes, so that the session can still end. Each shell call
  of the main session loads the registry for these rules, as each shell call of an agent
  does.

This rule steers the agent to the verb; it is no boundary. The wall and its proxy are the
limit: they hold the network for every command, the verb's or not. The guard does not see a
program under another name, such as a copy or a link of it, a word that the shell builds,
such as `$p add`, a program that starts another, such as `<launcher> <program> add`, a
spelling that no row lists, a script, such as `<tool> run <script>`, that runs the command,
or a script file that runs it. A value of an option that is a word of a row, such as
`<program> --dir add list`, counts as a run, and the guard steers that call to the verb. A
session runs every other tool as before: the guard denies only the commands of the rows.

### The harness home of the checks

`checks.cjs` finds the harness home from the path that started it, and from nothing else. It
walks up one path, and has no second start:

- When the real path of the folder `skills/running-a-workflow` in the plugin folder lies in
  another plugin folder than the real path of the plugin folder, the walk starts from that
  other plugin folder. Each skill in `.agents/skills` of a checkout is a link to
  `<home>/skills`, and `.claude/skills` and `.gemini/skills` are links to a folder of the
  home, so the walk from `.agents`, `.claude` or `.gemini` is in the home. It takes the real
  path of the folder, not of `checks.cjs`: in a home with linked modules, `checks.cjs` is a
  link into the module's source, and the folder is real in the home.
- Else the walk starts from the plugin folder as it was started, such as
  `<home>/claude/plugin`, `<home>/codex`, `<home>/copilot/workspace/.github` or
  `<home>/modules/core`, where the tool guard of `<home>/hooks/` starts. A push check starts
  from `<home>/modules/software-factory`.

The walk tries the start folder and up to 6 folders above it. It skips a folder that is a
link, such as a module that qory links to its source, and reads nothing in it. A real folder
with a `.git` entry ends the walk, so it never goes up out of a checkout. The first folder
that holds `modules` as a folder, not a link, with `modules/core/qory-module.yaml` a regular
file, and that has no `qory.yaml` and no `harness.yaml`, is the home. qory reads its
configuration under either name, a harness source or a fork has one of them, and qory writes
neither in a home. The module links that qory makes in the home count, and so do the copies
of the modules that qory writes for a walled run. When the walk finds no home, there is
none.

A walled Codex run copies the skills into its Codex home, outside the harness home, so no
home lies above the copies. qory writes the file `qory-harness-home` beside `skills/` there:
one line with the absolute path of the home. qory binds the file read-only, so the session
can neither change nor replace it. When the walk starts from the plugin folder as it was
started, that folder is no link, and it has an entry `qory-harness-home`, the home is the
folder in that file:

- The entry must be a regular file, not a link, with one line that ends in one line break.
  The line must be an absolute path of a folder that is no link and that passes the test of
  the walk for a home.
- The walk does not try the plugin folder. It starts from the folder above it, and a home
  that it finds there must be the folder in the file.
- Any other entry, or another home above the plugin folder, gives no home, and each check
  that needs the home stops. The walk does not run in its place.

So a `modules/core/qory-module.yaml` that a session writes at the root of the Codex home
does not change the home. qory stops a compose with exit status 2 when a module ships
`qory-harness-home` under `files/<runtime>/`, for every runtime. The checks are a second
guard:

- For Claude Code, Gemini CLI and OpenCode, whose folder in the home has `skills/`, qory
  before commit `b49421da` composes such a module and links the file of
  `files/<runtime>/qory-harness-home` in `<home>/<runtime>`. A check that starts from
  `<home>/<runtime>` then finds no home and stops. The walk from `.claude` or `.gemini` of
  the checkout starts from the real path of the skills, reads no such file and finds the
  home, and `<home>/claude/plugin` has no such file.
- A module that ships `qory-harness-home` at the top of its folder changes nothing while
  qory links the module. In a copy of the module, the file stops the checks that start
  there, unless it has the path of the home. In a copy of core, the tool guard then finds
  no home and reads the lock from the working folder, which the session can change, in
  place of the run's lock.

`checks.cjs` reads no `QORY_HARNESS_HOME` for this. A session can still change what the walk
reads in two ways, and the walk then takes the folder that the session chose. It can replace
a skill link of the checkout with a folder or with a link into another home. It can write
`modules/core/qory-module.yaml` at the root of a plugin folder of copied skills that has no
`qory-harness-home`, such as `<home>/codex` outside a wall. The checks that a session starts
are no boundary against that session. `surfaces`, `commands`, the check of `## Commands`,
the checks that read `roles.json` and `end --offline` use this home, and so does the tool
guard.

### Surface rules

A surface is a part of the product that a change can reach, such as `browser-screens`, the
screens in a browser, or `program-interface`, the interface that other programs call. A
module can ship surface rules in `surface-rules.json` at the top of its folder in the
harness home, `<home>/modules/<module>/`:

```json
{"rules": [
  {"glob": "**/pages/api/**", "surface": "program-interface"},
  {"glob": "**/pages/**", "surface": "browser-screens"}
], "screens": ["browser-screens"]}
```

`schemas/surface-rules.schema.json` of `running-a-workflow` defines the form: at least one
row, each with a glob and a surface name of lower-case letters, digits and hyphens. A glob
matches from the top of the working folder, as for role notes, and has no braces, so a rule
for `page.tsx` and `page.ts` is two rows. In one module's file, the first row that matches a
file sets the surface of that file. A file that the rules of two modules match reaches the
surface of each. A rule says only what a file reaches. A file that no rule matches is
unknown. `checks.cjs surfaces` lists the surfaces that the files of a change reach.
`panel` reads no surface rules: it selects the members of a group by their paths alone.

The optional `screens` lists the surfaces that are screens, the parts of the product that
people see: at least one surface name, each once. A surface is a screen when the file of any
module lists it under `screens`, whichever module's row set the surface of a file. A file
with no `screens` adds no screen. No check compares the names under `screens` with the
surfaces of the rows, so a name that no row sets finds no file. `surfaces` prints the same
lines with or without `screens`. The verb `screens` of `running-a-software-workflow` reads
the list, as "The check runners" lists, and "Mark the files that are screens" in
[extend.md](extend.md) shows how a module adds it.

`surfaces` and `screens` read the rules only of the harness home that "The harness home of
the checks" describes, and none from `QORY_HARNESS_HOME`. With no home, they stop with exit
3.

A file of rules that is no regular file of at most 64 KB, is not valid JSON or breaks the
schema stops `surfaces` and `screens` with exit 3 and the fix "Fix the surface rules of a
module, then compose the harness with qory again."

### The review of a change

A change is reviewed in one of two ways, and the reviewers and their report are the same in
both:

- **A review session.** Build's workflow `review-changes` is a review session: its
  `inputs.json` has `qory.review_session`, which qory writes. It has `reports`, the report
  folder, and `suite_result`, the absolute path of the file with the result of the full
  suite, which qory runs on the pushed commit after the session before it; `commit_folder`,
  `diff`, `previous_findings` and `build_report` are absolute paths too. `commit_folder` is
  a read-only copy of the files of `commit`, beside the working folder, which is empty, and
  the reviewers read the change there. `previous_findings` is a file with the findings of
  the reviewers of the stage: the open ones and those that a run closed. `outputs`, when
  qory writes it, is no path: the outputs that passed the check of their schema, inline,
  keyed by type. The session starts each reviewer as one of its agents, and each writes one
  report, `<reports>/<agent>.json`.
  Each reviewer reads `commit`, `commit_folder`, `diff`, `previous_findings` when the stage
  has an earlier finding of a reviewer, `build_report` and `outputs` when qory writes them,
  and the two other members from `qory.review_session`, and the prompt passes only the path
  of the input file, so the session cannot point a reviewer at another commit. The one
  exception is `acceptance-reviewer`, which also gets the lines of `checks.cjs screens` on
  the screen files of the change, and its line "Check the review for screen changes: ..." on
  the files that it did not check.
- **A separate session per reviewer.** qory starts the reviewer as the main agent of a
  session, with the tools Read, Grep, Glob, Skill and Write, no shell and no network. The
  values are in the member `qory.review` of the `inputs.json` that qory writes: `commit`,
  `diff`, `suite_result`, `previous_findings`, `build_report` and `report`, the path where
  the reviewer writes its report.

The reviewers of Build in `software-factory` are the six members of the group role
`reviewers`: `code-reviewer`, `test-reviewer` and `acceptance-reviewer`, with no `paths`,
and `security-reviewer`, `data-reviewer` and `failure-reviewer`, with paths. The skill
`reviewing-changes` of `core` lists the report: one JSON file with a `reviewer`, a list
`findings` of at most 100, the blocking ones first, and a list `closes` of at most 100. Each
finding has a `severity` of `blocking` or `non-blocking`, `quote`, `problem`, `fix`,
`proof`, `point`, and `file` and `line` when they apply. A finding with an `id`, such as
`f4`, repeats an earlier finding of that reviewer, keeps the severity that the finding has
in `previous_findings`, and opens it again when a run closed it. Each close is `{id, state,
reason}`, with the state `fixed` or `dismissed` and a reason of 1 to 1,000 characters. Each
reviewer repeats or closes each earlier finding of its role in `previous_findings`, and one
that its report neither repeats nor closes stays open. The report has no result word and no
list of unverified claims. `reviewing-changes` defines `blocking` for any kind of work, and
the skill `judging-findings` of `software-factory` adds the definition for software and
lists the values of the review from both places: `core` cannot contain the words of software
work, as rule 11 of `scripts/check.sh` lists. A reviewer that cannot finish stops and writes
no file. qory reads each report against its schema. In a review session, `checks.cjs
findings round` reads the reports too, with the rules of that schema, as the section on
`findings` lists. The test of the example report in `reviewing-changes` reads
`contracts/harness/v1/review-report.schema.json` of qory at the commit
`QORY_CONTRACTS_COMMIT` of `.github/workflows/check.yml`, from the folder `QORY_SOURCE`.
`scripts/checks.test.js` reads the same file from `QORY_SOURCE`, for the example reports of
the eight reviewers, and composes the harness homes of its tests with the qory binary at
`QORY`. `scripts/check.sh` compares the three copies `primitives`,
`verification` and `acceptance-criteria` in `schemas/` of `software-factory` byte for byte
with the files of the same names in `contracts/harness/v1/` at `QORY_SOURCE`. After a review
session, qory posts the reports to the findings of the work item. While a finding of the
work item is open, qory writes `open-findings.json` for the next session of
`implement-changes`, with the open findings of every stage and the replies to each, which
`checks.cjs findings open` prints as lines to fix first, as its bullet in the section "Small
workflows" lists. The report of each fix has a reply to the finding, `fixed` or `disputed`,
and a reviewer of the next round, or a person, closes the finding. qory writes
`qory.review`, `qory.stage`, `open-findings.json` and `qory.review_session`; this harness
only reads them. The tool guard denies a write to a report path below `.git` or
`.claude` of the working folder. When the harness home is below the working folder, the deny
of a write below the harness home applies to the report path too, so the report folder must
be outside the home; when the home is outside the working folder, the report path may be in
it. A Codex reviewer writes its report with an `apply_patch` that adds that one file, as the
bullet "a write from the main session outside the artifact folder" lists.

### The reviewers of Verify

Two agents of `software-factory` review Verify's work: `tamper-reviewer` with the skill
`checking-tampering`, and `verification-reviewer` with the skill `judging-criteria`. They
are agents of the `review-verification` session, which starts them. They are no reviewer
sessions that qory starts, and they read no `qory.review`. The session is a review session
of qory, after the session of `verify-a-ticket` in the same run. qory writes
`qory.review_session` into the `inputs.json` of the session, with `commit`, the commit that
the checkout of the run is at, `commit_folder`, the path of the read-only copy of the files
of `commit`, where the agents read the change, while the working folder is empty, `diff`,
the path of the diff, `previous_findings`, the path of the file with the earlier findings of
the reviewers of the stage, which qory leaves out when the stage has none, `reports`, the
report folder, and `verification`, the path of a read-only copy of the newest verification
that the stage pushed, which qory leaves out when the stage pushed none. It writes no
`suite_result` and no `build_report`, because Verify runs no full suite and has no report of
a build. The session also has `qory.step_results`, the results of the locked checks that
qory ran before the first session of the run. The prompt of each agent has only the path of
the input file, so the prompt has no commit, diff or findings; the path of `inputs.json`
itself comes from the prompt. Where a skill lists a value of `qory.review`, the agent reads
the member of the same name in `qory.review_session`. Each agent writes one report to
`<reports>/<agent>.json` in the review-report format, such as
`<reports>/verification-reviewer.json`, and stops with no report when `commit`, `diff` or
`reports` is missing from `qory.review_session`, or when `previous_findings` is set and its
file cannot be read. With no `previous_findings`, the stage has no earlier finding of a
reviewer, and it goes on. Each loads `reviewing-changes`, `judging-findings`, the skill of
the agent, `reviewing-drafts` and `simple-communication`, lists the tools Read, Grep, Glob,
Skill and Write, and runs on the tier `thinking`, which the pattern `*-reviewer` of the tier
table gives it. Each reads the newest versions of the types that it needs from the folder of
`qory.start_artifacts`, as `checking-acceptance` does, and stops with no report when one
cannot be read. `verification-reviewer` reads the verification at
`qory.review_session.verification`, the bytes that qory reads for the findings of the
round, and not a file of the artifact folder. With no such member, it stops with no report.
`software-factory` declares them as the group role `verify-reviewers`, with the members
`tamper-reviewer` and `verification-reviewer`, in `roles.agents` and `provides.agents`, as
it declares `reviewers`. The members set no `paths`.

- `tamper-reviewer` reads the diff against the acceptance lock that qory ran, the version
  that `source.json` of the step results names. It reports a changed file that a locked
  check runs or imports and that the lock does not list, and each test that the change
  newly skips or newly marks with skip or xfail, or the runtime's
  equivalent, because a skipped test does not fail a suite. Each such mark on a test that
  exists before the change is a `blocking` finding. It also reads each changed file of
  `second/put-back.json` of the step results, whether an import links it or not: the files
  in the check folders and directly in the folders above, which qory lists for every
  repository of `put_back.base` of the step manifest, from the commits alone. Each entry of
  `repositories` has `repository` (left out for the run's repository), `base`, `commit`,
  `check_folders`, `folders_above`, `review_copy` (for a further repository) and `files`,
  each with `path`, `status`, `where`, `binary` and `put_back`, and with `unread` or
  `tree_config` when true. It reads a file of the run's repository in the copy, and a file
  of a further repository in the read-only copy at the `review_copy` of that repository. A
  binary file in a check folder, and a file with `unread: true`, which the copy lacks, are
  `blocking` findings, because no review can read them. A `put-back.json` that is missing
  or cannot be read, or that has no entry for a repository of `put_back.base`, stops the
  review with no report, which the round counts as one `blocking` finding. Only a lock
  whose step manifest has no `put_back` has no such file by design, and the review then
  goes on without the list. qory writes the file just before the review session starts,
  so the session of `verify-a-ticket` does not have it. It also reads the
  log of each locked check in the step results. It reads only the diff, the copies, that
  list and the logs, so a file that a check changes and restores during its run stays
  unseen: qory hashes the locked files only before and after each step, as the section "The
  check runners" states.
- `verification-reviewer` reads the pushed verification matrix, the criteria, the lock and
  the copy. It lowers a state and never raises one. A lowered state is one `blocking`
  finding with a `failing input` proof, and the matrix is not edited. No other part of the
  report records the lowering. A criterion in a finding has the form
  `AC-3, "<first sentence>"`.

qory builds what these parts read. Before Verify's steps, it fetches, in the run's
repository, the history from the lock's `commit` to the head, and in each repository of
`put_back.base` the history from its base commit, at most 2000 commits deep; a commit
deeper than that stops the run before the session. So `lock --verify` and `run locked
--second-run` find those commits in the checkout. In a checkout that lacks one, the second
run ends with no check run a second time, such as "The checkout has no commit 9f3a01c2b7de
of the lock, so no check ran a second time.". Before the review session, qory writes
`second/put-back.json` into the step results, which `tamper-reviewer` reads.

The parts of Verify are the skills `checking-tampering` and `judging-criteria`, the two
agents, the verb `matrix` of the check runners, the skills `workflow-verify-a-ticket` and
`workflow-review-verification`, and two stack entries. The first is `verify-a-ticket: {tier:
thinking, access: write-no-push, judges: false, before_session: {artifact: acceptance-lock,
member: step_manifest, pinned_by: {artifact: acceptance-criteria, member:
criteria.version}, pushed_by: write-acceptance-checks}}`. With `before_session`, qory runs
the steps of the member `step_manifest` of the acceptance lock in step containers before the
session: the lock whose `criteria.version` is the approved version of the acceptance
criteria, the earliest such version, pushed by a run of `write-acceptance-checks`. The entry
`capture-demos` declares the same `before_session`, the same four keys with the same values.
The second is `review-verification: {tier: thinking, access: read, review_group:
verify-reviewers}`. It declares no `before_session`: qory gives a review session after a
session at `write-no-push` the step results of the run, and stops the run before the review
when the first session ran no steps. qory stops a run whose workflow at `write-no-push` has
a `review_group`, so the reviewers start only from the entry at `read`. Verify is one run:
when the work item has demo scenarios, `capture-demos` is its first session,
`verify-a-ticket` its second and `review-verification` its third. qory runs the steps once,
before the first session of the run, and lets a later session whose workflow declares
`before_session` start only when it declares the same one and the run has the step results.
The shape of `qory.review_session` is not in a contract of qory. The agents read it as
described here. Verify's stage in `process.yaml` runs the workflows, as the section "The
process template, process.yaml" lists.

### The workflow of Verify

`workflow-verify-a-ticket` runs in a session with the access `write-no-push`: it pushes the
matrix and the walkthrough, and no code. It starts no reviewer of the verification and
records no verdict. Its steps, in order:

1. It pulls, runs `work-item show` and `resume`, and ends with "Failures" when the run has
   no `run.id` or the input file has no `qory.step_results`: "The change was not verified,
   because the run has no id or the input file has no step results."
2. It reads `approved_version` of the `acceptance-lock` entry of `<start>/index.json`, the
   version that a member approved, as `<N>`. With no `acceptance-lock` entry it ends with
   one `run_again` point, "The work item has no acceptance lock, so the change was not
   verified." with the fix "Lock the acceptance checks in Build and approve the lock, then
   run Verify again." With the entry and no approved version, the point is "No member
   approved an acceptance lock, so the change was not verified." with the fix "Approve the
   acceptance lock, then run Verify again."
3. It runs `lock --verify --version <V>`, where `<V>` is the `version` of `source.json` of
   the step results: the lock version that qory ran, which `lock --verify` also reads in
   Verify. A `source.json` that cannot be read or has no `version` from 1 ends with
   "Failures": "The change was not verified, because the step results name no lock
   version.". With exit 1 it starts no agent, pushes nothing and records no verdict: qory
   then finds no verification of the commit after the review, and sends
   `changes-requested`. With exit 3 and the first line "Ask a member
   to approve acceptance-lock version <M>.", where `<M>` is not `<N>`, or the lines "Pass
   --version the acceptance-lock version that a member approved." and "Version <N> is the
   approved one, not <M>.", a newer lock version has no approval, and it ends with one
   `run_again` point, "A member approved acceptance lock version <N>, but version <M> is
   newer, so the change was not verified." with the fix "Approve acceptance lock version
   <M>, then run Verify again." A version that qory ran and that is older than the
   approved one ends with "Failures".
4. It runs `run locked`, then `run locked --second-run` in a separate call, which judge
   the results of the locked checks that qory ran before the session and run no check,
   then `matrix --version <N>`, and runs `check verification` on the draft. `matrix` writes
   `failed_scenarios`: each scenario whose newest `demo-evidence` on the commit has a
   `verdict` other than `passed`, with the cause, also one that no criterion rests on.
5. It pushes `verification`, whatever its states, in every round and with no `compare`,
   also when the draft is the same as the newest version, because after a return Build gets
   only the versions made in the run of that round; this is the one exception to "Push
   only what changed" of `running-a-workflow`. A run that ends before this step pushes
   nothing: each `run_again` end, the end of step 3 for a lock that differs and each end as
   "Failures" lists.
6. It makes the walkthrough, as the section "The walkthrough of Verify" lists, and pushes
   `walkthrough` when the check script passes. A walkthrough that fails blocks nothing.
7. It ends with the line of `matrix` and "The review of the verification runs next." The
   stack entry sets `judges: false`, so the session records no verdict.

`workflow-review-verification` runs next, in a review session on a read-only copy of the
commit, with an empty working folder:

1. It pulls, runs `work-item show` and `resume`, and ends with "Failures" when the input
   file has no `qory.review_session` or no `qory.step_results`: "The verification was not
   reviewed, because the input file has no review session or no step results."
2. It starts `tamper-reviewer` and `verification-reviewer`, in turn, each with the path of
   the input file only, and runs `findings round <reports> --reviewers
   tamper-reviewer,verification-reviewer`, with `--previous` only when
   `qory.review_session.previous_findings` exists, and with no `--suite`.
3. With no blocking finding it ends with "The review of the verification found no
   blocking finding.", else with the last line of `findings round`. It records no verdict.

The session runs no `lock --verify`: the verb reads the checkout of the work with git, and
the copy has no git folder. After the session, qory posts the reports to the findings of
the work item and raises one blocking finding for each cause in Verify's result: a stage
with no verification of the commit, a criterion that is not met or not verified, a failed
scenario of `failed_scenarios`, and a locked check that did not succeed. qory then sends
the verdict: `passed` when no blocking finding of the stage is open, else
`changes-requested`. The next session of `implement-changes` gets each open finding. Verify
asks no question: Build fixes a criterion that is not met, or asks about it as "A blocked
criterion" of `running-a-software-workflow` lists.

A criterion that a person withdrew has no row. The group check of `scripts/check.sh` and
rule 13 read `review_group` of the stack entry.

### The walkthrough of Verify

The walkthrough guides a member through the change before the member approves it. It is made
on the verified commit, with the risk on merge, and a walkthrough that fails blocks nothing:
it changes no verdict and no stage. No stage requires it.

| Part | Name | Tier or role |
|---|---|---|
| Agent | `walkthrough-writer` | `balanced`; tools Read, Grep, Glob, Skill and Write |
| Agent | `walkthrough-reviewer` | `thinking`; read-only; group `walkthrough-reviewers` |
| Skill | `writing-walkthroughs` | the layout, its limits and the steps |
| Skill | `checking-walkthroughs` | what the check script enforces, and the review steps |
| Verb | `files` | writes `.reports/changed-files.json` |

`software-factory` declares the group role `walkthrough-reviewers`, with the member
`walkthrough-reviewer`, in `roles.agents` and `provides.agents`. No stack entry names it as a
`review_group`, so qory expects no report from it, and its findings go back to the writer:
they are no finding of the review round, the end check or the findings ledger. Rule 13 of
`scripts/check.sh` accepts a `-reviewer` that a workflow starts when it is in the workflow's
`review_group`, or when every group that it is in is one that no stack entry names as a
`review_group`.
`shortcut:` a reviewer moved by mistake to a group that no stack entry names passes; replace
it when a group needs an owner.

The skill `workflow-verify-a-ticket` runs it after the push of `verification`, in round 1
with the writer, the check script and the reviewer, in round 2 with the findings, and once
more for the removal of false words. The session has no `qory.review_session`, so it
writes the diff with `checks.cjs diff --from <base>`, from `base` of
`.reports/changed-files.json`, and passes the path to both agents. They take the verified
commit from `target_version` of the draft `verification.json`, and read the files in the
checkout. Round 1 is the first write of `walkthrough.md`, round 2
the write after the findings of round 1, and the removal is the write after the findings of
round 2. A claim that the reviewer disproved loses its false
words, the line and group of each changed file stay, and what could not be checked goes under
`## Not checked`. When the check script is still red after the removal, the session pushes no
walkthrough, and the run ends as it would have ended without the walkthrough. A refused push
ends nothing: the end line gets one more line, "The walkthrough was not stored: <reason>.",
and the verdict stays as it is.

### The workflow capture-demos

`workflow-capture-demos` films the demo scripts of the version of the demo scenarios that a
person accepted, as "Small workflows" lists for `film todo`, on the
checkout of the work, with the access `write-no-push` and no `plan`: the stack entry is
`capture-demos: {tier: light, access: write-no-push}`. qory rejects a stack entry with a
`plan` and an access other than `write`, so `film`, `preflight` and `demo run` read the build
plan from the folder of `qory.start_artifacts` of the input file, whose `build-plan` is the
approved version; with no `build-plan` there, `preflight` exits 3 with the cause "the build
plan is missing". In a run, with `qory.run_id` in `inputs.json` of the harness home, these
verbs exit 3 without `--inputs`, and when `--artifacts` is another folder than
`qory.start_artifacts`. When `qory.start_artifacts` is the empty string, a run with no
store, they read the build plan from the artifact folder of the session. The demo scripts
come from the artifact folder of the session, as before. The session pushes `demo-video`,
`screenshot` and
`demo-evidence`, and writes no outbox file and no commit. It starts only `demo-reviewer`,
never the role `demo-author`, and loads no `scripting-demos`, so a stack without
`browser-screens` composes it. Its steps, in order:

1. It pulls, runs `work-item show`, and runs `film todo`, which prints the scenarios to film
   and the artifacts to withdraw. A scenario is to film when the accepted demo scenarios
   have it, it has a demo script that counts, and it has no `demo-evidence` for the commit
   of the checkout and that version of the script, or its `demo-evidence` for this commit
   has the class `setup`, so a rerun films only the scenarios that lack a verdict and those
   that a setup fault stopped. For each artifact of a removed scenario, it runs
   `qory artifact push <type> --name <id> --withdraw` for `demo-evidence`, `demo-video` and
   `screenshot`. When `film todo` exits 3 with the first line "End the run, and film
   nothing: no version of the demo scenarios is accepted yet.", the session films and
   withdraws nothing and ends with the verdict `passed`, as with nothing to film. Any other
   exit 3 of `film todo` ends the run as a failure.
2. It runs `preflight`, then, for each scenario: `film <id>`, `film recode <id>` when the
   first call exits 4, `film frames <id>` for a film, and starts `demo-reviewer` on the
   frames. A run that fails in a step after it recorded something exits 5 and keeps the film
   up to that step, or the pictures before it, so `demo-reviewer` sorts the failure; only a
   run with nothing recorded, or a title with `-->`, is recorded with the class `script` and
   no reviewer. The report has one line `Step <N>:` for each step and, for a failed step, a
   class: `product` (the app shows other than the expected result), `script` (an action of
   the script went wrong) or `setup` (the app was not in the state that the scenario starts
   from).
3. When the evidence is `pictures` and the report has the line `Needs film:`, it runs `film
   <id> --film` and reviews the film. The evidence `demo-evidence` then has `planned:
   pictures` and `evidence: film`.
4. It pushes `demo-video` or `screenshot`, takes the version that the push printed, runs
   `film record <id> --review <report> --media <version>`, checks the file and pushes
   `demo-evidence`; a run that failed in a step has no `--media`, because the session pushes
   no film of it. A scenario that has no film, because the call failed before it recorded
   anything or the film is over the size limit after both encodes, is recorded with `film
   record <id> --class <class> --cause <text>`: the evidence is `none`, the verdict is
   `failed`, the class is `script`, and the cause is the `finding` of the failed step.
5. The script marks the kind of each cause that it prints with a last line "Kind: outside"
   or "Kind: setup". A setup fault, from `preflight`, a call of `film` or a report with the
   class `setup`, is retried once in the run; a `preflight` that passes on the retry removes
   the points that the failed one wrote to `points.json`. When it fails again, the session
   records failed `demo-evidence` with the class `setup` for each scenario of "To film"
   that has none for this commit, also when `preflight` failed, runs `run verdict
   changes-requested --points <folder>/points.json` and ends with a line that lists the
   scenarios with no film, the failed step and the repair. The points are those that a
   failed `preflight` wrote, or one `run_again` point whose `fix` is what Build changes. Its
   `text` is "The run could not film <id>, "<title>", because <cause>." for a call of
   `film`, and "The demo of <id>, "<title>", failed in step <k> in the setup: <finding>."
   for a report, with the title of the newest demo script of the scenario. Verify's entry
   `capture-demos` has a return key to Build, so Qory Apiary returns the work item to Build
   after this `changes-requested` and starts no `verify-a-ticket` on the commit. `implement-changes` reads each point of the verdict in
   its next round, and a new run films the scenarios of the class `setup` again. A cause
   that no change to the repository repairs ends with `run verdict escalate` and one
   `run_again` point. For a call of `film`, the `text` of that point has the same form, and
   its `fix` is the person's action: no browser or no ffmpeg in the dev container, ffmpeg
   that runs out of time, a full disk, and a variable that the workspace lacks, which the
   script finds when a `type` action has a `variable` with no value. A full disk or an
   ffmpeg timeout gets one retry first, then the session escalates. A `preflight` that exits
   1 has written its points to `points.json`, and the session uses them.
6. Otherwise it records `passed`, also when a scenario failed with the class `product` or
   `script`: that failure is a fact of the `demo-evidence` that Verify reads.

`demo-reviewer` has the tools Read, Grep, Glob and Skill, so it writes nothing: the session
saves its text as `.reports/demo-reviewer-<n>.md`, and `film record` reads the step lines
of that file. It runs on the tier `balanced`. The module does not list it under
`provides.agents`, because the compose fails when a role name equals the name of an entry
of the module.

The size of a film. qory rejects a version when the files, each as base64, and a 16 KiB
envelope are over 32 MiB, about 24 MiB of files. The first encode (pass 1) uses
`-crf 28 -maxrate R -bufsize 2R`, where `R` is `min(1500, floor(0.8 x 25,153,536 x 8 /
1000 / seconds))` kbit/s of the film: 300 for a film of 535 s, the longest that one call
records, and 1,500 for a film under about 107 s. With a film that is still over the
limit, `film` exits 4, keeps the frames and prints "Run film recode <id>."; pass 2 uses
`-crf 32`, half of `R` and 960 x 540 px. A film that is over the limit after pass 2 exits 1
and keeps nothing. The measured sizes of the largest scenario a script allows, 8 steps and
waits that fill the film to 586 s, are at most 25.8 MiB encoded after pass 1 and 13.0 MiB after
pass 2, of 32 MiB. The cap lowers the quality for a long, busy film: text stays readable in
a film of a still page, a ticker and a scroll, and can be unreadable in a film in which
the whole frame changes at every frame, such as random full-frame motion. `shortcut:` the
first encode runs under a budget of 35 s. With ffmpeg 7.1.5 in a `debian:trixie-slim`
container on an unloaded machine, pass 1 took 29 s for 28,000 frames with 18 CPUs and 61 s
with 2 CPUs, and pass 2 took 25 s and 46 s. A pass 1 that does not finish in its time keeps
the frames and exits 4, and `film recode` has the whole call. No measurement of the run image
exists, so replace the budget when the run image measures slower.

## Agents

This harness needs a runtime with agents. A runtime without them needs another harness.
In a run on a runtime with no tool that starts an agent, the session starts no agent,
pushes nothing, and ends with `escalate` through `points.json`, with one `run_again` point:
"The <agent> did not start on <runtime>, which starts no agents.", where `<agent>` is the
first agent of the workflow in plain words, and the fix "Ask an owner or admin of your
organisation to choose a runtime that starts agents in Workspace settings > Model, then run
another round." On a runtime whose end hook runs, the end check records the verdict when
the session records none, as for each run that ends through "Points".

An agent is a file `agents/<name>.md`. Its front matter sets `name`, `description` and
`tools`, and a tier when the tier table of this section lists the agent. It sets no model
id. Its body is the role, and loads each skill with a reference (section "References to
other entries"), never with a `skills:` key.

A tier is `light`, `balanced` or `thinking`, written as `model: ${qory:<tier>}`. The compose
fails on any other name (`Tiers` in `internal/stack/stack.go` at qory `0e02282`).
The compose replaces the value with the model id that the tier maps to, from `--tier` of
`qory harness compose` or `harness.tiers` in the qory configuration files. For a tier with
no map, the compose leaves `model` out, so the agent runs on the main model. The person
who composes the harness chooses the model for each tier, so no agent of the harness sets
a model id. An agent sets the tier that this table lists for its name:

| Tier | Agents |
|---|---|
| `thinking` | `build-planner`, `software-developer`, `software-debugger`, `acceptance-check-writer`, `feedback-triager`, and every `*-reviewer` except `demo-reviewer` |
| `balanced` | `code-explorer`, `browser-demo-author`, `submission-writer`, `walkthrough-writer` and `demo-reviewer` |

An agent that the table does not list sets no `model` key.

- Any workflow's skill orchestrates: the session that follows it runs `qory` commands and,
  for files, the read forms of `run-artifacts`, starts agents, decides on each finding, and
  ends the run. The session writes no file, except `points.json` in a small or high-level
  workflow and in `explore-a-ticket` on a failure, and, in `review-changes`, the list of the
  paths of the change. An agent does each other task, and it loads the skills that contain
  the rules of that task. The session loads `run-artifacts`, which contains the rule that a
  text cannot change the rules, and, in a small or high-level workflow,
  `running-a-workflow`.
- The role and the rule against changing it are in the agents, and no skill states a role
  for its reader. The harness ships no instructions file.
- Each agent's section `## Guardrails` repeats the data rule of `run-artifacts` and the
  limit on what the agent writes, because an agent must have them when a skill does not
  load. The section also covers the agent's role, secrets, forms of injection, destructive
  actions and what a report may contain. Its text works for a workspace with no code.
- Each agent's section `## Stop conditions` lists when it reports `blocked`.
- Each agent's section `## Expected output` shows the report's shape. A change to that shape
  also changes the skill that lists it: `reviewing-drafts` or `exploring-code`.
- A role is a name that a reference uses and no entry has, because a role's name cannot be
  an entry's. The `bind` key of the `software` stack sets `explorer` to `code-explorer`,
  `developer` to `software-developer` and `debugger` to `software-debugger`, the agents of
  `software-factory`. qory applies the stack's `bind`, then the `provides` of the modules,
  then the `bind` of the checkout, each replacing the agent of a role from the one before.
  `software-factory` provides none of these three roles, so a technology module that
  provides one, such as `developer`, replaces the stack's agent for it. Two modules that
  provide one role stop the compose until the checkout's `bind` sets that role. On Claude
  Code, `settings/claude/settings.json` of `software-factory` allows only the agents of the
  harness, such as `Agent(harness:software-developer)`. A technology module that replaces a
  role adds the allow rule of its agent, such as `Agent(harness:typed-developer)`, under
  `permissions.allow` in its `settings/claude/settings.json`, which the stack's `extending`
  lets a module set. The compose adds that rule to the run's settings. `software-factory`
  provides `spec-review` as `spec-reviewer`, `planner` as `build-planner` and `check-writer`
  as `acceptance-check-writer`; it keeps `spec-review` because the report check at a run's
  end expects a report of `spec-reviewer` for a spec. Workflows' skills start these six
  agents by the role, and a role note whose `notes_for` lists one of these roles reaches its
  agent through the row of the role in `roles.json`. The checks of
  `running-a-software-workflow` read the agent of `planner`, `check-writer` and
  `spec-review` from `roles.json` of the harness home, so they follow a rebind: the
  `Blocked:` line of a criterion, the lift of a changed check, and the report of the
  reviewer that `end --offline` looks for. In a session, in the tool guard and in `end
  --offline` alike, the home is the one that "The harness home of the checks" describes, and
  `QORY_HARNESS_HOME` changes nothing. With no `roles.json` or no row of the role, the
  checks take the agent of `software-factory`. With no home they do too, except that a
  `Blocked:` line of any agent counts. A `roles.json` that cannot be read, is not valid JSON
  or is in another form, such as a row of a role with no agent name, stops the check with
  the fix to compose again. A row of `planner`, `check-writer` or `spec-review` stops it
  with the fix to set another agent when the agent's name has a character other than a-z,
  0-9 and -, starts with `-`, or has more than 64 characters, because the name of the
  agent's report must have that form. `end --offline` then exits 3, whichever drafts
  changed, unless the run recorded escalate.
- The `tools` key, `tools: Read, Grep, Glob, Skill`, removes Bash and the write tools on
  Claude Code, so an agent there runs no command and pushes nothing. `reply-writer`'s key
  adds Write, `questions-writer`'s, `spec-writer`'s, `decision-writer`'s and
  `scenario-writer`'s add Write and Edit, `submission-writer`'s adds Write alone, and
  `proposal-writer`'s adds Write, Edit, WebFetch and WebSearch. A reviewer of a change,
  such as `code-reviewer`, which qory starts as the main agent of a separate session, lists
  Write beside the four read tools and writes at one path, its report: the body has the
  line `Tool exception: Write, because it writes the one report file of a review round.`
  The tool guard denies each other write of that session, and each write of an agent of
  that session. `check-reviewer` and `plan-reviewer`, agents of a session of Build, list
  Write with the same line, for the report file that `step end` needs. For any other agent
  whose type ends in `-reviewer` it denies the write tools
  (`Write`, `Edit`, `MultiEdit`, `NotebookEdit` and `apply_patch`) in any session. Outside
  a reviewer session the guard does not apply the read-only shell rule of a reviewer
  session to that agent; its shell is limited only by the other rules of the guard. The
  name in the front matter of an agent that lists Write equals its file name without `.md`,
  because the guard reads that name. A subagent keeps the session's `dontAsk` mode and
  allow rules: `Edit(//tmp/qory-artifacts/**)` allows Write and Edit in that folder, and
  `dontAsk` denies them elsewhere. Built-in read-only commands such as `ls` and `grep`
  still run in the main session, so "only `qory` commands and the read forms" is a rule in
  the skill's text, not an enforced limit. On Claude Code's native build, a `tools` key
  that lists Bash removes Grep and Glob, so an exception for Bash also drops those two
  tools or states how the agent searches. Copilot keeps the key, untested.
- On Codex, the `tools` key only turns the shell off: at qory `0e02282`, the compose writes
  `name`, `description` and `developer_instructions` into an agent's file, and
  `shell_tool = false` under `[features]` when the key lists neither `Bash` nor `PowerShell`
  (`keepsShell` in `internal/render/codex/codex.go`). Whether Codex then runs no command for
  that agent is untested. Codex has no setting for any other tool of an agent. The
  documentation of Codex 0.162.1 states that subagents inherit the parent turn's sandbox and
  approval settings, so no sandbox per agent exists. A reviewer's read-only rule, a writer's
  limit to the artifact folder and the rule on web tools are only in the agent's text. On
  Codex, at qory `a5ad28c`, the compose writes `web_search = "disabled"` into the
  `config.toml` of the Codex home. The key is reserved: qory stops on a module that sets
  `web_search`, and no module here does.
  The sandbox limits the effects of commands and file changes for
  every agent alike, and the read-only mount protects the checkout. An Explore run on Codex
  is untested end to end. With no `sandbox_mode`, the default of Codex is read-only, so from
  the source, a writer could not write in the artifact folder, and `qory artifact push`
  could not write `/tmp/qory-artifacts` or reach the network.
- `modules/software-factory/settings/claude/settings.json` denies Read of `.env` and
  `.env.*` on Claude Code, which also keeps those files out of Grep and Glob, for the run
  and its agents. A rule on Read does not cover a shell `grep`, so the skills' search forms
  keep their exclusion.
- `modules/core/settings/claude/settings.json` denies Edit of `.reports/**/*.json` under
  `/tmp/qory-artifacts` and `./.qory/artifacts`, and Edit of `.reports/*.json.lock*` there,
  the locks of `checks.cjs starts` and `checks.cjs report` and their `.break` files, so
  that no agent makes a lock that makes `starts` or `report` wait and exit 3. An Edit rule
  covers the Write tool and shell redirects too, so an agent cannot change the counts of
  `starts`, the results of `report` or the count of `end`. `checks.cjs` writes them itself,
  which no Edit rule covers. The reports,
  `.md`, and `points.json` stay writable.
- The same file of `core` sets `disableAllHooks` to `false`, so that a user's settings file
  cannot switch off the hooks, the `Stop` hook of the end check among them.
- The same file allows each skill and agent of `core`, and the Bash rules of the versions
  and checks scripts of `running-a-workflow`, so that a stack with `core` alone can run a
  workflow on Claude Code. The settings of `software-factory` allow the skills and agents of
  that module alone.
- `scripts/check.sh` checks that the settings composed on `claude` for the `core` and
  `software` stacks keep `disableAllHooks`, the `Stop` hook, the `PreToolUse` and
  `PostToolBatch` hooks of the tool guard, the six deny rules of `.reports/` and the
  allow rules of `running-a-workflow`. It checks that the `core` stack's
  settings allow each skill and agent of `core`, and that the `software` stack's have each
  allow rule of both settings files and no other. For the `core` stack, it also checks that
  the hook files composed on Gemini CLI, Cursor and Copilot CLI run the end check.

`workflow-explore-a-ticket` starts `code-explorer` first, from the main session, and passes
its facts to `proposal-writer`, because a subagent may be unable to start another. From the
documentation, untested: a subagent cannot start another by default on Codex
(`agents.max_depth` is 1), Gemini CLI or Goose, and on OpenCode only with a `task`
permission. Claude Code allows it only when `tools` lists `Agent`, and no agent here does.

qory copies no destination before an Explore session: the `destinations` of the input file
list the places of the workspace, each with an id such as `tg_8k2m4n6p8q0r2s4t`. The first
start of `code-explorer` reads only the input file and lists the ids that the ticket
concerns under "Destinations:". The session checks them with `checks.cjs destinations
--inputs <input file> <id>...`, runs one `qory destination clone <id>...` with the ids that
it printed, and gives the printed lines `<id> <folder>` under "Destinations:" to
`code-explorer`, `proposal-writer`, `proposal-reviewer`, `questions-writer` and
`questions-reviewer`, and the last two one line "Also search: <folder>" per folder. It
copies once more at most, when a later report of `code-explorer` lists an id that the
session did not copy, with every id so far and the new ones, within the 100 of the script.
When the script refuses the ids, `code-explorer` starts once more, and a second refusal ends
the run with `escalate` and the first line of the refusal as the text of the first point. A
copy that fails runs once more. A second failure ends the run with `escalate` and the error
line of the copy as the text of the first point, or, when `check points` refuses that line,
the line "Report this run to the instance admin of Qory Apiary: copying the destinations
failed twice." With no "Destinations:" list, or no input file, the session copies nothing.

Shape and plan-the-build keep `.qory/repositories`, which qory creates only when the run has
further repositories. An agent with only Read, Grep and Glob cannot check for a folder: a
Glob or Grep on a missing path fails, and one with no path leaves that folder out. An agent
that follows `exploring-code` searches `.qory/repositories` only with the line
"Further repositories: yes". It reads the working folder with the line
"Working folder: read", because the checkout is the target also of a run whose input file
has no `target`. The table lists the skills that give the line, and the agents that get it
at each start, whatever the reason for the start, also a start that a section of
`running-a-workflow` asks for. In the third column, "all three" stands for
`questions-writer`, `questions-reviewer` and `reply-writer`, which "Questions and replies"
of `running-a-workflow` starts. A workflow that can end with an `answer` point starts
`questions-writer` through "Points".

| Workflow or skill | Agents | Agents of questions |
|---|---|---|
| plan-the-build | `code-explorer`, `build-planner`, `plan-reviewer` | `questions-writer` |
| make-mockups | `code-explorer`, `designer` | all three |
| write-technical-decisions | `code-explorer`, `decision-writer`, `decision-reviewer` | all three |
| write-specs | `spec-writer` | all three |
| write-demo-scenarios | `scenario-writer` | all three |
| shape-a-ticket | `shape-planner` | `questions-writer` |
| triage-review | `feedback-triager`, `spec-writer`, `scenario-writer` | `questions-writer`, `reply-writer` |
| write-acceptance-checks | `acceptance-check-writer`, `check-reviewer` | `questions-writer` |
| implement-changes | `software-developer`, `software-debugger` | `questions-writer` |
| `running-a-software-workflow` | none | `questions-writer` |
| `scripting-demos` | `check-reviewer` | none |

A test in `scripts/checks.test.js` reads the skills and agents under `modules/` and fails
when a skill that starts agents gives the line to fewer agents than these rules require. An
agent needs the line when its file contains it, or loads a skill that contains it and gives
it to no agent. The skill needs one sentence that names each such agent, and the line at
each start of it. A short name, such as "the planner" for `shape-planner`, counts only when
it fits one such agent of the skill. A workflow that does a section of `running-a-workflow`
covers the agents of that section, and gives the line in each item of "Questions and
replies" that it does and that starts such an agent. The skills of `core` are left out, and
so is a skill that gives "Working folder: only with a target", as Explore does; such a skill
must give the line "Destinations:".

Core's `reading-the-work` and `checking-questions` make the same exception, and so do
`writing-decisions` and `checking-decisions` for "Today:", and `spec-writer` for when it
loads `exploring-code`.
With the line "Working folder: only with a target", which Explore gives, with any other
value or with no such line, an agent that follows `exploring-code` reads the working folder
only when the input file has `target`. An agent
that follows `checking-questions` searches a folder under `.qory`, other than the artifact
folder, only when a line "Also search:" contains it. It searches the working folder when the
input file has `target` or it got the line "Working folder: read", and the folder of each
line "Also search:" also when the input file has no `target`, as with the destinations of
Explore.

Every proposal is reviewed before the run pushes it. `proposal-writer` drafts it, and
`proposal-reviewer` reviews the draft, by the skills `reviewing-drafts` and
`checking-proposals`. `questions-writer`, `questions-reviewer` and `checking-questions` do
the same for the questions whenever they change. The session decides on each finding and
pushes after the review. `reply-writer` drafts the replies, and the session pushes them
last.

The proposal has five sections, and six on the fast track: `## Summary`, the outcome in 1 or
2 sentences of at most 40 words; `## Background`, whose first paragraph of at most 40 words
states why the work exists, while Qory Apiary folds the rest, today's facts in at most 100
words, behind "Read more"; `## Proposed solution`, which opens with the recommendation in 1
sentence of at most 30 words and a table of 0 to 3 alternatives with the columns
"Alternative" and "Why not", then has a `###` heading for each part of the work; `## Track`,
Standard or Fast track, as the section "The track" of `writing-proposals` lists; on the fast
track, `## Commands`, a table of the commands of `lint`, `build` and `full`, and of `serve`
when a command starts the app, with the line `App address: <url>` under the table for a
`serve` command, as the section "The commands" of `writing-proposals` lists, which
`checks.cjs run` and `film pages` read from the approved proposal because the fast track has
no build plan; and `## Sources`. Each part starts with
one picture: a Mermaid diagram for a flow or a sequence of steps, an SVG wireframe for a
screen, an email or a form, with today and after side by side, or a table with the columns
"Today" and "After" for a change of values or rules. A Today/After table has 2 to 6 rows,
each of which changes something, and a single change is one sentence instead. A part has at
most 120 words and at most three short points after its picture. Each table cell has at most
12 words, and a "Why not" cell at most 15. The proposal has at most 450 words: every word
but those of Mermaid blocks, wireframe links, `## Commands` and `## Sources`, so tables, the
whole background, code blocks and headings count, and so does the reason of each decided
question, because members read those reasons right under the proposal. The section "Limits"
of `writing-proposals` lists these limits. As every artifact, the proposal contains no
phrase of a reply to the reviewer, such as "you are correct", by rule 21 of
`simple-communication`. `checks.cjs` checks the counts and tables of these limits; the
writer and the reviewer judge the rest, such as one outcome per point. The proposal states
the outcome and the decisions that a person approves, in short plain points.
Each screen state, each field and each edge case belongs in the spec that Shape writes, and
`proposal-reviewer` flags such detail in a proposal as a finding marked `writer`,
`no direction` and `no break`. An edge case or a field that the ticket or an answer settles,
or that a decision rests on, stays in the proposal.

The pictures and the parts are the shape of a Markdown document whose skill follows the
section "Markdown documents" of `artifact-text`. That section contains them, and the
section "A Markdown document" of `reviewing-drafts` checks them. A skill can replace a rule
of that section for its document, and lists each rule that it replaces. For a proposal,
`writing-proposals` replaces the rules on the summary, the first paragraph of the
background, one picture under each part's heading, the reason of a part with no picture,
the points, the word limit and the rule that every other line stays byte for byte: a part
with a single change starts with that change's sentence, and a newest proposal that breaks
a limit is cut to it. `writing-proposals` and `checking-proposals`
refer to those sections, and contain the rules of a proposal: its sections, its limits, its
sources, the examples, and how to draw a picture by `visuals`.

Until a member answers a question, each run is in the first round and asks every question
that the work needs. When the session passes an agent the id of the run's stage, as every
small workflow does, the first round instead lasts until a person writes a `questions`
version in that stage: `index.json` has a `questions` version with that `stage_id` whose
`writer.kind` is not `run`. Without the stage's id, an answer from Explore would put every
Shape run in a later round. A later run asks a new question when it follows from an answer,
with that answer's question in `follows`, or when it replies to a review comment. It takes
any other point by the rule "Decide or ask": a point that the rule escalates is asked with
no `follows`, and a point that the rule lets the run decide becomes a decided question,
which the draft follows. `reading-the-work` lists these rules, and `checking-questions`
checks them.

Each writer decides or asks each open point by the rule "Decide or ask" of
`writing-questions`, in Explore and Shape alike. It asks a person only when the point
changes the scope, the cost or the direction, cannot be undone once the work is delivered,
needs a value that only a person knows, or conflicts with an answer. It lists each other
point under "Decided" in its report, and `questions-writer` adds it as a new question with
`state` `decided`: 2 to 4 options with none recommended, and `decision` with the chosen
option, a reason with the source that settled it, the run and the time. A decided question
is not open, so it stops no approval. A run that learns more withdraws the question, which
keeps `decision`, and decides again in a new one. A member changes a decision by answering
the question, and no run changes that answer. `checking-questions` lists the findings on a
decision, and the session sends each to the writer of the draft.

An answer settles what it states. An answer can state limits and give the choice back,
such as "Keep the current PostgreSQL. What do you recommend for the report tables?". The run
then chooses inside those limits and asks no question back. It adds a decided question whose
`follows` lists the answered question, with 2 to 4 options inside the limits and a reason
that cites the answer, and the draft follows that choice with no point on another answer.
What the answer does not state stays under "Decide or ask". By `reviewing-drafts`, a choice
inside the limits is no finding, and a reviewer marks a choice that breaks a limit
`person`, `direction` and `break`.

`proposal-writer` writes the proposal before `questions-writer` writes any question, and
`questions-writer` asks only where the draft proposal has a gap or a choice in it needs a
person's confirmation. The proposed solution covers each part of the work. A part that an
open question covers follows the question's recommended option, with one point on what
changes with another answer. Only a question with no recommended option leaves its part
without a solution, and only such a question decides the direction. When the work changes
something a person sees, such as a page, a dialog, a form or an email, the proposal has an
SVG wireframe of where each element and each piece of copy goes. `checking-proposals` lists
these rules, and a reviewer marks a finding on one of them `direction`, which the session
never keeps before the reviewer's third start. A line of the checks on the points or an
image of a part of the proposed solution is marked `direction` too. After that start, the
session keeps such a finding with a reason, and the run still pushes a proposal. It starts
no writer on a finding of that review, except once on the findings marked `sentence`, as
the paragraph on sentence rules of this section lists. A check before a push or a refused
push still starts the writer, which changes only the lines that the findings quote, and
the check must pass before the push.

The session starts every agent in the foreground when its runtime offers that, and waits for
its report. The settings also set `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` to `1`, and the
compose moves that setting from the settings file to the process's environment. In a test on
Claude Code 2.1.316, with a scripted API and no real model, an `Agent` call ran in the
background without the variable, and its report reached the main session after a first
`result` line. With the variable, there is one `result` line, with the agent's report before
it. No qory run was tested. Other runtimes have no such setting, so the skill's rule stays.

An agent lists which skill to load when, with its condition, and loads nothing up front that
a step may not need. A skill that an agent needs and cannot load makes it report `blocked`.
Before the first push, a failed start, a missing report or `blocked` ends the run with
nothing pushed. After the proposal's push, the run pushes nothing more, and ends with a line
that asks the reader of the run's page to start the run again.

Each agent that writes or reviews a text that members read loads `simple-communication`: a
writer before it writes, and a reviewer before it works through the check lists. A writer
follows `simple-communication` in every text that members read, and a reviewer checks its
sentence rules, as the section "Sentence rules" of `artifact-text` lists, except where a
rule of `artifact-text` or of the skill for an artifact applies, such as a limit or the form
of a question. That section also lists how rules 1, 15 and 16 apply to the text of an
artifact. A reviewer reports each break of a sentence rule as a finding marked `writer`,
`no direction`, `no break` and `sentence`, by the section "Sentence rules" of
`reviewing-drafts`. Only such a finding has the fourth mark `sentence`. After a reviewer's
third start, the session starts the writer once more with only the findings marked
`sentence` that are left, and starts no review after it: the check before the push still
runs. These findings get no point, so a run with no other finding left passes. The session
skips that start when another finding left fails the push: nothing is pushed, so the fix
would be lost, and the next round's review finds the sentence again. It also skips it for a
file that needs the report file of its reviewer, such as the build plan. In every workflow,
Explore included, this start replaces a point or a finding kept with a reason, and Explore
keeps no such finding before that start either. Nobody reviews the fix, so a pushed draft
can still break a sentence rule.
`code-explorer` and `shape-planner` report only to the session, so they do not load it.
`build-planner` loads `artifact-text` and `simple-communication`, because members read the
build plan.
`shape-reviewer` reads outputs whose text their reviewers checked, so it skips
`artifact-text` and the section "Sentence rules" of `reviewing-drafts`, and loads
`simple-communication` only before it writes its first `Point:` line.

The session writes `points.json`, whose texts a member reads, and does not load
`simple-communication`. So each finding of a reviewer has a `Point:` line: one sentence on
what the draft lacks or gets wrong, or what only a person can settle, which the reviewer
writes by the sentence rules of `simple-communication` and in the form of the text of a
point, with no backticks. When the run ends with the finding left, the session copies that
line, unchanged, as the text of the finding's point. Every other text of a point, and the
end line that lists the pushed versions, such as "The run pushed version 3 of the spec and
version 2 of the questions.", is a fixed line of a skill. At a Shape limit, a planner's fact
gets the fixed point "This run had no round left for a needed change to the <output>."

A workflow's run that reaches its last step runs `qory run verdict passed` after its last
push, with questions open or not. An `explore-a-ticket` run that pushes no proposal because
of a failure, before the first push, after a refused push of the proposal, on review
findings it could not settle, or with no run number, writes `points.json` with a first
point, the line that ends it, with the action `run_again`, and runs
`qory run verdict escalate --points <folder>/points.json`. A finding left after the last
review that is marked `person` becomes an open question. When the run escalates on
other review findings, it pushes those questions and adds an `answer` point for each.
Otherwise the run ends with the questions open and with `passed`. With no artifact folder,
it writes `points.json` in `/tmp/qory-artifacts`. Any other `explore-a-ticket` run that
stops earlier runs no verdict: one that stops after the proposal's push, one whose proposal
did not change, one that ends when a command prints that the run has ended, and one whose
verdict command fails. In a run, when the run pushed a `questions` version, Qory Apiary
reads that version before the verdict. Outside a run, qory prints the verdict and keeps it
in `.qory/artifacts/verdict/`, and nothing acts on it.

## Small workflows

A small workflow produces one artifact type, with its review and fixes inside and its push
after the review. `workflow-write-specs`, process entry `write-specs`, is the first. It
works as a stage's one entry and under a higher workflow. A session that another workflow's
skill told to follow this one is under that workflow. Otherwise, the run is alone when
`run.workflow` in `qory work-item show` equals the workflow's name or is null. A non-zero
exit of that command, after a pull that did not print "Nothing pulled", ends the run with
the point "The run could not read its work item." Alone, a run ends with a verdict. It ends
with none when a skill it needs cannot be loaded, when a command prints that the run has
ended, and when a verdict command fails. It runs `qory run verdict passed` after its last
push, with questions open or not, because an open question stops no push. On a failure it
writes `points.json` and runs `qory run verdict escalate --points <folder>/points.json`, so
that a member reads what the run needs from them: a finding left after the limits (except
a finding marked `sentence`, as the section "Agents" lists for sentence rules), a
`blocked` report, a failed start, a missing report, or a step that fails after the push.
Each point is one sentence of plain text on what is wrong or missing, with the action
`answer` or `run_again`, and Qory Apiary shows the step for the action. A finding marked
`person`, whatever its marks `direction` and `break`, becomes an open question, and its
point has `answer` and the question's id. So does a writer's report of
`Blocked: needs <type>`, `Blocked: needs a change to criterion <ac-N>: <the change>`,
`Blocked: needs a new criterion: <the change>` or
`Blocked: needs a change to the spec: <the change>`, where `<the change>` is the change to
the spec in plain words that a member can act on, and the point has it. In Build, so does
`Blocked: needs a demo criterion for a screen change: <path>`, with the question about a
screen change that "A screen change with no demo" lists. The run pushes
those questions before the verdict. Any other finding, except a finding marked `sentence`,
and a failure that another round can fix, gets `run_again`. A point contains no name of a
file that the run writes, question id, agent name or label of a finding: the reviewer notes
stay in the run's files. An id of an item in a point has its words in quotes beside it.
Under a higher workflow, it records no verdict and returns a report of at most 150 words:
the version it pushed, the ids that changed, any stop, and the path of `points.json`.
Limits count per follow, a start of the skill, because one run can start a small workflow
twice. The session counts the starts of each reviewer in the counts of the run, under the
name `<workflow>-<n>-<reviewer>`, such as `write-specs-1-questions-reviewer`, where `<n>` is
the follow's number, 1 for a run alone. One name for every questions reviewer would let one
small workflow use up the starts of the next.

`running-a-workflow` contains what small workflows have in common, and only the main session
loads it: what the session reads, how it starts agents, questions and replies, the decision
from a finding's marks, the review limits, failures and their end lines, and the handover.
It is in `core`, and uses no word of software work. The small workflows of
`software-factory` also load `running-a-software-workflow`, which adds the `find` of further
repositories, the "Blocked:" lines on the spec, and the types that "Check before each
review" checks. With it, the session runs the `find` for `.qory/repositories` once per run,
also under a higher workflow. It gives the code explorer, the spec writer, and the decision
writer and reviewer the line "Further repositories: yes" or "no", and, with "yes", the
questions writer and reviewer the line "Also search: .qory/repositories". A decision
reviewer lists that folder only with "yes". Qory Apiary's rules stay in `run-artifacts`.
`workflow-explore-a-ticket` keeps its text and does not use `running-a-workflow`.

A round that follows a verdict `changes-requested` of the current stage with `run_again`
points fixes those points first. The session of a run alone runs `checks.cjs fixes` once,
after a `qory work-item show` that exited with 0 and before the first agent starts, and
again only when it lost the output. After an exit with 1, the session passes each line that
starts with "Fix first:", quoted, ahead of the notes, wherever it passes the notes. Each
writer fixes first each point about the drafts that it writes, and each reviewer checks
that each such point about the drafts that it reviews is fixed. Under Shape, the planner
maps each line by its words, as it maps a note, each small workflow passes the lines to its
writer and reviewer, `shape-reviewer` checks that each point about the pushed outputs is
fixed, and a small workflow runs no `fixes`. A round after any other verdict, after none,
after an exit of `fixes` with 2 or 3, or after a `fixes` that cannot run or is refused runs
as before: "Failures" stops no run for this step, because the check after the round finds
the same problem again. Explore loads no `running-a-workflow`, so its rounds run no
`fixes`.

In a later round, a writer changes only the parts that a word concerns, because a writer
that drafts every file anew spends tokens on text that did not change. Before the writer's
first start, the session copies the newest version of each type that the writer drafts to
the top of the artifact folder, with `versions.cjs copy <type> <N>`, where `<N>` is the
type's `newest_version` in `index.json`. The writer edits those files in place, as
`reading-the-work` lists: it changes only what an answer, a review comment, a note or a
finding concerns, keeps every other line byte for byte, and never reads a file only to write
it out again. Only when the session tells it that the copy failed does the writer copy the
files with Read and Write, and its report lists each such file under "What you read:". Such
a copy can differ from the version in a byte, such as a line end, so the run may then push a
version with no change that a member sees. A proposal lists each copied wireframe that still
applies, because a version contains only the files of its push. `make-mockups` copies
nothing, because `designer` edits the pages that `pack-mockups.cjs --unpack` wrote.

Before each push, the session runs `versions.cjs compare <type> <N> <file>...` with each
file that the push would send. The script prints each file that changed, was added or was
dropped, and exits with 0 only when the draft and the version have the same files with the
same bytes, so a dropped wireframe counts as a change. The session pushes the output when
the script exits with another status or cannot run, or when the type has no version. For a
mockup it compares `screens.json` and every packed page, because the pack script writes the
same bytes for the same pages. Explore copies and compares the proposal the same way.
The one exception is the `verification` of `verify-a-ticket`, which the session pushes in
every round with no `compare`, also when the draft equals the newest version: Verify's
sessions share one run, and after a return Build gets only the versions made in the run of
that round.
An output with no new version is current: the time for questions and replies is then the
largest `at` in `index.json`. A run alone that pushed nothing ends with "The <output> did
not change, so the run pushed no new version.", and under Shape such an output is no stop.
When a later step fails after no push, the line starts with "The run stopped before it
pushed its questions or replies", and claims no push. A run cannot remove a whole
artifact: the run API of Qory Apiary, `/v1/runs/:run_id` in `lib/apiary_web/routes.ex` at
apiary-core `962c97fa`, has calls that read and push artifacts, and no call that removes
one.

`versions.cjs` is in the folder of `running-a-workflow`. It takes `<type>` only as
lower-case letters and hyphens and `<N>` only as digits, works only in
`/tmp/qory-artifacts`, the artifact folder of a read run (`preparation.TempStore` in qory).
It exits with 1 for a missing folder, a file outside the folder, two files with the same
name, and a link where a copy would write. `scripts/versions.test.js` tests it. The settings
of `core` allow it with one rule in the form of the render script's,
`Bash($QORY_HARNESS_HOME/claude/plugin/skills/running-a-workflow/versions.cjs *)`, because
`dontAsk` denies a command that no rule allows. The Explore session takes the folder of
`workflow-explore-a-ticket` and puts `running-a-workflow` in place of its last name.
Untested: no run and no Claude Code test has matched this rule yet. When `compare` fails,
the session pushes, and when `copy` fails, the writer copies the files, so a failure costs
tokens, not a result. Outside a run, the artifact folder is `.qory/artifacts`, so the
session runs no versions script: the writer copies the files, and the session pushes each
output.

`checks.cjs`, in the folder of `running-a-workflow`, checks what needs no judgment, so a
script, not an agent's prose, decides it, and a run cannot skip it. It reads no network;
only `end`, `fixes`, `lock` and the verbs `step` and `resume` reach it, through qory: `lock`
pushes the lock, and `lock --verify` pulls it in a run. Of the environment it reads `HOME`,
the home folder. `step` and `resume` read `QORY_SESSION`, and `lock` and `lock --verify` of
`acceptance-lock` read `QORY_RUN_REPOSITORIES`. `end`, `lock`, `lock --verify`, `notes`,
`report`, `step` and `resume` take the run's ID from `qory.run_id` of `inputs.json` in the
harness home, never from `QORY_RUN_ID`, as `runId` of `lib/run-id.cjs` reads it; the section
on the harness home further down lists its rules. `panel`, `notes` and the checks of
`running-a-software-workflow` that `check` and `end` run read `roles.json` of the home that
"The harness home of the checks" describes, and `notes` reads `role-notes.json` there; none
of them reads `QORY_HARNESS_HOME`. Each verb that runs qory passes it the environment. The
check of machine paths refuses the home folder when it has two or more parts, such as
`/home/sam`, or is `/root`. A general folder such as `/tmp`, or no `HOME`, adds no refused
folder. It writes only `.reports/starts.json` and its lock `.reports/starts.json.lock`,
`.reports/local.json`, `.reports/results.json` and its lock `.reports/results.json.lock`,
`.reports/end.json` and, in a Build write session, `.reports/uncommitted.json`, from `end`,
`points.json`, which `end --offline` writes to its `--out` folder only, from `lock`, the
draft of the lock, with the SHA-256 of each listed file, and, from the verbs `step` and
`resume`, the files that the build ledger lists below. `check` and `push` exit 3 for a file
that is a link, and `report` for a report whose real path is outside `.reports`. A draft
file above 256 KB gets one finding, so that no check runs long.

`checks.cjs` has the verbs of every kind of work. Each verb is a file under `verbs/`, the
shared code is under `lib/`, and the types `questions`, `review-comments` and `points`
are under `types/`. `lib/registry.cjs` adds what another module checks: it loads
`workflow-checks.cjs` from each skill folder beside `running-a-workflow`, and, when that
skill is in a module of the harness home, from the skills of each module beside it, as
`<home>/modules/<name>/skills/`, in the order of the module names. Of two skills with one
name, it loads the first. The file exports a function that takes the library of
`checks.cjs`, the exports of its `lib/` files, `lockReader`, the reader of the lock of
`verbs/lock.cjs`, `changed` of `verbs/panel.cjs`, the reader of the paths of `--files`, and
`pointCheck`, `pointRules` and `MAX_POINTS` of `types/points.cjs`, the check of a point of
`points.json`, and returns `types`, the patterns of "Blocked:" lines as `stops`, each with
`test(reason)` and, optionally, `finding(reason, root)`, a finding of `report` on that line
in the artifact folder `root`, the prefixes of its item ids as `ids`, such as `ac` of
`ac-3`, `items`, the readers of the ids of a type that the questions check reads for the
`item` of an `about`, `questionRules`, the rules for the questions whose `about` is an
output of a type,
each `{type, check(question, who, {context, earlier})}` with `check` returning the findings
as lines of two lines, `verbs`, `ledger`, the rules of the build ledger, `points`, the
rules of `points.json`, each `(run, list, context)`, which the check of points runs after
the check of each point, `end`, the check at the end of a session, and `finding_kinds`, the
kinds of the source of a finding besides `reviewer`, `check` and `hook` of `core`, each
with its label, the word that a line shows before the name of the source. Only `check`,
`push`, `report`, `end`, `step`, `resume`, `lock`, `findings`, `panel --previous`, a verb
of the registry and the usage read the registry; `starts`, `begin` and `fixes` never load
it. A type or a finding kind that two skills add stops each verb that reads the registry
with exit 3. A `workflow-checks.cjs` that throws, exports no function or returns no object
is a fault of the harness: the verb stops with an error that names the file and exit 3, and
`end --offline`, `step` and `resume` exit 4 with the fix on stderr. A verb outside the
verbs of `checks.cjs` stops the same way when the registry fails, and prints no usage. In
`software-factory`, `running-a-software-workflow/workflow-checks.cjs` adds the types
`proposal`, `spec`, `acceptance-criteria`, `decision-record` and `demo-scenarios`, the 11
types of Build and Verify, the lines that start with `needs a change to criterion`, `needs
a new criterion` or `needs a change to the spec`, the line `needs a change to the build
plan: <the change>` of the writers of `implement-changes`, the rules of the build ledger
that the verbs `step` and `resume` apply, the check at the end of a Build write session,
and the finding kinds `criterion` and `scenario`, each with its name as its label. A stack
without that module, such as `core`, checks `questions` and `review-comments`, and `report`
accepts only `needs <type>`.

After the check of each type, `checks.cjs` finds the phrases of a reply to the reviewer, by
rule 21 of `simple-communication`. Core lists them in
`simple-communication/references/reply-phrases.json`, as `{"phrases": [...]}`. The check
reads that file in the skills folder of `running-a-workflow`. If the stack composes no
`simple-communication`, the check stops with "Add simple-communication to the stack's core
skills." and the path. A skill folder whose `workflow-checks.cjs` the registry loads may
add a `reply-phrases.json` of the same form. The check uses the phrases of all these files,
in the order of the registry. The hash of a skill folder covers its `reply-phrases.json`. A
file adds phrases and removes none. A phrase is text of 1 to 60 characters, with no double
quote and no control character. The registry keeps only the paths, and the check of a type
reads the files. A file that cannot be read stops the verb that runs the check, such as
`push`, `check`, `lock` or `end`. So does a phrase of another form. The verb prints `Fix
<file>: …`. Every other verb that reads the registry, and the tool guard, works as before.
The check reads each text file of a version, without text in double quotes on one line:

- a Markdown file, named `.md` in any case, also without its code blocks and code spans;
- a JSON file by each string, with the JSON pointer of the string in the finding;
- any other file, such as SVG or WebVTT, as plain text.

It skips a file that the type reads as binary. A phrase matches as whole words in any case,
`'` also as `’`. It may cross a line break, but no blank line and no skipped line. A type
with `replies: true` gets no such check. `questions`, `review-comments` and `feedback` set
it, because their text is written to a person or quotes one. A type sets
`uncheckedSections` to the titles of the `##` sections that the check skips: `proposal`
sets `Sources` and `Commands`. Each skipped section runs up to the next heading of level 1
or 2, with its `###` subsections. A line underlined with `=` or `-` is a heading of level 1
or 2 too. `check points` and the end check of `points.json` skip the phrases, because
`points` is no type of the registry.

The registry loads a `workflow-checks.cjs` only from a skill folder whose hash is in
`running-a-workflow/trusted-checks.json`, the list that `core` ships. The registry takes the
real path of the skill folder, because a compose may place the folder as a link, and reads
every entry below it with `lstat`. It refuses the folder when an entry is a link, a FIFO, a
socket, a device or anything else that is neither a file nor a folder, when a name has a
control character, a tab or a newline, and when the folder is more than 8 folders deep, has
more than 2,000 entries or a file of more than 1 MiB. The hash is the sha256 of the JSON of
the sorted pairs of path and sha256 of each file that `require` can load, `.js`, `.cjs`,
`.mjs`, `.json` and `.node`. A change to `SKILL.md` keeps the hash, and one changed, added
or removed script changes it. The registry then loads `workflow-checks.cjs` from that real
folder, so `require` resolves each relative path inside the files that the hash covers.

Before any file loads, the registry checks every folder. A folder outside the list stops
each verb that reads the registry: "Remove skills/<x>/workflow-checks.cjs from <module>:
only the stack's modules add checks.", with the names as plain text, and exit 3; `end
--offline` exits 4 with that error. Its code never runs. A module that a checkout appends to
a stack ships skills, and qory places them beside the stack's skills, in
`<home>/modules/<name>/skills/` and in each runtime's skills folder. Without the list, its
`workflow-checks.cjs` would change or skip the checks of every type, in each verb, in the
end check's hook and in each push check. The list is the source of truth, for these reasons,
from qory at `0e02282`:

- The report, `<home>-report.json`, marks the base stack's modules with `base`, but lies
  beside the home, and no check can rely on reading it. A push check's container gets only
  the home, the working folder, the pushed files and a copy of the run's `inputs.json` when
  one exists, each mounted read-only, with `--network none` and `--cap-drop ALL`
  (`internal/pushcheck/pushcheck.go`, `run` and `bindMount`). A walled run from a run code
  stops when a mount that the run adds is or contains the report (`reportExposed` in
  `cmd/rundocs.go`). A read-only run also stops when its checkout or working folder is or
  contains the report (`readExposed` there); a write run works in a copy and mounts neither.
  `cmd/run.go` calls both, so the agent's container has no report.
- An appended module may ship files outside its entries and may declare `push_checks`, so
  neither a place in the home nor `push-checks.json` marks a module of the stack. A checkout
  cannot replace the module `core`: the compose stops with "List module core with its name
  and exclude only." and the reason that `core` belongs to the base stack.

A walled run mounts a home outside the checkout read-only (`cmd/run.go`), and when its
modules declare push checks, qory requires the home outside the checkout
(`pushChecksWritable` in `cmd/harness.go`). So the home is sure to be read-only only in a
walled run whose modules declare push checks. `core` declares push checks, so this holds for
each walled run of a stack with `core`. Anywhere else a session can write the home, and can
change the list or `checks.cjs` with the tools that write files. So the list guards against
a repository's modules, not against a session that can write the home. A checkout that
appends a skill folder whose files, read as the registry reads them, match a hash of the
list gets those checks, because the registry then loads only those files. A change to a
script of a skill with `workflow-checks.cjs` needs the new hash in the list:
`scripts/checks.test.js` prints the hashes that the list must contain.

- `checks.cjs check <type> <file>...`: the session runs it on each draft before each start
  of a reviewer, and passes the output under "Checks:". It runs it again on the files of
  each push. Its files are under the artifact folder: `/tmp/qory-artifacts` in a run, else
  `.qory/artifacts`. The script takes the folder from the files' real path, so a
  `/tmp/qory-artifacts` left from an earlier run is never used for files outside it.
  `report` takes its folder the same way.
- Before the proposal reviewer, `check proposal` is a gate: `proposal-reviewer` starts only
  on a proposal whose check exits with 0. After a check with findings, the session starts
  `proposal-writer` again with the findings, at most 2 times before each review, and these
  starts use no start of the reviewer. When the check still finds something, the run pushes
  no proposal and ends with "The run could not make its proposal pass its checks, so it
  pushed no proposal." `check proposal` adds to the words of `proposal.md` the reason of
  each decided question in `questions.json` at the top of the artifact folder, else in the
  newest questions version. The fix in its finding includes a shorter reason only when this
  run decided that question, because a stored decision does not change. When
  `check proposal` cannot read `questions.json`, it counts no reason and reports nothing on
  that file, and `check questions` reports the error. `push proposal` counts `proposal.md`
  alone: qory gives that check no questions folder, and the run pushes its questions after
  the proposal, so the newest version would be out of date.
- `checks.cjs check points <folder>/points.json`: the session runs it before
  `qory run verdict escalate`. It checks a JSON list of 1 to 20 points, each with only
  `text`, `action`, `question` and `fix`. `fix`, the step for the person, is only on a point
  `run_again`, by the rules of the text, as one sentence that states the step. The text is
  plain text of 1 to 500 characters on one line, in 1 sentence, ending with a full stop and
  stating no step, with no Markdown, label of a finding, question id or agent name. It has
  no name of a file that the run writes,
  alone, after `./`, after `.reports/` or `.qory/artifacts/`, also with `./` or `../`
  before them, or after an absolute path such as `/tmp/qory-artifacts/`; a report name
  counts only alone or in `.reports/`. A name after
  other folders is a file of the target and may stay, such as `docs/spec.md` or
  `config/hours.json`. Each id of an item has words in quotes beside it, right before or
  after it, with at least one letter, such as `AC-3, "A member exports a list"`; quotes
  around the id alone are no words. An id is a question id such as `q4` in lower case, or a
  prefix that a module gives and a number, in either case. Each module gives its prefixes as
  `ids` in its `workflow-checks.cjs`: `software-factory` gives `ac-`, `d-`, `step-`,
  `scenario-` and `decision-`, and core alone checks only question ids. An
  id in a path is no id: a word with a slash that ends in a file extension or has a part
  with a letter that is no id, such as `docs/step-1.md` or `src/ac-3/`. Ids joined by a
  slash, such as `ac-3/ac-4`, each count, and so does an id before a slash with an empty
  part or a number, such as `AC-3/4` or `ac-3/`. A name such as `GPT-4` is no id. The
  action is `answer` or `run_again`.
  A point `answer` has the id of an open question in `questions.json` at the top of the
  artifact folder, else in the newest version, and a point `run_again` has none. qory checks
  the same form against `contracts/harness/v1/verdict.schema.json` before it sends the
  verdict; only this check reads the questions and the words of the text. At qory 0e02282
  that schema has `fix` only on a point `run_again`, as one line of 1 to 500 characters.
- `checks.cjs push <type> <file>...`: the form that qory runs on a push, through
  `scripts/push-check.cjs push <type> <file>...` of `core` for `questions` and
  `review-comments`, and `workflow-checks.cjs push <type> <file>...` of
  `running-a-software-workflow` for the other types. The working
  folder has the pull layout, `index.json` and `<type>/<name>/v<N>/`, and the files may lie
  in another folder, under their version names.
- `--inputs <file>`: `check`, `push` and `end <folder>` take it right after their
  arguments, before the files, such as `checks.cjs push proposal --inputs
  <in>/inputs.json <file>...`, the form that qory runs on a push; `end --offline` takes it
  among its flags. The file is the run's `inputs.json`, and the checks read the extensions
  of the harness from its member `qory.harness_extensions`, `{}` for a harness with none.
  A file that is missing, cannot be read, is no valid JSON, or has no `qory` object with a
  `harness_extensions` object, exits `check` and `push` with status 3, and is a finding of
  `end` and `end --offline`; the checks then read no other file. Without `--inputs`, they
  read `.qory/harness-report.json` in the working folder. The end hook gives `end` the
  file `$QORY_HARNESS_HOME/inputs.json`, the copy of the run's `inputs.json` that qory
  writes in the harness home, when `QORY_HARNESS_HOME` is an absolute path and that file
  exists.
- `--clone <folder>`: `push` takes it after `--inputs <file>`, or right after its
  arguments without `--inputs`, before the files, such as `checks.cjs push acceptance-lock
  --inputs <in>/inputs.json --clone /qory-push-check/clone <file>...`. The folder is a
  read-only clone of the pushed commit, with each further repository of the run at
  `.qory/repositories/<path>`. A check of a type reads files there and runs nothing; only
  `acceptance-lock` reads it, to compare each locked file with its hash. `--clone` with no
  folder exits 2, and a path that is no folder exits 3 in that check. qory at `deb22e69`
  passes no `--clone`, so the push compares no file there.
- `checks.cjs report <agent> <file>`: after each agent returns, the session writes its
  report to `<artifact folder>/.reports/<agent>-<n>.md` and checks it: the last word, each
  list that the agent's "Expected output" requires, and a `Blocked:` line that starts with
  `needs` against the lines that `running-a-workflow` and the registry list. The last word
  is the last line that is only one of the agent's last words, with no indent, and with a
  blank line or the end of the report after it. A line in a code block is no last word.
  Lines after it, such as a list of sources, are no finding, and the script checks their
  lists and lines with the rest of the report. For an agent whose shape has a `Point:` line
  in a finding, such as each reviewer that a run starts, the script also checks that each
  finding under "Findings:" has one `Point:` line, on one line, that passes the rules of the
  text that `check points` applies. A fix of the report counts no start, so a bad `Point:`
  line is fixed before the session copies it.
  A report has at most about 2,000 tokens, counted as 8,000 bytes, so that an agent can
  count its text: one constant, `REPORT_TOKENS` in `lib/reports.cjs`, sets the limit for
  every agent. For an agent whose shape has the list "Files:", the files that a writer
  wrote, its heading and the lines directly under it that are one path item each, such as
  `- spec.md`, do not count. A path item is `- ` and a path of 1 to 255 characters with no
  space. The first other line, a longer path item too, ends the list, and it and every line
  after it count. A longer report is a finding, a `blocked` report too, and the first line
  of the finding states the limit in both units. `end --offline` checks reports with the
  same rule. A report above 256 KB gets only the finding on its size. The
  session passes the limit to each agent at each start.
  The script reads the words, lists and lines from `## Expected output` of
  `<plugin>/agents/<agent>.md`, or from the section of a skill that it names, such as "The
  report" of `reviewing-drafts`. `<plugin>` is the folder two levels above the path that
  started the script. The compose writes the script into the plugin as a link to the
  module's source, and the script keeps the link's path, so it reads the agents of every
  module. A missing agent file exits 3. The script adds each result, with the report's
  SHA-256, to `.reports/results.json`, except a check of the same bytes as the same file's
  newest entry, as the same agent, so a check run again counts no fix. It reads and writes
  the file under the lock `.reports/results.json.lock`, which it takes as `starts` takes its
  lock, so that reports checked at once lose no entry. When the lock still exists after
  10 s, it exits 3, and the first line is the fix: report to a member. With a finding,
  its last line ends with "fix 1 of 2." or "fix 2 of 2.", and the session starts the agent
  again to fix only its report. That start does not count toward the agent's start limit.
  The session runs no `starts` before it. After the third failure in a row, the line
  starts its fix part with "Start no fix", and the start counts as failed.
- `checks.cjs starts <run> <name> <limit>`: the session runs it before each start of a
  reviewer, each follow of a Shape workflow and each start of `shape-reviewer`, except a
  start that fixes only a report. `<run>` is the run's id, such as `run_9f4n2`, or
  `local` when the session has none. It keeps the count of each run apart in
  `.reports/starts.json`, so no count carries over to the next run and a lost session in a
  run loses no start. It exits with 1 when the next start would pass the limit, and with 3
  when a count in the file is not a whole number of 0 or more. It reads and writes the file
  under the lock `.reports/starts.json.lock`, so that starts at once in several processes
  count each start once. It makes the lock with the flag `wx` and writes its process id into
  it before it reads the file, tries again every 20 ms for up to 10 s, and removes the lock
  at the end. A stale lock is removed, and the call tries again: a lock whose process no
  longer runs, as after a kill, or an empty lock older than 5 s, of a call that was killed
  before it wrote its id. Only the call that made the file `starts.json.lock.break` with the
  flag `wx` removes such a lock, after it reads the lock again and finds it still stale in
  the same way: the same process id, or still empty with a file time older than 5 s. So no
  call removes the new lock of another call, unless two calls both remove the break file of
  a killed call. A break file older than 5 s counts as left by a killed call and is removed.
  When a lock of a live process, a newer empty lock or a lock with other text still exists
  after 10 s, it exits 3, and the first line is the fix: report to a member. The second line
  contains the path of the lock.
- `checks.cjs begin`: a session with no `run.id` runs it once, before its first `starts`.
  That is a session outside a run, or a run whose `qory work-item show` failed. It makes a
  new key from the time and 4 random bytes, such as `local-20261107093000-9f2c4e1a`,
  writes it to `.reports/local.json` of the artifact folder and prints it. `starts local`
  counts under that key. `begin` and `starts` both use the first artifact folder that
  exists: `/tmp/qory-artifacts` in a run, else `.qory/artifacts`. `run.id` is the same on
  every run outside a run, and the session has no clock command, so the script makes the
  key. A lost session runs `begin` again, so its counts start from 0 again.
- `checks.cjs panel --names <names> --files <file> [--group <group>] [--after <count>]
  [--previous <file>]`: the session runs it before it starts the members of a group role,
  `reviewers` when `--group` is left out. It reads the group's rows from `roles.json`, which
  qory writes, of the home that "The harness home of the checks" describes; with no home, it
  exits with 3. `--names` is the group's reference as the workflow's skill has it, so the
  names are the ones the session starts; the script pairs them with the rows by position and
  exits with 3 when a name is neither the row's agent nor `<prefix>:<agent>`. `--files`
  lists the paths of the change. A member starts only when one of its `paths` globs matches
  a path, or, with `--previous`, when it has an open finding in that file, and a member with
  no `paths` gets every path. A glob matches from the top of the working folder: `**`
  matches any number of folders, a leading `/` changes nothing, and a trailing `/` matches
  every path below that folder, as `/**` does. At most 4 members start together, and fewer
  when the disk has less free than twice the size of the working folder for each. The size
  is that of the working folder with no `.git` at any depth and no `.qory` at the top, with
  the folders that `.gitignore` files ignore, such as `node_modules`, as a copy by `probe`
  has it. The rest wait, and `--after` selects the next batch. `--previous` is the
  file of `qory.review_session.previous_findings`, read as `findings round` reads it: a
  member with an open finding of its agent in that file starts whatever its paths, and its
  `Start:` or `Wait:` line adds `, <n> open findings`. When `--after` is 0 or left out, the
  output also has a `Skip:` line for each member with no path of the change and no open
  finding. It exits with 1 when the disk has room for no member, and its first line is the
  fix: start no member, and end the run as "Failures" of `running-a-workflow` lists. It
  writes no file. `review-changes` runs it, with `--previous` when the input file has
  `qory.review_session.previous_findings`.
- `checks.cjs surfaces --files <file>`: prints a `Surface:` line for each surface that the
  paths of `--files` reach, with the module of its rule and the count of its files, and an
  `Unknown:` line for each path that no rule matches, at most 20 and then one line with
  the count of the rest. `--files` is read as for `panel`. It reads the surface rules that
  "Surface rules" lists and writes no file. It exits 0, or 3 when the file of `--files` or
  a file of rules cannot be read or breaks its form, or when the session has no harness
  home, and 2 on wrong arguments. No skill of the harness has a step that runs it.
- `checks.cjs fixes`: the session of a run alone runs it once, after a `qory work-item show`
  that exited with 0. It runs `work-item show` again and reads `verdict`, the work item's
  newest verdict, which can come from an earlier run or stage. The verdict counts only when
  `index.json` of the artifact folder, which the session's pull wrote, lists its
  `version.id` under the type `verdict` with a `stage_id` equal to the work item's
  `stage.id`. For such a verdict `changes-requested`, it prints "Fix first: <text>" for
  each point `run_again`, in the verdict's order, then one line on what it checked, and
  exits with 1. A point's text keeps up to 500 characters, so such a line can pass 200
  characters; a longer text ends in `...` at 500. A text with only control and refused
  characters prints no line. A verdict that is null or absent, `passed` or `escalate`, one
  of another stage, one with no entry in `index.json` or with no `index.json`, and
  `changes-requested` with no point `run_again` give exit 0 and no such line. A
  `work-item show` that fails, prints no JSON object, or prints a verdict with no `verdict`
  string or a `points` value other than a list or null gives exit 3. An absent `verdict`
  counts as null, because a `.qory/work-item.json` outside a run may have none. It uses
  `/qory/qory`, or `qory` from `PATH`, as `end` does, and writes no file.
- `checks.cjs destinations --inputs <file> <id>...`: the session of Explore runs it before
  each `qory destination clone`, on the ids that `code-explorer` names. Each id must be
  `tg_` and 16 characters, an id of `destinations` in the inputs.json at `--inputs` with a
  `target.address`, and given once, and the call has at most 100 ids. With no finding, it
  exits with 0 and prints each id on a line of stdout, in the order given, and the line of
  what it checked on stderr. Each finding exits with 1, a missing id or `--inputs` with 2,
  and an inputs.json with no list `destinations` with 3. It writes no file.
- `checks.cjs findings open <file>`: a session that writes the work runs it at its start, on
  `open-findings.json` in its inputs folder. qory writes that file, read-only, from the
  findings of the work item: the open findings of every stage and source, `blocking` and
  `non-blocking`, as `{"round": <n>, "findings": [...]}`. A finding has `id`, `stage`,
  `source` (`{kind, name}`, with the kind `reviewer`, `check`, `criterion`, `scenario` or
  `hook`), `severity` (`blocking` or `non-blocking`), `state` (`open`, `fixed`, `dismissed`
  or `accepted`), `quote`, `point`, `problem`, `fix` and `proof`, `file` and `line` when
  they apply, `disputed` (`true` or `false`) and `replies`, each `{kind, reason, round}`
  with the kind `fixed` or `disputed`. An id is `f` and a number from 1 of at most 9 digits,
  which Qory Apiary gives per work item. The verb prints `Fix first: <id> (<severity>, from
  <source>[, disputed][, <file>[:<line>]]): <point>` for each finding with the state `open`,
  the `blocking` ones first and then in the order of the file. The source is the name, such
  as `code-reviewer`, or, for a kind that a skill adds, its label and the name, such as
  `criterion <name>` and `scenario <name>`. The point is cut at 500 characters and printed
  without control, refused or hidden characters (the Unicode classes
  Default_Ignorable_Code_Point and Cf, which include the tag characters, the joiners, the
  variation selectors, the Hangul fillers, the soft hyphen and the format characters of
  several scripts, and also the object replacement character and a lone surrogate), then one
  line on what it checked, and exits with 1 while it prints a finding. With more than 200
  findings it prints 200 and the line `Fix first: <n> more findings in <file>`. It exits
  with 0 when the file has no open finding, and when the file does not exist, with the line
  `no open findings file at <path>` on stderr, so that a mistyped path shows. It exits with
  3 when the file is a link or a folder, or has another form: a missing or non-integer
  `round`, a missing `findings` list, an `id` that is not `f<number>`, a `source` with no
  kind or no name, or with a kind that no module of the harness adds, another severity or
  state, a text member that is not text, an empty point, a `line` below 1, a `disputed` that
  is neither `true` nor `false`, or `replies` that is not a list of a kind, a reason and a
  `round` of 1 or more. A file over 64 MiB exits 3 with "Shorten the findings file to at
  most 64 MiB: a larger file is not read." 500 findings at full field length with no replies
  come to about 44 MB. It reads the file and writes nothing. It prints each path whole,
  without the 80-character cut of other messages, and the first line of a fault is plain
  text. A report that a reviewer writes is a JSON file that qory's report schema checks;
  only `findings round` reads it, and `report`, `starts` and `end` have no check for the
  reviewers of a change.
- `checks.cjs findings round <reports> --reviewers <names> [--suite <file>] [--previous
  <file>]`: a review session runs it once, after its reviewers returned. It reads
  `<reports>/<name>.json` of each name of `--reviewers`, agent names joined by commas, each
  once and none `full-suite`, the result of the full suite at `--suite`, and the file of
  `qory.review_session.previous_findings` at `--previous`, once each. With no `--suite`, the
  round has no finding of `full-suite`: a session that has no suite result, such as Verify,
  leaves the flag out. A given file that is missing, unreadable, failed or all skipped is
  still one blocking finding. The file of `--previous` has the shape of
  `open-findings.json`, with the findings of the reviewers of one stage: the open ones and
  those that a run closed. A file that is not a regular file, has more than 64 MiB, is not
  JSON, is in another form, or has findings of two stages or more exits 3. A report that is
  missing, a link, no regular file, over 1 MiB, no UTF-8 or with a byte order mark, no JSON
  object, with a member twice in one object or an unpaired surrogate escape, with U+0000 in
  a text, outside the review report format or of another reviewer is one blocking finding
  of that reviewer, such as `Reviewer code-reviewer wrote no report.`. So is a report with
  more than 100 findings or 100 closes, a report that repeats or closes an id that is not a
  finding of that reviewer in the file of `--previous`, open or closed, one that repeats
  and closes one id, and one that lists one id twice. After such a report, the earlier
  open findings of that reviewer stay open. After a valid report, the open findings are
  those of the report and each earlier open finding of that reviewer that the report
  neither repeats nor closes. The suite result has qory's form `{tests, failed, skipped,
  output_tail}`, with counts that are integers of 0 or more. A suite with `failed` over
  0, a suite whose tests were all skipped, and a result that is missing, over 4 MiB or
  in another form are one blocking finding of `full-suite`. The rule of that form comes
  from the registry: `lib/suite.cjs` of `running-a-software-workflow` adds it, so core
  contains no member name of the file, and with no such rule the suite has no result. It
  prints `Blocking finding [<id> ]of <reviewer>[, <file>[:<line>]][, open and not in its
  report]: <point>` and `Non-blocking finding ...` for each open finding, the blocking
  ones first, each with `Proof: <proof>` on the next line when it has one. A new finding
  has no id, and `, open and not in its report` marks an earlier finding that the report
  neither repeats nor closes. The last line is `Checked <n> reports[ and the suite
  result]: <b> blocking, <k> non-blocking open findings; <c> closed.`, where `<c>`
  counts the closes of open findings in the valid reports, and a repeat counts with the
  severity that the file of `--previous` has. It exits with 1 while a finding is
  blocking and with 0 otherwise, 2 for a wrong argument and 3 when the report folder is
  a link or no folder, or the file of `--previous` cannot be read. The exit records no
  verdict: after `review-changes` and after `review-verification`, qory sends the verdict.
  It writes no file.
- `checks.cjs lock <file> [--inputs <file>]`: the session runs it once, to lock the files
  that the draft `<file>` lists. It reads the one type of the registry with a lock: in
  `software-factory`, `acceptance-lock`, whose draft `acceptance-lock.json` lists the file
  of each check and each support file. `acceptance-lock` also writes the `command` and the
  `format` of each check, a kept one too, from the `targeted` row whose Test files match
  its path: the command filled with the path relative to the check's repository, as `run
  targeted` fills it, and the Result format of the row. The build plan is the one of
  `qory.start_artifacts` in the inputs.json of `--inputs`, and without `--inputs` outside
  a run, or with an empty `start_artifacts`, the one of the artifact folder; in a run, no
  `--inputs` exits 3, as `run` does. A path that no row matches, that two rows match, or
  with a character other than letters, digits and `. _ / @ + -` or a first `-`, is a
  finding with the fix and the path, and so are checks of two criteria at two paths of one
  folder under a `{folder}` row, with both paths. With any of these, the lock exits 1 with
  them, writes nothing and records no step manifest, and the writer fixes them as any
  other finding of the lock. A row with no command leaves the command of the draft, and
  the push check finds it. The working folder is the working directory, where
  qory starts each session; core makes no other test of it. A type may refuse the folder:
  `acceptance-lock` runs `git rev-parse --show-toplevel` there, with no global or system
  git config (git 2.32 or later), as the check runners do, and a top folder other than the
  working directory exits 3 with "Run lock from the repository's top folder: the working
  folder is not that folder." and a second line with the value, such as "The top folder is
  <top>, and lock ran in <dir>.". When git exits with an error, the second line is the
  first line that git printed on stderr. A folder in no repository gets "Run lock from the
  repository's top folder: the working folder is in no repository.", and any other error
  of git, such as a folder of another owner, gets "Report to a member: `git rev-parse
  --show-toplevel` failed in the working folder.", and a git that does not start gets "Put
  git on PATH, then lock again: git did not start.". git runs with `LC_ALL=C`, so its line
  is in English in any locale. `lock --verify` prints the same lines with "lock --verify"
  and "verify again". A `.git` that an agent of the session makes in a folder gives that
  folder another top folder, and a `lock` or `lock --verify` run from that folder passes
  this test in the session. The later `lock --verify --version <N>` of Verify finds such a
  change: it runs on a new working folder before any agent of that run starts. A file with
  no `repository` is in the working folder, the repository of the run, also when the
  target has several repositories. A file with `repository` is in
  `.qory/repositories/<path>`, where `<path>` is the repository's path as
  `QORY_RUN_REPOSITORIES` lists it, such as `example-org/web`, and where qory run fetches
  that further repository. A session pushes only the target, and qory clones each further
  repository at its start commit, so a locked file with `repository` must already exist
  at that commit: a file that an agent writes under `.qory/repositories/<path>` reaches no
  commit, and the push check with `--clone` fails its hash. A `repository` with a part `.`
  or `..` fails the JSON Schema.
  In a run, `repository` must be an entry of `QORY_RUN_REPOSITORIES` after the first,
  compared in lower case, as qory compares them on github.com, and `lock` reads the folder
  of the entry as written in the list. A `repository` that is the first entry, the run's
  repository, in any letter case, or that the list does not contain, gets "Remove
  `repository` from check 1 of acceptance-lock.json."; a second line shows the value and
  the reason, such as "`repository` is "example-org/api", and the run has no such
  repository." or "`repository` is "example-org/shop", the run's repository.". `lock`
  writes the SHA-256 of each file into the draft, checks the draft as `check` does, and runs
  `qory artifact push <type> <file>`. Before the write, a type may record more members:
  `acceptance-lock` sets `build_plan` to `{"version": N, "sha256": "<hex>"}`, the newest
  `build-plan` version that a store has pulled and the SHA-256 of its `build-plan.md` that
  `index.json` of that store lists. In a run, with `qory.run_id` in `inputs.json` of the
  harness home, the store is the folder of `qory.start_artifacts` in that file, which qory
  pulled at the start of the run, so an `index.json` that an agent rewrites in the artifact
  folder of the session counts for nothing; outside a run it is the artifact folder of the
  draft. When `qory.start_artifacts` is `""` or the store has no build plan, `lock` exits 3
  with "Push a build plan, then lock the checks in a new run.". A version with no SHA-256 in
  `index.json` exits 3 with "Report to a member: index.json lists build-plan version 3 with
  no SHA-256.", and a run with no copy in the harness home exits 3 as `run locked` does.
  `acceptance-lock` also sets `step_manifest`, the steps that qory runs in step containers
  before the session of Verify, in the form of qory's contract
  `contracts/harness/v1/step-manifest.schema.json`, of which
  `schemas/step-manifest.schema.json` is a copy, byte for byte, which `scripts/check.sh`
  compares. Each check is one step, in the order of
  `checks`, with the id `<criterion>-<n>`, `n` counting the checks of the criterion from 1,
  such as `ac-4-2`, its `repository`, its `command`, `result_file`, the Result file of the
  targeted row of its path, relative to the folder of its repository, where qory runs the
  step, `minutes`, the limit of `targeted_checks` of the run's
  settings, and `read_only`, every locked file. `put_back` has `base`, the lock's `commit`
  for the run's repository and the start commit of each further repository, `folders`, the
  folder of each locked file, `.` for the top folder, `keep`, each file of a Files cell of
  the plan in one of those folders that is not locked, and `steps`, every step id, which
  qory runs a second time in the put-back copy. `install` has the install command of each
  repository of `put_back.base`, in that order, as "Default check commands" says, each with
  `repository` for a further repository, `command`, and `minutes`, the limit of
  `full_suite` of the run's settings; a manifest with no install command has no `install`.
  `git ls-tree` lists the files of the lock's commit, or of the base of a further
  repository, for the `when` of the install rows; a list that fails exits 3 with "Report
  to a member: git ls-tree of the run's repository at a1b2c3d4e5f6 failed." and git's first
  line. A row of a check with no Result file
  exits 3 with "Set the Result file of targeted in the build plan to a path in the
  checkout, then push it.", a check of a further repository outside a run with "Lock the
  checks of example-org/web in a run.", and a manifest that breaks a rule of the contract,
  such as a path that a link leads outside its repository, a link to an absolute path or
  to nothing on the path of the Result file, or a Result file that is a locked file, with
  the fix of that rule. A further repository is named in the manifest as
  `QORY_RUN_REPOSITORIES` names it, whatever its case in the draft. A plan file whose
  SHA-256 differs from `index.json` exits 3 with "Report to a member: the bytes of
  build-plan version 2 differ from index.json.". `lock --verify` computes the manifest
  again from the lock and the plan version that it records, with the minutes and the
  further bases of the stored manifest, and the install of the settings of the run's
  `inputs.json`, or of the harness report outside a run, with their `full_suite` limit, and
  exits 1 with "Lock the checks again: the step manifest differs from the lock." on a
  difference, such as an edited install command or other install minutes, "Lock the checks again: the lock has no
  step manifest." without one, "Lock the checks again: the lock records no build plan."
  without `build_plan`, "Lock the checks again: the step manifest has no put_back.", "Lock
  the checks again: the step manifest has a repository with no locked file.", also for a
  step whose `repository` has no locked file, and "Lock the checks again: the step manifest
  has a path with //.", which `lock` gives too, as the lock lists each path in one spelling,
  and "Restore the history of example-org/web on its HEAD, then verify again." when a
  further base is no ancestor of the HEAD of that repository, also ahead of the install when `git
  ls-tree` cannot list the files of that base. The check of a lock that only changes its commands
  computes `install` too, and gives the fix when it cannot, such as "Write install_command in
  qory.yaml on one line.". A relock passes the push check and `end --offline`, which list no files
  of a commit, only when each `install` entry has an install row of a composed module or the
  `install_command` setting as its command, and at most the `full_suite` limit as its minutes. A
  plan version that `index.json` lists with another SHA-256 than the lock records gives "Lock the
  checks again: index.json lists another SHA-256 of build-plan version 1.", and a plan file with
  other bytes than the lock records "Report to a member: the bytes of build-plan version 1 differ
  from the lock.". Without the plan, as in Verify, whose `index.json` may list no build plan and
  where a version that it does not list is no finding, the manifest counts as written with the
  Result file of each step as it stands, one per targeted row, when each file of `keep` is no locked
  file and lies in a folder of `put_back.folders`, with "Lock the checks again: put_back.keep of the
  step manifest has a locked file." or "... has a file of no check folder." otherwise.
  In a walled run, qory runs the push check of the type
  before Qory Apiary stores the lock, and a lock that fails the check is not stored. A file
  that is missing or cannot be read, a path that leads outside the working folder, passes a
  link or ends at no regular file, a finding of the check, and a push that qory refuses each
  exit 1, and the lock is not stored. A file that cannot be read gets "Make "<path>"
  readable, then lock again: it cannot be read.". A refused push prints the lines that qory
  printed. qory indents each line after its error line by two spaces; without them, a line
  at column 0 is a finding, and an indented line prints indented as the cause of the finding
  before it.
- `checks.cjs lock --verify [--version <N>]`: the session runs it after each step that may
  change files, and the session of a later run runs it on its checkout. It reads the version
  of the lock that counts: the newest version that no cancelled run wrote, or `--version
  <N>`, the version that a member approved, which may not be older than that version. An
  older `--version` exits 3 with "Ask a member to approve acceptance-lock version M." and
  the line "Version N is older.", and a `--version` that `index.json` does not list, or that
  a cancelled run wrote, or that is not the version that `approved_version` of the lock is
  set to, with "Pass --version the acceptance-lock version that a member approved." and a
  second line with the cause, such as "index.json lists no version 7." or "Version 1 is the
  approved one, not 2.". In a run, when the harness home has `qory.run_id`, it runs
  `qory artifact pull <type>` and then `qory artifact pull <type> --version <N>`, and
  compares the SHA-256 of the stored file with the one in `index.json`, so a lock or an
  `index.json` that an agent changed in the store before the call counts for nothing. When
  the second pull changes the id of version N in `index.json`, removes it or marks it
  cancelled, it exits 3 with "Verify the lock again: acceptance-lock version N changed in
  index.json during the pull.". Outside a run, it reads the first artifact folder that
  exists, and compares the SHA-256 when
  `index.json` lists one. In a session whose `inputs.json` has `qory.step_results`, as in
  Verify, it reads the lock version that `source.json` there names instead, as `run locked`
  does. It prints one finding for each listed file that is missing, cannot
  be read, is a link, is no regular file or has another SHA-256, and exits 1. Such a finding
  is "Restore "checks/reply.check.ts".", with the line "The bytes of "checks/reply.check.ts"
  differ from acceptance-lock version 1." after it. A lock whose `build_plan` version
  `index.json` of the store does not list, or lists as written by a cancelled run, gets
  "Lock the checks again: the store has no build-plan version 3, which the lock records."
  and exits 1. With no version that counts, it prints
  "Verified nothing: index.json lists no acceptance-lock version that counts." and exits 0.
  A stored lock file whose SHA-256 differs from `index.json` exits 1 with "Pull
  acceptance-lock version N again: the stored acceptance-lock.json differs from
  index.json.". A failed pull, a version with no stored file or a link in its place, a
  `--version` that `index.json` does not list or that a cancelled run wrote, and, in a run,
  a version with no SHA-256 in `index.json` exit 3. Past 50 lines, `lock` and `lock
  --verify` print whole findings up to 49 lines, then a line that counts the findings not
  shown, such as "Fix the findings above and lock again: 2 more are not shown.".

  The verify that binds is the one of Verify, `lock --verify --version <N>`, in a later run,
  on a new working folder, before any agent of that run starts. It pulls the lock again, and
  in a walled run qory ran the push check of the lock before Qory Apiary stored it. In the
  run whose work the lock binds, `lock` and `lock --verify` warn early and prove nothing: an
  agent of the run can change the working folder, and the pulled folder between the pull and
  the read. A run without a wall can push or change a lock with no push check, so the lock
  binds only walled runs. The push check does not test `repository`: qory runs it outside
  the session, without `QORY_RUN_REPOSITORIES`, and its `inputs.json` has no list of the
  run's repositories. Verify's `lock --verify --version <N>` is the check that refuses a
  lock whose `repository` is the run's repository or is not in the list. In a run, when
  `inputs.json` of the harness home has `qory.run_id` and `QORY_RUN_REPOSITORIES` is not
  set, is empty or has an empty first entry, `lock` and `lock --verify` exit 3 with "Report
  to a member: the run has no list of its repositories, so lock cannot check them." and a
  second line with the value, such as "QORY_RUN_REPOSITORIES is not set.". Outside a run,
  they leave the test of `repository` out.
- `checks.cjs end <folder>`: a hook runs it when the session tries to end. Outside a run,
  when the harness home has no `inputs.json`, or when the folder does not exist, it checks
  nothing and exits 0. With `points.json`, it runs `work-item show` for the run's id and
  `artifact pull verdict`. When the pulled `index.json` lists a version of `verdict` that
  this run wrote, the run has ended: it only compares a `proposal.md` at the top with that
  verdict, as described further down, and with no finding it exits 0. So a Shape run that
  recorded its verdict ends, though a small workflow left a failing draft and
  `points.json`. With `points.json`, a lookup that fails, and no report `<agent>-<n>.md`
  and no draft at the top of the folder newer than it, the run ended through "Points": it
  checks `points.json` as `check points` does. When that passes, it runs
  `run verdict escalate --points <folder>/points.json`, ignores a failure of that command,
  and exits 0. So a session that writes `points.json` and runs no verdict still ends with
  `escalate`. A finding of `points.json` counts with the findings that follow. A
  `points.json` with a newer report or draft, such as one that a small workflow returned to
  Shape, ends nothing. Else it checks each draft at the top of the folder as `check` does,
  except a copy that has the same files and bytes as the newest version of its type. For a
  `proposal.md` at the top, changed or not, it compares `## Track` with the `track` of the
  newest verdict that this run stored, read from `verdict/main/v<N>/verdict.json` of the
  pull: the same id, `fast-track` or `standard`, and on the fast track the text after
  "Reason: " as the `reason`. A verdict with no `track`, another id or another reason is a
  finding of the proposal draft. An `escalate` verdict or no verdict of this run compares
  nothing. A lookup that fails, or a `verdict.json` that cannot be read, is a finding,
  which tells the session to run `end` again. It checks that the newest report
  `<agent>-<n>.md` of each agent passed `report`, as that agent, with the text it has now,
  and that each agent that `starts.json` counts has a report: the name itself, such as
  `proposal-reviewer`, or the part after `<workflow>-<n>-`. A `results.json` or
  `starts.json` that cannot be read is a finding. With a finding, it exits 1. It counts
  its failed checks in `.reports/end.json`, and a passing check sets the count to 0. An
  `end.json` that cannot be read, or whose count is not a whole number of 0 or more,
  counts as the last check. At the third, it writes `points.json`, runs
  `run verdict escalate --points <folder>/points.json`, and exits 0. The end check runs
  that `escalate` whatever `inputs.json` contains, also for a workflow whose stack entry
  sets `judges: false`. It writes one point `run_again` for each kind of problem. Each
  point is
  one sentence: what failed, why, and another round as the step, with each agent in plain
  words and no step for the session, such as "The draft of the spec breaks 2 format rules,
  which the output of the run on the Run page lists, and another round starts the writer of
  the spec again to fix them." A point on reports lists each agent of its kind, the first 5
  by name and the others counted, such as "The decision reviewer and the questions reviewer
  returned no reports, so the run has none of their work, and another round starts them
  again." When `points.json` exists, `end` keeps each of its points that passes the check of
  a point, and adds its points after them. With more than 20 in all, it keeps 19, the
  `answer` points first, each group in its order, and adds one point with the count left
  out, such as "The run left out 2 more points, which its output on the Run page lists, and
  another round starts the workflow again to fix them." Its output starts with a finding per
  point left out: the line `Fix the problem of the point on the next line, which points.json
  left out.`, then the text of the point, cut to 200 characters as each line. `end
  --offline` cuts its points the same way. These commands use `/qory/qory`, or `qory` from
  `PATH` when `/qory/qory` does not exist.
- The listers of the files of the working folder: the member `tree(cwd, env, plugin)` that
  each `workflow-checks.cjs` may add to the registry, kept in the order in which the
  registry loads the skills: by folder, then by skill name. `checks.cjs notes --tree` calls
  them in that order, and the first that returns the paths from `cwd` sets the files; a
  lister that returns no list passes the files on to the next. `plugin` is the plugin folder
  of the verb, from which a lister finds the harness home whose lists, such as the key
  shapes, it reads; a lister that takes two arguments still works. With no lister,
  `notes --tree` lists no file. A `tree` that is no function stops each verb that reads the
  registry with `Register the file lister in <skill> as a function: it registers a string.`
  `running-a-software-workflow` adds `lib/tracked-files.cjs`, which returns `null` outside a
  git work tree and when git does not start; when `git ls-files` fails, `notes` exits 3 with
  the fix "Make git ls-files work in the working folder, then run notes again."
- The check of a module at the end of `checks.cjs end <folder>`: the member `end(io)` that a
  `workflow-checks.cjs` adds to the registry, one at most. `end` calls it with its io and
  `root`, the artifact folder, and `failed`, the count of failed checks before this one,
  beside the checks of drafts, reports and outputs. An early return of `end`, such as the
  end through a `points.json` that passes, and `end --offline` skip it. Each result is
  `{line, point, item}`, as the other checks of `end` return them.
  `running-a-software-workflow` adds `lib/uncommitted.cjs`, and the end of
  `lib/blocked-criterion.cjs` that "A blocked criterion" lists. `lib/uncommitted.cjs` checks
  a Build write session: `qory.outputs` of `inputs.json` has `pull-request`, and `qory` has
  no `review`, `review_session` or `hook_session`. For each checkout of
  `qory.start_commits` that the session can write, a change is a path that `git status`
  lists: a tracked, staged or untracked file that git does not ignore, or a submodule whose
  commit or files changed, whatever its `ignore` setting, outside `.qory/`. When a git call
  fails, the check finds no change in that checkout. The finding is `Commit these changes,
  then end the session: the suite and the review read only committed work.`, then `Not
  committed:` with at most 20 paths, sorted, fewer when the line would pass 200 characters,
  with a path that has a key shown as words, and `(<n> in all)`. It counts in
  `.reports/uncommitted.json` the checks that found a change, and starts again at the first
  check after one that passed. The count is at most the failed checks since then. At the
  third failed check, its point is "The Build session ended <n> times with changes it did
  not commit, so the suite and the review could not check them.", with that count. With no
  `inputs.json`, another stage, or a stack of core alone, it finds nothing. The Build stage
  runs `triage-review`, `implement-changes`, `plan-the-build` and `write-acceptance-checks`
  in such sessions.
- The reader of `inputs.json` of the harness home: the member `inputs(io)` that a
  `workflow-checks.cjs` adds to the registry, one at most. `runId` of `lib/run-id.cjs` calls
  it when the home has the file, before its other reasons, and stops with the lines that
  it returns, the fix and the cause, so that every verb prints the same lines for a file
  that the reader cannot read. A home with no file loads no registry.
  `running-a-software-workflow` adds `homeProblem` of `lib/run-lists.cjs`, the reader of the
  run's lists: "Start the run again with qory, which writes inputs.json: the run's lists
  cannot be read." and a cause such as "$QORY_HARNESS_HOME/inputs.json is no JSON.".
- The outbox check of `checks.cjs end <folder>`, in core, for each output that the stage
  declares, whatever module declares its type. `end` reads `qory.outputs` from the
  `inputs.json` that `--inputs` takes: a list with one entry `{type, required, schema}` for
  each output of the stage, in the order of the stage, with the primitives of the schema
  resolved. `qory.outbox` of the same file is the absolute path of the outbox folder,
  `<outbox>`. The session creates that folder and writes each output to
  `<outbox>/<type>/<type>.json`.
  The check searches for no `.git` and no `.qory`. With no `qory.outputs`, or no
  `inputs.json`, the check finds nothing. A run with no `qory.outbox`, such as a run with
  the access `read` or `write-no-push`, has no outbox, and the check reads no output file;
  a malformed `qory.outputs` is a finding there too. A missing file is no finding, also for
  a required output. When a `schema` is null, the type has no JSON Schema, and the check
  applies none to its file and finds no member that qory sets or fills. The check finds:
  - a `qory.outputs` that is present and malformed: it is no list, an entry is no object, a
    `type` is no name of lower-case letters, digits and hyphens, a `required` is not `true`
    or `false`, or a `schema` is neither an object nor null. The finding is "Fix
    qory.outputs in the lines after this one:", with a line for each such part. Only an
    absent list passes;
  - an `inputs.json` that is no regular file of at most 1 MiB, or no JSON object: "Fix the
    inputs file of the run." The point says that the setup of the run must provide it;
  - a stage that declares an output while `qory.outbox` is present and is not an absolute
    path. The finding is "Set qory.outbox in the inputs file to the absolute path of the
    outbox folder.", with the cause "qory.outbox of the inputs file is not an absolute
    path.", and the check reads no file. The point states that the setup of the run must
    set it;
  - a link in the outbox folder, in the folder above it, or in the folder of the type. The
    finding is "Remove the link <path>.", and a link above the parent of the outbox folder
    is followed. A file that is a link, is no regular file, has more than 1 MiB, or has a
    path that cannot be read, such as one below a regular file, gets one cause line for each
    of these;
  - a file that is no JSON;
  - a member that qory sets or fills after the push, which the session writes none of:
    `target`, and each top-level member whose schema has `x-qory-fill`. The finding is
    "Remove the member <name> from <file>.", and the schema check does not need these
    members;
  - a schema that the check cannot run, such as a leftover `$ref` or a `$ref` loop. The
    finding is "Fix the schema of the <type> output.", and it names the cause;
  - a break of the schema, as `lib/schema.cjs` of core finds it, with the rules of the raw
    text. The whole-number rule applies only to a member whose schema type is `integer`: it
    refuses a fraction or an exponent, such as `34.0` or `3E1`, a value above
    9223372036854775807, and a value below -9223372036854775808. A member of type `number`
    may be written `2.0` or `1e3`. A null is refused anywhere that no schema of type `null`
    applies, a member that the schema does not list included. A finding gives the member as
    a JSON pointer, with `~` written as `~0` and `/` as `~1`;
  - a pattern check that does not finish. The pattern checks of one end check share 10
    seconds and run in a child process, which the check kills when the time is used up.
    The finding names the type and the member whose pattern ran;
  - each finding of the check that the module declares for the type, with the file
    `<type>.json`. For `pull-request`, these are the four parts `## Problem`, `## Change`,
    `## Tests` and `## Disclosed`, the title characters that qory drops, and the forms of a
    secret. `check pull-request`, in check mode, leaves the schema to this check, and
    `push pull-request` applies the schema with the rules of the raw text.

  A file with findings gives the line "Fix the <n> findings of <file> in the lines after
  this one:" and then the findings, and adds the `run_again` point "<The type> output
  breaks its format rules, so the run could not deliver it, and another round writes it
  again."
- `checks.cjs end --offline --artifacts <dir> --store <dir> --verdict <file> --out <dir>
  --run <id> [--continues <id>[,<id>...]] [--inputs <file>]`:
  the end check after the session, for qory to run in a new container, so that no count or
  result that the agent writes changes the outcome. Besides the agents and skills of the
  harness home and its `roles.json`, it reads only its arguments; give each argument once.
  Start it from `<home>/modules/core/skills/running-a-workflow/checks.cjs` or from the
  plugin of a runtime, such as `<home>/claude/plugin/skills/running-a-workflow/checks.cjs`,
  so that it finds the home; from another folder it finds none. `--artifacts` is a copy of
  the artifact folder. `--store` is a folder in the layout of `qory artifact pull`, with
  `index.json`, pulled at the end of the run; each version in it has a writer of kind `run`,
  with a `run_id`, or `person`, else the script exits 3. `--run` is this run's id.
  `--continues`, which may be left out, is the ids of the paused runs that this run
  continues, oldest first, separated by commas, as qory reads them from the run's resume
  record; an id in both exits 2. A continuation that an older Qory Apiary stored has no list
  of earlier runs, so qory passes only the run it continues; with two or more pauses, the
  versions that the earlier runs pushed count as decided. The base of a type is its newest
  version whose writer is neither `--run` nor a run of `--continues`, and that no cancelled
  run wrote. `--verdict` is a JSON file with the verdict body that the run recorded, such as
  `{"verdict":"passed"}`, or `{"verdict":null}` for none, where verdict is `passed`,
  `changes-requested` or `escalate`. `--out` is the folder for `points.json`. All but
  `--continues` and `--inputs` are required. Of the environment, it reads only `HOME`.
  After the verdict `escalate`, it checks nothing and exits 0. Else the store needs the
  folder of the base of each type, `<type>/<name>/v<N>/`, or the script exits 3 with "Run
  `qory artifact pull <type> --version <N>`, then end again." and the line "The --store
  folder lacks <type> version N, the newest version from before the run.". It checks each
  draft at the top of the copy as `end` does, with the base of each type as its stored
  version, never a version of the copy. So a question with a decision only in a version that
  `--run` or a run of `--continues` pushed counts as decided in this run, a draft with the
  files and bytes of the base is unchanged, and any other draft, a pushed one too, is
  checked. It compares `## Track` of a `proposal.md` at the top of the copy with the `track`
  of the `--verdict` body as `end` does, also when `proposal.md` is unchanged. Each entry
  with a draft name is a draft, and one that is no regular file, such as a link, a folder or
  a FIFO, is a finding. A top `questions.json` that is no regular file of at most 256 KB is
  one finding, of the questions draft, also when it is unchanged; a check of another draft
  that reads the questions stops there with no finding. It runs the report check on the
  newest report `<agent>-<n>.md` of each agent of the harness, follows no link to a report,
  and ignores a report of a name that is no agent; a report that cannot be read is a
  finding. A type needs a report of its reviewer when `--run` wrote a version of it, whether
  or not the copy has a draft of it, or when the copy has a changed draft of it whose files
  match no version that a run of `--continues` wrote, by the size and SHA-256 that
  `index.json` lists. A version that an earlier paused run pushed is not checked for its
  reviewer's report, because a continuation does not get the artifact folder of the paused
  session. The reviewers are `proposal-reviewer` for `proposal`, `spec-reviewer` for `spec`
  and `acceptance-criteria`, `decision-reviewer` for `decision-record`, `scenario-reviewer`
  for `demo-scenarios` and `questions-reviewer` for `questions`; `review-comments` needs
  none. These are the default agents of the module's `provides`: a `bind` of a review role
  to another agent is not followed. A `questions.json` that changed while both lists of the
  writer are `none` is a finding, though the workflows then start no questions reviewer. It
  reads no `results.json`, `starts.json`, `end.json` or `points.json` of the copy and no
  file time, runs no program, and counts no check: any finding fails at once. Then it writes
  `points.json` to `--out`, with one point `run_again` for each kind of problem, as `end`
  writes at its third check, at most 20, and exits 1. The point for a missing report of a
  reviewer is "The draft of the spec has no review, because the spec reviewer returned no
  report, and another round starts the spec reviewer again."; in-session `end` writes "The
  spec reviewer returned no report, so the run has none of its work, and another round
  starts the spec reviewer again." `points.json` is the only file it writes. Exit status: 0
  with no finding; 1 with findings and `points.json`; 2 for a missing or wrong argument, an
  empty `--run` included; 3 when an input is missing or unreadable, such as an `index.json`
  of the store that contradicts itself or a verdict file with another verdict; 4 when the
  script crashes, with the fix and the error on stderr. When Node cannot load `checks.cjs`,
  it exits 1 with no `points.json`, so a caller counts exit 1 with no valid `points.json` as
  4. qory at `0e02282` runs no `end --offline`.

The hook runs `checks.cjs end` through an entry file in `modules/core/hooks/`,
which the compose places at `$QORY_HARNESS_HOME/hooks/`. `end-gate.cjs` picks the folder:
`/tmp/qory-artifacts` when `QORY_RUN_ID` is set and the folder exists, else the first
`.qory/artifacts` up to the folder with `.git`. The walk starts at `CLAUDE_PROJECT_DIR`
when it is set, else at the session's working folder, so a session in a subfolder checks
the checkout's folder. Claude Code sets `CLAUDE_PROJECT_DIR` to the project folder, and
Gemini CLI sets it to the session's working folder.
In the session of a hook's agent, when the `inputs.json` of `$QORY_HARNESS_HOME` has the
member `qory.hook_session` with any value, `end-gate.cjs` runs no check and every entry file
lets the session end: qory checks the report of the hook after its agent
exits. `HOOK_SESSION` of `end-gate.cjs` is the name of the member, and the tool guard reads
it from there.
`end-gate.cjs` loads `checks.cjs` and runs its `end` in a separate node process. When
`checks.cjs` throws, at load or while it runs, a missing file included, that process exits 4
and prints the fix first: "Send this error to the harness maintainers: the end check
crashed, so the session ended without checking its drafts and reports.", then the error's
first line and its stack. A crash writes no `points.json`. Without exit 4, node exits 1
for a script that does not load, the status of findings, and the session goes on without
a count of failed checks. Each runtime's entry file turns exit 1 into what that runtime
reads, and lets the session end on any other status. Each fragment is in
`modules/core/settings/`:

| Runtime | Fragment | Event | How the session goes on |
|---|---|---|---|
| Claude Code | `settings/claude/settings.json` | `Stop` | exit 2, findings on stderr |
| Gemini CLI | `settings/gemini/settings.json` | `AfterAgent` | `decision: deny`, `reason` |
| Cursor | `settings/cursor/hooks.json` | `stop` | `followup_message` |
| Copilot CLI | `settings/copilot/hooks.json` | `agentStop` | `decision: block`, `reason` |
| Codex | `settings/codex/config.toml` | `Stop` | exit 2, findings on stderr |

On Claude Code and Codex, an end at the third check prints the findings as
`systemMessage`, which the runtime shows to the user. On Codex, the entry file also prints a
check that failed itself as `systemMessage` and exits 0, because Codex drops stderr on exit
0. On Cursor, the entry file checks only a stop whose `status` is `completed`, so a session
that the user stopped, or that failed, ends with no check.

On Codex, the end check tracks no agent that the session started, so an agent can still run
when the main session ends. Codex 0.167.2 runs no stop hook for a turn of an agent that
ends in an error or is aborted, so a record of running agents could not be kept reliably.

Only Claude Code and Codex are tested: on Claude Code 2.1.319, a `Stop` hook that exits 2
keeps a headless `claude -p` session going. On Codex 0.167.2, a `Stop` hook in
`$CODEX_HOME/config.toml` that exits 2 keeps a `codex exec` turn going, and
`QORY_HARNESS_HOME` reaches the hook. A hook in `$CODEX_HOME` runs only when its hash is
trusted. qory at `0e02282` writes no `trusted_hash` into `config.toml`, and neither qory
nor the Forager commit it pins, `123b34ab`, starts Codex with
`--dangerously-bypass-hook-trust`, so in a run on Codex the hook does not run.
The other three follow their documentation. Cursor's
[hooks page](https://cursor.com/docs/hooks) does not say whether these hooks run in
`cursor-agent`, the Cursor CLI; its [CLI changelog](https://cursor.com/docs/cli/changelog)
lists stop hooks from January 2026. Copilot CLI reads the hook only from `.github/hooks` of
the checkout, which a compose with links writes. OpenCode has no hook that keeps a
headless `opencode run` going, and Amp and Goose render no hooks, so these runtimes end
with no check.

Only `checks.cjs` writes the `.json` files under `.reports/`, the locks
`.reports/starts.json.lock` and `.reports/results.json.lock`, and their `.break` files. On
Claude Code, the settings deny `Edit` of `//tmp/qory-artifacts/.reports/**/*.json`,
`/.qory/artifacts/...` and `./.qory/artifacts/...`, and of `.reports/*.json.lock*` under the
same three folders. A rule that starts with `/` is relative to its settings source: for the
project's `.claude/settings.json` and for the settings that qory passes inline in a run,
that is the folder where the session started; a `./` rule is relative to the current folder
([permissions](https://code.claude.com/docs/en/permissions)). Those rules cover no shell
command, so on Claude Code and on Codex the tool guard, `tool-guard.cjs`, runs
`reports-guard.cjs` for each `Write`, `Edit`, `MultiEdit`, `NotebookEdit`, `apply_patch` and
shell call, with the same rules and deny texts, except that a shell command whose simple
commands are each a read-only command with the options of its list in `READ_ONLY`, and write
no file, reads `.reports/` and passes, as in `ls .reports` or `tail .reports/runs/<n>.log`.
It reads a shell command without the body of a here-document that it reads as text, as `cat
> notes.md <<'EOF'`, and checks the files of a patch that the shell call runs, as
`apply_patch <<'EOF'`, as those of `apply_patch`. On every runtime, `reports-guard.cjs` also
reads each path of a write as the disk resolves it from the working folder of the call, with
each `..` and each link: it denies `.reports/a b/../end.json` whether or not the folder
`.reports/a b/` exists, and a path through more than 40 links or a link loop, with the first
line "Remove the link loop from the path." It matches `.reports`, `.json` and `.lock` as a
disk
that ignores case does, so U+017F (long s) reads as `s` and U+212A (Kelvin sign) as `k`:
`.reportſ/end.json` is `.reports/end.json`. The tool guard does not run `fs.globSync`,
which has no limit on its work: it reads a word after brace expansion, and a word with a
wildcard reaches `.reports` when it can match the `.reports` folder of the artifact folder,
or of `.qory/artifacts/`, or a path below it. On the other three runtimes,
`reports-guard-<runtime>.cjs` runs before each tool call, through `reports-guard.cjs`, and
only in a run. It denies a write, edit or delete of a path under `.reports/` that ends in
`.json` or whose name has `.json.lock`, and a shell command that reaches `.reports` and does
more than run `checks.cjs`. The guard splits the command into words in Node and runs no
shell. A command reaches `.reports` when:


- its text contains `.reports`;
- a word contains `.reports` as the shell reads it: with its quotes and backslashes
  removed, each backslash and the line break after it dropped, each `$'...'` decoded, and
  a `~` at its start read as `HOME`, `~+` as the working folder and `~-` as `OLDPWD`, as in
  `'.rep''orts'` and `$'.\x72eports'`;
- a word with an unquoted `*`, `?`, `[` or `{`, or a folder part of that word, matches a
  path under `.reports`, as in `.rep*`, `.r?ports` and `{.reports,x}`;
- it has `$`, a backtick or `eval`, and also a `.r` with no letter, digit or `_` before
  it, as at the start of a path part. So `d=.rep; cat $d/x` is denied, and
  `grep -n "foo$" src/b.rs` and `cat foo.rs $X` pass. This rule also denies an ordinary
  command, such as `ls $HOME/.rustup`.

`fs.globSync` expands a glob from the working folder of the command, which the hook's
input contains: `cwd`, and on Gemini CLI also `tool_input.dir_path`. A `**` counts as `*`,
as in bash without `globstar`, so no glob walks a whole tree. The guard denies a word with
a glob when `fs.globSync` throws on it, and when the word starts with another `~name`, such
as `~alex`. It denies a word
that starts with `~-` when `OLDPWD` is not set. `fs.globSync` exists from Node 22; on an
older Node, the guard denies each word with a glob. Equal globs share one expansion. The
guard denies a command whose globs need more than 256 different `fs.globSync` calls, match
more than 100,000 paths in all, or take more than 600 ms in all, checked between the calls,
because a hook
that outlasts its timeout lets the call run on Cursor and Copilot CLI. At commit 5c25e957,
62,500
words of `***` took 70 s, one expansion at a time. The second line of the deny names the
limit,
as "The command has more than 256 different globs, and the guard expands at most 256."

The guard counts the patterns that the braces of a glob make before it calls `fs.globSync`,
which cannot be stopped: `{a,b}` is 2, `{1..N}` is N, and nested or adjacent braces
multiply.
It denies a command whose braces make more than 4,096 patterns in all, where a pattern with
`*`, `?` or `[` counts 256 (`f{1..16}*` is at the limit), and a glob with more than 5 parts
that have a glob character, as `*/*/*/*/*/*`. The count of a range `{1..N}` is the
difference
of its numbers, as numbers: zeros before them change nothing, and a step of 0 counts as 1,
so `{000000000000000000000000000000001..0000000000000000000000000000100000}` is 100,000.

`fs.globSync` matches a path part with a regular expression that takes time in the power of
the number of `*` in it, for each name of each folder that it scans. On a name of 254
characters (`a` and then `!`), `*a*c` (2 `*`) takes 0.016 ms, `*a*a*c` (3 `*`) takes 1.0 ms,
`*aa*aa*aa*c` (4 `*`) 0.5 s, and `*a*a*a*a*c` (5 `*`) more than 8 s; on a name of 100
characters,
`*a*a*c` takes 0.06 ms.
So a folder of 12,000 such names takes 12 s with `*a*a*c`, 1,000 of them 1.07 s and 50,000
more
than 25 s, and the hook outlasts its timeout of 10 seconds, which lets the call run on
Cursor and
Copilot CLI. The guard denies a glob with more than 3 `*` in one path part, more than 8 in
all,
more than 16 `*` and `?` in one path part, or more than 32 in all, and a glob with a `(`
after `*`,
`?`, `+`, `@` or `!`, an extended glob, which bash reads from a quoted `(` as text and
`fs.globSync` reads as a group. zsh reads a group in a word as a glob, as in `.(r|x)eports`,
with `|` between its alternatives, and a group at the end of a word can be a qualifier, as
in `.rep*(N)`. The guard reads such a group as braces with one more alternative that is
empty, as `.{r,x,}eports`, so it expands to every name that zsh can match and more.
It counts each pair of braces as its largest alternative,
with
each alternative counted from the text before the braces: `{src/*,lib/*}` and
`{*.ts,*.js,*.md,*.json}` have 1 `*`, and `x{*a,*b}y{*c,*d}*e*` has 4. A `/` inside an
alternative starts a new path part. It denies braces that can put two `*` side by side in
one
expansion, as `*{*,}` (`**` and `*`), `{*,}*`, `*{,}*` and `{*,*}{*,*}` do, with the second
line
"A glob of the command has a brace that can put two * side by side, ...": the guard reads
`**`
as `*`, as bash does without globstar, but `fs.globSync` expands the braces itself and reads
a
path part `**` as a globstar. `ls /*{*,}` made it walk the whole disk, and the hook timeout
of
10 s lets the call run on Cursor and Copilot CLI. A `*` next to a brace with no `*` at its
edge
(`{a,b}*`, `*.{ts,js}`, `{*.ts,*.js}`) is not denied. The guard reads the braces as
minimatch
does, with a `,` and a `}` after `{}` making its `}` text, and denies braces nested more
than
32 deep and more than 4,096 expansions. It denies a glob word of more than 4,096 characters,
and
checks the time before each folder part of a word.

A glob word with a `/` inside braces, as `{src/*,lib/*}` or `{l1/,l2/}*`, has path parts
that
differ between its expansions. The guard expands its braces (at most 16 words for a word
with a
`*`, `?` or `[`, and 4,096 for one with none), and scans each word as a glob, in the
folders that the word reaches, so that `fs.globSync` expands no braces of it. A word with no
`*`, `?`
or `[` is a path, and the guard tests its text for `.reports`. `ls {l1/,l2/,...,l15/}*`,
with 15
links to one folder of 200,000 files, took 14.9 s before the guard denied it, and is denied
in
0.05 s as a folder of 83,334 names or more.

Limits on the number of `*` cannot bound the time of a call that cannot be stopped, so the
guard
bounds it by its input. Before `fs.globSync` runs for a path part with a `*`, `?` or `[`,
the
guard reads the names of the folders that the part scans (the folder of the part for the
first
glob part, else all the folders among the matches of the part before it, at most 2,000,
found by
a check of each match, which takes 0.26 s for 100,000 files), and adds up the work of the
call.
For a part with 2 or more `*` (the most that any alternative has), each name costs 3
microseconds and `length^stars` times 0.5 ns for 2 `*` or 0.08 ns for 3 `*`, for each
alternative of the braces of the part. For a part with fewer, each name costs 2.2
microseconds
and 0.6 microseconds for each alternative after the first. The constants are 5 to 100 % more
than the times measured at load 12 (`*` in 50,000 names 107 ms, 17 alternatives followed by
`*`
520 ms). A call whose sum passes 250 ms, which took under 500 ms at load 30, is denied, so
is a
part with 3 `*` whose folders have more than 20,000 names, and so is a folder of 83,334
names or
more. The second line of the deny starts with "Use a narrower glob:". The guard checks
the time of all the calls of one command, 600 ms in all, between the calls, so that each
word of
a `/` inside braces is one call; a call that runs on is stopped by the limit of the child
process (below). `ls {a..p}*` in
50,000 names took 0.67 s and is denied in 0.04 s; `*`, `.r*`, `*/*.json`, `a*c`, `f*` and
`a*b*c` pass in a folder of 50,000 short names, and `*` in 12,000 names of 254 characters.

A glob with a backslash and a `*`, `?` or `[` is denied, with the second
line "Remove the backslash before the glob character, or write the path without a glob:
...".
`fs.globSync` reads a backslash as a path separator, and the guard reads `\*` as text:
`ls \*\*\*\*\*\*\*\*\*\*` (10 times a backslash and a star) walked the whole disk and
never returned, and 76 of the patterns of 6 characters of `\ { } , * a` do. A word with a
backslash and none of `*`, `?` and `[` passes: `a\b` is a file name, and `echo a\{b,c}` and
`ls {x,y}\` are words of braces only, which never reach `fs.globSync`, so the rules for
`.reports` decide them; bash reads `\{` as text, so `.rep\{orts,y}/x.json` is the name
`.rep{orts,y}/x.json`. The count of the braces
reads them as minimatch does, so that `{a}2,}` repeated is counted: each repeat doubles the
words that `fs.globSync` makes, where a count that skips the `2,}` read 1; 30 repeats
followed
by `*` stalled the guard. The count is the larger of the two readings. The guard tests every
word that the braces of a glob make, up to 16 words for a glob with a wildcard and 4,096 for
one with none, for `.reports`: `mkdir -p .{rep,x}orts` and `echo x > {.reports,y}/x.json`
are
denied where the folder is not there. A first path part that can be empty, as `{*,}` in
`{*,}/*/*/*/*`, makes a relative and an absolute word, and the guard scans each as one glob,
the absolute word from `/`; 9 words of this kind pass the limit of 4,096.

The calls of `fs.globSync` for the globs of one command, those with a `*`, `?` or `[`, run
in
one child process of Node (`node -e`) that `spawnSync` kills with SIGKILL after 2.5 s for
all
the globs of the command, because no check of the input can promise that a call that cannot
be stopped returns. The caps above (backslash, braces, stars, depth, units, length) run for
a word with a
wildcard inside the child, so a command that one of them denies starts a child first, for 37
to
40 ms; a word of braces only, with no `*`, `?` or `[`, is checked in the guard's own
process, and
a command with only such words, or with no glob, starts no child. When the child is killed
or cannot start, exits with a code
other than 0, prints text that is no JSON, a deny that is no text, or more than 1 MiB, the
guard denies the call with the second line "Use a narrower glob: the globs of the command
did
not finish in 2,500 ms, or could not run, and the guard blocks the call." A hook has 10 s.
All the children
of one hook process share one deadline, 2.5 s after the first call of the guard: each child
has
the time that is left, and a call that begins when none is left is denied with the same
line.
Copilot CLI calls the guard once for each string argument of `write_bash` and
`write_powershell`,
and 250 arguments of `ls *.txt`, one child each, took more than 10 s before the deadline was
shared;
they are denied in 2.5 s now. The in-process work of those calls is bounded too: from 8 s
after the start of the hook process, the guard denies each further call, without reading it,
with the first line "Send fewer or smaller arguments in one tool call." (14,000 arguments of
4,096 brace words each, and a deny argument last, took more than 10 s before). One hook
process also denies a call that takes the text of its arguments past 8 MiB (8 * 1024 * 1024,
summed over all the calls of the hook: the length of each string, nested ones included, the
length of each key plus 16 for each entry of an object, 8 for each item of an array whatever
the item is, and the length of the working folder). The sum is a measure of the work of the
guard and not an exact count of characters: 4,000,000 entries of `"<base36>":""` in the
arguments of a Gemini CLI write took 9.4 s before the keys and entries counted. The guard
adds up lengths only, before it reads any text, whatever the text is: a call of 80 MB
(Cursor) or a field of 40 MB before a `.reports` write (Copilot CLI) ran past the 10 s of
the hook although the 8 s clock was read before the call. The second line of the deny is
"The arguments of this call are more than 8 MiB of text, and ...", and the first line is the
one of the 8 s deny. This covers writes too. In a run, the reports guard of Gemini CLI,
Cursor and Copilot CLI and the tool guard of Claude Code and Codex also deny an input of
more than 16 MiB on stdin, before they parse it or resolve a path from it, with the first
line of the 8 s deny and the second line "The input of this call is more than 16 MiB, and
the guard of .reports/ does not read that much in the 10 seconds of its hook, so it blocks
the call." A child process, started without NODE_OPTIONS in its environment (as the child of
the glob check is), reads stdin in chunks and stops at 16 MiB + 1 byte, so the memory stays
near 16 MiB, and the parent kills it at 8 s after the start of the hook process: a writer
that sends little or nothing and does not end its input gets the 8 s deny, not the kill of
the runtime at 10 s. The child is one more process start for each hook in a run. The three
reports guards also deny an input that is not a JSON object (text that is not JSON, an empty
input, an array), with the lines "Send the call again." and "The guard of .reports/ could
not read the input of this call, and blocks it." (the tool guard already denied it). Outside
a run, the size is not limited and such an input lets the call run, as before. The deadlines
and the 600 ms budget use a monotonic clock (`performance.now()`), so a step of the system
clock changes none of them. Gemini CLI and Cursor call the guard once, and `tool-guard.cjs`
(Claude Code and Codex) expands no glob and starts no child. The child
costs 37 to 40 ms to start at load 41: `ls *.ts` takes 40 ms with the child and under 1 ms
without it, and `a*b*c`, `*.txt` and `*` in a folder of 50,000 names take 177, 209 and 196
ms with
it, and 140, 134 and 148 ms without it. The child needs a POSIX system.

The environment variable `QORY_REPORTS_GUARD_TEST` is a JSON object for the checks of the
guard, with 3 fields: `globMs` (a lower limit for the child), `stall` (a text in a word that
makes
the child never return) and `fail` (a child that exits, prints bad JSON, a deny that is no
text,
or 2 MiB). Each field can only lower the limit or deny a call, and the guard reads no other
field. A file of the workspace can reach the environment of a hook (Gemini CLI 0.68.0 loads
`.env` into its environment, and the guard does not deny a write to it), so no field turns
off a
check: `{"noCaps":true}` and any other field change nothing. The options `noCaps` (no early
deny
of backslashes and braces, so that only the limit of the child decides), `waitMs` (a limit
for
the time of all the calls instead of 600 ms) and `inline` (no child) belong to `decide`, and
the
entry files build their call from fixed fields, so no entry file sets them. The checks reach
the wrappers with these options through a copy of the hooks that the check patches. The
600 ms limit counts from the start of the child's work, so the 40 ms to start the child do not
count;
it is wall time, which a loaded machine can pass for a folder of 50,000 names.

To tell whether the first word of a command is a copy of `checks.cjs`, the guard reads that
file only when it is a regular file of the size of `checks.cjs`, and then at most that size
and one byte. It opens the file without blocking and reads the type and size from the open
file, not from the path, because a FIFO renamed over the path after the stat would block the
open. `/dev/zero` as the first word made the hook grow to 44.8 GB, and a FIFO would
block it. A command whose first word is a path to a device, a pipe or a socket is denied
with the first line "Start the command with a program or a script, not a device, pipe or
socket." and the word on the second line. A file of another size, a folder and a path that
is not there are decided by the other rules of the guard. A first word that the shell
expands runs no `checks.cjs` alone: one with a `$` other than `$QORY_HARNESS_HOME` at its
start, a backtick, a glob character, a brace, a parenthesis, a backslash or a quote inside
it. The guard reads the path as written, and the shell can make another path of it, as a
folder named `${x:=a}` shows. Neither does a command whose other words set a variable, run
arithmetic or have a parenthesis, as `${NODE_OPTIONS:=...}`, `$[x]` and the `=(ls)` or
`*(e:ls:)` of zsh, which runs `ls`, can, since that can change what `node` runs. A word
`${NAME}` passes, and so does text that quotes keep from the shell: a `${` or `$[` in single
quotes, and a parenthesis in quotes or after a backslash, as in `".reports/a (1).md"`.

The first line of a deny for the last three cases is "Leave .reports/ to checks.cjs, and
name other files with no `$`, backtick, eval or glob." The second line contains the part of
the command that reaches `.reports`. A command still reaches the folder past the guard
through a variable built without `.r`, or with a `.r` after a letter, digit or `_`, as in
`d=x.rep; cat ${d#x}orts/starts.json`, `shopt -s dotglob`, `find` or `cp -r` of the parent
folder, a glob after a `cd` in the command, `python -c`, or a script that it writes to a
file and then runs. A first word that is a byte copy of `checks.cjs` counts as the checks
tool, although `checks.cjs` loads files next to it, so a copy of the whole folder with an
edited file runs. A shell command that writes through an existing link to `.reports` is not
followed to the target: the write tools follow links, the shell kind does not. A path with
backslash separators is read as POSIX, so `art\.reports\x.json` is one name, which a tool of
Windows reads as a path under `.reports`. The guard reads a `}2,}` after a group of braces
differently from bash in about 1 % of 5,000 random strings; the words that bash makes there
are
`.reports/` followed by text that does not end in `.json` or contain `.json.lock`. A
backslash at the end of a word or of the command is dropped by the shell, so
`mkdir .reports\`, `echo x > .reports\` and `mkdir -p {.reports,y}\` make the folder or file
`.reports`, and the guard reads them as `.reports`; `ls {x,y}\` and `echo a\{b,c}` pass. A
glob `a\{b,c}*` is expanded by `fs.globSync` as `a{b,c}*`, with more words than bash makes,
and matches no ledger file. Each hook has
a timeout of 10 seconds. A hook that runs past its timeout
lets the call run on Cursor and on Copilot CLI
([Cursor](https://cursor.com/docs/agent/hooks),
[Copilot CLI](https://docs.github.com/en/copilot/reference/hooks-reference)). Of a hook that
fails, the pages say this. Cursor: a crash and an exit code other than 0 and 2 let the call
run
unless `failClosed` is true, and exit code 2 blocks it. Gemini CLI: an exit code other than
0
and 2 is a warning, and the CLI continues ([hooks](https://geminicli.com/docs/hooks/)).
Copilot CLI: a command hook of `preToolUse` that errors denies the call, with "Denied by
preToolUse hook (hook errored)". Each entry file of Gemini CLI, Cursor and Copilot CLI calls
`safeDecide`, and when `decide` throws it prints the deny of its runtime, and exits with the
code that blocks there: 2 on Cursor. A crash outside `decide`, such as running out of memory
or an error before `safeDecide`, is outside what the entry file can catch. On Cursor, the
guard never prints `allow`, for the reason in the paragraph after the list of hooks. The
hooks:

- Gemini CLI: the `BeforeTool` hook, for `write_file`, `replace` and `run_shell_command`.
  It denies with `decision: deny` and `reason`.
- Cursor: the `preToolUse` hook for `Write` and `Delete`, and the `beforeShellExecution`
  hook for a command that the guard can deny: one with `.r`, `.env`, `*`, `?`, `[`, `{`,
  `(`, `$`, a backtick, a quote, a backslash, `~` or `eval`. The `(` is there for a group
  of zsh, as in `cat .(r|x)eports/starts.json`. So an ordinary command, such as
  `ls -la`, starts no hook. It denies with `permission: deny` and exit code 2.
- Copilot CLI: the `preToolUse` hook, for `create`, `edit`, `apply_patch`,
  `str_replace_editor`, `bash` and `powershell`, and for `write_bash` and
  `write_powershell`, which type text into a running shell. It denies with
  `permissionDecision: deny` and `permissionDecisionReason`.

On a call that the guard does not deny, the Cursor entry file prints nothing and exits 0. It
never prints `permission: allow`, because
[Cursor's hooks page](https://cursor.com/docs/agent/hooks) does not say whether `allow`
skips Cursor's approval prompt and allowlist. The same page states that exit code 2 blocks
the call, and that a hook that fails, with no output among the failures, lets the call run
unless `failClosed` is true. The hooks leave `failClosed` off, so a pass runs the call.
Copilot CLI documents no argument names for `create`, `edit`, `apply_patch`, `write_bash`
and `write_powershell`. So the guard reads every argument of a write except the text that
the tool writes, and checks each string argument of `write_bash` and `write_powershell` as
a shell command.

Gemini CLI removes from a hook's environment each variable that is not on an allow list when
`GITHUB_SHA` is set or `SURFACE` is `Github`
([configuration](https://geminicli.com/docs/reference/configuration)). So
`settings/gemini/settings.json` adds to `security.environmentVariableRedaction.allowed` the
variables that the hooks, `checks.cjs` and qory read in a run: `QORY_RUN_ID`,
`QORY_RUN_API`, `QORY_SESSION`, `QORY_HARNESS_HOME`, and `HTTP_PROXY`, `HTTPS_PROXY` and
`NO_PROXY` in both cases, through which qory reaches the gateway. Gemini CLI passes `PATH`
and `HOME` by default.

Each of the 13 hook commands in `modules/core/settings/` starts `node` through
`/usr/bin/env` with `-u` for `NODE_OPTIONS`, `NODE_PATH`, `LD_PRELOAD`, `LD_AUDIT`,
`LD_LIBRARY_PATH`, `NODE_COMPILE_CACHE` and `OPENSSL_CONF`, on Claude Code, Codex, Gemini
CLI, Cursor and Copilot CLI. A variable that a session or a `.env` file sets then loads no
preload, no library from another folder and no cached code into `node`. `OPENSSL_CONF` is
on the list because `node` reads the file in it, and an engine path in that file loads a
library before the hook script runs. The path is absolute, so that no `env` earlier in
`PATH` replaces it. On macOS with System Integrity Protection on, `/usr/bin/env` also drops
`DYLD_INSERT_LIBRARIES` and `DYLD_LIBRARY_PATH` before it starts its command; that was
checked on Darwin 25.6 with both set. So the `-u` list has no `DYLD_` name, and the `LD_`
names are the ones that Linux reads. The shell that starts `/usr/bin/env` still reads the
`DYLD_` names: System Integrity Protection does not cover a shell outside the system
folders, such as `/opt/homebrew/bin/bash`.

The tool guard command of Claude Code and Codex starts with `case "$QORY_RUN_ID" in '') ;;`,
and its fallback runs in `/usr/bin/env -i /bin/sh -c '...'`. bash runs a function of the
environment, such as `BASH_FUNC_echo%%`, in place of a command that has no `/` in its name,
and such a function in place of `[` could skip the guard. A reserved word such as `case`,
and a program named by its path, are never replaced. `scripts/hook-commands.js` fails a
hook command that names a program without a path outside such a fallback, also after a
variable setting, as in `X=/a echo`.

On a Linux host where `node` needs `LD_LIBRARY_PATH` to start, the hooks stop, and on Claude
Code and Codex every tool call in a run is then blocked.

A shell and the loader read some variables in the shell's process, before or while it runs
its command, so `/usr/bin/env -u` clears them only for `node`, not for the shell:

- bash runs the file in `BASH_ENV`, and sh can run the file in `ENV`.
- `SHELLOPTS` and `BASHOPTS` turn on shell options at the start. With `SHELLOPTS=xtrace`,
  bash expands `PS4` before each command, so a `$(...)` in `PS4` runs.
- On Linux, the loader loads the library in `LD_PRELOAD` or `LD_AUDIT` into bash, and again
  into `/usr/bin/env`. `LD_LIBRARY_PATH` contains folders, and a library in one of them
  replaces a library that bash or `env` loads. `GCONV_PATH` contains folders of glibc
  modules, and glibc loads a module from them when a program calls `iconv_open`.
- On macOS, the loader reads the `DYLD_` names when a shell outside the system folders
  starts. `DYLD_INSERT_LIBRARIES`, `DYLD_LIBRARY_PATH`, `DYLD_FRAMEWORK_PATH`,
  `DYLD_FALLBACK_LIBRARY_PATH`, `DYLD_FALLBACK_FRAMEWORK_PATH`, `DYLD_IMAGE_SUFFIX`,
  `DYLD_VERSIONED_LIBRARY_PATH` and `DYLD_VERSIONED_FRAMEWORK_PATH` load a library from
  another folder, or a file with a suffix in place of a library, into that shell.
  `DYLD_SHARED_REGION`, `DYLD_SHARED_CACHE_DIR`, `DYLD_ROOT_PATH` and `DYLD_OVERLAY_PATH`
  replace the shared cache or the root folder of the loader. `DYLD_PRINT_TO_FILE` writes a
  file at the path in it. `DYLD_CLOSURE_DIR` names a folder of the start data of the
  loader, `DYLD_FORCE_PLATFORM` changes the platform that the loader reads, and
  `DYLD_SKIP_MAIN` keeps the loader from starting the program. The effects of
  `DYLD_ROOT_PATH`, `DYLD_OVERLAY_PATH`, `DYLD_CLOSURE_DIR`, `DYLD_FORCE_PLATFORM` and
  `DYLD_SKIP_MAIN` are read from their names in `/usr/lib/dyld` and were not tested.

Gemini CLI 0.68.0 starts each hook as `bash -c <command>`, with the first `bash` on `PATH`
and the environment of Gemini CLI. Gemini CLI loads one `.env` file into that environment.
It walks up from the working folder to the home folder, and in each folder it takes
`.gemini/.env` before `.env`. On a real Gemini CLI 0.68.0, a `BASH_ENV` line in
`.gemini/.env` ran its script before a hook command. So `settings/gemini/settings.json` does
two things:

- It sets 25 names to `""` in `env` of each hook: `BASH_ENV`, `ENV`, `SHELLOPTS`,
  `BASHOPTS`, `PS4`, `LD_PRELOAD`, `LD_AUDIT`, `LD_LIBRARY_PATH`, `GCONV_PATH` and the 16
  `DYLD_` names. A test on Linux starts each hook with that `env`; it skips on macOS.
  Claude Code, Codex, Cursor and Copilot CLI have no `env` field for a hook, so on those
  runtimes these names reach the shell of a hook as the session sets them.
  Gemini CLI 0.68.0 adds that field to the environment of the hook after the other
  variables. bash reads no file for an empty `BASH_ENV`, and turns on no option for an empty
  `SHELLOPTS` or `BASHOPTS`. With bash 5.3.15 on macOS, on 2026-11-25, when this setting was
  added, `bash -c true` with `SHELLOPTS=xtrace` and a `$(echo ran >> FILE)` in `PS4` wrote
  to `FILE`, and with both set to `""` it did not write `FILE`. On 2026-11-25,
  `/opt/homebrew/bin/bash` 5.3.15 ran a command with the 21 names of this list other than
  `GCONV_PATH` set to `""`. The empty `LD_` names and `GCONV_PATH` were not tested on
  Linux. The hooks reference of Gemini CLI does not list the field `env`; it is read from
  the source of 0.68.0.
- It lists `NODE_OPTIONS`, `NODE_PATH`, `LD_PRELOAD`, `LD_AUDIT`, `BASH_ENV` and `ENV` in
  `advanced.excludedEnvVars`, so that Gemini CLI does not load them from a project `.env`.
  Gemini CLI applies the list to a project `.env` only, not to `.gemini/.env`. With the list
  set and no `env` field, a `BASH_ENV` line in `.gemini/.env` still ran its script before
  the hook.

The guard denies a write to a file named `.env`, which includes `.gemini/.env`. For the
write tools it reads paths with the rules of `.reports/`: links, `..` and patch headers. It
denies a shell command in which a word is `.env`, or becomes `.env` after the shell removes
quotes and backslashes. `.env.example`, `.envrc` and `.venv` pass. The guards of Gemini CLI,
Cursor and Copilot CLI read the headers of a unified diff. The Codex tool guard reads only
the Codex headers, because Codex rejects a unified diff and writes nothing.

A command still reaches `.env` past the guard through a glob or braces such as `.en?` and
`.en{v,}`, a variable, or `python -c`. A script that it writes and then runs does the same.
A command that applies a diff from a file, such as `git apply fix.diff` or `patch`, has no
`.env` in its text, as with a glob. The heredoc form is denied. In a run on Claude Code and
Codex, a command of read-only programs is not read, as for `.reports/`, so `cat .env` passes
there.

By design, as for `.reports/`, the shell rule on all five runtimes also denies a command
with the word `.env` as text, such as a commit message. It also denies a folder named
`.env`. So `echo .env >> .gitignore` and `printf '.env\n' >> .gitignore` are denied. A patch
or a write tool adds the line `.env` to `.gitignore`: the guard reads only the file headers
of a patch, and the text that a write tool writes is no path.

The test of the real Gemini CLI runs when `gemini` is on `PATH`, and fails when its version
is not 0.68.0, because the field `env` is read from the source of that version. CI has no
`gemini`, so it skips that test.

Each fact of a runtime that the guard and the step limit read is in the runtime adapter
`modules/core/hooks/runtime-<runtime>.cjs`: the hook events, the tool names and their input
keys, the folder and the session of a call, the agent fields, the working folder, the deny
that the runtime reads, the tools of a reviewer session and the shell of the hook commands.
The runtime adapters of Claude Code and Codex take the reader of calls, the step events, the
tool tables and the deny from `tool-calls.cjs`, which both runtimes share.
`tool-guard-<runtime>.cjs` and `end-gate-<runtime>.cjs` pass the runtime adapter to
`tool-guard.cjs` and `step-limit.cjs`, which have no branch on a runtime, read no field of
the hook's input and have no table of tools. `tool-guard.cjs` lists the members of a runtime
adapter above its function `run`. To add a runtime to the guard, add its runtime adapter,
its entry files and its settings `settings/<runtime>/<file>`. The shared code knows the step
models `batch` and `request`, so a runtime with another step model needs a change of the
shared code. Some texts and checks of the shared code still name Claude Code and Codex or
their tools, on every runtime, and `tool-guard.cjs` lists them as a shortcut above `run`:

- the deny for a run with no working folder, the deny for a reviewer with no report name,
  and the deny of an agent in the background, which names `run_in_background`;
- the denies that name the tools Write and `apply_patch`, or Read, Grep and Glob: those of
  the report of a reviewer or a hook session, of an agent whose writes the guard confines,
  of a tool that a reviewer session denies, and of a reviewer of a step;
- the `.claude` folder of the working folder, which a reviewer's report path must not reach;
- the reader of an `apply_patch` patch in every shell command;
- `reports-guard.cjs`, which gets the input of a call and skips the input keys of named
  tools, and `end-gate.cjs`, which reads `CLAUDE_PROJECT_DIR`.

Changing them changes the denies, so they stay as they are. The runtime adapters of Claude
Code and Codex list the tool names and the step events of both runtimes, so the guard
decides a call or a step event of the other runtime as it did before the runtime adapters.

`scripts/runtime-adapters.test.js` runs 12 rules on each runtime adapter with an entry file
`tool-guard-<runtime>.cjs`, through that entry file and the inputs in `fixtures` of the
runtime adapter:

1. After 12 steps that write nothing, every call of an agent but a write is denied. The
   main session and an agent whose `tools` key lists no write tool are exempt.
2. A step that writes sets the count back to 0, and a write that the guard denies does not.
3. Each agent of each session has its count.
4. The step event counts the writes of a step by the step model: `batch` from the calls that
   the step end lists, `request` from the calls whose call event ran.
5. A write and a shell command of a locked file are denied, by its path from the folder of
   the call.
6. A write and a shell command of `.qory/build/`, and a write of `.reports/*.json`, are
   denied.
7. A write below a harness home that lies in the working folder is denied.
8. The main session writes in the artifact folder only.
9. An agent whose type ends in `-reviewer` writes no file, and a reviewer session allows
   only the tools of a reviewer.
10. A reviewer of a step writes only its report in `.step-reports/`.
11. An agent started in the background is denied.
12. A guard that throws denies the call with the error.

Each rule has a call that it lets run and a call that it denies, and each run checks that
the entry file prints what `deny` or `pass` of the runtime adapter returns. The hook process
runs in a folder other than the working folder and the folder of the call, unless the
runtime adapter reads the working folder from it. For each rule, the suite writes variants
of the runtime adapter into the harness home of the run that break the facts the rule reads,
such as `agent` returning null for every call or `session` one id for every session, and
checks that the rule fails on each. A rule or variant that reads a fact which a runtime does
not have is skipped on its runtime adapter: rule 11 on Codex, which starts no agent in the
background; a variant whose call ids change between a call and the end of its step, on the
step model `request`, which reads no id; a variant with no `writingTools`, on a runtime
adapter that has none; and a variant whose working folder is the folder of the hook
process, on a runtime adapter that reads it from there. The suite also checks that a
runtime adapter exports every member that the shared code reads and no other. A new runtime
adapter needs a new case only for a fact that no rule reads. `runtime-gemini.cjs` has only
`hookShell`: on Gemini CLI, Cursor and Copilot CLI the hooks run
`reports-guard-<runtime>.cjs` and `end-gate-<runtime>.cjs`, which read no runtime adapter.

In a run, a guard runs before each tool call: `tool-guard-claude.cjs` on Claude Code and
`tool-guard-codex.cjs` on Codex, through `tool-guard.cjs`. The `PreToolUse` hooks of
`settings/claude/settings.json` and `settings/codex/config.toml` match every tool (`*`),
because the step limit of `step-limit.cjs` reads every call. Each call costs about 30 ms,
the start of `node`: on a Mac with Node 24, a call that the guard lets run took 30.5 ms, and
`node -e 0` 27.4 ms. Codex writes `apply_patch` and `Bash` into the hook's input for its
write and shell tools. Both entry files deny a call with
`permissionDecision: deny` on stdout, and the runtime sends the reason to the model as the
tool's error. The first line of each reason starts with what to do. The guard denies:

- an agent in the background, on Claude Code: an `Agent` or `Task` call with
  `run_in_background` set to true. An `Agent` call with no `run_in_background` passes.
  Codex starts each agent with `spawn_agent`, which returns the agent's id at once and has
  no key for the foreground, so the guard lets `spawn_agent` run. With
  `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` set to `1`, as the settings of
  `software-factory` set it, Claude Code offers no such key.
- a write to a path under `.qory/build/`, where the step limit keeps the step counts. The
  build ledger is not there: its copy is `.reports/build-ledger.json`.
- a `chmod`, `chown`, `chgrp` or `chflags` of a path in `.qory/` or of a folder above it,
  also through a glob such as `.qory/b*/steps`, and any such command whose text contains
  `.qory`, so that an agent cannot stop the step limit from writing its counts.
- a write to a file that the lock lists. The guard reads the lock with the reader of
  `checks.cjs lock --verify`, so in a run it pulls the lock that counts before each write
  below the working folder, and before each shell command that writes. So a lock that a
  step stores during the session counts from the next write on. A stack with no type with
  a lock, or with no version of the lock that counts, locks no file. When the lock cannot
  be read, the guard denies each write below the working folder, with the reason of the
  reader.
- a write from the main session outside the artifact folder. On Claude Code and on Codex,
  the input of a call from an agent has `agent_id` and `agent_type`, and the input of a call
  from the main session has neither. The main session writes `points.json` and the other
  files of the artifact folder, except in a session of a reviewer of a change: when the
  `inputs.json` that qory writes at `$QORY_HARNESS_HOME`, a regular file of at most 1 MB,
  has the member `qory.review`, the main session writes at one path, `qory.review.report`,
  with a `Write` or an `apply_patch` that adds that one file (the accepted forms follow),
  and no other file, the artifact folder included. It may write that path again, which
  overwrites the file. A `qory.review.report` that is no report path, so that the session
  writes no file, is one that is not absolute, has a `.` or `..` part, a double or trailing
  slash or a NUL, or has more than 4096 characters. The path also counts only when it is
  read through the links of the folders above it with no `..` after a folder that does not
  exist, when no link, folder or file with more than one link is at the path, and when it
  lies neither below `.git` nor below `.claude` of the working folder. The compare ignores
  case on a disk that ignores case. The guard denies the write tools (`Write`, `Edit`,
  `MultiEdit`, `NotebookEdit` and `apply_patch`) of an agent, the report path included, when
  its type ends in `-reviewer`, in any session but a review session, and when it runs in a
  session of a reviewer, whatever its type: only the main session of a reviewer writes the
  report. The exception is a step's report: outside a session of `qory.review`,
  `qory.review_session` or `qory.hook_session`, the agents `check-reviewer` and
  `plan-reviewer` (`harness:<name>` on Claude Code, a role of the composed home on Codex)
  write `.step-reports/<name>/<sha256>.json` of the artifact folder and no other file, with
  a `Write` or an `apply_patch` that adds it, through no link and no `..`. Any other write
  of one of them gets "Write only .step-reports/<agent name>/<sha256>.json in the artifact
  folder, with Write." Every other agent and the main session get "Leave .step-reports/ to
  check-reviewer and plan-reviewer." for a write whose path, after links and `..`, has a
  folder `.step-reports` in any letter case. So does a shell command of any agent or of the
  main session that writes there, or that has that folder in its text or in a word, other
  than read-only commands and `checks.cjs` alone. With the artifact folder
  `/tmp/qory-artifacts`, a copy or a move of a named file into a folder above it, such as
  `mv a /tmp`, passes. As for `.reports/`, a copy or a move into such a folder is denied
  when a source has the name of the folder below it, as in `cp -R qory-artifacts /tmp`, is
  vague, as in `"$f"`, or ends with `/` or `/.`, as in `cp -R stage/. /tmp`, and so are
  `cp -rT` and a copy that writes each source by its path below the destination:
  `cp --parents`, also as `--path` or a prefix of either from `--pa`, and `rsync -R`,
  `--relative` or `--files-from`, which implies `-R`. So is a move or a removal of such a
  folder. A glob reaches the folder through a link to the artifact folder, as in
  `rm -rf link/.step*`, and through a link that a wildcard matches, as in
  `cp x lin?/.step-report?/`. A copy or a move reads by its form, not by the name of its
  program: a table in the guard lists each form, its options with a value and its option
  for the destination, and the other names of a program, such as `gcp`, `gmv` and
  `ginstall` of a Homebrew install of GNU coreutils. So `ditto stage /tmp`, which copies the
  contents of a folder, is denied, and so are a copy of `.` or `..`, as in `cp -R . /tmp`,
  `-t` in a combined option, as in `cp -Rt /tmp stage/.`, a copy after `2>&1`, as in
  `cp -R src/. /x 2>&1 /tmp`, and a copy or a move of the sources that `find -exec`,
  `xargs` or `parallel` add, as in `find src -exec cp -R {} /tmp \;`. A move of a named file
  passes in `if` or `while`, before a comment, with a quoted redirect file, in `sh -c` and
  as `git mv`, as in `if mv a /tmp; then ...; fi`. A move with an option after a source, as
  in `mv a /tmp -f`, counts as a move of each word, since the `mv` of macOS reads that
  option as a source. A long option takes the next word as its value only by its whole name,
  or, for the GNU tools, by a start of it that no option without a value shares: so
  `rsync -a --partial src/ /tmp` is a copy of `src/`, as `--partial` is no `--partial-dir`,
  and so is `install --strip a /tmp`. `-S` of `install` takes a value on GNU and none on
  BSD, so the guard reads the word after it as a path too. `xargs`, `parallel` and their
  other names in the table, as `gxargs`, add sources. A `;` after two backslashes, as in
  `echo a\\; cp ...`, ends the command, since the first backslash escapes the second. The
  guard reads a shell command as it does for `.reports/`, so a script that a later call runs
  still reaches the folder, and so does an archive that `tar`, `unzip` or `ditto` extracts
  into the artifact folder. On Gemini CLI, Cursor and Copilot CLI no guard protects
  `.step-reports`, so any agent can write a report there.
  Outside a reviewer session the guard does not apply the read-only shell rule of a
  reviewer session to a `-reviewer` agent; its shell is limited only by the other rules of
  the guard. An agent of any other type in a session that is no reviewer's writes as it does
  outside a review. The main session of a reviewer starts no agent (`Agent`, `Task` and
  `spawn_agent`, also for an agent of that session). In any session, an agent whose type
  ends in `-reviewer`, or whose file has a `writes` key, starts no agent either, with
  "Start no agent: report in your text what an agent would do.": the guard limits the files
  that it writes, and an agent that it starts would have no such limit.
  An agent whose file under `modules/<module>/agents/` has a `writes` key writes only the
  files that the key lists, each a path below the artifact folder, as
  `writes: walkthrough.md` of `walkthrough-writer`. The guard finds the file by the agent
  type, `harness:<name>` on Claude Code or a role of the composed home on Codex, so an agent
  of the project with the same name has no such limit. Write, Edit, MultiEdit and
  apply_patch of a listed file pass. A write of another file, or through a link, or of a
  file with a second hard link, gets "Write only <files> in the artifact folder, with Write
  or apply_patch.", and a shell command that is no read, `apply_patch` in the shell of Codex
  too, gets "Run only read commands, such as cat or ls, and write <files> with Write or
  apply_patch." When the files make that first line longer than 100 characters, it says
  "Write only the files that your agent file lists under writes, with Write or apply_patch."
  or "Run only read commands, and write the files under writes with Write or apply_patch.",
  and the next line lists the files. The key lists names, not globs: a `*` in it is a name
  with a `*`. A `#` ends the value, as a comment does in YAML, so a name cannot have one. A
  key with a path that starts with `/` or has an empty, `.` or `..` part lists no file. The
  guard reads the key where the step limit reads the tools: in the home, or outside the
  working folder, as the module source of a linked compose, and not in a module source in
  the working folder outside the home (see the step limit below). The tool guard reads the
  names of these rules as a disk that ignores case does, as `reports-guard.cjs` does, so
  `.ſtep-reports` is `.step-reports` on such a disk. A `?` or a `[...]` matches one letter
  as the shell reads the name, so `caf?.ts` matches `café.ts` and `stra?e.ts` matches
  `straße.ts`, in either form of the `é`.
  In a reviewer session, the main session
  and each agent deny by default. They may use only: the tools `Read`, `Grep`, `Glob` and
  `Skill`; the planning tools `TodoWrite` and `update_plan`, which change no file and run no
  program; the one report write; on Codex, the three tools of the qory review server,
  `mcp__qory_review__read_file`, `mcp__qory_review__list_directory` and
  `mcp__qory_review__search_in_files`, by these exact names; and a shell that only reads.
  The guard denies each other tool, such as `Edit`, `MultiEdit`, `NotebookEdit`, `WebFetch`,
  `WebSearch`, `LS`, `NotebookRead`, `ExitPlanMode`, each other `mcp__*` name, each `mcp__*`
  name on Claude Code, `exec_command`, `shell` and a tool name that it does not know. In a
  session that is no reviewer's, the guard allows an unknown tool name and each `mcp__*`
  name. The three names are the constant `REVIEW_MCP` in `runtime-codex.cjs`. They follow
  the source of Codex rust-v0.169.0, where `tool_name` is
  `mcp__`, the server id and the tool name joined by `__`, with each character outside
  `A-Za-z0-9_` replaced by `_`. They were not run against Codex 0.169.0. A deny is two or
  more lines: the first is the fix, and for a shell command the second is `Refused: ` and
  the word or command that the guard refused. The shell reaches the guard as `Bash`, also on
  Codex. It is allowed when the command is plain words: commands that `|`, `||`, `&&`, `;`
  or a line feed separate, each one from the options list in this paragraph, with only the
  options that the list gives for it. A word that starts with `-` and is not in the list is
  denied at any place: in a cluster such as `-nO`, after `--` and as the value of an option.
  A command with no word, as an empty one, runs nothing and is allowed. The options, by
  command (a letter is a short option; a long option with `=` takes a value after `=` or as
  the next word): `cat` `-n -b -s -A -E -T -v`; `head` `-q -v`, `-<number>`, `-n <number>`
  and `-c <number>`; `tail` the same, and a word that starts with `+` is denied, as are
  `-f`, `-F`, `--follow`, `--pid` and `--retry`; `ls` `-l -a -A -1 -R -h -d -t -r -S -F -p`;
  `wc` `-l -w -c -m`; `grep` `-n -i -v -w -x -F -E -r -R -l -L -c -o -H -h -s`, `-e`, `-A`,
  `-B` and `-C` with a value, and `--include=` and `--exclude=`; `rg` `-i -n -N -S -s -F -w
  -x -c -l -o -v -H -I -q`, `-e -g -t -T -m -A -B -C` with a value, the long options
  `--files`, `--hidden`, `--no-ignore`, `--files-with-matches`, `--count`, `--line-number`,
  `--no-line-number`, `--ignore-case`, `--smart-case`, `--case-sensitive`,
  `--fixed-strings`, `--word-regexp`, `--invert-match`, `--only-matching`, `--no-heading`
  and `--heading`, and with a value `--glob`, `--type`, `--type-not`, `--max-count`,
  `--max-depth`, `--context`, `--after-context`, `--before-context` and `--regexp`; `rg`
  denies `--pre`, `--pre-glob`, `--hostname-bin`, `-z`, `--search-zip`, `--config` and `-L`,
  which in `rg` follows links (`-L` of `grep` is `--files-without-match`, which is allowed);
  `find` only the primaries `-name -iname -path -ipath -type -maxdepth -mindepth -newer
  -regex` with a value, `-size -mtime -mmin` with a number, and `-print -print0 -prune
  -empty -not -o -a`, so `-exec`, `-execdir`, `-ok`, `-okdir`, `-delete`, `-fprint`,
  `-fprint0`, `-fprintf`, `-fls`, `-rm`, `-exit`, `-quit`, `-limit` and `-files0-from` are
  denied; `pwd` `-L -P`; `sort` `-u -r -n -f -k <value> -t <value>`, so `-o`, `--output`,
  `-T`, `-S`, `-c`, `--compress-program`, `--random-source` and `--files0-from` are denied;
  `cut` `-s -f -d -c -b`; `diff` `-u -r -q -w -b`, so `-l`, `--paginate`, `-D`, `-y`,
  `--to-file`, `--from-file` and `-` are denied, and so is `/`, a path under `/dev`, `/proc`
  or `/sys` (in any case, also through a link), and a file that is neither a regular file
  nor a folder, such as a device or a pipe: BSD `diff` copies it to a temporary file without
  a limit. The rule covers each operand and, when one operand is a folder and the other a
  file, the file of that name inside the folder, which `diff` opens. `/dev/null` is among
  these files, so a reviewer names the file itself and not `/dev/null`. The guard reads the
  operand when it decides, and the file can change before `diff` opens it. An option as the
  start of a long name, as `--out`, is denied. `uniq` is denied: use `sort -u`. `git` is
  allowed only when the working folder, or a folder above it, has a `.git` folder or file
  (the guard looks for the name and runs no `git`); in a folder with no `.git`, `git` is
  denied like any unknown command, and the fixed text of the deny does not contain `git`.
  The subcommand follows `git` with no option before it, and `git` takes these options: `git
  diff` `-w -b -p`, `-U <number>`, `--stat`, `--name-only`, `--name-status`, `--shortstat`,
  `--numstat`, `--no-color`, `--cached`, `--staged`, `--exit-code`, `--quiet` and
  `--diff-filter=<value>`; `git show` `-w -s -p`, `-U <number>`, `--stat`, `--name-only`,
  `--name-status`, `--shortstat`, `--numstat`, `--no-color`, `--oneline`, `--no-patch`,
  `--format=<value>` and `--pretty=<value>`; `git log` `-p`, `-<number>`, `-n <number>`, `-U
  <number>`, `--stat`, `--name-only`, `--name-status`, `--shortstat`, `--numstat`,
  `--no-color`, `--oneline`, `--graph`, `--all`, `--no-merges`, `--merges`, `--follow`,
  `--patch`, `--reverse`, `--max-count=`, `--since=`, `--until=`, `--author=`, `--grep=`,
  `--diff-filter=`, `--format=`, `--pretty=` and `--skip=`; `git status` `-s -b --short
  --porcelain`; `git blame` `-w -e` and `-L <range>`; `git ls-files` `-c -m -o -d --cached
  --others --modified --deleted --exclude-standard`; `git rev-parse` `--show-toplevel
  --abbrev-ref --is-inside-work-tree`; `git grep` `-n -i -v -w -F -E -c -l -L -o -H -h -q
  -I`, and `-e -A -B -C` with a value. A `--format` or `--pretty` value that matches `%G`,
  `%+G`, `%-G` or `% G` starts gpg and is denied. The guard denies each other option, such
  as `--output`, `--ext-diff`, `--textconv`, `--no-index`, `-O`, `--open-files-in-pager`,
  `--show-signature`, `--help` and `-h`. The guard also denies each command with a redirect
  (`>`, `>>`, `<`, a heredoc), `$` or a backtick outside single quotes, `( )`, `{ }`, `!`,
  `#`, a backslash, a background `&`, a `*`, `?`, `[` or `^` outside quotes (the shell
  expands `*`, `?` and `[` to file names, also to names that start with `-`; zsh expands `^`
  when its option `extendedglob` is set, so with a file named `-o`, `sort ^zzz` runs `sort
  -o`, and the guard denies an unquoted `^` in every shell; a quoted one, as in `grep -n
  '^foo' f`, is allowed), a `~` outside quotes at the start of a word or after `=` or `:`,
  which the shell expands to a home path (a `~` inside a word, as in `HEAD~1`, stays text
  and is allowed), a word that starts with `=` outside quotes or after an empty quote, a
  variable setting before the command, a path in the command name, a control character, an
  open quote or more than 20000 characters, and each other command, such as `cp`, `sed -i`,
  `python3 -c`, `node -e`, `xargs`, `env`, `sh -c` and `eval`. Each option list in this
  bullet is a constant in `tool-guard.cjs`: `REVIEW_OPTIONS`, `REVIEW_GIT` and the `FIND_*`
  sets. Limits of the guard: it runs only on Claude Code and on Codex. On Cursor, Copilot
  CLI and Gemini CLI only the `reports-guard` hooks exist, so the rule on the report path
  does not run there, and a reviewer agent on those runtimes is not confined by it. The
  rules of a reviewer session apply only when the runtime runs the core hooks and sets
  `QORY_RUN_ID` and `QORY_HARNESS_HOME` in the session. (1) The git configuration of the
  reviewed folder can start a program for a git command that is allowed: `core.fsmonitor`
  runs on `git status`, `git diff`, `git blame`, `git ls-files` and `git grep`;
  `diff.<driver>.textconv`, `diff.<driver>.command` and `diff.external` run for `git diff`,
  `git log -p`, `git show` and `git blame`; a hook such as `post-index-change` runs on `git
  status`; `core.pager` runs for `git log` when the output is a terminal. A nested `.git` at
  a path that the index lists as a submodule can run `core.fsmonitor` from the configuration
  of the submodule for `git status` and `git diff`. So each git of a reviewer's shell turns
  these off: it runs as `git --no-pager --no-optional-locks -c core.hooksPath=/dev/null -c
  core.fsmonitor=false -c log.showSignature=false <subcommand>`, each option once and in
  any order, and `git diff`, `git show` and `git log` also have `--no-ext-diff` and
  `--no-textconv`. A git without one of them is denied, as "Refused: git without
  --no-pager.". The first line of the deny of a reviewer's shell in a folder with git is
  "Run only read commands: cat, head, tail, ls, wc, grep, rg, find, and git with the options
  below.", and its last line lists the options. The list is `REVIEW_GIT_OFF` and the `off`
  field of `REVIEW_GIT`. Still open: a clean filter of the attributes,
  `filter.<driver>.clean`, runs on `git status`, `git diff` and `git blame`, and a textconv
  runs for `git blame`, since git has no option that turns either off; and a partial clone
  fetches missing objects over the network, unless the session sets `GIT_NO_LAZY_FETCH`. The
  guard does not read the git
  configuration. A reviewer session whose working folder is a copy with an empty git
  configuration and no attributes file does not have these limits. (2) When `inputs.json`
  cannot be read (it is missing, unreadable, over 1 MB, a link or not valid JSON,
  `qory.review` is null, a list, a string or `true`, or `QORY_HARNESS_HOME` is unset or
  relative), the guard treats the session as an ordinary session, and the rules of a
  reviewer session do not apply. A `qory.review` of `{}` or with a bad `report` is a
  reviewer session that writes no file. A runtime that removes the shell and network tools
  of a reviewer from the start does not depend on the file: the guard is the second layer,
  and it cannot add a tool that the runtime does not provide. (3) The `Skill` tool is
  allowed, and the guard does not read the front matter of a skill, such as allowed tools
  and hooks, or a command that a skill file contains and the session runs. The skills of
  this harness have none. (4) Two servers whose ids give the same namespace after the
  replacement of characters rename the tools of both, and the guard then denies them. In a
  run with a wall, the hooks file is mounted read-only as `/etc/codex/hooks.json`, a managed
  source that Codex registers without trust. In a run without a wall, the trusted hash of
  the hooks file is written. `--dangerously-bypass-hook-trust` is refused. Whether MCP calls
  made through the code mode of Codex reach the `PreToolUse` hook is not checked. (5) The
  guard sets no run-time limit on an allowed command. A very large number as an option value
  hangs BSD `cut` with `-b`, `-c` or `-f`, and BSD `grep` with `-B` or `-C`, until the tool
  timeout (`cut -b 99999999999`); a pattern of `grep -E`, `find -regex` or `rg` can take
  unbounded time; a command that reads an endless file, such as `cat /dev/zero`, runs until
  the tool times out; a command that reads a named pipe, by its name or inside a folder that
  it searches, waits until a writer opens the pipe (`cat pipe`, `git diff ../x/ff a.txt`,
  which compares files as `diff` does when a path is outside the work tree, and a recursive
  search of BSD `grep -r` or `-R`); and `sort` may write temporary files under the system
  temporary folder for large input, which the guard allows. (6) The report schema limits
  `file` of a finding to 300 characters, and `findings open` prints the `file` of a finding
  whole, without a cut. The glob rule covers a word that the shell expands, not a pattern
  that a command expands itself: `grep -e` and `find -name` take a pattern, so a quoted `*`
  stays a pattern. `diff -l` starts `pr` and `--help` starts `man`, so the guard denies
  both.
- A review session is a session whose `inputs.json` has `qory.review_session` as an object
  and no `qory.review`. There the guard changes these rules. The session may start agents in
  the foreground, as in any run. An agent whose type ends in `-reviewer` writes only
  `<reports>/<agent name>.json`, where `<reports>` is `qory.review_session.reports`, with
  Write or `apply_patch`, and runs only a shell command of read commands. On Claude Code its
  type is `harness:<name>`; on Codex it is a role that the composed home defines in
  `<home>/codex/agents/<name>.toml`. A bare name, `evil:code-reviewer` and
  `a/b:test-reviewer` get no report. The name matches `^[a-z0-9][a-z0-9-]{0,63}$` and is
  neither `full-suite` nor `verification`, names under which qory writes findings. The guard
  denies a link, a file with more than one link, a `..` part and a report folder inside the
  working folder, each with a first line that starts with "Write only" or "Report in your
  text". No other call writes in `<reports>`: not the main session, no agent of another type
  or of none, by no tool, also no shell command. A shell command whose writes the guard
  cannot read, such as `node -e`, is denied when it contains a path in `<reports>`. The main
  session and every other agent follow the rules of a session with the same access outside
  `<reports>`, so a `write-no-push` session with `qory.review_session` writes and runs
  commands as before. The functions are `reviewSession`, `reportName`, `keptFiles`,
  `sessionDeny` and `sessionReport` of `tool-guard.cjs`.
- A hook session is the session of a hook's agent: its `inputs.json` has the member
  `qory.hook_session`, with any value. There the guard applies the rules of a reviewer
  session, with `qory.hook_session.report` in place of `qory.review.report`, and in place of
  the rules of `qory.review` and `qory.review_session` when the file has them too. The main
  session writes that one path, with a `Write` or an `apply_patch` that adds it. Each other
  write is denied with a first line that starts with "Write only
  qory.hook_session.report", and each write of an agent with "Report in your text: the
  write tools are denied to an agent of a hook session". The session starts no agent and
  runs only the read commands of a reviewer session, so `qory artifact push`,
  `qory run verdict` and every verb of the checks script are denied. A `qory.hook_session`
  that is no object, or whose `report` is missing or no report path, leaves the session no
  path: each write is denied with a first line that starts with "Report in your text and
  write no file: qory.hook_session.report cannot be used." A session without the member
  keeps its rules. The limits of the guard in the bullet on a reviewer session apply here
  too: the guard runs only on Claude Code and Codex, only when `QORY_RUN_ID` is set, and
  only when it can read `inputs.json`.
- In a session with `qory.review`, `qory.review_session` or `qory.hook_session`, the guard
  denies a write of `inputs.json` of the harness home, wherever the home lies, with a first
  line that starts with "Leave inputs.json". When the home lies outside the working folder,
  it denies every write below the home too, such as `hooks/tool-guard.cjs`,
  `codex/agents/<name>.toml` and the agent files under `modules/`, with a first line that
  starts with "Leave the harness home". `qory.review.report`, `qory.hook_session.report`,
  the report folder of a review session and a working folder inside the home keep their
  rules there. A command whose writes the guard cannot read, such
  as `python3 -c`, `node -e`, `tar -C` or `unzip -d`, is denied when it runs in the home or
  contains a path that reaches it, outside that working folder. The checks script passes
  with a verb that a review session runs (`resume`, `panel`, `findings round`,
  `check points`, `built` and `screens`), and so does
  a run of a file of the home, as `node <home>/tool.cjs a b`, in a call with no other word
  that reaches the home and no quotes, parentheses or `$`. A redirect or a chained command
  with a path of the home is still denied after such a verb. `run locked` and
  `lock --verify` are not in that list, because no review skill runs them: Verify runs them
  in the session of `verify-a-ticket`, which is no review session. The verbs `matrix`,
  `files`, `check`, `notes` and `starts` are not in that list either: they pass when the
  call has no path of the home. `scripts/tool-guard.test.js`
  runs each of them. A home that is the working folder or lies inside it gets no such deny,
  so `implement-changes` can change the files of the harness when the target is the harness
  repository. qory's checks use the bytes it wrote to `inputs.json`, not the file.
- In a session with `qory.review_session`, and in a session with `qory.step_results`, as
  the session of `verify-a-ticket` is, only the verb `matrix` of the checks script
  writes `verification.json` and `.reports/matrix-record.json` of the artifact folder. The
  guard denies every other write of the main session and of each agent, with a first line
  that starts "Leave verification.json and .reports/matrix-record.json": a write tool, a
  shell command with the path in its text, and a command whose writes it cannot read, such
  as `python3 -c`, with the path in its text, except the checks script alone with `check`
  and `versions.cjs compare`, which write nothing. A reviewer writes its report only.
  In any other session the two files keep the rules of a run.
- In a session with `qory.review_session`, a shell command that is no read denies each call
  that names the artifact folder or `.reports`, as an argument or after an option as in
  `-C<folder>`, or a folder above them as the target of `cd`, `pushd`, `-C`, `-d`, `-o` or
  `--directory`, or as the last word of `ditto` or of `python3 -m zipfile -e` or
  `--extract`, and each call that runs in the artifact folder, with a first line that starts
  "Leave the artifact folder". A call that has a folder above them as another argument, such
  as `cp a.ts /tmp/`, runs. The guard lists no tool: `tar`, `bsdtar`, `ditto`, `7z`, `pax`,
  `cpio` and `jar` fall under this rule alike. Two kinds of call may name the folder: the
  checks script alone with `resume`, `matrix`, `files`, `check`, `notes`, `starts`,
  `panel`, `built`, `screens` or `findings round`, or `versions.cjs compare` alone; and the
  push of an artifact. No other call runs `versions.cjs`: `copy` would write a stored
  version over the draft. No call writes a file of a stored version, `<artifact
  folder>/<type>/<name>/v<N>/<file>`, by a write tool or a shell command, with a first line
  that starts "Leave the version store"; a file at the top of the folder or in `.notes/`,
  such as `questions.json` or `.notes/changed-files.txt`, stays open to a write tool.
- The one push that the session runs is `<qory> artifact push [--name X] [--note Y] <type>
  <full path> [--name X] [--note Y]`, with the options before the type or after the path,
  and nothing before `<type>`, no `--` and no redirect or second command. For `verification`
  the path is the full path of `verification.json` of the artifact folder, and only that
  form passes: a relative path, also after `cd <folder>`, another file, `-` for standard
  input, a root flag of qory such as `--verbose`, `command`, `env`, `sh -c` and a variable
  or a command substitution as the program or the path are denied, with a first line that
  starts "Push verification only from verification.json". Every command that has the word
  `push` and either `verification` or a variable or a substitution is held to that form,
  unless it is a read. In a session with `qory.step_results` and no `qory.review_session`,
  only a command with the words `push` and `verification` is held to it. The other denies
  of the artifact folder do not apply there: `capture-demos` has `qory.step_results` too,
  and films in the artifact folder.
- `shortcut:` in Verify, no locked check runs in the session, and `matrix` counts a record
  of `.reports/runs/` only when each result that it judged is in the step results of qory.
  Code that the session runs other than a locked check, such as a script that a call
  writes, can still rewrite `verification.json` and `.reports/matrix-record.json`. The
  replacement is for qory to run `matrix` outside the session.
- The guard reads the writes of a shell command from its text, so a path in `<reports>`, of
  `inputs.json`, below the harness home or in the two files of `matrix` that a shell
  variable makes, such as `D=/x; echo > "$D/r.json"`, passes. So does a script that one call
  writes to a file and a later call runs, such as `cat > /tmp/p.py` and then
  `python3 /tmp/p.py`, and a path that code joins from parts, such as `'ho' + 'me'`. The
  walled run, whose home is a read-only mount outside the workspace, is the main control;
  the guard is the second.

A write is a call of a write tool or of `apply_patch`, with the paths in `file_path`,
`notebook_path` or the patch. Codex also runs a patch as a shell command,
`apply_patch <<'EOF' ...`, and the guard reads the files of that patch as a write. A shell
command writes a path when its text contains the path and a redirect `>` or `>>` to it, or
when it runs `tee`, `cp`, `mv`, `rm`, `rmdir`, `unlink`, `touch`, `ln`, `install`,
`truncate`, `dd`, `chmod`, `chown`, `chgrp`, `chflags`, `mkdir`, `rsync`, `patch`, `sed -i`
(also `-i.bak`, `--in-place` and `--in-place=.bak`) or `perl -i` with the path, or a command
whose subcommand is `rm`, `mv`, `restore` or `checkout`, such as `git -C . restore`. The
guard skips the options before the subcommand, and passes a `restore` with `--staged` and no
`--worktree` or start of it, such as `--work`, which changes only the index. When `sh`,
`bash`, `zsh` or `dash` runs a quoted text with `-c`, as in `sh -c 'cp a <path>'` or
`bash -lc "tee <path>"`, the guard reads that text with the same rules, down to two shells
deep. It skips the options before `-c`, `-o <value>` and `-O <value>` included. A shell
with words after its `-c` text, as in `sh -c ': > "$1"' _ <path>`, is opaque, since the
text can write each of them as `$0`, `$1` and on. A `find` whose `-exec`, `-execdir`, `-ok`
or `-okdir` runs such a shell writes each path that it walks, as with `-delete`. The guard
reads the command after `env`, `command`, `exec`, `nice`, `timeout`, `sudo`, `nohup`,
`time`, `stdbuf`, `xargs`, `doas`, `ionice` and `busybox` with their options, and reads the
file of `time -o`, `--output` or `--output=`, and each file after `sudo -e`, `sudo --edit`
or `sudoedit`, as a file that the command writes, and in a group such as `( ... )`,
`{ ...; }`, `then ...`, `$( ... )` or backticks. A group of zsh in a word outside quotes,
as in `rm -rf chec(k|x)s`, is a glob, and the guard reads it as braces, as `chec{k,x,}s`,
as the reports guard does; a `(` after `=`, `<`, `>` or `$`, as in `=(ls)`, `<(ls)` or
`$(ls)`, starts a command. It reads each redirect of bash and zsh that
writes a file as `>` or `>>`: `>|`, `>!`, `>>|`, `>>!`, `&>`, `&>>`, and `>&` or `>>&` to a
word that is not a number, `-` or `p`, each also with `|` or `!` after it. It skips the body
of a here-document whose end word is quoted, such as `<<'EOF'`, only when the command of the
here-document, after the words before a command, is `cat` or `tee` with no pipe, `(` or
backtick after it, as in `cat > a.ts <<'EOF'`: the shell passes that body to `cat` or `tee`
as text. It reads the body of any other command, which could run its lines, such as a shell,
`ssh` or `make -f -`, of a body with no end line, and of every here-document of a command
that defines a function, as in `cat() { sh; }`, because a function can take the name `cat`
or `tee`; of every body of a call with `((`, as in `$((1<<2))`, where `<<` is a shift; and
of a `cat` or `tee` after a variable setting, as in `PATH=<folder> cat`. It also reads every
body when another command of the call, after the words before a command, is not `echo`,
`ls`, `mkdir`, `true`, or a `cat` or `tee` with no pipe, `(` or backtick after it, because
that command could run the file that `cat` writes, as in `cat > x.sh <<'EOF'` and then
`sh x.sh`. So `mkdir -p docs && cat > docs/a.md <<'EOF'` skips the body, while a write
followed by `git commit` or `npm test` in the same call has its body read. A quote or a
backslash at the end of a line goes on to the next line, as in the shell, so a `<<` in a
string of several lines is text; the guard reads every body of a command line of more than
one line, and of a line with `$(` or a backtick in double quotes. It denies a write to a
relative path where it cannot tell the folder: after a `cd` to a folder that a variable
names, `builtin cd`, `eval`, `source` or `.`, a `cd` while `CDPATH` may be set, a `cd` in a
pipe, a branch, a loop or a function, and in a call that may set `auto_cd`. After
`cd <folder> &&`, the next command runs in that folder. It reads each written path through
its links part by part, as the system does, so in `l/../a.ts` the `..` applies to the target
of the link `l`, and it denies a path with a `..` after a folder that does not exist yet,
which a later command of the call can make a link. It reads each word, the name of the
command too, as the shell does, so `\cp`, `c\p`, `"c"p`, `c''p` and `$'cp'` are `cp`:
without its quotes and the backslashes that escape a character, so `rm c"h"ecks/a.ts` and
`rm \checks/a.ts` write `checks/a.ts`, while a quoted wildcard, as in `rm 'chec*'`, is a
character of the name. It reads `$'...'` as single quotes with the escapes of the shell,
such as `\x63`. It expands braces, so `rm -rf {checks,x}` removes `checks`, up to 64 words
for each word; when a word would make more, or has a brace group inside a brace group, the
guard also reads each group as `*`. It resolves each path of a command that writes from the
current folder, and from each folder that a `cd` or `pushd` in the command changes to or
that `-C <folder>` of `git -C` or `env -C` names, so `checks//a.ts` and
`./src/../checks/a.ts` are `checks/a.ts`, and it reads `rm`, `rmdir`, `unlink` and `mv` of a
folder above a locked file or above `.qory/build/`, such as `rm -rf checks` or
`rm -rf .qory`, as a write of that file. A path that is a hard link of a locked file is that
file: the guard compares the device and the inode of a written path with each locked file that
has more than one link, so `ln checks/a.check notes.txt` and a later write to `notes.txt` is a
write of `checks/a.check`. The guard reads a path outside the working folder too when it is
a file with more than one link, so a hard link there to a locked file is that file, for the
file tools and for a shell command. A path that does not exist yet, or whose parent is a
file, is no locked file, and a locked file that is gone is no link; any other failed read
of either path denies the call. The guard reads each locked file once in a call. Its reads
of the lock and of the
lift run `qory artifact pull`: the pulls of one call share one budget, and none runs past 80 s
after the call started (20 s of work and 60 s of waiting), so the hook ends before the runtime
ends it at 120 s. A pull that has no time left, or does not finish in the time left, fails: the
lock cannot be read, or nothing lifts, and the write is denied. The time of the pulls moves the
limit of 20 s of the guard later, by 60 s at most. It reads a `restore` of a folder above a
locked file, and a `checkout` of such a folder, after `--` or as a path that exists, such as
`git checkout .`, the same way; `git checkout <name>` of a name that is no path passes. A
redirect to a brace list of more than one word, such as `> checks/{a,b}.check`, is denied,
for an agent and for the main session: zsh with MULTIOS writes to each word, and the guard
reads the redirect as one path. A brace of one word counts as the file that it expands to,
so `> checks/a.chec{k..k}` is a write of `checks/a.check`. A quoted brace and a command with
no brace pass, and so does a brace list in the body of a here-document that `cat` or `tee`
reads, up to the first line with `$(`, `${`, `$[`, a backtick, a backslash or a final `$`:
arithmetic in `${...}` or `$[...]` can run the command in the value of a variable.
A path with the wildcards `*`, `?` or `[...]` counts
as each path it can match, so
`rm -rf .q*`, `rm -rf */build`, `mv chec* old` and `git checkout -- ch*` are writes of the
locked files and of `.qory/build/` below the folders they match. As in the shell, a wildcard
matches a leading dot only when the command contains `dotglob`, `globdots` in any spelling
of zsh, such as `GLOB_DOTS` or `set -4`, or `GLOBIGNORE`, so `rm -rf */build` passes and
`rm -rf .q*` does not; `rm -rf node_mod*` passes. The guard matches a wildcard part by part
with no regular expression, in time that
grows with the length of the part times the length of the name, and a bracket with a range
such as `[z-a]` matches nothing. A `cp`, `install`, `ln` or `rsync` into a folder above a
locked file or above `.qory/build/`, as in `cp /tmp/a.ts checks/` or `cp -t checks a.ts`,
writes that file when a source has the name of the next part of its path, or when a source
contains `$` or ends with `/`, or when the `cp` is recursive (`-r`, `-R`, `-a`,
`--recursive` or `--archive`) with `-T` or `--no-target-directory`, as in
`cp -rT src checks`, which copies the contents of its source into that folder. A `find`
with `-delete`, or with `-exec`, `-execdir`, `-ok`
or `-okdir` of a command that writes, writes the files below each folder it starts from that
its `-name` and `-iname` tests match, or all of them with no such test. On a disk that
ignores case, the guard compares paths in any case. A shell command of the main session is
no edit, so the main session runs `qory` and `checks.cjs`. The guard covers no write to
`qory.yaml`, to `.qory/` outside `.qory/build/` and a harness home below the working folder,
or to a hook or a module of the harness source: agents may change those files, and qory
composes the harness at a fixed version. Outside a run, when `QORY_RUN_ID` is not set, the
guard denies nothing.

The guard and the step limit take the working folder from `CLAUDE_PROJECT_DIR` on Claude
Code, and on Codex from the folder that the hook runs in. Codex 0.167.2 runs each hook in
the folder of the session (`core/src/hook_runtime.rs:264-269`). The `cwd` of a call's input
is not the working folder: on Codex it is the `workdir` that the model gives a shell command
(`core/src/tools/handlers/unified_exec/exec_command.rs:349-364`). In a run with no working
folder, the guard denies each call with "Start the session through qory: the tool guard
found no working folder of the run." An artifact folder that is a link is no artifact
folder: the main session cannot write in it, and a write in it does not reset a count.

The guard also limits the steps of an agent that writes files, through `step-limit.cjs`. A
step is one answer of the model with its calls, however many run at once. A step writes when
one of its calls writes a file, by the rules above, below the working folder outside
`.qory/`, or in the artifact folder (`.qory/artifacts` or `/tmp/qory-artifacts`), or runs
`qory artifact push`. So a writer agent that writes its draft in the artifact folder resets
the count. The step limit reads each path through its links, a new file through the deepest
folder above it that exists. A write elsewhere in `/tmp`, a write through a link that leads
out of the working folder, a shell path that starts with `~user` or `~-` or contains `$` or
a backtick, such as `~other/x` or `"$f"`, a relative path whose folder is unknown, a path
with a wildcard whose folder before the first wildcard, such as `src` of `src/*/build`, lies
outside the working folder or in `.qory/`, `mkdir`, `rmdir`, `chmod`, `chown`, `chgrp`,
`chflags` and a `checkout` with no `--` are no write, and of `cp`, `install`, `ln` and
`rsync` only the last path counts. A path that starts with `~` or `~/` counts by the folder
of `$HOME` that it leads to, and one that starts with `~+` by the folder of the command. The
step limit reads a relative path from the folder that the shell runs its command in: after
each `cd`, `pushd` and `popd` before it, with `-C` of `git -C` or `env -C`, and back to the
folder before a `( ... )`, `$( ... )` or backtick group at its end. The folder is unknown
after a `cd` to a folder with `~user`, `~-`, `$` or a backtick or to one that does not
exist, a `cd` in a pipe or in the background, a `popd` with no `pushd`, a command after
`cd ... ||`, a command that `;` or `||` joins after a `cd` that ran only after `&&`, and in
the text of `sh -c` after a `cd` anywhere in the command. The guard reads such paths from
every folder the command can reach, so it denies more than the step limit counts. After 12
steps in a row that write nothing, the guard denies every call of the agent except a write,
with the reason "Write your output now: 12 steps in a row wrote nothing." The next step that
writes sets the count back to 0. The main session, whose input has no `agent_id`, and, on
Claude Code, a read-only agent are exempt: their stop is the time limit and the end check. A
read-only agent is one whose file `modules/<module>/agents/<name>.md` under
`$QORY_HARNESS_HOME` has a `tools` key that lists tools, none of them `Write`, `Edit`,
`MultiEdit`, `NotebookEdit`, `Bash` or `apply_patch`. `check-reviewer` and `plan-reviewer`,
which write only the report of a step, are read-only agents with `Write` too. The key lists
them on its line or as a YAML list. `agent_type` must be `harness:<name>`: a bare name can
also be an agent of the project, so it counts. An agent with no such file, such as a
built-in agent or an agent of another plugin, counts, and so does an agent with an empty
`tools` list. On Codex, every agent counts, because every role can run `apply_patch`,
whatever its file lists.

When `$QORY_HARNESS_HOME` lies below the working folder, as `.qory/harness/` does, the
guard denies each write below it, with the reason "Leave the composed harness as it is: the
step limit reads the tools of each agent from it." The file tools decide by the path as
written too: a write whose folders reach the home is denied, also when a link on the way,
such as the link of a module, moves its real path out of the home. A read-only agent is then
exempt when its file, read through its links, lies in that home or outside the working
folder. qory links each module of the home to its source, so in a linked compose the file
that the step limit and the `writes` key read is the file of the module source. A session
that runs with no wall can write that file by its real path, as its user can; a walled run,
or a run that hides the harness, copies the modules into the home, where the guard keeps
them. In one layout both are off: a module source in the working folder outside the home,
as when the harness repository or a fork of it is the checkout. A session writes there as
its user can, so a limit read from it would add no boundary, and its agents count and write
as agents with no file.

The count of an agent is in `.qory/build/steps/<session_id>--<agent_id>.json` of the working
folder. The guard denies an agent's write to `.qory/build/`, so an agent cannot set its
count back. A count file that exists but cannot be read, or has no count, counts as 12. When
the step limit cannot write the count, because the count folder, or the nearest folder above
it, takes no new file, or a count or marker file cannot be written, the guard denies every
call of the agent except a write, with the reason "Report to a member: the step limit cannot
write the step count of this agent." A save that fails removes the count file, so the agent
counts as 12. Beside the count, the step limit writes the marker file
`<session_id>--<agent_id>.seen`; a missing count file of an agent with a marker counts as
12, and a new agent, with neither file, starts at 0. An error while the end of a step reads
its calls still counts the step, as one that wrote nothing. `PostToolBatch` saves that count
before it reads the calls and sets it to 0 after a write, so a hook process that ends while
it
reads them, as when it runs out of memory, leaves the step counted. On Codex, a `PreToolUse`
that ends before it appends its line leaves the step with no line, which counts as a step
that wrote nothing. Only the end of a step changes
the count, and `PreToolUse` only reads it:

- Claude Code runs the `PostToolBatch` hook once per step, in an agent too, with
  `agent_id`, `agent_type` and `tool_calls`, every call of the step. A step that only
  returns the report counts. A last step with text alone runs no hook. Claude Code 2.1.325
  showed this in a probe run: four reads at once gave one `PostToolBatch` with four calls.
- Codex runs the `PreModelRequest` hook before each model request, with `agent_id` and
  `agent_type` in an agent (`core/src/session/turn.rs` of Codex 0.167.2). Each
  `PreToolUse` appends one line per call to `<session_id>--<agent_id>.calls`, so calls at
  once do not race. `PreModelRequest` reads the lines of the step before it, sets the count
  and removes the file. A step with no call, such as the first request of a turn, counts as
  a step that wrote nothing; the first request of a new agent sets its count to 0.

`end-gate-claude.cjs` and `end-gate-codex.cjs` remove the counts of the session each time it
ends. On Codex, the end check of the main session also removes the counts of agents that
still run, which sets their counts back to 0, because Codex gives each agent the session id
of the main session (`core/src/session/session.rs:700-703` of Codex 0.167.2). A call that
the guard denied wrote nothing, so a denied write never resets the count.
On Claude Code, `PostToolBatch` lists denied calls too: `PreToolUse` appends the
`tool_use_id` of each call it denies to `<session_id>--<agent_id>.denied`, and
`PostToolBatch` counts no write of those calls. On Codex, the line of a denied call is no
write. A write that fails, or that a permission rule or another hook denies, still counts
as a write on both runtimes: the calls of `PostToolBatch` have no field that marks a failed
call, and on Codex `PreToolUse` writes the line before the call runs.

The limits of the guard:

- The guard gives a clear message; checks outside the session catch a write that passes it.
  Verify's `lock --verify --version <N>` keeps the lock, the push check of `build-ledger`
  keeps the build ledger, and the report checks keep the reports. The guard covers each form
  in which a locked path or `.qory/build/` appears literally in the call, also after the
  shell removes quotes, as in `ch''ecks`, `"checks"`, `\checks` or `$'\x63hecks'`, expands
  braces, sequences such as `{c..c}hecks` included, and expands a `~` or `~/` at the start
  of a word outside quotes to the folder of `$HOME`. It reads a shell command as text, on
  both runtimes, and runs no shell. So a variable, `$HOME` and `${HOME}` included, a
  `~user`, a `$( ... )`, a backtick and `eval` are its limit: a write whose path only they
  make passes, as in `D=lock; echo x > ${D}ed/f`, and so does a shell three shells deep, and
  a here-document body that `cat` writes to a file in one call and a later call runs. A `cp`
  that reads a locked file is denied, as it contains the path. An earlier command of the
  call that makes or moves entries, a `cp` with an option that keeps or makes links (`-a`,
  `-R`, `-r`, `-P`, `-d`, `-l`, `-s`, `-H`, their long forms, `--preserve` with `links` or
  `all`, or an option that the guard does not read), `mv`, `rsync`, `ln`, `link`, `mklink`,
  `install`, a `tar` that extracts, `unzip` or an opaque command, can make a link that does
  not exist yet when the guard reads the call. So a later write whose path goes through its
  destination is denied, and the step count reads it as no write. The destination is the
  folder of `-t`, `-C` or `-d`, else the last path, `.` for `tar -x` and `unzip` with no
  folder, and each word of an opaque command. A destination that the guard cannot tell, such
  as one with a variable, makes each later write unknown. `mkdir` and `touch` make no link,
  and neither does another `cp`, which follows each link and writes regular files. A writer
  or an opaque command that `xargs` or `parallel` runs counts as opaque, since it takes its
  paths from its input.
- A command whose writes the guard does not read, such as `node -e`, `python3 -c`,
  `curl -o`, `tar -x`, `make` or `npm run`, is opaque. Writers, redirects, the files of
  prefixes, a shell with `-c` and a quoted text and no words after it, a subcommand
  `restore`, `checkout`, `rm` or `mv`, which the guard reads, and the read-only commands are
  not: `cat`, `grep`, `rg`, `ls`, `head`, `tail`, `wc`, `cmp`, `sed` that only prints,
  `find` with no opaque `-exec`, `sort`, and a few more. A read-only command stays read-only
  only with the options of its list in `READ_ONLY` of `tool-guard.cjs`; any other option,
  such as `rg --pre`, `sort -o` or `find -delete`, makes it opaque. So does a variable
  setting, as a variable can change what the command runs (`RIPGREP_CONFIG_PATH`,
  `LESSOPEN`, `PAGER`, `GREP_OPTIONS`): a `NAME=value` before the command or after `env`, or
  an earlier `export`, `declare -x`, `typeset -x`, `local -x`, `readonly -x`, `set -a`,
  `set -k`, `set -o allexport` or `setopt allexport` in the call, or a shell started with
  `-a`, `-k` or `-o allexport`. The guard reads each option name of `set -o`, `set +o`,
  `setopt` and `unsetopt` as zsh does, in any case, without `_` and with or without a `no`
  before it, so `ALL_EXPORT`, `all_export` and `noallexport` are all `allexport`; it reads
  `auto_cd`, `glob_dots` and `keyword_args` the same way, with the letters `-J`, `-4` and
  `-k`. A command after `env`, `sudo` or `doas` with an option other than those that set no
  variable, run no shell and pass no command line is opaque too: `env` with any option but
  `-i`, `-u <name>`, `-0` and `--`, such as `-S`, `-C` or `-P`, and `sudo -E`, `sudo -i`,
  `sudo -s`, `sudo -D` or `doas -s`. Rule 11 keeps the words of software
  work, such as `diff` and `git`, out of `core`, so `git diff` and `git log` are opaque. In
  a call with an opaque command, the guard denies the call when its text reaches a locked
  file or `.qory/build/`: a word that resolves to the file or a folder between it and the
  working folder, from the folder of its command after links; a wildcard that can match it;
  or the name of a locked file anywhere in the text. The working folder and the folders
  above it reach no file, as a command with no path runs over the whole working folder too.
  The text includes each here-document body that the call does not give to `cat`, `tee` or
  `apply_patch`. So `npm run check -- checks/a.check.ts` and `git add checks/a.check.ts` are
  denied, and `git add .` and `npx eslint .` pass. The first line of the deny is "Run the
  checks with no file path or `checks.cjs run locked`; read a locked file with
  `cat <file>`.", as `cat` is a read-only command. A `cd` folder reaches no file. After
  `eval`, `source`, `.` or a `cd` to a vague folder, where the folder is unknown, the guard
  reads a relative word as if the command ran in the working folder of the call, as well as
  by the name of each locked file, and an absolute word from any folder; so
  `. /dev/null; python3 -c '...rmtree("checks")'` is denied.
- On Codex, a shell that the model starts with a terminal takes later commands through
  `write_stdin`, which runs no hook. With `features.unified_exec_tty = false`, Codex
  starts no such shell. A hook in `$CODEX_HOME` runs only when its hash is trusted, as for
  the end check. The Codex inputs in `scripts/tool-guard.test.js` have the
  fields that Codex 0.167.2 wrote to a `PreToolUse` hook in a probe run.
- The guard reads the calls of `Write`, `Edit`, `MultiEdit`, `NotebookEdit`, `apply_patch`
  and the shell. A tool of an MCP server that writes files passes without a check; Verify's
  `lock --verify --version <N>` keeps the lock for its writes.
- On Claude Code and on Codex, `decide` runs `reports-guard.cjs` first, within the work
  budget of the call: it denies a direct write to `.reports/` as on Gemini CLI. No guard
  records which agent wrote a report, on any runtime. A report needs no such record, because
  each reviewer runs in a separate session.
- A guard that throws denies the call, with the error, and so does hook input that is not
  JSON. In a run, the `PreToolUse` command exits 2 when `node` does not start or exits with
  an error, and both runtimes then block the call with the text on stderr. Outside a run,
  the command starts no `node`. The guard counts its work in one call: each comparison of a
  path with a file, each read of the disk, and each step through a long word or pattern. It
  stops after 200,000 units or 20 seconds; past either, it denies the call with "Split this
  command into smaller calls", and the step count counts the call as no write. It charges a
  unit for each path that it adds to a list, and keeps one list of the paths that the
  commands of a call make, so its memory grows with the length of the call. A guard that
  runs past the hook's timeout of 120 seconds, such as during a slow pull of the lock,
  blocks the call on Claude Code 2.1.295 or later, through the key `onFailure: "block"` of
  the `PreToolUse` hook. Earlier Claude Code builds drop that key, and there, as on Codex,
  such a call runs. A change to a locked file still fails Verify's
  `lock --verify --version <N>`.

The types are `proposal`, `spec`, `acceptance-criteria`, `decision-record`,
`demo-scenarios`, `questions`, `review-comments`, and the types of Build and Verify that the
next paragraphs list. A check reads the newest version of the type that it checks for ids,
and the newest version of the types it relates to: `demo-scenarios` reads the criteria,
`decision-record` the criteria and the questions, and `review-comments` the questions and
`index.json`. The newest version is the newest that `index.json` lists and no cancelled run
wrote; a version folder that `index.json` does not list, such as one that an earlier pull
left, counts for nothing. Only with no `index.json`, or one that does not list the name of
the type, the highest version folder is the newest version. A type with no version counts as
empty. A type with two names and no `main`, a version folder without its file, an
`index.json` that contradicts itself, and `review-comments` with no `index.json` exit 3.
The checks:

- sections, parts and the form of each criterion, scenario and decision, as the writing
  skills state them; `acceptance-criteria.json` against the JSON Schema of the type, the
  acceptance criteria format of qory's contract, and each criterion that is not removed
  with the check `Demo: <title>` or `Tests`;
- the limits of a proposal that the section "Limits" of `writing-proposals` lists: a summary
  of 1 or 2 sentences and at most 40 words, a first paragraph of the background of at most
  40 words and at most 100 words after it, a recommendation of 1 sentence and at most 30
  words, a table of 1 to 3 alternatives or none, at most 120 words and 3 points per part, a
  Today/After table of 2 to 6 rows that each change something, with no "After" cell that
  states no change, such as "Unchanged" or "The same as today", at most 12 words per cell
  and 15 per "Why not" cell, and at most 450 words with the reasons of the decided
  questions;
- the reply phrases of rule 21 of `simple-communication` in each file of each type but
  `questions`, `review-comments` and `feedback`, outside text in double quotes, Markdown code
  blocks and code spans, and `## Sources` and `## Commands` of a proposal;
- the other limits: at most 450 words in a spec and a decision record (a decision record's
  count leaves out its Mermaid diagrams), a summary of 1 to 3 sentences in a spec, the
  criteria and the scenarios, at most 3 points per part in a spec, a criterion of 1 sentence
  and at most 25 words, at most 8 steps per scenario and 12 scenarios, in a new question a
  `question` of one sentence of 1 to 500 characters with no Markdown, a `context` of 1 to
  20000 characters and at most 120 words, an option `title` of 1 to 200 characters and an
  `explanation` of 1 to 2000 characters and at most 2 sentences, a `decision.reason` of at
  most 2 sentences and 40 words when it is new or differs from the newest questions, and a
  new reply of at most 80 words;
- the asks of a new question: an open question with no `context`, or a `context` of only
  spaces; a question that is not decided with no `options` list; and an id of an item with
  no words in quotes beside it, as `check points` reads it, in the `question`, the
  `context`, or an option's `title` or `explanation`;
- ids: `ac-N`, each criterion, decision and scenario id once and not renumbered or reused
  against the newest version, one scenario per title, a decided question's id above every
  id of the newest questions, and the ids that `follows`, "Rests on:", "Question:",
  `Shows:` and a reply cite; "Rests on: no criterion yet." only on an open decision;
- the states of the questions, as Qory Apiary checks them on a push: a new question is
  `open` with no `decision`, or `decided` with `decision.run` equal to `asked.run`. A
  question of the newest version does not become `decided`, and keeps its `decision`, or
  its lack of one. A question with a `decision` keeps its `question` and `options` in every
  state, and a question that stays answered or decided keeps its `context`;
- the `about` of each question: a question with no `about` is a finding. An `about` that is
  new, or differs from the newest questions, is `{"work_item": true}` or an output, `type`
  and `name`, that the run can read: a name that `index.json` lists with a version that
  counts, a name with a version folder in the store, or, in a check, a type whose draft is
  at the top of the artifact folder, or a type that no module checks, such as `mockup`,
  whose draft the check cannot find. An output has only `type`, `name` and `item`, with a
  `type` of lower-case letters and digits in groups joined by single hyphens, at most 64
  bytes, and a `name` of 1 to 64 characters on one line. When a module adds a reader of the
  ids of the type to `items`, the `item` has the form of that reader, and is an id that the
  output has when the reader can read the output. For a type with no such reader, the
  `item` is 1 to 32 characters on one line. An option with a `proposal` fails in a question
  about the work item, as qory's questions format requires, and, in a new question, a
  `proposal` that is not text of 1 to 2000 characters. With an `item`, the `proposal` is the
  new wording of that entry; with an output and no `item`, it is the wording of a new entry
  of that output.
  `running-a-software-workflow` adds the reader of `acceptance-criteria`: an `item` is a
  criterion id that the criteria of the name of `about` have. For `main`, a check reads the
  draft at the top of the artifact folder when it is a file and no link, as for a file given
  to `check`; otherwise the check reads the newest version of that name. The questions check
  runs each rule of `questionRules` for the type of an output `about`, with the context of
  the run and the same question in the newest questions, and the check reads nothing of
  what a rule tests. The same skill adds the rule for `acceptance-criteria`, which reads a
  question in two cases: it has an option titled `Change AC-N`, `Make it met another way`
  or `Withdraw AC-N`, the three answers of a criterion that Build cannot meet as approved;
  or, in a check, the question is new and the newest report of the agent of `planner`,
  `check-writer`, `developer` or `debugger` (`build-planner`, `acceptance-check-writer`,
  `software-developer` or `software-debugger` unless `roles.json` binds another) has the
  line `Blocked: needs a change to criterion <about.item>`. A report of another agent does
  not count, unless the check finds no harness home: then the report of any agent counts.
  A question fails the rule with other than 3 options, with other than one option of each
  of the three titles, with the number of `Change AC-N` or `Withdraw AC-N` not the number of
  `about.item`, with no `proposal` on the change option, with a `context` that has no
  paragraph starting `**Why:**` or none starting `**Checked:**`, and with an `about.item`
  that is not the lower-case id, such as `ac-3`. A push reads no report, so such a question
  with none of the three titles passes a push. In a push, and in a folder with no such line,
  a question about a criterion with none of those titles, such as a question of the spec,
  has no such rule. The same skill adds a second rule for `acceptance-criteria`, for the
  question about a screen change that no demo criterion covers. It reads a question with an
  option titled `Undo the screen change`, or `Add AC-N: ` and more words. Such a question
  fails with other than 2 options, with other than one option of each title, with an Add
  title whose words after the id do not start with `Demo: `, in quotes or not, with an Add
  option whose `proposal` is empty or has no second part after a blank line, with a
  `proposal` on the Undo option, with a `context` that has no paragraph starting `**Why:**`
  or none starting `**Checked:**`, and with an `about.item`, since the Add option adds a
  criterion. The first part of the `proposal` is the text of the new criterion, and the
  second part has the steps of its demo. The same skill adds the reader of `feedback`, whose
  items are the ids of its points, and the rule for the question of a point, for an `about`
  of the type `feedback` or `acceptance-criteria`. The rule reads a new question whose id a
  point of the feedback has as `question`, in the draft `feedback.json` in a check, else in
  the newest version, and any new question with an `about` of the type `feedback`. A
  question fails the rule when it has fewer than 2 or more than 4 options, a `context` that
  has no words of the point in double quotes, or that goes on after them in none of the
  forms "can mean <reading> or <reading>", "cannot be built as written: <cause>" and "adds",
  "changes" or "removes", or an `about` other than that of the point. A push of questions
  reads no feedback, so there the rule checks only an `about` of the type `feedback`, with
  any words in double quotes;
- each entry of the questions, the review comments, the replies and the sources is a JSON
  object;
- the proposal's `## Track`: the line "Standard track." alone, or the line "Fast track:
  <kind>. <exact change>" with a kind that
  `skills/running-a-software-workflow/short-path.json` lists, then the line "Reason: " with
  its text; for the fast track, whose id is `track` of `short-path.json`, each changed file
  of the exact change in a code span and as a `file` entry of `sources.json`, whose ref
  matches no file pattern of a sensitive area of `short-path.json`, as the repository
  changes the lists (see [Change the lists of the fast
  track](extend.md#change-the-lists-of-the-fast-track)); and, for `check`, a record in the
  newest report of `proposal-reviewer`, which passed `report` with its text as it is now, of
  the exact `## Track` it read, with the result "clean". `report` requires that record,
  once, at the end of each report of `proposal-reviewer` that is not `blocked`;
- the proposal's `## Sources`: only list items, or only the line "No public page and no
  file.", and the same pages and files as `sources.json`; and each `file` ref;
- `targets.json`, with `--inputs` of an inputs.json that lists `destinations`, required, and
  else only when the proposal has it: only the member `targets`, 1 to 20 entries, each with
  only `id` and `why`; each `id` of the form `tg_` and 16 characters, once, and with
  `destinations`, one of their ids; each `why` plain text on one line of 1 to 500
  characters. Each `###` part of `## Proposed solution`, or the solution when it has no
  part, opens with the line `` Destination: `<id>` `` of an id of `targets.json`, and has no
  second such line. With `--inputs`, a `container` of `sources.json` that starts with `tg_`
  is an id of `destinations`. An empty `destinations` list counts as none;
- the refused characters and control characters of `artifact-text`, each link and image,
  `.qory/repositories`, and a path of the machine the run is on: `/tmp/qory-artifacts`,
  `/tmp/qory-destinations`, where qory copies the destinations, `/qory/`, `/workspace/`, a
  folder of `.qory`, a home folder by `~/`, `/Users/<name>/`, `/home/agent/` (the home
  folder in qory's agent image), the home folder of the user that runs the script, from
  `HOME` (only with two or more parts, or `/root`), and `/var/folders/`. A general top
  folder such as `/run/`, `/lib/` or `/tmp/` is no such path, and neither is another folder
  under `/home/`, so an app route such as `/home/orders/12` or `/run/12` passes. A route in
  a code span is no such path when the span has a method, such as `GET /home/orders/12`, or
  a link of the text has the route.

The types of Build and Verify are `pull-request`, `build-plan`, `build-report`,
`build-ledger`, `acceptance-lock`, `demo-script`, `demo-evidence`, `demo-video`,
`screenshot`, `verification`, `walkthrough` and `feedback`. The check of each JSON type checks
the file against the type's JSON Schema. The schemas are in `running-a-software-workflow/schemas/`.
For a custom type, `process.yaml` has the same schema as the type's `json_schema`, and
Qory Apiary reads it there. Qory Apiary checks a pushed version against the schema that it
stored for the workspace, so a workspace needs **Update from harness** after a schema
changes: a `build-ledger` with `reply` on a row fails a schema without `reply`.
`verification` is a standard type: its schema is the verification format of qory's
contract. A schema finding shows each member as its JSON
pointer, such as `/steps/0/pass`. A file that nests lists and objects more than 64 levels
deep gets one finding before any other step of the check, "Cut the nesting of
verification.json to 64 levels.", with the JSON pointer of the first list or object past
that depth; the deepest schema needs 5 levels. The pointer escapes each key, as JSON
Pointer does and then as JSON text does, so a line feed in a key shows as `\n`. The check
of a schema throws for a keyword, or a form of a keyword, that it does not apply, such as
a list of types as `type`.
`demo check`, `demo write`, `film todo` and the check of `demo-script` in a session read one
version of the demo scenarios, the newest version that a person accepted: the version that
`approved_version` in `index.json` is set to, or a newer version whose `decision` is the
`decision` of a criteria version above the approved one that a note links and that the
check passes, as the target of the criteria counts it (see the next paragraph). No other
version counts: not a version with no `decision`, as when Build proposes a scenario before
a member answers, not a version with the `decision` of another note or of a criteria
version at or below the approved one, and not a version that a person stored and no gate
approved. So its scenarios get no demo script and no film. With no version that
counts, the read has no scenario. When the store lacks that version, the read exits 3 with
the pull, "Run `qory artifact pull demo-scenarios --version <N>`, then check again." When
the store lacks a lock, the questions or the criteria version that the question rule reads
for a newer version, it exits 3 with the pull of that lock, of the questions or of that
criteria version. In the three verbs, each of these pull lines ends with "then run the verb
again." In a run, the three verbs pull the index, then the questions, the locks and the
criteria versions that a link needs, then that version of the demo scenarios, and read only
a file that these pulls returned and that `index.json` lists. Two reads cannot tell which
version a person accepted, and stay as they were: `end --offline` reads the base of the
run, and a folder with no `index.json` its highest version folder.

The push check of `demo-script` reads the version that `approved_version` is set to when the
store has that version, else the newest version: a push store has only the newest version of
each type that the check reads, and the check cannot pull. `demo write` records in the
script, as `source.sha256`, the SHA-256 of the scenarios file that it read. When the
approved version is not the newest version, which is all that the push check can tell from
`index.json`, and `source.sha256` is the `sha256` that `index.json` lists for
`demo-scenarios.md` of the approved version, the script passes with no compare against the
scenarios: the check compares no title, Evidence line or step, and does not see whether the
scenario exists or is removed, because the store has only the files of the newest version.
It still checks the schema, the file name, the waits and the build ledger. This also holds
when a person accepted the newest version by a link, which the push check cannot read. The
check never reads `source.version`. A script with no `source.sha256`, or with another hash,
such as the one of the newest version, is compared with the newest version. So when a newer
version that does not count changes a scenario, a script of that scenario with no
`source.sha256`, written from the approved version, fails the push, and fails it also after
the newer version counts: write the script again with `demo write`. The hash is a value of
`index.json` that an agent can read, so it shows which version a script states, not who
wrote the script. A pull writes a hidden character in a file as `<U+XXXX>`, so the hash of
such a scenarios file differs from the one in `index.json`, and its scripts are compared
with the newest version.

`build-plan`, `verification`, `walkthrough` and `acceptance-lock` read one criteria version,
the target: the approved version, or the newest version that a person stored after it (a
writer of kind `person` in `index.json`), or the newest version that a note links and that
the check passes. A run's version never counts. A version is linked to a note when its
`decision` is a non-empty string and its `decision_at` parses as a time; it counts when
`decision_at` is later than the newest lock that is older than the version, and the kind of
the `decision` passes. For an answer (`an_`), the question rule also passes (see
`acceptance-lock` below), or the newest lock locks that version: that lock passed the rule
when it was pushed, and a push store has the newest lock only, not the lock before the
version that the rule compares. `build-plan`, `verification` and `walkthrough` read
`acceptance-lock` and `questions` for this, as `acceptance-lock` does, so the four types
apply one rule, and a check and a push give the same result for the same facts, with one
exception: a push store has the newest lock only, so a push fails closed whenever the lock
before the version is not the newest lock (for example while `acceptance-lock` is withdrawn,
or when a later lock locks an older version), where a check that pulled that lock passes.
A version that fails the rule is never the target, and the finding shows the reason: a
criterion that the version changes with no answered question about it, or a lock or the
questions that the store lacks. For a store that lacks them, a check has the pull as its
first line (`Run \`qory artifact pull acceptance-lock --version <N>\`, then check again.`,
or `qory artifact pull questions`), and a push, which cannot pull, has the usual first line
and the reason.
The newest lock opens the version that it locks only while `acceptance-lock` is not
withdrawn, and only when the lock is live (no cancelled run wrote it, and it is no
withdrawal), the store has its document, and it locks that version: a later version that the
same answer links needs an answer about its version. The question rule reads the locks of
`index.json` that no cancelled run wrote and that are no withdrawal, also while `acceptance-lock` is
withdrawn. `matrix` pulls `acceptance-lock`, each live lock that the store lacks by its
number (a plain pull fetches one version), and `questions`, for the same target. The plan,
the verification and the walkthrough may read an older version than the one that Qory
Apiary feeds the run; a check that finds a newer version stops with a finding for a member.
One function, `criteriaTarget` of
`running-a-software-workflow/lib/build.cjs`, computes the target for the four types. A check
and a push read the versions in `index.json`, not the folders of the store, so that they
agree. The build plan, the verification and the walkthrough read the target before any other
check of the type, so that a finding of the read is the only finding of that check. A
finding on the files that a check or a push gets, such as "Remove notes.txt from the
files." with the line "A build-plan version has no file notes.txt." after it, comes before
the finding of the read.
With no approved version there is no target, also when a person stored a version: those
three types get "Write the build plan after a person approves the acceptance criteria.",
with the verification or the walkthrough in place of the build plan, and the lock gets its
line below. When `index.json` lists a version above the target, the push gets that version
in place of the target, and a check and a push of each of the four types get one finding,
such as "Ask a member to write the change in a request for changes." with
the line "Then push the build plan again: the run stored version 2 after the approved
version 1." after it, with the verification or the walkthrough in place of the build plan,
and "Then lock that version" for the lock. When the writer of that version is not of kind
`run`, the reason is "no member wrote the newer criteria version 2". When a note links
that version and no lock opens for it, the reason is the one that the lock check gives, such
as "Version 2 is linked to "xx_1", and no lock opens for a note of that kind.". Two criteria
versions of one number in `index.json` exit 3 with "Run `qory artifact pull`, then check
the build plan again.", with the verification, the walkthrough or the lock in place of the
build plan, and so does the check of one of those three types with no `index.json`. A push
store with no file of the target gets "Store the acceptance criteria before you push the
build plan." with the line "The push check found no version of them." after it. A check
whose artifact folder has no file of the target gets the finding to pull that version. The
words of a criterion are its first sentence in that version; as the check of the criteria
counts sentences, a sentence goes on after `e.g.` and `i.e.`. A text in quotes beside the
id may end with one `.`, `!` or `?` after the words. A quote ends after the criterion's
words, so a quote inside them, as in `The "Export" button`, stays in them. The comparison
ignores backticks and runs of spaces. Its finding starts with the fix, such as "Quote AC-2
in d-1 of build-plan.md as its first sentence.", and gives the words on the line after it,
"The first sentence of AC-2 is "..."."; when that line would have more than 200 characters,
it is "Copy the first sentence from AC-2 in the criteria." Beyond the schema, the checks
find:

- `pull-request`: a text without the parts `## Problem`, `## Change`, `## Tests` and
  `## Disclosed`, in this order, or with text before `## Problem`; a key shape of the scan
  for keys of `freeze` or a private key in the title or the text; a title
  with a character that qory drops, as `report-build` lists; and, from its schema, a
  `steps` entry with no `commit` or with a `step` of 0 or more than 128 characters; a
  title of 0 or more than 256 characters, of spaces and joiners only, or with a control or
  invisible character, such as a tab, U+200B, U+0600 or U+202E; and a text of more than
  20000 characters, with a control character but tab, line feed and carriage return, with
  an invisible character, or with a line that starts with `<!-- qory:start -->` or
  `<!-- qory:end -->`;
- `build-plan`: sections other than `## Summary`, `## Deliverables` and `## Commands`; more
  than 7 deliverables, or more than the number that a member's answer allows (see "The limit
  of 7"); an id other than `d-<N>`, or one id twice; a Criteria cell other than each
  criterion as its id, in any case, and its words in quotes, with `; ` between them, such as
  `AC-1, "Export saves a CSV file"; AC-2, "One row per item"`, so a cell with an id alone,
  such as `ac-1, ac-2`, is a finding; a text in quotes other than the criterion's words; a
  criterion that the acceptance criteria do not have, or have removed; a criterion in no
  row; a criterion planned as Tests with no path of a file with an extension in Check, such
  as `tests/export.test.ts`; a criterion planned as Demo with no scenario id in Check, such
  as `scenario-1`; a kind of command other than `targeted`, `lint`, `types`, `build`, `full`
  and `serve`, or one kind other than `targeted` twice; a `locked` row, which is no kind of
  the table; no row for one of `targeted`, `lint`, `types`, `build` and `full`; Test files
  other than globs in backticks on `targeted`, globs or `none` on `full`, and `none` on
  another kind and in a row with the command `none`; a glob that breaks the rule of `tests`
  in `check-commands.json`, such as a glob of one space (a glob is relative to the
  repository); an empty Result file, or one other than `none` in a row with the command
  `none`; a Result format that `lib/result-readers.cjs` has no reader for in a row with a
  Result file, or one other than `none` in a row with none;
  `{path}` or `{folder}` twice in a `targeted` command, or once in the command of another
  kind, read as "Default check commands" defines a placeholder; in the check of a session in
  a checkout, a tracked file that the Test files of two `targeted` rows match; a Source
  other than `repository: <file>`, `module: <name>` or `found: <file>:<line>`, or none for a
  kind with the command `none`; a Source `module: <name>` whose module offers no such
  command, as "Default check commands" lists; no `serve` when a criterion is planned as
  Demo; with a `serve` row, no line `App address: <url>` in `## Summary`, or a value that is
  no http or https URL whose host has only letters, digits, `.` and `-`, starts and ends
  with a letter or digit and has no `..`, or is an IPv6 address in brackets, where an http
  address goes in backticks, such as ``App address: `http://localhost:3000/` ``, because the
  check of links finds a bare http link; and, in `## Deliverables` or `## Commands`, a table
  with other columns than those that the check reads, or a second table with them. Only
  `plan-the-build`, which writes the plan, and `implement-changes`, which adds to it, may
  push one: in a push with `--inputs`, a plan of a session whose `qory.workflow.name` is
  another workflow is stopped with "Leave the build plan to plan-the-build: <workflow> may
  not push one.", and one with no name or inputs that cannot be read with "Leave the build
  plan to plan-the-build: only plan-the-build and implement-changes may push one." and the
  cause. A plan of `implement-changes`, in its push and in a `check` with
  `--inputs`, is compared with the version before it, which `context.history` returns: the
  newest version of `main` that is no withdrawal, the plan of the session's start or an
  earlier push of the same session. It may add a path to the Files of a row that the
  build ledger does not list as built, and add rows after the last. The check finds a
  changed `## Commands` with "Keep the section Commands of build-plan.md as version <N>
  has it.", a changed `App address:` line, a changed row that the ledger lists as built
  with "Keep row <d-N> as version <N> has it: the ledger lists it as built.", and a
  missing, moved or changed row, or a path taken out of its Files, with "Keep the Id,
  Change, Criteria and Check of <d-N>, and each path of its Files." With no version before
  it, the check finds "Leave the first build plan to plan-the-build." and "implement-changes
  only adds to a build plan, and no version of the build plan exists." The push check reads
  `build-ledger` for the built rows. Such a plan skips the compare of change mode: the
  criteria did not change;
- `build-report`: sections other than those of the standard track, `## Summary`,
  `## Steps`, `## Review rounds`, `## Replies`, `## Checks`, `## Counts`, `## Not run` and
  `## Left out`, or those of the fast track, `## Checks that the change is <kind words>`,
  `## Not run` and `## Left out`, with `## Escalation` after them when the session
  escalated; text before the first `##` heading of the standard track; a heading of the
  fast track's first section that does not start with "Checks that the change is " and
  some text. The fast track has its opening before the first heading, and the check
  compares neither the opening nor the rows of its sections with anything. In a report
  with `## Escalation`, the check finds a first line other than `# Build report: not a
  Fast track change`, a first line of the section other than the line of what a member can
  pick, a section with no line that starts with "The run sent no draft to the
  destination.", and a section without `### Why the change is not for the Fast track` and
  a line under it. The lines have the ids of the tracks of `process.yaml` as names, as
  `trackName` builds them, such as "Fast track" from `fast-track`, and the names of its
  stages. The check compares neither the point nor the lines under the heading. In a session
  with the build ledger, the check renders each section of the standard track from the
  records again, as `report-build` lists, and `none` is a valid body of `## Left out`;
- `build-ledger`: a file other than one line of compact JSON, the text that
  `JSON.stringify` writes for its value, with at most one newline at its end; an id outside
  `plan`, `checks`, `small-change`, `revert`, `deliverable:d-<N>`, `fix:<id>` and
  `script:scenario-<N>`, with `#2` or `#3` for a script's correction; an `id` and `pass`
  twice, or a `pass` other than one more than the highest `pass` of its `id`; a `report` of
  more than 8,192 bytes or a `detail` of more than 1,000 bytes as written in the file, where
  an escape such as `\u00e9` counts its 6 bytes; and a row of the newest version removed or
  changed, but `replays`, and on a `running` row the members that `step end` sets. Its file
  may have up to 1 MiB, the size limit of the type, where every other draft has at most
  256 KB. A newest version nested deeper than 64 levels exits 3 with "Report to a member:
  build-ledger version <N> nests deeper than 64 levels.", before its rows are compared;
- `acceptance-lock`: any lock when `index.json` has no approved criteria version, with the
  one line "Ask a member to approve the acceptance criteria, then lock the checks: no
  version is approved.", also when a person stored a criteria version, because a person's
  upload adds to an approval and replaces none; any lock other than the newest lock again or
  a new lock of the target; a check of a criterion that the lock's criteria version does
  not plan as Tests; and a lock with no check of a criterion that its criteria version plans
  as Tests, with the line "Add a check of ac-2 to acceptance-lock.json, then lock again."
  and the line "Criteria version 1 plans ac-2 as Tests, and no check of the lock has it.".
  A lock with the JSON value of the newest lock in `index.json`, in other white space or
  another order of members, is that lock, and passes again. A new lock passes
  only at the target, and only when the target is not older than the criteria version of a
  lock in `index.json`, and either the target is the approved version and no lock locks it,
  or a person stored the target after the newest lock, or a note links the target and is
  newer than the newest lock. With no lock before, any upload of a person counts. An upload
  with no `at` that parses as a time counts as older than every lock, and a lock with no
  such `at` as newer than every upload. A criteria version is linked to a note when its
  `decision` is a non-empty string and its `decision_at` parses as a time. A linked version
  counts when `decision_at` is later than the `at` of the newest lock; a cancelled version
  and a withdrawal never count. The kind of the id in `decision` is its prefix: `gd_`, `es_`
  and `rc_` are free text, which the check cannot bind to a criterion; `an_` is the answer
  to a question; a lock of a version with any other prefix is refused. For an answer, each
  live criterion that the version changes or removes since the criteria version that the
  newest lock locks, a Demo criterion included, needs a question in `questions` whose `about`
  has the type `acceptance-criteria`, the name `main` and that criterion as `item`, and whose
  `answer.at` is later than the lock. The lock has `/criteria/sha256`, an object that maps
  the id of each live criterion of the version that it locks to the SHA-256 of the
  criterion's text and check, made as `criterion_sha256` is made. `lock` fills it, and the
  check recomputes it. The rule compares the recorded hashes with the hashes of the
  version: an id with another hash, or an id that is no longer live, is changed or removed,
  and a criterion that the version only adds needs no question. A lock counts every
  criterion as changed, with no migration, when `/criteria/sha256` is missing, is empty or
  has a value that is not 64 lower-case hexadecimal digits; a check of the lock whose
  criterion the member lacks counts that criterion as changed too. The time of an answer
  can be trusted because the questions store of Qory Apiary does not accept a run's write
  of an `answer`, so only a member's answer has one, and the server sets its time. The
  rule does not apply when a counted version above the locked one is linked to a free-text
  note newer than the lock, a known gap: such a note can contain any change, and the check
  cannot bind it to a criterion. The rule fails closed when the store lacks the lock before
  the version, the version, or the questions that index.json lists. A push store has the
  newest lock and the newest criteria version only, and the rule needs no older criteria
  text, so a push binds an answer as a check does. The rule reads `questions`, so
  `acceptance-lock` reads `acceptance-criteria` and `questions`. A push also reads
  `build-plan`: it fails a lock when the push store has no build plan ("Store the build plan
  before you push acceptance-lock.json."), when the newest build plan has no `targeted`
  command, and for each check whose path no `targeted` row matches, two rows match, or
  that has a character other than letters, digits and `. _ / @ + -` or a first `-`, whose
  row has no command, whose `command` is not the command of its row filled with its path,
  as `run locked` builds it ("Set the command of the check of ac-1 to the command on the
  next line, then lock again."), or whose `format` is not the Result format of its row. It
  fails checks of two criteria at two paths of one folder under a `{folder}` row ("Put both
  checks in one test file, or in separate folders."): one run of the folder would judge
  both. This rule also applies to the newest lock pushed again. When qory gives the push a
  read-only clone of the pushed commit, as `push acceptance-lock --clone <folder>`, the
  push hashes each locked file in that clone, a check file or a support file, and fails a
  lock whose file differs ("Lock the checks again: <path> differs in the pushed commit.") or
  is missing there ("Commit <path>, then lock the checks again."). It reads the files
  without following a link and runs nothing from the clone. A file with `repository` is
  hashed at `.qory/repositories/<repository>/<path>` of the clone, where qory clones each
  further repository at its start commit, and a missing folder or file there is missing. A
  file that an agent wrote under `.qory/repositories` reaches no commit, so it fails there.
  Without `--clone`, the push compares no file.
  A version's `note` never counts, because the run that stores the version writes the note.
  `criteriaTarget` uses the same test (`linkProblem` of `lib/build.cjs`) beside the newest
  lock that is older than the version, for all four types. Each check of a lock has a
  `criterion_sha256`, the SHA-256 of the criterion's text and check in the version that the
  lock locks, which `lock` fills and the check recomputes. A new lock keeps the checks of
  each criterion that did not change, as a whole list, because the push store has only the
  newest lock and the newest criteria version, so "unchanged" is the same
  `criterion_sha256`: the checks of that
  criterion in the new lock and in the newest lock must have the same `sha256`, `path`,
  `repository`, `failed_with` or `not_run`, and `criterion_sha256` each, so that a changed
  check is refused, and so is a second check that the new lock drops. The `command` and the
  `format` are left out: `lock` writes them from the build plan, so a kept check takes the
  command of its row in a newer plan, and the push check holds every command to the plan.
  A kept check whose command changed, and that has `failed_with`, is no longer proved by
  that exit, so `lock` runs it with the new command, as `run targeted <path>` does, with
  the same checkout, time limit and record in `.reports/runs/`, and writes the exit of a
  red run as its `failed_with`. Off the base, where `run targeted` runs no check, it writes
  `"not_run": "branch-commits"` in its place, and Verify runs the check first. A green run
  proves nothing, and the writer cannot change a kept check: `lock` exits 1 with the line
  of a relock that changes more than its commands, "Ask a member to write the change in a
  request for changes.", whose second line has what the member writes: "In that request,
  change ac-3, so that its check is written again: "tests/a.test.ts" passed with the
  command of its targeted row, so it proves nothing.".
  A run that did not happen gets the same line, with "did not run with the command of its
  targeted row" and the fix of the stop. With either, `lock` writes nothing. For such a
  check alone, the compare leaves out `failed_with` and
  `not_run` too. A kept check with `not_run` keeps it and runs no check.
  The newest lock again with other commands passes as a new lock only when all four hold:
  it has the criteria version of the newest lock, which is the target; it has the same
  checks, none dropped and none added; every member other than `command` and `format` is as
  the newest lock has it, but `failed_with` and `not_run` of a check whose command changed;
  and every `command` and `format` is that of the row of its check in the newest build
  plan. Any other lock of that criteria version needs a newer criteria
  version that a member stores. A run locks again when the build plan changes the command
  of a row, with no criterion that changed. A support file of the newest lock keeps its
  hash: a new lock that lists its path (with `//` collapsed and the repository in lower
  case) with other bytes is refused, so a helper that changes gets a new path, and a new
  lock that leaves it out is refused while the lock keeps a check of an unchanged
  criterion. The lock links a support file to no criterion, so every support file stays
  listed. When the store lacks the newest lock, the check fails closed with "Report to a
  member: the store lacks acceptance-lock version <N>.". A finding has the fix to set the
  criteria version only to the target, and only when a lock of the target passes: a new
  lock, or the newest lock again when it locks the target. Else, with an approved version,
  the finding opens with its one action, "Ask a member to write the change in a request for
  changes.", and its second line has the next
  step and the reason after the colon: "Then lock that version: acceptance-lock version 1
  already locks criteria
  version 1." or "Then lock that version: no member wrote criteria after acceptance-lock
  version 1, the lock that counts." or the reason that a linked note opens no lock, such as
  that it is from before the lock; a run passes the line
  to the member as a point, as `running-a-workflow` lists under "Locked files". A finding
  line shows a version from 1 to 999999 in digits, and any other version,
  outside a folder path, as "over 999999" or "below 1", so that no line is longer than 196
  characters. The check of Tests reads the lock's criteria version only when it is the
  newest criteria version in `index.json`, because the store of a push has only the newest
  criteria version. So a check and a push of a lock get the same findings: when a run stored
  a version above the target, every lock gets the finding with that one action. A check
  whose artifact folder has no file of the lock's criteria version gets the finding to pull
  it, and a push store with no criteria version gets a finding. A check compares the lock
  with every lock in `index.json`, and a push with the newest lock, the only lock in the
  push store. With no `index.json`, the check exits 3. A lock in the store that `index.json`
  does not list, or a lock in `index.json` that the check reads and the store does not have,
  exits 3 with the line "Run `qory artifact pull`, then check the lock again.". A lock that
  a cancelled run wrote, with `cancelled` set to true in `index.json`, counts for nothing:
  it is no lock before a new lock, never the newest lock, and the check needs no file of it.
  The same holds for every type: the newest version of a type, the approved criteria version
  and the criteria versions that a person stored leave out each version that a cancelled run
  wrote. While the newest version of a name that no cancelled run wrote is a withdrawal,
  which `qory artifact push --withdraw` stores with `withdrawn` set to true, the checks
  leave out the name, as qory does, until a later push of files. Two kinds of checks are
  the exception. A withdrawn lock fails closed, because a lock protects checks that a person
  approved: `lock --verify` and `run locked` exit 3 with "Report to a member:
  acceptance-lock was withdrawn, so the locked checks cannot be verified.", and the locks
  before the withdrawal still count for a new lock. The checks of the ids of
  `acceptance-criteria`, `decision-record` and `demo-scenarios`, and of the rows of
  `build-ledger`, and the planned demos that the checks read from the criteria, use the
  newest version that is no withdrawal, so a withdrawal and a new push drop no id, row or
  demo. A push after a withdrawal of these types or of the lock reads that earlier version,
  which qory mounts in the push store. A push store that still lacks it exits 3 with "Report
  to a member: the push store lacks <type> version N from before the withdrawal.", and a
  check or `end --offline` exits 3 with the line to pull that version. A push store with the
  newest lock that counts gives the push the same result as the check. A push store with
  the newest lock by number, cancelled or not, gives it only when the store also has the
  file of the lock that counts. Else the push cannot read which criteria version the lock
  that counts locks, so only a person's upload, or a free-text note, after that lock opens
  a new lock;
- `demo-script` and `demo-evidence`, one file `scenario-<N>.json` per scenario: a file name
  other than the `scenario`. A demo script whose scenario is not in the approved demo
  scenarios, or is removed, and a title, a step count, a step number, a step's `title` or
  `expected` other than the scenario's title and step table. A demo script that differs from
  the one that the newest done step `script:<id>` of the newest `build-ledger` froze, unless
  the ledger has the next step `script:<id>#2` or `#3`, in any state, and any change after
  the third done step. A demo evidence with no
  demo-script version of its scenario, a step count or a step `title` other than the
  script's, where a step that the run did not reach has the verdict `not-reached`, and a
  `script` or `media` of another name, or `media` of another type than the evidence;
- `demo-video`: files other than `scenario-<N>.mp4` and `scenario-<N>.vtt` of one scenario;
  a WebVTT file that does not start with `WEBVTT`, whose first cue does not start at
  `00:00:00.000`, or whose cues differ in count or text from the steps of the newest demo
  script of the scenario. The check reads no byte of the film;
- `screenshot`: pictures other than `scenario-<N>-step-<S>.png` of one scenario, one per
  step of the newest demo script of the scenario, and any picture of a scenario whose
  script has the evidence `film`. A version of pictures of pages, which the fast track
  pushes as the artifact `pages` and the check reads under any name, has only
  `pages-<N>-<width>.png`, at each width that `film pages` takes, 360, 768 and 1280 px,
  for each page from 1 to the highest, and at most 3 pages, because a version has at most
  10 files (`SCREENSHOT_MOST_FILES` of `lib/capture.cjs`); a version
  with pictures of pages and of a scenario is a finding;
- `verification`: a `target_version` that is not a full commit id, 40 or 64 lower-case
  hexadecimal digits, though the format of the contract accepts any version of a target; a
  criterion that is not removed and is in neither `matrix` nor `not_verified`, or in them
  twice, such as in both; a criterion there that the criteria do not have, or have
  removed; a text in quotes beside the id of a criterion that the criteria have, other
  than the criterion's words, in an `evidence` or a `reason`; the `evidence` of a `met`
  criterion whose check is `Demo: <title>`, unless it starts with `Demo video: scenario-N`
  or `Pictures: scenario-N`, where `N` is a number from 1 to 99 and the next character is no
  letter, digit or hyphen, the form that Qory Apiary links to the scenario's evidence; and,
  in a check, a state above the record of the verb `matrix`, `.reports/matrix-record.json`
  of the artifact folder: a `met` criterion that the record has as `not_met` or has not at
  all, a `not_met` criterion that the record has not at all, or a `target_version` that is
  not the commit of the record. A check with a record that is missing or is not a record of
  `matrix` has one finding that starts "Run matrix --version <N>", so a `verification.json`
  typed by hand fails. A push reads no record;
- `feedback`: a source whose `kind` is not the one of its id: `note` for `gd_`, `es_` and
  `rc_`, `comment` for `cm_`, and `answer` for `an_`; a `cm_` key that is not the one of the
  source's time and text; a new source that differs from its note, or that has none; new
  sources in another order than `feedback open` prints them, because a later check pairs
  equal answers in the stored order; in a check, an open note that is no source; a changed
  or missing source or point of the newest version; a point id out of order; a `quote` that
  is no part of the source's text, or, for an answer, of the note beside its option; a
  member that the sort does not have, or lacks; an `item` that is no id of the `output`, or
  a criterion that the criteria do not have; a `criterion-change` whose source has a `cm_`
  key, or in a work item with no acceptance criteria; a new `criterion-change` of a
  criterion whose source is an answer to a question about another item, as `feedback open`
  pairs them; a new answer in which the member picked `Change AC-N` or `Withdraw AC-N` with
  no `criterion-change` of the criterion of its question, or `Make it met another way` with
  no `fix`, or with a `criterion-change` of that criterion whose `quote` is not in the note
  beside the option; a new answer to the question about a screen change in which the member
  picked `Add AC-N` with no `criterion-change` of `acceptance-criteria` with no item, or
  with a second such point or a `criterion-change` of `demo-scenarios` with no item, which
  adds a scenario, or picked `Undo the screen change` with no `fix`, or with a
  `criterion-change` of `acceptance-criteria` with no item whose `quote` is not in the note
  beside the option (an `Add AC-N` or `Undo` pick counts only on a question with no
  `about.item`, and a `Change AC-N`, `Withdraw AC-N` or `Make it met another way` pick only
  on a question with one); a question of two points, or one that the newest questions
  have; in a check with a draft `questions.json`, a point whose question it lacks, and a
  new question of a point that breaks the rule for the question of a point, whatever its
  `about`; a `reply` of more than 3 sentences; and, in a push, a new point with no `reply`;
- `walkthrough`: a file that does not start with `# Walkthrough: <title>` and one header
  line `Commit <7 or more hex digits>`, optionally followed by ` · <text>`, with no other
  text before the first `##`. The commit must be the start of the verified commit, the
  `target_version`: in a check, that of `verification.json` at the top of the artifact
  folder, else of the newest verification version; in a push, that of the newest
  verification version, which the push check reads. The counts after the commit, such as
  `· 4 files · 41 lines`, are not checked. With no verification, the finding is "Push the
  verification before the walkthrough.", with the line "The artifacts have no verification
  version." after it. A verification whose `target_version` is no full commit id is a
  finding of the walkthrough too, in a check and in a push. Then the sections
  `## What and why`, `## Changes, in <order rule>`, `## Criteria`, `## Risk on merge` and
  `## Not checked`, in that order, and no other. `## What and why` has at most 120 words and
  exactly one bullet each for `Problem`, `Approach`, `Not chosen` and `Shortcoming`, and no
  other line; the first three end with a `path:line`, `path:line-line` or
  `matrix row AC-<N>`, with the id in any case, and `Not chosen` needs no source.
  `## Changes` has at most 7 groups, `### <N>. <name>` from 1 in order, then
  `### Other changes` last; a purpose of at most 2 sentences; one line for each file that
  starts with its path in backticks; at most 2 Mermaid diagrams in the whole file, each in a
  numbered group and one that Qory Apiary draws, and no other code block. A block that is no
  Mermaid diagram is a finding and counts toward no limit. `## Criteria` is one table with the
  columns `Criterion`, `Changes` and `Evidence`, one row for each criterion that is not
  removed, with the id and the criterion's words in quotes, the numbers of existing groups,
  and `matrix row AC-<N>`. `## Risk on merge` has `- Undo:` and `- Affects:`. `## Not checked`
  reads `Nothing.` or is bullets. The check also reads `.reports/changed-files.json`, which
  the verb `files` writes: each changed file is in exactly one group, no file that the
  change does not touch is listed, a file moved with no change (`R100`) or marked
  `linguist-generated` is under `### Other changes`, a change under 30 changed lines has one
  group besides `### Other changes`, and the `head` of the record is the verified commit. A
  check with no such file has one finding, "Run files to write .reports/changed-files.json,
  then check walkthrough.md again."; a push reads the file only when the store has it, because
  qory mounts the store of the pushed type alone.
  `shortcut:` a push reads a list that a session wrote, so it cannot tell a list that a
  session altered; replace it when qory mounts a record that no session writes.

A Build session records each step it runs in the build ledger, so that a session that stops
resumes where it stopped, and a step that is done replays and does not run again. The verbs
`step` and `resume` of `checks.cjs` keep the rows, in `verbs/ledger.cjs` of
`running-a-workflow`: the pass of each id, the state, the agent starts, the report, the
replays, the 101st row and the escalation `ledger-full`. Each new row has `run` and
`session`, the id of the session that started it, as the mark of the session has them. A
row written before these two members has neither. `ledger` of
`running-a-software-workflow/workflow-checks.cjs`, in `lib/ledger.cjs`, adds the type
`build-ledger` and its schema, the ids, the members `base`, `commit`, `script_sha256`,
`severity`, `escalated` and `reply`, and the checks of edits made outside a step. `step
begin` of a step `fix:f<N>` writes `severity`: `non-blocking` when the
`open-findings.json` beside the input file of `--inputs` lists the finding so, else
`blocking`, also when that file cannot be read. qory writes that file, but the session
gives the `--inputs` path, and nothing checks that the file beside it is the one of qory,
as `report-build` reads it too. The severity only leaves a failed fix out of the counts of
`review-changes`: qory keeps the finding open either way. In a stack with no such rules,
the verbs `step` and `resume` exit 3.

Each change of the ledger pushes a new `build-ledger` version with
`qory artifact push build-ledger`, from a file in a new temporary folder that the verb
removes, and then writes the same bytes to `build-ledger.json` at the top of the artifact
folder, the draft, and to `.reports/build-ledger.json`, its copy. A failed push leaves both
as they were, exits 3, and its line starts "Run checks.cjs resume, then <verb> again",
because the push may have stored the version. `step begin` and `step end` read the copy,
else the version that `resume` reads, else an empty ledger. The push stores the version
outside the artifact folder, so the newest version there is the one that `resume` pulled.
The guard of `.reports/*.json` denies an agent writes to the copy, so an edit of the draft,
such as a row marked `done`, changes no row that the verbs read.
The verbs also write `.reports/ledger.json`, the mark of the session, which no push sends,
and `points.json` at the 101st row. The mark contains the id of the session, the head at
which the session started, and the rows that crashed in a session of the same run. The id
is the pair of `qory.run_id` of `inputs.json` in the harness home, the run id that every
session of a run shares, and `QORY_SESSION`, the number of the session in the run, 1 for
the first. An unset or empty
`QORY_SESSION` counts as 1, because qory 0e02282 sets none. Only `checks.cjs` writes the
mark: the guard of `.reports/*.json` denies an agent any write to it.
Without that run id, or with a `QORY_SESSION` that is not a whole number from 1 to 999999,
`step` and `resume` exit 3. The line of a failed command shows the name of the program,
`qory`, not its path.

The copy and the mark each have a lock, `.reports/build-ledger.json.lock` and
`.reports/ledger.json.lock`, which `withLock` of `lib/base.cjs` takes, as `report` takes the
lock of `results.json`. `step begin`, `step end` and `resume` each take both locks, the
copy's first and the mark's second. A call waits while another call holds a lock, and the
fixed order means that no two calls each hold the lock that the other waits for. Each holds
them from its first read to its last write, across `qory artifact pull` and
`qory artifact push`, so two calls in one artifact folder never push from the same version,
and each of them that exits 0 is in the newest stored version. Calls in two artifact folders
share no lock, and the push check, which ignores `replays`, does not refuse a push that
loses a `replays` count of the other folder. A lock is taken over only when the process
whose id it contains no longer runs, or when it is empty and older than 5 s, `EMPTY_AGE` of
`lib/base.cjs`: a call writes its id into the lock right after it makes it. A lock with an
id of a running process is never taken over by its age, so a long push keeps its lock. A
call that waits for a lock longer than 10 s, `LOCK_WAIT` of `lib/base.cjs`, pushes nothing,
exits 3, and its first line is "Run <verb> again after the other call finishes: another
call held the ledger lock for 10 s.", followed by the lock that still exists. So two calls
at once, such as from the session and from an agent with a shell, lose no row or mark of a
call that exits 0. The guard of `.reports/*.json` denies an agent a write to either lock.

- `checks.cjs resume`: once, at the start of each Build session. It runs
  `qory artifact pull build-ledger`, which at qory 0e02282 exits 0 and writes no folder of
  the type when the work item has no version, so the ledger then starts empty. It writes the
  newest version as the draft and its copy, marks each `running` row `failed`, because its
  session stopped while the step ran, and writes a new mark of the session over the earlier
  one. The new mark lists each row that a session of the same run started and left
  `running`, from the mark that the earlier session left in the artifact folder, and keeps
  the rows that the earlier mark lists as crashed. With no version, it removes the draft
  and its copy. The version it reads is the one that the push check of `build-ledger`
  compares a new version with: the newest version of `main` that `index.json` lists and no
  cancelled run wrote, and while `main` is withdrawn, the newest such version before the
  withdrawal. A version folder that `index.json` does not list, such as one that an
  earlier pull left, counts for nothing. When the listed version has no folder, it exits 3
  with the line to run `qory artifact pull build-ledger --version <N>`, because a plain pull
  skips the version before a withdrawal. Only with no `index.json`, or one that does not
  list the build ledger, the highest version folder counts.
  For
  each such row it prints "Run <id> again." and the line "Its pass <N> of <id> stopped
  while it ran, so step begin starts pass <N+1>.", then a line with the counts of rows,
  done rows and escalations.
- `checks.cjs step begin <id> <workflow> [--inputs <path>] [--artifacts <folder>] [--notes]
  <file>...`: before each step, after `resume`. With no mark, or a mark of an earlier
  session, it exits 3 with "Run checks.cjs resume first". `--inputs` and `--artifacts` may
  stand anywhere after `<workflow>`, each once. Before any change, `step begin` takes the
  build plan of the point of the full ledger from the folder of `--artifacts`, or of
  `qory.start_artifacts` in the inputs.json of `--inputs`, the build plans that qory pulled
  at the start of the run. With `--inputs`, a file without `qory.start_commits` or
  `qory.start_artifacts` exits 3 with "Give --inputs the inputs.json that qory wrote for the
  run." Without either flag, the build plan is the newest pulled version in the artifact
  folder of the session, never a draft. `<id>` is the row's id, such as `deliverable:d-2`,
  `<workflow>` the session's workflow, and `<file>...` the step's inputs, its skill file and
  its role's agent file. `inputs` is the SHA-256 of the JSON list of the SHA-256 of each
  file, in the order given, so a path on one machine or another counts for nothing. With
  `--notes`, `step begin` runs `qory work-item show`, and the list also has `note <id>` for
  each note whose `kind` is `request_changes`, `move` or `escalation` and whose text is not
  blank, sorted by id, so a new note of a person starts a new pass and the order of `notes`
  counts for nothing. With no such
  note, the list is that of the files alone. When `work-item show` fails, prints no list
  `notes`, or prints such a note with no `id`, `step begin` starts no row, prints "Start no
  agent: step begin could not read the notes of the work item." with the cause, such as the
  first line that the command printed, and exits 3.
  The row of `<id>` with the highest `pass` replays when it has the same `inputs`, the state
  `done`, and a `commit` that the head has: `step begin` prints its report, then "Replay
  <id> from pass <N>: start no agent and push nothing again; its report is above.", and
  exits 0. With `--notes`, when the row with the highest `pass` is `done`, the done row of
  `<id>` with the highest `pass` among those with the same `inputs` replays in the same way,
  also below it: a note that closed asks for nothing new. After a `failed` row, no row
  replays, because the work of that pass may be on the head. A pass that ran while a note
  was open has no row with the `inputs` of the files alone, so when every note has closed, a
  new pass runs. It adds 1 to the row's `replays`, up to 100, once per session, and only in a
  session that did not start the row. Else it adds a `running` row with the next `pass`,
  and with `--notes` the row has `notes`, the sorted ids of the notes of the pass. It
  prints "Run <id> as pass <N>: start its agent, then run step end.", and exits 0. It adds
  no row, and exits 1, while a row is `running`, when the checkout has a change or the head
  breaks the chain of `base` below, and when the ledger has 100 rows.
- At 100 rows, `step begin` prints "Start no new step: the ledger has 100 rows, its limit.
  End the session with escalate." and exits 1, before any agent starts or any commit is
  made. It adds to `points.json` one point with the action `run_again`. Its text starts "The
  build is at its limit of 100 build steps, so another round stops at once, and", and ends
  "<k> of <n> criteria are not built:" with the first sentence of each, in quotes, without
  its full stop and with ' for each ". Texts that do not fit in 500 characters end the list
  with "and <m> more, listed in the acceptance criteria of this work item." Its fix is then
  "Pick Accept as it is, or close this work item and make a new one for the criteria that
  are not built." A criterion is not built when a deliverable of the build plan that lists
  it has no `done` row at its highest `pass`, or when no deliverable lists it. The build
  plan is the one that `step begin` takes, as its flags give it, so a plan that the session
  pushes again changes nothing with `--inputs`. The criteria
  are the version that the build plan is checked against. When every criterion is built, the
  text ends "every criterion is built." and the fix is "Pick Accept as it is, or close this
  work item." With no build plan or no criteria, the text counts the `deliverable:` rows
  that are not `done` instead, the planned changes, because it read no criterion: "<k> of
  <n> planned changes are not built.", or "no planned change is built." with no such row,
  each with the fix "Pick Accept as it is, or close this work item and make a new one for
  the planned changes that are not built." When each such row is `done`, the text ends
  "every planned change is built." with the fix "Pick Accept as it is, or close this work
  item." When `points.json` already has 20 points, its limit,
  the point of the full ledger replaces the 20th, and `step begin` prints a line with the
  text of the point it removed. It records the escalation `ledger-full` once per session,
  while the ledger has fewer than 20 escalations; a failed push of it is a finding line
  before the refusal. A step that replays adds no row, and replays with a full ledger too.
- `checks.cjs step end <id> done|failed`: after each step, on the `running` row of `<id>`.
  It sets `state`, `ended_at`, and from its flags: `--report <file>`, the agent's last
  report, a file under `.reports` of the artifact folder and no link, as `report`;
  `--attempt <agent>,<role>,<tier>`, once per agent start, at most 3 times, to which
  `step end` adds the model: the `model:` of the agent file in the plugin folder, else the
  `model` of the `settings.json` in the plugin folder or beside it, else `unknown`, the
  runtime's default. The plugin folder is `claude/plugin` in a run and `claude/` or the
  checkout's `.claude` in a session that reads the checkout. In a Codex session, the model
  is the `model` of `agents/<agent>.toml` of the Codex home, else the top-level `model` of
  its `config.toml`, else `unknown`. The Codex home is the plugin folder when it has
  `config.toml`, as `codex/` has. For a session that runs the skill from the checkout's
  `.agents`, it is the folder of `CODEX_HOME`, which qory sets only for a Codex launch;
  with no `CODEX_HOME`, or one with no `config.toml`, the model is `unknown`, because amp,
  any, copilot, cursor, goose and opencode read `.agents` too. A file that is no regular
  file of at most 64 KiB, or a top-level `model` that is not a string of one line, gives
  `unknown`. qory writes no tier into the Codex agents of a home composed for Codex and
  another runtime, so each of them gets the model of `config.toml`. `step end` exits 2 for
  a value with other than 3 parts, such as a model as a fourth part, and line 2 of its error
  has the cause: the number of parts, the agent or role that is no name, or the tier;
  `--pushed <type>/<name>/<version>`, once per version the step stored, at most 4 times;
  `--escalated finding`, as `escalated`, for a pass of the fast track that went to a member
  for a finding of a review with no start of an agent; and
  `--script-sha256 <sha256>`, as `script_sha256`, which a `script:` step needs to end
  `done`. It must be the SHA-256 of `.demo/<scenario>.json`, the reviewed file; another one
  is the finding "Run demo run <scenario> again, and give --script-sha256 the SHA-256 it
  prints." of `done`. A report over 8,192 characters, or over 8,192 bytes as written in the
  ledger, is a finding of `done`, and so is a list `Left out:` in the report that
  `report-build` cannot read, for which `done` prints "Fix the list Left out: of your
  report." and the cause of each such list. The report of a step `fix:f<n>`, the fix of a
  finding of the work item, needs one line `Reply: fixed: <what changed>` or
  `Reply: disputed: <why>`, also as `**Reply:**`, with a reason. Without it, `done` exits 1
  with "Add one line Reply: fixed: <what changed> or Reply: disputed: <why> to the report of
  <id>." and the cause: "The report has no line Reply:.", "The line Reply: has no reason."
  or "The report has <n> lines Reply:.". The report of a step `fix:p<n>`, the fix of a point
  of a member's feedback, needs one line `Reply: fixed: <what changed>`: without it, the
  first line is "Add one line Reply: fixed: <what changed> to the report of <id>.", and with
  `Reply: disputed:` it is "Write Reply: fixed: <reason> in the report of <id>." with the
  cause "A person's point has no dispute.". `done` also sets the head as `commit`, and on a
  step `fix:f<n>` or `fix:p<n>` the reply as `reply: {kind, reason}`, with the reason in plain
  text and cut at 2,000 characters. qory posts the reply of `fix:f<n>` to the finding after
  the session, and the build report lists both under `## Replies`; a `failed`
  row gets no `commit` and no `reply`. `step end failed` always records the row: a report
  that is too long or cannot be read is left out, with a line that says why, and the verb
  exits 0.

The chain of `base`, the commit a step started on, holds within one session only, because
commits outside a step happen between sessions, such as a commit that a person makes, and a
cancelled run can leave its commits on no branch. qory pushes the pull request, so no
commit of a session is for the push. A row replays only when its `commit` is an
ancestor of the head, so a step whose commit is lost runs again at its next `pass`. Each row
of a session takes the `commit` of the session's newest row that has one, else the head at
which the session started, from the mark, and `step begin` refuses it when the head is
another commit: "Return the checkout to <base>, where <id> ended.", or "where the session
started.", with the head on the line after it. So a commit between `resume` and the first
step, a commit between two steps of a session, and the commits of a failed step stop the
next `step begin` before any row is pushed. When a failed step left a commit, the line is
"Run git reset --keep <base>", with the full id of `base`, 40 or 64 hexadecimal digits,
and no full stop after the id, and the line "Then run step begin again: the failed step <id>
left the commit <head>." after it. The session runs that command as printed, because it goes
on from `base`, and a rule that allows only `git reset --keep` with a full commit id takes
it. A full stop after the id would be part of the command that the rule reads, and the rule
would deny it.
`git reset --keep` keeps each file that differs from the head, and the reflog of git keeps
the failed step's commits.

`step begin` also refuses a checkout with a change, before it checks the chain, with the
same rule for a change as `step end done` below. `step begin` and `step end done` both need
a checkout with no change, so each change after a failed step is that step's. When the
newest row of the session is `failed`, the line is "Run git stash push --include-untracked
-- ':/' ':!/.qory', then step begin again.", with the line "The failed step <id> left <n>
files changed." after it, and the session runs that command: the stash keeps the files, and
`.qory/` stays as it is. Else the line is "End the session, and keep the checkout as it
is.", with the line "<n> files changed outside a step, such as <file>." after it, and no
command runs.

A crashed step is a row that a session of the same run started and left `running`, which
`resume` marks `failed`. When that row is the newest row before the session's rows, and the
head at which the session started follows the row's `base`, the changes and the commits
after that `base` are the crashed step's. The session then starts at that `base`, not at
the head that `resume` recorded, and its first `step begin` gets the lines of a failed step:
the stash line for changed files, then the reset line for the crashed step's commits, with
`base` as the commit to return to. A crashed step of another run gets neither line, because
the commits of its checkout may be a person's.

A step whose file a reviewer reviews ends `done` only with a passing report of that
reviewer. For the plan it is `plan-reviewer` on `build-plan.md`; for `checks` it is
`check-reviewer` on `acceptance-lock.json`; and for a demo script, the first one
`script:<scenario>` or a correction, it is `check-reviewer` on `.demo/<scenario>.json`, each
in the artifact folder. The report is `.step-reports/<reviewer>/<sha256>.json`, in the
review report format (`review-report.schema.json` of qory), which `step end` reads as
`findings round` does. `<sha256>` is the SHA-256 of that file. For `checks` it is the
SHA-256 of the content of the lock with no `commit`, no `/criteria/sha256`, and no
`criterion_sha256`, no `command` and no `format` of a check, with the `sha256` of each
listed file from the working folder, and with the members of each object in the order of
their names. `lock` fills the two hash members and each command and format again, and the
push check verifies them, so the review leaves them out. So it is the same before and
after `freeze` and `lock`, and an edit of the draft or of a check file after the review
changes it. A listed file with no hash, such as a missing file or a link, is a finding of
`step end`, and so is a lock that is no JSON: "Write acceptance-lock.json as valid JSON."

With no report, an invalid one or one whose path has a link, the first line of the finding
is "Start <reviewer> on <file>, then run step end <id> done again." With a blocking finding,
it is "Fix the blocking findings on <file>, then start <reviewer> again." With no such file,
a link or more than 262144 bytes, it is "Write <file> in the artifact folder, then end the
step again.", and the next line has the full path. Any of these makes the verb exit 1 with
the ledger unchanged, so any edit after the review needs a new review. Every other kind of
step ends with no report.

The session runs `step end <id> done` with no flag before each start of the reviewer and
after each review. That call never records: for a plan or the checks with no `--report` it
exits 1 with "Give --report with the writer's last report to end <id> as done.", and for a
demo script with no `--script-sha256` with "Give --script-sha256 to end a script step as
done." It prints "The report of this file is <path>.", with the path of the report from the
artifact folder; a call with no report, an invalid one or a blocking finding prints that
line too. After a review, the line "Start <reviewer> ..." means that the report file is
missing or invalid: the session starts the same reviewer to write only that file, which is
no start under its limit, at most twice. The session pushes, locks and runs no file before
the call prints no such line. The limits: any agent with a shell can write the report with a
script, as for `.reports`, and on Gemini CLI, Cursor and Copilot CLI any agent can write it.

The reviewer maps its findings as "The report file" of `reviewing-drafts` lists: a finding
marked `break`, or one that quotes a line of "Checks:", is `blocking`, and any other is
`non-blocking`. It still returns its text report, from whose marks the session decides.

`step end done` also checks for edits made outside a step. It records nothing, and exits 1,
when a file of the checkout differs from the head, and when the head does not follow the
row's `base`. An untracked file that git does not ignore is such an edit; a file under
`.qory/`, at the top of the checkout, is none, also from a subfolder. `step end failed`
records the failure with no such check: the session then goes on from the commit before
the failed step, and the next `step begin` or `step end done` refuses the failed step's
edits. `step begin` and `step end done` do not list what the `ignore` setting of a
submodule hides, and `scope` does.

The verbs exit 0 as each one lists, 1 as each one lists, 2 for wrong arguments, 3 when an
input is missing or unreadable, such as a ledger that breaks its schema, a missing or
earlier mark of the session, no run id, a working folder that is no git checkout, a
report of `step end done` or an input that cannot be read, or a failed pull or push, and 4
when the verb crashes, with the fix and the error on stderr. A fault of the registry is a
crash of `step` and `resume` too. `scripts/ledger.test.js` tests them on a checkout with a
qory stub whose push runs the push check of `build-ledger`.

A file `scenario-<N>.json`, `.vtt`, `.mp4` or `-step-<S>.png` at the top of the artifact
folder is no draft that `end` checks: the files of a demo script and a demo evidence have
the same names, and the files of several scenarios are several artifacts.
`scripts/build-verify.test.js` checks each rule, and checks the 50 sample documents of
`scripts/testdata/build-verify-samples.json` against the JSON Schemas. A finding of these
types quotes at most 40 characters of a value from a draft. The check of a JSON type quotes
a value as `JSON.stringify` writes it, and cuts it after that, so a control character counts
as its escape, such as `\u0002`, and a list or an object is cut too. A finding cuts a long
list of headings, of allowed values or a schema pattern, so that each line has at most 196
characters.

Line 1 of each finding is the fix, in the imperative, in at most 100 characters, with a long
path or an agent name of 64 characters too, because a log viewer or an agent often reads
only that line. The `Start:` and `Wait:` lines of `panel` keep the whole name of the member,
so with a module prefix such as `harness:` they can pass 100 characters. The cause and the
full values follow on lines indented by two spaces. Two lines that print among the findings
are information, not findings. Each states a result and has no fix: the line
`Scanned <N> commits since <commit> (or on no remote branch) for keys: <M> findings.` of
`scope`, and the line `The output and the record are in .reports/runs/, as <id>.` of `run`
and `probe`. Each line of a finding has at most 200 characters, with no control character,
and a quote from a draft of at most 80 characters. At most 50 findings are printed, then one
line with the number left out. The
findings and that line have at most 200 lines together, because qory keeps at most 200 lines
of the stdout of a push check and drops the rest with no line that counts them. A finding
prints whole or not at all, and the first finding prints whole even past 200 lines. The last
line states what the script checked, and names only the checks that ran. `check`, `push`,
`end` and `end --offline` print that line on stderr, after the findings, and print only the
findings on stdout, because qory reads each line of the stdout of a push check as a finding;
a run with no finding prints nothing on stdout. Above 7 criteria, `checking-specs` asks for
a split, so the count goes on the last line and is no finding. It exits with 0 with no
finding, 1 with findings, 2 for wrong arguments and 3 for an input it cannot read. With 2 or
3, or when the script cannot run, the session stops and ends with `escalate`, so a check
that cannot run never passes. With 1 before a push, the session sends the findings to the
writer. A finding of the checks left after the last review start ends the run like one
marked `break`, because a push with it fails. Each checking skill lists what the checks
cover, and its reviewer judges the rest. `scripts/checks.test.js` breaks each rule in a copy
of the testdata and watches the check fail. The settings of `core` allow the script with one
rule, `Bash($QORY_HARNESS_HOME/claude/plugin/skills/running-a-workflow/checks.cjs *)`.
Untested: no run has matched this rule yet.

A module states the checks that qory runs on a push under `push_checks`: one entry per
type, with the command and the types that the check reads. For `demo-scenarios`:

```yaml
push_checks:
  - type: demo-scenarios
    command: [skills/running-a-software-workflow/workflow-checks.cjs, push, demo-scenarios]
    reads: [acceptance-criteria]
```

`decision-record` and `feedback` read `[acceptance-criteria, questions]`, `review-comments`
reads `[questions]`, `acceptance-lock` reads `[acceptance-criteria, build-plan, questions]`,
`build-plan` reads `[acceptance-criteria, acceptance-lock, questions, build-ledger]`,
`verification` reads `[acceptance-criteria, acceptance-lock, questions]`, `demo-script`
reads `[demo-scenarios, build-ledger]`, `demo-evidence`, `demo-video` and `screenshot` read
`[demo-script]`, `walkthrough` reads
`[verification, acceptance-criteria, acceptance-lock, questions]`, and the other types read
nothing. A module without
`push_checks` pushes with no check. `core` declares the entries of `questions` and
`review-comments`, with the program `scripts/push-check.cjs`. `software-factory` declares
the entries of its 17 types, with the program `workflow-checks.cjs`. Neither declares one
for `verdict`, which qory refuses. Each program runs `checks.cjs push` of
`running-a-workflow` in `modules/core`. `scripts/push-check.cjs` lies outside every entry of
`core`, as one of the module's other files, which a compose places at
`$QORY_HARNESS_HOME/modules/core/` whatever an `exclude` or `only` leaves out. qory stops a
compose whose push program is in an entry that an `exclude` or `only` leaves out, and the
`authoring` stack composes only `simple-communication` of `core`. `scripts/check.sh` checks
that the `push-checks.json` of the `core` and `authoring` stacks has the two checks of
`core`, and that of the `software` stack all 18, each with the types that it reads. qory
runs the checks in a walled run only. A push that they refuse exits with 4, with the
findings, and the session sends them to the writer and pushes once more. `review-comments`
reads only the questions folder, because qory writes the whole `index.json` for every check.
`approved_version` in `index.json` is a version id, such as `av_prop2`, as the run API sets
it.

A module states the check of a plan type under `scope_checks`: a map from the type to one
command, whose program is a file in the module. `software-factory` declares the same check
for `build-plan` and for `proposal`:

    scope_checks:
      build-plan: [skills/running-a-software-workflow/workflow-checks.cjs, scope, --plan]
      proposal: [skills/running-a-software-workflow/workflow-checks.cjs, scope, --plan]

qory adds `--inputs <inputs.json> --base <start commit> --artifacts <folder>` after the
command, in that order; a run with no `inputs.json` gets no `--inputs`.
`workflow-checks.cjs` runs `checks.cjs scope` of `running-a-workflow` with the same
arguments, as it runs `checks.cjs push` for a push check, and exits 2 on any other verb.
The check exits 0 when every path of the commits since the start commit is in the Files of
the build plan, or on the fast track proves the kind of the approved proposal, and no commit
has a key, and 1 on a path outside them, on a failed proof or on a key, with the scan for
keys that `freeze` runs (see
[The call of qory's push step](#the-call-of-qorys-push-step)). qory stops a compose when a
workflow of the stack has a `plan` that no module of the stack declares a scope check for,
and when the program of a scope check is no file in its module.

`spec-writer` writes `spec.md` and `acceptance-criteria.json` by `writing-specs`, and reads
what the pull wrote. It also writes `declines.md`, which the run never pushes.
`spec-reviewer` reviews both files together, read-only, by `reviewing-drafts` and
`checking-specs`, so that a rule and its criteria cannot drift apart. The session pushes
the spec, then the criteria, the standard type `acceptance-criteria`, so that a later
stage takes the criteria by type. It checks the two files apart and pushes each only when it
changed.

The spec is a Markdown document with `## Summary`, `## Background`, `## Changes` and
`## Sources`. Its background is one sentence that links to the proposal version it follows.
Each part opens with a table with the columns "Rule", "Today" and "After", and a part that
changes a screen names its mockup screen and draws no wireframe. The spec has no rule ids.

`acceptance-criteria.json` is in the acceptance criteria format of qory's contract: a
`summary`, and `criteria`, each with `id`, `text` and `check`, and with `removed` and its
`reason` when it no longer applies. A criterion's id, such as `ac-1`, stays fixed across
versions, and a removed id is never reused. A removed criterion keeps its `text` and its
`check`: the check of the type refuses a change to either against the newest version.
`spec-reviewer` checks that no criterion is renumbered: the text of an `ac-N` never moves to
another id. A rule whose "After" waits for an answer has no criterion until the answer
comes, because a criterion needs values. The check is `Demo: <title>` when a person can see
the criterion in the UI, else `Tests`: Shape plans the check, and Build records how each
criterion was met. A work item has at most 7 criteria. Above 7, the writer drops and merges
none, and asks whether to split the work item into sub-items, because a split changes the
scope.

Each writer of Shape writes in the direction of the option that a question recommends or
that the run decided, and asks a question in a later round only as `reading-the-work` lists,
with no withdrawal and new entry for the same question. A writer decides each review comment
whose words concern its output, whatever the comment's `on`. A comment from **Run another
round** has `on` set to `{"run": N}`, the run whose round the member commented on, and can
concern every output of the stage. A comment that concerns only other outputs stays open,
because Qory Apiary accepts an open comment with no reply. The reviewer gets the writer's
list "Review comments" and the planner's fact. An open comment on the output that the list
lacks is a finding. The reviewers of the spec, decisions, mockups and demo scenarios also
flag a closed comment that the fact quotes when the draft does not apply the part on its
output that the last reply left open. The session passes each `request_changes`, `move` and
`escalation` note, whatever its `stage_id`, because Qory Apiary sends a run only the notes
that are still open. A member who requests changes at a later stage's gate and moves the
item back leaves both notes with the later stage's id, and the writer needs the request's
text. The writers and reviewers of the spec and the demo scenarios skip a note whose words
concern only another type, as the designer and reviewer of the mockups and the reviewer of
the decisions do: a writer or designer leaves it unanswered and changes nothing for it, and
a reviewer raises no finding for it. All of them keep such a note when a fact or finding
quotes it, because the planner routes a word to a workflow by a fact that quotes the word.

`workflow-write-technical-decisions`, process entry `write-technical-decisions`, follows the
same rules and pushes `decision-record`, a standard type, as one file, `decision-record.md`.
The session starts `code-explorer` first, because a subagent may be unable to start another,
and passes its report to `decision-writer`. `decision-reviewer` reviews the file read-only,
by `reviewing-drafts` and `checking-decisions`. A decision's id, such as `decision-1`, stays
fixed across versions, and each decision cites the `ac-N` ids it rests on. Its item
"Question:" has the id of its question in `questions.json`, whose options are the ways the
writer considered, so the record lists no other way. When a member answers a decided
question, the writer changes that decision to follow the answer. Every open choice differs
in what it costs later, so the writer decides a difference in cost too, unless only a person
can accept that cost. The record has no "Spec version:" line: a record that did not change
gets no new version, so such a line would force a push or go stale. The writer and the
reviewer check each decision against the criteria it rests on in every start, and
`checking-shape` checks each `ac-N` on a "Rests on:" line against the newest criteria. With
no spec, the question that the session passes tells `code-explorer` to search nothing, and
the writer reports `Blocked: needs spec`. A person's word that only the spec can apply gives
`Blocked: needs a change to criterion <ac-N>: <the change>`,
`Blocked: needs a new criterion: <the change>` when it adds a rule, or
`Blocked: needs a change to the spec: <the change>` when it adds or changes an exclusion.
When every way to build breaks a rule or falls under an exclusion, no person asked for
that, so the writer lists a question that quotes it, and reports
`Blocked: needs a change to the spec: <the change>` on a yes. On a no, it reports
`Blocked: no way left`, and the session ends the run with the fixed line in
`workflow-write-technical-decisions`, as an `answer` point: a question asks whether the
spec changes.

The record keeps its list of decisions and may add pictures. `writing-decisions` follows the
section "Markdown documents" of `artifact-text` for them. A decision whose chosen way
changes how two parts call each other, or a flow of states, may end with one Mermaid
diagram, drawn by `visuals`. The record has no wireframe or table, and no `![` or `<img`
anywhere, code blocks and diagrams included, and you write `\![` outside code for a
literal `![`. `checks.cjs` refuses each one ("Remove `![` and `<img` from
decision-record.md, also inside code.", then the line number with the first 40 characters
of the line, then "Outside code, write `\![` for a literal `![`.") through the option
`everyImage` of `links` in `lib/markdown.cjs`, which only the decision record sets, so no
other type changes. A `\![a](address)` is a link, and the check reads its address as one.

`checks.cjs` refuses, each with a fix line that starts with the fix:

- a block with no closing fence ("Close the Mermaid block of decision-1 with a line of 3
  backticks.", or "3 tildes" or another length, as the opening fence is);
- a second diagram in a decision ("Cut decision-1 to one Mermaid diagram: it has 2.");
- a diagram that is not the last text of its decision after a blank line ("Put the Mermaid
  diagram of decision-1 after its last item, with a blank line before it."; "Put the text
  after the Mermaid diagram of decision-1 above it, or delete it." when text follows it);
- a diagram in a removed decision ("Remove the Mermaid diagram of decision-1: the decision
  is removed.");
- a third diagram in the record ("Cut decision-record.md to 2 Mermaid diagrams: it has 3.");
  a removed decision's diagram is not in that count. Qory Apiary draws every code block
  whose info string starts with `mermaid` (`markdown.ex:328-339`) after its parser has
  decoded the entities in it, wherever the block stands. The count reads each line that
  starts, after spaces, `>` marks and list marks, with 3 or more backticks or tildes and
  then `mermaid` as the first word, in any case, or any `&` in the info string, which may
  decode to `mermaid` (`&#109;ermaid`, `mermaid&#32;x`). It counts a fence in a code block
  too, and a fence such as `` ```c&x ``. It reads quote marks and list marks only: no other
  container that the parser opens is known to hide a fence, and no test with the parser
  exists. Qory Apiary draws such a block without the rules above, which read only a block at
  the start of the line, so the check refuses each such line, in a decision or outside the
  decisions, with the fence line below ("Write the fence of the Mermaid block of
  decision-record.md as `` ```mermaid `` at the line start." outside a decision).

The 450 words leave out the diagrams, whatever their size: the 20,000 characters and the 200
edges bound them.

A line that starts with `|` counts toward the 450 words, unless it forms a table with a
delimiter row: `counted` in `lib/markdown.cjs` takes the option `tables` for it, which only
the decision record sets. A spec, a question and a review reply leave out every such line.
The check cannot tell whether a table starts in a quote, in a list item or after a block of
HTML, so it counts those lines. It counts every such line in a text with over 50,000 table
cells (lines times the most `|` on a line plus 1), which Qory Apiary shows as written.

In every Markdown document that `lines` in `lib/markdown.cjs` reads, a fence line inside a
block of HTML opens no code block, because Qory Apiary shows it as HTML. A block starts at a
tag as CommonMark lists, also in a quote or a list item. A block that starts with a known
block tag such as `<div>`, or with any other tag alone on its line, ends at a blank line. A
block that starts with `<script>`, `<pre>`, `<style>`, `<textarea>`, `<!--`, `<?`, `<!` and
a letter, or `<![CDATA[` in any case, ends at its end mark (`</script>`, `-->`, `?>`, `>`,
`]]>`). A block in a quote ends at a line with no `>`. A block in a list item ends at a line
that is not blank and starts left of the text of the item. The parsers differ on a tag alone
on a line right after a line of text: the check then counts every line of the text. The
check counts every line of a decision record where it cannot tell whether a table starts.

A code block ends at a closing line: 3 or more marks of the same kind as the opening line,
at least as many as it, and nothing after them but spaces and tabs. A line of marks with
text after it, such as `` ```wq ``, closes nothing, so its words count. A code block in a
list item or a quote also ends where the item or quote ends, as Qory Apiary closes it: at a
line that is not blank and starts left of the text of the item, and the text after it
counts. A fence that starts on the line of a list mark (`` - ```js ``) is read the same
way, but a number other than 1 after a line of text starts no list, so no code block opens
there. Where the check cannot tell whether a line ends the item, from that line no code
block opens, and every line counts. That is so for a fence line that starts 4 or more
columns in, inside a list item, which may start a block from the text column of the item;
and for a block of HTML in a list item that starts on a line with no mark before its tag.
A line that starts with `<` and is no start of a block of HTML goes on with the paragraph of
the item, so it does not end the item. The check also counts every line from a line that
starts with `<` 4 or more columns in, inside a list item, from a list mark that has 5 or
more columns of space and then `<`, and from a number other than 1 right after a line of
text, except where it goes on the list of the item that its line leaves with the same mark:
no paragraph lets a list start with such a number. It counts every line from a list mark
with no text right after a line of text, because no paragraph lets an empty item start, so
the mark is text. It counts every line too from a blank line right after a list mark with no
text, which ends that item, and from a tab in the indent of a line of a code block in a list
item. The end mark of a block of HTML may overlap its start, as in `<!-->`, which ends on
its line.

Qory Apiary shows a Markdown text as plain text, not as Markdown, from 128 levels of
nesting, and when the text has a byte that is no UTF-8. `shownAsText` in `lib/markdown.cjs`
refuses a line with 60 or more levels, and a text with U+FFFD, which stands for such a byte.
The levels of a line are the larger of its quote and list marks (each `>` and each list mark
`-`, `*`, `+`, `1.` or `1)` at the start of the line, with the spaces between them) and the
depth of the list items that its indentation opens, which `lines` counts, with the quote
marks of the line as levels too. A line of 60 marks that is a thematic break is no nesting.
The findings are "Remove the deep nesting from <file>: line <L> has <n> levels, and the
check allows 59.", where <L> is the first line that reaches 60 and <n> its levels, and "Save
<file> as UTF-8: Qory Apiary shows it as plain text.", each with the line "Line N is
\"...\".". `links` calls `shownAsText`, so each Markdown text that a type checks gets the
check. The check does not count the nesting of inline marks, such as emphasis in emphasis or
a link in a link, which also reaches the limit of 128 levels.

The check also refuses a block that Qory Apiary does not draw as a diagram.
`lib/mermaid.cjs` ports the rules of `assets/js/hooks/mermaid.js` of qoryai/apiary for
that, on the text that Qory Apiary draws: without the invisible characters that
`Apiary.ExternalText.lines` drops (`lib/apiary/external_text.ex:49,114-121`, called at
`lib/apiary_web/live/artifact_live/markdown.ex:336`), without each line with a directive,
and without front matter (`mermaid.js:195-202`). It refuses:

- a fence that is not lower case `mermaid` at the start of its line with no other word
  ("Write the fence of the Mermaid block of decision-1 as `` ```mermaid `` at the line
  start."). Qory Apiary draws a code block when the first word of its info string is
  `mermaid` in lower case (`markdown.ex:328-339`), and a fence indented 1 to 3 spaces can
  belong to the list item above it;
- a first word that is not a type of `mermaid.js:262-271` ("Start the Mermaid block of
  decision-1 with a type that Qory Apiary draws.", with the types and the first word on the
  next line);
- a syntax that loads an address (`mermaid.js:289-296`): "Remove the syntax that loads an
  address from the Mermaid block of decision-1.";
- a block over 20,000 characters ("Cut the Mermaid block of decision-1 to 20000
  characters: it has N."), measured on the text of the code block, which ends with a line
  feed, without its `%%` comment lines (not `%%{`), the blank lines before them and the
  white space at its start. Mermaid then draws its size-error diagram, and Qory Apiary
  shows the source in `<details>`;
- a flowchart over 200 edges ("Cut the Mermaid block of decision-1 to 200 edges: it has
  N."). Qory Apiary shows it as text, under a line that says why it failed;
- a `%%{` line ("Remove the %%{ line from the Mermaid block of decision-1."), which Qory
  Apiary strips before it draws.

Qory Apiary also strips each `click`, `link`, `callback` and `links` statement line and the
front matter before it draws, and the check refuses neither.

`mermaid.js` sets both limits (`:158-159`), but only Mermaid counts edges, and it stops a
flowchart at the 201st edge. `lib/mermaid.cjs` counts every link, one edge for each
pair of nodes of its two sides, and joins a link that ends or starts a line with the next or
previous line. It can count more edges than Mermaid for an unusual line, and it counts none
fewer in the tests of `scripts/checks.test.js`.

`checking-decisions` has the reviewer judge the rest: a diagram under a decision that
changes no call or flow, a diagram that does not match its decision, and a drawing of the
system's architecture.

`workflow-make-mockups`, process entry `make-mockups`, follows the same rules for a
clickable mockup. `code-explorer` reports the target's styles, and `designer` writes one
HTML page per screen in `mockup-pages/` by `designing-mockups`. Then `designer` runs two
scripts of that skill:

1. `pack-mockups.cjs` writes the version to `mockup-draft/`: one self-contained page per
   screen, `<screen id>.html`, and `screens.json`. It puts each `.css` sheet of the
   checkout into a `<style>`, and each PNG, JPEG, GIF or WebP picture and each font into
   the page as a `data:` address, when the file's extension and first bytes name the same
   type. From such a sheet it drops each `@import` and `url()` that it cannot put into the
   page: a hosted address, a missing file, a file with a secret name, or a file of another
   type, such as an SVG file. It also drops each declaration or rule that the pack
   refuses, such as `-webkit-image-set()` or `behavior`. It prints
   `Dropped: <what> in <sheet>` for each, and exits with 0 when nothing else fails. It
   makes each `data-to="<screen id>"` a link to that screen's page. `screens.json` is
   `{start, screens: [{id, title, file, criteria, links: [{to, label}]}]}`, with no
   coordinates and no pictures. The script fails on a page with a script, an attribute
   that starts with `on`, a `javascript:` address, a frame, a form, `<object>`, `<embed>`,
   `<base>`, `<meta http-equiv>`, an SVG file as an image, an address in the page outside
   the version other than a `data:` picture, a `data-to` with no such screen, or a screen
   that cannot be reached from the start screen. Qory Apiary checks the same rules again
   when the run pushes the version. The script reads files only in the checkout and in
   `/tmp/qory-artifacts`, by each file's real path, and reads no file of the checkout with
   a secret name, such as `.env`, `.git`, a private key or a credentials file. The
   checkout is the nearest folder from the working folder upwards with a `.git` entry,
   found without git, so that a git setting such as `core.worktree` has no effect. It is
   never the root of the disk or a folder that contains the home folder of the user's
   account. Outside a checkout, each `{{checkout}}` address is a finding. The script reads
   a page or a file of a version only as a plain file, not through a link. It exits with
   1 on findings, 2 on a wrong argument or folder, and 3 when a file cannot be read;
   `designer` then stops with `blocked`. `--unpack` writes the pages of a version back to
   an empty `mockup-pages/`, and `--check=<dir>` checks a packed version.
2. `render-mockups.cjs` renders each packed page to a picture in `mockup-render/`, with
   JavaScript and the network off, and runs the styling tests. The pictures are for
   `mockup-reviewer` only, and the run pushes none. The script exits with 3 when the run's
   image has no Chromium at `/usr/bin/chromium`, and the run then escalates with the text
   for a run with no browser. A page fails when a marked element has only the browser's
   default styles, unless the page has the line for styling derived from sources. A colour
   counts as styling when it differs from the tag's default; for a tag that inherits its
   colour, which is any tag but a link, a button or a form field, it must also differ from
   the parent's computed value. The underline counts when it differs from the tag's
   default. So a menu link with `color: inherit; text-decoration: none` counts as styled. A
   failure names a marked element by its tag, target and label, cut to 80 characters with
   no control character.

`mockup-reviewer` reads each picture in `mockup-render/`, each page in `mockup-pages/` and
`mockup-draft/screens.json`, and works through the check list of `checking-mockups`. It
searches a packed page only for a check that needs it, because the page has its sheets and
pictures inside. The run pushes `screens.json` and the packed pages. A member sees the
start screen in a frame on the version page of Qory Apiary. A click on a linked element
opens its screen, and a list of screen titles beside the frame opens any screen. Each page
lists the `ac-N` ids it shows in `data-criteria`, and the designer draws each screen that a
part of the spec lists as `Mockup screen:`. A spec that names no screen makes the run push
no mockup, and the run still handles its questions and replies.

`designer` lists Bash for the two mockup scripts alone. On Claude Code 2.1.316 under
`dontAsk`, in a test with a scripted API, the allow rule of the render script matched the
script's whole path, also in a subagent. It denied `node <path>`, a variable in the path, a
redirect, a command substitution and a second command. The allow rule of the pack script
has the same form, and that test did not run it. Each script is executable and lies in the
skill's folder, and Claude Code states that folder when the skill loads. Only
the text of `designer.md` limits this Bash to the scripts: qory's rules for a read run also
allow Bash for `artifact`, `run verdict` and `work-item` on `/qory/qory`, the settings allow
the versions and checks scripts of `running-a-workflow`, and those rules reach `designer`.

The settings of `software-factory` deny `Edit` under `mockup-draft/` and under
`mockup-render/`, also for `Write`. qory's text states that an Edit rule covers Write and
that a deny wins (`readDeny` in `cmd/settings_inline.go`). The same test confirms this for
2.1.316 under `mockup-draft/`: with qory's read rules added, both tools failed there, also
directly under the artifact root, and passed under `mockup-pages/`, and the script still
ran. The deny under `mockup-render/` has the same form, and that test did not run it.

`workflow-write-demo-scenarios`, workflow `write-demo-scenarios`, follows the same rules and
pushes the custom type `demo-scenarios`, one file, `demo-scenarios.md`. `scenario-writer`
writes it from the newest acceptance criteria by `writing-demo-scenarios`, and
`scenario-reviewer` reviews it read-only by `reviewing-drafts` and
`checking-demo-scenarios`. Each scenario is the script of one film, or of one picture per
step: a starting state, a table of steps with what the viewer sees and the mockup screen, a
`Shows:` line with the `ac-N` ids that the scenario shows, and the line `Evidence: film` or
`Evidence: pictures`. The writer picks `pictures` when each step shows a state that stays
on the screen, and `film` when a step shows a change over time. An id such as `scenario-1`
stays fixed across versions. A version has at most 12 scenarios, and they cover only the
criteria whose check is `Demo: <title>`. Each such criterion is on the `Shows:` line of
the scenario with that title, and each `ac-N` on a `Shows:` line is planned as a demo
with that title. `scenario-reviewer` checks that a step shows each `ac-N` on a `Shows:`
line. When no scenario is left, because a rework removes each one or no criterion is planned
as a demo, the writer empties `demo-scenarios.md` to 0 bytes and reports a version note: a
sentence that no scenario is left, a sentence on what the member does (pick **Approve**, or
pick **Request changes** and quote the criterion that needs a demo), and a sentence for
each scenario of the newest version with its id, title and reason. The run joins the
sentences with spaces into one line and pushes the empty file with
`qory artifact push --note`. The push check of `demo-scenarios` passes it only with 0
bytes, after a newest version that is not empty, and when no criterion is planned as a
demo. It fails a file whose scenarios are all removed in that case. After an empty version,
it checks the ids against the ids in that version's note or, when the note lists none,
against the last version with scenarios. When the newest
version is empty too, or with no version, the writer writes no file, and the run pushes no
demo scenarios. With no acceptance
criteria, the writer reports `Blocked: needs acceptance-criteria`. A word that needs a
criterion to change gives `Blocked: needs a change to criterion <ac-N>: <the change>`, and
a word that asks for a scenario whose outcome no criterion states gives
`Blocked: needs a new criterion: <the change>`, because this workflow changes no
criterion. Both forms keep the words that `running-a-workflow` reads.

Only `shape-a-ticket` uses these four workflows in the shipped process. Each one also works
as a stage's one entry.

`workflow-triage-review`, process entry `triage-review`, sorts the feedback that a person gave
on the change. The session pulls and runs `checks.cjs feedback open`. With nothing open, it
starts no agent, pushes nothing and records `passed`. When an earlier session of the run
pushed the newest `feedback` before it stopped, the session goes on with `feedback points`
instead. When only questions wait for an answer, it starts no agent and ends with `escalate`
and one `answer` point per question. Otherwise it starts `feedback-triager`, which sorts each
source into points by `sorting-feedback`: a `fix` inside the approved criteria, a
`criterion-change`, or a `question`. `check feedback` runs after it, at most 3 times. Then
`questions-writer` writes one question per `question` point, and `reply-writer` adds the
`reply` of each new point. The session pushes `feedback`, then `questions`. Then, for each
group that `feedback points` prints, it starts `spec-writer` or `scenario-writer` with that
group alone, checks the draft with `feedback amended`, at most 3 times, starts `spec-reviewer`
or `scenario-reviewer`, at most 3 times, and pushes one version linked to the source with
`--decision`, also when its bytes are the same as the newest version. For a group with
`adds`, it runs `feedback amended` before the writer starts. On the line of a taken id, it
starts no writer, pushes the version that counts again, unchanged, linked to the answer, and
ends with a `run_again` point: the link ends the group, so the next round reads only a newer
answer of the member. A group with `waiting` waits for its questions. A writer that needs a
person adds a question and keeps an `answer` point; a change that the writers cannot write
ends with `escalate` and a `run_again` point, and earlier pushes stay. The session ends with
`escalate` and one `answer` point per open question, else with `passed`. A point outside the
kind of the fast track ends with `escalate` and one `run_again` point. The stack lists the
workflow with `tier: thinking`, `access: write` and `plan: build-plan`. Build's `sequence`
in `process.yaml` lists it first, as the one entry of a loop of 1 round, with
`when: {feedback: new}`: see "The process template, process.yaml" for when Qory Apiary runs
it. `implement-changes` then builds each `fix` point as a step `fix:p<N>`.
Where the spec and a newer criterion differ, `planning-builds`,
`checking-build-plans`, `writing-acceptance-checks` and `checking-code` apply the criterion.
An answer to a question is a source with the id `an_` of its note, which a version can link
to. The triager sorts an answer to the question of Build about a criterion that it cannot
meet by the option that the member picked, on the criterion of the question: `Change AC-N`
as a `criterion-change`, whose group's `wording` the writer writes,
`Make it met another way` as a `fix`, and `Withdraw AC-N` as a `criterion-change` that
removes the criterion, with the question of a removed criterion when a built part is not
mentioned. It sorts an answer to the question about a screen change the same way: `Add AC-N`
as a `criterion-change` of `acceptance-criteria` with no item, which adds the criterion, and
`Undo the screen change` as a `fix`. For an Add pick, the triager writes no point that adds
a demo scenario: the new criterion is checked by `Demo:`, so its criteria version adds a
ripple point with no `item` to the group of `demo-scenarios`, as `feedback open` lists, and
`scenario-writer` writes the scenario from the criterion. The steps in the second part of
the option's `proposal` show the member what the demo shows; no step of the run reads them.
After it, `feedback open` prints a line `Question of <id>: <question>` with the question
whose answer has the text and the time of the note, and a line `Note of <id>: <note>` with
the note that the member wrote beside the option, which the note of the work item lacks. A
point may quote the text of its source or that note.

`workflow-plan-the-build`, process entry `plan-the-build`, writes the build plan of one
ticket. The session pulls, runs `checks.cjs resume`, and starts the ledger step `plan`. The
criteria file of that step is the `acceptance-criteria.json` of the target version,
`acceptance-criteria/main/v<T>/acceptance-criteria.json`, with `<T>` the `target` of
`.qory/build/changes.json`, or, after a line "Full run:", the largest `number` of the
versions of `acceptance-criteria` in `index.json` that no cancelled run wrote. So a newer
target version, such as one that `triage-review` pushed for a member's feedback, starts a
new pass of `plan`, and the planner and the explorer get the path of that file. A
deliverable that the planner changes gets a new id, the next unused number above the
highest id of the newest `build-plan`, because
`implement-changes` builds each id once; `plan-reviewer` reports a changed deliverable that
keeps its id as a finding marked `break`, so the run pushes no such plan. A path that
`implement-changes` adds to the Files of a row that is not built is no such finding. It
starts `code-explorer` first, with the question of "For a build plan" in `exploring-code`:
for each approved criterion, the files that the change touches, the tests of that area and
the commands that run the tests, the linter, the type check, the build and the app. Then it
starts `build-planner`, which drafts `build-plan.md` by `planning-builds`, and
`plan-reviewer`, which reviews it by `reviewing-drafts` and `checking-build-plans` and
writes the report file that `step end` needs. Each start of the planner is followed by a
new review, and after the last review the session starts the planner no more.
Both agents run on the tier `thinking`, and `code-explorer` on `balanced`. The stack lists
the workflow with `tier: thinking`, `access: write` and `plan: build-plan`.

- **The revert of a Fast track attempt.** After a member picks Switch to Standard, the
  commits of the Fast track attempt can still be on the branch. Right after `resume`, and
  before `changes` and any agent, the session runs `checks.cjs revert-attempt --inputs
  <path> --due`, which reads the build ledger that `resume` pulled and changes nothing. A
  revert is due when the ledger has a step `small-change`, the step of the Fast track, and
  no step `revert` after the newest one counts as done. A done `revert` counts unless it
  made a commit and the head is still the `base` of its row, the commit it began on: then
  qory did not push that commit. The rule reads no history, since qory fetches the work
  branch at depth 1. When none is due, the script prints a line that starts with "Nothing to
  revert", and the session skips the step: a work item that never took the Fast track, such
  as a standard build that a member moved back, keeps its commits, and so does a run after a
  done revert. When one is due, the script prints a line that starts with "Revert the
  attempt", and the session runs `step begin revert plan-the-build` with the build ledger of
  the session, `.reports/build-ledger.json`, as its one file. The ledger has other rows each
  time a revert is due, so the step never replays an earlier revert, and a second attempt
  after a later switch is reverted as pass 2. Then the session runs `checks.cjs
  revert-attempt --inputs <path>`, which makes one commit with the files of
  `qory.branch_base`, the commit where the branch was cut, and `step end revert done`. qory
  pushes that commit after the session, without force. The script makes no commit when the
  branch already has those files. When `inputs.json` has no `qory.branch_base`, the script
  exits 1 and reverts nothing, and the session runs `step end revert failed` and ends with
  one `run_again` point: "The run could not take the Fast track change off the work item's
  branch, because it did not find the commit where that branch started.", with the `fix`
  "Run another round, and if this point comes back, pick Close and take the change in again
  as a new work item." qory leaves `qory.branch_base` out when the branch has no merge base
  with its target, or several, so another round can end the same way. A failed step, and a
  done one that qory did not push, count for nothing, so the next run tries again.

- **The form of the plan.** Each Criteria cell is `AC-<N>, "<the criterion's first
  sentence>"`, with `; ` between criteria, and never an id alone. The Commands table keeps
  its six columns: Kind, Command, Test files, Result file, Result format and Source. When it
  has a `serve` row, the Summary has the line `App address: <url>`.
- **The Files rule.** Each Check path of a test file is also in the Files of the same row,
  with the folder of the helpers and fixtures that its tests use. The push step of qory runs
  `checks.cjs scope --plan` before the first push, and it refuses a changed path that no
  Files cell lists, so `write-acceptance-checks`
  can commit its locked checks and support files only when the plan lists them. The planner
  and `plan-reviewer` apply the rule, and a missing path is a finding marked `writer`.
  `types/build-plan.cjs` does not check it.
- **The limit of 7.** A build plan has at most 7 deliverables, unless a member's answer
  allows more. The sections "More than 7 deliverables" and "More than a member allowed"
  are in `running-a-software-workflow`, so that `implement-changes` follows them too. The
  check `build-plan` fails a plan with more, with a finding that starts "Plan at most <m>
  separate changes", where `<m>` is 7 or the allowed number. The session then sends the
  finding to no writer, starts no reviewer, pushes no build plan and ends the ledger step as
  `failed`. `build-planner` lists every deliverable under "Over the limit:" in its report.
  The session passes that list to `questions-writer` for one question with fixed texts: the
  context has the number of changes, that 7 are for the criteria of the first 7 deliverables
  and the others for the criteria that only the later deliverables list, each criterion as
  its first sentence in quotes. The options are to build the first 7 changes here and take
  in the other criteria as a new work item (recommended), or to build all of them here. When
  every criterion of the later deliverables is in the first 7 too, option 1 takes in the
  other changes instead, each by its Change cell. While the title of option 1 has more than
  200 characters or the context has more than 120 words, the session removes the last item
  of the list with the most items, and the list ends with "and <m> more", where `<m>` counts
  the items removed. A member allows more by answering "Build all <n> changes in this work
  item." with `<n>` of 8 or more: the check reads the newest note of the work item with the
  kind `answer` whose text is that option, in `notes[]` of `qory work-item show` in a
  session, and in `notes.json` in the working folder of the push check. Qory Apiary writes a
  pick of an option, a typed answer, a review comment and a reply as notes of the kind
  `answer`, so each of them counts when its text is exactly that option. Option 1 changes
  nothing: it keeps 7 for the first question, and the allowed number for the question after
  an allowance. Other notes change nothing. When the notes cannot be read, and in `end
  --offline`, which runs no command, the limit is 7, and a later line of the finding says
  why. `lib/member-allowance.cjs` reads the notes. The run pushes the question and ends with
  `qory run verdict escalate --points <folder>/points.json`, where the one point has the
  action `answer`. Nothing records the member's answer in the build report yet, although the
  second option says so, and the planner of the next round does not read it. The ledger step
  is `failed`, with no escalation reason.
- **Blocks.** A criterion that cannot be built as written ends the planner's report with
  `Blocked: needs a change to criterion <ac-N>: <the change>`. The session ends as "A
  blocked criterion" of `running-a-software-workflow` lists: `step end plan failed`, one
  question per criterion with no open question on it, and one `answer` point on it, then
  `escalate`. The question is "What do you want to do with AC-3, "<first sentence>"?", its
  `context` has a `**Why:**` paragraph, the cause, and a `**Checked:**` paragraph, the
  proof, its `about.item` is the criterion, and its options are `Change AC-3, "…"` with the
  proposed wording in `proposal`, `Make it met another way` and `Withdraw AC-3, "…"`. The
  point is "AC-3, "<first sentence>", cannot be met as approved: <the cause>." `check
  points` exits with 1 for a `points.json` with no `answer` point on such a question for
  each criterion of such a line in the newest report of the agent of `planner`,
  `check-writer`, `developer` or `debugger`, and the check at the end stops a session that
  ends with such a line and no `points.json`. With no harness home, the line of any agent
  counts. `write-acceptance-checks` ends the same way for a line of
  `acceptance-check-writer`, and `implement-changes` for a line of `software-developer` or
  `software-debugger`, after `step end failed` for the step.
- **A screen change with no demo.** At step 5, when `check build-plan` passes, the session
  runs `checks.cjs screens --inputs <input file> --plan`. With 1, a file of the Files of
  the draft is a screen file and no live criterion is checked by `Demo:`: the session runs
  `step end plan failed`, pushes no build plan, and ends as "A screen change with no demo"
  of `running-a-software-workflow` lists. `build-planner` reports
  `Blocked: needs a demo criterion for a screen change: <path>` for such a file, and that
  line ends the run the same way, through "Stops on the spec". The session starts
  `questions-writer` for one question, unless an open question of the newest `questions`
  has the option `Undo the screen change`, which then gets the point: "Add a demo of the
  changed <screen> to the acceptance criteria?", with the `**Why:**` and `**Checked:**`
  paragraphs, an `about` of the acceptance criteria with no `item`, and two options. The
  first, `Add AC-<N>: "Demo: <what the demo shows>"`, is recommended and has a `proposal`
  with the new criterion and the steps of its demo; `<N>` is one more than the largest id
  number of the newest criteria, a removed criterion included. The second, `Undo the screen
  change`, has none, and the explanation "Build undoes the change to <paths> in its next
  round, and adds no demo." The `**Why:**` paragraph reads "The build plan changes
  <paths>" at this step and after a change to the build plan in `implement-changes`, and
  "Build changed <paths>" in the other cases of `implement-changes`. The one `answer` point
  is "The change alters a screen that the acceptance criteria plan no demo for: <paths>.",
  and the run records `escalate` and ends with "Answer the question on the screen change,
  so that Build can go on: <paths>." `<paths>` joins the paths, each once, with ", ", and
  past 3 ends with ", and <m> more".

`workflow-write-acceptance-checks`, process entry `write-acceptance-checks`, writes and
locks the acceptance checks of one ticket, after its build plan and before any step changes
code. The stack lists the workflow with `tier: balanced`, `access: write` and `plan:
build-plan`, and both agents run on the tier `thinking`. The session pulls, runs `checks.cjs
resume`, and reads the newest build plan and the newest `acceptance-criteria.json`. A check
path is a relative path with no space and no `.` or `..` part, whose file name has an
extension, such as `tests/export.test.ts`; `n/a`, `none`, `-`, `TBD` and a scenario id are
none. It is the `isPath` of `lib/plan.cjs`, which `types/build-plan.cjs` uses too. Each
Check cell of the plan that is a check path is a check, and the criteria of its row are
planned as `Tests`. The agents start only when the JSON has a live criterion whose `check`
is `Tests`, one with no `removed` member (an object `{reason}`). With none, the session runs no
ledger step, starts no agent, pushes nothing and ends `passed`, with "No criterion is
planned as Tests, so the run wrote no acceptance checks." With no build plan, it ends with a
`run_again` point whose fix is "Plan the build, so that a run pushes the build plan." With
no acceptance criteria, the point's fix is "Move the work item back to Shape, so that a run
there writes the acceptance criteria." When a live `Tests` criterion is in the Criteria cell
of no row with a check path, the session starts no agent, pushes nothing and ends with one
`run_again` point for each such criterion, not `passed`: "The build plan has no check path
for AC-3, "<first sentence>", a criterion planned as Tests, so the run wrote no acceptance
checks." Its fix is to plan the build again. While the text or the fix has more than 500
characters, the quote of the criterion is cut in both to its first 8 words and "...".

- **The step `checks`.** The session starts the ledger step `checks` and then
  `acceptance-check-writer`, which writes each check at its Check path, writes new helpers
  and fixtures only below a folder of the check scope of the same row, and runs each check
  with `checks.cjs run targeted <path> --inputs <path>` until it fails with a failed test.
  The writer lists, searches and reads files with Glob, Grep and Read, so it runs only the
  checks script, and lists no links; only a runtime with no such tools uses the shell forms
  of `run-artifacts`. The command of a check is the command of the
  `targeted` row of its path, filled with the path: `lock` writes it, and `run locked`
  and the push check of `acceptance-lock` take no other. The writer drafts
  `acceptance-lock.json`, with `failed_with` set to the `exit` of the record of the last
  run, each support file under `support`, and no `sha256`. In a later round the checkout can
  have Build's commits: when `run targeted` stops off the base, as the rule of Build's
  commits lists, the writer runs no check and drafts each new check with `"not_run":
  "branch-commits"` in place of `failed_with`, so that no code of the change runs before the
  lock exists. A check has exactly one of the two members, by the schema: a check with
  neither or both gets "Set exactly one of failed_with and not_run in /checks/0 of
  acceptance-lock.json.".
  `lock` takes a check that the newest lock lacks with the same members only with
  `not_run` under the rule off the base, and only with `failed_with` otherwise; a check
  that the newest lock has keeps its values. Its findings are "Set "not_run":
  "branch-commits" in check <N> of acceptance-lock.json, in place of failed_with." and "Set
  failed_with in check <N> of acceptance-lock.json to the exit of its run on the start
  commit.". The session runs
  `scope checks`, which allows only the check scope of each row with a check path: its Check
  path, and each folder of its Files that is the first folder of the Check path or lies
  below it (`src/` and `src/test/resources/` for `src/test/java/x/FooTest.java`), unless the
  folder contains a Files entry of any row that is a file and no Check path, such as `src/`
  with `src/a.ts`; a Check path with no folder adds none. A code folder that contains its
  check, such as `src/export/` for `src/export/export.test.ts`, is in scope, and
  `check-reviewer` reports a write there to code under test. Its other Files are not in it,
  and `check-reviewer` reports a write to code under test. Then the session starts
  `check-reviewer`, which reads the checks, the draft and the records by
  `reviewing-drafts` and `checking-acceptance-checks`, and writes the report file that
  `step end` needs. The reviewer gets no "Checks:",
  because the draft has no `sha256` before `lock`. It gets "Changed paths:" instead, the
  output of `git status --porcelain --untracked-files=all` and of `git diff --name-only
  --no-renames <start commit>`, which the session runs in the working folder before each
  start, with the files of each new folder, because the reviewer reads files only. After a
  review with no finding left that fails a push, the session runs `freeze checks`, sets
  `commit` in the draft to the commit that `freeze` printed, runs `checks.cjs lock`, and
  ends the step as `done` with `--pushed acceptance-lock/main/<N>`.
- **The reviewer's findings.** `check-reviewer` reports each of these as a finding marked
  `writer`, `no direction` and `break`, so the run locks nothing while one is left: a
  criterion planned as `Tests` with no check; a check that did not fail on the start commit
  with a failed test, by its record and log, except a check with `not_run`, which has no
  run; a command that runs, or a check that imports, a
  file of the repository whose only use is the tests, such as a helper, a fixture, a setup
  file or a config of the test runner, that the draft lists neither as a check nor under
  `support`; a check or a command that changes the setup of the tests; a skip, xfail or only
  mark, or the runtime's equivalent; and each path of "Changed paths:" that the writer's
  "Files:" does not list. Here the mark `break` means that the run must not push the lock
  while the finding is left, not what `reviewing-drafts` defines for it. The reviewer reads
  files: no script reads imports.
- **The run on the start commit.** After the lock, the session runs
  `checks.cjs run locked --inputs <path>`, with no app check: `scripting-demos` runs the
  preflight, before the first run of a demo script, as the bullet "Demo scripts" lists.
  When it stops off the base with "Run no check on this checkout: Verify runs the locked
  checks first.", the session goes to the end: the first run of the checks is in Verify. A
  locked check fails right only when its finding starts with
  "Fix the code until the locked check of <criterion> passes.". A check that is green, or
  red for another reason, runs once more with `run locked <criterion>`. When it is wrong
  again, the session pushes one question per such check to a member, with `about` set to
  `{"type": "acceptance-criteria", "name": "main", "item": "<id>"}`. The context has the
  path of the check, the criterion as `AC-<N>, "<first sentence>"` and what each run printed
  for the check. The options are to write the change in a request for changes, so that
  the next round writes a new check (recommended), or to keep the locked check and let the
  build go on. The run ends with `escalate` and one `answer` point per check. The ledger
  step stays `done`, so a new criteria version starts a new pass of `checks`, and an
  unchanged one replays it.

`workflow-implement-changes` builds the code change of one ticket in a Build run, after its
acceptance checks are locked. It is the first workflow of Build's loop, and `review-changes`
runs after it. The stack lists the workflow with `tier: balanced`, `access: write`,
`plan: build-plan` and `judges: false`, and both agents run on the tier `thinking`. The
session pulls, runs the `find` of "Further repositories" and `checks.cjs resume`, and
reads the build plan of the run's start from the folder of `qory.start_artifacts`, the
acceptance lock that no cancelled run wrote, and `.reports/build-ledger.json`. With no
build plan, it ends with a `run_again` point whose fix is "Plan the build, so that a run
pushes the build plan." Each step is one row of the build ledger, in this order: each
deliverable that is not built, as `deliverable:d-<N>`, in the order of the plan; then the
demo scripts, as the bullet "Demo scripts" lists, each as the ledger step `script:<id>`,
with `#2` or `#3` for a correction; then each fix that a member's feedback asks for, as
`fix:p<N>`; then each open finding, as `fix:f<N>`. The fixes from feedback are the lines
"Fix first: p<N>: <change>" that `checks.cjs feedback points` prints: each `fix` point of
the newest `feedback` with no done row `fix:p<N>` in the newest `build-ledger`. The file
of such a step for `step begin` is the stored `feedback.json`, the developer gets the line,
and its report needs one line `Reply: fixed:`, which the build report lists. The findings are
those that `findings open` prints from `open-findings.json` in the inputs folder, which qory
writes read-only with each open finding of the work item, of every stage, and the replies
to each: the `blocking` ones first, then, after Verify returned the work item, the findings
of Verify, then the `non-blocking` ones. `work-item show` lists Verify's newest `verdict`
and `verification` in `inputs`, marked `"from": "return"`. Each point of the verdict and
each `not_met` row of the verification is one `blocking` finding, numbered `f<N>` after the
highest id in `open-findings.json`, so that `scope` and `freeze` take its id.

- **Removed demo scenarios.** Before the steps, the session withdraws the demo script of
  each scenario that the newest demo scenarios mark `Removed, because` or no longer have,
  approved ones too, with `qory artifact push demo-script --name <scenario> --withdraw`. It
  skips a name whose newest version outside cancelled runs is
  missing, is a withdrawal, or is an upload by a member: that demo script stays. When qory
  exits 4, such as for an approved demo script, the session goes on. For each upload by a
  member and each exit 4, it writes "<scenario>: removed by Shape, still on the gate" in
  its output.
- **Demo scripts.** After the last deliverable, so that the screens exist, the session runs
  `checks.cjs demo check --inputs <path>`. With no scenario that is not removed in the
  version of the demo scenarios that a person accepted, or with a demo script that counts
  and no fault for each of them, it does nothing more. With a scenario and no skill
  `scripting-demos` in the composed harness, it starts no agent and ends with one
  `run_again` point: "The demo scenarios need a module that scripts demos, and this
  workspace has none, so the run wrote no demo script.", with the fix "Add a module that
  writes demo scripts, such as browser-screens, then run another round." Otherwise it
  loads `scripting-demos` by name, which scripts each scenario that has no script and
  corrects each script that `demo check` refuses or whose draft changes a frozen script, as
  "The module browser-screens" lists.
  The name is no `${qory:...}` reference, so a stack without the module still composes
  `implement-changes`.
- **A step.** The session runs `step begin` with the build plan, the skill, the two agent
  files and, for a fix, the file of its finding. It starts `software-developer` (the role
  `developer`) for the first and the second attempt and `software-debugger` (the role
  `debugger`) for the third, with the row of the deliverable or the finding, for an open
  finding its `replies` and `disputed` from `open-findings.json`, the line "Further
  repositories: yes" or "no" and, from the second attempt on, the red lines of the attempt
  before. After each start, it writes the paths that the step changed, from
  `git diff --name-only --no-renames <base>` and
  `git ls-files --others --exclude-standard -- ':!/[.]qory' ':!/[.]qory/*'`, to
  `.notes/step-files.txt`, and runs `screens <id> --inputs <input file> --files` with that
  file. Each line "needs a demo criterion for a screen change: <path>" is a screen file that
  no demo criterion covers; the session takes paths from these lines only, and leaves the
  line "Check the review for screen changes: ..." to the review. `screens <id>` reads the
  Files by which `scope <id>` judges the step, with the same code: the Files of the step's
  deliverable, or of every deliverable for a fix. A path below a Files cell of those Files
  that ends in `/` is inside the Files: the step goes on, and after the last step and "The
  submission" the session asks about it in place of the line "The change is ready for
  review". A stop for a screen file outside the Files, for a changed build plan whose Files
  have a screen file with no demo, or for a blocked criterion asks about the kept paths
  too. A run that ends as "A step that fails", or with a change to the build plan that it
  pushed or could not make, does not ask about them. Any other path of such a line is
  outside the Files: the session runs
  `git --literal-pathspecs add -- <path>...` and
  `git --literal-pathspecs restore -s <base> -SW -- <path>...`, which brings each path back
  as it was at the base of the step and removes a new one, with no path read as a pattern.
  `screens` prints the paths outside the Files first, so the session lists the paths and
  runs `screens` again until it prints no such path that it has not restored; a path whose
  `git add` exits with 128, as one with a control character, stays as it is. Then the
  session runs `step end failed`, does no later step, skips "The submission", and asks.
  The other changes of the step stay in the checkout, with no commit. The question, its
  point and the last line are those of "A screen change with no demo" of
  `running-a-software-workflow`, as plan-the-build has them. Then it runs `scope`, `run
  lint`, `run types`, `run build`
  and the targeted checks of the step: `run locked <criterion>` for a Check cell that is a
  locked check, `run targeted <path>` for another check path, and for a fix, `run
  targeted` with each check path that is not locked and `run locked` with no criterion.
  With every check green, it runs `freeze` and `step end done` with one
  `--attempt <agent>,<role>,thinking` per attempt. A `blocked` report other than a change
  to the build plan, a screen change with no demo or a criterion that the writer cannot
  meet ends the run as "Failures" of `running-a-workflow` lists.
- **A step that fails.** After a third red attempt, the session runs `step end failed` with
  the 3 attempts, so the deliverable or the finding stays open in the build ledger and in
  the build report. When the session ran no `step end done`, the run has no commit: the
  session skips "The submission", writes `points.json` with one `run_again` point whose text
  is the line "The run stopped, because the checks still fail after 3 changes to <the
  step>.", and records `escalate`, which needs no `pull-request` output. Otherwise it
  commits the files that the failed step left, with the identity of a frozen commit, `qory`
  and `qory@localhost`, with no hook and no signature, and with nothing under `.qory`.
  Before that commit, `git reset -q <base>`, with the `base` of the last row of the build
  ledger, keeps each file and takes the step's commits off the branch. The session takes no
  file out and sets no file back: when the commit has a file with a key, a path outside the
  plan, a new repository folder or a changed submodule, the scope check of qory's push stops
  the push, qory pushes no commit, and the run ends `push_scope_refused`. The session then
  does "The submission", writes no `points.json`, runs no verdict command, starts no later
  step, and ends with that line. `review-changes` runs next, reads the step at
  which the build stopped, and ends with changes requested and the line "The build stopped
  at the step <id>, which did not finish.", or, for the step of a planned change, the line
  of the planned changes that are not built. It writes no finding on that step, and the
  limit of 3 rounds of Qory Apiary passes it to a member. `step end`
  takes at most 3 `--attempt`, so a step has no fourth attempt.
- **The writers.** `software-developer` and `software-debugger` change only the paths that
  the build plan lists for the deliverable, run only `checks.cjs run` and the read forms of
  `run-artifacts`, and commit nothing. Both load `making-small-changes` before they change
  code. Each report has the line `Change:`, and the debugger's the line `Cause:`, with the
  file and line of the cause. The report of a fix of a finding has one line
  `Reply: fixed: <what changed>`, when the writer changed the code for it, or
  `Reply: disputed: <why the finding is not true>`, when it changed no file for it, and
  `step end done` records the reply. The report of a fix of a point of feedback has one line
  `Reply: fixed: <what changed>`, because a person's point has no dispute: a writer that
  cannot build the point in the paths of the build plan reports the "Blocked:" line of a
  change to the build plan. Each report ends with `Left out: none`, or with the
  line `Left out:`, one line `- <item>: <risk>` per item left out and per `shortcut:`
  comment, and the line `# End`, so that `step end done` reads the list up to that line.
- **A change to the build plan.** A writer that cannot build the step as the build plan
  states it changes no file and reports `Blocked: needs a change to the build plan: <the
  change>`, which `checks.cjs report` accepts. In a step `fix:<id>`, a writer that gets the
  finding of a screen change that the acceptance criteria plan no demo for changes no file
  and reports `Blocked: needs a demo criterion for a screen change: <path>`, with the
  `file` of the finding, which `checks.cjs report` accepts too: only a member adds the
  criterion or decides that the change to the screen is undone. The session ends that line
  as a screen file outside the Files, with no path to restore. A writer that cannot meet a
  criterion as approved changes no file and reports
  `Blocked: needs a change to criterion <ac-N>: <the change>`: the session runs `step end
  failed`, does no later step, skips "The submission", and ends as "A blocked criterion" of
  `running-a-software-workflow` lists, with one question and one `answer` point on it. When
  a step kept a screen file inside the Files, the criterion stop also asks the question
  about a screen change, in the same start of `questions-writer`, and its `answer` point
  comes after the others. For a change to the build plan, the session runs `step end
  failed`. A fix of a `non-blocking` finding changes no plan: the finding stays open, the
  session goes on with the next step, and the end line adds "<f> non-blocking findings stay
  open, because their fix needs a change to the build plan." Otherwise the session runs
  `step begin plan implement-changes`, starts
  `build-planner` with the "Blocked:" line and the writer's report in place of the code
  explorer's report, runs `check build-plan --inputs` and `screens --inputs <inputs>
  --plan`, starts `plan-reviewer` at most 3 times as
  `implement-changes-<n>-plan-reviewer`, pushes `build-plan` and runs `step end plan
  done`. The planner may add a path to the Files of a row that is not built, and add rows
  after the last; the push check keeps the rest. The session then does "The submission"
  when a step of this session ended done, writes no `points.json`, runs no verdict command
  and does no later step: `review-changes` runs next, and the next round builds the step
  from the changed plan. qory checks the commits of a session against the plan of its
  start, so a push widens no scope of the session that made it. After the push, the run
  ends with "The run added to the build plan what <the step> needs, so the next round can
  build it." When `screens --plan` exits with 1, a path of the Files of the plan is a
  screen file that no demo criterion covers: the session pushes nothing, runs `step end
  plan failed`, and asks the question about a screen change with the paths of its lines,
  as for a screen file outside the Files. With no push for another reason, or after 3 rows
  `plan` of `implement-changes` in the run, the run ends with "The run could not change
  the build plan for <the step>, so <the step> is not built." The session asks a member as "More than 7 deliverables" and "Stops on the spec" of
  `running-a-software-workflow` list, as in `plan-the-build`.
- **The submission.** After the last step, and after a step that fails, the session starts
  `submission-writer` and runs `checks.cjs report-build --inputs <input file>`, which writes
  `build-report.md` and the outbox file `<outbox>/pull-request/pull-request.json`, which
  qory pushes after the session. It then runs `checks.cjs check build-report` and pushes
  `build-report`. With exit 1 of `report-build`, it starts `submission-writer` again, at
  most twice, then ends with one `run_again` point. With exit 3 and the line
  `Build the change in fewer commits`, it ends as Failures with that line; with another exit
  2, 3 or 4, it ends as Failures. When the writer fails, the run ends with "The run wrote no
  text of the change, because <the cause>, so qory pushes the commits of the steps without
  it." With exit 1 of `check build-report`, it runs
  `report-build --drop --inputs <input file>` and ends with one `run_again` point; after a
  third push of `build-report` that fails, it runs the same command and ends with "The run
  could not push its build report." A case of "Demo scripts"
  that ends the run skips it, and so does a session that ran no `step end done`, such as one
  whose first step fails, also in a later round: qory fills `commits` with the commits of
  this run, and the type needs at least one. Such a run ends with a point, as "A step that
  fails" lists. `submission-writer` describes what the round built, also after a step that
  fails. When the end check fails three times, the session records `escalate`.
- **The end.** With every step done or replayed, the session follows "The end" of
  `running-a-workflow`: with `judges: false`, it runs no verdict command, and
  `review-changes` runs next. It starts no reviewer, and ends with "The change is ready for
  review: <k> planned changes built, <m> findings fixed, <d> disputed." `<k>` counts the
  steps `deliverable:` that the session ended done, and `<m>` and `<d>` the steps `fix:`
  that it ended done whose report has `Reply: fixed:` or `Reply: disputed:`. A step
  `fix:p<N>` counts in neither. When the session ended one done, the line ends with
  ", and <p> points of feedback fixed." in place of the full stop, such as "0 disputed, and
  2 points of feedback fixed.", or "1 point of feedback fixed." for one.
- **Reviewers.** `code-reviewer` and `acceptance-reviewer` load `making-small-changes`
  before they write a finding, and report a finding on one of its rules as `non-blocking`,
  unless the finding also breaks a criterion.

`workflow-review-changes`, process entry `review-changes`, is the review session of a Build
run. Build runs `triage-review` on new feedback, then `plan-the-build` and
`write-acceptance-checks`, then a loop of at most 3
rounds of `implement-changes` and `review-changes`: Apiary runs the loop, `passed` leaves
it, `changes-requested` runs `implement-changes` again, and after the third round with a
blocking finding open the stage goes to a person with the newest findings. The stack lists
the workflow with `tier: thinking`, `access: read` and `review_group: reviewers`, the group
role whose reports qory checks the verdict against, and no `plan`, because qory refuses a
`plan` on a workflow that cannot write: the checkout is read-only, and the session writes
only into the artifact folder and the report folder `qory.review_session.reports`. qory runs
the full suite on the pushed commit after the session before it, and passes the absolute
path of its result file in `qory.review_session.suite_result`; with no result for that
commit, the session does not start. `findings round` reads that file, and a file that it
cannot read is one blocking finding. qory runs no locked check before this session: the
stack entry declares no `before_session`, and Verify runs the locked checks.
The session runs no ledger step. In this order:

1. It pulls and runs `checks.cjs resume`, and stops when the input file has no
   `qory.review_session`. In a run, it then runs `checks.cjs built --inputs <inputs>`.
   `built` reads the rows of `implement-changes` in `.reports/build-ledger.json` whose
   `run` is `qory.run_id` of `inputs.json` in the harness home, of the highest `session`
   below `QORY_SESSION`: a row of the
   review session or a later one counts for none, and so does a row with no `run` or no
   `session`. When that session has a failed row, no done row, and its first row has the
   `base` `qory.review_session.commit`, it built nothing: `built` writes one `run_again`
   point to `.reports/nothing-built.json`, checks it as `check points` does, runs `qory run
   verdict changes-requested --points` with it, prints the point and "Start no reviewer:
   the run recorded changes-requested with that point.", or "Start no reviewer: qory run
   verdict failed, so the run ends with no verdict.", and exits 1. The session then starts
   no reviewer and ends with the point. The point is "Nothing was built: the run could not
   build <the step>: <reason>.", with the first `Blocked:` line or the line `Cause:` of the
   report of the last failed row as the reason, in plain text and cut to fit 500
   characters, or "Nothing was built: the run could not build <the step>." with no reason.
   `<the step>` is `the planned change d-1, "<Change cell>"`, `the fix of the feedback
   "<words>"`, "the fix of a finding", "the demo script of a demo scenario" or "a step of
   the build". A text with a key, or one that fails the check of a point, is replaced by
   the same text without the reason, and then by the text with no words of a person and no
   Change cell, such as "Nothing was built: the run could not build a planned change." or
   "... the fix of a point of feedback.". When each text fails, `built` exits 3 with "Send
   this line to the harness maintainers." and the finding of the check. In every other case
   `built` prints "Review the change: the last implement-changes session of this run has
   <k> done and <m> failed steps." and exits 0. It exits 3 in no run that qory started,
   without `QORY_SESSION`, with a ledger copy that is no JSON, or with inputs that have no
   `qory.review_session.commit`. `built` counts every failed row but one: a failed
   `fix:f<N>` whose `severity` is `non-blocking` and whose report has a line that starts
   with `Blocked: needs a change to the build plan:`, which `implement-changes` leaves open
   and goes on from. Rows `plan` count for none.
2. It reads the build plan of the run's start: the version that `newest_version` of
   `build-plan` lists in the `index.json` of the folder of `qory.start_artifacts`, as
   `lib/plan.cjs` of `running-a-software-workflow` reads it. It also reads
   `.reports/build-ledger.json` of the artifact folder, which `resume` writes from the
   version of the ledger that counts. A deliverable is built when the ledger row of
   `deliverable:<id>` with the highest `pass` has the `state` `done`. The open step of the
   build is the row with the latest `started_at`, of the rows whose `workflow` is
   `implement-changes`, when the `state` of that row is `failed`; of two rows with the same
   `started_at`, the session takes the later one in `steps`. An older failed row never
   counts, because a session of `implement-changes` starts no step after one that fails,
   and a row of another workflow, such as a failed `plan` row of `plan-the-build`, never
   counts. Nor does a failed non-blocking `fix:f<N>` that needs a change to the build plan,
   as `built` leaves it out. With no build plan, or one that is withdrawn, the session ends
   with a `run_again` point whose fix is "Plan the build, so that a run pushes the build
   plan." While a deliverable is not built, it runs `qory run verdict changes-requested`
   with no point and ends with "<k> of <n> planned changes are not built: d-2, "<Change
   cell>".", cut to 500 characters. While the build has an open step, it ends the same way
   with "The build stopped at the step fix:f1, which did not finish.", with the id of the
   step as the ledger has it. When the open step is the step of a deliverable of the plan,
   the line of the deliverables reports it, and the session writes no second line. When both
   cases apply, it ends with both lines, the line of the deliverables first. Then, with
   `checks.cjs feedback points`, while a `fix` point of the newest feedback has no done row
   `fix:p<N>`, it ends the same way with "<k> of <n> points of feedback are not built: p1,
   "<words>".", or "1 of <n> points of feedback is not built: ...", cut to 500 characters.
3. It runs no `checks.cjs lock --verify`: the verb reads the checkout of the work with
   git, and the session has a copy of the commit with no git folder.
4. It writes the paths of the change, from the header lines of the diff, to
   `.notes/changed-files.txt` of the artifact folder, and starts each member of the group
   role `reviewers` that `checks.cjs panel` starts for those paths, in turn, with
   `--previous` when the input file has `qory.review_session.previous_findings`: a member
   with an open finding in that file starts, also when no path of the change matches its
   paths. Each reviewer writes `<reports>/<agent>.json`. The session reads no report and
   starts no reviewer again.
5. It runs `checks.cjs findings round <reports> --reviewers <names> --suite <suite>` once,
   with the same `--previous`. A reviewer with no valid report is one blocking finding, and
   so is a suite that failed or did not run. Each earlier finding of a member that its
   report neither repeats nor closes stays open. With exit 0 or 1, the session runs no
   verdict and ends with the last line of `findings round`. After the session, qory posts
   the reports to the findings of the work item and sends the verdict: `changes-requested`
   while a blocking finding of the stage is open, else `passed`.
6. The session writes no build report and no submission text, starts no
   `submission-writer` and pushes no artifact: its checkout is read-only, so it cannot
   write `pull-request.json` into the outbox.

`shortcut:` nothing checks the `--reviewers` list against the group `reviewers`. The
replacement is a check of the list against the group in `findings round`.

- **The reviewers.** `code-reviewer`, `test-reviewer` and `acceptance-reviewer` start for
  every change, as "The review of a change" lists. Each loads `reviewing-changes`,
  `judging-findings` and its checking skill, `checking-code`, `checking-tests` or
  `checking-acceptance`. A finding in another area is left out: its reviewer writes it.
  `code-reviewer` reports bugs in each file that is not a test, and security holes, data
  loss and secrets in every file of the change, tests and fixtures too. Only `test-reviewer`
  reports a failing test that the change skips, deletes or loosens, with the old test traced
  through the new code; it also reports code with no test and tests that show nothing.
  `code-reviewer` reports the bug behind such a failing test. Only `acceptance-reviewer`
  reports a criterion that the change does not meet; it also reports a planned change that
  is not in the diff, a changed path that no Files cell of the build plan lists, and work
  that no rule of the spec requires. The session runs `checks.cjs screens --inputs <inputs>
  --files <paths>` before it starts the reviewers, and passes each line "needs a demo
  criterion for a screen change: <path>" to `acceptance-reviewer`, after the path of the
  input file. `checks.cjs screens` lists the screen files: the reviewer reports each such
  line as `blocking`, with a `failing check` proof, the point "The change alters a screen
  that the acceptance criteria plan no demo for: <path>." and the fix "Either a member adds
  a demo of the screen in <path> to the acceptance criteria, or the change to <path> is
  undone." The script checks only the files that the surface rules match. When no
  module has rules that find screens, or no rule matches any path of the change, `screens`
  exits 0 with one line "Check the review for screen changes: ...", and the session passes
  that line too. The reviewer then judges each file from the diff: with no live `Demo:`
  criterion, a file whose lines change what a person sees on a screen is a `blocking`
  finding with a `failing input` proof, which quotes those lines of the diff and the
  version of the criteria. When a rule matches some paths of the change and no rule
  matches others, `screens` also prints a line "Check the review for screen changes: ..."
  that lists those others, as the entry of `screens` in "The check runners" shows, and the
  session passes it too. The reviewer judges each listed path from the diff in the same
  way; past 20 paths, it judges each file of the change that no line of its prompt has. In
  a later round, the reviewer repeats an earlier finding of a
  screen file while `screens` prints its line. With no such line, it judges the file from
  the diff again when it judges that file after a line "Check the review for screen
  changes: ..." or the finding has a `failing input` proof, and else closes the finding as
  `fixed`. In a
  session that qory starts for `acceptance-reviewer` alone, the reviewer gets no lines, so
  such a finding stays open. The reviewer reads the acceptance criteria, the spec and the
  build plan from the folder of `qory.start_artifacts`, each at the `newest_version` of its
  entry `main`, or of its one entry, in `index.json`, with withdrawn entries left out. A bug
  that also breaks a criterion gets two findings: the cause from `code-reviewer`, and the
  criterion from `acceptance-reviewer`. A red suite is a finding that `findings round`
  writes from `suite_result`; qory writes the finding of a red locked check. A `failing
  check` proof cites the lines of `output_tail` of `suite_result`, except that of a screen
  file, which cites the line of `screens`.
- **The group role `reviewers`.** `software-factory` declares `roles: {agents: {reviewers:
  many}}` and lists all six reviewers under `provides.agents.reviewers`. `code-reviewer`,
  `test-reviewer` and `acceptance-reviewer` have no `paths` key, so qory expects their
  reports for every change; qory refuses `paths: []`. Rule 13 of `scripts/check.sh` fails
  when the skill of a workflow with a `review_group` starts a `-reviewer` agent that is no
  member of that group, or when a member is no agent that a module defines: qory expects a
  report from each member. Each other agent file sets `paths`, a list of globs from the top
  of the working folder, which qory writes into `roles.json` and leaves out of the agent
  file for a runtime. `checks.cjs panel` starts a member only when a path of the change
  matches one of its globs, or, with `--previous`, when the member has an open finding in
  that file, so the reviewers start as follows:
  - `security-reviewer`, with `checking-security`, reads a change in a folder or a file
    whose name is about authentication, authorisation, sessions, tokens, passwords,
    cryptography or secrets (`**/auth/**`, `**/*auth*`, `**/jwt/**`, `**/middleware/**`,
    `**/*secret*`, `**/*access_token*`, `**/.env.*`); in the routes, controllers and
    handlers that take input from outside (`**/routes/**`, `**/*_controller.*`); in the
    manifests and lockfiles of the usual package managers (`**/package.json`,
    `**/go.sum`, `**/Gemfile.lock`, `**/requirements*.txt`); in Dockerfiles, compose files
    and infrastructure code (`**/Dockerfile`, `**/*.tf`, `**/k8s/**`, `**/helm/**`); and in
    the CI workflows (`.github/workflows/**`, `.gitlab-ci.yml`, `.circleci/**`). It reports
    a hole that a person can use, with who sends what and what they then reach. A name
    with a bare `token` or `session`, such as `lexer/token.go` or `session.json`, is not in
    its paths.
  - `data-reviewer`, with `checking-data-changes`, reads a change in a migration folder
    (`**/migrations/**`, `**/migrate/**`, `**/alembic/**`, `**/changelog/**`), in a file of
    SQL or of an ORM schema (`**/*.sql`, `**/*.prisma`, `**/schema.rb`, `**/schema.go`,
    `**/sqlc.yaml`, `**/schemas/**`) and in the model files (`**/models/**`,
    `**/models.ts`, `**/*.entity.ts`). It reports data that a migration loses or leaves
    wrong, or that makes it fail, and a column that the code of the release before still
    uses and that the change drops or renames, with the row or request and the step that
    meets it.
  - `failure-reviewer`, with `checking-failure-handling`, reads a change in a file or a
    folder whose name is about errors, retries, timeouts, queues, jobs or workers
    (`**/errors/**`, `**/error.*`, `**/*retry*`, `**/*timeout*`, `**/jobs/**`,
    `**/tasks/**`, `**/consumer/**`, `**/worker.*`, `**/*_worker.*`) and in clients of
    other systems (`**/clients/**`, `**/*_client.*`, `**/http/client.*`). It reports a
    failure that the change drops, repeats or leaves half done, with the failure and its
    wrong result. A name with a bare `error`, such as `error_page.html`, or `Client.tsx` is
    not in its paths.

  The globs match path names, read no file and match case. A change of `README.md` or
  `notes.txt` matches none of them and starts none of the three. A text file in a folder
  or with a name that a glob lists, such as `docs/api/guide.md` or `docs/errors.md`, starts
  the reviewer of that glob, because a glob has no form that leaves a file out; `**/api/**`
  and `**/*auth*`, which also lists `Author.java`, stay in the list of `security-reviewer`.
  A name in another case than the globs have, such as `Passwords.java`, starts none.
  Each of the three also reports what `code-reviewer` reports in its area, so a finding
  may be in two reports. `code-reviewer`, `test-reviewer` and `acceptance-reviewer` are
  members of the group too, with no `paths`, so they start for every change.
- **Earlier findings.** Each reviewer reads each finding of its role in
  `previous_findings`, with its replies, as `reviewing-changes` and `judging-findings` list.
  It repeats with its id each finding that is still true, also one that a run closed, which
  the repeat opens again, and closes each other one as `fixed` or `dismissed`, with the
  reason. A reply of the builder is a claim that the reviewer checks against the change. A
  report that repeats or closes a finding of another role counts as no report.
- **Not built yet.** `qory.review_session.outputs` in the `inputs.json` of the session: the
  outputs that passed the check of their schema, inline, keyed by type, with the title and
  the text of the draft pull request in the member `pull-request`. Until qory writes it,
  `acceptance-reviewer` checks no text of a pull request.

### The workflows of the fast track

A work item is on the fast track when a member picks that track at Explore's gate. It has
no spec, no build plan and no acceptance checks: the approved proposal states the exact
change in `## Track` and the commands in `## Commands`. Build then runs a loop of at most 2
rounds of `make-a-small-change` and `review-a-small-change` in place of the standard loop,
as the section on `process.yaml` lists. A clean review leaves the loop. After the second
round with a blocking finding open, the stage goes to a member with the newest findings.
Verify then runs neither `verify-a-ticket` nor `review-verification`, and a member approves
the change from the draft pull request at its gate.

`workflow-make-a-small-change`, process entry `make-a-small-change`, is the write session.
The stack lists it with `tier: balanced`, `access: write`, `plan: proposal` and `judges:
false`: qory checks its push with the scope check of `proposal`, and the session records no
verdict, because the review session judges the round. In this order:

1. It pulls, runs `checks.cjs resume`, and reads the approved proposal in the folder of
   `qory.start_artifacts`: the version whose id is `approved_version`.
2. It runs `findings open` on `open-findings.json` of the inputs folder, and takes each
   note of a member in `work-item show`: the notes of `running-a-workflow` whose text is not
   blank.
3. It runs `step begin small-change make-a-small-change --notes`, with the proposal, its
   skill file, the agent file of the developer and, when it exists, `open-findings.json`.
   With `--notes`, the ids of those notes count with the files. A second session with the
   same files and notes replays the step. With a new or changed `open-findings.json`, or a
   new note, the step runs as a new pass. When a note closes, such as at Verify's approval,
   and the highest pass is done, the pass with the notes that stay open replays.
4. It starts `software-developer` once, with each note. The developer makes the exact
   change of the first line of `## Track` in the files that the line lists, meets each note,
   and fixes the open findings. It runs only `run lint` and `run build`, and ends its report
   with the list `Left out:`.
5. It removes `.film/pages/`, so that the build report lists only the pictures of this
   session. It writes the paths that the step changed since the `base` of its ledger row,
   from `git diff --name-only --no-renames` and `git ls-files --others --exclude-standard`,
   and runs `screens --files` on them. The fast track has no build plan, so `screens`
   exits 1 with a line for each screen file that differs from the base, at most 20. With
   exit 0, the change has no such screen file, no module has rules that find screens, or
   no rule matches any changed path, and the session takes no picture. Of the modules of
   this repository, only `nextjs` has rules that find screens, so a repository whose
   modules include neither `nextjs` nor another module with such rules gets no picture. A
   changed file that no rule matches, such as a style sheet under the rules of `nextjs`,
   gets no picture either. With a screen file and a line `Pages:` with address paths in
   the report, the session runs `film pages` for the first 3 of them, which reads the
   `serve` row and the App address of the approved proposal, and pushes the pictures with
   `<qory> artifact push screenshot --name pages <folder>/.film/pages/pages-*.png`. The
   developer lists at most 3 pages, as the type `screenshot` lists. After a push that
   exits with 4, which is not tried again, or a third push that fails, the
   session removes `.film/pages/`. A change with no screen file takes no picture. No exit of
   `screens`, `film pages` or the push ends the run or fails the step: a change that shows
   on a screen does not stop the fast track. For each picture that is not taken, the
   session writes the reason in its output, such as "The run took no picture of the
   changed pages: the developer listed none."
6. It commits the change. On the fast track, `prove` and `freeze` read only commits, and
   `freeze` makes none. They read the commits since the start commit of the session in
   `qory.start_commits`, which qory writes before each session as the newest commit that it
   pushed. So the session of a later round proves only its fix.
7. It runs `prove`, `run lint`, `run build` and `freeze small-change`, each with
   `--inputs`, and stops at the first call that exits 1.
8. It runs `step end small-change done` with the report of the developer.
9. It starts `submission-writer`, which reads the proposal in place of the build plan, then
   runs `report-build --fast` and `check build-report`, and pushes `build-report`. The
   submission writer also gets each note. Then `## Change` of the text states the whole
   change from the base with its final values, `## Track` as the notes changed it, and the
   files of every `done` row `small-change`.

The session ends with the line of the pushed version, such as "The run pushed version 1 of
the build report."

A change that is not for the fast track goes to a member, in place of the rest of the
session, in the first of three cases:

- an open finding of step 2 whose `point` starts with `Not a fast-track change:`. The
  session reads no finding for it. With any open finding and no replay, it runs step 3,
  then asks `report-build --fast --escalate` before any agent starts. With exit 0 it
  starts no agent, changes no file, and ends the step with `step end small-change failed
  --escalated finding`. With exit 1 it goes on with step 4, and the developer gets each
  finding and each note: no open finding has that start, or a member asked for another
  try, as `report-build --fast --escalate` lists below;
- a red `prove` of step 7 with a first line other than "Commit the change of the fast
  track": a changed file is in a sensitive area, or the change is not of the kind;
- a red `freeze` of step 7 with none of the two lines below, which is the same proof.

The session runs `step end small-change failed`, then `report-build --fast --escalate`,
which finds the case and writes `build-report.md` and `points.json`. The session checks the
report with `check build-report`, pushes `build-report`, checks the point with `check
points`, and ends: the end check sends the point with the verdict `escalate`. The session
sends no draft, and its commits stay on the branch. The one `run_again` point is:

- for a change that is not of the kind: "The change is not <kind>: <n> of its changes are
  of another kind, listed under 'Why the change is not for the Fast track' in the build
  report.", or "1 of its changes is" for one, with the `fix` "Pick Switch to Standard to
  build this change on the Standard track, because the Fast track is only for <kind>.";
- for a file in a sensitive area: "The change touches <area>, a sensitive area: the Fast
  track changes no file in a sensitive area.", with the `fix` "Pick Switch to Standard to
  build this change on the Standard track, because a change to a sensitive area needs that
  track.";
- for a proof that could not finish: "The check of the change could not finish:
  <reason>.", with the `fix` "Run another round to check the change again, or pick Switch
  to Standard to build this change on the Standard track." The reason is "it took more
  than <n> seconds", "a tool that the check needs is not installed on the machine", "the
  git of the machine is older than the check needs" or "the change has <n> files, and the
  check reads at most <m>". The rows of the table of the report that the proof did not
  check read `did not finish`;
- for a finding of the review: "The review shows that the change can alter what the product
  does: <the words of the finding>.", with the `fix` "Pick Switch to Standard so that Shape
  writes a spec first: the Fast track is only for changes that keep what the product does."

"Standard" and "Fast track" are the ids of the tracks of `process.yaml` as `trackName`
writes them: the first letter in upper case, and a space for each hyphen. "Shape" is the
name of the first stage after the gate that the other track runs. The point of a finding
has the words of the finding only when it then passes `check points` and the check of the
report; else it is "The review shows that the change can alter what the product does."

Any other red call of step 7 ends the step as failed and the run with one `run_again` point,
the line of "Failures" of `running-a-workflow` for any other case: "The change did not
finish, because <cause>, so the run pushed no build report." The cause is:

- a red `prove` or `freeze` for which `report-build --fast --escalate` found none of the
  three cases: "the change did not pass the check of the Fast track";
- a red `run lint`: "its lint check failed";
- a red `run build`: "its build check failed";
- a red `freeze` whose first line is "Commit the change, then freeze again.": "a check
  changed a file after the run committed the change";
- a red `freeze` whose line "Scanned ... for keys:" has 1 finding or more: "a commit of the
  change did not pass the scan for keys".

A report of the developer whose `Blocked:` line starts with `Blocked: the note asks for more
than the Fast track:` ends the step in the same way, before any change, with the cause "your
note asks for more than the Fast track allows". Only this point has a `fix`: "Pick Switch to
Standard to build this change on the Standard track."

The session starts no agent again, writes no text of the change and no report, and the commit
stays on the branch. qory's scope check stops the push of a commit that fails the proof, so
the report of an escalation names a commit of the branch only in the case of the finding.

A session with no commit since its start commit has nothing to prove: `prove` exits 1 with
"Commit the change of the fast track: the commits since the base change no file." The
session reads that first line, and not whether step 6 made a commit: a session that starts
again after the commit has nothing to commit, and the commit of the lost session still
needs its proof and its report.

- With an open finding, the developer fixed none. The session ends the step as `done`,
  writes no report and ends with "The build report did not change, so the run pushed no new
  version." The review session reads the same commits again, and Qory Apiary passes the
  findings that stay open to a member at its limit of rounds.
- With no open finding, the step fails with the cause "the session changed no file".

qory's push step runs no scope check for a session with no commit (qory `cmd/scopecheck.go`
at `688b3fdd`), so the `scope --plan` call, which would exit 1 with the same line, never
runs there.

When a member picks Request changes at Verify's gate, Qory Apiary returns the work item to
Build, and the loop of the small change runs again from round 1. The session reads the
member's note in `notes` of `work-item show`: the note stays open until Verify's gate has
an approval after it. The fast track has no `feedback` version, because no workflow of the
track sorts the feedback, so Build lists no `feedback` input. `step begin --notes` reads the
new note, so the step runs as a new pass, and the developer changes the work to meet the
note. `## Track` together with the notes is the approved plan of the developer. A note may
change the exact change of `## Track` or need another file of the same kind, and when two
notes ask for different things, the developer meets the newer one. `prove` checks that the
commits are still of the kind. A note that asks for more than that kind stops the developer
before any change: it reports `Blocked: the note asks for more than the Fast track: <what
the note asks for>`, and the step fails with the cause "your note asks for more than the
Fast track allows". The note stays open until Verify's next approval, so a later session
with the same note fails the same way. In the step `small-change`, `checks.cjs report` fails
the line `Blocked: needs a change to criterion <ac-N>: <the change>` with the first line
`Report "Blocked: the note asks for more than the Fast track: <what it asks for>".`: the
fast track has no acceptance criteria, so no question on one can end its run.

`workflow-review-a-small-change`, process entry `review-a-small-change`, is the review
session. The stack lists it with `tier: thinking`, `access: read` and `review_group:
small-change-reviewers`. `software-factory` declares that group role with one member,
`code-reviewer`, which is also a member of `reviewers`. The session reads no build plan, no
acceptance lock and no build ledger, and runs no `resume`, no `lock --verify` and no
`panel`. It stops when the input file has no `qory.review_session`, starts `code-reviewer`
once, with the path of the input file and each note of a member, and runs `findings round
<reports> --reviewers code-reviewer --suite <suite>`, with `--previous` when qory wrote the
earlier findings. It ends with the last line of `findings round` and records no verdict:
qory sends `changes-requested` while a blocking finding of the stage is open, else `passed`.

On the fast track, which `code-reviewer` reads from `track` of the input file, the reviewer
reads the approved proposal first. `## Track` together with the notes of members is what the
work item asks for, so a change that follows a note is no departure from `## Track`. It
confirms that each text value that the change changes in a code file is text that a person
reads, and not a key, an address, a selector, a test id or a query. It reports a change that
can alter what the product does as a `blocking` finding whose `point` starts with
`Not a fast-track change:`, with a `failing input` proof. The next session of
`make-a-small-change` sends a change with that open finding to a member.

## The high-level workflow, shape-a-ticket

`workflow-shape-a-ticket`, process entry `shape-a-ticket`, is Shape's one run. Its session
pulls and runs `qory work-item show` once, at step 1, and again only after it lost the log.
That command prints the ticket, and the session takes only `run.number`, `run.id`,
`run.workflow`, `stage.id` and `notes`, and each entry of `inputs` whose `type` is
`build-report` and whose `from` is `move`: the report of a build that a member moved the
work item out of, such as a Fast track attempt after Switch to Standard. It pulls that
version, and gives its path in the line "Moved build report: <path>" to `shape-planner`
and to `write-specs`, whose `spec-writer` reads the file; no other small workflow gets the
line. `spec-writer` reads in its
`## Escalation` why the change left the Fast track, and writes the spec and the criteria
so that they cover that reason. No text of the report is copied. A small workflow under
Shape reuses the run's number and the notes, and the log keeps them. The session starts
`shape-planner`, follows the skill of each small workflow that the planner lists, starts
`shape-reviewer`, and writes the verdict. It loads `run-artifacts` and `running-a-workflow`
once, and each small workflow's skill once, when it first follows that workflow, and loads
them again after a lost session. `running-a-workflow` supports one level: a high-level
workflow's skill follows small ones, and a small one follows no other.

```
pull -> shape-planner -> write-specs -> shape-planner -> write-technical-decisions
     -> make-mockups -> write-demo-scenarios -> shape-reviewer -> verdict
```

Shape decides whether a ticket gets a demo. When the ticket changes what people see on a
screen, `write-specs` plans at least one criterion as `Demo: <title>`, and
`write-demo-scenarios` writes a scenario for each title. A ticket that changes nothing
people see on a screen gets `Tests` on each criterion: Shape writes no demo scenarios for
it, and Verify films nothing. When a ticket has demo scenarios and the stack has no module
that scripts demos, Build stops with "Add a module that writes demo scripts, such as
browser-screens, then run another round."

The order is fixed: spec and acceptance criteria, technical decision, mockups, demo
scenarios. Demo scenarios come last because they cite criteria and screens. Every writer
that the work needs drafts in one run, in the recommended direction, and an open question
stops no workflow. `workflow-shape-a-ticket` tells the run to decide every point that the
rule "Decide or ask" of `writing-questions` allows, and to ask only what a person must
answer by it, such as a change of scope or a split of the work item. A session follows only
what the planner lists, so a word on one output reruns only what depends on that output. A
word that asks for a screen that the spec lacks also depends on the spec.

`shape-planner` reads the input file, the notes, `index.json` and the newest versions by
`planning-shape`, read-only. Each of the four workflows is under "Run:" with one fact, or
under "Not run:" with the reason. Before a spec exists, the planner lists every workflow
that the ticket and the proposal need. After a push of the spec or the criteria, the session
starts it again, and it plans from the spec and the acceptance criteria. It also starts
again after a small workflow's stop, after a follow of `write-specs` that pushed no spec
while a later workflow of the pass is still listed or has a pending item, and when the
session lost the list.

- **A person's word.** The planner routes a review comment by its text, to each output it
  concerns. For a comment on one output, the planner reads the type in `on` only as a hint.
  A comment from **Run another round** has `on` set to `{"run": N}`, the run whose round
  the member commented on. The planner routes it to the workflow of the output that it
  names, or else to each workflow whose output it fits. A note maps by the type of its
  `artifact_version_id` and by its words, because that key is `null` by default and a note
  on a spec version may ask how to build. A word can map to several workflows, and each fact
  quotes it. Each writer gets its fact and applies a comment that the fact quotes. When an
  earlier workflow closed the comment, the writer applies the part on its output, unless the
  last reply declined, answered or asked about that part. For "rename the button, and use a
  queue instead of cron", `spec-writer` may decline the button, and `decision-writer` still
  applies the queue. When the words stay unclear, `write-specs` runs.
- **A screen that the spec lacks.** `designer` draws only the screens that the spec lists
  as `Mockup screen:`, and only the spec adds one. When a word asks for a screen that the
  newest spec does not list, such as "draw a mockup of the export screen" in a comment on
  the mockup, the planner lists `write-specs` and then `make-mockups`, each with a fact
  that quotes the word. This is the rule of `checking-shape`: a word that needs the spec
  to change goes to `write-specs`. `spec-writer` adds the part with its `Mockup screen:`
  line, `check` runs on the spec, and the session starts the planner again after the push.
  The newest spec now lists the screen, so `make-mockups` follows and `designer` draws it.
  When the spec lists the screen and the newest mockup lacks it, only `make-mockups` runs.
  After a follow of `write-specs` in the log after the word's `at`, the planner lists
  `write-specs` no more for the word, also when the reply of the spec writer has outcome
  `declined` or `asked`. It lists `make-mockups` when the newest spec lists the screen and
  the newest mockup lacks it. Otherwise, when the spec does not list the screen and no
  other word or change needs `make-mockups`, it lists it under "Not run", with that reason.
  A declined or asked word leaves the spec unchanged, so the session starts the planner
  again after a follow of `write-specs` that pushed no spec, while a later workflow of the
  same pass is still listed or has a pending item. `shape-reviewer` sends no finding to
  `write-specs` for a word on the spec whose last reply has outcome `declined`, `answered`
  or `asked`, by `checking-shape`. So the run does not start `write-specs` again for the
  same word.
- **Older versions.** A pull writes one folder per type, and only
  `artifact pull <type> --version <N>` writes an older one. The planner has no shell, so it
  lists what it needs under "Pull:", and the session pulls and starts it again.
- **A changed criterion** reruns each screen that lists its `ac-N`, each scenario whose
  `Shows:` line lists it, and each decision whose "Rests on:" line lists it. A changed check
  of a criterion reruns the demo scenarios.
- **A small workflow's stop.** A stop that needs a change to a criterion, a new criterion or
  a change to the spec runs `write-specs`, then the stopped workflow, and one that needs a
  type runs the workflow that writes it. The end "The spec states no screen change, so the
  run pushed no mockup." is such a stop when a word asks for a screen that the spec lacks
  and the log has no follow of `write-specs` after the word's `at`.
  A later follow of the stopped workflow settles a stop, so it is not routed again, and a
  later push by the listed workflow settles that part of the route. A stop with no person's
  word behind it, and every other stop, reaches the planner's "Stop:" line, and the run
  ends with `escalate`. The fact quotes a person's word, also from a comment on another
  type, and `spec-writer` and `spec-reviewer` count that quote as one.
- **Settled words.** A word counts for a workflow until a later version of its type, a later
  version of a Shape output that the passed run wrote, or a follow of that workflow in the
  log settles it. The passed run is the run that recorded the work item's newest verdict,
  when that verdict is `passed`. `verdict` from `qory work-item show` has the verdict and
  its `version`, with `id` and `number`. The verdict is a version of the type `verdict` in
  `index.json`, and its `writer.run_id` is the passed run. A version of another earlier run
  settles no word: with a Shape run that pushed spec v3 and escalated, and an Explore run
  that passed after it, spec v3 settles no word on a mockup. A run that passed read every
  word, and an output that it left with no new version is current, so a word that it already
  read does not rerun its workflow in each later round. Without a report in the log, the
  planner compares the newest spec and criteria with the newest versions that the passed run
  wrote, and else with the largest version older than the output.
- **Findings.** Each workflow with findings or claims is followed once per pass, with all of
  them quoted, and a return from the reviewer follows only those workflows. A push of the
  spec or the criteria plans again, and the other findings wait for their workflow's
  start.
- **Limits.** `write-specs` runs at most three times in a run, each other workflow at most
  twice, and `shape-reviewer` at most three times. One more start ends the run with
  `escalate`: a finding becomes a point with its `Point:` line as the text, as for a finding
  left, and a planner's fact becomes the point "This run had no round left for a needed
  change to the <output>." The session counts each follow and start with
  `checks.cjs starts <run> <name> <limit>`, where `<run>` is `run.id`, or `local` when the
  session has none. A start that fixes only a report does not count toward the agent's
  start limit. The script keeps the counts of each run in the artifact folder, so a lost log
  loses no start. The number of a follow names the reviewers' counts for that follow, such
  as `write-specs-2-spec-reviewer`, because the review limits count per follow.

`shape-reviewer` reads the pushed outputs together by `reviewing-drafts` and
`checking-shape`, read-only: screen against mockup, choice against record, criterion against
page, and the checks of the criteria against the demo scenarios both ways. Each check
"Demo: <title>" in `acceptance-criteria.json` has a scenario with that title in
`demo-scenarios.md` whose `Shows:` line lists the criterion, and each `ac-N` in a `Shows:`
line has the check "Demo" with that scenario's title. Where a criterion and a
mockup page differ, the criterion applies, and the mockup states that in a visible line.
Each finding names the one workflow that changes the output, and the session sends it to
that workflow's writer.

A run ends with one of these verdicts, except in the two ends that the paragraph after the
list names:

- `qory run verdict passed`, after `shape-reviewer` reports `clean`, with questions open or
  not.
- `qory run verdict escalate --points <folder>/points.json`, on a failure: a stop that the
  planner cannot route, a finding left after the limits, a `blocked` report, a failed start
  or a missing report. On a "Stop:" line after a small workflow's `points.json`, the run
  passes that file on. A point reaches a member as plain text, so it has no backticks and
  no asterisks.

Two ends have no verdict, both in `run-artifacts`: a push that fails because the run has
ended, and a verdict command that fails. When a skill of the run cannot be loaded, the
session ends the run with `escalate` and "The run could not load the rules it needs."
After a push fails because the run has ended, the versions that the run pushed before stay,
and a next round plans again from them.

The run does not read the work item's state again before each push. `qory work-item show`
prints `stage.state`, but qory's documentation lists no values for it, and on Qory Apiary's
`first-run-features` a member can approve only a stage at its gate, not during a run.

## The check runners

The skill `running-checks` of `software-factory` lists the verbs that run every check of
code in a Build workflow. `running-a-software-workflow/workflow-checks.cjs` adds them to the
checks script, each in a file of `verbs/`. Each reads its commands and its write scope from
the newest version of `build-plan` that the session pulled, never from a draft. Each prints
each finding with its fix on line 1, at most 100 characters, and the reason on lines
indented by two spaces, then one line of what it did. `screens` differs in both: with
`--plan` it reads the draft, and each of its lines on a screen file is the text of a
`Blocked:` line, with no fix. Exit status: 0 passed, 1 red or found
something, 2 wrong arguments, 3 missing input, and for `probe`, 4 no proof. The full suite
runs after the session, started by qory; a red or missing result reaches the next session as
a finding.

Run each verb as the user that owns the checkout, by the same uid. With git 2.32 or later,
git runs with no global or system config (an older git reads `~/.gitconfig`), so no
`safe.directory` setting is read, and in a checkout of another user git exits with
"dubious ownership". The verb then exits 3 with "Run the check as the user that owns the
checkout." This holds in qory's push step too: run the check as the user that made the
clean clone. The checks run git with replace objects (`--no-replace-objects`), grafts
(`GIT_GRAFT_FILE=/dev/null`) and the commit graph (`core.commitGraph=false`) off, so a
replace ref, a graft or a commit graph file changes nothing that they read.

- `run targeted [<path>...]`, `run lint`, `run types`, `run build`, each with `[--inputs
  <path>] [--artifacts <folder>]`: runs the plan's command of the kind with `sh -c`, in a
  new process group that the script stops at the time limit. `run targeted` runs each path
  with the `targeted` row whose Test files match it: each such row once, in the order of
  the table, within the one time limit of the call, and with no path each `targeted` row
  with a command once. The run is green only when the run of each row is green, and each
  row is judged by the reader of its Result format. A path that no row matches, or that two
  rows match, exits 3, and so does a folder that no Test files match. The script writes the
  paths into the command: the word with `{path}` repeats once per path, the word with
  `{folder}` once per folder of the paths, and with neither the paths go at the end. With no
  path, `{folder}` is `.` and the `/` before it is left out, so `go test ./{folder}/...` runs
  as `go test ./...`, and the word with `{path}` is left out. It adds no `cd` and no quotes. The record of a run of one row has the command that
  ran as `command`; that of two rows or more has `groups`, one `{ command, result_file,
  format, exit, state }` per row. `run lint`, `run types` and `run build` read the one row
  of their kind.
  On Linux, the command runs with a random value in
  `QORY_CHECK_MARK`, and when it ends or is stopped, the script also stops each process
  whose `/proc/<pid>/environ` has that value, such as one that left the group by `setsid`:
  SIGTERM, then SIGKILL after 5 seconds. A marked process that still runs after that makes
  the check red. A process that removes `QORY_CHECK_MARK` from its environment, by
  `unset`, `env -u` or `env -i`, escapes the stop: the mark stops processes left running
  by accident, not ones that hide on purpose. On macOS only the group stops. A targeted
  run is green only with a JUnit XML result file that this run wrote, at least 1 test, and
  no skipped or failed test; a plan with no targeted command is red, and so is a result
  file whose testsuite counts exceed its testcase elements, or with a failure outside a
  testcase. A failed test runs once more alone, by its file, with the command of the same
  row, before it counts as failed, when the result file has the `file` attribute of each
  failed test, tests failed in at most 10 files, and each file is a path of the run, or
  with no path, a tracked file; it passes alone only when the same testcase, by classname
  and name, passes. Under `{folder}`, the run alone is the run of the file's folder. The
  first run and the reruns share one time limit. A missing tool, exit 127 or 126, and a
  timeout are red. Each call writes a record and the output of its commands to
  `.reports/runs/` of the artifact folder.
- `demo check [<scenario>]`, `demo write <scenario>` and `demo run <scenario>`: the demo
  scenarios of Shape and the demo scripts of Build, in `verbs/demo.cjs`. `demo check`
  and `demo write` read the newest version of the demo scenarios that a person accepted, as
  the check of `demo-script` in a session does, and skip a removed scenario.
  - `demo check [<scenario>] [--inputs <path>] [--artifacts <folder>]` exits 1 with the fix
    "Add a module that writes demo scripts, such as browser-screens, then run another
    round." when a scenario exists and no skills folder of the composed harness
    has `scripting-demos`. Otherwise it reads the script of each scenario, or of
    `<scenario>` alone: the draft
    `.demo/<scenario>.json` of the artifact folder, else the newest pushed version that
    counts, a regular file of at most 262144 bytes. It exits 1, with the fix first in each
    finding, for a script that does not parse, that has another action than open, click,
    type, press and wait, or whose title, evidence, step count, step number, step title or
    expected result differs by one character from the approved scenario, the same
    comparison as the push check of `demo-script`, which also refuses an `evidence` that
    differs from the scenario's Evidence line. It exits 1 too for an `open` of the setup,
    the sign-in, that is no page under the line `App address:` of the build plan: a page
    under it has the same origin, no user name or password, no backslash, and a path that is
    the path of the address or below it at a segment boundary, so with
    `http://localhost:3000/app`, `/app` and `/app/x` pass, and `/application`, `/admin` and
    `/app/../admin` fail. It exits 1 too for a script whose waits add up to more than the
    415 seconds that a film has for them (`WAITS_MS` of `lib/budget.cjs`), the sum of the
    `timeout_ms` of each `wait` of the setup and the steps, 5 seconds for a wait with none:
    "Shorten the waits in <script> to at most 415 s in total.", and the line "They add up to
    <m> s (a wait with no timeout_ms counts 5 s), and a demo run has room for 415 s of
    waits." It also refuses a setup whose waits add up to more than the 120 seconds that
    the app start, the sign-in and the browser share (`START_MS`): "Shorten the setup waits
    in <script> to at most 120 s in total.", and the line "They add up to <m> s (a wait
    with no timeout_ms counts 5 s), and the app start, the sign-in and the browser share
    120 s." The push check of `demo-script` finds both too. The
    finding of an outside `open` is "Open only pages under <App address> in the sign-in
    steps of <script>." or "... in step <N> of <script>." and the line "The step opens
    <url>." An address too long for 100
    characters in the first line is cut there and shown whole in the line "The App address
    is <address>." The build plan is the one in `--inputs` or `--artifacts`, as `preflight`
    reads it, else the one in the artifact folder. When no build plan can be read or it has
    no address, the sign-in is not compared, and `demo run` still loads only pages of the
    origin of the app. Its last line is "Write the demo script of <scenarios>,
    from version <N> of the demo scenarios." for a scenario with no `demo-script` version
    that counts, "Review the change to the demo script of <scenarios> with check-reviewer."
    when a draft changes a frozen script and no scenario lacks a script, and "No demo script
    to write: each scenario has one." otherwise. A session skips the demo section only on
    the last line "No demo script to write".
  - The freeze and the corrections: `demo check` reads `.reports/build-ledger.json` and the
    done rows of the steps `script:<id>`, `script:<id>#2` and `script:<id>#3`, kind
    `script`. A script whose sha256 differs from the `script_sha256` of the newest done row
    is a correction. The first and the second print "Start check-reviewer on the change to
    <id>, then run the step script:<id>#<k>." and exit 0. With 3 done rows and a changed
    script or a fault, it exits 1 with "Keep the script of <id> as it is: it has had 2
    corrections, and a third is refused." When the pushed script also differs from the
    newest done row, a line "Push the frozen script of <id> again" follows: pushing the
    file of the frozen script again is the only way out. A script that breaks a rule after
    a pass has the
    extra line "Write <id> again as the step script:<id>#<k>, then run demo check <id>."
    `<k>` is the number of done rows of the scenario plus 1; the skill reads it from the
    ledger, since `demo check` prints no step for a script that has not changed. With a
    draft, `demo check` also compares the newest pushed version that counts with the newest
    done row, and a pushed script with another sha256 is a fault: "Push the frozen script of
    <id> again, or run the step script:<id>#<k> for the pushed one." `step end
    --script-sha256` compares the hash with `.demo/<id>.json`, not with the pushed version,
    so this check catches a session that pushed another script or skipped the step. With no
    done row, nothing is compared.
  - `demo write <scenario>` reads `.demo/<scenario>.actions.json` of the artifact folder, a
    regular file of at most 262144 bytes that is no link, and a JSON object with the lists
    `setup` and `steps`, one list of actions for each row of the scenario's table. It writes
    `.demo/<scenario>.json`, through a temporary file, with the title, the evidence line,
    `source.version`, `source.sha256` (the SHA-256 of the scenarios file that it read), and
    the title and expected result of each step, which are the Action and the What the
    viewer sees of the scenario word for word, so no agent types them. It
    checks the result against `demo-script.schema.json`, which allows the actions open,
    click, type, press and wait and no other, and exits 1 with a finding for each fault, its
    place named by the actions file. A script that `demo write` builds passes the push check
    of `demo-script`. It runs no browser.
  - `demo run <scenario> [--inputs <path>] [--artifacts <folder>]` runs the draft
    `.demo/<scenario>.json` once, with video off: the runner of `preflight` starts the app
    of the `serve` row at the `App address:`, replays the setup as a sign-in, then the
    actions of each step in order, in one page, with the limits of the sign-in of
    `preflight`: no page of another origin, no new window, the variables that the script
    types and no other. It exits 0 and prints "Ran <id> with video off: <n> steps passed.
    The sha256 of .demo/<id>.json is <hash>." The session passes the hash to `step end` as
    the freeze, and `step end` compares it with that file. It exits 1 with the fix "Fix the
    setup in .demo/<id>.actions.json, then run demo write <id>." or "Fix step <k> in ...",
    and a line with the failed action, with no typed value. It exits 3 for a missing draft,
    a plan with no `serve` row, no browser, an app that does not start or a browser that
    fails. It records no ledger row and pushes nothing.
- `film <scenario> [--film] [--inputs <path>] [--artifacts <folder>]` and `film pages <path>...
  [--inputs <path>] [--artifacts <folder>]`: the evidence of a demo scenario, in
  `verbs/film.cjs`. One call takes one scenario and ends within 585 seconds (`CALL_MS` of
  `lib/budget.cjs`): the 600 seconds of a tool call, less 15 seconds of margin, which also
  covers the stop of the app and the browser, the delete of the frames and the start of
  Node. Run the film call with a tool timeout of at least 600 s. The 585 seconds are 15
  seconds to stop the runner, 35 seconds for the encode (`ENCODE_MS`, measured: 29 seconds
  for about 28,000 frames with 18 CPUs, 61 seconds with 2; ffmpeg gets what is left of the
  585 seconds, at most 90 and at least 5 seconds), and 535 seconds for the runner
  (`RUN_BUDGET_MS`). The runner's 535 seconds are 120 seconds for the start of the app, the
  start of the browser and the sign-in (`START_MS`), and 415 seconds for the waits of the
  setup and the steps (`WAITS_MS`). The waits of a setup count against both the 415 seconds
  and the 120 seconds, and `demo check` refuses a setup whose waits add up to more than 120
  seconds.
  When the 120 seconds run out before the browser starts, or during the sign-in, `film`
  exits 3 with the fix
  "Shorten the sign-in steps of <scenario>.json, or make the app start faster, then film it
  again." ("run it again" for pictures) and the line "The 120 s for the app start, the
  sign-in and the browser ran out before the browser started."
  The three parts of the 120 seconds share one deadline, 120 seconds after the
  start of the runner: when it passes, the sign-in fails and the call stops. A run past
  the limit of the runner exits 3 with the fix "Shorten the waits or the steps of
  <scenario>.json, then film it again." (for pictures, "run it again") and the line "The
  film ran past its limit of <n> s." ("The run ran past ..."). `film <scenario>` and `film
  pages` store nothing in Qory Apiary and write no `demo-evidence` and no ledger row: the
  session pushes the files. Only `film record` writes `demo-evidence`, to a file.
  - `film <scenario>` runs the newest pushed `demo-script` of the scenario that counts, not
    a draft, in the runner of `preflight`: it starts the app of the `serve` row at the
    `App address:`, opens a page of 1280 x 720 px, replays the setup as a sign-in, then the
    actions of each step, with the limits of the sign-in of `preflight`. The files go to
    `.film/<scenario>/` of the artifact folder, which the call makes new. With the evidence
    `film`, the page is recorded from the start of step 1: the sign-in runs before the
    recording, so no frame has it, and nothing inside the film is cut or sped up. The
    runner keeps each frame that the page paints (about 50 KB each), whatever the paint
    rate, and one frame at the start and one at the end of the last step, so every cue of
    the captions lies within the film. The runner returns its frames in a file of the
    folder `.reports/preflight/` of the artifact folder, which the call removes, so the
    number of frames has no limit but the 64 MiB of that file. ffmpeg, which is
    `/usr/bin/ffmpeg` or else the first `ffmpeg` on the `PATH`, makes `<scenario>.mp4` from
    them at 25 frames a second, and the last frame stays for 1 second. `<scenario>.vtt` has
    one cue per step, with the title of the step as its text, from the start of the step to
    the start of the next; the first cue starts at `00:00:00.000`. When the film fits
    one version of qory, the call removes the frames, so the folder has the two files that the
    check of `demo-video` reads. When it is over the limit after pass 1, the call keeps the
    frames, removes the film and exits 4 with "Run film recode <scenario>." A pass 1 that
    ffmpeg does not finish within its time also keeps the frames and exits 4. With the
    evidence `pictures`, the replay records no video, and the folder has
    `<scenario>-step-<N>.png`, the page after the last action of step N, as the check of
    `screenshot` reads them. A call that stores the files exits 0 and prints the folder. A step
    that fails after something was recorded keeps the film of the steps up to it (the film
    has the cues of those steps, and no size limit applies, because the session pushes none),
    or the pictures before it, writes `failed.json` with the step and the reason, and exits 5
    with "Start demo-reviewer on step <k> of <id>, then record it." A step that fails before
    anything was recorded, and a sign-in that fails, store nothing: they exit 1 with the fix
    "Check step <k> against the app, then run film <id> again." (for the sign-in, "the
    sign-in" in place of "step <k>"), the failed action with no typed value, and the last
    line "Stored no film: it failed in step <k>." ("Stored no pictures" for the evidence
    `pictures`). A sign-in that fails with every variable set adds the line "Kind: setup",
    and a `type` action whose variable has no value adds "Kind: outside" and the fix "Add
    AGENT_<name> in Workspace settings > Secrets and variables > Variables." The fix cuts a
    name of more than 31 characters, up to the 64 that a demo script allows, to its first 28
    characters and `...`, so that the line stays within 100 characters; the line "the
    variable <name> has no value" has the whole name.
    The second line of that finding is "Then run film <id> again."
    Without `--inputs` and `--artifacts`, `film` and `film pages` exit 3, because the build
    plan would come from the artifact folder of the session. A run that fails in a
    step, when the runner cannot write the capture because the disk is full or fails (`ENOSPC`,
    `EIO`, `EDQUOT`, `EROFS`, `EFBIG`), exits 3 with "Kind: outside" and the fix "Give the
    dev container more disk space, then run film <id> again." Any other error of the capture,
    such as a page that is closed, leaves the failure as it is. When ffmpeg runs out of time
    on the film up to the failed step, `film` exits 3 with "Kind: outside",
    the fix "Give the dev container more CPU, then run film <id> again." and keeps the frames
    and `failed.json`. A full disk or an ffmpeg timeout gets one retry in the session, then
    the session escalates. A film scenario with no ffmpeg, a scenario with no pushed script
    that counts, a plan with no `serve` row, no browser, a `.film` that is a link, an app or
    a browser that does not run, and an ffmpeg that fails exit 3 with the fix first. A call
    that fails after it made `.film/<scenario>/` removes that folder, and a call with no
    browser exits before it makes the folder, so the film of an earlier call stays. The text of a cue in the
    captions is the title of its step, and a title with `-->` exits 3 before the film, with
    the fix "Change the Action of step <N> in the demo scenario so it has no "-->", then film
    it again." The first frame of the film is at 0 ms.
    An `open` of a step that is no page under the `App address:` of the build plan, by the
    rule of `demo check`, fails the step, whatever its origin. The session pushes the files
    of a scenario with `demo-video` (`<id>.mp4` and `<id>.vtt`) or `screenshot`
    (`<id>-step-<N>.png`), as the section "Film" of `running-checks` lists.
    With `--film`, a scenario whose script has the evidence `pictures` is filmed too. The
    other forms of `film` take no `--film`.
  - `film recode <scenario>` runs pass 2 on the frames that `film <scenario>` kept after
    an exit 4. It exits 3 when no frames are kept. It gives ffmpeg what is left of the 585 s of
    the call, so it has no least time; pass 2 that ffmpeg does not finish exits 3 with "Kind:
    outside" and keeps the frames.
  - `film frames <scenario>` writes `.film/<scenario>/frames/step-<N>-start.png` and
    `step-<N>-reached.png` from the film, for `demo-reviewer`.
  - `film todo` prints "To film: <ids>." and "To withdraw: <type> <id>, ....", and lists a
    scenario whose evidence for this commit has the class `setup`. When no
    version of `demo-scenarios` is one that a person accepted, as `demo check` reads them,
    it exits 3 and prints no list, so no artifact is withdrawn. The first line is "End the
    run, and film nothing: no version of the demo scenarios is accepted yet." when
    `index.json` lists a version that counts, where a pull changes nothing, and "Pull the
    artifacts again." when it lists none.
  - `film record <scenario> --review <file> [--media <N>]` or `film record <scenario> --class
    <class> --cause <text> [--step <N>]` writes `<scenario>.json`, the demo evidence, for
    the commit of the checkout and the newest demo script that counts. The first form reads
    the lines `Step <N>: passed`, `Step <N>: failed: <finding>` and `Step <N>: not-reached`
    and the line `Class: <class>` of the report of `demo-reviewer`, and gives each step of a
    film two frame times, the start of its cue and a frame before its end.
  - `film pages <path>...` takes pictures of the pages that the paths open, for the two
    screen reviewers and for the build report of the fast track:
    `.film/pages/pages-<N>-<width>.png` for the Nth path at 360, 768 and 1280 px, each taken
    after the page loads. On the fast track, which has no build plan, it reads the `serve`
    row and the line `App address: <url>` of `## Commands` of the approved proposal in
    `qory.start_artifacts`, and also writes `.film/pages/pages.json` with the list `paths`,
    which `report-build --fast` reads. There it exits 3 with "Add a serve row with a command
    to ## Commands of the proposal, then get it approved." when the proposal has no `serve`
    command, with "Set the App address host in ## Commands of the proposal to letters,
    digits, . and -." when the host of the address has another character, and with "Add
    the line "App address: <url>" to ## Commands of the proposal, then get it approved."
    when it has no http or https address. On the fast track, after
    the run, it puts back each path of the top checkout that the app changed, as
    `git status` compares it before and after the run (`lib/restore.cjs`): a changed file
    gets its content and permission bits again, and a new file goes. Only the top checkout
    is put back: a further repository in it, a submodule or another folder that `git status`
    lists is left as it is. Each path is restored apart, and when one fails, the others are
    still restored and the path keeps the content that the app wrote. The call prints
    "Restored <n> paths that the app changed: <paths>." and "Could not restore: <paths>.",
    each with at most 5 paths: on a failure in the finding after the fix, else before the
    last line. The artifact folder, `.film/` when the artifact folder is the top, and
    `.qory` are left as they are. A path starts with `/` and is a page
    under the `App address:`, by the rule of `demo check`; otherwise the call exits 1 with
    "Open only pages under <App address>, as paths that start with /." and takes no picture.
    The setup of the first demo script that counts is the sign-in; with no script, the
    pages open with no sign-in.
- `run locked [<criterion>...] [--inputs <path>] [--artifacts <folder>]`: runs the checks of
  the acceptance lock that counts, the newest `acceptance-lock` version that no cancelled
  run wrote, which it reads with `lockReader.readLock` of core's `verbs/lock.cjs`, the
  reader of `lock --verify`; with criteria, the checks of those criteria only, and a
  criterion that the lock does not have exits 3. Before any run, each file of a check and
  each support file must have the SHA-256 of the lock, by `lockReader.changedFiles`: a
  missing or changed file is red, and no check runs. The file of each check and the support
  files are hashed again just before that check runs, and every locked file after the last
  check: a change makes the call red, and no later check runs. Each check runs once, in the
  top folder of its repository, with no path and no rerun, under the limit of
  `targeted_checks`, and is green only when the command exits 0 and writes the Result file
  of its row anew, relative to that folder, in the `format` of the check, with at least 1
  test and no skipped or failed test. A lock with no `format` has no reader, so its checks
  are red. The command that runs is the one that `run targeted` composes: the command of
  the `targeted` row whose Test files match the path of the check, filled with that path.
  The lock wrote its `command`, so a check whose `command` differs from that text, such as
  one with more shell text after the path, is red and does not run, with the line "Lock the
  check of ac-1 with the command of its targeted row in the build plan." and a second line
  with both commands. A path of no row, of two rows, or with another character is red with
  the finding of the lock and ", so the check did not run.". In Build, the build plan comes
  from the same folder as for `run targeted`. No lock that counts exits 3, and so does a
  commit in which git tracks a file under `.reports/` of the checkout, with the first line
  "Remove <file> from the commit, then run locked again." and a second line that lists up
  to 3 files. One record has every check, and `run_id`, the `qory.run_id` in `inputs.json`
  of the harness home or null, shows the run that wrote it. In Build, the session runs it
  beside `lock --verify` as an early warning, because both read a store that the agent can
  change; in Verify, qory runs the locked checks that bind before the session, and `run
  locked` judges their results, as the paragraph on Verify below states. In Build, code
  under test runs inside the check, so it can change a locked file and restore it within
  one check, and the hashes after the check see only a change still on disk. The only guard
  against that in
  this repository is the stop at the end of each check: the script stops the process group
  of the command and, on Linux, each marked process, so a process left running by accident
  does not change a file during a later check. Before the lock, `check-reviewer` of
  `write-acceptance-checks` reports a check whose command or files change the setup of the
  tests, and a command that runs, or a check that imports, a file whose only use is the
  tests, such as a helper, that the lock lists neither as a check nor under `support[]`. It
  reads the files before the lock and watches no run, so no check here looks at what code
  under test does to a locked file during a check. A change that a check leaves on disk and
  that a commit takes in counts at the push: the scope check of `build-plan` exits 1 on a
  committed path outside the Files of the build plan. After the lock, `tamper-reviewer` of
  Verify reads the diff for a locked file that a change edited, and for a test that it newly
  skips. It also reads `second/put-back.json` of the step results, each file that it
  lists, in the copy of the change or in the review copy of a further repository, and the
  log of each locked check. It does not see a file that a check changes and restores
  within one run. The verbs
  of the skill find the harness home from the plugin folder that `checks.cjs` starts from:
  the first folder at or above it, up to six folders up, that holds `modules` as a folder,
  with `modules/core/qory-module.yaml` (`pluginHome` of `lib/plugin.cjs`). So
  `<home>/modules/<module>`, `<home>/claude/plugin`, `<home>/codex` and the plugin folder
  below `<home>/copilot` all find the home that qory composed. The copied skills of a walled
  Codex run find it in the file `qory-harness-home` beside `skills/`, as "The harness home
  of the checks" lists. They read `inputs.json` there, the home copy, and never
  `QORY_HARNESS_HOME`: an agent can set that variable on its command, and with it name
  another `inputs.json`.
  The run's ID comes from `qory.run_id` of the home copy too, never from `QORY_RUN_ID`, for
  the same reason. `runId` of `lib/run-id.cjs` in core reads it, for these verbs and for
  `end`, `lock`, `lock --verify`, `notes`, `report`, `step` and `resume` of `checks.cjs`.
  Only a home with no `inputs.json` is a session outside a run. A start from a plugin
  folder in no home exits 3 with "Run <verb> in a session that qory launched: this
  checks.cjs is in no harness home.". A home copy that is a link, no regular file, larger
  than 16 MiB, no JSON object, with no map `qory`, or with no `qory.run_id` of at least one
  character exits 3 with "Restore $QORY_HARNESS_HOME/inputs.json as qory wrote it, then
  <verb> again." and the cause, such as "inputs.json has no member qory.run_id, which qory
  writes, so the start of the run is unknown.". qory writes `qory.run_id` with the value of
  `QORY_RUN_ID` whenever it writes the home copy.
  In a run, with `qory.run_id` in the home copy, `run locked`, also with `--second-run`,
  reads the inputs only from the home copy: qory writes it with the bytes of the file of the
  prompt, and the tool guard keeps it from a write in a session with `qory.review` or
  `qory.review_session`. The time limits, the start commits and the folder of the build
  plans come from it. A home copy that is a link or no regular file exits 3 with "Run run
  locked in a run that Qory Apiary dispatched: this run has no inputs from Qory Apiary." and
  the cause, and a start from a plugin folder in no home exits 3 with the line of `runId`.
  qory writes the home copy for every run, a run that a person starts too: there
  `qory.start_artifacts` is `""` and the copy has no `destinations`, so its build plans come
  from the artifact folder of the session. An
  `--inputs` counts only when its real path is the real path of the home copy or its bytes
  are the bytes of the home copy; any other file exits 3 with "Leave out --inputs, or give
  it $QORY_HARNESS_HOME/inputs.json or a file with its bytes.". An `--artifacts` must be the
  folder of `qory.start_artifacts` of the home copy, or, when that member is `""`, the
  artifact folder of the session: any other folder exits 3 with "Leave out --artifacts, or
  give it the artifact folder of the session.". Outside a run, `run locked` reads `--inputs`
  as before. In Build, code that a locked check runs, as a child process, can still write
  the home copy: the guard reads only the calls of the session, and qory writes the file
  with mode 0644. In a review session, whose home copy has the object
  `qory.review_session`, in a run or not, or whose file of `--inputs` has it, `run
  targeted`, `run lint`, `run types` and `run build` exit 3 with the kind of
  the call in "Run lint in Build: a review session runs no command from the checkout.",
  `probe` with "Run probe in Build: a review session runs no command from the
  checkout.", and `run locked` reads only the home copy: without one, it exits 3 with "Run
  run locked in a run that Qory Apiary dispatched: this run has no inputs from Qory
  Apiary.". A home copy that cannot be parsed, or whose `qory.start_commits`,
  `qory.start_artifacts` or `qory.step_results` cannot be read, exits 3 in each verb that
  reads them with
  "Start the run again with qory, which writes inputs.json: the run's lists cannot be read."
  and the cause, such as "qory.step_results in inputs.json is not an absolute path, so the
  start of the run is unknown.". A home copy with no member `qory` gets the line of the run
  ID, "Restore $QORY_HARNESS_HOME/inputs.json as qory wrote it, then run locked again.".
  The rule of Build's commits, in `lib/branch-commits.cjs`, reads only the home copy. It
  applies when `qory.workflow.name` is a workflow of
  `branch-commits.json` in the skill folder, which lists `write-acceptance-checks`, and when
  `qory.workflow` has no `name`; with no `qory.workflow`, and with no home copy, it does not
  apply. The session is on the base when `qory.branch_base.commit`, the commit where the
  work branch was cut, is the commit of the entry of `qory.start_commits` whose real path is
  the real path of the working folder. Anything else is off the base: no `branch_base`, no
  such entry or two, or a malformed value. A run with no work branch, whose
  `qory.start_commits` is `[]` and which has no `qory.branch_base`, is not under the rule:
  its checkout is at the target, with no commit of Build. Under the rule and off the base,
  `run targeted`
  and `probe` exit 3 with "Write each check with "not_run": "branch-commits", and run none:
  Verify runs each check first.", `run lint`, `run types` and `run build` with the kind of
  the call in "Run no lint on this checkout: Verify runs the locked checks first.", and `run
  locked` with "Run no check on this checkout: Verify runs the locked checks first.", each
  after the stops of a review session and before any command runs, with the cause "The start
  commit is <12 digits>, and the commit where the work branch was cut is <12 digits>: the
  checkout can have Build's commits.", where a missing commit is `unknown`. `probe` then
  ends with "Checked nothing: the rule for Build's commits stops probe.". `preflight`, `demo
  run`, `film` and `film pages` start the `serve` command of the build plan, or of the
  approved proposal for `film pages` on the fast track, so they stop in
  the same order, with the verb of the call: in a review session with "Run preflight in
  Build: a review session runs no command from the checkout.", for `film` and `film pages`
  with "Run film in capture-demos: a review session runs no command from the checkout.",
  whose cause names the file with the member, and for `film pages` on the fast track with
  only the line "Run film pages in the session that builds the change, not in a review
  session.", and then under the rule and off the base with "Run no preflight on this
  checkout: Verify runs the locked checks first." and the same
  cause. `capture-demos` is not under the rule: its `preflight` and `film` run off the base
  as before. Step results mark no review session: qory writes `qory.step_results` for each
  session of a run whose steps ran, so `capture-demos`, the first session of a Verify run
  when the work item has demo scenarios, starts the app as before. The harness needs a qory
  that writes both `qory.workflow.name` and
  `qory.branch_base`. With no `qory.branch_base` and a start commit, every round of a
  workflow under the rule is off the base. With a `qory.workflow` that has no `name`, the
  rule applies to every
  workflow: off the base, `run targeted`, `run lint`, `run types`, `run build`, `run
  locked`, `probe`, `preflight`, `demo run`, `film` and `film pages` exit 3 in every
  session, `implement-changes` and `capture-demos` included.
  In Verify, whose `inputs.json` has `qory.step_results`, each of them then exits 3 with
  its name in the line, such as "Run Verify on a qory that sets qory.workflow.name: the rule
  for Build's commits stops run locked.", and the same cause. A workflow that the list
  lacks, such as
  `verify-a-ticket`, reads its step results as before. A review session with no
  `qory.step_results`, as in an older Verify, ends `run locked` on "Run Verify on a qory
  that runs the locked checks before the session." before this rule.
  In Verify, whose `inputs.json` has `qory.step_results`, `run locked` runs no check.
  It reads no build plan, which the start of Verify lacks: the Result file of each check
  is the `result_file` of its step in the step manifest, an untracked Result file is no
  change of the checkout, and `build_plan` of the record is the build-plan version that
  the lock records. A lock with no Result file in its step manifest is red with "Lock the
  checks again: the lock has no step manifest.". `run locked --second-run` reads no build
  plan in Verify either.
  Before the session, qory ran each step of `step_manifest` of the lock in a step container
  and wrote the results to the folder in `qory.step_results`: for each step,
  `first/<id>/` with `result.json`, `log` and `result`, the bytes of the Result file, and
  `source.json`, the lock version that qory ran. Without `qory.step_results` the call exits
  3 with "Run Verify on a qory that runs the locked checks before the session.". The
  workflow of Verify ends before the call, at its `lock --verify` step, as its step 3
  lists. A
  `source.json` that is missing, of another form, with a `version` below 1 or a `sha256`
  that is not 64 lower-case hex digits, or larger than 1 MiB exits 3 with "Report to a
  member: the step results lack source.json, the lock that qory ran.", and one of another
  artifact or file with "Report to a member: the step results are of another artifact than
  acceptance-lock.". qory picks the lock version by the pin rule of the process, which the
  `index.json` of a pull cannot show, so `run locked`, `run locked --second-run`, `lock
  --verify` and `matrix` read the version that `source.json` names: from the artifact
  folder, or with `qory artifact pull acceptance-lock --version <N>` when the folder lacks
  it or has other bytes. They parse the bytes whose SHA-256 they checked against
  `source.json`. A failed pull exits 3 with "Run `qory artifact pull acceptance-lock
  --version 3`, then run locked again.", a pull with no file with "Report to a member: the
  pull of acceptance-lock version 3 has no acceptance-lock.json.", and other bytes with
  "Report to a member: acceptance-lock version 3 differs from the version that qory ran.".
  A `--version` passes the approval gates first, and must then be the version of
  `source.json`, else the call exits 3 with "Report to a member: qory ran acceptance-lock
  version 1, and lock --verify was given version 2.". With no `--version`, the call reads
  `index.json`, of a pull in a run, first, and exits 3 when it lists the lock as withdrawn,
  or lists the version of `source.json` as none, as a withdrawal, or as a version that a
  cancelled run wrote: "Report to a member: qory ran acceptance-lock version 1, which a
  cancelled run wrote.". A failed pull of `index.json` names the verb that was run: "Run
  `qory artifact pull acceptance-lock`, then run locked again.". The call judges each check
  from its `result.json`, of at most 1 MiB, as it judges a check that runs in the session:
  by the exit, the signal, the timeout and the file `result`, which counts only when
  `result_file.sha256` is its SHA-256. The hashes of the locked files before and after the
  step come from `read_only` of `result.json`: a hash that differs from the lock makes the
  call red, and so does a `result.json` that lists no hash of the file of the check or of a
  support file. A step that qory stopped (`state` `stopped`) is red with qory's `stop` line
  first, and a Result file that qory did not copy with its `result_file.refused` line, each
  with its control characters escaped and cut to 100 characters. A Result file that the
  commit under review has, in its repository, is red with `Remove "out/junit.xml" from the
  commit: the locked checks write it.`, because its bytes show no run of the check. So is a
  committed link on a folder of its path, such as `out` to `fake/` beside a committed
  `fake/junit.xml`, by the mode 120000 that `git ls-tree` lists: `git ls-tree` of the file
  descends through no link. The line names the Result file, not the link. A path with `//`
  or a `/` at its end is looked up without them, and a git fault in the look-up, a failed
  `git ls-tree` or a further repository whose HEAD git cannot read, is red with no result:
  "Report to a member: git failed on the commit under review for the locked check of ac-1.",
  with a cause line such as "The HEAD of example-org/web could not be read, so the check has
  no result.". A step whose `repository` has no locked file, or a Result file below
  `.qory/repositories/` in no repository of a locked file, is red with no result too:
  "Report to a member: the locked check of ac-1 runs in a repository with no locked file.".
  A step container that lacks a tool gives "Report to a member: the step container
  lacks a tool that the locked check of ac-1 needs.", a signal "Fix the code so that the
  locked check of ac-1 ends with no signal, or report to a member.", and another exit than 0
  with no failed test "Fix the code so that the locked check of ac-1 exits 0, or report to a
  member.". A
  step that ran out of memory is red with "Make the code that the locked check of ac-1 runs
  use less memory, or report to a member.", and a timeout with "Make the code that the
  locked check of ac-1 runs faster, or report to a member." and "The locked check of ac-1
  ran past the 7 minutes that the lock gives its step, and qory stopped it.". A missing or
  unreadable `result.json`, a link, or one of more than 1 MiB, is red with "Report to a
  member: the step results lack the result of the locked check of ac-1.", one of another id
  with "Report to a member: the result of the locked check of ac-1 is of another step.",
  one whose `pass` is not the folder `first` or `second` that it is in with "Report to a
  member: the result of the locked check of ac-1 is of another run of the step.", and a
  missing Result file with "out/junit.xml is the Result file of the step, so no test counts." as its
  cause. Before each step, qory ran the `install` of the step manifest, and `install` of
  `result.json` lists each install that ran, in the order of the manifest, each `{repository?, exit,
  signal, timed_out, ms}`. An install failed when it timed out, ended on a signal or exited other
  than 0; qory then ran no command, and the failed install is the last of the list. Such a check is
  red with no result, with "Read the install log of ac-1, fix why the dependencies did not install,
  then verify again." and the cause, the first of a timeout, a signal and an exit: "pnpm install
  --frozen-lockfile ran longer than 20 minutes, so the check of ac-1 did not run.", "... was stopped
  (signal 9), ..." or "... exited with 1, ...", with "Its output is in .reports/runs/<log>." when
  the step folder has `install.log`, which the call copies beside its record. The hashes of the
  locked files count there too. A list with an entry of another form or repository than the
  manifest's, more entries than the manifest, a failed entry before the last, fewer entries with
  none failed, or no `install` while the manifest has one, is a `result.json` of another form. A
  step that qory stopped is read by its `stop` line. The call copies the `log` of each step beside
  its record. Each check of the record has `step`, its step id, `result_sha256`, the SHA-256 of the
  `result.json` that it judged, null with none, `no_result: true` for a check with no result,
  `stopped: true` for a step that qory stopped, `oom_killed: true` for a step that ran out of
  memory, and `install_failed: true` for a step whose install failed, with `install_log`, the name
  of the copy of its `install.log`. The record has `limit_minutes`, the most minutes of a step in
  the step manifest, with `limit_source` `step_manifest`. The change wrote the checkout: a locked
  file there that differs from the lock makes the call red, and an uncommitted change makes its
  record unclean, and no file there makes a check green.
- `run locked --second-run [--inputs <path>] [--artifacts <folder>]`: the second run of
  Verify, in a Bash call after `run locked`. Every locked check runs again in a copy of the
  checkout, in Verify before the session in a step container of qory, and the call
  compares each result with the newest record of `run locked` that
  `matrix` reads: a full, clean run of this run, lock version and commit. In Verify, qory
  made the copy and ran the steps of `put_back.steps` of the step manifest in it before the
  session, and the call judges each result of `second/<id>/` in the step results as `run
  locked` judges a first result, and runs no check; a check that `put_back.steps` does not
  list has `ran: false`, and `matrix` counts no such record, as the lock lists every step
  there. Without step results, as outside a run, it makes the copy and runs
  the checks itself, as item 4 states. With a criterion,
  or with another kind than `locked`, it exits 2 with "Give run locked --second-run no
  criterion: it runs every locked check again." or "Give --second-run only to run locked.".
  A check folder is the folder of a locked file, with each folder below it. In Build the
  top folder of a repository is never a check folder, so a check directly in it has none.
  In Verify a locked file directly in the top folder makes the top folder a check folder,
  `.` in `check_folders`, as qory then puts back the whole repository. A folder
  above is each folder between a check folder and the top folder, and the top folder. The
  base of the run's repository is the lock's `commit`, and the base of a further repository
  under `.qory/repositories` is its commit in `qory.start_commits` of the inputs: in a run,
  of `inputs.json` of the harness home, as `run locked` reads it. In Verify, where the start
  of the run is the head of each repository, the base of a further repository is its commit
  in `put_back.base` of the step manifest of the lock, from which qory puts the files back;
  a lock with no such commit ends the call red with "Report to a member: the lock has no
  base commit of example-org/web.". The base
  must exist and HEAD must descend from it: else no check runs again, and the call ends
  red with the reason, such as "The checkout has no commit 9f3a01c2b7de of the lock, so no
  check ran a second time.", which `matrix` gives for each Tests criterion.
  1. It writes `.reports/check-folders.json` of the artifact folder, also when no check
     runs again. No agent reads the file: `tamper-reviewer` reads the list that qory
     writes in the step results. For each repository it has the `folder`, the
     `checkout`, the real path of the checkout of the repository, for a further
     repository `review_copy`, the folder below `.reports/review/<record id>/` of the
     artifact folder where the call writes each listed file from the HEAD commit of that
     repository, read-only and before any check runs, and `unread`, the paths that it
     cannot write there, such as a submodule, the `base`, the
     `check_folders`, the `folders_above` and the `files`: each file of a check folder
     that `git diff --no-renames --name-status <base> HEAD` lists, and each such file
     directly in a folder above, with `status`, `binary`, `where` (`check` or `above`) and
     `put_back`, each untracked entry of a check folder, with the `status` `untracked`,
     and each other tracked file of a check folder that differs from HEAD, with the
     `status` `uncommitted`. A file that the review copy lacks has `unread: true`. A path
     with a `..` segment exits 3 with "Remove checks/../x: a path with a .. segment leads
     out of the review copy.". A locked file is not in it. A file is in a check folder or a
     folder above by the real path of its folder, so `Checks/runner-settings` is in
     `checks/` on a file system that folds case, and a folder name in another Unicode form
     counts the same way. A file is also in a check folder by its written path, so when a
     link replaces `tests/acc/cases`, each file of the base below it is put back. A link
     that replaces the folder of a locked file, such as `checks/`, stops the call before
     any check runs or this file is written, as it stops `lock --verify` and `run locked`:
     a locked path may contain no link. A file
     is binary when its blob at HEAD has a NUL byte in its first 8,000 bytes, as git tests
     a file, so no `.gitattributes` of the change hides one.
  2. A file of a check folder is put back, except a locked file and a file of
     `put_back.keep` of the step manifest of the lock, the Files cells of the `build-plan`
     version that the lock records, also when the change to it is not committed. A plan
     that Build pushes after the lock keeps no file, and a lock with no step manifest keeps
     no file. A folder in a Files cell keeps nothing. A further repository with a file that
     differs from its HEAD, or that git does not track and does not ignore, also under
     `.qory`, makes `clean` of the record of `run locked` false, and stops the second run
     in the same way: "Commit or
     remove the changes in example-org/web, then run locked --second-run again.", with
     "example-org/web has 1 file that differs from its HEAD or that git does not track,
     so no check ran a second time.". When `git status` fails in a further repository for
     another reason than a folder with no repository, such as an index that git cannot
     read, the call exits 3 with "Run run locked --second-run again: git status failed in
     example-org/web.", and `run locked` with "Run run locked again: ...".
     A file of a further repository counts by its path from the working folder, such as
     `.qory/repositories/example-org/web/src/login`.
  3. Without step results and with nothing to put back, no command runs, and the last line
     is "Ran no locked check again on <commit>: no file beside the checks differs from
     <base>."
  4. Else, without step results, it makes the copy in a new folder `qory-second-run-*` of
     the system's temporary folder: a `git clone --shared --no-checkout` of each
     repository at its HEAD, and a copy of each untracked entry outside the check folders,
     such as installed dependencies, with each link kept as a link. No `.git`, no Result
     file of targeted and no part of `.qory` except the further repositories is copied. An
     untracked file of a check folder is never copied, so a file planted there runs in the
     first run only. In the copy, the harness removes each added file to put back and checks
     out each other one from its base. git reads no attributes file outside the repository
     for the copy, such as `$XDG_CONFIG_HOME/git/attributes` or the system one, and no
     global excludes file. It then runs every locked check, as `run locked` runs it, and
     hashes the locked files of the copy before each check and after the last. It removes
     the copy at the end of the call, also when the call fails or a check left a read-only
     folder in it. A copy that stays prints one line to stderr, such as "Remove
     /tmp/qory-second-run-x1 by hand: the second run left its copy there (EACCES).". A copy
     that cannot be made exits 3, such as "Make the untracked files of the checkout
     readable, then run locked --second-run again.".
  5. A check whose result, green or red, differs from the first run gets "Put back
     checks/runner-settings: it changes the result of locked check ac-1.", or with more
     files "Put back checks/a and 2 more files: they change the result of locked check
     ac-1.". The files are in this order: each committed or uncommitted change, then each
     untracked file, such as a cache of the runner, and in each group the files beside
     that check first. A binary file in a check folder of a check, the folder of its file
     or of a support file, gets "Remove checks/cache.bin: the review cannot read a binary
     file beside locked check ac-1.". A file that git reads from the working tree and that
     changes how git writes the files of the copy, a `.gitattributes` of a check folder or
     a folder above and `.gitmodules` of the top folder, with the name in any case, such as
     `.GitAttributes`, is a finding of each check at or below its folder when the change
     adds, changes or deletes it, or when it is untracked
     in a folder above, also when git ignores it: "Remove .gitattributes: it changes how
     git writes the files beside locked check ac-1.", and for a deleted one "Restore
     .gitattributes: it changes how git writes the files beside locked check ac-1.". Such
     a file has `tree_config: true` in `.reports/check-folders.json`, and the record lists
     it in `tree_config` of each check, and a deleted one also in `tree_config_deleted`.
     A file that the review copy lacks, in a check folder or directly in a folder above,
     gets "Remove vendor: the second run cannot copy it for the review of locked check
     ac-1.", for each check at or below its folder, and the record lists it in `unread`
     of each check. A binary file of a check folder gets only its binary line.
     A path in a line has each control character
     escaped, as `\n`, so a newline in a file name does not split the line. A check that
     timed out or did not run in the copy, or that has no second result in the step
     results, has no result. In Verify, a result can differ with no file put back, and the
     finding is then "Put back the files beside locked check ac-1: they change its
     result.". The last line is "Ran 2 locked
     checks again on 4e1c9b0a21ff with 1 file put back: 1 same, 1 different.", with ", 1
     with no result" when one has none. Each finding or check with no result makes the
     call red, exit 1.

  The record has `second_run: true` and `first`, the id of the record that it compares, so
  `matrix` never reads it as a first run and never compares it with another first run. Each
  record of the second run written after `.reports/check-folders.json`, a stop included,
  also has `bases`, `[{"folder", "commit"}]` with the base of each repository, null for
  none. Its costs:
  - In Verify, `put_back.steps` lists every step, so every locked check runs twice in
    every Verify. In Build, the locked checks run twice when a file beside them differs
    from its base, and a runner that writes a cache beside its tests starts a full second
    run, because the cache is an untracked file of a check folder.
  - A flaky check, or a check whose result depends on its absolute path, can give a false
    finding: the copy is in another folder, and a check gets no rerun.
  - A planted file that a Files cell names, or one directly in the top folder or another
    folder above, is caught only by the review, which reads the folders above in every
    repository.
  - A Build that changes a code file beside the checks that the plan does not name gets a
    false finding. A file beside the checks that a Files cell of a plan pushed after the
    lock names is put back too, and gives a finding when it changes a result. A lock that
    records no `build_plan` fails `lock --verify` with "Lock the checks again: the lock
    records no build plan."
  - Without step results, a cache that the first run writes outside the check folders
    reaches the copy, a dependency that has the absolute path of the checkout reads the
    checkout, a call that a signal stops leaves its temporary folder, and a filter driver
    of the config of the checkout does not run in the clone.
- `scope <step> | --plan [--base <commit>] [--inputs <path>] [--artifacts <folder>]`: each
  changed path, untracked files, both paths of a rename and, with a base, the paths of the
  commits since then, against the Files of the step's deliverable, or of every deliverable
  for `fix:f<N>`, `fix:p<N>` and `--plan`. For `checks`, the step of
  `write-acceptance-checks`, they count against the check scope of each deliverable whose
  Check is a check path: that path,
  and each folder of its Files that is the first folder of the Check path or lies below it
  (`src/` and `src/test/resources/` for `src/test/java/x/FooTest.java`), unless the folder
  contains a Files entry of any row that is a file and no Check path, such as `src/` with
  `src/a.ts`; a Check path with no folder adds none. A code folder that contains its check,
  such as `src/export/` for `src/export/export.test.ts`, is in scope, and `check-reviewer`
  reports a write there to code under test. A Check cell such as `n/a`, `none` or a scenario
  id is no check path. Exactly one of `<step>` and `--plan` is given. No file has a separate
  rule: `qory.yaml`, a hook program and a module count as any path. A path under `.qory`
  counts as none, as qory leaves `.qory` out of every commit, and so does an untracked
  result file. A path that the index marks skip-worktree or assume-unchanged counts when its
  file differs. A path under `.qory` in a commit since `--base` is outside the scope, as
  qory pushes the commit as it is. With the base from `--inputs`, a `deliverable:d-<N>` step
  judges a path of a commit since the base against the Files of that deliverable and of each
  deliverable before it in the order of the build plan, such as "the files of d-1 and d-2",
  and an uncommitted path, or a path that is also changed now, against the Files of the
  step. Without `--inputs`, the step judges every changed path, committed or not, against
  the Files of the step. A committed path outside its scope gets the line "Take "<path>" out
  of the commits since the base: it is outside the files of d-1 and d-2."; an uncommitted
  one gets "Undo the change to "<path>"". With a committed path outside, the last finding on
  a committed path has, indented after it, "For example: git reset --soft <c>, git restore
  -s <c> -SW -- <path>, commit (<c>: before the path).", where `git restore` brings the path
  back as it was at `<c>`, or removes it when it was not there, and "If the path is in a
  frozen or pushed commit, report to a member.", as a reset drops the commit that the build
  ledger records and a push that qory made cannot be redone. The lines of the scope of the
  commits come after them, also indented. The last finding on an uncommitted path has the
  lines of the scope of the step, indented. A passing `scope` prints one line, such as
  "Passed: 2 changed paths in the files of d-2, 1 commit with no key." No line of `scope`
  has more than 100 characters: a long name is cut, a long list of Files goes on a second
  line, and the scan result is the line before "Checked ...". git runs with full stat
  checks, no untracked cache, no global excludes file, no attributes file outside the
  repository, such as `$XDG_CONFIG_HOME/git/attributes` or the system one, no global or
  system git config (git 2.32 or later), `diff.ignoreSubmodules=none` and `LC_ALL=C`, and a
  pattern in
  `.git/info/exclude` is red, other than the line `/.qory`, which qory writes there, a
  line that starts with `/.qory/`, and, outside a run, a line equal to one in `exclude_lines`
  of `.qory/harness-report.json` at the top of the checkout: the list of lines that qory
  writes to `.git/info/exclude`, such as `/.claude/agents` for a link. A call is in a run
  when the harness home has `inputs.json`, or when the checks start in no harness home. In a
  run, an agent can write the report, so the report counts for nothing there. A walled run
  and a run from a run code write no link line. A person's unwalled `qory run` in a linked
  checkout writes link lines, so the verbs stop on them there. A report with no
  `exclude_lines`, or one that cannot be read or whose `exclude_lines` is no list of texts,
  counts as no report. A line that is empty, has only spaces or starts with `#` is no
  pattern, and no white space is trimmed. The finding is "Remove this line from
  .git/info/exclude, then run the verb again.", with the first such pattern in quotes on the
  next line. `git status` runs with `--ignore-submodules=none`, so a changed submodule
  counts whatever its `ignore` setting. An ignored path is no change, but an untracked
  `.gitignore` file is one, also when it ignores itself; one inside an ignored folder is
  none. git compares change times by the second, so a tracked file whose times or size
  differ from its index entry by a nanosecond or a byte is hashed, and counts when its
  content differs. Stat data that an agent writes into the index file is not checked. With a
  base, it also scans each commit since the base for keys, as `freeze` does.
- `freeze <step> | --plan [--base <commit>] [--inputs <path>] [--artifacts <folder>]`: runs
  `scope`, stages the change in a temporary index, checks every path of the tree to commit
  against the scope, scans the names and added lines of the change and of the commits that
  qory pushes, at most 500, and the message and headers of each such commit, for keys, and
  commits as
  `qory <qory@localhost>` with `git commit-tree` and `git update-ref`. Git runs with hooks,
  the file system monitor, external diff and text conversion off, so no program of the
  checkout changes the bytes after the scan. The scan looks for the key shapes, a PEM
  private key, and the value of each variable whose name contains TOKEN,
  SECRET, KEY, PASSWORD, PASSWD or CREDENTIAL, with at least 12 characters, or the values
  of the key file, at most 64 KiB, whose path such a variable is set to: the string values
  of a JSON file, or each line of another file, such as YAML or INI, and the part of the
  line after its first `=` or `:`, trimmed and unquoted. A value counts with at least 12
  characters, and not when it is a URL without `user:password@`, a lower-case word or a PEM
  boundary line. An untracked `.gitignore` file that git ignores is staged with `-f`. A file
  over 16 MiB and a repository inside the checkout, in the change or in such a commit, are
  findings, and so are a file name that is not UTF-8 and a commit message with a NUL byte
  or an `encoding` header other than UTF-8. The scan reads each file as the diff of its two
  blobs by their ids, not by its name, and a changed file with no lines in that diff is a
  finding. `--base` and `diff --from` take a full commit id of 40 or 64 lower-case hex
  digits, so that no ref named like a short id takes its place. The scan catches keys
  committed by accident, not keys hidden on purpose; qory's push needs a separate gate. A
  find leaves HEAD and the index as they were, and its line shows the file, the line and the
  kind of key, never the value: "a key of the shape <name>", such as "a key of the shape
  github-personal-access-token". When the line would have more than 100 characters, it has
  "a key", and the line after it is "The key has the shape <name>." A commit message with
  a key is the step id alone. After the
  commit, only the committed paths of the index take the new HEAD, so skip-worktree,
  assume-unchanged and intent-to-add marks stay. freeze requests no push: qory pushes after
  each session. The commits that qory pushes are, with a base, each commit since the base,
  and without one, each commit of HEAD that no remote branch has. On a checkout with no
  change, `freeze` with a base or `--plan` makes no commit, and exits by the scope and the
  scan of the commits; a step with no change and no base exits 1. `freeze --plan` commits
  nothing: a change in the checkout exits 1.

  The key shapes are the default list in `key-shapes.json` of
  `running-a-software-workflow`, a copy of Forager's `contracts/forager/v1/key-shapes.json`
  with its schema in `key-shapes.schema.json`, and the shapes that the deployment adds. qory
  is to write those in `key-shapes.json` of the harness home and set `qory.key_shapes` of
  the `inputs.json` of the home to the file name. The checks read the lists from the
  `inputs.json` of the harness home that the walk of `preflight` below finds from the
  plugin folder of the verb; `--inputs` still gives the start commits and the limits. qory
  also names that folder in `$QORY_HARNESS_HOME`, but the variable on an agent's
  command changes neither the module rows nor the lists. The harness uses its defaults, the
  default list, until qory writes these members. With the member, the scan uses both
  lists. A file is `{"shapes": [...]}` with at least 1 shape, and each shape has all of
  `name`, `prefix`, `any_case`, `blank`, `word_start`, `alphabet`, `min` and `max`:
  - the name, the id of the shape: 1 to 64 lower-case letters and digits in parts that
    single hyphens join, such as `github-personal-access-token`;
  - the prefix, 1 to 64 characters of printable ASCII without a space; `any_case` matches
    its ASCII letters in either case;
  - `blank` requires 1 to 16 spaces or tabs after the prefix;
  - `word_start`, when true, requires that the prefix starts the text, or comes right after
    a byte that is no ASCII letter, digit or `_`, or right after the end of an escape: `\`
    and a letter, `\` and 1 to 4 octal digits of any value, `\u` and 4 hex digits, `\x` and
    2 hex digits, or `%` and 2 hex digits, such as `\n`, `\42` or `%3D`; of the default
    shapes, only the generic `sk-` key has it;
  - the alphabet, the exact bytes of the token, of printable ASCII without a space: ranges
    such as `A-Z` and single characters, where a `-` is the end of a range or the last
    character, such as `A-Za-z0-9_-`;
  - `min`, the fewest characters of the token, 8 to 4096, and `max`, the most that a find
    covers, from `min` to 4096.

  The rules of Forager's `mask.Merge` that the schema does not state hold too: each name is
  used once and by no default shape; the default shapes and the file have at most 64 shapes
  together; and `max` is at most 256 unless `blank` is true or a byte of the prefix is
  outside the alphabet, since a prefix that can occur inside its token is slow to mask. When
  `qory.key_shapes` names a file that is missing, cannot be read or does not match those
  rules, `scope` and `freeze` exit 3 before the scan, and the end check of a session has a
  finding, both with the fix "Start the run again with qory, which writes key-shapes.json:
  the scan for keys cannot run." and the cause on the next line. The check of the text of a
  pull request has the same finding. When `inputs.json` is a link, has more than 16 MB, is
  no regular file, cannot be read, is no JSON or is not a JSON object, or its `qory` is no
  map, such as "qory in inputs.json is a list, not a map.", or `qory.key_shapes` is no file
  name, such as `../k.json`, the same verbs stop with the fix "Start the run again with
  qory, which writes inputs.json: the run's lists cannot be read." and a cause such as
  "$QORY_HARNESS_HOME/inputs.json is no JSON." or "qory.key_shapes in inputs.json is set to
  "../k.json", which is no file name."; so do `preflight`, `film` and `demo run`, which read
  `qory.credential_variables`. Every other verb that scans or shows a path with the key
  shapes, such as `diff`, `run` and `probe`, stops the same way. With no harness home, no
  `inputs.json` or no `qory.key_shapes`, the scan uses the default shapes and prints nothing
  more.
- `diff --from <commit>`: on a checkout with no change, writes the diff from the commit to
  HEAD, without `.qory`, to `.reports/diff/` of the artifact folder, through a folder of a
  random name. A session has no start commit to read, so `--from` is required.
- `probe <patch> targeted <path> [--inputs <path>] [--artifacts <folder>]`: writes HEAD's
  tree to a temporary folder by a temporary index, adds the files that the committed
  `.gitignore` files ignore, such as dependency folders, as the agent left them, without
  `.qory` and `.git` at any depth, runs the check with the command of the `targeted` row
  whose Test files match its path, filled as `run targeted` fills it, applies the patch, a
  file in the artifact folder that changes neither the check nor its result file, and runs
  it again; both runs share one time limit. Under `{folder}`, each run is the run of the
  check's whole folder, so each run is judged by the testcases of the check's file alone,
  by the `file` of each testcase in the result file, and its exit status counts for
  nothing: the check turns red only when a testcase of its file fails. A result file with
  a testcase that names no file ends 4 with "Make the test tool write the file of each test
  into the result file, then probe again.", and one with no testcase of the check's file
  ends 4 with "Make the run of the folder of <check> run its tests, then probe again.".
  Exit 0: the check turns red; 1: it stays green,
  the proof of a finding; 4: no proof, the check is red without the patch, the run with the
  patch ran past the limit, or HEAD, a ref or the index entries of the checkout, by `git
  ls-files -s -v`, changed during the runs. The `.gitignore` files of the checkout are
  those of HEAD, as an untracked one is a change. A link whose target is in the checkout
  or its git folders, by the device and inode of the target and of each folder above it,
  or that leads to no file, stops the probe; a link to a file outside the checkout, such
  as the system interpreter of a `.venv`, stays a link in the copy. A test still runs as
  the same user: full isolation needs another user or a mount namespace. In a review
  session, as `run targeted`, it exits 3 with "Run probe in Build: a review session runs no
  command from the checkout." and runs nothing.

- `prove --inputs <path> [--base <commit>] [--artifacts <folder>]`: proves the commits
  from
  the start commit to HEAD against the kind of the fast track (see [The proof of the fast
  track](#the-proof-of-the-fast-track)). It exits 0 for a proof that passes, and for a
  proposal on the standard track, 1 with one finding per fault, 2 for wrong arguments, and
  3 for a missing input, such as a pulled artifact folder with no proposal.
- `revert-attempt --base <commit> | --inputs <path> [--due]`: on a checkout with no change,
  makes one commit whose tree is the tree of the base, a full commit id, with HEAD as its
  parent, as `qory`, and moves HEAD, the index and the files to it, so that nothing is left
  uncommitted and a push needs no force. Each tracked file that the base lacks is removed, and
  an untracked ignored file that the base lacks stays. It exits 0 with the new commit on the
  last line, and 0 with the line "Nothing to revert" and no commit when HEAD has the tree of the
  base already, so a rerun after a crash goes on. It exits 2 for a `--base` that is no full
  commit id, and 3, with the fix first, when the checkout has a change that is not committed
  (also a change to any tracked file under `.qory`, which the other check runners leave out),
  has no commit, has a rebase in progress, or already has a path that the base adds: an
  untracked or ignored file, link or folder with such an entry, or a nested repository, found by
  the file system, whatever its case or normalisation rules; when a path that HEAD and the base
  have different is a submodule on either side, so a revert across a submodule stops; and when
  the base is no commit of the checkout. The check for changes comes before the check of the
  tree, so a change in the checkout never counts as a done revert. It checks no ancestry. A
  clean filter set in the repository can hide a change from the check for changes. With
  `--inputs` in place of `--base`, the form of a run, the base is the commit of
  `qory.branch_base` in that `inputs.json`, and the call reverts only when a revert is due: the
  member `track` is not the fast track, the build ledger of the artifact folder,
  `.reports/build-ledger.json`, has a step `small-change`, and no step `revert` after the newest
  one counts as done. A done `revert` counts unless it has a `commit` other than its `base` and
  HEAD is that `base`. Else it gets exit 0, no commit and a line that starts with "Nothing to
  revert:": "the run is on the Fast track.", "the build ledger has no step small-change." or
  "the step revert is done after the newest step small-change of the build ledger." A failed
  `revert` row, one that still runs and such a done one count for nothing. The call reads no
  history, so a checkout of depth 1 gets the same answer. With `--due` after the path, the call
  makes no commit in any case: it prints that line, or "Revert the attempt: the build ledger has
  a step small-change with no done step revert after it.", and exits 0. An `inputs.json` with no
  `qory.branch_base` gets exit 1, no commit, the finding "Report to a member: the run does not
  have the commit where the work branch was cut." and the last line "Reverted nothing." It exits
  3 when the ledger breaks its schema, when `qory.branch_base` has no full commit id and tree
  id, and when the checkout lacks that commit.
- `preflight [--inputs <path>] [--artifacts <folder>]`: before the first demo of the app,
  checks the parts of the dev container that a demo of the app needs, and for each missing
  part writes a point `run_again` with its `fix` to `points.json` of the artifact folder of
  the session. A Build session runs it right before a scenario script runs for the first
  time, and a Verify session first, before any film. The parts are a browser, the first
  that exists of `/usr/bin/chromium`, `chromium`, `chromium-browser`, `google-chrome` and
  `google-chrome-stable`, which starts within 15 seconds; the app, which the `serve` command
  of the build plan starts in the top folder of the checkout, and whose address, the line
  `App address: <url>` in `## Summary`, returns a status below 500 within 120 seconds; and
  the sign-in, the setup of each demo script that types a variable, which passes in the
  browser with the values of the variables in the environment. When another process
  already returns a response at the address, the app counts as not started and the command
  does not run; a command that starts the app in the background and exits 0 counts once the
  address responds. The command gets the environment of `preflight` without each variable
  of the credential list of the run, such as `QORY_RUN_KEY`, `ANTHROPIC_API_KEY` or
  `GITHUB_TOKEN`, and without each variable that a `type` action of a demo script types, in
  a setup or a step, such as `DEMO_PASSWORD`; of the names of qory, it gets only
  `QORY_CHECK_MARK`, the mark of the supervisor. Every other variable reaches the command,
  whatever its name, such as `AWS_SECRET_ACCESS_KEY` or `DATABASE_PASSWORD`. In the agent's
  container, the environment has the variables of the workspace whose names start with
  `AGENT_`, with the prefix removed, and each of them reaches the app except a name on the
  credential list: `AGENT_DATABASE_PASSWORD` of the workspace reaches the app as
  `DATABASE_PASSWORD`, and `AGENT_OPENAI_ORG` reaches the agent as `OPENAI_ORG` but not the
  app, since `OPENAI_*` is on the list; and a demo script that types `DEMO_PASSWORD` needs
  `AGENT_DEMO_PASSWORD` in the workspace. In a walled run, a
  secret of the run reaches `preflight` only as a placeholder of the gateway, so a
  variable that passes is a variable of the workspace or a placeholder. The list keeps its
  variables only from the environment of the command. The command can still read the
  environment of its parent process, the runner of the check, and of other processes of the
  same user, such as in `/proc/$PPID/environ` on Linux or with `ps eww` on macOS. In a
  walled run, those processes have only placeholders. In a run without a wall, they have the
  real values, so only the wall keeps a credential from the app. Only the `serve` command
  runs without the credential list: a test command of a check, such as one of `run` or
  `probe`, runs with the session's environment.
  A sign-in passes when each action passes and each field that a variable was typed into is
  gone within 10 seconds of the last action, or when its last action is a `wait` that
  passes. Each browser call has a time limit, and the browser
  dismisses each dialog of the app, such as an alert.

  The sign-in loads only pages of the origin of the app's address. The browser fails the
  load of each document of another origin, in the tab and in each frame, whether an `open`,
  a redirect, a link or a script starts it, and no later action of that setup runs; the
  point then has the text "The sign-in of the app at <App address> opens <origin>, and the
  run may open only the app's pages." The browser starts with `--proxy-server` set to
  `http://127.0.0.1:9`, a port where nothing listens, and with only the app's host and port
  in `--proxy-bypass-list`, after `<-loopback>`: every other request, such as a `fetch`, a
  beacon, an image, a WebSocket or a request of a service worker, fails. With
  `--webrtc-ip-handling-policy=disable_non_proxied_udp`, WebRTC sends only through the
  proxy, so in tests on Chrome 157 and Chromium 153 it sends no UDP packet. In tests on
  Chrome 157 and Chromium 153, a local TURN server over TCP and a local HTTP/3 server get
  no connection and no packet. The check of the build plan takes only an App address whose
  host has letters, digits, `.` and `-`, starts and ends with a letter or digit and has no
  `..`, or is an IPv6 address in brackets, so the host adds no other entry to the bypass
  list. `--host-resolver-rules` fails the lookup of each host name except 127.0.0.1 and
  the app's host. The browser pauses each new window of the page, such as one of
  `window.open` or of a form or link with `target="_blank"`, fails its first request and
  closes it; the point then has the origin of that request. For a window with no request,
  or with one to the app's origin, the point has the text "The app at <App address> opens
  a new window during sign-in, and the run closed it: a run uses one window." An origin
  that contains a typed value, in any case, is "another origin" in the point and the
  finding. A `type` and a `press` act only on a page of the app's origin whose focus is in
  no frame, and a `type` only when the focus is in the element of its target. The replay
  gets only the variables that its setup types, and a setup that types a variable of the
  credential list, such as `QORY_RUN_KEY`, `ANTHROPIC_API_KEY`, `GITLAB_TOKEN` or
  `BITBUCKET_TOKEN`, exits 3 before the app starts, with the line "A setup types <name>,
  which is a secret of this run." after the fix. `demo run`, `film` and `film pages` exit 3
  the same way, before the app starts, when a setup or a step of the script types such a
  variable; for a step, the line is "A demo script types <name>, which is a secret of this
  run." `film` and `film pages` stop so before they look for ffmpeg or a browser, so a key
  in a script stops on every machine. The fix of `film` is "Remove the key from the demo
  scripts, then run film <id> again.", that of `film pages` ends "then run film pages
  again.", and that of `demo run` is "Remove the key from .demo/<id>.actions.json, then run
  demo write <id>."

  The credential list is the union of three lists. The first is the floor, from
  `denied-variables.json` of `running-a-software-workflow`, a copy, byte for byte, of
  Forager's `contracts/forager/v1/denied-variables.json` at the Forager version that qory
  pins, which `scripts/denied-variables.test.js` compares: its `forge_tokens`, the seven
  tokens of code forges, its `model_keys`, such as `ANTHROPIC_API_KEY` and
  `CLAUDE_CODE_OAUTH_TOKEN`, and the entry `QORY_*` of its `patterns`. The floor takes no
  other entry of the file: `PATH`, `HOME`, `*_PROXY` and the other names reach the app. A
  copy with no `QORY_*` in its `patterns` stops the checks with an error that names the
  file. The second is `{"credential_variables": [...]}` in the file
  `credential-variables.json` in the folder of a module, where a module of a runtime or a
  vendor adds its names, such as `ANTHROPIC_*`, `CLAUDE_*`, `OPENAI_*`, `CODEX_*` and
  `GEMINI_*` in that of `software-factory`, which must be there: in the module of the skill
  when the skill is linked to it, or, when qory copies the skill into a harness home, in
  `<home>/modules/software-factory` of the harness home of the plugin folder of the copy.
  The harness home of a plugin folder is found by one walk up, with no second start. When
  the real path of `skills/running-a-workflow` in the plugin folder lies in another plugin
  folder than the real path of the plugin folder, the walk starts from that other plugin
  folder; else it starts from the plugin folder as it was started, such as
  `<home>/claude/plugin` or `<home>/modules/core`. The walk tries the start and up to 6
  folders above it. It skips a folder that is a link, such as a module that qory links to
  its source, and reads nothing in it; a real folder with a `.git` entry ends the walk. The
  first folder that holds `modules` as a folder, not a link, with
  `modules/core/qory-module.yaml` a regular file, and that has no `qory.yaml` and no
  `harness.yaml`, is the home; when the walk finds none, there is none. The walk reads no
  `QORY_HARNESS_HOME`. A copy with no harness home above it stops with "Run preflight in a
  session that qory launched: this checks.cjs is in no harness home." The others are read
  from the plugin folder and, when the plugin folder is a module of the harness home, from
  each module beside it, and in a composed run from each folder in `<home>/modules` of the
  harness home of the copy and of the plugin folder of the verb, where qory links or
  copies each module.
  The third is `qory.credential_variables` of the `inputs.json` of the harness home of the
  plugin folder of the verb, for the names of the runtime and those that the deployment
  adds. qory writes this member in every run, as `[]` when neither the runtime nor the
  deployment names a variable. With no harness home, no `inputs.json` or no such member, as
  in a session that qory did not start, the harness uses the first two lists alone. qory
  also names that home in `$QORY_HARNESS_HOME`, but the variable on an agent's command
  changes neither the module rows nor the lists. An entry is the exact name of a variable
  or a prefix that ends in `*`, as `^[A-Za-z_][A-Za-z0-9_]*\*?$` matches it, so a bare `*`
  is no entry. One matcher reads the three lists, and a name matches an entry in any case,
  as Forager matches it. A bad entry exits 3 with "Fix qory.credential_variables in
  inputs.json." and the line "<entry> is no variable name or prefix.", or, for the file of
  a module, with "Fix <module>/credential-variables.json." as the first line.

  With no `serve` command, `preflight` checks no app and no sign-in; with no browser or no
  app, it checks no sign-in. It reads the build plan from the folder of `--artifacts` or
  `qory.start_artifacts`, as `run` does, and the demo scripts from the artifact folder of
  the session, the store of the run, since the folder of the build plans holds only build
  plans: of each name that `index.json` lists, the newest version that it counts, so a
  version folder or a name that `index.json` does not list is not read. A draft
  `.demo/<scenario>.json` that `demo write` built replaces the pushed script of its
  scenario, so the session runs `preflight` before it pushes the first script. The output
  of the serve command goes to `.reports/preflight/serve.log`, a new file in place of
  whatever was at that path. After the check, also on a failure or a signal, the process
  group of the command stops, and on Linux each process with the mark of the supervisor of
  `run`. The runner of the check stops them too within 500 ms of the end of `preflight`, and
  a watcher in the group kills the process group of the browser and then the group when the
  runner ends, also on SIGKILL. The browser starts as the leader of a new process group, and
  each stop of the browser kills that group, so a child of the browser that stays in the
  group stops with it. A process that leaves the group by `setsid` and removes the mark from
  its environment keeps running, as `lib/supervise.cjs` states, and after a SIGKILL of the
  runner, so does every process that left the group. The sign-ins stop after at most 570
  seconds, and `preflight` ends within 585 seconds. It exits 0 when each part is there, 1 with the
  points, 2 for wrong arguments, and 3 for a missing input or a check that did not finish:
  no build plan, a `serve` command with no address of the app or one whose host breaks the
  host rule, no demo script, a demo script that cannot be read or breaks its format rules, a
  demo script that types a key of qory or of an agent, or a check of the app that fails or
  runs past its limit. With each of these exits 3, a line that starts with `Cause:` contains
  the cause for the line that ends the run, as `running-checks` lists it; after a check that
  did not finish, the session ends the run. The session then checks the points with `check
  points` and ends: the end check sends them with the verdict `escalate`.
- `report-build --inputs <path>`, `report-build --fast --inputs <path>`,
  `report-build --fast --escalate --inputs <path>` and
  `report-build --drop --inputs <path>`: the first writes
  `build-report.md` of the standard track to the artifact folder, with every table rendered
  from records, so no agent types a result, and writes the outbox file that qory's push
  reads. The second does the same for the fast track, as the next paragraph lists. The third
  removes the regular file
  `<outbox>/pull-request/pull-request.json` and nothing else, prints one line, and
  exits 0; it exits 3 with a fix line when the file cannot be removed, or when the outbox
  folder cannot be read from `--inputs`, as the first form lists. The sections come
  from these
  sources:
  - `## Summary`: the HEAD commit, the number of review rounds and "Ready for review.";
  - `## Steps`: one row for each row of `.reports/build-ledger.json`, in its order, with
    the columns Step, Pass, Kind, State, Commit, Role, Tier and Model. Role, Tier and
    Model have one value per agent start of the row, in the order of the starts, joined
    by `, `, or `none` for a row with no start. A model that fails the check of the
    report, such as a link that is not `https://`, is `unknown`;
  - `## Review rounds`: the open findings of every stage from `open-findings.json`, in the
    folder of the file of `--inputs`, as `### Round <N>`, with `<N>` its `round`, a line
    `Reviewers: <names>.` with the sources of the kind `reviewer`, when there is one, and
    the table Finding, Source, Blocking and Proof. Source is the source as `findings open`
    prints it. The earlier rounds are copied byte for byte from the newest version of
    `build-report` that the session pulled, and a round of that version with the number of
    the latest round or a higher one is dropped. With no round the section has `None.`.
    The section ends with the line "The result of the last round is in the review in Qory
    Apiary, not in this report.";
  - `## Replies`: one line `- <id>, <kind>: <reason>`, such as `- f3, fixed: <reason>`,
    for each `done` row `fix:f<n>` of the ledger with a `reply`, in the order of the
    ledger, then one line `- p<N>, "<words>", <word>: <text>` for each point of the newest
    `feedback`, in its order, such as `- p1, "Add a header row", fixed: <text>`. `<words>`
    are the words of the point's quote that the texts of a run quote. `<word>` is the end
    of the point: `fixed` for a `fix` whose row `fix:p<N>` of the highest pass is done with
    a reply, whose reason is `<text>`, else `not built`; `criterion changed` or `scenario changed` for a
    `criterion-change` that a version of its output ended, else `not changed`; `answered`
    for a `question` whose question in the newest `questions` is answered or decided, else
    `not answered`. `<text>` of each other line is the point's `reply`, else its `change`.
    Each text is in plain text and cut at 500 characters, or the section is `None.` with no
    line. A line that `check build-report` fails, such as one with a path of the machine,
    has `…` in place of the words of a point, because the words of a person can have a link or
    a path. When the line still fails, its text is `a reply that this report cannot show`;
  - `## Checks`: one row for each check of the newest acceptance lock, with its result,
    `green`, `red` or `unknown`: Start is `red`, because the lock records that the check
    failed on the start commit, or `unknown` for a check with `not_run`, and Head is the
    result in the newest record of `run locked` on HEAD with no uncommitted change, other
    than a record of `run locked --second-run`. The line `Full suite:` is `unknown`,
    because no verb records the full suite;
  - `## Counts`: the replays of the ledger rows, the review rounds, and the rounds with a
    blocking finding as the returns;
  - `## Not run`: each ledger row that is not `done`, with its state, or `None.`;
  - `## Left out`: each item of a list `Left out:` in the `report` of a ledger row, as
    `- <row id>: <item>: <risk>`, or `none`. The list is the lines `- <item>: <risk>` or
    `* <item>: <risk>` that start at the first column after the line `Left out:` or
    `**Left out:**` and the blank lines after it, up to the first line that is no such
    item. `Left out: none` is an empty list, and a row whose report has no such line has
    no item. A list that the verb cannot read adds the item `- <row id>: a list Left out:
    that the report cannot read; see the row's report in the ledger` after the items of
    that row that it can read, and stops nothing. Unreadable are an indented bullet, an
    item that continues on an indented line, items after `Left out: none`, text after
    `Left out:` that is not `none`, and a line `Left out:` with no item. Each item loses
    its control, refused and hidden characters and is cut to 500 characters, the length of
    a point of `open-findings.json`. An item that `check build-report` refuses, such as a
    path of the machine or a link that is not `https://`, becomes `an item that the report
    cannot contain; see the row's report in the ledger`.

  A `|` in a cell is written `\|`, with each backslash before it doubled. A proof of a
  finding is cut to 500 characters, and a proof that is empty or only spaces is `none`.
  The same records give the same bytes, and the file ends with one newline. Without a
  ledger, the verb exits 3.

  `report-build --fast` takes the kind from `## Track` of the approved proposal in the folder
  of `qory.start_artifacts` of the `inputs.json`, never from the artifact folder of the
  session, and proves the commits since the start commit against that kind, as `prove` does.
  It writes no file, removes an earlier outbox file and exits 1 with the findings of the
  proof. It exits 3 with "Run report-build without --fast." for a run on the standard track:
  `track` of the `inputs.json` is not `fast-track`, or `## Track` has no kind. It exits 3
  with "Pull the proposal, then run report-build --fast again." when the folder has no
  approved proposal, and with "Run report-build --fast in a run that pulled its artifacts."
  when `qory.start_artifacts` is empty. With a proof that passes, it
  writes `build-report.md` with these parts, where `<kind>` is the kind words of `## Track`,
  such as `a document`:
  - the line `# Build report: Fast track`, and the line "The change is <kind>, made on commit
    <id>.", where `<id>` is the first 12 characters of HEAD. The report has no line with the
    link to the draft, because qory sends the draft after the gate, and no sentence on the
    review;
  - `## Checks that the change is <kind>`: the table Check and Result, with the rows "The
    change is <kind>" and "No changed file is in a sensitive area", each `passed`. After
    the table, one line for each page of `.film/pages/pages.json` of the artifact folder
    whose pictures exist at each width, such as "Check the pictures of the changed page
    /orders at 360, 768 and 1280 pixels wide, in screenshot pages under Outputs of Build.",
    where the stage tab of Build lists the version, as "screenshot pages v<N>". With no such
    file, or a page with a picture missing, there is no line for it, and neither is there
    for a path of more than 201 characters or with a space or another character that a
    URL path does not have, nor for a line that the check of the report does not pass,
    such as one with a path of the machine or a link. The lines show the pictures of this
    session, and no step withdraws `screenshot pages` of an earlier round. The report of
    `--escalate` has the same lines;
  - `## Not run`: the three fixed lines "Shape: a member picked the Fast track in Explore,
    for a change that is <kind>.", "The build plan and the acceptance checks: the checks of
    the kind replace them." and "Verify's run: a member approves the change from the draft.";
  - `## Left out`: the items of the ledger rows, as the standard track writes them, or
    `none`.

  `report-build --fast --escalate` writes the report of a session that goes to a member,
  and `points.json` with the one point, both in the artifact folder. It reads no
  `submission.md`, writes no outbox file and removes an earlier one, so qory sends no
  draft. It finds the first of three cases: an open finding of `open-findings.json` whose
  `point` starts with "Not a <track> change:", where `<track>` is `track` of
  `short-path.json`; a changed file in a sensitive area; a proof that could not finish;
  any other finding of the proof, but not commits that change no file. With none, it writes no file and exits 1 with
  "Wrote no file: the run has no cause for an escalation." While the newest row of the
  ledger is `running`, the agent of the pass has not run, and only a finding is a case.
  A finding is no case when a member asked for another try. The verb reads that from the
  rows of the step in the build ledger, and both must hold: the newest pass has the id of
  a note in `notes` that the newest pass with `escalated` does not have, and no pass
  ended `done` since that pass. `step begin --notes` writes `notes`, and `step end
  --escalated finding` writes `escalated`. So another round with no new note goes to the
  member again, and so does a finding that the review writes again after a change that
  is done. Its last line is "Wrote
  build-report.md and points.json for the case <case>.", where the case is `review`,
  `area`, `check` or `kind`. The report has these parts:
  - the line `# Build report: not a Fast track change`, and no opening;
  - `## Checks that the change is <kind>`, with `failed` in the row of the check that
    failed, then `## Not run` and `## Left out` as above;
  - `## Escalation`: the line "Choose one: **Switch to Standard** to start Shape or
    **Close** to end the work item, under Build; or **Run another round**, under the
    note, to make the change on the Fast track again.", the text of the point, and "The run
    sent no draft to the destination." For a finding of the review, that line goes on with
    "Its commits are on the work item's branch; the last one is <id>.", where `<id>` is the
    first 12 characters of HEAD. In the two other cases qory pushed no commit of the
    session, and the line ends after its first sentence. Then `### Why the change is not
    for the Fast track`, with the finding and its evidence, or one line for each finding of
    the proof, at most 20.

  The first line of `## Escalation` has one "**Switch to <name>**" for each other track in
  `tracks` of `process.yaml`, with the first stage after the gate that the track runs, and
  names the stage whose sequence has the condition of the fast track. The name of a track
  is its id as `trackName` writes it. The point has the texts that "Fast track" lists for
  `workflow-make-a-small-change`, and a `fix` that names the first other track.

  Without `--escalate`, the verb always writes the outbox file
  `<outbox>/pull-request/pull-request.json`, as
  JSON `{"title", "text", "steps", "draft"}`. `<outbox>` is `qory.outbox` of the
  `inputs.json` that `--inputs` takes, the absolute path of the outbox folder. The verb
  writes no file and exits 3 with the fix on the first line in each of these cases: no
  `--inputs`, an `inputs.json` that does not exist or is no JSON object ("Give --inputs the
  inputs.json that qory wrote for the run."), and a `qory.outbox` that is missing or is no
  absolute path ("Set qory.outbox in the inputs file to the absolute path of the outbox
  folder."). It creates the outbox folder and the folder of the type first. When the outbox
  folder, the folder above it, or the folder of the type is a link, as core's end check
  reads it, the verb exits 3 with the fix "Remove the link in the path of the outbox." and
  writes no file. A file that would have more than 786432 bytes, the `size_limit` of the
  type `pull-request`, exits 3 with the fix "Build the change in fewer commits", because
  only the list of `steps` can make it that large (the text has at most 20,000 characters),
  and the verb writes no file. The links that the rule reads are those of the outbox folder,
  its parent and the folder of the type; a link above them is followed.
  The session writes no `target` and no member that qory fills (`commits`, `head`,
  `base`, `branch`, `base_branch`, `earlier_commits`): qory sets and fills them after the
  push, and the end check refuses a file that has one. `title` and `text` come from
  `.reports/submission.md` of the artifact folder, which `submission-writer` writes: the
  first line is `# <title>`, and the rest is the text with `## Problem`, `## Change`,
  `## Tests` and `## Disclosed`. The title and the text pass the rules of `title` and `text`
  in `pull-request.schema.json`, which refers to them by the `$id` of
  `primitives.schema.json` (qory's file, beside it in `schemas/`, read with no network). The
  title is 1 to 256 characters, with no control or invisible character, and is not only
  spaces and joiners; the text has at most 20,000 characters, no marker line, and no
  control character but tab, line feed and carriage return. The text has the four parts of
  the type `pull-request` and no text before the first part, and neither has the form of a
  secret. Both follow the rule of the characters
  of a string in the schemas of `software-factory`: no Cc character, no U+2028 or U+2029,
  and no Cf character but U+200C and U+200D (the joiners of emoji), such as U+0600 or
  U+E0041. The fix for a title with such a character has its code point, because qory does
  not accept such a title and drops the whole text. The verb removes spaces before and
  after the title. `steps` is a list of
  `{"commit", "step"}`, oldest first: it has each commit of `git rev-list <base>..<commit>`
  of each `done` row, with the id of the row as `step`, for the commits of `git rev-list
  <base of the first row>..HEAD`, and a commit in two rows goes to the later row. `draft`
  is always `true`: qory sends the pull request after the gate of the stage passes
  (`deliver: {send: after_gate}` in `process.yaml`), so the draft opens after the review
  passes, and the schema refuses a `draft` of `false`. A text that is missing or breaks a
  rule, or a `submission.md` that is no regular file or has more than 262,144 bytes (the
  limit of the text file `.reports/submission.md`, not of the output), exits 1 with the
  fix, and the verb writes no file. A `step` is the id of a ledger row, which the ledger
  schema limits to 64 characters, so no step is too long. A commit
  that git does not have is a lost row of a cancelled run and has no entry in `steps`; any
  other failure of git exits 3 with a fix line. On each non-zero exit, and for `--drop`,
  the verb removes a regular file at the path of the outbox file, so that qory never reads
  the text of an earlier run. It removes nothing when the `inputs.json` has no
  `qory.outbox`, and `--drop` then exits 0. With the other faults of `--inputs`, it removes
  nothing, and `--drop` exits 3 with the fix.
  When a link is in the path of the outbox, it removes nothing and prints a fix line, and
  `--drop` exits 3. It writes the outbox file first and `build-report.md`
  second, each through a temporary file in its folder that it renames into place. When a
  write fails, it removes the temporary files, leaves neither file and exits 3 with a fix
  line. `check build-report`, in a session with the ledger in the
  artifact folder, renders the sections again from the same records and exits 1 for each
  section whose text differs from the file byte for byte, line breaks, trailing spaces,
  blank lines and heading spacing included, with the fix "Run report-build to write ##
  <section> of build-report.md again." Without `--inputs`, it leaves out `## Summary`,
  `## Review rounds` and `## Counts`, which need the rounds, and prints a line that says
  so. With no ledger, it prints a line that the tables were not checked. `push` and
  `end --offline` check the order of the sections alone.
- `files`: writes `.reports/changed-files.json` to the artifact folder, the list of the files
  that the change of the newest `pull-request` version changed, from its `base` to its
  `head`, which the check of the type `walkthrough` reads. It takes no argument. It pulls the
  `pull-request` type with `lockReader.pull`, and reads `git diff --name-status` and
  `--numstat` between the two commits, with renames found (`-M`) and `.qory` left out. Each
  file has its `path`, its `status` (`A`, `M`, `D` or `R`; a change of type counts as `M`),
  `old_path` and `similarity` of a rename, `generated` (the `.gitattributes` of `head` marks
  it `linguist-generated`, read from the commit, which needs git 2.40), `binary`, and its
  `added` and `deleted` lines, which are 0 for a binary file. The record has `base`, `head`
  and `changed_lines`, the sum of added and deleted lines. It exits 3 with a fix when the run
  has no `pull-request` version or no full `base` or `head`, when the checkout has no such
  commit, when a path is no UTF-8 text, when git is older than 2.40 ("Install git 2.40 or
  later, then run files again."), and when another git call fails ("Run files again."). The
  last line is "Wrote .reports/changed-files.json for <head, 12 digits>: <n> files, <n>
  changed lines."
  `shortcut:` after more than one Build run, `pull-request.base` is the start of the last
  run, so the list covers the last run only; replace it when the ledger base reaches Verify.
- `feedback open`: prints each open note of `qory work-item show` that no version of `feedback`
  lists, as its source in JSON, and "Words of <id>: <words>" after it, then one line "Not asked:
  <point>, <question>" per question that the newest questions lack, and one line "Waiting for an
  answer: <point>, <question>" per open one. It also prints that line for each open question
  that a group of `feedback points` waits for and no `question` point has, such as one that a
  writer raised, with the point of the group that the question is about, a ripple point's
  included, and "Words of <point>: <words>" after it. For a ripple point, the words are those of
  the criterion change of the source on that criterion; with no such change, as for an added
  criterion, those of the first criterion change of the source with no item; else the text of
  the source. A question with no item in its `about`, asked at or after the time of the source
  (`asked.at`), is about the first point of a group of that output, and a question about a
  criterion is also about a ripple point of that criterion. A question has no member for the
  agent that asked it. The session then ends with an `answer` point on it, not with `passed`.
  The notes are those of the kinds `request_changes`, `move`, `escalation` and `answer` with a
  text. The comment that a member gives with **Run another round** has the id `rc_` of its
  note, and is a note of free text, as the note of a gate is. A note with no id, or with an id
  of another form, has the key of its time and text. An answer to a question has the id
  `an_` of its note, and after its words comes the line "Question of <id>: <question>", with the
  question in the newest questions whose answer, or an earlier answer in its history, has the
  text of the note and its time to the second; each answer pairs with one note, the sources of
  the newest `feedback` first, then the open notes in their order, as the check of `feedback`
  pairs them. When that answer has an option and a note that is not blank, "Note of <id>:
  <note>" follows, with the note as a JSON string on one line. It exits with 1 for a source or a
  question not asked, with 0 for neither, and with 3 when the notes cannot be read. A line of a
  source is not cut.
- `feedback points`: prints "Fix first: <id>: <change>" per `fix` with no done row `fix:<id>`
  in the newest `build-ledger`, each followed by "Words of <id>: <words>", the words of the
  point's quote that the texts of a run quote, then one JSON line per source and output with criterion
  changes that have not ended: the groups of `acceptance-criteria` first, then those of
  `demo-scenarios`, each oldest source first. A group has `decision`, `at`, `output` and
  `points`, each with `id`, `quote`, `item` and `change`, then `wording`, and `waiting`, the
  ids of the questions with no answer of the source about the output, and of the open
  questions about a point of the group, such as one that a writer raised. `wording` is only in
  a group of `acceptance-criteria` whose source is an answer in which the member picked the
  option to change the criterion of the question, the first option with a `proposal`: the
  text after "Change AC-4: ", with the item of the question's `about` in upper case, in the
  note beside the option, up to a blank line, else the `proposal`. For a question about an
  output with no item, such as the question about a screen change, the label is "Add: ",
  as Qory Apiary writes it, or the id of the title of the picked option, as "Add AC-5: ",
  and the `proposal` is read up to its first blank line; such a group also has `adds`, that
  id in lower case, such as `ac-5`. While a source has a group of `acceptance-criteria` with
  no `waiting`, its group of `demo-scenarios` is left out, so
  that the group after the criteria version has both kinds of points. A criterion change has
  ended when a version of its output that counts, from a run, has the id of its source as
  `decision`. A criteria version from a run, linked to a source, that adds, changes or
  removes a criterion checked by `Demo` also adds a ripple point to the group of
  `demo-scenarios` of that source: `id` is the criterion id, `quote` has its row `before` and
  `after` (`text` and `check`, or `null`), and `item` is each scenario that shows the
  criterion or has the title of its new check, or there is no `item` when a new scenario must
  show it. The ripple ends with a version of `demo-scenarios` linked to that source whose `at`
  is later than that of the newest such criteria version, so a scenario version that a
  person's note linked before the criteria changed ends nothing. It exits with 1 when it
  prints one. It runs no git command and needs no network.
- `feedback amended <output> --decision <id> [--same <point>]...`: checks the draft of
  `<output>`, `acceptance-criteria.json` or `demo-scenarios.md` at the top of the artifact
  folder, against the newest version that counts, as stored with its line ends, for the group
  of `<id>` that `feedback points` prints. The items are the entries of `criteria` and the
  `###` sections of the scenarios. The draft changes the item of each point that `--same`
  does not name, and adds one item at the end for each such point with no item. Every other
  byte stays: each other item and its place, and the text outside the items, the summary and
  the key order included. A removed criterion keeps each member and adds only `removed`, and
  a removed scenario keeps its heading. An item that `--same` names keeps every byte. The
  group of an answer changes only the criterion that its question's `about` has as `item`: a
  point of it on another criterion keeps that criterion as it is, with the finding "Remove
  the change of ac-4." for a change. With an `about` that has no item, the group changes no
  criterion, as the check of `feedback` requires. A group with `adds` needs that id free in
  the newest version: else it exits with 1 and "Push version <N> again with --decision
  <id>: it has ac-5." with the line "The new
  criterion that the answer adds has an id that the acceptance criteria already use, so the
  run added no criterion.", which the session of `triage-review` writes as a `run_again`
  point; and the first criterion that the draft adds has that id, else the finding is
  "Give the new criterion the id ac-5 in acceptance-criteria.json." An answer that pairs
  with no question is not compared. It exits with 1 for each finding, as "Restore ac-3 in
  acceptance-criteria.json." or "Change ac-2 in acceptance-criteria.json, or add --same
  p2.", and with 0 and the line "Checked nothing" when the output has no version. For
  a draft over 256 KB, it exits with 1 and the finding "Cut acceptance-criteria.json to at
  most 256 KB." before it reads the draft, with the last line "No part of
  acceptance-criteria.json was checked."
- `screens [<step>] --inputs <path> --files <file> | --inputs <path> --plan`: lists the
  screen files that no demo criterion covers. A screen file is a path that the surface rules
  map to a surface that a module lists under `screens`, as "Surface rules" lists. `--inputs`
  is the run's `inputs.json`, read as for `scope`.
  - With `--files`, the paths are those of the file, read as for `panel`. The build plan is
    the newest pulled version, read as for `scope`: in a run, a file of `--inputs` with no
    start artifacts, when the run started with a build plan, exits 3 with "Give --inputs
    $QORY_HARNESS_HOME/inputs.json to read the build plan the run started with.". The rule
    of the start artifacts applies only in a run. `<step>` is a step id, as for `scope`,
    such as `deliverable:d-2`. The Files are those by which `scope <step>` judges the step,
    read by the same code: the Files of the step's deliverable, or of every deliverable for
    a fix. With no step, as in a review, they are the Files of every deliverable. A step
    whose deliverable the build plan lacks exits 3 with "Give screens a deliverable of the
    build plan: version 2 has no d-9.". A screen file is covered when a file cell of those
    Files is its path, with or without a `Demo:` criterion, or when a folder cell of them,
    which ends in `/`, contains it and a live criterion checked by `Demo: <title>` exists. A
    file cell covers no file beside it: with `app/a/page.tsx` in the Files, a changed
    `app/a/new.tsx` is not covered. The lines list first the paths that no folder cell of
    those Files contains. When the start artifacts list
    no build plan, no screen file is covered, and the last line has "against no build
    plan"; on the fast track it has "against the fast track, which has no build plan".
  - A screen file that the change leaves as it is at `qory.branch_base.commit` of
    `inputs.json`, the commit where the work branch was cut, counts as none: a regular file
    with the bytes and the executable bit that it has there, or a deleted path that the
    commit does not have. So the step that undoes a screen change after a member picked
    `Undo the screen change` passes, and the round ends. qory reviews the change from the
    base that Qory Apiary stores for the target, the start of the first run that pushed the
    branch, which is that commit when no run pushed before the branch was cut. Every
    screen file counts with no `branch_base`, with a `commit` that is no full commit id,
    with a base that the checkout lacks, outside a git checkout, or when a git call fails.
  - With `--plan`, for plan-the-build, the paths are the file cells of the Files of the
    draft `build-plan.md` at the top of the artifact folder, never of a pulled version, each
    once. Folder cells are left out, so the check of a step covers the files below them.
    Each screen file needs a live `Demo:` criterion, and the check of the base does not
    apply. With no draft, it exits 3 with "Write build-plan.md at the top of the artifact
    folder, then run screens --plan again.". `--plan` takes no `--files`.

  The criteria are the version that the check of `build-plan` reads, in the artifact folder
  of the session, and a finding on them has the words of that check. The verb reads them
  only when it needs them: with `--plan` when there is a screen file, and for a step when a
  screen file lies below a folder cell. When every screen file is covered, it exits 0 with
  "Passed: 1 screen file of 3 changed files, each covered by build plan version 2." for a
  step, or "Passed: 1 screen file of 3 changed files, with a demo criterion." with
  `--plan`. With no screen file, it exits 0 with "Passed: no screen file among 3 changed
  files.", also for an empty list of paths. Else it exits 1 and prints "needs a demo
  criterion for a screen change: <path>" for each screen file that is not covered, with the
  whole path less any control, refused or hidden character, at most 20 such lines, then
  "<n> more screen files with no demo criterion." for the rest, then "Checked <n> screen
  files against build plan version 2: <n> with no demo criterion.", or "against the Files
  of build-plan.md" with `--plan`. With no file of surface rules, or no module that lists
  `screens`, it exits 0 with "Check the review for screen changes: no module has rules that
  find screens." When at least one path is given and no rule matches any of them, it exits 0
  with "Check the review for screen changes: no screen rule matches 4 changed files." When
  a rule matches some paths and no rule matches others, at exit 0 or 1, the line before the
  last line is "Check the review for screen changes: no screen rule matches 2 of 5 changed
  files: <path>, <path>.", which lists at most 20 of those paths, each as the lines of
  screen files show it, and ends with ", and <n> more." past 20. A path that no rule
  matches never makes it exit 1. It exits 3 when `--inputs`, `--files`,
  the draft, the build plan or the criteria that it needs cannot be read, when a file of
  surface rules breaks its form, when a Files cell is not a list of paths, when the table
  of `## Deliverables` of the draft has no row, and when the session has no harness home.
  With no harness home, it prints the line of `surfaces`, "Run surfaces in a session that
  qory launched: this checks.cjs is in no harness home.", because both verbs read the
  surface rules with the same code. It exits 2 on wrong arguments. It writes no file.
  `review-changes`, `implement-changes`, `plan-the-build` and `make-a-small-change` run it,
  as their workflows list.
- `matrix --version <N>`: writes the draft `verification.json` of Verify, and
  `.reports/matrix-record.json`, to the artifact folder, so that no agent types a state. It
  exits 3 with no `qory.run_id` in `inputs.json` of the harness home, because nothing can be
  pulled, when the criteria cannot be pulled or have no approved version, and when the
  `demo-evidence` cannot be pulled. The criteria, the `demo-evidence` and the `build-ledger`
  come from `qory artifact pull <type>`, with `lockReader.pull` of core, because an agent
  can change the local store; the records of `run locked` come from `.reports/runs/`, where
  the guard denies an agent's write. A ledger that cannot be pulled adds the family
  `unknown`. `failed_scenarios` of the file has each scenario whose newest `demo-evidence`
  on the commit has a `verdict` other than `passed`, as `{scenario, cause}`, also one that
  no criterion rests on. The list is empty only when the pull succeeded and gave the type no
  folder, as for a work item with no demo. A pull of `demo-evidence` that exits with another
  status than 0, does not finish in time, cannot start or prints no folder exits 3 and
  writes no file, with "Run `qory artifact pull demo-evidence`, then matrix again." and the
  cause, such as "The pull exited with 1."; so does a pulled folder `demo-evidence` that
  cannot be read. `<N>` is the acceptance-lock version that Build's approval lists, the one
  that `lock --verify --version <N>` verified. A `--version` that is not the version that
  `approved_version` of the lock is set to exits 3 with the same first line, and the matrix
  writes no file. The matrix has one row for each live criterion, in the order of the
  criteria, from these sources:
  - a criterion whose check does not start with `Demo: `: the newest record of `run locked`
    in `.reports/runs/` for lock version `<N>` on the commit of HEAD, whatever its criteria,
    with a `run_id` that is the `qory.run_id` in `inputs.json` of the harness home: a record
    of another run, or with no `run_id`, is left out, and the file name is not read. An
    older record never stands in for a newer one. The record counts only when it is a full
    run (no criterion given), with no uncommitted change, with the results of its checks, no
    `changed` list, and not red with every check green, which is how a call ends when a
    locked file changed. The criterion is `met` when each of its checks is green, with the
    evidence "Locked check `<path>` passed: exit 0, <n> tests.", and `not_met` when one is
    red, with the exit status and the counts. It is not verified when the newest record does
    not count, when the record has no check of it, and when its check did not run because
    the call ran out of time or has no result in the step results (`no_result`), with "The
    locked check `<path>` did not run, so it shows nothing.", and "The dependencies did not
    install, so the check of ac-4 did not run: read its install log." for a check whose
    install failed (`install_failed`); the second run gives "The dependencies did not
    install, so the second run of ac-4 did not run: read its install log.". In a run with
    step results, a
    record counts only when the `result.json` of each of its checks in `qory.step_results`
    has the SHA-256 `result_sha256` of the check, so a record that the session wrote before
    qory wrote the results, or with other results, counts for nothing: "The record of run
    locked has a result of locked check `<path>` that is not in the step results of the run,
    so it shows nothing.". A `result.json` of more than 1 MiB is not read, as `run locked`
    reads none. A run with no `qory.step_results`, or whose `source.json` describes another
    lock than version `<N>`, counts no record: "No record of run locked can be checked
    against the step results of the run:" and the cause. The same holds for each record of
    the second run, for each check that ran again. The newest record of `run locked
    --second-run` with the same run, lock version and commit counts when its `first` is the
    id of that record and it has no uncommitted change and no `changed` list. A check whose
    result differs between the two runs, a binary file beside it, or a file that changes how
    git writes the copy, makes the criterion `not_met`, with the finding of `run locked
    --second-run` first in the evidence, also when another check of the criterion has no
    result in the second run. A met criterion
    with no such finding is not verified when no such record counts, when the second run
    has no result of its check, or when no check ran a second time, with the reason of the
    record. A finding of any record of the second run whose `first` is the id of that
    record, with the same run, lock version and commit, clean or not, counts, so a green
    record after a red one leaves the criterion `not_met`. The newest record counts as
    verified only when `matrix` computes its `bases` again and gets the same values: the
    base of the run's repository is the `commit` of the approved lock version, read as
    `lock --verify --version <N>` reads it, and the base of a further repository is its
    commit in `put_back.base` of the step manifest of that lock, or, in a session with no
    step results, its single entry of `qory.start_commits` in `inputs.json` of the harness
    home by the real path of its folder. A record whose base differs is not verified, with
    "The record of run locked --second-run has another base commit than the one the checks
    were locked on, so it shows nothing."; and a lock or a copy in the harness home that cannot be
    read, with "The record of run locked --second-run cannot be checked against the start
    of the run:" and the cause. A record with no `bases`, as an older harness wrote it, is
    not verified, with "The record of run locked --second-run was written before the
    second run stored its base commits, so it shows nothing.". A criterion that the first
    run shows as not met stays `not_met`;
  - a criterion whose check is `Demo: <title>`: the newest `demo-evidence` of the scenario
    with that title in the store. With a verdict `passed` on the commit of HEAD and film or
    pictures, it is `met`, with the evidence `Demo video: scenario-N` or
    `Pictures: scenario-N`. With the verdict `failed`, it is `not_met`. It is not verified
    when the store has no evidence of that title, when the evidence is of another commit and
    when it has neither film nor pictures;
  - `model_families`: the family of each model id in the `attempts` of the newest
    `build-ledger`, and of each Verify reviewer. The family of an id is the text after the
    last `/`, up to the first `-`, so `claude-sonnet-5` and `openrouter/claude-opus-5` are
    `claude`. A reviewer's id is the `model:` line of its agent file, which qory writes for
    the tier, unless it is a `${qory:` name; else the `model` of the `settings.json` in the
    plugin folder or beside it; else `unknown`, and in a Codex session the model of the
    agent's `.toml`, else of `config.toml`, as `step end` reads it. An id that is
    `unknown`, missing or no 1 to 100 printable characters gives `unknown`. No list of
    families exists, because nothing in qory, the forager or this harness maps a model id to
    its family.

  `target_version` is the commit of HEAD. The record has the commit, the lock version, each
  row's state, and the criteria not verified. `check verification` reads it, as the type
  rules above list. A criterion's evidence is plain text, with no quote of a criterion.

The time limits are under `command_limits_minutes` of `harness.extensions.software-factory`
in a repository's `qory.yaml`: `targeted_checks`, 5 minutes by default, `fast_checks`, 10,
and `full_suite`, 60, each from 1 to 60. qory reads `full_suite` from the settings of the
repository, not from the checkout, as the time limit of the full suite that it runs after
the session. In a line, a setting appears as its path below
`harness.extensions.software-factory`, such as `command_limits_minutes.targeted_checks in
qory.yaml`. In a run, `run`, `probe`, `scope`, `freeze` and `prove` take
`--inputs <path>`, the path of the run's `inputs.json` in the prompt, and read
`qory.harness_extensions["software-factory"].command_limits_minutes` from it. With
`--inputs`, a missing, unreadable or invalid file, a file with no `qory` or
`qory.harness_extensions` member, which qory writes in every run, or an invalid
`command_limits_minutes` exits 3, with the fix as the first line and the reason on the next.
A `harness_extensions` that is `{}` or has no `software-factory` key sets the defaults, and
a key in the `qory.yaml` of the checkout sets no limit. Without `--inputs`, the script reads
`.qory/harness-report.json` at the top of the checkout, and takes the defaults when the
report or the key is missing. The settings of `software-factory` set `BASH_MAX_TIMEOUT_MS`
to 60 minutes, so that a Bash call of Claude Code lasts as long as the longest limit.
`lib/runner.cjs` stops every command of a call 60 seconds before those 60 minutes, counted
from the start of the process, with the limit of its kind as the other end, so a command
whose limit is 60 minutes still ends with its record and its red line. The supervisor's wait
of 10 seconds after a limit ends within those 60 seconds. The commands of one call share
that time: the reruns of `run targeted`, the two runs of `probe` and the checks of `run
locked`, of which each check that the call has no time left for is red with "not run: the
call ran out of time" and does not run. Every key under
`harness.extensions.software-factory` is in
`running-a-software-workflow/extensions.schema.json`. `check` of
`lib/repository-settings.cjs` checks a parsed object against it and returns each finding as
a fix of at most 100 characters, then the cause on the next line, with no file read, so
another script can call it. A place in a finding counts from 1, such as "area 1 of
add_sensitive_areas", and a key that is too long is cut inside its quotes, so that the first
line keeps 100 characters as printed. The time limits check only `command_limits_minutes`:
another key, even one that the schema does not list, does not make a check red.

The check of the build plan reports a Files cell that is not a list of paths below the top
of the checkout, separated by commas, a folder ending in `/`.

### The start of the run and --artifacts

An agent controls its session: it can skip a check, write a newer build plan version into
the artifact folder with a matching `index.json`, or write a ref under `.git/refs/remotes/`
that hides its commits from the key scan. Two members of `qory` in `inputs.json`, which qory
writes before the session, set the base and the build plan that the checks use instead:

- `start_commits`, `[{"path": "<absolute checkout path as the agent sees it>", "commit":
  "<40 or 64 hex digits>"}]`. `start_commits` lists each repository the run may push, with
  its commit at the start; a read-only repository has no entry. `scope` and `freeze` take
  the entry whose real path is the real path of the top of the checkout, and use its commit
  as the base. An empty `start_commits`, a run with no work branch, gives no base: `--base`
  gives it, else there is none, as without `--inputs`. Exit 3: a `--base` that resolves to
  another commit, as an older base widens
  the range and a newer one hides commits; no entry for the checkout; an entry that is not a
  map with an absolute path and a full commit id; or a HEAD that does not descend from the
  commit.
- `start_artifacts`, the absolute path of the folder of the build plans that qory pulled.
  `run`, `probe`, `scope`, `freeze`, `preflight`, `demo run` and `film` use it as
  `--artifacts` when `--artifacts` is not given; both, with different real paths, exit 3.
  qory writes a folder in a run that Qory Apiary started, and an empty string in a person's
  run, which has no store: the build plan then comes from the artifact folder of the
  session, as without `--inputs`. Any other relative path exits 3. In a run, with
  `qory.run_id` in `inputs.json` of the harness home, every kind of `run` but `locked`,
  `scope` without `--plan`, `freeze`, `prove`, `step begin`, `preflight`, `demo run`,
  `film`, and `demo check` for a scenario read the build plan from `start_artifacts`, or
  from the session's folder with an empty string, and `run locked` reads the copy in the
  harness home: without `--inputs`, or with another `--artifacts`, they exit 3 with the
  first line "Give --inputs $QORY_HARNESS_HOME/inputs.json to read the build plan the run
  started with.". The copy in the harness home decides whether the run has no store: when it
  names a folder, an `--inputs` with an empty string exits 3 with that line too. A folder
  with no build plan stops each verb that reads one. An entry of `start_commits` with
  `read_only: true` is a read target, a repository the run only reads: the verbs leave it
  out, so a verb in its folder exits 3 as in a folder that the list lacks, and the end check
  looks for no uncommitted work there; a `read_only` that is not `true` or `false` exits 3.
  `probe` keeps the folder of the session in those cases: the session that writes a build
  plan probes it before qory pulls it.

When the folder of `--artifacts` or `start_artifacts` has an `index.json` that lists no
version of `build-plan`, or lists `build-plan` only as withdrawn, the session started with
no build plan. `scope` and `freeze`, with a step or `--plan`, then count every changed path
as outside, and print a line for each and then "Push a build plan before you change files:
this session started with none, so its scope is empty." One commit still passes with no
build plan, on a track other than the fast track: the revert of an attempt. It is the only
commit since the start commit, that commit is its one parent, and its tree id is
`qory.branch_base.tree` of the `inputs.json` of `--inputs`, which no agent can write. The
check compares the two ids, so it needs no object of the commit where the branch was cut.
Its passing line is "Passed: <n> changed paths in the revert of the attempt, 1 commit with
no key.", and the scan for keys reads that commit as any other. A second commit, a commit
with another tree, an `inputs.json` with no `qory.branch_base`, and a change that is not
committed are judged as before. On the fast track, `freeze` and
`scope`, with a step or `--plan`, prove the commits in place of that check (see [The proof
of the fast track](#the-proof-of-the-fast-track)). An uncommitted path under `.qory`
counts as none, as with a build plan, since qory keeps further repositories under
`.qory/repositories`; a path under `.qory` in a commit since the base is outside. A missing
folder, a missing `index.json`, or a listed build plan that cannot be read or fails its form
still exits 3, and so does `run` or `probe` with no build plan. In the artifact folder of
the session, no build plan still exits 3.

`--artifacts <folder>` is the folder that the build plan is read from, through its
`index.json` and `newest_version`, in place of `/tmp/qory-artifacts` or `.qory/artifacts`.
A folder that does not exist exits 3. Records of `run` and `probe`, and the patch of
`probe`, stay in the artifact folder of the session. Without `--inputs`, or without a
member, the verbs work as before: the base is `--base`, and the build plan comes from the
artifact folder of the session.

### The call of qory's push step

Before it pushes, qory clones the commits to a new folder outside the agent's container and
runs, in that clone:

```
node <harness home>/modules/core/skills/running-a-workflow/checks.cjs \
  scope --plan --inputs <inputs.json> --base <start commit> \
  --artifacts <folder of the pulled build plans>
```

`<start commit>` is the commit that qory recorded for the checkout at the start of the run,
and the folder has the `index.json` and `build-plan/<name>/v<N>/build-plan.md` that qory
pulled. `<inputs.json>` is a read-only copy of the session's `inputs.json`, in which
`qory.start_commits` has the clone's path for the checked repository and
`qory.start_artifacts` is the folder of `--artifacts`, so `--base` is the start commit in
that file. The call reads the track of the run from the member `track` of that file. A run
with no `inputs.json` gets no `--inputs`, and such a call is on the standard track. It
needs only `node` and `git`, and runs no code of the repository: git runs with hooks and the
file system monitor off, external diff and text conversion off, without the `GIT_`
variables of the environment, and without the global and system git config, so that no
filter driver of the machine runs. A new clone has no filter driver in its config. The
value scan reads the variables of the call's environment whose names
contain TOKEN, SECRET, KEY, PASSWORD, PASSWD or CREDENTIAL.

Exit status:

- 0: every path changed since the start commit is in the Files of the build plan, and no
  commit since then has a key in its files, names, message or headers. With no build plan in
  the folder, 0 needs a range with no changed path.
- 1: a path outside the Files, including a path under `.qory`; any changed path when the
  folder has no build plan; a key; more than 500 commits since the start commit; or a
  pattern in `.git/info/exclude` other than `/.qory`, a line that starts with `/.qory/`, or,
  outside a run, a line in `exclude_lines` of `.qory/harness-report.json`.
  One or more lines per finding, the fix first, and never the value of a key.
- 2: wrong arguments, with the usage on stderr.
- 3: a missing input, such as no folder at `--artifacts`, no `index.json`, a listed build
  plan that cannot be read, a Files cell that is no list of paths, or a start commit that
  HEAD does not descend from.
  A fault of the script also exits 3.

When the run is on the fast track, the call proves the commits against the kind of `## Track`
of the approved proposal in place of the Files, with the same `--base`, and scans them for
keys (see [The proof of the fast track](#the-proof-of-the-fast-track)). A finding of the
proof exits 1.

`software-factory` declares this call as the scope check of `build-plan` and of `proposal`
under `scope_checks`, with the program `workflow-checks.cjs` of
`running-a-software-workflow` in place of `checks.cjs`: `workflow-checks.cjs scope --plan
--inputs <inputs.json> --base <start commit> --artifacts <folder>` runs `checks.cjs scope`
with the same arguments and exits the same way.

`freeze --plan` with the same arguments runs the same checks and exits the same way, with no
commit.

### The proof of the fast track

When the run is on the fast track, the commits of the run must prove the kind that `## Track`
of the approved proposal declares. The run is on the fast track only when both hold:

- the member `track` of the run's `inputs.json`, beside `qory`, is `fast-track`. Qory
  Apiary sets it for a Build run from the track of the work item, and no agent can write
  `inputs.json`;
- the first line of `## Track` of the approved proposal is the fast track with a kind.

A call with no `--inputs`, an `inputs.json` with no `track`, any other value, and a fast
track with no kind are the standard track, the stricter check. So when the track of the
work item becomes standard, the approved proposal still has the fast track, and the commits
are judged by the build plan. The fast track has two ids: `track` of `short-path.json` is
`fast`, the id of "Fast track" in `## Track`, and the member `track` of `inputs.json` is
`fast-track`, the id of the track "Fast track" in `tracks` of `process.yaml`.

`prove` is the one entry point of the proof, and these calls run it:

- `scope --plan`, which qory's push step runs on a clean copy of the commits before the
  first push (see [The call of qory's push step](#the-call-of-qorys-push-step)). On the
  fast track, `scope --plan` proves the commits of the kind and scans them for keys, in
  place of the Files of a build plan, which the fast track has none of. A failed proof
  exits 1 with its findings, and no push follows. On the standard track, `scope --plan`
  judges the Files as before;
- `freeze` and `scope <step>`, in a session on the fast track, in place of the Files of a
  build plan. The proof reads only commits, so `freeze` commits nothing there: commit the
  change first. An uncommitted change exits 1 with "Commit the change, then freeze again."
  or "Commit the change, then scope again.", and otherwise both check the commits as
  `scope --plan` does. On the fast track, give `--inputs`, or they judge the change by the
  build plan. The step of the fast track is `small-change`; on the standard track, both
  verbs exit 2 for that step, with "Give <verb> small-change only on the fast track.";
- `check` and `end`, with the check of `pull-request`, in a checkout, with `--inputs`. The
  files that need a parser, with `/opt/qory/parsers` missing, get no finding there: the call
  writes "Run the push step: it proves <kind>." on stderr, with the line "The parsers in
  <folder> are not installed here." after it, and leaves them to `scope --plan`. `end` runs
  it on the outbox file of the stage's output `pull-request`. Without `--inputs`, the run
  has no track, so `check pull-request` runs no proof;
- `prove --inputs <path> [--base <commit>] [--artifacts <folder>]`, by hand. Without
  `--inputs`, it proves nothing: "Proved nothing: no --inputs, so the run is on the standard
  track."

The push form (`push`) and `end --offline` run no proof: the working folder of a push is
the store of the push, not a checkout, and `end --offline` runs no program.

The commits are those from the start commit to the HEAD of the checkout, which the proof
reads as objects, never as files of the working folder. The start commit is `--base`, a full
commit id, when given, else `qory.start_commits` of `inputs.json`; with both, they must be
the same commit, or the call exits 3. The proposal is the approved one in the folder of
`--artifacts` or of `qory.start_artifacts`, so a proposal that an agent writes into the
artifact folder of the session counts as none. With a `qory.start_artifacts` of `""`, a run
that pulled no build plans at the start, the proposal and the build plan come from the
artifact folder of the session for `prove`, but the check of the output at `end` reads no
proposal and runs no proof of the fast track. The push is stopped instead: qory's scope
check at the push, with no start snapshot, stops the push of any changed path, or does not
run, which stops the push too. A change in the working folder that no commit has is not
proved: `freeze` and `scope` judge it.

The proofs, in order:

1. No path that a commit touches is in a sensitive area, with a rename counted as its two
   paths and a path that a later commit changes back counted too. The areas are those of
   `short-path.json` as the repository changes them, and match file names such as
   `session.ts`, `rbac.ts` and `GNUmakefile` as well as folders.
2. The kind is one that `short-path.json` and `qory.yaml` leave to the fast track. The
   change has at most 200 files and takes at most 60 s in all; beyond either, the finding
   is "Propose the standard track".
3. Each object that the proof reads has the hash of its id: the commits and trees of the
   range, the trees of the start commit, and each blob. A session owns `.git`, and an
   object that holds other bytes than its id is the finding "Rewrite the history". Every
   git call sets `log.showSignature=false`, the gpg, ssh, upload and receive programs to
   `/dev/null` and `protocol.allow=never`, and runs with `GIT_NO_LAZY_FETCH=1` and an empty
   `GIT_ALLOW_PROTOCOL`, so that no program of the config of the checkout runs, whatever
   `protocol.<name>.allow` says, and a partial clone fetches nothing: a missing object of
   a partial clone is the finding "the checkout has objects missing: it is a partial
   clone". A git older than 2.44, which has no `GIT_NO_LAZY_FETCH`, has the finding
   "Propose the standard track". The trees are hashed before git lists the changed paths
   from them, and git reads them again for the listing; an object that a session swaps
   between the two reads is not caught.
4. For "a document", each touched path matches a pattern of `files` under that kind in
   `kind_data` of `short-path.json` and none of `exclude`. The files are Markdown,
   reStructuredText and AsciiDoc files, and the files such as `README`, `LICENSE.txt`,
   `NOTICE` and `CHANGELOG`. The excluded files steer an agent (`CLAUDE.md`, `AGENTS.md`,
   `GEMINI.md`, `CLAUDE.local.md`, `AGENTS.override.md`, `CONVENTIONS.md`, `QWEN.md`,
   `SKILL.md`, `AGENT.md`, `AGENTS.local.md`, `GEMINI.local.md`, `agents/**/*.md`,
   `commands/*.md`, `prompts/*.md`,
   `skills/**/*.md`, `.rules`, `.zed/rules`, `.opencode/**`, `.codex/**`, `.trae/**`,
   `.kilocode/**`, `.aiassistant/**`, `.agent/**`, `.codebuddy/**`, `.qwen/**`, `.crush/**`,
   `.claude/**`, `.github/copilot-instructions.md`,
   `.github/instructions/**`, `.github/prompts/**`, `.github/chatmodes/**`, `.cursor/**`,
   `.cursorrules`, `.windsurfrules`, `.windsurf/**`, `.roo/**`, `.kiro/**`, `.clinerules`,
   `.junie/**`, `.continue/**`, `.amazonq/**`, `.augment/**`, `.agents/**`, `.gemini/**`),
   and a change to one takes the standard track. A text
   file, such as `requirements.txt`, and an `.mdx` file, is no document.
5. For "a text that the product shows", each touched path matches a pattern of `files`
   under that kind, where `<lang>` is the code of a language. Each changed file is a JSON
   object at both commits, with the same keys, and its entries are texts, or the same
   value as before. A changed text has the same placeholders, by the expressions of
   `placeholders` under that kind, and each placeholder that no number or name marks, such
   as `%s`, keeps its place. A changed text with a link, markup, an entity or a template
   expression on either side fails. Each entry with changed text is in every other file of
   its group at HEAD: the files whose path differs only in the code of the language. A new
   or deleted language file fails.
6. A file that is not a regular file of one mode at both commits, or is over 4 MiB, fails.
   So does a file whose change only adds or removes white space: with all white space
   taken out, the two blobs are the same, as UTF-8 text. A change inside a comment that
   only adds or removes white space fails too. A change of a comment, a text value or a
   look value that also changes white space outside them fails: each dump ends with the
   layout of the file, its text with the comments left out and each masked value replaced
   by a mark, and the two layouts must be the same. A comment, a comment line and a trailing
   comment, with the white space that belongs to it, are no layout, and neither is the
   white space at the end of a line. A translation file compares its layout with each
   string and number replaced by a mark.
7. For "a comment", each changed file is a file that exists at both commits, with the same
   line endings and byte order mark, whose two blobs parse to the same tree once the
   comments are left out. A comment that a tool reads is part of the tree: a type check or
   lint directive, a shebang, a SQL hint, a conditional comment, an HTML comment with a
   PHP, ESI, SSI or CDATA tag or template syntax, and any comment with a word of
   suppression: `ignore`, `skip`, `disable`, `suppress`, `allowlist`, `nolint`,
   `noinspection`, `nosec`, `nocheck` or `formatter: off`, and the names of scanners
   (`nosemgrep`, `lgtm`, `gitleaks`, `NOSONAR`, `pyre-ignore`), so that a plain comment
   such as "skip the header row" also takes the standard track. In HTML, a text that
   parse5 reads as a comment but whose source does not start with `<!--`, such as
   `<?php ... ?>`, `<![CDATA[ ... ]]>` and `<! a >`, is code. A file that is not valid
   UTF-8 has the finding "Propose the standard track".
   The languages are shell, Python, TypeScript, JavaScript, SQL (PostgreSQL) and HTML; a
   file of another language has the finding "Propose the standard track".
   - Bash prints the parse of a shell file with `declare -f`, which has no comments, and
     nothing of the file runs: the shell is restricted, has an empty `PATH`, and skips
     every command with a `DEBUG` trap that has no command word, so a function that the
     file defines replaces nothing. A file that closes the function wrapper of that parse
     with an unmatched `}` fails, and so does a comment inside a backquote command
     substitution, which bash keeps in the tree.
   - Python is read by `ast.parse` and `tokenize` of the Python 3.13 that qory's agent
     image has; a file with a t-string fails there.
   - The other languages are read by the parsers of proof 10.
   Each run lasts at most 10 s (30 s for a parser), with at most 16 MiB of output, reads
   a file of at most 1 MiB, and starts the program by its absolute path, `/bin/bash`,
   `/usr/bin/python3` or the `node` of the script, with the environment `PATH=/nonexistent`
   and `LC_ALL=C`, in a new empty folder.
8. For "a text value in a code file", each changed file is a Python, TypeScript,
   JavaScript or HTML file that parses to the same tree once its text values are masked,
   and each comment is the same. A text value is a string that sits itself in a display
   position and that the deny rules below find plain. Any other string is code and is
   compared as code: a change of it has the finding "Propose the standard track". The
   display positions are data, in the entry "a text value in a code file" of `kind_data` in
   `short-path.json`, so that a place is added there and in no code:
   - `attributes`: the value of an attribute of this name in HTML and in JSX (`title`,
     `alt`, `placeholder`, `label`, `aria-label`, `aria-description`). HTML reads the name
     in any case.
   - `props`: the value of a prop of this name on a JSX component, that is an element whose
     tag starts with a capital letter or is a member such as `Menu.Item` (`label`,
     `title`, `text`, `message`, `description`, `placeholder`). `permission`, `endpoint`,
     `srcDoc` and `sandbox` are no text, and neither is `message` on `<div>`. No attribute
     of `<link>` and `<style>` is text, because their `title` names a style sheet group.
   - JSX text, a string in braces as a JSX child, and the text of an HTML page. The text
     and the strings in braces inside `<script>`, `<style>` and `<noscript>`, in JSX and
     in HTML, are code.
   - `javascript` (TypeScript and JavaScript) and `python`: the tables `output_calls`,
     `error_calls` and `i18n_calls`. Each is an object from the name of a callee to the
     index, counted from 0, of the argument that is the text, or to `null` for a callee
     that has none. A name is the callee as written (`print`, `i18n.t`), `console.*` for
     any one name after `console.`, or `*Error` for a class name: its last part starts with
     a capital letter and ends with `Error`, so `setError` is no such name. The first name
     that matches sets the index. Today: the message methods of `console` (`log`, `info`,
     `warn`, `error`, `debug`, `trace`) in JavaScript, `print` in Python, and the message
     functions of `logging` (`debug`, `info`, `warning`, `warn`, `error`, `critical`,
     `fatal`,
     `exception`) in Python take the message, argument 0; `logging.log` takes it as argument
     1. `console.time`, `console.count` and `logging.getLogger` take no text.
     `error_calls` take the message, argument 0, of `new X(...)` and `throw X(...)` with a
     bare name `X` ending in `Error` in JavaScript, and of `raise X(...)` with `X` ending in
     `Error` or `Exception` in Python. An error that none of these makes is code, such as
     `RunError("ls")` outside a `throw`, a decorator, `x.Error("a")` and
     `new net.Error("a")`. `t` and
     `i18n.t` take the default text, argument 1, and never the key, argument 0, as
     i18next does with `t("key", "Default text")`. `gettext` and `_` have `null`: their
     only argument is the text that is also the key, so a change of it changes which
     translation is found, and it is code.
   A string sits itself in a position when it is the JSX child, the value of the attribute
   or prop (written `"..."` or `{"..."}`), or the argument, with nothing around it. These
   are code, and a string in one has the standard track: a string bound to a name first
   (`const s = "Save"; <b title={s}>`), a constant, an object value, a list element, a
   concatenation (`"a" + "b"`), a template with a substitution, an f-string, a string in a
   condition, in parentheses (TypeScript and JavaScript) or in a comparison, an argument
   after
   a spread, any other argument than the listed one, and the text of a call that `kind_data`
   does not list.
   A template with no substitution (`` `Save` ``) and two Python literals that follow each
   other (`"a" "b"`) are one literal. A message that other code compares or parses, such as
   an
   error message that a `catch` checks, is no text for a person, and a change of it is
   declared on the standard track. The deny rules stay on top, on the string at the start
   commit and at HEAD alike: a string is no text value when
   - it has a link, a host name or an address, markup, a template expression (`{{ }}`,
     `{% %}`, `<%= %>`, `${ }`), SQL, shell syntax (`;`, `|`, `&`, `<`, `>`, a backquote,
     `$(`, `-c`), a call shape such as `f(x)`, `__import__`, `javascript:` with a tab or a
     line break inside, a path or a `..` part, or is a command line flag, on either side.
     The patterns read ASCII in TypeScript and in Python alike, and they test the string,
     its NFKC form, and each of them without the ignorable code points (a zero width
     space, a soft hyphen, U+FEFF) and with U+3002 and U+FF61 written as `.`, and without
     tabs and line breaks. A plain sentence with a full stop, a comma or "(optional)" is
     text.

   Python's `print("Saved")` and `raise ValueError("Failed")` are text values, and so are
   `console.log("Saved")`, `throw new Error("Failed")` and `<Button label="Save" />`. SQL
   files have no text value proof, and neither do shell files: a changed string of one
   takes the standard track. The proof has no other language than Python, TypeScript,
   JavaScript and HTML, and `kind_data` has no table for another.
9. For "a look-only change", each changed file is a CSS, SCSS, TypeScript, JavaScript or
   HTML file, or a design-token file by `token_files`, that parses to the same tree once
   its look values are masked, and each comment is the same. A look value is a value of a
   property of `properties` in `kind_data` of `short-path.json` (colour, typography,
   spacing, border, corner radius and shadow) that calls only colour, number and length
   functions (`rgb`, `hsl`, `oklch`, `color-mix`, `calc`, `clamp`, `var` and the like), so
   that `url()`, `image()`, `image-set()`, `src()`, `element()`, `paint()`, `cross-fade()`
   and the gradients fail; a CSS or SCSS variable whose name starts with a word of
   `variable_words`, or whose value is a colour; the `$value` of a design token of a type
   of `token_types`; a property of an object or a CSS template in CSS-in-JS; a `style`
   attribute and a `<style>` element; and the classes of `class` and `className`, where a
   swap counts when both classes are in `tailwind`, with the same variants and the same
   property. Layout, `@font-face`, `@import`, and a class that the table lacks never
   count, and a class that the table lacks has the finding "Propose the standard track:
   the class "<class>" is not a look-only class."
10. The parsers are TypeScript 5.9.3, libpg-query 18.2.4, parse5 8.1.1, postcss 8.5.33 and
   postcss-scss 4.0.9, which qory's agent image holds in `/opt/qory/parsers/node_modules`
   (qory `images/agent/Dockerfile`, with `parsers/package-lock.json`). `lib/parse-dump.cjs`
   loads each with `require()` by its absolute path there, in a process with the
   environment `PATH=/nonexistent` and `LC_ALL=C` and an empty working folder, so a
   `node_modules` of the checkout is never read. No variable and no flag changes that
   folder. With a package missing, `prove` and `scope --plan` have the finding "Propose the
   standard track: the parsers are not installed", and `check` and `end` write no finding
   for the file and leave the proof to them.

Each finding has its fix on the first line, at most 100 characters, and its cause on the
lines after it, such as:

```
Take "src/app.js" out of the commits since the base: it is not a document file.
  The kind "a document" changes documents only, and "src/app.js" matches no file pattern of
  that kind in short-path.json.
```

The values of `kind_data` are in `short-path.json`, beside `kinds`, and no setting of
`qory.yaml` changes them.

### The verb changes and change mode

`checks.cjs changes` of `running-a-software-workflow` is the first call of the workflows
`plan-the-build` and `write-acceptance-checks` after `resume`. It reads the newest lock that
counts, as `lock --verify` does, pulls the criteria version that the lock locks, and
compares it with the target, the criteria version that `criteriaTarget` returns, by the id,
the text and the check of each criterion (`criteriaDiff`). It writes
`.qory/build/changes.json` in the working folder. The tool guard denies a write below
`.qory/build/` by the tools and the shell forms that it reads, and it denies a call of an
agent that runs this verb; a script that writes there is not seen. The binding gates are
the push check of the lock and `lock --verify`, which compare the lock with the criteria.

The file has `mode`, and with the modes `changes` and `none` also `lock`, `criteria`,
`target`, `changed`, `added`, `removed`, `unchanged`, `tests`, `leaves`, `paths` and
`commands`. `commands` lists the criteria of each check of the lock whose `command` is not
the command of the targeted row of its path in the newest build plan, filled with the path,
or whose `format` is not the Result format of that row; a path of no row, of two rows or
with another character, or a row with no command, lists none.
With an id, the line "Commands to lock again: <ids>." comes before the last line, in both
modes, and `write-acceptance-checks` locks again: with no criterion that changed, the
session copies the newest lock as the draft, with `criteria.version` set to `target` of the
record, starts no agent, and runs `lock`, which writes each command from the build plan
and runs each check whose command changed.
`changes` reads the newest build plan of the artifact folder of the session. `lock` writes
the commands from the build plan of `qory.start_artifacts` in the input file of
`--inputs`, and every check of the draft with `--inputs` compares them with that plan: the
check that `lock` runs, `check` and the end check. So `lock` and the end check agree on a
draft. With an empty `start_artifacts`, a run with no store, and without `--inputs`, they
read the plan of the artifact folder. `end --offline` reads the plan of its `--store`
folder at the base version. The push check reads the store and judges the commands. qory
takes the start artifacts of each session when the session starts, so a later session of
the run reads the build plan that an earlier session pushed, and `changes` and `lock` read
the same plan. The verb
pulls both criteria versions in a run, so that a file in the artifact folder cannot change
the diff, and exits 3 with "Report to a member: acceptance-lock was withdrawn..." when the
acceptance lock is withdrawn. A record whose lock number or target differs from the
newest lock and the target that `check build-plan` reads is refused.

- `mode` is `full` when no lock counts, the work item has no build plan or no criteria
  version is approved; the file then has only `reason`, and the last line is "Full run:
  <reason>.". The workflow runs as before.
- `mode` is `none` when no criterion changed, and the last line is "No criterion changed
  since acceptance-lock version <N>.". Both workflows then run no `step begin`, start no
  agent, push nothing and end `passed`, also when a build plan is newer than the lock. The
  workflow `write-acceptance-checks` reads no build plan, and does not stop for a missing
  check path.
- `mode` is `changes` otherwise. The lines before the last, "Changed:", "Added:",
  "Removed:", "Checks to write:" and "Checks to drop:", each list ids, and the last line is
  "Changes since acceptance-lock version <N>: <a> changed, <b> added, <c> removed.".
  `tests` is "Checks to write": the changed and added criteria planned as Tests; `leaves`
  is "Checks to drop": the criteria of the lock that the target no longer plans as Tests.
  `paths` lists the check files of the changed Tests criteria, except a file that a check
  of another criterion or a support file also has.

In change mode, the build planner gets the ids and changes only the deliverables that list
them: `check build-plan` finds a deliverable that differs from the newest build plan and
lists no changed, added or removed criterion. The acceptance check writer gets only the
criteria of "Checks to write", starts its draft from the newest lock, and keeps each check
of an unchanged criterion whole; `run locked <criterion>...` runs only the new checks.

The tool guard lifts the locked check files of changed criteria for the writer of the checks,
and reads no `changes.json` for it. A file is lifted only when all of these hold:

- The agent fills the role `check-writer` in `roles.json` of the harness home that the hook
  runs from, as "The harness home of the checks" describes, or is `acceptance-check-writer`
  when the hook is in no home, the home has no `roles.json`, or the file has no row of that
  role. `QORY_HARNESS_HOME` changes nothing.
- The lock that counts lists the file, and every entry of the lock at that file is a check of
  a criterion.
- The criteria version that `criteriaTarget` returns is newer than the one that the lock
  locks, and the store has its file with at least one criterion.
- For each entry at the file, the `criterion_sha256` of the entry is a SHA-256, and either the
  target version has no live criterion with that id, or it has one that it plans as Tests and
  whose hash differs from `criterion_sha256`.

A support file, a file with an entry of an unchanged criterion, a criterion that left Tests,
every other agent and the main session stay denied, and so does every file when the target
cannot be read or `roles.json` cannot be read, is not valid JSON or is in another form. The
guard has no source for the name of the workflow, so it keys on the agent.
`changes.json` is written by the verb `changes`, printed by the workflows and read by the check
of a build plan in a session, which finds no record that is a link or has more than one link.
In a run, `qory artifact pull <type>` writes `index.json` and a version folder of that type into
`.qory/artifacts`, and the folders that earlier pulls or an agent left there stay. The lift pulls,
each by version number, what `criteriaTarget` reads: the target version, and for each version
above the approved one that a note links to an answer and no person wrote, the newest lock, the
lock before it, that version, and the version of the questions that `index.json` counts; a
person's version, a version linked to another kind of note, a version that no lock is older than,
and the approved version need no other pull. The first pull of the criteria has no number, and the
lift reads `index.json` from it only. The lift reads only the versions that these pulls returned,
and in them only the files that the entry of the version in `index.json` lists: a folder, a name,
a version or a file that no pull of the call returned, or that the entry does not list, does not
exist for it, so planted questions, a planted name, a planted file, a withdrawn name, and the
newest version of a cancelled run count for nothing. After the last pull it reads `index.json`
again. A pull that fails or has no time left, and an `index.json` that needs a version that no
pull returned or has another target, lift nothing, and the deny of the locked file then has a
third line with the cause and the command to run again. Outside a run the lift reads the artifact
folder. These limits stay:

- Outside a run, the artifact folder is agent-writable. The limit ends when the guard reads a
  store that no agent call can write.
- The lift pulls the questions, and the criteria version unless it is the target, also when a
  free-text note frees the question rule, so those pulls are needless. The limit ends when
  `criteriaReads` repeats that test of the rule.
- An agent call that rewrites a pulled file after its pull and before the read is not stopped.
  The limit ends when the read checks each file against the SHA-256 of `index.json`, or the
  pulls make a folder that no agent call can write.
- A forged `.qory/build/changes.json` can steer what `plan-the-build` plans, and the guard no
  longer reads it. `keptFiles` and `lock --verify` reject a wrong result. The limit ends when
  the record is written where no agent call can write.

The guard does not know these rules: the type `acceptance-lock` of `running-a-software-workflow`
has them in `lock.writable` and `lock.refused`, next to `lock.files` and `lock.fill`. The
guard calls `lock.writable({ io, agent, checks, fold })` for a call of an agent, with the `io`
of the lock reader and the entries of `lock.files` as `{ file, ...record }`, and lifts the
files that it returns. `lock.refused({ command })` returns the start of the reason for a shell
command of an agent that runs `checks.cjs changes`. When the type has no `lock.writable`, when
it throws, or when it returns no list, the guard lifts nothing, and every locked file stays
locked. When the type has no `lock.refused`, when it throws, or when it returns no text, the
guard refuses no command for that reason.

## The process template, process.yaml

A module that `exports.modules` lists and that has a `process.yaml` at its folder root is
a factory. The `software-factory` module is one: its `process.yaml` is the process
template that a software-factory workspace starts with. The file sets these keys:

- `apiVersion: qory.dev/v1alpha1`, the format of the file.
- `name`, `summary` and `description`, the texts of the template: `name` has at most 60
  characters, `summary` at most 200, and `description` at most 1200 characters and 80
  words.
- `type: qory.software`, the workspace type.
- `stack: software`, the stack that declares the workflows of the process. `qory.yaml`
  lists it under `exports.stacks`.
- `process`, a `qory.process/v1` document with the stages Explore, Shape, Build, Verify and
  Release. Explore runs the workflow `explore-a-ticket` once per run, with no loop, and
  needs a `proposal`. Shape runs the workflow `shape-a-ticket` once per run, with no loop,
  reads a `proposal` when one exists, and needs a `spec` and `acceptance-criteria`, with
  `decision-record`, `mockup` and `demo-scenarios` as optional outputs. Build has
  `shared_run: true`, so its workflows run as sessions of one run on one machine. Each
  session after the first starts on the answer to qory's next-session request, which qory
  sends after each session. It needs a `proposal`, a `spec` and `acceptance-criteria`, and
  reads `demo-scenarios` when they exist. `demo-scenarios` is an optional input because
  `implement-changes` reads the approved scenarios, and a stage reads approved versions only
  of its `inputs`. Build's sequence starts with a loop of 1 round whose one entry is
  `triage-review`, with `when: {feedback: new}`; the loop has `unless: {track: fast-track}`.
  An item of a process has one condition, `when` or `unless`, and Qory Apiary fails the
  save of a process whose item has both. So the entry has the condition on the feedback,
  the loop has the condition on the track, and the loop has 1 round because the entry runs
  once. Qory Apiary runs the entry while the work item has feedback that no run of the
  entry handled: a member's note of Request changes, an answer, a review comment or a
  reply, or the return of a run of Verify. A run that ends `passed` or `changes-requested`
  handles the feedback before its start. With no such feedback, or on the fast track, Qory
  Apiary passes the loop over and counts no round. `triage-review` ends `passed`, and the
  sequence goes on, or `escalate` with its points. With open questions the stage waits for
  the answers, which run the entry again, also after its 1 round. The session records no
  `changes-requested`: in a loop of 1 round that verdict, or no verdict, ends the stage at
  once with `round_limit`, for a member. Build then runs `plan-the-build`, then
  `write-acceptance-checks`, each with no `when` and with `unless: {track: fast-track}`: on
  the standard track Qory Apiary passes over neither entry. Each session runs
  `checks.cjs changes` after `resume`, as "The verb changes and change mode" lists. When its
  last line is "No criterion changed since acceptance-lock version <N>.", the session ends
  `passed` and pushes nothing. After those two entries, Build runs a loop of at most 3
  rounds of `implement-changes` and `review-changes`. Its outputs are `pull-request` and
  `build-report`, both required, and `questions`, `build-plan`, `acceptance-lock`,
  `build-ledger`, `demo-script`, `screenshot` and `feedback`, which are optional. Verify has
  `shared_run: true`, so its workflows run as sessions of one run: `capture-demos`, when the
  work item has `demo-scenarios`, then `verify-a-ticket`, then `review-verification`. The
  entries `capture-demos` and `review-verification` each have the return key
  `{stage: st_6ns22c4pav, limit: 2}`. When `capture-demos` ends with `changes-requested`,
  after a setup fault, or the review does, Qory Apiary moves the work item back to Build.
  Qory Apiary counts the returns of each entry apart, so each of the two entries returns
  the work item at most 2 times. At the third `changes-requested` of the same entry, Qory
  Apiary escalates the work item to a member. The table "The inputs and outputs of Verify"
  lists the inputs and the outputs of the stage. The list "The fast
  track in Build and Verify" has the conditions of both stages. Release runs no workflow.
  Each stage but Build ends with a gate at which a member approves the result. Build's gate
  has the kind `none`: Qory Apiary records the stage's approval with no member after a clean
  review, or with the member who accepts an escalation, and the draft pull request opens
  after that approval. Each stage has a `description`: one paragraph of plain text, at most
  500 characters, on what the stage does and what exists when it ends.
- `artifact_types`, an optional list of the artifact types that the template's workspaces
  use. `acceptance-criteria`, `verification`, `mockup`, `screenshot`, `demo-video`,
  `walkthrough`, `decision-record`, `proposal` and `questions` are standard types, each with
  its name alone. The checks of an `acceptance-criteria.json` and a `verification.json`
  draft read the JSON Schemas of the acceptance criteria and verification formats of qory's
  contract from `skills/running-a-software-workflow/schemas/`, and refuse a draft above
  256 KB, the default of the draft check. `spec` and `demo-scenarios` are custom types with
  `base_view: document`, `size_limit: 1048576` and `max_files: 1`: one Markdown file of at
  most 1 MiB. The custom types of Build and Verify follow, each with `max_files: 1`:
  `build-plan` and `build-report` with `base_view: document`, and `pull-request`,
  `build-ledger`, `acceptance-lock`, `demo-script`, `demo-evidence` and `feedback` with
  `base_view: structured`, each with `size_limit: 1048576`, the default of Qory Apiary,
  except `pull-request`, whose `size_limit` is 786432.
  Each structured type has the `json_schema` of
  `skills/running-a-software-workflow/schemas/<type>.schema.json`. The draft check of
  `build-ledger` and of `feedback` reads that size limit from `process.yaml` and fails a file
  above it, as the push does. `build-ledger`, `acceptance-lock` and `feedback` also have
  `withdrawable: false`, so a run cannot withdraw a name of any of these types and pushes a
  new version instead: Qory Apiary returns 422 for that push in a
  run, and outside a run `qory artifact push --withdraw` exits 4. Every other type keeps
  the default, `true`.
  `qory config` checks the form of each entry and that the JSON Schema compiles. qory has
  no list of standard types, so a name alone passes for any name of the right form. A
  workspace made from a template with this list shows only the standard types on the list,
  plus `proposal`, `questions`, `review-comments` and `verdict`, which no workspace can
  hide, and every other standard type is hidden.

The inputs and outputs of Verify:

| | Required | Optional |
|---|---|---|
| Inputs | `pull-request`, `spec`, `acceptance-criteria` | `acceptance-lock`, `build-ledger`, `build-plan`, `demo-scenarios`, `demo-script` |
| Outputs | `verification` | `demo-evidence`, `demo-video`, `screenshot`, `walkthrough` |

On the fast track, `spec`, `acceptance-criteria` and `verification` are not required.

The fast track in Build and Verify. A work item is on the fast track when a member picks
that track at Explore's gate, and Shape, which has `unless: {track: fast-track}`, is passed
over. Each condition below is `{track: fast-track}`. A process may name that track in a
condition because Explore's gate offers it:

- Build's inputs `spec` and `acceptance-criteria` have `unless`. Qory Apiary does not wait
  for an input that its condition holds back, so Build starts on a work item with a
  proposal alone.
- Build's loop of `implement-changes` and `review-changes` has `unless`, and a second loop
  has `when`: at most 2 rounds of `make-a-small-change` and `review-a-small-change`. The
  condition of a loop is a key of its entry, beside `loop`. A clean review leaves the loop,
  and a second review with a blocking finding open ends the stage with `round_limit`, for
  a member.
- `plan-the-build` and `write-acceptance-checks` have `unless`, their one condition, and so
  has the loop of `triage-review`. A fast-track Build runs none of the three, also when the
  work item has acceptance criteria, and also after Request changes at Verify's gate.
  `make-a-small-change` is then the first session that reads a member's note.
- When no run stored a required output of Build, Qory Apiary runs another round of the
  last loop that no condition passes over: the loop of the track.
- Request changes at Verify's gate returns the work item to Build's first entry, because
  `capture-demos` and `review-verification` each have a return key to Build,
  `{stage: st_6ns22c4pav, limit: 2}`. Qory Apiary reads the first such key whatever the
  condition of the entry, and counts no return for Request changes. Build then runs the
  loop of the small change from round 1, and `make-a-small-change` reads the member's
  note.
- Verify's inputs `spec` and `acceptance-criteria` have `unless`, and so have the entries
  `verify-a-ticket` and `review-verification` and the output `verification`. `capture-demos`
  has no track condition: it runs only with `demo-scenarios`, which Shape makes. So on a
  work item that passed over Shape, Verify runs no workflow, fails no check of an output,
  and waits at its gate for a member, who approves the change from the draft pull request.
  If a work item on the fast track has demo scenarios, `capture-demos` runs and films each
  approved scenario that has a demo script, as on any track. With no such script it ends
  `passed` with nothing to film. The stage then waits at its gate.

`qory config` checks the file: each required key is set, the texts are within their
limits, `exports.stacks` lists the stack, the stack declares every workflow of the
stages under `workflows`, and `artifact_types` has an entry for each output of a stage.

`machine:` sets the machine type that a workflow runs on, by the type's key on the Qory
Apiary instance. `machine:` under `process` sets the type for every workflow of the process.
`machine:` on an entry of a stage's `sequence` sets the type for that entry's workflow, in
place of the process's type. A machine type sets only the size of the machine. Every run
uses the standard image, which has Chromium, so the render of a mockup needs no
`machine:` entry. This template sets `machine: default` under `process` and on no entry.
`default` is a reserved word and no key: it means the instance's default machine type, so
it works on every instance. `qory config` does not check `machine:`.

If the instance has no machine type with a key that the file sets, each workflow that uses
the key runs on the instance's default type. The workflow's settings on the stage form then
show a notice with the missing key next to the **Machine type** picker, where a person picks
a type.

When an instance admin changes a key, Qory Apiary updates the workspaces, templates and
waiting runs that use the key. Before the admin saves, the form lists each file that a
workspace was made from and that uses the key, by repository, module path and commit, for a
person to fix. If a file stays unfixed, a new workspace made from it uses the default type
for that key, with the same notice next to the **Machine type** picker on the stage form.

An approval at a gate covers, for each type in the stage's `outputs`, the newest version
made in that stage, and no other type. A later stage reads an approved version only for a
type in its `inputs`. In this template Build's approval, which Qory Apiary records at its
gate of the kind `none`, covers the newest version of each of Build's outputs. Verify has
five of them as inputs (`pull-request`, `acceptance-lock`, `build-ledger`, `build-plan` and
`demo-script`), so it reads the approved version of each.

## AGENTS.md

A module may ship an instruction section as `AGENTS.md` at its root. The compose joins
the `AGENTS.md` files of the stack's modules in the order of the stack, and writes the
result under the file name each runtime reads. The `core` module ships no `AGENTS.md`.

In a repository that extends the `core` stack, the compose appends the `AGENTS.md` files
of that repository's modules after the `AGENTS.md` files of the base stack's modules.

## References to other entries

When a document dispatches another composed entry, write a reference:
`${qory:skills/<name>}` for a skill, `${qory:agents/<name>}` for an agent, or
`${qory:commands/<name>}` for a command. The compose replaces the reference with the
name under which the runtime registers the entry. A program that loads the harness as a
plugin puts a prefix before every name, and there the reference resolves to the
prefixed name.

The compose reads references in agents, commands, output styles, `AGENTS.md`, and every
`.md` file under a skill's directory. If a reference selects a name that no module of the
stack ships and the stack does not bind under `bind`, the compose stops. If the text between
`${qory:` and `}` is not a reference, the compose stops, and the message contains the file
and the text.
[References](https://github.com/qoryai/qory/blob/main/contracts/harness/v1/README.md#references)
in qory's compose format specification defines the rules.

## The module browser-screens

`browser-screens` is the surface module of a software factory whose product has screens in
a browser. The `software` stack lists it after `software-factory`. It ships:

- the agent `browser-demo-author`, which fills the role `demo-author`: `browser-screens`
  declares `roles: {agents: {demo-author: one}}` and `provides: {agents: {demo-author:
  browser-demo-author}}`. It runs on the tier `balanced`, with the tools Read, Grep, Glob
  and Write. It writes one file, `.demo/<scenario>.actions.json` in the artifact folder, in
  which each action is one of open, click, type, press and wait, a target is a CSS selector
  or `text=<words>` that it found in the code of the screens, and a secret is the name of a
  variable without the prefix `AGENT_`, such as `DEMO_PASSWORD` for the variable
  `AGENT_DEMO_PASSWORD` of the workspace, never a text. It writes no title and no expected
  result. It stops with `Blocked: no screen for <the step>` or `Blocked: no action for <the
  step>` instead of guessing a target;
- the skill `scripting-demos`, which `workflow-implement-changes` loads by name after its
  last deliverable. For each scenario that `demo check` lists or refuses, it opens the
  ledger step `script:<id>`, runs `notes`, starts `browser-demo-author`, runs `demo write`,
  runs `demo check <id>`, starts the agent again with the printed lines at most twice,
  starts `check-reviewer` on the script, once for the first review of the first script of a
  scenario, at most 12 times for those reviews in a run together, and 3 times in a follow
  for the later reviews of first scripts and the corrections of all scenarios together,
  keeps the script as it was reviewed when a review after the last of those 3 starts has
  only non-blocking findings, except in a session that started again after a lost
  session, runs `check demo-script`, runs `preflight` once for the session, runs
  `demo run <id>`, reads the report of the script again with `step end`, pushes the script
  with `qory artifact push demo-script --name <scenario> <folder>/.demo/<scenario>.json`,
  and ends the step with `--script-sha256` of the script that passed.

The check and the freeze of a script:

- A script is checked before it is pushed: `demo check` and the push check of `demo-script`
  compare the title, the evidence, the step count and the title and expected result of each
  step with the approved scenario by exact string, and refuse any other action than open,
  click, type, press and wait.
- A script runs once with video off, in `demo run`, before its push. The `preflight` call
  moved from the run on the start commit of `write-acceptance-checks` to before that first
  run, and it reads the drafts in `.demo/` as well as the pushed scripts.
- A script is frozen at its first pass: the ledger step `script:<id>` is `done` with the
  `script_sha256` of the script. A script that differs from the newest done row is a
  correction, the step `script:<id>#2` or `#3`.
- `check-reviewer` reviews each script before the script runs, and the step ends `done` only
  with a passing report of it. For the first script, `scripting-demos` starts the agent with
  the line "Review the first demo script", and the agent compares the script with the
  scenario and the screens. For a correction, the line is "Review the change to a demo
  script", and the agent compares the two scripts.
- `demo check` exits 1 for a third correction, and `script:<id>#4` is no step id of the
  ledger. A draft that differs from the newest done row is a correction, also a copy of the
  pushed file in `.demo/<id>.json`. A pushed script that differs from the newest done row is
  a fault of `demo check`, whatever the draft is, unless the draft is a copy of the pushed
  file: the draft may be missing, or a draft of an earlier pass may stay in
  `.demo/`. The fix is to copy the pushed file to `.demo/<id>.json` and run the correction
  step on it, or to push the frozen script again. The push check of `demo-script` reads
  the newest `build-ledger` too: a changed frozen script fails at the push, unless the
  ledger has the step of the next correction, and a change after 2 corrections fails. A
  frozen script that the newest `demo-evidence` of the scenario faults, with the verdict
  `failed`, the class `script` and the version of the script that counts, is a fault of
  `demo check` too, and its fix is a correction: "Fix the actions of <id>: Verify found
  the script at fault in step <N>." The third correction fails as for any other fault.
- `demo check` refuses a sign-in step, an `open` of the setup, that is no page under the
  `App address:` of the build plan, by origin or by path. The agent corrects the script in
  its session. With no readable build plan or no address, `demo check` compares nothing.

The freeze and the count of corrections are rows of the build ledger of the kind `script`,
and the sha256 of a script is the only record of a freeze. `demo run` uses the runner and
the sign-in replay of `preflight`. The run ends when `check-reviewer` reports `blocked`,
when a script needs a third correction, or when a step of `scripting-demos` fails, as
"Failures" of `running-a-workflow` lists.

No entry of `software-factory` references the role `demo-author` or the skill
`scripting-demos` with `${qory:...}`: a reference to a role that no agent fills fails the
compose, and a stack has no optional role. So a stack without `browser-screens` composes,
`implement-changes` included, and has no agent in the role `demo-author`. In a stack with
no module that ships `scripting-demos`, Shape still writes demo scenarios for a ticket that
changes what people see on a screen, as "The high-level workflow, shape-a-ticket" lists,
and `workflow-implement-changes` writes no demo script. For such a ticket, `demo check`
exits 1 with the fix "Add a module that writes demo scripts, such as browser-screens, then
run another round." A
workflow that starts the role in a stack without the module fails the compose with "Add a
module that fills agents/demo-author, or drop <workflow> from the workflows and process."
The workflow `capture-demos` of `software-factory` starts no `demo-author`, so it composes
in a stack without the module. `scripts/check.sh` composes a copy of this repository for
each of these cases, with a test workflow `fixture-demos` whose skill starts the role: no
module and no `fixture-demos`, no module and `fixture-demos`, and the module with
`fixture-demos`.

## Technology modules

A technology module covers one tool: its role notes, and for some tools a reviewer, check
commands, change commands and surface rules. This repository exports nine. The `software`
stack lists none of them, so a repository lists the modules of its tools in its `qory.yaml`,
as "Add a technology module" in [extend.md](extend.md) shows. Each manifest has
`apiVersion`, `name`, `description` and `egress`. Only `pnpm` reaches a host: its `egress`
lists `registry.npmjs.org`, the npm registry that its change commands `add` and `update`
download packages from. The other modules have `egress: []`. Only `pnpm` has `env` too,
which sets the folder of the pnpm store, as the list after the table of change commands
says.

| Module | Role notes | Other files |
|---|---|---|
| `typescript` | `typescript-code` | `check-commands.json`: `types`, `lint` |
| `react` | `react-components` | none |
| `nextjs` | `nextjs-code`, `nextjs-build-plan`, `nextjs-exploring` | the reviewer `nextjs-reviewer` and its skill `checking-nextjs`; `check-commands.json`: `build`, `serve`; `surface-rules.json` |
| `pnpm` | `pnpm-packages` | `change-commands.json`: `add`, `update`; `check-commands.json`: `install` |
| `vitest` | `vitest-tests` | `check-commands.json`: `targeted`, `full` |
| `playwright` | `playwright-tests` | `check-commands.json`: `targeted` |
| `drizzle` | `drizzle-migrations` | `change-commands.json`: `generate` |
| `postgresql` | `postgresql-changes` | none |
| `redis` | `redis-client` | none |

The roles and paths of each role note, as its front matter sets them:

| Role note | Roles | Paths |
|---|---|---|
| `typescript-code` | developer, debugger, check-writer, reviewers | `**/*.ts`, `**/*.tsx`, `**/tsconfig*.json` |
| `react-components` | developer, debugger, check-writer, reviewers | `**/*.tsx`, `**/*.jsx`, `**/components/**`, `**/hooks/**`, `**/use*.ts` |
| `nextjs-code` | developer, debugger, check-writer, reviewers | `**/app/**`, `**/actions/**`, `**/proxy.ts`, `**/middleware.ts`, `**/next.config.*` |
| `nextjs-build-plan` | planner | `**/app/**`, `**/package.json`, `**/next.config.*` |
| `nextjs-exploring` | explorer | `**/package.json`, `**/next.config.*` |
| `pnpm-packages` | developer, debugger, planner, reviewers | `**/package.json`, `**/pnpm-lock.yaml`, `**/pnpm-workspace.yaml` |
| `vitest-tests` | developer, debugger, check-writer, reviewers | `**/*.test.ts`, `**/*.test.tsx`, `**/vitest.config.*` |
| `playwright-tests` | developer, debugger, check-writer, reviewers | `**/*.spec.ts`, `**/e2e/**`, `**/playwright.config.*` |
| `drizzle-migrations` | developer, debugger, planner, reviewers | `**/drizzle.config.*`, `**/drizzle/**`, `**/db/schema.ts`, `**/db/schema/**` |
| `postgresql-changes` | developer, debugger, planner, reviewers | `**/*.sql`, `**/migrations/**`, `**/db/**` |
| `redis-client` | developer, debugger, reviewers | `**/redis*.*`, `**/redis/**`, `**/*-redis.*` |

A role note matches on paths alone, as "Role notes" lists: `redis-client` reaches a file
named after Redis, such as `lib/redis.ts`, and not every file that imports a Redis client.
The role `reviewers` is a group, so the notes for it reach each member that a change
starts, `data-reviewer` included. The software stack binds `explorer`, `developer` and
`debugger`, and `software-factory` provides `planner`, `check-writer` and `reviewers`, so
each role of a note has an agent. A start gets at most 3 role notes, in the order of
`role-notes.json`. qory writes that file by layer, the modules of the repository before
those of the base stack, then in the order that the repository's `qory.yaml` lists its
modules, then by the name of the note. So list the most specific module first: with
`nextjs`, `react`, `typescript` and `vitest` in that order, a developer start for
`app/orders/page.test.tsx` gets `nextjs-code`, `react-components` and `typescript-code`, and
lists `vitest-tests` as left out.

The agents that get these notes run only the commands that their files allow: the checks of
the checks script, and for the developer and the debugger the change commands of the
modules. So `pnpm-packages` says that they add a dependency with
`checks.cjs command add <package>`, and `drizzle-migrations` that they write a migration
with `checks.cjs command generate`. A note also lists which files change together, such as
`package.json` with `pnpm-lock.yaml`.

`nextjs-reviewer` has the form of `data-reviewer`: the tools Read, Grep, Glob, Skill and
Write with the exception line of a reviewer, the tier `thinking`, the sections Guardrails,
Stop conditions and Expected output, and the report of `reviewing-changes`. Its skill
`checking-nextjs` reports, each with a proof: a secret in the code that reaches the
browser, a Server Action or route handler with no validation of its input or no check of
the session, data of one user in a cached route, a proxy matcher that skips a protected
path, and a render that differs between the server and the browser. Its paths are those of
`nextjs-code`, and `**/env.ts`. `nextjs` declares
`provides: {agents: {reviewers: [nextjs-reviewer]}}`, so a compose with the module has 7
members of `agents/reviewers`. The `settings/claude/settings.json` of `nextjs` allows
`Skill(harness:checking-nextjs)` and `Agent(harness:nextjs-reviewer)`.

The check commands of the four modules have one set of rows per package manager: pnpm,
with `when: ["pnpm-lock.yaml"]` and the prefix
`pnpm --config.verify-deps-before-run=false exec`; npm, with `when: ["package-lock.json"]`
and `npx`; and Yarn, with `when: ["yarn.lock"]` and `yarn`. The option keeps `pnpm exec`
from installing packages before the tool runs: pnpm 11 does that by default when
`node_modules` does not match `pnpm-lock.yaml`, and pnpm 10 when the repository sets
`verifyDepsBeforeRun`. It stands before `exec`, because pnpm passes each word after `exec`
to the tool. The `playwright` rows set two variables before the prefix, such as
`PLAYWRIGHT_JUNIT_OUTPUT_FILE=<file> <pnpm> playwright test`. The table shows the pnpm rows, with `<pnpm>` for that prefix:

| Module | Kind | Command |
|---|---|---|
| `typescript` | `types` | `<pnpm> tsc --noEmit` |
| `typescript` | `lint` | `<pnpm> eslint .`, only when `eslint.config.*` or `.eslintrc.*` is at the top of the checkout too |
| `nextjs` | `build` | `<pnpm> next build` |
| `nextjs` | `serve` | `<pnpm> next dev`, with the address `http://localhost:3000` |
| `vitest` | `targeted`, `full` | `<pnpm> vitest run --reporter=default --reporter=junit --outputFile.junit=node_modules/.cache/qory/junit.xml` |
| `playwright` | `targeted` | `PLAYWRIGHT_JUNIT_OUTPUT_FILE=node_modules/.cache/qory/playwright-junit.xml PLAYWRIGHT_JUNIT_OUTPUT_NAME=node_modules/.cache/qory/playwright-junit.xml <pnpm> playwright test --reporter=list,junit --output=node_modules/.cache/qory/playwright {path}` |

In each file, the rows of one kind come in the order pnpm, npm, Yarn, and only the first row
whose `when` applies counts. So a checkout that tracks two lockfiles, such as
`pnpm-lock.yaml` and `package-lock.json`, gets the pnpm rows, and one with
`package-lock.json` and `yarn.lock` gets the npm rows. A checkout with no lockfile at the
top gets no row of these modules. The rows run at the top of the checkout, so Playwright and
Vitest read no config in a subfolder, such as `apps/web/playwright.config.ts`.

The rows of `vitest` have the result file `node_modules/.cache/qory/junit.xml` in the format
`junit`, because `vitest run` writes no JUnit file unless the command asks for one. A
`targeted` row has no placeholder, so the runs add the paths of the test files at the end of
the command. Its `tests` are `**/*.test.ts` and `**/*.test.tsx`: a `*.spec.ts` file, which
the `playwright-tests` note covers, matches no `targeted` row of `vitest`.

The `targeted` rows of `playwright` run `playwright test` with the paths in place of
`{path}`. Their `tests` are `**/*.spec.ts`, `**/*.spec.js` and `**/*.spec.mjs`, so no file
matches the `tests` of both `vitest` and `playwright`. A build plan has a `targeted` row per
test tool, so a repository with both modules gets both rows, and `qory.yaml` needs no pick.
The command sets the reporters and the result file, so the project needs no change to
`playwright.config.*`:

- `--reporter=list,junit` replaces the reporters of the config for this run: `list` prints
  each test to the output, and `junit` writes JUnit XML.
- `PLAYWRIGHT_JUNIT_OUTPUT_FILE` and `PLAYWRIGHT_JUNIT_OUTPUT_NAME` both set the result
  file, `node_modules/.cache/qory/playwright-junit.xml`, relative to the folder that the
  command runs in, the top of the checkout. Playwright 1.44.0 and later read
  `PLAYWRIGHT_JUNIT_OUTPUT_FILE`, and earlier versions `PLAYWRIGHT_JUNIT_OUTPUT_NAME`, as
  the source of versions 1.30.0 to 1.64.0 shows. Without either, the `junit` reporter
  prints the XML to the output and writes no file.
- `--output=node_modules/.cache/qory/playwright` puts the traces and screenshots of failed
  tests there, in place of `test-results/` beside the config, so a run adds no untracked
  `test-results/` folder to the checkout.

The rows of `playwright` have these limits:

- Playwright has no `full` row: `full` runs Vitest only, and a second module that offered
  `full` would need a pick in `qory.yaml` in each repository with both.
- A repository whose Vitest tests are named `*.spec.ts` gets them run by the `playwright`
  row, and one whose Playwright tests are named `*.test.ts` gets them run by the `vitest`
  row. Rename such files to fit the `tests` of their tool.
- Playwright reads each path after `playwright test` as a regular expression that it
  searches in the full path of each test file, case-insensitive, so `e2e/orders.spec.ts`
  also runs `web/e2e/orders.spec.ts` when the config finds both. A path with a character
  that a regular expression reads in another way, such as `+`, matches no file:
  `e2e/a+b.spec.ts` finds no test, and the run is red.
- A test that `test.skip` or `test.fixme` skips makes the `targeted` run red, as any skipped
  test does.
- The JUnit XML of Playwright has no `file` attribute on a testcase. The `classname` is the
  path of the test file relative to the `testDir` of the config, such as
  `orders/list.spec.ts` for `e2e/orders/list.spec.ts` with `testDir: './e2e'`. So a failed
  test of a `targeted` run does not run once more alone, as `run targeted` does for a tool
  that writes the attribute.

`pnpm` offers two change commands and `drizzle` one, as "Change commands" describes, for a
checkout that tracks `pnpm-lock.yaml`:

| Module | Name | `when` | Command | Arguments | `writes` |
|---|---|---|---|---|---|
| `pnpm` | `add` | `pnpm-lock.yaml` | `pnpm add` | 1 to 5 packages | `package.json`, `**/package.json`, `pnpm-lock.yaml` |
| `pnpm` | `update` | `pnpm-lock.yaml` | `pnpm update` | 0 to 5 packages | `package.json`, `**/package.json`, `pnpm-lock.yaml` |
| `drizzle` | `generate` | `pnpm-lock.yaml`, `drizzle.config.*` | `pnpm --config.verify-deps-before-run=false exec drizzle-kit generate` | none | `drizzle/**` |

- pnpm keeps its store in `/tmp/pnpm-store`. The `env` of the `pnpm` module sets that
  folder for the set-up container of a run and for the session, under two names:
  `npm_config_store_dir`, which pnpm 10 reads, and `pnpm_config_store_dir`, which pnpm 11
  reads. So the store never lands in the checkout. Without the variables, when the
  checkout is on another disk than the home folder, such as a mount, pnpm puts the store
  in `.pnpm-store` at the top of the checkout.
- With `wall.setup` outside, the default, the set-up and the session run in separate
  containers, so the `/tmp/pnpm-store` of the session starts empty, and the first `add` or `update` of a session downloads its
  packages again through the proxy. That is intended: do not share the folder between the
  two containers.
- A step container gets no variable of a module, so pnpm keeps its default store in the
  clone of the step, which qory removes after the step. That is harmless: the step's store
  never meets the store of the session.
- npm and npx read `npm_config_store_dir` too, and warn about an unknown setting
  `store-dir`. The warning is harmless.
- An argument of `add` or `update` is the name of a package of the registry, with an
  optional `@` and a version or a range with no space, such as `^1.2` or `>=1.2`, or a
  tag: `react`, `next@16.5.0`, `@types/node@^22`, `zod@latest`. `update` with no argument updates every package within the ranges of
  `package.json`. The pattern refuses a
  URL, a git address such as `user/repo`, a path, a tarball such as `pkg.tgz`, and each
  `:`, so `file:`, `link:`, `workspace:` and an alias with `npm:` too. A name has
  lower-case letters, digits, `.`, `_` and `-`, and an argument has at most 250
  characters.
- The guard denies `pnpm add`, `pnpm install` and `pnpm i` run directly, by the spellings
  `add`, `install` and `i`, `pnpm update`, `pnpm up` and `pnpm upgrade`, by the spellings
  `update`, `up` and `upgrade`, and `drizzle-kit generate` run through pnpm, by the spellings
  `exec drizzle-kit generate` and `drizzle-kit generate`. The guard reads the words right
  after `pnpm`, its options and the values that may follow them, so it also denies a plain
  `pnpm install` and `pnpm --filter web add x`, `pnpm -C dir add x` or
  `pnpm --dir . add x`, but not `pnpm exec playwright install`.
- `add` and `update` run at the top of the checkout. In a workspace whose
  `pnpm-workspace.yaml` lists two or more package globs, `command add` stops with
  `ERR_PNPM_ADDING_TO_ROOT`, so a dependency of one package of the workspace cannot be
  added through the command. The note `pnpm-packages` tells the developer and the
  debugger to report such a step as blocked, and to run no `pnpm --filter`.
- The egress of `pnpm` opens the registry to every program of the session, so
  `npx <package>`, `pnpm dlx <package>`, `npm install <package>` and `yarn add <package>`
  download packages of the registry inside the wall too, and the guard does not stop
  them. The wall and its proxy are the limit.
- The rows run only with pnpm: npm and Yarn have no change command.

`surface-rules.json` of `nextjs` maps `**/app/**/route.<ext>`, `pages/api/**` and
`src/pages/api/**` to `program-interface`, then `**/app/**/<name>.<ext>` to
`browser-screens` for each `<name>` of `page`, `layout`, `loading`, `error`, `not-found`
and `template`, then `pages/**` and `src/pages/**` to `browser-screens`. `<ext>` is `tsx`,
`jsx`, `ts` or `js`, written out one row each, so the file has 32 rows. Next.js reads pages
only from `pages/` and `src/pages/` at the top of the app, so a folder named `pages`
elsewhere, such as `e2e/pages/`, is unknown. The file lists `browser-screens` under
`screens`. A change to `app/orders/route.ts` alone reaches `program-interface`, and a change
to `components/AddressField.tsx` alone is unknown.

`scripts/check.sh` checks each `check-commands.json` of a module against its schema, and
runs `scripts/technology-modules.test.js`. The test checks the manifests and the exports,
the data files against their schemas, `change-commands.json` included, that no test file of
a usual layout, such as `e2e/orders.spec.ts` or `src/lib/total.test.ts`, matches the `tests`
of both `vitest` and `playwright`, the example report of
`nextjs-reviewer` against qory's review report schema, and a compose of the nine modules
with the `software` stack: 7 members of `agents/reviewers`, 11 rows of `role-notes.json`,
the two store variables of `pnpm` as defaults of the Claude Code launch, the role notes
that sample files get, the lines of the verbs `commands`, `surfaces` and
`command`, with a stand-in for `pnpm`, the arguments that the pattern of `add` and `update`
takes and the ones it does not, and the commands that the guard denies, such as
`pnpm --filter web add x`, and those it lets through.

## The harness-authoring module

The `authoring` stack composes the `harness-authoring` module and, from the `core` module,
only `simple-communication`, because the stack lists
`only: {skills: [simple-communication]}`. No run composes this stack, and the `core` and
`software` stacks do not list its entries.

- `writing-agents` and `writing-skills` contain templates as fenced blocks in `SKILL.md`,
  and `writing-skills` has a template of a workflow's skill. A template shows a reference as
  `<skill reference>`, because the compose stops on a reference to a name that no module
  ships.
- `harness-reviewer` judges a change for what the script cannot: scope, least privilege,
  descriptions, whether each stated moment is the true moment, role or identity text in a
  skill, a workflow's skill that does a task itself, and text that assumes code in `core`.

To compose the stack in this repository, leave `qory.yaml` as it is and run:

```sh
qory harness compose --runtime <runtime> -f stacks/authoring/qory-stack.yaml
```

A repository that writes a harness extends the stack: write `stack: authoring` in the
`extends` block of its `qory.yaml`.

## What the script checks

`scripts/check.sh` exists only in the harness repository. It runs these rules on the files
of `modules/`. It also runs each rule on a bad file in a temporary directory, and fails if
the rule passes on that file.

1. An agent has the sections `## Guardrails`, `## Stop conditions` and `## Expected output`,
   outside its code fences and front matter.
2. An agent has a `tools` key, because an agent with no `tools` key gets every tool. The key
   lists Bash, Edit, Write, WebFetch or WebSearch only with an exception for that tool, a
   line in the agent's body outside a code fence: `Tool exception: Bash, because <reason>`.
   No agent lists `Agent`, `NotebookEdit` or `MultiEdit`, with or without an exception. A
   `*-reviewer` agent, `code-explorer` or `shape-planner` lists only Read, Grep, Glob and
   Skill. A `*-reviewer` agent also lists Write when the body has the line `Tool exception:
   Write, because it writes the one report file of a review round.`, exactly, outside a code
   fence, and no other tool: the reviewers of a change, the reviewers of Verify
   (`tamper-reviewer` and `verification-reviewer`), `check-reviewer` and `plan-reviewer` do.
   An agent that lists Write has a `name` in its front matter that equals its file name
   without `.md`.
   On Claude Code's native build, a `tools` key that lists Bash removes Grep and Glob, so an
   exception for Bash also drops those two tools or states how the agent searches.
   `designer`'s exception for Bash states `pack-mockups.cjs` and `render-mockups.cjs`, and
   the settings of `software-factory` allow Bash only for those scripts and deny `Edit`
   under `mockup-draft/` and `mockup-render/`. The settings of `core` allow Bash only for
   `versions.cjs` and `checks.cjs`, the versions and checks scripts of `running-a-workflow`.
3. An agent's `model` key, when the front matter has one, is a tier: `${qory:light}`,
   `${qory:balanced}` or `${qory:thinking}`, in quotes or not. A model id, another name and
   any other value fail. The tier is the one that the tier table of the section "Agents"
   lists for the agent's file name, without `.md`: another tier fails, a listed agent with
   no `model` key fails, and an agent that the table does not list has no `model` key. The
   rule reads the table, the one with the header `| Tier | Agents |`, from
   `docs/modules.md`. A name in a row comes before a pattern such as `*-reviewer`, and a
   pattern gives no tier to a name that a row of that tier lists after "except". Each row
   has the tier `light`, `balanced` or `thinking` in code font, and only names and patterns
   in code font, joined by ",", "and", "every" and "except". A name is listed under one
   tier, and no row of that tier excepts it. A row with a pattern lists after "except" each
   name of a row of another tier that the pattern matches, and two patterns in rows of
   different tiers match no common name. The first line of the message is the fix: the line
   to write, or the removal of the key.
4. A list item outside a code fence that starts with a reference to a skill, such as
   `- ${qory:skills/<name>}`, states its moment. The marker of the item is `-`, `*`, `+` or
   a number, and the reference may be in a code span or bold. After the reference, and after
   further references joined by `, with`, `or`, `and`, `, or`, `, and` or a comma, a comma
   or a colon may come, and then the moment, in any case. The moment is `first`, `next` or
   `last` with a comma or a colon after it, or `before`, `after`, `when`, `while`, `once`,
   `only when`, `at the start` or `in step` with further words after it.
5. An agent, or a text file under a skill, contains no banned word. Matched by case: `PRD`.
   Matched in any case: `whitelist`, `blacklist`, `graylist`, `greylist`, `master`, `slave`,
   `sanity check`, `sanity-check`, `dummy`, `grandfathered`, `crippled`, `lame` and `gimpy`.
   The three lists also match with a hyphen, and with `-s`, `-ed` or `-ing`. `master`,
   `slave` and `sanity check` also match with `-s`, and `dummy` as `dummies`. The folder
   `modules/core/skills/simple-communication/references/` is left out, because its word list
   contains these words as examples.
6. Each skill and agent of the `core`, `software-factory` and `browser-screens` modules has
   its allow rule, `Skill(harness:<name>)` or `Agent(harness:<name>)`, in
   `modules/core/settings/claude/settings.json`,
   `modules/software-factory/settings/claude/settings.json` or
   `modules/browser-screens/settings/claude/settings.json`, and in the settings composed
   for the `software` stack on `claude`. No rule is in both allow and deny, and each such
   rule under allow is for a skill or an agent that exists under `modules/`. The rule checks
   that the settings match the entries: a skill with an `allowed-tools` key needs its allow
   rule, and the list stays complete. In a test on Claude Code 2.1.316 under `dontAsk`, with
   a scripted API and no real model, a skill with no such key loaded with no allow rule, and
   a skill with the key was denied. No skill here has the key. In the same kind of test on
   Claude Code 2.1.332, an agent with no allow rule started, and an agent with a deny rule
   was denied. To keep the list complete, `scripts/demo-scripts.test.js` checks each
   stack under `stacks/` that has roles: a stack that binds a role or has a module that
   provides one. For each such stack, the settings composed on `claude` allow each agent
   that a role names in its `roles.json`, of a single or a group role. A stack or a module
   added later is checked too. The settings of `software-factory` set
   `env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` to `"1"`, and the compose report has that
   variable with the value `1` under `launch_env.claude`. At qory `0e02282`, `dontAsk` and
   these rules reach only Claude Code. A Codex home has no allow list, and qory places every
   composed skill under `skills/` in the home (`internal/render/codex/codex.go` and
   `internal/render/address.go`). For Codex, the script checks the entries instead:
   `harness compose --dry-run --runtime codex` for the `software` stack lists every skill
   and agent of `core`, `software-factory` and `browser-screens` (`ENTRY`, `VISUALS_ENTRY`,
   `SOFTWARE_ENTRY`,
   `CORE_ENTRIES` and `SOFTWARE_ENTRIES` in `scripts/check.sh`), and no entry of
   `AUTHORING_ENTRIES`. A compose for Codex also writes the `Stop` hook and the `PreToolUse`
   and `PreModelRequest` hooks of the tool guard into `config.toml`, which the script
   checks. For both the `core` and the `software` stack, the script checks that the three
   hooks are there and that `config.toml` has `web_search = "disabled"`, which qory at
   `a5ad28c` writes. The Claude settings composed for the `core` and `software` stacks
   have the `Stop` hook, the `PreToolUse` and `PostToolBatch` hooks of the tool guard, the
   six deny rules of `.reports/` and the three allow rules of `running-a-workflow` from the
   settings of `core`: its skill, and its versions and checks scripts.
7. Each workflow under a stack's `workflows` key has a skill `workflow-<name>`, and a skill
   with the plain name does not count. Each `workflow-*` skill is a workflow of a stack, and
   the `name` in its front matter equals its folder name, because qory reads no skill front
   matter.
8. A `workflow-*` skill orchestrates: it refers to no skill except `run-artifacts`,
   `running-a-*` and `workflow-*` skills, has no sentence outside a code fence that
   contains the name of another skill of `modules/`, starts at least one agent with a
   reference in the text of its `SKILL.md`, outside a code fence, and contains, on one line,
   the sentence "This workflow requires subagents." A one-word name counts only in a code
   span or next to the word "skill", and `workflow-implement-changes` may name the skill
   `scripting-demos` of the optional module `browser-screens`, because a reference to it
   would fail the compose of a stack without that module. A `running-a-*` skill, such as
   `running-a-workflow`,
   refers to no skill except `run-artifacts`, has no skill name with a hyphen outside a code
   fence except `run-artifacts` and `running-a-*`, and no agent loads it. The rule reads the
   skill, and checks no runtime.
9. The testdata in `modules/software-factory/testdata/` passes the push program of each
   type, `scripts/push-check.cjs push` of `core` for `questions` and `review-comments` and
   `workflow-checks.cjs push` of `software-factory` for the other five, in a copy that has
   version 1 of the acceptance criteria and the questions. The questions also pass in a copy
   whose version 1 has only `q1`, `q2` and `q4`, so that the limits of new questions run on
   the others. `scripts/checks.test.js` also checks that each note of `notes.json` has
   `null` or a version id of `index.json`.
10. Each citation `<skill> (SKILL.md:<from>-<to>: "<quote>")` in a checks script, each
    `.cjs` file of a `running-a-*workflow` skill, names a skill under `modules/`, each range
    lies inside that skill's `SKILL.md`, and the quote is in one of the ranges. The rule
    joins the lines of a range with single spaces, so a quote may cross a line break. A
    citation with no quote fails the rule, and so does each `(SKILL.md:` that is no whole
    citation on one line.
11. No file of `modules/core`, except those of the skill `simple-communication`, contains a
    word of software work, in any case, as a whole word: `software`, also in
    `software-factory`; `repository`, `repositories`, `repo` and `repos`; `git` and
    `GitHub`; `commit`, `commits`, `committed` and `committing`; `diff`, `diffs` and
    `diffing`; `branch`, `branches` and `branching`; `pull request`, `pull-request`,
    `pull_request` and their plurals; `test`, `tests`, `tested` and `testing`; `criterion`
    and `criteria`; `spec`, `specs`, `specification` and `specifications`; `codebase`,
    `codebases` and `source code`; `deploy`, `deploys`, `deployed`, `deploying`,
    `deployment` and `deployments`. `PR` and `PRs` count only in upper case. `.test(`, a
    method of a regular expression in JavaScript, does not count, and nor does `.git`, the
    folder name, with the dot directly before it. `test`, `commit` and `deploy` have plain
    senses too, and core uses a plain word, such as check, record or send, in their place.
    The one file `modules/core/hooks/tool-guard.cjs` may contain `git` and `diff`, because
    it lists the read commands that a reviewer session may run; no other word of the list
    and no other file passes.
    Words that core needs in a sense outside software work stay off the list: `code`,
    `merge`, `database`, `API`, `wireframe`, `mockup`, `ticket` and `build`.
    `checkout` and `bug` stay off too, because customer care uses them for a shop's checkout
    and a fault that a customer reports. `scripts/check.sh` states the reason for each word
    above `CORE_WORDS`. `simple-communication` is exempt, because it holds the writing rules
    for every kind of text, including commit messages and pull requests. No file of it
    contains `software-factory`.
12. No file under `modules/` ends in `.js`. The finding of each file starts with its fix,
    "Rename <path> to .cjs.", and the reason follows: a module's scripts must load as
    CommonJS in a repository whose `package.json` sets `"type": "module"`.
13. For each workflow of a stack with a `review_group`, each `-reviewer` agent that its
    skill `workflow-<name>` starts as `${qory:agents/<agent>}` is a member of that group,
    and each member of a group under `provides.agents` of a module is an agent file of a
    module. qory expects a report from each member and only from a member, also from a
    member that no module defines. `scripts/review-groups.cjs` prints a finding that starts
    with its fix, such as "Add b-reviewer to the group grp, or start no b-reviewer in
    workflow-flow".
14. No agent reaches a skill `running-a-*` or `workflow-*`: not by a reference
    `${qory:skills/<name>}` in its file, and not through the references of a skill that it
    reaches, in any Markdown file of that skill's folder. qory is to compose the session of
    a hook's agent with that agent and the skills it reaches, and with no workflow skill.
    `scripts/agent-reach.cjs` prints a finding that starts with its fix and shows the way
    from the agent to the skill, such as "Remove ${qory:skills/workflow-flow} from
    modules/m/skills/s1/references/more.md: agent a reaches it through a > s1 >
    workflow-flow".
15. Each text file of the repository whose first line is `---`, in every module and folder,
    has front matter that the rule reads as strict YAML reads it, as GitHub does. A plain
    value, of a key or of a list item, has no `: `, no `:` and a tab, and no ` #` in it, no
    `:` at its end, and does not start with `*`, `@`, `%`, a backtick, `,`, `]`, `}`, or
    `-`, `?` or `:` and a space. A quoted value has no text after its closing quote, also
    when it spans lines, and a block scalar header has only `|` or `>`, `-` or `+`, a digit
    and a comment. The rule reads an anchor or a tag before the value, and skips the lines
    of a block scalar, a flow value such as `paths: [...]` and a comment. It skips a folder
    below the root with a `.git` entry, which is another checkout such as a worktree, and a
    file with a NUL byte. Each finding is "Quote <key> in <path>.", and one line after the
    findings states the reason and how to escape `"` and `\` in double quotes.

Rules 4, 6, 7, 8 and 14 read a `SKILL.md` at any depth under `skills/`, except one below a
directory that has a `SKILL.md`, which is a file of that skill. Rule 5 reads every text file
there. Rules 1 to 4, rule 8 and rule 15 read a file that starts with a UTF-8 byte order
mark as they read the same file without it.

The script also checks that the compose of the `software` stack writes `roles.json` with
six members of `agents/reviewers`: `code-reviewer`, `test-reviewer` and
`acceptance-reviewer` with no `paths`, then `security-reviewer`, `data-reviewer` and
`failure-reviewer`, each with `paths`.

The script also checks that `roles.json` of the `software` stack has `tamper-reviewer` and
`verification-reviewer` as the members of the group role that `review_group` of the stack
entry `review-verification` is set to, `agents/verify-reviewers`, with no `paths`, and still
has those six members of `agents/reviewers`.

The script also checks that each agent of `software-factory` whose description contains "as
an agent of the review-verification session" is a member of that group in
`qory-module.yaml`, and that the group has no other member. The check reads the group
name from `review_group` of the stack entry `review-verification`.

The script also runs `scripts/pack-mockups.test.js`, `scripts/render-mockups.test.js`,
`scripts/versions.test.js`, `scripts/checks.test.js`, `scripts/tool-guard.test.js`,
`scripts/runtime-adapters.test.js`, `scripts/preflight.test.js` and rule 9 with `node`, and
exits 1 at its start with an instruction to install `node` when `node` is missing. Only the
tests of `scripts/preflight.test.js` that open a page start a browser, and they skip when
the machine has none. The tests of a film also need `ffmpeg` and `ffprobe`, and skip without
them.

Before its first `qory` call, the script runs `node scripts/hook-commands.js`. It reads the
hook commands of each settings fragment `settings/<runtime>/<file>` of every module: a file
whose name ends in `.toml` as TOML, any other file as JSON. On 2026-11-26 the fragments of
`core` have 13 commands: 3 for Claude Code, 3 for Codex, 2 for Copilot CLI, 3 for Cursor and
2 for Gemini CLI. A file whose name starts with a dot is skipped, and a file or folder that
is no JSON or TOML file of hooks is a finding. Each command must pass `sh -n`, `bash -n`
and `shellcheck -s sh`. A command of a runtime whose runtime adapter
`hooks/runtime-<runtime>.cjs` has `hookShell` set to `bash` must also pass
`shellcheck -s bash`: Gemini CLI starts a hook through `bash -c`. Each file of the
`hooks/` folder of each module must pass `node --check`, and each file that a command runs
must exist in one of those folders. Without `shellcheck` on the `PATH`, the
step prints a line that starts with `SKIP` and runs the other checks. When the variable `CI`
is set, as on GitHub Actions, a missing `shellcheck` fails the step.
`scripts/hook-commands.test.js` runs the step on a command with an unquoted variable and on
a hook file with a syntax error.
