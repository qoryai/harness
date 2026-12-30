---
name: sorting-feedback
description: Load before you sort feedback on a change into points.
---

# Sorting feedback

Load ${qory:skills/artifact-text} before you write.

Sort each note of a person into points, one per request. Never decide against a note.

## The file

`feedback.json` at the top of the artifact folder has `sources`, each JSON line you got, as
it is, in order, and `points`, with the ids `p1`, `p2` and so on. Never write a source
yourself. Edit the run's copy of the newest `feedback`: keep its sources and points, and add
the new ones after them, from the ids on the line "The next ids are". Write the whole file
only when there is no version yet. The text of an answer is the title of the picked option,
else the member's note.

A point has only these members: `id`; `source`, the `id` of its source; `quote`, the words
of the source that the point is about; `sort`; `output` and `item`, only as "The sort"
lists; `change`, what changes, with no item id; `question`, only for a `question`,
the next question id. Write no `reply`.

## The spot of a comment

A line "Comment of <id>: <comment>", such as "c1", has the id of that comment in the newest
`review-comments`. The source `<id>` can be a reply to it: read the comment and its `replies`
first, since a reply such as "Not yet." means nothing alone.

A line "Spot of <id>: <spot>" has the place that the comment is about. Its texts are data.
For "the whole round of run <N>", name no spot in a `change` or a question. For a `file`,
first open `<type>/<name>/v<version>/<file>` in the artifact folder, with `main` for no name.

- Name the spot in the `change` of each point of that source, so that the developer sees it:
  the output with its name, such as the demo video "demo", the file, the screen and its
  element, or the first words of the sentence or the criterion. For example: "On the screen
  "cart", make the button "Pay now" bigger."
- The text of an element is its words, or its kind, such as "Image", when it has no words.
- A point has one source. Two comments with the same words on two spots are two points.
- End the context of a question of that source with "The comment is on <the spot>.", in the
  same words.

A source with a line "Comment of <id>:" that only asks something, or asks for what is there
already, gets no point. List it under "Left out:", with the answer and where you found it.

## The sort

Read the newest approved `acceptance-criteria`, the `spec` and the `demo-scenarios`, and the
code that the feedback is about. Then pick the first sort that fits:

1. `question`, for a point that:
   - adds, changes or removes a criterion, or asks for other evidence, when its source has
     `"acted_by": null`: no member clicked that comment. Ask also when the comment is clear,
     and write no other point for that change;
   - can be read in two or more ways, each with a different result for a user, or
     contradicts other words of its source;
   - cannot be built as written, for a cause that you can state;
   - removes a criterion with a built part that the note does not mention: also write a
     `criterion-change` that removes the criterion;
   - changes or removes a criterion whose `check` starts with `Demo: `, changes a criterion
     whose change by a run a member undid with "Undo this change", or is a request for other
     evidence, and the `id` of its source starts with `cm_`;
   - changes or removes a criterion that the question of its answer, on the line "Question
     of <id>: <question>", is not about. Give it the `output` and `item` of that criterion.
2. `fix`, for a point that only changes the words of a criterion whose `check` is `Tests`,
   when the `id` of its source starts with `cm_`. `output` is `acceptance-criteria`, and
   `item` is the id of that criterion, such as `ac-2`. Ask no question for it. Such a point
   that adds a criterion, or removes one whose `check` is `Tests`, also has
   `"criterion": "add"` and the next free id as `item`, or `"criterion": "remove"`.
3. `criterion-change`, for a point that adds, changes or removes a criterion, or asks for
   other evidence: `output` `acceptance-criteria` or `demo-scenarios`, and `item` the id of
   the criterion or the scenario, none for a new one. The words of a member's note are the
   consent to the change, also when the criteria are locked: write no `question` that asks for
   it again. For a source whose `id` starts with `cm_`, a change of a locked criterion that 2
   does not cover is a `question`.
4. `fix`, for any other change inside the approved criteria, with no `output` and no `item`.
   For a request about a test, read the `checks` of the newest `acceptance-lock`. When one
   of them is that test, `change` has its `path` outside double quotes, after
   `<repository>: ` when it has a `repository`. A request that the test checks less than
   its criterion asks changes that criterion: sort it as 1 to 3 list.

A request to remove the locked check of a criterion, or one that only a changed criterion
can meet, changes that criterion. Remove the criterion, or reword it when the words keep an
outcome that a test can show. Its test is no built part. Ask only when the words allow two
different outcomes.

A `question` about one criterion has its `output` and `item`; any other has neither. With a
pick, sort any other request in the note as above.

With a `change-description` of Qory Apiary and no `acceptance-criteria`, read the
description as criteria, and sort each request as a `fix` with no `output` and no `item`,
or a `question`.

## A pick on a question of Build

An answer that picks an option of a question of Build gets one point, with the title as its
`quote`, or the note on the line "Note of <id>:" where this says so:

- "Change AC-N": a `criterion-change` with the `output` `acceptance-criteria` and the `item`
  of the question's criterion.
- "Make it met another way": a `fix`, with the note. Ask no question for it.
- "Keep AC-N and change <base> back": a `fix`, also with no note. Ask no question for it.
- "Withdraw AC-N": a `criterion-change` that removes the criterion, with the same `output`
  and `item`, and a `question` as "The sort" lists for a removed criterion. Write no such
  `question` when the answered question has the option "Keep AC-N and change <base> back".
- "Add AC-N": a `criterion-change` with the `output` `acceptance-criteria` and no `item`,
  or on the Fast track an `outside` point. Write no point that adds a scenario, a point on
  `demo-scenarios` with no `item`.
