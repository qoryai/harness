---
name: workflow-implement-fast-track
description: "Orchestrate the change of one ticket on the fast track in a Build run: the developer makes the exact change that the approved proposal states and fixes the open findings of the work item, as the step small-change of the build ledger, and meets each open point of feedback of members as a separate step fix:p<N>. On a change with a screen file, the session takes pictures of the pages that show the change and pushes them, commits the change, proves the commits against the kind of the proposal, and runs lint and build with the commands of the proposal. Then the submission writer writes the text of the change, and report-build writes the short build report, which lists the pictures, and the session checks and pushes it. A check that is red ends the run with a point. A change that is not for the fast track goes to a member with the short build report and one point: it fails the proof of the kind, touches a sensitive area, or has a review finding that says so. The session records no verdict: the review session comes next. Use in a headless run of the workflow implement-fast-track."
---

# Implement (fast track)

This workflow requires subagents.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<workflow>` is
  `implement-fast-track`, and `<output>` is the build report, `build-report`, which the
  session pushes after it committed the change. In a point and in the last line, the plain
  words of `build-report` are "build report".
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`.

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the three cannot be loaded, start nothing and end with "The run could
not load the rules it needs, so it changed no code."

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill: put `running-a-workflow` in place of the last name of the folder that your runtime
states for this skill.

`<inputs>` is the path of the input file from the prompt, which
ends in `/in/inputs.json`, and `<in>` is the folder of that file. `<folder>` is the
artifact folder that the pull prints, and `<start>` is the folder in
`qory.start_artifacts` of the input file. Give each Bash call of `run` the timeout
3600000 ms, and run no other command in the same call.

The developer is ${qory:agents/developer}. In a report path, a `notes` call and `--attempt`,
`<agent>` is the name of the agent that you start, without the prefix of the runtime, such
as `software-developer` for `harness:software-developer`.

Give the line "Working folder: read" at each start of the developer, whatever its reason: the
checkout is the target also of a run whose input file has no `target`.

The work item is on the fast track: a member approved the proposal with that track, so the
run has no spec, no build plan and no acceptance checks. The approved proposal states the
exact change, and the checks script proves that the commits of the run are of its kind.

## The order of the run

1. Pull, then run `<qory> work-item show`. Run the `find` of "Further repositories" of
   `running-a-software-workflow`. Then run `<skill folder>/checks.cjs resume` once, as "The
   build ledger" of that skill lists.
2. Read the approved proposal that the run started with. In `<start>/index.json`, take the
   entry of `artifacts` whose `type` is `proposal`, and `<N>`, the `number` of the version
   in its `versions` whose `id` is its `approved_version`. Read
   `<start>/proposal/main/v<N>/proposal.md` with a read form of `run-artifacts`. Take the
   first line of `## Track`, "Fast track: <kind>. <exact change>", the line "Reason:" after
   it, and each path that the first line has in a code span. A path `<name>: <path>` is the
   file `<path>` of the folder `.qory/change-requests/<name>`: each `<name>` that is the
   `name` of an entry of `qory.change_requests` of the input file with `why` `source` is a
   folder of the change. `## Commands` has the commands that `run lint` and `run build`
   read: type none of them.
3. Run `findings open <in>/open-findings.json`, as "Open findings of a review" of
   `running-a-workflow` lists. Each line that starts with `Fix first: <id>` is one open
   finding of the work item. When the file does not exist, no finding is open. With an
   open finding, the first case of "Escalation" decides in step 5 whether the developer
   starts.
4. Take the points of feedback: a point of feedback is a fix that a member asked for after
   the member saw the work, such as in the note of Request changes at Verify's gate, which
   `analyze-feedback` sorted before this session. Run `<skill folder>/checks.cjs feedback
   points`. Each line `Fix first: p<N>: <change>` is one point, with the id `p<N>` and the
   change to make, and the line after it, `Words of p<N>: <words>`, has the words of the
   member. The script lists only a point that has no done row `fix:p<N>` in the build
   ledger after its newest done row `revert` that qory pushed: an open point. The revert of
   a switch to the other track takes back the change of each row before it. A done row
   `revert` whose `commit` differs from its `base` while the head of the checkout is still
   that `base` is one that qory did not push, and it takes back nothing. The fast track has
   no criterion change, so take no other line.
   With 2 or 3, end as "Failures" lists for the checks script. With a point, take `<F>`, the
   largest `number` of the versions of `feedback` in `<folder>/index.json` with no
   `cancelled` set to `true`: the file of the points is
   `<folder>/feedback/main/v<F>/feedback.json`.
