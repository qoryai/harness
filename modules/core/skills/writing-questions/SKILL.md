---
name: writing-questions
description: Load before you add, decide or withdraw a question, record a change, and when you have a point to decide or ask. Contains the rule "Decide or ask", an answer that cannot be followed as given, how to write a question and its options, which option to mark as recommended, how to add, decide and withdraw a question, how to record a change, the time of a question, and what a push of the document fails on.
---

# Writing questions

Load ${qory:skills/artifact-text} before you write a question. You get the lists of what
only a person can settle and of what the run decided, and the run's number. You write the
draft, and the run pushes it.

When the artifact folder has the draft that the questions rest on, a file at its top, read
it first. That draft comes before the questions: ask only where it has a gap, or where a
choice in it needs a person's confirmation.

The sentence rules of `simple-communication` apply to each question, as `artifact-text`
lists, and so does the order of its section on decision requests: the deciding fact first,
then the terms, today and why now in the `context`, then the question and the options with
the recommended one first. Where this skill and that skill differ, this skill applies. That
section offers a question of fact no options and no recommendation. A question in a
questions document offers an option where it can.

## Decide or ask

For each open point, decide it yourself or ask a person. Ask a person when the point:

1. changes the scope, the cost or the direction of the work;
2. cannot be undone once the work is delivered;
3. needs a value that only a person knows, such as a date, a price, a name or a policy;
4. conflicts with an answer that a person gave.

A point that a source settles changes no scope, even when the ticket does not name it. Such
a point is a step that the asked work needs, shown by the target's records, such as the
files that pin its parts, or by a public page that you read in this run, such as a product's
release notes. Decide it, and cite that source, unless another case of that list holds. A
part released with the asked part at its version, or that the asked part requires beside it,
comes with it: record no question on it, decided or open, and offer no option that leaves it
behind. When a person's word keeps that part back, follow that word. Ask about it only as
case 4 lists, when that word conflicts with another answer or the ticket, and never ask
again about a point that a person answered. A skill of your work may state how to tell such
parts.

Decide when the ticket, the target's sources, a public page that you read in this run, a
person's answers or a default that is safe to change later settles the point. Record the
options you considered, 2 to 4, the one you chose, and the reason, naming what settled it.
Never decide against what a person answered, and never change an answer.

An answer settles what it states. An answer can state limits and then give the choice back
to the run, such as "Keep the current PostgreSQL. What do you recommend for the report
tables?", "Your call" or only "What do you recommend?". Tell such an answer by reading it:
no list of words marks it. Its limits, here "Keep the current PostgreSQL", are settled.
Choose inside them, and ask the person no question back: they gave the choice back, and a
member can still change the decision. List the choice under "Decided" with the id of the
answered question. The run adds it as a new decided question whose `follows` lists that id,
whose 2 to 4 options each stay inside the limits, and whose reason cites the answer. The
answered question stays as it is. A point that the answer does not state, and that the
choice does not cover, stays under this rule: decide it or ask.

When an answer cannot be followed as given, meet its intent another way, and record the
change as "Record a change" lists. When no way exists, ask one new question that says what
blocks the answer: its `context` states the cause and what you checked, and its `follows`
lists the answered question. Never ask whether the person still wants what they answered.
The answered question stays as it is.

A writer of a draft lists each decision in its report, with the id of its new question.
Keep the id of an item from your newest report that stays in this report. Give each other
new question an id that no other question or item has: `q` and a number above every id in
the newest questions, in `questions.json` at the top of the artifact folder and in your
report. The reason states the source that settled the point, in at most 2 sentences and at
most 40 words. When you learn more that changes a decision, withdraw its question and
decide again in a new question. When a person answers a decided question, the draft follows
the answer. A decided question is not open, so the work item does not wait for its answer.

## Write the document

Change the questions only to add, decide or withdraw a question, or to record a change. When
you change none, write nothing for the questions.

Write the whole document in `questions.json` at the top of the artifact folder. A question
that a stored version has cannot be removed, only withdrawn, and its `asked` cannot change.
A question that only your draft has is not stored yet: change or remove it for a finding, or
when the list you get no longer has it.

A review reads the draft before the run has a time, so write `pending` as each new `at`, in
`asked` and `decision`. Once the run has pushed its main draft, it gives you the
time: replace each `pending` with that time, as it is, and change nothing else. A push never
contains `pending`: the run pushes nothing more when it has no time.

