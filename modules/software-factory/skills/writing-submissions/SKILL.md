---
name: writing-submissions
description: Load before you write the title and the text of the pull request of a Build run.
---

# Writing submissions

Load ${qory:skills/artifact-text} before you write.

## The file

Write `.reports/submission.md` in the artifact folder, once. The verb `report-build` renders
the result tables, so type no result: no count, no pass or fail and no time. The first line
is `# <title>`, in the imperative mood, in the words of `## Summary` of the build plan. The
text after it has two parts and nothing else: `## Problem`, why the change is needed, and
`## Change`, what changed.

## The limits

- The title is one line of at most 256 characters, with no control or invisible character.
- The text after the title has at most 20000 characters, no control character but tab, line
  feed and carriage return, and no invisible character. No line starts with
  `<!-- qory:start -->` or `<!-- qory:end -->`.
- No secret, key or token.

## The sources

State a fact only when `build-plan.md`, `.reports/build-ledger.json` or the `feedback.json`
that the session passes you shows it. `## Change` has one item per built deliverable that the
session passes you.

A point of `feedback.json` with the `sort` `fix` and a `done` row `fix:<id>` in the ledger
changes what the plan states: the title, `## Problem` and `## Change` give each value as the
point changed it. Of two such points on one value, use the later.

## The parts that the steps left out

With the line "Left out by the steps:" in the prompt, also write `.reports/left-out.md` in
the artifact folder, once: one line for each line under it, in the same order, and no other
line. Each starts with the same `- <step>, pass <N>, item <n>: `. Look for the part in the
code of the working folder and in the later rows of the ledger:

- The code has the whole part: write only `built` after the colon.
- It does not, or you are not sure: write what the change does not do and what that means for
  the people who use it, in one sentence of at most 300 characters that a member
  understands. Name no step, file, path or link, and write no code. A member reads it in the
  build report.

A part with a `shortcut:` comment is not built while the code has that limit.

## The fast track

A change on the fast track has no build plan: the session passes you the approved
`proposal.md` in its place. Its sources are that proposal and the ledger.

- The title and `## Problem` use the words of `## Summary` of the proposal.
- `## Change` has one item: the exact change of the first line of `## Track`, "Fast track:
  <kind>. <exact change>", in plain words, and the files that the line lists. In `a version
  update`, it also states the changes of tests, code and settings, with their files, from
  the `report` of the `done` rows that count, as this item lists. When the session also
  passes you points of feedback of members, that item states the whole change from the base,
  with its final values: the exact change of `## Track` as the points changed it. It lists
  the files of the `report` of every `done` row `small-change` and `fix:p<N>` of the ledger
  after its newest `done` row `revert` that qory pushed, not only of the newest: a revert
  takes back the change of each row before it. A `done` row `revert` whose `commit` differs
  from its `base` while the head of the checkout is still that `base` is one that qory did
  not push, and it takes back nothing.