5. When `<folder>/.reports/build-ledger.json` has a row of `steps` with the `id`
   `small-change` and the `state` `done` after its newest done row `revert` that qory
   pushed, as step 4 lists, and steps 3 and 4 found no open finding and no open point, the
   change and every point are built. A work item can switch tracks both ways, and the revert
   of a switch to the other track takes back the change of each row before it. Start no
   agent and begin no step. Then do steps 2 to 4 of "The submission", with no agent: a note
   can ask only for a change outside the Fast track, which the build report lists as not
   built. `report-build --fast` writes that report, with no `submission.md`, only when the
   newest feedback has a point that the newest build report lacks: one with the sort
   `outside`, or a criterion change that has not ended, which Standard sorted before a switch
   back. Otherwise its first line starts with "Commit the change of the fast track", and the
   session pushes nothing, as step 2 of "The submission" lists. Then do "The end", and take
   none of steps 6 to 8: start no submission writer and run no `report-build` outside steps 2
   to 4.
6. When the build ledger has no such row, or step 3 found an open finding, do "The step".
7. Do "A point of feedback" for each open point of step 4, in the order of the lines.
8. Do "The submission", then "The end".

`<step>` is the id of the step of the build ledger that runs: `small-change` in "The step",
and `fix:p<N>` in "A point of feedback".

## The step

The step `small-change` of the build ledger is the exact change of the proposal and the fix
of each open finding.

1. Run `step begin small-change implement-fast-track --inputs <inputs> --notes <file>...`,
   as "The build ledger" lists. Its files are the proposal of step 2 of "The order of the
   run" and `<in>/open-findings.json` when it exists. With `--notes`, the script also keys
   the step on the ids of the notes of the work item and records them in the row: a note
   after the session went to a member for a finding asks for another try, as "Escalation"
   lists. So a new note runs the step as a new pass, also a note that asks for nothing, such
   as a thanks, while a finding is open: the developer then works on the open findings. With
   "Replay small-change", an earlier session made this change with the same notes and
   findings: skip the rest of this section. Otherwise, with an open finding, do the first case of
   "Escalation" before step 2.
2. Write each path of step 2 of "The order of the run" to
   `<folder>/.notes/<agent>-files.txt`, one path per line, and run
   `notes <agent> --files <that file>`.
3. Start the developer with the input file's path, the artifact folder, the line "Working
   folder: read", the path of the proposal, the run's number, the notes file of step 2, the
   line "Further repositories: yes" or "no" as "Further repositories" lists it, the step's
   id, and the first line of `## Track` with its "Reason:" line, quoted. For each open
   finding, also pass its `Fix first:` line, its `replies` and `disputed` from the file, and
   the path of `open-findings.json`.
4. Check its report, `<folder>/.reports/<agent>-<n>.md`, written as "Check each
   report" of `running-a-workflow` lists. A `blocked` report whose `Blocked:` line starts
   with `Blocked: the note asks for more than the Fast track:` ends the step as "A step that
   fails" lists. One whose `Blocked:` line starts with `Blocked: needs a change to the
   answer of` ends the run as "A blocked answer" of `running-a-software-workflow` lists:
   its step 1 is `step end <step> failed --report <file>`, and the run skips "Pictures" and
   "The submission". Any other `blocked` report ends the run as "Failures" lists: run
   `step end <step> failed --report <file>` first. When the report lists a change under
   "Changed:", do "A change an agent made" of `running-a-software-workflow` before `step end
   <step> done`.
5. Do "Pictures".
6. Commit the change with the two commands of "The end", with the exact change as the
   message, in the checkout of the working folder and in that of each folder of the change
   of step 2 of "The order of the run". The proof reads only commits, so the checks of step
   7 need the commit. When a checkout has no change, make no commit there and go on: step 7
   proves the commits since the start commit of this session, the commit in
   `qory.start_commits`. qory writes it before each session, as the newest commit that it
   pushed.
7. Run these calls, each in a separate Bash call, in this order:
   `<skill folder>/checks.cjs prove --inputs <inputs>`, `run lint --inputs <inputs>`,
   `run build --inputs <inputs>` and `freeze <step> --inputs <inputs>`, then
   `run lint --inputs <inputs> --folder <name>`, `run build --inputs <inputs> --folder
   <name>` and `freeze <step> --inputs <inputs> --folder <name>` for each folder of the
   change of step 2 of "The order of the run". With `--folder`, `run` reads the commands of
   `## Commands in <name>` of the proposal. On the fast track, `freeze` makes no
   commit: it proves the commits and scans them for keys. `prove` proves the commits of the
   working folder and of each folder of the change. A folder with no commit since the start
   passes while another one has a commit.
   - When `prove` exits with 1 and its first line starts with "Commit the change of the
     fast track", no commit lies between the start commit of this session and the head: do
     "A session with no commit", and run no later call.
   - Any other `prove` that exits with 1 is red: the change is not for the Fast track. Do
     "Escalation", and run no later call.
   - Any other call that exits with 1 is red: do "A step that fails", and run no later call.
   - With 2 or 3, end as "Failures" of `running-a-workflow` lists for the checks script.
