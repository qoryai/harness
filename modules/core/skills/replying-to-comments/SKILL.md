---
name: replying-to-comments
description: Load before you decide on or reply to review comments.
---

# Replying to comments

## Which comments you decide

Decide each open review comment whose text concerns an output of your workflow, whatever its
`on`, and leave the others open. A workflow for one artifact type decides as that type's
skill lists.

A round comment, with `on` set to `{"run": N}`, is an instruction for every output of run N:
read it first, and apply it to the output it names, else wherever it fits. When it conflicts
with an output comment, follow the later `at`; when you cannot tell, add one question, and
give both an `asked` reply.

## The four outcomes

- `changed`: you change the draft; the reply says in one sentence what changed.
- `answered`: the reply answers a question.
- `asked`: a question is added; the reply says what it asks, and `question` is the id of the
  question that was added.
- `declined`: the reply states the fact, with its source, that rules the change out.

## Write the replies

Write from the final state of the drafts and the questions.

Write the whole document in `review-comments.json` at the top of the artifact folder, from
the newest review comments. For each open review comment with a decision, add one reply at
the end of its `replies`, and set its `state` to `closed`. Each reply has `outcome`; `text`,
Markdown of 1 to 2000 characters; `by`, `{"run": <run number>}`; and `at`, the time you get.
Only an `asked` reply has `question`.

Keep all else as it is: never change a member's text, never change or remove a reply, never
remove a review comment or change its `id`, and never add one. With no decision, write
nothing.

## Reply to sorted comments

Given lines `Reply to <comment id>: <outcome>; <entry ids>` and a file of entries, reply to
the comments on these lines alone, each with the outcome on its line, and leave the others
open. One reply covers every entry on the line. With `no point`, write it from the comment
and the reasons that you got.

- In place of `changed`, reply `answered` when nothing had to change, and say where it is.
- For `answered or declined`, pick the one that fits.

## Reply to an entry of a file

Given a file of entries, add the member `reply` to each
entry whose id you got: what the run does with it, as plain text on one line of at most 3
sentences, with no id of an item. For an entry with a question, write what a member decides
in it. Change nothing else, and write the whole file.
