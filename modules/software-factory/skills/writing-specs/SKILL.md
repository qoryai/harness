---
name: writing-specs
description: Load before you write a spec and its acceptance criteria. Contains where they start, the spec's sections, the criteria file, criterion ids, the limit of 7 criteria, questions, review comments, and a change from a person's feedback.
---

# Writing specs

Load ${qory:skills/artifact-text} and ${qory:skills/checking-specs} before you write. The
check list of `checking-specs` lists the form of both drafts, and this skill adds the rest.
Neither draft has a plan, tasks or technology.

## Where the drafts start

Write `spec.md` and `acceptance-criteria.json` at the top of the artifact folder. Follow the
direction of the newest `proposal/main/v<N>/`. A rule rests on a page only through its
`sources.json`, and on a file only after you read it.

Edit in place the copy of the newest `spec` or `acceptance-criteria` that the run made, as
`reading-the-work` lists. When the copy has another format, such as rules with ids like
`must-1` or other sections, change it to the format of this skill.

## The spec

`spec.md` follows the section "Markdown documents" of `artifact-text`, with the sections
`## Summary`, `## Background`, `## Changes` and `## Sources`, in this order.

- **Background:** the proposal version that the first sentence names is the approved one,
  or else the newest.
- **Changes:** one `###` part per piece of the work. A table with the columns "Rule",
  "Today" and "After" opens each part, as its picture in place of the choice in
  `artifact-text`, with one row per rule that changes, with its values.
- **Screens:** a screen id has at most 32 lower-case letters, digits and hyphens. Reuse the
  ids in the newest `mockup/main/v<N>/screens.json`.
- **Exclusions:** each exclusion that a person recorded is a point of the part it concerns,
  `Stays: <what>, because <reason>.`, until a later word of a person removes it.
- **Sources:** a page is a link, a file its path, and a file of a further repository the
  folder's name, a colon and the path. With neither: "No public page and no file."

## The acceptance criteria

`acceptance-criteria.json` is JSON with two members: `summary`, one to three sentences of
plain text, and `criteria`, a list of at least one criterion. Each criterion has only `id`,
`text` and `check`, plain text, and `removed` when it no longer applies:

```json
{"summary": "Two criteria cover the new hours in the saved reply.",
 "criteria": [{"id": "ac-1", "text": "The saved reply lists the hours as 8:00 to 20:00.",
               "check": "Demo: Read the new hours"},
              {"id": "ac-2", "text": "The reply links to the help page.", "check": "Tests",
               "removed": {"reason": "The reply lists the hours itself."}}]}
```

- Each criterion's `text` is one checkable statement of done, on behaviour, a rule or
  data, and rests on a rule of the spec. It is one sentence of at most 25 words. Each rule
  has a criterion. A rule whose "After" waits for an answer has no criterion until the
  answer comes.
- **Check:** a ticket that changes what people see on a screen has at least one criterion
  with `Demo: <title>`, on the change that a person sees. There, each criterion a person
  can see in the UI gets `Demo: <title>`, the rest `Tests`. A ticket that changes nothing
  people see on a screen gets `Tests` on each criterion. The demo scenario with that title
  shows the criterion, and criteria that one scenario shows share a title.
- **Ids:** `ac-` and a number from 1 to 9999 with no leading zero, kept in every later
  version. A new criterion takes the next number after the highest. A criterion that no
  longer applies keeps its id, its `text` and its `check`, and gets
  `"removed": {"reason": "<the reason>"}`. Its number is never reused.
- **At most 7 criteria** that are not removed. Never drop or merge a criterion to stay under
  the limit. With more, write them all, and list a question that proposes to split the work
  item into sub-items, with the criteria of each: you ask a split and never decide it. Ask
  it in every round while the criteria are more than 7, also when it follows from no answer.

## Questions

List what only a person can settle in your report, and ask as `reading-the-work` lists,
also in a later round. A part follows the recommended option of its question. A question
about one criterion has the `about`
`{"type": "acceptance-criteria", "name": "main", "item": "ac-3"}`, with that criterion's id.

## Review comments and notes

- Decide on each open review comment whose words concern the spec or the criteria, by
  ${qory:skills/replying-to-comments}. Apply a comment that a fact from a higher workflow
  quotes. When it is closed, apply the part that concerns the spec or the criteria, unless
  its last reply declined, answered or asked about that part, and leave it out of your
  report.
- Treat each `note` as a person's word on the work. The latest word wins. When a word cannot
  be applied, list a question. A note whose words concern only a type other than the spec
  and the criteria, and that no fact or finding quotes, is no word on them: leave it
  unanswered and make no change for it. A note that concerns them and another type counts
  for its part on them.
- Write each comment that you decline to `declines.md` at the top of the artifact folder:
  its id, the fact that rules it out, and a source file that the reviewer can read. The run
  never pushes that file.

## A change from a person's feedback

When the run gives you the line "A change from a person's feedback:" and one JSON group,
change only the criteria of its points, in the copy of the newest acceptance criteria. The
group is the whole input of this start: read no other note, source or review comment.

- Change only the `item` of each point. A point with no `item` adds one criterion at the
  end, with the next number.
- When the group has `wording`, it is the wording of the point's criterion that the member
  approved.
- The group of an answer, whose `decision` starts with `an_`, changes only the criterion that
  its question is about. Never split its change into a second criterion.
- Keep every other byte of `acceptance-criteria.json`: the `summary`, each other criterion,
  the order, the spaces and the line ends. Leave `spec.md` as it is: where it and a newer
  criterion differ, the criterion applies.
- Keep each id. When a point removes a criterion, keep its row as it is and add
  `"removed": {"reason": "<the person's words>"}`. Never withdraw the criteria.
- Write the person's words from `wording`, else from `quote`, when they fit the rules of a
  criterion. Else write the shortest change of the criterion that keeps each condition and
  number. When that change cannot fit in 25 words, drop no condition: list it under "What
  only a person can settle", with your proposed wording.
- When the newest version already meets a point, change nothing for it, and list it under
  "Already so:" with the words of the criterion that meet it.
- Ask no split question for this start, also with more than 7 criteria.

## A screen that a person asks for

A person's word that asks for a screen, such as "draw a mockup of the export screen", is a
word on the spec: `designer` draws only the screens that the spec lists. When the spec lacks
that screen, add a `###` part for it, or add `Mockup screen: <screen id>` as the first point
of the part that changes it. The table of a new part has one row for what the screen shows,
so that a criterion covers the screen.