8. Run `step end <step> done --report <file>`, as "The build ledger" lists, with the
   report of the developer and `--attempt <agent>,developer,thinking`. The row of the step
   keeps where it began in each other folder where it committed, so that a switch to
   Standard takes that folder back there.

## A point of feedback

Each open point of step 4 of "The order of the run" is one step of the build ledger,
`fix:p<N>`, with the id of the point, as `implement-plan` builds a point. A done row
`fix:p<N>` ends the point, so `feedback points` lists it no more, until a later done row
`revert` takes the change back.

1. Run `step begin fix:p<N> implement-fast-track --inputs <inputs> <F file>`, where
   `<F file>` is the `feedback.json` of step 4 of "The order of the run". With "Replay
   fix:p<N>", take the next point.
2. Do steps 2 to 8 of "The step", with `fix:p<N>` as `<step>`. In step 3, pass the developer
   the `Fix first:` line of the point and its line `Words of`, unchanged, and the path of
   the `feedback.json`, in place of the open findings. The report of the developer has the
   line `Reply: fixed: <what changed>`, which `step end` records as the reply to the point.

## Pictures

A change that shows on a screen never stops this workflow. The session takes pictures only of
a change with a screen file: a changed file that the surface rules of a module map to a
screen. A picture that cannot be taken ends nothing.

1. At the first step of this session, remove the folder `<folder>/.film/pages/`, so that the
   build report lists only the pictures that this session takes. Write the paths that the
   step changed to `<folder>/.notes/step-files.txt`, one per line: the lines that
   `git -c core.quotePath=false diff --name-only --no-renames <base>` and
   `git -c core.quotePath=false ls-files --others --exclude-standard` print at the top of the
   checkout, where `<base>` is the `base` of the last row of `steps` in
   `<folder>/.reports/build-ledger.json`, the commit on which the step started. Run
   `<skill folder>/checks.cjs screens --inputs <inputs> --files
   <folder>/.notes/step-files.txt`.
   - With 0 and a folder of the change of step 2 of "The order of the run" that this step
     has not read yet, write the two lists of that folder's checkout to the same file, each
     path with `<name>: ` before it, the folder's name, where `<base>` is the commit of that
     checkout in `qory.start_commits`, and run `screens` again. The pictures are of the
     first folder where `screens` exits with 1.
   - With 0 otherwise, `screens` found no screen file: the change has none, no module has
     rules that find screens, or no rule matches any changed path. Take no picture, write
     "The run took no picture of the changed pages: " and the last line of `screens` in your
     output, and skip the rest of this section.
   - With 1, each line that starts with `needs a demo criterion for a screen change: ` has a
     screen file. The fast track has no build plan, so `screens` lists each screen file so.
     Go on with step 2.
   - With any other exit, take no picture, write "The run took no picture of the changed
     pages: " and the first line of `screens` in your output, and skip the rest of this
     section.
2. With `Pages: none` in the report of the developer, or with no such line, take no
   picture, write "The run took no picture of the changed pages: the developer listed none."
   in your output, and skip the rest of this section.
