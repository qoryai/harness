---
name: workflow-verify-implementation
description: "Verify the change of a Build run: verify the acceptance lock, judge the results of the locked checks and of their second run, which qory ran before the session, write the verification matrix from their records with the matrix verb, push the verification, and write, check, review and push the walkthrough. The session starts no reviewer of the verification and records no verdict: the session of review-verification runs after it, and qory sends the verdict. Use in a headless run of the workflow verify-implementation."
---

# Verify implementation

This workflow requires subagents. The session checks the change that Build committed against
the acceptance criteria, in a checkout that it cannot push from. It changes no code, starts
no reviewer of the verification and records no verdict: the session of `review-verification`
runs after it and starts the reviewers, and qory sends the verdict of Verify after that
review.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<workflow>` is
  `verify-implementation`, and in the lines of its section "Failures", `<output>` stands for
  "verification".
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`.

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the first three skills cannot be loaded, start nothing and end with
"The run could not load the rules it needs, so the change was not verified."

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill: put `running-a-workflow` in place of the last name of the folder that your runtime
states for this skill.

`<inputs>` is the path of the input file from the prompt, which
ends in `/in/inputs.json`. qory writes the same bytes to `$QORY_HARNESS_HOME/inputs.json`.
`run locked` reads only that copy in a run, and takes as `--inputs` only that file or a file
with its bytes. `<folder>` is the artifact folder that the pull prints. `<start>`
is the folder in `qory.start_artifacts` of the input file. When `qory.start_artifacts` is
`""`, the run pulled no artifacts at the start, and `<start>` is `<folder>`. `<N>` is the
number of the approved acceptance-lock version, as step 3 finds it.

## What the session writes

Write nothing in the checkout: Verify changes no file of the change. The files are:

- `<folder>/verification.json` and `<folder>/.reports/matrix-record.json`, which `matrix`
  writes, so that no agent types a state;
- `<folder>/walkthrough.md`, which only walkthrough-writer writes, in step 9;
- the other files under `<folder>/.reports/` that the checks script writes.

Push only `verification` and `walkthrough`. Write `points.json` in `<folder>`
only for an end through "Points" of `running-a-workflow`, and write no outbox file, no build
report and no submission text. Start no agent that is not one of the two walkthrough agents.

## The order of the run

1. Pull, then run `<qory> work-item show`. Then run `<skill folder>/checks.cjs resume` once,
   as item 1 of "The build ledger" of `running-a-software-workflow` lists. Verify runs no
   ledger step, so it runs no `step begin` and no `step end`.
2. When `work-item show` printed no `run.id`, or the input file has no `qory.step_results`
   or no `qory.start_artifacts`, start nothing and end as "Failures" lists, with "The change
   was not verified, because the run has no id or the input file has no step results."
3. Find `<N>`. Read `<start>/index.json` with the file tool of your runtime. In its entry of
   `artifacts` whose `type` is `acceptance-lock`, `approved_version` is the `id` of a
   version of `versions`: `<N>` is the `number` of that version. Otherwise start nothing and
   end as "Points" lists, with one `run_again` point:
   - With no such entry, the text is "The work item has no acceptance lock, so the change
     was not verified." and the `fix` is "Lock the acceptance checks in Build and approve
     the lock, then run Verify again."
   - With the entry, and `approved_version` null or the `id` of no version, the text is "No
     acceptance lock is approved, so the change was not verified." and the `fix` is
     "Approve the acceptance lock, then run Verify again."
4. Run `<skill folder>/checks.cjs lock --verify --version <V>` from the working folder, as
   "Locked files" of `running-a-workflow` lists. `<V>` is the `version` of `source.json` in
   the folder of `qory.step_results` of the input file: the lock version that qory ran
   before the session, which the checks script reads in Verify. Read the file with the file
   tool of your runtime. When the file cannot be read, or when its `version` is no whole
   number from 1, end as "Failures"
   lists, with "The change was not verified, because the step results name no lock
   version." This is the verify that binds: it checks the SHA-256 of version
   `<V>`, and that it is the approved version, or a newer lock of the criteria version of
   the approved one: write-acceptance-checks made that lock again by itself, and it needs no
   approval.
   - With 0, go on.
   - With 1, a locked file is missing or changed since the lock. Start no agent, push
     nothing, and run no verdict command. qory then finds no verification of the commit
     after the review, and sends `changes-requested`. End with the
     line "<k> locked files differ from the acceptance lock, so the change was not
     verified: <paths>." `<paths>` is the path in each line of `lock --verify` that starts
     with "Restore" or "Make", joined by ", ". With one file, write "1 locked file
     differs". A line "Restore the history of <repository> on its HEAD, then verify
     again." has a repository, not a path: leave it out of `<k>` and `<paths>`, and add
     "The history of <repository> lacks the base of the step manifest." for each, after
     the line of the files, or alone when no locked file differs. When no line contains a
     path or a repository, use "The stored acceptance lock differs from its record, so the
     change was not verified."
   - With 1 and the first line "Write the acceptance-lock again: the stored acceptance-lock
     version <V> counts as no lock.", no file differs: the stored lock is out of date. Do
     the same, and end with the line "The acceptance lock is out of date, so the change was
     not verified." in place of the lines above.
   - With 3 and the first line "Pass --version <M> once acceptance-lock version <M> is
     approved.", where `<M>` is not `<N>`, or with 3 and the first two lines "Pass --version
     the approved acceptance-lock version." and "Version <N> is the approved one, not <M>.",
     a newer lock version of other criteria that is not approved exists. Start nothing and
     end as "Points" lists, with one `run_again` point. Its text is "Acceptance lock version
     <M> is newer than the approved version <N>, so the change was not verified." and its
     `fix` is "Approve acceptance lock version <M>, then run Verify again."
   - With 2, 4, or 3 with other lines, end as "Failures" lists for the checks script. With
     "Pass --version <N> once acceptance-lock version <N> is approved.", qory ran a version
     older than the approved one.
