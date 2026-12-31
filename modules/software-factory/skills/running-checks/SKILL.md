---
name: running-checks
description: Load before you run a check of code or a locked check, check the write scope of a step, freeze a step, read the diff of a change, probe a planted fault, prove the commits of a fast-track change, revert an attempt, check the dev container before the first demo of the app, or add a package, generate a file or make a file from another one with the change command of a module, in the main session of a Build or Verify workflow or in an agent that changes or reviews code. Contains the verbs run, scope, freeze, diff, probe, prove, revert-attempt, preflight and command of the checks script, when each runs, what counts as red, and the time limits.
---

# Running checks

The checks script of `running-a-workflow`, `checks.cjs`, runs every check of code. Run no
test, linter or build command in another way. `<skill folder>` is the folder of the skill
`running-a-workflow`, not the folder of this skill: put `running-a-workflow` in place of the
last name of the folder that your runtime states for this skill. Run the script as the
section "Checks" of `running-a-workflow` describes, with these forms:

```
<skill folder>/checks.cjs run targeted ['<path>'... | --row <n>]
    [--inputs <path> [--folder <name>]] [--artifacts <folder>] [--start]
    [--failed '<path>']...
<skill folder>/checks.cjs run lint [--inputs <path> [--folder <name>]]
    [--artifacts <folder>] [--start]
<skill folder>/checks.cjs run types [--inputs <path> [--folder <name>]]
    [--artifacts <folder>] [--start]
<skill folder>/checks.cjs run build [--inputs <path> [--folder <name>]]
    [--artifacts <folder>] [--start]
<skill folder>/checks.cjs run locked [<criterion>...] [--inputs <path>]
    [--artifacts <folder>]
<skill folder>/checks.cjs scope <step> | --plan [--base <commit>]
    [--inputs <path> [--folder <name>]] [--artifacts <folder>]
<skill folder>/checks.cjs freeze <step> | --plan [--base <commit>]
    [--inputs <path> [--folder <name>]] [--artifacts <folder>]
<skill folder>/checks.cjs diff --from <commit> [--folder <name>]
<skill folder>/checks.cjs probe <patch> targeted <path>
    [--inputs <path> [--folder <name>]] [--artifacts <folder>]
<skill folder>/checks.cjs prove --inputs <path> [--base <commit>] [--artifacts <folder>]
<skill folder>/checks.cjs revert-attempt --base <commit>
    | --inputs <path> [--folder <name>] [--due]
<skill folder>/checks.cjs preflight [--inputs <path>] [--artifacts <folder>]
<skill folder>/checks.cjs film result <id>
<skill folder>/checks.cjs demo run <id> [--inputs <path>] [--artifacts <folder>]
<skill folder>/checks.cjs command <name> [<argument>...] --inputs <path> [--folder <name>]
    [--in <path>]
<skill folder>/checks.cjs undo --find <text> [--folder <name or clone>]
<skill folder>/checks.cjs undo <commit>... --check [--folder <name or clone>]
<skill folder>/checks.cjs undo <commit>... --inputs <path> [--folder <name>]
<skill folder>/checks.cjs undo <commit>... --compare --inputs <path> [--folder <name>]
```

In a run, the prompt contains the path of the run's inputs, a file that ends in
`/in/inputs.json`. Pass that path as `--inputs <path>` to each call of `run`, `scope`,
`freeze`, `probe`, `preflight`, `film pages`, `demo run` and `command`. In a run, give no
`--artifacts` and no `--base`: the inputs hold the build plans and the start commit.
`run locked` reads only `$QORY_HARNESS_HOME/inputs.json`: give it no `--inputs`, or that
file. `--plan` checks against the Files of every deliverable.

`<step>` is the id of a step of the build ledger that changes files: `deliverable:d-<N>`,
`fix:f<N>`, `fix:p<N>`, `checks`, or `small-change` on the fast track. `<commit>` is a full
commit id. Run each verb as the user that owns the checkout, and as the only command of its
Bash call. Each verb prints each finding as a line with its fix, then one line that states
what it did. `run` and `probe` exit with 0 when their checks gave a result, red or green: the
last line says which. The last line of a `run` says red with `: red`, or for `run locked` with
a count of red other than 0. A `run` whose last line is "Ran no check, so nothing passed or
failed." also exits with 0: no check ran, so it is never green. `run` and `probe` exit with 1
only when a check gave no result, such as a missing tool, a time-out, no result file, zero
tests, a new skipped test with no failed test, or a changed locked file. `scope <step>` and `freeze
<step>` exit with 0 also with findings: their last line then starts with "Checked" or "Froze
nothing". `demo run` exits with 0 also when the script failed: its last line then says "it
failed in". `prove` exits with 0 when its first line starts with "Commit the change of the
fast track". The other verbs, `--plan` included, exit with 0 when the check passed, and with
1 when it is red or found something.
Each verb exits with 2 for wrong arguments, and with 3 when an input is missing. While the
step `checks` of the build ledger runs, the last line of a `run targeted` of one path on the
start commit ends with "The check failed a test, as a new check must before the build." when
its check failed a test, with no skipped test, time-out or other fault, and no failed test in
another file that the result file names. A failed test whose file the result file does not
name counts only when a word of the command is the path of the check. A green run there ends
with "A new check must fail a test before the build."

