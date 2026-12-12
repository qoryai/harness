---
name: writing-proposals
description: Load before you write a proposal, and before you review a proposal that has a wireframe. Contains the proposal's sections and an example, its limits in words, rows and points, what to leave out, its background, proposed solution, track, commands, sources and targets, how to look up public pages, how to draw the picture of each part, wireframes and code blocks, a move to newer versions, and what to do in a run with no number.
---

# Writing proposals

Load ${qory:skills/artifact-text} and ${qory:skills/checking-proposals} before you write.
The second lists the members of `sources.json`, the limits of a version, and the check list.
You write the draft, and the run pushes it after the review.

The proposal, each wireframe and each diagram are texts that members read. Members see the
word "proposal" on screen, so it is fine in them. The proposal is Markdown.

A member reads the proposal to approve the outcome of the work, so keep it short. The
checks script checks the counts and tables of the section "Limits" and the reply phrases
of `simple-communication`. Judge the rest, such as a summary written from the parts and one
outcome per point.

The proposal contains no assumption: settle each unknown by reading, decide it, or list a
question in your report with the option you recommend, by the rule "Decide or ask". The
ticket can come from any kind of work, such as marketing, customer care or operations.
Describe the work in the words of that kind of work.

## Write the proposal

Write the proposal in `proposal.md` at the top of the artifact folder, its sources in
`sources.json` next to it, and, when the input file has `destinations`, its targets in
`targets.json`, as the section "Targets" lists.

When a newest proposal exists, the run copies its `proposal.md`, its `sources.json`, its
`targets.json` and its wireframes to the top of the artifact folder before your first start.
Edit those files in place, as `reading-the-work` lists.

- Keep its background, its sources and each entry of its `sources.json`, unless an
  answer, a review comment or what you read shows that a part of them is wrong.
- Build on each answer, and apply each review comment that you apply. Edit only the parts,
  lines and files that they concern.
- When the newest proposal has other sections than this skill lists, change its sections
  to those of this skill.
- When the newest proposal breaks a limit of this skill, cut it to the limit.
- After you change the sections or cut words, read the `proposal.md` you are editing and
  check that each outcome the ticket or an answer settles is still stated in it, such as
  each package that a person asks to move. A cut removes words, never such an outcome. When
  two points state one fact, keep the one that matches the answer.
- A version can have no `sources.json` or `targets.json`: then start that file from nothing.

## The sections

The proposal is Markdown with five sections, in this order and with these headings:
`## Summary`, `## Background`, `## Proposed solution`, `## Track` and `## Sources`.
On the fast track it has six: `## Commands` comes after `## Track`, as the section "The
commands" lists, and "Another folder" adds a section `## Commands in <name>` after it.

The proposal is a Markdown document and follows the section "Markdown documents" of
`artifact-text`, with its parts under `## Proposed solution`. For a proposal, this skill
replaces these rules of that section:

- The summary: the section "Limits" lists it.
- The first paragraph of the background: the section "Limits" lists it.
- One picture under each part's heading: a part with a single change starts with that
  change's sentence instead, as the section "Limits" lists. With `targets.json`, the line
  of the part's destination comes first, as the section "Targets" lists.
- The reason as the first point of a part with no picture: a part with a single change has
  its sentence instead.
- The points: the sections "Limits" and "Leave out" list them.
- The word limit: the section "Limits" lists it.
- Every other line stays byte for byte: the section "Write the proposal" lists what changes
  in a newest proposal, a cut to a limit included.

Write the proposal for a person who reads no code and opens no file: describe what people
see and the outcome of the change. For example:

```
## Summary

New subscribers get a welcome email with a personal discount code of 10%, valid for 30 days.

## Background

Few new subscribers place a first order, and the welcome email contains no offer.

Today the welcome email has a greeting and a link to the shop. The shop gives discount
codes only at trade fairs.

## Proposed solution

Add a personal discount code to the welcome email, which each new subscriber can use once.

| Alternative | Why not |
|---|---|
| One code for every subscriber | Coupon sites copy a shared code within days. |

### Welcome email

![The welcome email, today and after the change](welcome-email.svg)

- The code works on any order.

### Discount code

| Setting | Today | After |
|---|---|---|
| Discount | No code | 10% |
| Valid for | No code | 30 days |

- If the answer is 14 days, the code is valid for 14 days.

## Track

Standard track.

## Sources

- [Discount codes in the email service](https://example.com/help/discount-codes)
```

