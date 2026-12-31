# Changelog

Every release of the harness, newest first, in the shape of [Keep a
Changelog](https://keepachangelog.com/en/1.1.0/). The version numbers follow [Semantic
Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- In Verify, an agent now checks each acceptance criterion with the check `Person`, on both
  tracks. It gives the criterion one line of proof, such as "4.2.0 is set in `package.json`.",
  and a criterion that is not met goes back to Build. A person judges only taste or a business
  choice. Before, a person judged each such criterion. When the agent cannot check one, the run
  stops with "The run could not prove <AC-N>." "Look at this before you accept the work" has
  only choices and risks, and no task for the person.
- In Verify, a criterion can rest on the checks of the change request, such as the jobs of the
  project's CI. `checks.cjs change-checks` waits up to 60 minutes until they ended on the
  verified commit, and the criterion gets a line such as "The checks unit and e2e passed on this
  commit." When a check failed, a criterion that states that the checks pass is not met and goes
  back to Build, and so does one with a part that only that check can run, such as an image
  build. This needs a Qory Apiary whose `GET work-item` has `change_requests`, and an
  adapter that reports the checks. Without them, the run uses another proof, or stops as before.
- A check that runs out of memory now says so: "Make the targeted command use less memory, such as
  with fewer tests at the same time, then run it again. It ran out of memory, and the system ended
  one of its processes." It is red also when the command goes on and exits 0, and it never counts
  as the failed test that a new acceptance check needs. The same holds for the change commands,
  the install and the fetch. Before, the agent saw only "Killed" or a crashed browser and looked
  for a fault in the code. When two commands run at the same time and one runs out of memory, the
  other is red too.
- Each workflow of the `software` stack that starts a reviewer and has no `review_group` lists
  its reviewers under `reviewers` in `qory-stack.yaml`. A run on a machine does nothing with
  the list. A qory without this key refuses the stack.
- In a session on a member's computer, the end check asks for each reviewer that is due: one
  that the workflow lists under `reviewers` and that reviews an output that the session stored.
  When a review is still missing at the third check, the run stops and the member reads which
  output was not reviewed, such as "The proposal was not reviewed, so the stage did not pass."
  On a machine, nothing changes.
- On a member's computer with no ffmpeg or no browser, `film`, `demo run` and `preflight` say
  what to install, such as "Install ffmpeg, restart this program, then take the work item
  again: the film needs it." When the demos need it, the run ends with that line as a point
  `run_again`, so the member reads it and runs again.
- `film steps` counts only the demo scenarios with a film. Before, it printed "Filmed 1 demo
  scenario" also when ffmpeg was missing.
- `checks.cjs hooks` takes `--inputs <file>`, which qory adds to each verb that it runs in a
  session on a member's computer.
- Mockups can be drawn on a member's computer: `pack-mockups.cjs` and `render-mockups.cjs` take
  `.qory/artifacts` when `/tmp/qory-artifacts` does not exist, and the browser is the first that
  exists of the list that the preflight uses, which now ends with Chrome and Chromium in
  `/Applications` of macOS. With none, `workflow-draw-mockups` tells the member before it draws
  the first screen.
  A run without a browser now ends with "No browser was found to draw the mockups, so the run
  pushed no mockup." Before, the scripts took only the folder and the browser of a machine.
- The skill `working-in-a-member-session` of `core` tells the main session how to run a workflow
  on a member's computer: which steps send something from it, how to find a skill or an agent
  that a text names, how to start each agent, the name of an agent in a command, who makes a
  check for an agent without `run_checks`, where to write, how long to wait and how to end.
  No workflow loads it: qory's answer names it before the workflow. On a machine, nothing
  changes.
- The checks work in a run on the computer of a member, which has no container and no `QORY_*`
  variable: they take the run and the number of the session from `qory.run_id` and
  `qory.session` of `inputs.json` in the harness home. Every other run works as before.
  Before, the checks of such a run read no work item and counted each session as the first one.
- In such a run, change commands, such as the one that adds a package, run with the member's
  rights, as the tests do. The install and the fetch run once in each session, marked in
  `.qory/runs/<run id>/` of the checkout; before, one mark in the home folder held for every
  later run. The checks take the repositories of the run from `qory.repositories` of
  `inputs.json`. On a machine, nothing changes.
- `scope --plan` takes `--clone <folder>`, the absolute path of the clone to check, so it can
  start in another folder. Then no file of the repository, such as `.tool-versions`, picks the
  `node` that runs the check. Without `--clone`, nothing changes.
- On Codex, a call that the tool guard refuses shows "Not run: denied" on the run page, with the
  reason in the transcript. It needs a Forager that reads the record `ToolDenied`. In a walled
  run on a Mac nothing changes. Before, such a call showed "No end recorded".
- A work item that no longer fits the base goes back to Build. Resolve conflicts keeps the
  base's side at those places, runs the tests again, and ends `changes-requested` with one
  `go_back` point per place, such as "This work item no longer fits main: it shows 20 orders on
  a page, and main now shows 10, so the check of AC-2 fails." qory pushes the merge, and the new
  `then` of the process moves Deliver to Build, which plans that part again. This also happens
  when both sides fit only with another build plan, or when a test is still red after two
  repairs. Only a locked check, or a test file that the base lacks, also under its old name,
  may be red then. A call that runs all tests, as on the Fast track, may be red when its output
  shows that all tests ran and that each failed one is in such a file. In another test file,
  the run takes out the cases that the work item added and that no longer fit, and puts those
  that it changed back as the base has them. Build writes them again. With another red test,
  the run takes the merge back and stops. Before, the run took the merge back and asked a
  member. It needs a Qory Apiary that lists this verdict in `inputs` with `"from": "return"`.
  - An update whose package cannot get its version on the new base goes back too, and so does a
    change that then needs the Standard track. On the Fast track, the developer may also change
    the paths of `## Track`, and each other file that the work item changed, for a repair or
    the base's side.
  - `checks.cjs fixes` prints the `go_back` points of a verdict of another process too, with
    its line "Went back: <path>". `demo check` and `step begin` do not count such a verdict as
    a return of Verify, and `implement-plan` makes no fix of its points.
  - `implement-fast-track` gives these points to the developer, as the Fast track has no plan.
    The developer makes the lost part again, also one that a point of feedback asked for.
- Build asks a member about an acceptance criterion that contradicts a newer change on the base
  branch. When a work item comes back because it no longer fits the base, the planner first
  compares the approved criteria with what the base does now. For each one that contradicts it,
  the run asks "What do you want to do with AC-2, "The page shows 20 orders"?", with the answers
  `Change AC-2, "…"`, `Keep AC-2 and change main back` and `Withdraw AC-2, "…"`, and builds
  nothing before the answer. Before, Build undid the change on the base branch and asked nobody.
  - The check of `questions` wants `Keep AC-N and change <base> back` in place of `Make it met
    another way` for such a criterion, and refuses a question with both.
  - `analyze-feedback` sorts a `Keep` pick as a `fix`, and its check fails a change of the
    criterion without the member's note. After `Withdraw`, the run asks no second question about
    the part that was built.
- Four more kinds of change can take the Fast track: `a small bug fix`, `an undo of a merged
  change`, `a tests-only change` and `a removal of unused code`.
  - A run takes only the files that the proposal lists, documents, and in a bug fix tests. A
    tests-only change takes only tests and documents. The sensitive areas stay closed, but a
    removal may take a package out of `dependencies`, with the limits of a version update on
    subfolders and vendored packages.
  - A bug fix needs a test that fails before the change. Without one, the run ends with "The
    change did not finish: no test shows the bug."
  - The new command `checks.cjs undo` writes the reverse of merged commits. A run compares the
    change with the reverse, and ends when it is more than the undo.
  - Lint, the type check, the build and the tests run before the commit. When one is red,
    nothing of the change is pushed. Then, and when the change needs more than the proposal
    states, a member can switch the work item to Standard.
  - The developer repairs its change until these checks are green, before it reports.
  - `code-reviewer` reports a change that does more than the proposal states.

  Standard stays for anything new for people, for restructuring, and for the sensitive areas,
  also when the change is small, except in a version update. Before, each of these changes took
  the Standard track.
- A version update can take the Fast track, in any language, with the small changes of tests,
  code and settings that the new versions need so that the product still does the same. The
  proposal has the new kind `a version update` and lists each file that it knows, such as
  `package.json`, `go.sum` or a `Dockerfile`. Build may also change files that the proposal
  does not list, also in a sensitive area. It runs lint, the type check, the build and the
  tests before the commit. When the update cannot be installed, fails one of these, changes
  what the product does, needs a redesign or gets another version than the proposal states,
  Build pushes nothing of the update, and a member can switch the work item to Standard.
  `code-reviewer` reports each changed line that the new versions do not need, and each test
  that checks less than before. The sensitive areas list more files, such as `composer.lock`,
  `pubspec.yaml`, `.ruby-version` and a `compose.yaml` in the top folder, for every kind of
  change. `command add` of pnpm may change `pnpm-workspace.yaml`. Before, every version update
  took the Standard track.
- Resolve conflicts runs the tests of the touched files, one test file per call, before qory
  pushes a merge: the files with a conflict, those that both sides changed and those that the
  developer changed. The locked checks of their criteria run too, and with no test from these,
  every check of the build plan. A build or test that also fails without the merge, or that
  cannot run, stops the run with "The run stopped at the tests after the merge, because
  <cause>." The developer repairs any other red one, twice at most, also in other files of the
  build plan. This also counts for a merge in the folder of another change request. With several
  merges, no check runs before each conflict is resolved. The session gets a Docker daemon for
  tests that open the app, so its run needs an image that allows Docker. Before, the run started
  every test of the project, one red test took the merge back, and a merge in another folder, or
  with no build plan, was pushed with no test.
- Build runs the tests of the files that a step changed, one test file per call, before it
  commits the step. A red one goes back to the developer, unless it fails in the same way on the
  commit before the build. Before, a step ran only the check that the build plan lists for it.
- Fix failed checks runs the tests of the files that a fix changed before it commits the fix, as
  Resolve conflicts does for a merge, also when the failed check is lint, types or the build. A
  fix that breaks a test is not pushed, and a test that also fails without the fix does not hold
  it back. When a test cannot run, or none can, the run stops with "The run stopped at the tests
  of the fix, because <cause>." The session gets a Docker daemon for tests that open the app, so
  its run needs an image that allows Docker. In its sessions, `run --start` runs a check on the
  commit before the fix, and `run targeted` with no path runs the project's `test` command in a
  folder with no `targeted` command. Before, such a fix was pushed once the failed check passed,
  with no test.
- `checks.cjs paths touched <checkout> <merge start>` prints the files that conflict and those
  that both sides changed. During a merge of the base, `run --start` runs a check on the commit
  before the merge, and `run targeted` with no path runs the project's `test` command in a
  folder with no `targeted` command. `run --folder` then also works for a change request with
  no section of commands in the build plan.
- Acceptance checks can run at the same time. Each check makes a temporary folder with a new
  name in each run, and shares no folder or file that it writes, and no port that it listens
  on, with another test file. A check that breaks this rule is a blocking finding of
  `check-reviewer`. Before, checks that used one folder with a fixed name failed when the test
  tool ran them together.
- A criterion that several steps of a demo show in parts has a link to each of these moments in
  the film, such as "Watch at 1:12" and "1:30". `demo-reviewer` names each step that shows a
  part, and `film record` and `matrix` keep them all. A step that shows the criterion whole is
  still the only link. Before, such a criterion had one link, to one part.
- Agents can move the packages of a project with eleven package managers: pnpm, npm, yarn, bun,
  uv, Poetry, Go, Cargo, Bundler, Composer and Mix. The new module `package-managers` of the
  `software` stack has the commands, and a project sets nothing for them.
  `update-<manager> <package>` moves a package, such as `update-cargo serde`, and
  `lock-<manager>` writes the lockfile after an edit of the manifest, such as `lock-npm` after
  a package that the edit adds. A project with two lockfiles in its top folder, such as
  `Gemfile.lock` and `yarn.lock`, gets the commands of both. The policy of the run must allow
  the hosts of the manager. Before, only a project that listed the module `pnpm` had such
  commands.
- `checks.cjs command <name> --in <path>` runs a change command in a subfolder of the checkout,
  such as `command lock-npm --in tools/web` for the lockfile there. The install command of
  `qory.yaml` still runs in the top folder. In a Go project that commits `vendor/`, `lock-go`
  also runs `go mod vendor`. A version update takes the Standard track in a subfolder that the
  `test` command does not reach, and in a project that commits its vendored packages. Before, a
  change command ran only in the top folder.
- A `met` row of the verification names the outside systems that a stand-in replaced in the
  demo steps that show its criterion, such as `"stand_ins": ["payment service"]`. `matrix`
  writes it, and `check verification` and the push refuse a row whose list differs. Before,
  the row did not say that its demo used a stand-in.
- A demo that uses a stand-in for an outside system, such as a payment service, says so. The
  demo author lists each such system in the new key `stand_ins` of the demo script, with the
  steps that show the stand-in or rest on its answer, and `check-reviewer` checks the list
  against the code. `demo write` refuses a script without the key, `[]` for none; a script
  that exists stays valid. In each scenario, the caption of the first step that uses the
  stand-in ends with "Stand-in, not the real payment service." When a met criterion was shown
  with a stand-in, "Look at this before you accept the work" has the line "Not tested with the
  real payment service.", one for each system. Before, a demo with a stand-in looked like one
  with the real system.
- `code-reviewer` reports a stand-in that production can reach as a blocking finding: through a
  setting that is missing or unknown, a request, a production file of the repository, or a page
  or address with no switch. `acceptance-reviewer` traces each criterion through the code for
  the real system, and one that only a stand-in meets is not met. Before, no reviewer of Build
  looked for a stand-in in production.
- A change with a screen file, such as `.html`, `.css`, `.tsx`, `.vue`, `.erb` or
  `.blade.php`, starts two more reviewers in `review-implementation`: `interface-reviewer` and
  `accessibility-reviewer` of the module `browser-screens`, with the skills
  `checking-interfaces` and `checking-accessibility`. The first compares the built screen with
  the approved mockup and the nearest existing screen, and looks for missing loading, empty
  and error states. The second checks names, labels, keyboard, focus, contrast and headings by
  WCAG 2.2 AA. A control, text or state that differs from the approved mockup is a blocking
  finding, and so is a screen on which a person cannot do what a criterion asks. A screen in a
  plain `.ts`, `.js`, `.py` or `.go` file starts neither. The `software` stack has both, and
  a change with no such file starts neither. Before, no reviewer compared the built screen
  with the mockup or checked whether a keyboard reaches it.
- `implement-plan` takes pictures of the changed pages for these two reviewers, 360, 768 and
  1280 px wide, and pushes each page as a `screenshot` of its own, such as `page-orders` with
  the note `/orders`. `film pages --due` lists the pages on the standard track too: those that
  the developer reports, then those that the demo scripts open. `film pages` takes as many as
  the time of one call allows and names the others, for the next call. A page that does not
  open gets no picture and a line with the cause, and the others get theirs. It leaves out the
  largest pictures of a page over 10 MiB, and names them. No failure of the pictures ends the
  run. The log has the pages that failed, and the changed screen files for which no report has
  a page. The older pictures are withdrawn only once each push went through. A later session
  takes new pictures after any new commit. A change with no screen file starts no app. On the
  standard track too, `film pages` now puts back each file that the app changed or added in the
  checkout and that git does not ignore.
- A page whose address alone does not show the change gets its pictures too, on both tracks,
  such as "The cart with two products". The developer names it in its report and writes
  `.demo/pages/<name>.json`, with the address and a few actions in the form of the `setup` of a
  demo. When an action fails, the developer corrects the file once. A page that no picture can
  show has a line `No picture:` in the report of the developer, and the review and the build
  report name it.
- `review-implementation` and the review of Verify open only pictures of the change as it is.
  When a changed page has no such picture, the last message of `review-implementation` has the
  line "Nobody looked at the layout of /orders and /settings: the run has no picture of them."
  With a reason, the line is "Nobody looked at the layout of this page. /settings: the page
  showed an error (500)."
- The build report has a section `## Changed pages with no picture` when a changed page lacks
  one, with the reason, such as `- /settings: the page showed an error (500)`. The walkthrough
  of Verify reads it, so that a person can hear of it before they accept the work.
- A comment on a spot reaches the agents with that spot, and gets one reply. A note with the new
  members `comment` and `on` can be on a screen, an element of a screen, a sentence or a
  criterion, and on an output with a name of its own. `feedback open` prints its review comment
  and its spot, and the change of each of its points names the spot. `checks.cjs feedback
  replies` prints each open review comment with no point left to build, and its outcome.
  `analyze-feedback`, `implement-plan` and `implement-fast-track` write these replies at their
  end. A refused push of the replies is tried once more, and never ends the run. Before, such a
  comment got no reply after Shape. With a Qory Apiary that sends neither member, nothing
  changes.
- The check of `review-comments` takes `element`, `quote` and `criterion` in `on`, and a comment
  of up to 4,000 characters.
- A comment can be on one file of an output, such as one picture: `on` takes `file`, its name of
  1 to 255 characters on one line, never beside `screen`, `quote` or `criterion`. `feedback open`
  prints the name in the spot, and `analyze-feedback` pulls that version, so that the agent that
  sorts the comment opens the file.
- An `answer` with a `comment`, a member's comment or reply on an output, counts as a note for a
  step of the build ledger, unless the workflow's skill has the line "Review comments: read.",
  as the skills of Shape have. A new comment then runs the step again.
- The evidence of a failed demo has a new optional field, `cause`: why the step failed, for the
  one who repairs it. The demo reviewer writes it on a line "Cause:", and a run that failed
  with no review stores its output there. `demo check` prints the whole cause, with the path
  of the evidence, to the author of the demo script, and for a fault of the product to the
  developer. Evidence with no `cause` stays valid.
- An acceptance criterion with the check `Tests` shows the result that its check measured, how
  it was checked, and a picture when the check opens a screen, also when it is not met. In
  Verify, a check writes the result to `<ac-N>.txt` and a picture to `<ac-N>-<n>.png` in the
  folder `QORY_STEP_OUTPUT`. `matrix` puts the result and the check's `observed` line on two
  lines of the evidence. Verify pushes the pictures, at most 10, as the screenshot `checks`,
  and the rows name them as proof. `observed` is now how the check tests the criterion, never
  a result, and the review of the checks refuses a result that is typed in. A check that was
  locked before writes no result, so its criterion shows the same text as before, until the
  check is written again.
- A person gets a short list of what to look at before they accept the work: at most 5
  sentences on a choice that they may want otherwise, a part that was left out or not tested,
  or a risk. The two agents of the walkthrough write and review them. `checks.cjs look-at`
  checks their count and length and looks for secrets, and puts them into the verification as
  `look_at`, which Verify then stores a second time. When that fails, the first version stands,
  and the run ends with "What to look at was not stored: <reason>." The list needs a Qory
  Apiary and a qory that take `look_at`, such as qory `aec3f351`: an older one refuses the
  second version.
- What the viewer sees in a step of a demo scenario can have 1000 characters, not 500, and a
  step of a demo script 20 actions, not 10. The check of the demo scenarios finds a longer
  text, and an Action over 500 characters, in Shape. Before, such a text ended Build when the
  demo script was written.
- A demo script can scroll to an element, also inside a dialog, with the action
  `{"do": "scroll", "target": "<target>"}`. The review of a script accepts a `scroll` or a
  `wait` that only shows a part of the expected result. Before, no picture had what is
  further down the page.
- `film frames` also takes a picture just before each click, scroll and open of a step, except
  its first action, so the demo reviewer sees a result that the next action hides. The film
  shows the page there 0.16 s longer. A part of the expected result counts when any picture of
  the step shows it, in the order of the result. The picture at the start counts only for what
  shows before the first action. Before, the reviewer saw only the start and the end of a
  step, and a step with two results failed.
- Build checks the frames of each demo script that it writes or corrects, as Verify checks those
  of the film. `demo run` leaves the frames of each step in `.demo/<scenario>-frames/`, with no
  film and no ffmpeg, and `demo-reviewer` compares them with the scenario. A fault of the
  script goes to the demo author before the script is pushed, so it uses up none of the 2
  corrections of the run. A defect of the app goes to the developer as a new pass of the planned
  change. Until such a pass repairs it, the change counts as not built, also in the next run, and
  `checks.cjs resume` prints the defect.
  Before, `demo run` proved only that each action works, and each script whose frames did not
  show the result cost a filming and one more Build.
- At the end of Build, each demo script plays again when the code changed after its last run, and
  `demo-reviewer` checks the frames. A demo that fails is repaired once in the same Build: the
  demo author corrects the script, or the developer repairs the app. Before, such a demo first
  failed in Verify, which sent the work item back.
- A demo that still fails at the end of Build does not end Build: Verify films the script that
  was pushed. This holds for a script that cannot be corrected, for a repair of the app after
  which only the demo is red, and for an app that did not start for the demo.
- The demo author names a button or link by its words, or by an attribute such as `aria-label`,
  and never by its place in the page. Before, a new button could take the click of an older demo.
- `demo-reviewer` gives the cause of each failed step, not only of the first, and the demo
  author gets the finding of each. A correction of a demo script may add more than one `wait`
  or `scroll`. The demo author knows that a page stays scrolled from one step to the next.
- `scope` and `freeze` take a new pass of a planned change after later ones are built in the
  same session. Before, they refused the commits of the later ones.
- `checks.cjs run targeted --row <n>` runs only the n-th `targeted` row of `## Commands`, with
  no path, and prints the row's command. On the fast track it counts the rows of the approved
  proposal. The tool guard takes it as any `run targeted`. `fix-failed-checks` uses it to run
  only the commands of the failed job, also those inside a script. Before, it ran every test
  command of the build plan, and a slow suite that the job does not run used up the time.
- A run that repairs failed checks uses the end of the failed job's log, when the note of the
  failed checks has `failed_checks`. `checks.cjs logs` prints the work item without the logs
  and writes each log to `.reports/failed-checks/<n>.log`. The run then runs the test files
  that a log names. A test that failed there and passes here can depend on timing or order: the
  developer makes it fail on purpose before the repair. After a repair, these files must pass
  ten times. Before, such a test had
  no name in the run, and the check stayed red. Without `failed_checks`, nothing changes.
- One list says what a demo can do and show: the descriptions in the action schema of the demo
  surface. `checks.cjs demo surface` prints them under "What a demo can show:", and the run
  gives these lines to the scenario writer and reviewer, the demo author and the verification
  reviewer. A scenario has only steps and results that the lines allow, and a test shows the
  rest of a criterion. Another system shows only as a stand-in inside the app, which the
  Starting state and the step name, and which the build plan plans. In Verify, a part of a
  criterion that no picture shows, or that needs a state which no action in the app reaches, is
  met when a test asserts it. Before, a scenario could ask for the title of the browser tab or
  the page source, and Build or Verify failed.
- A demo script can set the width of the window with the action
  `{"do": "resize", "width": 390}`, from 320 to 1280 px. The width stays until the next
  `resize`, and each scenario starts at 1280. In the film, a narrow page keeps its shape, in
  the middle, with black bars at its sides. Before, no action set the width, so the author of
  a demo script reported `blocked` for such a step and the run ended.
- A demo script can close the browser and open it again with the action `{"do": "reopen"}`.
  The cookies that end with the browser and `sessionStorage` are gone, the other cookies,
  `localStorage` and the width stay, and the page is empty. Pages outside the app stay
  blocked, and the film goes on.
- An acceptance check must stay green while the code stays the same.
  `writing-acceptance-checks` tells the writer to use a fixed date and stored answers, and to
  compare with a fixed past day when a criterion asks for something live, such as the newest
  release of a package. A check whose result can change with no change to the code is a
  blocking finding of `checking-acceptance-checks`, and for a locked check also of
  `checking-tests`, so that the next Build writes it again.
- `write-acceptance-checks` gives `step begin checks` one more file: the causes of the run and
  the version of each return of the work item. Before, a new finding on a locked check, or a
  second return with the same finding, did not run the step again when the criteria and the
  build plan were the same.
- When a blocking review finding asks to write a locked check again, the developer or the
  debugger reports `Blocked: needs the acceptance checks written again`, and Build starts
  again, so that the check writer gets the finding. Before, the step asked for a change to
  the build plan, which cannot change a locked check. The point of `checks.cjs go-back` for
  this and for lost acceptance checks is "The acceptance checks must be written again."
- In the step `checks`, the check writer may write a kept check again when a blocking finding
  of `check-reviewer` is about it: `step end checks` records each criterion with a check in
  the finding's `file` as a cause of the run. Before, the tool guard and `lock` refused the
  change, so the run could not settle the finding.
- An acceptance check hardcodes no value that has a source in the project, such as a version
  in a manifest: it reads the value from there. The value that the work must reach stands
  once in the check, so the check still fails before the work. A hardcoded value is a
  non-blocking finding, and a check that cannot fail before the work is a blocking one.
- Each stack lists in `allowed_skills` of `qory-stack.yaml` the skills that its runs may
  load: for `core` and `software` the skills that their Claude settings allow, and for
  `authoring` the skills that it ships: `simple-communication`, `writing-agents` and
  `writing-skills`. `scripts/check.sh` fails on a name that no module of the stack ships,
  and on a shipped skill that the list leaves out.
- Verify shows each criterion with its proof. A row of the verification of the software
  factory may have `proof`, a list of `{type, file}`: a file of a version of that artifact
  type on the verified commit. A row has `proof`, `evidence`, or both. For a criterion with
  a demo check, the proof is the film of its scenario, or for pictures the last reached
  picture. The verification schema is qory's, with the states `met`, `not_met` and `person`
  and the optional `sensitive_areas`. A push refuses `proof` on a row whose criterion has
  neither a demo check nor the check `Person`, and on a row that is not met unless it is the
  proof of its failed demo.
- The verification lists the sensitive areas that the change touches, on every track.
  `matrix` matches each file that differs between the tree of `qory.branch_base` and HEAD,
  in the working folder and in each folder of `qory.change_requests` as `<name>: <path>`,
  both paths of a rename, against the sensitive areas of `short-path.json` with
  `add_sensitive_areas` and `remove_sensitive_areas` of `qory.yaml`. After a merge of the
  base with conflicts, the base is the head of the merged base. It writes
  `sensitive_areas`, a list of `{area, files}`, to the verification and its record, and none
  when no area is touched. With no `qory.branch_base`, or a checkout that lacks the base, it
  writes nothing, and the session stops the run with "The run could not list the sensitive
  areas of the change." The check of a verification refuses `sensitive_areas` other than
  the record's.
- A criterion may have the check `Person`: one that no test or film can decide, which a
  member judges at the gate. `matrix` writes it with the state `person`, which blocks
  nothing and sends nothing back to Build. Its proof is the film, else each reached picture,
  of each scenario of the approved demo scenarios whose `Shows:` line lists it; with none,
  its evidence is "No picture or film shows it." The last line of `matrix` counts these
  rows: "3 met, 0 not met, 1 for a person to judge at <commit>." A scenario may list a
  `Person` criterion on its `Shows:` line, and a changed or removed one changes that
  scenario. The deliverable of the build plan that builds it lists it, in a row of any
  check, and it gets no check: the acceptance lock has none of it. Once the criteria are
  locked, no run moves a check to or from `Person`, not even for a ticked or answered
  criterion, and a fix point of a comment adds no `Person` criterion. The check of a
  verification refuses another state for it, and the state `person` for any other criterion.
  The push check of a verification reads `demo-scenarios` too, and judges the proof of a
  `Person` row again. The reviews of Shape flag `Person` on a criterion that a test or a
  film can decide. The Verify stage and the README say a criterion is Met, Not met, or yours
  to judge.
- A fast-track proposal comes with its acceptance criteria. Explore writes
  `acceptance-criteria.json` beside the proposal, with the check `Demo: <page>` when the
  app has a `serve` command and an address, else `Person`, and has the spec review check
  it. Verify judges them: the pictures of the changed pages that Build took, of the whole
  change, are the proof of a Demo criterion, and a Person criterion shows them too. They
  count only as the version that the newest done Build step of the verified commit that
  took pictures lists as pushed; with none, a Demo criterion is not met, "No picture shows
  it.", and goes back to Build. The push check refuses a Person row without them.
- On the fast track, the acceptance checks of the `Tests` criteria follow the approved
  proposal when the work item has no build plan. Its `## Commands` may have a `targeted`
  row, checked as a build plan's is. `write-acceptance-checks` writes each check at a new
  path that a `targeted` row matches, and the lock records no build plan: its step manifest
  comes from the proposal's commands, and the push check of the lock reads the proposal.
  `scope checks`, `freeze checks` and `scope --plan` take those paths only in a run of
  `write-acceptance-checks`, each a new regular file outside the sensitive areas, and
  `changes` keeps the lock in a later round. `run targeted`
  runs a path with the proposal's `targeted` row, and with no path the `test` command of
  `qory.yaml` as before. The proof of the fast track leaves out each file that the change
  adds with the path and the bytes of a check of the lock that qory pulled, but for the
  sensitive areas. `implement-fast-track` gives the developer the paths of the locked
  checks, with "Change no locked check.", and runs `run locked` before `freeze`: a red
  check fails the step.
- Verify works with no acceptance lock when no criterion has the check `Tests`:
  `matrix --no-lock` reads the approved criteria of the launch snapshot, and Verify and its
  review need no step results. With a `Tests` criterion, `matrix --no-lock` asks for the
  lock's version. A fast-track work item with no criteria, from before Explore wrote them,
  gets the empty verification of a work item with no criteria.
- Each check of the acceptance lock has `observed`: one sentence, written when the check is
  locked, of what the passing check shows, such as "An order export has one row per
  order." `lock` locks nothing for a check with none, and a changed line needs the check
  review. The verification shows the line as the evidence of a met criterion with the check
  `Tests`.

- `software-factory` sets `read_denied_commands` in `qory-module.yaml`: the commands that
  a read run may not run, such as `rm`, `git push`, `git -C`, `curl` and `npm`. qory denies
  them in the settings of a walled read run on Codex and on Claude Code.
  `docs/read-access.md` lists what still gets through.
- The agent's checks find the packages that the install command of `qory.yaml` installs.
  The verb `run` runs `qory.install` of `inputs.json` once per session, at the top of the
  checkout, with the time limit of the full suite, before the first check of any kind and
  before the fetch commands. An empty or absent `qory.install` runs nothing. A failed
  install ends the run with the point "The install command in qory.yaml failed." Before, only the setup container ran the install command, so packages that it
  installed outside the working folder were missing in the agent's container.
- Each demo film of the software factory shows a cursor, and at each click a ring that
  spreads and fades, drawn into the page while the film records. The ring has the colour of
  `highlight` in the run's inputs, which Qory Apiary sets, and else `oklch(62% 0.15 70)`.
  The acceptance lock writes the colour into the command of the step `film`, as `film steps
  --highlight '<colour>'`; a colour longer than 64 characters, with a character other than a
  letter, a digit, a space and `# % . , ( ) / -`, or with `-` first gives the default. The
  pictures of steps and pages show neither mark. In a film, each click waits 250 ms after its ring starts, so
  the ring shows also when the click opens another page.
- The `images` plugin of the software factory offers the change command `image`, which
  writes a resized copy of a PNG, JPEG, WebP or GIF image of the checkout with ffmpeg:
  `checks.cjs command image logo.png logo-small.webp 200 50`. Its script refuses a path
  outside the checkout, a link, a path with a newline, a path in `.git`, an output in
  `.qory/` or in a path that git ignores, another format such as SVG, and a size that is no
  whole number from 1 to 16383. WebP needs an ffmpeg with the `libwebp` encoder.
- The `command` of a row of `change-commands.json` may have `{module}`, which the verb
  `command` fills with the folder of the module, so a row runs a script that its module
  ships. A row with an empty `when` applies to every checkout.
- The verb `commands` lists the change commands that the modules offer for the checkout,
  one line `change | <name> | <command> | module: <name>` each, after the check commands,
  so the planner sees them.
- A module adds a language to the proofs of "a comment", "a text value in a code file" and
  "a look-only change" with one file: `parsers/<id>.cjs` at the top of its folder, which
  names its file extensions, modes, the parser packages or the interpreter that it needs,
  and its call table in `kind_data`. `software-factory` ships the plugins of TypeScript and
  JavaScript, SQL, HTML, CSS and SCSS, design tokens, shell and Python, with the same dumps
  as before. A plugin loads only from a folder whose hash core's `trusted-checks.json` lists,
  so a module of a repository adds none. Two plugins that claim one extension stop the
  checks with exit 3. The proof runs `/bin/bash`, and the first `python3` on the `PATH`, only
  when its real file and each folder above it belong to root and no group or other user can
  write them; else the check stops with exit 3.
- A change of comments alone in a Go, Rust, Java, C#, Ruby, PHP, Kotlin or Swift file passes
  the proof of "a comment". The parser plugin `lexer` reads each language of `grammars.json`
  in `qory.code_grammars`, so a grammar that qory adds needs no change in the harness when the
  comments of its language start with `//`, `/*` or `#`. A comment that a known tool reads
  counts as code, such as `//go:build`, `// Output:`, a Rust doc comment with a code block,
  `# frozen_string_literal:` or a PHP tag such as `@dataProvider`. A file that does not fit
  its grammar fails.
- The proofs load the parser packages from `qory.parsers_path` of `inputs.json` of the
  harness home, not from a fixed path. Without that member, the finding is "Propose the
  standard track: the parsers are not installed."
- The proof of "a text that the product shows" reads translation files in the formats
  `gettext`, `properties`, `android-xml` and `yaml` besides JSON. A file pattern of the kind
  may name its format, and `short-path.json` reads `**/<lang>/LC_MESSAGES/*.po` as gettext.
  Properties, Android XML and YAML files are read once a module adds a pattern with their
  format to `short-path.json`. A YAML file has one document, with a mapping at the top and no
  custom tag, and its proof needs the package `yaml` in `qory.parsers_path`. A module adds a
  format with one file, `text-formats/<id>.cjs`, under the trust hash. JSON is such a file
  too, so with no harness home no format is read.
- A module adds a demo surface with the member `demo_surface` of its `surface-rules.json`:
  the surface, the skill of the demo author, how the app is reached (`address.kind` `url`,
  `none` or `pattern`), the schema of one action and the replay program, a file of the
  module's folder `replay`, whose hash core's `trusted-checks.json` lists. The demo surface
  counts only when that list has the hash of the module's folder too, so a module of the
  workspace cannot set one. `browser-screens` has the browser one. The schema of `demo-script` takes the actions of the demo surface,
  and `preflight`, `demo run` and `film` start its replay program. `demo surface` prints it.
  Two modules with one stop the checks with exit 3.
- A module adds a Result format with one file: `result-readers/<format>.cjs` at the top of
  its folder, beside `check-commands.json`. `software-factory` ships the readers of `junit`,
  `gotest` (`go test -json`), `libtest` (the text of `cargo test`), `tap` (TAP 13 and 14)
  and `trx` (`dotnet test --logger trx`). The schemas of `check-commands.json` and of the
  lock take any format name, and the build plan check, `check-commands.json`, the lock and
  the run check that a composed module reads it: the finding lists the formats that the
  modules read. Two modules that ship one format stop the run with exit 3. A reader loads
  only from a folder whose hash core's `trusted-checks.json` lists, so a module of a
  repository adds none. JUnit is such a reader too, so with no harness home no format is
  read.
- A targeted row of `check-commands.json` and of the build plan's `## Commands` has a
  rerun template: `rerun`, and the column `Rerun` after `Result format`, a command or
  `none`. Each failed test runs once more alone with the template, filled with its `{file}`,
  `{classname}` and `{name}` as arguments of the shell, under the limits of the reruns by
  file. A planner writes the column in every `## Commands` table of a build plan and a
  proposal; a table without it reads as `Rerun` `none` in each row, and `implement-plan` may
  add the column with `none` to such a build plan.
- A check whose output says that a variable is not set runs once more, on the start commit:
  `run <kind> --start` runs it in a copy of the checkout outside the working folder, with the
  files that git ignores, and removes the copy. When it is red there too for the same
  variables, Implement plan and the fast track end the step with one `run_again` point whose
  member `variables` has the names, which `report-build --variables <names>` writes, such as
  "SITE_URL is not set.". The session commits the change and reverts it with
  `revert-attempt --base`, and the next run does the step again as its next pass, from the
  pushed commits. The developer runs such a check no more, and no agent takes a value from
  `.env.example` or guesses one.
- `check points` accepts the member `variables` on a `run_again` point only: 1 to 32
  different names of at most 128 letters, digits and `_`, not first a digit.
- Demos are filmed in a step of Verify. With demo scenarios and a `serve` row, the lock adds
  the step `film`, which films each demo script against the app that qory started. Record
  demos reviews that film and starts no app. A scenario with pictures whose step a picture
  cannot show gets the film of the step. A demo script lists the variables it types in
  `variables`, and the step gets those run variables.
- Implement plan gets a Docker daemon, so a project that starts with `docker compose up`
  runs in its sessions. Its run needs an image that allows Docker.
- The `docker-compose` plugin of the software factory has an image resolver,
  `resolve-images.cjs`. It lists the images of a compose file or a top-level `Dockerfile` in
  `images.json`, and the names it cannot resolve in `skipped.json`. Its `app-images.json`
  gives the resolver's command and the files it reads.
- Locked checks reach the app at `QORY_APP_ADDRESS`. When the build plan has a `serve` row,
  the lock writes `start` to the step manifest: the serve command, the port of the App
  address and the targeted-check limit, so qory starts the app before the checks in Verify.
  In a session with a Docker daemon, `run targeted` and `run locked` start
  the app, or use the one that answers at the App address, set `QORY_APP_ADDRESS` to
  `http://<host>:<port>/` and stop the app after. An app that does not start runs no check,
  and `run` exits 3 with the cause. A session with no daemon starts no app: a check that
  opens it fails when the checks are frozen, and only Verify proves it.
- In Verify, a pass whose app did not start shows each locked check red with the start's
  cause, and `matrix` gives that cause as the reason a criterion is not verified.
- The build plan has a `serve` row when a check opens the running app, and a check reads
  the app's address from `QORY_APP_ADDRESS`. The Playwright and Vitest notes say where.
- The lock writes `start.resolve` to the step manifest: the image resolver of the one
  module whose `app-images.json` names a file at the top folder of the lock's commit, when
  the build plan has a `serve` row. Two such modules stop the lock. `lock --verify` checks
  it, also in Verify.
- The software factory's `process.yaml` has `type_settings`: the type settings of each
  session need `full_suite`, true or false.
- `checks.cjs notes` adds the notes of the enrich hooks of the run to an agent's start,
  after its role notes: the text of each file that `qory.hook_notes` of `inputs.json`
  lists. An empty file adds nothing.
- The `software` stack declares hook points: `after-plan`, `after-checks-locked`,
  `after-implementation-round`, `after-review-round`, `after-small-change` and
  `after-verify` for `check`, `review` and `enrich` hooks, and `before-matrix` for `check`
  and `enrich` hooks. `extending.hooks` sets 3 hooks per point, 10 per workflow and 10
  minutes each.
- The `software` stack declares two hook points inside a session for `check` and `enrich`
  hooks: `after-code-map` in `plan-implementation` and `after-deliverable` in
  `implement-plan`. `checks.cjs hooks <point>` runs the hooks of a point and records each in
  `.reports/hooks-<session>.json`. The end check fails a session that reached such a point
  with no record of its hooks.
- `analyze-feedback` picks the stage where a work item taken in from a change request
  starts, as `start_stage.picked_by` of Deliver sets. With no stage in `work-item show` and
  a `change-description` of Qory Apiary in the artifacts, the triager reads that
  description, the notes of the take in and the diff, and the run sends its pick and one
  reason with `qory run verdict passed --stage <id> --stage-reason "<reason>"`. With no
  pick, the run escalates with "The run could not pick where the work starts." The notes
  count as sorted: each change that they ask for is a fix at the stage that makes the
  change, and elsewhere they have no point. `checks.cjs stage-ids` prints the stages of
  `start_stage.from`, and `feedback open` reads notes of the kinds `comment` and `take_in`.
- While a work item from a change request has no acceptance criteria, no request in its
  feedback is a change of a criterion. Criteria of a cancelled run count as none, unless a
  gate approved them; withdrawn criteria count.
- Shape runs on a work item taken in from a change request. With no proposal, it writes
  one from the change description, the notes of the take in and the code of the change
  request, always on the Standard track. A later run of Shape updates that proposal only
  where feedback changes it. `checks.cjs shape-proposal` prints which. The proposal, the
  spec and the criteria cover the whole change, and state no part of it as done. Shape may
  output a `proposal`, the summary and the descriptions of the template, Shape and Build
  cover such a work item, and Verify's description is shorter. The end check asks for a
  track only in the verdict of `analyze-request`, because the gate of Shape offers none.
- `end --offline` takes a version that Qory Apiary wrote, with a `writer` of the kind
  `apiary`.
- Build runs on a work item taken in from a change request that has no acceptance criteria.
  `plan-implementation` plans from the change description, the `fix` points of its feedback
  and the code of the change request: each Criteria cell is `none`, and the plan has no
  deliverable when the code already does what was asked. `write-acceptance-checks` writes
  no check, no screen change needs a demo criterion, and the acceptance reviewer judges the
  change against the description and the points. The build report says "No acceptance
  checks: the work item has no acceptance criteria." Any other work item with no criteria
  still stops.
- On a work item taken in from a change request, Build writes no pull request and records no
  criterion as already met. The scope of each step but `checks` also has the files of the
  change request, up to where Build's first step started, also with no build plan; the
  developer and the debugger of a fix get them as "Also in the Files:". The revert of a
  fast-track attempt takes the working folder back to where the attempt began, not to the
  branch cut.
- Verify runs on a work item taken in from a change request that has no acceptance criteria,
  also as its first stage. `matrix --no-criteria` writes a verification with an empty matrix
  and no `criteria_version`, and the reviewers of the verification read no criteria and no
  lock. The walkthrough has `## What was asked` in place of `## Criteria`: each part of the
  change description and each `fix` point, with the lines that show it. On any work item
  taken in from a change request, `files` takes the change from `qory.branch_base` to HEAD,
  as Build writes no pull request, and a skip mark of the person is no finding of
  `tamper-reviewer`.
- In the folder of a named change request, `scope --plan --folder <name>` allows the files
  of that change request and the conflicts of the merge of its base, the check of a fix of
  `resolve-conflicts` and `fix-failed-checks` there.
- With no build plan, `run lint`, `run types` and `run build` run the commands of
  `qory.yaml`, and `run targeted` its `test` command, as on the fast track. So
  `fix-failed-checks` and `resolve-conflicts` work on a work item with no build plan.
- The processes Resolve conflicts and Fix failed checks in `process.yaml`, in the order of
  their lanes (1240 (a)): Deliver, Resolve conflicts, Analyze feedback and Fix failed
  checks. Each has one stage with one workflow, no loop, the gate `none` and
  `shared_run: true`, and starts at most 2 times before a member is asked. Resolve conflicts
  starts on the event `change.conflicted` and Fix failed checks on `change.checks_failed`,
  each also from the menu.
  The stack `software` declares both workflows, and the settings allow their skills. The
  registry lists both under the new member `writes_in_any_stage`, the workflows whose session
  writes in any stage, which the end check of uncommitted changes reads.
- The workflow `fix-failed-checks`, in the skill `workflow-fix-failed-checks`: when the
  checks of an open change request fail, it fixes them in the change. It takes the failed
  checks from the newest `change.checks_failed` note, while its `event.key` is the head
  commit of the change, as checks of the working folder: no note names its change request
  yet. A note of an older head is no work: the new head gets its own checks. It finds the
  command of each in the repository, and runs it with the checks script. The developer
  makes one fix of each, inside what the approved plan allows. A check that it cannot fix or
  run ends with a point for a member, with its name, never with `passed`. A merge of the
  base in progress, and a run with no open note, start no agent and end with a point.
- The workflow `resolve-conflicts`, in the skill `workflow-resolve-conflicts`: when qory's
  merge of the base has conflicts, the developer resolves them once, and the session runs
  the build and the tests of the plan. qory commits the merge. A merge that the run cannot
  resolve is taken back, so qory pushes nothing more of it. In the folder of another change
  request, the developer may change the files that conflict, and no check
  runs there yet. There and on the fast track, the session finds each other file that the
  developer changed. With no merge of the base in progress and none that qory left, the run
  passes with "The base merged with no conflict."
  - `scope`, `freeze`, `prove` and the scan for keys read `qory.merge_start` and
    `qory.unfinished_merge_commits`, and take only the resolution as the change while that
    merge is in progress.
  - `run targeted` with no path runs the `test` command of `qory.yaml` on the fast track,
    with the limit `full_suite`, and its exit status is the result. The developer runs it
    only when the session gives it that call, so the fast track of Deliver runs as before.
- `checks.cjs feedback build` prints "Build: needed" when Build has work to do after
  `analyze-feedback`, else "Build: not needed". Build has work for a fix with no done row in
  the build ledger, a criterion change with no version, and a version that a criterion
  change made with no `passed` of `review-implementation` after it.
- `versions.cjs time <type> <N>` prints the time of a version, and `versions.cjs time` the
  largest `at` of `index.json`, of any type. A session takes the time from there, in place
  of a pattern on the one long line of `index.json`, which don't-ask mode can deny.
- `simple-communication` asks three questions before a sentence stays: does it need saying,
  is it said elsewhere, would the reader understand it anyway. Its length table gets a row
  for skill and agent instructions (1256 (a)).
- `.github/workflows/check.yml` runs the check writer tests of qory's main against the
  pull request, so a skill that types a checks script command that qory's rules deny
  fails the check before it merges.
- `implement-plan` builds each step in its folder of the run: a deliverable in the folder of
  its Files cell, a fix in the folder of its finding's file, else in the working folder.
  `step begin`, `step end`, `scope`, `freeze`, `run lint`, `run types`, `run build` and `run
  targeted` get `--folder <name>`, the developer and the debugger get the line `Folder:`,
  and the git commands of the step, a restore of a screen file included, run in that folder.
  A fix there has the check paths of that folder's rows. A fix that needs a file of another
  folder stops on the build plan, and the planner gets the folders of the run and their
  module lines. A run with one folder is unchanged.
- The build report and `pull-request.json` cover every folder of the run. `steps` lists the
  commits of each folder with a row of the build ledger, from its own checkout, and an entry
  of another folder has `folder`, its name. The summary adds `Commit in <name>: <commit>.`
  for each such folder, and the table of steps gets a column `Folder`, empty for the working
  folder. A run with one folder reads as before.
- `command` takes `--folder <name>` and runs the change command in that folder of the run,
  with its settings, so a developer of a step there can add a package.
- `implement-plan` sends a finding in the folder of a change request that only this run has
  to a member: no step can fix it there, so the step ends failed with "Build can't fix
  <file>: this run can only read its change request.", and a blocking one ends the run with
  that point, whose fix is "Fix it in that change request."
- An acceptance check can live in another folder of the run: the folder of a change request
  that every run of the work item has. A check whose Check cell is `<name>: <path>` is
  written and committed in that folder, and the lock records it with `repository` set to the
  folder's name, the command of its row of `## Commands in <name>`, and the folder's head as
  its base in the step manifest. The Files of that folder's rows stay in that folder. `run
  locked` runs the check there, the second run puts its folder back from that base, the tool
  guard holds the file, and the push check reads it at `.qory/change-requests/<name>/` of
  the clone, by the name that the copy of `inputs.json` lists. `lock` and `lock --verify`
  stop on a folder that only this run has, a folder that the run lacks, a name that is also
  the path of a repository of the run, and a repository path that the run has only as
  folders. `lock --verify` also stops on a base of such a folder that lacks its locked
  check. The step manifest gives the check the targeted-check limit of its folder, and that
  folder's install takes the `install_command` and the full-suite limit of its entry. The
  writer runs such a check with `run targeted <path>... --inputs <path> --folder <name>`,
  and the workflow scopes, lists and freezes the checks of each folder, each call with
  `--folder <name>` last and each git command with `git -C .qory/change-requests/<name>`,
  the forms that qory allows. In a run with one folder, `lock` stops on an unknown
  `repository` with "Remove `repository` from check <n> of acceptance-lock.json.", as
  before. `lock --verify` of a stored lock with the check of a folder that such a run lacks
  says "Lock the checks again."
- Verify's walkthrough covers every folder of the run. `files` also lists the change of each
  other folder of `qory.change_requests`, from the `branch_base` of its entry to its HEAD,
  each file as `<name>: <path>`, with a member `folders` in `.reports/changed-files.json`.
  `diff --from <commit> --folder <name>` writes the diff of such a folder, and Verify passes
  each diff to the writer and the reviewer of the walkthrough. `check walkthrough` reads a
  source `` `<name>: <path>:<line>` `` at the end of a file line as a `path:line`. A run
  with one folder is unchanged.
- A build plan can plan a change in another folder of the run: the folder of a change
  request that every run of the work item has. Its Files and Check write a path there as
  `<name>: <path>`, one folder per deliverable, and the plan has a section `## Commands in
  <name>` with the table of `## Commands` for that folder, `full` included. `check
  build-plan` reports a name that is no such folder, a deliverable in two folders, a folder
  with no such section and a section of no folder. A
  built row of a folder that the run lacks stays as it is. In a run with one folder, a name
  before a path breaks the form of a Files or Check cell of a row that is not built, and a
  changed file of the fast track with a name is no folder of the run. Without `--folder`,
  `scope` and `freeze` take only the paths of the working folder. `checks.cjs commands
  --folder <name>` prints the module lines of that folder, with the picks of that folder's
  `qory.yaml`, which qory writes in its entry of `change_requests` as `harness_extensions`,
  and `plan-implementation` gives the code explorer and the planner a line "Folders:" and
  those module lines. With that line, both read and search the files of each folder on it,
  and the explorer writes such a file as `<name>: <path>`.
- `scope`, `freeze`, `revert-attempt` and `probe` take `--folder <name>` with `--inputs`,
  for a folder of `qory.change_requests` other than the working folder. `scope` and `freeze`
  judge that folder's changes and commits by the Files of its rows of the build plan, or by
  the proof on the fast track; `revert-attempt` restores where the attempt began in it, and
  `probe` copies its frozen commit. In a session the verb runs in the folder's checkout, and
  exits 3 when it is gone; qory's scope check of the folder runs it in its clone. A run with
  one folder is unchanged.
- The build ledger keeps the folder of each step. `step begin` and `step end` take `--folder
  <name>` for a folder of the run other than the working folder; its row has `folder`,
  starts on the head of that folder, and replays when that folder still has its commit. A
  revert takes back the steps of its folder, and counts by the head of that folder, also for
  `feedback points`, `changes`, the build report and the rewrites of a lock. A folder of a
  named change request takes steps too. At the end of the step `checks`, a changed file of
  any folder of the run that no report of the writer lists is a finding, as `<name>:
  <path>`. `built` reads the first step of each folder against the commit that
  `qory.review_session` gives that folder, so a session whose steps changed another folder
  gets its review. `revert-attempt --due` reads the newest step of the fast track and the
  reverts of its folder, so after a switch to Standard, `plan-implementation` reverts the
  attempt in the working folder and then in each folder of the run. A step with no folder is
  of the working folder.
- After a switch to Standard, `revert-attempt` takes a folder of a change request back to
  the `base` of the attempt's first row in that folder, not to its `branch_base`, so the
  commits of the change request stay; a folder where the attempt made no commit stays as it
  is, and a base that is no ancestor of the folder's head is refused. The working folder
  goes back to `branch_base`, as before. The scope check of the revert's commit takes the
  same tree, with the same refusal. The steps `small-change` and `fix:p<N>` of the fast
  track, which have no folder, keep in `folder_bases` where they began in each other folder
  where they committed, also when they fail; the check of the build ledger allows
  `folder_bases` only on such a row, and lets its `step end` only drop an entry.
- The fast track can change files in another folder of the run. A changed file of
  `## Track` is `<name>: <path>`, and `check proposal` reports a name that is no folder of a
  change request that every run of the work item has, nor the path of a further repository
  of the run. Each such folder has a section `## Commands in <name>` after `## Commands`,
  checked as `## Commands` is, and `check proposal` reports a missing section and one of no
  such folder. `analyze-request` gives the code explorer, the proposal writer and the
  proposal reviewer the line `Folders:` and the module lines of each such folder.
  `implement-fast-track` makes the change there, runs `run lint`, `run build` and `freeze`
  with `--folder <name>` for each such folder, and takes the pictures of the first folder
  with a screen file, with `film pages --folder <name>`, with the paths of each other folder
  as `<name>: <path>` for `screens`. `prove`, `report-build --fast` and the check of
  `pull-request` prove each one besides the working folder, and a folder with no commit
  passes while another one has a commit. The developer and the reviewer of the fast track
  read such a file in that folder. A run with one folder is unchanged.
- `run targeted`, `run lint`, `run types` and `run build` take `--folder <name>` with
  `--inputs`: the kind runs the row of `## Commands in <name>` of the build plan in that
  folder's checkout, within the `command_limits_minutes` of that folder's entry, and its
  record has `folder`. `probe --folder` takes its targeted row from that section, and the
  time limit of the folder's entry. A run with one folder is unchanged.
- `running-a-software-workflow` has a section "Folders of a run" with the rules that the
  main session follows. `docs/process.md` has a section "Folders of a run": what a folder of
  the run is, lasting and named folders, `<name>: <path>`, `## Commands in <name>`, the
  verbs that take `--folder <name>`, what each workflow does in each folder, and the limits
  that stay. `writing-proposals` lists a changed file of the fast track in another folder
  and its section `## Commands in <name>`.
- The review of a run with several change requests covers the folder of each one, from
  `qory.review_session.repositories`. Before, it covered only the first folder.
  - Each reviewer of `review-implementation`, `review-fast-track` and `review-verification`
    reads the diff and the copy of every folder, as `judging-findings` lists. A finding in
    another folder has the `file` `<name>: <path>`.
  - `review-implementation` gives `panel`, `notes` and `screens` the paths of every folder.
- Build goes back to its plan when a later workflow finds that the plan must change. The
  check writer, a developer or the debugger that cannot meet a criterion as approved, or
  cannot follow a member's answer, and a changed screen file that no demo criterion covers,
  no longer end the run with a question to a member. The run ends `changes-requested` with
  a point of the new action `go_back`, and Qory Apiary starts Build again at
  `plan-implementation`, at most 2 times for each of the two workflows. It needs a Qory
  Apiary that takes `return` on a workflow in a loop, and a qory whose verdict format has
  `go_back`.
  - `process.yaml`: `write-acceptance-checks` and `review-implementation` have
    `return: {stage: st_6ns22c4pav, limit: 2}`, inside their loops.
  - `check points` takes a `go_back` point, with an optional `fix` and no `question`, and
    refuses it beside an `answer` point.
  - `write-acceptance-checks` records the verdict itself. `implement-plan` records none:
    the new verb `checks.cjs go-back` of the `review-implementation` session reads the
    "Blocked:" line from the build ledger, or the screen files from `screens --list`, and
    records `changes-requested` with the points before any reviewer starts.
  - `checks.cjs fixes` reads the verdict that returned the work item from the `inputs` entry
    with `"from": "return"`, also after `analyze-feedback` recorded `passed`, and prints its
    points and the line "Went back: <path>". It exits with 3 when it cannot read that
    verdict. `plan-implementation` then starts its planner, also with no changed criterion.
    Every other workflow of Build passes no line above "Went back:" to an agent. `inputs`
    may list the return of each later stage beside it; two entries of one stage are refused.
  - The end check of a `review-implementation` session asks for `go-back` when a step
    stopped so or the list of screens has such a file, and the session recorded no go-back.
    `check points` refuses a `go_back` point that no such "Blocked:" line backs.
  - `go-back` and `built` record `changes-requested` with no point when qory refuses the
    points, so the session never ends as passed.
  - A screen file that a step changed outside the Files of its plan no longer ends with a
    question to a member: the session restores it, `screens <id>` writes
    `.reports/outside-files.md`, the step ends failed with that report, and `go-back` sends
    Build back with the point "The change needs a file that the plan does not list:
    <path>."
  - The same lines of the planner still end with a question to a member.
  - The acceptance reviewer gets no line of a screen file that `screens` found: the review
    session goes back for it. Before, it was a finding of the review only for an input with
    no `qory.branch_base`.
- The build planner rewords an approved criterion that blocks the plan, and
  `plan-implementation` stores the change with no question to a member: the record of the
  change first, then the criteria, which the record links. For a criterion that a person's
  comment adds, the criteria come first and the record after.
  - `check questions` refuses a new decided question whose `decision.at` is later than the
    largest `at` of `index.json`, and the limit counts no such record: a record that a run
    dated ahead opened its criterion again after each version.
  - The limit on a locked stage lets a record of a change open the words of its criterion
    for `plan-implementation` only, read from the inputs of the push or the check. A record
    alone opens no removal. The record that a version links is earlier than it, and opens no
    second change.
  - A version that adds a criterion in a locked stage needs a point of the feedback that
    adds one, from a member's note or answer: one new criterion for each such point. Before,
    the limit let any push add criteria, also beside a record of another criterion. The
    push check of the acceptance criteria now reads the feedback.
  - A person's comment that adds a criterion, or removes one that tests check, is applied
    and recorded. `analyze-feedback` sorts it as a `fix` point with the new member
    `criterion` (`add` or `remove`), `plan-implementation` changes the criteria, and the
    limit opens that one addition or that one removal, with its record, for
    `plan-implementation` only, until a person approves the criteria after the comment. The
    end check of `plan-implementation` finds a new criterion with no record, also when the
    session did not pull after its push: it then reads the criteria from Qory Apiary.
    Before, such a comment became a question. The record of a removal opens the removal
    alone, and no other words for that criterion. Once the version after the addition, or
    after that record, is approved, one later record opens the words of the criterion.
  - After a failed push of the record of an added criterion, the next run pushes the criteria
    again, also with the same bytes, and then the record: Qory Apiary links a version only to
    a record of the run that pushed it. `checks.cjs changes` lists the point of the comment
    until the approved version has the criterion.
  - A member who picks "Undo this change" on the record of such an addition or removal gets
    the criteria back as they were. `analyze-feedback` sorts the pick as a change of that
    criterion and pushes the criteria, linked to the answer: the added criterion is removed,
    or the removed criterion is back with its id and its words. A removed criterion comes
    back only by that undo. After the undo, `checks.cjs changes` lists a criterion that the
    newest build plan still quotes after its removal under "Removed:", and one that the plan
    lacks under "Changed:", so the run plans again. On the Fast track, the undo is a fix. The
    undo puts back the newest version below the run's that a person approved or that Qory
    Apiary served as approved, never a version of a session whose record was not stored.
    `feedback amended` takes the removal of an added criterion only with the reason "A
    member undid the change that added it." Known limit: when the push of a run's record
    failed and that run had another record, a member's undo of the record that the next run
    pushed again changes no criteria.
  - A member's change of a criterion after a comment on it ends the point of the comment:
    `checks.cjs changes` lists it under "Feedback changes:" no more, so the planner never
    rewords over the member's later words.
  - `checks.cjs changes` prints "Feedback changes:" before "Full run:" too, and
    `changes.json` then has `feedback`, so the planner of a first plan changes the words
    that a comment asks for.
  - The record of a demo opens only the criterion whose check has the title of its scenario,
    and only when the run of the criterion's record decided it. The push check of the
    acceptance criteria reads the demo scenarios for it.
  - The check at the end of a session of `plan-implementation` finds a demo scenario whose
    recorded change no version of the demo scenarios follows: after a failed push of the
    scenarios, and after a member undid the change of the demo. The session writes the
    scenario again from its criteria and pushes the scenarios, also with unchanged text.
    `analyze-feedback` sorts the undo of a demo's change as a `criterion-change` of
    `demo-scenarios` on that scenario, and writes it again in the group of the answer.
  - The planner rewords a criterion that a demo checks too, and never its check. The run
    records the change of its demo scenario with a record of the new kind `demo`, about
    the demo scenarios, and the limit opens such a criterion only with that record. After
    the criteria, `plan-implementation` has the scenario writer change the scenario and
    pushes the demo scenarios, which that record links.
  - A criterion whose recorded change a member undid stays closed to every later record:
    the planner reports it as blocked, and the run asks. `checks.cjs changes` lists a
    criterion under "Changed:" while the newest build plan quotes it with other words, so
    the run plans it again after an undo. On the Fast track, the undo is a fix.
  - A criterion that no wording and no other way can meet gets the question "Withdraw
    AC-3?" with two options, in place of the question with three.
  - `check questions` reads the planner's "Blocked:" line for the form of that question: a
    line with `none:` as the change needs "Withdraw AC-3?" with two options, and any other
    line the question with three.
  - A criteria version that a record links is the approved version with no approval of its
    own. Answers and records then count from the time it was stored.
  - A member who picks "Undo this change" on such a record gets the approved words back:
    `analyze-feedback` sorts the pick as a change of that criterion and pushes the criteria
    with the words of the version before the reword, linked to the answer.
  - A comment or a reply that asks for other words of a criterion that tests check no
    longer ends in a question to a member. The triager sorts it as a fix with that
    criterion as its `item`, `checks.cjs changes` prints "Feedback changes:" with the
    point, and the planner changes the words, with a record. `plan-implementation` also runs
    `checks.cjs fixes` before its first agent.
- The check of the acceptance criteria limits a change in a stage whose criteria are
  locked: a run may change only the criteria that a member ticked under a request for
  changes, a move or an escalation, or answered a question about. Before, any note let a
  run change every criterion.
  - qory writes the work item's stage to `stage.json` beside `notes.json` for the push
    check. With no `stage.json`, or with `"criteria_locked": false`, the check works as
    before. With `true`, the limit applies. When `stage.json` is no JSON object, or its
    `criteria_locked` is missing or not `true` or `false`, the push check fails.
  - Inside the wall of a run, `check` and `end` read the work item with
    `qory work-item show` when the criteria changed, and apply the same rule, so the
    writer can fix a change before the push. When `work-item show` fails, the check fails.
    Outside a run, they read no stage.
  - The check compares the criteria with the newest stored version. A changed or removed
    criterion needs a tick on an open request for changes, move or escalation, or a
    question about it with an answer later than the newest approval of the criteria. A
    criterion that the version adds needs nothing. A note of another kind lets no
    criterion change.
  - The push check of `acceptance-criteria` in `qory-module.yaml` now also reads
    `questions`.
- The skill `managing-dependencies` of software-factory states which packages move
  together: a package released with the main package at its version, or that its new
  version requires at a version the target does not meet. Such a package moves with the
  main one, is never asked about, and is never offered as "keep the old version", unless a
  person's word keeps it back: the run follows that word. The skill
  has the rules of Explore, Shape and Build, and the findings on such a move. The proposal
  and spec writers and reviewers, the build planner, the developer, the plan reviewer and
  the six change reviewers load it when the work moves, adds or removes a package.
- The proposal writer, the proposal reviewer and the spec writer fill the roles
  `proposal-author`, `proposal-review` and `spec-author`, and Explore and Shape run `notes`
  before each of their starts, so a plugin's role note reaches them. They get
  `pnpm-packages`, `nextjs-build-plan` and `react-packages` on `package.json`. These are the
  only notes of the plugins for the three roles, so the limit of 3 leaves none out; a note
  of a repository's module for these roles comes before them.
- The role note `react-packages` of `react`: `react` and `react-dom` move together, at one
  version. `pnpm-packages` states how to read the version and the requirements of a package
  in `pnpm-lock.yaml` and in the npm registry, without the optional peers, and
  `nextjs-build-plan` that `next`, `@next/env`, `eslint-config-next` and the `@next/swc-`
  packages share one release version, with React inside the range that `next` requires.
  Another `@next/` package is checked on its registry page.
- The acceptance lock writes the install command of each repository into the step
  manifest, and qory runs it before each locked check, so the checks run with the
  dependencies of the repository. Before, a step ran its check with no install.
  - A module offers the command as a row of the kind `install` in `check-commands.json`.
    The module `pnpm` ships `pnpm install --frozen-lockfile --store-dir /tmp/pnpm-store`
    for a repository with `pnpm-lock.yaml`.
  - `harness.extensions.software-factory.install_command` in `qory.yaml` sets the command
    of the run's repository, one line of 1 to 1000 characters, in place of a row. A
    further repository takes only a row.
  - Each entry has the limit of `full_suite`. A repository with no setting and no row that
    applies at the lock's commit has none, and a manifest with no entry has no `install`.
    Two modules with a row that applies stop the lock.
  - `lock --verify` computes the install again, so a lock made before this change of a
    pnpm repository, or after the rows or the setting changed, must be locked again.
  - In Verify, a check whose install failed is red with no result, with the cause and the
    install log of qory copied to `.reports/runs/`, and its criterion is not verified.
  - `schemas/step-manifest.schema.json` is qory's file, byte for byte, and
    `scripts/check.sh` compares the two.
- In a walled Codex run, `checks.cjs` finds the harness home in the file
  `qory-harness-home`, which qory writes beside `skills/` in the Codex home with the path of
  the home. Before, the copied skills had no home above them, so `surfaces`, `panel`,
  `notes`, `preflight`, `end` and each other verb that needs the home stopped, and no
  workflow could finish there.
  - The checks read the file when they start from a plugin folder that is no link and has
    the entry `qory-harness-home`. The entry must be a regular file, not a link, with one
    line, an absolute path that ends in one line break, of a harness home that is no link.
  - Any other entry gives no home, and so does another home above the plugin folder. The
    walk does not try the plugin folder, so a `modules/core/qory-module.yaml` that a
    session writes at the root of the Codex home no longer makes that folder the home.
  - The checks read no such file in `.agents`, `.claude` or `.gemini` of a checkout, whose
    skills link into the home, nor in a linked module. qory stops the compose of a module
    that ships `files/<runtime>/qory-harness-home`. Where qory before commit `b49421da`
    links the file beside `skills/` in `<home>/<runtime>`, for Claude Code, Gemini CLI or
    OpenCode, the checks that start from `<home>/<runtime>` stop.
- Nine plugins of the software factory, one per tool: `typescript`, `react`, `nextjs`,
  `pnpm`, `vitest`, `playwright`, `drizzle`, `postgresql` and `redis`. Each plugin is a
  module. `qory.yaml` exports them, and the `software` stack lists none of them: a
  repository lists the modules of its tools in its `qory.yaml`. Each module ships role notes
  for its tool. `nextjs` also ships the reviewer
  `nextjs-reviewer`, a member of `agents/reviewers`, with the skill `checking-nextjs`, and
  `surface-rules.json`, which maps route handlers to `program-interface` and pages to
  `browser-screens`, and lists `browser-screens` under `screens`. `typescript`, `nextjs`,
  `vitest` and `playwright` ship `check-commands.json` with pnpm, npm and Yarn commands for
  `types`, `lint`, `build`, `serve`, `targeted` and `full`. The `targeted` rows of
  `playwright` run
  `playwright test --reporter=list,junit` on `**/*.spec.ts`, `**/*.spec.js` and
  `**/*.spec.mjs`. They set the JUnit file with `PLAYWRIGHT_JUNIT_OUTPUT_FILE` and
  `PLAYWRIGHT_JUNIT_OUTPUT_NAME`, so a project needs no change to its Playwright config.
  The `targeted` rows of `vitest` run `**/*.test.ts` and `**/*.test.tsx`, so no file
  matches both. A build plan has a `targeted` row per test tool, so a repository with both
  modules needs no pick in `qory.yaml`.
  The pnpm rows run `pnpm --config.verify-deps-before-run=false exec <tool>`, so that
  `pnpm exec` installs no package first. `pnpm` ships the change command `add`, which runs
  `pnpm add` with 1 to 5 package names of the registry, and `update`, which runs
  `pnpm update` with 0 to 5 of them. Its `env` keeps the pnpm store in `/tmp/pnpm-store`
  for the set-up and the session, for pnpm 10 and 11. `drizzle` ships the change command
  `generate`, which runs `drizzle-kit generate` and may write only `drizzle/**`. The notes
  `pnpm-packages` and `drizzle-migrations` tell the developer and the debugger to run them
  with `checks.cjs command`. See the `README.md` of each module and "Use a plugin of the
  software factory" in `docs/extend.md`.
- `scripts/check.sh` checks each `check-commands.json` of a module against its schema, and
  runs `scripts/plugins.test.js`.
- The workflow `review-verification` of `software-factory`, the review session of Verify.
  Before, the session of `verify-implementation`, at `write-no-push`, started
  `tamper-reviewer` and `verification-reviewer`, ran the round and recorded `passed` or
  `changes-requested`. qory stops a run whose workflow at `write-no-push` has a
  `review_group`, so one round of Verify is three sessions of one run: `record-demos`, when
  the work item has demo scenarios, `verify-implementation`, then `review-verification`.
  - The stack entry `verify-implementation` has `judges: false` and no `review_group`. Its
    session verifies the lock, judges the locked checks, writes and pushes the
    verification and the walkthrough, starts no reviewer and records no verdict. With a
    locked file that differs from the lock, it pushes nothing and ends with the same line
    as before. It ends with the line of `matrix` and "The review of the verification runs
    next."
  - The stack entry `review-verification` has `tier: thinking`, `access: read` and
    `review_group: verify-reviewers`. Its session reads a read-only copy of the commit,
    starts the two reviewers and runs `findings round`. It ends with "The review of the
    verification found no blocking finding.", with "No verification to review." when the
    stage has no verification of the commit, or with the last line of `findings round`. An
    input file with no review session or no step results ends it with "The verification was
    not reviewed, because the input file has no review session or no step results."
  - After the review, qory posts the reports, raises one blocking finding for each
    criterion that is not met or not verified, for each failed scenario and for each
    locked check that did not succeed, and sends the verdict. A workflow with `judges:
    false` runs no verdict command because a later workflow of the stage judges, inside a
    loop or not.
  - In `process.yaml`, Verify's sequence has `review-verification` after
    `verify-implementation`, with `unless: {track: fast-track}` and the return to Build,
    `{stage: st_6ns22c4pav, limit: 2}`, which `verify-implementation` had.
  - `verification-reviewer` reads the pushed verification at
    `qory.review_session.verification`. `tamper-reviewer` reads the changed files beside
    the locked checks in `second/put-back.json` of the step results, and a further
    repository in the read-only copy at its `review_copy`. With no such file, with no
    entry for a repository of the lock's step manifest, or with an entry that has no list
    `files`, it writes no report, which is one blocking finding of the round.
  - The walkthrough agents take the verified commit from `target_version` of the draft
    `verification.json`, and the session of `verify-implementation` writes the diff with
    `checks.cjs diff --from <base>`, from `base` of `.reports/changed-files.json`, and
    passes its path. Before, they read `qory.review_session`, which that session has not.
  - `verify-implementation` pushes the verification in every round, with no `compare`, also
    when the draft equals the newest version: Verify's sessions share one run, and after a
    return Build gets only the versions made in the run of that round.
  - In Verify, `run locked --second-run` and `matrix` take the base of a further repository
    from `put_back.base` of the step manifest of the lock, from which qory puts the files
    back. `qory.start_commits` is the head there, so the second run found no changed file
    in a further repository. Build keeps `qory.start_commits`. A lock with no such commit
    ends the second run with "Report to a member: the lock has no base commit of
    example-org/web."
  - A home `inputs.json` whose `qory.start_commits`, `qory.start_artifacts` or
    `qory.step_results` cannot be read gives one first line in each verb that reads them:
    "Start the run again with qory, which writes inputs.json: the run's lists cannot be
    read." Before, the line differed by member.
  - The stack entries `verify-implementation` and `record-demos` are wrapped onto lines of
    at most 100 characters.
  - The tool guard keeps `verification.json` and `.reports/matrix-record.json` for the
    verb `matrix` in a session with `qory.step_results` too, and holds a push of
    `verification` there to the one form. No reviewer writes a report named
    `verification`, a name under which qory writes findings.
- `matrix` writes `failed_scenarios` into `verification.json`, which qory's verification
  format requires: each demo scenario whose newest evidence on the verified commit did not
  pass, as `{scenario, cause}`, and an empty list when none failed. `check verification`
  fails on a failed scenario of the record of `matrix` that the file lacks.
  A pull of `demo-evidence` that fails stops `matrix` with exit 3 and no file written: "Run
  `qory artifact pull demo-evidence`, then matrix again.", with the cause, for a pull that
  exits with another status than 0, does not finish in time, cannot start or prints no
  folder, and for a pulled folder that cannot be read. Before, such a pull gave an empty
  `failed_scenarios`, as for a work item with no demo, so a failed scenario that no
  criterion rests on was left out, and each criterion of a demo was not verified with "The
  demo evidence cannot be pulled from the run, so it shows nothing."
- `workflow-review-implementation` runs no `lock --verify`. The verb reads the checkout of
  the work with git, and a review session has a copy of the commit with no git folder, so
  the call could not pass there.
  The tool guard no longer lists `lock --verify` or `run locked` among the verbs of a
  review session, so such a call with a path of the harness home is denied there. Verify
  runs both in the session of `verify-implementation`, which is no review session.
- A module, such as a plugin of the software factory, can offer change commands in
  `change-commands.json`, such as the command that adds a package or the one that
  generates a migration: each row has a `name`, `when` globs, the `command`, optional
  `arguments` with a `pattern` and a `max`, optional `spellings`, and the `writes` globs of
  the paths it may change. The developer and the debugger add a package or generate a file
  with `checks.cjs command <name> [<argument>...] --inputs <path>`, whatever the tool of the
  project. The verb runs only in a walled run, with the proxy of the session, and passes
  each argument as a plain argument. It fails when the command changes a tracked file, or an
  untracked file that git does not ignore, outside `writes`. The tool guard lets only those
  two agents run the verb, and denies the command of a row, or one of its spellings, run
  directly in every session, except by `criteria-checker`. Other tools run as before. When
  two modules offer one name, such as a generic add and the add of the module of a repository,
  `harness.extensions.software-factory.change_commands.<name>` in `qory.yaml` picks the
  module whose row runs; without a pick, the verb stops. See "Commands and surfaces of a
  module" in `docs/modules.md`.
- With `checks.cjs built --inputs <inputs>`, a verb of `running-a-software-workflow`, the
  review session of Build checks whether the last session of `implement-plan` in the run
  built nothing. `built` reads the rows of `.reports/build-ledger.json` whose `run` is this
  run, of the highest `session` below `QORY_SESSION`. That session built nothing when it
  has a failed row, no done row, and a first row whose base is the commit of the review.
  Then `built` runs `qory run verdict changes-requested --points` with one `run_again`
  point, such as "Nothing was built: the run could not build the planned change d-1, "Send
  the refund": <reason>.", with the reason from the report of the last failed row, and
  exits 1. In a run, `review-implementation` runs `built` before the ledger check, and with
  exit 1 starts no reviewer. The tool guard lets a review session run `built` with the path
  of the input file. A row with no `run` or no `session` counts for none.
- `review-implementation` ends with changes requested and the line "<k> of <n> points of
  feedback are not built: p1, "<words>"." while a `fix` point of the newest feedback has no
  done row `fix:p<N>`, after the other cases of the ledger check. For that line,
  `feedback points` prints the line "Words of <id>: <words>" after each line "Fix first:".
- `plan-implementation` takes the commits of a Fast track attempt back before it plans.
  Before, nothing reverted them: the build plan was drafted on top of them, and with no
  build plan the scope check refused every commit, a revert too. Now, right after `resume`,
  the session runs `checks.cjs revert-attempt --inputs <path> --due`, which reads the build
  ledger. A revert is due when the ledger has a step `small-change`, the step of the Fast
  track, and no step `revert` after the newest one counts as done. A done `revert` counts
  unless it made a commit and the head is still the `base` of its row, because qory then did
  not push that commit; the rule reads no history, so it holds in a checkout of depth 1. The
  session then runs the ledger step `revert`, with the build ledger of the session as its
  one file: `checks.cjs revert-attempt --inputs <path>` makes one commit with the files of
  `qory.branch_base`, the commit where the branch was cut, and qory pushes it after the
  session, without force. A later run reverts nothing, a second attempt after a later switch
  is reverted again, and a work item with no step `small-change`, such as a standard build
  that a member moved back, keeps its commits. The script makes no commit when the branch
  has those files already. When `inputs.json` has no `qory.branch_base`, the script exits 1
  and reverts nothing, and the run ends with one `run_again` point: "The run could not take
  the Fast track change off the work item's branch, because it did not find the commit where
  that branch started.", with the `fix` "Run another round, and if this point comes back,
  pick Close and take the change in again as a new work item."
- `revert` is a step id and a kind of the build ledger, in `build-ledger.schema.json`, in
  the copy of that schema in `process.yaml` and in the check of the type. A `revert` row
  needs no report of a reviewer, and `check build-ledger` refuses the id under another
  kind.
- `revert-attempt` takes `--inputs <path>` in place of `--base <commit>`. It reads the
  commit from `qory.branch_base` of that `inputs.json`, and reverts only when a revert is
  due by the build ledger, on a track other than the fast track; else it prints a line that
  starts with "Nothing to revert" and exits 0. With `--due` after the path, it prints
  whether a revert is due and changes nothing. It exits 3 when the ledger breaks its
  schema, when `qory.branch_base` has no full commit id and tree id, and when the checkout
  lacks that commit.
- With no build plan, `scope` and `freeze` let one commit pass on a track other than the
  fast track: the only commit since the start commit, with that commit as its one parent,
  whose tree id is `qory.branch_base.tree` of the `inputs.json` of `--inputs`. The check
  compares the two ids, so it needs no object of the commit where the branch was cut, and
  the scan for keys reads the commit as any other. Its passing line is "Passed: <n> changed
  paths in the revert of the attempt, 1 commit with no key." Every other commit with no
  build plan is refused as before.
- Shape's planner and spec writer get the build report of the build that a member moved
  the work item out of, such as a Fast track attempt after Switch to Standard.
  `write-specification` takes each entry of `inputs` in `qory work-item show` whose `type`
  is `build-report` and whose `from` is `move`, pulls that version, and gives the line
  "Moved build report: <path>" to `shape-planner` and to `write-requirements` for
  `spec-writer`, and to no other small workflow. `spec-writer` reads in `## Escalation` of
  that report why the change left the Fast track, and no text of the report is copied.
- A session of `implement-fast-track` sends a change that is not for the fast track to a
  member, in place of its normal end. Before, a red `prove` ended the run with the point
  "The change did not finish, because the change did not pass the check of the Fast track,
  so the run pushed no build report.", and a finding of the review whose `point` starts
  with `Not a fast-track change:` went to the developer as any open finding. Now the
  session takes the first of three cases: such an open finding, before any start of the
  developer and with no change to a file; a changed file in a sensitive area; a commit that
  fails the proof of the kind in `prove` or `freeze`. It runs `step end small-change
  failed`, sends no pull request, pushes the short build report with `## Escalation` at its end,
  and ends with one `run_again` point. When a session went to a member for a finding,
  and the member then writes a note and runs another round, the developer runs again
  with the finding and the note, and `prove` and the review judge the result. With
  no new note, the next session goes to the member again. The points:
  - "The change is not <kind>: <n> of its changes are of another kind, listed under 'Why
    the change is not for the Fast track' in the build report.", with the `fix` "Pick
    Switch to Standard to build this change on the Standard track, because the Fast track
    is only for <kind>.";
  - "The change touches <area>, a sensitive area: the Fast track changes no file in a
    sensitive area.", with the `fix` "Pick Switch to Standard to build this change on the
    Standard track, because a change to a sensitive area needs that track.";
  - "The check of the change could not finish: <reason>.", when the proof had no time
    left, lacks a tool or a newer git on the machine, or got too many files, with the
    `fix` "Run another round to check the change again, or pick Switch to Standard to
    build this change on the Standard track.";
  - "The review shows that the change can alter what the product does: <the words of the
    finding>.", with the `fix` "Pick Switch to Standard so that Shape writes a spec first:
    the Fast track is only for changes that keep what the product does."
- `checks.cjs report-build --fast --escalate --inputs <path>` writes that report and
  `points.json`. It finds the case from the open findings and the commits, writes no outbox
  file and removes an earlier one, and with no case writes no file and exits 1. The report
  starts with `# Build report: not a Fast track change`. `## Escalation` has the line
  "Choose one: **Switch to Standard** to start Shape or **Close** to end the work item,
  under Build; or **Run another round**, under the note, to make the change on the Fast
  track again.", the text of the point, "The run sent no change to the
  destination for review.", and `### Why the change is not for the Fast track` with the finding and
  its evidence, or the findings of the proof. For a finding of the review, the report also
  says "Its commits are on the work item's branch; the last one is <id>.", with the first
  12 characters of the commit. The texts have one "Switch to <name>" for each other track
  of `process.yaml`: the name of a track is its id as `trackName` writes it, such as "Fast
  track" from `fast-track`, and the stages have their names from `process.yaml`. The point
  of a finding has the words of the finding only when it then passes `check points` and
  the check of the report; else it ends after "what the product does."
- A row of the build ledger has two new members, in `build-ledger.schema.json` and in the
  copy of the schema in `process.yaml`. `notes` has the sorted ids of the notes of the
  pass, at most 100, and `step begin --notes` writes it. `escalated` is `finding` for a pass
  of the fast track that went to a member for a finding of a review, and `step end
  --escalated finding` writes it. `report-build --fast --escalate` reads both: with an open
  finding that the change is not for the track, the developer runs only when the newest
  pass has a note that the newest pass with `escalated` does not have, and no pass ended
  `done` since that pass.
- `check build-report` checks `## Escalation` of a fast-track report: the first line of the
  report, the first line of the section, the line that starts with "The run sent no change
  to the destination for review.", and the `###` heading with a line under it. Before, any
  text under `## Escalation` passed.
- In `implement-fast-track`, the point for a note that asks for more than the kind has the
  `fix` "Pick Switch to Standard to build this change on the Standard track."

- Build's stage in the `process.yaml` of `software-factory` lists the workflow
  `analyze-feedback` first, as the one entry of a loop of 2 rounds. The entry has
  `when: {feedback: new}`. Qory Apiary starts the session only on new feedback, which a
  member's note makes. With no new feedback it passes the loop over. Before, no run started
  `analyze-feedback`.
- `implement-plan` builds each point of the feedback that `analyze-feedback` sorts as a
  fix. After the demo scripts and before the open findings, the session runs `checks.cjs
  feedback points` and runs one step `fix:p<N>` for each line "Fix first: p<N>: <change>".
  The file of the step is the stored `feedback.json`, and the developer gets the line.
  `scope` and `freeze` take `fix:p<N>` as they take `fix:f<N>`. When the session built such
  a fix, its last line ends with ", and <p> points of feedback fixed."
- The report of a step `fix:p<N>` needs one line `Reply: fixed: <what changed>`, which
  `step end done` records as the reply of the row. Without it, `done` exits 1 with "Add one
  line Reply: fixed: <what changed> to the report of fix:p<N>.", and with
  `Reply: disputed:` with "Write Reply: fixed: <reason> in the report of fix:p<N>." and "A
  person's point has no dispute.". qory posts no such reply. `## Replies` of the build
  report lists each point of the newest `feedback` after the replies to findings, as
  `- p<N>, "<words>", <word>: <text>`. For a fix, `<word>` is `fixed`, with the reply of
  its row of the highest pass when that row is done, else `not built`. For a criterion
  change, it is `criterion changed`, `scenario changed` or `not changed`. For a question,
  it is `answered` or `not answered`. `<text>` of the other words is the point's `reply`,
  else its `change`. A line that the check of the report refuses has "…" in place of the
  words, and "a reply that this report cannot show" in place of a refused reply. The line
  of a wrong step id of `step` lists `fix:p1` too.
- `surface-rules.json` of a module can list under `screens` the surfaces that are screens,
  the parts of the product that people see, such as `browser-screens`. A surface is a
  screen when the file of any module lists it. A tool or a framework then fits by this data,
  with no change to the code of the harness. See "Commands and surfaces of a module" in
  `docs/modules.md` and "Mark the files that are screens" in `docs/extend.md`.
- `checks.cjs screens` lists the screen files of a change, or of a draft build plan, that
  the build plan does not cover, each as `needs a demo criterion for a screen change:
  <path>`. In the draft, each screen file needs a live `Demo:` criterion. For a step,
  `screens <step>` reads the Files by which `scope <step>` judges it, with the same code: a
  screen file is covered when a file cell of those Files lists it, or when a folder cell of
  them contains it and a live `Demo:` criterion exists; with no step, as in a review, the
  Files of every deliverable count. For a step, in a run, it
  reads the build plan the run started with, as `scope` does. A path that no rule matches
  never counts as a screen file: one line "Check the review for screen changes: ..." counts
  such paths and, beside paths that a rule matches, lists at most 20 of them. See "The
  verb screens" in `modules/software-factory/docs/check-runners.md`.
- The acceptance review reports a screen change with no demo as `blocking`. The session of
  `review-implementation` runs `checks.cjs screens --inputs <inputs> --files <paths>`, which
  the tool guard lets a review session run, and goes back to the plan for each line "needs a
  demo criterion for a screen change: <path>", as the entry on the go-back above lists. The
  session passes `acceptance-reviewer` the line "Check the review for screen changes: ...",
  printed in place of those lines when no module has rules that find screens or no rule
  matches any path of the change, and beside them for the paths that no rule matches. The
  reviewer judges from the diff each file that the script did not check: with no live
  `Demo:` criterion, a file whose lines change what a person sees is a `blocking` finding
  with a `failing input` proof, the point "The change alters a screen that the acceptance
  criteria plan no demo for: <path>." and the fix "Either a member adds a demo of the screen
  in <path> to the acceptance criteria, or the change to <path> is undone."
  `software-developer` and `software-debugger` change no file for such a finding and report
  `Blocked: needs a demo criterion for a screen change: <path>`, which `checks.cjs report`
  accepts, and Build goes back to its plan. See the skill `checking-acceptance`.
- The questions check reads the question about a screen change that no demo criterion
  covers. It has 2 options: `Add AC-N: "Demo: <what the demo shows>"` with the text of the
  new criterion in `proposal`, and `Undo the screen change` with no `proposal`. Its `context`
  has the paragraphs `**Why:**` and `**Checked:**`, and its `about` is the acceptance
  criteria with no `item`.
- The triager sorts an answer to that question by the option that the member picked:
  `Add AC-N` as a `criterion-change` of `acceptance-criteria` with no item, and
  `Undo the screen change` as a `fix`. The check of `feedback` fails a new answer with no
  point of that sort, and, for an Add pick, a second point that adds a criterion or a
  `criterion-change` of `demo-scenarios` with no item, which adds a scenario, and, for an
  Undo pick, a `criterion-change` of `acceptance-criteria` with no item whose `quote` is not
  in the note beside the option. The group of an Add pick has `wording`, the member's edit
  after "Add: " or "Add AC-N: " in the note beside the option, else the first part of the
  `proposal`, and `adds`, the id of the title in lower case, such as `ac-4`. `feedback
  amended` exits with 1 when the newest criteria version has that id, with no draft to
  read, so the `analyze-feedback` session runs it before the writer starts. The session then
  pushes that version again, unchanged, linked to the answer, which ends its group, and ends
  with a point to run Build again; the next round reads only a newer answer of the member.
  `feedback amended` fails a draft whose first new criterion has another id. The triager
  writes no point that adds a scenario: the criteria version with the new `Demo:` criterion
  adds a ripple point to the group of `demo-scenarios`, and `scenario-writer` writes the
  scenario from the criterion. No step reads the demo steps of the `proposal`. See the
  skills `sorting-feedback` and `workflow-analyze-feedback`.
- `plan-implementation` runs `checks.cjs screens --inputs <input file> --plan` at its step
  5, when `check build-plan` passes and before the plan review. A screen file in the Files
  of the draft with no live `Demo:` criterion ends the run with the question about a screen
  change: `step end plan failed`, no push of the build plan, and one `answer` point. So does
  the new line of `build-planner`,
  `Blocked: needs a demo criterion for a screen change: <path>`. "A screen change with no
  demo" of `running-a-software-workflow` lists the question, its two options, the point
  "The change alters a screen that the acceptance criteria plan no demo for: <paths>." and
  the last line "Answer the question on the screen change, so that Build can go on:
  <paths>." Its `**Why:**` reads "The build plan changes <paths>" in `plan-implementation`
  and after a change to the build plan in `implement-plan`, else "Build changed <paths>",
  and the option `Undo the screen change` explains "Build undoes the change to <paths> in
  its next round, and adds no demo." When an open question already has that option, the
  point goes on it, and the run writes no new question. See "A screen change with no
  demo" in the skill `running-a-software-workflow`.
- `implement-plan` checks the paths that each attempt of a step changed with
  `checks.cjs screens <id> --files`, which reads the Files by which `scope <id>` judges the
  step. A screen file below a Files cell that ends in `/`, of the step's deliverable or, for
  a fix, of any deliverable, is inside the Files: the step and the later steps go on, and
  `review-implementation` sends the work back to the plan for the file.
  Any other screen file of a line "needs a demo criterion for a screen change:
  <path>" is outside the Files: the session restores each
  such path with `git --literal-pathspecs add -- <path>...` and
  `git --literal-pathspecs restore -s <base> -SW -- <path>...`, as `screens` prints the
  paths outside the Files first, until it prints none that the session has not restored,
  then ends the step `failed`, skips "The submission", and sends Build back to its plan,
  as the entry on the go-back above lists. A writer's line
  `Blocked: needs a demo criterion for a screen change: <path>` ends the same way, with no
  path to restore. `screens --files` counts no screen file that the change
  leaves as it is at `qory.branch_base.commit`, so the step that undoes a screen change ends
  the round. A step lists no file under `.qory`, which no commit has.
- The workflow `implement-fast-track` of `software-factory`, the Build session of the fast
  track. The stack lists it with `tier: balanced`, `access: write`, `plan: proposal` and
  `judges: false`. Its skill reads the approved proposal that the run started with, and runs
  one step of the build ledger, `small-change`: `software-developer` makes the exact change
  of `## Track`, or fixes the open findings of the work item. The session commits the
  change, then runs `prove`, `run lint`, `run build` and `freeze small-change`, each with
  `--inputs`; lint and build read their commands from `## Commands` of the proposal. A call
  that is red ends the step as failed and the run with one `run_again` point, "The change
  did not finish, because <cause>, so the run pushed no build report." The cause is "its
  lint check failed" or "its build check failed". For a red `freeze`, it is "a check
  changed a file after the run committed the change" or "a commit of the change did not
  pass the scan for keys". A red `prove`, and any other red `freeze`, go to a member as the
  entry above lists. A note of a member, such as the note of Request changes at
  Verify's gate, is sorted by `analyze-feedback` into points of feedback, and the session
  builds each open point as its own step `fix:p<N>`: `software-developer` meets the point,
  also in another file of the same kind, and replies to it. With the change built and no
  open point or finding, the session starts no agent. `prove` checks that the commits are
  still of the kind. A point that asks for more than the kind stops the developer before
  any change, and the cause is "your note asks for more than the Fast track allows". In the
  steps `small-change` and `fix:p<N>`, `checks.cjs report` fails the line of a criterion
  that the developer cannot meet, with the line of such a note to report in its place.
  After the step, `submission-writer` writes the text of the change, `report-build --fast`
  writes the short build report and the outbox file, and the session checks and pushes
  `build-report`. It records no verdict: the review session comes next.
- In `implement-fast-track`, a session with no commit since its start commit is no failed
  proof. qory writes the start commit before each session, so a later session that changes
  no file has nothing to prove, and `prove` exits 1 with "Commit the change of the fast
  track". With an open finding, the session then ends the step as `done`, writes no report
  and ends with "The build report did not change, so the run pushed no new version.": the
  review session runs again, and Qory Apiary passes the open findings to a member at its
  limit of rounds. With no open finding, the step fails with the cause "the session changed
  no file".
- `step begin` of `running-a-workflow` takes `--notes`. With it, the call runs
  `qory work-item show`, and the key of the step also has the id of each note of a person
  with a text that is not blank: `request_changes`, `move` and `escalation`, sorted. A new
  note then starts a new pass. When a note closes and the highest pass is done, the done pass
  with the notes that stay open replays; after a failed pass, none does. The ids come from
  qory, so a member who changes the name they show changes no key. When `work-item show`
  fails, `step begin` starts no row and exits 3.
- A change on the fast track that shows on a screen does not stop the run, and its build
  report has pictures of the changed pages as proof. The session runs `screens` on the paths
  that the step changed. With a screen file, the developer lists the pages that show the
  change in the line "Pages:" of its report, and the session runs `film pages` for them and
  pushes each page as a `screenshot` of its own. `report-build --fast` then adds one line
  per page to `## Checks that the change is <kind>`, such as "Check the pictures of the
  changed page /orders at 360, 768 and 1280 pixels wide, in screenshot page-orders under
  Outputs of Build." The pictures are an optional output `screenshot` of Build, so the stage
  tab of Build lists them under Outputs. A change with no screen file takes no picture, and
  so does a change in a repository whose modules have no rules that find screens: of the
  modules of this repository, only `nextjs` has them. A picture that cannot be taken ends
  nothing: the report has no line for it, and the output of the session says why. The
  session first removes `.film/pages/`, so that the report lists only the pictures of that
  session, and a line that the check of the report does not pass, such as one with a path of
  the machine or a link, is left out.
- On the fast track, `film pages` puts back each path of the top checkout that the app
  changed while it ran, its content and permission bits, and prints "Restored <n> paths
  that the app changed: <paths>.", after the fix on a failure and as the first line on
  success, so that a file that the app writes, such as a log, goes into no commit of the
  run. A path that cannot be restored
  keeps the content of the app and is listed as "Could not restore: <paths>.". A further
  repository in the checkout is not put back.
- The fast-track proposal may have a `serve` row in `## Commands`, with the line
  `App address: <url>` under the table. `check proposal` finds a `serve` command with no
  App address, with an address that is no http or https URL, or with a host other than
  letters, digits, `.` and `-`. On the fast track, `film pages` reads the `serve` row and
  the App address from the approved proposal, and writes `.film/pages/pages.json`, the
  list of its paths, for `report-build --fast`. In a review session of the fast track,
  `film pages` stops with the one line "Run film pages in the session that builds the
  change, not in a review session.".
- The type `screenshot` accepts a version of pictures of a page, `page-<words>-<width>.png`,
  at the widths that `film pages` takes, with at most 10 files, the limit of Qory Apiary. A
  version with pictures of pages and of a scenario is a finding, and the pictures of a
  scenario are checked as before.
- The workflow `review-fast-track` of `software-factory`, the review session of the
  fast track. The stack lists it with `tier: thinking`, `access: read` and `review_group:
  small-change-reviewers`, the group role whose one member is `code-reviewer`. Its skill
  reads no build plan, no acceptance lock and no build ledger: it starts `code-reviewer`
  once and runs `findings round` with the report, the result of the full suite and the
  earlier findings. qory sends the verdict of the round.
- On the fast track, Build and Verify in the `process.yaml` of `software-factory` run the
  small change. Each condition is `{track: fast-track}`:
  - Build's inputs `spec` and `acceptance-criteria` have `unless`, so Build starts on a work
    item that passed over Shape.
  - Build's loop of `implement-plan` and `review-implementation` has `unless`. A second loop
    has `when`: at most 2 rounds of `implement-fast-track` and `review-fast-track`.
    `plan-implementation` and `write-acceptance-checks` have `unless`, so a fast-track Build
    runs neither, also after Request changes at Verify's gate.
  - Verify's inputs `spec` and `acceptance-criteria`, its entry `verify-implementation` and
    its output `verification` have `unless`. On a work item that passed over Shape, Verify
    then runs no workflow and waits at its gate, where a member checks the change and
    approves it.
  - Build's description ends with "On the Fast track, one session makes the change and one
    short review reads it, in at most 2 rounds."
- On the fast track, `code-reviewer` reads the approved proposal, confirms that each text
  value that the change changes in a code file is text that a person reads, and not a key,
  an address, a selector, a test id or a query, and reports a change that can alter what the
  product does as a `blocking` finding whose `point` starts with `Not a fast-track change:`.
  It gets each note of a member, and counts the notes with `## Track` as what the work item
  asks for.
- In `implement-fast-track`, `software-developer` takes `## Track` of the approved proposal
  together with the notes of members as the approved plan, changes only the files that the
  line lists and the files of the same kind that a note needs, meets the newer of two notes
  that ask for different things, and runs only `run lint` and `run build`.
  `submission-writer` reads the proposal in place of the build plan there, as the section
  "The fast track" of `writing-submissions` lists. After notes, `## Change` states the whole
  change from the base with its final values.
- `run locked --second-run`, the second run of the locked checks in Verify. Before this
  change, a file beside a locked check that the lock does not list and that no import
  links to it could turn the check green while `lock --verify` passed. The second run
  uses a copy of the checkout in which each file of a check folder, the folder of a locked
  file with its folders below it, is as on its base commit, except the locked files and the
  files that a Files cell names in the build-plan version that the lock records, also each
  file below a folder cell. In Verify qory makes the copy and runs the checks in it before
  the session; the call makes the copy only without step results. `lock` writes the
  build-plan version into the member `build_plan` of the acceptance lock,
  `{"version": N, "sha256": "<hex>"}`, as the newest build-plan version pulled and the
  SHA-256 of its file in `index.json`, in a run from the
  folder of `qory.start_artifacts`, and `lock --verify` fails on a version that the store
  does not have. The base is the
  lock's `commit`, and the start commit of a further repository. An untracked file of a
  check folder is left out of the copy. Every locked check then runs again, and a check
  whose result differs reaches Build as a `not_met` row of the matrix, with the evidence
  "Put back checks/runner-settings: it changes the result of locked check ac-1.". A binary
  file that the change adds or changes in a check folder gets "Remove checks/cache.bin: the
  review cannot read a binary file beside locked check ac-1.". A `.gitattributes` of a check
  folder or a folder above, or `.gitmodules` of the top folder, with the name in any case,
  that the change adds, changes or deletes, or that is untracked in a folder above, gets
  "Remove .gitattributes: it changes how git writes the files beside locked check ac-1.", or
  "Restore .gitattributes: ..." when the change deletes it, since its attributes change the
  files of the copy. A file is in a check folder by the real path of its folder, so a folder
  name in another case or Unicode form counts too, and by its written path, so a link that
  replaces a folder of a check folder hides no deleted file below it. For the copy, git
  reads only the attributes files of the repository: no `$XDG_CONFIG_HOME/git/attributes`,
  no file that `core.attributesFile` names and no system attributes file.
  `matrix` counts a met criterion as not verified with no second run of the newest first
  run. `tamper-reviewer` reads each file that `second/put-back.json` of the step results
  lists, whether an import links it or not: in the copy for the run's repository, and in the
  read-only copy that qory makes of each further repository. The second run also copies
  these files of each further repository, from its HEAD commit, to
  `.reports/review/<record id>/`. A file that it cannot copy, such as a submodule, gets
  "Remove vendor: the second run cannot copy it for the review of locked check ac-1.", and a
  path with a `..` segment exits 3. A file of a
  further repository that differs from its HEAD, or that git does not track, also under
  `.qory`, makes a run of `run locked` unclean and stops the second run, with "Commit or
  remove the changes in example-org/web, then run locked --second-run again.". Every locked
  check runs twice in every Verify, as `put_back.steps` of the step manifest lists every
  step. A flaky check, a check
  that depends on its absolute path, or a change to a code file beside the checks that the
  build plan does not name gives a false finding. A file beside the checks that a plan
  pushed after the lock names is put back, and gives a finding when it changes a result. A
  lock with no step manifest keeps no file.
  In a run, `run locked`, with or without `--second-run`, reads the start of the run only
  from `$QORY_HARNESS_HOME/inputs.json`, which qory writes with the bytes of the file of the
  prompt and which the tool guard keeps from a write in a review session. Before this
  change, an `--inputs` file that the agent wrote could move the base of a further
  repository. The files that the second run keeps come from `put_back.keep` of the step
  manifest of the lock. An `--inputs` that is not that file and has other bytes exits 3 with
  "Leave out --inputs, or give it $QORY_HARNESS_HOME/inputs.json or a file with its
  bytes.", and a missing copy with "Run run locked in a run that Qory Apiary dispatched:
  this run has no inputs from Qory Apiary.". With an empty `qory.start_artifacts`,
  `--artifacts` must be the artifact folder of the session. Each record of the second run
  has `bases`, the base commit of each repository. `matrix` computes them again from the
  approved lock and the copy in the harness home, and a met criterion whose record differs
  is not verified. A
  finding of any record of the second run of the newest first run makes its criterion
  `not_met`, so a later green record hides no red one. Code that a locked check runs, as a
  child process, can still write the copy in the harness home: the guard reads only the
  calls of the session, and qory writes the file with mode 0644.
- qory runs the locked checks of Verify, and their second run, in step containers before
  the session, and Verify judges the results. Before this change, the session of Verify ran
  each locked check on the checkout, so code of the change ran inside the session, where it
  could change a locked file or a record of `.reports/runs/`.
  `lock` writes the member `step_manifest` of the acceptance lock, in the form of
  qory's contract `contracts/harness/v1/step-manifest.schema.json`: one step per check,
  with the id `<criterion>-<n>`, its command, the Result file of targeted in the build plan,
  the minutes of `targeted_checks` and every locked file as `read_only`, and `put_back`
  with the base commit of each repository, the folders of the locked files, the Files cells
  that the second run keeps and the steps that run again. `lock` stops when the run pulled
  no build plan or the plan has no Result file of targeted, and `lock --verify` computes
  the manifest again and fails on a difference. The stack entry `verify-implementation`
  declares
  `before_session: {artifact: acceptance-lock, member: step_manifest, pinned_by: {artifact:
  acceptance-criteria, member: criteria.version}, pushed_by:
  write-acceptance-checks}`, and qory writes the results to the folder of
  `qory.step_results`. The entry `record-demos` declares the same `before_session`: when the
  work item has demo scenarios, it is the first session of the Verify run, and qory runs the
  steps once, before the first session, and starts `verify-implementation` after it only
  when both declare the same. Only the object `qory.review_session` marks a review session,
  not `qory.step_results`, which qory writes for each session of a run whose steps ran:
  `preflight`, `demo run`, `film` and `film pages` in `record-demos` with step results start
  the app as before. In Verify, `run locked` and `run locked --second-run` run no check:
  they judge `first/<id>/` and `second/<id>/` of that folder, and each check of their
  records has `step`, `result_sha256`, and `no_result`, `stopped` and `oom_killed` when they
  apply. A timeout gets "Make the code that the locked check of ac-1 runs faster, or report
  to a member.", and the record has the minutes of the step manifest as `limit_minutes`.
  `run locked` without `qory.step_results` exits 3 with "Run Verify on a qory that runs the
  locked checks before the session.". `matrix` counts a record only when each result that it
  judged is in the step results with the SHA-256 that it records, so a record that the
  session wrote counts for nothing, and so does a record of the second run with
  `ran: false`. `tamper-reviewer` reads the log of each locked check. The harness needs a
  qory that runs `before_session` steps and writes `qory.step_results`. In Verify,
  `run locked` and `run locked --second-run` read no build plan, which the start of Verify
  lacks: the Result file of each check comes from the step manifest. `matrix` reads a
  `result.json` of at most 1 MiB, as `run locked` does. qory picks the lock version that it
  runs by the pin rule of the process, which the `index.json` of a pull cannot show. In a
  session with `qory.step_results`, `run locked`, `run locked --second-run`, `lock --verify`
  and `matrix` read the version that `source.json` names, from the artifact folder or with
  `qory artifact pull acceptance-lock --version <N>`, and parse only bytes with its SHA-256.
  A difference gives "Report to a member: acceptance-lock version 3 differs from the version
  that qory ran.", and a `--version` of another version, after the approval gates, "Report
  to a member: qory ran acceptance-lock version 1, and lock --verify was given version 2.".
  With no `--version`, a lock that `index.json` lists as withdrawn, and a version of
  `source.json` that it lists as none, as a withdrawal or as one of a cancelled run, exit 3,
  as "Report to a member: qory ran acceptance-lock version 1, which a cancelled run wrote.".
  A failed pull of the lock names the verb that was run, in Build too, as "Run `qory
  artifact pull acceptance-lock`, then run locked again.". In such a session the
  index.json of Verify may list no build plan, and `lock --verify` then checks the manifest
  as written: each kept file in a put-back folder and no locked file. Each step keeps the
  Result file of its targeted row.
  A `result.json` whose `pass` is not its folder is red with "Report to a member: the
  result of the locked check of ac-1 is of another run of the step.", and a Result file
  that the commit under review has with `Remove "out/junit.xml" from the commit: the locked
  checks write it.`. qory's `stop` and `refused` lines are cut to 100 characters with their
  control characters escaped. A committed link on a folder of the path of the Result file,
  such as `out` to `fake/` beside a committed `fake/junit.xml`, is red with that line too.
  A Result file with `//` or a `/` at the end of its path is looked up without them, and a
  git fault in that look-up, a failed `git ls-tree` or a further repository whose HEAD git
  cannot read, is red with no result, with "Report to a member: git failed on the commit
  under review for the locked check of ac-1.". `lock` and `lock --verify` stop on a step
  manifest with `//` in a path, with "Lock the checks again: the step manifest has a path
  with //.", and on a step whose `repository` has no locked file. In Verify such a step, or
  a Result file below `.qory/repositories/` in no repository of a locked file, is red with
  no result: "Report to a member: the locked check of ac-1 runs in a repository with no
  locked file.". A review session with no `qory.step_results` ends `run locked` on
  "Run Verify on a qory that runs the locked checks before the session." before the rule for
  Build's commits.
  In a review session, whose `$QORY_HARNESS_HOME/inputs.json` has the object
  `qory.review_session`, with or without `QORY_RUN_ID`, or whose file of `--inputs` has it,
  `run targeted`, `run lint`, `run types` and `run build` exit 3 with the kind of the
  call in "Run lint in Build: a review session runs no command from the checkout.", and
  `probe` with "Run probe in Build: a review session runs no command from the checkout.".
  `run locked` then reads only the home copy, and exits 3 without one. A home copy that
  cannot be parsed exits 3 with the verb of the call in "Restore
  $QORY_HARNESS_HOME/inputs.json as qory wrote it, then lock --verify again.". Verify step 4
  gives `lock --verify --version` the version that `source.json` of the step results names,
  and ends with "The change was not verified, because the step results name no lock
  version." when the run has no `qory.step_results` or the file names no version. A version
  that is newer than the approved one gives the point "A member approved acceptance lock
  version 1, but version 2 is newer, so the change was not verified.", as before.
  `tamper-reviewer` reads that version of the lock, not the newest one, and
  `review-implementation` reads a line "Restore the history of <repository> on its HEAD,
  then verify again." as a repository, not a locked file, as Verify does. In Verify, a
  locked file directly in the top folder makes the top folder a check folder, as qory then
  puts back the whole repository.
  `lock` stops when the bytes of the build plan differ from `index.json`, and on a link to
  an absolute path or to nothing on the path of the Result file; it names a further
  repository in the step manifest as `QORY_RUN_REPOSITORIES` does. `lock --verify` fails
  when the lock records another SHA-256 of the build plan than `index.json` lists or than
  its file has, on a step manifest with no `put_back`, and on a repository of the manifest
  with no locked file. The lock schema requires `step_manifest` after the other members, so
  a bad `commit` of a draft is its first finding.
- The push check of `acceptance-lock` takes `--clone <folder>`, a read-only clone of the
  pushed commit, and fails a lock whose check file differs from its SHA-256 there, or is
  missing there. It reads the files without following a link and runs
  nothing from the clone. A file with `repository` is read in the clone of that further
  repository, at `.qory/repositories/<path>`. Without `--clone` it compares no file.
- A role note can name the roles `planner` and `check-writer`. `plan-implementation` gives
  such a note to `build-planner`, and `write-acceptance-checks` to
  `acceptance-check-writer`. Before, the compose stopped on such a note.
- When your harness binds `planner`, `check-writer` or `spec-review` to another agent, a
  run's checks use that agent's output: its `Blocked:` lines, its changes to locked checks,
  and its review report. They read the bind from `roles.json` of the harness home that the
  checks or the tool guard run from, and none from `QORY_HARNESS_HOME`.
- A test checks that, in every stack with roles, the Claude Code settings allow each agent
  that a role names in `roles.json`, of a single or a group role. A stack has roles when it
  binds one or one of its modules provides one, so a stack or a module added later is
  checked too. In a test on Claude Code 2.1.332 with a scripted API, an agent with no
  allow rule started under `dontAsk`, and an agent with a deny rule was denied.
- `checks.cjs notes <agent> --tree` picks the role notes for the files of the whole working
  folder, as the listers of the registry list them: each skill may add one, and the first
  that returns a list sets the files. `running-a-software-workflow` adds a lister of the
  files that `git ls-files` lists. plan-implementation and Explore run it before each start
  of the code explorer that reads files. Explore adds `--inputs <input file>`, so for a run
  with no `target` in the input file the script reads nothing in the working folder, and the
  start gets `No role note: the run has no target, so <agent> starts with no files.` With no
  lister, the line is `No role note: no module of the stack lists files.`, and when no
  lister lists the working folder it is `No role note: no module lists files in this working
  folder.` A lister is `tree(cwd, env, plugin)`, with `plugin` the plugin folder of the
  verb, from which it finds the harness home of the run's lists, so a failed `git ls-files`
  stops `notes` with its fix.
- A module, such as a plugin of the software factory, can offer default check commands in
  `check-commands.json`, one row per kind of check and tool, such as a package manager.
  The build planner uses a module's command for a kind, such as `targeted`, only where the
  repository has no command that fits that kind. When two modules offer commands for one
  kind, set `harness.extensions.software-factory.check_commands` in `qory.yaml`, such as
  `{targeted: vitest}`; without it, the run of `plan-implementation` stops with that fix.
  The rows come from the modules of the harness home that the checks run from, and none from
  `QORY_HARNESS_HOME`. See `verbs/commands.cjs` of `running-a-software-workflow`.
- A repository can use the `targeted` commands of two modules or more, one per test tool. A
  `targeted` row of `check-commands.json` has `tests`, the globs of the test files that its
  command runs, and its command may have `{path}` or `{folder}` where the paths of the
  test files or their folders go. `checks.cjs commands` prints a `targeted` line for each
  module, and each line of the verb has the test files and the format of the Result file:
  `<kind> | <command> | <test files> | <result file> | <format> | module: <name>`. When a
  tracked file matches the `tests` of two modules, set
  `harness.extensions.software-factory.check_commands.targeted` in `qory.yaml` to one of
  them. A `check-commands.json` whose `targeted` row has no `tests` breaks the schema: add
  the globs.
- The table `## Commands` of a build plan and of a proposal has six columns: Kind, Command,
  Test files, Result file, Result format and Source. The `targeted` row has the globs of
  its test files in backticks in Test files. A glob is relative to the repository. Result
  file is a path or `none`, never empty. Result format is `junit` in a row with a Result
  file, and `none` in a row with none. A row with the command `none` has `none` in the
  three cells. A plan and a proposal whose table has the earlier four columns get the
  finding "Put a table with these 6 columns in ## Commands of build-plan.md.": add the two
  columns. A plan may have a `targeted` row per test tool, each with `{path}`, `{folder}`
  or neither.
- `checks.cjs lock` fills the `command` and the new required `format` of each check from
  the `targeted` row whose Test files match its path, kept checks too: the command filled
  with the path relative to the check's repository, and the Result format of the row. Each
  step of the step manifest gets the Result file of that row, relative to the folder of
  its repository, where qory runs the step. A path that no row matches, that two rows
  match, or with a character other than letters, digits and `. _ / @ + -` or a first `-`,
  is a finding of the lock with exit 1, which goes back to the writer: "Add a targeted row
  whose Test files match the check of ac-3 to the build plan, then lock again.", "Change
  the Test files of the targeted rows so that one row matches the check of ac-3." and
  "Rename the check of ac-3 to a path of letters, digits and . _ / @ + -, then lock
  again.", each with the path on its second line. So are checks of two criteria at two
  paths of one folder under a `{folder}` row: "Put both checks in one test file, or in
  separate folders.", with both paths. With any of these, the lock writes nothing and no
  step manifest. The push check of `acceptance-lock` finds the same, a command other than
  the filled one ("Set the command of the check of ac-3 to the command on the next line,
  then lock again."), and a `format` other than the row's. A lock with no `format` breaks
  the schema: lock again.
- `checks.cjs lock` runs each kept check whose command changed and that has `failed_with`,
  as `run targeted <path>` does, with the same checkout, time limit and record in
  `.reports/runs/`, and writes the exit of a red run as its `failed_with`; off the base it
  writes `"not_run": "branch-commits"` in its place. So the diff of the locks shows the new
  command and the run it rests on, and a relock with only new commands needs no writer. A green run,
  and a run that gave no result, exit 1 with "Write the check of <ac-N> again: its locked check …
  with the build plan's new command.", and the writer writes that check again. The opposite
  holds for a check locked as already met: it must pass with the new command, and a run
  that is not green exits 1 with the same line. With either, the lock
  writes nothing. For such a check alone, the compare with the newest lock, in the check of a kept
  criterion and of a relock, leaves out `failed_with` and `not_run`.
- `run locked` runs each check with the command of its row, in the top folder of its
  repository, and reads the Result file of that row in the check's `format`; in Verify, the
  Result file of its step. A check whose command is not that of its row is red with "Lock
  the check of ac-1 with the command of its targeted row in the build plan.". The untracked
  Result file of each row, in each repository, is no change of the checkout. `lock
  --verify` without the plan takes a Result file per step. `changes` lists a check whose
  command or format differs from its row under "Commands to lock again". The rule of one
  `targeted` row, with its fix "Write one targeted row with no {path} or {folder} in ##
  Commands of build-plan.md.", is gone from the check of a build plan and from every verb.
  The skill of the plans writes one targeted row per test tool, with `{path}` or `{folder}`.
- `checks.cjs probe` of a check under a `{folder}` row judges each run by the testcases of
  the check's file alone, so another test of the folder, or the exit status alone, decides
  nothing: the fault is caught only when a testcase of the check's file fails. A result
  file with a testcase that names no file ends with 4 and "Make the test tool write the
  file of each test into the result file, then probe again.", and one with no testcase of
  the check's file with "Make the run of the folder of <check> run its tests, then probe
  again.". The reader of JUnit keeps the `file` of each testcase.
- `checks.cjs run targeted` and `checks.cjs probe` run a path with the `targeted` row of the
  build plan whose Test files match it. `run targeted` with the paths of two rows or more
  runs each row once, in the order of the table, within the one time limit of the call, and
  is green only when the run of each row is green; with no path, each `targeted` row with a
  command runs once. Each row is judged by the reader of its Result format. The word of the
  command with `{path}` repeats once per path, and the word with `{folder}` once per folder
  of the paths; with neither, the paths go at the end, as before. With no path, `{folder}`
  is `.` and the `/` before it is left out, so `go test ./{folder}/...` runs as `go test
  ./...`, and the word with `{path}` is left out. A failed file runs once more alone with
  the command of the same row; under `{folder}`, its folder runs. A path that no row matches
  exits 3 with "Give run targeted paths that the Test files of a targeted row match.", and a
  path that two rows match with "Change the Test files of the targeted rows in the build
  plan so that one matches each path." `probe` exits 3 for such a check with "Probe a check
  whose path matches the Test files of a targeted row." or "Change the Test files of the
  targeted rows in the build plan so that one matches the check." So a folder, such as
  `tests`, exits 3 when no Test files match it: give the paths of the test files. The record
  of a run of one row has the command that ran, with its paths, as `command`, where it had
  the command of the plan before. The record of a run of two rows or more has `groups`, one
  `{ command, result_file, format, exit, state }` per row, and no `command`.
- Build's stage in the `process.yaml` of `software-factory` runs its workflows as sessions
  of one run (`shared_run: true`): `analyze-feedback` on new feedback, then
  `plan-implementation`, then `write-acceptance-checks`, each on its own loop of at most 2
  rounds, then a loop of at most 2 rounds of `implement-plan` and `review-implementation`.
  Each of these loops but the first has the one condition `unless: {track: fast-track}`. A
  last loop, of at most 2 rounds of `implement-fast-track` and `review-fast-track`, has
  `when: {track: fast-track}`. Each of `plan-implementation` and `write-acceptance-checks`
  ends `passed` and pushes nothing when no criterion changed since the newest acceptance
  lock and the run has no cause. Build needs a `proposal`, a `spec` and
  `acceptance-criteria`, and reads `demo-scenarios` when they exist. Its outputs are
  `pull-request` and `build-report`, both required, and `questions`, `build-plan`,
  `acceptance-lock`, `build-ledger`, `demo-script` and `screenshot`, which are optional. Its
  gate has the kind `none`, so Qory Apiary records the stage's approval with no member after
  a clean review, or with the member who accepts an escalation, and Qory Apiary sends the
  pull request after that approval. `artifact_types` lists `questions` by its name. The
  template's description says so; Build's says that Qory Apiary sends the change for review
  when the review is clean or a member accepts an escalation; Release's says that a member
  reviews and merges the change there.
- Reviewers, the builder and Verify work on one list of findings of the work item, which
  Qory Apiary keeps. Each finding has an id `f<n>`. Run **Update from harness** in each
  workspace: Qory Apiary checks a pushed build ledger against the schema that it stored, and
  a ledger with a reply fails the old schema.
  - A reviewer gets the earlier findings of the stage in
    `qory.review_session.previous_findings`. Its report repeats each earlier finding of its
    role that still holds, by its `id`, closes each one that no longer holds in `closes`,
    as `fixed` or `dismissed` with a reason, and lists at most 100 findings and 100 closes.
    A repeat keeps the severity that Qory Apiary stored. The `point` and the `file` of a
    finding are on one line with no tab or other control or format character, and `file`
    has at most 300 characters. A report that repeats or closes a finding of another role,
    or one id twice, counts as no report. An earlier finding that a report leaves out stays
    open. The verbs read qory's findings files up to 64 MiB, and a larger file exits 3.
  - A module adds the kinds of the source of a finding that it reads, with their labels, as
    `finding_kinds` of the registry. `core` reads `reviewer`, `check` and `hook`, and
    `software-factory` adds `criterion` and `scenario`. A findings file with a kind that no
    module adds exits 3.
  - `checks.cjs panel --previous <file>` starts each reviewer with an open finding, also
    when no path of the change matches its paths. `checks.cjs findings round --previous
    <file>` prints the open findings after the round, and its last line but one is `Checked <n>
    reports and the suite result: <b> blocking, <k> non-blocking open findings; <c>
    closed.`
  - `review-implementation` records no verdict after the round: qory posts the reports and
    sends the verdict. Verify still records its verdict, after qory posts its reports.
  - The builder fixes each open finding of every stage. The report of a step `fix:f<n>`
    has one line `Reply: fixed: <what changed>` or `Reply: disputed: <why>`; `step end
    done` exits with 1 without it, and the build-ledger row gets `reply`, which qory posts.
    `findings open` prints the source and the dispute of each open finding. The build
    report has the section `## Replies`, and `## Review rounds` has the column Source and
    no line "Frozen commit". `implement-plan` ends with "The change is ready for
    review: <k> planned changes built, <m> findings fixed, <d> disputed."
- The tool guard denies an agent's redirect to a brace list of more than one word, such as
  `> checks/{a,b}.check`, because zsh writes to each word. A brace list of one word, a quoted
  brace, a command with no brace and a brace list in the body of a here-document that `cat` or
  `tee` reads pass, up to the first body line with `$(`, a backtick, a backslash or a final `$`.
- The tool guard reads each locked file once in a call, so 500 locked files and a command of 300
  words stay within its limit of work. The pulls of one call share one budget and end 80 s
  after the call started at the latest, and a pull that has no time left fails, so the write
  is denied. The time of the pulls moves the guard's time limit of 20 s later, by 60 s at most.
- The tool guard compares the device and the inode of a written path with each locked file
  that has more than one link, so a hard link to a locked file is denied as that file, also
  when a lift of the check ended. A path that does not exist yet, or whose parent is a file, is
  allowed, a locked file that is gone is no link, and any other failed read of either path
  denies the call.
- `checks.cjs changes` lists the acceptance criteria that changed since the newest
  acceptance lock and writes `.qory/build/changes.json`. The workflows `plan-implementation`
  and `write-acceptance-checks` run it after `resume`. With no changed criterion they start
  no agent, push nothing and end `passed`, also when a build plan is newer than the lock.
  With changes, the build planner changes only the deliverables that list a changed
  criterion, and `check build-plan` finds any other changed deliverable. The acceptance
  check writer writes checks for the changed and added Tests criteria only, starts its draft
  from the newest lock, and keeps each check of an unchanged criterion whole. `run locked
  <criterion>...` runs only the new checks. With no lock, no build plan or no approved
  criteria, the run is full, as before.
- The tool guard lifts a locked check file for the acceptance check writer when the lock that
  counts lists it, and every check at that file is a check of a criterion that the newer target
  criteria version changed or no longer has. A file with a check of an unchanged criterion,
  every other agent and the main session stay denied, and so does every file when the
  target cannot be read. `lock.writable` of the type `acceptance-lock` decides this from the
  lock and the criteria, and the guard reads no `changes.json`; it keeps every file locked when
  the type has no `lock.writable` or the function throws. In a run, the lift pulls
  the target version by its number. It reads only the versions that these pulls returned, and in
  them only the files that `index.json` lists for the version, so a file or folder in
  `.qory/artifacts` that no pull returned or the entry does not list counts for nothing, and it
  reads `index.json` again after the last pull. A pull that fails or has no time left, or an
  `index.json` that changed during the pulls, lifts nothing, and the deny of the locked file
  then has a third line with the cause and the command to run again. Outside a run it reads the artifact folder,
  which an agent can write. A check of a criterion that left Tests stays locked. A forged
  `.qory/build/changes.json` can steer what `plan-implementation` plans: `keptFiles` and
  `lock --verify` reject a wrong result. The check of a build plan reads no `changes.json` that
  is a link or has more than one link. Two limits stay: a hard link outside the working folder to a
  locked file passes the file tools, which `keptFiles`, the push check and `lock --verify`
  catch, and a brace range of one word, such as `{b..b}`, passes the brace rule, which skips the
  main session.
- Each check of an acceptance lock has `criterion_sha256`, the SHA-256 of the text and the
  check of its criterion in the criteria version that the lock locks. `lock` fills it, and
  the push check recomputes it. A new lock keeps `sha256`, `path`, `command` and
  `failed_with` of the check of each criterion with the same `criterion_sha256`.
- A criteria version that a person's note links, with a `decision` and a `decision_at`,
  opens a new acceptance lock when `decision_at` is later than the newest lock. The
  prefixes `gd_`, `es_` and `rc_` are free text, `an_` is the answer to a question, and any
  other prefix is refused. For an answer, each live criterion that the version changes or
  removes, a Demo criterion included, needs an answered question about it after the lock;
  a lock without `/criteria/sha256` counts every criterion as changed. A free-text note
  binds to no criterion, a known gap. The check and the push of `acceptance-lock` apply the
  same rule.
- An acceptance lock has `/criteria/sha256`, an object of the SHA-256 of the text and the
  check of each live criterion of the locked version, by criterion id. `lock` fills it, and
  the check recomputes it. The question rule compares it with the criteria version that is
  linked to an answer, so a push needs no older criteria text. The schema stays at
  version 1, and a lock made before the member counts every criterion as changed.
- A new acceptance lock keeps the checks of each criterion that did not change, as a whole
  list. When the push store lacks the newest lock, the check fails closed.
- The workflow `analyze-feedback`, which sorts the feedback that a person gave on a change
  into points: a fix, a change of a criterion, or a question. With it come the skills
  `workflow-analyze-feedback` and `sorting-feedback`, the agent `feedback-triager`, the
  custom type `feedback` with its push check, the rule for the question of a point, and the
  verbs `feedback open` and `feedback points`. `reply-writer` also adds the `reply` of each
  entry of a file whose path it gets from a workflow. Build's process entry starts the
  workflow on new feedback, which a member's note makes. An answer to a question is a source
  with the id `an_` of its note. `feedback open` prints
  after it a line `Question of <id>: <question>` with the question in the newest questions
  whose answer, or an earlier answer in its history, has the text of the note and its time
  to the second; each answer pairs with one note, in one order in `feedback open` and in the
  check of `feedback`: the sources of the newest version, then the open notes, and the check
  fails new sources in another order than `feedback open` prints them. When that answer has
  an option and a note, a line `Note of <id>: <note>` follows with the note as a JSON
  string, because the note of the work item has only the option's title, and a point of the
  answer may quote that note. A note of the kind `answer` with no id is a review comment or
  a reply, and is a comment. The comment that a member gives with **Run another round** has
  the id `rc_` of its note: it is a note of free text, as the note of a gate is, and a
  version can link to it. An answer approves a change of the criterion that its question is
  about: the check of `feedback` fails a new `criterion-change` of another criterion in it,
  which a member then decides in a question about that criterion. A point of an answer that
  adds a criterion stays a `criterion-change`; a person's comment that adds one is a `fix`
  with `"criterion": "add"`.
- The verb `feedback amended <output> --decision <id> [--same <point>]...`, which checks a
  draft of the acceptance criteria or the demo scenarios for the points of one source byte for
  byte against the newest version: it changes only the item of each point, adds one item at
  the end for a point with no item, and keeps every other byte, the order and the line ends.
  `feedback points` prints the groups of the criteria before those of the scenarios, and the
  group of the scenarios of a source only after its criteria version, unless the criteria
  wait. It prints as `waiting` the questions of a source that wait for an answer, the open
  questions about a point of the group, and the open questions about the output with no item
  asked at or after the time of the source, and a ripple point for each criterion checked by
  `Demo` that a linked criteria version changed, until a later linked scenario version.
  `feedback open` also lists each open question that a group waits for as "Waiting for an
  answer:", so the run ends with an `answer` point on it. The triager sorts an answer to the
  question of Build about a criterion that it cannot meet by the option that the member
  picked: `Change AC-N` and `Withdraw AC-N` as a `criterion-change` of the criterion of the
  question, and `Make it met another way` as a `fix`; the check of `feedback` fails a new
  answer with no point of that sort, and, for a `Make it met another way` pick, a
  `criterion-change` of the criterion whose `quote` is not in the note beside the option.
  The group of a `Change AC-N` pick has `wording`: the member's edit of the criterion in the
  note beside the option, after "Change AC-N: " up to a blank line, else the option's
  `proposal`, and the writer writes it. Limit: the member's edited wording of a Change pick
  is read after the English label "Change AC-N:", which Qory Apiary writes in the answer's
  note. With a translated label, the option's proposal applies in place of the member's
  edited wording. The group of an answer changes only the criterion that its question is
  about, and none when the question's `about` has no item, and `feedback amended` fails a
  change of another criterion with "Remove the change of ac-4."
- `analyze-feedback` writes each group of criterion changes of a source as a new version of
  the acceptance criteria or the demo scenarios, linked to that source: `spec-writer` or
  `scenario-writer` changes only the items of the group, `feedback amended` checks the draft,
  and `spec-reviewer` or `scenario-reviewer` reviews it. The writers report the points that
  the newest version already meets under "Already so:". Where the spec and a newer criterion
  differ, the build planner, the plan reviewer, the check writer and the code reviewer apply
  the criterion.
- A criterion that the build planner cannot meet as approved ends the run with one
  question about it:
  "What do you want to do with AC-3, "…"?", with the proof in its `context` and the answers
  `Change AC-3, "…"`, `Make it met another way` and `Withdraw AC-3, "…"`, and one `answer`
  point on it. For the check writer, `software-developer` and `software-debugger`, Build
  goes back to its plan, as the entry on the go-back above lists. The developer and the
  debugger report it with
  `Blocked: needs a change to criterion <ac-N>: <the change>`, and the session of
  `implement-plan` then ends that step `failed` and skips "The submission". `check
  points` exits with 1 for a `points.json` with no such point, and the check at the end
  stops a session that ends with such a `Blocked:` line and no `points.json`. Core's
  registry has the member `points`, the rules of `points.json`.
- The review of a step's file, which `step end <id> done` needs for the plan, the checks and
  each demo script, the first script of a scenario included. `plan-reviewer` and
  `check-reviewer` write `.step-reports/<agent>/<sha256>.json`, named by the SHA-256 of the
  file they reviewed, in the review report format, besides their text. With no such report
  for the file as it is, an invalid one or one with a blocking finding, `step end done`
  exits 1 with the reviewer to start, the path of its report and the ledger unchanged. The
  SHA-256 of the checks leaves out `commit`, `/criteria/sha256` and each `criterion_sha256`
  (`lock` fills the last two again, and the lock check and the push check verify them
  exactly) and takes the `sha256` of each listed file from the working folder, so `freeze`
  and `lock` keep it, and an edit of a check file after the review does not. The call with
  no flag records nothing and prints the path of the report,
  so the session runs it before each start of the reviewer and after each review. `step end`
  of a demo script compares `--script-sha256` with the reviewed file. `check-reviewer`
  starts once for the first review of the first script of each demo scenario; each later
  review of that script, as after a finding or after a lost session, and each correction
  share 2 starts per scenario, and a start that writes only the report of an unchanged file
  counts toward no limit. The reviewed content changed when the path in
  the line "The report of this file is <path>." differs from the path that the call before
  the start printed. For `checks`, the reviewed content also includes the files that the
  lock lists. After the last of the 2 starts, which only the `starts` of those 2 shows, a
  review with only non-blocking findings ends the step `done` on the script as it was
  reviewed, with no fix, unless the session started again after a lost session. The tool
  guard lets each of the two agents write only its report. Any edit after the
  review needs a new review, so `workflow-plan-implementation` fixes no sentence after the
  last one. Every other kind of step ends as before.
- The end check of a Build write session that ends without `points.json` stops the end while
  a checkout of `qory.start_commits` has a change that no commit contains, so that the full
  suite and the review run on committed work. A session counts when `qory.outputs` has
  `pull-request`, its checkout is writable, and it has no `qory.review`,
  `qory.review_session` or `qory.hook_session`. A change is a tracked, staged or untracked
  file that git does not ignore, or a changed submodule, outside `.qory/`. The finding is
  `Commit these changes, or remove a result file that a check left, then end the session: qory
  pushes only committed work.`, then
  `Not committed:` with at most 20 paths and their count. At the third failed check, the
  point is "The run left changes uncommitted." A session of a workflow that the registry
  lists under `writes_in_any_stage` counts in any stage, and a checkout with qory's merge of
  the base in progress has no such change. The check is the new registry member `end(io)`,
  which `running-a-software-workflow` adds; other stacks are unchanged.
- After a step that fails in a session with a step done, the Build session commits the files
  that the failed step left, before it writes the text of the change. `git reset -q <base>`,
  with the `base` of the last row of the build ledger, keeps each file and takes the commits
  of the failed step off the branch. The skill `workflow-implement-plan` lists the two
  commands for a commit: with the identity `qory` and `qory@localhost`, as `freeze` sets it,
  because `git commit` exits with 128 where no identity is set, with no hook and no
  signature, and with no path under `.qory`. `git reset -q` ends a merge or a cherry-pick in
  progress. The session takes no file out and sets no file back: when the commit has a file
  with a key, a path outside the plan, a new repository folder or a changed submodule, the
  scope check of qory's push stops the push, qory pushes no commit, and the run ends
  `push_scope_refused`.
- A proposal on the fast track has a sixth section, `## Commands`, after `## Track`: a table
  with the columns Kind, Command, Test files, Result file, Result format and Source, with
  one row for each of `lint`, `build` and `full`. `check proposal` and `push proposal` apply
  the rules of the Commands table of a build plan: each kind once, a Command of `none` with
  its reason in Source, and a Source of the form `repository: <file>`, `module: <name>` or
  `found: <file>:<line>`. A kind of a build plan other than these three is a finding in a
  proposal. The heading and the words of `## Commands` count toward no limit. A proposal
  with another track has the five sections and no `## Commands`. `writing-proposals` lists
  how `proposal-writer` writes the table, and `checking-proposals` lists what
  `proposal-reviewer` checks: each command and Source against the code explorer's report and
  the files.
- A `full` row of `## Commands` with a Command of `none`, or with an empty Command, is a
  finding, because qory starts the full suite from that command. In a build plan, the
  finding is "Write a command for full in ## Commands of build-plan.md." with the line
  "If the repository has no full test suite, add a step that creates one, and write its
  command in the row." In a fast-track proposal, it is "Choose the Standard track: the
  repository has no full test suite, and its build plan adds one." The finding for a missing
  `full` row has no line on `none`. `lint` and `build` keep `none` with a reason in Source.
  The `full` row of a proposal has the JUnit XML file of the suite in Result file, or `none`.
- A Source of the form `plan: d-<N>` in `## Commands` of a build plan is valid when `d-<N>` is
  a deliverable of the same plan. Otherwise the finding is "Write a step d-<N> in the plan, or
  cite another source for <kind>." A proposal has no such form. With no full test suite,
  `planning-builds` and `build-planner` make `d-1` create it, and the rows `full`
  and `targeted` have `plan: d-1` as Source.
  `checking-build-plans` makes a `full` row of `none`, and a row that cites a step that does
  not add the suite, findings for `plan-reviewer`. `writing-proposals` says to write the track
  Standard with no full test suite, `proposal-writer` never writes `none` in `full`, and
  `checking-proposals` reports a `full` row of `none` or empty.
- `## Track` of a proposal is read from its lines outside a code block, as the
  section check reads it (`trackLine`): a code block before the track line no longer
  gives the finding "Start ## Track of proposal.md with…".
- `run lint` and `run build` read their commands from `## Commands` of the approved version
  of `proposal` when the folder of `--artifacts` or `qory.start_artifacts` has one whose
  `## Track` is the fast track, which has no build plan. `run targeted` and `run types`
  exit 3 there with "Run lint or build: the fast track has no <kind> command.", and the
  record of a run has `build_plan` set to null. A proposal that is not approved, has no file
  in the folder, or has another track leaves the build plan as the source, and so does a run
  whose `inputs.json` does not have `track` set to `fast-track`.
- `software-factory` declares the scope check of `proposal`, the same command as that of
  `build-plan`, so qory runs `scope --plan` before the push of a session whose plan is the
  proposal, with `--inputs <inputs.json>` before `--base`.
- On the fast track, `freeze` proves the commits since the start against the kind of the
  approved proposal, as `scope --plan` does, and needs no build plan. It commits nothing
  there, because the proof reads only commits: an uncommitted change exits 1 with "Commit
  the change, then freeze again."
- `scope` and `freeze` take the step id `small-change`, the step of the fast track in the
  build ledger. On the fast track, `scope <step>` proves the commits since the start against
  the kind of the approved proposal, as `freeze` does, where it stopped with "Push a build
  plan before you change files"; an uncommitted change exits 1 with "Commit the change, then
  scope again." On the standard track, both verbs exit 2 for `small-change` with "Give
  <verb> small-change only on the fast track.", because no row of a build plan has that
  step. The usage line of both verbs is "Give <verb> deliverable:d-<N>, fix:f<N>, fix:p<N>,
  checks, --plan or, fast track only, small-change."
- The verb `revert-attempt --base <commit>` of `running-a-software-workflow`. It makes one
  commit, with HEAD as its parent, whose tree is the tree of the base, and moves HEAD, the index
  and the files to it, so that nothing is left uncommitted and no push needs a force. When HEAD
  has the tree of the base already, it makes no commit and exits 0 with "Nothing to revert", so a
  rerun after a crash goes on. It exits 3 with the fix first when the checkout has a change that
  is not committed, when the branch has no commit, when the checkout already has a path that the
  base adds (an untracked or ignored file, link or folder with such an entry, or a nested
  repository, found by the file system, whatever its case or normalisation rules), when a path
  that differs is a submodule on either side (a revert across a submodule stops), when a tracked
  file under `.qory` has a change in the checkout, when a rebase is in progress, and when the
  base is no commit of the checkout.
- `process.yaml` of `software-factory` declares `tracks` with the track `standard`
  (name "Standard", description "Shape writes a spec and acceptance criteria. Build then
  plans, tests and reviews the change in up to 3 rounds.") and the track `fast-track` (name
  "Fast track", description "For a small change to a text, a button name or the look
  (colour, typography, spacing, borders, corner radius or shadows) that keeps what the
  product does. The work item skips Shape and Verify's run. One session makes the change,
  and one short review reads it."). Explore's gate offers both, with `standard` first. Qory
  Apiary returns 422 for a verdict with a track that the gate does not offer.
- The stage Shape has `unless: {track: fast-track}`: Qory Apiary passes over the whole stage,
  with its output checks and its gate, for a work item on the fast track. The entry
  `write-specification` has no condition.
- `trackFix` of `lib/short-path.cjs` returns the finding "Set `track` in `short-path.json` to
  a track id of `process.yaml`: <ids>" when the track of `short-path.json` is no track id under
  `tracks` of `process.yaml`, which `trackIds` of `lib/template.cjs` lists. A test of the
  harness fails with that finding.
- The agents `walkthrough-writer` (tier balanced) and `walkthrough-reviewer` (tier thinking)
  and the skills `writing-walkthroughs` and `checking-walkthroughs` of `software-factory`.
  The walkthrough is made on the verified commit, with the risk on merge, and a walkthrough
  that fails blocks nothing. The reviewer checks each file line and each claim against the
  diff and returns its findings to the writer. A claim that stays disproved after round 2 is
  removed, and when the check script is still red after the removal the session pushes no
  walkthrough, so the run ends as it would have ended without it. The reviewer is the
  group `walkthrough-reviewers`, which no stack entry names as a `review_group`.
- The workflow `verify-implementation` makes the walkthrough after it pushes the
  verification and before the questions and the verdict: it runs `files`, starts
  `walkthrough-writer`, runs `check walkthrough`, starts `walkthrough-reviewer` for at most
  2 rounds, and pushes `walkthrough`. A failed walkthrough or a refused push ends nothing:
  the end line gets one more line, "The walkthrough was not stored: <reason>.", and the
  verdict stays as it is.
- The tool guard allows the verb `files` of the checks script in a review session, as it
  allows `matrix`.
- Rule 13 of `scripts/check.sh` accepts a `-reviewer` that a workflow starts when the
  reviewer is in that workflow's `review_group`, or when no stack entry, of one line or of
  many, names any group of the reviewer as a `review_group`. It still fails a reviewer in no
  group, and a reviewer in a group that another workflow names, even when the reviewer is
  also in a group that no entry names.
- The verb `files` of the checks script writes `.reports/changed-files.json`: for each file
  of the pull request from `base` to `head` its path, status (`A`, `M`, `D`, `R`), old path
  and similarity of a rename, whether `.gitattributes` marks it `linguist-generated`,
  whether it is binary, and its added and deleted lines, and the total of changed lines.
- The walkthrough has this layout: `# Walkthrough: <title>`, one header
  line with the start of the verified commit, then `## What and why` (at most 120 words),
  `## Changes, in <order rule>` (at most 7 groups, at most 2 sentences of purpose, one line
  per file, at most 2 Mermaid diagrams, `### Other changes` last), `## Criteria` (a table
  with the columns Criterion, Changes and Evidence), `## Risk on merge` and
  `## Not checked`. The check reads `.reports/changed-files.json`: each changed file is in
  exactly one group, a file moved with no change (`R100`) or generated goes under
  `### Other changes`, and a change under 30 changed lines has one group.
- The verb `film <scenario>` of `running-a-software-workflow`, which stores the evidence of a
  demo scenario from its pushed demo script, in `.film/<scenario>/`. It starts the app at the
  `App address:` of the build plan, signs in with the replay of `preflight`, and runs the steps
  in a page of 1280 x 720 px. A `film` scenario gets `<scenario>.mp4`, which ffmpeg makes from
  the frames of the page from the start of step 1 at real speed, and `<scenario>.vtt` with one
  cue per step. A `pictures` scenario runs with video off and gets `<scenario>-step-<N>.png`,
  one picture per step. `film pages <path>...` takes pictures of pages at 360, 768 and 1280 px,
  for the screen reviewers. A call ends within 585 s, so run the film call with a tool timeout
  of at least 600 s: 15 s to stop the runner, 35 s for the encode (measured: 29 s for 28,000
  frames with 18 CPUs, 61 s with 2) and 535 s for the runner. The runner's 535 s are 120 s for
  the start of the app, the browser and the sign-in, which share one deadline, and 415 s for the
  waits of the setup and the steps. A run past its limit exits 3 with "Shorten the waits or the
  steps of <scenario>.json, then film it again." and "The film ran past its limit of <n> s." A
  step `open` outside the App address fails. The waits of a setup count against the 415 s and
  also against the 120 s deadline, and `demo check` refuses a setup whose waits add up to more
  than 120 s. `demo check` refuses a step `open` outside the App address, as the run does. When
  the 120 s run out before the browser starts or during the sign-in, `film` exits 3 with
  "Shorten the sign-in steps of <scenario>.json, or make the app start faster, then film it
  again." and "The 120 s for the app start, the sign-in and the browser ran out before the
  browser started." ffmpeg gets what is left of the 585 s, at most 90 s and at least 5 s. A film
  keeps each frame that the page paints, so every cue of `<scenario>.vtt` lies within the film,
  and the runner returns its frames in a file, so the number of frames is no limit. The first
  frame is at 0 s, and the cue of a step is its title. A title with `-->` is refused before the
  film: "Change the Action of step <N> in the demo scenario so it has no "-->", then film it
  again." A call that fails after it made the folder `.film/<scenario>` removes it, and a
  missing browser keeps the folder.
- The check and the freeze of a demo script. `checks.cjs demo check` and the push check of
  `demo-script` compare the title, the evidence, the step count and the title and expected
  result of each step with the approved scenario by exact string, and `demo check` exits 1
  for a setup `open` whose address is outside the `App address:` of the build plan, with the
  fix first. The new verb `demo run <scenario>` runs a script once with video off and prints
  its sha256. `scripting-demos` freezes a script at its first pass in the build ledger,
  starts `check-reviewer` on the first script and on each change to a frozen script, and
  `demo check` exits 1 for a third correction in one run. The call of `preflight` moved from the
  run of the locked checks to before the first run of a script, and it reads the drafts in
  `.demo/`. `demo check` and the push check of `demo-script` also refuse a script whose
  waits add up to more than 415 s: "Shorten the waits in <script> to at most 415 s in
  total.", with the line "They add up to <m> s (a wait with no timeout_ms counts 5 s), and a
  demo run has room for 415 s of waits." The waits of the setup count too.
- Rule 14 of `scripts/check.sh`: no agent reaches a skill `running-a-*` or `workflow-*`,
  by a reference `${qory:skills/<name>}` in its file or in a skill that it reaches. qory is
  to compose the session of a hook's agent with that agent and its skills only, so a
  workflow skill there would let the agent run a workflow or record a verdict.
- The session of a hook's agent: a session whose `inputs.json` has `qory.hook_session`, with
  `report` set to the absolute path of the hook's report file. There the tool guard applies
  the rules of a reviewer session: the main session writes only that path, an agent writes
  no file, no agent starts, and the shell runs only read commands, so no `qory` command and
  no verb of the checks script runs. A `qory.hook_session` with no usable `report` allows no
  write. The end check runs no check in that session, because qory checks the hook's report
  after its agent exits. `reviewing-changes` takes the report path from
  `qory.hook_session.report` first, then the report folder of a review session.
- The review session of Build. `workflow-review-implementation` reviews the change inside
  its session: it starts each member of the group role `reviewers` that `checks.cjs panel`
  starts for the paths of the change, in turn, as agents of the session. `code-reviewer`,
  `test-reviewer` and `acceptance-reviewer` are members with no `paths`, so they start for
  every change. Each writes one report, `<reports>/<agent>.json`, where `<reports>` is
  `qory.review_session.reports` of `inputs.json`. qory runs the full suite on the pushed
  commit after the session before it, and passes in `qory.review_session.suite_result` the
  absolute path of a file with its result, `{exit, output_tail}`; qory writes the finding
  of a locked check that fails. The new verb `checks.cjs findings round <reports>
  --reviewers <names> --suite <file>` reads each report and the suite result once; a
  reviewer with no valid report and a suite with an exit other than 0 or with no result are
  one blocking finding each. While a finding is blocking, it exits 1. The
  session records no verdict after the round: qory posts the reports to the findings of the
  work item and sends `changes-requested` while a blocking finding of the stage is open,
  else `passed`. The session writes no build report and no submission text. Build is a
  loop of at most 2 rounds of `implement-plan` and `review-implementation`, which Apiary
  runs. Rule 13 of `scripts/check.sh` fails when such a workflow starts a `-reviewer` agent
  that is no member of its `review_group`, or when a member of a group is no agent that a
  module defines.
- A build plan has no `locked` row in `## Commands`: each locked check runs with the command
  of the `targeted` row of its path, and `{folder}` in a `targeted` command covers a tool
  that runs a folder. A plan with a `locked` row gets the finding "Remove the locked row
  from ## Commands of build-plan.md: the table has no kind locked."
- The tool guard knows a review session: a session whose `inputs.json` has
  `qory.review_session` as an object. There it allows agent starts, and an agent whose type
  ends in `-reviewer` writes only `<reports>/<agent>.json`, with a name of lower-case
  letters, digits and hyphens that is not `full-suite`, and no link or `..` on the way. Its
  type is `harness:<name>` on Claude Code and a role of the composed home on Codex, and it
  runs only read commands. No other call writes in `<reports>`. A session with `qory.review`
  or `qory.review_session` writes no `inputs.json` of the harness home, and nothing below a
  home that lies outside the working folder. A path that a shell variable makes, a script
  that a later call runs, and a path that code joins from parts still pass; the read-only
  mount of the home in a walled run is the main control. Every other rule follows the
  access of the session, as before. In every other session the guard denies the write tools
  to a `-reviewer` agent, as before.
- The workflow `record-demos` of `software-factory`, which films each approved demo scenario
  that has no `demo-evidence` for the commit of the work. The session runs `preflight`, then
  `film <scenario>` for each scenario, starts the agent `demo-reviewer` (tier `balanced`, skill
  `checking-demos`) on two frames of each step, pushes the `demo-video` or `screenshot`, and
  writes and pushes the `demo-evidence` with `film record`. The reviewer gives each step
  `passed`, `failed` or `not-reached`, and sorts a failed step into `product`, `script` or
  `setup`. A scenario of the evidence `pictures` is filmed with `film <scenario> --film` when a
  step shows a change over time. A setup fault is retried once, then records failed
  `demo-evidence` of the class `setup` for each scenario with no evidence and ends the session
  with `changes-requested` and the points to fix, after which the work item returns to
  Build. A cause outside the
  repository ends with `escalate`, and the script marks each cause with a last line "Kind:
  outside" or "Kind: setup": a variable that the workspace lacks, a missing browser or ffmpeg,
  an ffmpeg that does not finish and a full disk are outside, and a sign-in that fails with
  every variable set is setup. A full disk or an ffmpeg timeout gets one retry, then the
  session escalates.
  A rerun films all scenarios again when one has no `demo-evidence` for the commit and the
  script version, or evidence that it failed, and `film todo` lists the `demo-evidence`,
  `demo-video` and `screenshot` of removed scenarios, which the session withdraws. The stack
  entry is `record-demos: {tier: light, access: write-no-push}`,
  with no `plan`: `film`, `preflight` and `demo run` read the approved `build-plan` from
  `qory.start_artifacts` only in a run, whose `inputs.json` in the harness home has
  `qory.run_id`. They exit 3 without `--inputs`, or with an `--artifacts` that is another
  folder; with an empty
  `qory.start_artifacts`, a run with no store, they read the artifact folder of the session.
  Outside a run, `preflight` reads the artifact folder of the session when it has neither
  flag, and `film` reads the plan from `--inputs` or `--artifacts` only. The workflow
  never starts `demo-author`, so a stack without `browser-screens` composes it;
  `scripts/check.sh` uses a test workflow `fixture-demos` for the compose failure of a role with
  no agent.
- One `demo-video` fits one qory version. `film` encodes with `-crf 28` and a bitrate cap
  `min(1500, floor(0.8 x 25,153,536 x 8 / 1000 / seconds))` kbit/s, 300 for a film of 535 s.
  The text of a film of random full-frame motion can be unreadable at the cap. The encode took
  29 s for 28,000 frames with 18 CPUs and 61 s with 2 in a `debian:trixie-slim` container.
  `film frames <scenario>` takes two pictures of each step for the
  reviewer, `film todo` lists what to film and withdraw, and `film record <scenario>` writes
  the `demo-evidence` file.
- The push check of `demo-script` reads the newest `build-ledger`. It fails a script that
  differs from the one that the newest done step `script:<id>` froze, unless the ledger has
  the step of the next correction, and it fails a change after 2 corrections in one run.
  `demo check` treats a frozen script that the newest `demo-evidence` faults with the class
  `script` as a fault to correct.
- The module `browser-screens`, which the `software` stack lists after `software-factory`.
  It ships the agent `browser-demo-author`, on the tier `balanced`, which fills the role
  `demo-author`, and the skill `scripting-demos`. `workflow-implement-plan` loads that
  skill by name after its last deliverable and before its first finding fix. For each
  approved demo scenario with no demo script, the skill starts the agent, which writes only
  the browser actions of the scenario (open, click, type, press and wait), and then builds
  the script and pushes it. The title, the expected result of each step, the evidence and
  the version of the demo scenarios come from the approved scenario, so no agent types them.
  No entry of `software-factory` references the role `demo-author`, so a stack without the
  module composes, `implement-plan` included. A compose of a stack whose workflow starts
  that role with no module to fill it fails with qory's fix "Add a module that fills
  agents/demo-author, or drop <workflow> from the workflows and process."
- Shape decides per ticket whether the ticket gets a demo. A ticket that changes what
  people see on a screen gets at least one criterion checked by a demo, and its demo
  scenarios. A ticket that changes nothing people see on a screen is checked by tests
  alone, and Verify films nothing for it.
- `checks.cjs demo check` and `checks.cjs demo write <scenario>`, verbs of
  `running-a-software-workflow`. `demo check` exits 1 with the fix "Add a module that
  writes demo scripts, such as browser-screens, then run another round." when
  the approved demo scenarios have a scenario and the composed harness has no skill
  `scripting-demos`, and otherwise lists the scenarios that have no demo script. `demo
  write` builds `.demo/<scenario>.json` from the approved scenario and the actions in
  `.demo/<scenario>.actions.json`, and checks it against `demo-script.schema.json`.
- The parts of Verify that exist. The agents `tamper-reviewer` and `verification-reviewer`,
  which the `verify-implementation` session starts, and which read `commit`, `diff`,
  `reports` and, from the second round, `previous_findings` from `qory.review_session` in
  `inputs.json`, stop with no report when `commit`, `diff` or `reports` is missing or the
  file of a given `previous_findings` cannot be read, go on with no `previous_findings` as
  the first round, and each write one report to `<reports>/<agent>.json`, with the skills
  `checking-tampering` and `judging-criteria`: the first reports a changed file that a
  locked check runs or imports and that the lock does not list, and each test that the
  change newly skips or marks with skip or xfail; the second lowers a state of the
  verification matrix whose evidence does not show it, never raises one, and writes each
  lowered state as one `blocking` finding. The verb `matrix --version <N>` writes the draft
  `verification.json` and `.reports/matrix-record.json` from the records of `run locked`,
  the demo evidence and Build's ledger, so no agent types a state, with the line of model
  families, such as `claude` and `deepseek`, or `unknown`. In a check, `verification`
  refuses a state above that record and a missing record. A test shows that a
  forged local lock passes Build's early check and fails Verify's `lock --verify --version`.
  The registry of the checks gains `questionRules`, rules for the questions about an output
  of a type; `software-factory` registers one for `acceptance-criteria` that refuses a
  question with the answers `Change AC-N`, `Make it met another way` and `Withdraw AC-N`, or
  a new question in a check of a folder with a `Blocked:` line on its criterion, unless it
  has 3 options, one of each answer with the number of `about.item`, a `proposal` on the
  Change option, the paragraphs `**Why:**` and `**Checked:**` in its `context`, and a
  lower-case `about.item`. `matrix` pulls the criteria, the demo evidence and the build
  ledger from the run, because an agent can change the local store, and a criterion that
  rests on a type that cannot be pulled is not verified. `matrix` counts only the newest
  record of `run locked` for the lock and commit and the run id of the session, and only
  when it is a full, clean run with results; `run locked` exits 3 for a commit that tracks a
  file under `.reports/`. The two agents are the group role `verify-reviewers` of
  `software-factory`, with no `paths`. `workflow-verify-implementation` and the stack entry
  `verify-implementation` (`write-no-push`, `judges: false`) run the first session of
  Verify: the lock at the approved version, `run locked`, `matrix` and the push of the
  verification, with no question. The review session `review-verification` then starts both
  reviewers and runs the round, and qory sends the verdict: a criterion that is not met
  makes it `changes-requested`, and it is `passed` only when every criterion is met, no
  scenario of the commit has a failed verdict and no finding is blocking. `judging-criteria`
  and `verification-reviewer` read the pushed verification at
  `qory.review_session.verification`, and read `suite_result` as optional. `checks.cjs
  findings round`
  takes `--suite` as optional: with no flag the round has no suite finding, and a given file
  that is missing, unreadable, failed or all skipped is still one blocking finding. The
  check of `scripts/check.sh` for the group of Verify reads `review_group` of the stack
  entry.
- Verify's stage in `process.yaml` of `software-factory`. Its workflows run as sessions of
  one run (`shared_run: true`). `record-demos` runs first, when the work item has
  `demo-scenarios`. Then `verify-implementation` runs, and `review-verification` after it.
  After a `changes-requested` of that review, the work item returns to Build, at most 2
  times. The stage needs `pull-request`, `spec` and
  `acceptance-criteria`, and reads `acceptance-lock`, `build-ledger`, `build-plan`,
  `demo-scenarios` and `demo-script` when they exist. `verification` is the required output;
  `demo-evidence`, `demo-video`, `screenshot` and `walkthrough` are optional. The stage ends
  at a gate at which a member approves the result. Before, the stage ran no workflow.
- `checks.cjs destinations --inputs <file> <id>...`, a verb of `running-a-workflow`. It
  checks the ids of the destinations that a session reads against `destinations` of the
  inputs.json at `--inputs`: each id is `tg_` and 16 characters, listed there with a
  `target.address` and given once, and the call has at most 100 ids. With no finding, it
  prints the ids alone on stdout, one per line, and exits with 0; each finding exits with 1,
  and an inputs.json with no list `destinations` exits with 3.
- `targets.json` in a proposal version: `{"targets": [{"id": "<id>", "why": "<text>"}]}`, 1
  to 20 destinations that the changes of the proposal go to, each an id of `destinations`
  once, with a `why` of 1 to 500 characters on one line. Each part of `## Proposed
  solution` opens with the line `` Destination: `<id>` `` of a target. `writing-proposals`
  and `proposal-writer` write it, and `check` and `push` of the type `proposal` with
  `--inputs` require it when the inputs list `destinations`. They refuse an unlisted or
  repeated id, more than 20 targets, a `why` that is empty or longer than 500 characters,
  and a `sources.json` container that starts with `tg_` and is no listed id. An empty
  `destinations` list is no list.

- A tier for each workflow of the `software` stack, and a plan for each write workflow. Each
  entry of `workflows` in `stacks/software/qory-stack.yaml` sets `tier`, the tier whose
  model and effort the workflow's session runs on: `thinking` for `analyze-request`,
  `write-specification`, `write-requirements`, `record-technical-decisions`,
  `plan-implementation` and `review-implementation`, and `balanced` for `draw-mockups`,
  `write-demo-scenarios` and `write-acceptance-checks`. Each entry with `access: write` also
  sets `plan: build-plan`. `software-factory` declares the scope check of `build-plan` under
  `scope_checks` in its `qory-module.yaml`: `workflow-checks.cjs scope --plan`. The command
  takes `--base <start commit>` and `--artifacts <folder>` as its last arguments. With the
  base, `scope --plan` runs the checks that `freeze` runs on the commits since the base, by
  the same code, as it did before: one command checks the paths of the commits against the
  Files of the build plan and scans their files, names, messages and headers for keys and
  repositories. `workflow-checks.cjs` runs `scope` as it runs `push`, and exits 2 on any
  other verb. `.github/workflows/check.yml` builds qory at `afee80c`, the merge of
  qoryai/qory#136, which reads `plan` and `scope_checks`, in place of `0e02282`.
- The workflow `implement-plan`, with `tier: balanced`, `access: write`,
  `plan: build-plan` and `judges: false` in the `software` stack. Its session builds each
  planned change of the build plan that the build ledger does not list as done, in the order
  of the plan, then fixes each open finding: the findings of `open-findings.json` in the
  inputs folder, which qory writes from the last round of review, the `blocking` ones first,
  and, after Verify returned the work item, each point of the verdict that `work-item show`
  lists in `inputs` with `"from": "return"`, numbered `f<N>` after the highest id of the
  review. Each is one step of the build ledger, `deliverable:d-<N>` or `fix:f<N>`. A step
  starts `software-developer` at most twice and `software-debugger` once; after each start,
  the session runs `scope`, `run lint`, `run types`, `run build` and the targeted checks of
  the step, and with every check green, `freeze` commits the step and `step end done`
  records it. After a third red attempt, `step end failed` records the step with its 3
  attempts, so it stays open in the build ledger and the build report, and the session ends
  with no point and starts no later step. When the session ran no `step end done`, the run
  has no commit, and the session ends with one `run_again` point, "The run stopped, because
  the checks still fail after 3 changes to <the step>.", and `changes-requested`, so the
  next round builds the step again. A writer's line
  `Blocked: needs a change to the build plan: <the change>` makes the session change the
  build plan, and `checks.cjs report` accepts that line. A screen change with no demo and a
  criterion that the writer cannot meet send Build back to its plan, as the entry on the
  go-back above lists. Any other `blocked` report ends the run as "Failures" of
  `running-a-workflow` lists. Before the steps, the session withdraws the demo script of
  each demo scenario that a rework of Shape removed, approved ones too, with
  `qory artifact push demo-script --name <scenario> --withdraw`. It skips a name with no
  version outside cancelled runs, one already withdrawn and one that a member uploaded, and
  writes "<scenario>: removed by Shape, still on the gate" for each such upload and each
  withdrawal that exits with 4. After the last step, and after a step that fails, the
  session starts `submission-writer` and runs `checks.cjs report-build`, which writes
  `build-report.md` and the outbox file `pull-request.json`, which qory pushes, then runs
  `check build-report` and pushes `build-report`, as `review-implementation` does. A stop on
  the build plan runs none of these, and neither does a session that ran no `step end done`,
  because qory opens a pull request only from the commits of the run. `submission-writer`
  describes what the round built, also after a step that fails. When the end check fails
  three times, the session records `escalate`, as every workflow does. The session starts no
  reviewer.
- The agents `software-developer` and `software-debugger`, which fill the roles `developer`
  and `debugger` of `software-factory`, and the skills `changing-code`,
  `debugging-failures` and `making-small-changes`. `making-small-changes` has nine rules for
  a change of code: the approved plan is the floor, and "small" decides how each part is
  built, never whether. Both writers load it before they change code, and end their report
  with the line `Left out: none`, or with `Left out:`, one line `- <item>: <risk>` per item
  left out and per `shortcut:` comment, and the line `# End`. `code-reviewer` and
  `acceptance-reviewer` load it before they write a finding, and report a finding on one of
  its rules as `non-blocking`, unless the finding also breaks a criterion.
- Pictures in the technical decision record. `writing-decisions` follows the picture rule of
  `artifact-text` and keeps the form of the record: a decision whose chosen way changes how
  two parts call each other, or a flow of states, may end with one Mermaid diagram, drawn by
  `visuals`. The check of the type `decision-record` refuses, each with a fix line that
  starts with the fix: a Mermaid block with no closing fence ("Close the Mermaid block of
  decision-1 with a line of 3 backticks.", with the length and the mark of the opening
  fence), and a block that Qory Apiary draws, also one in a quote or a list item, whose
  fence is not at the start of the line. It also refuses a
  block that Qory Apiary does not draw as a diagram: a fence that is not lower case
  `mermaid` at the start of its line with no other word, a first word that is not a type
  that Qory Apiary draws, a syntax that loads an address, more than 20,000 characters as
  Qory Apiary measures them, and a flowchart with more than 200 edges.
  `lib/mermaid.cjs` reads the text as Qory Apiary draws it, without the characters that Qory
  Apiary strips, and counts every link of a flowchart, because Qory Apiary sets the limit
  but has no edge count. The 450 words of a record leave out its diagrams. Qory Apiary
  strips each `click`, `link`, `callback` and `links` statement line and the front matter,
  and the check refuses neither. A line that starts with `|` counts toward the 450 words
  unless it forms a table with a delimiter row. Where the check cannot tell whether a table
  starts, such as in a quote or a list item, the lines count. In a text with over 50,000
  table cells (lines times the most `|` on a line plus 1) every such line counts, as Qory
  Apiary shows that text as written. The check finds a Mermaid fence behind quote or list
  marks in one pass over the line, where a long run of marks took quadratic time. In every
  Markdown document, a fence line inside a block of HTML opens no code block, as Qory Apiary
  does, so the text after the block counts. A line of 3 or more backticks or tildes with
  text after them closes no code block, and a code block in a list item or a quote ends with
  the item or quote, so the words after it count, as in Qory Apiary. The decision record has
  no `![` or `<img` anywhere, code blocks and diagrams included, and you write `\![` outside
  code for a literal `![`: the new option `everyImage` of `links` in `lib/markdown.cjs`,
  which no other type sets, refuses each one. `checking-decisions` has the reviewer judge
  each diagram, and `decision-writer` and `decision-reviewer` load `visuals` when the record
  has one.
- The check of every Markdown text refuses a line with 60 or more levels of nesting and a
  text with U+FFFD, because Qory Apiary shows such a text as plain text. The levels of a
  line are the larger of its quote and list marks and the depth of the list items that its
  indentation opens. The fixes are "Remove the deep nesting from <file>: line <L> has <n>
  levels, and the check allows 59." and "Save <file> as UTF-8: Qory Apiary shows it as plain
  text.", each with a line that quotes the first line that holds it. `shownAsText` in
  `lib/markdown.cjs` makes the check, and `links` calls it, so each type that checks
  Markdown text gets it. It does not count the nesting of inline marks, such as emphasis in
  emphasis, which also reaches the limit of 128 levels. Where the reading of code blocks
  cannot tell whether a fence starts in a list item, the words count. So do a list mark
  with no text right after a line of text, which is text and not an empty item, and a number
  other than 1 right after a line of text.
- `checks.cjs step end <id> done --report <file>` exits 1, and records nothing, when the
  report has a list `Left out:` that `report-build` cannot read. The first line is "Fix the
  list Left out: of your report.", and a line for each cause follows. `step end failed` is
  not checked.
- The agents `security-reviewer`, `data-reviewer` and `failure-reviewer`, and the skills
  `checking-security`, `checking-data-changes` and `checking-failure-handling`. Each agent
  loads `reviewing-changes`, `judging-findings` and its checking skill, writes one JSON
  report, and reports a finding as `blocking` only with the proof that its skill lists: the
  hole, the data or the failure, traced through the quoted lines to its result. The module
  `software-factory` declares the group role `reviewers` and lists the three agents under
  `provides.agents.reviewers`; each agent file sets `paths`, so `checks.cjs panel` starts
  `security-reviewer` for a change in authentication, authorisation, secrets, cryptography,
  input from outside, dependency, container, infrastructure code or CI workflow files,
  `data-reviewer` for a change in migrations, schema files or models, and `failure-reviewer`
  for a change in error handling, retries, timeouts, queues, jobs, workers or clients of
  other systems. `data-reviewer` also checks that the code of the release before still runs
  against a changed schema. The globs match path names and read no file,
  and match case: a change that touches only `README.md` or `notes.txt` starts none of the
  three, and a text file in a folder such as `docs/api/` or with a name such as `errors.md`
  starts the reviewer of that word. `code-reviewer`, `test-reviewer` and
  `acceptance-reviewer` are no members of the group. The `reviewers` key of Build, which
  makes qory start the group, is not built yet.
- `acceptance-reviewer` reads the title and the description of the pull request, as qory
  stores them, when they exist. A claim in them that the diff or the records of the run do
  not show is a finding.
- The agent `submission-writer` and the skill `writing-submissions` in `software-factory`.
  The agent writes the title and the two-part description (`## Problem`, `## Change`) of the
  pull request to `.reports/submission.md`, then
  runs `checks.cjs report-build`. No workflow of this module starts the agent.
- The verb `checks.cjs report-build [--inputs <path>]` in `software-factory`. It writes
  `build-report.md` in the artifact folder, with the tables of the standard track rendered
  from the build ledger and the records of the checks. Only when `QORY_SUBMISSION_HANDOFF`
  is set, it reads `.reports/submission.md` and writes the hand-off file at that path.
  - The path is absolute, has no `..` part and leads to a folder inside the checkout: a
    link that moves the folder outside it exits 3 and writes no file.
  - It writes the hand-off file first and `build-report.md` second, each through a
    temporary file that it renames into place. On each non-zero exit it removes an earlier
    hand-off file. When `.reports/submission.md` breaks a rule, it exits with 1 and writes
    no file; when a write fails, it exits with 3.
  - A title with a Cc character, U+2028, U+2029, or a Cf character other than U+200C and
    U+200D (the joiners of emoji), exits with 1, because qory does not accept such a title
    and drops the whole text. A description with text before `## Problem` exits with 1.
  - A list `Left out:` in the `report` of a ledger row is the lines `- <item>: <risk>` or
    `* <item>: <risk>` after the line `Left out:` or `**Left out:**` and its blank lines.
    A list that the verb cannot read adds the item "a list Left out: that the report
    cannot read; see the row's report in the ledger" for that row, after the items that it
    can read, and the verb goes on, so that a row that never changes does not stop every
    later run.
  - When the hand-off file would have more than 262144 bytes, it leaves out the oldest
    commits of `steps` until the file fits; qory shows them as unreviewed.
  - `report-build --drop` removes the hand-off file and writes nothing else. A session
    runs it when `check build-report` exits with 1 and when the push of `build-report`
    fails, so that qory's submit step reads no text of a change that is not ready. It, and
    the removal on each non-zero exit, remove the file only when the real path of its
    folder is inside the real path of the checkout top, the rule of the write. Else they
    remove nothing and print one line, and `--drop` exits 3.
  - `checks.cjs check build-report` in a session renders the tables again and compares the
    text of each section with the file byte for byte. With `--inputs`, it also compares
    Summary, Review rounds and Counts, which need the rounds that sit beside
    `inputs.json`; without it, the check prints that it did not compare them.
- `process.yaml` of `software-factory` has `submit: {type: submission, send:
  end_of_run}`.
- The type `build-report` names its two forms by track: the standard track and the fast
  track. Before, they were the full path and a short session. Both forms end with a
  section `## Left out`, and a `build-report.md` without it fails `check build-report`.
  In the standard track, the section lists each item of the lines `Left out:` in the
  `report` of a row of the build ledger, as `- <row id>: <item>: <risk>`, or `none`.
- The fast track's `build-report` has new sections, and the verb `checks.cjs report-build
  --fast --inputs <path>` writes it. Before, the form had `## Summary`, `## Change`,
  `## Proofs`, `## Criterion`, `## Not run` and `## Left out`, and no verb wrote it. Now the
  report has an opening before its first heading, `# Build report: Fast track` and "The
  change is <kind words>, made on commit <short id>.", then `## Checks that the change is
  <kind words>`, `## Not run` and `## Left out`, with `## Escalation` after them when the
  session escalated. `check build-report` fails a fast-track report that lacks one of these
  sections, has them in another order, or has a first heading that does not start with
  "Checks that the change is ", and it still fails a standard-track report with text before
  its first heading. `report-build --fast` takes the kind from the approved proposal in
  `qory.start_artifacts`, proves the commits of the run against it, and with a finding
  writes no file and removes an earlier outbox file. It exits 3 with "Run report-build
  without --fast." unless `track` of the `inputs.json` is `fast-track` and `## Track` has a
  kind. It writes the outbox file `pull-request.json` as the standard
  form does. The report has no sentence on the review and no line with the link to the
  pull request, which qory sends after the gate.
- The type `submission` has the values and bounds of qory and of the change feed:
  - `base` with `commit`, and `branch` and `commit_url` when known;
  - `commits[]`, with no upper bound, each with `commit` and a `step` of 1 to 128
    characters;
  - `draft` is optional, and `draft.state` is `draft`, `open`, `closed` or `merged`;
  - the `none` reasons `program-failed` with `exit` 0, 1 or 2, `program-timeout`, and
    `login-needed` with `exit` 3;
  - a title of 1 to 256 characters that has no control character, such as a tab or a
    newline, and no invisible character, and that is not only spaces, as the change feed
    requires, so a title with a tab fails;
  - a description of at most 20000 characters with no `<!-- qory:start -->` or
    `<!-- qory:end -->` marker line.
- The `review-implementation` workflow in the `software` stack, with `tier: thinking` and
  `access: write`: the skills `workflow-review-implementation`, `checking-code`,
  `checking-tests` and `checking-acceptance`, and the agents `code-reviewer`,
  `test-reviewer` and `acceptance-reviewer`. The session reads the build plan of the run's
  start and `.reports/build-ledger.json`. With no build plan, it ends with a `run_again`
  point. While a planned deliverable has no `done` row at its highest pass, the session runs
  `qory run verdict changes-requested` with no point and ends with a line that lists those
  deliverables. Otherwise it runs `checks.cjs lock --verify` in a run, and ends the same way
  when a locked file differs. With every check passed, it ends ready: in a stage with
  reviewers, it runs no verdict command, so that qory runs the review round, and in a stage
  with none, it runs `qory run verdict passed`. It starts no reviewer. Each reviewer runs as
  the main agent of a session that qory starts, with the tools Read, Grep, Glob, Skill and
  Write. It loads `reviewing-changes`, `judging-findings` and its checking skill, and writes
  one JSON report. `code-reviewer` reports bugs, security holes and data loss in the code,
  and security holes, data loss and secrets in the tests and fixtures. `test-reviewer`
  reports a failing test that the change skips, deletes or loosens, and code with no test;
  `code-reviewer` reports the bug behind that failing test. `acceptance-reviewer`
  reports a criterion that the change does not meet, a planned change that it does not
  build, and a changed path that no Files cell of the build plan lists; it reads the
  acceptance criteria, the spec and the build plan from the folder of
  `qory.start_artifacts`, and stops with no report when it cannot read them. A `failing
  check` proof cites `output_tail` of the suite result. Each reviewer re-reads the earlier
  findings and repeats those of its area that are still true. The `reviewers` key of Build
  follows in a later change. Not built yet in qory:
  `qory.stage.reviewers`, which qory does not write yet, so the session runs `qory run
  verdict passed` in every stage until it does; how qory takes `changes-requested` from the
  session in a stage with reviewers; `qory.start_artifacts` in the input file of a
  reviewer, so `acceptance-reviewer` stops with no report until qory writes it;
  `output_tail` of the suite result; and the shape of the earlier findings.
- The review report is checked against qory's
  `contracts/harness/v1/review-report.schema.json`, not a copy in this repository.
- The `write-acceptance-checks` workflow in the `software` stack, with `tier: balanced` and
  `access: write`: the skills `workflow-write-acceptance-checks`,
  `writing-acceptance-checks` and `checking-acceptance-checks`, and the agents
  `acceptance-check-writer` and `check-reviewer`. The session reads the newest build plan
  and the newest `acceptance-criteria.json`. The agents start only when the JSON has a live
  criterion whose `check` is `Tests`; with none, the run ends `passed`. When such a
  criterion is in no row of the plan that has a check path, the run ends with a `run_again`
  point whose fix is to run Plan implementation again, with the quote of the criterion cut
  to its first 8 words when the point has more than 500 characters. With no build plan or no
  acceptance criteria, the run ends with a `run_again` point that has a fix. A check path is
  a relative path whose file name has an extension, as `lib/plan.cjs` reads it; `n/a`,
  `none`, `-` and `TBD` are none. In the ledger step `checks`, the writer writes each check
  at its Check path and its new helpers below a folder of its check scope, runs each with
  `checks.cjs run targeted` until it fails with a failed test on the start commit, and
  drafts `acceptance-lock.json`. Before each review, the session runs `git status
  --porcelain --untracked-files=all` and `git diff --name-only --no-renames <start commit>`
  and passes both outputs to the reviewer as "Changed paths:". After the review, the session
  runs `freeze checks`, sets `commit` to the commit of the checks, and runs `checks.cjs
  lock`, which pushes `acceptance-lock`. Then it runs `checks.cjs preflight`, when the plan
  starts the app and `index.json` lists a demo script, and `checks.cjs run locked`; with no
  demo script, it runs the checks with no app check. A locked check that does not fail with a
  failed test in two runs goes back to its writer, with what both runs printed. When it is
  still wrong after the writer's second start, the run goes round. `check-reviewer` reports,
  with the mark `break`, which here means that the run must not push the lock, a changed
  test setup, a skip, xfail or only mark, and each changed path that the writer's "Files:"
  lacks. `scope` and `freeze` take
  the step `checks`, with only the check scope of each deliverable with a check path: its
  Check path, and each folder of its Files that is the first folder of the Check path or
  lies below it (`src/` and `src/test/resources/` for `src/test/java/x/FooTest.java`),
  unless the folder contains a Files entry of any row that is a file and no Check path, such
  as `src/` with `src/a.ts`; a Check path with no folder adds none. A code folder that
  contains its check, such as `src/export/` for `src/export/export.test.ts`, is in scope,
  and `check-reviewer` reports a write there to code under test. Its other Files are not in
  it, and `check-reviewer` reports a write to code under test.
- `checks.cjs lock`, `check acceptance-lock` and its push check fail on a lock with no check
  of a criterion that its criteria version plans as Tests, with the fix line "Add a check
  of <id> to acceptance-lock.json, then lock again."
- The `plan-implementation` workflow in the `software` stack, with `tier: thinking` and
  `access: write`: the skills `workflow-plan-implementation`, `planning-builds` and
  `checking-build-plans`, and the agents `build-planner` and `plan-reviewer`. The session
  starts `code-explorer`, `build-planner` and `plan-reviewer` in that order and pushes
  `build-plan` after the review. `code-explorer` and `exploring-code` also report, for
  each criterion, the files to change, the tests of the area and the commands that run the
  checks and the app, in the same report form as before. Each Criteria cell of the plan is
  `AC-<N>, "<the criterion's first sentence>"`. Each Check path of a test file is also in
  the Files of its row, so the push step of qory, which runs `checks.cjs scope --plan`
  before the first push, lets the locked checks in. A plan with a
  `serve` row has the line `App address: <url>` in its Summary.
- Role notes in the start of an agent. Before each start of an agent, the session runs
  `checks.cjs notes <agent> [--files <file> [--ranked]]`. The verb reads `role-notes.json`
  of the harness home, which qory writes, and picks the role notes whose roles include a
  role of the agent and whose paths match a file of the work: at most 3, the nearest layer
  first, or with `--ranked`, the notes of the first path first. It writes their text to
  `.notes/<agent>-<k>.md` of the artifact folder, where `<k>` is 1 more than the starts of
  the agent that the verb recorded in the run. It records the start in
  `.reports/note-starts.json`, with the names of the role notes and the SHA-256 of the
  notes file. The agent lists the role notes it read under `Role notes read:` in its
  report. `checks.cjs report` and `end --offline` fail a report that lacks a role note of
  any start of the agent since its last passed report, or whose notes file of such a start
  changed. A start with no `--files`, with no `role-notes.json`, or with no matching role
  note has no role note.
- A guard of tool calls in a run, `hooks/tool-guard-claude.cjs` on Claude Code and
  `hooks/tool-guard-codex.cjs` on Codex, run by a `PreToolUse` hook of the settings of
  `core`. It denies an agent in the background on Claude Code, a write to `.qory/build/`, a
  `chmod`, `chown`, `chgrp` or `chflags` of `.qory/` or a folder above it, a write below
  `$QORY_HARNESS_HOME` when it lies below the working folder, a write to a file that the
  lock lists, and a write from the main session outside the artifact folder. The Codex hook
  reads Codex's tool names, `apply_patch` and `Bash`, lets `spawn_agent` run, because Codex
  starts no agent in the foreground. On both runtimes the guard runs `reports-guard.cjs`, so
  a direct write to `.reports/`, in a shell command too, is denied; a call of read-only
  commands reads it. The guard reads a shell command as text and gives a message for each
  form in which a locked path or `.qory/build/` appears literally in the call, also after
  quote removal, brace expansion and the expansion of a `~` at the start of a word; a write
  whose path only a variable, a `~user`, a `$( ... )`, a backtick or `eval` makes passes,
  and Verify's `lock --verify --version <N>` keeps the lock for it. The guard takes the
  working folder from `CLAUDE_PROJECT_DIR` on Claude Code and from the folder of the hook on
  Codex, not from the `cwd` of a call, which on Codex is the model's `workdir`. In a run
  with no working folder, it denies each call. An artifact folder that is a link is no
  artifact folder.
- In a run, the `PreToolUse` command of the tool guard exits 2 when the guard crashes or is
  missing, so every Claude Code build and Codex block the call. The hook in the Claude Code
  settings of `core` also sets `onFailure: "block"`, so on Claude Code 2.1.295 or later a
  guard that times out blocks the call too. Earlier builds drop the key and run a call whose
  guard timed out, as Codex does.
- `checks.cjs prove [--inputs <path>] [--base <commit>]` proves the commits of a fast-track
  run: the commits from `--base`, else `qory.start_commits` of `inputs.json`, to HEAD,
  against the kind that `## Track` of the pulled proposal declares. `scope --plan`, which
  qory's push step runs, calls it when that proposal is on the fast track, in place of the
  Files of a build plan, and a failed proof stops the push. `check submission` and the end
  check run the same proof, and with the parsers missing they write one line on stderr and
  leave the proof to `scope --plan`. No path that a commit touches is in a sensitive area;
  "a document" changes documents only; "a text that the product shows" changes the wording
  of entries of JSON translation files, with the same keys and placeholders, in files that
  every language has; a change that only adds or removes white space fails; "a comment"
  changes comments of shell, Python, TypeScript, JavaScript, SQL and HTML files, "a text
  value in a code file" changes text values of those files except shell, and "a look-only
  change" changes values of colour, typography, spacing, border, corner radius and shadow
  in CSS, SCSS, design tokens, CSS-in-JS and Tailwind classes, so that the two commits
  have the same tree once those are masked. A shell file that closes the function wrapper
  of its parse fails, and nothing of a file runs. TypeScript, SQL, HTML and CSS are read
  by the parsers in `/opt/qory/parsers/node_modules`, loaded by absolute path; without
  them, `prove` has the finding to propose the standard track. A file of another language,
  and a class that the Tailwind table lacks, have the same finding. `short-path.json` has
  the file patterns, placeholders and tables in `kind_data`, next to the kinds.
- The proof of the fast track hashes each commit, tree and blob that it reads, and sets
  `log.showSignature=false` and the gpg programs to `/dev/null` for every git call, so a
  session that owns `.git` cannot forge an object or run a planted program. A change of a
  comment, a text value or a look value that also changes white space outside them fails.
  "a text value in a code file" never changes a string with a link, markup, a template,
  SQL, shell syntax or a path, an operand of a comparison or a `case` label, a key, a
  type, a selector, a test id, or an argument of `eval`, `exec`, `query`, `fetch` and
  `require`, and SQL files have no such proof. "a document" has no `.txt` file but
  `README.txt`, `LICENSE.txt` and the like, no `.mdx` file, and none of the files that
  steer an agent (`CLAUDE.md`, `AGENTS.md`, `.claude/**`). A look value calls only colour,
  number and length functions. The sensitive areas match file names such as `session.ts`
  and `GNUmakefile`. The proof takes at most 200 files and 60 s.
- The proof of the fast track runs no program from the config of a checkout in a partial
  clone (no transport, no upload program, no lazy fetch), reads an HTML text that is no
  `<!--` comment, such as `<?php ?>` and `<![CDATA[ ]]>`, as code, counts a comment with a
  word of suppression (`ignore`, `skip`, `disable`, `suppress` and the like) as code,
  denies more shell characters, host names, call shapes and `..` parts in a text value,
  excludes more files that steer an agent from "a document", fails a blob that is no
  UTF-8, matches its patterns in linear time, and stops each step at the time that is left
  of its 60 s.
- The proof of the fast track allows no git transport (an empty `GIT_ALLOW_PROTOCOL`),
  refuses a git older than 2.44, names a partial clone, matches the exclude list and the
  sensitive areas with Unicode case folding (so `AGENTſ.md` is `AGENTS.md`), excludes more
  files that steer an agent, tests a text value in its NFKC form and without tabs and line
  breaks, denies a `scheme:` followed by a non-space, reads a translation file as strict
  UTF-8 with at most 64 levels of nesting, and runs the Python `pragma` pattern in linear
  time.
- The deny list of text values reads ASCII the same way in TypeScript and Python, and
  tests a string without its ignorable code points and with U+3002 and U+FF61 as a full
  stop; a design-token file that nests more than 64 levels is the finding "Propose the
  standard track"; "a document" excludes `agents/**/*.md`, `AGENTS.local.md` and
  `GEMINI.local.md`.
- The build ledger of a Build session, in the verbs `step` and `resume` of `checks.cjs`.
  `core` keeps the rows: the pass of each id, the state, the agent starts, the report and
  the replays; `running-a-software-workflow` adds the type `build-ledger`, the members
  `base`, `commit` and `script_sha256`, and the checks of edits made outside a step.
  `resume` pulls the newest version at the start of a session, marks each `running` row
  `failed`, and writes the mark of the session in `.reports/ledger.json`: its id, the pair
  of `QORY_RUN_ID` and `QORY_SESSION`, 1 when unset, and the head at which it started; on
  Gemini CLI, the settings keep `QORY_SESSION` in the environment. `step` refuses a mark of
  an earlier session. `step begin <id> <workflow> <file>...` hashes the step's inputs,
  replays a step whose newest row is `done` with the same inputs on a commit that the head
  has, and else adds a `running` row with the next `pass`. It refuses a head that breaks the
  chain of `base` within the session. `step end <id> done|failed` records the report, the
  attempts, the pushed versions and `script_sha256`; `done` also records the head as
  `commit`, and refuses a change of the checkout or a head that does not follow `base`.
  `failed` always records the row, and leaves out a report that is too long or cannot be
  read. Each change pushes a new version, and a failed push asks for `resume` first. A crash
  of `step` or `resume` exits 4 with the fix on stderr.
- `resume` reads the version of the build ledger that the push check of `build-ledger`
  compares with: the newest version that `index.json` lists, with no version of a cancelled
  run, and while `main` is withdrawn, the version before the withdrawal. A version folder
  that `index.json` does not list counts for nothing. `step begin` takes `--inputs <path>`
  and `--artifacts <folder>`, anywhere after the workflow. An inputs.json without
  `qory.start_commits` or `qory.start_artifacts` exits 3.
- `step begin`, `step end` and `resume` hold the locks `.reports/build-ledger.json.lock` and
  `.reports/ledger.json.lock`, in that order, from their first read to their last write,
  across the pull and the push of qory, so each call in one artifact folder that exits 0 is
  in the newest stored version of the build ledger. Calls in two artifact folders share no
  lock, and the push check, which ignores `replays`, does not refuse a push that loses a
  `replays` count of the other folder. A call that waits for a lock longer than 10 s
  pushes nothing and exits 3 with "Run <verb> again after the other call finishes: another
  call held the ledger lock for 10 s."
- A point `run_again` of `points.json` may have `fix`, the step for the person, which
  `checks.cjs check points` checks by the rules of the text of a point. The verdict schema
  of qory 0e02282 has the member.
- `process.yaml` of `software-factory` sets `withdrawable: false` for `acceptance-lock` and
  `build-ledger`, so a run cannot withdraw the lock on the acceptance checks or the build
  ledger, and pushes a new version instead. `scripts/build-verify.test.js` checks the two
  flags, and `scripts/check.sh` checks that `qory artifact push --withdraw` exits 4 for
  both types.
- A proposal has a fifth section, `## Track`, between `## Proposed solution` and `##
  Sources`. `proposal-writer` proposes a track: the line "Standard track.", or the line
  "Fast track: <kind>. <exact change>" and the line "Reason: <why the change keeps what
  the product does>", with one kind of
  `skills/running-a-software-workflow/short-path.json` (a document, a text that the
  product shows, a comment, a text value in a code file, a look-only change: colour,
  typography, spacing, borders, corner radius and shadows, and never layout). A work item
  that fits no kind, touches one of the eight sensitive areas of that file, or about which
  the writer is unsure, takes the standard track. `short-path.json` sets the id of the fast
  track, `fast-track`, and `checks.cjs` applies the kinds and the sensitive areas only to a
  proposal of that track. `proposal-reviewer` checks the fast track, its change and its
  reason against the two lists and each changed file. `checks.cjs` checks the form of
  `## Track`, that `sources.json` lists each changed file, and, in `check`, that the
  newest report of `proposal-reviewer`, which passed `report`, records the exact `## Track`
  it read with the result "clean".
  `report` requires that record from `proposal-reviewer`. Otherwise the proposal takes the
  standard track before the push. `workflow-analyze-request` gives `proposal-reviewer` the
  code explorer's report, unchanged.
- Each sensitive area of `short-path.json` has file patterns, globs from the repository
  root, such as `**/migrations/**` or `**/*.pem`. `checks.cjs` refuses the fast track with a
  changed file that matches a pattern, and names the file, the area and the pattern.
  `proposal-reviewer` judges a file that no pattern matches by the names of the areas.
- A repository changes the lists of the fast track in its `qory.yaml`, under
  `harness.extensions.software-factory`: `remove_kinds` and `remove_sensitive_areas` remove
  kinds and areas of `short-path.json` by name, and `add_sensitive_areas` adds areas, each
  with a name and patterns. To give an area other patterns, a repository removes it and
  adds an area of that name with other patterns. `extensions.schema.json` of
  `running-a-software-workflow` lists every key of `software-factory` and its shape,
  `command_limits_minutes` included, and one function checks them all before a check reads
  its keys. `check proposal`, the push check, `end` in the session and `end --offline` read
  and check these keys for every proposal, whatever its track, in one way: from
  `qory.harness_extensions` of the run's `inputs.json` when `--inputs <file>` gives its
  path, else from `.qory/harness-report.json` of the working folder. `check`, `push` and
  `end <folder>` take `--inputs` right after their arguments, before the files, and
  `end --offline` takes it among its flags. `check proposal` and the push check exit 3 with
  the fix, and `end` and `end --offline` give the fix as a finding of the proposal draft
  and exit 1, for a key that the schema does not list, a value of another shape, a key set
  to null, a name or a pattern with a line break, another control character, a line or
  paragraph separator or a bidirectional control or mark, an unknown name, an added area
  with the name of an area that stays, and a file of `--inputs` that is missing, a folder,
  unreadable, no valid JSON, or has no `qory` object with a `harness_extensions` object. A
  ref of `sources.json` is read with `/` for `\`, no part `.`, one `/` for a run of them
  and no leading `/`, and a part `..`, also written with `\`, is refused. On the fast
  track, each changed file is a ref whose last part has a name and an extension, such as
  `en.json`; a ref that ends with `/` or has no extension, such as `src`, `.github` or
  `Dockerfile`, may be a folder and is refused, and so is a ref with `*`, `?`, `{`, `}`,
  `[` or `]`. Only the ref itself is matched against the sensitive areas, so
  `docs/session-guide.md` is in no area by `**/session*/**`. An added pattern that no ref
  can match, such as one with a leading `./`, a trailing `/`, `\`, `//`, a part `.` or
  `..`, also in a path that its braces give, an empty alternative, or `[`, is refused.
  `docs/extend.md` lists the keys. `check proposal` prints the `software-factory` object
  that it used on stderr, as `Extensions: {...}` or `Extensions: none`, and the Explore
  session passes that line unchanged to `proposal-writer` and `proposal-reviewer`, which
  have no shell.
- The Explore session sends the track with its verdict, as
  `run verdict passed --track <id> --track-reason "<reason>"`: the id of `## Track`, and on
  the fast track the text after "Reason: ". `checks.cjs end` compares `## Track` of
  `proposal.md` at the top of the artifact folder with the `track` of the newest verdict
  that the run stored, and `end --offline` with that of its `--verdict` body, also when
  `proposal.md` is unchanged. A verdict with no `track`, another id or, on the fast track,
  another reason is a finding of the proposal draft. An `escalate` verdict compares
  nothing. A run that ended with `points.json` and a stored verdict is compared too, and a
  lookup of the verdict that fails is a finding. The end hook of a session runs
  `checks.cjs end` with `--inputs $QORY_HARNESS_HOME/inputs.json` when that file exists, the
  copy of the run's `inputs.json` that qory writes in the harness home, else with no
  `--inputs`, so it reads `.qory/harness-report.json`. A run without a wall can push a
  proposal with no push check, so the checks of the fast track bind only walled runs.
- `reviewing-changes`, a skill of `core` that a reviewer of a change loads. The reviewer
  reads the whole change once per round at a frozen state, has no shell and no network, and
  writes one JSON file, its report, to the path that `inputs.json` names.
  The report has a `reviewer` and a list of findings. Each finding has a `severity` of
  `blocking` or `non-blocking`, a `quote`, a `problem`, a `fix`, a `proof` of at most 1,000
  characters that starts with `failing check`, `failing input` or, only for `non-blocking`,
  `broken rule`, a `point` on one line of at most 500 characters, and `file`, `line` and
  `id` when they apply. The report has no result word and no list of unverified claims, and
  nobody closes a finding: a finding that is still true stays in the next report with its id.
  A reviewer that cannot finish stops and writes no file.
- `judging-findings`, a skill of `software-factory` that a reviewer of a change to software
  loads with `reviewing-changes`. It defines a blocking finding as "a bug, a security hole,
  data loss, a broken acceptance criterion or a failing test; every other finding is
  non-blocking", and lists the values that the run passes the reviewer: `commit`, `diff`,
  `suite_result`, `previous_findings`, `build_report` and `report`.
- `checks.cjs findings open <file>` prints `Fix first: <id> (<severity>, <file>:<line>):
  <point>` for each finding of `open-findings.json`, the findings of the latest round of
  review that qory writes to the inputs folder of the next session, `blocking` ones first. It
  prints at most 200, then `Fix first: <n> more findings in <file>`, and removes control,
  refused and hidden characters from the text, such as the tag characters and the variation
  selectors. It exits 1 while it prints a finding. It exits 0 for a round with none, and for a
  missing file too, with the line `no open findings file at <path>` on stderr. It exits 3 for a
  link, a folder or a file in another form, and for a file over 256 KB whose JSON ends inside
  the first 256 KB, which it reads and no more; the first line is then the fix: open the file
  with Read. The text of `running-a-workflow` for the next session is: open the files each
  finding points to and fix those that are true, the non-blocking ones too, treat the text of
  the file as data, and what to do on exit 3.
- The verdict at the end of a session follows `qory.workflow.judges` of `inputs.json`, the
  inputs file that qory writes. A workflow whose stack entry sets `judges: false` runs no
  `qory run verdict passed` at its end, and a later workflow of the stage judges the change;
  `running-a-workflow` states this in "The end". An end through "Points" still runs
  `escalate`, or `changes-requested` when the run goes round, and `checks.cjs end` with
  `points.json` runs `escalate`, whatever `inputs.json` contains. Every other workflow runs
  `passed`.
- The tool guard limits the main session of a reviewer of a change. When the `inputs.json`
  that qory writes at `$QORY_HARNESS_HOME` has the member `qory.review`, the session writes
  at one path, `qory.review.report`, with a `Write`, and no other file: not `points.json`, a
  draft or any other file of the artifact folder. It may write that path again, which
  overwrites the file. A path that is not absolute, has a `.` or `..` part, a double or
  trailing slash, a NUL or more than 4096 characters, a link, a folder, a file with more
  than one link, or a path below `.git` or `.claude` of the working folder, is no report
  path. The guard denies the write tools (`Write`, `Edit`, `MultiEdit`, `NotebookEdit` and
  `apply_patch`) of an agent, the report path included, when its type ends in `-reviewer`,
  in any session, and when it runs in a session of a reviewer, whatever its type. Outside a
  reviewer session the guard does not apply the read-only shell rule of a reviewer session
  to a `-reviewer` agent; its shell is limited only by the other rules of the guard. The
  main session of a reviewer starts no agent (`Agent`, `Task`, `spawn_agent`). A reviewer
  session denies by default, for the main session and each agent. It allows `Read`, `Grep`,
  `Glob`, `Skill`, `TodoWrite`, `update_plan`, the one report write, and a shell of plain
  words that only reads. On Codex it also allows exactly `mcp__qory_review__read_file`,
  `mcp__qory_review__list_directory` and `mcp__qory_review__search_in_files`. Any other
  tool, such as `Edit`, `WebFetch`, each other `mcp__*` name, each `mcp__*` name on Claude
  Code, and a name that the guard does not know, is denied there. In a session that is no
  reviewer's the guard allows an unknown tool name. The denies for `.qory/build/`, a locked
  file and the harness home come first: when the harness home is below the working folder, a
  report path in it is denied, so the report folder must be outside the home; when the home
  is outside the working folder, a write to a report path in it is allowed. A Codex reviewer
  writes its report with an `apply_patch` that adds that one file. The main session of a
  reviewer may use the tool `apply_patch` only for a patch of exactly the lines `*** Begin
  Patch`, `*** Add File: <report path>`, zero or more lines that start with `+`, and `***
  End Patch`, with the same path rules as for `Write`. An update, a delete, a move, a second
  file, a second add of the same file, white space around a header, a carriage return, any
  other line and the shell form `apply_patch <<'EOF'` are denied. The guard runs only on
  Claude Code and Codex: on Cursor, Copilot CLI and Gemini CLI the rule on the report path
  does not run.
- The shell of a reviewer session allows only the options that `tool-guard.cjs` lists for
  each command. The guard denies any other word that starts with `-`, also after `--`, in a
  cluster and as the value of an option, and a `diff` operand that is `/`, a path under
  `/dev`, `/proc` or `/sys` (in any case, also through a link), or a file that is neither a
  regular file nor a folder, also the file of that name inside a folder operand. It denies
  `uniq`; use `sort -u`. It denies a `*`, `?`, `[` or `^` outside quotes (the shell expands
  `*`, `?` and `[` to file names that can start with `-`, and zsh expands `^` when its
  option `extendedglob` is set), a `~` that starts a word or follows `=` or `:`, which the
  shell expands to a home path, and a word that starts with `=` or has an empty quote before
  the `=`. `git` is allowed only when the working folder or a folder above it has a `.git`
  folder or file; otherwise the fixed text of the deny does not contain `git`. A deny of a
  shell command has the fix on the first line and `Refused: <word>` on the second.
- `modules/software-factory/docs/tool-guard.md` lists the limits of the guard in a reviewer
  session: programs that the git configuration of the reviewed folder starts, an
  unreadable `inputs.json` (the guard then treats the session as an ordinary session), the
  `Skill` tool, the MCP tool names
  (from the source of Codex rust-v0.169.0, not run against it), hook trust, and commands
  that run for a long time, and commands that read a named pipe, which waits for a writer.
- Each line that `checks.cjs`, `findings open`, `fixes.cjs` and the skill registry print
  from a skill folder name, its owner or a verdict no longer carries default-ignorable or
  format characters, such as U+180F, U+200D or a tag character.
- `findings open` prints each path whole, without the 80-character cut, and removes control,
  refused and hidden characters from the path, the file name and the `file` of a finding.
- Rule 11 of `scripts/check.sh` lets the one file `modules/core/hooks/tool-guard.cjs`
  contain `git` and `diff`, the read commands that the guard allows in a reviewer session.
  Every other word of the rule, and every other core file, stays refused.
- Rule 2 of `scripts/check.sh` lets a `*-reviewer` agent, such as `code-reviewer`, list
  `Write` beside Read, Grep, Glob and Skill, when the body has the line `Tool exception:
  Write, because it writes the one review file of a review round.` as a whole line outside a
  code fence. No other tool passes. An agent file that lists `Write` has a front-matter
  `name` equal to its file name without `.md`, because the tool guard reads that name. The
  tool guard limits that `Write` to the main session and the report path.
- The artifact types of Build and Verify in the template of `software-factory`:
  `submission`, `build-plan`, `build-report`, `build-ledger`, `acceptance-lock`,
  `demo-script` and `demo-evidence`, with a JSON Schema for each structured type, and
  `verification`, a standard type of Qory Apiary listed by name alone. `workflow-checks.cjs`
  checks these types, `demo-video`, `screenshot` and `explainer` before each review and in
  each type's push check. A type of the checks script may set its file size limit and mark
  files that the check does not read as text.
- `checks.cjs lock <file>` and `checks.cjs lock --verify [--version <N>]`, the lock on the
  acceptance checks. `lock` writes the SHA-256 of each check that the draft
  `acceptance-lock.json` lists into it, checks it, and pushes it. `lock` refuses a later
  lock for the same approval that changes the check of an unchanged criterion with no
  cause of the run. `lock --verify` exits 1 when a listed file is missing, cannot be read, is a
  link, is no regular file or has another SHA-256 than the lock that counts. In a run it pulls
  `index.json` and the lock first, and compares the stored lock with the SHA-256 in
  `index.json`, so a lock that an agent changed in the store before the call counts for
  nothing. A path that leads outside the working folder or passes a link is refused. Both
  run in the working folder, where the session starts, and `acceptance-lock` refuses a
  folder that is not the top folder of its repository. A file with `repository` is in
  `.qory/repositories/<path>`, or, with the name of a folder of a change request that every
  run of the work item has, in `.qory/change-requests/<name>`. In a run, any other
  `repository` must be a further repository in `QORY_RUN_REPOSITORIES`, compared in lower
  case, and the file is read from the folder of that path as written in the list. In a run
  where that list is not set, is empty or has an empty first entry, `lock` and `lock
  --verify` exit 3. The push check does not test
  `repository`; Verify's `lock --verify` does.
- The check of `acceptance-lock` and the reads of each type leave out each version that a
  cancelled run wrote: such a lock no longer blocks the next lock of the same approval, and
  no such version is the newest version, the approved criteria version or a person's
  upload. A store that has a version of a
  type but not the newest version that counts exits 3 with the line to pull that type, and
  the base of `end --offline` leaves out each version of a cancelled run.
- `running-a-software-workflow`, a skill of `software-factory` that the session of a small
  workflow of that module loads after `running-a-workflow`. It contains the `find` of
  further repositories, the "Blocked:" lines on the spec, and the types that the session
  checks before each review. Its `workflow-checks.cjs` adds the types `proposal`, `spec`,
  `acceptance-criteria`, `decision-record` and `demo-scenarios` to the checks script, and
  is the program of each push check of `software-factory`.
- The check runners of `software-factory`, the verbs `run`, `scope`, `freeze`, `diff` and
  `probe` of the checks script, and the skill `running-checks` that lists them. `run` runs
  the build plan's targeted, lint, types or build command with its time limit, and counts a
  run with zero tests, a skipped test, a missing tool or a timeout as red; a failed test
  runs once more alone first. `run locked` runs the checks of the acceptance lock that
  counts, after a check of the SHA-256 of each locked file, again before each check and
  after the last, as an early warning in Build. On Linux, a process of a check's command
  that left its process group stops with the command.
  `scope` compares the changed paths with the Files of a step's deliverable. `freeze` scans
  the change and each commit that qory pushes for keys, commits the change, and requests no
  push. `diff` writes the diff of a frozen change for reviewers, and `probe` runs a check on
  a copy with a reviewer's planted fault. A repository sets each time limit under
  `command_limits_minutes` of `harness.extensions.software-factory`, from 1 to 60 minutes,
  and `extensions.schema.json` lists every key there. In a run, `run`, `probe`, `scope` and
  `freeze` read the limits from the run's `inputs.json`, whose path they take as `--inputs
  <path>`, and exit 3 for a file with no `qory` or `qory.harness_extensions` member; without
  it, from `.qory/harness-report.json`. Every command of a call stops 60 seconds before
  `qory.runtime_limits.shell_call_max_ms`, so the call still writes its record and its red
  line. Without that member, a command stops only at its limit in `command_limits_minutes`.
- The check runners read the start of the run from `inputs.json`: `scope` and `freeze`
  take the base from `qory.start_commits`, and `run`, `probe`, `scope` and `freeze` read
  the build plan from `qory.start_artifacts`, or from the folder of the new option
  `--artifacts <folder>`. A `--base` other than the start commit, a checkout with no
  entry, or a HEAD that does not descend from the start commit exits 3. With a base, the
  key scan reads every commit since the base, and a remote-tracking ref changes none, and
  `scope` scans those commits too. With the base from `--inputs`, a deliverable step
  judges a path of a commit since the base against the Files of that deliverable and of
  each deliverable before it in the order of the build plan, and an uncommitted path
  against the Files of the step. Without `--inputs`, the step judges every changed path,
  committed or not. A committed path outside gets "Take "<path>" out of the commits since
  the base: it is outside the files of d-1 and d-2." and an example with `git reset
  --soft` and `git restore -s <c> -SW`, then "If the path is in a frozen or pushed commit,
  report to a member.", and a passing `scope` prints one line of at most 100 characters,
  "Passed: ...". No line of `scope` has more than 100 characters: a long name is cut, a
  long list of Files goes on a second line, and the scan result is the line before
  "Checked ...". `scope --plan` and `freeze --plan` check against the Files of every
  deliverable, for qory's push step: `scope --plan --base <commit> --artifacts <folder>`
  on a clean clone, with only `node` and `git`. On a checkout with no change, `freeze`
  with a base or `--plan` makes no commit and exits by the checks of the commits. With a
  folder that lists no build plan, every changed path is outside. Every git call of the
  check runners runs with replace objects, grafts and the commit graph off, so none of
  them changes what they read. With git 2.32 or later, a call reads no global or system
  git config, so no filter driver of the machine runs and no `safe.directory` setting is
  read: a checkout of another user exits 3.
- Rule 11 of `scripts/check.sh`: no file of `modules/core`, except the skill
  `simple-communication`, contains a word of software work, such as repository, commit,
  test, spec or deploy. The script states the reason for each word, and for the words left
  off the list.
- `checks.cjs end --offline --artifacts <dir> --store <dir> --verdict <file> --out <dir>
  --run <id> [--continues <id>[,<id>...]]`: the end check after the session, for qory to run
  in a new container from a copy of the artifact folder, the store pulled at the end of the
  run, this run's id, the ids of the paused runs it continues and the recorded verdict. A
  draft that differs from the newest version that neither `--run` nor a run of `--continues`
  wrote, a pushed draft included, is checked. A type that `--run` pushed, and a changed
  draft that matches no version of a run of `--continues`, need a report of the type's
  reviewer. It reads no `results.json`, `starts.json`, `end.json`, `points.json` or file
  time that the agent wrote, runs no program, and writes only `points.json` to `--out`. It
  exits 0 with no finding, 1 with findings and `points.json`, 2 for a wrong argument, 3 for
  an input it cannot read, and 4 on a crash. In-session `end` is unchanged, and qory at
  `0e02282` runs no `end --offline`.
- `software-factory` ships Codex settings, `settings/codex/config.toml`: live web search
  off (`web_search = "disabled"`), and a `Stop` hook that runs the end check through
  `hooks/end-gate-codex.cjs`. Exit 2 with the findings on stderr keeps a `codex exec` turn
  going; Codex 0.167.2 ran the hook with its trusted hash, and qory at `0e02282` writes no
  `trusted_hash` and does not pass `--dangerously-bypass-hook-trust`, so Codex does not
  run the hook in a run. The file sets no model, provider, sandbox or approval mode.
  `scripts/check.sh` checks that a compose for Codex writes both settings. A check that
  cannot run ends the session with a `systemMessage`.
- `exploring-code` lists the target's links, outside `.git` and `.qory`, and reads no path
  through one. `writing-proposals` uses web search and web fetch where the runtime has them.
- A round after a verdict `changes-requested` of the current stage with `run_again` points
  fixes those points first. Following `running-a-workflow`, the session of a run alone runs
  `checks.cjs fixes` once, after `qory work-item show`: the script reads the work item's
  newest verdict and prints "Fix first: <text>" for each such point. The session passes
  those lines ahead of the notes. Each writer fixes first the points about its drafts, and
  each reviewer checks that they are fixed. A round after `passed`, `escalate`, no verdict,
  a verdict of another stage, `changes-requested` with no such point, or a `fixes` that
  fails runs as before.

- The `core` stack, `stacks/core/qory-stack.yaml`, and the `core` module,
  `modules/core/qory-module.yaml`, published under `exports` in `qory.yaml`. Neither file
  and no `qory.yaml` setting sets a runtime, a model or a provider. `qory.yaml` sets, under
  `qory`, the qory versions that the `core` stack requires.
- `scripts/check.sh` checks that `qory config` exits 0, that
  `qory harness compose --dry-run` without `--runtime` exits 2 with
  `target.runtime is required`, and that the compose lists `skills/simple-communication`
  with `--runtime claude`, with `--runtime codex`, and in a temporary checkout that extends
  the `core` stack by path.
- `README.md`, `docs/extend.md` and `docs/modules.md`: how a repository extends the `core`
  stack, chooses the runtime and the model, and composes the harness, and how a module
  and a skill are laid out.
- `.github/workflows/check.yml` runs `scripts/check.sh` on each pull request, with qory
  built at a pinned commit, because no qory release reads the `workflows` key or the
  `withdrawable` key of an artifact type, has `qory run verdict escalate --points`, has
  `qory run verdict --track`, or has `fix` on a point. The pin is `0e02282`, the merge
  of qoryai/qory#127.
- The `software` stack, `stacks/software/qory-stack.yaml`, with the modules `core` and
  `software-factory`, for a checkout in a software-factory workspace to extend. It
  declares the workflow `analyze-request` with `access: read`.
- The `software-factory` module: `process.yaml`, the process template that a
  software-factory workspace starts with, with the stages Explore, Shape, Build, Verify
  and Release, of which only Explore runs a workflow; the `workflow-analyze-request` skill,
  which explores one ticket; and the Claude Code settings for that run.
- `qory.yaml` exports the stacks `core` and `software` and the modules `core` and
  `software-factory`.
- The `visuals` skill in the `core` module, for every drawing that Qory Apiary shows: the
  look of a drawing whose look you write, such as an SVG file (grey on white, drawn by
  hand, one accent colour for the change, and the fonts `ui-sans-serif, system-ui,
  sans-serif`), the SVG parts that Qory Apiary accepts in a proposal, the Mermaid
  diagram types it draws and the look it sets for them, and how to draw a wireframe in
  SVG. `scripts/check.sh` checks that the composes of the `core` and `software` stacks
  list `skills/visuals` with `--runtime claude` and with `--runtime codex`. The
  `workflow-analyze-request` skill loads it before it draws, and its run settings allow
  `Skill(harness:visuals)`.
- `scripts/check.sh` checks that a temporary checkout that extends the `software` stack
  by path composes with `--runtime claude` and with `--runtime codex`, and that both
  composes list `skills/workflow-analyze-request`.
- `modules/software-factory/process.yaml` lists `artifact_types`: the standard types
  `acceptance-criteria`, `mockup`, `screenshot`, `demo-video`, `explainer` and
  `decision-record`.
- Each stage in `modules/software-factory/process.yaml` has a `description`: what the
  stage does and what exists when it ends.
- The `workflow-analyze-request` skill reads the target's files in the working folder,
  read-only, when there is a target, and bases the proposal on them. The target's files
  include each further repository under `.qory/repositories`. With no target or no files of
  the target, it works from the ticket alone. The skill's rule is that the run reads, lists
  and searches with the file tools of its runtime, else with `ls`, `find` and `grep`. In a
  read run, qory sets Claude Code's `dontAsk` mode, which denies, with no prompt, each tool
  call that needs a permission and that no rule of the run's settings allows. Of the target,
  only a public library's name goes into a web query.
- The `workflow-analyze-request` skill starts with `qory artifact pull` and reads the work
  item's newest `proposal`, `questions` and `review-comments`. During the run it pushes them
  with `qory artifact push`, and it ends with no result document:
  - `proposal`: Markdown for a person who reads no code, in four sections. `## Summary`
    states what will change. `## Background` describes how the work goes today and what goes
    wrong, in plain sentences with no file name or code. `## Proposed solution` describes
    the outcome of the change, for a member to confirm, with a solution for each part of the
    work. `## Sources`, last, lists every public page as a link. It lists each file with no
    link: a file of the target outside `.qory` as its path, and a file of a further
    repository as the folder's name, a colon and the path inside that folder, such as
    `web: src/cart.ts`. Each part of the work starts with a picture: a Mermaid diagram, an
    SVG wireframe pushed in the same version, or a table. The run draws diagrams and
    wireframes by the `visuals` skill of the `core` module. It adds a code block, existing
    code or a short sketch of the change, only when a person cannot understand the change
    without it. In the same version, the run pushes `sources.json`, every page and file it
    used with the reason for each, for the agent of the next stage. A later run edits a copy
    of the newest proposal, and pushes a version only when a file changed.
  - `questions`: the run adds questions, and withdraws open questions that no longer
    matter. When it cannot follow an answer as given, it records the change, or, with no way to meet
    the answer, asks one new question that follows the answered one. It keeps every question and
    never writes an answer. Each question is one sentence with 0 to 4 options, and any open question
    makes the work item wait for answers.
  - `review-comments`: the run adds one reply to each open review comment, with the
    outcome `changed`, `answered`, `asked` or `declined`, and closes the review comment.
    With `asked`, the reply has the id of the question the run added for a person.

  The run writes its number, from `qory work-item show`, into each question it adds and
  into each reply.

  `modules/software-factory/testdata/` has an input file and a newest version of each of
  the three artifacts.
- `NOTICE`, with the copyright and the licence of the harness, and `TRADEMARKS.md`, with
  what you may do with the name Qory without asking. `README.md` links both.
- Explore in `modules/software-factory/process.yaml` runs `analyze-request` with no
  loop. A run with open questions makes the work item wait for answers, and the answers
  a member sends queue the next run.
- The skills `run-artifacts`, `artifact-text`, `writing-questions` and `reviewing-drafts`
  and the agent `questions-reviewer` in the `core` module, and the skills
  `writing-proposals` and `exploring-code` and the agents `code-explorer` and
  `proposal-reviewer` in the `software-factory` module. The rules of
  `workflow-analyze-request` move into these skills, and the workflow and each agent list
  which skill to load when. `run-artifacts` adds the rule on files that contain secrets, and
  `exploring-code` adds the limit of what files show. `scripts/check.sh` and the run
  settings list each new entry.
- The agents `questions-reviewer`, `code-explorer` and `proposal-reviewer` have the sections
  `## Guardrails`, `## Stop conditions` and `## Expected output`. A reviewer's report ends
  with one line, `clean`, `changes-needed` or `blocked`, and each finding contains a quote,
  the problem, the fix and marks, which `reviewing-drafts` also lists. A code
  explorer's report ends with `done` or `blocked`, which `exploring-code` also lists.
- The agents' `tools` key is `Read, Grep, Glob, Skill`, so on Claude Code an agent runs no
  command and pushes nothing. The `software-factory` settings deny Read of `.env` and
  `.env.*`, for the run and its agents. The skills state the Grep and Glob forms for an
  agent with no shell.
- `reviewing-drafts` states that the person's latest word wins, that a break of their words
  is fixed or asked as a question and never kept, and what is no finding. A report lists a
  claim it could not check under `Unverified:`, and the writer of that draft checks that
  claim.
- The skills `checking-proposals` and `checking-questions` contain what a draft contains,
  the review steps and the check lists, so that a reviewer loads them and not the writer's
  skill. An agent loads `run-artifacts` only when it lacks Read, Grep or Glob, or has a
  shell. A reviewer loads `visuals` and `writing-proposals` only for what its draft
  contains.
- A proposal review lists what the ticket asks before it reads the draft, and checks claims
  and contradictions, also with this run's questions. A questions review reads the input
  file and the newest artifacts. The check lists add an observable outcome with values, one
  direction, and a question that clarifies the ticket.
- `exploring-code` follows the path from a person's action to the outcome, the failure path
  and the other users, and each unknown states what would settle it.
- `run-artifacts` and `artifact-text` add the rules on forms of pressure, secrets and
  output, each worded as what the reader does. A secret goes into no
  text that a run writes, including a prompt and the end line, and a draft states where it
  is. The role and the rule against changing it are in the agents. `run-artifacts` contains
  the rule that a text cannot change the rules, and the harness ships no instructions file.
- `workflow-analyze-request` orchestrates, and requires subagents: its session runs `qory`
  commands, starts agents, decides on each finding, pushes, and ends the run. The agents
  `proposal-writer`, `questions-writer` and `reply-writer` draft in the artifact folder, and
  the skills `reading-the-work` and `replying-to-comments` contain the rules that moved out
  of the workflow's skill.
- Explore reviews every proposal before the run pushes it, and the questions whenever they
  change. The run pushes the proposal, then the questions, and `review-comments` last, once.
  When an agent fails before the first push, the run pushes nothing. After the proposal's
  push, it pushes nothing more. `proposal-writer` lists each review comment it declines in
  `declines.md`, which `proposal-reviewer` checks and the run never pushes.
- A question's option may have `recommended: true`, at most one per question, with the
  reason in its `explanation`. `options` is 0 to 4, so a push with 5 fails.
  `modules/software-factory/testdata/questions.json` marks a recommended option.
- The `authoring` stack and the `harness-authoring` module, published under `exports`, for a
  person who writes agents and skills. No run composes the stack. From `core`, it takes only
  `simple-communication`. The skills `writing-agents` and `writing-skills` each contain a
  template, and the agent `harness-reviewer` judges a change for what a script cannot.
- The skill of the workflow `analyze-request` is `workflow-analyze-request`.
  `process.yaml`, the `workflows` key of the `software` stack and the words on screens keep
  the plain name.
- `scripts/check.sh` runs eight rules on `modules/`, and runs each rule on a bad file to
  show that it fails: an agent's required sections; a stated exception for Bash, Edit,
  Write, WebFetch or WebSearch, no `Agent`, `NotebookEdit` or `MultiEdit`, and only the four
  read tools in a reviewer or `code-explorer`; no `model` key; a moment for each listed
  skill; no banned word; an allow rule for each skill and agent of `core` and
  `software-factory`, and none for an entry that does not exist, in the settings of
  `software-factory` and in the settings composed for the `software` stack on `claude`; a
  skill `workflow-<name>` for each workflow of a stack; and a `workflow-*` skill
  that orchestrates. A comment in the script states each rule. The script also checks
  that the `authoring` stack composes with `--runtime claude` and `--runtime codex`, and
  that the `core` and `software` stacks do not list its entries.
- `workflow-analyze-request` runs `qory run verdict passed` as its last step, after the
  last push, with questions open or not, and a run that stops earlier runs no `passed`
  verdict.
  `run-artifacts` lists what the verdict does in a run and outside one, and the template of
  a workflow's skill in `writing-skills` has the step and the end line of a failed verdict.
- The `write-requirements` workflow in the `software` stack, with `access: read`:
  the skills `workflow-write-requirements`, `writing-specs` and `checking-specs`,
  and the agents `spec-writer` and `spec-reviewer`. A spec has five parts, rules with ids
  such as `must-1` that stay fixed across versions, and required lines on screens and
  technical choices. Alone, the run ends with a verdict: `passed` after its pushes, with
  questions open or not, or `escalate` with its points on a failure, such as a finding left,
  a `blocked` report or a failed start. It ends with none when a skill it
  needs cannot be loaded, when a command prints that the run has ended, and when a verdict
  command fails. Under a higher workflow, it returns a report. "Changed" replaces this spec
  format with the Shape plan's, and adds `acceptance-criteria`.
- The `running-a-workflow` skill in `software-factory`, for what small workflows have in
  common, which only the main session loads. `run-artifacts` lists the time of a version.
  Rule 8 of `scripts/check.sh` allows a workflow's skill to refer to it and to `workflow-*`
  skills, and fails when that skill refers to a skill other than `run-artifacts`, when it
  has another skill name with a hyphen, when an agent loads it, or when a text of
  `modules/core` contains `software-factory`.
- The `record-technical-decisions` workflow in the `software` stack, with `access: read`:
  the skills `workflow-record-technical-decisions`, `writing-decisions` and
  `checking-decisions`, and the agents `decision-writer` and `decision-reviewer`. It pushes
  one `decision-record` file. Decision ids such as `decision-1` stay fixed across versions,
  and each decision cites the spec's rule ids it rests on. The session starts
  `code-explorer` first and passes its report to the writer. "Changed" replaces the rule
  ids with `ac-N` ids.
- The `draw-mockups` workflow in the `software` stack, with `access: read`:
  the skills `workflow-draw-mockups`, `designing-mockups`, with the render
  script `render-mockups.cjs`, and `checking-mockups`, and the agents `designer` and
  `mockup-reviewer`. The script prints one picture per screen and `screens.json`, with
  JavaScript and the network off, and reads files only in the working folder and the
  artifact folder. A run with no browser escalates. Rule 2 of `scripts/check.sh` checks
  `designer`'s exception for Bash, that the settings allow Bash only for this script, and
  that they deny `Edit` under `mockup-draft/`. The check also runs the script's tests that
  need no browser, so it now needs `node`, and CI installs Node.js 24.
- The `write-demo-scenarios` workflow in the `software` stack, with `access: read`:
  the skills `workflow-write-demo-scenarios`, `writing-demo-scenarios` and
  `checking-demo-scenarios`, and the agents `scenario-writer` and `scenario-reviewer`. It
  pushes the custom type `demo-scenarios`, one Markdown file. Each scenario has an id such
  as `scenario-1` that stays fixed across versions, and cites the spec's rule ids and the
  screens it covers. A rule that no step shows is a finding.
- The `write-specification` workflow in the `software` stack, with `access: read`:
  the skills `workflow-write-specification`, `planning-shape` and
  `checking-shape`, and the agents `shape-planner` and `shape-reviewer`, both read-only. The
  planner lists every small workflow that the work needs, also before a spec exists, so
  every needed writer drafts in one run, in the recommended direction. It runs them in a
  fixed order, with one fact, and a reason for each that does not run. It routes each
  review comment by its text, and reads `on` only as a hint. The reviewer reads the outputs
  together, and checks that the acceptance criteria's planned checks "Demo: <title>" and
  the demo scenarios' `Shows:` lines match both ways. The run ends with a verdict: `passed`
  after a `clean` report, with questions open or not, or `escalate` with its points on a
  failure. It ends with none when a command prints that the run has ended, and when a
  verdict command fails. An open question stops no draft and no verdict.
- Shape in `modules/software-factory/process.yaml` runs `write-specification` in the browser
  image, reads an optional `proposal`, and has `spec` as its required output, with
  `decision-record`, `mockup` and `test-features` as optional outputs. `artifact_types` adds
  the custom types `spec` and `test-features`, each one Markdown file of at most 1 MiB.
  "Changed" renames `test-features` to `demo-scenarios`.
- The `software-factory` module provides the roles `explorer`, as `code-explorer`, and
  `spec-review`, as `spec-reviewer`, and workflows' skills start those agents by the role,
  so a repository can rebind them with `bind`.
- Rule 2 of `scripts/check.sh` also limits `shape-planner` to the four read tools.
- `modules/software-factory/testdata/` also has a `spec`, a `decision-record`, a
  `test-features`, which "Changed" replaces with `demo-scenarios`, `index.json` and
  `notes.json`.
- `scripts/check.sh` checks the testdata of the `software-factory` module with the push
  form of `checks.cjs`, as rule 9 in the script states. Before, no script read the
  testdata, so a format change could leave it behind unnoticed.
  `modules/software-factory/testdata/index.json` lists the proposal versions 1 and 2,
  which the review comments are on.
- Rule 10 of `scripts/check.sh` checks each citation of a skill in `checks.cjs`: the skill
  exists, each line range lies inside its `SKILL.md`, and the quoted words of the rule are
  in one of the ranges. A citation that no longer matches its skill fails the rule, and so
  does a citation that crosses a line break, which the rule would otherwise skip.
- `checks.cjs panel --names <names> --files <file> [--group <group>] [--after <count>]`: the
  members of a group role that start for the paths of a change. It reads the group's rows
  from `roles.json` of the harness home that `checks.cjs` finds. The names pair with the
  rows by position, and it exits 3 when a name is neither the row's agent nor
  `<prefix>:<agent>`. A member starts only when one of its `paths` globs matches a path of
  the change; a member with no `paths` gets every path. A leading `/` of a glob changes
  nothing, and a trailing `/` matches as `/**` does. At most 4 members start together, and
  fewer when the disk has less free than twice the size of the copy of the working folder
  for a reviewer, without `.git` and `.qory`, for each; the rest wait, and `--after` lists
  the next batch. It exits 1 when the disk has room for no member, and writes no file.
- `checks.cjs starts` reads and writes the counts under the lock `.reports/starts.json.lock`,
  so that starts at once count each start once. A call makes the lock with the flag `wx` and
  writes its process id. It removes a lock whose process no longer runs, or an empty lock
  older than 5 s, only while it has the file `.reports/starts.json.lock.break`, so that no
  two calls remove a lock at once, unless two calls both remove an old break file. The deny
  rules of `.reports` protect each file there whose name has `.json.lock`.
- The verb `preflight` of the checks script, which a Build session runs right before a
  scenario script runs for the first time, and a Verify session first, before any film. It
  checks that the dev container has a browser that starts, that the `serve` command of the
  build plan starts the app at its address, and that the setup of each demo script that
  types a variable signs in to the app. For each missing part it writes a point `run_again`
  with its fix to `points.json`, so the session ends with `escalate`. Another process at the
  address counts as an app that did not start. The browser fails the load of each document
  of another origin than the app's, in the tab and in each frame, after an `open`, a
  redirect, a link or a script, and the sign-in then writes a point and types nothing more.
  It sends each other request to a host and port other than the app's, such as a `fetch`, an
  image, a WebSocket or a request of a service worker, to a proxy at port 9 of 127.0.0.1,
  where nothing listens. In tests on Chrome 157 and Chromium 153, WebRTC sends no UDP
  packet and opens no TCP connection to a TURN server, and WebTransport and HTTP/3 send no
  QUIC packet. The lookup of each host name fails, except of 127.0.0.1 and the app's host.
  The browser closes each new window before its first request, which also writes the
  point: the point of the origin of that request, or "The app at <App address> opens a new
  window during sign-in, and the run closed it: a run uses one window." An origin in the
  point that contains a typed value is written as "another origin". A `type` acts only on
  the app's origin, with the focus in the element of its target. The replay gets only the
  variables that its setup types, and a setup that types a variable of qory or of an
  agent, or a token of a code forge such as `GITLAB_TOKEN`, exits 3. The serve command
  gets no such variable either, and no variable that a demo script types, in a setup or a
  step. After the check, also on a failure, a signal or the end of `preflight`, the
  process groups of the serve command and of the browser stop, and on Linux each process
  with the mark of `run`; a process that leaves the groups and removes the mark keeps
  running. After a SIGKILL of the runner of the check, the process groups of the command
  and of the browser stop, and every process that left them keeps running. `preflight`
  ends within 585 seconds. Each browser call has a time limit, and the browser dismisses dialogs.
  An exit 3 for a missing build plan, a bad App address host, a missing address, a demo
  script that is missing, cannot be read, breaks its format rules or types such a key, or
  a check that did not finish prints a line `Cause:` for the line that ends the run. The
  build plan has the address as a line `App address: <url>` in `## Summary`, an http
  address in backticks, and its check finds a plan with a `serve` command and no such
  line, or a value that is no http or https URL whose host has only letters, digits, `.`
  and `-`, starts and ends with a letter or digit and has no `..`, or is an IPv6 address
  in brackets.
- A limit on the size of an agent's report, set once in `verbs/ledger.cjs` of
  `running-a-workflow` for every agent: at most 8,192 characters (`REPORT_LENGTH`) and
  8,192 bytes as written in the ledger's file (`REPORT_BYTES`). A longer report is a
  finding of `checks.cjs report` and `end --offline`, and the finding states the limit in
  bytes, so that the agent can count its text. The list "Files:" of a
  writer, the files it wrote, does not count. The 256 KB limit stays. The session passes
  the limit to each agent at each start. The last line of `report`, on what it checked,
  lists "size" first.
- A run on a runtime with no tool that starts an agent ends with `escalate`: the session
  starts no agent, pushes nothing, and writes one `run_again` point, "The <agent> did not
  start on <runtime>, which starts no agents.", with the fix "Ask an owner or admin of your
  organisation to choose a runtime that starts agents in Workspace settings > Model, then
  run another round." On a runtime whose end hook runs, the end check records the verdict
  through `points.json`, as for every end through "Points".
- Surface rules: a module can ship `surface-rules.json`, rows that map a glob to a surface
  such as `browser-screens`. `checks.cjs surfaces --files <file>` prints each surface that
  the files of a change reach, with the module of its rule, and each file that no rule
  matches as unknown. It reads the rules only of the harness home that `checks.cjs` finds
  from the path that started it. It walks up to 6 levels from one start, with no second
  start: from the plugin folder of the real path of `skills/running-a-workflow` when that
  differs from the real path of the plugin folder, as for `.agents`, `.claude` and
  `.gemini`, whose skills link into the home; else from the plugin folder as it was started.
  The walk skips a folder that is a link, such as a linked module. The first folder that
  holds `modules`, no link, with `modules/core/qory-module.yaml`, and has no `qory.yaml` or
  `harness.yaml` is the home, and a real folder with `.git` ends the walk, so the harness
  repository or a fork as your checkout is never the home. In a walled Codex run, the copied
  skills have no home above them, and the checks read the home in `qory-harness-home`
  beside `skills/`. `checks.cjs` reads none from `QORY_HARNESS_HOME`. A session can still
  change a skill link of the checkout, or the root of a plugin folder of copied skills with
  no `qory-harness-home`, such as `<home>/codex` outside a wall, and the walk then reads the
  folder it chose.
- The skill `simple-communication` has a rule for UI text, CLI output and error messages:
  write for the person who reads them, never for agents or for the team that built the
  product, with only words that person knows. Internal parts and edge-case rules go to
  the docs. UI text, CLI output or an error message that only an agent reads inside a run
  is written for that agent. Self-check question 28 checks the rule, and "Read aloud"
  becomes question 29.

### Changed

- A review ends with a line for the person who reads it, such as "The review found nothing that
  blocks the change. 6 smaller findings are open." or "The review found 2 problems that
  block the change." Before, it ended with "Checked 9 reports and the suite result: 0 blocking,
  6 non-blocking open findings; 4 closed.", which is now the line before it.
- A run that fails its end check three times stops with "The run stopped because it couldn't
  finish its own checks." Before, the person read the finding, which is written for the agents.
  The finding stays in the run's log.
- For people who write modules: a module beside `software-factory` no longer copies two parts,
  because `core` has them. `read_denied_commands` of `core` lists the commands that a read run
  may not run, such as `rm`, `curl` and `npm`, and `software-factory` lists only the git
  commands. A read run of the `software` stack still may not run any of them, and now a read run
  of a stack without `software-factory` may not run those of `core`. The program of a push check
  needs only four lines, which start the check in `core`: "The push check of a module" in
  `docs/modules.md` shows them. When a run cannot read its input file, its stop line no longer
  has the word "ticket's", as a run can have no ticket.
- In Verify, the reviews of the demo films start side by side. All failed films go back to
  Build in one return, with one point each. Before, the first failed film ended the reviews,
  and a second one came up only in the next Verify. When a review does not finish, the run
  waits for the others, and stops only when none found a failed step.
- When the review of Build finds that a locked acceptance check is wrong, the work item now goes
  back at once and the check is written again, also in the last review round. Before, the stage
  stopped there with the finding open, and a person had to start the run again. After 2 returns
  it still stops for a person.
- An acceptance check that opens the app now takes the address of the project's test config when
  `QORY_APP_ADDRESS` is not set, so it also runs with the project's documented test command.
  When such a check passes before the change, it is locked as already met. Before, a check
  could stop on a developer's computer because the variable was missing.
- A review finding that something breaks or fails once the change is in use is now blocking, for
  every reviewer of a change: with an input that people ordinarily give, or at the next ordinary
  change, such as an update of another package. It goes back to Build. Before, a finding that
  broke no criterion was left for a person. An acceptance check compares with no state before
  the change, so it also passes after later changes. On the Fast track, a finding that asks to
  change a locked check has the checks written again.
- Fix failed checks no longer gives up a fix because of tests that were red before it. When the
  check has a CI log, `run targeted --failed '<path>'` compares with the session's first call,
  before any change: only the tests that the log names, tests that failed or were skipped now and
  not then, and another exit status with as many failed tests make it red. The run's log lists the
  files that were red before. A locked check stays red, and so does a call that wrote no results.
  Before, any red test in the check's command held the fix back, also one that CI does not run.
- Resolve conflicts keeps a merge that needs a file outside the build plan: it keeps the base's
  side there, runs the tests, pushes the merge and goes back to Build with "This work item no
  longer fits <base>: <what>." Before, it took the whole merge back.
- Fix failed checks sends the work item back to Build when a fix needs a file outside the build
  plan, and when the work item itself broke a test that was red before the fix. Build changes the
  plan, makes the repair and tests it, and Verify runs again. Before, the run stopped and waited
  for a member. `process.yaml` has the `then` of Fix failed checks for this. The developer runs each
  test file that was red before the fix once alone, and judges by the error of that run.
- Fix failed checks runs a failed test of the check's log also when no `targeted` row of
  `## Commands` matches its file: `run targeted '<path>'` then takes the row of the module that
  matches it, as `checks.cjs commands` prints it. A row of the build plan or the proposal comes
  first. On the Fast track, the developer may also change these files. Before, a run on the Fast
  track ended with "<Check> fails, but the run could not run it." when the test belonged to
  another test tool than the test of the change.
- A test that fails on the forge and passes in the run no longer stops Build. It first runs alone,
  up to ten times: a try that failed with the log's message shows the failure, also when a retry
  made the test green. Else a delay makes it fail on purpose, in any file but a locked one, and is
  taken out again. When Fix failed checks could only read the cause, Build gets the test and its
  message, tries to make it fail, and else repairs the cause and reports "Not shown here". The
  same test goes back a second time only with a cause that a run showed. Else the run stops with
  "<Check> could not be fixed: <cause>."
- A run that could not fix a failed check says why, such as "e2e could not be fixed: the report
  shows each row twice."
- `checks.cjs fixes` prints the `fix` of a `go_back` point after its text, so the planner gets the
  files that the build plan lacks.
- `run targeted` on the start commit also tries with the packages of that commit. When the run there
  is red or has no result, the script runs the project's install in a new copy of that commit, then
  the tests once more, and that result counts. So a test that the work broke by the removal of a
  package is told apart from one that was red before, and skipped tests can compare. All of it is in
  the time limit of the check. When the install fails, a failed test stays red.
- In Build, the check path of a row that is no locked check does not hold a step when the start
  commit has the file, it fails there in the same way and the report names it.
- A member's note, answer or sent comment can now change or withdraw an acceptance
  criterion on the Fast track too. A request to remove the test of a criterion withdraws the
  criterion, on both tracks, with no question, and the Fast track deletes the test. "What
  Qory changed" says so, such as "AC-3 is withdrawn.", with "Undo this change". Before, the
  Fast track asked, and then did not build the answer.
- An acceptance criterion also stays true after later changes: "nothing else changed" is no
  longer one, and a criterion on a version names the lowest one, such as "4.2.0 or newer".
  Instead, `acceptance-reviewer`, and on the Fast track `code-reviewer`, reports each package
  that moved and that the work does not need, as a blocking finding. Before, the check of such
  a criterion failed at the next update.
- The build report of the Fast track says "a member picked the Fast track in Explore, for a
  document." in place of "for a change that is a document.", for every kind.
- A version update in a project with no `test` command in `qory.yaml` ends with "The change did
  not finish: the project has no test command." Before, it went on with no test.
- A member's note is enough to change an acceptance criterion. Once the criteria are locked, a
  request for changes, a move back, an escalation or a comment with a run that asks to change
  a criterion lets the run change that criterion, and no other, with no tick and no second
  question. The next approval shows the change with the note that asked for it. The run asks
  only when the words leave a real choice open or contradict each other. A comment on the
  pull request changes no locked criterion this way. Before, a note without ticks ended in a
  question to the member for each criterion.
- The command `update` of the module `pnpm` is now `update-pnpm` of the module
  `package-managers`. It also moves a package that only one package of a workspace has, and
  it writes the lockfile and the manifests alone. If your `qory.yaml` sets `change_commands.update`
  to `pnpm`, remove that line. If it lists the module `pnpm`, keep it for `add` and the notes.
  With the `software` stack, a session can no longer run a command of `package-managers`
  directly, such as `npm install` or `go mod tidy`: the guard names the command to use.
- After a change command that changed a lockfile, `checks.cjs command` runs `commands.install`
  of your `qory.yaml`, then the commands that fetch the binaries of a tool. Before, it only
  fetched, so later checks of the session could test the packages of the old lockfile.
- When a limit would keep the asked feature from the people it is for after the merge, such as
  "not before the summer sale" in the ticket or a switch that stays off, Explore and Shape ask
  the member, and recommend that people get it at once. Only a member's answer, review comment,
  note or instruction settles it. When it stays off, also by agreement, the first line of "Look
  at this before you accept the work" says so and what turns it on. The first sentence of the
  writer now stands before the lines on stand-ins, and with 5 such lines the last one gives way
  to it. Build adds no such switch unless the spec, a criterion or a member asks for one.
  Before, a note in the ticket settled the point, and nobody learned that the merged feature was
  off.
- The second review of the walkthrough reads only the findings of the first review and the
  lines that changed since. A fix changes only the lines of its finding, and when only findings
  on wording are left, the run puts the reviewer's new sentences in place itself. Before, the
  writer wrote both files again for each finding, and the second review read the whole change
  again. A fault that the first review missed in a line that nobody changed now stays.
- `check-reviewer` reports the line on how a check tests its criterion (`observed`), and the
  result that the check writes, when it covers more than that criterion. Before, the text of
  one criterion could repeat that of another.
- Each run of Build can correct a demo script 2 times. Before, a script had 2 corrections over
  the whole work item, so a later Build could not repair a demo that had used them up. The build
  ledger takes the step ids `script:scenario-<N>#2` to `#99`.
- The walkthrough says each fact once. A line about a file ends with the line number alone, such
  as `:17`, as the path is at its start. The table names each criterion in a few words, such as
  "AC-1, the cart's total", with its times in the film, such as 1:12, 1:30, in place of
  "matrix row AC-1"; with no film, it has no such column. Before, the path stood twice in each
  line, and the table repeated the first sentence of each criterion.
- The build report lists under `## Left out` only what the change still does not do when Build
  ends, each in one sentence for a member, and has no such section when nothing is left out. The
  submission writer checks each part that a step left out against the code, from the new verb
  `checks.cjs left-out`; without its check, the section is `## Left out when each step ended`,
  with the list of each step. `## Not finished` replaces `## Not run` on the Standard track, with
  only the steps whose newest pass is not done, and is absent when every step is done. The line
  "Full suite: unknown." is gone, as the suite runs after the report is written. An item with a
  word that the report cannot show has "…" for that word. Before, the report listed parts and
  steps that later steps had done, and named the ledger, which a member cannot open.
- A part that a person asked for and that no acceptance criterion states goes back to Build when
  it is not built. The reviewer of the change and the reviewer of the verification compare the
  change with each point of feedback, answer and decision, also when no step lists the part as
  left out, and also for a work item with no acceptance criteria. The newest word of a person
  wins. Before, Build found such a part only when the comment of its own step asked for it, and
  Verify gave it to the member as a sentence.
- When a part that a person asked for can't be built, Build builds and reviews the rest, then
  the work item stops at Build with one line for each such part: "<their words>" can't be
  built: <why>. When a person accepts it, Verify does not send the work item back for the part,
  and no later run tries it again. This also holds on the Fast track. Before, the run failed.
- A part that the change builds another way that meets its intent, one that a person's words or
  an approved artifact leave to a person, such as a step at release, and a request that the Fast
  track does not take are no missing parts.
- A finding in a change request that the run can only read keeps its reason in the build ledger.
  Before, the step ended without it.
- A step that needs a change to the build plan in the last round of a build starts Build again at
  its plan, and the finding stays open for the next build. Qory Apiary counts it as one of the 2
  returns. Before, the last round changed the plan, and the stage then stopped at its round limit
  with nothing built.
- A row that is added to a stored build plan may have `none` in Criteria, for a part that a
  person asked for and no criterion states. Its test is an ordinary test of the change.
- `review-implementation` starts up to 10 reviewers at once, so the nine reviewers of a change
  with a screen start together. Before, they started in groups of 4, and each group waited for
  the slowest reviewer of the one before it. On Codex, the core module sets
  `agents.max_threads` to 10, so that as many agents can be open. A disk with little room still
  lowers the number.
- When a build stopped outside a planned change, the review of the change says at what, in
  place of the id of a step: "The build stopped while it fixed a finding.", "The build stopped
  while it worked on a comment." or "The build stopped while it prepared a demo video."
- In Shape, a rule that follows the recommended option of an open question has its acceptance
  criterion, and so its demo scenario. Before, both came only after the answer. A rule still
  waits when its question has no recommended option.
- When questions rest on a draft, a run recommends an option only when the draft already does
  that option in full and picking it asks nothing more of a person or a run, so never a split
  of the work item. The questions writer takes `recommended` off an open question when a
  finding shows otherwise. Questions that rest on no draft, such as those of Analyze feedback,
  the questions that Build asks with fixed options, and options with a `proposal` stay as they
  are.
- The last review of Shape checks that each output does the recommended option of each open
  question in full, also an output that an earlier run wrote. Its finding on the option itself
  reaches the questions writer, which can take the recommendation off.
- When Explore ends with a review finding that the proposal does not do a recommended option in
  full, or that the option asks more of a person or a run, that option loses its
  recommendation. A question that Explore makes from a finding left recommends no option,
  because no review reads that question.
- Build, its planner, the plan reviewer and the writer of the checks read an answered question
  as settled, also where the approved spec still calls it open. No text said which one applies.
- A run of Shape has fewer waits. The review of the technical decision record starts together
  with the review of its questions, and the writer then gets the findings of both at once. A
  finding on the words of a decided question goes to the questions writer only. After a run
  that did not pass, the session pulls the older verdicts before its planner starts.
- No agent starts to write the time of the push into the questions:
  `versions.cjs time [<type> <N>] --into <file>` writes it in place of each `pending` and
  changes nothing else. In `write-acceptance-checks`, the questions writer still does it.
- A work item has one demo film, `demo.mp4`, in place of a film or pictures for each scenario.
  - A screen before each scenario shows its number, its title and its intro. The intro is a new
    line `Intro:` of the demo scenarios, which their check asks for in each new or changed
    scenario. The lines `Evidence:` and "Needs film:" are gone.
  - The film leaves out the time in which the player only waited for the app: an empty page
    whole, any other picture after its first second. The result of each step stays 3 seconds,
    up from 1.
  - Record demos pushes the film once, as the version `demo` of `demo-video`, and records each
    scenario against it. When one scenario needs a new film, all are filmed again. A film that
    could not be joined ends the run as a fault of Qory.
  - The film shows only what works. When a scenario fails in its run, no film is made and no
    review starts: the work item goes back to Build at once, with one point for each scenario
    that failed. When a review finds a failed step, no film is pushed, and the work item
    goes back with that finding. Before, Verify filmed, reviewed and recorded a
    scenario that failed, and ran its later sessions first.
  - In Build, `demo check` reads these points as it reads the findings of Verify, so each failed
    scenario gets one repair: by the author of the script for the class `script`, else by the
    developer, with the cause. When the developer disputes a failed demo, `demo check` asks for
    a correction of the script, also in a later run of Build. A second return repairs again:
    the ids of the points have the number of the verdict, such as `f12003`.
  - A check or a demo scenario that fails before the first session of Verify returns the work
    item to Build, and no session starts. For this, `verify-implementation` has the same
    `return` as `record-demos`, and the step `film` lists the failed scenarios in its result
    file as `failed_scenarios`. In Build, the developer gets the step and the reason, and can
    dispute a failed demo as before. This needs a qory that returns the work item; an older
    one starts the sessions as before.
  - Build repairs the open findings that have no answer since they last failed, as `answered`
    in `open-findings.json` tells. An answered one waits for the next Verify, and `findings
    open` only counts it. With a qory that does not write `answered`, and on the fast track, a
    fix runs again after a return from before the first session of Verify.
  - The proof of a Demo or Person criterion has `at`, the second in the film at which the step
    that shows it starts.
  - The evidence of a criterion with the check `Tests` is one sentence of how it was checked and
    what came out, such as "Sent the form twice; one order was stored."
  - `film recode` and `film --film` are gone. Evidence, scripts and scenarios of the old form
    stay valid.
- The description of the stage Verify says "Agents change no code in this stage." Before, it
  said that the stage changes no code, and qory now merges the base into the branch before
  Verify's first session.
- The finding on a translation file that changes outside its texts says "it changes more than
  the texts". Before, it named only white space.
- The model of an agent in the build ledger and `matrix` comes from qory. Before, the harness
  looked for it in the files of two runtimes, and any other runtime got `unknown`. This needs a
  qory from `68006929`; an older one gives `unknown`.
- The cap of a shell call in `run`, `probe` and `command` comes from qory. Before, it was 60
  minutes on every runtime. With a cap under 600 s, `preflight`, `demo run` and `film pages`
  stop before it too. This needs a qory from `a0c4022d`; with an older one, a call that reaches
  the cap of the runtime writes no record.
- The skills give each Bash call of `run`, `probe` and `command` the longest timeout that the
  tool takes, in place of 3600000 ms.
- The finding on a limit over 60 in `command_limits_minutes` no longer says that a Bash call
  stops after 60 minutes, and a check that stops at the cap no longer names 60 minutes.
- The sentence for a failed demo is for the member who reads it: "The demo "Read the new
  hours" failed in step 2: The page shows no hours, and the step expects 8:00 to 20:00." After
  a run that failed with no review, it ends at the step. Before, it named the scenario by its
  id, the class of the fault, and the actions of the script or the output of the run.
- Build starts no developer for a finding that only a fault of the demo script caused, when the
  script is newer than the one of the failed demo and `demo check` finds no fault in it.
  Before, a developer got a finding that no change of the code could close. When nothing else
  was built, the run ends with "The change is ready for review: the script of 1 demo was
  corrected."
- A change request that is only behind its base starts no run any more.
- The demo author gets five more starts for a script whose `demo run` fails, beside the two
  for the findings of the checks and the review. A failed run names only its first failed
  action, so a long script often needed more than two.
- In Verify, the words of a criterion also count when a passed step of another demo scenario
  shows them, when its demo evidence is of the same commit. Before, only the scenario of the
  criterion counted, and the review lowered such a criterion to not met.
- In Build, `checks.cjs run` does not run a check again that was green on the same state: the
  same session, checkout, commit, command, paths, build plan and lock, with no changed file. It
  prints the line of the earlier record, then "Did not run lint again on <commit>: it was green
  at 22:07, and no file changed since." Before, the session ran each check again that the
  developer had run on the same commit. The check still runs after an install, a fetch or a
  change command, after a green run with a note, such as a flaky test, and in a run with more
  than one checkout to change. Verify runs each locked check as before.
- An open comment on a change request of the work item reaches the next Build run, also when
  no member clicked it (1340 (a)). It needs a Qory Apiary that gives a run those comments,
  with `acted_by`.
  - Build starts with `analyze-feedback` on new feedback, on both tracks. It ends `passed`
    there, and the workflows after it build the fixes: `checks.cjs feedback build` prints
    "Build: not needed" in a stage with the output `build-report`.
  - The points of a `changes-requested` round of Build stay until a later round of Build does
    them: `checks.cjs fixes`, `checks.cjs changes` and the causes of `step begin checks`
    leave out the verdicts of the workflows that a skill lists under `keeps_points`, which
    are `analyze-feedback`, `resolve-conflicts` and `fix-failed-checks`.
  - A criterion id in the double-quoted words of a finding or a point lets no run write the
    locked check of that criterion again.
  - The source of such a comment in `feedback` has `acted_by`: the member who clicked it, or
    null. A note with no `acted_by` counts as null.
  - A comment that no member clicked changes no criterion by itself. The check of `feedback`
    refuses each point but a `question` that adds, changes or removes a criterion for it, and
    reads `acted_by` from the note, not from the draft. A clicked comment works as before.
- On the fast track, Build runs `write-acceptance-checks` too: it locks a check of each
  `Tests` criterion of the approved criteria, and Verify runs those checks. A fast-track
  proposal's criteria may have the check `Tests`, with a `targeted` row. Explore's end
  check refuses a fast-track proposal whose criteria have a `Tests` criterion and whose
  `## Commands` has no `targeted` row with a command: "Add a targeted row with a command
  to ## Commands of proposal.md." The Build report of the fast track lists only the build
  plan as not run: "The build plan: the checks of the kind replace it."
- On the fast track, Verify runs `verify-implementation` and `review-verification`, and
  needs the verification, as on the standard track. Explore's outputs list
  `acceptance-criteria`, not required. The hint of the fast track reads "Colour, spacing and
  the like, keeping what the product does. Skips Shape, with one short review.", and the
  last sentence of Verify's description "On the Fast track, no demos are recorded." The
  Build report of the fast track no longer lists Verify's run under "Not run". Explore
  pushes the criteria of a fast-track proposal, so a member approves both at its gate, and
  its end check refuses a fast-track proposal with no stored version of them: "Push
  acceptance-criteria: a fast-track proposal carries its criteria." The verdict check of a
  type gets the folder of the versions as its fourth argument.
- The evidence of a criterion with the check `Tests` is the `observed` line of its checks,
  "Its tests failed.", "Its tests ran out of time.", "The app did not start.", or, for a
  finding of the second run, "Other changed files alter its test result." The first and the
  second run are judged alike. The evidence names no check, path, exit code or test count:
  "Locked check `<path>` passed: exit 0, 3 tests." is gone. `matrix` prints the check, the
  cause and the files of each criterion that is not met, and writes them to its record.
  Build runs the locked checks of a finding from `criterion <ac-N>` first, by the source
  that `findings open` prints, not by the text of the finding. A met demo row has its film
  or picture as proof, in place of "Demo video: scenario 1".
- A criterion that Verify cannot prove is no longer "not verified": it is a fault of the
  run, such as a missing or stale record, a check that did not run for a cause of the run,
  or dependencies that did not install. `matrix` writes nothing and exits 3 with "Report to
  a member: the run could not prove <ac-N>.", and the session stops the run with
  `fault.json` and "The run could not prove <AC-N>." `matrix` prints "<m> met, <n> not met
  at <commit>." The check of a verification compares each evidence and proof with the
  record of `matrix`, and a push compares the proof of each met demo row with the demo
  evidence.
- The schema of `acceptance-criteria.json` takes only `Tests`, `Person` or `Demo: <title>`
  as the `check` of a criterion, as qory's contract does.
- `fault.json` has a required `module` beside `reason`: the name of the module whose code
  wrote the fault, so the log of a stopped run shows where the defect is. The end check and
  the end gate write `core`, the app check of `software-factory` writes `software-factory`,
  and a session writes `qory.workflow.module` of `inputs.json`. The end check keeps the
  module of a `fault.json` that the session wrote. When that file has no module, the end
  check writes `qory.workflow.module` of `inputs.json`, else `core`. This needs a qory whose
  fault schema takes `module` and that writes `qory.workflow.module`.
- Specs and proposals read as short points in place of tables. A spec opens with a summary
  of two or three sentences with the key words in bold, and each part is short points, one
  rule each. A change to something that exists reads in its point as old → new, such as
  9:00 to 17:00 → 8:00 to 20:00; no table has "Today" and "After" columns, and no point says
  "None" or "Not stated" for what is new. A table is only for a grid. Each text that the
  product shows is quoted once, in the language of the document, with each translation in
  brackets after it. A spec's exclusions are the points of one section,
  `## Not in this work item`, before `## Sources`, in place of `Stays:` points in each part,
  and a spec has at most 1,000 words without its sources. A `### Versions` part and a
  proposal's move to newer versions list each package as old → new. A proposal part needs
  no picture, and its alternatives are points, `**<alternative>**: <why not>.`, in place of
  the table "Alternative" | "Why not". A decision record opens with `## Summary` of two or
  three sentences.
- Every Markdown text that members read follows the section "Markdown that members read" of
  `artifact-text`: the point first, a heading per part with short points, bold key words,
  quotes set apart, and a table only for a grid, with no column of how things are today and
  no "None" for what is new. That covers the documents, the context of a question, a reply,
  demo scenarios, the walkthrough, the build plan and the text of a change. A heading, line,
  section or table whose form a skill sets, because a program reads it, keeps that form.
- The build report of the standard track opens with a summary for a person, from the
  records alone, such as "**3 of 4 steps** done. **2 of 3 acceptance checks** green." in
  place of "Commit: <head>. Review rounds: 2.". The commits stay in `## Steps` and the
  rounds in `## Review rounds` and `## Counts`. `## Counts` lists its three counts as points
  in place of a `Count | Value` table. A section with nothing to list has one short line,
  such as "No reply.", "No open finding.", "Every step is done." or "Nothing.", in place of
  "None." or "none", on both tracks. `## Steps` and `## Checks` stay tables.
- The proof of a Python file runs the `python3` of the PATH, 3.9 or later, in place of
  `/usr/bin/python3`, and the proof of a shell file needs `/bin/bash` 5.0 or later. An older
  one stops the check with exit 3 and "Run the proof where <interpreter> <version> or later
  exists.", as a missing one does. The note "Python 3.13 parses no t-string" names the
  version that ran, and a Python of 3.14 or later has none.
- The deny list of "a text value in a code file" is the member `deny` of its entry in
  `kind_data` of `short-path.json`, and its call tables are those of the parser plugins. A
  key of that entry that no plugin claims is refused only when the parser plugins load: a
  check with no harness home loads none and reads no such key.
- `demo check` exits 1 with "Add a module that films demos, such as browser-screens, to the
  harness." when no module has `demo_surface`, in place of a check for the skill
  `scripting-demos`. With a script to write, fix or review, it prints "Load the skill <skill>
  of module <module>.", and `implement-plan` loads that skill. A script with an action that
  the demo surface refuses gets "Use only the actions of <surface> in <scenario>".
- The App address of a build plan and of a fast-track proposal, and the `address` of a
  `serve` row of `check-commands.json`, follow the address kind of the demo surface: `url`
  needs an http or https URL, as before, `none` no address, and `pattern` a value that the
  pattern matches whole. A `serve` row needs no `address` in the schema. On a `none`
  surface, `film pages` takes any path as a page.
- The replay program looks for the browser, not `preflight`: with no browser, `demo run` and
  `film` print "Add a browser to the dev container, then run preflight again.", as before.
  The fix of the point is "Add a browser to the dev container."
  `film` and a `preflight` with no serve command start it with no serve, so that it only
  looks for the browser: `film` keeps the earlier film, as before.
- Each track in `process.yaml` has a one-line `description` of at most 80 characters and
  an optional `hint` of at most 300, which Qory Apiary shows behind an icon. The schema
  types the tracks. The reason for a track is one short sentence of about 12 words.
- The tool guard reads each runtime's events, tools, agents and working folder from its
  runtime adapter, `modules/core/hooks/runtime-<runtime>.cjs`, in place of most code for
  Claude Code and Codex in the shared hooks. Claude Code and Codex decide each call as before;
  the hooks of Gemini CLI, Cursor and Copilot CLI are unchanged. `scripts/hook-commands.js`
  checks the settings fragments of every module, and reports a file in a module's settings
  fragments folder that is not a fragment.
- A finding is `blocking` only when it breaks an acceptance criterion, loses data, opens a
  security hole or fails a required check, such as a failing test. A bug that breaks no
  acceptance criterion is `non-blocking`. A change to an agent settings file, such as
  `CLAUDE.md`, `AGENTS.md`, `.claude/settings.json` or `.mcp.json`, that the work item does
  not ask for is `blocking`. Such a change, a security hole or data loss may have a `broken
  rule` proof, and `findings round` takes it. `changes` counts only open `blocking` findings
  as causes.
- `findings open` prints `Fix first:` only for an open `blocking` finding of the work item's
  stage, or of a stage that returned the work item, and `Left unfixed:` for each other open
  or `accepted` finding. The session fixes or leaves an open one that is left unfixed, and
  leaves an `accepted` one alone. `findings open` exits 3 when it cannot look up the work
  item.
- Each runtime hook starts `node` with an empty environment and takes the session's
  environment from the file in `qory.session_env` of `inputs.json`, so no variable that the
  agent sets later reaches a hook; Claude Code starts its hooks with no shell.

- `analyze-feedback` runs in its own process and records `changes-requested` when
  `feedback build` prints "Build: needed", so `then` moves Deliver back to Build, and
  `passed` otherwise, also when it finds no new feedback, so that fixes that an earlier run
  sorted still reach Build. Its stage has no loop, so feedback that it cannot sort always
  ends with `escalate` and the point "The feedback could not be sorted.", and the registry
  no longer lists it under `ends_without_verdict`. The stage of Analyze feedback has the
  optional output `build-ledger`, so that a pull fetches the newest build ledger, which the
  open fixes come from.
- `process.yaml` is a `qory.process/v2` document. One file lists every process of a
  workspace, and a work item can be in several processes at once. Each process has a `pr_`
  id, a name and its stages, and may have `start` (`take_in`, `event`, `feedback: new`,
  `member: true`, and `when`), `then`, `round_limit`, `access` and `machine`. The process
  that starts at take in may have `start_stage`, and the file may have `chain_limit`. A
  `qory.process/v1` file still reads as one process that starts at take in. It needs a qory
  and a Qory Apiary that read v2.
  - `process.yaml` has four processes: Deliver, with today's five stages; Resolve
    conflicts; Analyze feedback, whose `changes-requested` moves Deliver back to Build; and
    Fix failed checks. Each process but Deliver has `round_limit: 2`, so it starts at
    most twice before a member is asked (1242 (a)).
  - The copy of qory's `process.schema.json` gives `round_limit` the default 2, as qory's
    does from `dc7435a0` (1242 (a)).
  - A member's new feedback starts Analyze feedback. Its stage reads Build's inputs, none of
    them required.
  - Build, Verify and the stage of Analyze feedback have `shared_run: true`, since the run
    contract no longer marks every stage from the work stage on.
  - `schemas/process.schema.json` of `running-a-software-workflow` is the schema of the
    file.
  - `.github/workflows/check.yml` builds qory, and reads its contracts, at `f714a91c`, in
    place of `8f103a38`: a qory that reads a `qory.process/v2` file. The copy of
    `process.schema.json` is qory's at that commit.
- A review finding marked `writer` and `no break` that is left after the last review gets no
  point, in every workflow, so the draft passes with it. Before, such findings sent
  `plan-implementation` and `write-acceptance-checks` round and spent both rounds of the
  loop, and Shape ran a stopped workflow again on them. A finding marked `break` still goes
  round, and one marked `person` still goes to a member.
- A build plan has no deliverable, Change, row or Summary line on lint, types, a build or
  the whole suite, no Change that runs a whole test suite or changes the script that runs
  it, and no change to a command of `qory.yaml` outside "No full test suite", also when the
  ticket, the spec or an answer asks for it. The plan reviewer counts such a line as a
  finding. A fast-track proposal has no row, part or point on them either, also when the
  ticket or an answer asks for it. Before, the rule covered rows only.
- The plan reviewer's `Point:` says what goes wrong in the work, in the words of the work
  item, and names no deliverable id, Files, Criteria or Check of the plan. A session that
  ends through "Points" ends with the line that a skill lists for the end, else with the
  first point, and writes nothing more; "changes-requested" joins the words it never
  writes. Before, a session added its own summary and list of findings.
- `plan-implementation` starts no code explorer when `.reports/` holds a report of the code
  explorer from an earlier session of the run, and uses the newest one.
- The planner narrows the Test files of a module's `targeted` row to the files that the
  tool's config runs, so the row draws no review finding.
- Verify ends on the Run page with the line of `matrix`, which is now "3 met, 1 not met, 0
  not verified at 4e1c9b0a.": the counts and the commit's first 8 characters. Before, it was
  "Wrote verification.json for 4e1c9b0a21ff: 3 met, 1 not met, 0 not verified. The review of
  the verification runs next.", which named an internal file and the next step.
- The spec writer writes no summary, question, rule, point or criterion on internal work,
  such as lint, a build or passing tests, also when the ticket asks for it, and withdraws a
  decided question on internal work; before, the rule covered criteria only. The spec
  reviewer counts such an item as a finding when the drafts keep it, and as none when they
  drop it.
- The spec writer records no change that a person's newer word asks for. It writes no commit
  id in a spec, and removes each one that the copy has. A reply with the outcome `changed`
  says in one sentence what changed.
- `docs/process.md` says that a return of the work item to Build is not new feedback on its
  own, so it starts no Analyze feedback, and Build starts again at its first entry. Before,
  it named a run's return, a Move back on an escalation included, as feedback. (1255 (a))
- A build plan and a fast-track proposal have no `lint`, `types`, `build` or `full` row,
  and a stored plan with those rows still passes its check, which ignores them. `run lint`,
  `run types` and `run build` run the command that `commands` of the repository's
  `qory.yaml` sets, which qory passes as `qory.commands` in `inputs.json`, or the
  `commands` of a change request's entry; a kind that is not set runs nothing. The
  acceptance lock takes the install command from `commands.install` the same way. The tamper
  review reads a change to `commands` in `qory.yaml`, and to a file that such a command runs,
  such as a script of `package.json`. When the repository has no test suite, the plan's
  first deliverable sets `commands.test` in `qory.yaml`. The suite result that `findings
  round --suite` reads is `{exit, output_tail}`: exit 0 passed, any other exit failed
  (1247 (a)).

- Prose checks never refuse a draft or a report, and never start an agent again (1243 (a)).
  A script fixes what it can, such as the line of a point or the reason of `fault.json`,
  and the rest stays as written.
- A file of a further repository is named by the repository's path below
  `.qory/repositories`, where qory clones it, such as `example-org/web: src/cart.ts`, and
  `sources.json` gives that path as `container`. Proposals, specs, decision records and
  mockups write it so. In a run with folders, `check proposal` refuses a repository path
  under `## Track` with no clone.
- `review-implementation` reviews a screen file and a locked check in another folder of the
  run. The session gives `screens` each path of another folder as `<name>: <path>`:
  `screens` matches the surface rules by the path, judges it by the Files of that folder's
  rows and the `branch_base` of its entry, and keeps the name in its lines, so a `go-back`
  point reads "...: <name>: <path>". `screens --plan` shows a Files cell of another folder
  the same way. `test-reviewer` and `tamper-reviewer` read a locked check whose `repository`
  is the name of an entry of `qory.review_session.repositories` in the `commit_folder` of
  that entry, and `tamper-reviewer` reads there each file of an entry of `put-back.json`
  whose `repository` is such a name, with no `review_copy`. A name of no entry stops the
  tamper review with no report. A run with one folder is unchanged.
- `notes --tree` also lists the files that git tracks in each other folder of the run, from
  `qory.change_requests` of `inputs.json`, so the role notes of a stack in a second change
  request's folder reach the agent. Each path counts from the top of its folder.
  `notes --files` reads a line `<name>: <path>` as the path in the run's folder of that
  name.
- Each loop in the `process.yaml` of `software-factory` runs at most 2 rounds: one try, then
  one round to fix what the review found. These are Explore's loop and Build's loops of
  `analyze-feedback`, `plan-implementation`, `write-acceptance-checks`, and
  `implement-plan` with `review-implementation`. Before, each ran at most 3 rounds. The
  fast track's loop already ran at most 2. At the limit, a member is asked, as before.
- `schemas/verification.schema.json` is qory's copy again, with `criteria_version` optional
  for a work item with no acceptance criteria. `check verification` asks for it where the
  work item has criteria, and the end check takes a verification without it as one that ran
  no lock.
- Each workflow of the software stack has a `name` in `stacks/software/qory-stack.yaml`,
  which a person reads in place of its id, such as "Plan implementation". 13 workflows have
  a new id, which also names the skill folder `workflow-<id>`: `explore-a-ticket` is
  `analyze-request`, `shape-a-ticket` is `write-specification`, `write-specs` is
  `write-requirements`, `write-technical-decisions` is `record-technical-decisions`,
  `make-mockups` is `draw-mockups`, `plan-the-build` is `plan-implementation`,
  `implement-changes` is `implement-plan`, `review-changes` is `review-implementation`,
  `make-a-small-change` is `implement-fast-track`, `review-a-small-change` is
  `review-fast-track`, `verify-a-ticket` is `verify-implementation`, `capture-demos` is
  `record-demos` and `triage-review` is `analyze-feedback`. The old ids no longer work. A
  text that named a workflow names it by its name, such as "Run Plan implementation again".
- `.github/workflows/check.yml` builds qory, and reads its contracts, at `8f103a38`, in
  place of `6a684fcf`: a qory that requires a `name` on each workflow of a stack. The copy
  of `step-manifest.schema.json` is qory's at that commit, and the step manifest of
  `acceptance-lock.schema.json` has its definitions.
- The acceptance lock holds only the files of the checks. The member `support` is gone: a
  lock lists no helper, fixture, setup file or config of a test tool. Build's test review
  and the tamper review of Verify read each change to such a file.
  - `lock` refuses a draft that has `support`, with "Remove the member "support" from
    acceptance-lock.json." It no longer asks for a helper that an earlier writer left, and
    no longer refuses a helper that a Files cell names or holds or that is a file of a test
    tool. `test-tool-files.json` and the section "Names of test tool files" of
    `writing-acceptance-checks` are gone.
  - `lock`, `lock --verify`, `run locked`, the push check and the tool guard read the check
    files alone. A changed helper stops none of them. `run locked` hashes the file of a
    check just before that check; before, it also hashed the support files there.
  - The step manifest lists only the check files as read-only, and the second run of Verify
    puts back only the folders of the checks. A further repository that has helpers and no
    check is no part of the put-back.
  - A stored lock that the schema of its type refuses counts as no lock, as one stored with
    `support` does: its checks, its files and its approval count for nothing. `changes`
    prints "Full run: no acceptance lock counts, so every criterion is new.", so
    `write-acceptance-checks` writes a first lock, with its check review, and no check is
    kept from the refused lock. `lock --verify` exits 1 on such a lock with "Write the
    acceptance-lock again: the stored acceptance-lock version <N> counts as no lock.", and
    Verify ends with "The acceptance lock is out of date, so the change was not verified."
    `run locked` and `matrix` of Verify exit 3 with that first line, and `run locked`
    elsewhere with "Write the acceptance-lock again: the stored one counts as no lock."
    The tool guard locks no file for it, and a newer lock does not take its approval.
  - An edit of a helper after the check review needs no new review: the report of the
    check review is named by the lock and the check files.
  - The check reviewer no longer has a rule on files outside the lock, and the tamper
    reviewer takes the entries of `checks` alone. The planner keeps the rule of the
    narrowest folder, for the second run of Verify.
- An agent of Build that meets an answer or a criterion another way records the change as
  a decided question, with the kind of the change in `decision.changed`. The member reads
  it in the work item's decisions and can pick its second option, "Undo this change". The
  end check stops a session whose agents list a change under "Changed:" that no record
  has. Before, the agent stopped with a `Blocked:` line, and the run asked a member.
- A blocked answer of the build planner or on the fast track asks one new question that
  says what blocks it, and whose `follows`
  lists the answered question. The run never reopens an answered question, and `check
  questions` refuses a reopen. Before, the run reopened the question.
- A criterion that the start commit already meets is recorded, not asked, with or without
  an earlier lock. The record has the kind `already_met`, and its second option is "It
  isn't met yet", with a note on what is missing.
  - A criterion that no lock has a check of gets a check that passes on the start commit.
    Its entry in `acceptance-lock.json` has `"already_met": true` in place of `failed_with`;
    the schema of `acceptance-lock` and its copy in `process.yaml` take that third form.
    Before, the check writer reported `Blocked: needs a change to criterion <ac-N>`, and
    the run asked a member.
  - The member `already_met` is the claim, and it is part of the draft that the check
    reviewer judges: `lock` takes the entry only after the clean check review of that
    draft. A kept check that had `failed_with` becomes `already_met` only the same way.
  - `run locked` on the start commit, in the step `checks`, prints "Keep the check of
    <ac-N>: it passed, and it is locked as already met on the start commit." for such a
    check, and "Write the check of <ac-N> again: it is locked as already met and did not
    pass on the start commit." when it fails there, which makes it a cause of the run.
  - The fact is the result of `run locked`, not the words of a report. `step end checks
    done` writes two members to its row of the build ledger: `lock`, the lock version that
    counts at its end, and `already_met`, each criterion whose locked checks passed on the
    start commit. The schema of `build-ledger` and its copy in `process.yaml` have both.
    A work item on a process that was saved before this change has the older schemas,
    which are closed: Qory Apiary refuses a lock with `already_met` and a ledger row with
    `lock` or `already_met` there. A run composes the harness of the saved process, which
    writes neither, so such a work item works as before, with no record of these kinds.
    The end check asks for the record of each criterion in `already_met` of the newest
    done row `checks`, in a later session and in the next round too.
  - `step end checks done` needs a result of `run locked` for each check that the lock
    changed since the last done step `checks`, and for each check of a cause of the run.
    With one missing it prints "Run the locked checks on the start commit, then end the
    step again." A check locked as already met that did not pass gives "Write the check of
    <ac-N> again, then end the step again." A check kept from the lock that the newest
    stored verification ran on needs no result, unless a cause names it: Verify ran it.
  - `step end checks done` and the end check read the lock that counts, each older lock,
    the verification and a stored build ledger from pulls of their own call, and hold each
    file to the SHA-256 of `index.json` of that pull. A version folder or an `index.json`
    that an agent wrote counts for nothing. A version that cannot be read gives a line
    that starts with "Run `qory artifact pull", and the step or the session does not end.
    So each end check of a run of `software-factory` now runs `qory artifact pull
    acceptance-lock`, and `qory artifact pull build-ledger` in a session with no ledger.
  - The build report shows "green" in the column "Start" of such a check, where a check
    with no `failed_with` showed "unknown", and of a check whose criterion the newest done
    row `checks` has in `already_met`.
- The kinds of a record of a change come from a registry. `change-records.json` of `core`
  has the kind `answer` and the fixed words of a record. A module lists its kinds in
  `change-kinds.json`, and its checks pass them as `changeKinds`: `software-factory` adds
  `criterion`, `check` and `already_met`. A kind named twice is refused.
- `write-acceptance-checks` starts the records of the kinds `check` and `already_met`.
  - The end check compares the lock of the run with the lock that the newest stored
    verification ran on: the newest lock that a run stored before that verification, by
    the times of `index.json`, with the criteria version that the verification judged. A
    criterion that did not change and whose check differs needs a record of the kind
    `check`. With no verification, no record is due: a lock of an earlier round of the
    same Build is the run's own work. The check writer lists each changed check under
    "Changed:".
  - A criterion whose locked checks passed on the start commit needs a record of the kind
    `already_met`, whatever the check writer's report says about the check. The end check
    stops a session without it. Before, the run went on with no word to the member.
  - A record covers only a change of its kind: the end check compares `decision.changed`.
  - A check that the run keeps for a cause, and that fails on the start commit, needs no
    record.
  - An agent that `roles.json` binds to two roles has both: a record of the kind of either
    role covers a criterion that it lists under "Changed:".
  - A member's pick of "It isn't met yet", or of "Undo this change" on the record of a
    check, is sorted as a fix by `analyze-feedback`. Until Build built that fix, `changes`
    lists its criterion under "Causes of the run:" with the line "Fix first: p<N>:
    <change>", so the writer writes the check again. A kind takes part with `rechecks:
    true` in `change-kinds.json`.
- `write-acceptance-checks` goes round, as the other workflows of Build do. Its ends that
  are work of the agents end `changes-requested`: a lock with review findings left, when no
  finding is marked `person`, and a locked check that still does not fail on the start
  commit. A step `checks` that failed after the run stored a lock is a cause of the next
  round: `changes` lists each check that the lock changed under "Causes of the run:", with
  each `run_again` point of the verdict as a line "Fix first:", and the run locks the
  checks again by itself. A second call of `changes` in the session, after `step
  begin checks`, prints the same causes. A done step `checks` that kept the lock counts
  with that lock, so a later failed step is compared with it. When a member accepted the
  escalation of the failed step, its checks are no cause: the run reads the accept from
  the work item's notes, where it must be the first escalation of the stage that a member
  resolved after the step ended, and only a step that fails after it is a cause again. Before,
  these ends ran `escalate`, and a later run ended with "No criterion changed".
- The check of a decision record takes an open question only when the run asked it or the
  stored questions have it open. Its finding starts "Cite on "Question:" of <id> a question
  this run asked, or one open before it." Before, a question that the run reopened counted
  too. "What a push fails on" of `writing-questions` no longer lists when a reopen passes.
- "Locked files" of `running-a-workflow` no longer has the example of the lock line "Then
  lock that version", which no lock prints.
- Build and Verify use the acceptance criteria version that Qory Apiary serves as approved,
  and ask nothing about a newer version that does not count. This needs qory at commit
  `6a684fcf`, whose push check has the approved version in its store beside the newest one.
  - Removed: the question about newer criteria with its options "Use the newer criteria"
    and "Keep the approved criteria", its records under `.reports/questions/`, the `answer`
    point that `check points` and the end check asked for, the line "Push version <N> again
    with --decision <id>" of `feedback points`, and the end "Send the work item back to
    Build." of `matrix`.
  - No version above the approved one is the target. Qory Apiary serves a version that a
    note or a record links as the approved version, so `build-plan`, `verification`,
    `walkthrough` and the lock read no link, no lock and no question to find the target.
  - The lock check names the target in its "Set /criteria/version" line, with the reason:
    "Version <N> is not approved." When no lock can open for the target, the line starts
    with "Report to a member".
  - The push check of a demo script compares the script with the approved demo scenarios.
    A demo script has no `source.sha256`.
  - A push whose store lacks the approved version gets a line that starts with "Report to
    a member". No agent fixes it: the run ends as
    "Failures" lists.
  - After the line "Full run:", `changes.json` has `target` when a criteria version counts.
- An agent never asks again about what a person answered or accepted. A point that
  conflicts with an answer is no longer a reason to ask.
- Agents that ask or review never raise again what a member accepted: approved versions,
  accepted findings, accepted escalations and the work item's track. `findings round`
  leaves a finding closed when a report repeats one that a person closed.
- A verification states the version of the acceptance criteria that it checked, in the
  required member `criteria_version`, a whole number from 1. qory compares it with the
  version that the run reads, and counts a verification of another version as none.
  `schemas/verification.schema.json` is qory's file, byte for byte.
  - `matrix` judges the rows against the version that the acceptance lock that qory ran
    locks, `criteria.version` of that lock, and writes its number. It reads the lock and
    the criteria from the launch snapshot, the folder in `qory.start_artifacts`, where
    that version must be the approved one. A run with no launch snapshot, or with one
    that `matrix` cannot read, exits 3. Before, `matrix` judged the rows against the
    criteria in the artifact folder, which can have a newer version.
  - `check verification` compares `criteria_version` with that version, and `check
    walkthrough` checks `## Criteria` against it. A push and `end --offline` read no
    launch snapshot: they compare no `criteria_version`, and check the criteria of the
    rows, or `## Criteria`, only when the verification has the version of their store.
  - The walkthrough writer and reviewer read the criteria of the version in
    `criteria_version`, from the launch snapshot.
- A run of `write-acceptance-checks` locks its acceptance checks again by itself, with no
  question to a member. `lock` stores a new lock of the criteria version that the newest
  lock locks when the build plan's command, the commit or the step manifest changes, or
  when a cause of the run names a criterion.
  - A cause of the run is an open finding of `open-findings.json` or a `run_again` point of
    a request for changes that names a criterion, a line of `lock` on a kept check that
    proves nothing with a new command, or a `run locked` in which a locked check did not
    fail. The causes are records of the session under `.reports/rewrites/`. The tool guard
    lets only the check writer change the locked check of such a criterion, and `lock`
    refuses any other change of a locked check.
  - `changes` prints the line "Causes of the run:" with the "Fix first:" line of each
    finding or point, lists those criteria under "Checks to write:", and the workflow
    passes the lines to the check writer and the check reviewer. It reads the findings as
    `findings open` does. With an `open-findings.json` that cannot be read, `changes` and
    `step begin checks` exit 3.
  - A cause makes the locked check a candidate. The check writer writes it again, or keeps
    it and lists `- <ac-N>: kept: <why>`, and the check reviewer judges the why. The
    finding or the point stays open for Build either way.
  - A locked check that does not fail on the start commit goes back to its writer. When
    the code of the start commit already does what the criterion asks, the writer keeps
    the check with that claim, the check reviewer judges the claim, and the run records
    the criterion as already met and goes on.
  - `lock` needs the check review of each draft that changes a check, and of a draft that
    keeps the check of a cause. The path of the review report covers the session, the
    causes that name a criterion of the draft, and each `run locked` in which such a check
    did not fail, so `lock` and `step end checks done` need a new review after each one.
  - A check with two results on the start commit goes to the check reviewer with the lines
    of both runs.
  - `lock --verify` and `matrix` take a newer lock of the approved criteria version with no
    approval of its own, only when a run of `write-acceptance-checks` wrote it.
  - The questions about a change of the lock and about a locked check that must change are
    gone, with their kinds `lock` and `criterion`, and the question about a criterion that
    the start commit already meets.
- Reviewers no longer get or report the lines of a type's checks script: the session
  starts the writer on each line before the review.
- The checks of questions, spec, decision record, demo scenarios, walkthrough, build plan,
  proposal, build report, freeze and the mockup pack now check the bookkeeping rules that
  the reviewers used to check. The check and tamper reviews drop the findings that `lock`
  and `run locked` already refuse.
  - A point `Mockup screen:` of a spec has exactly one screen id and no other word. The
    spec check and the mockup pack refuse any other form.
  - In a session, the proposal check finds a picture or a code block under no part of the
    proposed solution, a draft with no `sources.json`, and a `sources.json` or a wireframe
    outside the top of the artifact folder.
  - The rules for how an agent writes a proposal run only in a check, and never on a push,
    which may be a version that a person uploads: the pictures of a part, an id of an item
    in the prose, an empty `## Sources`, a page listed as a bare address, and a `why` of
    only spaces.
  - An id with a prefix of one letter, such as `d-1`, counts as the id of an item only in
    lower case, as `q4` does: "D-1" and "order D-4821" are no ids.
  - `freeze` skips its check that a deliverable changes its Files when one of them is in a
    further repository.
- `checks.cjs screens --files` takes `--list <file>` and writes each screen file with no
  demo criterion, and each file that no screen rule matches, to that file. The run starts
  no developer for these screen files: Build goes back to its plan for them.
- At its third failed check, the end check sends no verdict when no finding has a point for
  a member: it writes no `points.json` and sends nothing, and in a loop the next round
  runs. Before, it sent `escalate` with an empty list, which qory refused. `end --offline`
  writes no `points.json` there and exits 0.
- That end escalates with one point, the workflow's line of what it could not finish, such
  as "The plan could not be finished.", only when the session recorded no verdict, the
  workflow judges, and no round follows: the last round of a loop, a stage with no loop, or
  a loop that Qory Apiary leaves. A module gives the lines under `unfinished` of its
  `workflow-checks.cjs`, and the artifact type that ends a workflow's loop under
  `loop_ends_with`. The software factory has a line for each workflow. With no line, or no
  round to read, the end sends no verdict.
- Explore runs in a loop of 2 rounds. A run that could not write its proposal because of
  the agents' work runs again as the next round while the work item has no proposal and a
  round is left; else it escalates with its points, as before. A failure of the setup, and
  a finding that only a person can settle, escalate at once as before. Each round runs
  `fixes` first. This needs a Qory Apiary that leaves a loop on Explore's proposal.
- The descriptions of Build and of the Standard track, and the module's README, no longer
  count the rounds ("in at most 3 rounds", "in at most 2 rounds", "in up to 3 rounds"): an
  answer and Another round each run one more round.
- Each agent that can write files writes its report to `.reports/<agent>-<n>.md` itself,
  at the path that the session passes at each start. When the agent wrote no such file,
  the session writes the report that the agent returned there, as before. The tool guard
  lets an agent write its own report file, denies report files to other agents, and lets
  the main session write only a report file that does not exist. The read-only agents
  list Write with `writes: []`, so the guard keeps them to that one file.
- `checks.cjs report` on a report file in `.reports` that does not exist tells the session
  to write the report that the agent returned to the file and to run `report` again, and
  records no check, in place of exit 3, which ended the run.
- "Failures" of the workflow skills and `writing-skills` no longer end a run on a missing
  report: only a report that still fails its check after two fixes ends it.
- `checks.cjs notes --files <file> --ranked` takes the role notes of the first path of the
  file first, then of the next path, and only then orders by layer and module; every other
  start keeps the order by layer and module. The check writer and `check-reviewer` start
  with `--ranked` and the check paths first, so a check of a browser test tool gets that
  tool's role note.
- `check-reviewer` fills the role `check-review`. The role notes of the check writer list
  it too, and the workflow runs `notes` for the reviewer with the writer's files file.
- The check writer gives each step that a check starts a time limit, and keeps their sum
  below the limit of the targeted checks. When a criterion's steps need more and the plan
  has several check paths for it, the writer splits them over checks at these paths, each
  with its entry. The check list of `checking-acceptance-checks` has no rule on the time.
- A cache in `.qory/build/lock-cache/cache.json` of the working folder, keyed by the run,
  keeps reads for 5 minutes in place of a pull at each write, shell call and verb.
  `run locked`, `changes`, `lock --verify`, `end`'s verdict lookup and `step begin` read
  past it, and the first three write the lock they pulled to it. `lock` removes the cache
  before and after its push, and a push of the ledger removes the work item. A shell call with
  `qory artifact push` or `qory run verdict`, or one whose program the guard cannot read,
  holds the cache until that agent's step ends, with one hold for each agent; a node, npm or
  other program call holds nothing. A read that a push or a hold spans writes no cache. A
  verb in a folder below the working folder keeps no cache. The end of a session removes the
  cache.
- A process that an agent starts can write that cache. These reads take what it keeps: the
  lock that the tool guard checks writes against, the check writer's lift, the work item of
  `fixes` and of the criteria limit, and the folder of each criteria version that `changes`
  pulled, which counts only while its file has the SHA-256 that `index.json` lists. The
  binding check of Verify reads the lock from the server.
- The end of `running-a-workflow` limits the session's last text, the result on the Run
  page: the lines of the case, only facts that the commands and reports show, no internal
  word, and no claim about what people or a later round will do.
- The type `pull-request` of software-factory has no member `draft`, in `process.yaml` and in
  `schemas/pull-request.schema.json`, and `report-build` writes `{title, text, steps}`. The
  adapter of the destination decides whether the change opens as a draft. Before, the schema
  required `"draft": true`, and `report-build` wrote it. A pull request with `draft` now fails
  the schema, which allows no other member.
- Release in `process.yaml` of software-factory has `hands_over: true`, and no earlier stage
  has the key: the change is handed over for people to review from Release on. Before, no
  stage had the key. qory takes the key from commit `bedd06bc` on.
- The build report's Summary reads "Commit: <sha>. Review rounds: <N>.": the change goes out as
  still being worked on until Release. Before, it ended with "Ready for review.".
- The stage descriptions of Build and Release in `process.yaml` of software-factory are short.
  Build: "Agents plan, make and review the change. It is sent as work in progress." Release:
  "The change is handed over for review." Before, both said that the change is sent for review,
  and Build's described its rounds and the Fast track.
- A point text says nothing about what another round does. `running-a-workflow` sets this rule
  for every point text, and the points that the end check writes for a member now keep to it.
  Examples, before and after:
  - "The draft of the spec breaks 18 format rules, which the output of the run on the Run page
    lists, and another round starts the writer of the spec again to fix them." is now "The
    draft of the spec breaks 18 format rules."
  - "The scenario writer returned no report, so the run has none of its work, and another round
    starts the scenario writer again." is now "The scenario writer returned no report."
  - "The run left out 3 more points, which its output on the Run page lists, and another round
    starts the workflow again to fix them." is now "The run left out 3 more points."
- `.github/workflows/check.yml` runs the checks in 6 parallel jobs. `CHECK_SHARD` selects the
  checks of one job; `sh scripts/check.sh` with no `CHECK_SHARD` runs every check.
- `.github/workflows/check.yml` builds qory, and reads its contracts, at `6a684fcf`, in
  place of `d5a9b169`: a qory that writes `outputs.json`, reads `fault.json`, allows the
  check writer's listing and search forms, takes `audience` on an artifact type, takes
  `hands_over` on a stage, stores a `pull-request` with no `draft`, has `go_back` in its
  verdict format, and gives a push check the approved version beside the newest one.
- On the fast track, Build sorts a member's feedback before it changes the code, as on the
  standard track. `analyze-feedback` runs on new feedback on both tracks, and on a
  fast-track item the triager sorts each point by the kind of `## Track` of the approved
  version of the proposal: a fix of that kind, a question, or a change of another kind, of
  what the product does, or of the criteria or the demo scenarios, which is Shape's work on
  Standard. Such a change gets a point with the new sort `outside` (in the schema of
  `feedback` in `process.yaml` too), with the request in the member's words: the run pushes
  the feedback and the questions it sorted, then ends with the point "Pick Switch to
  Standard to build this change on the Standard track, because the Fast track is only for
  <kind>." The reply writer gets a line for each such point: the Fast track does not build
  it, and Switch to Standard does. No step builds an `outside` point; the short build report
  lists each under `## Left out` as "Not built: <request>, because the Fast track is only
  for <kind>.". The standard report leaves it out of `## Replies`, as Shape and the criteria
  take the request, and the check of feedback refuses a new `outside` point in a run whose
  `track` in `inputs.json` is not `fast-track`, and a new `criterion-change` point in a run
  whose `track` is `fast-track`, also when the work item has criteria from an earlier switch
  to Standard. There an answer that picks Change AC-N, Withdraw AC-N or Add AC-N, to a
  question that Standard asked, needs an `outside` point. `implement-fast-track` builds each
  open point of `feedback points` as its own step `fix:p<N>`, as `implement-plan` does, with
  a reply to the point, so a built point is listed no more. A work item can switch tracks
  both ways: a done row before the newest done `revert` of a switch to Standard counts as
  not built, unless qory did not push the commit of that revert. The point is open again,
  the step runs again with the same inputs as a new pass (the replay hook of the ledger gets
  the rows), and step 5 of `implement-fast-track`, the files of the submission,
  `## Left out` and the replies to findings read only the rows
  after the revert. The row `revert` records `last_point`, the highest id of a point of the
  newest feedback when it began (in the schema of `build-ledger` in `process.yaml` too).
  Back on the fast track, `## Left out` lists only the `outside` points with a higher id,
  and each criterion change that Standard sorted and that has not ended, for which no group
  of criterion changes is open: `feedback points` prints none, `feedback open` prints no
  question that one waits for, and `feedback amended` takes none. With the change built and
  no open point or finding, such as after a note that sorts into no point, the session
  starts no agent and pushes nothing. When the newest feedback has such a point that the
  newest build report lacks, such as after a note with only such a request,
  `report-build --fast` writes the short build report alone, with no commit, no
  `submission.md` and no outbox file, and the session pushes it and ends: it starts no
  submission writer and runs no other `report-build`. `review-fast-track` passes
  `code-reviewer` the newest feedback, and the reviewer reports a point that the change does
  not meet as a blocking finding. Before, Build on the fast track passed the notes unsorted
  to one step `small-change`.
- `process.yaml` of software-factory marks the types that only agents read with `audience:
  agents`: build-plan, build-ledger, acceptance-lock, demo-script and demo-evidence. The
  other types stay for people, the default. This needs a qory and a Qory Apiary whose
  process schema has `audience`.
- The end check reads the outputs of a stage from `outputs.json` beside `inputs.json`, no
  longer from `qory.outputs`. Where an `inputs.json` exists, a missing or unreadable
  `outputs.json` is a fault of the setup of the run, as the next item lists. The check of
  uncommitted changes reads the `pull-request` output there too, and a review session may
  not write `outputs.json` of the harness home. This needs a qory that writes `outputs.json`.
- Two faults of the factory's machinery no longer reach the member: a checks script that
  cannot run, is refused or exits with 2 or 3, and an `outputs.json` beside the inputs file
  that is missing, cannot be read or is no list of outputs, when `qory.outbox` is a folder that
  end can write to. The end check then writes `fault.json` with one reason line to the outbox,
  in place of an `escalate` verdict, and qory ends the run as a fault of the harness. The end
  gate writes it too when the end check itself crashes or exits 2 or 3. After writing
  `fault.json`, the session runs `checks.cjs end` itself, so the stop reaches qory on a runtime
  with no end hook while that call is allowed. Then it ends with no `points.json` and no
  verdict, whatever end printed. A run ends with a fault or a verdict,
  never both: end writes no `fault.json` beside `points.json` and a stored verdict of the
  session. Neither does the end gate when `.reports/end.json` records a verdict of the session,
  or when the artifact folder has a `points.json` of the session: one that `.reports/end.json`
  does not mark as left from an earlier step. A `qory.outbox` that is not an absolute path
  counts as no outbox. When the outbox folder takes no `fault.json`, end escalates with the
  reason as the one point. An inputs file that is no JSON object, or an outbox folder that end
  cannot use, still escalates with points, as do an agent's drafts that fail the end check 3
  times. A test checks the agent files of each runtime that `step begin` reads against what qory
  composes. This needs a qory that reads `fault.json`.
- The calls that only answer exit with 0 and give the answer in their first line: `step end
  <id> done` with no flag when it only names the report or the review (last line "Recorded
  nothing."), `versions.cjs compare` for a change, `fixes`, `findings open`, `feedback
  points` and `feedback open` with a line, `report-build --fast --escalate` with no case
  ("No case.") and `pack-mockups.cjs --unpack` into existing pages. A real error keeps its
  exit status. The skills read the line: they push unless `compare` prints "Same as <type>
  version <N>.".
- `step begin` adds the hashes of the workflow's `SKILL.md` and of each role's agent file
  itself, found in the plugin folder, so the skills list only the step's data files. A
  `script:` step takes its skill and roles from `step-roles.json` of its module. A step
  recorded before this change may run once more.
- The check writer lists no Glob or Grep, which Claude Code removes from an agent with Bash.
  It lists and searches with `ls -a`, `find <folder> -name` and `grep -r` with
  `run-artifacts/secret-files.txt`. A test refuses any agent that lists Bash with Glob or
  Grep. This needs a qory whose check-writer allow list holds the three forms.
- `.github/workflows/check.yml` builds qory, and reads its contracts, at `d5a9b169`, in
  place of `69bbfb6b`. Its Forager pin `9f21389843e3` has `CLAUDE_CODE_BUBBLEWRAP` and
  `IS_SANDBOX` in the denied list, as the harness copy now has them. Its push check gives
  the work item's stage as `stage.json`, which the acceptance-criteria check reads.
- `denied-variables.json` of `running-a-software-workflow`, a copy of Forager's list of the
  variables that Forager keeps from an agent, has `CLAUDE_CODE_BUBBLEWRAP` and `IS_SANDBOX`
  too, as Forager's list has them at Forager `9f21389843e3`.
- A proposal that moves packages to newer versions states the direction with its evidence,
  and stops there: a Today/After table of each package that the ticket asks to move and each
  package that it declares the project must provide beside it, and one point on a blocker,
  such as "No blocker found in the 4.2.0 release notes and requirements." Before, it could list
  every package, the other packages "at the newest release inside their ranges", and the changes of
  behaviour (`writing-proposals`, `checking-proposals`). A version move always takes the standard
  track.
- The spec of such a move lists every change: a `### Versions` part with a row per package
  that moves, from and to, each other change it needs, such as a renamed setting, and each
  possible conflict in the background. A range in place of a version is a finding. The spec
  keeps each value that an answer or a decided question settles, and the reviewer flags one
  that it leaves out (`writing-specs`, `checking-specs`).
- The spec writer has web search and web fetch, with the guard of the proposal writer on
  what a query or an address contains, and a rule of the spec may rest on a page that the
  spec lists under `## Sources`. Before, it fetched no page, so a version that the proposal
  did not cite could not be found.
- `writing-questions`, `reviewing-drafts` and `checking-questions` of core state that a
  part released with the asked part, or that it requires beside it, comes with it: no
  question on it, no option that leaves it behind, and never a `person` finding. A person's
  word that keeps such a part back wins, and a point that a person answered is never asked
  again. They use
  the words "the target's records, such as the files that pin its parts" in place of a
  manifest or a lockfile.
- The nine modules of tools are the plugins of the software factory, and sit below it, in
  `modules/software-factory/plugins/<name>/`. `qory.yaml` exports each by its name and
  folder, such as `{name: nextjs, path: software-factory/plugins/nextjs}`, so a project
  still selects it with `module: nextjs`, and a run finds it at `modules/<name>/` of the
  harness home as before. This needs a qory that reads an export with a path. A finding on a
  module's `check-commands.json` or `change-commands.json` names the file and the module in
  words, such as "check-commands.json of the module vitest", in place of
  `modules/vitest/check-commands.json`. The rules of `scripts/check.sh` read every module,
  also one inside another, by `scripts/module-dirs.cjs`. A deeper folder with a
  `qory-module.yaml` is a module, and two modules with one name stop the checks.
- `.github/workflows/check.yml` builds qory, and reads its contracts, at `69bbfb6b`, in
  place of `b49421da`. It reads an export of `qory.yaml` with a name and a path, and leaves
  a module inside another out of the copy of the module above it.
- `README.md` is one short page: what the harness gives you, how to use it, and a table of
  the stacks and modules. Each module has a `README.md` that says what it contains, and
  notes for its maintainers under `docs/` of the module. `docs/modules.md` is a short guide
  to how a module is laid out. `scripts/check.sh` starts with an index of its rules, which
  names the code of each rule and the comment that states it.
- An agent that reads the questions of its stage learns why the id of the stage counts:
  without it, an answer in an earlier stage would put each run of this stage in a later
  round (`reading-the-work`).
- An agent never withdraws an open question only to ask it again as a new question
  (`reading-the-work`).
- An agent counts a decided question as not open, so the work item does not wait for its
  answer (`writing-questions`).
- The writer of a proposal does not count a message that code compares or parses, such as
  one that a `catch` checks, as a text change of the fast track (`writing-proposals`).
- An agent writes no `test.skip` or `test.fixme` in a Playwright test, because the checks
  count a skipped test as red (`playwright-tests`).

- `implement-plan` changes the build plan when a step needs it. Before, a writer's line
  `Blocked: needs a change to the build plan: <the change>` ended the session with a
  question to a member. Now the session runs `step begin plan implement-plan`, starts
  `build-planner` with that line and the writer's report, checks the plan with `check
  build-plan --inputs` and `screens --plan`, starts `plan-reviewer` at most 3 times, pushes
  `build-plan` and ends with "The run added to the build plan what <the step> needs, so the
  next round can build it." `review-implementation` runs next, and the next round builds the
  step from the changed plan; this session keeps the scope of the plan of its start. When
  the changed plan adds a screen file that no demo criterion covers, the session pushes no
  plan and asks a member the question about a screen change. With no push for another
  reason, it ends
  with "The run could not change the build plan for <the step>, so <the step> is not
  built." `step begin plan implement-plan` counts the `plan` rows of the run in the
  build ledger, in any state and under any workflow name but `plan-implementation`, and
  starts no fourth: "Change no plan, and go on as step 3 of "A change to
  the build plan" lists." `step end` writes the line `Blocked: needs the build plan done
  again` to the row of the failed step, the session ends with "Qory could not change the build plan
  for <the step>, so it is not built.", and `go-back` of `review-implementation` sends
  Build back to its plan with that sentence as the `go_back` point.
  A fix of a `non-blocking` finding
  changes no plan: the finding stays open, the session goes on with the next step, and the
  end line adds "<f> non-blocking findings stay open, because their fix needs a change to
  the build plan."
- The push check of `build-plan` lets a session of `implement-plan` push a plan, and
  compares it with the version before it: the plan may add a path to the Files of a row
  that the build ledger does not list as built, and add rows after the last. A changed
  `## Commands` or `App address:` line, a changed row that the ledger lists as built, and a
  missing, moved or changed row, or a path taken out of its Files, are stopped. So is a
  first plan of `implement-plan`. `check build-plan --inputs` makes the same compare. The
  push check reads `build-ledger` for the built rows.
- A row of a step `fix:f<N>` in the build ledger has `severity`, `blocking` or
  `non-blocking`, from the `open-findings.json` beside the input file. `built` and the
  ledger check of `review-implementation` leave out a failed non-blocking fix whose report
  needs a change to the build plan.
- `planning-builds` has the section "A change to the build plan", and `checking-build-plans`
  reads a plan change against the writer's report.
- `write-acceptance-checks` runs no check while the checkout can have Build's commits. In a
  later round, the checkout of the workflow can start on Build's commits, so a check that
  ran there ran code of the change before the lock existed. The rule reads only
  `$QORY_HARNESS_HOME/inputs.json`: it applies when `qory.workflow.name` is a workflow of
  `branch-commits.json` in `running-a-software-workflow`, which lists
  `write-acceptance-checks`, and when `qory.workflow` has no `name`; with no `qory.workflow`
  it does not apply. The session is on the base when the entry of the working folder in
  `qory.start_commits` has the commit of `qory.branch_base`; anything else, a missing member
  or entry included, is off the base. Under the rule and off the base, `run targeted` and
  `probe` stop with "Write each check with "not_run": "branch-commits", and run none: Verify
  runs each check first.", `run lint`, `run types` and `run build` with the kind of the call
  in "Run no lint on this checkout: Verify runs the locked checks first.", and `run locked`
  with "Run no check on this checkout: Verify runs the locked checks first.", each after the
  stops of a review session. `probe` then ends with "Checked nothing: the rule for Build's
  commits stops probe.". `preflight`, `demo run`, `film` and `film pages` start the app with
  the `serve` command of the build plan, or of the approved proposal for `film pages` on the
  fast track, so they stop in the same order as `probe`. In a
  review session they stop with "Run preflight in Build: a review session runs no command
  from the checkout.", and `film` and `film pages` with "Run film in record-demos: a review
  session runs no command from the checkout.". Off the base they stop with "Run no preflight
  on this checkout: Verify runs the locked checks first.". Each line names the command that
  you ran. `record-demos` is not under the rule, so its `preflight` and `film` run as
  before. A check of `acceptance-lock` has exactly one of `failed_with` and `"not_run":
  "branch-commits"`; a check with neither or both gets "Set exactly one of failed_with and
  not_run in /checks/0 of acceptance-lock.json.", the line of each `oneOf` whose forms each
  require one member. `lock` takes a new check off the base only with `not_run`, and every
  other new check only with `failed_with`: "Set "not_run": "branch-commits" in check 1 of
  acceptance-lock.json, in place of failed_with." or "Set failed_with in check 1 of
  acceptance-lock.json to the exit of its run on the start commit.". The first run of a
  check with `not_run` is in Verify, and `report-build` shows its Start as `unknown`. A type
  with a lock can add `gate` to its `lock` member, the findings of `checks.cjs lock` on a
  draft that passed its check. The harness needs a qory that writes both
  `qory.workflow.name` and `qory.branch_base`. With no `qory.branch_base`, every round of a
  workflow under the rule is off the base, so its new checks first run in Verify. With a
  `qory.workflow` that has no `name`, the rule applies to every workflow: off the base, `run
  targeted`, `run lint`, `run types`, `run build`, `run locked`, `probe`, `preflight`, `demo
  run`, `film` and `film pages` exit 3 in every session, `implement-plan` and
  `record-demos` included.
  In Verify, whose `inputs.json` has `qory.step_results`, `run locked` then exits 3 with
  "Run Verify on a qory that sets qory.workflow.name: the rule for Build's commits stops
  run locked."; each other verb of the list has its name in that line.
- The harness needs a qory that writes `$QORY_HARNESS_HOME/inputs.json`. In a run on an
  older qory, `run locked` and `lock` stop with "Run run locked in a run that Qory Apiary
  dispatched: this run has no inputs from Qory Apiary.", with `lock` in place of `run
  locked` for a lock.
- Build's stage in the `process.yaml` of `software-factory` lists `feedback` as an optional
  output, beside `demo-script`. Build's approval then covers the newest version of
  `feedback` that `analyze-feedback` pushed in the stage, and members see Feedback among
  Build's outputs.
- Each new row of the build ledger has `run` and `session`: the run id, `qory.run_id` of
  `inputs.json` in the harness home, and the number of the session in the run,
  `QORY_SESSION`, as the mark of the session has them, so an unset number is 1. `step begin`
  writes both, and the schema of `build-ledger` allows them. A row written before has
  neither.
- `demo check`, `demo write`, `film todo` and the check of `demo-script` in a session read
  only the approved version of the demo scenarios. Before, they read the newest version
  when no version was approved or the store lacked the approved one. A version that Build
  proposes before a member answers is not approved, so its scenarios get no demo script and
  no film. When the store lacks the approved version, the read exits 3 with the pull. In a
  run, the three verbs pull what they read. When no version is approved yet, `film todo`
  prints "End the run, and film nothing: ...", and `record-demos` films nothing and ends
  passed, as with nothing to film. See the skill `workflow-record-demos`.
- A setup fault in `record-demos` returns the work item to Build with the points to fix.
  Verify's entry `record-demos` in the `process.yaml` of `software-factory` has the
  return key `{stage: st_6ns22c4pav, limit: 2}`, the key of `review-verification`, and the
  session ends with `run verdict changes-requested --points <folder>/points.json`. The
  points are those that a failed `preflight` wrote, or one `run_again` point with the
  scenario that failed, its title, the cause and what Build changes. Before, the session
  recorded `changes-requested` with no point, `verify-implementation` ran on the same
  commit, and Build read the cause only from the row of a criterion that rests on the
  scenario. An outside cause still ends with `escalate`, and a run with nothing to film, or
  with a scenario that failed with the class `product` or `script`, still ends `passed`.
  Qory Apiary counts the returns of each entry apart, so Verify's description is "If a
  criterion is not met, or a demo fails in the app's setup, the work item returns to Build,
  at most 2 times for each reason." Before, the description had only a criterion that is not
  met as the reason, with at most 2 returns. The stand-in stage runner of the tests,
  `scripts/stage-runner.cjs`, counts the returns of each entry apart too.
- The point of an outside cause in `record-demos` has the id of the scenario that failed
  and its title in quotes, "The run could not film <id>, "<title>", because <cause>.", with
  the title from the newest demo script of the scenario. Before, the text had the bare ids,
  and `check points` exited 1 with "Quote the words of scenario-1 beside it in the text of
  point 1." The line of a review that did not finish has the title too. The point of a setup
  fault that a review finds is "The demo of <id>, "<title>", failed in step <k> in the
  setup: <finding>.", because the film exists.
- `plan-implementation` gives `step begin` the `acceptance-criteria.json` of the target
  version, `acceptance-criteria/main/v<T>/acceptance-criteria.json`, and passes its path to
  the code explorer and the planner. A criteria version that `analyze-feedback` pushed for a
  member's feedback then starts a new pass of the step `plan`.
- `planning-builds` gives a deliverable that the planner changes a new id, the next unused
  number above the highest id of the newest build plan, because Build builds each id once.
  The plan reviewer reports a changed deliverable that keeps its id as a finding marked
  `break`, so the run pushes no such plan.

- The checks read a Result file by its format, through the table of readers in
  `lib/result-readers.cjs` of `running-a-software-workflow`. JUnit XML, `junit`, is the one
  format, so `run targeted`, `probe` and `run locked` keep their verdicts. A new format is
  a new reader in that table, a change to the harness; a module adds none.
- `checks.cjs panel` reads `roles.json`, and `checks.cjs notes` reads `roles.json` and
  `role-notes.json`, of the harness home that `checks.cjs` finds from the path that started
  it, as `lib/plugin.cjs` of `running-a-workflow` describes, and none from
  `QORY_HARNESS_HOME`. Before, a call that set the variable could choose the role notes of
  an agent or the members of a panel; a session can still choose them through a skill link
  of the checkout, as the entry of surface rules lists. With no home, `panel` stops with
  "Run panel in a session that qory launched: this checks.cjs is in no harness home.", and
  `notes` with the same line for notes.
- `run locked` runs each locked check with the `targeted` command of the build plan, a
  space, and the path of the check, as `run targeted` composes it. A check whose `command`
  in the lock is other text, such as the same command with more shell text after it, is
  red and does not run. Before, `run locked` ran the `command` of the lock as written.
- In a run, a verb that reads the build plan without `--inputs` exits 3 with "Give --inputs
  $QORY_HARNESS_HOME/inputs.json to read the build plan the run started with.". An empty
  `qory.start_artifacts` is a run with no store, and the verbs read the build plan from the
  artifact folder of the session, as before. An entry of `qory.start_commits` with
  `read_only: true` is a read target: no verb counts its folder as a checkout, the end check
  looks for no uncommitted work there, and a `read_only` that is not `true` or `false` exits
  3.
- Only the workflow that writes the build plan, `plan-implementation`, may push one: the
  push check of `build-plan` with `--inputs` stops a plan from a session of another
  workflow, or of none in `qory.workflow.name`. Before, any session could push a build plan.
- The push check of `acceptance-lock` also reads `build-plan`, and fails a lock with a
  `command` other than the `targeted` command of the build plan and the path of its check,
  and every lock when the store has no build plan or the plan has no `targeted` command.
- `lock` takes `--inputs <file>` and writes the `command` of each check, a kept one too,
  from the build plan that the run started with: its targeted command, a space, and the
  path of the check. A kept check is compared with the newest lock without its command.
  A lock that differs from the newest lock only in its commands passes when it has the
  same criteria version and the same checks, and each command is the one the newest build
  plan builds; any other change needs a criteria version that a member stores, or a cause of the
  run. Every check of a draft with `--inputs`, the one that `lock` runs, `check` and the end
  check, reads the build plan of `qory.start_artifacts` that `lock` writes the commands from. The
  reviewed hash of the draft leaves the commands out, as `lock` writes them. Before, the
  writer wrote each command, and a kept check kept the command of the newest lock.
- `changes` prints "Commands to lock again: <ids>." when a check of the newest lock has a
  command other than the one the newest build plan builds, and `write-acceptance-checks`
  then locks again, also with no criterion that changed: it copies the newest lock with the
  criteria version that `changes` read as the target, and writes no check.
- In a run, whose `inputs.json` in the harness home has `qory.run_id`, every kind of `run`
  but `locked` reads the build plan only from `qory.start_artifacts`: without `--inputs` it
  exits 3, as `preflight`, `demo run` and `film` do; `run locked` reads the copy in the
  harness home. With an empty `start_artifacts`, a run with no store, it reads the build
  plan from the artifact folder of the session, as they do. Before, it read the artifact
  folder of the session without `--inputs` too. `probe` keeps that folder.
- `acceptance-check-writer` has Grep and Glob, and lists, searches and reads files with
  Glob, Grep and Read, so it runs only the checks script, and no `find` that lists the
  links. `exploring-code` tells an agent with Grep and Glob to use them also when it has a
  shell; an agent with no such tools keeps the shell forms. Every other agent with a shell
  still lists the links with `find`, so it never reads through one.
- `step begin` prints the full id of the base in "Run git reset --keep <base>", 40 or 64
  hexadecimal digits, so a rule that allows only that command with a full commit id takes
  it. The line after it starts with "Then run step begin again:". Before, the line had the
  first 12 digits.
- An agent that follows `exploring-code` reads the working folder as the line
  "Working folder:" of its start says. plan-implementation gives "Working folder: read" to
  `code-explorer`, `build-planner` and `plan-reviewer`, so they read the checkout also for a
  run with no `target` in the input file. Explore gives "Working folder: only with a target"
  to `code-explorer`, which keeps the earlier rule: no `target`, nothing read in the working
  folder. A start with no such line, or with any other value, keeps that rule too.
  `reading-the-work` makes the same exception for "Working folder: read".
- In a run with no `target` in the input file, such as a local run, more agents read the
  checkout. Each workflow outside Explore, `running-a-software-workflow` and
  `scripting-demos` give "Working folder: read" at each start of an agent that reads the
  line: the code explorer, the designer,
  the decision writer and reviewer, the spec writer, the scenario writer, the shape
  planner, the feedback triager, the acceptance check writer, `check-reviewer`, the
  developer, the debugger, the questions writer and reviewer, and the reply writer. A
  decision's "Today:" then comes from the working folder, `checking-questions` searches it,
  and `spec-writer` loads `exploring-code` with that line too. A test derives the agents of
  each workflow from its starts and the skills that each agent loads.
- The `software` stack sets the agents of the roles `explorer`, `developer` and `debugger`
  under `bind`, and `software-factory` no longer provides them. A module, such as a
  plugin of the software factory, that provides one of these roles replaces the stack's
  agent for it, where the compose stopped before with two providers of the role. On Claude
  Code, such a module adds the allow rule of its agent, such as
  `Agent(harness:typed-developer)`, under `permissions.allow` in its
  `settings/claude/settings.json`.
- The fast track counts only when `track` in the run's `inputs.json` is `fast-track` and
  `## Track` of the approved proposal has a kind. Qory Apiary sets `track` for a Build
  run, and an agent cannot write `inputs.json`. Before, `## Track` of the newest proposal
  alone made the fast track, and it still read "Fast track" after the work item moved to
  the standard track. A call with no `--inputs`, an `inputs.json` with no `track`, any other
  value, and a fast track with no kind are the standard track, which judges the commits by
  the build plan. This holds for `scope --plan`, `freeze`, `run`, `prove` and the proof in
  `check` and `end`. `prove` with no `--inputs` proves nothing and says so ("Proved
  nothing: no --inputs, so the run is on the standard track."), and `check pull-request`
  with no `--inputs` runs no proof, where it had the finding "Give --inputs the inputs.json
  that qory wrote for the run".
- `.github/workflows/check.yml` builds qory at main's commit `b49421da`. Its compose
  stops with exit status 2 on a module that ships `qory-harness-home` under
  `files/<runtime>/`, for every runtime, so no such file gets into the harness home.
- `.github/workflows/check.yml` builds qory at `aec3f351`, in place of `a0c4022d`: its
  verification format takes `look_at`, what a person looks at before they accept the work.
- `.github/workflows/check.yml` builds qory at `a0c4022d`, in place of `9f95c915`. At that
  commit, qory's fault schema takes `module`, its acceptance criteria schema allows the
  check `Person`, and qory sets Claude Code's `BASH_MAX_TIMEOUT_MS` to 3600000.
- `.github/workflows/check.yml` builds qory at `9f95c915`, in place of `68006929`: its
  verification format has no `not_verified`, which `matrix` no longer writes.
- `.github/workflows/check.yml` builds qory at `4f46875f`, in place of `4ffb0529`. It
  lets a variable of a module's `env` name an absolute path, such as `/tmp/pnpm-store` of
  the `pnpm` module, which `4ffb0529` refuses.
- `.github/workflows/check.yml` builds qory at `4ffb0529`, in place of `688b3fdd`. It
  writes inputs.json with `qory.run_id` in the harness home of every run, a run that a
  person starts too, runs the steps of a workflow before its session, and its questions
  schema lets an option propose a new entry of an output. Its verification file requires
  `failed_scenarios`, and it stops a run whose workflow at `write-no-push` has a
  `review_group`. It writes `second/put-back.json` into the step results before the review
  session of Verify, and before Verify's steps it fetches into each checkout the history
  from each commit of `put_back.base` and from the lock's `commit` to the head, at most
  2000 commits deep. Its Forager keeps `NODE_USE_ENV_PROXY` from an agent, so
  `denied-variables.json` of `running-a-software-workflow`, a copy of Forager's list, has
  it too.
- `.github/workflows/check.yml` builds qory at `688b3fdd`, in place of `05ef56eb`: its
  scope check gets `--inputs`.
- `.github/workflows/check.yml` builds qory at `05ef56eb`, in place of `64e700db`.
- The check of reply phrases, such as "you are correct", runs on every artifact type, where
  it ran on `proposal.md` alone. Core lists the 16 phrases in
  `simple-communication/references/reply-phrases.json`, and the check stops when the stack
  composes no `simple-communication`. A skill folder with `workflow-checks.cjs` adds more in
  its `reply-phrases.json`, and removes none. The check reads each string of a JSON file,
  such as the `why` of a source, and an SVG or WebVTT file as plain text. Text in double
  quotes on one line passes in every file, and so do code blocks and code spans in a
  Markdown file. A phrase may cross a line break, but no blank line and no skipped line. A
  type with `replies: true` skips the check, as `questions`, `review-comments` and
  `feedback` do. `uncheckedSections` skips `##` sections with their `###` subsections, as
  `## Sources` and `## Commands` of a proposal. A missing or bad list stops the verb that
  runs the check, such as `push`, `check`, `lock` or `end`. So does a phrase with a double
  quote or a control character. The verb prints `Fix <file>: …`. Other verbs and the tool
  guard work as before. The rule is rule 21 of `simple-communication`, and
  `writing-proposals` has no section "Refused phrases".
- No lock finding asks a member to upload the acceptance criteria as a new version any
  more: a locked check that the run must write again is work of the agents, and the run locks again
  by itself. The first line for withdrawn acceptance criteria is "Ask a member to approve the
  criteria again, then lock the checks: the approval is withdrawn.", and the finding of a check of a
  build plan, verification or walkthrough is "Write <what> after a member approves the acceptance
  criteria again." `acceptance-lock` reads `questions` besides `acceptance-criteria`.
- The scan for keys of `scope`, `freeze` and the pull request text reads its key shapes from
  `key-shapes.json`, a copy of Forager's default list, plus the shapes that the deployment
  adds in the file of `qory.key_shapes`, whose shapes each set `word_start`, as Forager's
  `key-shapes.schema.json` requires. With `word_start`, a key right after `\` and 1 to 4
  octal digits, such as `\42`, counts too. The names of the run's credentials are the forge
  tokens, the model keys and `QORY_*` of `denied-variables.json`, a copy of Forager's list,
  with the names in `credential-variables.json` of each module, such as `GEMINI_*` and the
  other prefixes of the agents' keys in that of `software-factory`, and in
  `qory.credential_variables`. A finding names its key as "a key of the shape <name>". A
  file of `qory.key_shapes` that cannot be used stops `scope`, `freeze`, the end check and
  the check of a pull request's text. So does an `inputs.json` that is a link, has more than
  16 MB, is no regular file, cannot be read, is no JSON, is not a JSON object or has a
  `qory` that is no map, which also stops `preflight`, `film` and `demo run`, and every
  check that scans for keys, such as `diff`, `run` and `probe`. The checks read the lists
  from the `inputs.json` of the harness home that they find above their plugin folder;
  `--inputs` still gives the start commits and the limits. qory also
  names that folder in `$QORY_HARNESS_HOME`, but the variable on an agent's command changes
  neither the module rows nor the lists. With no harness home or no `inputs.json`, the
  default lists apply, with no warning. The app of the preflight gets every variable of the
  session except the run's credential list and the variables that a demo script types. The
  workspace sets a typed variable as AGENT_<NAME>. A test command of a check runs with the
  session's environment.
  - "Use a plugin of the software factory" in `docs/extend.md` shows how a module lists the
    credential variables of its tool, so the app's serve command starts without them. It
    also warns not to list a setting the app needs to start.
- The check of the type `walkthrough` replaces the sections `## Summary` and one
  `## AC-<N>` section per criterion with the layout that the entry "The walkthrough has this
  layout" lists. The walkthrough states no state of a criterion: the Evidence cell links to
  the matrix row.
- `scope`, `freeze`, `run`, `probe` and `diff` of `running-a-software-workflow` count a
  changed submodule whatever its `ignore` setting in `.gitmodules` and `.git/config`: their
  `git status` runs with `--ignore-submodules=none`.
- The id of the fast track is `fast-track`, not `fast`: `short-path.json` has `"track":
  "fast-track"`, and the verdict of a fast-track proposal has `--track fast-track`. One rule
  turns the name of a track into its id, in lower case with a hyphen for each space ("Fast
  track" becomes `fast-track`, "Standard" becomes `standard`). The match of the first line of
  `## Track`, the form check and the track of the approved proposal all call that rule. A
  first line that starts with "Fast-track track" matches no track.
- The outbox folder is `qory.outbox` of `inputs.json`, not the variable `QORY_OUTBOX`,
  which Forager does not pass to a session. The end check reads it from the file of
  `--inputs`, and so does `report-build`, which takes `--inputs` in both forms:
  `report-build --inputs <path>` and `report-build --drop --inputs <path>`. With outputs
  declared and a `qory.outbox` that is not an absolute path, the end check finds "Set
  qory.outbox in the inputs file to the absolute path of the outbox folder.";
  `report-build` exits 3 with that fix, also with no `qory.outbox`, or with "Give --inputs
  the inputs.json that qory wrote for the run." when it has no `inputs.json`. Findings and
  skills write the outbox path as `<outbox>`.

- `review-implementation` is read-only: the `software` stack lists it with `tier: thinking`,
  `access: read` and `review_group: reviewers`, the group role whose reports qory checks the
  verdict against, and no `plan`, which qory refuses on a workflow that cannot write. The
  session starts no `submission-writer`, writes no outbox file and no file into the
  checkout, and reads the build plan only from `qory.start_artifacts`. The stack test also
  fails a `plan` on a workflow whose access is not `write`.
- `judging-findings`, `reviewing-changes` and the six checking skills read `previous_findings`
  and `report` from `qory.hook_session`, in the session of a hook's agent, and the values of
  the review from `qory.review_session`, as an agent of a review session. The reviewer agents
  read only `qory.review_session`.
- `running-a-workflow` lists both ways of a round of review. The text of the `reviewers`
  key of Build, which was never built, is gone from the docs; the group role `reviewers`
  stays, for `checks.cjs panel`.
- `checks.cjs step end` takes `--attempt <agent>,<role>,<tier>` and adds the model of each
  agent start to the build ledger: `qory.agent_models` of `inputs.json`, else `qory.model`,
  else `unknown`. For a value with a fourth part, the model of the earlier form, `step end`
  exits 2. `matrix` reads the models of Verify's agents by the same code. `## Steps` of
  `build-report.md` has the columns Role, Tier and Model, with one value per agent start of
  the row, or `none`.
- Explore copies only the destinations that the ticket concerns. qory no longer fetches the
  destinations at the start of an Explore run. The first start of `code-explorer` reads only
  the input file and lists the ids under "Destinations:". The session checks them with
  `checks.cjs destinations`, runs one `qory destination clone <id>...`, and gives the lines
  `<id> <folder>` that it prints to each agent; the questions writer and reviewer also get
  "Also search: <folder>". It copies once more at most, for an id that a later report of
  `code-explorer` needs, within the 100. When the script refuses the ids, `code-explorer`
  starts once more, and a second refusal ends the run with `escalate`, with the first line
  of the refusal as the first point. A copy that fails runs once more, and a second failure
  ends the run with `escalate`, with the error line of the copy as the first point, or a
  line for an admin when `check points` refuses that line.
  `checking-questions` searches the folder of each line "Also search:" also when the input
  file has no `target`, and the questions writer and reviewer get those lines.
  `exploring-code` searches the folder of each line, and writes a file there as its id, a
  colon and the path, as `sources.json` does with `container`. `reading-the-work` lists
  `destinations`, each read only in its copied folder. Shape and plan-implementation keep
  `.qory/repositories`.
- A path under `/tmp/qory-destinations` is a path of the machine the run is on, and the
  check of paths of a software document refuses it with the fix to write the destination's
  id, a colon and the path.
- The Release stage of `software-factory/process.yaml` sends the change as a pull request
  for the run's target, not one in each repository.
- The schema checker moved from `software-factory` to
  `modules/core/skills/running-a-workflow/lib/schema.cjs`, and `end` checks each output
  that the stage declares. Before, only the software module checked a schema, and `end`
  checked no output.
  - `end` reads `qory.outputs` from the `inputs.json` of the session: a list with one entry
    `{type, required, schema}` for each output of the stage. `qory.outbox` of the same file
    is the absolute path of the outbox folder, and `end` checks the file
    `<outbox>/<type>/<type>.json` against the schema, for the type of any module. It
    searches for no `.git` and no `.qory`. With no `qory.outputs`, it finds nothing.
  - A `qory.outputs` that is present and malformed is a finding: it is no list, an entry is
    no object, a `type` is no name of lower-case letters, digits and hyphens, a `required`
    is not `true` or `false`, or a `schema` is neither an object nor null. Only an absent
    list passes. When a `schema` is null, the type has no JSON Schema, and the check applies
    none to its file and finds no member that qory sets or fills.
  - With no `qory.outbox`, the run has no outbox, and the check reads no output file. When
    the stage declares an output and `qory.outbox` is present and is not an absolute path,
    the finding is "Set qory.outbox in the inputs file to the absolute path of the outbox
    folder."
  - A missing file is no finding, also for a required output. A link in the outbox folder,
    in the folder above it, or in the folder of the type is a finding, and so is a file that
    is a link, is no regular file, has more than 1 MiB, or has a path that cannot be read.
    So is a member that qory sets or fills after the push, such as `target`, and a schema
    that the check cannot run, such as a leftover `$ref`.
  - A pattern check that runs longer than 10 seconds in all is stopped in a child process,
    and the finding names the type and the member.
  - For each member whose schema type is `integer`, core refuses a fraction or an exponent
    written in the text, such as `34.0` or `3E1`, a value above 9223372036854775807, and a
    value below -9223372036854775808. A member of type `number` may be written `2.0` or
    `1e3`. Core refuses a null anywhere that no schema of type `null` applies, a member that
    the schema does not list included. A finding writes `~` as `~0` and `/` as `~1` in a
    JSON pointer.
  - The check of the module for the type runs too. `check pull-request`, in check mode,
    leaves the schema to the end check, and `push pull-request` applies the schema with the
    rules of the raw text.
- The artifact type `submission` of `software-factory` is now `pull-request`. Before, it
  was `submission`, and `process.yaml` had `submit: {type: submission, send: end_of_run}`.
  - `process.yaml` has no `submit:`. The stage Build lists `pull-request` as a required
    output. The type has `size_limit: 786432`.
  - `report-build` always writes the outbox file
    `<outbox>/pull-request/pull-request.json`, as `{title, text, steps}`. With no
    usable `qory.outbox` in the file of `--inputs`, it writes no file and exits 3 with a fix
    line. An
    output of more than 786432 bytes, the size limit of the type, exits 3 with the fix to
    split the work into fewer commits, and writes no file. A link in the outbox folder, in
    the folder above it, or in the folder of the type exits 3. Before, it wrote the
    hand-off file at the value of `QORY_SUBMISSION_HANDOFF` under `.qory/handoff/`, only
    when the variable was set, with at most 262144 bytes. The variable, the folder and that
    limit of the output are gone. The limit of 262144 bytes of `.reports/submission.md`
    stays.
  - `steps` is a list of `{commit, step}`, oldest first, with no upper limit.
  - `process.yaml` sets `deliver: {send: after_gate}` on the type. The schema refers to
    the primitives `line`, `title`, `text` and `reference` of qory's
    `primitives.schema.json` by its `$id`, as `$ref`s under `$defs`, in the file and in
    `process.yaml`. Before, it wrote them out. The module has qory's file beside its
    schemas, and `scripts/check.sh` compares it with the file at `QORY_SOURCE`. The checks
    of the module read the file by its `$id` and read no network: `lib/schema.cjs` of core
    writes out a `$ref` to the `$id` of another file of the same folder when it loads a
    schema.
  - All nine schema files of `software-factory` and the `json_schema` blocks of
    `process.yaml` write each control range of a pattern as a regex escape in the JSON text
    (`\\x00-\\x1f`, `\\x7f-\\x9f` and the single `\\x0b`). Before, they wrote
    `\\u0000-\\u001f`, which decodes to raw control characters that Apiary's reader refuses.
    JavaScript with the `u` flag, PCRE and Go RE2 all read `\\xHH`. A test checks that none
    of the nine files and none of the blocks decodes to a control character but tab, line
    feed and carriage return.
  - `process.yaml` lists `proposal` in `artifact_types` by name alone, with no schema, size
    limit or view: Explore and Shape name it as an output and an input, and `qory config`
    refuses a stage type that has no entry. `questions`, `verdict` and `review-comments`
    are named by no stage, so they have no entry.
  - `primitives.schema.json` is a byte copy of qory's file at `d3a49958`: its `$defs.text`
    has no marker rule, and its description lists six primitives. `$defs.text` of
    `pull-request`, which the `text` member and `report-build` use, has the rule that
    refuses a line that starts with `<!-- qory:start -->` or `<!-- qory:end -->`, beside
    its `$ref` to the primitive, in the file and in `process.yaml`. Before, the rule was
    on the primitive. The finding for a body with a marker is the same as before.
  - `verification` and `acceptance-criteria` are byte copies of qory's files at `d3a49958`.
    Their `$defs.line` and `$defs.text` now also refuse the format characters that the
    other types refuse: U+0600 to U+0605, U+06DD, U+070F, U+0890 to U+0891, U+08E2,
    U+206A to U+206F, U+110BD, U+110CD, U+13430 to U+1343F, U+1BCA0 to U+1BCA3,
    U+1D173 to U+1D17A, U+E0001 and U+E0020 to U+E007F.
  - On every non-zero exit, and with `report-build --drop`, the verb removes the outbox
    file.
  - The session writes no `target` and no member that qory fills (`commits`, `head`,
    `base`, `branch`, `base_branch`, `earlier_commits`): qory sets and fills them after
    the push, and the end check refuses a file that has one. The type has no `verdict`,
    `ref`, `repositories` or `no_draft` member. In `reference.address`, `system` and `path`
    are both required.
  - `check submission` is `check pull-request`. `acceptance-reviewer` reads `outputs` of
    `qory.review_session`: the entry for `pull-request` has the `title` and the `text`.
- A process with `submit:` or the type `submission` delivers nothing until it is updated to
  the type `pull-request`.
- One rule for the characters of a string in the JSON Schemas of `software-factory`: a
  string refuses each Cc character, U+2028, U+2029, and each Cf character but U+200C and
  U+200D (the joiners of emoji), and a text keeps tab, line feed and carriage return.
  Before, each schema had its own list, of characters up to U+FFFF only, so a string with
  U+0600 or the tag character U+E0041 passed the schema.
  - It applies to `title`, `text`, `step`, `branch`, `base_branch` and the strings of
    `reference` in `pull-request`; to the titles and the expected results of `demo-script`
    and `demo-evidence`, which refused a line feed alone before; to `open.url` of
    `demo-script` and `path` of `acceptance-lock`, beside their patterns, which refused
    spaces only; and to the names and patterns in `extensions.schema.json`. Each schema has
    the list once, in `$defs` `line` and, for a text, in `$defs` `text`, which the members
    refer to. `extensions.schema.json` has no `$ref`, so it has the list in both members.
  - A finding for a string with such a character names the first refused code point, with
    its line in a text, and gives the `description` of the schema as the cause, in place of
    the pattern, when the description fits whole (150 characters, or 120 beside the value).
    Core does this for every type whose schema has a `description`. A string that fails a
    pattern on a character that the line rule also refuses gets one finding, not two.
  - A title of spaces and U+200C or U+200D alone is refused, as a title of spaces alone was.
  - The Cf set is written out as ranges, to U+E007F, for Unicode 17.0. A test compares each
    list with the sets of Node for every code point.
  - `report-build` gives one finding for a title with such a character, a tab included: the
    fix with the code point, and the line "qory drops the whole text ...". Before, a tab in
    a title got the finding of the pattern. `check pull-request` and a push give the finding
    of the schema, which has the code point too.
  - A finding for a name or a pattern of `extensions.schema.json` with such a character
    reads "line break, tab, control or invisible character". Before, "bidirectional".
  - `acceptance-criteria` and `verification` keep the lists of qory's contract.
- `software-factory` has no `settings/codex/config.toml` and no longer sets `web_search`.
  qory at `a5ad28c` writes `web_search = "disabled"` into the `config.toml` of the Codex
  home, and the key is reserved, so qory stops on a module that sets it.
  `scripts/check.sh` checks that the composed `config.toml` of the `core` and `software`
  stacks has the line. qory at `0e02282` does not write the key, so that qory fails the
  check.
- The standard type `explainer` of `software-factory` is called `walkthrough`: its entry
  in `artifact_types` of `process.yaml`, its push check in `qory-module.yaml`, and its file
  `walkthrough.md`. The check reads the same sections as before. Before, the type and its
  file were `explainer` and `explainer.md`.
- Shape routes a word that asks for a screen that the newest spec does not list as
  `Mockup screen:`, such as the comment "draw a mockup of the export screen" at the gate,
  to `write-requirements` and then `draw-mockups`. Before, `shape-planner` sent a comment
  that is about the mockup only to `draw-mockups`, `designer` drew only the screens that the
  spec lists, and the run ended with "The spec states no screen change, so the run pushed
  no mockup." Now `spec-writer` adds a part with a `Mockup screen:` line for such a word, as
  `writing-specs` lists, `check` runs on the spec, and the planner starts again after the
  spec push, so the mockup workflow follows. After a follow of `write-requirements` in the
  log after the word's `at`, the planner lists `write-requirements` no more for the word: it
  lists `draw-mockups` when the spec lists the screen and the newest mockup lacks it, and
  else, when nothing else needs it, puts it under "Not run". The session of
  `write-specification` starts the planner again after a follow of `write-requirements` that
  pushed no spec, while a later workflow of the same pass is still listed or has a pending
  item. `shape-reviewer` sends no finding to `write-requirements` for a word whose last
  reply of the spec writer has outcome `declined`, `answered` or `asked`, so the run does
  not loop to its limit.

- The acceptance criteria are `acceptance-criteria.json`, in the acceptance criteria format
  of qory's contract, in place of the table of `acceptance-criteria.md`: a `summary`, and
  `criteria`, each with `id`, `text` and `check`, and with `removed` and its `reason` when
  the criterion no longer applies. A removed criterion keeps its text and its check; the
  check `None` and the text "Removed, because" are gone. `process.yaml` keeps
  `acceptance-criteria` by name alone, a standard type of Qory Apiary, and the draft check
  reads the contract's JSON Schema from `schemas/acceptance-criteria.schema.json` of
  `running-a-software-workflow`.
  `spec-writer` writes the file by `writing-specs`. The check of the type, the build plan,
  the lock, the point of the ledger, the demo scenarios and the decision record read it. The
  check keeps its rules: each criterion that is not removed is one sentence of at most 25
  words with the check `Demo: <title>` or `Tests`, each id is there once and stays in every
  later version, a removed criterion keeps its text and its check, and the count of the
  criteria that are not removed is on the last line. A file that breaks a rule is refused
  with its fix line, such as "Set the check of ac-2 in acceptance-criteria.json to "Demo:
  <title>" or "Tests".".
- The verification is `verification.json`, in the verification format of qory's contract,
  in place of `verification.md`: `target_version`, `matrix` with a row of `criterion`,
  `state` (`met` or `not_met`) and `evidence` for each criterion that was checked,
  `not_verified` with the `reason` for each criterion that was not, and `model_families`.
  `process.yaml` lists `verification` by name alone, a standard type of Qory Apiary, and
  the draft check reads the contract's JSON Schema from
  `schemas/verification.schema.json` of `running-a-software-workflow` and refuses a draft
  above 256 KB, its default. The draft check of `build-ledger` reads the `size_limit` of
  1 MiB from `process.yaml`, so that it refuses what the push refuses. Beyond the schema,
  the check requires `target_version` to be a full commit id, each criterion
  that is not removed in `matrix` or in `not_verified` exactly once, and the words of a
  criterion quoted in an evidence or a reason. The sections `## Summary`, `## Lowered` and
  `## Accepted findings` and the state `Needs a person` are gone, because the format has no
  place for them. The explainer reads the verified commit from `target_version`.
- The schema check of each JSON type refuses a file that nests lists and objects more
  than 64 levels deep, before any other step of the check, with the JSON pointer of the
  first list or object past that depth: "Cut the nesting of verification.json to 64
  levels." The deepest schema needs 5 levels, and a file of any depth gets this finding
  with no stack overflow. A stored `build-ledger` version nested deeper than 64 levels
  exits 3 with "Report to a member: build-ledger version <N> nests deeper than 64 levels.".
- Every question of `questions.json` has `about`, as qory's questions format requires:
  `{"work_item": true}`, or an output as `type` and `name`, with `item` for one entry of it,
  such as a criterion id. `questions-writer` sets it by `writing-questions`. The questions
  check refuses a question with no `about`, and a new or changed `about` that is set to an
  output that the run cannot read. A module adds a reader of the ids of a type as `items`;
  `running-a-software-workflow` adds one for the acceptance criteria, so the check refuses
  an `item` that the criteria do not have. An `item` of any other type is 1 to 32
  characters on one line. An output has only `type`, `name` and `item`, with the forms of
  the format. The check also fails an option with a `proposal` in a question about the
  work item, and, in a new question, a `proposal` that is not text of 1 to 2000
  characters. With an `item`, a `proposal` is the new wording of that entry; with an
  output and no `item`, it is the wording of a new entry of that output.
- A criterion id is `ac-` and a number from 1 to 9999 with no leading zero, the one form of
  qory's contract, in the schema of `acceptance-lock`, in `checks.cjs run locked`, and in
  the section headings and matrix rows of the explainer check, in place of a number from 1
  to 99. `lib/criterion.cjs` of `running-a-software-workflow` has the pattern, and a test
  compares the copy in `pack-mockups.cjs` with it.
- The schema check of `running-a-software-workflow` applies `uniqueItems`, which the
  verification format uses, shows a pattern's control characters as escapes, and writes
  "at least 1 entry" and "at least 1 character" in place of "at least 1 entries" and "at
  least 1 characters".
- `.github/workflows/check.yml` builds qory at `0e02282`, the merge of
  qoryai/qory#127, which has the acceptance criteria and verification formats and `about`
  on each question, in place of `1deb56e`.
- The reviewer of a change no longer reports as text. `reviewing-changes` has no `break` or
  `no break` severity, no `planted fault` proof, no closing of a finding, no judgement of
  earlier closures, no lists "Unverified:" and "Blocked:", and no last word `clean`,
  `changes-needed` or `blocked`. A session that writes a change starts no reviewer of it:
  qory runs the round of review, and the session reads the findings of the last round with
  `checks.cjs findings open`. `running-a-workflow` drops the section on the findings of a
  change, the allow-rule forms of `findings add`, `findings close`, `findings show` and
  `starts --subject`, and the section on `panel`. `checks.cjs report` no longer checks a
  `Proof:` or `Severity:` line.
- `checks.cjs findings` has the form `open <file>` alone. `findings add`, `findings close`,
  `findings show` and `.reports/findings.json` with its lock are gone. `checks.cjs starts
  <run> <reviewer> --subject <subject>` is gone too, and `end` counts no start under
  `<subject>/<agent>`. The verb `panel` is still in the script, and no skill has a step
  to run it.
- The middle model tier is `balanced` in place of `fast`, qory's name for it.
  qory at `0e02282` fails the compose on `${qory:fast}`. `code-explorer` sets
  `model: ${qory:balanced}`, `checks.cjs step end --attempt` and the build ledger take the
  tier `light`, `balanced` or `thinking`, and rule 3 of `scripts/check.sh` fails on
  `${qory:fast}`. `.github/workflows/check.yml` builds qory at `0e02282`, the merge
  of qoryai/qory#127, in place of `91f02f0`.
- Each script of `core` and `software-factory` ends in `.cjs` in place of `.js`: the
  hooks, `checks.cjs` with `lib/`, `verbs/` and `types/`, `versions.cjs`, `push-check.cjs`,
  `workflow-checks.cjs` with its files, and the scripts of `designing-mockups`. Node loads a
  `.js` file as an ES module below a `package.json` that sets `"type": "module"`, so in such
  a repository each hook and checks script stopped with `require is not defined`. Node
  loads a `.cjs` file as CommonJS under any `package.json`. Rule 12 of `scripts/check.sh`
  fails on a `.js` file under `modules/`.
- The fast-track proof of "a text value in a code file" now lets a changed string pass only
  when the string is itself in a display position: JSX text, an HTML or JSX attribute
  (`title`, `alt`, `placeholder`, `label`, `aria-label`, `aria-description`), a JSX
  component prop (`label`, `title`, `text`, `message`, `description`, `placeholder`), the
  message of `console.log` and its like, of `print` and `logging.info` and its like in
  Python, of `new` or `throw` of an `…Error` in TypeScript and JavaScript, of `raise` of an
  `…Error` or `…Exception` in Python, or the default text of `t` and `i18n.t`.
  Before, each string passed unless a deny rule found it code. A string in a
  constant, an object, a condition, a concatenation or a template with a substitution now
  takes the standard track, and so does the text of `gettext` and `_`, which is also their
  key. The deny list of links, markup, templates, SQL, shell syntax and paths still applies
  on top, to the string before and after the change. The positions are data in `kind_data`
  of `short-path.json` (`attributes`, `props`, and per language `output_calls`,
  `error_calls` and `i18n_calls`, each from the name of a callee to the index of its text
  argument). To allow another position, add it there; no code changes.

- The checks leave out a name of an artifact while its newest version in `index.json`, not
  counting cancelled ones, is a withdrawal of `qory artifact push --withdraw`: they read no
  newest, approved or counted version of the name until a later push. A withdrawn
  `acceptance-lock` fails closed instead: `lock --verify` and `run locked` exit 3 with a
  line for a member, and the locks before the withdrawal still count for a new lock. The
  checks of ids, ledger rows and planned demos use the newest version that is no
  withdrawal, so a withdrawal and a new push drop no id, row or demo. A push after such a
  withdrawal needs that version in the push store, and exits 3 with a line for a member
  without it. A withdrawal itself is no version that a review comment cites, that a member
  approves, or that needs a reviewer's report in `end --offline`.
- `checks.cjs` prints a finding as a first line with the fix, then lines indented by two
  spaces with the cause and the values. The findings of the track, the lists of the fast
  track, `--inputs`, the harness report and the verdict keep that first line within 100
  characters, also with a long path or value.
- Each finding of `checks.cjs` and its verbs starts with the fix, in the imperative, on a
  first line of at most 100 characters, also with an agent name of 64 characters or a long
  path; the cause prints indented below it. The `Start:` and `Wait:` lines of `panel` keep
  the whole name of the member, so a module prefix can take them past 100 characters. Two
  lines of information among the findings have no fix and keep their words: "The output and
  the record are in .reports/runs/, as <id>." of `run` and `probe`, and "Scanned <N> commits
  ... for keys: ..." of `scope`. `panel` prints "The member has no free place." on the line
  after a `Wait:` line. The tests of `checks.cjs` assert this rule on each first line that
  `main` prints.
- `checks.cjs` prints its findings in at most 200 lines, the line that counts the findings
  not shown included, because qory keeps at most 200 lines of the stdout of a push check.
  That line reads "Fix the findings above and run the check again: <N> more are not shown."
  A finding prints whole or not at all, and the first finding prints whole even past 200
  lines. Until this change, the only limit was 50 findings.
- `checks.cjs check`, `push`, `end` and `end --offline` print the line of what they checked
  on stderr and print only the findings on stdout, because qory reads each non-empty line
  of the stdout of a push check as a finding. A run with no finding prints nothing on
  stdout.
- `check proposal`, the push check and the end check read the keys of `software-factory`
  with `check` of `lib/repository-settings.cjs`, the check that the runners use, so
  `extensions.schema.json` has one check. They print every finding of it, and every bad name
  and every bad area of the lists of `short-path.json`. Each finding has its fix on the
  first line, at most 100 characters, and the cause on the line after it, such as "Remove
  the key "add_kinds" from harness.extensions.software-factory in qory.yaml." and "The
  schema has no such key." A place counts from 1, as in "area 1 of add_sensitive_areas", and
  no finding shows a regular expression. A name that `short-path.json` lacks is followed by
  the names that it has: "Write each name exactly as one of: ...". A key that is too long is
  cut inside its quotes so that the first line keeps 100 characters as printed: an escape
  such as `\n` or `\u0001` counts 2 or 6, and other characters count by code point. A
  control character and a refused character, such as U+202E, show as their escape. The
  schema file is checked when it loads: a keyword, or a form of a keyword, that the check
  does not read stops it with the fix, not each value. A harness report whose `extensions`
  is no map gives "Write harness.extensions in qory.yaml as a map." and, on the next line,
  the cause.
- The two readers of `inputs.json`, `lib/context.cjs` of core and
  `lib/repository-settings.cjs` of `software-factory`, give the same fix: "Give --inputs the
  inputs.json that qory wrote for the run."
- A record that a module adds to a report may list its `fields`, such as "Track review:",
  which its check covers. For an agent whose Expected output has the heading of the record,
  the report check then gives no finding "Add the line "Track review:" to the report of
  <agent>.", and the finding of the record says what is missing, with the fix first and the
  agent on the next line. The lines that a check gives after its finding stay after it, and
  before the fixes of the verdict. The count in the header of a draft has the findings of
  the check of the draft and the fixes of the verdict.
- The writers and reviewers of the spec and the demo scenarios skip a note whose words
  concern only another type, as the designer and reviewer of the mockups and the reviewer
  of the decisions do. All of them keep such a note when a fact or finding quotes it,
  because the planner routes a word to a workflow by a fact that quotes the word. The
  writers and reviewers of the spec and the demo scenarios get the notes from every stage,
  so a note about code from Verify reaches them when the item moves back to Shape, and it
  is no word on their work.
- Every ask of a person follows one rule: "If agent asks anything from a human, it 1. should
  be actionable 2. should have context, 3. should be easy to understand 4. should be
  top-down." `check questions` and the push of questions refuse a new open question with no
  `context`, and a new question with no `options` list; `writing-questions` makes the first
  sentence of `context` the fact that the answer depends on, in the order of decision
  requests in `simple-communication`. `check points`, `report` and the end check refuse an
  id such as `AC-3`, `d-2`, `scenario-1` or `q4` with no words in quotes beside it in a
  point or a question, and refuse only the names of files that the run writes, so the path
  of a file that the member changes in the target may stay. `checking-questions` judges each
  new open question against the four parts of the rule, and fails one whose `context` does
  not start with the fact that the answer depends on. The points of `running-a-workflow`
  name the step and the cause when the checks script cannot run, the work that did not
  finish and why, and a missing version; a list cut to 20 points keeps each `answer` point
  with its question and states how many points it left out and where the member reads them.
  A stop on a criterion keeps the criterion's id and its text in quotes, and a technical
  decision record with no way left names the answer and gives its question and options.
- The explainer of `software-factory` shows a criterion as its id and its text in quotes,
  such as `AC-1, "Export saves a CSV file"`, in each criterion heading; the check reads the
  id in any case. The Criteria cell of a build plan lists each criterion in that form too,
  with `; ` between them, and the check refuses an id with no text in quotes, such as `ac-1,
  ac-2`. The checks of the build plan, the verification and the explainer refuse a text in
  quotes beside an id that is not the criterion's first sentence in the criteria version
  that they read: in a Criteria cell, in an explainer heading, and in each `evidence` and
  `reason` of `verification.json`. The comparison ignores backticks, runs of spaces and one
  `.`, `!` or `?` at the end of the quote. The finding starts with the fix and gives the
  words, or, when the line would have more than 200 characters, points to the criterion.
- Each stop on the spec ends with the change after a colon, such as
  `Blocked: needs a change to criterion ac-3: the feedback asks to export only the filtered
  rows`, and the session copies the change into the point.
- Each point that the end check writes is one sentence, with each agent in plain words,
  such as "The scenario writer and the spec reviewer returned no reports." The end check
  still writes one point for each kind of problem.
- The checks of a point and a question count as an id only a question id such as `q4` and
  an id whose prefix a module gives as `ids` in its `workflow-checks.cjs`, with a number, in
  either case: `software-factory` gives `ac-`, `d-`, `step-`, `scenario-` and `decision-`.
  A name such as `GPT-4`, and an id inside a path such as
  `docs/step-1.md`, pass. The words beside an id need a letter, and quotes around the id
  alone are no words. A point may not name a file that the run writes, alone or in a
  folder of the run, such as `.reports/end.json`; a path of the target, such as
  `docs/spec.md`, may stay. Ids joined by a slash, such as `ac-3/ac-4`, each need words. A
  new open question with a `context` of only spaces has no context, and a decided question
  gets one finding for its missing options.
- Each finding of the checks of the build plan and the verification shows a criterion id in
  upper case, such as `AC-2`.
- When the end check cuts its points to 20, it keeps the `answer` points first, its last
  point states how many points it left out, and its output lists each of them.
- The writer and the reviewer of a run get the Request changes notes from every stage, and
  the run's stage no longer filters them. When a member requests changes at Verify and moves
  the item back to Build, the Build writer gets the request's text.
- `running-a-workflow`, its versions and checks scripts, the hooks of the end check, the
  guard of `.reports/` and their settings move from `software-factory` to `core`, the lowest
  module whose words they need. A stack that composes `core`, such as the `core` stack, gets
  the end check: the `Stop` hook, `disableAllHooks: false` and the deny rules of `.reports/`
  on Claude Code, the `Stop` hook on Codex, and the hooks on Gemini CLI, Cursor and Copilot
  CLI. Outside a run, the end check checks nothing. The Claude settings of `core` also allow
  each skill and agent of `core`, and the Bash rules of the versions and checks scripts of
  `running-a-workflow`, so that the `core` stack alone can start them. The allow rules of
  the skills and agents of `software-factory`, the environment variable and live web search
  off stay in the settings of `software-factory`; the `software` stack composes the same
  allow rules as before. `scripts/check.sh` composes the `core` stack on Claude Code, Gemini
  CLI, Cursor and Copilot CLI, and checks these settings and hooks. Rule 2 checks the Bash
  rules of each of the two settings files, and rule 6 reads both.
- `checks.cjs` splits into a frame of about 230 lines, its verbs under `verbs/`, its shared
  code under `lib/` and its types `questions`, `review-comments` and `points` under
  `types/`. The script loads the types, "Blocked:" lines and commands that each skill adds
  with a file `workflow-checks.cjs`. A stack without `software-factory` checks `questions`
  and `review-comments`. The checks and their messages are unchanged, except three:
  - The finding on a "Blocked:" line that no skill lists now reads "with a stop line that
    the skills of its workflow list".
  - The finding of `check points` on an agent name in a point gives "the review of the
    proposal" as its example of the work, in place of "the review of the spec".
  - The usage text has one verb per line, and lists the types of the registry.
- The questions writer and reviewer get the line "Also search: .qory/repositories" when a
  run has further repositories, in place of "Further repositories: yes".
  `checking-questions` searches a folder under `.qory`, other than the artifact folder,
  only when such a line names it. The other agents keep "Further repositories: yes" or
  "no".
- The comments of the Copilot CLI and Cursor hooks name no code forge and no `git` command.
- `core` declares the push checks of `questions` and `review-comments`, which
  `software-factory` declared. Their program is `modules/core/scripts/push-check.cjs`, a
  file outside every entry of `core`, so a stack that composes only some entries of `core`,
  such as `authoring`, still has it. A stack with `core` alone checks each push of these
  types. `scripts/check.sh` runs the testdata's questions and review comments through it,
  and checks `push-checks.json` of the `core`, `software` and `authoring` stacks.
- The checks script loads a `workflow-checks.cjs` only from a skill folder whose sha256 is
  in `running-a-workflow/trusted-checks.json`, the list that `core` ships. Before, it loaded
  the `workflow-checks.cjs` of every skill in the home, so a module that a checkout appends
  to a stack could change or skip the checks in each verb, in the end check's hook and in
  each push check. The script hashes the real folder, refuses a folder with a link, a FIFO
  or another entry that is neither a file nor a folder, a name with a control character, or
  a file over 1 MiB, and loads the file from the real folder. A refused folder stops the
  verb with exit 3, or `end --offline` with exit 4, before any of its code runs: "Remove
  skills/<x>/workflow-checks.cjs from <module>: only the stack's modules add checks." The
  list guards against a repository's modules; a session can change it wherever the home is
  writable, which is anywhere but a walled run with push checks. `scripts/check.sh` composes
  checkouts that append such a module, one with a linked `workflow-checks.cjs`, and checks
  that the checks script and both push checks refuse them.
- Rule 11 of `scripts/check.sh` also refuses `git`, `GitHub`, `pull_request`, `branching`,
  `diffing`, `specification` and their forms in any case, and `PR` and `PRs` in upper case.
  It accepts `.git`, the folder name, with the dot directly before it. It checks
  `software-factory` in the skill `simple-communication` too, and states for each word off
  the list why it is off.
- Rule 8 of `scripts/check.sh` allows a workflow's skill to refer to every `running-a-*`
  skill, and checks each `running-a-*` skill as it checked `running-a-workflow`. Rule 10
  reads every `.cjs` file of a `running-a-*workflow` skill, and rule 9 runs the push
  program.
- An agent sets a tier, `model: ${qory:light}`, `${qory:balanced}` or `${qory:thinking}`,
  and the person who composes the harness maps each tier to a model with `--tier` or
  `harness.tiers`. Every reviewer sets `thinking`, and `code-explorer` sets `balanced`;
  the other agents set no `model` key and run on the main model. `docs/modules.md`, section
  "Agents", has the tier table for each agent name. Rule 3 of `scripts/check.sh` passes
  only the tier that the table lists for the agent, and fails a model id, another tier, any
  other value, a listed agent with no `model` key, and a `model` key in an agent that the
  table does not list. The first line of its message is the fix. The rule reads the tier
  of each agent from that table, and also fails on a row that it cannot read, on a pattern
  of the table, such as `*-reviewer`, that matches a name of a row of another tier that it
  does not except, on two patterns of different tiers that match a common name, on a name
  listed under two tiers, and on a name that a row of its tier also excepts.
  `writing-agents` and `harness-reviewer` follow the same rule.
- The notes for maintainers under `modules/*/docs/`, the `README.md` of
  `simple-communication` and `scripts/check.sh` state what qory at `0e02282` does, in place
  of text about work that is not built. In a test, a read run on Claude Code 2.1.323
  cannot open the `references/` files of `simple-communication`.
- Each finding of a reviewer has a `Point:` line: one sentence that a member reads when the
  run ends with the finding left, by the sentence rules of `simple-communication` and in the
  form of the text of a point. The session copies that line, unchanged, as the text of the
  finding's point, so the texts of `points.json` follow `simple-communication` while the
  session loads no further skill. A planner's fact at a Shape limit gets a fixed point, and
  the end line that lists the pushed versions has a fixed form, such as "The run pushed
  version 3 of the spec and version 2 of the questions." `checks.cjs report` checks that
  each finding of a reviewer has one `Point:` line, on one line, that passes the rules of
  the text of a point, so a fix of the report, which counts no start, repairs a bad line.
  `check points` refuses `Point:` in the text of a point, as it refuses the other labels of
  a finding.
- Each agent of a run that writes or reviews a text that members read loads
  `simple-communication`: the six writers and `designer` before they write, and the six
  reviewers of drafts before they work through the check lists. The sentence rules of
  `simple-communication` apply to every text that members read, and a writer follows the
  rest of the skill too, as `artifact-text` lists, except where a rule of `artifact-text`
  or of the skill for an artifact applies. `artifact-text` lists how rules 1, 15 and 16
  apply to the text of an artifact. A reviewer reports each break of a sentence rule as a
  finding marked `writer`, `no direction` and `no break`. `code-explorer` and
  `shape-planner` report only to the session, so they do not load it. `shape-reviewer`
  reads texts that their reviewers checked, so it loads `simple-communication` only before
  it writes a `Point:` line. The settings of `software-factory` allow
  `Skill(harness:simple-communication)`. `scripts/check.sh` requires that rule, and
  checks that a compose of the `software` stack lists `skills/simple-communication`.
- A reviewer marks each break of a sentence rule of `simple-communication` with a fourth
  mark, `sentence`, and gives no other finding a fourth mark. After a reviewer's third
  start, the session starts the writer once more with only the findings marked `sentence`
  that are left, and starts no review after it; the check before the push still runs.
  These findings get no point, so a run with no other finding left passes. Before, such a
  finding escalated a small workflow with a `run_again` point, and Explore kept it with a
  reason. Explore keeps no such finding before the third start either. The session skips
  that start when another finding left fails the push: nothing is pushed, so the fix
  would be lost, and the next round's review finds the sentence again.
- A proposal follows a template with limits that `checks.cjs` checks. The summary states
  the outcome in 1 or 2 sentences of at most 40 words. The background opens with at most
  40 words on why the work exists, then today's facts in at most 100. The proposed
  solution opens with the recommendation in 1 sentence of at most 30 words, then at most 3
  alternatives with a "Why not" of at most 15 words, then parts of at most 120 words and 3
  points each. A Today/After table has 2 to 6 rows that each change something, and a cell
  has at most 12 words. The 450 words now count tables, the whole background, code blocks
  and the reasons of the decided questions; Mermaid diagrams, wireframes and `## Sources`
  stay out. `writing-proposals` lists what a proposal leaves out, such as replies to
  comments and unchanged items, and the phrases that the check fails on, such as "your
  answer", outside code and text in double quotes. `writing-proposals` lists the rules of
  `artifact-text` that it replaces for a proposal. When `check proposal` cannot read
  `questions.json`, it counts no reason, and `check questions` reports that file. In a
  proposal, a full stop after vs. ends no sentence, and one after a.m., p.m., etc. or
  approx. ends one only before a capital letter. A proposal table with no delimiter row,
  such as `|---|`, counts its second line as a row. The spec keeps its limits.
- A decision's reason has at most 2 sentences and 40 words, and the questions check
  checks a new or changed reason.
- Explore runs `check proposal` on the writer's draft before the proposal reviewer
  starts. On a finding, it starts the writer again with the finding lines, at most 2 times
  before each review, and then ends as an escalated run. These starts use no start of the
  reviewer. The proposal reviewer also checks each decision against the body and against
  later answers, "Why not" reasons that rest on who asked, repetition between sections,
  and sentences that do not help the person decide.

- Shape in `modules/software-factory/process.yaml` runs `write-specification` on the machine
  type `browser` (`machine: browser`), in place of `image: browser`. The process keeps
  `machine: default`, the instance's default type.
  `modules/software-factory/docs/process.md` documents `machine:` and the default type for
  a key the instance does not have. The `no browser` text of
  `workflow-draw-mockups` is about the image of the stage's machine type, in place of the
  Browser image box.

- A mockup version is `screens.json` and one self-contained HTML page per screen, in place
  of one picture per screen. `designer` writes the pages as before, then runs
  `pack-mockups.cjs`. The script puts the target's sheets and images into each page, makes
  each `data-to` a link to its screen's page, and fails on a page with a script or an
  address outside the version. It writes `screens.json` as
  `{start, screens: [{id, title, file, criteria, links: [{to, label}]}]}`, with no
  coordinates and no page source. `render-mockups.cjs` renders each packed page to a picture
  in `mockup-render/` for `mockup-reviewer` and runs the styling tests. The run pushes no
  picture, and `compare` compares every file of a mockup version. A later version starts
  with `pack-mockups.cjs --unpack` on the newest version's folder, in place of
  `render-mockups.cjs --unpack` on its `screens.json`. `mockup-reviewer` reads the pictures,
  the pages in `mockup-pages/` and `screens.json`. `shape-reviewer` reads `screens.json`
  and searches the page of each screen, and its `pictures` stop goes. `designing-mockups`
  lists what a page may contain. The settings of `software-factory` allow Bash for
  `pack-mockups.cjs`, and deny `Edit` under `mockup-render/` as under `mockup-draft/`. Rule
  2 of `scripts/check.sh` checks both allow rules, both denies and the exact Bash exception
  of `designer.md`, and the check runs the pack script's tests. Those tests run every case
  of `scripts/testdata/mockup-cases.md`, a byte copy of the cases that Qory Apiary checks
  too. The pack and `--check` refuse a page with more than 10,000 tags or a tag with more
  than 256 attributes, both counted in the source before parsing, as Qory Apiary counts
  them. The pack counts the page that it writes, with the link or `href` that it adds for
  each `data-to`. It inlines at most 1,000 sheets for one page, imports included. It
  reads each picture or font once for a page, and stops before it reads more when the
  sheets, pictures and fonts of the page pass 1 MiB, each use counted. `--check` and
  `--unpack` read no file over its limit, and `--check` reads no file of a folder with more
  than 10 entries.

- Shape in `modules/software-factory/process.yaml` no longer sets `machine: browser`, and
  runs on the process's `machine: default`. A machine type sets only a size, and every run
  uses the standard image, which has Chromium. The `no browser` text of
  `workflow-draw-mockups` is about the run's image.

- An escalated run lists what it needs from a person in `points.json`, in place of
  `gaps.md`, and runs `qory run verdict escalate --points <file>`. Each point is one
  sentence on what is wrong or missing, with the action `answer` or `run_again`, and Qory
  Apiary shows the step for the action. A finding marked `person` and a "Blocked:" line
  that needs a change to the spec or another input become open questions with `answer`
  points, pushed before the verdict. `reviewing-drafts` lists when a reviewer marks
  `person`, and the run asks a person about no other finding. Every other failure gets
  `run_again`. So does every other finding of a small workflow, also one marked `writer`
  and `direction`. Explore keeps one marked `writer`, `direction` and `no break` with a
  reason and adds no point for it. `write-specification` passes a small workflow's
  `points.json` on. `checks.cjs check points` checks the file, and `checks.cjs end` writes
  it.

- A review comment from **Run another round** is on the whole round: its `on` is
  `{"run": N}`, the run whose round the member commented on, next to the output form
  `{"artifact": "<type>", "version": N}`. The push check of `review-comments` in
  `checks.cjs` accepts `on.run` as a whole number of 1 or more with no other key, and
  refuses `{"run": 0}` and `{"run": 1, "artifact": "proposal"}`. Before, it refused every
  push of replies while one round comment existed. An output form whose `artifact` is not
  text or whose `version` is not a whole number is a finding that names the key. Agents read
  round comments first, as the member's instruction for every output of the round, and
  follow the newer comment by `at` when an output comment conflicts with it. When they
  cannot tell which one applies, they add one question and reply `asked` to both comments.
  `reading-the-work`, `replying-to-comments`, `reply-writer`, `planning-shape`,
  and `checking-shape` describe both forms.

- The 450 words of a proposal leave out the first line of each item under `## Sources`
  and the line "No public page and no file.", so a long list of sources no longer pushes a
  writer to cut settled outcomes. Each later line of an item counts, a nested item
  included. `checks.cjs` counts the proposal that way, and 450 stays a hard limit. A spec
  and a decision record count as before.
- `checks.cjs` refuses a proposal whose `## Sources` has a paragraph, a code block or any
  other line that is not a list item, a line indented into an item, or a blank line, unless
  the section is only the line "No public page and no file.". A paragraph between the items
  no longer escapes the 450-word limit.
- A proposal states the outcome and the decisions that a person approves, in short plain
  points. `proposal-writer` and `writing-proposals` state that each
  screen state, each field and each edge case belongs in the spec of the Shape stage, and
  `proposal-reviewer` and `checking-proposals` flag such detail as a finding marked
  `writer`, `no direction` and `no break`. An edge case or a field that the ticket or an
  answer settles, or that a decision rests on, stays in the proposal and is no such
  finding.
- A format failure no longer ends a run at once. When `checks.cjs report` finds fault with
  an agent's report, the session starts that agent again with the check's output, to fix
  only its report, at most twice in a row; the last line of `report` states the fix number.
  That start does not count toward the agent's start limit. The session runs no `checks.cjs
  starts` before it. A third failure ends the run with `escalate`, as before. A draft that
  `checks.cjs check` finds fault with, or a push that qory's checks refuse, goes back to its
  writer at most twice, where before it went once. `report` records each result with the
  report's SHA-256 in `.reports/results.json`.
- After the proposal writer changes the sections or cuts words, it checks that each outcome
  the ticket or an answer settles is still stated in the proposal.
- A hook checks the run's drafts and reports before the session ends. `checks.cjs end
  <folder>` checks each draft at the top of the artifact folder as `check` does, except a
  copy that has the bytes of its newest version, and that the newest report of each agent
  passed `report`, as that agent, with the text it has now, and that each agent that
  `.reports/starts.json` counts has a report. With a finding, it exits 1, and the session
  goes on with the findings. At its third failed check, counted in `.reports/end.json`, it
  writes `points.json` with one point `run_again` for each kind of problem and runs
  `qory run verdict escalate --points`, and the session ends. An `end.json` that cannot be
  read counts as the last check. Outside a run, when the harness home has no `inputs.json`,
  it checks nothing. With `points.json` and no report or draft newer than it, it checks only
  `points.json`, runs `qory run verdict escalate --points` itself, ignores a failure of that
  command, and exits 0, so a session that writes `points.json` and runs no verdict still
  ends with `escalate`. When the run has `points.json` and stored a verdict already, it
  checks nothing and runs no verdict, so a Shape run that recorded its verdict ends, though
  a small workflow left a failing draft. A run with a verdict and no `points.json` is still
  checked. At the third failed check, it keeps each point of a `points.json` that exists
  and passes the check of a point, and adds its points after them.
  `software-factory` ships the hook for Claude Code (`Stop`), Gemini CLI (`AfterAgent`),
  Cursor (`stop`) and Copilot CLI (`agentStop`): one settings fragment and one adapter in
  `hooks/` per runtime, which finds `.qory/artifacts` from a subfolder too.
  OpenCode, Codex, Amp and Goose get none. On Claude Code, the settings deny edits of
  `.reports/*.json`, so an agent cannot change the counts and results, and set
  `disableAllHooks` to `false`, so a user's settings file cannot switch off the hook. On
  Gemini CLI, Cursor and Copilot CLI, a hook before each tool call denies a write of
  `.reports/*.json` and a shell command on `.reports` other than `checks.cjs`, also as text
  that Copilot CLI's `write_bash` types into a running shell. `report` run again on unchanged
  bytes adds no result, so it counts no fix.
- An answer settles what it states. An answer that states limits and gives the choice back,
  such as "Keep the current PostgreSQL. What do you recommend for the report tables?",
  settles only those limits. Before, the run read every answer as a full choice: a writer
  that chose inside the limits got a `person` and `direction` finding from both reviewers,
  and the run escalated. Now the writer chooses inside the limits and asks no question
  back. The run adds a decided question whose `follows` lists the answered question, with 2
  to 4 options inside the limits, the choice in `decision` only and a reason that cites the
  answer, and the draft follows that choice with no point on another answer.
  `writing-questions`, `reading-the-work`, `reviewing-drafts`, `checking-questions`,
  `writing-proposals` and `checking-proposals` state the rule. A choice inside the limits
  is no finding, and a choice that breaks a limit is a finding marked `person`,
  `direction` and `break`. `proposal-reviewer` and `questions-reviewer` refer to the rule,
  and the list "Decided" of each draft writer has `follows`.
- `## Proposed solution` of a proposal opens, before its first part, with one sentence
  that states the recommendation, then a table with the columns "Alternative" and "Why
  not" for each alternative that the writer weighed. `writing-proposals` lists the rule
  and its example, `checking-proposals` lists it for the reviewer, and no rule of
  `checks.cjs` checks it. The proposal of the testdata follows it.
- An `analyze-request` run that pushes no proposal because of a failure records the
  verdict `escalate`. Before, such a run recorded no verdict. The ends before the first
  push, the end after a refused push of the proposal, the end on review findings that the
  run could not settle, and the ends of a run with no number now write `points.json` with
  a first point `run_again`, the line that ends the run, and run
  `qory run verdict escalate --points <folder>/points.json`, as Shape's workflows do. The
  end on review findings also writes an `answer` point for each question that the review
  findings left. With no artifact folder, the run writes `points.json` in
  `/tmp/qory-artifacts`. An end after the proposal's push, the end when the proposal did not
  change, the end when a command prints that the run has ended, and the end when a verdict
  command fails still record no verdict. `run-artifacts` states that a workflow's skill
  lists each end that records `escalate`.
- Explore's proposal proposes a solution for each part of the work, written before the
  questions, except a part whose open question has no recommended option. A review could
  make the writer cut the proposed solution to one sentence, that the direction depends on
  the answers to the open questions, and that rule is gone. A part that an open question
  covers follows the question's recommended option, with one point on what changes with
  another answer, and only a question with no recommended option decides the direction.
  When the work changes something a person sees, the proposal has an SVG wireframe of where
  each element and each piece of copy goes. `writing-proposals` and `checking-proposals`
  contain these rules. `questions-writer` works from the draft proposal, by
  `writing-questions`, and marks as recommended the option that the proposal follows;
  `checking-questions` checks both. In `reviewing-drafts`, the mark `direction` also covers
  a break of these rules, and the session never keeps such a finding before the reviewer's
  third start. `visuals` covers wireframes of a message or a printed letter too.
  `modules/software-factory/testdata/proposal.md` follows the rules, with a wireframe.
- Explore's proposal starts with `## Summary`, one to three sentences on what will change.
  The first paragraph of `## Background`, one or two sentences, is its summary, and Qory
  Apiary folds the rest of the background. `## Proposed solution` has a `###` heading for
  each part of the work. Each part starts with one picture: a Mermaid diagram for a flow or
  a sequence of steps, an SVG wireframe for a screen, an email or a form, or a table with
  the columns "Today" and "After" for a change of values or rules. A part with no picture
  states why. A wireframe of something that changes shows today and after side by side.
  At most three short points follow the picture, for what it cannot show, in place of
  paragraphs, and options and values that a person compares are in a table. The rule of
  one diagram at most, by default none, is gone. The proposal has about 400 words, leaving
  out the folded background, the pictures and the tables. `writing-proposals` and
  `checking-proposals` contain these rules, and
  `modules/software-factory/testdata/proposal.md` and `delayed-order-reply.svg` follow
  them.
- Until a member answers a question, each Explore run asks every question that the work
  needs. In Shape, the session passes each writer and the questions agents the stage's id,
  and the first round lasts until a person writes a `questions` version in that stage, so an
  answer from Explore leaves Shape in its first round. A later run asks a new question when
  it follows from an answer, and lists that answer's question in `follows`, or when it
  replies to a review comment. It takes any other point by the rule "Decide or ask": a point
  that the rule escalates is asked with no `follows`, and the run decides the others in
  decided questions. `reading-the-work` contains these rules, `checking-questions` checks
  them, and the reports of `proposal-writer` and `questions-writer` list each new question's
  `follows`.
- The rules on the shape of a Markdown document move from `writing-proposals` and
  `checking-proposals` to the `core` module: the summary, the first paragraph of the
  background, one picture per part with at most three points, tables for comparisons, and
  about 400 words. `artifact-text` contains them in its section "Markdown documents", and
  `reviewing-drafts` checks them in its section "A Markdown document". A Markdown document
  is a text whose skill states that it follows that section, and the proposal does.
  Explore's proposal follows the same rules as before. In its check list,
  `checking-questions` names "the draft that the questions rest on" in place of "the draft
  proposal" and "the proposal".
- Shape writes its documents in the formats of the Shape plan. The spec is a Markdown
  document with `## Summary`, `## Background`, `## Changes` and `## Sources`: one sentence
  of background that links to the proposal version, and one part per piece of the work that
  opens with a table of the rules that change, "Rule", "Today" and "After". A part that
  changes a screen names its mockup screen. Rule ids such as `must-1`, the open-question
  form and the sections "What changes for people", "What stays as it is" and "Where it
  lands" are gone. `writing-specs` and `checking-specs` contain these rules.
- `write-requirements` also pushes `acceptance-criteria`, a standard type, right after the
  spec, and Shape in `process.yaml` requires it. Its one file has a summary and a table with
  the columns "Id", "Criterion" and "Planned check", with fixed ids such as `ac-1`
  that are never reused, each planned as `Demo: <title>` or `Tests`. A rule under an open
  question with no recommended option has no criterion until the answer comes.
  `spec-writer` writes both files, and `spec-reviewer` reviews them together.
- Test features become demo scenarios: the type `demo-scenarios`, the file
  `demo-scenarios.md`, the workflow `write-demo-scenarios` and its skill, the
  skills `writing-demo-scenarios` and `checking-demo-scenarios`, and the agents
  `scenario-writer` and `scenario-reviewer`. Each scenario is the script of one film, or of
  one picture per step: a starting state, a table of steps, a `Shows:` line with the `ac-N`
  ids it shows, and the line `Evidence: film` or `Evidence: pictures`. The push check of
  `demo-scenarios` fails on a scenario that is not removed and has no Evidence line or
  another value. Scenarios cover only the criteria planned as a demo, and their
  titles match the planned checks both ways. The Given/When/Then form is gone.
  `scenario-reviewer` checks that a step shows each `ac-N` on a `Shows:` line. When a rework
  leaves no scenario, the writer empties `demo-scenarios.md` to 0 bytes, and the run pushes
  it with a note of one line that states what the member does, **Approve** or **Request
  changes** with the criterion that needs a demo, and the reason for each scenario of the
  newest version. The push check of `demo-scenarios` passes an empty file only with 0 bytes,
  after a newest version that is not empty, and when no criterion is planned as a demo, and
  fails a file whose scenarios are all removed in that case. After an empty version, it
  checks the scenario ids against the ids in that version's note or, when the note lists
  none, against the last version with scenarios. With no version, or after an empty version
  with still no demo, the writer writes no file.
- Mockup pages list the `ac-N` ids they show in `data-criteria`, and a decision's
  "Rests on:" lists `ac-N` ids, in place of rule ids. The stop lines
  `Blocked: needs a change to criterion <ac-N>` and `Blocked: needs a new criterion` replace
  the lines that named a rule, and `Blocked: needs a change to the spec` stops a decision
  run on an exclusion or a rule with no criterion. The writers of Shape follow the option
  that a question recommends, ask again only as `reading-the-work` lists, and decide each
  review comment whose words concern their output, whatever its `on.artifact`. Each writer
  gets the planner's fact, and applies a comment that the fact quotes. When the comment is
  closed, the writer applies the part on its output, unless the last reply declined,
  answered or asked about that part. Each reviewer gets the writer's list "Review comments",
  and an open comment on its output that the list lacks is a finding. The reviewers of the
  spec, decisions, mockups and demo scenarios also get the planner's fact, and check that
  the draft applies that part of a closed comment that the fact quotes.
  `modules/software-factory/testdata/` has `acceptance-criteria.md` and `demo-scenarios.md`
  in the new formats, in place of `test-features.md`.
- `replying-to-comments` and `reply-writer` in the `core` module decide a review comment by
  its text when it concerns an output of the workflow, whatever its `on`, because Qory
  Apiary puts the one comment of a round on the stage's first output. A comment that
  concerns no output of the workflow stays open. Before, a comment whose `on.artifact` was
  another type stayed open, and `reply-writer` reported `blocked` for a comment on the
  workflow's type that its writer left open.
- In a later round of Explore and Shape, a writer changes only the parts that an answer, a
  review comment, a note or a finding concerns. Before the writer starts, the session runs
  `versions.cjs copy <type> <N>`, which copies the newest version's files to the top of the
  artifact folder. `versions.cjs` is a script in the folder of the `running-a-workflow`
  skill. The writer edits the copies in place, as `reading-the-work` and `artifact-text`
  list: it keeps every other line byte for byte, and never reads a file only to write it out
  again. When the run's copy fails, the writer copies the files and lists each copy in its
  report. Before, `writing-proposals` asked for the whole proposal again, and a writer could
  draft each file anew. A proposal keeps each copied wireframe that still applies and never
  redraws it. Before each push, the session runs `versions.cjs compare <type> <N>` with the
  files of the push. The script lists each changed, added and dropped file, so a dropped
  wireframe counts as a change, and the session pushes an output only when the list has a
  file. `write-requirements` checks the spec and the acceptance criteria apart, and
  `draw-mockups` compares only `screens.json`, not the pictures. The script accepts a type
  of lower-case letters and hyphens and a number of digits, works only in
  `/tmp/qory-artifacts`, and exits with 1 for two files with the same name. Outside a run,
  the artifact folder is `.qory/artifacts`, and the session runs no script. The settings of
  `software-factory` allow the script with one rule, in the form of the rule for the render
  script of `designing-mockups`. Rule 2 of `scripts/check.sh` accepts that rule, and
  `scripts/versions.test.js` tests the script. `run-artifacts` allows a command that the
  workflow lists. An output with no new version is current: the time is then the largest
  `at` in `index.json`, and a later failure ends with a line that claims no push.
  `shape-planner` counts a word as settled by a follow in the log, or by a later version
  that the passed run wrote: the run that recorded the work item's newest verdict, when that
  verdict is `passed`. The planner finds that run by the verdict's `version` in
  `index.json`, and compares the spec with the newest version that the passed run wrote. The
  decision record has no "Spec version:" line, and its writer and reviewer check each
  decision against the criteria it rests on in every start.
  `modules/software-factory/testdata/decision-record.md` drops that line, and its "Why:"
  quotes the note that settles the decision.
- A run decides an open point itself, or asks a person, by the rule "Decide or ask" of
  `writing-questions`, in Explore and Shape alike. Before, every writer asked a question for
  each point that reading did not settle. A writer asks only when the point changes the
  scope, the cost or the direction, cannot be undone once the work is delivered, needs a
  value that only a person knows, or conflicts with an answer. It lists each other point
  under "Decided" in its report, and `questions-writer` adds it as a new question with
  `state` `decided`: 2 to 4 options with none recommended, and `decision` with the chosen
  option, a reason with the source that settled it, the run and the time, as qory's
  `questions.schema.json` defines. A run that learns more withdraws the decided question,
  which keeps `decision`, and decides again in a new one. A member changes a decision by
  answering the question. `checking-questions` and `questions-reviewer` flag a decision on a
  point that a person must answer, a reason with no source, fewer than 2 options, and a
  decision that changes or contradicts an answer. The decision record lists no "Other
  ways:": its item "Question:" has the id of the question whose options are the ways
  considered, and a member's answer on a decided question changes that decision. Every open
  choice of how to build differs in cost, so `writing-decisions` decides a difference in
  cost unless only a person can accept that cost. The core questions texts name "the draft
  that the questions rest on" in place of the proposal. `modules/software-factory/testdata/`
  has a decided question, `q6`, that `decision-record.md` cites.
- One script, `checks.cjs` beside `versions.cjs`, checks what needs no judgment in the
  drafts of Explore and Shape, so a model's prose no longer decides it and a run cannot skip
  it. The session runs `checks.cjs check <type> <file>...` on each draft before each start
  of a reviewer, passes the output under "Checks:", and runs it again before each push,
  where a finding goes back to the writer. `reviewing-drafts` turns each line into a finding
  marked `writer`, and `direction` only where the checking skill marks the rule so, as for
  the points and images of a proposed solution. Each checking skill lists for its reviewer
  what the script checks, and a reviewer with no "Checks:" checks those rules too. The
  checks: the sections and form of each draft; the limits of 450 words, a summary of 1 to 3
  sentences, 3 points per part, a criterion of 1 sentence and 25 words, 8 steps and 12
  scenarios, a `question` of 1 sentence and 1 to 500 characters, a `title` of 1 to 200, an
  `explanation` of 1 to 2000 and a `context` of 1 to 20000 characters, 120 words of a new
  question's `context`, 2 sentences of a new `explanation` and 80 words of a new reply; each
  id once, and one scenario per title; the ids of criteria, decisions and scenarios against
  the newest version; a decided question's id; the states and decisions of the questions, by
  Qory Apiary's rules for a push; the ids that a draft cites; the proposal's sources against
  `sources.json`; and the refused and control characters, links, `.qory/repositories` and
  paths of the machine the run is on. A reviewer still judges that no criterion is
  renumbered, because that needs judgment. `checks.cjs report <agent> <file>` checks each
  agent's report: its last word, its lists and its `Blocked:` line.
  `checks.cjs starts <run> <name> <limit>` counts the starts of each reviewer and each Shape
  follow per run in the artifact folder, so a lost session loses no start. `<run>` is the
  run's `run.id`, or `local` with no `run.id`: then the session runs `checks.cjs begin` once
  before its first `starts`, which makes a new key, so a lost session counts from 0 again. A
  small workflow's reviewer counts under `<workflow>-<n>-<reviewer>`, such as
  `write-requirements-1-questions-reviewer`, where `<n>` is the number of the follow. After
  a check before a push finds something, or qory's checks refuse a push, the writer changes
  only the lines that the findings quote or name, and adds a section that a finding names as
  missing. The check must pass before the push, also after the reviewer's last start. When
  the script exits with 2 or 3, or cannot run, the run ends with `escalate`: a check that
  cannot run never passes. `checks.cjs push <type> <file>...` is the form for qory's
  `push_checks`. `core` declares it for `questions` and `review-comments`, and
  `software-factory` for its five types, in `qory-module.yaml`, so qory runs the check on
  each push of a walled run, before the push reaches the run API. The settings allow
  `checks.cjs` with one rule, and `scripts/checks.test.js` breaks each rule in a copy of the
  testdata and watches the check fail. `8c3df7a` is the first qory commit that reads
  `push_checks`.
- The demo reviewer gives a failed step that fits the classes `product` and `script` the class
  `product`, and its cause names the action and the frames. Before, it gave `script`, so a
  defect of the product could get its demo script changed until the film passed.
- After a return of Verify for which only demo scripts were at fault, Build corrects the scripts
  and leaves the open non-blocking findings. `demo check` prints "Fix no finding left unfixed:
  only a demo script was at fault." Before, the session could fix such a finding, and the new
  commit needed a review of the whole change and new demo evidence for every scenario.
- `review-implementation` starts no reviewer when Build only corrected demo scripts since the
  review that passed: `built` records `passed`. The commit, the acceptance criteria, the lock,
  the build plan, the feedback, the mockup and the spec must be those of that review. A
  developer may have disputed the failed demo that the corrected script answers. Before, a
  wrong demo script started every reviewer over the whole change again. With a qory that refuses
  the verdict, the reviewers start as before.
- `implement-plan` writes no new pull request and no build report when it only corrected demo
  scripts and the newest pull request has the same head commit. Before, it wrote both again for
  a change that was the same.

### Removed

- The tool guard no longer reads `qory.review` of `inputs.json`, which qory does not write. The
  main agent of a hook's session writes its report by `qory.hook_session`, as before.
- The description of a pull request says only what changed and why, on both tracks (1351 (a)).
  It no longer lists what was left out, the known limits, the checks that did not run, or the
  files of the sensitive areas. The Verify page and a comment on the pull request show the
  sensitive areas and what to look at before the merge.
- `not_verified` of the verification: `matrix` no longer writes it, and the schema has no
  such member.

- The setting `install_command` of `harness.extensions.software-factory`: `commands.install`
  of `qory.yaml` takes its place. The module rows of the kinds `lint`, `types`, `build`,
  `full` and `install`: the `pnpm` and `typescript` modules have no `check-commands.json`,
  `nextjs` offers only `serve`, and `vitest` only `targeted`. `check_commands` keeps only
  `targeted` and `serve`, and `checks.cjs commands` prints only their lines (1247 (a)).
- The step limit of an agent that writes files (1254 (a)). The session's time limit and the
  end check stay.
- The run of the tool guard before a tool that it does not read. Its `PreToolUse` hook now
  matches `Write`, `Edit`, `MultiEdit`, `NotebookEdit`, `Bash`, `Agent` and `Task` on Claude
  Code, and `apply_patch`, `Bash` and `spawn_agent` on Codex.

- Guards and limits that no run needed: the tool guard's rules for review, reviewer and hook
  sessions, `verification.json` and `.reports/matrix-record.json`; the
  glob, brace, `~` and link reading of the guard of `.reports/`; and the ledger's caps on
  rows, escalations, replays, `--attempt` and `--pushed`.
- Checks of prose that no program reads: of a spec, its sections, `Rule`, `Today`, `After`
  tables, Mermaid blocks, version ranges and the place of `Mockup screen:`; of a decision
  record, its sections, items, ids, `Rests on:` and `Question:` lines, and the count and
  place of its diagrams; of demo scenarios, their sections, starting state, links and the
  place of the Evidence line; of a walkthrough, its code blocks and the place of a diagram;
  of a verification, its quotes and the form of a demo's evidence; of a proposal,
  `## Sources` against `sources.json` and the destination lines; "new file" in a build
  plan; and `report --returned`. The checks of what a program reads stay.
- The limits of 7 acceptance criteria in a spec and of 7 changes in a build plan, with their
  questions: Shape asks no more to split a work item because of a number, and Build makes
  every change that the approved criteria need. An old question on either number stays valid,
  answered or open.
- The reason `plan-limit` of an escalation in the build ledger, which nothing wrote.

### Fixed

- In a session on a member's computer, the skills now say what to do when "done" returns a red
  full suite after the last step: start a new agent of the kind that builds the steps, run the
  red tests, and call "done" again.
- A main session waits for an agent up to 10 minutes at a time. Before, a session on Codex waited
  10 seconds at a time, and each wait cost a model request.
- In Verify, a failed check of the change request makes a criterion "not met" only when the
  criterion states that the checks pass, or when the job of the check is a part of the criterion
  that cannot run in Verify, such as an image build. For a criterion that states what a command
  does, such as an install that succeeds, the agent now runs that command in a copy of the work
  and takes its result, with any package manager. Before, the tool guard refused such a command,
  and the work went back to Build for a check that failed for another reason.
- On Codex, a reviewer can write its report when the path starts with `../`, such as
  `../home/agent/review-reports-2/code-reviewer.json` from the checkout. The same holds for each
  report file of an agent outside the checkout. Before, the tool guard refused the path with
  "Write only your report file", although it was the right file, and the review had no report.
- A run no longer stops the first time a command of its checks script is refused or has wrong
  arguments: it runs the command once more, exactly as its skills write it. The skills also no
  longer say `step end <step> done` "for the path of the review file", which read as a path to
  add to the command.
- On the Fast track, a run that writes a wrong acceptance check again gets the file of the locked
  check and the whole reason: `changes` prints "Locked check of ac-3: <file>" and a line "Why:".
  The writer also gets the developer's report, in the file of a line "Report:". When it changes
  another file, the session takes the change back with `git stash` and starts the writer again.
  Before, the reason was cut at 200 characters, the writer could change the wrong file, and the
  run stopped.
- A version update writes its lockfile again before its checks run. When the proposal lists a
  file with the id of the run's target, such as `tg_8k2m4n6p8q0r2s4t: package.json`, the
  developer now gets the role note of the package manager too. Before, that note was left out,
  the install failed on the old lockfile, and the run took the change back.
- On the Fast track, a locked acceptance check that is itself wrong is written again without a
  person. An example is a check that passed on the start commit and cannot read the lockfile
  that a new version writes. The developer reports `Blocked: the check of <ac-N> is wrong:
  <why>`, and Build starts again: `write-acceptance-checks` writes that check again, then the
  change is made again with it. Before, the run took the change back and ended with "The project's
  tests failed with the new versions." This holds for the kinds with tests.
  - `review-fast-track` has the return key `{stage: st_6ns22c4pav, limit: 2}`. It runs `checks.cjs
    go-back` before its reviewer, which records `changes-requested` with the points "The
    acceptance checks must be written again." and "The check of AC-3, "…", is wrong: <why>."
  - `scope checks` takes a changed file of a check in the newest lock. Every other file at the
    base stays refused, with "… is at the base: a check of the fast track is a new file or a
    locked one."
- On the Fast track, a run can write a locked acceptance check again. `scope checks`, `prove`,
  `report-build --fast` and the end check read the newest lock from the store. Before, they looked
  for it in the start artifacts, which have only approved versions, so the run stopped with "… is
  at the base: a check of the fast track is a new file or a locked one." `scope --plan`, qory's
  check before the push, reaches no store: it takes a file that the work branch added.
- On Codex, an agent can update its report file with a patch, write it in one patch with other
  files that it may write, and name it by a relative path. Before, the tool guard took only a
  patch that added the report alone by its absolute path, and refused the others with "Write only
  your own report file".
- A run no longer ends at the first `blocked` report of its questions writer: the questions
  writer starts once more with the cause. Before, a run stopped with "The run pushed the
  acceptance lock, but not its questions or replies." although the questions were written.
- On the Fast track, Build no longer stops when the approved proposal lists only existing files
  as the test files of its test command. A new check goes beside a listed file, with the same
  ending, such as `tests/export-header.test.ts` beside `tests/export.test.ts`. Explore now
  writes a pattern there, such as `tests/*.test.ts`. Before, no path for a new check fitted,
  and Write acceptance checks stopped with a fault.
- On Claude Code, agents can read and edit `.env.example`, `.env.sample`, `.env.template` and
  `.env.dist`, in each folder. `.env` and every other `.env.*` stay denied. Before, these four
  were denied too, and Build stopped at a change to `.env.example`.
- A result file of the tests that the project does not ignore, such as `junit.xml`, no longer
  stops a build. The check that runs the tests removes the file that it made, and a step does not
  count one that is left. A file that the project tracks, or that was there before, stays, and
  the end check asks to commit or remove it when it is in no commit. The results of each run
  stay beside its log in `.reports/runs/`, and a red check names the file: "Read the test
  results in .reports/runs/<id>-0.result."
- The reviewers of Build and Verify get the name of each picture of the changed pages. Before,
  they got only its folder, which they cannot list.
- Explore proposes the Fast track also in a run with no target: the full test suite is the
  `test` command in the `qory.yaml` of the folder whose files change. Before, it found no test
  suite there and proposed Standard.
- Explore pushes a proposal whose last review has findings: the writers fix them in one more
  start, and what only a person can settle becomes an open question. Before, a finding against
  the person's words ended the run with "The run could not settle its review findings, so it
  pushed no proposal."
- The review of a proposal no longer asks for internal checks that the ticket names, such as
  lint, a build or passing tests. Before, each one that the proposal left out was a finding.
- The section `## Guardrails` of each agent lists every file that a run asks of it: its report,
  and for the proposal writer `acceptance-criteria.json` when its proposal takes the fast track.
  No agent's guardrails forbid the shell commands that read files, the one way to read a file
  on Codex. Before, an agent that followed its guardrails to the letter stopped as blocked,
  and the run ended.
- Resolve conflicts no longer stops when no touched file has a test and the run has no
  acceptance lock, as with no acceptance criteria. It runs only the checks of the build plan.
  Before, it also ran the locked checks, found no lock, and stopped although the tests were
  green.
- On Codex, the tool guard also reads the start of an agent when the tool's namespace stands
  before its name, such as `collaborationspawn_agent` with newer models. Before, an agent with a
  `writes` key could start another agent there.
- Every agent starts without the history of the main session when the runtime offers that, and
  sessions and agents wait for the end of a command that still runs when its call returns.
  Before, on Codex, a reviewer could read what the session had concluded, and a session or an
  agent could go on or start a check again while it still ran.
- Resolve conflicts takes each merge back when the project's install command fails. Before,
  qory pushed the merge with no test run.
- When a criterion that a demo shows changes, or is removed, the other demo scenarios follow:
  the scenario writer also changes each intro, starting state, step and result that the change
  makes wrong, and nothing else there. This happens for a person's feedback, and in
  `plan-implementation` for each such criterion that changed since the newest lock, with no
  question. A changed starting state alone now also gets a new demo script. Before, only the
  scenario of the criterion changed, so Build got demos that contradict each other, and Verify
  sent the work item back.
- A member who answers questions about two criteria gets both changes in one run. Before, the
  version with the first change closed the second answer, so the run was refused, and so was
  each later run. An answer now lets a run change its criterion until a version is linked to
  the answer or a person approves the criteria. A run that was stopped that way goes on in the
  next run of `analyze-feedback`, with no new question.
- A picture of `film pages` shows an open drawer or menu on a page that fits the window. Before,
  the picture made the page 1 px wide for a moment, and a page that closes such a part on a
  narrow screen could close it first.
- The checks of a change see a submodule that moved to another commit also when its `ignore`
  setting, in `.gitmodules` or in the git config, is `all`. The scope check, `freeze`, the scan
  for keys, the proof of the fast track, the diff and the file list of the reviewers include
  it. Before, they missed it, so a push could move such a submodule outside the scope.
- The last write of what to look at before a person accepts the work repairs a true sentence
  that is hard to read. The reviewer writes the whole new sentence, the writer puts it in place
  word for word, and the run checks that it is there. When it is not, the run stores no
  sentences, and still stores the walkthrough. Before, the last write could only remove
  sentences, so the hard one stayed.
- Shape gets the criterion that a technical decision needs, with no question to the member and
  no stop. When `record-technical-decisions` decides what the product does for its users and no
  criterion covers it, `write-specification` follows `write-requirements` with that change, then
  the decisions again, within the limits on follows. Before, the run asked the member for the
  criterion, stopped, or recorded the decision with no criterion, and Build and its review never
  learned of it. A word of a person to change no criterion keeps the stored ones, and no longer
  stops the new one. Alone, `record-technical-decisions` asks as before.
- The reviews of Build and of the verification read long pictures. The new verb
  `checks.cjs pictures <folder>` cuts each picture higher than 2,000 px into parts of its full
  width, from top to bottom, and `checks.cjs evidence` lists the parts too. The stored pictures
  stay whole. Before, a picture of a long page reached the reviewer so narrow, 64 px for a page
  360 px wide, that it could not judge the page.
- A step of Build no longer leaves out a part that a criterion, a point, an answer or a decision
  asks for: the developer builds it, or reports the change that the build plan needs. The
  acceptance review reads the parts that the steps left out and the points of feedback, also
  those of this Build, and a part that a criterion, a rule of the spec or a member's point asks
  for is a blocking finding.
- The build report reads an item of the list `Left out:` that goes on on indented lines. Before,
  one such item made the whole list unreadable, and the report showed none of it.
- A point of the last run that only needs another run is planned at the start of the next one,
  beside the other work. `checks.cjs fixes` now prints the points of an `escalate` verdict too,
  but none that waits for a person and none of an escalation that a member accepted, and Shape
  gives them to its planner. Before, such a point came back only when a review of the next run
  found it again. The workflows of Verify, which do all their work again, run no `fixes`.
- On the standard track, the title and description of the pull request give a value as a
  member's comment changed it. Before, they gave the value of the build plan.
- In a step of Build, `run targeted` tries once to compare its skipped tests with the start
  commit. After a time-out, or when the app of that commit did not start, no other comparison
  starts there in the run; after a red result, none of the same command. The finding then lists
  the files, and the step can end when the report gives the reason of each skip that the work
  did not add. Before, each call tried again, which could take minutes each time, and the
  finding left only two ways: remove a skip of another person, or fail the step. A skip that
  the start commit does not have, one in a new file that the result file names and one of a
  locked check stay red.
  `fix-failed-checks` and `resolve-conflicts` compare again at each call, as before.
- When Build changes an acceptance check again, the person is told of the newer change too:
  a record from before the check's last change no longer counts. Before, the first record
  covered each later change. A later lock that keeps the check needs no record, so no change
  is told twice.
- The checks take a JSON draft, such as `questions.json`, `review-comments.json` or
  `acceptance-criteria.json`, of up to 1 MiB, as Qory Apiary does. Before, a run stopped once
  its questions passed 256 KB. A Markdown draft still has at most 256 KB.
- A change of words on a screen no longer opens the technical decision record, and under
  Shape the run looks only at the choices that the reason of the run or a change since the
  record concerns. A reviewer of a later version of a document reports no problem that the
  version from before the run already has, unless it breaks a person's words, or the reason of
  the run, a point of a stop or a change since concerns it. The reviews of a build plan, of
  acceptance checks and of a change stay as they were.
- A reader searches a packed page of a mockup and does not read it whole.
- In a run that only reads, the tool guard no longer pulls the acceptance lock before each
  command. The checkout is mounted read-only there, so no call can change a locked file, and
  the cache of the lock could not be written.
- The tool guard no longer refuses a call for text that no shell runs: a pattern in quotes in a
  `grep` over `*.md`, a quoted folder name before a `*`, `<\/` in a `sed` script, `$?` in double
  quotes, a file that `cat` writes after a `cd`, and the program of `node -` or `python3 -` in a
  here-document with a quoted end word. A locked file or `.qory/build/` in such a program still
  denies the call.
- The questions, the replies to review comments and the sorted feedback are edited in a copy of
  the newest version, made right before the first start of their writer. Before, the writer
  typed the whole file again for a few changed lines. An unchanged copy is not pushed. The
  criteria and the demo scenarios that a person's feedback changes are copied for each group.
- In a run of `write-acceptance-checks`, the run copies the newest questions with
  `versions.cjs copy questions <N>`, which qory now allows there. Before, the questions
  writer copied the file itself, and a long file could lose questions.
- After a member's answer or comment, the questions and the review comments are stored on one
  line, of which an agent reads only the start. `versions.cjs copy` now writes such a file
  with line breaks, and `compare` and the end check compare JSON files by their value.
- No agent reads `index.json` whole. `run-artifacts` has the patterns that find its facts by
  search. Before, a read cut a long index, and the types after the cut were missing.
- The questions reviewer reads the new, the changed and the open questions whole, and each
  answer by search, and no earlier version. `versions.cjs compare questions` prints the ids
  on the lines "New questions:" and "Changed questions:".
- A problem that only Qory can fix no longer reaches a member as a decision. When the checks
  script exits with 2 or 3, cannot run or is refused, a workflow stops the run with
  `fault.json` in place of a point. So do the ends of the workflow skills that a member can
  do nothing about, such as a build report that differs from the records of the run, a draft
  that still breaks its format rules in the last round, or a red lint or build check of a
  Fast track change. A review session has no outbox folder: it writes no `points.json` and
  no report and sends no verdict, so qory stops the run. At its third failed end check, it
  also removes the reports of the reviewers. This needs a qory that stops the run for a
  missing report.
- When the change makes the app end while the locked checks run, Verify sends the work back to
  Build with the cause, and no longer stops as a fault of the run. Each criterion with a check
  that the end of the app stopped is not met, with "The app stopped during the checks.", in
  the first and the second run. A check that passed before keeps its result. `film result`
  of a scenario that had not started or had no result when the app ended is a setup fault. A
  scenario that failed while the app ended keeps its step and its reason, and its cause for
  Build also names the end of the app. This needs a qory that writes `ended` to
  `start.json`; with another, nothing changes.
- An agent can call `checks.cjs` by a variable of one letter that the same command sets, as in
  `S=<folder>; $S/checks.cjs report ...; echo "exit=$?"`. Before, the guard denied the call when
  it named `.reports/`, and told the agent to use `cat` or `jq`. The deny of a `checks.cjs`
  that the guard does not know now says how to call it. A command that names `.reports/`, calls
  `checks.cjs` and can set `PATH`, `HOME`, `QORY_HARNESS_HOME` or `NODE_OPTIONS` is denied, as
  these decide which file and which `node` run.
- `record-demos` counts the starts of `demo-reviewer` per scenario, as
  `record-demos-<id>-demo-reviewer`, such as `record-demos-scenario-2-demo-reviewer`. Before,
  the name was `record-demos-<N>-demo-reviewer`, with `<N>` as the scenario's number. The
  session could read it as the run's number: then all scenarios shared 2 starts, and the run
  stopped before it reviewed each one. Three other names now have an example with their
  number: the plan reviewer in `implement-plan`, the check reviewer in
  `write-acceptance-checks`, and a reviewer in a second follow of a workflow.
- `record-demos` stops the run when a review of a demo ends `blocked` or no start of
  `demo-reviewer` is left, with the line "The review of the demo of "<title>" did not finish:
  <the cause>." in `fault.json`, and records no verdict. It stops the same way when the run
  has no id, or when it cannot withdraw, read or record evidence. The next run films and
  reviews all scenarios again. Before, the run could end with `changes-requested`, which
  returned the work item to Build with nothing to repair there.
- `demo-reviewer` gives a step whose frames show another screen than the one it needs
  `failed`. Before, such a step of a completed run was `not-reached`, and `film record`
  refused the report each time.
- The action `scroll` of a demo script passes only when the page leaves the element where the
  scroll put it. It scrolls again within its time when the element moved more than a quarter of
  the window, moved out of a window that had it whole, or moved at all because the page changed
  the vertical scroll position that the scroll set. When the page moves the element each time,
  the action fails with "the page kept moving the element of the target for 5 s".
  Before, an app that holds the page at its top for a moment after a change of the route undid
  the scroll, the action passed, and the text stayed cut off.
- `demo run` and `preflight` use the window of the film, 1280 x 720 px. Before, theirs was 80 px
  higher, so Build passed a demo whose text the film cut off.
- `matrix` gives the whole finding of a failed demo, up to 2,000 characters, and a path in it
  without the folder of the machine, such as `/workspace/`. Before, it cut the finding at 200
  characters, in the middle of a sentence.
- The reviewer of a verification finds the demo evidence. `checks.cjs evidence` prints, for each
  demo scenario, the path in the pulled artifact folder of its newest evidence that counts, by
  Record demos and of the commit of the review, or that there is none. `review-verification`
  gives these lines to `verification-reviewer`. Before, it looked in `qory.start_artifacts`,
  which never has the evidence of the running Verify, so it stopped with no report and the work
  item went back to Build.
- `scripting-demos` counts the later reviews of a demo script per scenario, as
  `implement-plan-<id>-check-reviewer`, and `plan-implementation` counts the review of a
  scenario that the end check asks to write again as
  `plan-implementation-<id>-scenario-reviewer`. Before, all scenarios shared 2 starts, so the
  third such review ended the step as failed.
- `fix-failed-checks` no longer ends with "<Check> fails, but the run could not run it." when
  every command of the failed job passed: the point is then "<Check> fails, but passed when
  the run ran it." A job with a command that the run has no call for, such as a deploy, keeps
  the first point, unless another command fails: the developer then fixes that one. A command
  that stops at its time limit starts no developer. Before, one rule started the developer and
  another one ended the check.
- A demo script, a film and a sign-in no longer fail because the app still loads. The time in
  which the page waits for the app counts neither for a wait of a step nor for the 120 s of
  the start and the sign-in, up to 240 s for one action. An `open` has 240 s, not 120 s. Of
  a call that a page repeats, only the first one counts, and of a stream only the time to its
  first answer. Before, the first load of each page on a dev server used up the waits, and
  each such run took one of the five tries of the demo author.
- A click and a type of a demo script and of a sign-in wait until the page has loaded, and
  until nothing covers their target. A target that stays covered fails the step, with what
  covers it. Before, a click could come before the script of the page listened, or hit what
  was above the target, and the step still passed.
- A failed action of a demo script names the request that the app had not answered. The line
  leaves out a text of the page and an address that contain the value of a variable.
- The frame of a film just before a click shows the page after it has loaded.
- `preflight`, `demo run` and `film` may take their whole time, 570 s and for a film 535 s,
  for any script. Before, a script with short waits was stopped earlier, also while the app
  was loading. When the app was loading for most of a film that ran past its limit, the line
  says to make the app load faster, and the session reports a setup fault. Before, it said to
  shorten the script.
- The tool guard lets `checks.cjs run targeted` run a test file that has the same file name as
  a locked check in another folder. Before, it compared file names, so a developer could not
  run such a new test, and the session ran the whole test suite in its place or left the test
  out.
- When the tool guard denies a command that it cannot read, such as `npx vitest run <file>`,
  its line names `checks.cjs run targeted <file>`, `checks.cjs run locked` and `cat <file>`
  as the forms that pass. Before, it said to run the checks with no file path, which runs the
  whole test suite.
- When the limit stops a failed test that `run targeted` runs again alone, the finding says
  that the limit ran out before the test finished. The result stays red. Before, it said that
  the test failed again when run alone, which the run did not show.
- The end check of a review session asks for no record of a changed check or of a criterion
  that was already met, because the session may not write one. Before, the check failed three
  times after a clean review, and in the last round of Build the run ended with `escalate`.
- In a round where the branch can have Build's commits, `step end checks done` takes the
  result that a kept check already has, also when a finding or a point names its criterion.
  A check with no earlier result is still refused, and where checks can run, such a check
  still needs a new run. Before, the step asked for a run that `run locked` does not do
  there, so the run stopped.
- The skills write `checks.cjs end` with a `/` after the folder, as qory's rule for a session
  that writes the locked checks has it. They call the JSON file of a reviewer its review file,
  and `checks.cjs report` runs only on the text report. Before, a session typed two commands
  that qory denied: the end check without the `/`, and `report` on the JSON.
- When `lock` keeps the stored acceptance lock, `write-acceptance-checks` ends the step
  `checks` with `--pushed` and the version that it kept. Before, it left out `--pushed`, a
  form that qory denies in this session, so the run could not end the step.
- Each step of a film, and of a scenario with pictures, ends 1 s after its last action, so
  the last picture of the step shows its result. These seconds count in the 415 s of waits
  of a demo script. Before, a step ended as soon as its last action returned, and its
  picture could miss what the action did.
- A click and a type of a demo script and of a sign-in reach their target on a page with
  smooth scrolling, on a page that scrolls by itself after its load, and in a panel that
  slides in. The action goes once the target stands still in the window, and fails with the
  reason when it does not in the time of the action. Before, the click took the place that
  the target had while it moved, missed it, and passed.
- After more than one Build run, the walkthrough covers the whole change of the work branch.
  `files` lists the change from `qory.branch_base` to HEAD for every work item, and reads no
  `pull-request`, so a merge of the base adds no file of the base. With no `branch_base`, it
  writes no list. Before, the list started at the last Build run, so the walkthrough and its
  review left out the files of the earlier ones.
- A failed walkthrough no longer stops Verify, which stores its result before the walkthrough
  starts. The writer and the reviewer of the walkthrough get the path of their report file. The
  end check finds nothing on a missing report of these two agents, or on a draft of the
  walkthrough that breaks its rules: the type has the new mark `optional`, with its agents.
  The run still ends with "The walkthrough was not stored: <reason>.", and a walkthrough that
  breaks its rules is still not stored. Before, such a run could end as a fault of Qory.
- Build builds a planned change again when the commit of its done step is not on the branch,
  such as after a refused push. `checks.cjs resume` prints `Built: d-1, d-2.` and, for such
  steps, `Not on the branch: d-3.`, and `implement-plan` and `review-implementation` read the
  line `Built:`. When the branch already has the files under another commit, the step ends done
  with no new commit. Before, both skills read only the state in the build ledger, so the next
  round left the lost changes out. A point of feedback whose fix is not on the branch is open
  again in the same way: `feedback points` prints it. On the fast track, `film pages --way
  start` prints `Way: build` for such a change. The build report and the text of the pull
  request list no such change as done.
- A reviewer's open blocking finding on a locked check starts the check writer in a run.
  `changes` reads `open-findings.json` in the run's inputs folder, where qory writes it. Before,
  it looked in the harness home, found no file, and printed "No criterion changed since". The
  end check of `build-report.md` reads the same folder: before, the end hook found no round in
  the home, and asked to write `## Review rounds` and `## Counts` again. In
  `plan-implementation`, such a finding alone starts no planner, and after a go-back it limits
  no row of the plan. The check writer and the check reviewer get the finding's problem and
  proof with it.
- `lock` works on a work item with older versions of the lock: it reads the newest
  `acceptance-lock` alone, the one version that `qory artifact pull` fetches. Before, it took
  each kept check as new when the artifact folder lacked an older version, so "Commands to lock
  again: app start." asked for a check review and the run ended for a person; with a changed
  check, `lock` asked for the pull of each older version. When the newest version is missing,
  `lock` stops with its pull.
- In Verify, the app of the locked checks starts with its packages installed. When
  `qory.yaml` has `commands.install`, `start.command` of the step manifest runs it before the
  serve command, and `start.minutes` is the full-suite limit. Before, qory started
  the app in a fresh copy with no install, so an app such as `npm start` never started, and
  no check ran. The next round of Build locks an older lock again: `changes` lists it as
  "Commands to lock again: app start.", and the checks stay as they are. The push of a lock
  made again and `end --offline` also accept the image resolver of `start`. Before, both
  failed, because they ran `git ls-tree` in a folder that is no checkout.
- An open point about a locked acceptance check starts the check writer, also when it names the
  file of the check and no criterion: a blocking finding, a `run_again` point, and a fix point of
  a person's feedback, such as from the comment "The export test hardcodes the version".
  `changes` and `step begin checks` read the id of the criterion, or the path of the check in the
  newest `acceptance-lock`, outside double quotes, and `sorting-feedback` puts that path in the
  `change` of the point. Before, no writer started for a person's comment, and the developer of
  the step `fix:p<N>`, who may change no locked file, could not end it. When the check still has
  the problem, that developer reports `Blocked: needs the acceptance checks written again`, as
  for a blocking review finding. The check review reports a check that follows a point which
  weakens what the criterion asks.
- `run`, `preflight`, `demo run` and `film pages` put back a tracked file that changed during the
  check, such as `AGENTS.md`, to which a dev server adds a block. They print "Leave this file as
  it is: it changed during this check and was put back." and keep the changed content in
  `.reports/runs/<id>-changed/`. A file that was changed before the check, or that is in the
  Files of the running step, stays, and the line "Look at this file: it changed during this
  check." names it. On the fast track, `film pages` keeps its own restore, with the line
  "Restored <n> paths that the app changed: <paths>." and no copy of the changed content.
  Before, the change stayed, and `freeze` refused the step.
- `run locked` names the fix for a locked file that changes during the call: "Fix the code that
  changes "<file>" during the check." Before, it asked to restore the file, which `run locked`
  now puts back itself, except a file in the Files of the running step, such as a check file in
  the step `checks`.
- `run targeted` no longer goes red for a test that was skipped before the work. After a run
  with skipped tests, it runs their files once more in a copy of the start commit. For each test
  that is skipped there too, it prints "Name these files in your report: 31 tests are skipped,
  as on the start commit." and the files. A run in which every test is such a test ends with
  "not run, 31 tests skipped on the start commit too." and has the state `none`, not green. A
  test that the work skips, adds as skipped or renames stays red, and so does every skipped test
  of a locked check, a probe and the step `checks`. When the start commit gives no answer, the
  finding says that the skipped tests could not be compared. After a merge of the base, the
  comparison is with the head of that base when the start commit is in its history. In a session
  with no step, as of `resolve-conflicts` and `fix-failed-checks`, it is with the commit where
  the branch left its base, or in a merge of the base with conflicts, with the head of that
  base. Before, each skipped test made the run red.
- `run targeted` that is stopped at its time limit asks for fewer files first: "Give run
  targeted fewer files, or raise command_limits_minutes.targeted_checks in qory.yaml." It
  then lists the files whose tests all passed before the stop, under "Leave out these files:
  each test passed before the stop." Two new members of a `targeted` row of
  `check-commands.json` say how a tool shows them. With `unrun_listed`, which `playwright` has,
  the stop sends `SIGINT` first and waits up to 5 seconds for the result file, which lists the
  tests that did not run as skipped. With `passed_file`, which `vitest` has, a pattern matches
  the line that the tool prints for such a file. For a tool with neither, it lists none.
  Before, the first line said to make the command faster. A run of one file still says so.
- `run targeted`, `run locked`, `run lint`, `run types` and `run build` exit 0 when the
  workflow expects that they run nothing, because Verify runs the locked checks first. Their
  last line is "Ran no check, so nothing passed or failed.", and they write no record. Before,
  they exited 3, so the run page showed a failed step. A workflow with no name, and `probe`,
  `preflight`, `demo run` and `film`, still exit 3.
- A criterion needs no record of a changed check when only the tests of other criteria changed
  in the check file that they share. The end check compared the hash of the file, so the run
  told a member of a change that nobody had made. It compares the tests whose title starts
  with the id of the criterion, and the shared code of the file. When it cannot tell, such as
  after a change of a helper, it still asks for the record. A change of a comment outside a
  test counts only without the parser packages, or when the comment is a directive.
  Another check file that changed counts only when the shared file names it.
- The proof of the kind "a comment" of the fast track refuses a changed `@vitest-environment`
  or `@jest-environment`, which it passed as a comment although it changes how the tests run.
- `check questions` finds a changed check and a criterion already met that have no record, so
  the session records them before the review. Before, only the end check did, after the
  verdict.
- The fast track takes the picture of each criterion with the check `Demo` or `Person` that
  has none on the current commit, also when no screen rule matches a changed file or when the
  change is already there. `film pages --due` alone decides what to film, also for a changed
  screen with no such criterion: its line "Pages:" lists the pages, or says none and why. With
  only a picture missing, Build starts no developer. Build also films again when a review
  found that a picture does not show its criterion. `film pages --way start` and `--way end`
  print the way that the session takes, so that the agent does not weigh the records. When an
  earlier run took no picture and its criterion is still open, a developer runs again, who
  can correct the address of the page.
- `film pages` takes the whole page, with the images that load only when they come near the
  window. Before, a text below the first 720 px was on no picture, and such an image was blank.
  A page that answers with a status of 400 or more gets no picture, and the line of `film
  pages` names it and its status.
- A page has 120 s to answer and load in `film pages`, `film`, `demo run` and `preflight`, so
  that a dev server can build it on its first request. Before, a page that took more than
  10 s to answer failed the call. A sign-in still shares 120 s with the start of the app.
- The review of a verification can finish when no criterion has the check `Tests`. `matrix
  --tests` tells the two reviewers so, and they need no lock and no step results.
- `lock` no longer refuses an `observed` line of `acceptance-lock.json` with more than 300
  characters: it cuts the line, and the review of the checks still counts. `step end checks`
  finds each other fault in the form of a check before each review. Before, `lock` found both
  only after the last review, and the checks of the round could be lost.
- The tool guard lets a read-only command run whatever text its quotes contain, unless the
  shell expands it, such as `grep -E "a|b; c" <locked file>`. Before, it cut the command
  inside the quotes and denied it. It also lets `checks.cjs run targeted` take the path of a
  locked file, and an agent edit the report file that it may write. In a `find`, only a `+`
  after `{}` ends an `-exec`, so a `sort -t + -o <locked file>` there is denied.
- The tool guard denies a write into `.step-reports/` of the artifact folder, other than a
  reviewer's write of its step report. Before, the main session and most agents could write
  the report of a reviewer, which `step end` reads.
- The tool guard denies a copy onto a locked file by the name of its folder also with a
  redirect or a comment after it, as in `cp x/a.ts checks/ 2>/dev/null`.
- `feedback points` and `feedback open`, `changes` and `step begin` pull an older version that
  they compare by its number, as the end check does. A plain pull fetches one version of a
  type, so `feedback points` stopped with "Pull the artifacts again." on the criteria before
  the changed ones, however often the session pulled. `feedback open` gave no "Restore of" line
  for an undone change, `changes` dropped a comment on a criterion that a member did not
  change, and a failed step made every check a cause. A pull that fails in `feedback` or
  `changes`, and `check demo-scenarios` on an empty newest version, name the version: "Run
  `qory artifact pull <type> --version <N>`".
- Verify starts the writer of the walkthrough up to 3 times and its reviewer up to 2 times,
  and `workflow-verify-implementation` gives both limits. Before, it gave none, so a run
  took 2 for the writer too, had no start left to remove false claims, and stored no
  walkthrough.
- The guardrails of each read-only agent, such as `walkthrough-reviewer`, allow its report
  file, and `reviewing-drafts` limits "The review file" to the JSON file. Before, the
  guardrails allowed no file, so an agent could refuse to write the report that the session
  asked for. The line that the session gives each agent now also covers an agent that may
  write only other files.
- `checks.cjs lock` keeps no check of a lock whose commit HEAD does not descend from, as
  `checks.cjs changes` and the tool guard count such a lock as none. Before, `changes` gave a
  full run, where every criterion is new, and `lock` refused the new checks with "Restore
  check 2 of acceptance-lock.json as acceptance-lock version 4 has it."
- `checks.cjs files` reads the base and head commits of the pull request from the path of
  their address, as the pull-request schema has them and qory fills them. It read them as
  commit ids, so it stopped with "pull-request version <n> has no full base commit." and
  Verify stored no walkthrough.
- A build whose acceptance lock no longer counts, such as the only lock of a cancelled run,
  goes back to its plan with the point "The acceptance checks must be written again." when the
  approved criteria have a live Tests criterion. `run locked` then exits with 3 and "Write
  the acceptance checks again", and `go-back` and the end check of Review implementation
  read the store too. Before, the build went on with no lock, and Verify stopped before its
  session.
- `findings open` prints the problem and the proof of each finding on indented lines
  `Problem:` and `Proof:` under its line, the problem cut to 500 characters and the proof
  whole. Implement plan passes them to the developer and the debugger with the finding, and
  Fast track to its developer. Before, `findings open` printed no problem or proof, so Build
  did not see what is wrong or why, such as the cause of a criterion that is not met. A
  finding prints whole or not at all, within 200 lines.
- `run targeted`, `probe` and the acceptance lock take a test file whose path has `[ ]`,
  `( )`, a space or `'`, such as `app/[locale]/page.test.tsx`, and put it in the command in
  quotes. Before, they refused such a path, and a failed test in such a file did not run again
  alone. A path that starts with `-` is still refused.
- The Files of a deliverable in the build plan take a folder with `[ ]` or `( )`, such as
  `app/[locale]/page.tsx` or `app/(shop)/`. Before, the plan check refused such a path.
- Each targeted row of a `run targeted` has the whole limit of the targeted checks. Before,
  the rows shared one limit, so a slow row left the rows after it no time to run.
- A read of Qory Apiary through qory, such as `work-item show` or `artifact pull`, waits out
  a restart of Qory Apiary or the gateway. qory sends a read again while they are
  unavailable, for at most 150 s, and the harness stopped it before then: after 5 s for the
  pull of the criteria at the end check, 20 s for `work-item show`, the pulls of the verdict
  at `end` and of a return at `fixes`, and the pulls of the end check, and 100 s for the pull
  of the build ledger and of the lock. Each read now gets 170 s (`QORY_READ_MS` of
  `running-a-workflow/lib/base.cjs`). A time limit that holds reads adds one read's limit
  once. The pulls of the tool guard share 170 s in place of 60 s, and its `PreToolUse` hook
  on Claude Code and Codex ends at 290 s in place of 120 s. The end check ends at 340 s in
  place of 170 s, and the end hook of each runtime at 350 s in place of 180 s. A push of an
  artifact, which reads before it sends, gets 270 s in place of 100 s, and a verdict, which
  qory sends once, keeps 100 s. On Claude Code, a Bash call with no timeout of its own ends
  at 290 s (`BASH_DEFAULT_TIMEOUT_MS`) in place of 120 s.
- When a call of qory fails, the line of `running-a-workflow` quotes the error that qory
  printed, stderr first. This applies to the push and the pull of the build
  ledger, `work-item show` at `step begin --notes`, and the escalate of `end`. Before, the
  line quoted only the first line of the output, which is the title line `🐝 qory`, so it
  read "exited with 1: 🐝 qory." and left out the error. When qory refuses the push of
  `lock`, the findings no longer start with that title line.
- A writer that edits the copy of the newest version rewrites each part whose form breaks a
  rule of `artifact-text` or of its artifact's skill, such as a table of today and after, in
  the form they ask for, with every fact kept. A skill that says to keep every other byte
  keeps the form too. The decision writer and the proposal writer do this as well. The spec
  reviewer's check list has "Each rule is a point of its part, never a row of a table." The
  check list of `artifact-text` no longer requires such a part as the earlier version has
  it. Before, a spec revised after the change to the short form kept its tables in every
  part that no word concerned.
- `freeze` of a deliverable commits a step that deletes a file that an earlier step of the
  same work branch added. The step's Files count as changed when they differ from the commit
  where the step began, by the build ledger, or from `qory.branch_base`. Before, `freeze`
  compared them with `qory.branch_base` alone, saw no change, and refused the step with "it
  changes none of its Files".
- When the planner of `implement-plan` leaves the build plan as it was, or its second start
  still leaves a finding of `check`, the run stops with `fault.json` and "The run could not
  change the build plan for <the step>, so <the step> is not built." Before, the line went to
  a member as a point, though only a change to the harness fixes it. A finding of the plan
  reviewer left after its second start still ends with that line as a point.
- When the tool guard denies an agent's write of another report file, the deny shows the
  agent's name, which starts the name of its report file. In `running-a-workflow`, the
  session names a report by the agent's name, never by its role, such as `developer`.
- The developer deletes a file that the step deletes, with `rm <path>`. Before, it stopped
  with `Blocked: no tool can delete <file>`.
- Every software run has the change command `image`: the `software` stack includes the
  `images` plugin. Remove `images` from `harness.modules` of a `qory.yaml` that extends the
  `software` stack, or the compose stops with "Remove one of the two sources of module
  images."
- When a `run` exits with 3 and "Push a build plan that passes its check.", the developer
  and the debugger report `Blocked: the checks cannot read the build plan`, and the run
  stops with `fault.json` in `implement-plan` and `fix-failed-checks`. Before, they reported
  a change to the build plan, and the run sent it back to the planner.
- When the work moves a tool, such as Playwright, and the binary of its new version, such as
  a browser, is missing, the developer runs the change command, then the check. Before, the
  developer stopped as blocked and did not move the tool.
- The third failed end check writes `fault.json` to the outbox folder in place of points, so
  that the run pauses as a problem in Qory, also after a recorded `passed`, when its findings
  have points, when the workflow's line under `unfinished` applies, and beside a
  `points.json` of the session. Before, the session escalated with those points to a member.
  A session of a workflow under `ends_without_verdict` in a round before the last still ends
  with no verdict first, and a session that recorded another verdict still escalates.
- `preflight` with an outbox folder in `--inputs` writes `fault.json` when the browser or the
  tool of the demo surface is missing or fails, with the fix of each missing part, and the
  session stops the run with "The run stopped at the app check, because <cause>.". Before,
  each part became a point for a member. A sign-in, an app that did not start and a page
  outside the app stay points, since their fix is a workspace variable or a change to the
  repository.
- A start of an agent that fails, a `Blocked:` line of a form that no skill of the workflow
  lists, an input file that cannot be read, a first pull that fails, a push that is still
  refused or a later step that fails stop the run with `fault.json`, as a stop of the checks
  script does, so that the run pauses as a problem in Qory, in each workflow. So do a pull
  of the acceptance criteria that fails, a store that lacks the newest acceptance lock, a
  preflight that exits 3 while demo scripts are written, and a film that lacks a tool.
  Rules of the run or a checks script that cannot load or run stop the run too: the session
  writes `fault.json` to the outbox folder itself, when it has one. A developer or debugger
  that no tool lets make a file of the step reports `Blocked: no tool can <what>`, which
  stops the run. Before, each became a point for a member, some with the fix "Tell the
  person who runs Qory.".
- A project that moves to a newer Playwright gets the Chromium build that the new version
  needs. The module `playwright` sets `fetch` in `qory-module.yaml` to
  `node_modules/.bin/playwright install chromium`. The install of a locked step runs the
  `fetch` commands after the install command, and the verb `command` runs them after an add or
  update that changes the lockfile. The verb `run` runs them once per session, before the
  first check that runs the project's tests. Before, the browser tests failed: the image had
  only the build of the old version.
- The family of a model id drops a prefix of dotted words, so the verification counts
  `us.anthropic.claude-sonnet-4-5` as the family `claude`. Before, the family was
  `us.anthropic.claude`.
- When a member's note lists a criterion of the step in its `criteria` and asks for other
  than what that criterion states, the developer and the debugger change no file and report
  `Blocked: needs a change to criterion <ac-N>: a member's note asks for <what the note
  asks>`, so the run goes back to the plan. The planner changes the criterion to what the
  note asks. When the note differs only from the build plan, they report `Blocked: needs a
  change to the build plan` with the same reason, and the run changes the plan. Implement
  plan passes the notes unchanged. An acceptance check asserts no value that only a
  criterion outside its row states. Before, the run built the approved criterion and the old
  build plan over the note.
- On the fast track, a proposal whose `## Track` has no Fast track change, such as
  "Standard track.", ends the session before any agent starts, with one point that
  `report-build --fast --escalate` writes: "The approved proposal has no Fast track change.".
  Before, the skill had no step for it, and `report-build --fast --escalate` exited 3.
- An acceptance check keeps its build copies and temporary files in the system's temporary
  folder. Before, a check could copy dependencies as hard links under `.qory`, so qory
  committed and pushed nothing.
- A review session writes the lists of the changed files in its reports folder,
  `qory.review_session.reports`, the one folder it may write, and `points.json` in `session/`
  there, since qory reads each `.json` file at the top as a reviewer's report. `check points`,
  the end check and the tool guard read them there. Before, the writes in the artifact folder
  were denied, so the session could not end with its points.
- With no commit since the start commit, the proof of the fast track proves the paths that
  differ between the tree of `qory.branch_base` and the tree of `HEAD`, and `prove` prints
  the first line "The branch already has the change.". A session in step `small-change` with
  no open finding counts a pass as done. Before, a run again of a fast-track change that an
  earlier run had pushed ended with "the run changed nothing".
- A reviewer of questions raises no finding on the question, options or context of a
  question that stays answered or stays decided: the writer may not change them, so such a
  finding stopped the run.
- A build whose checkout lacks the commit of the acceptance lock goes back to its plan with
  the point "The acceptance checks must be written again.": `go-back` reads the line `Blocked:
  needs the acceptance checks written again` or the line `Write the acceptance checks again:`
  of `run locked` in the failed step. Before, `go-back` read neither line, said "Go on", and
  every run of Implement plan stopped at `run locked` again.
- Implement plan records no verdict when the acceptance checks were lost: it ends the step
  failed and leaves the point to `go-back` of the review. Before, it recorded
  `changes-requested`, which qory refuses for a workflow that does not judge.
- `checks.cjs check questions` no longer refuses a question stored earlier with no `about`
  when it is asked again.
- `checks.cjs resume` goes through in a working folder with no git checkout, such as the
  empty folder of a review session, and records no head for it. Before, it exited 3, so the
  review session started no reviewer.
- The stash that sets aside the changes of a failed step excludes `.qory` with
  `':!/[.]qory/*'`. Before, it excluded `':!/.qory'`, and where git ignores `/.qory` the
  stash exited 1 and left the changes in the checkout.
- The Playwright docs no longer say that a failed test of a `targeted` run never runs
  again alone: `run targeted` takes its file from the `classname` and runs it.
- A hook's reviewer reviews the work in the checkout and reads `previous_findings` from
  `qory.hook_session`, where qory writes it. Before, `judging-findings`, `reviewing-changes`
  and the Verify reviewers named `qory.review`, which qory does not write.
- On the fast track, a session with no commit and no open finding fails with the one cause
  "the run changed nothing". Before, the skill also gave "the session changed no file".
- The point "The feedback ... changes the approved criteria." and the last line "The run
  wrote no text of the change, because ..." no longer claim what a member or qory will do
  next.
- The Add AC-N option of the question about a screen change with no demo proposes the
  criterion alone. Before, it also proposed the steps of the demo, which a member approved
  and no run kept.
- `write-acceptance-checks` reads the approved acceptance criteria, as `changes`, the lock
  and the build plan do. Before, it read the newest version, which may be one that does not
  count.
- `implement-plan` withdraws the demo scripts of the scenarios that the approved demo
  scenarios remove, as `demo check` reads them. Before, it read the newest version, so a
  newer version that does not count could withdraw a script that was then written again.
- A member that a schema forbids, such as `tests` in a `serve` row of `check-commands.json`,
  gets the finding "Remove <member> of <file>." Before, the finding asked to write the member
  in another form, and no form passed.
- The guard of `.reports` reads a shell command as the tool guard reads a write of a locked
  file, with `.reports/` as the target. It denies a command that writes into `.reports/`, and
  one with `.reports` in its text and a program whose writes it cannot read, such as
  `python3 -c` or `sh`. Before, it denied every command that named `.reports` other than
  `checks.cjs` alone, so `checks.cjs ...; ls .reports` was denied, and its deny told the agent
  to write its report with a file write tool. Each deny is one line that names what it found,
  and a write deny points to the file tool.
- `check proposal` no longer refuses the fast track when no fact of the code explorer's
  report names a changed file. The writer makes the call, and the review judges it.
- In a linked checkout, the lines of `.git/info/exclude` that qory lists in `exclude_lines`
  of `.qory/harness-report.json`, such as `/.claude/agents`, no longer stop `scope`,
  `freeze`, `run`, `diff`, `probe` and `revert-attempt`. In a run, and with no such list,
  only `/.qory` and the lines that start with `/.qory/` pass, as before.
- `run-artifacts` defines "Pull" in a skill as `qory artifact pull`, and pulls nothing else
  into the working folder: qory brings it up to date before the session.
- `step end` takes `--inputs <path>`, once, as `step begin` does. Before, a call with it was
  refused.
- `run-artifacts` runs `/qory/qory artifact pull` and, when the shell cannot find that file,
  `qory artifact pull`. Before, it asked to check whether `/qory/qory` exists, a read
  outside the working folder that the session's settings can refuse.
- The tool guard reads `git status`, `log`, `show`, `diff`, `ls-files`, `rev-parse`,
  `blame` and `grep`, after an optional `-C <folder>`, as reads, each with a list of the
  options it allows. Any other option, such as `-c`, `--output`, `--ext-diff`, `--textconv`
  or `grep -O`, a word before `--` that the shell expands, and a variable setting keep git
  opaque. A textconv filter or an external diff that the settings of git name still runs on
  such a read. A read whose output goes to the terminal or to a redirect no longer counts
  when the guard looks for a locked file beside an opaque command, so `git status; cat
  <locked file>` passes. Only a plain call has such reads. In a plain call, the first word
  of each command has only letters, digits and `_ . / + -`, after `$QORY_HARNESS_HOME`,
  and that word is a read the guard knows or a program that is no builtin of bash or zsh.
  `test` is the one builtin that stays plain, as it only compares; `printf -v` is not
  plain. A plain call also has no other `$`, backtick, pipe, here-document, `coproc` or
  redirect to a file descriptor above 2. Any other call keeps every command, and the guard
  reads every variable setting in it. A command whose first word has another character is
  opaque, whatever feeds it. A function definition, or a command that starts
  with a setting of `PATH` or another variable that changes what a command name runs, such
  as `PATH=…`, makes the call's first command opaque. A read inside quotes, a
  subshell or a command substitution, and a command that sets variables or the arguments
  of the shell, such as `export` or `set`, also count. `lock --verify` finds a change made
  through a file in one call.
- The stop line of "Any other case" reads "<The work> did not finish: <the cause>.". The
  work is what the person asked for, such as `Change "Send the refund"`, and the cause is
  what it means for the person, in at most 15 words, with no file, folder, lock, store,
  step or agent. Before, the line passed the agent's `Blocked:` line on. `implement-plan`
  and `analyze-request` use the new line, and `record-demos` reads `The review of the demo
  of "<title>" did not finish: <the cause>.`.
- The check writer takes each value that a test asserts, such as a version, a number or a
  limit, from the newest approved criterion, or from the build plan, never from an existing
  file or an older lock. A changed criterion keeps its locked check only when the check
  asserts each value of its new words. The check reviewer marks a value that differs from
  its criterion as a finding marked `writer`, `no direction` and `break`.
- In Build, `run locked` counts a lock whose commit the checkout lacks as no lock, as the
  check writer does: it exits with 3 and "Write the acceptance checks again". Before, it
  judged the checkout's old check files against that lock. Verify is unchanged.
  `implement-plan` then ends with `changes-requested` and a `go_back` point, and its entry
  in `process.yaml` has the return key, so Build starts again and writes the checks.
- `reviewing-changes` reads the earlier findings of an agent hook from
  `qory.hook_session.previous_findings`, so a hook's next red run repeats or closes them
  by `id` and raises none twice.
- `matrix` counts demo evidence only from a Record demos session: the newest `demo-evidence`
  version of a scenario, never an older one, and for a film or pictures only a `media`
  version that a Record demos session pushed and that is neither withdrawn nor cancelled.
  Evidence from another session leaves its criterion not verified, with a reason, and is no
  failed scenario.
- The push check of `verification` reads `demo-evidence`, and refuses a met row of a
  criterion with a demo check that the evidence does not show met on `target_version`, as
  `matrix` judges it.
- The push check of `demo-evidence` refuses a push from a session whose workflow, in
  `QORY_SESSION_WORKFLOW`, is not Record demos. A push with no such variable passes.
- `checks.cjs paths` runs the git commands whose exit other than 0 is a result, and exits 0
  with it: `paths conflicts` lists the conflicting files of a merge, `paths markers` the
  lines with a conflict marker, and `paths restore` restores paths from a commit and leaves a
  path that the checkout does not have. `resolve-conflicts` and `implement-plan` use it in
  place of `git merge-tree`, `git grep` and `git add`, whose exit 1 or 128 showed as a failed
  call.
- `write-acceptance-checks` sets `full_suite: false` in `process.yaml`, so no full suite runs
  after it. Its new checks fail by design, so the suite was always red, and it took time.
- `changes` makes a full run when HEAD does not descend from the commit of the acceptance
  lock, such as a commit that a run stored before its push failed. Before, the run compared
  with that lock and kept locked checks that no checkout had.
- After its push, a run whose questions or replies are not pushed ends with "The run pushed
  the <output>, but not its questions or replies." Before, it said that the run stopped
  after the push, though the run went on to the verdict.
- `writing-acceptance-checks` names the file of a run's record, `.reports/runs/<id>.json`,
  and its output file. Before, it gave only the record's id, so the writer searched for it.
- A session reads each file, `index.json` too, whole, in one read, with no script. Before,
  the skill said to read what it needs from `index.json`, so a session pulled out fields
  with `node -e`, which the run denied.
- `run` and `probe` exit 0 when their checks gave a result, red or green, and their last
  line says which. They exit 1 only when a check gave no result, such as a missing tool, a
  time-out, zero or skipped tests, no result file or a changed locked file. Before, every
  red check exited 1, so the runtime showed an expected red, such as a new check that fails
  before the build, as a failed call.
- In `write-acceptance-checks`, `run locked` on the start commit prints no line for a check
  that failed a test, prints "Write the check of <id> again: it did not fail on the start
  commit." for a green one, and its last line counts the checks that failed a test. In
  Verify, a failed test prints "The locked check of <id> failed: …". Before, both printed
  "Fix the code until …", for sessions that change no code.
- `check`, `destinations`, `scope <step>`, `freeze <step>`, `lock`, `prove`, `report-build`,
  `screens`, `step begin`, `step end`, `pack-mockups` and `render-mockups` exit 0 when they
  give the session an answer, also with findings, and their last line says what they found.
  They exit 1 only when they gave no answer. `push` and `scope --plan`, which qory reads, and
  `freeze --plan` still exit 1 with findings. Before, a finding exited 1, so the runtime
  showed it as a failed call. The skills now say to give `--inputs` to each `check`.
- `demo check`, `demo write`, `demo run`, `feedback amended` and `commands` exit 0 with their
  findings too, and their last line says what they found. `demo run` says "it failed in"
  when the script failed. Before, those findings exited 1 and showed as failed calls.
- `findings round`, `go-back` and `built` exit 0 with their result: blocking findings, or a
  verdict that sends the work back, whose line starts with "Start no reviewer". `go-back` and
  `built` exit 1 only when qory recorded no verdict. Before, each such result exited 1.
- A `run` with skipped tests beside a failed one is red. Before, it gave no result.
- The guard lets the check writer write every locked check when HEAD does not descend from
  the commit of the acceptance lock, as `changes` then makes a full run. Before, the full
  run could not rewrite those checks.
- A session reads the input file whole, in one read with no script. Before, a session read
  its fields with a `python3` script, which the run's settings denied.
- A session runs `checks.cjs` and `versions.cjs` with nothing after them, also no
  `; echo $?`. The deny of a shell command that names `.reports/` says so. Before, it said
  to name `.reports/` only in a checks.cjs command, which the denied command was.
- `write-specification` pulls the newest verdict by its version, and the end check pulls the
  run's verdict by its version when the folder lacks it. A pull with no `--version` fetches
  the input's version, which can be older, so the planner blocked and the end check failed
  its lookup.
- A Claude Code run reads `change-records.json` and `change-kinds.json` in the plugin
  folder: the core settings add `$QORY_HARNESS_HOME/claude/plugin` to
  `permissions.additionalDirectories`. Before, a read run denied those reads. It still
  denies edits there.
- The check writer runs and changes a check no more after a run of it, or a step it starts,
  timed out, and reports the Blocked: line of a check over the limit.
- A skipped test in a file with a failed test, as vitest writes the tests of a file whose
  `beforeAll` threw, now gets a line that names the failure, with its first line. `run
  targeted` prints "Fix the failure in <file>, then run targeted again." in place of "Remove
  the skip". `run locked` and Verify print "Fix the code until the locked check of <ac-N>
  passes." with "<N> of its tests did not run after a failure in <file>", in place of
  "Report to a member: the locked check of <ac-N> skips a test". When no other test failed,
  the line of failed tests no longer prints.
- The shell forms that the skills and agents give quote each folder or path placeholder:
  `find`, `ls`, `grep`, `git add`, `git restore` and `run targeted`. A glob character in a
  name, such as `[locale]`, is then no glob.
- A session that wrote `fault.json` ends with no `points.json` and no verdict, also when its
  `checks.cjs end` call is refused or fails. On a runtime with an end hook, the end check at
  the session's end then takes the fault to the outbox, and the run stops as a fault instead
  of escalating to a member.
- The spec writer writes acceptance criteria only on what the product does for its users; a criterion on internal work, such as lint, tests or CI, is dropped with no finding.
- A read-only call reads a | or a line break inside single quotes as text, as in `grep 'a\|b'` of a file under `.reports/`.
- The check writer stops with a Blocked: line when a check cannot fit the limit of the targeted checks.
- A reviewer looks for its review file before it reads it.
- The grep form of the check writer names `<harness home>`, which the agent types as the real path.
- In the step checks, an expected red run prints no fix line and runs no file again with the same command; a failed vitest or playwright test runs again alone.
- `checks.cjs diff --from <commit> --uncommitted` gives the check reviewer the diff under "Diff:".
- An acceptance check runs only the tests that its criterion needs, not the whole suite.
- The check writer reads the time of a check in its run record, with no assertion turned off.
- An "Unverified:" claim that only a later stage can settle starts no writer.
- A folder in the file of `notes --files` or `screens --files` matches the globs of the
  files below it, as in `panel`: `tests/support/` gets the role notes for `**/*.py`, and
  `app/pages/` is a screen file when a screen rule matches a file below it. A folder cell of
  the build plan covers it. Before, a folder matched only a glob of the folder itself.
- A check or a command that a signal stops, such as one that ran out of memory, counts as
  stopped by the signal also where the shell gives the signal as an exit, 129 to 143, as
  dash does on Ubuntu. Before, it counted there as a check that failed, so a lock could
  take that exit as the proof of a check.
- The check writer and `check-reviewer` are told that `.reports/runs/` has records only of
  the runs in this session, and that a report of an earlier session is no evidence of how a
  check ran. Before, they looked for the records of an earlier round and took the ledger's
  report of it as proof.
- In a walled run, and from `<home>/codex`, `check build-ledger`, `check pull-request`,
  `check feedback` and `report-build` run. Before, they crashed: the skill is a copy there,
  with no `process.yaml` of its module above it.
  - `lib/template.cjs` of `running-a-software-workflow` reads `process.yaml` from
    `<home>/modules`, as `moduleFolders` of core finds it.
  - A check whose `process.yaml`, or list of reply phrases of core, is missing exits 3 with
    the fix and no stack. `end` exits 3 too, so the run stops as a fault of the harness, and
    `end --offline` exits 4.
  - A push check exits 3 with the fix and no stack in a home with no `running-a-workflow`.
- On Codex, `checks.cjs report` checks the report of an agent, and `check points` and an
  `end` that the session runs know the agents: they read the agent files in
  `<home>/modules`. Before, they looked for `<agent>.md` in the Codex folder, which has
  `<agent>.toml`. The end check of the hook knew them already.
  - From `.agents` of a checkout, no agent file of the checkout counts.
- `step end` with no flag, the call that asks for the path of the reviewer's report, prints
  no "Give --report" or "Give --script-sha256" line while the review is not clear.
- The session leaves each path under `.qory/` out of the "Changed paths:" lists that
  `check-reviewer` gets.
- A later round of `write-acceptance-checks` runs its checks on the start commit when the
  build ledger has no step of Build. Before, any start commit other than the commit where
  the work branch was cut stopped every check, also one that held only the changes that a
  failed step `checks` left, so the checks reached Verify with no run that failed before
  the change. Now only a step of a kind other than `plan` and `checks`, in any state, a
  ledger that the call cannot read, or no mark that resume ran, keeps the stop.
- The stop for Build's commits no longer ends with "Checked nothing: the run could not read
  its input.", and the Failures rule of `running-a-workflow` does not end a run on an exit
  with 3 whose first line a skill of the workflow handles. Once a writer reports a check as
  "not run: Build's commits possible", the session tells each later writer to run no check.
- The acceptance lock no longer contradicts the build plan. Before, the check writer locked
  every test-only file that a check loads, runner configs included, while the plan let a
  step change the same files, so a work item whose build changes a test file or a test
  setting could not pass. Now the lock holds only the files of the checks. The planner lists
  the narrowest folder that a step changes, such as `tests/support/`, not `tests/`, and the
  plan reviewer reports a wider one. The planner gives the writer's new helpers the narrowest
  folder that holds no file of the start commit that a check uses, a new folder such as
  `tests/support/`, never `tests/`, and the reviewer reports no wider cell for it. No file
  cell lies below that folder other than a Check path, such as `tests/mocks/orders.ts`: the
  scope check refuses the writer's files in a folder that has one. The tamper review of
  Verify reads the change of each changed file in a folder beside a check folder, and of
  each changed file whose only use is the tests.
- The end check counts only the verdict of the session that runs it. Every session of a run
  has the run's id, so a `passed` from an earlier session made a later session's
  `points.json` read as left over, and end dropped its points. With `QORY_SESSION` set, end
  records in `.reports/end.json` the newest verdict version that each session saw, also one
  it stored itself, and counts no version recorded for another session.
- With `QORY_SESSION` set, a `points.json` that an earlier session left beside its `passed`
  counts for nothing in a later session while it is unchanged, a failed verdict lookup is a
  finding that asks to run end again, and end runs one `work-item show` per call, so it ends
  within the end gate's time.
- `step begin` finds each step's agent file where qory writes it for every runtime,
  Copilot's `.agent.md` included, from one table of runtimes. From `.agents` it reads only
  the harness home, never the checkout's folders.
- `panel` starts a member for a folder of the change, such as `docs/guides/` or
  `docs/guides`, when one of the member's paths can match a file below that folder.
- A broken `step-roles.json` gives its cause: not valid JSON, not a JSON object, larger than
  64 KiB, not a regular file, or an entry with no skill name or list of roles.
- After a writer start on review claims alone, when the drafts are the same as their newest
  version, no review of that draft follows and each claim stays open. In Shape, a claim
  starts a follow of its workflow once per run. Before, a claim that no reviewer could check
  started writer and review rounds that changed nothing, up to the limit.
- Each skill and agent that uses `<skill folder>` states that it is the folder of
  `running-a-workflow`, so no session runs `checks.cjs` from the folder of another skill.
- The workflows give one `--attempt <agent>,<role>,<tier>` per start of the step's writer,
  the last 3 when it started more often, with the tier written out.
- exploring-code sees the top of a folder, then reads its ignore and build files, lists one
  source folder at a time, and gives Glob no bare pattern that lists dependency folders too.
  exploring-code and the check writer start each search, and each listing below one level,
  at one source folder, never at `.` or at a folder that is or holds dependencies, build
  output, `.git` or `.qory`; the check writer's three forms stay as they are. Agents read a
  one-line JSON or minified file with Read, because a search does not print its line. Each
  agent aims its report at 6,000 bytes; the 8,000-byte check stays.
- The shape reviewer ends its report as the other reviewers do. In the report check, a
  heading with no indent, or a Markdown heading such as `## Sources`, after a blank line ends
  a finding that has its last line, such as `Marks:`, so a later list of sources is not read
  as findings. A quote over a blank line keeps its finding, and an item such as `2. Quote:`
  after such a heading starts the next finding.
- `--files` lists take a folder with one trailing `/`, such as `tests/support/`.
- A shell call that names `.reports/` is still denied, unless it is a `checks.cjs` command.
  The message now says to name `.reports/` only in a `checks.cjs` command, and to write the
  `.md` reports with the file write tool.
- In Shape, review findings that the writers can fix go back to their small workflow while
  it has follows left, and no longer to the member. Before, `write-requirements` ended after
  its third review with one such finding: two acceptance criteria conflicted. The run then
  gave the finding to the member, although `write-requirements` had used one of its three
  follows.
  - `workflow-write-specification` keeps the points of each stop in the log.
    `planning-shape` lists the stopped workflow again when its review left findings and no
    point is for a person: no `answer` point, no `run_again` point of a finding marked
    `person`, and no point on points that the run left out. Each other stop still goes to
    the member.
  - The session gives the points of the stop to the workflow's writer and reviewer. Each
    small workflow of Shape also gives them to the questions writer and the questions
    reviewer, and starts both even when the questions did not change. So a finding left
    on the questions is fixed and reviewed again.
  - With no follow left, the run ends with the points of the stop, each with the finding's
    text, in place of "This run had no round left for a needed change to the <output>."
  - Once the log keeps the points, the new verb `checks.cjs keep-points <name>` moves
    `points.json` into `.reports/`, and `--back` moves it back when the run ends with it.
    After a lost session, a `points.json` still at the top is a stop that the log never
    kept: the run ends with its points, so none is lost.
  - The end check treats `points.json` as the end of the run only beside a verdict other
    than `passed`, and keeps no point of a `points.json` beside `passed`.

- A point that a source settles is no change of scope, even when the ticket does not name
  it. Such a point is a step that the asked work needs, shown by the target's files or by a
  public page, such as a product's release notes. The rule "Decide or ask" of
  `writing-questions` has the writer decide such a point and cite the source, unless
  another case of the rule holds, such as a step that cannot be undone. Before, in a run,
  both reviewers marked `person` a point that the first drafts had decided from a public
  page: a library that is released with the framework at the same version, and that the
  target pins at that version, moves with the framework. The proposal writer then had to
  ask the person about it.
  - `reviewing-drafts` has a reviewer never mark `person` on such a point for its scope,
    and never mark it `break`. A fact that the reviewer cannot check, such as one on a page
    that it cannot read, is never a reason for `person` or `break`: the claim goes under
    "Unverified:", and a finding on it is `writer`.
  - The run gives an "Unverified:" claim of the questions reviewer on a decided question to
    the writer that made the decision: in Explore the proposal writer, which can read
    public pages, and in `running-a-workflow` the writer of the output.
  - In `checking-proposals`, a step that a source settles widens nothing, and in
    `checking-questions`, a public page that a draft cites settles a question too.
- The session passes the limit of a report to each agent at each start: at most 8,000
  bytes, and for an agent whose report has the list "Files:", that list does not count.
  The section "Expected output" of an agent states no size limit. Before, only the main
  session passed the limit at each start, and in a run it passed it at 2 of 15 starts, so
  the code explorer wrote 12,934 bytes, then 8,381, and passed the check only at its third
  start.
- The Explore session names `<folder>/targets.json` in `check proposal` and in the push of
  the proposal only when the proposal writer's report lists that file, which the writer
  writes only when the input file has `destinations`. Before, a run with no destinations
  named a file that did not exist, so `check proposal` exited with 3 and the run ended with
  no proposal.
- In a review session, when the file of `--inputs` has `qory.review_session`, `end` asks
  for no report under `.reports/` for each agent that `starts.json` counts: each reviewer
  writes its report to `qory.review_session.reports`, and `findings round` counts a missing
  one as a blocking finding. Before, every session of `review-implementation`,
  `review-fast-track` and `review-verification` failed the end check three times and
  ended with the verdict escalate.
- `checks.cjs report` and `starts` take an agent with the prefix of the runtime, such as
  `harness:questions-writer` or `<workflow>-1-harness:questions-reviewer`, and use the name
  without the prefix, as `notes` and `panel` do. The skills `running-a-workflow` and
  `implement-fast-track` now state that `<agent>` in a report file is the name without that
  prefix. Before, a session that passed the name it starts on Claude Code got exit status 2,
  and the run ended.
- `checks.cjs starts` counts a name of up to 128 lower-case letters, digits, hyphens and
  underscores, so that the name `analyze-feedback-<n>-<reviewer>-<decision>` of Analyze
  feedback keeps the id of its source, such as `rc_8k2m4n6p8q0r2s4t`, and each decision has
  a separate count. Before, `starts` refused the underscore and a name over 64 characters
  with exit status 2, and the run ended.
- `check proposal` refuses a reason of the fast track, the text after "Reason: " under
  `## Track`, of more than 300 characters, which `qory run verdict --track-reason` refuses,
  and `writing-proposals` states the limit. Before, the run pushed the proposal, and then
  the verdict failed with exit status 2.
- `checks.cjs step end --attempt` takes an agent with the prefix of the runtime, such as
  `harness:software-developer`, and records the name without the prefix. The skills
  `implement-plan`, `write-acceptance-checks` and `running-a-software-workflow` now
  state that `<agent>` of `--attempt` is the name without the prefix. Before, a session
  that passed the name it started got exit status 2 at the end of a step, and the run ended.
- `checks.cjs findings round --reviewers` takes the names as the `Start:` lines of `panel`
  show them, with the prefix of the runtime, such as `harness:code-reviewer`, and reads the
  report of the name without the prefix. Before, a review session that copied the names of
  the `Start:` lines, as `review-implementation` asks, got exit status 2, and the run ended.
- The Explore session writes the reason of the standard track, which it sends as
  `--track-reason`, in at most 300 characters, the limit of `qory run verdict`. Before, the
  skill set no limit, and a longer reason made the verdict fail with exit status 2, so the
  run ended with no verdict.
- The verbs of `running-a-software-workflow` that read the run's `inputs.json` in the
  harness home find that home from the plugin folder that `checks.cjs` starts from: the
  first folder at or above it, up to six folders up, that holds `modules` with
  `modules/core/qory-module.yaml`. Every runtime layout that qory composes finds it, such as
  `<home>/modules/core`, `<home>/claude/plugin` and `<home>/codex`. Before, they read
  `$QORY_HARNESS_HOME/inputs.json`, so an agent that set `QORY_HARNESS_HOME` on its command
  named another `inputs.json`, with other step results, start commits and build plans.
  This covers `run`, `probe`, `matrix`, `lock`, `lock --verify`, `preflight`, `demo run`,
  `film` and the rule of Build's commits.
- The same verbs take the run's ID from `qory.run_id` of that `inputs.json`, never from
  `QORY_RUN_ID`. The ID decides whether the call is in a run: whether `matrix` runs and
  which records of `run locked` it counts, the `run_id` of each record, whether `lock` needs
  `QORY_RUN_REPOSITORIES` and reads the build plan of `qory.start_artifacts`, whether
  `preflight`, `demo run` and `film` read the build plan only from the start of the run, and
  whether `changes` and the lift of locked files for the acceptance check writer pull the
  criteria. Before, an agent that set `QORY_RUN_ID` on its command chose the run, or left
  it. Only a home with no `inputs.json` is outside a run, as the next entry lists.
- `end`, `lock`, `lock --verify`, `notes`, `report`, `step` and `resume` of `checks.cjs`
  take the run's ID from `qory.run_id` of `inputs.json` in the harness home too, through
  `runId` of `lib/run-id.cjs` in core, which the verbs of software-factory call as well.
  Before, they read `QORY_RUN_ID`, so an agent that set or cleared it on its command chose
  whether `end` checks the drafts, whether `lock --verify` pulls the lock, the key of the
  record of role notes and the id of a session of the build ledger. Only a home with no
  `inputs.json` is outside a run. A start from a plugin folder in no harness home exits 3
  with "Run <verb> in a session that qory launched: this checks.cjs is in no harness
  home.". Every verb prints one line for an `inputs.json` that is a link, no regular
  file, larger than 16 MiB, no JSON or no JSON object, or whose `qory` is no map: "Start
  the run again with qory, which writes inputs.json: the run's lists cannot be read.", with
  the cause, such as "$QORY_HARNESS_HOME/inputs.json is no JSON.". `runId` reads the file
  through the reader that software-factory adds to the registry (`inputs`). A file with no
  member `qory` or no `qory.run_id` of at least one character exits 3 with "Restore
  $QORY_HARNESS_HOME/inputs.json as qory wrote it, then <verb> again.", as does any such
  file in a stack with no reader. The hooks still read `QORY_RUN_ID`. Outside a run,
  `end` ends with "Checked nothing: the session runs outside a run that qory started.", and
  `step` and `resume` exit 3 with "The session is in no run that qory started, so the
  ledger cannot tell one session from the next." on the second line, in place of
  "QORY_RUN_ID is not set".
- A run with no work branch passes the rule for Build's commits and the base of `scope` and
  `freeze`. qory writes such a run with an empty `qory.start_commits` and no
  `qory.branch_base`. Before, the rule put it off the base, so `run targeted`, `run locked`,
  `probe`, `preflight` and the other verbs under the rule stopped, and `scope` and `freeze`
  with `--inputs` exited 3 with "Run freeze in a checkout that qory.start_commits in
  inputs.json lists.". A branch whose base qory could not find stays off the base.
- When the tool guard cannot read `inputs.json` of its harness home, it denies a write to a
  locked file with "Restore $QORY_HARNESS_HOME/inputs.json, then try again: the guard could
  not read the lock." and the cause. Before, the deny began with "Run `qory artifact pull
  acceptance-lock`", and the cause named the verb write, which `checks.cjs` does not have. A
  hook in no harness home reads the lock as outside a run, as before.
- In a run, every verb that reads the build plan exits 3 with no `--inputs`: "Give --inputs
  $QORY_HARNESS_HOME/inputs.json to read the build plan the run started with.". These are
  `run` of each kind but `locked`, `scope` without `--plan`, `freeze`, `prove`, `step
  begin`, `preflight`, `demo run`, `film`, and `demo check` for a scenario. Before, only
  `preflight`, `demo run` and `film` stopped, with "Give --inputs, the input file of the
  run, to read the build plan that the run started with.", and the others read the build
  plan of the artifact folder of the session, which a member of the run can write. In a run
  whose copy of inputs.json in the harness home names a start folder, a file of `--inputs`
  with `""` stops too, with the line above and "qory.start_artifacts in <file> is empty,
  and the run started with a build plan.". `scope --plan` runs before the run has a build
  plan, and `probe` in the session that writes one, so neither stops. `run locked` reads
  the copy in the harness home, as before.
- A run that a person starts, whose `qory.start_artifacts` is `""`, reads the build plan of
  the artifact folder of the session with `--inputs`. Before, `preflight`, `demo run` and
  `film` stopped it with "Run Plan implementation, so that a run pushes the build plan, then
  start the run again.". With such inputs, the check of `proposal` stops no
  `tg_` container, and the check of `build-report` prints "Summary, Review rounds and
  Counts were not checked: a run that a person starts has no records of review rounds." in
  place of comparing those tables. Before, the end hook gave them the inputs.json of the
  run, so every `tg_` container stopped, as the run has no destinations, and the tables
  were compared with records the run does not have.
- `workflow-verify-implementation` pushes `verification` in every round, also when the draft
  has the same bytes as the newest version, because Build gets only the verification that
  the run of that round pushed. It is the one exception to "Push only what changed".
- `step begin` prints "Run git reset --keep <base>" with no full stop after the commit id.
  With the full stop, a rule that allows only `git reset --keep` with a full commit id
  denied the command as the session copied it.
- `review-implementation` reads the step at which the build stopped: the newest row of the
  build ledger whose `workflow` is `implement-plan`, when its state is `failed`, whatever
  the kind of the step. An older failed row and a row of another workflow never count.
  Before, it read only the steps of the deliverables, so a run whose fix of a review finding
  failed went on to the reviewers. After this change, the session ends with
  `changes-requested` and the line "The build stopped at the step fix:f1, which did not
  finish.", with the id of the step, after the line of the planned changes that are not
  built, when both apply. When the step is that of a planned change, the session ends with
  the line of the planned changes only. See "The ledger check" in the skill
  `workflow-review-implementation`.
- `film` and `film pages` stop on a demo script that types a secret of the run before they
  look for ffmpeg or a browser, so the key stops on every machine. Before, a machine with
  no ffmpeg stopped on the missing ffmpeg first.
- The tool guard reads names as a disk that ignores case does, with full case folding and
  either form of an accented letter: `.ſtep-reports` and `.ﬆep-reports` are `.step-reports`
  on such a disk. Before, it lowered the case only, and such a name passed.
- An agent whose type ends in `-reviewer` starts no agent in any session, with "Start no
  agent: report in your text what an agent would do." Before, it could start an agent with
  no limit on the files that it writes.
- The step folder rule reads a copy or a move by its form, from a table of the guard, not by
  the name of its program. `gcp`, `gmv`, `ginstall`, `ditto`, the sources that `find -exec`
  and `xargs` add, a copy after `2>&1`, a copy of `.` or `..`, `-t` in a combined option and
  a wildcard that matches a link reach `.step-reports`. A move of a named file passes in
  `if` or `while`, before a comment, with a quoted redirect file, in `sh -c` and as
  `git mv`, where the guard denied it before. A long option with no value, as `--partial` of
  rsync or `--strip` of install, takes no path as its value, `gxargs` adds sources as
  `xargs` does, and a `;` after two backslashes ends the command.
- A hard link outside the working folder to a locked file is that file, for the file tools
  and for a shell command. A redirect target of one brace word, as `> a.chec{k..k}`, is the
  file that it expands to, and the rule for a brace list of more than one word reads the
  main session too. The body of a here-document keeps a line with `${` or `$[` as a
  command.
- The `writes` key is read from the agent file of a linked compose, where qory links each
  module of a home in the working folder to its source outside it. Before, no agent file
  was read there, so no `writes` key held.
  A module source in the working folder outside the home stays unread, since a session can
  write there as its user can. A file tool decides by the path as written too: a write
  through the link of a module in the home is denied, also when the link moves its real
  path out of the home.
- An agent file may list the files that the agent writes in a `writes` key, below the
  artifact folder. `walkthrough-writer` lists `walkthrough.md`, and the guard denies its
  write of any other file and its shell commands other than reads. A deny whose first line
  would pass 100 characters with the files lists them on its second line. Before, it could
  write any file of the artifact folder.
- The hook of Gemini CLI sets `DYLD_SKIP_MAIN`, `DYLD_CLOSURE_DIR` and `DYLD_FORCE_PLATFORM`
  to `""` too, 25 names in all. The tool guard command of Claude Code and Codex starts with
  `case` and runs its fallback with `/usr/bin/env -i`, so no function of the environment,
  such as one named `[`, skips the guard. `scripts/hook-commands.js` fails a hook command
  that names a program without a path, also after a variable setting.
- `checks.cjs` alone runs only when the first word of the command has no `$` other than
  `$QORY_HARNESS_HOME` at its start, no glob, brace, parenthesis or quote, and the other
  words set no variable and have no parenthesis outside quotes, as `${x:=a}` and the `=(ls)`
  of zsh do.
  The tool guard reads a group of zsh, as in `rm -rf chec(k|x)s`, as a glob.
- Each git of a reviewer's shell runs with `--no-pager --no-optional-locks -c
  core.hooksPath=/dev/null -c core.fsmonitor=false -c log.showSignature=false`, and `git
  diff`, `git show` and `git log` with `--no-ext-diff --no-textconv`. A git without them is
  denied, and the first line of the deny says "Run only read commands: cat, head, tail, ls,
  wc, grep, rg, find, and git with the options below.". Before, the git configuration of the
  reviewed folder could run a program, and `git status` wrote the index.
- The descriptions of 14 skills, such as `workflow-implement-plan`, are in double quotes,
  so their front matter parses as strict YAML, and GitHub shows it as a table. Before, a
  `: ` in the plain value stopped the parse, and GitHub showed "Error in user YAML". Rule 15
  of `scripts/check.sh` reads the front matter of each text file whose first line is `---`.
  It finds a plain value with `: `, ` #`, a final `:` or a first indicator character, text
  after a closing quote and a block scalar header with more than its indicators.
- The tool guard reads the folders of a glob before its first wildcard through their links,
  so a glob through a link to the artifact folder, as in `rm -rf link/.step*`, reaches
  `.reports` and `.step-reports`. Before, the guard compared such a glob with the folders as
  written, and the call passed.
- The tool guard denies a copy, a move or a removal into the root folder `/` that reaches a
  protected folder, such as `cp -R stage/. /` or `rm -rf /`. Each passed, since the guard
  looked for paths below `//`.
- `workflow-write-acceptance-checks` reads a live `Tests` criterion as one with no `removed`
  member, an object `{reason}`. Before, the skill had "no `removed` member set to `true`",
  but the checks read `removed` as an object, so a `true` is no removal.
- The line `/.qory` in `.git/info/exclude`, which qory writes there, and a line that starts
  with `/.qory/` are no finding of `scope`, `freeze`, `run`, `diff` and `probe`. Such a line
  stopped each of these verbs, although qory leaves `.qory/` out of every commit. Any other
  pattern is red, such as `.qory`, `!/.qory` or `/.qory` after a space, because no white
  space is trimmed. Only an empty line or a line of spaces is blank. A line of a tab, a form
  feed or U+00A0 is a pattern to git, and passed the check before this change. The finding
  is "Remove this line from .git/info/exclude, then run the verb again.", in place of "Empty
  .git/info/exclude, then run the verb again: its patterns hide files from git status." The
  second line of the finding is the first such pattern in quotes, cut to 80 characters, with
  control and format characters, the characters of the Unicode class
  Default_Ignorable_Code_Point and U+FFFC escaped, or "a path with a key in its name" when
  the pattern has a key.
- A `qory.start_artifacts` of `""`, which qory writes for a run that pulled no build plans
  at the start, no longer stops `run`, `probe`, `step begin`, `preflight` and `prove` with
  exit 3. The build plan then comes from the artifact folder of the session, as without
  `--inputs`. Any other relative path still exits 3. `scope` and `freeze` still exit 3 with
  `start_commits: []`, which lists no checkout.

- The `node` process of a hook loads no preload from the environment of its session or from
  a `.env` file. Each of the 13 hook commands in `modules/core/settings/` starts `node`
  through `/usr/bin/env` with `-u` for `NODE_OPTIONS`, `NODE_PATH`, `LD_PRELOAD`,
  `LD_AUDIT`, `LD_LIBRARY_PATH`, `NODE_COMPILE_CACHE` and `OPENSSL_CONF`. `node` reads the
  file in `OPENSSL_CONF`, and an engine path in that file loads a library before the hook
  script runs. The path is absolute, so that no `env` earlier in `PATH` replaces it. This
  holds on Claude Code, Codex, Gemini CLI, Cursor and Copilot CLI. bash and the loader read
  some variables before `env` runs: bash runs the file in `BASH_ENV`, and sh can run the
  file in `ENV`. `SHELLOPTS=xtrace` runs a `$(...)` in `PS4`. On Linux, `LD_PRELOAD` and
  `LD_AUDIT` load a library into bash and `env`, `LD_LIBRARY_PATH` contains folders, where a
  library replaces one that bash or `env` loads, and `GCONV_PATH` contains folders of glibc
  modules, and glibc loads one when a program calls `iconv_open`. On macOS, the `DYLD_`
  names load a library, replace the shared cache or the root folder of the loader, or write
  a file, in a bash outside the system folders, such as `/opt/homebrew/bin/bash`, which
  System Integrity Protection does not cover. So the `env`
  field of each hook of Gemini CLI sets 22 names to `""`: `BASH_ENV`, `ENV`, `SHELLOPTS`,
  `BASHOPTS`, `PS4`, `LD_PRELOAD`, `LD_AUDIT`, `LD_LIBRARY_PATH`, `GCONV_PATH`,
  `DYLD_INSERT_LIBRARIES`, `DYLD_LIBRARY_PATH`, `DYLD_FRAMEWORK_PATH`,
  `DYLD_FALLBACK_LIBRARY_PATH`, `DYLD_FALLBACK_FRAMEWORK_PATH`, `DYLD_IMAGE_SUFFIX`,
  `DYLD_VERSIONED_LIBRARY_PATH`, `DYLD_VERSIONED_FRAMEWORK_PATH`, `DYLD_SHARED_REGION`,
  `DYLD_SHARED_CACHE_DIR`, `DYLD_ROOT_PATH`, `DYLD_OVERLAY_PATH` and `DYLD_PRINT_TO_FILE`.
  The setting `advanced.excludedEnvVars` of Gemini CLI lists `NODE_OPTIONS`, `NODE_PATH`,
  `LD_PRELOAD`, `LD_AUDIT`, `BASH_ENV` and `ENV`. Gemini CLI applies that list to a project
  `.env` and not to `.gemini/.env`. So the reports guard of all five runtimes also denies a
  write to a file named `.env` and a shell command with the word `.env`. The Cursor matcher
  of `beforeShellExecution` starts the guard for a command with `.env`. On macOS with System
  Integrity Protection, `/usr/bin/env` drops `DYLD_INSERT_LIBRARIES` and `DYLD_LIBRARY_PATH`
  itself, and no `DYLD_` name is on the `-u` list.
  CI runs `shellcheck`, `sh -n`, `bash -n` and `node --check` on the 13 hook commands and
  the hook files.
- The reports guard reads the first word of a command, to find out whether it is a copy of
  `checks.cjs`, only when it is a regular file of the size of `checks.cjs`, and then at most
  that size and one byte. It read the whole file, so `/dev/zero` grew the hook to 44.8 GB, a
  FIFO blocked it until the timeout of the hook, which lets the call run on Cursor and
  Copilot CLI, and any program such as `/usr/bin/git` was read in full. A command whose
  first word is a path to a device, a pipe or a socket is denied with the first line "Start
  the command with a program or a script, not a device, pipe or socket." A regular file of
  another size is decided by the other rules of the guard: the command is not `checks.cjs`.
  The guard opens the file without blocking (`O_NONBLOCK`) and reads its type and size from
  the open file, because another process may rename a FIFO over the path between the stat of
  the path and the open: the open waited for a writer, and 11 of 600 runs of a rename loop
  hung. A FIFO opened this way is not read.
- The reports guard of Gemini CLI, Cursor and Copilot CLI decides a command with 62,500 words
  of `***` in 30 ms, where it took 70 s with the working folder at `/tmp`. It expanded each
  glob word with a separate `fs.globSync` call, and the hook outlasted its timeout of 10 s,
  which lets the call run on Cursor and Copilot CLI. Equal globs share one call, and a
  command whose globs need more than 256 different calls, match more than 100,000 paths in
  all, or take more than 600 ms in all, checked between the calls, is denied with the first line
  "Leave .reports/ to checks.cjs, and name other files with no `$`, backtick, eval or glob." and
  the limit on the second line. A command of 256 different globs `a<n>*` in a folder of 1,000 files
  takes 0.36 s at load 19. A brace is counted before `fs.globSync` runs, as the patterns that it
  makes: `ls f{1..100000}.txt` took 31.6 s and `ls {1..9}{1..9}{1..9}{1..9}{1..9}` 12.1 s,
  and the hook outlasted its timeout. A command is denied when its braces make more than
  4,096 patterns in all, where a pattern with a wildcard counts 256 (`f{1..16}*` is at the
  limit), or when one glob has more than 5 parts with a glob character, as `*/*/*/*/*/*`.
  Four more words of a command stalled the guard, and the call ran on Cursor and Copilot CLI:
  `ls {000000000000000000000000000000001..0000000000000000000000000000100000}` counted 1 and
  `fs.globSync` took 84 s and 303 MB, because the count skipped a range of more than 40
  characters; `ls *a*a*a*a*c` took more than 20 s in a folder with a file name of 254 `a`, as
  `fs.globSync` matches a part with a regular expression that takes time in the power of its
  `*`; `ls *"(a|aa)"*"(a|aa)"*"(a|aa)"b` took 12.5 s, because the quotes that bash removes
  leave an extended glob; and a word of 65,530 `/` and `*` took 9.1 s, in a loop that built
  each prefix of the word again. The count reads the numbers of a range as numbers. A glob is
  denied with more than 3 `*` in one path part, more than 8 in all, more than 16 `*` and `?`
  in a part, more than 32 in all, a `(` after `*`, `?`, `+`, `@` or `!`, or more than 4,096
  characters, and the loop checks the time before each folder part. A cap on the
  number of `*` does not bound a call that cannot be stopped, because the time of `*a*a*c` is
  about 1 ms for each name of 254 characters in the folder that it scans: 12,000 files with
  names of 254 characters (240 `a`, 5 digits and `!`) took 13.6 s, 1,000 took 1.15 s, at load
  12, and `case x in *a*a*c) :;; esac; echo forged > <folder>/.rep*/x.json` outlasted the
  10 s timeout of the hook, which lets the call run on Cursor and Copilot CLI. Before
  `fs.globSync` runs for a part with 2 or more `*`, the guard reads the names of the folders
  that the part scans (at most 83,334 of one folder, and 2,000 folders) and adds 3 microseconds
  for each name and, for each name, `length^stars` times 0.5 ns for 2 `*` or 0.08 ns for 3 `*`,
  which is 25 to 100 % more than the measured times. A command whose sum passes 250 ms is denied
  with "Use a narrower glob:" on the second line, and so is a part with 3 `*` in a folder of
  more than 20,000 names. The deny of the 12,000 names takes 10 to 141 ms.
  The folders that a part scans are all the folders among the matches of the
  part before it: the guard took the first 2,001 matches and then dropped the
  files, so 2,100 files that sort before 100 folders (`a00000` to `a02099` and `z000` to `z099`,
  each folder with 120 names of 254 characters) hid every folder, and `*/*a*a*c` took 15.4 s.
  The check of each match costs 0.26 s for 100,000 files at load 25, and a part over 2,000
  folders is denied with "Use a narrower glob:". A part with 1 `*`, as `a*c` or `f*`, costs
  2.2 microseconds for each name and is limited only by the names it reads (see the next
  entry): `*`, `.r*`, `*/*.json`, `a*c` and `a*b*c` pass in 50,000 files, and `*`, `a*` and
  `*.json` in the 12,000 long names.
- The guard counts the `*` of a glob for each alternative of its braces, and bounds every glob
  part by the names it scans. `cat {src/*,lib/*}` and `ls {*.ts,*.js,*.md,*.json}` were denied
  (the stars were added across the alternatives and not reset at `/`); each pair of braces
  counts as its largest alternative, counted from the text before the braces, so
  `x{*a,*b}y{*c,*d}*e*` has 4 `*` and `{*a*a*c,b}` is limited by the work estimate, which
  multiplies by the number of alternatives. A part with fewer than 2 `*` read
  no names and had no limit: `ls {a..p}*` (16 alternatives) took 0.67 s on 50,000
  names, over the 600 ms that the guard allows. Every part with a `*`, `?`
  or `[` costs 2.2 microseconds for each name and 0.6 microseconds for each alternative
  after the first, within the same 250 ms of one call: `ls {a..p}*` is denied in 0.04 s,
  while `{a,b,c,d,f}*`, `*`, `.r*`, `*/*.json`, `a*c`, `f*` and `a*b*c` pass in the same
  folder. A folder of 83,334 names or more is denied for a part with a `*`.
- A brace that puts two `*` side by side, and a `/` inside braces, no longer let a glob stall.
  The guard reads `**` as `*` before it expands braces, and `fs.globSync` expands them itself:
  `*{*,}` has no `**` in its text, and `fs.globSync` read its `**` as a globstar. `ls /*{*,}`
  walked the whole disk and never returned, so on Cursor and Copilot CLI the call, and a
  `; echo x > art/.rep*/x.json` after it, ran at the timeout of the hook (10 s); the 50
  characters `/{*{,**},??*[[?,}/[a}\/]]},?}a\\[\a[[a?/[[}{?{,}/[` hung it too. A glob is
  denied, before any call, when an expansion of its braces can have two `*` side by side:
  `*{*,}`, `{*,}*`, `*{,*}`, `*{,}*`, `{*,*}{*,*}`, `{src/*,lib/*}*` and `x*{,}*`. `{a,b}*`,
  `*.{ts,js}`, `{*.ts,*.js}` and `{a,b}{*,}` pass. In a pass over 40,000 random patterns of
  `*`, `{`, `}`, `,` and `a`, no pattern that the guard let through made `fs.globSync` read a
  globstar. A part after a `/` inside braces skipped the estimate: the first glob part was the
  text after the brace, a folder that is not there with 0 names, so `ls {l01/,...,l15/}*`, with
  15 links to one folder of 200,000 files, took 14.9 s (and `ls {real/,x}*` passed without the
  limit of 83,334 names). The guard expands such a word itself (at most 16 words with a
  glob character, 4,096 without, braces nested at most 32 deep) and scans each word in the
  folders that the word reaches, so that the same pattern is denied in 0.05 s, as `ls l01/*`
  is. This replaces the
  denial of a part with 2 or more `*` after a `/` inside braces: `{src/*a*a*c,lib}` and
  `{x,y/}*a*c` pass in a normal folder.

- The reports guard of Gemini CLI, Cursor and Copilot CLI stops a glob that stalls: it runs the
  `fs.globSync` calls of one command in a child process that it kills after 2.5 s, shared by all
  the children of one hook process (250 string arguments of `write_bash`, one child each, took
  more than 10 s on Copilot CLI, which runs a call past 10 s), and denies
  the call with "Use a narrower glob:" when the child is killed, cannot start, exits with a code
  other than 0, or prints bad output. `ls \*\*\*\*\*\*\*\*\*\*` (a backslash and a star, 10 times)
  never returned, because `fs.globSync` reads a backslash as a path separator: a glob with a
  backslash and a `*`, `?` or `[` is denied before any call to `fs.globSync` (inside the child);
  a word of braces only, as `echo a\{b,c}`, never reaches it and passes. 76 of the patterns of 6
  characters of `\ { } , * a` hung. `{a}2,}` repeated 30 times, followed by `*`, made 2^29 words for
  `fs.globSync` and counted 1 for the guard, so a `; echo x > .rep*/x.json` after it ran at the
  hook timeout of 10 s; the count of braces is now the larger of the guard's reading and the one
  of minimatch (in 60,000 random strings of 4 alphabets, none counted below minimatch). A
  word of braces that builds `.reports` (`mkdir -p .{rep,x}orts`, `echo x > {.reports,y}/x.json`)
  passed where the folder was not there; the guard tests each word of the braces. `{*,}/*/*/*/*`
  made a relative and an absolute word, and the guard scanned only the working folder; it scans
  each word, the absolute one from `/`. Normal commands (`ls {*.ts,*.js}`, `cat src/{a,b}.ts`,
  `cat {src/*,lib/*}`, `*.txt`) pass; a command with a `*` costs a child of 37 to 40 ms at load 41.
  The first line of the deny of a backslash is "Leave .reports/ to checks.cjs, and name other
  files with no `$`, backtick, eval or glob."; the second starts with "Remove the backslash
  before the glob character".
  The variable `QORY_REPORTS_GUARD_TEST` has 3 fields, `globMs`, `stall` and `fail`, which can
  only lower the limit of the child or deny a call. No field turns off a check, because Gemini
  CLI 0.68.0 loads the `.env` of the workspace into the environment of a hook, and the guard
  does not deny a write to `.env`; the options `noCaps` and `waitMs` belong to `decide`, which
  the adapters call with fixed fields.
- The reports guard of Copilot CLI denies a call when its hook process has used 8 s: the adapter
  calls the guard for each string argument of `write_bash`, and 14,000 arguments of 4,096 brace
  words each, with `echo x > art/.reports/x.json` last, ran past the 10 s of the hook, which
  Copilot CLI treats as no answer and runs. From 8 s after the start of the process, each
  further call is denied with the first line "Send fewer or smaller arguments in one tool
  call." The shared deadline of the children and the 600 ms budget use a monotonic clock
  (`performance.now()`), so a step of the system clock changes neither. A backslash at the end of
  a word is dropped by the shell, so `mkdir .reports\`, `echo x > .reports\` and
  `mkdir -p {.reports,y}\` make `.reports`; the guard denies them, and `ls {x,y}\` and
  `echo a\{b,c}` pass.
- The reports guard of Gemini CLI, Cursor and Copilot CLI denies a hook process that has more
  than 8 MiB of text in its arguments, whatever the text is, writes included. The check of 8 s
  read the clock once for each call, so one call of 80 MB on Cursor, or a field of 40 MB before a
  field that writes `.reports/x.json` on Copilot CLI, ran past the 10 s of the hook, which kills
  it, and a hook with no answer lets the call run. The guard sums the lengths of the strings of
  all its calls, plus the length of each key and 16 for each entry of an object, 8 for each item
  of an array and the length of the working folder (a measure of the work, not an exact count:
  4,000,000 entries of `"<base36>":""` took 9.4 s), and denies the call that crosses
  8 * 1024 * 1024, before it reads the text, with the first line
  "Send fewer or smaller arguments in one tool call." A call that makes the count throw is
  denied in a run too.
- In a run, the reports guards of Gemini CLI, Cursor and Copilot CLI and the tool guard of Claude
  Code and Codex deny an input of more than 16 MiB on stdin before they parse it, with the first
  line "Send fewer or smaller arguments in one tool call." and the second line "The input of this
  call is more than 16 MiB, ...". A child process, without NODE_OPTIONS in its environment, reads
  stdin and stops at 16 MiB + 1 byte, so the memory stays near 16 MiB, and an input that does not
  end by 8 s after the start of the hook gets the 8 s deny, not the kill of
  the runtime at 10 s. Before, the hook read and parsed such an input in full. The reports
  guards also deny an input that is not a JSON object (text, an empty input,
  an array), with the first line "Send the call again."; before, it was read as no call and the
  call ran. Outside a run, nothing changes.
- The reports guards of Gemini CLI, Cursor and Copilot CLI deny a call that they cannot read,
  and read a call nested 3,000 levels deep. Such a call overflowed the stack of the function
  that collects the strings of the arguments, and the adapter exited 1. On Cursor and Gemini
  CLI, an exit code other than 0 and 2 does not block the call
  ([Cursor](https://cursor.com/docs/agent/hooks), [Gemini CLI](https://geminicli.com/docs/hooks/)).
  That function walks a list, not a recursion, and each adapter calls `safeDecide`, which denies the
  call, with the first line "Send a smaller call: the guard failed on this call and blocks it.",
  when `decide` throws in a run. Cursor exits 2, as on any deny. A crash outside `decide`, such as
  running out of memory, is outside what the adapter can catch. `reportsJson` returns `false` for a
  value that is no string.
- The reports guard denies a write to `.reportſ/end.json` and `.reports/end.json.locK`, and a
  shell command that names `.reportſ/`. On a disk that ignores case, as the default disk of
  macOS does, U+017F (long s) is `s` and U+212A (Kelvin sign) is `k`, so these are the paths
  of the report files. The expressions that match `.reports`, `.json` and `.json.lock` had
  the `i` flag and no `u` flag, which folds neither letter. They have both flags.
- The reports guard denies a write to `.reports/a b/../report.json` and a write through a link
  to a `.reports` folder or to a file in it. It split the path at the space and never
  resolved `..` or links, so it saw no `.reports/` path. The guard reads each path of a
  write, and each header line of a patch, as the disk resolves it from the working folder of
  the call: where the folder `.reports/a b/` exists, the disk reads `a b/..` as `.reports`;
  where it does not exist, the write fails, and the guard still reads the `..` as text and
  denies. The guard reads the whole text of an argument as one path too, so a line break in
  it is part of a folder name, also when a line of the text is a patch header such as
  `*** Add File: ok`; the text `*** Add File: ok`, a line break and `/../l1/x.json` reached
  `l1/x.json` through a link to `.reports` and passed. The header lines of a patch are read two
  ways, and a deny by either counts. Codex splits the patch at line feeds only, trims the
  white space of Unicode's White_Space from both ends of the line, and takes the rest after
  the exact start `*** Add File: ` as the path, so a path may have a carriage return inside
  or a space at its start. The broader reading ends a line at each line break of that set
  (U+0085, U+2028, U+2029, `\v`, `\f`, `\r`) and also drops the white space at the left of the
  path. A link named `lk` and a carriage return and `X` to `.reports`, and the patch
  `*** Add File: lk` and a carriage return and `X/x.json`, passed when the guard read only the
  broader line; so did a link named with a leading space and `*** Add File:  lk/x.json`.
  U+0085 (NEL) before `*** Add File: l1/x.json` passed when the guard used the `\s` of
  JavaScript, which lacks it. The guard reads each path two ways: as the kernel opens it, with each
  `..` applied to the folder that the part before it resolves to, and as a tool that cuts each `..`
  out of the text before it opens the file; the second reading joins the path to the working
  folder and follows each link of the result. A deny by either reading counts. With
  `lnk -> deep/d1/d2` and `l2 -> art/.reports`, the kernel opens `lnk/../l2/x.json` as
  `deep/d1/l2/x.json`, which is not there, and a tool that cuts `lnk/..` first writes
  `l2/x.json`, in `.reports`: the guard denies it. The second reading runs for each path that has a
  `.` or `..` part or an empty part, and for each path of more than 4,096 characters, which
  no disk opens, with or without `..`: `x/../` 1,000 times and then
  `.reports/a b/../report.json` is denied, and so is `../` 1,400 times, the working folder
  without its first `/`, and `/l1/x.json`; so is `./` 2,100 times and then `l1/x.json`, and
  `/` 4,100 times and then the working folder and `/l1/x.json`, which passed. A relative
  path is joined to the text of the working folder, to the folder that its links lead to, and
  to what `fs.realpathSync` returns for it, because a tool may resolve against any of them:
  with the working folder `lnk -> deep/d1/d2`, `d2/y -> other/inner` and
  `deep/d1/l4 -> .reports`, `y/../../l4/x.json` is `l4/x.json` next to `lnk` for the kernel
  and the text, and `deep/d1/l4/x.json` against the folder that the link leads to. The cut runs in
  one pass; `path.posix.normalize` took 26 s on 990 KB of `../`. The paths of one call share 16,384
  steps, one for each part of a path, `.` and `..` too; a call that needs more is denied with "Write
  fewer files in one call, each with a short path and no link." A path through more than 40 links,
  or through a link loop, is denied with "Remove the link loop from the path."
- The tool guard and the reports guard read a line of 250,000 spaces in under 5 ms (0.2 ms
  for the patch line and 4 ms for the shell command, measured). Three regular expressions
  took time in the square of the length of such a line or path. The one that reads the header
  line of a Codex patch (`*** Add File: <path>`) took 31 s on `/a`, 250,000 spaces and `x`.
  The one that strips a trailing `2>&1` from a shell command took 33 s on a command with
  250,000 spaces and then `x`. The one that checks a write for a path `.reports/*.json` took
  5 to 11 s on 250,000 characters of repeated `.reports/`. The tests assert 1 s for each.
  A guard cannot stop a regular expression at its time limit, and a hook that outlasts its
  timeout lets the call run. In Codex 0.169.0 a hook that times out marks the hook run as
  failed and the tool call continues
  ([`codex-rs/hooks/src/engine/command_runner.rs:369-379`](https://github.com/openai/codex/blob/d32063f96c2dff1dc96af839b3952abb6acfeda4/codex-rs/hooks/src/engine/command_runner.rs#L369-L379),
  [`codex-rs/hooks/src/events/pre_tool_use.rs:205-218`](https://github.com/openai/codex/blob/d32063f96c2dff1dc96af839b3952abb6acfeda4/codex-rs/hooks/src/events/pre_tool_use.rs#L205-L218)
  and [`codex-rs/core/src/hook_runtime.rs:239-247`](https://github.com/openai/codex/blob/d32063f96c2dff1dc96af839b3952abb6acfeda4/codex-rs/core/src/hook_runtime.rs#L239-L247),
  all at tag `rust-v0.169.0`, commit `d32063f96c2d`). Claude Code before 2.1.295 runs the call
  too (the entry about `onFailure: "block"` in this file), as do Cursor and Copilot CLI
  (`modules/core/docs/reports-guard.md`, "Globs: the cost of fs.globSync"). The Codex hook
  timeout is 120 s in `modules/core/settings/codex/config.toml`. By extrapolation, the old
  expression for the patch header passes 120 s at about 500,000 characters of spaces, the one
  for `2>&1` at about 475,000, and the one for `.reports/` at about
  850,000 characters. Each expression is one scan of the line or of the words of the text,
  with the same result on every input that the tests compare.
- The headless Chrome of `render-mockups.cjs` and of the `preflight` verb starts with
  `--use-mock-keychain` and `--password-store=basic`. Before, Chrome on macOS opened the
  keychain and could show the dialog "A keychain cannot be found to store" to the person at
  the screen. Each launcher also kills its browser when its node process exits, so an exit
  that skips the stop of the browser leaves no browser running.
- A check and a push check read the newest version of a type from `index.json`: the newest
  version that it lists and no cancelled run wrote. Before, they read the highest version
  folder, so a folder that an earlier pull left, and that `index.json` does not list,
  decided the version that a push was compared with. Only with no `index.json`, or one that
  does not list the name of the type, the highest version folder counts.
- `checks.cjs report` reads and writes `.reports/results.json` under the lock
  `.reports/results.json.lock`, as `findings` does with its lock, so that reports checked
  at once lose no entry. Before, two checks at once could drop an entry, and a reviewer
  could fix its report more than 2 times in a row. `report` exits 3 when the lock still
  exists after 10 s, and the deny rules of `.reports` cover the lock.
- Rules 1, 2, 4 and 8 of `scripts/check.sh` read a file that starts with a UTF-8 byte
  order mark as they read the same file without it. Before, rules 1, 2 and 8 read the front
  matter of such a file as its body, and rule 4 missed a list item or a code fence on its
  first line.
- A crash of `checks.cjs` in the end check, at load or while it runs, ends the session on
  every runtime, with "Send this error to the harness maintainers: the end check crashed,
  so the session ended without checking its drafts and reports." first, then the error and
  its stack. `end-gate.cjs` runs `checks.cjs` through a runner that exits 4 on the crash.
  Before, node exited 1 for a script that did not load, the status of findings, so the
  session went on and ran the same check again at each end, with no count.
- On Gemini CLI, Cursor and Copilot CLI, the guard of `.reports/*.json` also denies a shell
  command that reaches `.reports` through a glob, such as `cat .rep*/starts.json`, through
  quotes, backslashes, `$'...'` or a `~` in a word, or through `$`, a backtick or `eval`
  together with a `.r` with no letter, digit or `_` before it, as in `d=.rep; cat $d/x`.
  The last rule also denies an ordinary command, such as `ls $HOME/.rustup`, and passes
  `grep -n "foo$" src/b.rs`. The guard splits the command into words in Node and expands
  each glob with `fs.globSync` from the working folder of the command. Before, it denied
  only a command whose text contained `.reports`. The Cursor `beforeShellExecution` hook
  passes each command that the guard can deny. A guard that crashes or runs past the
  timeout of 10 seconds lets the call run on Cursor and Copilot CLI.
- On Cursor, the guard of `.reports/*.json` prints nothing and exits 0 on a call that it
  does not deny, and never prints `permission: allow`. A deny exits 2.
- `checks.cjs proposal` takes no heading and no list item from a line in a code block when
  it compares `## Sources` with `sources.json`, and takes only the first line of each top
  item as a source, as the check of the form of `## Sources` reads them. Before, a `#` line
  in a code block ended the list early, a fenced `## Sources` line before the section
  started a false list, and a nested item or a break such as `* * *` became a source, so the
  check reported "Add … to sources.json" or "List … under ## Sources" for a proposal that
  lists the same sources in both. `checks.cjs` also takes no heading from a line in a code
  block when it counts the sentences of `## Summary`. Before, a `#` line in a code block
  ended the summary there, so the check counted the sentences of only a part of it.
- `checks.cjs report` reads the last line that is only one of the agent's last words, such
  as `done`, with no indent, and with a blank line or the end of the report after it, as the
  report's last word. A line in a code block is no last word. Before, a proposal writer's
  report with a list of sources after `done` failed the check, and the run pushed no
  proposal. Lines after the last word are no finding, and the check reads their lists and
  `Blocked:` lines with the rest of the report. The report rule of every agent, the report
  sections of `reviewing-drafts` and `exploring-code`, and the agent template of
  `writing-agents` now state that any other line, such as a list of sources, goes before the
  last line.
- An agent of `analyze-request` no longer searches `.qory/repositories` when qory did not
  create it, which made Glob end with "Directory does not exist". The session of
  `workflow-analyze-request` checks once for the folder with `find`, before the first
  agent, and gives each agent that reads the working folder the line
  "Further repositories: yes" or "Further repositories: no". `exploring-code` and
  `checking-questions` search or list the folder only with "yes", and drop the claims that
  an empty Glob or a failed `ls` shows that there is no further repository.
- `render-mockups.cjs` measures each area of a page taller than 800 px where the picture
  shows it. Before, the browser laid out such a page 15 px narrower, beside a scrollbar
  that the picture of the whole page lacks, so each area was off by up to 15 px. The browser
  now starts with `--hide-scrollbars`. Found in the first render in Chromium 153.
- `render-mockups.cjs` accepts a marked element that ends less than 1 px past the foot or
  the right edge of the picture, and cuts its area at that edge. Before, a link at the foot
  of a page failed the render with "has no box inside the picture", because Chromium gives
  the page's height in whole pixels and the link's box in fractions of a pixel.
- The warning of `render-mockups.cjs` for a missing file under the checkout or the artifact
  folder states "no such file". Before, it stated "outside the allowed files", so a designer
  looked for a wrong folder instead of a wrong name. A missing file outside them still gets
  "outside the allowed files", so that a page learns nothing about the files there.
- `render-mockups.cjs --unpack` checks every screen of `screens.json` before it writes a
  page, and on a file that is no JSON or has no list of screens states "Write each page
  anew, with no --unpack". Before, such a file ended the script with a JavaScript stack
  trace, and a bad screen after a good one left the good one's page behind, with the advice
  to render again from pages that did not exist.
- The styling test of `render-mockups.cjs` also compares the text colour and the underline
  with the browser's defaults. Before, a menu link that the target's loaded sheet styled
  only by colour and underline failed the render with "default computed styles", and the
  skill forbids the one line that turns the test off. `designing-mockups` lists the two
  properties.
- Each failure of `render-mockups.cjs` about a marked element names it by its tag, its
  `data-to` and its label, such as `<a data-to="settings"> "Back" has no box inside the
  picture`, and the styling test lists each element with default styles. Before, a failure
  named only the `data-to`, so two links to the same screen could not be told apart, and the
  styling test gave only a count.
