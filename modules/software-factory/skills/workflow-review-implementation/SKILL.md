---
name: workflow-review-implementation
description: "Review the change of a Build run, in a run of the workflow review-implementation."
---

# Review implementation

This workflow requires subagents. The session reviews the change that `implement-plan`
committed and prints the findings of the round.

Before step 1, load ${qory:skills/run-artifacts}, ${qory:skills/running-a-workflow}, then
${qory:skills/running-a-software-workflow}. There, `<workflow>` is `review-implementation`,
and `<output>` stands for "review of the change". Without one, start nothing and end with
"The run could not load the rules it needs, so the review of the change did not start."

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill. `<inputs>` is the input file. `<start>` is the folder in `qory.start_artifacts`, or
`<folder>` when that is `""`. `<reports>` is `qory.review_session.reports`. `<suite>` is
`--suite <qory.review_session.suite_result>`, and `<previous>` is `--previous
<qory.review_session.previous_findings>`, each when the input file has that member, else
nothing.

Write nothing in the checkout. Start no agent that is not a reviewer. Run no `lock
--verify`, no `step begin` and no `step end`.

## The order of the run

1. Pull, then run `<qory> work-item show`, then `<skill folder>/checks.cjs resume` once.
2. When the input file has no `qory.review_session`, or `<reports>`,
   `qory.review_session.diff` or `qory.start_artifacts` is missing, start nothing and stop
   the run as "Failures" lists, with "The review of the change did not start, because the
   input file has no review session."
3. When `work-item show` printed a `run.id`, run
   `<skill folder>/checks.cjs go-back --inputs <inputs>` from the working folder:
   - With 1, or a last line that starts with "Start no reviewer", run no `built`, start no
     reviewer, run no verdict, and end with the lines that `go-back` printed before its last
     line.
   - Otherwise run `<skill folder>/checks.cjs built --inputs <inputs>`. With 1, or a last
     line that starts with "Start no reviewer", start no reviewer, run no verdict, and end
     with the first line that `built` printed. Otherwise, with 0, go on.
   - With 2 or 3 of either, end as "Failures" lists for the checks script.
4. Do "The ledger check".
5. Do "The lock", then "The reviewers", then "The round".

## The ledger check

1. The plan: in `<start>/index.json`, of the entries of `artifacts` whose `type` is
   `build-plan`, leave out each whose newest version with no `cancelled` set to `true` has
   `withdrawn` set to `true`. Take the entry left whose `name` is `main` or missing, else
   the one entry left. `<N>` is its `newest_version`, and `<name>` its `name`, or `main`.
   When more than one entry is left and none is `main`, or `<name>` is no folder name, stop
   the run as "Failures" lists for a build plan that cannot be read. A folder name has only
   letters, digits, `.`, `_` and `-`, and is not `.` or `..`. Otherwise take the Id and the
   Change cell of each row of `## Deliverables` of
   `<start>/build-plan/<name>/v<N>/build-plan.md`.
2. The ledger is `<folder>/.reports/build-ledger.json`.
3. A deliverable `d-<N>` is built only when the line `Built: <ids>` that `resume` printed
   lists it. A row with the `state` `done` is not enough.
4. The open step: of the rows in `steps` whose `workflow` is `implement-plan`, take the
   one with the latest `started_at`, and of two with the same `started_at`, the later in
   `steps`. Leave out each `failed` row `fix:f<N>` whose `severity` is `non-blocking` and
   whose `report` has a line that starts with `Blocked: needs a change to the build plan:`,
   each `failed` row `script:<scenario>#<k>` whose `report` has the line
   `Replay: the pushed script stays.`, and each row whose id `resume` printed after "Cannot be
   built: ". A deliverable that it printed there counts as built in this section.
   When that row's id is plan, take the row before it. The open step is the `id` of that
   row when its `state` is `failed`.
5. The points of feedback: run `<skill folder>/checks.cjs feedback points` once, from the
   working folder. Each line `Fix first: p<N>: <change>` is a point not built, and the line
   `Words of p<N>: <words>` after it has its words. With 2 or 3, end as "Failures" lists
   for the checks script. `<F>` is the largest `number` of the versions of `feedback` in
   `<folder>/index.json` with no `cancelled` set to `true`.