## Limits

A word is a run of characters between spaces that contains a letter or a digit.
A Today/After table is a table with the columns "Today" and "After".

- Write `## Summary` as the outcome only, in 1 or 2 sentences of at most 40 words.
- Write the summary last, from the parts.
- When a part stays open, end the summary with one sentence that names each such part.
  An example of that sentence is "The start date waits for an answer."
- Start `## Background` with one paragraph of at most 40 words on why the work exists.
- After that paragraph, state today's facts in at most 100 words.
- The background never repeats the summary and never replies to a comment.
- Open `## Proposed solution` with the recommendation in 1 sentence of at most 30 words.
- After the recommendation, put a table with the columns "Alternative" and "Why not".
- The table of alternatives has 0 to 3 rows: with no alternative weighed, write no table.
- Each "Why not" cell has at most 15 words and states a cost or a fact, never who asked.
- Each part has at most 120 words, from its `###` heading to the next `###` or `##` heading.
- A part's words include its Today/After table and its code blocks.
- A part's words leave out its Mermaid block and its wireframe image link.
- After its picture, each part has at most 3 points, one outcome per point, no paragraph.
- A Today/After table has 2 to 6 rows, not counting its heading row.
- Every row of a Today/After table changes something.
- No "After" cell states no change: trimmed of punctuation, case and a leading "the", it
  is not "unchanged", "same", "no change", "as today" or "same as today", and it does not
  start with "unchanged" or "same as".
- A single change is one sentence, not a table.
- A part with a single change has that sentence as its first point and needs no reason
  for having no picture.
- Every table cell has at most 12 words, except a "Why not" cell, which has at most 15.
- The whole proposal has at most 450 words.
- Count every word except those of Mermaid blocks, wireframe image links, `## Commands`
  and `## Sources`.
- Tables, the whole background and code blocks count toward the 450 words.
- `## Commands` and `## Sources` count toward no limit.
- The reason of every decided question in the questions counts toward the 450 words.
- The member reads those reasons in the **Decisions** section right under the proposal on
  the work item page.
- So keep each reason that you list under "Decided" short: shorter reasons leave more words
  for the proposal. The reason of a question that an earlier run decided stays as it is.
- Cut a draft above a limit: shorten the points first, and never drop a part of the work or
  a fact that a member needs.

## Leave out

Leave out process, replies to comments, unchanged items, restated answers and who asked.

- Process: how the run worked, its rounds and its reviews.
- Replies to comments: a review comment changes the proposal, and the proposal never
  answers it.
- Unchanged items: what stays as it is today, such as "The other replies stay as they are."
- Restated answers: state the outcome that an answer settles, never the answer itself.
- Who asked: never give a person, a comment, an answer or a review comment as the reason
  for a part.

The checks script fails on the phrases of a reply to the reviewer, by rule 21 of
${qory:skills/simple-communication}.

## Every section

- Write only what a source contains: the ticket, the instruction, a comment, an answer, a
  review comment, a public page or a file of the target. Settle a guess by reading, decide
  it, or list a question.
- Put everything a person needs to understand the work in the proposal, not in a
  question's `context`.
- Never write a path of the machine the run is on, such as the input file's path or the
  artifact folder.

## The background

- After its first paragraph, state how the work goes today, in terms of what people see,
  from what you read. A small ticket needs no more than the first paragraph.
- Write no file name, field name, line number or code in it, except in the sentence that
  states where a secret is.

## The proposed solution

- The recommendation states the direction that the proposal takes for the work as a whole.
  List each alternative you weighed in the table of alternatives.
- Write it first, before any question. It states the work you propose, from how you
  understand the ticket. A question then fills a gap in it, or asks a person to confirm a
  choice in it.
- Describe the outcome of the change that people see, such as "The reply lists 8:00 to
  20:00", never the steps to get there. Give one direction for each part of the work, and
  never ask the person to choose in it.
- Propose a solution for each part of the work that no open question covers. A part that
  you decide follows the option you chose.
- For a part that an open question covers, write the solution in the direction of the
  recommended option: the option that the question marks, or the one you list in your report
  for a new question. Then write one point on what changes when the person answers
  otherwise. For example, a run recommends that the confirmation email shows the later
  date of an order sent in two parcels: the part shows that, then "If the answer is to show
  both dates, the email shows one date for each parcel."