## When each check runs

1. In a Build workflow, the session runs `preflight` right before a scenario script runs
   for the first time. In Verify, the step `film` films the scenarios before the session.
2. The agent that changes code runs `run targeted` with the paths of the test files of its
   change, after each change, until they are green. For a dependency update, give a few test
   files that cover the change, not all.
3. After each agent of a step, the session runs `scope <step>`, then `run lint`,
   `run types`, `run build` and `run targeted`, then `freeze <step>`.
4. The session runs a red check once more with `--start`, on the start commit, when its
   output says that a variable is not set, or when it is a test of a touched file.
5. A reviewer runs `diff --from <commit>`, with the commit that the session passes, and
   reads the file whose path the line prints.
6. `probe <patch> targeted <path>` proves a planted fault, with the patch in a file in the
   artifact folder. A review session runs no `probe` and no `run` but `run locked`.
7. In Build, the session runs `run locked`, as an early warning.

In Build, a last line of any kind of `run` that starts with "Did not run", such as "Did not run
lint again on <commit>: it was green at 22:07, and no file changed since.", counts as green, and
"Ran no check, so nothing passed or failed." does not.

The targeted commands come from the newest version of `build-plan` that qory pulled at the
start of the run. `run lint`, `run types` and `run build` run the command that `commands` of
the repository's `qory.yaml` sets for the kind, which qory passes in `inputs.json`. With
`--folder <name>`, `run`, `scope`, `freeze`, `probe` and `diff` work in
`.qory/change-requests/<name>`, with the rows of `## Commands in <name>`, the commands of that
folder and the Files that start with `<name>: `. Run them from the working folder. On the
fast track and with no build plan, `run targeted` with no path runs the `test` command once,
with no rerun: its exit status is the result. With no `test` command, it is red in a kind with
`needs_tests` in `short-path.json`. On the fast track, `--row <n>` counts the
`targeted` rows of the approved proposal.

In a session with a Docker daemon (Implement plan, Resolve conflicts, Fix failed checks),
with a `serve` row and an App address in the build plan, `run targeted` starts the app in the
top folder of the checkout before the checks, also with `--folder`, and stops it after; an
app that already answers at the address is used and left running. A session with no daemon
starts no app. Each check gets `QORY_APP_ADDRESS`, the App address's host and port as
`http://<host>:<port>/`. When the app does not start, no check runs and `run` exits 3 with
the cause; its output is in `.reports/preflight/serve.log` of the artifact folder.

## The locked checks

`run locked` runs the checks of the acceptance lock that counts; with criteria, such as
`run locked ac-1 ac-2`, only those. Run a locked check only with `run locked <criterion>`.

1. Each locked file must have the SHA-256 of the lock, before and during the call, or the
   call is red and no further check runs: restore the file.
2. Each check runs once, in the top folder of its repository, with the command of its
   targeted row and the limit of the targeted checks. In a session with a Docker daemon, with
   a `serve` row in the build plan, the app runs for the checks, as for `run targeted`.
3. A check is green only when its command exits 0 and writes the Result file of its row
   anew, with 1 test or more, none skipped or failed.
4. `run locked --second-run`, which Verify runs after `run locked`, runs every locked check
   again in a copy of the checkout, with the files that the change adds, changes or deletes
   in a check folder put back as on the base commit, but for the locked files and the Files
   cells of the build plan. A check whose result differs makes its criterion not met.

