---
name: checking-acceptance
description: Load before you review a change against its acceptance criteria and build plan, after reviewing-changes and judging-findings. Contains what the review reads, the area it covers, the steps, what is blocking in that area, and the check list.
---

# Checking acceptance

Load `reviewing-changes` first and `judging-findings` next.

## What the review reads

- `diff`: read all of it.
- `repositories`, when it exists: the `diff` and the copy of each other folder of the change.
- `outputs`, when it exists: the `title` and the `text` of its `pull-request`.
- The lines under "Left out by the steps:" in the prompt: each part that a step left out when
  it ended. The build report has only the parts that its writer took as not built.

Also read the newest acceptance criteria, spec and build plan from `<start>`: the folder in
`qory.start_artifacts`, or when it is `""`, `/tmp/qory-artifacts` where that folder exists,
else `.qory/artifacts`. In `<start>/index.json`, for each type `acceptance-criteria`, `spec`
and `build-plan`, leave out each entry of `artifacts` whose newest version with no
`cancelled: true` has `withdrawn: true`. Take the entry left named `main`, missing or empty,
else the one entry left. Read `<start>/<type>/<name>/v<N>/<file>`: `<N>` is its
`newest_version`, `<name>` its `name` or `main`, and `<file>` is `acceptance-criteria.json`,
`spec.md` or `build-plan.md`. When `qory.start_artifacts` is missing, or a file cannot be
read, or `<name>` is not a folder name of letters, digits, `.`, `_` and `-` other than `.`
and `..`, stop and write no file.

For "The parts that a person asked for", read in the same way each of these that
`<start>/index.json` lists: `questions.json` of `questions`, `decision-record.md` of
`decision-record`, and `feedback.json` of `feedback`. Read the file on the line "The points
of feedback:" or "The newest questions:" of your prompt in place of that of `<start>`.

## The area

The change against the acceptance criteria, the spec and the build plan. When a bug also
breaks a criterion, write the criterion that is not met.

## Earlier findings

When `previous_findings` exists, do "Earlier findings" of `reviewing-changes` and
`judging-findings` for the findings of your role, except a finding of step 7 that stays
open as that step lists. Close as `dismissed` each
earlier finding that "What the tools check" lists as no finding.

## What the tools check

No finding for a deliverable that is not `done` in the build ledger, a changed path that no
Files cell lists, or the form of the build report. A tool checks that a deliverable changes
its Files only when it freezes its step: a later `fix:` step that undoes the change is a
finding of step 3. So is a deliverable whose Files the diff does not change, unless its
Change takes back what an earlier deliverable added.

## Review of the acceptance

1. Take the live criteria: each entry of `criteria` with no `removed` member.
2. For each criterion, trace one input that its words describe through the lines of the
   change that meet it to the result. Take the code for the real outside system, as
   production runs it, never a stand-in: a criterion that only a stand-in meets is not met.
3. For each deliverable of the build plan, check that the change to its Files does what its
   Change cell states.
4. Work that nobody asked for: a behaviour that no rule of the spec requires, one that
   breaks a point of the spec's `## Not in this work item`, or a package that moved, as
   `managing-dependencies` lists. The work moves a package when the spec, the build plan or
   a point of feedback says so.
5. The text of the pull request: a claim in it that the diff or the records of the run do
   not show.
6. A criterion whose `check` is `Demo: <title>` or `Person`: check its code path only.
7. Screen changes with no demo criterion. A screen file that `checks.cjs screens` finds is
   no finding. When the script did not check some files, your prompt has its line that
   starts with `Check the review for screen changes: `, after the path of the input file.
   With that line, judge the paths that it lists after "changed files: ". When it ends with
   ", and <n> more.", also read the file whose path follows it, and judge the path of each
   of its lines `no screen rule matches: <path>`. With no paths listed, judge each file of
   the change.

   When no live criterion has a `check` that starts with `Demo: `, find each file that you
   judge whose lines change what a person sees on a screen of the product, such as a text, a
   field or a button. Judge by the lines of the diff, not by the file name or kind. With no
   line `Check the review for screen changes: `, judge no file from the diff for a new
   finding of this step.

   In a review session, close an earlier finding of this step whose proof is a `failing
   check` as `dismissed`. Judge the `file` of each other earlier finding of this step from
   the diff again, and repeat it or close it as `fixed`. In the session of a hook's agent,
   neither repeat nor close an earlier finding of this step: it stays open.
8. For each line under "Left out by the steps:", check whether a criterion, a rule of the
   spec or the point of its step `fix:p<N>`, in the file on the line "The points of feedback:"
   of your prompt, asks for that part. A part that is asked for and that the change does not
   do is a finding.
9. A change that meets every criterion and builds every deliverable, with no finding of
   step 4, 7 or 8 or of the next section, gets an empty `findings` list.

## The parts that a person asked for

List each part that a point of feedback, an answer or a decision asks for, as "A part that is
asked for" of `judging-findings` lists, and check each in the change, also when no step lists
it. A part that the change does not do is a finding, unless a step above has it.

## No acceptance criteria

With "No acceptance criteria.", the criteria are what the description asks, plus each `fix`
point; a point wins, a later one over an earlier. Read the build plan from `<start>` and the
files of the lines; stop when one cannot be read. A finding quotes the description or point
the change misses, and is `blocking`. The person's earlier commits are part of the change:
find what meets a criterion in the copy at `commit`, also outside the diff. In step 4,
report only work that the description or a point rules out. Skip steps 6 and 7, and dismiss
an earlier finding of step 7.

## From a change request

With acceptance criteria and a `change-description` in `<start>/index.json`, report in step
4 only work that a rule or a point of `## Not in this work item` rules out, whoever wrote
it.

## Blocking in this area

- `blocking`: a criterion that the change does not meet, or meets for only part of its
  cases, step 2, with a `failing input` from its words or a `failing check` of its test. A
  red locked check needs no finding: qory writes it. Also a deliverable of step 3 that the
  change does not build as its Change cell states, when a criterion of its Criteria cell is
  not met.
- `blocking`: a part of step 8 or of "The parts that a person asked for", with a `failing
  input` that shows what the change does not do. The `quote` is the words that ask for it.
- `blocking`: a package that moved, of step 4, with a `failing input`.
- `blocking`: a screen file of step 7, one finding per file, with its path as `file`, in
  the form that `judging-findings` lists. The `point` is "The change alters a screen that
  the acceptance criteria plan no demo for: <path>." The `fix` is "Either a member adds a
  demo of the screen in <path> to the acceptance criteria, or the change to <path> is
  undone." The writer of the fix changes no file and reports `Blocked: needs a demo
  criterion for a screen change: <path>`. The proof is a `failing input`: the path, the
  lines of the diff that change what a person sees, and the version of the acceptance
  criteria, in which no live criterion has a `check` that starts with `Demo: `. The
  `quote` is one of those lines of the diff.
- `non-blocking`: a deliverable of step 3 that the change does not build as its Change cell
  states, while its criteria are met; work of step 4, except a package that moved, with a
  `broken rule` proof that quotes the spec, the description or a point, unless it is also a
  case of "Severity" of `reviewing-changes`; and a claim of step 5, unless step 2 covers it.

## Check list

- Each live criterion is traced with one input, or has a finding.
