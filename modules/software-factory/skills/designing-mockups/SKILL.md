---
name: designing-mockups
description: Load before you write a mockup. Contains its steps, page rules, styling and scripts.
---

# Designing mockups

## Where a mockup starts

For each type, read the newest `<N>` on the lines of `<folder>/index.json` that you got, or
the approved one when that folder is missing. Then:

1. Read `spec/main/v<N>/spec.md` and
   `acceptance-criteria/main/v<N>/acceptance-criteria.json`.
   With either missing, stop with `Blocked: needs spec`.
2. When no part of the spec lists a `Mockup screen:`, write no page, run no command of the
   scripts, and report `- none: no part of the spec names a screen` under "Files:".
3. Otherwise, run `render-mockups.cjs --check`.
4. Read `decision-record/main/v<N>/` when those lines list one, and follow what it
   settles.
5. When those lines list a `mockup` and `mockup/main/v<N>/screens.json` exists, run
   `pack-mockups.cjs --unpack` on the folder `mockup/main/v<N>`. With a line that starts
   with "Write each page anew", any exit other than 0, or no such mockup, write each page
   anew. Otherwise change only the pages in `mockup-pages/` that a word or a criterion's
   changed text concerns. With the line "The pages are already unpacked.", those are the
   pages that `mockup-pages/` had.
6. Draw each screen that the spec lists as `Mockup screen:`, and each state of it that the
   spec states, and no other screen. Note each `ac-N` that a person sees there.

A start again that fixes a finding skips steps 3 and 5, and changes only pages in
`mockup-pages/`.

## The pages

Write one HTML file per screen at `<folder>/mockup-pages/<screen id>.html`, with explicit
`<html>`, `<head>` and `<body>` elements.

- A screen id has at most 32 lower-case letters, digits and hyphens, starts with a letter
  or digit, and stays the same in later versions. Each state of a screen, also a hover or
  focus state, is a screen. A version has at most nine screens.
- Give each page one `<title>` with the screen's name, on one line of at most 200
  characters.
- Mark each clickable element with `data-to="<screen id>"` of the screen it leads to, on an
  `<a>` or a `<button>` where you can, and write no `href`.
- List the `ac-N` that the screen shows on the root element:
  `<html data-criteria="ac-1 ac-3">`.
- Write real words from the spec and the target.
- Address a file of the checkout as `{{checkout}}/<path>`. Load a sheet only as
  `<link rel="stylesheet" href="{{checkout}}/<path>">` in `<head>`, with no other
  attribute. Draw an SVG image inline as `<svg>`. Use no other address, such as a hosted
  sheet, font or image.
- Put nothing in a page that runs or loads, such as a `<script>`, an attribute that starts
  with `on`, an `<iframe>` or a `<form>`.
- Use only elements for text, layout, lists, tables, images, SVG drawings and form fields,
  with no `<select>`. Give a `<button>` `type="button"`.
- To drop a screen, make `<!-- dropped -->` the first line of its page.
- Where a page and a criterion differ, the criterion applies, and the page shows the line
  `ac-3 applies here: <what differs>`.

## The styling

Use the structure and class names of the nearest existing screen in the code explorer's
report. Then take the first case that applies, and list each source under "Style sources":

1. **Readable styles.** Load the target's sheets with `<link>` and `{{checkout}}`, and list
   each as `loaded`.
2. **Styles that exist only after a build.** Write the rules in a `<style>` from the
   target's sources, such as its theme and token files, list each as `derived`, and add
   this visible element on every page:

   ```html
   <p data-styling="derived">Styling derived from sources, not from a build</p>
   ```

3. **No readable styles.** Write a neutral sheet in the page, add a visible line with the
   reason, and list `none` with that reason.

Use the line of case 2 only in that case. For a class that no committed sheet has, reuse an
existing class, or write the rule in the page.

## The pack and render scripts

The scripts are `pack-mockups.cjs` and `render-mockups.cjs`, in the folder of this skill,
which your runtime states when it loads the skill. Run each from the working folder, with
that folder's whole path for `<skill>`, no variable, no `node` before it and nothing after
it. Use only these forms:

```
<skill>/render-mockups.cjs --check
<skill>/pack-mockups.cjs --unpack=<folder>/mockup/main/v<N> --pages=<folder>/mockup-pages
<skill>/pack-mockups.cjs --pages=<folder>/mockup-pages --out=<folder>/mockup-draft --start=<start>
<skill>/render-mockups.cjs --pages=<folder>/mockup-draft --out=<folder>/mockup-render
```

When a call returns while its command still runs, wait for the end of that command, and do
not start it again meanwhile.

`<start>` is the id of the screen that a member sees first. Every screen must be reachable
from it.

After your last change of a page, pack, then render:

1. Pack. When its last line starts with "Packed nothing", each line before it states what
   fails: fix the page in `mockup-pages/`, and pack again. With another last line and exit
   status 0, list the packed pages and `screens.json` of `mockup-draft/` under "Files:".
   With exit status 2, run the command again in the form above. With exit status 1 or 3,
   stop with `blocked`.
2. Render. With the line "Rendered nothing.", each other line states a failure: fix the page
   in `mockup-pages/`, then pack and render again. With exit status 0 and no such line, list
   no picture under "Files:". With exit status 1, stop with `blocked`.
   With exit status 3, this run has no browser: stop.

Never write or change a file in `mockup-draft/` or `mockup-render/`, and draw no stand-in.
When the render fails on an at-rule of the build tool, such as `@tailwind`, or on an
element with the browser's default look, fix the page.

## Questions, review comments and notes

- Ask as `reading-the-work` lists, also in a later round, and draw each screen as the
  option that a question recommends.
- Decide on each open review comment whose words concern the mockup, by
  ${qory:skills/replying-to-comments}. Apply a
  comment that a fact from a higher workflow quotes, as `checking-mockups` lists, and leave
  a closed one out of your report.
- Treat each `note`, oldest first, as a person's word on the work, with no reply, unless it
  concerns only another type and no fact or finding quotes it.
- The latest word wins. When a word cannot be applied, list a question.
- Write each comment on the mockup that you decline to `declines.md` at the top of the
  artifact folder: its id, the fact that rules it out, and a source file that the reviewer
  can read.