- In a later round, as `reading-the-work` defines it, a gap that no answer and no open
  review comment raises gets an open question only when the rule "Decide or ask" says to
  ask a person. Otherwise, decide it, and write the part in the direction of the option
  that you chose.
- When an answer states limits and gives the choice back, such as "Keep the current
  carrier. Which delivery option do you recommend?", choose inside those limits, as the
  rule "Decide or ask" lists. Write the part in the direction of your choice, with no
  point on another answer, and list the choice under "Decided" with the answered question.
- Leave a part without a solution only when its open question has no recommended option,
  such as a question that asks for a value. Under its heading, write one point that the part
  waits for that answer, and that is why it has no picture. In your report, mark only such
  an item as deciding the direction.
- Never write who does the work.

## The track

The track states whether the change is trivial. The fast track is for a work item that can
skip the Shape stage; every other work item takes the standard track. A member confirms the
track when they approve the proposal.

Propose the fast track only when the whole change is of one of the kinds, and touches no
sensitive area. Write each kind and each area exactly as these lists write it.

The kinds:

- `a document`: a file that the product does not load.
- `a text that the product shows`, such as a translation.
- `a comment`: a comment in code, so that the code without its comments stays the same.
- `a text value in a code file`: a text that people read, in a place where the code shows it.
- `a look-only change`: a change to how the product looks and nothing else.

A look-only change changes only colour, typography, spacing, borders, corner radius and
shadows, wherever they are written. They count in CSS files, CSS variables, SCSS variables,
design-token files and CSS-in-JS. In Tailwind, a class swap counts when both classes set
only one of those properties, such as `text-blue-600` to `text-blue-700`. Layout never
counts: `display`, `position`, `grid`, `flex`, width and height. A change to a font file or
to `@font-face` does not count. A text value in a code file is only the text: the code
around it, and any value that code reads, such as a key, an id or a format, stay the same. A
text value counts only where the code shows it: JSX text, a `title`, `alt`, `placeholder` or
`label` attribute, a label-like prop, the message of a print, log or error call, or the
default text of a translation call. A label kept in a constant or an object does not count.
A message that code compares or parses, such as one a `catch` checks, does not count.

The sensitive areas:

- `sign-in and permissions`
- `migrations and data models`
- `production configuration and feature flags`
- `infrastructure and pipelines`
- `dependencies`
- `billing`
- `secrets`
- `public interfaces`

A repository may change these lists under `harness.extensions.software-factory` in its
`qory.yaml`. You read no file for them: the session gives you the line that starts with
`Extensions:`, which `check proposal` prints. `Extensions: none` means that the lists of
this skill apply. With no such line, the check could not read the extensions: propose the
standard track. Only at your first start, before any `check proposal`, the session tells you
that no check has run, and the lists of this skill apply. Else read the JSON object after
`Extensions: `: a kind of `remove_kinds` is no kind, an area of `remove_sensitive_areas`
is no sensitive area, and each area of `add_sensitive_areas` is a sensitive area, by its
name and its patterns.

Judge the kind and the areas by the places in the code explorer's report and by the files
you read. The checks script refuses the fast track with a changed file that no line under
"Facts:" of that report names, and with one that matches a file pattern of a sensitive area,
as `short-path.json` of `running-a-software-workflow` lists them; judge a file that no
pattern matches by the names of the areas. Propose the standard track for a work item that
fits no kind, that fits more than one kind, that touches a sensitive area, or about which
you are unsure, such as one with no files of the target to read. A change of one line of
code, other than a comment, takes the standard track.

Write `## Track` in one of two forms:

- The standard track: only the line "Standard track.".
- The fast track: two lines. First "Fast track: <kind>. <exact change>", with one space
  after the colon, the kind as the kinds list it, a full stop right after it, one space,
  and the exact change: which text, from what to what, and in which places. Write each
  changed file in a code span, as `## Sources` lists it, such as one translation file per
  language. Write nothing else in a code span: write each changed text or value in double
  quotes, as the label "Go" in the example, also a look-only value, such as the colour
  "#2563eb" becomes "#1d4ed8" or the class "text-blue-600" becomes "text-blue-700". Then
  "Reason: " and why the change keeps what the product does, judged against each changed
  file, in at most 300 characters after "Reason: ". For example:

  ```text
  Fast track: a text that the product shows. The label "Go" becomes "OK" in `i18n/en.json`.
  Reason: only the shown words change, and no code reads them.
  ```

