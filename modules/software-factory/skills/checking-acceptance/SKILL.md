---
name: checking-acceptance
description: Load before you review a change against its acceptance criteria and build plan, after reviewing-changes and judging-findings. Contains what the review reads, the area it covers, the steps, what is blocking in that area, and the check list.
---

# Checking acceptance

Load `reviewing-changes` first and `judging-findings` next. This skill adds the area of the
review of the acceptance: what it reads, the steps, and how each kind of finding of the area
falls under the definition of `blocking` in `judging-findings`.

## What the review reads

Each value is one of "The values of the review" of `judging-findings`.

- `diff`: the lines that the change adds and removes. Read all of it.
- `commit`: the read-only copy of the change. Search it with Grep and Glob, with
  its path as the folder, to trace a criterion through the code.
- `suite_result`: the result of the full suite. Its `output_tail`, the last
  lines of the output of the suite, is the source of a `failing check` proof. When
  `suite_result` has no `output_tail`, prove with a `failing input` that a criterion is not
  met. A red locked check is a finding that qory writes; the review gets no result of the
  locked checks.
- `previous_findings`, when it exists, as "Earlier findings" lists.
- `build_report`, when it exists: what the session that made the change states
  that it did.
- `outputs`, when it exists: read the `title` and the `text` of the pull request
  from its member `pull-request`, which the input file contains inline. Either part can be
  absent. When `outputs` or its member `pull-request` is missing, check no text of a pull
  request and go on. shortcut: `qory.review_session.outputs` is absent until qory adds it;
  with it absent, the acceptance reviewer checks no pull request text.

The review also reads the newest version of the acceptance criteria, the spec and the build
plan of the work item, from `<start>`, the folder in `qory.start_artifacts` of the input
file. When `qory.start_artifacts` is `""`, the run pulled no artifacts at the start, and
`<start>` is `/tmp/qory-artifacts`, the artifact folder of the run. The copy at `commit`
contains no `.qory` folder, so do not look for them there. Read `<start>/index.json`. Then,
for each of the types `acceptance-criteria`, `spec` and `build-plan`:

- Of the entries of `artifacts` with that `type`, leave out each withdrawn one: an entry
  whose version with the largest `number` in `versions`, of those with no `cancelled` set
  to `true`, has `withdrawn` set to `true`.
- Take the entry left whose `name` is `main`, missing or empty, else the one entry left.
  `<N>` is the entry's `newest_version`, and `<name>` is its `name`, or `main` when the
  `name` is missing or empty.
- Read `<start>/<type>/<name>/v<N>/<file>`, where `<file>` is `acceptance-criteria.json`,
  `spec.md` or `build-plan.md`.

The file of a type cannot be read when `<start>/index.json` or
`<start>/<type>/<name>/v<N>/<file>` does not exist or cannot be read, when no entry is
left, when the entry's `newest_version` is null, when more than one entry is left and none
has the name `main`, or when `<name>` is no folder name. A folder name has only letters,
digits, `.`, `_` and `-`, and is not `.` or `..`. When `qory.start_artifacts` is missing,
or one of the three files cannot be read, stop and write no file.

## The area

The review of the acceptance covers the change measured against the acceptance criteria,
the spec and the build plan: a criterion that the change does not meet, a deliverable that
it does not build or does not build as planned, and work that nobody asked for. It reads
code only to trace a criterion.

The review of the code covers bugs, security holes and data loss in the code, and security
holes, data loss and secrets in the tests, the fixtures and the test setup. The review of
the tests covers the other findings of the tests and the test setup. A finding in another
area is left out: its reviewer writes it. When a bug also breaks a criterion, write
the criterion that is not met: the review of the code writes the cause in the code.

## Earlier findings

When `previous_findings` exists, do "Earlier findings" of `reviewing-changes` and
`judging-findings`. This skill narrows their rule to the findings of your role, the area of
this review: repeat or close each of them by its id, except a finding of step 7 that stays
open as that step lists. Close as `dismissed` each earlier finding that "What the tools
check" lists as no finding. Leave the findings of each other role alone, because the
reviewer of that area repeats or closes them, and a report that repeats or closes them
counts as no report.

## What the tools check

The run checks these with tools, so a break of them is no finding: a deliverable that is not
`done` in the build ledger, a changed path that no Files cell lists, and the build report,
which the run writes from its records and checks against them. A tool also checks that the
work branch changes the Files of each deliverable, only when it freezes the step of that
deliverable: a later `fix:` step that undoes the change is a finding of step 3. The tool
does not check a deliverable with a Files path under `.qory` or in a further repository,
or with no Files path in the copy at `commit`. It checks none in a run whose input file has
no `qory.branch_base`, or whose checkout lacks the tree of `qory.branch_base`. In those
cases, a deliverable whose Files the diff does not change is a finding of step 3.

## Review of the acceptance

1. Take the live criteria: each entry of `criteria` with no `removed` member, in the
   acceptance criteria that "What the review reads" lists. The `check` of each is
   `Tests` or `Demo: <title>`.
2. For each criterion, find the lines of the change that meet it. Trace one input that the
   words of the criterion describe through those lines to the result. A criterion that the
   change meets needs no finding.
3. For each deliverable of the build plan, check that the change to its Files does what its
   Change cell states.
4. Work that nobody asked for: a behaviour that no rule of the spec requires, or one that
   breaks a `Stays:` point of the spec.
5. The text of the pull request, when it exists: a claim in it that the diff or the records
   of the run do not show.
