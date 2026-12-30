---
name: judging-criteria
description: Load before you review the states of a verification matrix and the parts that a person asked for. Contains what the review reads, when a state is lowered, and the steps.
---

# Judging criteria

Load `reviewing-changes` first and `judging-findings` next.

## What the review reads

- The verification: the file at `qory.review_session.verification`, a read-only copy of the
  newest verification of the stage, which `matrix` wrote. Read no `verification` from
  `qory.start_artifacts` and none at the top of the artifact folder.
- The `acceptance-criteria` of the version that the verification checked and the newest
  `acceptance-lock`, from `<start>`, the folder in `qory.start_artifacts`, or when it is
  `""`, `/tmp/qory-artifacts` where that folder exists, else `.qory/artifacts`. For each
  type, search `<start>/index.json`, leave out each entry whose newest version that is not
  `cancelled` is `withdrawn`, and take the entry left whose `name` is `main`, missing or
  empty, else the one entry left. `<N>` is `criteria_version` of the verification for the
  criteria and `newest_version` of the entry for the lock; `<name>` is the entry's `name`,
  or `main`. Read `<start>/<type>/<name>/v<N>/<file>`, where `<file>` is
  `acceptance-criteria.json` or `acceptance-lock.json`.
- For each row whose `proof` is the film `demo.mp4`, each `demo-evidence` whose `shows`
  lists its criterion, at the paths under the line "Evidence of this commit:" in the prompt.
  A file `page-<words>-<width>.png` is a picture of a page instead, which Build took: open
  it in the folder on the line "Pictures of the changed pages:" of the prompt. A file
  `ac-<N>-<n>.png` is a picture that a check of the criterion took: open it at its path
  under "Evidence of this commit:". A long picture is there in parts from top to bottom,
  `<name>-part-<k>.png`: open each.
- The file at `qory.review_session.diff`, and the read-only folder at
  `qory.review_session.commit_folder`, as the working folder is empty. When
  `qory.review_session.repositories` exists, also the `diff` and the `commit_folder` of each
  of its entries, as `judging-findings` lists.
- For "The parts that a person asked for", in the same way, each of these that
  `<start>/index.json` lists, at its `newest_version`: `spec.md` of `spec`, `questions.json`
  of `questions`, `decision-record.md` of `decision-record`, `feedback.json` of `feedback`,
  `build-plan.md` of `build-plan` and `build-report.md` of `build-report`. With a line "No
  acceptance criteria." in the prompt, also the files of its lines.
- The file at `qory.review_session.previous_findings`, when the member exists.

The stage has no verification of the commit in three cases: `qory.review_session` has no
`verification`; `target_version` of that file is not `qory.review_session.commit`; or
`criteria_version` of that file is not `criteria.version` of the acceptance lock of
`<start>`, so the file is of other acceptance criteria. Then write the report with an empty
`findings` list and read nothing more, since qory raises a finding for that. With a line "No
criterion with the check Tests." in the prompt, there is no lock: read none, and compare
`criteria_version` with the `number` of the approved version of the criteria. With a line
"No acceptance criteria." in the prompt, the matrix has no row: read no criteria and no
lock, compare no `criteria_version`, and do only "The parts that a person asked for". The
verification cannot be read when its file does not exist, is a link, or is no JSON. A file
of `<start>` cannot be read also when `<name>` is `.`, `..` or has more than letters,
digits, `.`, `_` and `-`. When the verification, `qory.start_artifacts`, one of the files of
`<start>`, a picture of a page or of a check, or a `demo-evidence` of the prompt cannot be
read, or none lists the criterion of a row whose `proof` is the film, stop and write no
file.

## Lowering a state

You lower a state and never raise one. A row with `met` whose evidence does not show the
criterion is one finding; step 4 lists when a row of a `Person` criterion is one. A row with
`not_met` or `person` stays as it is: a member judges a row with `person` at the gate. The
finding is `blocking`.

## How a criterion is quoted

Quote a criterion as its id in capitals and its first sentence:
`AC-3, "The reply states that support is closed on 25 December"`.

## Review of the matrix

1. For each row with the state `met` of a criterion with no `removed` member, read the
   criterion and its `evidence`.
2. When the criterion's `check` is `Tests`, take each check of the lock whose `criterion` is
   its id, and trace one input that the criterion describes through the check's file in the
   copy: the check must assert the criterion's outcome, and `evidence` must state no more
   than the check shows. A check that asserts the version of the criterion as the lowest one
   asserts its outcome. When the row has `proof`, open each picture: the pictures and the
   result in `evidence` show the criterion's words. Words that neither can show are met when
   the check asserts them.
3. When the row of a criterion with the check `Demo: <title>` has `proof`, its
   `demo-evidence` has the `verdict` `passed` and each step passed, and its steps show the
   criterion's words. Words that a passed step of another scenario shows count too, when
   that scenario has a path in the prompt. When it is pictures of pages, one picture shows
   them. With the lines "What a demo can show:" in the prompt, a part of the criterion that
   they say no picture or no demo shows is met when a test in the copy asserts it: trace
   that test as step 2 traces a check. It must not be skipped. The `point` of such a finding
   names the part, and no test. A stand-in that the step names, or that
   `stand_ins` of the `demo-evidence` lists, counts for the other system.
4. When the criterion's `check` is `Person`, open each file of the change that `evidence`
   names, a file `<name>: <path>` in the `commit_folder` of that entry of `repositories`.
   The row is a finding only when that file does not show what the line says, or a file
   shows the opposite. A line that is true but thin is none, and neither is a web page, a
   command or a check of the change request that you cannot check.
5. With each row shown, and with no finding of the next section, write an empty `findings`
   list.

## The parts that a person asked for

1. List each part that a person asked for, as "A part that is asked for" of
   `judging-findings` lists, and that no criterion of a row states. Start from the section
   of the build report that starts with `## Left out`, when it has one, the sentences of
   `look_at` of the verification, and each row of the build plan with `none` in Criteria. A
   sentence "Not tested with the real <system>." is no such part.
2. Check each part in the copy of the change. A part that the change does not do is one
   finding.

## Blocking in this area

- `blocking`: a lowered state, with a `failing input` proof: the input, the lines or steps
  that it takes, and the result. For a `Person` criterion, the input is the file.
- `blocking`: a part of "The parts that a person asked for", with a `failing input` that
  shows what the change does not do. The `quote` is the words that ask for it.
- `non-blocking`: evidence that is true but too thin to check, with a `broken rule` proof,
  but for a `Person` criterion.

## Check list

- Each open finding of this area in `previous_findings` is repeated with its `id` while it
  is still true, and closed in `closes` otherwise.
