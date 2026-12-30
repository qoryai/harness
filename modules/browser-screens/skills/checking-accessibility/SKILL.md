---
name: checking-accessibility
description: Load before you review whether each person can use a changed screen in a browser, after reviewing-changes and judging-findings. Contains what the review reads, the area it covers, the steps with their WCAG 2.2 rules, and what is blocking in that area.
---

# Checking accessibility

Load `reviewing-changes` first and `judging-findings` next.

## What the review reads

- `diff`: all of it. In the copy at `commit`, also each changed screen with the shared parts
  and styles that it uses.
- `repositories`, when it exists: the `diff` and the copy of each other folder of the change.
- The newest acceptance criteria, from `<start>`: the folder in `qory.start_artifacts`, or
  when it is `""`, `/tmp/qory-artifacts` where that folder exists, else `.qory/artifacts`.
  In `<start>/index.json`, take the entry of `artifacts` with the `type`
  `acceptance-criteria` whose newest version with no `cancelled: true` has no `withdrawn:
  true`. Read `<start>/acceptance-criteria/<name>/v<N>/acceptance-criteria.json`: `<N>` is
  its `newest_version`, and `<name>` its `name`, or `main`. Skip each entry of `criteria`
  with a `removed` member.
- The pictures, only when your prompt has the line "Pictures of the changed pages:
  <folder>, with <files>": open each of those files in that folder as an image,
  `page-<words>-<width in px>.png`. A long page is there in parts from top to bottom,
  `-part-<k>` before `.png`: a cut between two parts is no defect.

## The area

The controls, fields, texts, images and headings that the change adds or alters, against
WCAG 2.2, levels A and AA. Leave the layout, the states and the mockup to the review of the
interface. A test file and an email template are no screens. A defect on a line that the
change neither alters nor newly uses is no finding.

## Review of accessibility

Before you write that something is missing, read the shared part that draws the element: it
often sets the name, the keys or the focus. When its code is not in the copy, as with an
installed package, write no finding on what it may set.

1. Names: a control with only an icon and no name (4.1.2), a field with no label but a
   placeholder (3.3.2) or whose label is not tied to it (1.3.1), a visible label that the
   name leaves out (2.5.3), and an image that informs with no text for it (1.1.1).
2. Keyboard: an action on an element that takes no focus or no key, or that needs the
   pointer to hover or drag (2.1.1), and a part that focus cannot leave (2.1.2).
3. Focus: an outline that the change removes with nothing in its place (2.4.7), and a dialog
   that opens or closes, or an element that goes away, and leaves focus behind (2.4.3).
4. Messages: an error or a result that appears with no new page and that a screen reader
   does not read out (4.1.3), and a state that only a colour shows (1.4.1).
5. Contrast: a text below 4.5:1, or 3:1 when it is large (1.4.3), and the edge or icon of a
   control below 3:1 (1.4.11). Write it only when you find both colours in the code, in one
   theme, and give both with the ratio. No tool measures it here, so leave out a ratio near
   the limit.
6. Headings: a text that works as a heading and is none, or a level that does not fit the
   headings around it (1.3.1).

A picture shows only how a text looks and what is behind it. It shows no name, key or focus:
prove those from the code. Write nothing on the layout at a width, with or without a
picture. A part that is open in the picture of one width only is not missing in the others.

## The proof

Prove a finding of this area with a `failing input`: the page, what a person does, such as
"Tab, then Enter", what happens, and what must happen. `problem` has the number of the rule,
such as "WCAG 2.2, 2.1.1". One defect in a shared part is one finding, at that part.

## Blocking in this area

- `blocking`: a person cannot do by keyboard what an acceptance criterion asks, or, because
  of the change, something else that they do on the screen.
- `non-blocking`: each other finding of the steps.
