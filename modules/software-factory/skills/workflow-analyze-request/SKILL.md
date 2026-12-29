---
name: workflow-analyze-request
description: Explore one ticket and push its proposal, questions and replies, in a headless run of the workflow analyze-request.
---

# Analyze request

This workflow requires subagents. You run only `<qory>` commands, the versions script of the
section "Copy and compare the proposal", the checks script of the sections "The order of the
run", "Destinations", "Module commands" and "Checks" and, for files, the read forms of
`run-artifacts`. An agent does every other task.

You read only the agents' reports, the output of your commands, the `newest_version` you
need from `index.json`, and `run.number`, `run.id`, `stage.round` and `stage.rounds` of
`<qory> work-item show`.

You write no file, except the copies that the versions script makes, `points.json`, which
the section "Failures" lists, and a report that its agent did not write, as the section
"Checks" lists. Never write what an agent's report would have said when you did not get
one.

Load ${qory:skills/run-artifacts} before step 1, the way your runtime offers, or read its
`SKILL.md`.

## Destinations

You copy only the destinations that the ticket concerns:

1. Start ${qory:agents/explorer} with the input file's path, the artifact folder, and what
   to settle: "Name the destinations that the ticket concerns." It lists their ids under
   "Destinations:".
2. When its report has no "Destinations:", or the prompt has no input file, copy nothing,
   and give each agent of step 5 the line "Destinations: none".
3. Else check the ids, in the order of the list:

   ```
   <script folder>/checks.cjs destinations --inputs <input file> <id>...
   ```

   Its line that starts with `Checked` counts its findings. With 0 findings, it prints each
   id on a line. With findings, start the code explorer once more with every line that the
   script printed, and check its new list. When the script still has findings, end the
   run, as the section "Failures" lists.
4. Copy the destinations, with the ids that the script printed, in that order:

   ```
   <qory> destination clone <id>...
   ```

   It prints one line `<id> <folder>` for each id. When it exits with a status other than
   0, run the same command once more. When that call fails too, end the run, as the
   section "Failures" lists.
5. At each start of the code explorer, the proposal writer and the proposal reviewer, give
   the line "Destinations:" and each line `<id> <folder>` that the copy printed, unchanged.
   Give the questions writer and the questions reviewer the same lines, and one line
   "Also search: <folder>" for each folder of those lines, at each start. Give each start
   of the code explorer that reads files the line "Working folder: only with a target"
   too.

Copy at most once more. When a later report of the code explorer lists an id under
"Destinations:" that you did not copy, do steps 3 and 4 with every id, and start the code
explorer again with all the lines. When the script has findings, go on with the lines you
have. No copy contains a destination that the code explorer did not name.

## An undo

Give each call the longest tool timeout and, for a destination, `--folder <folder>` with the
path that `destination clone` printed. Run the calls also for each folder of "Folders of the
run", with `--folder <name>`.

1. When the ticket has no full commit id of the change, run `<script folder>/checks.cjs undo
   --find '<text>'` with its number, such as `#42`, its title, with no `'` in it, or its short
   id. It prints the full id, the date and the title of each commit that has the text.
2. Run `<script folder>/checks.cjs undo <commit>... --check` in each folder, only with the full
   ids of the commits of the change that step 1 found there. It prints each file that the
   reverse changes, or why the reverse does not apply. Check a full id of the ticket alone in
   each folder first: "Not found in" says that the folder does not have it.
3. Give the proposal writer and the proposal reviewer, at each start, the line "Undo:" and the
   lines of these calls, unchanged, with the line "In <name>:" before those of a folder, also
   with an exit of 1, which is an answer. Leave out the "Not found in" lines of a folder when
   another folder has the commit. With 2 or 3, end the run as the section "Failures"
   lists for the checks script.

## The order of the run

Pass each agent the input file's path from the prompt, and each list of a report unchanged;
pass a writer that starts again the lists of its newest report. Start every agent in the
foreground, and wait for its report. Start every agent without the history of this session
when your runtime offers that, such as with `fork_turns: "none"`. Pass each agent at each
start the path of its report file with this line: "When a tool of yours writes files, write
the report that you return, whole and unchanged, as a new file at <path> before you return,
also when you stop as blocked. Your agent file may say to write no file, or only other files:
this report file is the one exception."

