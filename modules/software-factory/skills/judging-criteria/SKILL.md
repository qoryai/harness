---
name: judging-criteria
description: Load before you review the states of a verification matrix. Contains what the review reads, when a state is lowered, and the steps.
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
  type, read `<start>/index.json`, leave out each entry whose newest version that is not
  `cancelled` is `withdrawn`, and take the entry left whose `name` is `main`, missing or
  empty, else the one entry left. `<N>` is `criteria_version` of the verification for the
  criteria and `newest_version` of the entry for the lock; `<name>` is the entry's `name`,
  or `main`. Read `<start>/<type>/<name>/v<N>/<file>`, where `<file>` is
  `acceptance-criteria.json` or `acceptance-lock.json`.
- For each row with `proof`, the `demo-evidence` of the scenario of its file, such as
  `scenario-2` for `scenario-2.mp4` or `scenario-2-step-3.png`, at the path of that scenario
  under the line "Evidence of this commit:" in the prompt. A file `pages-<n>-<width>.png` is
  a picture of a page instead, which Build took: open it at
  `<start>/screenshot/pages/v<N>/<file>`, where `<N>` is the `newest_version` of the entry
  of `screenshot` with the `name` `pages`. A file `ac-<N>-<n>.png` is a picture that a
  check of the criterion took: open it at its path under that line in the prompt.
- The file at `qory.review_session.diff`, and the read-only folder at
  `qory.review_session.commit_folder`, as the working folder is empty. When
  `qory.review_session.repositories` exists, also the `diff` and the `commit_folder` of each
  of its entries, as `judging-findings` lists.
- The file at `qory.review_session.previous_findings`, when the member exists.

The stage has no verification of the commit in three cases: `qory.review_session` has no
`verification`; `target_version` of that file is not `qory.review_session.commit`; or
`criteria_version` of that file is not `criteria.version` of the acceptance lock of
`<start>`, so the file is of other acceptance criteria. Then write the report with an empty
`findings` list and read nothing more, since qory raises a finding for that. With a line "No
criterion with the check Tests." in the prompt, there is no lock: read none, and compare
`criteria_version` with the `number` of the approved version of the criteria. With a line
"No acceptance criteria." in the prompt, the matrix has no row: read no criteria and no
lock, and write an empty `findings` list. The verification cannot be read when its file
does not exist, is a link, or is no JSON. A file of `<start>` cannot be read also when
`<name>` is `.`, `..` or has more than letters, digits, `.`, `_` and `-`. When the
verification, `qory.start_artifacts`, one of the two files of `<start>`, a picture of a page
or of a check, or the `demo-evidence` of a scenario that a row names cannot be read, or that
scenario has no path in the prompt, stop and write no file.

## Lowering a state

You lower a state and never raise one. A row with `met` whose evidence does not show the
criterion is one finding. A row with `not_met` or `person` stays as it is: a member judges
a row with `person` at the gate. The finding is `blocking`.

## How a criterion is quoted

Quote a criterion as its id in capitals and its first sentence:
`AC-3, "The reply states that support is closed on 25 December"`.

## Review of the matrix

1. For each row with the state `met` of a criterion with no `removed` member, read the
   criterion and its `evidence`.
2. When the criterion's `check` is `Tests`, take each check of the lock whose `criterion`
   is its id, and trace one input that the criterion describes through the check's file in
   the copy: the check must assert the criterion's outcome, and `evidence` must state no
   more than the check shows. When the row has `proof`, open each picture: the pictures and
   the result in `evidence` show the criterion's words. Words that neither can show are met
   when the check asserts them.
3. When the row of a criterion with another `check` has `proof`, its scenario's
   `demo-evidence` has the `verdict` `passed` and each step passed, and its steps show the
   criterion's words. Words that a passed step of another scenario shows count too, when
   that scenario has a path in the prompt. When it is pictures of pages, one picture shows
   them. With the lines "What a demo can show:" in the prompt, a part of the criterion that
   they say no picture or no demo shows is met when a test in the copy asserts it: trace
   that test as step 2 traces a check. It must not be skipped. The `point` of such a finding
   names the part, and no test. A stand-in that the step names counts for the other system.
4. With each row shown, write an empty `findings` list.

## Blocking in this area

- `blocking`: a lowered state, with a `failing input` proof: the input, the lines or steps
  that it takes, and the result.
- `non-blocking`: evidence that is true but too thin to check, with a `broken rule` proof.

## Check list

- Each open finding of this area in `previous_findings` is repeated with its `id` while it
  is still true, and closed in `closes` otherwise.