5. Run `<skill folder>/checks.cjs run locked --inputs <inputs>` from the working folder,
   once. qory has already run each locked check before the session, on the commit under
   review, and its second run in a copy in which each file beside the checks that the lock
   does not keep is as on its base commit. Before each check, qory ran the install commands
   of the step manifest of the lock; a check whose install failed did not run, and it is
   red with no result, with the cause and the copy of its install log in
   `<folder>/.reports/runs/`. qory wrote the results to the folder in
   `qory.step_results` of the input file. `run locked` reads the start of the run from the
   `inputs.json` of the harness home, judges each first result, runs no check, and writes
   its record under `<folder>/.reports/runs/`. The change wrote the checkout: a file there
   can make the call red or its record unclean, and no file there makes a check green.
   With 0 or 1, go on: a red check is a result, and `matrix` reads it. With 2, 3 or 4, end
   as "Failures" lists for the checks script.
   - 5a. Run `<skill folder>/checks.cjs run locked --second-run --inputs <inputs>` from the
     working folder, once, in a Bash call after the call of step 5. It judges each result of
     qory's second run and compares it with the first, and runs no check. Its record has
     the base commit of each repository: the lock's `commit` for the run's repository, and
     the commit of `put_back.base` in the step manifest of the lock for a further one, from
     which qory put the files back. With 0 or 1, go on:
     `matrix` reads every record of the second run, and a check whose result differs between
     the two runs in any of them makes its criterion not met. With 2, 3 or 4, end as
     "Failures" lists for the checks script.
6. Run `<skill folder>/checks.cjs matrix --version <V>` once. It pulls the criteria, the
   demo evidence and the build ledger from the run, and writes `<folder>/verification.json`
   and its record. It judges the rows against the version of the acceptance criteria that
   the lock that qory ran locks, the approved version in `<start>/index.json`, and
   `criteria_version` of the file is its number.
   `failed_scenarios` of the file has each demo scenario whose
   newest evidence on the commit did not pass, with the cause, also one that no criterion
   rests on. It prints one last line, "Wrote verification.json for <commit>: <m> met, <n>
   not met, <k> not verified." Keep the three counts. With 1, end as "Points" lists, with
   "The run stopped at the matrix of the verification, because its format checks could not
   load." With another status other than 0, end as "Failures" lists
   for the checks script.
7. Run `<skill folder>/checks.cjs check verification <folder>/verification.json`. A script
   wrote the draft, so no agent can fix it. With 1 and a first line that starts with "Pull
   version", run `<qory> artifact pull acceptance-criteria` and the check once more. With 1
   and a first line that starts with "Write the verification after", end as "Points" lists,
   with that line. With any other 1, end as "Points" lists, with "The run stopped at the
   check of the verification before its push, because the verification that the run wrote
   breaks its format rules." With 2 or 3, end as "Failures" lists for the checks script.
8. Push the draft with `<qory> artifact push verification <folder>/verification.json`, in
   every round. This push is the one exception to "Push only what changed" of
   `running-a-workflow`: run no `compare` for it, and push also a draft that equals the
   newest version. Verify's sessions share one run, and after a return Build gets only the
   versions made in the run of that round, so a round with no push would give Build no
   verification. Push the matrix whatever its states: the reviewers of `review-verification`
   read the pushed version, and qory raises one finding for each criterion that is not met
   or not verified and for each failed scenario. A run that ends before this step pushes
   nothing: each `run_again` end, the end of step 4 for a lock that differs and each end as
   "Failures" lists. When the push is still refused
   after the third attempt, end with "The run could not push its verification."
9. Do "The walkthrough", then "The end".

## The walkthrough

The walkthrough guides a member through the change before the member approves it. It
blocks nothing: it changes no state of the matrix and no verdict.
Its two agents load the skills for its layout. No stage requires it.

