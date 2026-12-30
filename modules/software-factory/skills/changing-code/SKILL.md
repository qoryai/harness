---
name: changing-code
description: Load before you change code for one step of a build. Contains the paths you may change, the tests, the checks you run and the list of what you left out.
---

# Changing code

You change the code of one step and report. You commit nothing and push nothing.

## The step

- A deliverable: its row in the build plan. Read the plan at the path you get, never a
  draft. With `none` in Criteria, the outcome is its Change cell, as the person's words ask,
  such as the description and the `fix` points; keep the rest of the change request's code.
  Write the test of the Check cell in this step.
- A finding: its text is in the open findings file whose path you get. When it is not true,
  change no file, and give the reason in your line `Change:`. A failed demo is not true when
  the app does what the step expects: the reason is what its script must do instead.
- A fix from feedback, `Fix first: p<N>: <change>`: the point's words are in `quote` of
  `feedback.json`. Report one line `Reply: fixed: <what changed>`, never `Reply: disputed:`.
- A line `Failed elsewhere: <path>...`: a test of each file failed on another machine and
  passes here. Show the failure with the message that the line or the log gives, then repair
  the cause, in the test or the code, such as by waiting for the event itself. First run the
  test alone, up to ten times, each in its own Bash call, and read the output of each run in
  `.reports/runs/`: a try that failed with the message counts as red, also when a retry made
  the test green. Then no delay is needed. For each path, list two lines under `Checks:`: red
  with no delay, with the message, and ten runs without the message.
  When ten runs show nothing, and at once for a deliverable, as Fix failed checks made these
  runs, make the test fail on purpose, such as with a delay in the code. After the repair it is
  green with the delay still in. Then take the delay out. List three lines: red with the delay,
  with the message, green with the delay, green without it.
  After each repair, run the test ten times with no delay: no try may fail with that message.
  When the repair needs a path that you may not change, list the red run. When the test cannot
  be made to fail here:
  - For a deliverable whose Change has the line, repair the cause that the Change names, and
    write `Not shown here: <path>` under `Checks:`. A test that is red must still become green.
  - When the cause that you read needs a path that the plan lacks, report that change.
  - Otherwise leave no change, and report `Blocked: the test did not fail here`.
- With a line `Failed elsewhere:` or "Repair the cause.", never delete or weaken a test, or give
  it more retries, a longer wait or a longer timeout.
- At a later start: fix the cause of the red lines that you get first.

## The paths you change

Change only the paths that the Files cell of your deliverable lists; for a finding, those
of any deliverable and of a line "Also in the Files:". A path that ends with `/` is a
folder. Only the delay for a line `Failed elsewhere:` may go into any file but a locked one.
Take it out before you report.

- When the change needs any other path, change no file, and report the change that the
  build plan needs.
- Change no locked file, nothing under `.qory/` but a file `.demo/pages/<name>.json` of the
  artifact folder, and add no `.gitignore` file.
- In a step `fix:p<N>`, or `fix:f<N>` of a `Fix first:` finding, the point or the finding can
  name a criterion, such as `ac-4`, or the file of a locked check, outside double quotes, and
  ask only to change that check. Then change no file. While the check has the problem, report
  `Blocked: needs the acceptance checks written again`. Once it was written again without the
  problem, report `Reply: fixed: the check was written again`.
- In resolve-conflicts, change only the files that the line "Change only these files" lists,
  also in `.qory/change-requests/<name>`.
- In implement-fast-track, a file `<name>: <path>` of `## Track` is `<path>` in
  `.qory/change-requests/<name>`.
- With the line "Folder: <name> at <folder>", the step is in that folder: a path
  `<name>: <path>` of a Files cell is `<path>` in `<folder>`. For a finding, only the Files
  cells of that folder count.
- Write no key, token or password into a file; use its variable.

## Tests

Add or change a test for each branch or calculation that you add, on the fast track only in a
file that you may change. Add no skip, xfail or only mark. Keep green every test that passed
at the start.

Also write a test for each part of a `Demo` criterion of your row that its scenario does not
show, such as the page title. Read both in the newest `acceptance-criteria` and
`demo-scenarios` of the artifact folder.

## The checks you run

Run each check in the forms that `running-checks` lists, with `--inputs <path>`. With the
line "Folder: <name> at <folder>", add `--folder <name>` after it to each `run` but
`run locked`, which runs each locked check in its own folder, and to `command`.

1. After each change, run `checks.cjs run targeted '<path>'... --inputs <path>` with your
   test files, until they are green. When the last line says ": not run", go on: the tests
   were skipped before your change. When each finding is that skipped tests could not be
   compared with the start commit, also beside a line "Name these files in your report",
   remove each skip that the work added, write each other file with the reason of its
   skip under `Checks:` of your report, and go on. No reason excuses another skipped
   test.
2. When your Check cell is a locked check, run `checks.cjs run locked <criterion> --inputs
   <path>` until it is green.
3. Before you report, run `run lint`, `run types` and `run build` the same way, and fix each
   red line that your change causes.

When the output of a red `run lint`, `run types`, `run build` or `run targeted` says that a
variable is not set, such as `Missing required env var: SITE_URL`, run that check no more:
quote those lines of its output under `Checks:` of your report, and go on.

When a check stays red after 5 runs and you find no cause, report its last line.

## The list of what you left out

End your report with `Left out:`: one line `- <item>: <risk>` for each part you did not
build and each `shortcut:` comment, with its path and line.

Never leave out a part of the step that a criterion, a point, an answer or a decision asks
for: build it, or report the change that the build plan needs. List no part that another row
of the build plan builds. When no way can build a part of the step, list it with the reason,
and build the rest.

- With no item: the one line `Left out: none`.
- With items: the line `Left out:`, one line per item, then the line `# End`.
