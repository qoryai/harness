---
name: checking-walkthroughs
description: Load before you write a walkthrough, and before you review one.
---

# Checking walkthroughs

A writer works through the check list before it reports. A reviewer does the section "Review
of a walkthrough", then the check list. The layout is in
${qory:skills/writing-walkthroughs}.

## What the script enforces

`checks.cjs check walkthrough` and the push check enforce the layout, so a break of it is no
finding of a review, as `reviewing-drafts` lists. They also check:

- `## Changes` has at most 7 numbered groups, then `### Other changes`.
- Each changed file of `.reports/changed-files.json` is in exactly one group, each moved or
  generated file is under `### Other changes`, and the word in parentheses fits the file's
  status.
- The list is of the verified commit.
- A file of a folder of `folders` other than the working folder is `<name>: <path>`, in the
  list and in its file line. A source `` `<name>: <path>:<line>` `` at the end of a file
  line has the form of a `path:line`.

## Review of a walkthrough

Check the facts:

1. Each file line against the diff of its folder: what the line says changed is in that
   diff, and its `path:line` shows it at the verified commit, or at the `head` of its folder
   in `folders`.
2. Each claim of `## What and why` against the diff and the files, and that no significant
   change of the diff is left out of the groups' lines.
3. Each group: its files serve one purpose, and the order rule holds for the numbers.
4. Each row of the table: the `Changes` cell names the groups that serve the criterion.
5. `## Risk on merge`: the undo is possible as it says, and `Affects` names what the diff
   changes for members.
6. `## Not checked`: it lists each fact that the walkthrough states without a check.

Mark each finding `writer`, as `reviewing-drafts` lists; none is `blocking`. Report a claim
that you disproved with the fact that disproves it, as a `path:line`.

## After the findings of round 2

The writer fixes the findings of round 1 in round 2. For a finding of round 2 that is still
open, the removal is the last write:

- A claim that the reviewer disproved: the writer removes the false words, and keeps no false
  claim with a note.
- A claim that cannot be checked: the writer lists it under `## Not checked`.
- If the check script is still red, the session pushes no walkthrough: the run ends as it
  would have ended without the walkthrough.

## Check list

- A diagram stands only in a group whose call flow or state changes, shows that change and
  nothing else, and follows ${qory:skills/visuals}.
- No criterion state is written, no text claims a result that no record shows, and no secret
  is in the walkthrough.
- Each sentence follows ${qory:skills/simple-communication}.
