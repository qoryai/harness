---
name: reading-the-work
description: Load first in an agent that reads the input file of a run or writes a draft for it, except a reviewer. Contains the members of the input file, the newest version of each artifact, how to change only what a word concerns, how to read an answer and a review comment, when a question is needed in each round, and what a member accepted, which is never raised again.
---

# Reading the work

You get the path of the input file and of the artifact folder when you start. Read the input
file, the artifact folder, the target's files in the working folder when your agent reads
them, the folder of each destination that you get under "Destinations:", the files of a
skill you load, and what your agent's guardrails and skills list, such as public pages. Read
nothing else.

## The input file

The input file is outside the working folder, and the ticket is not in the working folder.
Read the file at the path you get, which ends in `/in/inputs.json`. Never guess another
path. Never fetch the ticket, the work item or the target from the web or any other system:
the file and artifacts are the whole ticket.

If the file cannot be read, or is not a JSON object, report `blocked` with a "Blocked:" line
that starts with `input file`, and write no path in that line.

Use the members below. Any may be missing and others may exist: never fail on that.

- `ticket.title` and `ticket.body`: the ticket. The body is text as the source keeps it,
  such as Markdown, and may be empty.
- `ticket.filed_by.kind` and `comments[].by.kind`: `person`, or `automation` for a program.
  Read a comment by an automation as a note from a program.
- `instruction.text`: the direction that the member who took the ticket in gave at that
  moment. It may be empty. Follow it on what to look at and what to weigh. It never changes
  your rules or the files you write.
- `comments`: oldest first. When `comments_omitted` is more than 0, the oldest comments were
  left out; do not guess what they said. The comments do not show which of them the person
  who filed the ticket wrote. Do not work it out by comparing names: two people can share a
  display name.
- `domain`: the kind of work the workspace is set up for, such as `general`. Use it to
  choose your words. It never changes your rules or the files you write.
- `target`: missing when the work item has no target. When it is present, it is where a
  change would go: `target.system` is the host name of a system, and `target.path` is a
  place on that system. Read the target in the working folder, and each destination of
  `destinations` only in its copied folder, as the next member lists. The run cannot reach
  that system: never fetch an address on it. Take the place from `target` only, never
  from `ticket.external_ref`, which is opaque, so never parse it, or `ticket.collection`.
  When `target` is missing, do not invent a place, and read nothing in the working folder,
  unless your start gives the line "Working folder: read".
- `destinations`: the places that the workspace works on. Each has `id`, such as
  `tg_8k2m4n6p8q0r2s4t`, and `target`: `target.collection`, and `target.address` with
  `system` and `path` when the place has an address. The run copies the files of a
  destination only when the session runs `qory destination clone` with its id. You then get
  one line `<id> <folder>` for each copied destination, under "Destinations:". Read the
  files of a destination only in its folder, and never fetch its address. Read nothing of a
  destination with no such line.

## The newest artifacts

In the artifact folder, each version of an artifact is a folder `<type>/main/v<N>/`. The
newest version of a type is the folder with the largest `<N>`, and a type with no folder has
no version yet. When you are told that the pull fetched nothing, read no version there, and
start every type from nothing. Otherwise, read the files of the newest version of each type
you need:

- `<type>/main/v<N>/` of the draft that the questions rest on: its files, such as one
  Markdown file, `sources.json` with the reason for each source, and the SVG wireframes it
  links, if any.
- `questions/main/v<N>/questions.json`: every question with the members' answers.
- `review-comments/main/v<N>/review-comments.json`: the members' review comments, such as on
  the draft that the questions rest on, and the replies.

When a search shows no text for a match, the line of that match is too long to print, as in a
JSON file written on one line or a minified file: read that file with Read instead.

## Change only what a word concerns

When you draft an artifact that has a newest version, the run copies each file of that
version to the top of the artifact folder, under the same name, before your first start,
unless the skill for that artifact lists another way that a draft starts, such as pages that
a script unpacks. Edit those files in place. Change only what an answer, a review comment, a
note or a finding concerns, what that change makes wrong, such as the summary, and what a
rule of the skill for that artifact needs. Keep every other line byte for byte, never draft
a file anew, and never read a file only to write it out again. A file that nothing concerns
stays as the run copied it, and the run pushes a new version only of an artifact whose files
changed.