List each changed file of the fast track as a `file` entry of `sources.json` and under
`## Sources`: the checks script refuses a fast track that names a file that `sources.json`
does not list. List each file by its exact path, never its folder: the checks script
refuses a ref that ends with `/` or has no extension, such as `src` or `Dockerfile`,
because it may be a folder, and a ref with `..`, `*`, `?`, `{`, `}`, `[` or `]`. A change
to a file with no extension takes the standard track. Write nothing else under
`## Track`. Judge the track again in each round, from the proposal you write.

When a finding on the track stays open, write "Standard track.". `check proposal` refuses
the fast track unless the newest review read exactly that `## Track` and found nothing wrong
with it, as `checking-proposals` lists. When it refuses, write "Standard track.". On
the standard track, write no `## Commands`.

## The commands

On the fast track, write `## Commands` after `## Track` and before `## Sources`. The fast
track has no build plan, so the run reads the commands of the lint, the build and the full
suite from the approved proposal, and the command that starts the app for the pictures of
the changed pages. The standard track has no such section.

Write one table with the columns `Kind`, `Command`, `Test files`, `Result file`,
`Result format` and `Source`, with one row for each of the kinds `lint`, `build` and `full`.
Add a row `serve` when a report, a file or a module line shows the command that starts the
app.

- **Test files:** `none` for `lint`, `build` and `serve`. For `full`, the globs of its
  module line, each in backticks, or `none`.
- **Result file:** for `full`, the JUnit XML file that it writes, or `none`. For `lint`,
  `build` and `serve`, `none`.
- **Result format:** `junit` in a row with a Result file, else `none`.
- **Command:** a command that the code explorer's report, a file or a module line shows.
  For `lint` and `build` with no such command, write `none` in Command and in the three
  cells after it, and the reason in Source, such as "The repository has no linter." Never
  write `none` in `full`. Never write a command that no report, file or module line shows.
- **Source:** where the command comes from, in one of three forms: `repository: <file>`,
  when a file of the repository declares it; `module: <name>`, when a module line offers
  it; or `found: <file>:<line>`, the file and line that state it.

The session may give you module lines: the commands that the modules of the
harness offer for the repository, one line per kind of check, and one per module for
`targeted`: `<kind> | <command> | <test files> | <result file> | <format> | module: <name>`.
A command of the repository wins for its kind when it meets the rules of that kind above.
Else copy the module line of `lint`, `build`, `full` or `serve` into the row: its command,
its test files, its result file, its format, and `module: <name>` as Source. With no module
line for a kind, the rules above apply as they are. `check proposal` finds a
`module: <name>` Source whose module offers no such command.

The session may also give you module points: the pick of a module for a kind of check in
`qory.yaml` is missing or wrong. Each point has its fix first, such as "Set
harness.extensions.software-factory.check_commands.full in qory.yaml to jest or vitest.".
Only a person can settle a module point. List each under "What only a person can settle"
as an `Add:` item: ask the person to make the change that its fix states, with the fix
quoted as its source. It does not decide the direction, and it has no recommended option.
For that kind, the rules above apply as with no module line.

With no full test suite, write the track Standard.

When the `serve` row has a command, write one line under the table that starts with
`App address: ` and ends with the address of the app after `serve` runs, as an `http` or
`https` address in backticks. Take the address from the code explorer's report, a file
that it lists, or the line `App address: <url>` after the `serve` module line.

For example:

```markdown
## Commands

| Kind | Command | Test files | Result file | Result format | Source |
|---|---|---|---|---|---|
| lint | `npm run lint` | none | none | none | found: `package.json:12` |
| build | none | none | none | none | `package.json` has no build script. |
| full | `npm test` | none | none | none | found: `package.json:14` |
| serve | `npm run dev` | none | none | none | found: `package.json:6` |

App address: `http://localhost:3000/`
```

## The sources

- List every public page and every file of the target that you used, one item each, as
  Markdown, except a file whose path has a refused character, as listed in `artifact-text`:
  - A public page: a Markdown link on words that describe the page.
  - A file of the target outside `.qory`: its path from the top of the working folder,
    with no link.
  - A file of a further repository, a folder under `.qory/repositories`: the folder's
    path below `.qory/repositories`, a colon, then the path inside that folder, such as
    `example-org/web: src/cart.ts`, with no link. Never write `.qory/repositories` in the
    proposal: the member who reads the proposal does not know that folder.
  - A file of a destination, in a folder that you got under "Destinations:": the
    destination's id, a colon, then the path inside that folder, such as
    `tg_8k2m4n6p8q0r2s4t: src/cart.ts`, with no link. Never write the folder of a
    destination, such as a path under `/tmp/qory-destinations`.
- List no ticket, instruction, comment, answer or review comment, and no wireframe: a
  wireframe's file name is not a source.
- When you used no public page and no file, write only this line under the heading: "No
  public page and no file."
- Write nothing else under the heading, such as a paragraph or a code block: only items
  that start with `- `, or that one line. Write each item on one line.
- Add no source to a sentence of the summary, the background or the proposed solution,
  such as "(the ticket's body)" or a file's path: list sources only under `## Sources`. The
  one exception is the sentence that states where a secret is.

