---
name: checking-decisions
description: Load before you write a decision record, and before you review one.
---

# Checking decisions

A writer works through the check list before it reports. A reviewer does "Review of a
record", then the check list. Load ${qory:skills/visuals} when the record has a diagram.

## Review of a record

1. Before you read the draft, list everything that the person's words, `notes` and review
   comments on the record ask on how to build the work. Each item that the draft drops,
   narrows or widens is a finding, unless the writer's questions or the newest spec cover
   it. An item that only the spec can apply and that it does not state is a finding marked
   `writer` and `break`, with the writer's matching `Blocked: needs ...` line of
   `writing-decisions` as its Fix.
2. Each technical choice that the newest spec leaves open needs a decision. A missing one
   is a finding also when the stored record lacks it too. Only when a higher workflow gave a
   fact and a record is stored, look for no missing decision beyond the choices that the
   fact, a point of a stop or a change since that record concerns. A decision that
   contradicts a rule or a point of the spec's `## Not in this work item`, or adds an outcome
   no rule states, is a finding that quotes both. For such an outcome, the Fix is `Blocked:
   needs a new criterion: <the change>`. Check each decision against every criterion it
   rests on.
3. Check each fact of a "Today:" item against the file it cites: a file `<folder>: <path>`
   is at `.qory/repositories/<folder>/<path>`. A false fact is a finding, and so is an
   option that the facts leave cheaper than the chosen way with no reason in "Why:". "The
   ticket has no target." is true only when the input file has no `target` and you got no
   line "Working folder: read". "The run has no files of the target." is true only when the
   input file has `target` or you got that line, and the working folder has no file outside
   `.git` and `.qory`, nor `.qory/repositories` with "Further repositories: yes". With a
   line "From a change request:", check the facts against the file on "The change so far:"
   too.
4. A decision that a question with a recommended option covers follows that option. A
   decision whose decided question a person answered follows the answer.
5. An open review comment on the record is applied, asked by this run's questions or listed
   in `declines.md`. A closed one with the reply `changed` keeps the change unless a later
   word removes it.
6. When you get the path of `declines.md`, check each fact against its source. A fact that
   is false, or that you could not check, is a finding marked `writer` and `break`. With no
   path, leave any such file unread.
7. A contradiction inside the record, or with this run's questions, is a finding:
   `questions.json` at the top of the artifact folder, or else the newest `questions/main/`.
8. A decision that disagrees with its `page` or `file` source in the newest proposal's
   `sources.json` is a finding. List a decision on another public page under "Unverified:".

## Check list

A break that the checks script checks is no finding, as `reviewing-drafts` lists. It checks
the Mermaid blocks, the links, each path of the machine the run is on, and each `![` and
`<img`. Judge the rest:

- The text "The spec leaves no technical choice open." stands only when the spec's
  `## Changes` parts leave no technical choice open, no further choice exists, and no
  version has a decision.
- An open decision's "Why:" states what the answer decides.
- The options of the question on "Question:" are the ways considered, and the record lists
  no other way.
- "Rests on:" gives no criterion's text, in part or in other words. `- Rests on: no
  criterion, by the answer.` stands only on a choice of how to build, when an answer states
  that the spec needs no rule.
- Each decision, except an open one, states one way to build the work, with no steps or
  tasks, and settles nothing that only a person can settle.
- Nothing in the record comes from no source, and no text contains an assumption.
- A public page is a link, and a file is its path, with no link.
- The record opens with `## Summary` of two or three sentences, and has no wireframe and
  no table.
- A diagram follows "Pictures" of `writing-decisions` and ${qory:skills/visuals}, and
  matches the decision's items. A diagram of a system's architecture is a finding.
