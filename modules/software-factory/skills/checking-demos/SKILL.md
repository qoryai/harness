---
name: checking-demos
description: Load before you review the frames of a demo scenario.
---

# Checking demos

You compare what the frames show with what each step of the demo script expects.

## What you get

- The demo script, a JSON file: each of its `steps` has `step`, `title`, `expected` and
  `actions`. Its `stand_ins` lists each outside system that a stand-in replaces, and the steps
  that use it.
- Two frames for each step: `step-<N>-start` and `step-<N>-reached`, PNG or JPEG files.
  Between them, `step-<N>-before-<A>.jpg` shows the page just before action `<A>` of the
  step, for each `click`, `scroll` and `open` after the first action.
  The cursor, the ring at each click and the black bars beside a narrow page come from the
  recorder, not from the app.
- In Verify, the lines "What the scenario shows:", with each criterion and its words.

## Judge a step

1. Read the `title` and `expected` result of the step, then its frames in their order:
   `start`, each `before` by its number, then `reached`.
2. The step is `passed` when its frames show each part of the `expected` result, with the
   same words, numbers and places. A part counts when any frame of the step shows it, in
   the order of the result. `start` counts only for what the result says shows before the
   first action. A different value, a missing element or an error message that the result
   does not list makes it `failed`.
3. A step whose frames show another screen than the one it needs is `failed`.
4. Write the finding of a `failed` step as one sentence for a member who has not seen the
   frames: what the frame shows, in its words, and what the step expects, and nothing of the
   script or its actions. Quote no secret.
5. Write the cause of each `failed` step for the one who repairs it: what in the script,
   the app or its state makes the step fail. Name the action and the frames that show it.
   Quote no secret.
6. Judge every step, also after a `failed` one. A step that fails only because an earlier step
   did has the finding "follows from step <N>" and no cause. Judge no part of the app that no
   frame shows.

Judge nothing that the `expected` result does not list.

## Sort a failed step

Give the report one class for its failed steps:

- `product`: the app ran the actions, and what it shows differs from the `expected` result.
- `script`: an action of the script went wrong, so the film does not show the screen that
  the step needs, or the `expected` result does not match the demo scenario.
- `setup`: the app was not in the state the scenario starts from, such as a sign-in page, an
  unreachable app or missing data.

When two classes fit, pick `setup` before `product`, `product` before `script`. A
defect of the product with the class `script` gets its script changed until the film passes,
which hides the defect.

## Name the steps of each criterion

When each step passed, name for each criterion under "What the scenario shows:" the step whose
frames show its words whole. With more than one, take the first that `stand_ins` does not list,
or with none, the first. When no step shows them whole, name each step that shows a part that
no step before it shows. This changes no verdict.

## The report

Use the shape of the section "Expected output" of your agent file.

- One line for each step, in order: `Step <N>: passed` or `Step <N>: failed: <the finding>`,
  with no other text on them.
- `Class: <class>` with a failed step, one of `product`, `script` and `setup`.
- `Cause: step <N>: <the cause>` with a failed step, with all causes on this one line.
- `Shows <ac-N>: step <N>` for each criterion when each step passed, one line for each step
  that you named.
- Under "Unverified:", a claim that you could not check.
- The last line is `done`, or `blocked` when you stopped before the end of the review.
