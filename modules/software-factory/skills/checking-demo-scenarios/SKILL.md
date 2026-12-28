---
name: checking-demo-scenarios
description: Load before you write demo scenarios, and before you review them. Contains the review steps and the check list.
---

# Checking demo scenarios

A writer works through the check list before it reports. A reviewer does the section "Review
of demo scenarios", then the check list.

## Review of demo scenarios

1. Before you read the draft, list what the person's words and `notes` ask of the scenarios,
   and each criterion of the newest acceptance criteria planned as `Demo`. Each item that
   the draft drops, narrows or widens is a finding, other than one on the writer's list
   "What only a person can settle". A word that needs a criterion changed, or a scenario
   outcome that no criterion states, is a finding marked `writer` and `break`, unless a
   later word of a person settles it.
2. A criterion that only the `Shows:` line lists, with no step where the viewer sees its
   outcome and values, is a finding.
3. An outcome that no criterion states, a value that differs from the criterion's, or a
   contradiction of a point of the spec's `## Not in this work item` is a finding that quotes
   both clauses. A criterion wins over a mockup page.
4. Each open review comment on the scenarios is applied, asked, or listed in `declines.md`.
   A closed one with the reply `changed` keeps its change unless a later word removes it.
5. When you get the path of `declines.md`, check each fact against its source. A false fact,
   or one you could not check, is a finding marked `writer` and `break`.
6. A contradiction inside the file, or with this run's questions, is a finding that quotes
   both clauses.

## Check list

A break of a rule of the checks script is no finding, such as: each step's Screen is a
screen id of the newest mockup; each criterion planned as `Demo: <title>` is on the `Shows:`
line of the scenario with that title, and each `ac-N` there is planned so or as `Person`;
the file has no image. Judge the rest:

- In the writer's list "Version note:", each reason is one short clause that the criteria, a
  person's word or the scenario's `Removed, because` line states. The note has no Markdown.
- The `Intro:` of a scenario is one or two sentences, at most 25 words, on what the viewer
  sees next. It agrees with the steps, and a person who has not read the spec understands it.
- With the lines "What a demo can show:", a Starting state or a step that they do not
  allow, or a result that they say no picture shows, is a finding. A part of a criterion
  that is left out for this reason is no finding: a test shows it. A page of another
  system is a finding, unless the Starting state and the result of the step name it as a
  stand-in inside the app.
- No step contains a file name, a field name, a command, a technology or a plan.

## Review of a change from a person's feedback

When the run gives you the line "A change from a person's feedback:" and one JSON group,
judge only the scenarios of its points, and in the others what steps 3 and 4 list:

1. Read each point's `quote`. A scenario that does not show what the quote or the row after
   states is a finding. So is a break of the check list's rules on "What a demo can show:"
   and on `Intro:`.
2. Each point on the writer's list "Already so:" is met by the newest version as it is, in
   the words that the list quotes. One that is not is a finding.
3. A changed Screen that is not the screen where the viewer sees what its step states, as
   the mockup shows that screen, is a finding.
4. Compare each other scenario with the newest version. An `Intro:`, a Starting state, a step
   or a result that a row after, or a removed criterion, makes wrong is a finding, changed or
   not. So is any other change there, but a Screen or an `Intro:` that the checks script
   asked for. Judge nothing else there, and leave the summary out of the review.
