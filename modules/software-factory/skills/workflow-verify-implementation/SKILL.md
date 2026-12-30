---
name: workflow-verify-implementation
description: "Verify the change of a Build run, in a run of the workflow verify-implementation."
---

# Verify implementation

This workflow requires subagents. The session changes no code, starts no reviewer of the
verification and records no verdict.

Before step 1, load ${qory:skills/run-artifacts}, ${qory:skills/running-a-workflow}, then
${qory:skills/running-a-software-workflow}. There, `<workflow>` is `verify-implementation`,
and in "Failures", `<output>` stands for "verification". Without one, start nothing and end
the session with "The run could not load the rules it needs, so the change was not
verified.", after you write it as `{"reason": "<the line>", "module": "<qory.workflow.module
of the input file>"}` to `fault.json` in the folder `qory.outbox` of the input file when
that is an absolute path.

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill. `<inputs>` is the input file. `<start>` is the folder in `qory.start_artifacts`, or
`<folder>` when that is `""`. `<N>` is the number of the approved acceptance-lock version,
as step 3 finds it. `<lines>` is the lines of "A work item with no acceptance criteria" of
`running-a-software-workflow` for such a work item, else nothing.

Write nothing in the checkout. Push only `verification`, `walkthrough` and the `screenshot`
`checks`. Start no agent but `criteria-checker` and the two walkthrough agents.

For a work item with no acceptance criteria, a missing `qory.step_results` is no reason to
end in step 2. Skip steps 3 to 5, and in step 6 run `<skill folder>/checks.cjs matrix
--no-criteria`, which prints "No acceptance criteria at <commit>."

A work item whose approved criteria have no criterion with the check `Tests` has no lock, or
one with no checks, so qory runs no check before the session. Then a missing
`qory.step_results` is no reason to end in step 2 either. Skip steps 3 to 5, and in step 6
run `<skill folder>/checks.cjs matrix --no-lock` in place of `matrix --version <V>`.

## The order of the run

1. Pull, then run `<qory> work-item show`, then `<skill folder>/checks.cjs resume` once. Run
   no `step begin`, no `step end` and no `checks.cjs fixes`.
2. When `work-item show` printed no `run.id`, or the input file has no `qory.step_results`
   or no `qory.start_artifacts`, start nothing and stop the run as "Failures" lists, with
   "The change was not verified, because the run has no id or the input file has no step
   results."
3. In `<start>/index.json`, the entry of `artifacts` whose `type` is `acceptance-lock` has
   `approved_version`, the `id` of a version of `versions`: `<N>` is its `number`.
   Otherwise start nothing and end as "Points" lists, with one `run_again` point:
   - With no such entry, the text is "The work item has no acceptance lock, so the change
     was not verified." and the `fix` is "Lock the acceptance checks in Build and approve
     the lock, then run Verify again."
   - With the entry, and `approved_version` null or the `id` of no version, the text is "No
     acceptance lock is approved, so the change was not verified." and the `fix` is
     "Approve the acceptance lock, then run Verify again."
4. Run `<skill folder>/checks.cjs lock --verify --version <V>`.
   `<V>` is the `version` of `source.json` in the folder of `qory.step_results`. When the
   file cannot be read, or its `version` is no whole number from 1, stop the run as
   "Failures" lists, with "The change was not verified, because the step results name no
   lock version."
   - With 0, go on.
   - With 1, start no agent, push nothing, and run no verdict command. End with the line
     "<k> locked files differ from the acceptance lock, so the change was not verified:
     <paths>." `<paths>` is the path in each line of `lock --verify` that starts with
     "Restore" or "Make", joined by ", ". With one file, write "1 locked file differs". A
     line "Restore the history of <repository> on its HEAD, then verify again." counts in
     neither: add "The history of <repository> lacks the base of the step manifest." for
     each, after the line of the files, or alone when no locked file differs. When no line
     has a path or a repository, use "The stored acceptance lock differs from its record, so
     the change was not verified."
   - With 1 and the first line "Write the acceptance-lock again: the stored acceptance-lock
     version <V> counts as no lock.", do the same, but end with "The acceptance lock is out
     of date, so the change was not verified."
   - With 3 and the first line "Pass --version <M> once acceptance-lock version <M> is
     approved.", where `<M>` is not `<N>`, or with 3 and the first two lines "Pass --version
     the approved acceptance-lock version." and "Version <N> is the approved one, not <M>.",
     start nothing and end as "Points" lists, with one `run_again` point. Its text is
     "Acceptance lock version <M> is newer than the approved version <N>, so the change was
     not verified." and its `fix` is "Approve acceptance lock version <M>, then run Verify
     again."
   - With 2, 4, or 3 with other lines, end as "Failures" lists for the checks script.