Start from the newest questions, or from `{"questions": []}` when none exist. Keep every
question, in its order, with all its members as they are, except for these three changes:

- **Add** a question at the end of the list, with these members:
  - `id`: the id of the item, when it has one. Otherwise `q` and a number that no question
    in the document and no item of your list has, such as `q4` after `q3`.
  - `question`: the question, plain text on one line with no tab: one sentence of 1 to 500
    characters, with no Markdown.
  - `about`: what the question is about. Write `{"work_item": true}` for the work item
    itself, before any output. Write `{"type": "<type>", "name": "<name>"}` for an output
    that the newest artifacts or a draft in the artifact folder contain, such as
    `{"type": "proposal", "name": "main"}`. Add `"item"` for one entry of that output, by
    its id of 1 to 32 characters on one line, such as `"item": "screen-2"` for a screen of
    a mockup. With an `item`, the `proposal` of an option is the new wording of that
    entry; with an output and no `item`, it is the wording of a new entry of that output.
    The check finds a `proposal` in a question about the work item, and, in a new question,
    a `proposal` that is not text of 1 to 2000 characters.
  - `context`: what the person needs to answer that question, and nothing more, as
    Markdown of 1 to 20000 characters and at most 120 words. Its first sentence is the fact
    that the answer depends on, such as "The export service returns at most 10,000 rows per
    request." Then come the terms, what holds today and why the question comes up now.
    Write the words of the item in quotes beside its id, such as `step-2, "Send the
    refund"`, or in its place: an id alone means nothing to a member. An open question
    always has a `context`.
  - `options`: the choices a person can pick, 0 to 4, under the rules of the section
    "Options".
  - `state`: `open`.
  - `asked`: `{"run": <run number>, "at": <the time or pending>}`.
  - `follows`: the ids of earlier questions that this question follows from. Leave it out
    when it follows from none.
- **Decide**: for each item of your list "Decided", add a question at the end of the list,
  as for Add, with these changes:
  - `id`: the id of the item.
  - `context`: as for Add, or leave it out: the reason states what settled the point.
  - `options`: the options the run considered, 2 to 4, and none has `recommended`.
  - `follows`: the id that the item lists, such as that of an answered question whose
    answer gave the choice back. Leave it out when the item lists none.
  - `state`: `decided`.
  - `decision`: `option`, the chosen option's `title`; `reason`, the item's reason; `run`,
    the run's number; and `at`, the time or `pending`.
- **Withdraw** an open question that no longer matters, such as one that what you read
  now settles, or a decided question with a "Withdraw" item in your list "Decided": set
  its `state` to `withdrawn`, and keep its `decision`.

Never add or change an `answer`, and never change a `decision` that exists. Never change
`history`, and never set an existing question to `decided`.
Never remove a question, and never change the `id`, `question`, `options`, `recommended`
included, `asked` or `follows` of a question that exists. Keep the `about` of a question
that exists: a push checks a changed `about` again, as it checks a new one.

Members read each `question`, each `context`, and each option's `title` and `explanation`.

## Record a change

A run records each change that it makes to what a person approved or answered, such as a
changed item of an approved output or an answer met another way. The person sees the record
in the work item's decisions, and can pick its second option there. You get each change as an
item of your list "Decided" in this form:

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

The line "Follows:" comes only for an answer met another way. Add each item as a decided
question, as **Decide** lists, with these members:

- `question` and `about`: the lines "Question:" and "About:", as they are.
- `follows`: the id of the line "Follows:" alone, or none with no such line.
- `options`, exactly two: the change, with the line "Record:" as its `title` and the line
  "Why:" as its `explanation`; then the line "Second:" as the `title` and the line "Second
  why:" as the `explanation`.
- `decision`: `option`, the line "Record:"; `reason`, the line "Why:"; `changed`, the line
  "Changed:".

What changed and why are one sentence each, of at most 25 words, for the person who reads the
decisions: no file name, no id of a question or a note, and the words of an item in quotes
beside its id, except the item that the question is about. Such as "The reply lists the
hours of each office, not one set of hours." and "The offices open at different times." The
check of the questions finds each break of this form: then fix the sentence, keep what it
states, and change no other member. Only a record has `changed` in its `decision`.

## Options

- Offer at least one option whenever you can, because that helps the member. One option is
  fine: never pad with a second option to reach a number.
- Ask with no options, an empty list, only when you cannot offer any, such as when the
  question asks for a value. The question is still asked.
