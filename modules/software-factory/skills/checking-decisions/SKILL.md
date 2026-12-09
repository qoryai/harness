---
name: checking-decisions
description: Load before you write a decision record, and before you review one. Contains what a version contains, the steps of a review, and the check list.
---

# Checking decisions

A writer works through the check list before it reports. A reviewer does the section "Review
of a record", then the check list.

## What a version contains

A version is one Markdown file, `decision-record.md`. Members read all of it. A decision id
and an `ac-N` are terms that members read, not words of the system that runs you.
`declines.md` is no part of a version. The record may have a Mermaid diagram under a
decision, as `writing-decisions` lists. It has no wireframe and no table, and no `![` or
`<img` anywhere, code blocks and diagrams included: write `\![` outside code for a
literal `![`.

Load ${qory:skills/visuals} when the record has a diagram.

## Review of a record

1. Before you read the draft, list everything that the person's words ask on how to build
   the work, also in `notes` and in the review comments whose words concern the record.
   Flag each item that the draft drops, narrows or widens, unless the writer's list "What
   only a person can settle" covers it, or the newest spec states it, also as an exclusion,
   when it is on what the work delivers. An item that only the spec can apply and that it
   does not state is a finding marked `writer` and `break`, and its Fix is the writer's
   `Blocked: needs a change to criterion <ac-N>: <the change>`,
   `Blocked: needs a new criterion: <the change>` or
   `Blocked: needs a change to the spec: <the change>`. A note whose words concern only
   another type, and that no fact or finding quotes, is no word on the record, and needs no
   finding. A note on a spec version that asks how to build is a word on the record.
2. In the newest version under `spec/main/`, each technical choice that the `## Changes`
   parts leave open needs a decision. Each id under "Rests on:" is a criterion that the
   decision depends on. An open decision with `- Rests on: no criterion yet.` is no finding
   when step 4 holds for it. A decision that contradicts a rule or a `Stays:` point, or adds
   an outcome no rule states, is a finding that quotes both. Check each decision, also one
   kept from the newest record, against every criterion it rests on, as the newest
   acceptance criteria state it.
3. Check each fact of a "Today:" item against the file it cites. A file of a further
   repository, such as `web: src/cart.ts`, is at `.qory/repositories/web/src/cart.ts` in
   the working folder. A false fact is a finding. So is an option of the decision's question
   that the facts leave cheaper than the chosen way, when "Why:" gives no reason for the
   chosen way. "The ticket has no target." is true only when the input file has no
   `target` and you got no line "Working folder: read". "The run has no files of the
   target." is true only when the input file has `target` or you got that line, and a
   listing of the working folder shows no file outside `.git` and `.qory`.
   With Glob, list with pattern `*`. With the line "Further repositories: yes", a file under
   `.qory/repositories` counts too: list again with `path: ".qory/repositories"`.
4. An item `- Decision: open until the questions are answered.` needs a question in the
   writer's list, or open with `asked.run` set to the run's number. With neither, it is a
   finding marked `writer` and `break`. A decision that a question with a recommended option
   covers follows that option. A decision whose decided question a person answered follows
   the answer.
5. Of the review comments whose words concern the record, an open one is applied, asked by
   this run's questions or listed in `declines.md`. An open round comment, or one on another
   output, is also on the writer's list "Review comments": the check of the writer's report
   checks the list for the comments on the record. A closed one with the reply `changed`
   keeps the change unless a later word removes it. A closed one that a fact from a higher
   workflow quotes has its part on the record applied, unless its last reply declined,
   answered or asked about that part.
6. When you get the path of `declines.md`, check each fact against its source. A fact that
   is false, or that you could not check, is a finding marked `writer` and `break`. With no
   path, leave any such file unread.
7. A contradiction inside the record, or with this run's questions, is a finding. The
   questions are `questions.json` at the top of the artifact folder or, when it is not
   there, the newest version under `questions/main/`.
8. A decision that rests on a source of `kind` `page` in the newest proposal's
   `sources.json` matches when it states what the entry or the proposal's text states, and
   is a finding when it does not. List a decision that rests on another public page under
   "Unverified:". Check a decision that rests on a source of `kind` `file` against the
   file.

## Check list

The run gives the writer each line of its checks script, so a break of a rule that the
script checks is no finding of a review, as `reviewing-drafts` lists. In
`decision-record.md`, the script checks the one section `## Decisions`, the line "The spec
leaves no technical choice open." or at least one decision, the heading of each decision,
each id once, the items of each decision in order, the form of a removed or open decision,
and the limit of 450 words, which leaves out the diagrams. It checks each Mermaid block:
that it is closed, that it is the last text of its decision, after a blank line, that its
fence is lower case `mermaid` at the start of the line with no other word, that its first
word is a type that Qory Apiary draws, that it has no syntax that loads an address and no
`%%{` line, and that it has at most 20,000 characters, as Qory Apiary measures them, and, in
a flowchart, at most 200 edges, which the check counts from every link. It also checks that
a decision has at most one block and a removed decision none, and that the decisions that
are not removed have at most 2 in the record, each block that Qory Apiary draws counted, and
that a block in a quote or a list item, or with an `&` in its info string, is refused,
because the fence must start the line and say `mermaid`. It checks that "Rests on:" lists
criteria of the newest acceptance criteria that are not removed, or one of its two other
lines, and copies no sentence of a criterion it cites, and that "Question:" lists a question
of this run's questions in the state that the decision needs, and, for an open decision, one
with no recommended option. The push form reads only the newest questions version, which
does not have this run's new questions yet, so it does not report a "Question:" id that is
missing there; the check before your start reports it. It checks that the ids keep the
newest version's ids and numbers, and it checks the characters, each link, which must be an
absolute `https://` address, `.qory/repositories`, each path of the machine the run is on,
and each `![` and `<img`, code blocks and diagrams included. Judge the rest of the check
list.

- The text "The spec leaves no technical choice open." stands only when the spec's
  `## Changes` parts leave no technical choice open, no further choice exists, and no
  version has a decision.
- An open decision's "Why:" states what the answer decides.
- The question on "Question:" has as options the ways considered: a decided question
  whose `decision.option` is the decision's way, or a question that a person answers. The
  record lists no other way.
- "Rests on:" gives no criterion's text in other words. `- Rests on: no criterion, by the
  answer.` stands only when an answer states that the spec needs no rule.
- The record drops, narrows and widens no item that the person's words ask on how to build
  the work, and where they differ, it follows the latest word.
- Each decision, except an open one, states one way to build the work, with no steps or
  tasks. No decision changes a rule, adds an outcome, or settles what only a person can
  settle.
- Nothing in the record comes from no source, and no text contains an assumption.
- A public page is a link, and a file is its path, with no link.
- A diagram stands only under a decision whose chosen way changes how two parts call each
  other, or a flow of states, shows that change and nothing else, matches the decision's
  items, and follows ${qory:skills/visuals}. A diagram of a system's architecture is a
  finding.
