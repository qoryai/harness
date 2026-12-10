---
name: sorting-feedback
description: Load before you sort a person's feedback on a change into points. Contains the file feedback.json, what a source and a point are, the sorts, the words of a person, the question of a point, the fast track, and the check list.
---

# Sorting feedback

Load ${qory:skills/artifact-text} before you write.

Feedback is what a person asked for after they saw a change: the note of a request for
changes, of a move back or of an escalation, a review comment, a reply, or an answer to a
question. You sort each note into points. A point is one thing that the person asks for. The
note is the person's word: a point is never a disagreement, and you never decide against it.

## The file

Write `feedback.json` at the top of the artifact folder. It has two lists:

- `sources`: each note, in the order of the lines you got. Copy each JSON line as it is,
  with all its members. Never write a source yourself.
- `points`: the points, with the ids `p1`, `p2` and so on.

The text of an answer is the title of the option that the member picked, else the member's
note. A line "Question of <id>: <question>" follows the source line of an answer: read that
question in the newest `questions` for what the member answered. When the member also wrote a
note beside the option, a line "Note of <id>: <note>" follows, with the note as a JSON string.
The note is part of the answer: a point may quote it.

Start from the newest `feedback`, when the work item has one. Keep each source and each
point of it as it is, in its place. Add the new ones after them. The line "The next ids are"
contains the id of the first new point and of the first new question.

A point has these members, and no other:

- `id`: `p` and the next number.
- `source`: the `id` of its source.
- `quote`: the part of the source's `text` that the point is about, word for word, or, for an
  answer, the part of the note on its line "Note of <id>:".
- `sort`: `fix`, `criterion-change` or `question`; on the fast track `fix`, `question` or
  `outside`, as "The fast track" lists.
- `output` and `item`: only as "The sort" lists.
- `change`: one sentence on one line with what changes, without an id of an item. For a
  `question`, it is the readings or the cause. For an `outside` point, it is the request in
  the person's words, and for a change of a criterion it names that criterion by its words.
- `question`: only for a `question`, the id of its question: the next question id, and one
  more for each later point.

Write no `reply`: another agent adds it, and a `reply` that a point already has stays. Write
no other member, such as a state: the end of a point is read from the other outputs.

Together, the points of a note cover each thing that the person asks for in it. A note in
which the person asks for nothing, such as "Thank you.", gets no point: list it under "Left
out:". The check of your report compares that list with the new sources that no point cites.

## The sort

On the fast track, sort as "The fast track" lists. Otherwise, read the newest approved
`acceptance-criteria`, the `spec` and the `demo-scenarios`, and the code that the feedback is
about. Then pick the first sort that fits:

1. `question`, for a point of one of these kinds:
   - It can be read in two or more ways, and a user sees a different result for each.
   - It cannot be built as written, and you can state the cause.
   - It removes a criterion, the change already has a part built for that criterion, and the
     note does not mention that part. Write two points: a `criterion-change` that removes the
     criterion, and this `question`.
   - It changes or removes a criterion whose `check` starts with `Demo: `,
     changes a criterion whose change by a run a member undid with "Undo this change", or
     is a request for other evidence, and the `id` of its source starts with `cm_`. No
     version can link to such a source, so a member's answer is the link.
   - It changes or removes a criterion, its source is an answer, and the question on the
     line "Question of <id>: <question>" is not about that criterion. An answer approves a
     change of the criterion that its question is about, and of no other. Give the point
     the `output` and `item` of the criterion that it changes: the answer to its question is
     the link, not the earlier answer. A point of an answer that adds a criterion is a
     `criterion-change`.
2. `fix`, for a point that only changes the words of a criterion whose `check` is `Tests`,
   when the `id` of its source starts with `cm_`. `output` is `acceptance-criteria`, and
   `item` is the id of that criterion, such as `ac-2`. Ask no question for it: the build
   planner changes the words as the person asks, and the run records the change, which a
   member sees where they approve the stage. A point of such a source that adds a criterion,
   or removes one whose `check` is `Tests`, is a `fix` too, with one more member:
   `"criterion": "add"` or `"criterion": "remove"`. For `add`, `item` is the id of the new
   criterion: the next number above the highest id of the criteria, one new criterion for
   each point. For `remove`, `item` is the criterion to remove.
3. `criterion-change`, for a point that adds, changes or removes a criterion, or is a request
   for other evidence. `output` is `acceptance-criteria` or `demo-scenarios`. `item` is the id of
   the criterion or the scenario, such as `ac-2`. Leave out `item` for a new one.
4. `fix`, for a point that changes the product inside the approved criteria. It has no
   `output` and no `item`.