- Each option has `title`, plain text of 1 to 200 characters with no tab or line feed, and
  `explanation`, a short explanation of the option, plain text of 1 to 2000 characters and
  at most 2 sentences.
- Mark the option you recommend with `recommended: true` whenever what you read favours
  one, which is nearly always. When the item of your list contains a recommended
  option, mark that option, because the draft that the questions rest on follows it. Mark
  one option only, list it first, and put the reason in its `explanation`. `recommended` is
  optional: leave it out on the other options.
- A person can always give another answer, so offer no option such as "other".

## What a push fails on

A push fails, and Qory Apiary stores nothing, when the version does one of these:

- removes a question or changes an `id`;
- changes the order of the newest questions, or adds a question anywhere but after them;
- changes the `asked` or `follows` of a question;
- changes the `question` or `options`, `recommended` included, of a question that stays
  answered, or that has a `decision`, in any state;
- changes the `context` of a question that stays answered or stays decided;
- adds or changes an `answer`, or removes one other than by a reopen;
- changes `history` other than by a reopen that moves the answer unchanged;
- reopens a question with a `reopened.run` that is not the run's number;
- adds a question that is not `open` or `decided`, or whose `asked.run` is not the run's
  number, or adds an `open` question with a `decision`;
- adds a decided question whose `decision.run` is not the run's number, or sets an
  existing question to `decided`;
- removes, changes or adds a `decision` of a question that exists;
- has a `decision.option` or an `answer.option` that is no option's title of its question;
- has a decided question with no option, or with an option that has `recommended`;
- adds a question whose `follows` has an id other than that of a question before it in
  the list;
- adds an open question with no `context`, or a question with no `options` list;
- adds a question whose `question`, `context` or option has an id of an item, such as `q4`,
  or `step-2` when a module gives that prefix, with no words in quotes beside it;
- has a question with more than 4 options, such as 5;
- has two options marked `recommended: true` in one question;
- has a key twice in one object, such as two `state` keys in one question;
- has a question with no `about`, or adds or changes an `about` so that it is set to an
  output that `index.json` does not list, or lists as withdrawn;
- has an `about` with a member other than `type`, `name` and `item`, a `type` that is not
  lower-case letters and digits in groups joined by single hyphens, or a `name` that is not
  1 to 64 characters on one line;
- has an `item` that is not 1 to 32 characters on one line, or, for an output whose ids a
  module reads, an id that the output does not have;
- has an option with a `proposal` in a question about the work item;
- adds a question with an option whose `proposal` is not text of 1 to 2000 characters.

The check compares numbers by value, so `3.0` is the same run number as `3`.

## An example

Run 2, for the ticket of a late order. The newest questions contain two questions: `q1`,
open, and `q2`, which a member answered with "Full refund". You withdraw `q1`, which the
comment of 2026-10-17 settles. The answer to `q2` raises `q3`, so you add `q3` with
`follows` set to `["q2"]`. Once you have the time, `questions.json` contains this:

```json
{"questions":[{"id":"q1","question":"How did the customer pay for the order?","about":{"work_item":true},"options":[],"state":"withdrawn","asked":{"run":1,"at":"2026-10-17T10:00:00Z"}},{"id":"q2","question":"Which settlement does the customer ask for?","about":{"work_item":true},"context":"The [late delivery policy](https://help.example.com/policies/late-delivery) offers a full refund or store credit for a delivery more than seven days late.","options":[{"title":"Full refund","explanation":"The money goes back to the customer. Recommended, because the customer's last comment mentions a refund.","recommended":true},{"title":"Store credit","explanation":"The customer keeps the order, so no return is needed."}],"state":"answered","asked":{"run":1,"at":"2026-10-17T10:00:00Z"},"answer":{"option":"Full refund","by":{"name":"Sam Example"},"at":"2026-10-17T11:00:00Z"}},{"id":"q3","question":"Does the refund include the delivery fee?","about":{"work_item":true},"context":"The late delivery policy refunds the full amount, and the customer paid a delivery fee on top of the items.","options":[{"title":"Include the delivery fee","explanation":"The customer gets back everything they paid. Recommended, because the policy refunds the full amount.","recommended":true},{"title":"Refund the items only","explanation":"The delivery fee stays with the store."}],"state":"open","asked":{"run":2,"at":"2026-10-17T12:00:00Z"},"follows":["q2"]}]}
```

## Before you report

Load ${qory:skills/checking-questions}, and work through its check list.
