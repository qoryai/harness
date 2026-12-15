---
name: workflow-draw-mockups
description: "Orchestrate the mockups of one ticket's screens."
---

# Draw mockups

This workflow requires subagents. First load ${qory:skills/run-artifacts},
${qory:skills/running-a-workflow}, then ${qory:skills/running-a-software-workflow}. There,
`<output>` is `mockup`, `<workflow>` is `draw-mockups`, and what changed is screen ids.
Without one, end with "The run could not load the rules it needs, so it pushed no mockup."

Give the line "Working folder: read" at each start of the code explorer, the designer, the
questions writer, the questions reviewer and the reply writer.

## The order of the run

1. Pull, then run `<qory> work-item show`.
2. Start ${qory:agents/explorer} with the input file's path and the artifact folder, to
   find the target's styles and the screen nearest to each screen of the newest spec.
3. Start ${qory:agents/designer} with those paths, the run's number, the notes, any higher
   workflow's fact or finding, and that report. With `- none` under "Files:", skip steps
   5 and 6, and end "The end" with "The spec states no screen change, so the run pushed no
   mockup."
4. Do the first item of "Questions and replies".
5. Start ${qory:agents/mockup-reviewer} with the designer's inputs, its lists "What only a
   person can settle", "Style sources" and "Review comments", and `declines.md`.
6. Push the pages under "Files:" of the designer's newest report, each
   `<folder>/mockup-draft/<screen id>.html`:

   ```
   <qory> artifact push mockup <folder>/mockup-draft/screens.json <page>...
   ```

7. Do the other items of "Questions and replies", then "The end".

## Lines that end the run

A "Blocked:" line starting with one of these ends the run:

- `no browser`: "The image of this run has no browser to render the pages for the review,
  so the run pushed no mockup."
- `render`: "The pages failed their checks or their render, so the run pushed no mockup."
- `pictures`: "The review could not see the pictures, so the run pushed no mockup."
