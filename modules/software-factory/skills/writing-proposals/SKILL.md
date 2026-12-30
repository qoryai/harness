---
name: writing-proposals
description: Load before you write a proposal, and before you review a proposal that has a wireframe. Contains the proposal's sections, what to leave out, its track and commands, sources and targets, public pages, pictures and wireframes, and a move to newer versions.
---

# Writing proposals

Load ${qory:skills/artifact-text} and ${qory:skills/checking-proposals} before you write.

The proposal is Markdown that members read. It contains no assumption: settle each unknown
by reading, decide it, or list a question in your report with the option you recommend, by
the rule "Decide or ask". Describe the work in the words of its kind of work.

## Write the proposal

Write the proposal in `proposal.md` at the top of the artifact folder, its sources in
`sources.json` next to it, and, when the input file has `destinations`, `targets.json`, as
the section "Targets" lists.

When a newest proposal exists, the run copies its files to the top of the artifact folder
before your first start. Edit them in place, as `reading-the-work` lists:

- Keep its background and sources, unless an answer, a review comment or what you read shows
  that a part of them is wrong.
- Edit only what each answer and review comment you apply concerns, and each part whose form
  breaks a rule of this skill, as `reading-the-work` lists, and change its sections to those
  of this skill.
- Then check that each outcome the ticket or an answer settles is still stated, such as
  each package that a person asks to move. When two points state one fact, keep the one that
  matches the answer.
- With no `sources.json` or `targets.json`, start that file from nothing.

## The sections

The proposal has five sections, in this order: `## Summary`, `## Background`,
`## Proposed solution`, `## Track` and `## Sources`. On the fast track, `## Commands`
follows `## Track`, and "Another folder" adds `## Commands in <name>` after it.

It follows the section "Markdown documents" of `artifact-text`, with its parts under
`## Proposed solution`, except: the section "Limits" replaces its rules on the summary, the
first paragraph of the background, a part's points, and the word limit; the
section "Write the proposal" replaces its rule that every other line stays byte for byte;
and a part opens with its destination line, as the section "Targets" lists.

Write for a person who reads no code and opens no file: describe what people see and the
outcome of the change.

## Limits

- The summary is the outcome only, written last from the parts. When a part stays open, its
  last sentence names each such part, such as "The start date waits for an answer."
- The background starts with one paragraph on why the work exists.
- The proposed solution opens with the recommendation in one sentence, then one point per
  alternative you weighed, `**<alternative>**: <why not>.` Each reason states a cost or a
  fact.
- Each part has points, one outcome per point, after its picture when it has one. A single
  change is one sentence, the part's first point.

## Leave out

Leave out process, replies to comments, what stays as it is today, the answers themselves
(state the outcome they settle), and who asked. For replies to the reviewer, follow rule 21
of ${qory:skills/simple-communication}.

## Every section

- Write only what a source contains: the ticket, the instruction, a comment, an answer, a
  review comment, a public page or a file of the target.
- Put everything a person needs in the proposal, not in a question's `context`.
- Never write a path of the machine the run is on, such as the artifact folder.

## The background

After its first paragraph, state what people see today. Write no file name, field name, line
number or code in it, except in the sentence that states where a secret is.

## The proposed solution

- The recommendation states the direction of the work as a whole. Write it before any
  question: a question fills a gap in it or confirms a choice in it.
- Describe the outcome that people see, never the steps, with one direction for each part.
  Never ask the person to choose, and never write who does the work.
- Propose a solution for each part that no open question covers.
- Write a part that an open question covers in the direction of its recommended option, with
  one point on what changes with another answer, such as "If the answer is to show both
  dates, the email shows one date for each parcel."
- In a later round, as `reading-the-work` defines it, decide a gap that no answer and no
  open review comment raises, unless the rule "Decide or ask" says to ask.
- When an answer states limits and gives the choice back, choose inside them, with no point
  on another answer, and list the choice under "Decided" with the answered question.
- Leave a part without a solution only when its open question has no recommended option:
  write one point that the part waits for that answer. In your report, mark only such an
  item as deciding the direction.