A step that says "keep the reason" ends this section: go to "The end", and push no
walkthrough. "The end" adds one line that shows the reason. Round 1 is the first
write of `walkthrough.md`, round 2 the write after the findings of round 1, and the removal
is the write after the findings of round 2.

1. Run `<skill folder>/checks.cjs files` once. It writes
   `<folder>/.reports/changed-files.json` from the pull request of Build. With a status
   other than 0, keep the reason "the list of changed files was not written". Then run
   `<skill folder>/checks.cjs diff --from <base>` once, from the working folder, with `base`
   of that file as `<base>`. It writes the diff of the change, and its last line is "Read
   <path>.": `<diff>` is that path. When the file has `folders`, the run changed other
   folders too: for each entry, run `<skill folder>/checks.cjs diff --from <base> --folder
   <name>` once, with its `base` and `name`, and add a line `<name>: <path>` to `<diff>`,
   with the path of its last line. No other file of the session has the diff. With a
   status other than 0, keep the reason "an agent or the check script failed".
2. Start the writer: round 1 here, and the rounds that 6a and 6c name. Run
   `<skill folder>/checks.cjs notes walkthrough-writer` with no `--files`, and count the
   start with `starts`, as "Starting agents" and "Count the starts" of
   `running-a-workflow` list, with `verify-implementation-1-walkthrough-writer` as `<name>`.
   When `notes` exits with a status other than 0, or `starts` exits with a status other than
   0, keep the reason "an agent or the check script failed". Otherwise start
   ${qory:agents/walkthrough-writer} in the foreground. Pass it `<inputs>`, `<folder>` and
   `<diff>`, and nothing else. It writes
   `<folder>/walkthrough.md`. When the start fails, or the file does not exist after it,
   keep the same reason.
3. Run `<skill folder>/checks.cjs check walkthrough <folder>/walkthrough.md`. With 0, go
   on to 4. With 1, the lines that it printed are the findings of the round: after round 1
   go to 6a, and after round 2 go to 6b, and start no reviewer. With 2, 3 or 4, keep the
   reason "an agent or the check script failed".
4. Run `notes walkthrough-reviewer` with no `--files`, and count the start, as step 2
   does, with `verify-implementation-1-walkthrough-reviewer` as `<name>`. When
   `notes` exits with a status other than 0, or `starts` exits with a status other than 0,
   keep the reason "the review of the walkthrough did not finish". Otherwise start
   ${qory:agents/walkthrough-reviewer} in the foreground, with `<inputs>`, `<folder>` and
   `<diff>`, and nothing else. It reports as text.
5. When the last line of the report is `clean`, go to 7. When it is `changes-needed`, its
   findings are the findings of the round: after round 1 go to 6a, and after round 2 go to
   6b. For any other result, keep the reason "the review of the walkthrough did not
   finish": the last line `blocked`, another last line, no report, an error, or a start
   that does not end.
6. The findings of a round:
   - 6a, after round 1: start the writer again as in step 2, with the findings quoted
     unchanged. This is round 2. Do steps 3, 4 and 5 again.
   - 6b, after round 2: go to 6c. A red check in round 2 skips the reviewer, so the findings
     of 6b are the lines that the check printed, or the findings of the reviewer.
   - 6c, the removal: start the writer as in step 2, with the findings quoted and these
     words: "Remove the false words of each claim that the reviewer disproved, and keep the
     line and the group of each changed file. List under ## Not checked what you could not
     check. Write no note under a false claim." Then run step 3 once, on the file that is
     stored. With 0, go to 7. With another status, keep the reason "the check still failed
     after the removal".
7. Push the walkthrough with `<qory> artifact push walkthrough <folder>/walkthrough.md`.
   When the push is still refused after the third attempt, keep the reason "the push was
   refused 3 times". Go on to "The end" in either case: a refused push ends nothing.

A finding of walkthrough-reviewer never enters the round of `review-verification`, the
verdict or the findings ledger. Start no agent of this section after "The end" begins.

## The end

Run no verdict command: the stack's entry of the workflow sets `judges: false`. The session
of `review-verification` starts next. After it, qory posts the reports of the reviewers,
raises one blocking finding for each criterion that is not met or not verified and for each
failed scenario of the pushed verification, and sends the verdict: `passed` when no blocking
finding of the stage is open, else `changes-requested`. The next session of
`implement-plan` gets each open finding.

End with one line, and a second line when "The walkthrough" kept a reason: "The walkthrough
was not stored: <reason>." The first line is the line of `matrix` and "The review of the
verification runs next.", such as "Wrote verification.json for 4e1c9b0a21ff: 3 met, 1 not
met, 0 not verified. The review of the verification runs next."

## Failures

A checks script exit of 2, 3 or 4, a skill that does not load, an input file with no step
results, step results that name no lock version, and a push that fails end the run as
"Failures" of `running-a-workflow` lists, with the lines that this skill lists. No agent can
fix a file that a script wrote, so no step of this skill starts an agent to fix one.
