---
name: checking-questions
description: Load before you report questions you wrote, and before you review them. Contains what a review of questions reads, and the check list for writer and reviewer alike.
---

# Checking questions

A writer works through the check list before it reports. A reviewer does the section "Review
of questions", then the check list. Both search a folder under `.qory`, other than the
artifact folder, only when a line "Also search: <folder>" of their start names it.

## What the document contains

Members read each `question`, `context`, option `title` and `explanation`, and each
`reason`, plain text of at most 2 sentences and 40 words.

## Review of questions

A reviewer reads the input file, the newest version of each other artifact and any draft
that the questions rest on, so that it can check that nothing there settles a question.

Of the draft `questions.json`, read whole each question on the lines "New questions:" and
"Changed questions:" that you got, and each open question. Find their lines, and read each
answer, with Grep, `-o`, `output_mode: "content"` and `head_limit: 0`:
`"(id|state|option|note)": ?("([^"\\]|\\.)*"|null)`. When Grep shows no text for a match,
read that line of the draft with Read. An answer's words are in its `option` and its `note`,
and `history` has the earlier answers. Read no version of the questions. After the line
"Same as questions version <N>.", no question is new or changed. With none of these lines,
read the draft whole.

Search for the words of each new question, and read what the search finds:
the working folder when the input file has `target` or you got the line "Working folder:
read", and the folder of each line "Also search: <folder>" that you got, also when the input
file has no `target`. Make no full map of a folder. Search with Grep, `glob: "!.env*"`, with
no path for the working folder, and with `path: "<folder>"` for each such line. With no
Grep, search the working folder with
`grep -r --exclude-dir=.git --exclude-dir=.qory --exclude='.env*' -- <quoted word> .` and
each such folder with
`grep -r --exclude-dir=.git --exclude='.env*' -- <quoted word> '<folder>'`. Never repeat a
line of a file whose name marks it as containing secrets. Name each public page that you
cannot fetch as a source you could not read.

## Check list

For the writer before it reports, and for a reviewer. The checks script checks the members,
ids, states, options, lengths, characters, links, `about` and `follows`, and each change
against the newest questions, as "What a push fails on" of `writing-questions` lists: a
break of those is no finding. Judge the rest:

- Each `about` is set to the output and its entry that the question concerns, else the work
  item.
- Each new open question is one that only a person can answer, by the rule "Decide or ask"
  of `writing-questions`, before the work can go on.
- A point of reason 4 of "Decide or ask" in a draft, with no open question on it and no
  member's word that settles it, is a finding, also when the ticket states it.
- When the draft that the questions rest on is in the artifact folder, each new open
  question asks where it has a gap, or asks to confirm a choice in it. A recommended option
  is one that "Options" of `writing-questions` lets the writer recommend. A decided question's
  `decision.option` is the one that the draft follows.
- No question asks again what an answer settles, or for a choice that an answer gave back
  to the run. The document asks no question that the work does not need.
- A run is in the first round when it has no newest questions, or when they have no
  `answer` and no `history` entry. When the run gives you the id of its stage, a run is
  instead in the first round while `index.json` in the artifact folder has no `questions`
  version with that `stage_id` whose `writer.kind` is not `run`. Any other run is in a later
  round.
- In the first round, the document asks every question that the work needs.
- In a later round, each new open question follows from an answer and `follows` it, or is
  the question of a reply to an open review comment, or has no `follows`, no recommended
  option except for reason 4, and a person must answer it.
- Each new open question follows the rule for every ask, word for word: "If
  agent asks anything from a human, it 1. should be actionable 2. should have context, 3.
  should be easy to understand 4. should be top-down." Each of these is a finding:
  1. Not actionable: the question does not name what to choose or which value to give, or
     an option does not state what happens when the person picks it.
  2. No context: the `context` leaves out a fact or a term that the answer depends on, or
     names an item by its id or file name alone.
  3. Hard to understand: a word has no definition, or a sentence breaks the sentence rules
     of `simple-communication`.
  4. Not top-down: the first sentence of the `context` is not the fact that the answer
     depends on.
- Each question offers an option where one can be offered. One option of an open question
  is marked `recommended: true` where what you read favours one, unless "Options" of
  `writing-questions` rules it out. No option is "other".
- These are findings on a decided question: a decision on a point that a person must
  answer; a reason with no source; a decision that breaks a person's answer or its limits.
  A decision inside the limits of an answer that gave the choice back, and a record of a
  change, are no finding when their `follows` lists the answered question.
- A question that stays answered or stays decided gets no finding on its `question`,
  `options` or `context`: the writer may not change them.
- A question, open or decided, on a part that comes with the asked part, as the rule
  "Decide or ask" lists, is a finding, and so is an option that leaves such a part behind.
- The only changes add a question, withdraw an open or decided question, or take off a
  `recommended` that a finding or the run named.
- An option that hands a check to a person, or that changes how an entry of an output is
  checked, is a finding, unless the question asks for that.
- An `at` of a new question is `pending` in a draft until the run has its time.