## The track

Propose the fast track only when the whole change is of one of the kinds, and touches no
sensitive area, except those that its kind may touch. Write each kind and each area exactly
as these lists write it.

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

The sensitive areas:

- `sign-in and permissions`
- `migrations and data models`
- `production configuration and feature flags`
- `infrastructure and pipelines`
- `dependencies`
- `billing`
- `secrets`
- `public interfaces`

The section "The track" of `checking-proposals` lists what each kind covers, and how
`Extensions:` changes the lists. Read each changed file that the code explorer's report does
not name. Propose the standard track when the work fits no kind or more than one, or leaves
you unsure. Standard stays for anything new for people, for restructuring, and for sign-in
and permissions, stored data, billing, secrets, public interfaces and production settings,
also when the change is small. For a version update, follow "A move to newer versions" in
place of these two rules.

Write `## Track` in one of two forms:

- The standard track: only the line "Standard track.".
- The fast track: two lines. First "Fast track: <kind>. <exact change>", with one space
  after the colon, the kind as the kinds list it, a full stop right after it, one space,
  and the exact change: which text, from what to what, and in which places.
  Write each changed file in a code span, as `## Sources` lists it, and nothing else: each
  changed text or value goes in double quotes, such as "#2563eb" becomes "#1d4ed8". Then
  "Reason: " and why the change fits its kind, judged against each changed file, in one short
  sentence of about 12 words, in at most 300 characters after "Reason: ". For the first six
  kinds, it is why the change keeps what the product does. For example:

  ```text
  Fast track: a text that the product shows. The label "Go" becomes "OK" in `i18n/en.json`.
  Reason: only the shown words change, and no code reads them.
  ```

  The exact change of some kinds has more:

  - For a version update: each package or tool that moves, from and to, also each coupled
    package, and each changed file, the lockfile too. In a CI or image file, also each other
    changed line, in double quotes. List the changes of tests, code and settings that you
    know, with their files, and no possible ones: the run finds those.
  - For a small bug fix: what happens today and what is right. The reason names what says so:
    the ticket, a document or a test. Without one, or with an open question on what is
    right, write "Standard track.".
  - For an undo of a merged change: each full commit id, in double quotes, and each file that the
    lines under "Undo:" list. A commit of a folder on the line "Folders:" is "<name>: <commit
    id>", in the same quotes. With no such lines, or when they say that the change was not
    found in any folder, or does not apply in one, write "Standard track.".
  - For a tests-only change: each test that goes or checks less than before, and why.
  - For a removal of unused code: what goes, with the manifest and the lockfile of a package.
    Search for each use, also by name in texts, settings and routes, and list the files that
    you read for it under `## Sources`. With a use, or when you cannot tell, write "Standard
    track.". Write it also for a package in a subfolder that the `test` command does not
    reach, and in a project that commits its vendored packages, such as `vendor/`.

List each changed file as a `file` entry of `sources.json` and under `## Sources`, by its
exact path, never a folder or a pattern. A change to a file with no extension takes the
standard track, except one of an area that its kind may touch. Write nothing else under
`## Track`, and judge the track again in each round. When a finding on the track stays open,
write "Standard track.", with no `## Commands`.

## The commands

On the fast track, write `## Commands` after `## Track`: one table with the columns `Kind`,
`Command`, `Test files`, `Result file`, `Result format`, `Rerun` and `Source`, with a row
`targeted` when a criterion has the check `Tests`, and a row `serve` when a report, a file or a
module line shows the command that starts the app. Lint, build and the full suite run the
commands of the repository's `qory.yaml`: write no row, part or point on them, and no change to
those commands, also when the ticket or an answer asks for it.

- **targeted:** the command of the test tool, with `{path}` where the paths of the test files
  go. Test files are globs in backticks, at least one a pattern, such as `scripts/*.test.ts`,
  as each check is a new file. The Result file is the file the tool writes, and the Result
  format its format, such as `junit`. Rerun is `none`.