You cannot change a locked check or its command: fix the code, or report to a member when
the line starts with "Report to a member". In Verify, qory runs the locked checks in step
containers before the session, and `run locked` judges their results in
`qory.step_results`. When an install fails, the line starts with "Read the install log of
ac-1": read that log in `.reports/runs/` for why. For "Make the code that the locked check
of ac-1 runs faster, or report to a member.", do that. For `Remove "out/junit.xml" from the
commit: the locked checks write it.`, do that.

Before the first check of a session, `run` runs the install command of `qory.yaml` once.
When `run` exits with 3 and its first line starts with "Report to a member that the install
command", the main session ends the run as "A failed install" of
`running-a-software-workflow` lists, and an agent reports `Blocked: the install command of
qory.yaml failed`, the developer as its stop conditions list.

In a later round of a workflow that `branch-commits.json` of `running-a-software-workflow`
lists, the checkout can have Build's commits. Then no check runs. Each `run` exits 0 with
the last line "Ran no check, so nothing passed or failed.", and its first line is for
`run targeted` "Write each check with "not_run": "branch-commits", and run none: Verify runs
each check first.", for `run locked` "Run no check on this checkout: Verify runs the locked
checks first.", and for the other kinds "Run no lint on this checkout: Verify runs the locked
checks first.". `probe`, `preflight`, `demo run` and `film` exit 3 with such a line. Follow
the line.

## The tests of the touched files

Your workflow lists the touched files. The test files of a touched file are those that test
its code, and the file itself when it is a test file. A renamed file counts at its new path,
and a deleted file has no test.

The developer runs `run build`, then `run targeted '<path>'` for each of these test files
that a `targeted` row matches, one path per call, repairs what its change, or the
merge that it resolves, made red, and reports each other red test with its last line. It
never weakens, skips or deletes a test, except one that its step deletes. Under `Checks:` it
reports one line per touched file: `- <touched file>: <those test files, or none>`.

## Preflight

`preflight` checks that the dev container has what a demo of the app needs:

1. A browser: the first that exists of `/usr/bin/chromium`, `chromium`,
   `chromium-browser`, `google-chrome`, `google-chrome-stable`, and Google Chrome and
   Chromium in `/Applications`, and that starts.
2. The app: the `serve` command of the build plan starts it in the top folder of the
   checkout, and its address returns a status below 500 within 120 seconds. The address is
   the line `App address: <url>` in `## Summary` of the build plan, with an http address
   in backticks, such as ``App address: `http://localhost:3000/` ``. The command gets no
   variable of the run's credentials and no variable that a demo script types.
3. The sign-in: the setup of each demo script that types a variable passes in the browser.
   The browser loads no page of another origin than the app's address, and opens no new
   window.

The output of the serve command is in `.reports/preflight/serve.log` of the artifact folder.
With no `serve` command in the build plan, `preflight` checks the browser alone.

When a part is missing, `preflight` exits 1. Change no code.

- When its last line starts with "The run stopped at", the browser or the tool of the demo
  surface is missing or fails, and `preflight` wrote the fix of each missing part to
  `fault.json` of the artifact folder. Run `<skill folder>/checks.cjs end <artifact folder>/
  --inputs <the file that you gave preflight>`. Then, also when `end` is refused or fails,
  write no `points.json`, run no verdict command, and end the session with that last line.
- Otherwise `preflight` writes a point `run_again` with its fix to `points.json` of the
  artifact folder for each missing part: run `check points` on `points.json`, and end the
  session.

Exit 3 means that an input is missing or the check did not finish. The line of the output
that starts with `Cause:` contains the cause, in the words of the line that stops the run,
"The run stopped at the app check, because <cause>.":

- "the build plan is missing", "the build plan has no App address", "the App address of
  the build plan has a host other than letters, digits, . and -", "no demo script exists
  for the app", "the run could not read version <N> of a demo script", "a demo script
  breaks its format rules", or "a demo script types <NAME>, which the run keeps from
  scripts": fix the input as the first line of the output states, then run `preflight`
  again. If you cannot fix it, stop the run with the line.
- "the browser check did not finish: <reason>": stop the run with the line.

## Film

Before the session of `record-demos`, the step `film` of the acceptance lock films the
scenarios against the app that qory started, and makes one film when each scenario passed.
`<skill folder>/checks.cjs film result <id>` prints what the step printed for one scenario,
and exits with its status. The files are in `<films>`, the folder `first/film/output` of
`qory.step_results`: `demo.mp4`, `demo.vtt`, and `<id>/frames/` for each scenario that passed.
A finding that ends with "Kind: outside" has a cause that no change to the repository repairs,
and "Kind: setup" one that a change repairs. Push the film once, after each review passed:

```
<qory> artifact push demo-video --name demo <films>/demo.mp4 <films>/demo.vtt
```