A `question` that is about exactly one criterion that exists has `output`
`acceptance-criteria` and the `item` of that criterion. Any other `question` has neither.

## A pick on a criterion that Build cannot meet

Build asks a question about a criterion that it cannot meet as approved, with the options
"Change AC-N", "Make it met another way" and "Withdraw AC-N". An answer whose text is the
title of one of them gets one point of the sort of that option, on the criterion that the
question is about:

- "Change AC-N": a `criterion-change` with the `output` `acceptance-criteria` and the `item`
  of that criterion. Its `quote` is the title. The run reads the wording that the member
  approved from the question.
- "Make it met another way": a `fix`. Its `quote` is the way from the note on the line "Note
  of <id>:", else the title. Ask no question for it.
- "Withdraw AC-N": a `criterion-change` that removes the criterion, with the `output`
  `acceptance-criteria` and the `item` of that criterion. When the change already has a part
  built for it and the note does not mention that part, also write the `question` of a
  removed criterion, as "The sort" lists.

Sort any other thing that the member asks for in the note beside the option as "The sort"
lists.

## A pick on a screen change

Build asks a question about a screen change that the acceptance criteria plan no demo for,
with the options "Add AC-N" and "Undo the screen change". Its `about` has no `item`. An
answer whose text is the title of one of them gets one point of the sort of that option:

- "Add AC-N": a `criterion-change` with the `output` `acceptance-criteria` and no `item`,
  which adds the criterion. Its `quote` is the title. The run reads the wording that the
  member approved from the question: the part of the proposal before its first blank line.
  Write no point that adds a scenario, a point on `demo-scenarios` with no `item`: the run
  adds the scenario of the new `Demo:` criterion after the version of the criteria.
- "Undo the screen change": a `fix` that undoes the change of the screen. Its `quote` is
  the title. Ask no question for it.

Sort any other thing that the member asks for in the note beside the option as "The sort"
lists.

## A pick on a record of a change

A run records a change that it made to what a member approved or answered as a decided
question with two options: the change, which the run chose, and a second option, which the
run's data gives for the kind of the change in `decision.changed`. A member can pick either
one at a gate:

- The second option gets one `fix` point, with the title as its `quote`, or the note on the
  line "Note of <id>:" when it has one. For a change of the kind `already_met`, the point
  builds what the note says is missing from the criterion; for any other kind, it undoes the
  change that the first option states.
- When a line "Restore of <id>: <criterion>" follows the source, the run changed the words
  of that criterion, and the second option gets one `criterion-change` in place of the
  `fix`, with the `output` `acceptance-criteria` and that criterion as its `item`. Its
  `quote` is the title. The run puts back the words that a member approved, which it reads
  from the version before the change. The line also follows the undo of a criterion that a
  run added or removed for a person's comment: the point is the same, and the run removes
  the added criterion, or brings the removed one back. Ask no question for it. On the Fast
  track no such line comes, and the second option gets the `fix`: it is never `outside`.
- When the record is about a demo scenario (`about.type` is `demo-scenarios`), the second
  option gets one `criterion-change` in place of the `fix`, with the `output`
  `demo-scenarios` and that scenario as its `item`. Its `change` is "Write the scenario
  again from its criteria as they are.": the criterion keeps its words. On the Fast track
  it gets the `fix`.
- The first option keeps the change and gets no point: list it under "Left out:" with "the
  member kept the change".

Sort any other thing that the member asks for in the note beside the option as "The sort"
lists.

## A pick on newer criteria

Build asks a question about acceptance criteria newer than the approved ones, with the options
"Use the newer criteria" and "Keep the approved criteria". Its `about` has no `item`. An answer
whose text is the title of one of them gets no point: the run pushes the criteria version that
the member picked. List it under "Left out:" with "the run pushes the criteria that the member
picked". Sort any other thing that the member asks for in the note beside the option as "The
sort" lists.

## A question that an earlier run did not push

A line "Not asked: <point>, <question>" is a point of the newest `feedback` whose question is
missing. Change nothing for it in the file. Add its item to your list "What only a person can
settle", with that question's id, from the point's `quote`, `change` and `item`. With no
source line, write no file.

## The words

Every text that quotes the person has the words of the point, in double quotes. The words
are the first sentence of the `quote`, with these changes:

- no mark at the end, and no Markdown;
- a single quote in place of each double quote;
- `…` in place of each id of an item, such as `AC-2`;
- the first 20 words and `…` when the sentence has more than 20 words.

For the quote "Raise the row limit of AC-2 from 50 to 100.", the words are "Raise the row
limit of … from 50 to 100". In the forms of the next section, `<words>` is the words.

## The question of a point

