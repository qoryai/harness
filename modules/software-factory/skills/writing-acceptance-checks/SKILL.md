---
name: writing-acceptance-checks
description: Load before you write the acceptance checks of a build. Contains where each check goes, what a check tests, its command, its time, the run on the start commit and what counts as failing there, the checks that do not run when the checkout can have Build's commits, the support files, the marks that no check has, the draft of the acceptance lock, and the names of the files of test tools.
---

# Writing acceptance checks

Load ${qory:skills/checking-acceptance-checks} before you report. Its check list applies to
what you write, and this skill adds the rest.

An acceptance check is a test file that shows one or more criteria planned as `Tests`. The
run locks each check before the build changes code: from then on, no step can change the
check, and each later change must make it pass. So each check fails on the start commit, the
commit of the checkout at the start of the run, and passes once the code meets its criteria.

## Where each check goes

Read the newest build plan, `build-plan/main/v<N>/build-plan.md` of the artifact folder with
the largest `<N>`, and the newest approved acceptance criteria. A check path is a relative
path with no space and no `.` or `..` part, whose file name has an extension, such as
`tests/export.test.ts`; `n/a`, `none`, `-`, `TBD` and a scenario id are none. Each row of
`## Deliverables` whose Check is a check path has one check: the file at that path. Its
criteria are the ones of the Criteria cell of that row. Where the spec and a newer criterion
differ, the criterion applies: a change from a person's feedback changes the criteria and
leaves the spec as it was.

The check scope of a row is its Check path, and each folder of its Files that is the first
folder of the Check path or lies below it (`src/` and `src/test/resources/` for
`src/test/java/x/FooTest.java`), unless the folder contains a Files entry of any row that is
a file and no Check path, such as `src/` with `src/a.ts`; a Check path with no folder adds
none. A code folder that contains its check, such as `src/export/` for
`src/export/export.test.ts`, is in scope, and `check-reviewer` reports a write there to code
under test. The scope check of the run fails on each changed path outside the check scope of
every row.

- Write the check at its Check path, and nowhere else.
- Write a new helper or fixture of the check only below a folder of the check scope of the
  same row. Another folder of the Files, such as `src/`, is not in it.
- When the Check path already exists, as after an earlier round, edit it in place.
- Change no other file. Code under test, also when the Files of the row list it, a file of
  another row and a file that sets up the tests, such as a config of the test runner or a
  global setup file, stay as they are.
- Write checks only in the working folder, the run's repository, the target, and never in
  a further repository under `.qory/repositories`: the run pushes only the target, so a
  file there reaches no commit.

## What a check tests

- For each criterion of the row, the check has at least one test that states the
  criterion's outcome as an assertion, as a member would check it. Name the test by the
  criterion, such as `AC-4: each customer with the old hours gets a corrected reply`.
- Call the code as its users do: through its public functions, its routes or its commands.
  A test that reads a private detail fails on a later change that meets the criterion.
- When the code that the criterion needs does not exist yet, call it where the build plan
  puts it, such as the "new file" of a deliverable. Read the Change cell and the Files of
  the row for its place and name.
- Use the test framework and the helpers that the tests of that area use: the code
  explorer's facts are in the build plan, and `exploring-code` finds the rest.
- A check has no skip, xfail or only mark, nor the runtime's equivalent, such as
  `test.skip`, `it.only`, `xit`, `@pytest.mark.skip`, `@pytest.mark.xfail`, `t.Skip()` or
  `@Disabled`. A skipped test is red in every run of a locked check.
- Stub each service on an outside host that the code under test calls, such as error
  reporting, a shop or a captcha, in the files of the check, such as with a mock or a route
  of the browser. A check reaches no outside host that its files can stub: its result would
  depend on that host, and the policy of the run can block it.

## The command

