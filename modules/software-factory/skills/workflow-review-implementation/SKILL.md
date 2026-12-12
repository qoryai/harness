---
name: workflow-review-implementation
description: "Review the change of a Build run as a review session: read the build ledger, end with changes requested while a planned deliverable or a point of feedback is not built or the build stopped at a step that did not finish, start code-reviewer, test-reviewer, acceptance-reviewer and the members of the group role reviewers whose paths match or that have an open finding, each of which writes one report into the report folder, and print the findings of the round from the reports, the earlier findings and the result of the full suite. qory sends the verdict of the round; the session records changes-requested only when the change cannot be reviewed. Use in a headless run of the workflow review-implementation."
---

# Review implementation

This workflow requires subagents. The session is a review session: it reviews the change
that `implement-plan` committed, in a checkout that it cannot write, and prints the
findings of the round. qory runs the full suite before the session, and sends the verdict
of the round after it.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<workflow>` is
  `review-implementation`. The session pushes no artifact, and in the lines of its section
  "Failures", `<output>` stands for "review of the change".
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`.

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the three cannot be loaded, start nothing and end with "The run could
not load the rules it needs, so the review of the change did not start."

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill: put `running-a-workflow` in place of the last name of the folder that your runtime
states for this skill.

`<inputs>` is the path of the input file from the prompt, which
ends in `/in/inputs.json`. `<folder>` is the artifact folder that the pull prints. `<start>`
is the folder in `qory.start_artifacts` of the input file. When `qory.start_artifacts` is
`""`, the run pulled no artifacts at the start, and `<start>` is `<folder>`. `<reports>` is
the report folder, `qory.review_session.reports`, and `<suite>` is the result of the full
suite, `qory.review_session.suite_result`. `<previous>` is
`--previous <qory.review_session.previous_findings>`, the file of the earlier findings of
the stage, when the input file has that member, and nothing when it has none.

## What the session writes

Write nothing in the checkout: the review changes no file of the change. The files are:

- `<reports>/<agent>.json`, the report of each reviewer, which only that reviewer writes;
- `<folder>/.notes/changed-files.txt` and `<folder>/.notes/folder-paths.txt`, the paths of
  the change, which you write;
- the files under `<folder>/.reports/` that the checks script writes.

Write `points.json` in `<folder>` only for an end through "Points" of `running-a-workflow`,
and write no outbox file, no build report and no submission text. Start no agent that is
not a reviewer. The tool guard lets a reviewer write only `<reports>/<agent>.json`.

## The order of the run

1. Pull, then run `<qory> work-item show`. Then run `<skill folder>/checks.cjs resume` once,
   as "The build ledger" of `running-a-software-workflow` lists.
2. When the input file has no `qory.review_session`, or `<reports>`, `<suite>`,
   `qory.review_session.diff` or `qory.start_artifacts` is missing, start nothing and end
   as "Failures" lists, with "The review of the change did not start, because the input
   file has no review session."
3. When `work-item show` printed a `run.id`, run
   `<skill folder>/checks.cjs go-back --inputs <inputs>` from the working folder, then
   `<skill folder>/checks.cjs built --inputs <inputs>`. Each reads the
   rows of the last session of `implement-plan` in this run from
   `<folder>/.reports/build-ledger.json`. With no `run.id`, skip this step.
   - When `go-back` exits with 1, a step of that session stopped on a criterion that it cannot
     meet, an answer that it cannot follow, a screen file with no demo criterion, a file
     that the plan does not list or a fourth change to the build plan in the run: the plan
     must change. `go-back` recorded `changes-requested` with one `go_back` point for each,
     as "Back to the plan" of `running-a-software-workflow` lists, recorded it with no point
     because qory refused the points, or printed that `qory run
     verdict` failed. Run no `built`, start no reviewer, run no verdict, and end with the
     lines that `go-back` printed before its last line, the points. With 2 or 3, end as
     "Failures" lists for the checks script. With 0, run `built`: the next items list its
     exits.
   - With 0, go on: `built` found no session of this run that built nothing.
   - With 1, that session built nothing: `built` recorded `changes-requested` with one point,
     recorded it with no point because qory refused the points,
     or printed that `qory run verdict` failed. Start no reviewer, run no verdict, and end
     with the first line that `built` printed, the point.
   - With 2 or 3, end as "Failures" lists for the checks script.
4. Do "The ledger check".
5. Do "The lock", then "The reviewers", then "The round".

Run no `lock --verify` in this session: the verb reads the checkout of the work with git,
and the session has a copy of the commit with no git folder.

## The ledger check