## Red and green

A check is green only when its result shows it. These are red:

- A targeted run with zero tests, a skipped test, or a failed test, except as "Tests that
  were skipped before" lists.
- A targeted run that writes no new result file in its Result format, at the path in the
  Result file column of the plan.
- A missing tool: the shell exits 127 or 126.
- A command that runs past its time limit, or a process of it that still runs after the
  stop.
- A command that runs out of memory, also when it exits 0.
- A lint, types or build command that exits with a status other than 0.
- A result file whose counts do not match its tests.
- A pattern in `.git/info/exclude` other than `/.qory`, `/.qory/…` or, outside a run, a
  line that `exclude_lines` of `.qory/harness-report.json` lists: remove the line that the
  finding shows.

A failed test runs once more alone before it counts as failed: by the Rerun command of its
row, or else by its file. When it passes alone, the run is green, and a line shows the file
or test to fix. `run lint`, `run types` or `run build` of a kind
that `qory.yaml` does not set runs nothing and exits 0.

### Tests that were skipped before

`run targeted` runs the files of its skipped tests once more on the start commit of the
work, or after a merge of the base, on the head of that base when the start commit is in its
history. In a session with no step, it is the commit where the branch left its base, or
after a merge of the base with conflicts, the head of that base. A test that is skipped
there too does not make the run red. The run then prints a line such as "Name these files in
your report: 31 tests are skipped, as on the start commit.", with the files below it: quote
the line and each file under `Checks:` of your report.

When every test of the run was skipped there too, the last line says ": not run". Such a run is
not green and not red: a step may end on it only with those files in the report.

In a step of Build, a comparison that did not finish, or whose run on the start commit was red,
is not made again. The run is red, with the finding "could not be compared with the start
commit" and the files. The step may end on it when the report gives the reason of each skip that
the work did not add. A new skip in an old file, or in any file when the result file names no
file for the test, is listed there too: the review of the change finds it in the diff. In a
session with no step, the next call compares again, and the run stays red until a comparison
ends.

No reason in a report excuses any other skipped test: one that the start commit does not
skip, one in a file that the result file names and the start commit does not have, or one of a
locked check, of a probe or of a new check of the step `checks` is always red.

### The packages of the start commit

A copy of the start commit gets the installed packages of the checkout. When a `run targeted`
is red there or has no result, also for skipped tests, the script makes a new copy, runs the
project's install in it and runs the tests once more. That result counts, and the last line says
"after its install". All of it is within the time limit of the check. When the last line says
"The start commit gave no answer.", the install failed or ran out of time, or that commit lacks
the test file: take the change as the cause.

### Tests that were red before the fix

Only the session of `fix-failed-checks` gives `--failed '<path>'`, once for each test file that
a CI log names as failed. The script keeps the failed and skipped tests of the session's first
call of the command, on its start commit and before any change. A test that failed or was
skipped there too does not make a later call red, and in the first call only the named files
count. The run prints the others below "Red before the fix, so these do not count:" and
"Skipped before the fix, so these do not count:".

Always red: a test whose file or name a CI log has, one in a named file, a locked check, a call
with another exit status than the first one but as many failed tests, and a call that wrote no
results, such as after a crash or at its time limit.

### Files that a check changes

A tool can change a tracked file on its own, such as a dev server that adds lines to
`AGENTS.md`. After `run`, `preflight` and `demo run`, a line names each such file:

- "Leave this file as it is: it changed during this check and was put back.": change nothing. If
  you edited the file during the check, take your edit from the folder that the line gives.
- "Look at this file: it changed during this check.": the file stays as the check left it,
  because it was changed before the check or is in the Files of the step. Keep the change if
  the step needs it, or else undo it.

`film pages` puts back each path that the app changed, a new file too, and keeps no changed
content. Its line is "Restored <n> paths that the app changed: <paths>."

### The paths of a run

`run targeted` runs each path with the `targeted` row of the plan that matches it.
With no path, each `targeted` row runs once with no path, and with `--row <n>` only the
`<n>`-th `targeted` row, counted from 1: a line `Row <n>:` shows its command. A number that
the table lacks exits 3. A path that no row matches, or that two rows match, exits 3. Only
in fix-failed-checks, a path that no row matches runs with the `targeted` line of
`checks.cjs commands` that matches it, and exits 3 with none. Give the paths of test files,
not folders. The script puts the paths in place of `{path}`, their folders in place of
`{folder}`, or else at the end of the command, in quotes when a path has a character such as
`[`, `(`, a space or `'`. Each row has the whole limit of the targeted checks. Put `{path}`
and `{folder}` in the command itself, never inside `sh -c "…"`, `$( )` or backticks: a
second shell gets the path unquoted.