The command of a check is the command of the targeted row whose Test files match the Check
path, with the path in place of `{path}`, its folder in place of `{folder}`, or the path at
the end, such as `npm test -- tests/corrected-reply.test.ts` for the command `npm test --`.
The path is relative to the check's repository. `run targeted <path>` runs that command,
and its record has it as `command`. Give each check a path that matches the Test files of
exactly one targeted row of the build plan, of letters, digits and `. _ / @ + -`: `run
targeted`, `probe` and `lock` stop on another path. Add no flag, no variable and no other
path. A row with two criteria has two entries under `checks`, each with the same path and
command. Put checks of two criteria that share a folder under a `{folder}` row in one test
file, or in separate folders. `lock` writes the command and the `format` of each check
again from its row, so a copied check takes the command of a newer plan. When that command
differs from the one of the newest lock, `lock` runs the check with it, as `run targeted`
does, and writes the exit as `failed_with`.

## The time of a check

A check runs within the limit of the targeted checks, on the start commit and in Verify,
after the build: `command_limits_minutes.targeted_checks` of
`qory.harness_extensions.software-factory` in the input file, or 5 minutes when it is not
set. The checks script stops the command at the limit, and the check is red. Give each step
that a check starts, such as a build, a server start or a run of a test suite, a time limit,
and keep the sum of these time limits below the limit of the check. A step that fails fast
on the start commit still takes its full time in Verify.

When the steps of a criterion need more time and the plan has more than one check path for
it, the paths of the rows whose Criteria cell lists it, split the steps over checks at these
paths. Each of these checks has its entry under `checks`, with the criterion. One check may
cover a criterion that has several check paths.

## The run on the start commit

The checkout is at the start commit, with your checks added and no other change. Run each
check with the checks script of `running-a-workflow`. `<skill folder>` is the folder of the
skill `running-a-workflow`, not the folder of this skill: put `running-a-workflow` in place of
the last name of the folder that your runtime states for this skill.

```
<skill folder>/checks.cjs run targeted <path> --inputs <input file>
```

`<path>` is the Check path, and `<input file>` is the path of the input file that you got.
Give each such Bash call the timeout 3600000 ms, and run no other command in the same call.

- A check fails right when the run prints the line "Fix the code or the test of each failed test,
  then run targeted again." with a count of failed tests after it, or "Fix the failed tests of one
  file, then run targeted again.", and the output in the log shows that an assertion of the check
  failed because the outcome of the criterion is missing. The last line of the run has the id of the
  record, "The output and the record are in .reports/runs/, as <id>.": read
  `.reports/runs/<id>.json` of the artifact folder, and its `exit` is the value of `failed_with`.
- Every other result is wrong, but for the green run of the next item: a green run, a
  missing tool, zero tests, a skipped test, no result file, a time-out, or a failure that
  an error of the check causes, such as a syntax error or a wrong import of a helper. Fix the check, and run it again.
- One green run is right: the check tests what its criterion asks, and the code of the start
  commit already does it. Read that code first. A check that would pass whatever the code
  does is wrong. Keep such a check with `"already_met": true` in its entry, in place of
  `failed_with`, and list the claim in your report, as "The draft in change mode" lists
  its form. The entry of a locked check that you keep stays as it is, unless your input
  has the line "Write the check of <ac-N> again: its locked check passed with the build
  plan's new command.": then it takes `"already_met": true` too.
- A failed test that passes when it runs alone makes the run green: make the check fail
  alone too.
- A run whose check failed a test, with no skipped test, time-out or other fault, and no
  failed test in another file that the result file names, exits with 0, and its last line
  ends with "The check failed a test, as a new check must before the build." A failed test
  whose file the result file does not name counts only when a word of the command is the path
  of the check. Any other run exits with 1, a green one too. Read the log of each run as the
  first item lists: the exit does not show why a test failed.

`.reports/runs/` has only the records of the runs in this session. A run of an earlier
session has no record there, and its report, such as one in the build ledger, is no evidence
of how a check ran: state no result of it.

## When the checkout can have Build's commits

When `run targeted` exits with 3 and its first line is "Write each check with "not_run":
"branch-commits", and run none: Verify runs each check first.", run no check again, and
when your start has the line "Run no check: the checkout can have Build's commits.", run
none. Write each check as the sections above list it, and draft its entry with
`"not_run": "branch-commits"` in place of `failed_with`. In a later round, after a step of
Build, the checkout can have Build's commits, so a run there would run code of the change
before the lock exists; Verify runs the check first.

## The support files

