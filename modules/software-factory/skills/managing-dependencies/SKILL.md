---
name: managing-dependencies
description: Load before you propose, specify, plan, make or review a change that moves, adds or removes a package.
---

# Managing dependencies

## Terms

- **Main package:** each package that the ticket or an answer asks to move.
- **Pair:** each package that the main package declares the project must provide beside it:
  each peer requirement in its package data that is not marked optional.
- **Coupled package:** a pinned package that moves with the main package. Either its package
  data shows that it is released with the main package at the same version, such as a
  framework's router, or the new version of the main package requires it at a version that
  the target's version does not meet.
- **Blocker:** a change in the main package's new version that makes the move unworkable.
- **Possible conflict:** a pinned package whose requirements exclude a version after.

## Facts

Cite the source of each fact on a package: the package data in the target, or a public page
that you read in this run. Never decide that packages move together from their names alone.

## Packages that move together

A coupled package moves with the main package, to the version that its new version shares or
requires. Never ask about it, in an open or a decided question, and never offer an option
or an alternative that keeps it at its old version. When a person's word keeps a coupled
package back, follow that word, and never ask again about a point that a person answered.

## Explore

Read the release notes and the requirements of the main package's new version for a blocker.
Check no other package one by one. The proposal lists each main package and each pair that
moves, and no other package. On the fast track, `## Track` also lists each coupled package:
no Shape finds them later.

## Shape

- List each main package and each coupled package that moves, with its version after as a
  number. Mark each coupled package as one that moves with the main package.
- A version that an answer or a decided question settles is the version after of its
  package.
- Write each possible conflict, and each other change that the move needs, in words.

## Build

The plan lists each package that moves, with its versions today and after, in the
deliverable that moves the main package. Move them together, the lockfile with the manifest:
leave none behind, unless a person's word keeps it back.

## Vendored packages

`lock-go` also writes a committed `vendor/` folder. To move a package there, edit `go.mod`,
then run only `lock-go`. Change no file of `vendor/` by hand, and review only its
`modules.txt`.

## Findings

- A coupled package that a spec, a plan or a change leaves at its old version is a finding.
  In a draft, mark it `writer`, never `person`, also for a question or option that keeps it.
  A package that a person's word keeps back is no finding.
- A package that moved in a manifest or a lockfile is a `blocking` finding, unless the work
  moves it, it is a possible conflict, or a package that the work moves or adds requires it,
  directly or through another package. The acceptance reviewer reports it, and on the fast
  track the code reviewer. Its proof is a `failing input`: the file, the line and both
  versions.
- A proposal of such a move with a point on another package than the main packages and
  their pairs, besides the point on a blocker, is a finding.
- A spec that leaves out a package that moves, a settled version or a possible conflict is a
  finding.
