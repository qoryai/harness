---
name: workflow-review-verification
description: "Review the verification of a Verify run as a review session: start tamper-reviewer and verification-reviewer, and print the findings of the round. qory posts the reports, raises the findings of the newest verification of the stage and sends the verdict of Verify. Use in a headless run of the workflow review-verification."
---

# Review verification

This workflow requires subagents. The session is a review session: it reviews the
newest verification of the stage, which the session of `verify-implementation` pushed, and
the change under it, on a read-only copy of the commit of each folder of the change. It
changes no file, pushes no artifact and records no verdict: qory sends the verdict of Verify
after it.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<workflow>` is
  `review-verification`, and `<output>` stands for "review of the verification".
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`.

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the three cannot be loaded, start nothing and end with "The run could
not load the rules it needs, so the verification was not reviewed."

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill: put `running-a-workflow` in place of the last name of the folder that your runtime
states for this skill.

`<inputs>` is the path of the input file from the prompt. `<reports>` is
`qory.review_session.reports`. `<previous>` is
`--previous <qory.review_session.previous_findings>`, the file of the earlier findings of
the stage, when the input file has that member, and nothing when it has none.

## What the session writes

Write `points.json` in the artifact folder only for an end through "Points" of
`running-a-workflow`, and write no other file. Start no agent that is not one of the two
reviewers.

## The order of the run

1. Pull, then run `<qory> work-item show`. Then run `<skill folder>/checks.cjs resume` once,
   as item 1 of "The build ledger" of `running-a-software-workflow` lists. Run no
   `step begin` and no `step end`.
2. When the input file has no `qory.review_session`, or `<reports>`,
   `qory.review_session.commit`, `qory.review_session.diff`, `qory.step_results` or
   `qory.start_artifacts` is missing, start nothing and end as "Failures" lists, with "The
   verification was not reviewed, because the input file has no review session or no step
   results."
3. Do "The reviewers", then "The round".

The stage has no verification of the commit in three cases:
`qory.review_session.verification` is missing; `target_version` of that file is not
`qory.review_session.commit`; or `criteria_version` of that file is not `criteria.version`
of the newest `acceptance-lock.json` in the folder `qory.start_artifacts`. Read the two
files to know. Go on:
`verification-reviewer` then writes a report with no finding, and qory raises a finding for
the missing verification.

## The reviewers

The reviewers are the members of the group role `verify-reviewers`:
${qory:agents/tamper-reviewer} and ${qory:agents/verification-reviewer} both start in every
run. Start `tamper-reviewer` first, then `verification-reviewer`, each in the foreground.

Before each start, run `<skill folder>/checks.cjs notes <agent>` with no `--files`, and
count the start, as "Starting agents" and "Count the starts" of `running-a-workflow` list,
with `review-verification-1-<agent>` as `<name>`. When `starts` exits with 1, start no
reviewer for that name: its missing report counts in "The round".

Pass each reviewer the path of the input file, `<inputs>`, and nothing else.
`verification-reviewer` reads the pushed verification at
`qory.review_session.verification`. Each reviewer writes `<reports>/<agent>.json`. Read no
report of a reviewer, start no reviewer again, and fix no report: "The round" decides.

## The round

Run `<skill folder>/checks.cjs findings round <reports> --reviewers
tamper-reviewer,verification-reviewer` once, with `<previous>` at the end, and with no
`--suite`. A reviewer that wrote no valid report is one blocking finding.

- With 0, run no verdict, and end with "The review of the verification found no blocking
  finding." When the stage has no verification of the commit, end with "No verification to
  review." instead.
- With 1, run no verdict, and end with the last line of `findings round`.
- With 2 or 3, end as "Failures" lists for the checks script.

After the session, qory sends the verdict: `changes-requested` while a blocking finding
of the stage is open, else `passed`.

## Failures

A checks script exit of 2, 3 or 4, a skill that does not load and an input file with no
review session or no step results end the run as "Failures" of `running-a-workflow` lists.