No command prints the planned deliverables that are not built or the step at which the
build stopped, so read the build plan and the ledger with the file tool of your runtime
only. Read them with no `grep`: the guards of some runtimes deny it.

1. The plan: the build plan that the run started with. Read `<start>/index.json`. Of its
   entries of `artifacts` whose `type` is `build-plan`, leave out each withdrawn one: an
   entry whose version with the largest `number` in `versions`, of those with no
   `cancelled` set to `true`, has `withdrawn` set to `true`. Take the entry left whose
   `name` is `main` or missing, else the one entry left. `<N>` is its `newest_version`, and
   `<name>` is its `name`, or `main` when it has none. When more than one entry is left and
   none has the name `main`, or when `<name>` is no folder name, read no further and end as
   "Failures" lists for a build plan that cannot be read. A folder name has only letters,
   digits, `.`, `_` and `-`, and is not `.` or `..`. Otherwise read
   `<start>/build-plan/<name>/v<N>/build-plan.md`. A build plan that an agent pushed during
   this run does not count. Take the Id and the Change cell of each row of
   `## Deliverables`.
2. The ledger: read `<folder>/.reports/build-ledger.json`. `resume` writes it from the
   version of `build-ledger` that counts, and removes it when no version exists. When the
   file does not exist, no step has a row yet.
3. A deliverable `d-<N>` is built when the ledger has a row in `steps` with the `id`
   `deliverable:d-<N>`, and the row of that id with the highest `pass` has the `state`
   `done`. Each other deliverable of the plan is not built, also one with no row.
4. The open step: of the rows in `steps` whose `workflow` is `implement-plan`, take the
   one with the latest `started_at`, and of two with the same `started_at`, the one that
   comes later in `steps`. A row of another workflow, such as a row of
   `plan-implementation`, is never that row, also when it started later. Leave out each
   `failed` row `fix:f<N>` whose `severity` is `non-blocking` and whose `report` has a line
   that starts with `Blocked: needs a change to the build plan:`: `implement-plan` changes
   no build plan for a `non-blocking` finding, the finding stays open, and the session goes
   on with the next step. When that row is a failed change to the build plan, the row whose
   id is plan, take the row before it by the same order: the step that needed the change,
   which the person knows. The build has an open step only when that row has the
   `state` `failed`, and the open step is the `id` of that row, whatever the `kind` of the
   row. After the `resume` of step 1 of "The order of the run", each row is
   `done` or `failed`. An older `failed` row never counts: a session of `implement-plan`
   starts no step after one that fails, so a later session either began that step again or
   did not need it.
5. The points of feedback: run `<skill folder>/checks.cjs feedback points` once, from the
   working folder. It reads the pulled `<folder>`, because `<start>` has no `feedback`. Each
   line `Fix first: p<N>: <change>` is a point of feedback that a person gave on the change
   and that no done row `fix:p<N>` after the newest done row `revert` that qory pushed
   builds, and the line `Words of p<N>: <words>` after it has the person's words. Leave out
   the other lines.
   With 2 or 3, end as "Failures" lists for the checks script. With a line `Fix first:`,
   read the newest feedback with the file tool of your runtime:
   `<folder>/feedback/main/v<F>/feedback.json`, where `<F>` is the largest `number` of the
   versions of `feedback` in `<folder>/index.json` with no `cancelled` set to `true`.

Then decide, in this order, and go no further when a case ends the run:

- When item 1 leaves no entry, or the entry's `newest_version` is null, the work item has
  no build plan. Start nothing and end as "Points" lists, with one `run_again` point. Its
  text is "The work item has no build plan, so the change was not reviewed." and its `fix`
  is "Run Plan implementation, so that a run pushes the build plan."
- When the ledger of item 2 exists and cannot be read, end as "Failures" lists, with "The
  review of the change did not start, because the build ledger could not be read."
- When one or more deliverables are not built, or the build has an open step, end as
  "Changes requested" lists, with the line of each of these two cases that applies, on
  separate lines, the line of the deliverables first:
  - One or more deliverables are not built: the line "<k> of <n> planned changes are not
    built: <list>." `<n>` counts the rows of `## Deliverables`, and `<k>` those that are
    not built. `<list>` is each of them in the order of the plan, as its id and its Change
    cell in quotes, joined by ", ", such as `d-2, "Send the refund"`. With one, write "1 of
    <n> planned changes is not built". While the line has more than 500 characters, cut
    each Change cell to its first 8 words and "...", then leave out the last item and end
    with "and <m> more", where `<m>` counts the items left out.
  - The build has an open step, and it is not the step `deliverable:d-<N>` of a deliverable
    of the plan: the line "The build stopped at the step <id>, which did not finish."
    `<id>` is the `id` of the row as it is, such as `fix:f1`. When the open step is the
    step of a deliverable of the plan, that deliverable is not built and the first line
    reports it, so write no second line.