When a call returns while its command still runs, wait for the end of that command, and do
not start it again meanwhile.

1. Pull, and take the run's number and `run.id`. When the pull prints a line that starts
   with "Nothing pulled", tell each agent that the pull fetched nothing. Also take
   `stage.round` and `stage.rounds` of `<qory> work-item show`, and whether `index.json` has
   a `newest_version` of `proposal`. Then run `<script folder>/checks.cjs fixes`, once.
   Pass each line that starts with "Fix first:", quoted, to the proposal writer and the
   proposal reviewer at each start, ahead of the lists: the writer fixes each, and the
   reviewer checks that each is fixed.
2. Name and copy the destinations, as "Destinations" lists. Run the module commands, as
   "Module commands" lists. Then start ${qory:agents/explorer} with the input file's path,
   the artifact folder, the lines of "Destinations", the module lines, the lines of
   "Folders of the run", and what to settle: how the work that the ticket asks about goes
   today. When the ticket asks to undo a merged change, do "An undo".
3. Copy the newest proposal, as "Copy and compare the proposal" lists. Then start
   ${qory:agents/proposal-writer} with the input file's path, the artifact folder, the
   run's number, the code explorer's report, the module lines, any module points, the lines
   of "Folders of the run" and, after the first `check proposal` of the run, its
   `Extensions:` line. At its first start, tell it that no check has run. It drafts
   `proposal.md`, `sources.json`, any wireframe and, when the input file has `destinations`,
   `targets.json`, and on the fast track `acceptance-criteria.json`.
4. After each start of the proposal writer: when its lists "What only a person can settle"
   and "Decided" differ from the lists that the questions writer last got (`none` before the
   first start), start ${qory:agents/questions-writer} with the input file's path, the
   artifact folder, the run's number and the newest lists. The questions change when either
   newest list is not `none`.
5. Review the proposal in every run, and the questions whenever they change. Start
   ${qory:agents/proposal-reviewer}, and ${qory:agents/questions-reviewer} when the
   questions changed. Give each the paths of the input file and the artifact folder, the
   run's number, `run.id` and any message that the pull fetched nothing, and never a
   summary or your reasoning. Give the questions reviewer the lines of `compare` that
   "Questions and replies" of `running-a-workflow` lists. Give only the proposal reviewer
   the code explorer's report, unchanged, the `Extensions:` line that the section "Checks"
   lists, the lines of "Folders of the run", and the path of `declines.md`, when the
   writer's report lists that file. Run `notes` before the start of the proposal reviewer.
   When the proposal writer's newest report lists `acceptance-criteria.json`, also start
   ${qory:agents/spec-review} with the same paths and number and the line "Fast track: no
   spec", and treat its findings as findings on the proposal.
6. Decide on each finding, as the section "Findings" lists.
7. Push the proposal, with every wireframe that the writer's report lists, only when one of
   those files changed, as "Copy and compare the proposal" lists. Never push `declines.md`:

   ```
   <qory> artifact push proposal <folder>/proposal.md <folder>/sources.json \
     <folder>/targets.json <folder>/<wireframe>
   ```

   Leave out `<folder>/targets.json` when the proposal writer's newest report does not list
   it under `Files:`. When that report lists `acceptance-criteria.json`, push the criteria
   right after, when they changed, as "Copy and compare the proposal" lists for the type
   `acceptance-criteria`:

   ```
   <qory> artifact push acceptance-criteria <folder>/acceptance-criteria.json
   ```

   Take the time, as "Times" lists. When the questions changed, take it with
   `--into <folder>/questions.json`, then push them:

   ```
   <qory> artifact push questions <folder>/questions.json
   ```

8. When the proposal writer's newest report lists an open review comment, start
   ${qory:agents/reply-writer} with the input file's path, the artifact folder, the run's
   number, the time, that report's decisions and the question ids of the questions writer's
   newest report. Push the replies last, once:

   ```
   <qory> artifact push review-comments <folder>/review-comments.json
   ```