5. Run `<skill folder>/checks.cjs run locked --inputs <inputs>`, then, in a later Bash
   call, `<skill folder>/checks.cjs run locked --second-run --inputs <inputs>`, each once
   from the working folder. With 0 or 1, go on; with 2, 3 or 4, end as "Failures" lists for
   the checks script.
6. For a work item with acceptance criteria, first run `<skill folder>/checks.cjs matrix
   --person`. Unless it prints "No criterion with the check Person.", run `notes
   criteria-checker` with no `--files`. When either exits with a status other than 0, end as
   "Failures" lists for the checks script. Then start ${qory:agents/criteria-checker} once,
   with `<inputs>`, `<folder>`, the line that `matrix --person` printed and what "Starting
   agents" lists for its report, and nothing else. Check the report as "Check each report"
   lists. Go on also when the start failed, `report` still fails or the report ends with
   `blocked`: `matrix` finds each criterion that has no result.

   Run `<skill folder>/checks.cjs matrix --version <V>` once. It writes
   `<folder>/verification.json` and prints one last line, "<m> met, <n> not met, <p> for a
   person to judge at <commit>.", with no ", <p> for a person to judge" when `<p>` is 0,
   after the cause of each criterion that is not met. With 1, end the session
   with "The run stopped at the matrix of the verification, because its format checks could
   not load.", after you write it as `{"reason": "<the line>", "module":
   "<qory.workflow.module of the input file>"}` to `fault.json` in the folder `qory.outbox`
   of the input file when that is an absolute path. With 3 and the first line "Report to a
   member: the run could not prove <ac-N>.", stop the run as "Failures" of
   `running-a-workflow` lists, with "The run could not prove <AC-N>.", such as "The run
   could not prove AC-3.". With 3 and the first line "End the run: the sensitive areas of
   the change are unknown.", stop the run the same way, with "The run could not list the
   sensitive areas of the change.". With another status, end as "Failures" lists for the
   checks script.
7. Run `<skill folder>/checks.cjs check verification --inputs <inputs>
   <folder>/verification.json`. With findings and a first line that starts with "Pull
   version", run `<qory> artifact pull acceptance-criteria` and the check once more. With
   findings and a first line that starts with "Write the verification after", end as
   "Points" lists, with that line. With any other findings, stop the run as "Failures"
   lists, with "The run stopped at the check of the verification before its push, because
   the verification that the run wrote breaks its format rules." When `matrix` printed "Push
   the pictures of the checks before the verification.", push them now with `<qory> artifact
   push screenshot --name checks <folder>/.reports/checks/*.png`. When the push is still
   refused after the third attempt, end as step 8 does.
8. Push with `<qory> artifact push verification <folder>/verification.json` in every round,
   with no `compare`, whatever its states. When the push is still refused after the third
   attempt, stop the run as "Failures" of `running-a-workflow` lists, with "The run could
   not push its verification."
9. Do "The walkthrough", "What to look at", then "The end".

## The walkthrough

A step that says "keep the reason" ends this section: push no walkthrough, and go to "What
to look at". Round 1 is the first write of `walkthrough.md`, and round 2 the write after its
findings. Check the report of each agent as "Check each report" lists. When `report` still
fails, go on.

1. Run `<skill folder>/checks.cjs files` once. With a status other than 0, keep the reason
   "the list of changed files was not written", or, when its first line starts with "Write
   no walkthrough", "Qory could not find the change request's base". From the working
   folder, run `<skill folder>/checks.cjs diff --from <base>` with `base` of
   `<folder>/.reports/changed-files.json`, and `diff --from <base> --folder <name>` with the
   `base` and `name` of each entry of its `folders`. `<diff>` is the path on the last line
   of the first, "Read <path>.", with a line `<name>: <path>` for each other. With a status
   other than 0, keep the reason "an agent or the check script failed".
2. Start the writer, at most 3 times with 6a and 6b. Run `notes walkthrough-writer` with no
   `--files`, and count the start with `<skill folder>/checks.cjs starts <run>
   verify-implementation-1-walkthrough-writer 3`. When `notes` or `starts` exits with a
   status other than 0, keep the reason "an agent or the check script failed". Otherwise
   start ${qory:agents/walkthrough-writer} with `<inputs>`, `<folder>`, `<diff>`, `<lines>`
   and what "Starting agents" lists for its report, and nothing else. When the start fails,
   its report ends with `blocked`, or `<folder>/walkthrough.md` does not exist after it,
   keep the same reason.
3. Run `<skill folder>/checks.cjs check walkthrough --inputs <inputs>
   <folder>/walkthrough.md`, then `<skill folder>/checks.cjs look-at`, whose last line
   counts its sentences and its findings. With no finding of `check`, go on to 4. With one,
   the findings of both are the findings of the round: after round 1 go to 6a, and after
   round 2 go to 6b. When either exits with 2, 3 or 4, keep the reason "an agent or the
   check script failed".
4. Run `notes walkthrough-reviewer` with no `--files`, and count the start with
   `<skill folder>/checks.cjs starts <run> verify-implementation-1-walkthrough-reviewer 2`.
   When either exits with a status other than 0, keep the reason "the review of the
   walkthrough did not finish". Otherwise start ${qory:agents/walkthrough-reviewer} with
   `<inputs>`, `<folder>`, `<diff>`, `<lines>` and what "Starting agents" lists for its
   report, and nothing else. In round 2, after a review in round 1, run these two commands
   first, where 1 means that the file changed, and also give it the findings of that review,
   unchanged, and the line "Changed lines: <folder>/.notes/r2.diff":

   ```
   diff -uN <folder>/.notes/walkthrough.md <folder>/walkthrough.md > <folder>/.notes/r2.diff
   diff -uN <folder>/.notes/look-at.json <folder>/look-at.json >> <folder>/.notes/r2.diff
   ```
5. When the last line of the report is `clean` and `look-at` had no finding, go to 7. When
   it is `clean` or `changes-needed`, its findings and those of `look-at` are the findings
   of the round: after round 1 go to 6a, and after round 2 go to 6b. For any other result,
   keep the reason "the review of the walkthrough did not finish".
6. The findings of a round:
   - 6a, after round 1: run `mkdir -p <folder>/.notes`, then
     `cp <folder>/walkthrough.md <folder>/look-at.json <folder>/.notes/`, and go on when a
     file is missing. Start the writer again as in step 2, with the findings quoted
     unchanged. Do steps 3, 4 and 5 again.
   - 6b, after round 2, the removal, also after the reviewer's last start: when each finding
     has the mark `sentence`, start no writer. In the file that each finding names, replace
     the sentence that it quotes with its Fix, word for word, with Edit or, on Codex,
     `apply_patch`. Otherwise start the writer as in step 2, with the findings quoted and
     these words: "Remove the false words of each claim that the reviewer disproved, and
     keep the line and the group of each changed file. List under ## Not checked what you
     could not check. Write no note under a false claim. Replace a sentence with its Fix,
     word for word, when each finding on it has the mark `sentence`. Otherwise only remove,
     as your skill lists." Then run the two commands of step 3 once. With no finding of
     `check`, go to 7. With findings of `check`, or another status of either, keep the
     reason "the check still failed after the removal".
7. Push with `<qory> artifact push walkthrough <folder>/walkthrough.md`. When the push is
   still refused after the third attempt, keep the reason "the push was refused 3 times".

## What to look at

`look-at` put the sentences of `look-at.json` into `verification.json`. Go to "The end" when
its last line counted no sentence and no finding. Go there too unless the last round had a
review that ended with `clean`, or with `changes-needed` and the writer or the session
finished the removal. A step that says "keep the reason" ends this section, and the stored
verification stands.

1. When the last `look-at` had a finding, or a Fix that 6b puts in `look-at.json` is not
   there word for word (JSON writes `"` as `\"`), keep the reason "the check still failed".
2. Run the check of step 7 of "The order of the run" once. With a finding or a status other
   than 0, keep the reason "the check of the verification failed".
3. Push with `<qory> artifact push verification <folder>/verification.json`, with no
   `compare`. When the push is still refused after the third attempt, keep the reason "the
   push was refused 3 times".

## The end

Run no verdict command. End with one line, and a second line when "The walkthrough" kept a
reason: "The walkthrough was not stored: <reason>." When "What to look at" kept one, add the
line "What to look at was not stored: <reason>." The first line is the line of `matrix`,
such as "3 met, 1 not met at 4e1c9b0a."