- **serve:** `none` in Test files, Result file, Result format and Rerun.
- **Command:** one that the code explorer's report, a file or a module line shows.
- **Source:** `repository: <file>`, `module: <name>` or `found: <file>:<line>`: the file
  that declares the command, the module line that offers it, or the file and line that state
  it.

The session may give you module lines, of the form
`<kind> | <command> | <test files> | <result file> | <format> | <rerun> | module: <name>`. A
command of the repository wins when it meets the rules above. Else copy the module line of the
kind into the row.

The session may also give you module points: the module pick for a kind of check in
`qory.yaml` is missing or wrong, with its fix first. Only a person can settle a module
point. List each under "What only a person can settle" as an `Add:` item: ask the person to
make the change that its fix states, with the fix quoted as its source. It has no
recommended option. For that kind, the rules above apply as with no module line.

The full test suite is the `test` command in the `qory.yaml` of the folder whose files
change: the working folder, a folder of the run or the folder of a destination. Only without
that command, write the track Standard. A run with no target is no reason for Standard.

When the `serve` row has a command, write one line under the table: `App address: ` and the
app's address in backticks, from the code explorer's report, a file, or the line
`App address: <address>` after the `serve` module line. `demo surface` prints the kind of
address: with `url`, an `http` or `https` address; with `pattern`, an address that the
pattern matches; with `none`, no line.

## The acceptance criteria

When your proposal takes the fast track, write `acceptance-criteria.json` at the top of the
artifact folder, as "The acceptance criteria" of `writing-specs` lists, and list it under
`Files:` in your report. A member approves them with the proposal. Each criterion rests on
the exact change of `## Track`, as the fast track has no spec. The check is `Demo: <title>`
for a change that a person sees on a page, with the page as the title, when the `serve` row
has a command and the line `App address:`; `Tests` for a change that a test of the
repository's test tool can show, with a `targeted` row; else `Person`. An agent checks a
`Person` criterion in Verify, and a person judges only taste or a business choice. A small
bug fix has at least one criterion with `Tests`, else write "Standard track.". A tests-only
change has none with `Tests`. On the standard track, write no criteria: Shape writes them.

## The sources

- List every public page and every file of the target that you used, one item per line,
  except a file whose path has a refused character, as listed in `artifact-text`:
  - A public page: a Markdown link on words that describe the page.
  - A file of the target: its path from the top of the working folder.
  - A file of a further repository: the folder's path below `.qory/repositories`, a colon
    and the path inside it, such as `example-org/web: src/cart.ts`.
  - A file of a destination: the destination's id, a colon and the path inside its folder,
    such as `tg_8k2m4n6p8q0r2s4t: src/cart.ts`.
- Never write `.qory/repositories` or the folder of a destination, and link no file.
- List no ticket, instruction, comment, answer, review comment or wireframe.
- When you used no public page and no file, write only this line under the heading: "No
  public page and no file."
- Write nothing else under the heading. List sources nowhere else, except in the sentence
  that states where a secret is.

## Targets

A target is a destination that a change of the proposal goes to. When the input file has
`destinations`, write `targets.json` next to `proposal.md`, and open each part with the line
of its destination, as the section "targets.json" of `checking-proposals` lists. Write a
change that goes to two destinations as two parts.

## Public pages and documentation

When the ticket or the target does not settle how a public product, service, standard,
library or tool works, use web search and web fetch where the runtime has them.

- A query asks a general question about a public thing. It never contains the ticket's
  words, the names of people, or the figures, accounts or secrets of the ticket.
- Of the target, only a public library's name may go into a query: no `target.path`, private
  code, path, file name, text, value or secret, in a query or an address.
- Never fetch `ticket.url`, `work_item.url`, an address on `target.system` or an address you
  found in the target.
- Keep the https address of each page you used.

## Pictures

A part may start with one picture, as `artifact-text` lists: a Mermaid diagram, or a
wireframe as the section "Wireframes" lists. Load ${qory:skills/visuals} before you draw or
change a diagram or a wireframe, and draw by its rules. If it cannot be loaded, report
`blocked`. Never draw a system architecture. A diagram that no word concerns stays as it is.

