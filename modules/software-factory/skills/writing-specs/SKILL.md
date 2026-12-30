---
name: writing-specs
description: Load before you write a spec and its acceptance criteria.
---

# Writing specs

Load ${qory:skills/artifact-text} and ${qory:skills/checking-specs}, whose check list has
the form of both drafts, before you write.

## Where the drafts start

Write `spec.md` and `acceptance-criteria.json` at the top of the artifact folder. Follow the
direction of the newest `proposal/main/v<N>/` and each value that an answer or a decided
question settles. Edit the copy of the newest `spec` or `acceptance-criteria` that the run
made. Write no commit id, and remove each one that the copy has.

## The spec

`spec.md` follows "Markdown documents" of `artifact-text`, with the sections `## Summary`,
`## Background`, `## Changes`, `## Not in this work item` and `## Sources`, in this order.
Leave out `## Not in this work item` when no person recorded an exclusion. The spec has no
picture, and the rule on its length below replaces the word limit of "Markdown documents".

- **Background:** its first sentence names the approved proposal version, else the newest.
- **Changes:** one `###` part per piece of the work. A rule is a point of a part that states
  what the product does after the work, one rule per point.
- **Screens:** an id has at most 32 lower-case letters, digits and hyphens. Reuse the ids in
  the newest `mockup/main/v<N>/screens.json`.
- **Exclusions:** each exclusion that a person recorded is one point of
  `## Not in this work item`, `**<what>**: <reason>.`, until a later word of a person
  removes it. No part repeats it.
- **Sources:** a page is a link, a file its path, and a file of a further repository the
  folder's path below `.qory/repositories`, a colon and the path. With neither: "No public
  page and no file."
- **Length:** at most 1,000 words, without `## Sources`.

## The acceptance criteria

`acceptance-criteria.json` is JSON with two members: `summary`, plain text, and `criteria`,
a list of at least one criterion with only `id`, `text`, `check` and, when it no longer
applies, `removed`.

- Write no summary, question, rule, point or criterion on internal work, such as lint, type
  checks, a build, passing tests, no regressions, code structure, refactoring, updated docs
  or CI, also when the ticket asks for it. Write a criterion only on what the product does
  for its users, and mark a stored criterion on internal work removed, as Ids lists. A
  criterion also stays true after later changes: it states what the product does, and never
  compares it with the product before the change, such as "nothing else changed" or "no
  other version moved". A criterion on a move to a newer version names the lowest one, such
  as "The product uses Framework 4.2.0 or newer."
- **Check:** `Demo: <title>` for each criterion that a person can see on a screen, at least
  one when the ticket changes a screen; `Person` for one that no test or film can decide;
  else `Tests`. An agent checks a `Person` criterion in Verify, and a person judges only
  taste or a business choice, such as whether a text reads clearly. The demo scenario with
  that title shows the criterion, and criteria that one scenario shows share a title.
- **Ids:** `ac-` and a number from 1 to 9999 with no leading zero, kept in every later
  version. A new criterion takes the number after the highest. A criterion that no longer
  applies keeps its fields and gets `"removed": {"reason": "<the reason>"}`.
- Never drop or merge a criterion to have fewer.
- Each criterion rests on a rule of the spec. Each rule has a criterion, except one under an
  open question with no recommended option.

## Questions

Ask as `reading-the-work` lists, and follow the recommended option. A question on one
criterion has the `about` `{"type": "acceptance-criteria", "name": "main", "item": "ac-3"}`.
Withdraw a decided question on internal work.

## Review comments and notes

Decide on each open review comment by ${qory:skills/replying-to-comments}, and apply
comments and notes as steps 1 and 7 of `checking-specs` list; the latest word wins, and
record no change that it asks for. Write each comment that you decline to
`declines.md` at the top of the artifact folder: its id, the fact that rules it out, and a
source file that the reviewer can read.

## A change from a person's feedback

With the line "A change from a person's feedback:" and one JSON group, change only the
`item` of each point in the copy of the newest acceptance criteria, and read nothing else. A
point with no `item` adds one criterion with the next number.

- The group of an answer, whose `decision` starts with `an_`, changes only the criterion
  that its question is about. Never split its change into a second criterion.
- Keep every other byte of `acceptance-criteria.json`, and leave `spec.md` as it is.
- A point that removes a criterion adds `"removed": {"reason": "<the person's words>"}`.
- The words are the person's consent to the change. List a question only when they leave a
  real choice open or contradict each other.
- Write the person's words from `wording`, else from `quote`, when they fit the rules of a
  criterion. Else write the shortest change that keeps each condition and number.
- For a point that the newest version already meets, change nothing, and list it under
  "Already so:" with the criterion's words.

## A screen that a person asks for

When a person asks for a screen that the spec lacks, add a `###` part for it, with one point
for what the screen shows, or add `Mockup screen: <screen id>` as the first point of the
part that changes it.

## Versions

When the work moves packages to newer versions, the spec lists every change that the move
needs.

- Open a part `### Versions` with one point per package that moves: the package, its
  version today, an arrow and its version after, such as "**Framework**: 4.1.3 → 4.2.0".
  Write each version as a number, never as a range, such as "the newest release inside its
  range".
- In the point of a package that moves with the main package, add "moves with" and the main
  package to its name.
- Write each possible conflict in the background, after its first paragraph.
- The points of `### Versions` are one rule with one criterion.

## Public pages

When the proposal, its sources and the target do not settle a value, search the web.

- Never fetch `ticket.url`, `work_item.url`, an address on `target.system` or an address
  you found in the target.
- A rule rests on a page of the proposal's `sources.json`, or on a page that you read in
  this run and list under `## Sources` with its https address.

## From a change request

With a line "From a change request:", the spec and the criteria cover the whole change, also
each rule that its code changes already. With `none` on the line "The change so far:", the
change description shows the change. List neither the change description nor the file of the
change so far under `## Sources`.