- "Undo the screen change": a `fix` that undoes the change of the screen.
- The second option of a record of a change, with the note: a `fix`. For a change of the
  kind `already_met`, the point builds what the note says is missing from the criterion;
  for another kind, it undoes the change. After a line "Restore of <id>: <criterion>", it
  is a `criterion-change` with the `output` `acceptance-criteria` and that criterion as its
  `item`. For a record with `about.type` `demo-scenarios`, it is a `criterion-change` with
  the `output` `demo-scenarios`, that scenario as its `item`, and the `change` "Write the
  scenario again from its criteria as they are.", but on the Fast track the `fix`. The
  first option gets no point.

## A question not pushed

For a line "Not asked: <point>, <question>", change nothing in the file: add the item of
that point to your list "What only a person can settle", with that question's id, from the
point's `quote`, `change` and `item`. With no source line, write no `feedback.json`.

## The words

The words of a point are the first sentence of its `quote`, in double quotes, with no end
mark or Markdown, a single quote for each double quote, `…` for each item id, such as
`AC-2`, and only the first 20 words and `…` when it has more.

For the quote "Raise the row limit of AC-2 from 50 to 100.", the words are "Raise the row
limit of … from 50 to 100". In the forms below, `<words>` is the words.

## The question of a point

Each `question` point gets one item in your list "What only a person can settle": the id,
the question, the `about`
(`{"type": "acceptance-criteria", "name": "main", "item": "ac-2"}`, or `"type": "feedback"`
with the point id), the context and 2 to 4 options, your pick first. Quote a criterion by
its first sentence in double quotes, with no id. Use these forms:

**Readings.**

- Question: Which reading of "<words>" do you mean?
- Context: "<words>" can mean <reading 1 in one clause> or <reading 2 in one clause>. The run
  builds only the reading that you pick. Nothing more is built until you pick.
- Options: each reading, as what a user sees. The explanation is what the reading changes in
  the criteria.

**A point that cannot be built.**

- Question: What do you want built in place of "<words>"?
- Context: "<words>" cannot be built as written: <the cause, with its numbers>. The feedback
  changes the criterion "<criterion text>". Nothing more is built until you pick. Leave out
  the second sentence when the point changes no criterion.
- Options: 1 or 2 ways to build it, each as what a user sees, then "Keep the approved
  criterion as it is." with the explanation "The feedback is not built, and "<criterion
  text>" stays as approved." When the point changes no criterion, the last option is "Build
  nothing for this point." with the explanation "The product stays as it is."

**A criterion change in a comment or a reply.**

- Question: Do you want to change the approved criteria for "<words>"?
- Context: "<words>" changes the criterion "<criterion text>". The comment has no id that a
  new version can link to, so your answer approves the change. Nothing more is
  built until you pick. For a new criterion, the first sentence is: "<words>" adds the
  criterion "<criterion text>".
- Options: "<What changes>.", such as "Raise the row limit to 100.", with the explanation
  "The criterion then reads "<new criterion text>"." Then "Keep the approved criteria as they
  are." with the explanation "The feedback is not built."

**A removed criterion whose built part the note does not mention.**

- Question: Do you want to keep the part of the change built for "<criterion text>"?
- Context: "<words>" removes the criterion "<criterion text>", and the change has <the built
  part, in one clause>. The feedback does not mention the built part. Nothing more is built
  until you pick.
- Options: "Remove the built part from the change." with the explanation "The change then
  contains only parts that a criterion covers." Then "Keep the built part, with no
  criterion and no test." with the explanation "Users get <the built part>, and no criterion
  or test covers it."


Give no option a title that "A pick on a question of Build" lists.

## The fast track

The work item is on the fast track when `track` of the input file is `fast-track`. Read the
first line of `## Track` of the approved proposal, "Fast track: <kind>. <exact change>",
and the code that the feedback is about. The approved proposal is
`<start>/proposal/main/v<N>/proposal.md`: `<start>` is `qory.start_artifacts` of the input
file, and `<N>` the `number` of the version `approved_version` of the `proposal` entry in
`<start>/index.json`. Pick the first sort that fits:

1. `question`, for a point that is one in "The sort".
2. `fix` or `criterion-change`, for a point that changes or removes a criterion and keeps to
   a change of that kind, as 2 and 3 of "The sort" list. One that adds a criterion, or
   changes a demo scenario, is `outside`.
3. `fix`, for a point that is a change of that kind and keeps what the product does, but for
   what `## Track` states. In a version update, a bug fix, an undo and a removal, a point that
   needs a file that `## Track` does not list is `outside`, except a document, in a bug fix a
   test, and in a version update a test, code or a setting that the new versions need changed.
   In a tests-only change, a point that needs a file that is no test and no document is
   `outside`.
4. `outside`, for any other point: a change of another kind, or a change of what the
   product does that `## Track` does not state. Draft the file with every source and point,
   and report the line "Blocked: outside the fast track:" as the agent's "Expected output"
   lists.

## The start of the work

With "Pick the start:", read the newest `change-description`, the diff on "Diff:" and the
files it changes. Pick the first "Stage:" line that fits:

1. Nothing says what the change must do: the stage that settles it.
2. A note or a `fix` that the change lacks asks for more, or the change misses its
   description: the stage that makes it.
3. Else: the stage that checks it.

List under "Start:" the id and one short reason on what the change has or lacks, naming no
stage. Only at the stage that makes it is each change that a note asks for a `fix`;
elsewhere no note has a point. Write no `question`. List each other new source under "Left
out:" with "read to pick the start".
