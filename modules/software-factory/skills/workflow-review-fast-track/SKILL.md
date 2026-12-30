---
name: workflow-review-fast-track
description: "Review the change of a Build run on the fast track as a review session, in a run of the workflow review-fast-track."
---

# Review (fast track)

This workflow requires subagents. The session is a review session: it reviews the change
that `implement-fast-track` committed and prints the findings of the round. It writes
nothing in the checkout, and reads no build plan or acceptance lock.

Before step 1, load ${qory:skills/run-artifacts}, ${qory:skills/running-a-workflow}, then
${qory:skills/running-a-software-workflow}. There, `<workflow>` is `review-fast-track`, and
`<output>` stands for "review of the change". Without one, start nothing and end with "The
run could not load the rules it needs, so the review of the change did not start."

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill. `<inputs>` is the path of the input file. `<folder>` is the artifact folder.
`<reports>` is `qory.review_session.reports`. `<suite>` is
`--suite <qory.review_session.suite_result>`, and `<previous>` is `--previous
<qory.review_session.previous_findings>`, each when the input file has that member, else
nothing.

Write `points.json` only for an end through "Points" of `running-a-workflow`, and no other
file. Run no `step begin` and no `step end`.

## The order of the run

1. Pull, then run `<qory> work-item show`, then `<skill folder>/checks.cjs resume` once.
   Take `<F>`, the largest `number` of the versions of `feedback` in `<folder>/index.json`
   with no `cancelled` set to `true`, and read
   `<folder>/feedback/main/v<F>/feedback.json`. Each entry of its `points` whose `sort` is
   `fix`, or `criterion-change` with the `output` `acceptance-criteria`, is a point of
   feedback. Do not take them from `feedback points`: it lists only a point that no step has
   built yet.
2. When the input file has no `qory.review_session`, or `<reports>`,
   `qory.review_session.diff` or `qory.start_artifacts` is missing, start nothing and stop
   the run as "Failures" lists, with "The review of the change did not start, because the
   input file has no review session."
3. When `work-item show` printed a `run.id`, run
   `<skill folder>/checks.cjs go-back --inputs <inputs>`. With 1, or a last line that starts
   with "Start no reviewer", start no reviewer, run no verdict, and end with the lines that it
   printed before its last line. With 2 or 3, end as "Failures" lists for the checks script.
4. Do "The reviewer", then "The round".

## The reviewer

The reviewer is ${qory:agents/code-reviewer}, the one member of the group role
`small-change-reviewers`. Start no other reviewer.

Before the start, run `<skill folder>/checks.cjs notes code-reviewer` with no `--files`,
and count the start with `review-fast-track-1-code-reviewer` as `<name>`. When `starts`
exits with 1, start no reviewer.

Start it in the foreground. Pass it the path of the input file, `<inputs>`, and the path
`<folder>/feedback/main/v<F>/feedback.json` of step 1 of "The order of the run" when it
has a point of feedback, and each line "Cannot be built: <step>" that `resume` printed,
with the lines under it. Pass nothing else. The reviewer checks that the change meets each
point. It reads the commit, the diff, the other folders of the change in `repositories`,
the earlier findings, and `reports` and `suite_result` of `qory.review_session`. Read no
report, start it once, and fix no report.

## The round

Run `<skill folder>/checks.cjs findings round <reports> --reviewers code-reviewer <suite>
<previous>` once.

- With 0, when `resume` printed a line "Cannot be built:", run `<skill folder>/checks.cjs
  cannot-build --inputs <inputs> <reports> --reviewers code-reviewer <suite> <previous>` once.
  With 1, or a last line that starts with "Stopped:", run no verdict, and end with the lines
  that it printed before its last line.
- With 0 otherwise, run no verdict, and end with the last line of `findings round`. qory then
  sends the verdict: `changes-requested` while a blocking finding of the stage is open, else
  `passed`.
- With 2 or 3 of either, end as "Failures" lists for the checks script.