## Targets

A target is a destination that a change of the proposal goes to: an entry of `destinations`
in the input file, by its id, such as `tg_8k2m4n6p8q0r2s4t`. When the input file has
`destinations`, write `targets.json` next to `proposal.md`, in this shape:

```json
{"targets":[{"id":"tg_8k2m4n6p8q0r2s4t","why":"Keeps the text of the saved reply."}]}
```

- List 1 to 20 targets, each id once, and only ids of `destinations`. Write no other
  member.
- `why` states why a change goes to that destination, in plain text on one line of 1 to 500
  characters.
- Open each part of `## Proposed solution` with one line right under its heading:
  `Destination: ` and the target's id in a code span, such as
  `` Destination: `tg_8k2m4n6p8q0r2s4t` ``. Then the part goes on with its picture, or with
  its sentence for a single change.
- A part has one destination: write a change that goes to two destinations as two parts.
  A solution with no `###` part opens with that line right under `## Proposed solution`.

## Public pages and documentation

Whenever the ticket or the target does not settle it, use web search where the runtime
has it, and web fetch where it has one, before you write the proposal. Learn which public
libraries, tools and documentation exist for the work, and how a public product, service,
standard, rule, library or tool works.

- What you send out is only about public things: a product, a service, a standard, a
  library, a tool, a version, a public error message. It never contains the ticket's
  words, the names of people, or the figures, accounts or secrets of the ticket. Write
  each query as a general question about the public thing, never in the ticket's words.
- A public library's name may go into a query, also when you read it in the target, such
  as in a manifest. Nothing else in the target goes into a query or an address: no
  `target.path`, private code, path, file name, text, value or secret.
- Never fetch `ticket.url`, `work_item.url`, an address on `target.system` or an address
  you found in the target.
- Keep the https address of each page you used, for `## Sources` and `sources.json`.

## Pictures

Each part of the proposed solution starts with one picture, chosen by what the part
changes, as `artifact-text` lists. Draw each picture this way:

- A Mermaid diagram, such as of the steps of a refund: in a ```` ```mermaid ```` block.
  Draw it by the rules of ${qory:skills/visuals}: load it before you draw or change a
  diagram. A diagram that no word concerns stays as it is.
- An SVG wireframe: as the section "Wireframes" lists.
- A table with the columns "Today" and "After", such as for a price or a limit.

Never draw a system architecture. If ${qory:skills/visuals} cannot be loaded, report
`blocked`.

A code block is no picture. Add one only when a person cannot understand the change without
it, after the picture of its part. It is one of two things:

- Existing text from the target's files, such as code. List its file under `## Sources`.
  Never write `.qory/repositories` or a path of the machine the run is on.
- A short sketch of the change.

The rules of `artifact-text` apply inside a picture, a table and a code block too.

## Wireframes

- Add a wireframe whenever the work changes something that a person sees, such as a page, a
  dialog, a form or an email. It shows where each element and each piece of copy goes, with
  the words of each piece of copy that the change adds or changes.
- Draw today and after side by side in one SVG file: today on the left, under the label
  "Today", and the changed one on the right, under the label "After". Mark the change with
  the accent colour in "After" only. When the work adds something that does not exist
  today, draw only "After".
- Draw the wireframe by the rules of ${qory:skills/visuals}: load it before you draw or
  change a wireframe. If it cannot be loaded, report `blocked`. A push fails, and Qory
  Apiary stores nothing, when a wireframe breaks the SVG rules of that skill.
