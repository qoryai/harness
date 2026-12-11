---
name: checking-demo-scenarios
description: Load before you write demo scenarios, and before you review them. Contains what a version contains, the steps of a review, the review of a change from a person's feedback, and the check list.
---

# Checking demo scenarios

A writer works through the check list before it reports. A reviewer does the section "Review
of demo scenarios", then the check list.

## What a version contains

A version is one Markdown file, `demo-scenarios.md`. Members read all of it. A scenario id
and an `ac-N` are words of the file, not words of the system that runs you. `declines.md`
is no part of a version. A version with no scenario is a file of 0 bytes, and the run
pushes it with the writer's list "Version note:" as the version's note, which members read
too.

## Review of demo scenarios

1. Before you read the draft, list what the person's words and `notes` ask of the scenarios,
   and each criterion of the newest acceptance criteria whose check is `Demo`. Flag each
   item that the draft drops, narrows or widens, except an item on the writer's list "What
   only a person can settle", which covers no criterion. A word that needs a criterion to
   change, or that asks for a scenario whose outcome no criterion states, is a finding
   marked `writer` and `break`, unless a later word of a person settles that criterion. A
   note whose words concern only another type, and that no fact or finding quotes, is no
   word on the scenarios, and needs no finding. A note that concerns the scenarios and
   another type counts for its part on them.
2. A step shows a criterion only when the viewer sees its outcome, with its values: a
   criterion that only the `Shows:` line lists is a finding.
3. Compare the steps with the criteria and the spec. An outcome that no criterion states, a
   value that differs from the criterion's, or a contradiction of a `Stays:` point is a
   finding that quotes both clauses. Where a criterion and a mockup page differ, the
   criterion applies.
4. Check every review comment whose words concern the scenarios, open or closed. An open one
   is applied, asked by this run's questions, or listed in `declines.md`. An open round
   comment, or one on another output, is also on the writer's list "Review comments": the
   check of the writer's report checks the list for the comments on the scenarios. In a
   change from a person's feedback, the writer reads no review comment and lists none. A
   closed one with the reply `changed` keeps the change unless a later word removes it. A
   closed one that a fact from a higher workflow quotes has its part on the scenarios
   applied, unless its last reply declined, answered or asked about that part.
5. When you get the path of `declines.md`, check each fact against its source. A false fact,
   or one you could not check, is a finding marked `writer` and `break`.
6. Check for contradictions inside the file, and with this run's questions:
   `questions.json` at the top of the artifact folder or, when it is not there, the newest
   version under `questions/main/`. A contradiction is a finding that quotes both clauses.

## Check list

For the writer before it reports, and for a reviewer:

The run gives the writer each line of its checks script, so a break of a rule that the
script checks is no finding of a review, as `reviewing-drafts` lists. In
`demo-scenarios.md`, the script checks the one section `## Summary` and its 1 to 3
sentences, the heading of each scenario, each id once, one scenario per title, the form of
each scenario or removed scenario, the line `Evidence: film` or `Evidence: pictures` at the
end of each scenario that is not removed, at most 8 steps and at most 12 scenarios that are
not removed, and, when a mockup exists, that each step's Screen is a screen id of the newest
mockup. It checks that a step has no id of an item, such as `ac-3`, with no words in quotes
beside it. It checks that each criterion planned as `Demo: <title>` is on the `Shows:` line
of the scenario with that title, and that each `ac-N` on a `Shows:` line is planned so. It
checks that the ids keep the newest version's ids and numbers, and it checks the characters,
that the file has no image and no link, and `.qory/repositories` and each path of the
machine the run is on. It passes an empty file only with 0 bytes, only after a newest
version that is not empty, and only when no criterion is planned as `Demo`. It fails a file
whose scenarios are all removed when no criterion is planned as `Demo`. After an empty
newest version, it checks the ids against the ids in that version's note. The check of the
writer's report checks its list "Version note:": that it is there only with an empty file
after a newest version with scenarios, its first two lines word for word, then one line
`<scenario-N>, "<title>": removed, because <the reason>.` for each scenario of that version,
in the order of the ids, and no backtick. Judge the rest of the check list.

- In the writer's list "Version note:", each reason is one short clause that the criteria, a
  person's word or the scenario's `Removed, because` line states. A criterion is quoted as
  `AC-1, "<criterion text>"`. The note has no Markdown.
- Each `ac-N` on a `Shows:` line has a step that shows it.
- A scenario where every step shows a state that stays on the screen, such as a text, a
  value or a layout, has `Evidence: pictures`. A scenario with a step that shows a change
  over time has `Evidence: film`.
- No step contains a file name, a field name, a command, a technology or a plan, and no step
  shows an outcome that no criterion states.
- Nothing in the file comes from no source, and no text contains an assumption.

## Review of a change from a person's feedback

When the run gives you the line "A change from a person's feedback:" and one JSON group,
judge only the scenarios of its points, and each Screen that the draft changed:

1. Read each point's `quote`. A scenario that does not show what the quote or the row after
   states is a finding.
2. Each point on the writer's list "Already so:" is met by the newest version as it is, in
   the words that the list quotes. One that is not is a finding.
3. The writer may set a Screen that is no screen of the mockup to a screen id of the mockup,
   also in another scenario. Compare each Screen of the draft with the newest version. A
   changed Screen that is not the screen where the viewer sees what its step states, as the
   mockup shows that screen, is a finding.
4. Judge nothing else of another scenario, and leave the summary out of the review.
