---
name: writing-submissions
description: Load before you write the title and the text of the pull request of a Build run.
---

# Writing submissions

Load ${qory:skills/artifact-text} before you write.

## The file

Write `.reports/submission.md` in the artifact folder, once. The verb `report-build` renders
the result tables, so type no result: no count, no pass or fail and no time. The first line
is `# <title>`, in the imperative mood, in the words of `## Summary` of the build plan.

## The limits

- The title is one line of at most 256 characters, with no control or invisible character.
- The text after the title has at most 20000 characters, no control character but tab, line
  feed and carriage return, and no invisible character. No line starts with
  `<!-- qory:start -->` or `<!-- qory:end -->`.
- No secret, key or token.

## The sources

State a fact only when `build-plan.md`, `.reports/build-ledger.json` or a record of a check
under `.reports/runs/` shows it. `## Change` has one item per built deliverable
that the session passes you.

## Disclosed

`## Disclosed` lists:

- each item of `Left out:` in the `report` of the newest row of a built deliverable or a fix,
  and each planned change that is not built;
- each known limit that a record states;
- each check that did not run: a check in `## Commands` of the build plan that has no record,
  and each check that a record shows as not run. A command that starts the app is no check.

When a record shows none of these, write `Nothing.`

## The fast track

A change on the fast track has no build plan: the session passes you the approved
`proposal.md` in its place. Its sources are that proposal, the row `small-change` of the
ledger and the records of the checks.

- The title and `## Problem` use the words of `## Summary` of the proposal.
- `## Change` has one item: the exact change of the first line of `## Track`, "Fast track:
  <kind>. <exact change>", in plain words, and the files that the line lists. When the
  session also passes you points of feedback of members, that item states the whole change
  from the base, with its final values: the exact change of `## Track` as the points changed
  it. It lists the files of the `report` of every `done` row `small-change` and `fix:p<N>`
  of the ledger after its newest `done` row `revert` that qory pushed, not only of the
  newest: a revert takes back the change of each row before it. A `done` row `revert` whose
  `commit` differs from its `base` while the head of the checkout is still that `base` is
  one that qory did not push, and it takes back nothing.
- `## Disclosed` lists each item of `Left out:` in the `report` of the row `small-change`,
  each known limit that a record states, and each check in `## Commands` of the proposal
  that has no record. A command that starts the app is no check.