Each `question` point gets one question, in one item of your list "What only a person can
settle". Write in the item the id, the question, the `about`, the context and 2 to 4
options, the one you recommend first. The `about` is
`{"type": "acceptance-criteria", "name": "main", "item": "ac-2"}` for a point with an
`item`, else `{"type": "feedback", "name": "main", "item": "p3"}` with the id of the point.
Quote a criterion by its first sentence in double quotes, with no id.

**Readings.**

- Question: Which reading of "<words>" do you mean?
- Context: "<words>" can mean <reading 1 in one clause> or <reading 2 in one clause>. The run
  builds only the reading that you pick. Nothing more is built until you pick.
- Options: each reading, as what a user sees. The explanation is what the reading changes in
  the criteria, in one sentence.

**A point that cannot be built.**

- Question: What do you want built in place of "<words>"?
- Context: "<words>" cannot be built as written: <the cause, with its numbers>. The feedback
  changes the criterion "<criterion text>". Nothing more is built until you pick. Leave out
  the second sentence when the point changes no criterion.
- Options: 1 or 2 ways to build it, each as what a user sees, then "Keep the approved
  criterion as it is." with the explanation "The feedback is not built, and "<criterion
  text>" stays as approved." When the point changes no criterion, the last option is "Build
  nothing for this point." with the explanation "The product stays as it is."

**A criterion change in a comment or a reply.** Only for a point that changes or removes a
criterion that a demo checks, or asks for other evidence: a point that adds a criterion, or
changes or removes one that tests check, is a `fix`, as "The sort" lists. "Change" here is
"adds", "changes" or "removes", as the person asks in the note.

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

Give no option the title "Change AC-N", "Withdraw AC-N" or "Make it met another way": those
are the options of the question of Build about a criterion that it cannot meet. Give none
the title "Add AC-N" or "Undo the screen change" either: those are the options of the
question of Build about a screen change. Give none the title "Use the newer criteria" or
"Keep the approved criteria": those are the options of the question about newer criteria.
Give none the title of the second option of a record of a change.

## The fast track

The work item is on the fast track when `track` of the input file is `fast-track`. No point
is a `criterion-change`, and no question is about a criterion: a change of the acceptance
criteria or the demo scenarios is Shape's work on the Standard track, also when the work
item has criteria from an earlier switch to Standard. In place of "The sort", read the first
line of `## Track` of the approved proposal, "Fast track: <kind>. <exact change>", and the
code that the feedback is about. The approved proposal is the version that a member
approved, not a newer one: in `<start>/index.json`, where `<start>` is
`qory.start_artifacts` of the input file, the entry of `artifacts` whose `type` is
`proposal` has `approved_version`, the id of one of its `versions`. Read
`<start>/proposal/main/v<N>/proposal.md`, where `<N>` is the `number` of that version. The
kind is one of the kinds of the fast track that a member approved with the proposal. Then
pick the first sort that fits each point:

1. `question`, for a point that can be read in two or more ways, where a user sees a
   different result for each, or that cannot be built as written, where you can state the
   cause. Ask it with the form "Readings" or "A point that cannot be built" of "The question
   of a point", with no sentence about a criterion. The explanation of an option says what
   the reading changes in the product.
2. `fix`, for a point that is a change of that kind and keeps what the product does, such
   as another wording of a text of the change.
3. `outside`, for any other point: a change of another kind, or a change of what the
   product does, such as a label that code compares. A request that adds, changes or removes a
   criterion or a demo scenario is `outside` too. No step builds it, and the build report
   of the fast track lists its `change` as not built. Draft the file with every source and
   the points of every sort, and report the line "Blocked: outside the fast track:" as the
   agent's "Expected output" lists. In its reason, write what is not of the kind, or what
   the product would do differently.

An answer that picks "Change AC-N", "Withdraw AC-N" or "Add AC-N", of a question that the
Standard track asked, gets one `outside` point in place of the point that "A pick on a
criterion that Build cannot meet" or "A pick on a screen change" lists. Its `quote` is the
title. Its `change` is the request in plain words, such as "Remove the criterion that the
reply goes out within one day": the build report lists it to the member as not built.

## Check list

- Each source line that you got is in `sources`, as it is, after the sources of the newest
  version.
- Each thing that the person asks for in a note is in one point, or the note is under "Left
  out:".
- Each `quote` is a part of the text of its source, or of the note of its answer, word for
  word.
- Each `fix` stays inside the approved criteria, or has the `item` of the one criterion whose
  words it changes, or on the fast track, stays inside the kind of `## Track`. Each
  `criterion-change` has an `output`.
- Each `question` has an item in your list, with the words, each reading or the cause, and 2
  to 4 options.