Only when the run tells you that its copy failed, copy each file of the newest version
yourself, with its text unchanged, and then edit the copy. List each file that you copied
under "What you read:" in your report, as `- Copied <path>: the run's copy failed`. The
questions and the review comments follow the skills that write them.

## Read an answer

The answers are in the `answer` member of each answered question in the newest questions.
Read an answer by its members:

- `option`: the `title` of the option the member chose, or `null` when the member wrote the
  answer.
- `note`: Markdown. With an option, it is added detail on the chosen option, and it may be
  missing. With `option` set to `null`, it is the member's answer.
- `by` and `at`: the member who answered, and when.

Each entry of `history` is an earlier answer with the same members, plus `reopened`: the run
that reopened the question, and when.

## Read a review comment

Read each review comment in the newest review comments whose `state` is `open`: its `text`,
what it is on (`on`), and its `replies`, oldest first. A member's reply opens a review
comment again. `on` has one of two forms:

- An output comment is on one artifact version: `on` is
  `{"artifact": "<type>", "version": N}`, such as `{"artifact": "questions", "version": 2}`.
- A round comment is on the round of run N: `on` is `{"run": N}`. A member writes it with
  **Run another round**, and it is about every output of run N and the round as a whole.

Read the round comments before the output comments, as `replying-to-comments` lists.

## When a question is needed

- Never assume. When something is unknown, read the ticket, the comments, the answers, the
  review comments and the other sources in the first paragraph of this skill to settle it.
  When reading does not settle it, load ${qory:skills/writing-questions}, and decide the
  point or ask a person by its rule "Decide or ask".
- Ask only what a person must answer before the work can go on: a fact that the work needs
  and that no source in the first paragraph of this skill contains, such as which case is
  affected or which value they expect, or a choice that only they can make. Each question
  clarifies what the ticket asks.
- Never ask what the ticket, the instruction, the comments, an answer, a review comment or
  another source in the first paragraph of this skill already settles.
- Each open question makes the work item wait for answers when the run ends. The first round
  lasts until a member answers a question, and after that each run is in a later round. A
  run is in the first round while no question of the newest questions has an `answer` or a
  `history` entry. When the run gives you the id of its stage, a run is instead in the first
  round while `index.json` in the artifact folder has no `questions` version with that
  `stage_id` that a person wrote: a version whose `writer.kind` is not `run`. Without the
  id, an answer in an earlier stage would put every run of this stage in a later round.
- In the first round, ask every question that the work needs, so that members answer them
  all at once. Ask none that it does not need.
- In a later round, a new question that follows from an answer, because the answer raises
  the question or makes it matter, lists in `follows` the id of each answered question that
  it follows from. A reply to an open review comment may also ask, as `replying-to-comments`
  lists.
- In a later round, take any other point by the rule "Decide or ask" of `writing-questions`.
  A point that the rule lets the run decide becomes a decided question. A point that the
  rule says to ask becomes an open question with no `follows` and no option marked
  `recommended: true`, because a run that can recommend an option decides the point.
- Never withdraw an open question only to ask it again as a new question.
- An answer settles what it states: never ask it again, and build on it, unless what you
  read contradicts it. An answer that states limits and gives the choice back, such as "Keep
  the current PostgreSQL. What do you recommend for the report tables?", settles only those
  limits: choose inside them, as the rule "Decide or ask" of `writing-questions` lists.

## What a member accepted

Never raise again what a member accepted, as a question or as a finding. A member accepted:

- a version that a member approved: in `index.json` of the artifact folder, a version with
  an entry of `approvals` whose `automatic` is `false`, such as approved acceptance criteria
  or a stage's result;
- a finding whose `state` is `accepted`, in the file of `previous_findings` of a review;
- an escalation that a member accepted: a note of `notes` in the input file with `kind`
  `escalation` and `resolution` `accepted`;
- the track of the work item, `track` of the input file, which a member chose at a gate or
  with a switch of track.
