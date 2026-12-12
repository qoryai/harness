---
name: checking-specs
description: Load before you write or review a spec and its acceptance criteria. Contains what a version contains, the steps of a review, the review of a change from a person's feedback, and the check list.
---

# Checking specs

A writer works through the check list before it reports. A reviewer does the section
"Review of a spec", then the check list, and reads both drafts together, so that a rule and
its criteria cannot drift apart.

## What a version contains

A `spec` version is one file, `spec.md`, and an `acceptance-criteria` version is one file,
`acceptance-criteria.json`. Members read all of both: the summary, and each criterion's
text, check and reason. An `ac-N` is a term that members read,
not a word of the system that runs you. `declines.md` is no part of a version.

## Review of a spec

1. Before you read the drafts, list what the person's words ask, also in `notes`, in a
   person's word that a fact or finding quotes, in the newest proposal, in the answers and
   the decided questions, and in the review comments whose words concern the spec or the
   criteria. A quote that differs from its source is a finding. Flag each item that the
   drafts drop, narrow or widen, such as a value that a decided question settles and the
   spec leaves out, unless the writer's list "What only a person can settle" or a `Stays:`
   point covers it. A step that a source settles, as the rule "Decide or ask" of
   `writing-questions` lists, widens nothing. A note whose words concern only a type other
   than the spec and the criteria, and that no fact or finding quotes, is no word on them,
   and needs no finding. A note that concerns them and another type counts for its part on
   them.
2. Compare each `ac-N` with the criterion of the same id in the newest version under
   `acceptance-criteria/main/`. A criterion whose text moved to another id, so that an id
   now states another criterion, is a finding.
3. A rule with no criterion, a criterion that rests on no rule, and a criterion whose values
   differ from its rule are findings that quote both. A rule whose "After" waits for an
   answer needs no criterion. The table of a `### Versions` part is one rule, with one
   criterion.
4. `Demo` on a criterion that no person can see in the UI, or `Tests` on one that a person
   sees on a mockup screen that a part names, is a finding. A ticket that changes what
   people see on a screen with no `Demo` criterion, or a ticket that changes nothing people
   see on a screen with one, is a finding.
5. A criterion dropped or merged to stay at 7 criteria that are not removed is a finding,
   marked `writer` and `break`. The count of criteria is no finding by itself.
6. Check each rule against its source. A file `example-org/web: src/cart.ts` is at
   `.qory/repositories/example-org/web/src/cart.ts` in the working folder. A rule on a page
   of the proposal's `sources.json` states only what the entry or the proposal states. List
   a rule that rests on another page under "Unverified:".
7. Of the review comments whose words concern the spec or the criteria, an open one is
   applied, asked by this run's questions or listed in `declines.md`. An open round comment,
   or one on another output, is also on the writer's list "Review comments": the check of
   the writer's report checks the list for the comments on the spec and the criteria. In a
   change from a person's feedback, the writer reads no review comment and lists none. A
   closed one with the reply `changed` keeps the change unless a later word removes it. A
   closed one that a fact from a higher workflow quotes has its part on the spec or the
   criteria applied, unless its last reply declined, answered or asked about that part.
8. When you get the path of `declines.md`, check each fact against its source. A false fact,
   or one you could not check, is a finding marked `writer` and `break`.
9. A contradiction inside or between the drafts, or with this run's questions, is a finding.
   The questions are `questions.json` at the top of the artifact folder or, when it is not
   there, the newest version under `questions/main/`.

## Check list

The run gives the writer each line of its checks script, so a break of a rule that the
script checks is no finding of a review, as `reviewing-drafts` lists. In `spec.md`, the
script checks the four sections in order, at least one part under `## Changes`, the table
with the columns "Rule", "Today" and "After" that opens each part, no second table with the
columns "Today" and "After" in a part, the summary of 1 to 3 sentences, the limit of 450
words, and at most 3 points per part. It checks that no rule of a part other than
`### Versions` has an id of an item, such as `ac-3` or `q4`, with no words in quotes beside
it, or a file name with a folder, such as `src/cart.ts`. It checks that the first sentence
of the background is "This spec follows the ticket." or links to `work_item.url` when the
inputs have one, and that no part has a Mermaid block. It checks that a part with the point
`Mockup screen: <screen id>` has it as its first point, with exactly one screen id and no
other word, that no version today or after in a
`### Versions` part is a range, such as ^4.2, 4.2+, "at least 4.2" or "the newest release",
and that each "After" that starts "Waits for the answer" is
"Waits for the answer on <the point>.". It checks that `## Sources` has no link to
`work_item.url` or `ticket.url` of the inputs. In `acceptance-criteria.json`, it checks the
members against the schema of the type, each id as `ac-` and a number once, the summary of 1
to 3 sentences, each criterion that is not removed as one sentence of at most 25 words with
the check `Demo: <title>` or `Tests`, and that the ids keep the newest version's ids and
numbers. In both, it checks the characters, `.qory/repositories` and each path of the
machine the run is on, and in `spec.md` each link and that it has no `![`, `<img` or `<svg`,
also inside code. In the writer's report, it checks the item "Add: Split the work item:"
under "What only a person can settle" while more than 7 criteria are not removed, except in
a change from a person's feedback, and except after a person answered "Keep all <n> criteria
in this work item." for at least that number. Judge the rest of the check list.

- The background starts with one sentence that names the proposal version, or "This spec
  follows the ticket.", and adds only facts that the run found.
- A part that changes a screen has `Mockup screen: <screen id>` as its first point.
- No part has a wireframe drawn in text, such as boxes of characters in a code block.
- No rule has an id that the script does not find, such as one beside its words in quotes, a
  file name with no folder or one that starts with `/`, a path with no extension, such as
  `src/Makefile`, a folder, such as `src/replies/`, a field name, a technology or a plan,
  except a package, its version and a setting that a move to newer versions changes.
- In a move to newer versions, a `### Versions` part has one row per package that moves,
  with its version today and after as numbers. `managing-dependencies` lists which packages
  move and the other findings of such a move.
- A part that follows the recommended option of an open question has one point on what
  changes with another answer. A rule that waits for a question with no recommended option
  has the "After" "Waits for the answer on <the point>."
- Each exclusion that a person recorded is a `Stays:` point with its reason, and no rule
  contradicts it.
- Each criterion is one checkable statement, and no text states a criterion as met.
- A criterion on internal work, such as lint, type checks, a build, passing tests or CI, is
  no finding: the writer drops it.
- The drafts follow the latest word of a person. Nothing in them comes from no source.
- "Sources" lists every page and file used, and no ticket, comment, answer or review
  comment.

## Review of a change from a person's feedback

When the run gives you the line "A change from a person's feedback:" and one JSON group, do
these steps in place of "Review of a spec", then the check list for the criteria of the
group's points only:

1. Read each point's `quote`, and the group's `wording` when it has one. Compare each
   changed or added criterion with them: a condition or a number that the criterion drops,
   narrows or widens is a finding.
2. Each point on the writer's list "Already so:" is met by the newest version as it is, in
   the words that the list quotes. One that is not is a finding.
3. Judge no other criterion, and leave `spec.md` and the `summary` out of the review.
