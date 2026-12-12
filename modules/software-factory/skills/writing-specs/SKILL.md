---
name: writing-specs
description: Load before you write a spec and its acceptance criteria. Contains where they start, the spec's sections, the criteria file, criterion ids, the limit of 7 criteria, questions, review comments, a change from a person's feedback, a move to newer versions, and how to look up public pages.
---

# Writing specs

Load ${qory:skills/artifact-text} and ${qory:skills/checking-specs} before you write. The
check list of `checking-specs` lists the form of both drafts, and this skill adds the rest.
Neither draft has a plan, tasks or technology, except as the section "Versions" lists.

## Where the drafts start

Write `spec.md` and `acceptance-criteria.json` at the top of the artifact folder. Follow the
direction of the newest `proposal/main/v<N>/` and each value that an answer or a decided
question settles. A rule rests on a file only after you read it.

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
  folder's path below `.qory/repositories`, a colon and the path. With neither: "No public
  page and no file."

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
- Write a criterion only on what the product does for its users, never on internal work,
  such as lint, type checks, a build, passing tests, no regressions, code structure,
  refactoring, updated docs or CI. Write no such criterion; mark a stored one removed, as
  Ids lists.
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
  the limit. With more, write them all, and list under "What only a person can settle" the
  item `Add: Split the work item: <the sub-items, each with its criteria>. Option: Keep all
  <n> criteria in this work item.`, on one line, with the number of those criteria as `<n>`:
  you ask a split and never decide it. List it in every round while the criteria are more
  than 7, also when it follows from no answer. Once a person answered "Keep all <n> criteria
  in this work item." for at least that number, the split is settled: list no such item.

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
- List no split item for this start, also with more than 7 criteria.

## A screen that a person asks for

A person's word that asks for a screen, such as "draw a mockup of the export screen", is a
word on the spec: `designer` draws only the screens that the spec lists. When the spec lacks
that screen, add a `###` part for it, or add `Mockup screen: <screen id>` as the first point
of the part that changes it. The table of a new part has one row for what the screen shows,
so that a criterion covers the screen.

## Versions

When the work moves packages to newer versions, such as a framework from 4.1.3 to 4.2.0, the
spec lists every change that the move needs. `managing-dependencies` lists which packages
move, their versions and the possible conflicts, and this section how the spec writes them.

- Open a part `### Versions` with one row per package that moves: the package, its version
  today and its version after, such as "View library | 2.2.5 | 2.3.1". Write each version as
  a number, never as a range, such as "the newest release inside its range".
- In the row of a package that moves with the main package, add "moves with" and the main
  package to its name, such as "Router, moves with the framework | 4.1.3 | 4.2.0".
- Write each other change that the move needs as a row of another part, such as a setting
  that the new version renames: "Image-size option | Old name | New name".
- Write each possible conflict in the background, after its first paragraph, such as
  "Possible conflict: the chart library 1.8.0 needs the view library below 2.3."
- The table of `### Versions` is one rule with one criterion, such as "Each package in
  Versions is at its After version."
- A package, its version and a setting in these rows are no technology.
- Write each row into `spec.md` as soon as you read its version. After 12 steps in a row
  that write nothing, the run allows only a write. Before your first write, it allows one
  more step for each skill that you are told to load.

## Public pages

Whenever the proposal, its sources and the target do not settle a value, such as the newest
version of a package or what it requires, use web search where the runtime has it, and web
fetch where it has one.

- What you send out is only about public things: a product, a service, a standard, a
  library, a tool, a version, a public error message. It never contains the ticket's
  words, the names of people, or the figures, accounts or secrets of the ticket. Write
  each query as a general question about the public thing, never in the ticket's words.
- A public library's name may go into a query, also when you read it in the target, such
  as in a manifest. Nothing else in the target goes into a query or an address: no
  `target.path`, private code, path, file name, text, value or secret.
- Never fetch `ticket.url`, `work_item.url`, an address on `target.system` or an address
  you found in the target.
- A rule rests on a page of the proposal's `sources.json`, or on a page that you read in
  this run and list under `## Sources` with its https address.