6. A criterion whose `check` is `Demo: <title>`: check its code path only. The Verify stage
   runs the demo.
7. Screen changes with no demo criterion. A screen file that `checks.cjs screens` finds is
   no finding: `implement-changes` runs that script on the whole change before the review.
   When the script did not check some files of the change, the session of `review-changes`
   copies its line that starts with `Check the review for screen changes: ` into your
   prompt, after the path of the input file. `judging-findings` lists no such value,
   because every other value comes from the input file. With that line, judge those files
   from the diff:
   - When the line lists paths after "changed files: ", no rule matches those paths, though
     a rule matches other files of the change: judge each path that it lists. When the line
     ends with ", and <n> more.", it lists only the first 20, and the path of a file follows
     it in your prompt: read that file, and judge the path of each of its lines `no screen
     rule matches: <path>`.
   - Else no module has rules that find screens, or no rule matches any path of the change,
     so the script checked no file: judge each file of the change.

   When no live criterion has a `check` that starts with `Demo: `, find each file that you
   judge whose lines change what a person sees on a screen of the product, such as a text, a
   field or a button. Judge by the lines of the diff, not by the name or the kind of the
   file. With no line `Check the review for screen changes: `, judge no file from the diff
   for a new finding of this step.

   When the input file has no `qory.branch_base`, `implement-changes` did not run the
   script on the whole change, so the session also copies each line `needs a demo criterion
   for a screen change: <path>` of the script into your prompt. The script found that file:
   write its finding, and do not judge it from the diff. When the line "<n> more screen
   files with no demo criterion." follows them, the path of a file follows it: read that
   file, and take the path of each of its lines `needs a demo criterion for a screen
   change: <path>`.

   In a review session, where the input file has `qory.review_session` and no
   `qory.review`, an earlier finding of this step follows the lines that your prompt has
   now. Repeat one whose proof is a `failing check` when your prompt or the file has the
   line of the script for its `file`, and close it as `dismissed` otherwise: the run asks a
   member about that file. Judge the `file` of each other earlier finding of this step from
   the diff again, and repeat it or close it as `fixed`. In a session that qory starts for
   this review alone, you get no line, so neither repeat nor close an earlier finding of
   this step: it stays open.
8. A change that meets every criterion and builds every deliverable, with no finding of
   step 7, gets an empty `findings` list. Write no finding to show that you reviewed.

## Blocking in this area

These lists sort the kinds of finding of this area under the definition of `blocking` in
`judging-findings`, and add nothing to it.

- `blocking`: a criterion that the change does not meet, or meets for only part of its
  cases, step 2. The proof is a `failing input` from the words of the criterion, or a
  `failing check` when `output_tail` of `suite_result` shows a test of the criterion fail.
  A red locked check needs no finding, because qory writes it. Also a deliverable of step 3
  that the change does not build as its Change cell states, when a criterion of its
  Criteria cell is not met.
- `blocking`: a screen file of step 7, one finding per file, with its path as `file`. The
  members approved no demo of that screen, so the change differs from the approved
  acceptance criteria: a broken acceptance criterion. The `point` is "The change alters a
  screen that the acceptance criteria plan no demo for: <path>." The `fix` is "Either a
  member adds a demo of the screen in <path> to the acceptance criteria, or the change to
  <path> is undone." Only a member decides which of the two, so the writer of the fix
  changes no file and reports `Blocked: needs a demo criterion for a screen change:
  <path>`. The proof depends on who found the file:
  - For a file that you judge after the line `Check the review for screen changes: `, the
    proof is a `failing input`: the path, the lines of the diff that change what a person
    sees, and the version of the acceptance criteria, in which no live criterion has a
    `check` that starts with `Demo: `. The `quote` is one of those lines of the diff.
  - For a line `needs a demo criterion for a screen change: `, the script found the file,
    so the proof is a `failing check`: "failing check: `checks.cjs screens` printed "needs
    a demo criterion for a screen change: <path>" for the paths of the change." Its source
    is the line of your prompt or of the file, not `output_tail`. The `quote` is that line.
- `non-blocking`: a deliverable of step 3 that the change does not build as its Change cell
  states, while its criteria are met; work of step 4, with a `broken rule` proof that quotes
  the spec, unless it also breaks a criterion; and a claim of step 5. Write no finding for a
  claim of step 5 that states that a criterion is met when the change does not meet it: the
  `blocking` finding of that criterion from step 2 covers it.

## Check list

- You took each live criterion of the acceptance criteria.
- Each criterion is traced with one input through the lines that meet it, or has a finding.
- Each deliverable of the build plan is built as its Change cell states, or has a finding.
- Each behaviour that no rule of the spec requires has a finding.
- No finding is about a rule that "What the tools check" lists.
- Each line `needs a demo criterion for a screen change: ` of your prompt, or of the file
  whose path follows them, has a `blocking` finding.
- With the line `Check the review for screen changes: ` and no live `Demo:` criterion, each
  file that you judge after that line, whose lines change what a person sees on a screen,
  has a `blocking` finding.
- No other finding is about a screen with no demo.
- No finding is about the cause of a bug in the code, a test or the test setup.
- No finding is made up: a change that meets every criterion has an empty `findings` list.
- Each open finding of this area in `previous_findings` is repeated with its `id` while it
  is still true, and closed in `closes` otherwise. The one exception is a finding of step 7
  in a session that qory starts for this review alone: it stays open, as step 7 lists.
