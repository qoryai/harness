---
name: writing-walkthroughs
description: Load before you write the walkthrough of a verified change.
---

# Writing walkthroughs

Load ${qory:skills/artifact-text} before you write.

## The file

Write `walkthrough.md` at the top of the artifact folder, once per round. Run no command:
the session runs the check.

The first line is `# Walkthrough: <title>`. The second line is
`Commit <short commit> · <n> files · <n> lines`: the first 7 or more hexadecimal digits of
`target_version` of the draft `verification.json`, then `files.length` and `changed_lines`
of `.reports/changed-files.json`. Nothing else comes before the first `##` heading.

## The sections

Write these `##` sections, in this order, and no other:

1. `## What and why`: exactly 4 bullets, each on one line: `- Problem:`, `- Approach:`,
   `- Not chosen:` (or `none.`) and `- Shortcoming:`. All but `Not chosen` end with a
   `path:line` or `matrix row AC-1`.
2. `## Changes, in <order rule>`, such as `## Changes, in call order`: at most 7 groups,
   each `### <N>. <name>`, with a purpose of at most 2 sentences, or none, and one line per
   file:
   `` - `path` (new, changed, deleted or moved): what changed in it. `path:line` ``. Put each
   moved or generated file under `### Other changes`, the last heading. List each changed
   file in exactly one group.
3. `## Criteria`: one table with the columns `Criterion`, `Changes` and `Evidence`, one row
   per live criterion: `AC-1, "<first sentence>"`, the group numbers, and
   `matrix row AC-1`. No state and no other text.
4. `## Risk on merge`: the two bullets `- Undo:` and `- Affects:`.
5. `## Not checked`: `Nothing.`, or one bullet with its reason per fact you did not check.

When the run changed other folders, `.reports/changed-files.json` has `folders`, and lists
each file of such a folder as `<name>: <path>`. Write each source in that folder as
`` `<name>: <path>:<line>` ``. The same path in two folders is two files.

At most 2 Mermaid diagrams, each in a numbered group whose call flow or state changes, as
${qory:skills/visuals} lists. No other code block, and no other table.

Under 30 changed lines, write exactly one numbered group besides `### Other changes`.

## The steps

1. Read `.reports/changed-files.json`, the diff of each folder and the criteria.
2. Form the groups of files that serve one purpose, in the order rule.
3. Check every `path:line` against the file at the commit of its folder, and every row
   against the criteria. Move a claim that you cannot check to `## Not checked`.
4. Run through the check list of ${qory:skills/checking-walkthroughs}.

## When the check or the reviewer finds something

Round 1 is your first write of the file, round 2 is the write after the findings of round 1,
and the removal is the write after the findings of round 2.

- Fix each finding of the check script.
- A claim that the reviewer disproved, and that is still open at the removal: remove the
  false words from the claim. A changed file keeps its line and its group. Write no note
  under a false claim, and keep no false claim with a note.
- Move a claim that cannot be checked to `## Not checked`.
- If the check script is still red after the removal, the session pushes no walkthrough, and
  the run ends as it would have ended without the walkthrough.

## Limits of this version

- shortcut: after more than one Build run, the list covers the last run only; replace it
  when the ledger base reaches Verify.
- shortcut: the push check reads a list that the session wrote; replace it when qory mounts
  a record that no session writes.
