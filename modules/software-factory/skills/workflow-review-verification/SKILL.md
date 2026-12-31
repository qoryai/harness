---
name: workflow-review-verification
description: "Review the verification of a Verify run as a review session, in a run of the workflow review-verification."
---

# Review verification

This workflow requires subagents. The session reviews the newest verification of the stage
and the change under it. It changes no file, pushes no artifact and records no verdict.

Before step 1, load ${qory:skills/run-artifacts}, ${qory:skills/running-a-workflow}, then
${qory:skills/running-a-software-workflow}. There, `<workflow>` is `review-verification`,
and `<output>` stands for "review of the verification". Without one, start nothing and end
with "The run could not load the rules it needs, so the verification was not reviewed."

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill. `<inputs>` is the path of the input file. `<reports>` is
`qory.review_session.reports`. `<previous>` is
`--previous <qory.review_session.previous_findings>` when the input file has that member,
else nothing. `<lines>` is the lines of "A work item with no acceptance criteria" of
`running-a-software-workflow` for such a work item, else the line "No criterion with the
check Tests." when step 1 prints it, else nothing.

Write `points.json` only for an end through "Points" of `running-a-workflow`, and no other
file. Start no agent but the two reviewers.

## The order of the run

1. Pull, then run `<qory> work-item show`, then `<skill folder>/checks.cjs resume` once. Run
   no `step begin`, no `step end` and no `checks.cjs fixes`. For a work item
   with acceptance criteria, also run `<skill folder>/checks.cjs matrix --tests`.
2. When the input file has no `qory.review_session`, or `<reports>`,
   `qory.review_session.commit`, `qory.review_session.diff`, `qory.step_results` or
   `qory.start_artifacts` is missing, start nothing and stop the run as "Failures" lists,
   with "The verification was not reviewed, because the input file has no review session or
   no step results."
3. Do "The reviewers", then "The round".

The stage has no verification of the commit when `qory.review_session.verification` is
missing, or that file's `target_version` is not `qory.review_session.commit` or its
`criteria_version` is not `criteria.version` of the newest `acceptance-lock.json` in
`qory.start_artifacts`, or with no lock the approved version of `acceptance-criteria` there.
Go on.

For a work item with no acceptance criteria, a missing `qory.step_results` is no reason to
end in step 2, and no `criteria_version` is compared: the work item has no lock. With the
line "No criterion with the check Tests.", a missing `qory.step_results` is no reason to end
in step 2 either.

## The reviewers

Start ${qory:agents/tamper-reviewer}, then ${qory:agents/verification-reviewer}, each in
the foreground. Before each start, run `<skill folder>/checks.cjs notes <agent>` with no
`--files`, and count the start with `review-verification-1-<agent>` as `<name>`. When
`starts` exits with 1, start no reviewer for that name. Pass each reviewer `<inputs>` and
`<lines>`, and nothing else. For the verification reviewer, run `<skill folder>/checks.cjs
demo surface` once, and also give it the line "What a demo can show:" and the lines under
it, unchanged; with exit 1, give none. Run `<skill folder>/checks.cjs evidence` once too,
and give it each line that this prints, unchanged; with exit 2 or 3, end as "Failures" lists
for the checks script. Also give it each line "Cannot be built: <step>" that `resume`
printed, with the lines under it. Read no report, start no reviewer again, and fix no
report.

## The round

Run `<skill folder>/checks.cjs findings round <reports> --reviewers
tamper-reviewer,verification-reviewer` once, with `<previous>` at the end, and with no
`--suite`.

- With 0 and a last line that starts with "The review found nothing that blocks the
  change.", run no verdict, and end with "The review of the verification found no blocking
  finding." When the stage has no verification of the commit, end with "No verification to
  review." instead.
- With 0 otherwise, run no verdict, and end with the last line of `findings round`.
- With 2 or 3, end as "Failures" lists for the checks script.
