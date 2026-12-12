---
name: workflow-draw-mockups
description: "Orchestrate the clickable mockup of one ticket: start the agents, decide on each finding, and push the result. Use in a headless run of the workflow draw-mockups, or when a higher workflow's skill lists this one."
---

# Draw mockups

This workflow requires subagents.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<output>` is
  `mockup`, `<workflow>` is `draw-mockups`, and what changed is the screen ids that changed.
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`.

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the three cannot be loaded, push nothing and end with "The run could
not load the rules it needs, so it pushed no mockup."

Give the line "Working folder: read" at each start of the code explorer, the designer, the
questions writer, the questions reviewer and the reply writer, whatever its reason: the
checkout is the target also of a run whose input file has no `target`.

## The order of the run

1. Pull, then run `<qory> work-item show`.
2. Start ${qory:agents/explorer} with the input file's path, the artifact folder, the line
   "Working folder: read", and what to settle: where the target's styles are, and the
   existing screen nearest to each screen of the newest spec.
3. Copy nothing. Start ${qory:agents/designer} with those paths, the line "Working folder:
   read", the run's number, the notes, any fact or finding that a higher workflow gives and
   that report. With `- none` under "Files:", skip steps 5 and 6. In steps 4 and 7, the time
   is the largest `at` in `index.json`. A failed push of questions or replies, or no `at`,
   ends the run as "Points" lists, with "The run stopped before it pushed its questions or
   replies, and the spec states no screen change, so it pushed no mockup." In "The end", the
   last line is "The spec states no screen change, so the run pushed no mockup."
4. Do the first item of "Questions and replies", with the line "Working folder: read" at
   each start. When a higher workflow gives the points of a stop, quote them to the
   questions writer and the questions reviewer at each start in this step. If
   `questions.json` is at the top of the artifact folder, start the two also when the lists
   did not change, the writer first. Any other fact or finding keeps the rule of that item.
5. Start ${qory:agents/mockup-reviewer} with those paths, the run's number, the notes, any
   such fact or finding, the designer's lists "What only a person can settle",
   "Style sources" and "Review comments" and, when listed, the path of `declines.md`. Decide
   as "Findings" lists.
6. Push the files under "Files:" of the designer's newest report, in one command, only when
   the mockup changed, as "Push only what changed" lists. Run `compare` with the same
   files. Push no picture of `mockup-render/`:

   ```
   <qory> artifact push mockup <folder>/mockup-draft/screens.json <page>...
   ```

   Each `<page>` is `<folder>/mockup-draft/<screen id>.html`, for a page under "Files:".

   With any other path, or with no `screens.json`, push nothing, and end the run as "Points"
   lists, with "The design step listed files that the run cannot push, so it pushed no
   mockup."

7. Do the other items of "Questions and replies", with the line "Working folder:
   read" at each start, then "The end".

## Lines that end the run

A "Blocked:" line that starts with one of these words ends the run, as "Points" lists:

- `no browser`: "The image of this run has no browser to render the pages for the review,
  so the run pushed no mockup."
- `render`: "The pages failed their checks or their render, so the run pushed no mockup."
- `pictures`: "The review could not see the pictures, so the run pushed no mockup."