9. After the last push, unless a case ends the run with another line, send the verdict with
   the track of the proposal:

   ```
   <qory> run verdict passed --track <id> --track-reason "<reason>"
   ```

   `<id>` is `fast-track` for "Fast track: …" in `## Track` of `proposal.md`, and `standard`
   for "Standard track.". On the fast track, `<reason>` is the text after "Reason: " in
   `## Track`, unchanged. On the standard track, it is one short sentence of about 12 words,
   at most 300 characters, on why the change is not a small change. In the double quotes,
   write a `\` before each double quote, dollar sign, backtick and backslash of `<reason>`.

## Module commands

Run the checks script once, after the copy of the destinations:

```
<script folder>/checks.cjs commands --inputs <input file> --only-with-target
```

When its last line starts with "Checked the module picks", the run goes on, and adds no
`run_again` point for it: it prints the module lines of the other kinds first, or none, then
the findings, each with an indented line after it, then that last line. Otherwise its lines
are the module lines.
With no module line before the findings, the module lines are the one line "No module
offers check commands.". Each finding is a module point, which only a person can settle.
Give each start of the proposal writer the module points, quoted: the first line of each,
the fix, and the line after it, without the indent.

Give the module lines unchanged to each start of the code explorer and the proposal writer.
With 2 or 3, end the run as the section "Failures" lists for the checks script.

## Folders of the run

Read `qory.change_requests` of the input file. Each entry whose `why` is `source` and whose
`folder` is not `.` is a folder of the run. With none, give no line of this section. Else,
for the code explorer, the proposal writer and the proposal reviewer, at each start:

- The line `Folders: <name> at <folder>; <name> at <folder>`, one item per folder, in the
  order of the list.
- For each folder, the line "Module lines of <name>:", then the lines of
  `<script folder>/checks.cjs commands --inputs <input file> --folder <name>
  --only-with-target`, which you run once per folder after the call of "Module commands",
  read as "Module commands" lists.

## Findings

Decide on each finding of a reviewer's report by the first case that applies, and read no
draft:

- A finding or an "Unverified:" claim of the questions reviewer on a recommended option or
  a decided question, whatever its marks: start the proposal writer with it quoted, then do
  step 4. When the proposal writer keeps the option or the decision, start the questions
  reviewer again. After its last start, keep it as this section lists for the last start.
- `person`: start the proposal writer with the finding quoted, then do step 4.
- `writer` with `break` or `direction`: start the writer of that draft with the finding
  quoted. Never keep the text before the reviewer's last start.
- `writer` with `no direction` and `no break`: do the same, or, unless it is marked
  `sentence`, keep the text with a reason you can state.
- A claim under "Unverified:": start the writer of that draft with it quoted.

Start a reviewer again only after a finding marked `person`, `break` or `direction`, a fix
that changed the direction, added a question or changed a recommended option, a kept option
that a questions finding disputes, or changed `declined` lines in the writer's report.
Repeat this section after each review. Start a
reviewer at most twice per artifact in one run. After the start that `starts` printed
as the last, start no writer of that artifact on a finding or a claim, except as the case
`sentence` below lists. Then take each finding left by the first case that applies:

- A finding marked `person`, whatever its other marks, becomes an open question. Start the
  questions writer once, with the lists of the proposal writer's newest report and one more
  item in "What only a person can settle" for each such finding: "Add:" and what only a
  person can settle, with the finding quoted as its source, and "recommended: none".
  Start no review for these items. The questions writer lists the id of each question it
  added under "Added:".
- A finding marked `break` fails a push, so the run escalates.
- A finding marked `writer`, `no direction`, `no break` and `sentence`: when the run does
  not escalate, start each writer whose drafts have such findings once, after the reviews
  of every draft end, with only the findings on its drafts quoted: first the proposal
  writer, then the questions writer, which also gets the items of the first case in that
  start. Tell each writer to change only the sentences that the findings quote, and to
  keep its lists unchanged. Then skip steps 4 and 5, and start no reviewer.
- Any other finding, and each claim: keep it with a reason.

Before step 7, when a kept or left finding says that the proposal does not do the recommended
option of an open question in full, or that the option asks more of a person or a run, tell
the questions writer to take `recommended` off that option: in its last start of this
section, or in one more start. Start no review for it. The questions changed, so step 7
pushes them.

When the run escalates, push no proposal, and end with "The run could not settle its review
findings, so it pushed no proposal.", as the section "Failures" lists. When it does not, go
on with step 7: the run ends with the open questions, and with `passed`.

## Failures

A start that fails and a report with `blocked`, as "Failures" of `running-a-workflow`
defines them, end the run.

Before the first push, push nothing and end with one of these lines:

- `run-artifacts` cannot be loaded: stop the run with "The run could not load the rules it
  needs, so it pushed no proposal."
- A report's "Blocked:" line starts with `input file`: stop the run with "The run could not
  read the ticket's input file, so it pushed no proposal."
- The first pull fails: stop the run with "The run could not pull the artifacts of the work
  item."
- The checks script still has findings on the ids of the code explorer's second start for
  the destinations, as the section "Destinations" lists: stop the run with the first line
  that the second call printed, unchanged, such as "Give only ids from destinations in the
  inputs: tg_8k2m4n6p8q0r2s4t is not one of them."
- `<qory> destination clone` fails twice in a row, as the section "Destinations" lists: the
  error line of the second call, the line that starts with `✗ `, without that mark and
  otherwise unchanged, such as "Check the connection of tg_8k2m4n6p8q0r2s4t in Qory Apiary:
  the host returned 403 to the clone."
- A start fails: stop the run with "The run could not start <the work>, so it pushed no
  proposal.", with the work in plain words, such as "the review of the proposal".
- The proposal still fails the checks of the proposal before a review after the proposal
  writer's second start: "The run could not make its proposal pass its checks, so it pushed
  no proposal."
- The questions still fail their check before a review after the questions writer's second
  start, as the section "Checks" lists: "No proposal: the questions could not be written."
- The checks script exits with 2 or 3, cannot run or is refused: the line that "Failures" of
  `running-a-workflow` lists for it, also after the first push, and its end.
- Any other case: "<The work> did not finish: <the cause>.", as "Any other case" of
  "Failures" of `running-a-workflow` lists.

When the push of the proposal is still refused after the third attempt, push nothing more
and stop the run with "The run could not push its proposal."

Stop the run with a line as "Failures" of `running-a-workflow` lists. Each end before the
first push, of a refused push, of "Findings" and of "A run with no number" that ends as
"Points" lists has a first `run_again` point, whose `text` is the line that ends the run. The end
of "Findings" also gets one `run_again` point for each finding left that fails a push and
became no question, and one `answer` point, with the id as `question`, for each question
that it added. The `text` of each is the finding's `Point:` line without its label, with
each indented line that continues it joined by one space, such as "The proposal does not
state which customers see the new price."

An end goes round, and records `changes-requested`, only when it is the end of the checks
of the proposal or the questions, of "Findings", or "Any other case" for no report, and
all of these hold: every point
is `run_again`; no finding left is marked `person`; `index.json` had no `newest_version` of
`proposal` after the pull of step 1; and `stage.round` and `stage.rounds` are whole numbers,
with `stage.round` below `stage.rounds`. When the end of the checks, or "Any other case" for
no report, does not go round, stop the run with its line. Every other end of this section
records `escalate`.

For an `answer` point, push the questions before the verdict, as step 7 lists, with the time
from `<script folder>/versions.cjs time --into <folder>/questions.json`. When the run has no
number, `time` fails, "Added:" lists no id for the finding, or the push of the questions
fails, write that point with `run_again` and no `question`.

Write `points.json` as "Points" of `running-a-workflow` lists, and run `check points` on it.
With findings, copy the `Point:` line or the fixed line again, at most twice, then keep the
first point only. Run `<qory> run verdict changes-requested --points <folder>/points.json` for an
end that goes round, else `<qory> run verdict escalate --points <folder>/points.json`, and
end with the line that ends the run.

After the proposal's push, push nothing more and end with "The run pushed the proposal, but
not its questions or replies. Start the run again." When you pushed no proposal, because no
file changed, end with "The run stopped before it pushed its questions or replies, and the
proposal did not change. Start the run again." These two and the ends of "Times" record no
verdict.

## A run with no number

When `<qory> work-item show` gives the run no number:

- Tell the proposal writer and the proposal reviewer that the run has no number. Skip
  step 4, start no reply writer, and push only the proposal.
- When the direction needs a question, as the writer's newest list marks it, push nothing,
  and end with "The run could not add a question, so it pushed no proposal." An item with a
  recommended option decides no direction.
- Send a finding marked `person` and `no direction` to the writer, to change the proposal
  so that it no longer states what the finding disputes.
- A module point never decides the direction, so it never stops the push.

## Copy and compare the proposal

`<script folder>` is the folder of the skill `running-a-workflow`, next to the folder of
this skill. Run `versions.cjs` as "The versions script" of `running-a-workflow` lists, with
`proposal` as `<type>` and the `newest_version` of `proposal` in `index.json` as `<N>`. When
a proposal version exists, run `copy` once, before the proposal writer's first start. When
it fails, tell the proposal writer at each start that the copy failed. Do the same for
`acceptance-criteria`, with its `newest_version`, when it has one.

Before you push the proposal, run `compare` with each file that the push would send. Push
the proposal unless it printed the one line "Same as proposal version <N>.". After that
line, push nothing for it, and the time is the line that `time` prints.

Copy `questions` and `review-comments` as "Copy the newest version" of `running-a-workflow`
lists, and push each as "Push only what changed" there lists.

## Checks

Run `checks.cjs` in the forms that "Checks" of `running-a-workflow` lists, and
`<script folder>/checks.cjs notes <agent> --tree --inputs <input file>`.

- Before each start of a reviewer, run `starts` with `<run>`, the reviewer's name and the
  limit 2, such as `<script folder>/checks.cjs starts <run> proposal-reviewer 2`. `<run>`
  is `run.id`. With no `run.id`, run `<script folder>/checks.cjs begin` once, before the
  first `starts`, and pass `local` as `<run>`. With 0, start the reviewer. With 1, start no
  reviewer, and keep each finding as the section "Findings" lists for the last start.
- Before each start of the code explorer, the proposal writer and the proposal reviewer,
  except a start of the code explorer that names the destinations, run
  `<script folder>/checks.cjs notes <agent> --tree --inputs <input file>`. With no input
  file, run no `notes`. Pass the path of the notes file that its last line shows to the
  agent, and tell it to read the file first.
- Before each start of a reviewer, check its drafts as "Check before each review" of
  `running-a-workflow` lists, and do step 4 after each start of the proposal writer there.
  When a draft still fails, end as the section "Failures" lists for its checks. For the
  proposal, run:

  ```
  <script folder>/checks.cjs check proposal --inputs <input file> \
    <folder>/proposal.md <folder>/sources.json <folder>/targets.json <folder>/<wireframe>
  ```

  Leave out `<folder>/targets.json` when the proposal writer's newest report does not list
  it under `Files:`. With no input file, leave out `--inputs <input file>`. When that report
  lists `acceptance-criteria.json`, also run
  `<script folder>/checks.cjs check acceptance-criteria --inputs <input file>
  <folder>/acceptance-criteria.json`, and give its findings to the proposal writer as those
  of the proposal. `check proposal`
  prints one line on stderr, `Extensions:` and an object, or `Extensions: none`: give each
  start of either the line of the newest `check proposal`, unchanged.
- Before each push, check as "Check before each push" of `running-a-workflow` lists, and end
  as the section "Failures" lists for the step.
- Check each report as "Check each report" of `running-a-workflow` lists.
- Do "The end check" of `running-a-workflow`.

## Times

Take the time only when a question or a reply needs it. After you push the proposal, run
`<qory> artifact pull proposal`, then `<script folder>/versions.cjs time proposal <N>` with
the version that the push printed as `<N>`, and take the line that it prints, as it is.

When this fails, push nothing more. When the writer's newest list marks a question that
decides the direction, end with "The run could not add a
question, so the direction of its proposal is not settled." Otherwise, end with "The run
pushed the proposal, but not its questions or replies. Start the run again."

## The end

When no case ended the run, end with the line that "The end" of `running-a-workflow` lists,
with "proposal" as `<output>`, and no JSON document.
