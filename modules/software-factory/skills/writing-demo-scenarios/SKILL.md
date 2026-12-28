---
name: writing-demo-scenarios
description: Load before you write demo scenarios.
---

# Writing demo scenarios

## Where demo scenarios start

Write `demo-scenarios.md` at the top of the artifact folder from the newest
`acceptance-criteria`, `spec` and `mockup`, whose `screens.json` has the screen ids. A
criterion wins over a mockup page. Edit the run's copy of the newest `demo-scenarios` when
one exists. With no version and no criterion planned as `Demo`, write no file, and report
its `- none:` line under "Files:".

## The format

```
## Summary

One scenario shows the **delivery date** of a split order.

### scenario-1: Two parcels, one date

Intro: An order arrives in two parcels on different days. The order page shows one delivery date for both.

Starting state: `ana@example.com` is signed in, with one order of two parcels, due on 3 and 5 June. The order list is open.

| Step | Action | What the viewer sees | Screen |
|---|---|---|---|
| 1 | Open the order from the order list. | The order shows the delivery date 5 June. | `order-page` |

Shows: ac-1
```

- `## Summary` has one to three sentences. The file has no Background, and no other `##`
  section.
- **Heading:** `### scenario-<N>: <title>`, with the title of the criteria's check
  `Demo: <title>`, word for word.
- **Intro:** one or two sentences, at most 25 words, on what the viewer sees next. The film
  shows them on a screen for 4 to 8 seconds before the scenario. Write plain words for a
  person who has not read the spec, as in the example.
- **Starting state:** the account, its role and sign-in, the data and the open screen.
- **Steps:** at most 8. "Screen" is the mockup's screen id, or the screen's name.
- **Shows:** each `ac-N` that a step shows, also one planned as `Person`.

## What a demo can show

When the run gives you the lines "What a demo can show:":

- The Starting state and each step have only what these lines allow, and a result has only
  what they say a picture shows. Leave the rest of a criterion out: a test shows it.
- Show a page of another system only as a stand-in inside the app. Name the stand-in in the
  Starting state and in the result of the step.

## Ids and titles

- An id is `scenario-` and a number, kept in every later version. A new scenario takes the
  next number after the highest.
- A scenario that no longer applies keeps its heading, with the one line
  `Removed, because <the reason>.`, and its number is never reused.
- After an empty newest version, write a removed scenario for each id that its note lists
  in `index.json`, with its title and reason.

## What the scenarios cover

Cover the criteria planned as `Demo`, as the check list of `checking-demo-scenarios` lists.
No scenario contradicts a point of the spec's `## Not in this work item`.

## Review comments and notes

- Decide on each open review comment on the scenarios by
  ${qory:skills/replying-to-comments}, and apply a closed one that a fact from a higher
  workflow quotes, unless its last reply declined, answered or asked about it.
- A `note` is a person's word; the latest word wins.
- Write each comment that you decline to `declines.md` at the top of the artifact folder:
  its id, the fact that rules it out, and a source file.

## When no scenario is left

When the newest version has scenarios and none is left, write `demo-scenarios.md` with 0
bytes: no summary, no heading and no blank line. When the newest version is empty too, write
no file, and report its `- none:` line under "Files:".

With an empty file, report the note under "Version note:", one item per line, each ending
with a full stop:

```text
No demo scenario is left, so this version of the demo scenarios is empty.
If no acceptance criterion needs a demo, pick Approve. If one does, pick Request changes, choose the acceptance criteria under About, and quote that criterion in the note of Request changes.
<scenario-N>, "<title>": removed, because <the reason>.
```

Copy the first two lines word for word. Write the third for each scenario of the newest
version, removed ones too, in id order. The reason is one short clause; quote a criterion as
`AC-1, "<criterion text>"`. No Markdown.

## A change from a person's feedback

When the run gives you the line "A change from a person's feedback:" and one JSON group,
change only the `item` of each of its points and what this list adds, in the copy of the
newest demo scenarios. Keep every other byte. Read no other note, source or review comment.

- A point with no `item` adds one scenario at the end.
- A point whose `id` is a criterion id, such as `ac-2`, has the row `before` and `after` in
  its `quote`: make the scenario show the row after. When that row is `null` or has the
  check `Tests`, remove the criterion from `Shows:`, and remove a scenario left with none.
- When a row after, or a removed criterion, makes a Starting state, a step or a result of
  another scenario wrong, change that part too, and only that. List it under "Also changed:".
- When the checks script finds a Screen that is no screen of the mockup, set that Screen to
  a screen id of the mockup, also in another scenario.
- List a point that the newest version already meets under "Already so:", with the words
  that meet it.
- When a point needs a criterion changed or added, stop as `scenario-writer` lists.