Then decide, in this order, and go no further when a case ends the run:

- When item 1 leaves no entry, or the entry's `newest_version` is null, start nothing and
  end as "Points" lists, with one `run_again` point. Its text is "The work item has no
  build plan, so the change was not reviewed." and its `fix` is "Run Plan implementation,
  so that a run pushes the build plan."
- When the ledger exists and cannot be read, stop the run as "Failures" lists, with "The
  review of the change did not start, because the build ledger could not be read."
- When one or more deliverables are not built, or the build has an open step, end as
  "Changes requested" lists, with the line of each case that applies, on separate lines:
  - The line "<k> of <n> planned changes are not built: <list>." `<n>` counts the rows of
    `## Deliverables`, and `<k>` those not built. `<list>` is each of them in the order of
    the plan, as its id and its Change cell in quotes, joined by ", ", such as `d-2, "Send
    the refund"`. With one, write "1 of <n> planned changes is not built". While the line
    has more than 500 characters, cut each Change cell to its first 8 words and "...", then
    leave out the last item and end with "and <m> more".
  - When the open step is not `deliverable:d-<N>` of the plan, the line for it:
    - `fix:f<N>`: "The build stopped while it fixed a finding."
    - `fix:p<N>`: "The build stopped while it worked on a comment."
    - `script:<scenario>`: "The build stopped while it prepared a demo video."
- When one or more points of feedback are not built, end as "Changes requested" lists,
  with the line "<k> of <n> points of feedback are not built: <list>." `<n>` counts the
  points of `<folder>/feedback/main/v<F>/feedback.json` whose `sort` is `fix`, and `<k>`
  the lines `Fix first: p<N>`. `<list>` is each of them in the order of `feedback points`,
  as its id and its words in quotes, joined by ", ", such as `p1, "Add a header row"`. With
  one, write "1 of <n> points of feedback is not built". Cut it to 500 characters as above.

## The lock

1. Take `<L>`, the largest `number` of the versions of `acceptance-lock` in
   `<folder>/index.json` with no `cancelled` and no `withdrawn` set to `true`. With none,
   there is no `<lock>` and no `<criteria>`.
2. `<lock>` is `<folder>/acceptance-lock/main/v<L>/acceptance-lock.json`. When it does not
   exist, is no JSON or has no whole number `criteria.version`, stop the run as "Failures"
   lists, with "The review didn't start: the locked checks couldn't be read."
3. `<criteria>` is `<folder>/acceptance-criteria/main/v<V>/acceptance-criteria.json`, with
   `criteria.version` of `<lock>` as `<V>`. When it does not exist, run
   `<qory> artifact pull acceptance-criteria --version <V>`. When the pull fails, or the
   file still does not exist, stop the run as "Failures" of `running-a-workflow` lists, with
   "The review didn't start: the acceptance criteria couldn't be read."

## The reviewers

The reviewers are the members of the group role `reviewers`, among them
${qory:agents/code-reviewer}, ${qory:agents/test-reviewer} and
${qory:agents/acceptance-reviewer}.

1. Read the diff at `qory.review_session.diff`, and the `diff` of each entry of
   `repositories`. Take the path of each file from the header lines:
   - From each line that starts with `+++ `, take the rest of the line; when it is
     `/dev/null`, take the rest of the `--- ` line before it.
   - Remove one tab at the end.
   - When the rest starts with `"`, remove the quotes and read the C escapes, so that
     `\303\251` is `é`.
   - Remove the `a/` or `b/` in front.
   - For `rename from <old>` and `rename to <new>`, or `copy from` and `copy to`, take both
     paths, unquoted.
   - For any other file with no `+++ ` line, take the path of
     `diff --git a/<path> b/<path>`.

   Write each path once, one per line, to `<reports>/changed-files.txt`, which is
   `<paths>`. Also write them to `<reports>/folder-paths.txt`, which is `<folder
   paths>`: a path of the diff at `qory.review_session.diff` as it is, and a path of an
   entry as `<name>: <path>`. When a diff cannot be
   read, stop the run as "Failures" lists, with "The review of the change did not start,
   because its diff could not be read."
