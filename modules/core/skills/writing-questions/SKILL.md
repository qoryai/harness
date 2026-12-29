---
name: writing-questions
description: Load before you add, decide or withdraw a question, record a change, and when you have a point to decide or ask. Contains the rule "Decide or ask", how to write a question and its options, and how to record a change.
---

# Writing questions

Load ${qory:skills/artifact-text} before you write a question. You get the lists of what
only a person can settle and of what the run decided, and the run's number.

When the draft that the questions rest on is at the top of the artifact folder, read it
first, and ask only where it has a gap or a choice that needs a person's confirmation.

Each question follows the order of decision requests of `simple-communication`, where this
skill sets no other rule: the deciding fact first, then the terms, today and why now in the
`context`.

## Decide or ask

For each open point, decide it yourself or ask a person. Ask a person when the point:

1. changes the scope, the cost or the direction of the work;
2. cannot be undone once the work is delivered;
3. needs a value that only a person knows, such as a date, a price, a name or a policy;
4. keeps what the work asks for from the people it is for after it is delivered, such as
   "not before the summer sale" or a switch that stays off.

Only a member's word in Qory Apiary (an answer, a review comment, a note or the instruction)
settles a point of reason 4, never the ticket or another source. Recommend that the people
get it as soon as it is delivered. Write the draft that way until a member says otherwise. A
date that is part of the asked work, such as the start of a campaign, is no such point.

Except for reason 4, a point that a source settles changes no scope, even when the ticket
does not name it: a step that the asked work needs, shown by the target's records or by a
public page that you read in this run. Decide it, and cite that source. A part released with
the asked part at its version, or that the asked part requires beside it, comes with it:
record no question on it, decided or open, and offer no option that leaves it behind. When a
person's word, for reason 4 a member's, keeps that part back, follow that word, and never
ask again about a point that a person answered.

Except for reason 4, decide when the ticket, the target's sources, a public page, a person's
answers or a default that is safe to change later settles the point, and name it in the
reason.
Never ask again about what a person answered or accepted, as "What a member accepted" of
`reading-the-work` lists.

An answer can state limits and give the choice back, such as "Keep the current PostgreSQL.
What do you recommend for the report tables?" or "Your call". Choose inside the limits, ask
no question back, and list the choice under "Decided" with the id of the answered question.
Its reason cites the answer.

When an answer cannot be followed as given, meet its intent another way, and record the
change ("Record a change"). When no way exists, ask one new question that says what blocks
it and `follows` the answered question.

A writer of a draft lists each decision in its report, with the id of its new question: the
id of the item in your newest report, or
`q` and a number above every id in the newest
questions and in your report. To change a decision, withdraw its question and decide again.

## Write the document

Change the questions only to add, decide or withdraw a question, to record a change, or to
take off a `recommended`.

Edit `questions.json` at the top of the artifact folder, the run's copy of the newest
questions, and read no version of them beside it. Write the whole file only when there is no
version yet, from `{"questions": []}`. A question that only your draft has may still change.

Write `pending` as each new `at`: the run sets the time.

Keep every question as it is, except for these four changes:

- **Add** a question at the end of the list, with these members:
  - `id`: the id of the item, when it has one. Otherwise `q` and a number that no question
    in the document and no item of your list has, such as `q4` after `q3`.
  - `question`: plain text on one line with no tab: one sentence of 1 to 500
    characters.
  - `about`: `{"work_item": true}` for the work item itself, or
    `{"type": "<type>", "name": "<name>"}` for an output that `index.json` lists and has
    not withdrawn, or a draft, such as `{"type": "proposal", "name": "main"}`. Add `"item"`
    for one entry of that output, by its id of 1 to 32 characters on one line. With an
    `item`, the `proposal` of an option is the new wording of that entry; with no `item`,
    it is the wording of a new entry of that output, of 1 to 2000 characters. No option
    has a `proposal` in a question about the work item.
  - `context`: what the person needs to answer, as
    Markdown of 1 to 20000 characters and at most 120 words. Write the words of an item in
    quotes beside its id. An open question always has a `context`.
  - `options`: 0 to 4, as "Options" lists.
  - `state`: `open`.
  - `asked`: `{"run": <run number>, "at": "pending"}`.
  - `follows`: the ids of earlier questions it follows from, or none.
- **Decide**: for each item of your list "Decided", add a question as for Add, with:
  - `id`: the id of the item.
  - `context`: as for Add, or none.
  - `options`: the options the run considered, 2 to 4, and none has `recommended`.
  - `follows`: the id that the item lists, or none.
  - `state`: `decided`.
  - `decision`: `option`, the chosen option's `title`; `reason`, the item's reason; `run`,
    the run's number; and `at`, `pending`.
- **Withdraw** an open question that no longer matters, or a decided question that your list
  "Decided" withdraws: set its `state` to `withdrawn`. For a question of reason 4, what the
  ticket or another source says is no reason to withdraw it.
- **Take off** the `recommended` of an open question's option, only when a finding or the run
  asks for it.

Never add or change an `answer`, and never change a `decision` that exists. Never change
`history`, and never set an existing question to `decided`. Never remove a question or
change the order of the newest questions, and never change the `id`, `question`, `options`,
`recommended` included except to take it off, `asked`, `follows` or `about` of a question
that exists. Never change the state of a question that a member answered, or the `context` of
a question that stays answered or stays decided. A new question has the run's number as
`asked.run`, and as `decision.run` when decided; its `follows` lists only questions before
it. Write each key once in each object.

Members read each `question`, `context`, `title` and `explanation`.

## Record a change

A run records each change to what a person approved or answered. You get each change as an
item of your list "Decided":

```text
Record: <what changed>
Why: <why>
Changed: <the kind of the change>
About: <the about of the question>
Question: <the question>
Follows: <the id of the answered question>
Second: <the title of the second option>
Second why: <the explanation of the second option>
```

Add each item as a decided question, as **Decide** lists, with these members:

- `question` and `about`: the lines "Question:" and "About:", as they are.
- `follows`: the id of the line "Follows:", or none.
- `options`, exactly two: the line "Record:" as the `title` and "Why:" as the
  `explanation`; then "Second:" as the `title` and "Second why:" as the `explanation`.
- `decision`: `option`, the line "Record:"; `reason`, the line "Why:"; `changed`, the line
  "Changed:". Only a record has `changed`.

## Options

- Offer at least one option whenever you can, and an empty list only when you cannot, such
  as for a value.
- Each option has `title`, plain text of 1 to 200 characters with no tab or line feed, and
  `explanation`, plain text of 1 to 2000 characters and at most 2 sentences.
- Mark the option you recommend with `recommended: true`, or the one that the item of your
  list recommends. Mark
  one option only, list it first, and put the reason in its `explanation`.
- When the questions rest on a draft, recommend only an option that the draft already does in
  full and that asks nothing more of a person or a run, so never a split of the work item. An
  option with a `proposal` stays as the workflow words it.
- Offer at most 4 options, and none such as "other".

## What a push fails on

A push fails, and Qory Apiary stores nothing, when the version breaks a rule of this skill,
such as when it:

- adds, changes or removes an `answer`;
- changes the state of a question that a member answered;
- adds an `open` question with a `decision`.

## Before you report

Load ${qory:skills/checking-questions}, and work through its check list.