Run one `run targeted` at a time in a checkout. Each run writes its record, the output of its
command and its Result file to `.reports/runs/` of the artifact folder. When a check is red,
read there why: the output, and the file that a line "Read the test results in" names.

## Time limits

Each kind of check has a time limit, in minutes: `targeted_checks` 5, `fast_checks` 10 for
lint, types and build, and `full_suite` 60 for the full suite. A repository sets others
under `command_limits_minutes` in `harness.extensions.software-factory` of its `qory.yaml`,
each from 1 to 60. The script reads them from `--inputs`; a key in the `qory.yaml` of the
checkout sets no limit.

When `run targeted` stops at its limit, run it again with fewer files. Leave out each file
that its lines list as passed. They list none when the test tool does not
show which files passed.

The two runs of `probe` share the limit of the targeted checks. When the probe exits 4 for
time, probe a test file that runs faster, or raise `command_limits_minutes.targeted_checks`.

### Tool timeouts

Give each Bash call of `run`, `probe`, `command` and `undo` the longest timeout that the tool
takes. A locked check that the call has no time left for is red: run fewer checks per call.

Run each call of `preflight`, `demo run` and `film pages` with a tool timeout of at least
600 s.

When a call returns while its command still runs, wait for the end of that command, and do
not start it again meanwhile.

## Change commands

`command <name> [<argument>...] --inputs <path>` runs a change command that a module offers,
such as the one that adds a package or generates a migration. A change command can also make
a file from another one, such as a resized image. Only the developer and the debugger run
it, and they add a package or generate a file only with this verb.

1. Give the name, such as `add`. An unknown name exits 3 and lists the names.
2. Give each argument as a separate word, with no leading `-`.
3. The command runs in the top folder of the checkout, or of the folder of
   `--folder <name>`. For a lockfile in a subfolder, add `--in <path>`, such as `--in infra`.

To move a package, run `update-<manager> <package>`, such as `update-cargo serde`. To add or
remove one, or to change its range, edit the manifest, then run `lock-<manager>`, such as
`lock-npm`. npm and yarn 1 have only `lock-<manager>`. For Go, run `lock-go` after `update-go`,
and after a change of the imports. With a committed `vendor/`, edit `go.mod` and run only
`lock-go`. The call then installs the packages, with the project's install command.

The call is red when the command exits other than 0, makes a commit, or changes a path that
the module does not list for it. Undo the change to the path in the first line, or end the
step as failed. When the second line says that the folder of that path may hold only
downloaded files, and it does, report to a member that git should ignore that folder, with
its name; change no ignore rule of the project yourself. The Files of the step list the
paths that the command changes.

## Scope

`scope <step>` compares each changed path of the checkout with the Files of the step's
deliverable in the build plan. For `fix:f<N>`, `fix:p<N>` and `--plan`, the Files of every
deliverable count; for `checks`, the Files of each deliverable whose Check is a test file. A
path in Files is a file, or a folder that ends with `/`. A path under `.qory` counts as none
unless it is in a commit. Committed paths are judged against the Files of the step, of
each deliverable before it and of each one that the session froze. `scope` changes no file:
undo a change outside the scope, or end the step as failed. With no build plan, every changed
path is outside: "Push a build plan before you change files". From a change request, the scope
of each step but `checks` also has its files, also with no build plan.

A committed path outside gets the line "Take "<path>" out of the commits since the base".
Run `git reset --soft <c>`, where `<c>` is the last commit before the path came in, then
`git restore -s <c> -SW -- '<path>'`, then commit. If the path is in a frozen or pushed
commit, report to a member. An uncommitted one gets "Undo the change to "<path>"".

## Freeze

`freeze <step>` runs `scope`, scans for keys, and commits the change as one commit. When the
scan finds a key, it commits nothing, and its line shows the file, the line and the kind of
key: remove the key, or rewrite the commit that adds it, then freeze again. A file over 16
MiB, a repository inside the checkout, a file name that is not UTF-8 and a commit message
that is not UTF-8 stop it too. With no change, `freeze` checks the commits since the base.
For a deliverable whose Files have no change since its step began, and none since the work
branch started, it freezes nothing: make the change of the deliverable, or report that the
build plan needs a change. A step that undoes an earlier step, such as one that deletes a
file that an earlier step added, changes its Files.