A code block is no picture. Add one, after the picture of its part when it has one, only when
a person cannot understand the change without it: existing text from a file under
`## Sources`, or a short sketch.

## Wireframes

- Add a wireframe whenever the work changes something that a person sees, such as a page or
  an email: where each element and each piece of copy goes, with the words that the change
  adds or changes.
- Draw "Today" on the left and "After" on the right in one SVG file, with the change in the
  accent colour in "After" only. For something new, draw only "After".
- Write the wireframe in the artifact folder, next to `proposal.md`, named with lower-case
  letters, digits and hyphens and ending in `.svg`.
- Link it from the proposed solution by its file name, right after the part's heading, such
  as `![Checkout page with the new field](checkout.svg)`.
- List in your report each wireframe of the version, also each copied one that still
  applies. Change a copied one only where a word or a finding concerns it.

## What a proposal is not

Copy no secret or personal value from the target. When you find a secret, state where it is
in one sentence of the background, such as "The file `config/app.yaml` contains an access
key." With no files of the target to read, write no file name of the target and no command.

A proposal is no spec: details such as each screen state, field or edge case belong in the
spec of the Shape stage. An edge case or a field that the ticket or an answer settles, or
that a decision rests on, stays in the proposal, except in a move to newer versions, as the
section "A move to newer versions" lists. The proposal has no plan, acceptance criteria,
deliverables, proposed label or stage, or questions: the fast track's criteria are a file of
their own.

## A move to newer versions

When the work moves packages to newer versions, such as a framework from 4.1.3 to 4.2.0, the
proposal states the direction with its evidence, and the spec of the Shape stage lists each
package and each other change. `managing-dependencies` defines a main package, a pair and a
blocker. Each package that a person asks to move is a main package.

- State the direction and its evidence in the recommendation.
- Show each main package and each pair that moves in one point each, with its version
  today, an arrow and its version after, and with "moves with" and the main package in the
  point of a pair, such as "**View library**, moves with the framework: 2.2.5 → 2.3.1". A
  main package with no pair that moves is a single change.
- Add one point on a blocker: "No blocker found in the 4.2.0 release notes and
  requirements.", or the blocker you found.
- Write no other point on a package, and no change of behaviour except the reason for the
  standard track.
- Propose the fast track, also when tests, code or settings need, or may need, small changes so
  that the product still does the same, and when you cannot tell: the tests in Build decide.
  Propose the standard track only for a reason that you state in the recommendation: what the
  product would do differently, or which part needs a redesign. Also propose it when the
  `test` command does not reach the subfolder of the update, and in a project that commits its
  vendored packages, such as `vendor/`.

## A run with no number

When you are told that the run has no number, it adds no question, writes no reply, and
pushes only the proposal.

- Write a part that needs a question in the direction of the option you recommend. With no
  recommended option, list the item in your report as deciding the direction.
- A module point needs no question to go on, and it never decides the direction: list it
  as "The commands" says, and the run still pushes the proposal.
- For a finding that only a person can settle and that does not decide the direction, follow
  the option you recommend, or with none, remove what the finding disputes.

## Another folder

With the line "Folders:", the run has the folder of another change request of the work item,
`<name> at <folder>`, for each item on it. On the fast track, write a changed file there as
`<name>: <path>` under `## Track` and `## Sources`, such as `web-12-1a2b3c4d: src/cart.ts`,
and in `sources.json` with `container` `<name>`. For each such folder, write a section
`## Commands in <name>` after `## Commands`, with no backticks in the heading, and the table
of "The commands" for that folder.

## From a change request

With a line "From a change request:", the change description and the notes are the person's
words, and a later note wins. A note or a fact that the run gives changes a newest proposal
as a review comment does. Propose the whole change, also what the target has already. With
`none` on the line "The change so far:", the change description shows the change. Write
"Standard track.". List neither the change description nor the file of the change so far
under `## Sources`.

## Before you report

Work through the check list of `checking-proposals`.
