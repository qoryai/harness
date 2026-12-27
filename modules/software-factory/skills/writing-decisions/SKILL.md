---
name: writing-decisions
description: Load before you write a decision record.
---

# Writing decisions

Load ${qory:skills/artifact-text} and ${qory:skills/checking-decisions}, which states what
the record must meet, before you write.

## Where a record starts

Write the record in `decision-record.md` at the top of the artifact folder.

- First read the newest `spec/main/v<N>/spec.md` and
  `acceptance-criteria/main/v<N>/acceptance-criteria.json`. When either has no version,
  write no draft, and report `Blocked: needs spec` or `Blocked: needs acceptance-criteria`.
- Follow the direction of the newest `proposal/main/v<N>/`.
- Edit the copy of the newest `decision-record` that the run made, only in the decisions
  that a word, a finding or a changed criterion concerns, and in each part whose form breaks
  a rule of this skill, as `reading-the-work` lists.
- Take how the target works today from the code explorer's report and the files a decision
  rests on, and from no public page outside the newest proposal's `sources.json`.

## The parts

Use this form, in this order:

```markdown
## Summary

<two or three sentences on the choices, with the key words in bold>

## Decisions

### `decision-1`: <the choice, in a few words>

- Decision: <the way to build the work, in one sentence>.
- Rests on: `ac-1`, `ac-3`.
- Today: <how the target works today, with each file's path and line>.
- Why: <the reason, in what each way costs later>.
- Question: `q6`.
- Cost: <what the chosen way costs, now and later, and who pays it>.
```

An open decision, with `- Decision: open until the questions are answered.`, has every
item except "Cost:".

When the input file has no `target` and you got no line "Working folder: read", "Today:" is
"The ticket has no target." When the input file has `target` or you got that line, "Today:"
comes from the files of the working folder, and with no files in the code explorer's report
it is "The run has no files of the target." A file of a further repository is the folder's
path below `.qory/repositories`, a colon and the path. With a line "From a change request:",
cite for "Today:" the changed file's line in the working folder. With `none` on the line
"The change so far:", the change description shows the change.

## Which choices get a decision

Each technical choice that the spec leaves open gets one decision: two ways to build the
work that differ in what they cost later.

- Decide when the facts show which way costs less later, and list the decision under
  "Decided" in your report.
- A choice that a person's word or answer settles follows it, and "Why:" quotes it.
- List a question when the choice depends on what only a person knows, such as a budget.
- A way that breaks a rule, or that a point of the spec's `## Not in this work item`
  excludes, is no option.
  When every way does, ask whether the spec changes, quoting the rule or the exclusion. On a
  yes, report `Blocked: needs a change to the spec: <the change>`; on a no,
  `Blocked: no way left`.

## Ids

- An id is `decision-` and a number, kept in every later version. A new decision takes the
  number after the highest.
- A decision that no longer applies keeps its heading, with the one item
  `- Removed, because <the reason>.`
- "Rests on:" lists each `ac-N` that the decision depends on. A choice that rests on no rule
  is an open decision with `- Rests on: no criterion yet.`, and a question on whether the
  spec needs a rule. On a no, the item is `- Rests on: no criterion, by the answer.`; on a
  yes, report `Blocked: needs a new criterion: <the change>`.
- That is only for a choice of how to build. A decision that changes what the product does
  for its users rests on a criterion that covers it. With none, also when a person asked to
  change no criterion, report `Blocked: needs a new criterion: <the change>`. With more than
  one such decision, list each change on that one line.
- Change or remove a decision that rests only on removed criteria, or no longer meets one.

## Pictures

These rules replace those on pictures and parts of "Markdown documents" in `artifact-text`.
The record has only `## Summary` and `## Decisions`, no table, no wireframe, and no `![` or
`<img`, code blocks and diagrams included: write `\![` outside code for a literal `![`. A
decision has at most one diagram, and the record at most 2. The 450 words leave out the
diagrams.

- A decision has a diagram only to show a change in how two parts call each other, or in a
  flow of states.
- Load ${qory:skills/visuals} before you draw or change a diagram, and draw by its rules.
- Write the diagram in a ```` ```mermaid ```` or `~~~mermaid` block, after a blank line, as
  the last text of its decision, and close it.
- Start the diagram with `flowchart`, `graph`, `sequenceDiagram`, `stateDiagram`,
  `stateDiagram-v2`, `classDiagram`, `classDiagram-v2` or `erDiagram`.
- A removed decision loses its diagram. Change no diagram that nothing concerns.

## Questions

Ask as `reading-the-work` lists. A decision that follows the recommended option of a
question states in "Why:" what changes with another answer.

Ask no question on a person's word that only the spec can apply. When it changes a
criterion, report `Blocked: needs a change to criterion <ac-N>: <the change>`; when it adds
a rule, `Blocked: needs a new criterion: <the change>`; when it adds or changes an
exclusion, `Blocked: needs a change to the spec: <the change>`. Never ask an answered
question again.

`<the change>` is the change to the spec, in one clause in plain words that a member can
act on. Name a criterion by its text in quotes, never by its id alone.

## Review comments and notes

Decide on each open review comment by ${qory:skills/replying-to-comments}, and apply it as
step 5 of `checking-decisions` lists. A `note` is a person's word on the work, with no
reply; the latest word wins. Write each comment that you decline to `declines.md` at the top
of the artifact folder: its id, the fact that rules it out, and a source file that the
reviewer can read.