3. Run `<skill folder>/checks.cjs film pages <path>... --inputs <inputs>`, with `--folder
   <name>` for the pictures of a folder of the change, with the first 3 address paths of
   that line, such as `film pages /orders /settings --inputs <inputs>`, and a tool timeout
   of at least 600 s. One screenshot version has at most 10 files, and each page has 3
   pictures. The call reads the `serve` row and the line `App address:` of `## Commands` of
   the approved proposal, or of `## Commands in <name>` with `--folder`, and puts back each
   file of the checkout that the app changed while it ran: the top checkout, or that of the
   folder. Further repositories are not put back. With an exit other than 0, write "The run
   took no picture of the changed pages: " and the first line of `film pages` in your
   output, and skip the rest of this section.
4. Push the pictures:

   ```
   <qory> artifact push screenshot --name pages <folder>/.film/pages/pages-*.png
   ```

   When the push exits with 4, the check refused the pictures: push them no more. With any
   other exit than 0, push again, at most twice more. After a push that exits with 4, or a
   third push that fails, remove the folder `<folder>/.film/pages/`, so that the build
   report lists no picture, and write "The run took pictures of the changed pages and could
   not push them: " and the first line of the push in your output.
5. Go on with the step, whatever the exit of each call of this section. No exit of
   `screens`, `film pages` or the push ends the run or fails the step. `report-build --fast`
   of "The submission" lists each page with pictures in the first section of the build
   report, as "Check the pictures of the changed page /orders at 360, 768 and 1280 pixels
   wide, in screenshot pages under Outputs of Build." The member finds the pictures there
   on the stage tab of Build.

## A session with no commit

Do this section only for the first line of `prove` that step 7 of "The step" lists, never
because step 6 made no commit. When a session starts again after the commit and before
`step end`, step 6 has nothing to commit, and the commit of the lost session still needs
its proof and its report.

- In a step `fix:p<N>`, the code already meets the point. Run `step end <step> done
  --report <file>`, with the report of the developer and `--attempt
  <agent>,developer,thinking`, and take the next point.
- With an open finding of step 3 of "The order of the run", the developer fixed no
  finding. Run `step end <step> done --report <file>`, with the report of the
  developer and `--attempt <agent>,developer,thinking`. Skip "The submission", and do "The
  end", with the line of `running-a-workflow` for a run that pushed nothing: "The build
  report did not change, so the run pushed no new version." The review session of the round
  reads the same commits again, and Qory Apiary passes the findings that stay open to a
  member at its limit of rounds.
- With no open finding, do "A step that fails", with the cause "the session changed no
  file".

## A step that fails

A red `freeze` with none of the two lines that this section lists for `freeze` is the proof
inside it: do "Escalation" in place of this section.

Run `step end <step> failed --report <file>`, with the report of the developer and
`--attempt <agent>,developer,thinking`. Start no agent again, and skip "The submission". The
commit of the step stays on the branch.

End as "Failures" of `running-a-workflow` lists, with its line of the case "Any other case",
where the work is "The change" and the cause is one of these clauses:

- a red `prove` or `freeze` for which step 2 of "Escalation" prints the first line "No
  case.", and a red `report-build --fast` of "The submission": "the change did not pass the
  check of the Fast track";
- a red `run lint`: "its lint check failed";
- a red `run build`: "its build check failed";
- a red `freeze` whose first line is "Commit the change, then freeze again.": "a check
  changed a file after the run committed the change";
- a red `freeze` whose line "Scanned ... for keys:" ends with 1 finding or more: "a commit
  of the change did not pass the scan for keys";
- a session with no commit and no open finding: "the session changed no file";
- a report of the developer whose `Blocked:` line starts with `Blocked: the note asks for
  more than the Fast track:`: "your note asks for more than the Fast track allows".

Write each line that the red call printed, or the `Blocked:` line of the developer, in your
output before the last line. A red line
may print a fix, such as "Commit the change, then freeze again.": this workflow has one
attempt, so run no call of the step again.

## Escalation

A change that is not for the Fast track goes to a member. The session keeps its commits,
sends no pull request, and ends with the short build report and one point. Do this section
in place of the rest of the run in the first of these cases:

- an open finding of step 3 of "The order of the run" that says that the change is not
  for the track. Read no finding for it: after step 1 of "The step", with any open
  finding, run step 2 of this section before any agent starts. After "Replay
  small-change", run no such call.
  - With exit 0 and a first line other than "No case.", a finding of the review says that
    the change can alter what the product does. Start no agent and change no file. Run
    `step end small-change failed --escalated finding`, then do steps 2 to 4 of this
    section: step 2 runs again after the `step end`, so that `points.json` is the newest
    file.
  - With the first line "No case.", leave this section, and go on with step 2 of "The
    step" and the rest of the run. No open finding says so, or a member asked for another
    try: the session went to a member for the finding, and the member then wrote a note
    that this session has, with no finished change since;
- a red `prove` of step 7 of "The step" with any other first line than "Commit the change
  of the fast track": a changed file is in a sensitive area, or the change is not of the
  kind of the proposal;
- a red `freeze` with none of the two lines that "A step that fails" lists for it.

1. Run `step end <step> failed --report <file>`, as "The build ledger" lists, with
   the report of the developer and `--attempt <agent>,developer,thinking`. Start no agent
   after it.
2. Run `<skill folder>/checks.cjs report-build --fast --escalate --inputs <inputs>`. It
   finds the case from the open findings and the commits, writes `build-report.md` in
   `<folder>` with `## Escalation` at its end, writes `<folder>/points.json` with the one
   point, and removes an earlier outbox file.
   - With the first line "No case." after a red `prove` or `freeze`, the script found none
     of the three cases: end as "A step that fails" lists, without its `step end`, with the
     cause "the change did not pass the check of the Fast track".
   - With exit 2, 3 or 4, end as "Failures" lists for the checks script, where the step is
     "the build report".
3. Run `<skill folder>/checks.cjs check build-report --inputs <inputs>
   <folder>/build-report.md`. With exit 0, push the report as "Push only what changed" and
   "Check before each push" of `running-a-workflow` list, with this call as the `check`:
   `<qory> artifact push build-report <folder>/build-report.md`. When the push exits with
   4 or fails, run steps 2 and 3 of this section again, at most twice more. With any
   other exit of the check, or when the third push fails, push no report and go on: the
   point still reaches the member. Run no `report-build` without `--escalate` and none
   with `--drop` in this section.
4. End as "Points" of `running-a-workflow` lists, from its `check points` on, with the
   `points.json` of step 2: write no other point. Read the text of the point in that
   file: the last line of step 2 names only the case.

The script writes one of these points, with no `fix`, with the kind of the proposal, the
name of the sensitive area and the words of the finding. A finding whose words break the
rules of a point gives the last point without them: "The change can alter what the product
does.":

- a change that is not of the kind: "The change is not <kind>: <n> of its changes are of
  another kind."
- a file in a sensitive area: "The change touches <area>, a sensitive area."
- a proof that could not finish, for lack of time, of a tool or of a newer git on the
  machine, or with too many files: "The check of the change could not finish: <reason>."
- a finding of the review: "The change can alter what the product does: <the words of the
  finding>."

qory pushes no commit of a session whose commits fail the proof, as "The end" lists. So
only the report of the third case says that the commits are on the branch of the work
item.

## The submission

Do this section after the last step of the session that ended done or replayed.

1. Start ${qory:agents/submission-writer} in the foreground, as "Starting agents" of
   `running-a-workflow` lists, with the input file's path, `<folder>`, the path of the
   proposal of step 2 of "The order of the run", and each point of feedback of step 4 of
   that section, as its two lines, unchanged. Check its report,
   `<folder>/.reports/submission-writer-1.md`, as "Check each report" lists.
   A runtime with no tool that starts an agent, a start that fails, a report that still
   fails its check after two fixes and a report whose last word is `blocked` end the run as
   "Failures" of `running-a-workflow` lists.
