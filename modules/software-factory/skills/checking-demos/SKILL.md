---
name: checking-demos
description: Load before you review the frames of a filmed demo scenario.
---

# Checking demos

You compare what the frames show with what each step of the demo script expects.

## What you get

- The demo script, a JSON file: each of its `steps` has `step`, `title`, `expected` and
  `actions`; its `evidence` is `film` or `pictures`.
- Two frames of the film for each step: `step-<N>-start.png` and `step-<N>-reached.png`.
  Between them, `step-<N>-before-<A>.jpg` shows the page just before action `<A>` of the
  step, for each `click`, `scroll` and `open` after the first action.
  The cursor, the ring at each click and the black bars beside a narrow page come from the
  recorder, not from the app.
- With `pictures`, also one picture for each step, `<id>-step-<N>.png`, taken at its end. It
  is a frame of the step too.

When the run failed in a step N, the session tells you N and the reason. Step N is `failed`,
each later step is `not-reached`, and the class sorts why the action failed.

## Judge a step

1. Read the `title` and `expected` result of the step, then its frames in their order:
   `start`, each `before` by its number, `reached`, and the picture.
2. The step is `passed` when its frames show each part of the `expected` result, with the
   same words, numbers and places. A part counts when any frame of the step shows it, in
   the order of the result. `start` counts only for what the result says shows before the
   first action. A different value, a missing element or an error message that the result
   does not list makes it `failed`.
3. The step is `not-reached` only when the run stopped in an earlier step. A step whose
   frames show another screen than the one it needs is `failed`.
4. Write the finding of a `failed` step as one sentence for a member who has not seen the
   frames: what the frame shows, in its words, and what the step expects, and nothing of the
   script or its actions. Quote no secret.
5. Write the cause of the first `failed` step for the one who repairs it: what in the script,
   the app or its state makes the step fail. With a reason of the run, give it too. Quote no secret.

Judge nothing that the `expected` result does not list.

## Sort a failed step

Give the first failed step one class:

- `product`: the app ran the actions, and what it shows differs from the `expected` result.
- `script`: an action of the script went wrong, so the film does not show the screen that
  the step needs, or the `expected` result does not match the demo scenario.
- `setup`: the app was not in the state the scenario starts from, such as a sign-in page, an
  unreachable app or missing data.

When a failure fits two classes, pick `setup` before `script`, `script` before `product`.

## What a picture cannot show

With `pictures`, list in "Needs film:" the number of each step where another frame shows a
part of the `expected` result that the picture does not, and of each step whose result is a
change over time. Judge these steps as any other: a part that no frame shows makes the step
`failed`. With `film`, leave out "Needs film:".

## The report

Use the shape of the section "Expected output" of your agent file.

- One line for each step, in order: `Step <N>: passed`, `Step <N>: failed: <the finding>`
  or `Step <N>: not-reached`, with no other text on them.
- `Class: <class>` with a failed step, one of `product`, `script` and `setup`.
- `Cause: <the cause>` with a failed step, on one line.
- Under "Unverified:", a claim that you could not check.
- The last line is `done`, or `blocked` when you stopped before the end of the review.
