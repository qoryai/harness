---
name: workflow-review-a-small-change
description: "Review the change of a Build run on the fast track as a review session: start code-reviewer, the one member of the group role small-change-reviewers, which writes one report into the report folder, and print the findings of the round from that report, the earlier findings and the result of the full suite. The work item has no build plan and no acceptance lock, and the session needs no row of the build ledger, so it reads none of the three. qory sends the verdict of the round. Use in a headless run of the workflow review-a-small-change."
---

# Review a small change

This workflow requires subagents. The session is a review session: it reviews the change
that `make-a-small-change` committed, in a checkout that it cannot write, and prints the
findings of the round. qory runs the full suite before the session, and sends the verdict
of the round after it.

The work item is on the fast track. It has no build plan and no acceptance lock, and this
session needs no row of the build ledger, so it reads none of the three. The reviewer reads
the approved proposal, the points of feedback, the diff, the result of the suite and the
earlier findings.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<workflow>` is
  `review-a-small-change`. The session pushes no artifact, and in the lines of its section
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
ends in `/in/inputs.json`. `<folder>` is the artifact folder that the pull prints.
`<reports>` is the report folder, `qory.review_session.reports`, and `<suite>` is the
result of the full suite, `qory.review_session.suite_result`. `<previous>` is
`--previous <qory.review_session.previous_findings>`, the file of the earlier findings of
the stage, when the input file has that member, and nothing when it has none.

## What the session writes

Write nothing in the checkout: the review changes no file of the change. The files are:

- `<reports>/code-reviewer.json`, the report of the reviewer, which only the reviewer
  writes;
- the files under `<folder>/.reports/` that the checks script writes.

Write `points.json` in `<folder>` only for an end through "Points" of `running-a-workflow`,
and write no outbox file, no build report and no submission text. Start no agent that is
not the reviewer. The tool guard lets the reviewer write only its report.

## The order of the run

1. Pull, then run `<qory> work-item show`. Run no `resume`: the session has no step of the
   build ledger. Then take the points of feedback: take `<F>`, the largest `number` of the
   versions of `feedback` in `<folder>/index.json` with no `cancelled` set to `true`, and
   read `<folder>/feedback/main/v<F>/feedback.json` with the file tool of your runtime. Each
   entry of its `points` whose `sort` is `fix` is a point of feedback. Do not take them from
   `feedback points`: it lists only a point that no step has built yet. With no version of
   `feedback`, the work item has no point.
2. When the input file has no `qory.review_session`, or `<reports>`, `<suite>`,
   `qory.review_session.diff` or `qory.start_artifacts` is missing, start nothing and end
   as "Failures" lists, with "The review of the change did not start, because the input
   file has no review session."
3. Do "The reviewer", then "The round".

## The reviewer

The reviewer is ${qory:agents/code-reviewer}, the one member of the group role
`small-change-reviewers`. It has no `paths`, so it starts in every run. Start no other
reviewer.

Before the start, run `<skill folder>/checks.cjs notes code-reviewer` with no `--files`,
and count the start, as "Starting agents" and "Count the starts" of `running-a-workflow`
list, with `review-a-small-change-1-code-reviewer` as `<name>`. When `starts` exits with 1,
start no reviewer: its missing report counts in "The round".

Start the reviewer in the foreground. Pass it the path of the input file, `<inputs>`, and
the path `<folder>/feedback/main/v<F>/feedback.json` of step 1 of "The order of the run" when
it has a point of feedback. Pass nothing else. The reviewer checks that the change meets each
point. It reads every value of
the review from `qory.review_session` of the input file, which qory writes: the commit, the
diff, the other folders of the change in `repositories`, the earlier findings, `<reports>`
and `<suite>`. It also reads `track` of the input
file, and the approved proposal in the folder `qory.start_artifacts`. It writes
`<reports>/code-reviewer.json`. Read no report of the reviewer, start it once, and fix no
report: "The round" decides.

## The round

Run `<skill folder>/checks.cjs findings round <reports> --reviewers code-reviewer --suite
<suite>` once, with `<previous>` at the end. It reads the report and `<suite>` once. A
reviewer that wrote no valid report is one blocking finding, and so is a suite that failed
or did not run. It prints a line per finding, with its proof on the next line. Each earlier
finding of the reviewer that its report neither repeats nor closes stays open.

- With 0 or 1, run no verdict, and end with the last line of `findings round`. After the
  session, qory posts the report to the findings of the work item, and sends the verdict:
  `changes-requested` while a blocking finding of the stage is open, else `passed`.
- With 2 or 3, end as "Failures" lists for the checks script.

## Failures

A checks script exit of 2, 3 or 4, a skill that does not load and an input file with no
review session end the run as "Failures" of `running-a-workflow` lists. The session runs no
ledger step, so it runs no `step begin` and no `step end`.