2. Run `<skill folder>/checks.cjs report-build --fast --inputs <inputs>`. It proves the
   commits of the run against the kind again, and writes `build-report.md` in `<folder>`
   and the outbox file `<outbox>/pull-request/pull-request.json`, which qory pushes after
   the session. `<outbox>` is the folder in `qory.outbox` of `<inputs>`. On each non-zero
   exit it removes an earlier outbox file. When this session made no commit and the newest
   feedback has a point that the newest build report lacks, with the sort `outside` or a
   criterion change that has not ended, it writes only `build-report.md`, which lists that
   request under `## Left out`, and exits with 0.
   - With 0, go on with step 3.
   - With exit 1 and a last line that starts with "Wrote no file: the proof", the commits
     of the run fail the proof: start no agent. When the first line starts with "Commit the
     change of the fast track", this session made no commit, such as after a replay or a
     point that the code already met: write no report, and do "The end", with the line
     "The build report did not change, so the run pushed no new version." Otherwise end as
     "A step that fails" lists, without its `step end`, with the cause "the change did not
     pass the check of the Fast track".
   - With any other exit 1, a rule of the text broke. Start
     ${qory:agents/submission-writer} again with each line that `report-build` printed
     quoted, at most twice, check its report as step 1 lists, and run `report-build --fast`
     again after each start. When it still exits with 1 after the second start, end as
     "Points" of `running-a-workflow` lists, with one `run_again` point: "The change is not
     ready, because the text of the change still breaks the rules for it." Print the first
     line of `report-build` in your output.
   - With exit 2, 3 or 4, end as "Failures" lists for the checks script, where the step is
     "the build report".
3. Run `<skill folder>/checks.cjs check build-report --inputs <inputs>
   <folder>/build-report.md`.
   - With exit 1, the script wrote the file, so a finding is a defect: start no agent. Run
     `<skill folder>/checks.cjs report-build --drop --inputs <inputs>`, which removes the
     outbox file of step 2. Then end as "Points" of `running-a-workflow` lists, with one
     `run_again` point: "The change is not ready, because the build report differs from the
     records of the run." Print the first line of the check in your output. When `--drop`
     exits with 3, end as "Failures" lists for the checks script instead.
   - With exit 2, 3 or 4, end as "Failures" lists for the checks script, where the step is
     "the build report".
4. Push `build-report` as "Push only what changed" and "Check before each push" of
   `running-a-workflow` list, with step 3 as the `check`:

   ```
   <qory> artifact push build-report <folder>/build-report.md
   ```

   When the push exits with 4 or fails, run steps 2 and 3 again, then push again, at most
   twice more. When the third push also fails, run
   `<skill folder>/checks.cjs report-build --drop --inputs <inputs>`, so that qory's push
   reads no text of a change whose report was not pushed. Then end with "The run could not
   push its build report." as "Points" of `running-a-workflow` lists. When `--drop` exits
   with 3, end as "Failures" lists for the checks script instead. No agent wrote the file,
   so start no agent to fix it.

## The end

Do "The end" of `running-a-workflow`, and run no verdict command: the review session of
the round comes next, and qory sends the verdict of the round after it. Write no
`points.json` for an end of this section. An end of "Escalation" is no end of this section.

Commit every change before you end. In each checkout with a change, run these two commands,
with what changed as the message:

```
git add -A -- ':/' ':!/[.]qory' ':!/[.]qory/*'
git -c user.name=qory -c user.email=qory@localhost -c core.hooksPath=/dev/null \
  -c commit.gpgSign=false commit -m "<what changed>" -- ':/' ':!/[.]qory' ':!/[.]qory/*'
```

The commit needs the first two `-c` options where git has no identity. With the other two,
no hook and no signing key of the checkout stops the commit. Both commands leave out `.qory`
at the top of the checkout, also when it is a link.

A commit with a file that is not of the kind of the proposal, with a file of a sensitive
area or with a key fails the scope check of qory's push, and qory pushes no commit of the
run.

When this session ends without `points.json`, the end check stops the end while a checkout
of `qory.start_commits` has a change that no commit contains, because the full suite and the
review read only committed work. It prints `Commit these changes, then end the session: the
suite and the review read only committed work.`, then `Not committed:` with the paths.

## Failures

A failure of an agent, a report that the report check still finds fault with after two
fixes, and an exit of the checks script with 2, 3 or 4 end the run as "Failures" of
`running-a-workflow` lists. There, the work is "The change". The one exception is
"Pictures": no exit of `screens`, `film pages` or the push of the pictures ends the run.
After `step begin` and before `step end`, run `step end <step> failed` before you end
the run on a failure. A failure after the `step end` of "Escalation" needs no second one.
When `step begin` prints "Start no new step", end as "The build ledger" lists.
