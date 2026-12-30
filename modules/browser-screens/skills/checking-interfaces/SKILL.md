---
name: checking-interfaces
description: Load before you review a change to a screen in a browser, after reviewing-changes and judging-findings. Contains what the review reads, the area it covers, the steps, and what is blocking in that area.
---

# Checking interfaces

Load `reviewing-changes` first and `judging-findings` next.

## What the review reads

- `diff`: all of it. In the copy at `commit`, also each changed screen with the shared
  parts, styles and texts that it uses.
- `repositories`, when it exists: the `diff` and the copy of each other folder of the change.
- The pictures, only when your prompt has the line "Pictures of the changed pages:
  <folder>, with <files>": open each of those files in that folder as an image,
  `page-<words>-<width in px>.png`. A long page is there in parts from top to bottom,
  `-part-<k>` before `.png`: a cut between two parts is no defect.
- The newest acceptance criteria and the approved mockup, from `<start>`: the folder in
  `qory.start_artifacts`, or when it is `""`, `/tmp/qory-artifacts` where that folder
  exists, else `.qory/artifacts`. In `<start>/index.json`, take the entry of `artifacts`
  with the `type` `acceptance-criteria`, and the one with `mockup`. Leave out an entry
  whose newest version with no `cancelled: true` has `withdrawn: true`. `<N>` is the
  `newest_version` of the entry, and `<name>` its `name`, or `main`.
  - `<start>/acceptance-criteria/<name>/v<N>/acceptance-criteria.json`: the criteria. Skip
    each entry of `criteria` with a `removed` member.
  - `<start>/mockup/<name>/v<N>/screens.json`: each entry of `screens` is a screen, or one
    state of it, with its `title`, its `file` in the same folder and the `label` of each
    link. In a page, search for the elements and texts, because its styles and pictures are
    inside the file.

A change with no mockup is normal: skip step 2, and write no finding for it.

## The area

What a person sees on each screen that the change adds or alters: the match with the
approved mockup and with the screens that exist, the states, and the layout at a width.
Leave the names of controls, the keyboard, focus and contrast to the review of
accessibility. A test file and an email template are no screens.

## Review of the interface

1. List the screens that the change adds or alters, also those that use a shared part or
   style that it changes.
2. The mockup: for each of its screens, find the code that draws the built screen, and
   compare each control, text and state. These are no difference:
   - names, numbers and dates that stand for data;
   - an element of another kind that shows and does the same, because a mockup has no
     `<select>`, form or script;
   - the element with `data-styling`, and what a line "ac-<N> applies here:" lists;
   - what a newer criterion, or a later word of a person in `notes` or `comments` of the
     input file, asks for in place of the mockup.
3. The nearest existing screen: a new control or text that does the job of one that exists,
   but works or reads in another way.
4. The states: find where a changed screen loads data or sends an action. Look for a state
   that the code can reach and that shows a person nothing, or something wrong: while it
   waits, with nothing to list, and after an error.
5. The layout, only from the pictures: at 360 and 768 px, look only for a part that is cut
   off, covered or out of reach. Compare with the mockup only at 1280 px, the width that it
   is drawn at.

No picture, no claim: with no picture of a page at a width that you can read, write nothing
on its layout at that width. A picture shows a page as it opens, or one with a name of its
own, such as `page-the-cart-with-two-products`, after a few actions. A part that the code
shows only after another action, or only at another width, is not missing.

## The proof

Prove a finding of this area with a `failing input`: the page, the width when a picture
shows it, what a person sees, and what they must see. `quote` has the lines of the code that
draw the part. For a part that is missing, `quote` has its lines in the mockup, and `file`
is the built screen.

## Blocking in this area

- `blocking`: a person cannot do what an acceptance criterion asks, or, because of the
  change, something else that they do on the screen, at a width that a picture shows or in a
  state of step 4; a control, text or state of the approved mockup that is missing or
  different on the built screen.
- `non-blocking`: each other finding of steps 3 to 5, such as how a part looks.
- No finding: spacing, colour and taste.