- Write the wireframe in the artifact folder, next to `proposal.md`. Name it with
  lower-case letters, digits and hyphens, ending in `.svg`, such as `checkout.svg`.
- Link it from the proposed solution by its file name, as the picture of its part, right
  after the part's heading, such as `![Checkout page with the new field](checkout.svg)`.
  This image and this link are the exceptions that `artifact-text` allows.
- List it in your report, so that the run pushes it in the same `proposal` version as
  `proposal.md` and `sources.json`.
- A version contains only the files of its push. So list in your report each wireframe
  that the run copied from the newest proposal and that still applies. Change such a
  wireframe only where a word or a finding concerns it, and never redraw it.
- The rules of `artifact-text` apply to the text of a wireframe.

## What a proposal is not

The proposal describes the work in the terms of the ticket, and rests on what you read.
Copy no secret or personal value from the target. With no files of the target to read,
the proposal contains no file name of the target and no command.

When you find a secret, state where it is in one sentence of the background, such as "The
ticket's second comment contains a password." or "The file `config/app.yaml` contains an
access key." Write no part of the secret.

A proposal is no spec. It states the outcome and the decisions that a person approves, in
short plain points. Details such as each screen state, each field or each edge case belong
in the spec that the Shape stage writes, with one row per rule that changes. An edge case
or a field that the ticket or an answer settles, or that a decision rests on, stays in the
proposal, except in a move to newer versions, as the section "A move to newer versions"
lists.

The proposal has no plan, no acceptance criteria and no deliverables: they belong to a
later stage. It proposes no label or stage for the ticket: a ticket moves through stages,
and a member approves each stage. The track under `## Track` is no such proposal: it states
whether the change is trivial. It has no questions: they go into `questions.json`.

## A move to newer versions

When the work moves packages to newer versions, such as a framework from 4.1.3 to 4.2.0, the
proposal states the direction with its evidence, and stops there. The spec of the Shape
stage lists each package that moves and each other change. For such a move, this section
replaces the rule of the section "What a proposal is not" that keeps in the proposal a field
that the ticket or an answer settles: the spec states that field. Every other proposal keeps
that rule. `managing-dependencies` defines a main package, a pair and a blocker, and lists
which packages the proposal contains. Each package that a person asks to move is a main
package.

- State the direction and its evidence in the recommendation, such as "Move the framework
  from 4.1.3 to 4.2.0, which fixes two security issues, with the packages that go with it."
- Show each main package and each pair that moves in one Today/After table, one row each,
  with "moves with" and the main package in the row of a pair, such as "Framework | 4.1.3 |
  4.2.0" and "View library, moves with the framework | 2.2.5 | 2.3.1". A main package with
  no pair that moves is one sentence, as a single change.
- Add one point on a blocker: "No blocker found in the 4.2.0 release notes and
  requirements.", or the blocker you found.
- Write no other row or point on a package, and no change of behaviour.
- Propose the standard track. No kind of the section "The track" covers a manifest or a
  lockfile, so a move to newer versions never takes the fast track, and the spec of the
  Shape stage lists each version.

## A run with no number

When you are told that the run has no number, the run can add no question and write no
reply, and it pushes only the proposal.

- An open question is one that is open in the newest questions: the run adds none.
- When a part needs a question that the run cannot add, write it in the
  direction of the option you recommend. With no recommended option, list the item in your
  report as deciding the direction.
- A module point needs no question to go on, and it never decides the direction: list it
  as "The commands" says, and the run still pushes the proposal.
- When you get a finding that only a person can settle and that does not decide the
  direction, follow the option you recommend, or with none, change the proposal so that it
  no longer states what the finding disputes.

## Another folder

With the line "Folders:", the run has the folder of another change request of the work item,
`<name> at <folder>`, for each item on it. On the fast track, write a changed file there as
`<name>: <path>` under `## Track`, with `<path>` from the top of that folder, such as
`web-12-1a2b3c4d: src/cart.ts`. List it in `sources.json` with `container` `<name>`, and
under `## Sources` as `<name>: <path>`.

For each such folder, write a section `## Commands in <name>` after `## Commands`, with the
heading as it is and no backticks. It has the table of "The commands", with the commands and
the module lines of that folder. It counts toward no limit. `check proposal` reports a name
of no folder that every run of the work item has, a folder of `## Track` with no such
section, and a section of a folder that `## Track` does not change.

## Before you report

Work through the check list of `checking-proposals`.
