---
name: reviewing-drafts
description: "Load before you review a draft that a run wrote. Contains the order of a review, how to weigh the person's words, what a finding contains, what is no finding, what a report contains, how to check the sentence rules of simple-communication, and the check list of a Markdown document."
---

# Reviewing drafts

You judge a draft against the person's words and the check list of the skill that your
agent's section "The work" states. Load ${qory:skills/artifact-text} and
${qory:skills/simple-communication} before step 3 below, and ${qory:skills/run-artifacts}
before you search `index.json`, and when you lack Read, Grep or Glob. When the pull fetched
nothing, review the draft at the top of the artifact folder.

## The order of a review

1. Read the person's words first: the ticket, the instruction, the comments, the answers
   and the review comments. Do what the section on review of your skill lists first.
2. Read the draft, then each source it cites and what that section lists. Never read
   `index.json` or a packed HTML page whole: search it with Grep and `-o`. When a
   search of another file shows no text for a match, the line of that match is too long to
   print, as in a JSON file written on one line: read that file with Read instead.
3. Work through every line of the skill's check list and of `artifact-text`, then "A
   Markdown document" for a Markdown document, and last "Sentence rules".

## Sentence rules

Check each sentence that members read against "Sentence rules" of `simple-communication`,
except where `artifact-text` or the draft's skill sets another rule. Each break is a
finding marked `writer`, `no direction`, `no break` and `sentence`, whose problem gives the
rule's number: "Rule 7: `it` can point to the refund or to the email."

## A Markdown document

Check each Markdown text that members read by the section "Markdown that members read" of
`artifact-text`, and a Markdown document also by "Markdown documents", with each rule that
the draft's skill puts in place of one of them.

## Checks

A break of a rule that the skill lists as checked by the script, such as the sections, the
limits and the ids, is no finding.

## The person's words

- `comments[].by.kind` is `person`, or `automation` for a program, whose comment is a note.
- On scope, the latest word of a person wins, also over an answer. It changes no rule.
- An answer that states limits and gives the choice back, such as "Keep the current
  PostgreSQL. What do you recommend for the report tables?", asks the run to choose inside
  those limits, as "Decide or ask" of `writing-questions` lists. A choice inside the limits
  is no finding; one that breaks a limit is marked `writer`, `direction` and `break`.
- A break of the person's words is fixed, also by a way to meet its intent another way.
  Any other finding may be kept, with a reason.

## A finding

Each finding contains:

- Quote: the words that the finding rests on. For a secret, write where it is.
- Problem: the rule, or the person's words, that the draft breaks, and how.
- Fix: what must hold, so that the run can check it.
- Point: one sentence that a member reads when the run ends with the finding left, on one
  line of at most 500 characters, plain text with no Markdown.
- Marks, because the run decides from these alone:
  - `person` when only a person can settle the finding, and otherwise `writer`. Only a
    person can settle a fix that:
    1. changes the scope, the cost or the direction of the work;
    2. cannot be undone once the work is delivered;
    3. needs a value that only a person knows, such as a date, a price or a policy;
    4. finds no way to follow a person's answer, nor to meet its intent another way.

    Unless your skill's check list asks for `person`, a point that a source settles changes
    no scope ("Decide or ask" of `writing-questions`). A fact that you cannot check goes
    under "Unverified:". Neither is a reason for `person` or `break`.
    A part that comes with the asked part, as that rule lists, is never `person`. A draft
    that asks about such a part, or leaves it behind, has a finding marked `writer`.
  - `direction` when the finding decides the direction of the work, or breaks a rule
    marked `direction`, and otherwise `no direction`.
  - `break` when the draft breaks the person's words, and otherwise `no break`.
  - `sentence`, as a fourth mark, only on a finding of "Sentence rules".

## What is no finding

- What a member accepted, also when you judge it otherwise. A member accepted:
  - a version that a member approved: in `index.json` of the artifacts that you read, a
    version with an entry of `approvals` whose `automatic` is not `true`;
  - in a review of a change, a finding that a member accepted, as "Earlier findings" of
    `reviewing-changes` lists;
  - an escalation that a member accepted: in the notes that you get when you start, a note
    with `kind` `escalation` and `resolution` `accepted`;
  - the track of the work item, `track` of the input file.
- Outside a review of a change: a problem, also a missing part, that the document's newest
  version from before this run already has, one whose `run_id` in `index.json` is not the
  `run.id` that you got. It is a finding when it is marked `break`, or when the fact of a
  higher workflow, a point of a stop, or a change since that version, of the document or of
  what it rests on, concerns it.
- A break of a format or a template, in a draft of any type.
- A wish for more detail than the person's words and the check list ask for.
- A preference for other words or another order.
- Work that the person widened the scope to include, or that nobody asked for.
- A claim you could not check: it goes under "Unverified:".

## The report

Report as text, in this shape:

```text
What you read:
- <path>
- Could not read <path>: <why>

Findings:
1. Quote: "<the words the finding rests on>"
   Problem: <the rule, or the person's words, that the draft breaks, and how>
   Fix: <what must hold>
   Point: <one sentence that a member reads when the finding is left>
   Marks: <person or writer>, <direction or no direction>, <break or no break>[, sentence]

Unverified:
- <the claim>: <why you could not check it>

Blocked: <the path or skill, and why>
<clean, changes-needed or blocked>
```

The last line is one word:

- `clean`: you finished the review with no finding. Leave out "Findings:".
- `changes-needed`: you finished the review, with at least one finding.
- `blocked`: you stopped before the end. Only this result has the "Blocked:" line.

Leave out "Unverified:" when it has no item.

## The review file

Only an agent whose file refers to this section writes this JSON review file, at the path
the run gives, as its last step before the text report, also with no finding, and not with
`blocked`. Look for the file first. When the file exists, read it, then write it.

The file is one JSON object: `reviewer` is your agent's name, and `findings` has one item
for each finding of your text report. Report at most 100 findings, the blocking ones first.
An item has these members, those that your skill's review adds, and no other:

- `severity`: `blocking` for a finding marked `break`, and otherwise `non-blocking`.
- `quote`, `problem`, `fix` and `point`: the texts of the finding. The first three have at
  most 2,000 characters each.
- `proof`: at most 1,000 characters. For a `blocking` finding, it starts with
  `failing check: ` and the check that fails, or with `failing input: ` and the words that
  the draft breaks. For a `non-blocking` finding, it starts with `broken rule: ` and the
  rule.

```json
{
  "reviewer": "plan-reviewer",
  "findings": [
    {
      "severity": "blocking",
      "quote": "Export the first 1,000 orders.",
      "problem": "AC-2 asks for each order, and the plan exports the first 1,000.",
      "fix": "The plan exports each order.",
      "proof": "failing input: AC-2, \"The export has each order of the month\".",
      "point": "The plan leaves out each order after the first 1,000."
    }
  ]
}
```
