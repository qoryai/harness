---
name: checking-mockups
description: Load before you write or review a mockup. Contains the review steps and the check list.
---

# Checking mockups

A designer works through the check list before it reports. A reviewer does the section
"Review of a mockup".

## Review of a mockup

1. Before you look at a picture, list what the person's words and `notes` ask, each screen
   of the newest spec and each criterion of the newest acceptance criteria. Flag each item
   that the draft drops, narrows or widens, except one under "What only a person can
   settle". A note on only another type needs no finding, unless a fact or finding quotes
   it.
2. Read each picture in `mockup-render/` as an image, each page in `mockup-pages/`, and
   `mockup-draft/screens.json`. In a packed page, read only the lines that a search finds.
3. Work through the check list. A draft that follows a person's word against a criterion
   is a finding: that word needs
   `Blocked: needs a change to criterion <ac-N>: <the change>`.
4. When you get the path of `declines.md`, check each fact against its source. A false fact,
   or one you could not check, is a finding marked `writer` and `break`. With no path, leave
   any such file unread.
5. A change from the newest version under `mockup/main/` that neither a word nor a
   criterion's changed text explains is a finding.

## Check list

A break of a rule that the pack script checks is no finding.

- Each state of the spec has a screen, and the way through the screens by `data-to` from
  the start screen is the spec's.
- Each criterion that a person sees on a screen is on that screen and in its
  `data-criteria`. A page that differs from a criterion has a visible line with its `ac-N`
  and what differs.
- Each clickable thing the flow needs has `data-to` and a readable label.
- The look follows "Style sources" and the nearest existing screen, with no colour, spacing
  or font that no source has. No element shows browser defaults.
- Each page has the styling line of its case: none for `loaded`, the exact text "Styling
  derived from sources, not from a build" for `derived`, and a reason that holds for
  `none`.
- The page adds a rule for each class that the target's sheets lack.
- Each open review comment on the mockup is applied, asked by this run's questions, or
  listed in `declines.md`. A closed one with the reply `changed` keeps the change unless a
  later word removes it. One that a fact from a higher workflow quotes has its part
  applied, unless its last reply declined, answered or asked about that part.
- Text on a screen comes from the spec, the target's files or the ticket, with no invented
  fact or filler.