- When one or more points of feedback of item 5 are not built, end as "Changes requested"
  lists, with the line "<k> of <n> points of feedback are not built: <list>." `<n>` counts
  the points of the newest feedback whose `sort` is `fix`, and `<k>` the lines `Fix first:
  p<N>`. `<list>` is each of them in the order of `feedback points`, as its id and its
  words in quotes, joined by ", ", such as `p1, "Add a header row"`. With one, write "1 of
  <n> points of feedback is not built". While the line has more than 500 characters, cut
  the words of each point to their first 8 words and "...", then leave out the last item
  and end with "and <m> more", where `<m>` counts the items left out.

## The lock

`test-reviewer` judges the changes to the tests against the checks of the acceptance lock and
the criteria that the lock proves. Read the files with the file tool of your runtime.

1. Take `<L>`, the largest `number` of the versions of `acceptance-lock` in
   `<folder>/index.json` with no `cancelled` and no `withdrawn` set to `true`. With no such
   version, no check is locked: there is no `<lock>` and no `<criteria>`, and you are done.
2. `<lock>` is `<folder>/acceptance-lock/main/v<L>/acceptance-lock.json`. When it does not
   exist, is no JSON or has no whole number `criteria.version`, end as "Failures" lists,
   with "The review didn't start: the locked checks couldn't be read."
3. `<V>` is `criteria.version` of `<lock>`, and `<criteria>` is
   `<folder>/acceptance-criteria/main/v<V>/acceptance-criteria.json`. When it does not
   exist, run `<qory> artifact pull acceptance-criteria --version <V>`. When the pull exits
   with a status other than 0, or the file still does not exist, end as "Failures" lists,
   with "The review didn't start: the acceptance criteria couldn't be read."

## The reviewers

The reviewers are the members of the group role `reviewers`. ${qory:agents/code-reviewer},
${qory:agents/test-reviewer} and ${qory:agents/acceptance-reviewer} start for every change;
each other member starts only when a path of the change matches its paths.

