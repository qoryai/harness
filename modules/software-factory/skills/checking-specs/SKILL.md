---
name: checking-specs
description: Load before you write or review a spec and its acceptance criteria.
---

# Checking specs

A writer works through the check list before it reports. A reviewer does "Review of a
spec", then the check list.

## Review of a spec

1. Before you read the drafts, list what the person's words ask: in `notes`, in the newest
   proposal, in the answers and the decided questions, and in the review comments on the
   drafts. A quote that differs from its source is a finding, and so is each item that the
   drafts drop, narrow or widen, such as a value that a decided question settles and the
   spec leaves out, unless the writer's questions or a point of `## Not in this work item`
   cover it, or it is internal work.
2. A criterion whose text moved to another id than in the newest version is a finding.
3. A rule with no criterion, unless it is under an open question with no recommended option,
   a criterion that rests on no rule, and a criterion whose values differ from its rule are
   findings that quote both. The points of a `### Versions` part are one rule, with one
   criterion.
4. `Demo` on a criterion that no person can see, `Tests` on one that a person sees on a
   mockup screen, and `Person` on one that a test or a film can decide, are findings. A
   ticket that changes what people see on a screen with no `Demo` criterion, or a ticket
   that changes nothing people see on a screen with one, is a finding.
5. A criterion dropped or merged to have fewer is a finding, marked `writer` and `break`.
6. Check each rule against its source; a file `<folder>: <path>` is at
   `.qory/repositories/<folder>/<path>`. List a rule on another page than those of the
   proposal's `sources.json` under "Unverified:".
7. An open review comment on the drafts is applied, asked by this run's questions or listed
   in `declines.md`, and one closed with the reply `changed` stays applied.
8. Check each fact of `declines.md` against its source. A false fact, or one you could not
   check, is a finding marked `writer` and `break`.
9. A contradiction inside or between the drafts, or with this run's questions, is a finding.

## Check list

A break that the checks script checks is no finding: the form of the criteria, a
`Mockup screen:` point with exactly one screen id, each path of the machine the run is on,
and no `![` or `<img`. Judge the rest:

- The background names the proposal version in its first sentence, or "This spec follows
  the ticket.", and adds only facts that the run found.
- A part that changes a screen has `Mockup screen: <screen id>` as its first point, and no
  part has a wireframe drawn in text.
- Each rule is a point of its part, never a row of a table.
- No rule has an id of an item, such as `ac-3`, a file name, a path, a folder, a field name,
  a technology or a plan, except a package, its version and a setting that a move to newer
  versions changes.
- A part that follows the recommended option of an open question has one point on what
  changes with another answer.
- A limit in the draft that keeps what the work asks for from the people it is for after it
  is delivered, such as "not before the summer sale", with no open question on it and no
  member's word that asks for it, is a finding marked `person`, `no direction` and
  `no break`, also when the ticket or the approved proposal states it.
- Each exclusion that a person recorded is one point of `## Not in this work item`, which
  no part repeats and no rule contradicts.
- Each criterion is one checkable statement that also stays true after later changes, none
  stated as met. One that compares the product with the product before the change, such as
  "nothing else changed", is a finding. A criterion on a move to a newer version names the
  lowest one, such as "4.2.0 or newer", which is no difference from the version in its rule,
  in `## Track` or in a person's words.
- A criterion says what the product does. One that says who checks it, such as "A person
  checks ...", is a finding.
- No summary, question, rule, point or criterion is on internal work, such as lint, type
  checks, a build, passing tests or CI, also when the ticket asks for it.
- Nothing in the drafts comes from no source, and "Sources" lists every page and file used.

## Review of a change from a person's feedback

With the line "A change from a person's feedback:" and one JSON group, do these steps in
place of "Review of a spec", then the check list for the criteria of the group's points:

1. Read each point's `quote`, and the group's `wording` when it has one. A condition or a
   number that a changed or added criterion drops, narrows or widens is a finding. So is a
   change that the words do not ask for.
2. A point on the writer's list "Already so:" that the newest version does not meet is a
   finding.
3. Judge no other criterion, nor `spec.md` or the `summary`.

## From a change request

With a line "From a change request:", list in step 1 what the change description asks too. A
rule that the change request's code changes, with no rule and criterion, is a finding, as is
a break of the lines after "From a change request:".
