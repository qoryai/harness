---
name: checking-proposals
description: Load before you write a proposal, and before you review one. Contains the limits of a proposal version, sources.json, targets.json, the three steps of a review, the check of the track, and the check list for writer and reviewer alike.
---

# Checking proposals

A writer works through the check list before it reports. A reviewer does "Review of a
proposal", then the check list. Load ${qory:skills/visuals} for a diagram or a wireframe,
and a reviewer loads ${qory:skills/writing-proposals} for a wireframe.

## Limits

A proposal version has at most 10 files and 5 MiB in total: `proposal.md`, at most one
`sources.json` of at most 1 MiB, at most one `targets.json`, and wireframes ending in
`.svg`. A `why` or `ref` of `sources.json` may contain a file name.

## sources.json

It lists every source used, except a file whose path has a refused character:

```json
{"sources":[{"kind":"file","ref":"src/cart.ts","container":"example-org/web","locator":"lines 40-48","why":"Computes the refund amount of an order."}]}
```

- `sources` is a list, empty with no source. Each entry has these members, and no other, and
  no member contains a tab or a line feed:
  - `kind`: such as `file` or `page`, at most 32 lower-case letters, digits and hyphens.
  - `ref`: one line of 1 to 2048 characters: for `file`, the path from the top of its
    folder; for `page`, its `https://` address, under the link rule of `artifact-text`.
  - `container`: for a `file` of a further repository, the folder's path below
    `.qory/repositories`; for a `file` of a destination, its id; else none. One line of 1 to
    200 characters. A `container` that starts with `tg_` is an id of `destinations` in the
    input file.
  - `locator`: the part used, such as `lines 40-48`, one line of 1 to 500 characters, or
    none.
  - `why`: why the source matters, one line of 1 to 500 characters.
- A `file` ref never contains `.qory/repositories`, `/tmp/qory-destinations`, a `..` part or
  a path of the machine the run is on.

## targets.json

A proposal of a run whose input file has `destinations` has `targets.json`:

```json
{"targets":[{"id":"tg_8k2m4n6p8q0r2s4t","why":"Keeps the text of the saved reply."}]}
```

- `targets` has 1 to 20 entries, each with only `id` and `why`: an id of `destinations`,
  once, and plain text on one line of 1 to 500 characters.
- Each part of `## Proposed solution` opens right under its heading with one line
  `Destination: ` and an id of `targets.json` in a code span. A solution with no `###` part
  opens with that line right under `## Proposed solution`.

## Review of a proposal

A reviewer does these three steps before the check list:

1. Before you read the draft, list everything the person's words ask. Each item that the
   draft drops, narrows or widens beyond the person's latest word is a finding. An item that
   an open question covers is not dropped when the question has no recommended option, or
   when the item keeps what the work asks for from the people it is for after it is
   delivered. An item on internal work, such as lint, type checks, a build or passing tests,
   is not dropped when the proposal leaves it out, and no finding asks for it. A package
   that a person asks to move is a main package, as `managing-dependencies` lists. A choice
   inside the limits of an answer that gives the choice back widens nothing.
2. Check each claim that the direction rests on against its source. A file `<name>: <path>`,
   or a `sources.json` entry with `container` `<name>`, is at `<path>` in the folder of
   `<name>` when it is a destination id under "Destinations:", else at
   `.qory/repositories/<name>/<path>` in the working folder. A claim that its source
   contradicts is a finding; one that you could not check goes under "Unverified:".
3. Check for contradictions inside the proposal, and with this run's questions:
   `questions.json` at the top of the artifact folder, else the newest version under
   `questions/main/`. A contradiction is a finding that quotes both clauses.

Then check the track.

When you are told where `declines.md` is, check the fact of each review comment it lists
against its source; else leave it unread. A fact that holds makes the refusal `no break`. A
false fact, or one you could not check, is a finding marked `writer` and `break`, with
nothing under "Unverified:".

## The track

The kinds:

- `a document`: a file that the product does not load.
- `a text that the product shows`, such as a translation.
- `a comment`: a comment in code, so that the code without its comments stays the same.
- `a text value in a code file`: a text that people read, in a place where the code shows it.
- `a look-only change`: a change to how the product looks and nothing else.
- `a version update`: newer versions, the lockfile, and the small changes of tests, code and
  settings that they need, so that the product still does the same. It may touch each
  sensitive area.
- `a small bug fix`: the product does other than what the ticket, a document or a test says is
  right, and a test can show it.
- `an undo of a merged change`: the exact reverse of a change that is merged.
- `a tests-only change`: tests, their helpers and their fixtures, and no code that ships.
- `a removal of unused code`: code, files or packages that nothing uses. It may touch
  `dependencies`.

A look-only change changes only colour, typography, spacing, borders, corner radius and
shadows, never layout (`display`, `position`, `grid`, `flex`, width and height), a font file
or `@font-face`. A text value counts only where the code shows it, such as JSX text, an
`alt` attribute or the message of an error call, and never in a constant, an object or a
message that code compares or parses. The code around it stays the same.

Standard stays for anything new for people, for restructuring, and for sign-in and
permissions, stored data, billing, secrets, public interfaces and production settings, also
when the change is small. A version update takes Standard only when the proposal states what
the product would do differently, or which part needs a redesign, when the `qory.yaml` of the
folder that changes has no `test` command, or for the limits on that command and on vendored
packages below. While the kind is on the list, "Standard track." without one of these is a
finding marked `writer`, `direction` and `no break`. That tests, code or settings need, or
may need, small changes is no reason for Standard, and no finding, also when `## Track` lists
only the known ones.

The sensitive areas:

- `sign-in and permissions`
- `migrations and data models`
- `production configuration and feature flags`
- `infrastructure and pipelines`
- `dependencies`
- `billing`
- `secrets`
- `public interfaces`

With the line `Extensions:` of `check proposal` other than `Extensions: none`, drop each
kind of `remove_kinds` and each area of `remove_sensitive_areas` of its JSON object, and add
each area of `add_sensitive_areas`. With no such line, a fast track is a finding, except at
the writer's first start, before any `check proposal`. Judge a changed file that no pattern
matches by the names of the areas.

Read each changed file from its folder, as step 2 lists. Each of these is a finding on the
track, marked `writer`, `direction` and `no break`, with the fix "Standard track.":

- The change is of no kind of the list, or of more than one kind.
- A changed file is in a sensitive area that its kind may not touch.
- You got no report of the code explorer.
- The change does not state what changes, from what to what, and in which places.
- The change or the reason does not hold against a changed file, such as a text that code
  reads.
- A small bug fix whose reason names no ticket, document or test that says what is right, that
  leaves a question on it open, or that has no criterion with `Tests`.
- An undo whose commits or files differ from the lines under "Undo:", or with no such lines.
- A tests-only change that leaves out a test that goes or checks less, or its reason.
- A removal of something that is still used, also by its name in a text, a setting or a route:
  search again.
- The `test` command in the `qory.yaml` of the working folder, of a folder of the run or of the
  folder of a destination, whichever changes, does not cover the folder of a version update or
  of a package that goes, or the project commits its vendored packages.

On the fast track, each command of `## Commands` and the line `App address:` come from the
code explorer's report, a file or a module line: read each `found:` Source. A command that
its source does not state is a finding.

## Check list

A break that the checks script checks is no finding, as `reviewing-drafts` lists.

- Steps 1 to 3 of "Review of a proposal" find nothing. For a writer, the questions of step 3
  are those its report lists and the newest questions.
- Each decision, a decided question or a stated choice, agrees with the body, else a finding
  marked `writer`, `direction` and `no break`, and with each later answer, else `writer`,
  `direction` and `break`, with a "Withdraw" item under "Decided" as the fix for a decided
  question. Such a finding quotes both clauses.
- The proposed solution follows these rules; a finding on them is `direction`:
  - Each part that no open question covers has a solution. One that a decided question
    covers follows its `decision.option`.
  - A part whose answer gives the choice back within limits follows the run's choice inside
    them, with no point on another answer. A choice that breaks a limit is marked `person`,
    `direction` and `break`.
  - A part that an open question with a recommended option covers follows that option, with
    one point on what changes with another answer. In a run with no number, a part may
    follow a recommended option with no question and no such point.
  - Only a part whose open question has no recommended option has no solution, and one
    point says that it waits for that answer.
  - A change to something that a person sees, such as a page or an email, has a wireframe.
- A limit in the draft that keeps what the work asks for from the people it is for after it
  is delivered, such as "not before the summer sale", with no open question on it and no
  member's word that asks for it, is a finding marked `person`, `no direction` and
  `no break`, also when the ticket states it.
- The proposed solution states outcomes that a person can observe, one direction for each
  part, no steps, not who does the work, and no choice for the person.
- Each of these is a finding marked `writer`, `no direction` and `no break`:
  - A reason against an alternative that rests only on who asked, not on a cost or a fact.
  - A sentence that repeats the fact of another, except the summary and the recommendation
    on the outcome of the parts, and the old value of a change on the background.
  - A sentence or point that the person can leave out and still decide whether to approve.
  - Detail that belongs in the spec, such as each screen state, field or edge case, unless
    the ticket or an answer settles it or a decision rests on it.
- In a move to newer versions, a point on another package than the main packages and their
  pairs, besides the point on a blocker, or a list of changes of behaviour other than the
  reason for the standard track, is a finding marked `writer`, `no direction` and `no
  break`, as `managing-dependencies` lists.
- The proposal is written for a person who reads no code, and copies no secret or personal
  value from the target. With no files of the target to read, it has no file name of the
  target and no command.
- It follows the check list of a Markdown document in `reviewing-drafts`, except the rules
  that "The sections" of `writing-proposals` replaces; check those by that skill.
- It has no plan, acceptance criteria, deliverables, questions, or proposed label or stage;
  `## Track` and `## Commands` are none of these.
- When the proposal takes the fast track, the writer's report lists `acceptance-criteria.json`,
  as "The acceptance criteria" of `writing-proposals` lists; on the standard track, it lists
  none.
- A proposal that starts from a newest proposal keeps its background and sources, unless the
  run shows a part of them wrong.
- The background has no file name, field name, line number or code, and the summary, the
  background and the proposed solution contain no source, except in the sentence that states
  where a secret is.
- The sources list every public page and every file used, as "The sources" of
  `writing-proposals` lists.
- Each target is a destination that a change goes to, with a true `why`, and the
  destination line of each part names the destination of its change.
- No diagram is a system architecture. Each diagram and wireframe follows
  ${qory:skills/visuals}, and each wireframe "Wireframes" of `writing-proposals`.
- A code block comes after the picture of its part when it has one, only when a person
  needs it to understand the change.
- A wireframe of the newest proposal that still applies is at the top of the artifact
  folder, unchanged unless a word or a finding concerns it.
- Each open question that a part rests on exists, except in a run with no number, with the
  recommended option that the part follows: for a writer, in its report; for a reviewer, in
  this run's `questions.json`, else in the newest questions.

## From a change request

With a line "From a change request:", list in step 1 what the change description and the
notes ask. A part of the change left out, also one that the target has already, a break of
the lines after "From a change request:", and a track other than "Standard track." are
findings. In a proposal that starts from a newest proposal, so are a change that nobody
asked for and an asked change left out.