2. Run `<skill folder>/checks.cjs screens --inputs <inputs> --files <folder paths> --list
   <folder>/.notes/screen-files.txt`. With 0, pass the line that starts with `Check the
   review for screen changes: ` unchanged to `acceptance-reviewer`, and, when it ends with
   ", and <n> more.", the path `<folder>/.notes/screen-files.txt` after it. With a line
   `needs a demo criterion for a screen change: `, run `<skill folder>/checks.cjs
   go-back --inputs <inputs> --screens <folder>/.notes/screen-files.txt`. With 1, or a last
   line that starts with "Start no reviewer", start no reviewer, run no verdict, and end with
   the first line that it printed. With another last line of it, 2 or 3 of it, or 2 or 3 of
   `screens`, end as "Failures" lists for the checks script.
   When `screens` exits with 1, stop the run as "Failures" lists, with "The run stopped at
   the check of the screen changes, because its format checks could not load."
3. Run `<skill folder>/checks.cjs panel --names "${qory:agents/reviewers}" --files <paths>`,
   with `<previous>` at the end. Start each member of a `Start:` line in turn, each in the
   foreground. After "Run panel again with --after <n>", run it again so once those members
   returned, and start the members of its `Start:` lines. With 1, start no member, and stop
   the run as "Failures" lists, with "The run stopped at the start of the reviewers, because
   the disk has no room for their copies of the working folder." With 2 or more, end as
   "Failures" lists for the checks script.

The pictures of the changed pages: run `<skill folder>/checks.cjs pictures --inputs
<inputs>`, once. `<pictures>` is its line that starts with "Pictures of the changed pages:".
With no such line, there are no pictures. Keep its line that starts with "Nobody looked at"
for "The round". With another exit than 0, go on with the lines that it printed.

Before each start, run `notes <agent> --files <paths>` and count the start with
`review-implementation-1-<agent>` as `<name>`. When `starts` exits with 1, start no
reviewer for that name.

Pass each reviewer `<inputs>` and nothing else, except `<pictures>`, the unchanged line,
which each reviewer gets after it when there are pictures, the lines of
step 2, those of `<skill folder>/checks.cjs left-out`, run once and passed unchanged, and,
with a version of `feedback`, the line "The points of feedback:
<folder>/feedback/main/v<F>/feedback.json", which `acceptance-reviewer` gets after it, and
`<lock>` and `<criteria>`, which `test-reviewer` gets after it, in that order, when they
exist. For "A work item with no acceptance criteria" of `running-a-software-workflow`,
`acceptance-reviewer` also gets its lines. It also gets each line "Cannot be built:
<step>" that `resume` printed, with the lines under it, and with a version of `questions`
in `<folder>/index.json` the line "The newest questions:
<folder>/questions/main/v<Q>/questions.json", with `<Q>` the newest version with no
`cancelled` set to `true`. Read no report, start no reviewer again, and fix no report.

## The round

Run `<skill folder>/checks.cjs findings round <reports> --reviewers <names> <suite>
<previous>` once. `<names>` is the agent name of each member of a `Start:` line, also one
whose start `starts` refused, joined by commas, in the order of the `Start:` lines.

- With 0, when `resume` printed a line "Cannot be built:", run `<skill folder>/checks.cjs
  cannot-build --inputs <inputs> <reports> --reviewers <names> <suite> <previous>` once, with
  the same values. With 1, or a last line that starts with "Stopped:", run no verdict, and end
  with the lines that it printed before its last line, then the line that starts with "Nobody
  looked at", when there is one.
- With 0 and no such stop, run `<skill folder>/checks.cjs go-back --inputs <inputs> <reports>
  --reviewers <names> <suite> <previous>` once, with the same values. With 1, or a last line
  that starts with "Start no reviewer", end as after "Stopped:". Otherwise, with 0, run no
  verdict, and end with the last line of `findings round`, then the line that starts with
  "Nobody looked at", when there is one.
- With 2 or 3 of any, end as "Failures" lists for the checks script.

## Changes requested

Run `<qory> run verdict changes-requested` with no point, and end with each line that the
case lists, also when the command fails.

## Failures

For a build plan that cannot be read, stop the run as "Failures" of `running-a-workflow`
lists, with "The review of the change did not start, because the build plan could not be
read."