A support file is a file of the repository, other than a check, that the command runs or a
check imports and whose only use is the tests: a helper, a fixture, a setup file, or a
script that the command starts. List under `support` each one that you add, also in a
folder cell, and each one of the start commit that no Files cell of the build plan names or
holds: a folder cell covers every file in it. The lock keeps its SHA-256, so no later step
can change it. Code under test is no support file: the build changes it.

Leave two kinds of file of the start commit out of `support`, because the build may change
them, and Build's review and the tamper review of Verify read their change:

- A file of a test tool: a config of the test runner, a dependency list such as
  `package.json`, or a lockfile such as `pnpm-lock.yaml`, whether or not a Files cell names
  it. "Names of test tool files" lists their names. A file of the same kind for another tool
  is one too. A fixture that you add with such a name, such
  as `tests/fixtures/app/package.json`, is a support file.
- A file that a Files cell names or holds, such as `tests/mocks/orders.ts` when a Files cell
  is `tests/mocks/orders.ts` or `tests/mocks/`.

`lock` refuses a support file of either kind, unless the newest lock holds it. When lock
names a file to add to support, add it. Verify runs each check a second time with each other
file in the folder of a check or a support file put back as on its base commit: the lock's
commit in the run's repository, and the start commit of a further repository. A file that
the build adds or changes there, and that no Files cell names or holds as a folder, is a
finding when it changes the result. The Files cells are those of the build-plan version that
the lock records, so a file that a later plan names is put back too.

## The draft of the lock

Write `acceptance-lock.json` at the top of the artifact folder, as JSON in this shape:

```json
{
  "criteria": {"version": 2},
  "start_commit": "<the start commit>",
  "commit": "<the start commit>",
  "checks": [
    {
      "criterion": "ac-4",
      "path": "tests/corrected-reply.test.ts",
      "command": "npm test -- tests/corrected-reply.test.ts",
      "failed_with": 1
    }
  ],
  "support": [{"path": "tests/helpers/orders.ts"}]
}
```

- `criteria.version`: the number of the approved version of the acceptance criteria, the
  version whose `id` is the `approved_version` of `acceptance-criteria` in `index.json`.
- `start_commit` and `commit`: the commit of `qory.start_commits` in the input file whose
  `path` is the working folder. The run sets `commit` to the commit of the checks before it
  locks them.
- `checks`: one entry for each check of each criterion planned as `Tests`, in the order of
  the criteria.
  `failed_with` is the `exit` of the record of the last run of that check. A check that did
  not run, as "When the checkout can have Build's commits" lists, has `"not_run":
  "branch-commits"` and no `failed_with`. A new check that passes because the start commit
  already meets its criterion has `"already_met": true` and no `failed_with`: `lock` takes
  it only after the check reviewer's clean review of the draft, and the reviewer judges it
  from your claim in the report. `run locked` must then pass the check on the start commit,
  and the run records the criterion for the member as already met. Where a check has `not_run`, no
  check ran, so no check gets `already_met`.
- `support`: each support file. Leave `support` out when there is none.
- Write no `sha256`, no `criterion_sha256`, no `/criteria/sha256` and no `repository`: the
  lock fills each `sha256`, each `criterion_sha256` and `/criteria/sha256`.
- Write no `build_plan` and no `step_manifest`: `lock` sets `build_plan` to `{"version":
  N, "sha256": "<hex>"}`, the newest build-plan version that the run pulled at its start
  and the SHA-256 of its file, and writes the step manifest from that plan. When the run
  pulled no build plan, `lock` exits 3 with "Push a build plan, then lock the checks in a
  new run."

## The draft in change mode

When you get the lines "Changed:", "Added:", "Removed:", "Causes of the run:" or "Checks to
drop:", a member changed those criteria since the newest acceptance lock, or a finding or a
point names them, and you write checks for the criteria of "Checks to write:" only. Start
the draft from the newest lock in `<folder>/acceptance-lock/main/v<N>/acceptance-lock.json`:

- Set `criteria.version`, `start_commit` and `commit` as the draft above lists them.
- Copy the `checks` entry of each other criterion, with its `criterion`, `path`, `command`,
  and `failed_with`, `not_run` or `already_met`, as it is. Run none of these checks again:
  `lock` runs each one whose command changed. Copy each
  `support` entry that one of these checks still needs, with its `path`.
