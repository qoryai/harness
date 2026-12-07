---
name: managing-dependencies
description: Load before you propose, specify, plan, make or review a change that moves, adds or removes a package. Contains the terms, where the facts on packages come from, which packages move together, the rules of Explore, Shape and Build, and the findings on them.
---

# Managing dependencies

A package is a part of the target that the target's records pin at a version, such as a
library that a manifest and a lockfile list. The skill of your draft states its format, such
as the section "A move to newer versions" of `writing-proposals` or "Versions" of
`writing-specs`. This skill states what goes into it.

## Terms

- **Main package:** each package that the ticket or an answer asks to move, such as a
  framework from 4.1.3 to 4.2.0. A move can have more than one.
- **Pair:** each package that the main package declares the project must provide beside it:
  each peer requirement in its package data that is not marked optional, such as the view
  library and its renderer that a framework runs on. A main package can have several.
- **Coupled package:** a package that the target pins and that moves with the main package.
  Either its package data shows that it is released with the main package at the same
  version, such as a framework's router, or the new version of the main package requires it
  at a version that the target's version does not meet. A pair is a coupled package when it
  must move.
- **Blocker:** a change in the main package's new version that makes the direction
  unworkable, such as a library that the new version drops or a newer runtime that it needs.
- **Possible conflict:** a package that the target pins whose declared requirements exclude
  a version that the change moves to, such as the chart library 1.8.0, which needs the view
  library below 2.3.

## Where the facts come from

Decide each fact on a package from one of these sources, and cite it:

- The package data in the target: the files that pin its packages, with each version today,
  each peer requirement and each other declared requirement.
- A public page that you read in this run, such as release notes or the page of a package
  in its registry, for a newest version and the requirements of a version that the target
  does not have yet.
- A role note in your start, when it has facts on packages of one tool. The package data and
  the pages of this run come first when they differ from the note.

Never decide that packages move together from their names alone: two packages with similar
names can have separate releases.

## Packages that move together

- A coupled package moves with the main package, to the version that the main package's new
  version shares or requires.
- Its move is a step that a source settles, as the rule "Decide or ask" of
  `writing-questions` lists. Never ask about it, in an open or a decided question, and never
  offer an option, an alternative or a row of the table "Alternative" and "Why not" that
  keeps it at its old version.
- When a person's word keeps a coupled package back, follow that word. Ask about it only as
  case 4 of "Decide or ask" lists, when that word conflicts with another answer or the
  ticket, and never ask again about a point that a person answered.

## Explore

- Read the release notes and the requirements of the main package's new version for a
  blocker. Check no other package one by one: the spec of the Shape stage does that.
- The proposal lists each main package and each pair that moves, and no other package. A
  main package with no pair that moves is one sentence. Every other coupled package moves
  with the main one in the spec.

## Shape

- List each package that moves: each main package and each coupled package. Find each
  version after on a page or in the package data, as a number.
- Mark each coupled package as one that moves with the main package.
- A version that an answer or a decided question settles is the version after of its
  package.
- Read the declared requirements of each package that the target pins against the versions
  after, and write each possible conflict. The build installs the packages and runs the
  checks, which shows whether a conflict is real.
- Write each other change that the move needs in words, never as an id, a file name or a
  field name, such as a setting that the new version renames, or a screen that used a
  removed function.

## Build

- The plan lists each package that moves, with its version today and after, the coupled
  packages included, in the deliverable that moves the main package.
- Move the packages of one deliverable together, with the change commands of the modules,
  and the lockfile with the manifest. Move no coupled package alone, and leave none behind,
  unless a person's word keeps it back.

## Findings

- A coupled package that a spec, a plan or a change leaves at its old version is a finding.
  In a draft, mark it `writer`, never `person`, as `reviewing-drafts` lists. A package that
  a person's word keeps back is no finding.
- A question, open or decided, on a coupled package, and an option that keeps it at its old
  version, are findings marked `writer`.
- A proposal of a move to newer versions with a row or point on another package than the
  main packages and their pairs, besides the point on a blocker, is a finding.
- A spec of such a move that leaves out a package that moves, a version that an answer or a
  decided question settles, or a possible conflict that the package data shows, is a
  finding.
- A finding on a coupling quotes its source: the package data or the page.

## The sensitive area `dependencies`

No kind of the fast track covers the files that pin the packages, such as a manifest and a
lockfile, and the sensitive area `dependencies` lists them. So a change that moves, adds or
removes a package takes the standard track.
