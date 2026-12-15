---
name: sorting-feedback
description: Load before you sort a person's feedback on a change into points. Contains the file feedback.json, the sorts, the words of a person, the question of a point and the fast track.
---

# Sorting feedback

Load ${qory:skills/artifact-text} before you write.

Sort each note of a person into points, one per thing that the person asks for. Never decide
against a note.

## The file

Write `feedback.json` at the top of the artifact folder, with two lists:

- `sources`: each JSON line you got, as it is, in order. Never write a source yourself.
- `points`: the points, with the ids `p1`, `p2` and so on.

The text of an answer is the title of the picked option, else the member's note. Keep the
sources and points of the newest `feedback`, and add the new ones after them, from the ids on
the line "The next ids are".

A point has only these members: `id`; `source`, the `id` of its source; `quote`, the words of
the source's `text` or the answer's note that the point is about; `sort`, `fix`,
`criterion-change` or `question`, or on the fast track `fix`, `question` or `outside`;
`output` and `item`, only as "The sort" lists; `change`, one sentence with what changes and
no item id: for a `question` the readings or the cause, for `outside` the request in the
person's words, for a criterion change that criterion by its words; `question`, only for a
`question`, the next question id. Write no `reply`.

## The sort

On the fast track, sort as "The fast track" lists. Otherwise, read the newest approved
`acceptance-criteria`, the `spec` and the `demo-scenarios`, and the code that the feedback is
about. Then pick the first sort that fits:

1. `question`, for a point of one of these kinds:
   - It can be read in two or more ways, and a user sees a different result for each.
   - It cannot be built as written, and you can state the cause.
   - It removes a criterion that has a built part the note does not mention. Write two
     points: a `criterion-change` that removes the criterion, and this `question`.
   - It changes or removes a criterion whose `check` starts with `Demo: `,
     changes a criterion whose change by a run a member undid with "Undo this change", or
     is a request for other evidence, and the `id` of its source starts with `cm_`.
   - It changes or removes a criterion, its source is an answer, and the question on the
     line "Question of <id>: <question>" is not about that criterion. Give it the `output`
     and `item` of that criterion.
2. `fix`, for a point that only changes the words of a criterion whose `check` is `Tests`,
   when the `id` of its source starts with `cm_`. `output` is `acceptance-criteria`, and
   `item` is the id of that criterion, such as `ac-2`. Ask no question for it. A point of
   such a source that adds a criterion, or removes one whose `check` is `Tests`, is a `fix`
   too, with `"criterion": "add"` and the next free id as `item`, or `"criterion": "remove"`
   and that criterion as `item`.
3. `criterion-change`, for a point that adds, changes or removes a criterion, or is a request
   for other evidence. `output` is `acceptance-criteria` or `demo-scenarios`, and `item` the
   id of the criterion or the scenario, with none for a new one.
4. `fix`, for a point that changes the product inside the approved criteria, with no
   `output` and no `item`.

A `question` about one criterion has its `output` and `item`; any other has neither. In each
"A pick" section below, sort any other request in the note as "The sort" lists.

## A pick on a criterion that Build cannot meet

An answer whose text is "Change AC-N", "Make it met another way" or "Withdraw AC-N" gets one
point, on the criterion that the question is about:

- "Change AC-N": a `criterion-change` with the `output` `acceptance-criteria` and the `item`
  of that criterion. Its `quote` is the title.
- "Make it met another way": a `fix`. Its `quote` is the way from the note on the line "Note
  of <id>:", else the title. Ask no question for it.
- "Withdraw AC-N": a `criterion-change` that removes the criterion, with the `output`
  `acceptance-criteria` and the `item` of that criterion, and the `question` of a removed
  criterion as "The sort" lists.

## A pick on a screen change

An answer whose text is "Add AC-N" or "Undo the screen change" gets one point:

- "Add AC-N": a `criterion-change` with the `output` `acceptance-criteria` and no `item`,
  which adds the criterion. Its `quote` is the title.
  Write no point that adds a scenario, a point on `demo-scenarios` with no `item`.