- Leave out the `checks` entry of each criterion on "Checks to drop:".
- For each criterion of "Checks to write:" whose check you do not keep, as the items after
  this one list, write the check as the sections above list it, and add its entry. You may
  rewrite a file that the newest lock lists as the check of these criteria alone, at its
  path. A helper that another check imports keeps its path and its content: for a helper
  that must change, add a new file at a new path.
- A criterion of "Changed:" whose check in the newest lock still tests its new words, as
  they stand, keeps that check: copy its entry as for another criterion, and change no file
  of it. The check reviewer judges it against the new words.
- A line "Write the check of <ac-N> again: <cause>" can name the check of a criterion that
  did not change. Write that check again, at its path or at a new one, so that it fails on
  the start commit, and give its entry the new values. When the line says that the check
  did not fail on the start commit, and the code of the start commit already does what the
  criterion asks, keep the check and list the claim.
- A "Fix first:" line under "Causes of the run:" names the check of a criterion that did not
  change, through a finding or a point. That check may need to change, or the code may: a
  finding such as "AC-4 is not met" is often about the code. When the check still tests
  what its criterion asks, keep it: copy its entry, change no file of it, and list it as
  kept for a cause, with why it is right. Otherwise write it again, as for the line above.
  Either way the finding or the point stays open: Build's developer fixes the code for it,
  and a kept check closes none.
- Change no other check: the tool guard lifts only the files of the criteria that such a
  line names, and `lock` refuses any other change of a locked check.

Your report lists under "Checks:" the entries that you wrote, and each check that you kept,
in one of these forms:

- for a changed criterion: `- <id>: <path>; kept from acceptance-lock version <N>`;
- for a cause of the run: `- <id>: kept: <why the check is right>`;
- for a check that did not fail on the start commit, a locked one or a new one with
  `"already_met": true`: `- <id>: kept: the start commit already meets <id>: <what you
  checked in its code>`.

The check reviewer judges each kept check and its why.

When you get a line of `scope` or `lock`, change only the file or the field that the line is
about. A line that sets `/criteria/version` contains the version to write.

## Notes and review comments

Apply each note and each line that starts with "Fix first:" that concerns the checks, except
a request to list under `support` a file that "The support files" leaves out: `lock` refuses
it. A "Fix first:" line of a cause whose check you keep needs no change of it, as "The draft
in change mode" lists. A note that concerns only another output is no word on the checks.

## Names of test tool files

`lock` counts a file of the start commit whose name matches one of these names, in any folder,
as a file of a test tool. A `*` stands for any text in the name.

- Runner configs: `vitest.config.*`, `vitest.workspace.*`, `vite.config.*`, `jest.config.*`,
  `playwright.config.*`, `playwright-ct.config.*`, `cypress.config.*`, `cypress.json`,
  `.mocharc*`, `karma.conf.*`, `ava.config.*`, `jasmine.json`, `wdio.conf.*`, `pytest.ini`,
  `tox.ini`, `setup.cfg`, `phpunit.xml`, `phpunit.xml.dist`, `.rspec`.
- Dependency lists: `package.json`, `pyproject.toml`, `requirements*.txt`, `Pipfile`,
  `setup.py`, `go.mod`, `Cargo.toml`, `Gemfile`, `*.gemspec`, `composer.json`, `pom.xml`,
  `build.gradle`, `build.gradle.kts`, `settings.gradle`, `settings.gradle.kts`, `mix.exs`,
  `deno.json`, `deno.jsonc`, `*.csproj`, `pubspec.yaml`.
- Lockfiles: `package-lock.json`, `npm-shrinkwrap.json`, `pnpm-lock.yaml`, `yarn.lock`,
  `bun.lock`, `bun.lockb`, `deno.lock`, `poetry.lock`, `uv.lock`, `Pipfile.lock`, `go.sum`,
  `Cargo.lock`, `Gemfile.lock`, `composer.lock`, `mix.lock`, `gradle.lockfile`,
  `pubspec.lock`, `packages.lock.json`.