## Diff and probe

`diff` needs a checkout with no change: freeze first.

`probe` runs the targeted check on a copy of the frozen commit, then with the patch. Plant
the fault in the code, never in the check. It exits with 0 when the check turns red with the
patch, so the tests catch the fault, and when the check stays green, which is the proof of a
finding: the last line says which. It exits with 4 when the probe proves nothing: the check
is red without the patch, the run with the patch ran past the limit or out of memory, or the
checkout changed during the runs. A link in the copy that leads into the checkout or to no
file stops the probe: make it relative, or remove it.

## The proof of the fast track

The run is on the fast track only when `track` in `inputs.json` is `fast-track` and `##
Track` of the approved proposal has a kind. Then `scope <step>`, `freeze`, `check
pull-request`, the end check and the push step prove the commits against that kind in place
of the Files of a build plan. Neither `scope` nor `freeze` commits on the fast track: commit
your change first. Run `prove --inputs <path>` after your last commit.

It passes only when each path of the commits is of the kind and in no sensitive area that the
kind may not touch. A change that only adds or removes white space fails, but in a version
update and the last four kinds.

- "a document": a Markdown, reStructuredText or AsciiDoc file, or a file such as `README`.
  A file that steers an agent, such as `CLAUDE.md`, is no document.
- "a text that the product shows": a translation file, such as JSON or a gettext PO file,
  with the same keys and placeholders, and each reworded entry changed in every other
  language file of its folder.
- "a comment": each changed file parses to the same tree once the comments are left out. A
  comment that a tool reads, such as `noqa` or `@ts-ignore`, is code.
- "a text value in a code file": the tree is the same once each text that a person reads is
  masked, in a display position that `kind_data` of `short-path.json` lists.
- "a look-only change": the tree is the same once each value of colour, typography,
  spacing, border, corner radius and shadow is masked. Layout never counts.
- "a version update": any file, also in a sensitive area, and one line that changes only its
  version.
- "a small bug fix": each changed file is one that `## Track` lists, a test or a document.
- "an undo of a merged change" and "a removal of unused code": each changed file is one that
  `## Track` lists or a document. A removal may touch `dependencies`.
- "a tests-only change": each changed file is a test or a document.

For an undo, a passed `prove` prints a line "Compare: undo <commit>... --compare" for each
folder with commits in `## Track`. The proof of the last four reads no line of a file. A test
is a file that a pattern of `file_lists` in `short-path.json` matches, in the same upper and
lower case.

A file that no parser reads has the finding "Propose the standard track". Each finding
starts with the fix, such as "Take "<path>" out of the commits since the base": take the
path out as "Scope" lists, then run `prove` again.

## The undo of a merged change

Each `<commit>` is a full commit id.

- `undo --find <text>` prints the full id, the date and the title of each commit whose message
  has the text, or whose id starts with it.
- `undo <commit>... --check` changes no file, and prints each file that the reverse of the
  commits changes.
- `undo <commit>... --inputs <path>` writes the reverse into the files, and commits nothing.
- `undo <commit>... --compare --inputs <path>` compares the commits of the change with the
  reverse, and changes no file. With 0, the change is the reverse. With 1 and the first line
  "Differs from the reverse:", it prints each file that differs, also a document.

For the first two, `<name or clone>` can be the path that `destination clone` printed. Each
exits with 1 when its first line starts with "Not found in", "Does not apply cleanly:" or
"Nothing to undo", and then changed no file. An exit of 3 is a failure of the checks script: its
first line is the fix.

## The revert of an attempt

`revert-attempt --base <commit>` makes one commit whose tree is the tree of `<commit>`, the
commit where the work branch was cut, on top of HEAD. It exits 0 with the new commit on its
last line, or with "Nothing to revert" when there is nothing to do. It exits 3, with the fix
on the first line, for an uncommitted change, a rebase in progress, a path in the way, a
submodule, or an unknown commit.

In a run, give `--inputs <path>` in place of `--base`: the commit is then `qory.branch_base`
of the input file. The call reverts only when the build ledger has a step `small-change` and
no done step `revert` after it. Else it prints a line that starts with "Nothing to revert".
With `--due`, it changes nothing, and prints that line or one that starts with "Revert the
attempt". With no `qory.branch_base`, it exits 1 with a line that starts with "Report to a
member". With `--folder <name>` after the path, before `--due`, the call reverts that folder
of `qory.change_requests` to the `base` of the attempt's first step in that folder in the
build ledger, so the commits of the change request stay.