- "Undo the screen change": a `fix` that undoes the change of the screen. Its `quote` is
  the title. Ask no question for it.

## A pick on a record of a change

- The second option gets one `fix` point, with the title as its `quote`, or the note on the
  line "Note of <id>:" when it has one. For a change of the kind `already_met`, the point
  builds what the note says is missing from the criterion; for any other kind, it undoes the
  change that the first option states.
- When a line "Restore of <id>: <criterion>" follows the source, the run changed the words
  of that criterion, and the second option gets one `criterion-change` in place of the
  `fix`, with the `output` `acceptance-criteria` and that criterion as its `item`. Its
  `quote` is the title. Ask no question for it. On the Fast
  track no such line comes, and the second option gets the `fix`: it is never `outside`.
- When the record is about a demo scenario (`about.type` is `demo-scenarios`), the second
  option gets one `criterion-change` in place of the `fix`, with the `output`
  `demo-scenarios` and that scenario as its `item`. Its `change` is "Write the scenario
  again from its criteria as they are.". On the Fast track it gets the `fix`.
- The first option keeps the change and gets no point.

## A question that an earlier run did not push

For a line "Not asked: <point>, <question>", change nothing in the file: add the item of that
point to your list "What only a person can settle", with that question's id, from the point's
`quote`, `change` and `item`. With no source line, write no file.

## The words

The words of a point are the first sentence of the `quote`, in double quotes, with:

- no mark at the end, and no Markdown;
- a single quote in place of each double quote;
- `…` in place of each id of an item, such as `AC-2`;
- the first 20 words and `…` when the sentence has more than 20 words.

For the quote "Raise the row limit of AC-2 from 50 to 100.", the words are "Raise the row
limit of … from 50 to 100". In the forms below, `<words>` is the words.

## The question of a point

Each `question` point gets one item in your list "What only a person can settle": the id, the
question, the `about` (`{"type": "acceptance-criteria", "name": "main", "item": "ac-2"}`, or
`"type": "feedback"` with the point id), the context and 2 to 4 options, your pick first.
Quote a criterion by its first sentence in double quotes, with no id. Use these forms:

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
criterion that a demo checks, or asks for other evidence.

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
are the options of the question of Build about a criterion that it cannot meet. Nor "Add
AC-N" or "Undo the screen change": those are the options of the question of Build about a
screen change. Nor the title of the second option of a record of a change.

## The fast track

The work item is on the fast track when `track` of the input file is `fast-track`. No point
is a `criterion-change`, and no question is about a criterion. In place of "The sort", read
the first line of `## Track` of the approved proposal, "Fast track: <kind>. <exact change>",
and the code that the feedback is about. The approved proposal is the version that a member
approved, not a newer one: in `<start>/index.json`, where `<start>` is
`qory.start_artifacts` of the input file, the entry of `artifacts` whose `type` is
`proposal` has `approved_version`, the id of one of its `versions`. Read
`<start>/proposal/main/v<N>/proposal.md`, where `<N>` is the `number` of that version. Then
pick the first sort that fits each point:

1. `question`, for a point that can be read in two or more ways, where a user sees a
   different result for each, or that cannot be built as written. Ask it with the form
   "Readings" or "A point that cannot be built", with no sentence about a criterion, and an
   explanation of what the reading changes in the product.
2. `fix`, for a point that is a change of that kind and keeps what the product does, such
   as another wording of a text of the change.
3. `outside`, for any other point: a change of another kind, or a change of what the
   product does. A request that adds, changes or removes a
   criterion or a demo scenario is `outside` too. No step builds it, and the build report
   of the fast track lists its `change` as not built. Draft the file with every source and
   point, and report the line "Blocked: outside the fast track:" as the agent's "Expected
   output" lists.

An answer that picks "Change AC-N", "Withdraw AC-N" or "Add AC-N" gets one `outside` point in
place of its pick point. Its `quote` is the title. Its `change` is the request in plain words.
