---
name: workflow-draw-mockups
description: "Orchestrate the mockups of one ticket's screens."
---

# Draw mockups

This workflow requires subagents. First load ${qory:skills/run-artifacts},
${qory:skills/running-a-workflow}, then ${qory:skills/running-a-software-workflow}. There,
`<output>` is `mockup`, and `<workflow>` is `draw-mockups`.
Without one, end the session with "The run could not load the rules it needs, so it pushed
no mockup.", after you write it as `{"reason": "<the line>", "module":
"<qory.workflow.module of the input file>"}` to `fault.json` in the folder `qory.outbox` of
the input file when that is an absolute path.

Review comments: read.

Give the line "Working folder: read" at each start of every agent.

## The order of the run

On a member's computer, first run `render-mockups.cjs --check`, which is beside the text of
${qory:skills/designing-mockups}. With exit status 3, tell the member "Drawing mockups needs
Chrome or Chromium. Install one, or hand the work item back to a machine.", and wait.

1. Pull, then run `<qory> work-item show`.
2. Start ${qory:agents/explorer} with the artifact folder, to find the target's styles and
   the screens nearest to those of the newest spec.
3. Start ${qory:agents/designer} with the artifact folder, the run's number, the notes, any
   higher workflow's fact or finding, that report, and what the first pattern of "Search
   index.json" of `run-artifacts` prints. With `- none` under "Files:", skip steps 5 and 6,
   and end "The end" with "The spec states no screen change, so the run pushed no mockup.",
   or, when a push of questions or replies fails, with "The run stopped before it pushed its
   questions or replies, and the spec states no screen change, so it pushed no mockup."
4. Do the first item of "Questions and replies".
5. Start ${qory:agents/mockup-reviewer} with the designer's inputs and lists, and
   `declines.md`.
6. Push the pages under "Files:", each `<folder>/mockup-draft/<screen id>.html`:

   ```
   <qory> artifact push mockup <folder>/mockup-draft/screens.json <page>...
   ```

   With any other path, or no `screens.json`, push nothing, and stop the run with "The
   design step listed files that the run cannot push, so it pushed no mockup."

7. Do the other items of "Questions and replies", then "The end".

## Lines that end the run

These "Blocked:" lines end the run:

- `no browser`: stop the run with "No browser was found to draw the mockups, so the run pushed
  no mockup."
- `render`: stop the run with "The pages failed their checks or their render, so the run
  pushed no mockup."
- `pictures`: stop the run with "The review could not see the pictures, so the run pushed no
  mockup."
- `no images`: one `run_again` point: "The review could not see the pictures, so the run
  pushed no mockup." Its `fix` is "Ask an owner or admin of your organisation to choose
  another runtime in Workspace settings > Model: this one can't read pictures."