1. Read the diff of the change, the file at `qory.review_session.diff`, with the file tool
   of your runtime. When `qory.review_session` has `repositories`, the change has other
   folders: also read the file at the `diff` of each entry. Take the path of each file of
   the change from the header lines of each diff, not from its `diff --git` lines, where a
   path may contain ` b/`:
   - From each line that starts with `+++ `, take the rest of the line; when that rest is
     `/dev/null`, the change deletes the file: take the rest of the `--- ` line before it.
   - Remove one tab at the end, which git adds when the path has a space.
   - When the rest starts with `"`, git wrote it in quotes: remove the two quotes, and read
     `\"` as `"`, `\\` as `\`, `\t` as a tab, `\n` as a line break, and each `\` with
     three octal digits as that byte, so that `\303\251` is `é`.
   - Remove the `a/` or `b/` in front.
   - A renamed or copied file has the lines `rename from <old>` and `rename to <new>`, or
     `copy from` and `copy to`, with no `a/` or `b/`, and has a `+++ ` line only when its
     text changed too. Take both paths, unquote each path as the bullet on quotes lists, and
     take each path only once.
   - Any other file with no `+++ ` line, such as a binary file, has its path only in its
     line `diff --git a/<path> b/<path>`, where both halves are the same: take that path.

   Write those paths, one per line, to `<folder>/.notes/changed-files.txt`, which is
   `<paths>`: each path once, also one that two diffs have, and with no name of a folder,
   because qory selects the reviewers by the paths alone. Also write them, one per line, to
   `<folder>/.notes/folder-paths.txt`, which is `<folder paths>`: a path of the diff at
   `qory.review_session.diff` as it is, and a path of the diff of an entry as `<name>:
   <path>`, with the entry's `name`, such as `web-35-1a2b3c4d: src/cart.js`, so that a path
   that two diffs have is two lines. When a diff cannot be read, end as "Failures" lists,
   with "The review of the change did not start, because its diff could not be read."
2. Run `<skill folder>/checks.cjs screens --inputs <inputs> --files <folder paths> --list
   <folder>/.notes/screen-files.txt`. It matches the rules by the path after the name, and
   shows a path of another folder with its name. When no module has rules that find screens,
   or no rule matches any path of the change, it prints one line that starts with `Check the
   review for screen changes: `: the script checked no file, so the reviewer judges the
   change from the diff. When a rule matches some paths of the change and no rule matches
   others, it also prints such a line, which lists those others: the reviewer judges them
   from the diff. With 0 or 1, keep the line that starts with `Check the review for screen
   changes: `, and pass it, unchanged, to `acceptance-reviewer` after the path of the input
   file when step 3 starts it. When that line ends with ", and <n> more.", pass the path
   `<folder>/.notes/screen-files.txt` after it: that file lists every such path. With 1 and
   a line `needs a demo criterion for a screen change: `, a screen file of the change has no
   demo criterion, so the plan must change: run `<skill folder>/checks.cjs go-back --inputs
   <inputs> --screens <folder>/.notes/screen-files.txt`. With 1, it recorded
   `changes-requested` with one `go_back` point, recorded it with no point because qory
   refused the points, or printed that `qory run verdict` failed:
   start no reviewer, run no verdict, and end with the first line that it printed, the
   point. With 0, 2 or 3, end as "Failures" lists for the checks script. So pass no such
   line to a reviewer: it is no finding. `acceptance-reviewer` gets nothing else besides the
   path of the input file. With 2 or 3 of `screens`, end as "Failures" lists for the checks
   script. With 1 and none of these lines, end as "Points" lists, with "The run stopped at
   the check of the screen changes, because its format checks could not load."
3. Run `<skill folder>/checks.cjs panel --names "${qory:agents/reviewers}" --files <paths>`,
   with `<previous>` at the end. A member with an open finding in the file of `<previous>`
   starts, also when no path of the change matches its paths. Start each member of a
   `Start:` line in turn, each in the foreground. When panel prints a line "Run panel again
   with --after <n>", run it again with that `--after` after those members returned, and
   start the members of its `Start:` lines. A member of a `Skip:` line does not start. With
   1, start no member, and end as "Points" lists, with "The run stopped at the start of the
   reviewers, because the disk has no room for their copies of the working folder." With 2
   or more, end as "Failures" lists for the checks script.

Before each start, run `notes <agent> --files <paths>` and count the start, as "Starting
agents" and "Count the starts" of `running-a-workflow` list, with
`review-implementation-1-<agent>` as `<name>`. When `starts` exits with 1, start no reviewer
for that name: its missing report counts in "The round".

Pass each reviewer the path of the input file, `<inputs>`, and nothing else, except the
lines of step 2, which `acceptance-reviewer` gets after that path, and `<lock>` and
`<criteria>` of "The lock", which `test-reviewer` gets after that path, in that order, when
they exist. Each reviewer
reads every value of the review from `qory.review_session` of the input file, which qory
writes: the commit, the diff, the other folders of the change in `repositories`, the
earlier findings, `<reports>` and `<suite>`. It writes
`<reports>/<agent>.json`, such as `<reports>/code-reviewer.json`. Read no report of a
reviewer, start no reviewer again, and fix no report: "The round" decides.

## The round

Run `<skill folder>/checks.cjs findings round <reports> --reviewers <names> --suite <suite>`
once, with `<previous>` at the end. `<names>` is the agent name of each member of a `Start:`
line of panel, also one whose start `starts` refused, joined by commas, in the order of the
`Start:` lines, such as `code-reviewer,test-reviewer,acceptance-reviewer,security-reviewer`.
It reads each report and `<suite>` once. A reviewer that wrote no valid report is one
blocking finding, and so is a suite that failed or did not run. It prints a line per
finding, with its proof on the next line. Each earlier finding of a member that its report
neither repeats nor closes stays open.

- With 0 or 1, run no verdict, and end with the last line of `findings round`. After the
  session, qory posts the reports to the findings of the work item, and sends the verdict:
  `changes-requested` while a blocking finding of the stage is open, else `passed`.
- With 2 or 3, end as "Failures" lists for the checks script.

## Changes requested

Write no `points.json` in `<folder>`: a `points.json` is only for an end through "Points",
and only `built` and `go-back` record `changes-requested` with a point. Run `<qory> run
verdict changes-requested` with no point, and end with each line that the case lists. The next
session of `implement-plan` then builds what is missing. When the command fails, end with
the same lines, and the run ends with no verdict.

## Failures

A checks script exit of 2, 3 or 4, a skill that does not load, an input file with no review
session, a diff that cannot be read, a build plan that cannot be read, and a lock or its
criteria that cannot be read end the run as "Failures" of `running-a-workflow` lists. For a
build plan that cannot be read, use "The review of the change did not start, because the
build plan could not be read." The session runs no ledger step, so it runs no `step begin`
and no `step end`.
