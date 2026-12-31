// Tests of the workflow implement-fast-track, the Build session of the fast track: its skill,
// its agents and its stack entry, and scripted sessions that make a change to a translation
// file and to a button label in a code file, each with the short build report and the text of
// the change, end on a failed proof and on a red lint check with a point, go on when no
// picture of a page can be taken, and run a second pass for an open finding. The tests of
// review-fast-track, the review session of the fast track, follow: its skill, its group
// and its stack entry, and a round with one reviewer on a work item with no build plan.
// scripts/check.sh runs them. A session is a script of the calls that the skill lists, on a
// checkout with a qory stub: a push runs the push check of its type and stores the version in
// a store folder, a pull copies the store into the artifact folder, and a verdict is a line in
// a log.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const MODULES = path.join(ROOT, 'modules');
const CORE = path.join(MODULES, 'core');
const SOFTWARE = path.join(MODULES, 'software-factory');
const SCRIPT = path.join(CORE, 'skills/running-a-workflow/checks.cjs');
const PUSH = path.join(SOFTWARE, 'skills/running-a-software-workflow/workflow-checks.cjs');
const { main } = require(SCRIPT);
const { watch } = require('./first-line.js');
const { rootOnly, firstOnPath } = require('./root-only.js');
// PICTURE is the line of the build report of the fast track for the pictures of page.
const PICTURE = (page, widths = '360, 768 and 1280') => 'Check the pictures of the changed page ' +
  `${page} at ${widths} pixels wide, in screenshot page-${page.slice(1).replace('/', '-')} ` +
  'under Outputs of Build.';
const { PAGE_WIDTHS, SCREENSHOT_MOST_FILES } = require(path.join(__dirname, '..',
  'modules/software-factory/skills/running-a-software-workflow/lib/capture.cjs'));
const homes = require('./composed-home.js');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'implement-fast-track-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

let folders = 0;
const fresh = (name) => {
  const dir = path.join(tmp, `${name}-${++folders}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};

const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8');
const skill = (name) => read(SOFTWARE, 'skills', name, 'SKILL.md');
const agent = (name) => read(SOFTWARE, 'agents', `${name}.md`);
const WORKFLOW = skill('workflow-implement-fast-track');

// section returns the text of the ## section of text with that title, up to the next ## heading.
function section(text, title) {
  const at = text.indexOf(`\n## ${title}\n`);
  assert.notEqual(at, -1, `no section ${title}`);
  const rest = text.slice(at + 1);
  const next = rest.indexOf('\n## ', 1);
  return next === -1 ? rest : rest.slice(0, next);
}

const oneLine = (text) => text.replace(/\s+/g, ' ').trim();

// contains asserts that text, with its white space joined to single spaces, contains phrase.
function contains(text, phrase) {
  assert.ok(oneLine(text).includes(phrase), `no "${phrase}"`);
}

// inOrder asserts that each phrase is in text, with its white space joined, in that order.
function inOrder(text, ...phrases) {
  const line = oneLine(text);
  const at = phrases.map((phrase) => line.indexOf(phrase));
  assert.ok(at.every((place) => place >= 0), `a phrase is missing: ${phrases[at.indexOf(-1)]}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at, `the order is ${at}`);
}

// ---- The skill, the agents and the stack ----------------------------------------------------

test('the session reads the approved proposal, starts the developer once and commits before the checks', () => {
  assert.match(WORKFLOW, /\nThis workflow requires subagents\.\n/);
  contains(WORKFLOW, 'The developer is ${qory:agents/developer}.');
  // The description states the two kinds of step: small-change, and fix:p<N> per point.
  assert.doesNotMatch(WORKFLOW, /as the one step small-change/);
  const order = section(WORKFLOW, 'The order of the run');
  inOrder(order, 'Pull, then run `<qory> work-item show`', '`<skill folder>/checks.cjs resume` once',
    'whose `id` is its `approved_version`', '`<start>/proposal/main/v<N>/proposal.md`',
    'the first line of `## Track`', '`findings open <in>/open-findings.json`',
    'Each line `Fix first: <id>` or `Left unfixed: <id>` is one finding.',
    '`<skill folder>/checks.cjs feedback points`',
    // Catches: a part that a conflict took off the branch, and that no developer makes again.
    'With a line "Went back: <path>" of `fixes`, go on with step 6, and in "The step", give ' +
    '`step begin` one more file, `<path>`, and the developer the "Fix first:" lines above that ' +
    'line, then "The branch lost this part, with its tests: make it again, also when a point ' +
    'of feedback asked for it."',
    // Catches: a developer that gets the points of a check that was written again since.
    'When one of those lines is "Fix first: The acceptance checks must be written again.", ' +
    'give the developer none of them, and not "The branch lost this part". With no line "Went ' +
    'back:", run',
    '`<skill folder>/checks.cjs film pages --way start --inputs <inputs>`', 'Do "The step".',
    'Do "A point of feedback" for each open point of step 4',
    '`<skill folder>/checks.cjs film pages --way end --inputs <inputs>`. When it prints "Way: ' +
    'pictures", do "The pictures alone". After that, and after any other line or exit, do ' +
    '"The submission", then "The end".');
  // The developer gets each open finding with its problem and its proof.
  contains(section(WORKFLOW, 'The step'), 'For each open finding, also pass its `Fix first:` ' +
    'or `Left unfixed:` line with its `Problem:` and `Proof:` lines, its `replies` and ' +
    '`disputed`, and the path of `open-findings.json`.');
  // The points are those that analyze-feedback sorted, as feedback points prints them: only a
  // point with no done row fix:p<N> after the newest done revert, as implement-plan builds a
  // point.
  contains(order, 'Run `<skill folder>/checks.cjs feedback points`. Each line `Fix first: ' +
    'p<N>: <change>` is one open point of feedback');
  // The script decides the way, so the skill has one line of it per way and no record to weigh.
  inOrder(order, 'Its one line is the way of this session:', '"Way: build": go on with step 6.',
    '"Way: pictures": do "The pictures alone", then steps 2 to 4 of "The submission", then ' +
    '"The end", and none of steps 6 to 8.',
    '"Way: report": start no agent and begin no step. Do steps 2 to 4 of "The submission", ' +
    'then "The end", and none of steps 6 to 8.');
  assert.doesNotMatch(oneLine(order), /build-ledger\.json|picture (?:is |was )?due/i);
  const alone = section(WORKFLOW, 'The pictures alone');
  inOrder(alone, 'Start no agent but in step 6 of "Pictures", change no file of a checkout',
    '`step begin small-change ' +
    'implement-fast-track --inputs <inputs> --notes <file>...`', '`<folder>/.reports/ledger.json`',
    'Do "Pictures".', 'Run `step end small-change done`, with `--pushed`');
  contains(section(WORKFLOW, 'A session with no commit'), '`--pushed` as step 8 of "The step" ' +
    'lists');
  // Each open point is a step of its own, with its reply.
  const point = section(WORKFLOW, 'A point of feedback');
  contains(point, 'Run `step begin fix:p<N> implement-fast-track --inputs <inputs> <F file>`');
  assert.doesNotMatch(oneLine(order), /"the notes" of `running-a-workflow`/);
  contains(read(CORE, 'skills/running-a-workflow/SKILL.md'), '"The notes" are the `notes` with ' +
    '`kind` `request_changes`, `move` or `escalation`');
  // The commands come from the approved proposal: the session types none.
  contains(order, 'Type none of the commands of `## Commands`.');
  const step = section(WORKFLOW, 'The step');
  // The commit comes before prove and freeze: on the fast track both read only commits, and
  // freeze makes none.
  inOrder(step, '`step begin small-change implement-fast-track --inputs <inputs> --notes ' +
    '<file>...`',
    'Start the developer', 'Do "Pictures".', 'Commit the change as "The end" lists',
    '`<skill folder>/checks.cjs prove --inputs <inputs>`', '`run lint --inputs <inputs>`',
    '`run build --inputs <inputs>`', '`freeze <step> --inputs <inputs>`',
    '`step end <step> done --report <file>`');
  contains(WORKFLOW, '`<step>` is `small-change` in "The step", and `fix:p<N>` in "A point ' +
    'of feedback".');
  // A point is its own step, so the step small-change no longer replays past a point.
  assert.doesNotMatch(oneLine(step), /the review of the round finds that the change does not/);
  contains(step, 'Any other call that exits with 1, a `run` whose last line says red, a `run ' +
    'locked` whose record has the `state` `red`, or a red `freeze`, whose last line starts ' +
    'with "Froze nothing" or "Checked": do "A step that fails", and run no later call.');
  // A session with no commit since its start commit is no failed proof of a change: the first
  // line of prove decides it, not whether step 6 made a commit. The change that an earlier run
  // committed counts as done only in step small-change with no open finding.
  contains(step, 'When the first line of `prove` starts with "Commit the change of the fast ' +
    'track", do "A session with no commit", and run no later call.');
  contains(step, 'In a step `fix:p<N>`, or with an open finding, when the first line of ' +
    '`prove` is "The branch already has the change.", do "A session with no commit", and run ' +
    'no later call.');
  const none = section(WORKFLOW, 'A session with no commit');
  contains(none, 'skip "The submission", and do "The end"');
  contains(none, '"The build report did not change, so the run pushed no new version."');
  contains(section(read(CORE, 'skills/running-a-workflow/SKILL.md'), 'The end'), 'end with "The <output> did not ' +
    'change, so the run pushed no new version."');
  // The cause of that case is in the list of "A step that fails", once.
  contains(none, 'With no open finding, do "A step that fails".');
  contains(section(WORKFLOW, 'A step that fails'), 'a session with no commit and no open ' +
    'finding: "the run changed nothing"');
  // Each call of the checks script on the change has the inputs of the run, which have the track.
  // `prove` alone is the name of the verb in a sentence, not a call.
  for (const call of step.match(/`(?:<skill folder>\/checks\.cjs )?(?:prove|run lint|run build|freeze small-change|step begin small-change)[^`]*`/g)) {
    if (call !== '`prove`') assert.match(call, /--inputs <inputs>/, call);
  }
  // The step runs lint and build, and run locked only with locked checks. Only a kind with tests
  // has run types and run targeted, in a separate section.
  assert.doesNotMatch(step, /run types|run targeted/);
  contains(step, '`run build --inputs <inputs>`, with locked checks `run locked --inputs ' +
    '<inputs>`, and `freeze <step> --inputs <inputs>`');
  // One start of the developer, and no debugger.
  assert.doesNotMatch(WORKFLOW, /debugger/);
  contains(section(WORKFLOW, 'A step that fails'), 'Start no agent again');
});

test('a kind with tests passes lint, types, build and tests before its commit, else it is taken back', () => {
  // The kinds of the skill are those that the data gives the member needs_tests.
  const { kind_data: kinds } = require(path.join(SOFTWARE,
    'skills/running-a-software-workflow/short-path.json'));
  const listed = /The \*\*kinds with tests\*\* are ([^.]+)\./.exec(oneLine(WORKFLOW))[1];
  assert.deepEqual([...listed.matchAll(/`([^`]+)`/g)].map((one) => one[1]),
    Object.keys(kinds).filter((kind) => kinds[kind].needs_tests));
  const step = section(WORKFLOW, 'The step');
  // The checks come before the pictures, as a push of a picture cannot be taken back.
  inOrder(step, 'For a `blocked` report in a kind with tests, first do "Take the change back".',
    'Any other `blocked` report in a kind with tests ends the step as "A step that fails" ' +
    'lists, in `a version update` also one that "A failed install" of ' +
    '`running-a-software-workflow` lists.',
    'For a kind with tests, do "The checks before the commit". Do "Pictures".',
    'Commit the change as "The end" lists', '`<skill folder>/checks.cjs prove --inputs <inputs>`',
    'For a kind with tests, run no lint and no build here');
  const text = section(WORKFLOW, 'The checks before the commit');
  inOrder(text, '`run lint --inputs <inputs>`', '`run types --inputs <inputs>`',
    '`run build --inputs <inputs>`', '`run targeted --inputs <inputs>`, with no path',
    'for each folder of the change, but only where `## Track` lists a file or the step changed ' +
    'one.',
    // The change stays for the second try of a call with wrong arguments: without it, the call
    // would check the unchanged code.
    'When one exits with 1 or 3, or with 2 also on the second try that "Failures" of ' +
    '`running-a-workflow` lists, or its last line says red or starts with "Ran no test ' +
    'command", run no later call, and do "Take the change back"',
    'end as "Failures"', 'A red `run` whose output in `.reports/runs/` says that a variable is ' +
    'not set, such as `Missing required env var: SITE_URL`: do "A variable that is not set".',
    'do "A step that fails", in `a version update` for a failed install in place of "A ' +
    'failed install" of ' +
    '`running-a-software-workflow`');
  contains(read(SOFTWARE, 'skills/running-a-software-workflow/SKILL.md'), 'before every line ' +
    'of your workflow for that call or report that does not name this section');
  // "A step that fails" reads the start of these lines.
  for (const start of ['`Blocked: the change needs the Standard track:',
    '`Blocked: the update gets another version:']) {
    contains(agent('software-developer'), start);
    contains(section(WORKFLOW, 'A step that fails'), start);
  }
});

test('with locked checks, the developer gets their paths and the step runs them ' +
  'before freeze', () => {
  // write-acceptance-checks locked a check of each Tests criterion before the change (1333).
  const step = section(WORKFLOW, 'The step');
  contains(step, 'With locked checks, also pass the line `Locked checks: <path>, <path>. ' +
    'Change no locked check.`, with the `path` of each entry of `checks` in ' +
    '`<folder>/acceptance-lock/main/v<L>/acceptance-lock.json`, where `<L>` is the newest ' +
    'version with no `cancelled` set to `true`.');
  inOrder(step, '`run build --inputs <inputs>`', 'with locked checks `run locked --inputs ' +
    '<inputs>`', '`freeze <step> --inputs <inputs>`');
  // The record's state decides, not the words of the last line: a locked file changed during
  // a check leaves 0 red on that line, and the record red.
  contains(step, 'a `run locked` whose record has the `state` `red`');
  contains(step, 'The line "The output and the record are in .reports/runs/, as <id>." of `run ' +
    'locked` names its record, `<folder>/.reports/runs/<id>.json`.');
  contains(section(WORKFLOW, 'A step that fails'),
    '- a red `run locked`: "its acceptance checks failed";');
});

test('the session starts only the developer and the submission writer, and records no verdict', () => {
  const started = [...new Set(WORKFLOW.match(/\$\{qory:agents\/[a-z-]+\}/g))].sort();
  assert.deepEqual(started, ['${qory:agents/developer}', '${qory:agents/submission-writer}']);
  // The review is the next session of the loop, and qory sends the verdict of the round.
  contains(section(WORKFLOW, 'The end'), 'Commit every change before you end, but remove an ' +
    'untracked Result file of a check.');
  contains(section(WORKFLOW, 'The end'), 'Do "The end" of `running-a-workflow`, and run no ' +
    'verdict command.');
  assert.doesNotMatch(WORKFLOW, /run verdict|-reviewer|review-implementation/);
});

// The name of the fast track, from short-path.json, in the title and the heading of the
// report of an escalation.
const named = (id) => `${id[0].toUpperCase()}${id.slice(1).replace(/-/g, ' ')}`;
const FAST = named(require(path.join(SOFTWARE,
  'skills/running-a-software-workflow/short-path.json')).track);
// The texts of the points of an escalation, which have no fix: the buttons of the escalation
// are the steps for the member.
const KIND_TEXT = (kind, changes) => `The change is not ${kind}: ${changes} of another kind.`;
const AREA_TEXT = (area) => `The change touches ${area}, a sensitive area.`;
const TRACK_TEXT = `The approved proposal has no ${FAST} change.`;

test('a change that is not for the fast track goes to a member: the skill lists the three cases, the report and the points', () => {
  const text = section(WORKFLOW, 'Escalation');
  contains(text, 'in the first of these cases');
  // The session reads no finding for the first case: the first line of the script decides.
  contains(text, 'an open finding: after step 1 of "The step", run step 2 of this section ' +
    'before any agent starts, but not after "Replay small-change".');
  contains(text, 'With exit 0 and a first line other than "No case.", start no agent and ' +
    'change no file. Run `step end small-change failed --escalated finding`, then do steps 2 ' +
    'to 4 of this section.');
  contains(text, 'With the first line "No case.", go on with step 2 of "The step".');
  // The push is in the section, and it runs no report-build of "The submission".
  contains(text, '`<qory> artifact push build-report <folder>/build-report.md`. When the ' +
    'push fails, run steps 2 and 3 again, at most twice more.');
  assert.doesNotMatch(text, /step 4 of "The submission"/);
  contains(text, 'a red `prove` that step 7 of "The step" sends to "Escalation";');
  contains(text, 'a red `freeze` with none of the two lines that "A step that fails" lists');
  // After a red prove or freeze, "No case." is a fault, read from the same line.
  contains(text, 'With the first line "No case." after a red `prove` or `freeze`, end as "A ' +
    'step that fails" lists');
  assert.doesNotMatch(text, /With exit 1, leave this section|With exit 1 after a red/);
  inOrder(text, 'Run `step end <step> failed --report <file>`',
    'Run `<skill folder>/checks.cjs report-build --fast --escalate --inputs <inputs>`',
    'Run `<skill folder>/checks.cjs check build-report --inputs <inputs> <folder>/build-report.md`',
    'End as "Points" of `running-a-workflow` lists');
  assert.doesNotMatch(text, /Its `fix` is|Switch to|Run another round/);
  contains(section(WORKFLOW, 'The step'), 'Otherwise, with an open finding, do the first ' +
    'case of "Escalation" before step 2.');
  // The skill parses no line of a finding for the prefix.
  assert.doesNotMatch(WORKFLOW, /after the last `\): `/);
  // The cause of a red report-build of "The submission" is in the section.
  contains(section(WORKFLOW, 'The submission'), 'Otherwise end as "A step that fails" lists, ' +
    'without its `step end`, with the cause "the change did not pass the check of the Fast ' +
    'track".');
  contains(section(WORKFLOW, 'The step'), 'Any other `prove` that exits with 1: do ' +
    '"Escalation", and run no later call.');
  contains(section(WORKFLOW, 'A step that fails'), 'goes to "Escalation" instead.');
  // No point of a failed step has a fix: the buttons of the escalation are the steps.
  assert.doesNotMatch(section(WORKFLOW, 'A step that fails'), /`fix`|Switch to/);
});

test('the session writes the short build report after the step, checks it and pushes it', () => {
  const text = section(WORKFLOW, 'The submission');
  inOrder(text, 'Start ${qory:agents/submission-writer} in the foreground',
    '`<folder>/.reports/submission-writer-1.md`',
    'Run `<skill folder>/checks.cjs report-build --fast --inputs <inputs>`',
    'Run `<skill folder>/checks.cjs check build-report --inputs <inputs> <folder>/build-report.md`',
    '<qory> artifact push build-report <folder>/build-report.md');
  contains(text, 'with the input file\'s path, `<folder>`, the path of the proposal');
  // The lines that end the run are those of implement-plan, word for word.
  const pattern = section(skill('workflow-implement-plan'), 'The submission');
  for (const line of ['"The change is not ready, because the text of the change still breaks ' +
    'the rules for it."', '"The change is not ready, because the build report differs from ' +
    'the records of the run."', '"The run could not push its build report."']) {
    contains(text, line);
    contains(pattern, line);
  }
  // The submission writer reads the proposal in place of the build plan.
  contains(agent('submission-writer'), 'In implement-fast-track, which has no build plan, it ' +
    'contains the path of the approved `proposal.md` in its place');
  contains(section(skill('writing-submissions'), 'The fast track'), '`## Change` has one item: ' +
    'the exact change of the first line of `## Track`');
});

test('the text of the change states only why the change is needed and what changed', () => {
  // Catches: a description that lists what was left out, a known limit or a check that did not run.
  const written = skill('writing-submissions');
  contains(section(written, 'The file'), 'The text after it has two parts and nothing else: ' +
    '`## Problem`, why the change is needed, and `## Change`, what changed.');
  // The parts that the steps left out go to a file of their own, not to the text of the change.
  assert.doesNotMatch(oneLine(written.replace(section(written, 'The parts that the steps left ' +
    'out'), '')), /Disclosed|Left out|known limit|did not run|not built/);
});

test('a change that shows on a screen never stops the run, and the session takes pictures of a criterion or a screen file', () => {
  const text = section(WORKFLOW, 'Pictures');
  contains(text, 'No exit of a call of this section ends the run or fails the step.');
  inOrder(text, 'In the first step of this session, remove `<folder>/.film/pages/`.',
    // The script alone decides what to film.
    'Run `<skill folder>/checks.cjs film pages --due --inputs <inputs>`',
    'and, when a developer ran in this step, `--report <file>` for its report.',
    'With "Pages: none: <reason>", write',
    'With an exit other than 0, write',
    'Run `<skill folder>/checks.cjs film pages <path>... --inputs <inputs>` with each path or name of ' +
    'that last line',
    'with `--folder <name>` for a folder of the change whose section of the proposal has the ' +
    '`serve` row, and with a tool timeout of at least 600 s.',
    'Run each line `Push: <arguments>` that step 3 printed as `<qory> <arguments>`.',
    'With 4, or after a third failure, remove the files of that line',
    'When the last line of step 3 is `Still due: \'<path>\'...`, do steps 3 to 5 with those paths.',
    // One start of the developer corrects the files of all pages, each once.
    'When lines "No picture of <name>: <why>" of step 3 have a name, not a path, do this once: ' +
    'start the developer with all these lines, for no attempt, and do steps 3 to 5 with their ' +
    'names. Its report is never the `--report` of the step.',
    'When each push of step 4 exited with 0, run each line `Withdraw: <arguments>` of the last ' +
    'call of step 3');
  // Each picture that is not taken has its reason in the output of the session.
  for (const line of ['write "Pictures: <reason>" in your output, and end this section', '"The run took no picture of the changed pages: " and its first ' +
    'line in your output, and end this section', '"The run took pictures of <the path> and could not ' +
    'push them: "']) {
    contains(text, line);
  }
  // The section has no way to choose: no step sends the session to another one, and it names
  // neither screens nor the first line of --due.
  assert.doesNotMatch(oneLine(text), /\bscreens\b|go on with|skip|step-files|Pictured|Picture due/);
  assert.doesNotMatch(oneLine(WORKFLOW), /takes? no picture yet|has no `serve` row/);
  contains(agent('software-developer'), 'so that the session runs `film pages` for them');
  // The section "Failures" ends the run on an exit 3 or 4 of the checks script, or on a second
  // exit 2, and lists the calls of "Pictures" as the exception.
  contains(section(WORKFLOW, 'Failures'), 'an exit of the checks script with 3 or 4, or with 2 ' +
    'also on the second try that "Failures" of `running-a-workflow` lists, but in ' +
    '"Pictures" and in step 8 of "The order of the run", end the run');
  // No rule of the skill ends the run on a changed screen, and none asks for a demo scenario.
  assert.doesNotMatch(WORKFLOW, /demo scenario|mockup/i);
  assert.doesNotMatch(section(WORKFLOW, 'A step that fails'), /screen|page|picture/i);
  // The developer lists the pages in its report.
  assert.match(section(agent('software-developer'), 'Expected output'), new RegExp('\\nPages: ' +
    '<none, or the address path or "<name>" of each page that shows the change>\\n' +
    'No picture: <the page>: <why>\\n'));
});

test('the developer takes ## Track with the points of feedback as the approved plan, and ends with Left out:', () => {
  const text = agent('software-developer');
  assert.match(text, /\ndescription: [^\n]*Use in implement-plan, for the first two changes of a step, and in implement-fast-track, /);
  // The approved plan is ## Track with the points of feedback.
  contains(section(text, 'Guardrails'), 'On the fast track, which has no build plan, the ' +
    'approved plan is `## Track` of the approved proposal with the points of ' +
    'feedback that you get: change only the files that the first line of `## Track` lists in ' +
    'code spans, in `a version update` also the tests, code and settings that the new versions ' +
    'need changed, and the files of the same kind that a point needs: in `a version update`, `an ' +
    'undo of a merged change` and `a removal of unused code` only documents, in `a small bug ' +
    'fix` and `a tests-only change` tests and documents, and in every kind the test file ' +
    'of a withdrawn criterion on the line "Added by this work item:".');
  // Catches: a developer who leaves out a lost part, as ## Track does not state a change that a
  // point of feedback asked for.
  contains(text, 'In the step `small-change`, that line is the whole change: make it as it ' +
    'states, with the part that a line "The branch lost this part" means, and change nothing ' +
    'else.');
  assert.doesNotMatch(oneLine(text), /the exact change in `## Track`/);
  // A step fix:p<N> has one point, which changes the work within the kind; a point that the
  // code already meets needs no change, and the report has the reply to the point.
  contains(text, 'In a step `fix:p<N>`, you get one point of feedback in place of the change: a ' +
    'line `Fix first: p<N>: <change>`');
  contains(text, 'meet it, also where it changes the exact change of that line or needs another ' +
    'file of the same kind, and change nothing that it does not state.');
  contains(text, 'When the code already meets the point, change no file.');
  contains(text, 'A fix of a point of feedback, a step `fix:p<N>`, has the line ' +
    '`Reply: fixed: <what changed>` too.');
  // A point beyond the kind stops the developer before any change, with the line that the
  // skill reads.
  const stop = section(text, 'Stop conditions');
  contains(stop, 'In implement-fast-track, if a point of feedback asks for more than the kind ' +
    'of the first line of `## Track`, or for a file that you may not change, change no file, ' +
    'and report `Blocked: the note asks for more than the Fast track: <what the note asks for>`.');
  contains(stop, 'In implement-fast-track, if the change cannot be made as `## Track` and the ' +
    'points of feedback state it, change no file');
  assert.doesNotMatch(oneLine(stop), /neither the line nor a note lists/);
  for (const one of [section(WORKFLOW, 'The step'), section(WORKFLOW, 'A step that fails')]) {
    contains(one, '`Blocked: the note asks for more than the Fast track:`');
  }
  contains(text, 'Run only `run lint --inputs <path>` and `run build --inputs <path>`');
  contains(text, 'and for these kinds also `run types`, `run targeted` with no path and, with ' +
    'locked checks, `run locked`. Repair your change until each is green before you report. Make ' +
    'the whole change, also when you know that a check is wrong. When the only red left is a ' +
    'locked check that fails though its criterion is met, also in `run targeted`, report ' +
    '`Blocked: the check of <ac-N> is wrong: <why>`, with `<why>` in at most 20 plain words, ' +
    'with no path and no quotes. Then "Change:" also says what the check expects and what the ' +
    'right change has in its place, with only the few lines that show it. Report the same ' +
    '`Blocked:` line for an open blocking finding that asks to change a locked check, while ' +
    'the check has the problem. Once it was written again without the problem, report `Reply: ' +
    'fixed: the check was written again`. When you cannot ' +
    'repair another red one, such as with no `test` ' +
    'command, a variable that is not set, ' +
    'or an undo, report `done` with its last line under ' +
    '"Checks:", and the session ends the run:');
  // Catches: a version update that stops at an install that fails on its old lockfile.
  contains(text, '- `a version update`: also `command`. Write the lockfile again, as "Change ' +
    'commands" of `running-checks` lists, before you run a check.');
  contains(stop, '- If the first line of a `run` or `command` starts with "Report to a member ' +
    'that the install command", report `Blocked: the install command of qory.yaml failed`. But ' +
    'when you changed a manifest or a version and did not write the lockfile again yet, first ' +
    'write it, then run the check again.');
  assert.match(section(text, 'Expected output'), /\nLeft out: none\n<done or blocked>\n```/);
});

test('the stack declares implement-fast-track with the proposal as its plan, and no verdict',
  () => {
  const stack = read(ROOT, 'stacks/software/qory-stack.yaml');
  assert.ok(stack.includes('\n  implement-fast-track: {name: Implement (fast track), tier: ' +
    'balanced, access: write,\n    plan: proposal, judges: false}\n'));
  const settings = JSON.parse(read(SOFTWARE, 'settings/claude/settings.json'));
  assert.ok(settings.permissions.allow.includes('Skill(harness:workflow-implement-fast-track)'));
  // qory checks the push of a session whose plan is the proposal with this scope check.
  assert.match(read(SOFTWARE, 'qory-module.yaml'),
    /\nscope_checks:\n(?: {2}[a-z-]+: \[[^\]\n]*\]\n)*? {2}proposal: \[skills\/running-a-software-workflow\/workflow-checks\.cjs, scope, --plan\]\n/);
});

// ---- A checkout, a store and a session -----------------------------------------------------

const T = '2026-11-30T10:00:00Z';
const TEXT_KIND = 'a text that the product shows';
const CODE_KIND = 'a text value in a code file';

// proposal returns an approved proposal on the fast track for the kind and the exact change,
// with serve a serve row and the App address, which film pages reads.
const proposal = (kind, change, serve) => `# Change the label of the button

## Summary

The button of the order page reads "Go". It reads "OK" after the change.

## Track

Fast track: ${kind}. ${change}

Reason: only the words that a person reads change.

## Commands

| Kind | Command | Test files | Result file | Result format | Rerun | Source |
|---|---|---|---|---|---|---|
${serve ? `| serve | \`node app.cjs\` | none | none | none | none | repository: \`package.json:15\` |

App address: \`${serve}\`
` : ''}`;

// The lint tool of the checkout: it fails while a file of src/ or locales/ has the word FIXME.
const LINT = `'use strict';
const fs = require('node:fs');
const bad = ['src', 'locales'].flatMap((dir) => fs.readdirSync(dir).map((name) => dir + '/' + name))
  .filter((file) => fs.readFileSync(file, 'utf8').includes('FIXME'));
for (const file of bad) console.log(file + ': remove FIXME');
process.exit(bad.length ? 1 : 0);
`;

// The build tool of the checkout: it fails while a file of locales/ has the word BROKEN.
const BUILD = LINT.replace("['src', 'locales']", "['locales']").replaceAll('FIXME', 'BROKEN');

const EN = (label) => `{\n  "checkout.go": "${label}"\n}\n`;
const DE = (label) => `{\n  "checkout.go": "${label}"\n}\n`;
// The label of the button is the default text of the translation call t, a text that a person
// reads: the proof masks it, and the key before it is code.
const BUTTON = (label) => `def button():\n    return Button(t("checkout.go", "${label}"))\n`;

function git(repo, env, ...argv) {
  const ran = childProcess.spawnSync('git', ['-C', repo, ...argv], { env, encoding: 'utf8' });
  assert.equal(ran.status, 0, ran.stderr);
  return ran.stdout.trim();
}

// listVersion adds version number of the artifact name of type, which the run run wrote with
// files, to the index.json at file, as qory lists a stored version; with no files, it adds a
// withdrawn one. The qory stub runs it after each push.
function listVersion(file, type, number, run, name = 'main', ...files) {
  const fs = require('node:fs');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  let entry = index.artifacts.find((one) => one.type === type && one.name === name);
  if (!entry) {
    entry = { type, name, approved_version: null, versions: [] };
    index.artifacts.push(entry);
  }
  entry.versions.push({ id: `av_${type}${number}_${process.pid}`, number: Number(number),
    writer: { kind: 'run', run_id: run || 'run-0', workflow: 'implement-fast-track' },
    at: new Date().toISOString(), files: files.map((filename) => ({ filename })),
    ...(type === 'screenshot' && !files.length ? { withdrawn: true } : {}) });
  entry.newest_version = Math.max(...entry.versions.map((one) => one.number));
  const temporary = `${file}.${process.pid}`;
  fs.writeFileSync(temporary, JSON.stringify(index));
  fs.renameSync(temporary, file);
}

// work returns a new checkout with a translation file in two languages, a code file with a
// button and a lint tool in its start commit; a folder of the artifacts that qory pulled at the
// start, with the proposal of kind and change, approved; a store and an artifact folder; a qory
// stub; and the input file with the member track, fast-track unless given, the start members
// and qory.workflow.judges set to false, as the stack entry sets it. With build set, the
// proposal has a build command, and with serve, the App address, a serve row.
function work({ kind = TEXT_KIND, change = 'The label "Go" becomes "OK" in ' +
  '`locales/en.json` and `locales/de.json`.', track = 'fast-track', build = false,
  serve = null } = {}) {
  const w = { repo: fresh('repo'), artifacts: fresh('artifacts'), store: fresh('store'),
    start: fresh('start'), bin: fresh('bin') };
  const index = { version: 1, artifacts: [{ type: 'proposal', name: 'main',
    approved_version: 'av_p1', newest_version: 1, versions: [{ id: 'av_p1', number: 1,
      writer: { kind: 'run', run_id: 'run_0' }, at: T, files: [] }] }] };
  for (const root of [w.artifacts, w.store, w.start]) {
    fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index));
    fs.mkdirSync(path.join(root, 'proposal/main/v1'), { recursive: true });
    fs.writeFileSync(path.join(root, 'proposal/main/v1/proposal.md'), proposal(kind, change, serve));
  }
  w.proposal = path.join(w.start, 'proposal/main/v1/proposal.md');
  w.log = path.join(w.bin, 'log');
  // The work item that `work-item show` prints: no note until a member writes one.
  w.workItem = path.join(w.bin, 'work-item.json');
  writeNotes(w, []);
  fs.writeFileSync(path.join(w.bin, 'index.js'),
    `${listVersion}\nlistVersion(...process.argv.slice(2));\n`);
  w.qory = path.join(w.bin, 'qory');
  fs.writeFileSync(w.qory, `#!/bin/sh
printf '%s\\n' "$*" >> '${w.log}'
case "$1 $2" in
'artifact push')
  cd '${w.store}' || exit 1
  case "$3" in
  build-ledger|build-report) ;;
  screenshot)
    [ "$4" = --name ] || exit 9
    name=$5
    shift 5
    n=1
    while [ -d "screenshot/$name/v$n" ]; do n=$((n + 1)); done
    if [ "$1" = --withdraw ]; then
      mkdir -p "screenshot/$name/v$n"
    else
      [ "$1" = --note ] || exit 9
      shift 2
      out=$('${process.execPath}' '${PUSH}' push screenshot "$@" 2>&1) ||
        { printf '%s\\n' "$out" >&2; exit 4; }
      mkdir -p "screenshot/$name/v$n" && cp "$@" "screenshot/$name/v$n/"
    fi
    '${process.execPath}' '${path.join(w.bin, 'index.js')}' '${w.store}/index.json' screenshot \\
      "$n" "$QORY_RUN_ID" "$name" $(ls "screenshot/$name/v$n")
    echo "Pushed screenshot $name version $n."
    exit 0;;
  *) exit 9;;
  esac
  out=$('${process.execPath}' '${PUSH}' push "$3" "$4" 2>&1) ||
    { printf '%s\\n' "$out" >&2; exit 4; }
  n=0
  for dir in "$3"/main/v*; do [ -d "$dir" ] && n=$((n + 1)); done
  n=$((n + 1))
  mkdir -p "$3/main/v$n" && cp "$4" "$3/main/v$n/$(basename "$4")"
  '${process.execPath}' '${path.join(w.bin, 'index.js')}' '${w.store}/index.json' "$3" "$n" \\
    "$QORY_RUN_ID"
  echo "Pushed $3 version $n."
  exit 0;;
'artifact pull')
  cp '${w.store}/index.json' "$ARTIFACTS/index.json"
  if [ -n "$3" ]; then
    rm -rf "$ARTIFACTS/$3"
    [ -d '${w.store}'/"$3" ] && cp -R '${w.store}'/"$3" "$ARTIFACTS/"
  fi
  echo "$ARTIFACTS/"
  exit 0;;
'run verdict')
  exit 0;;
'work-item show')
  cat '${w.workItem}'
  exit 0;;
esac
exit 9
`, { mode: 0o755 });
  w.env = {
    ...process.env, HOME: fresh('home'), GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Sam Example', GIT_AUTHOR_EMAIL: 'sam@example.com',
    GIT_COMMITTER_NAME: 'Sam Example', GIT_COMMITTER_EMAIL: 'sam@example.com',
    QORY_RUN_REPOSITORIES: 'example-org/shop',
  };
  delete w.env.QORY_SESSION;
  git(w.repo, w.env, 'init', '-q');
  const files = { 'README.md': 'The shop.\n', '.gitignore': 'out/\n', 'tool/lint.cjs': LINT,
    'tool/build.cjs': BUILD,
    'locales/en.json': EN('Go'), 'locales/de.json': DE('Los'), 'src/button.py': BUTTON('Go'),
    'src/orders.js': "exports.label = 'Go';\n" };
  for (const [name, text] of Object.entries(files)) writeFile(w, name, text);
  git(w.repo, w.env, 'add', '-A');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Start');
  w.startCommit = git(w.repo, w.env, 'rev-parse', 'HEAD');
  w.in = fresh('in');
  w.inputs = path.join(w.in, 'inputs.json');
  // qory.yaml sets the lint command, and the build command with build.
  const commands = { lint: 'node tool/lint.cjs', ...(build ? { build: 'node tool/build.cjs' } : {}) };
  const qory = { harness_extensions: {}, commands,
    start_commits: [{ path: w.repo, commit: w.startCommit }],
    start_artifacts: w.start, workflow: { name: 'implement-fast-track', judges: false } };
  homes.writeInputs(w.inputs, { ...(track ? { track } : {}), qory });
  return w;
}

// writeNotes writes the work item that the qory stub prints for `work-item show`, with notes,
// the open notes of the work item as Qory Apiary sends them, oldest first.
function writeNotes(w, notes) {
  fs.writeFileSync(w.workItem, JSON.stringify({ run: { number: 1, id: 'run_1',
    workflow: 'implement-fast-track' }, stage: { id: 'st_6ns22c4pav' }, notes }));
}

// The note of Request changes at Verify's gate, and the move back to Build that the return
// writes with no note.
const REQUEST = { id: 'gd_request1', kind: 'request_changes', stage_id: 'st_m1mqbeywdg',
  by: { name: 'Sam Example' }, note: 'Write "Okay" on the button, not "OK".',
  artifact_version_id: null, at: '2026-11-30T11:00:00Z' };
const RETURN = { id: 'gd_move1', kind: 'move', stage_id: 'st_m1mqbeywdg', by: null,
  note: null, artifact_version_id: null, at: '2026-11-30T11:00:01Z' };

// takePoints does step 4 of "The order of the run": it runs feedback points, and returns the
// lines Fix first: and Words of.
function takePoints(w, call) {
  const got = call('feedback', 'points');
  assert.equal(got.status, 0, got.out + got.err);
  return got.lines.filter((line) => /^(Fix first: |Words of )p[0-9]+: /.test(line));
}

// stepBegin runs step 1 of "The step": step begin with --notes and the files that the skill lists.
function stepBegin(w, call, more = []) {
  return call('step', 'begin', 'small-change', 'implement-fast-track', ...I(w), '--notes',
    w.proposal, ...more);
}

// sorted stores version number of feedback with points, as analyze-feedback pushes it before the
// session: in the store and in the artifact folder, which the pull of the stub does not fill.
function sorted(w, number, data) {
  for (const root of [w.store, w.artifacts]) {
    fs.mkdirSync(path.join(root, 'feedback/main', `v${number}`), { recursive: true });
    fs.writeFileSync(path.join(root, 'feedback/main', `v${number}`, 'feedback.json'),
      JSON.stringify(data));
  }
  listVersion(path.join(w.store, 'index.json'), 'feedback', number, 'run-triage');
}

function writeFile(w, name, text) {
  fs.mkdirSync(path.dirname(path.join(w.repo, name)), { recursive: true });
  fs.writeFileSync(path.join(w.repo, name), text);
}

// PLUGIN has the layout of the composed plugin that the checks script reads: the agents of both
// modules, the skill that the reviewers' Expected output names, and the skill that adds the
// types and the stops of software-factory. It is the plugin of Claude Code in HOME, a harness
// home that qory composed: the checks take the run's ID and the lists of the run from its
// inputs.json, which session writes.
const HOME = path.join(tmp, 'harness-home');
homes.compose(HOME);
const PLUGIN = path.join(HOME, 'claude', 'plugin');
fs.mkdirSync(path.join(PLUGIN, 'agents'), { recursive: true });
for (const module of ['core', 'software-factory']) {
  fs.cpSync(path.join(MODULES, module, 'agents'), path.join(PLUGIN, 'agents'), { recursive: true });
}
fs.cpSync(path.join(CORE, 'skills/reviewing-drafts'), path.join(PLUGIN, 'skills/reviewing-drafts'),
  { recursive: true });
fs.cpSync(path.join(SOFTWARE, 'skills/running-a-software-workflow'),
  path.join(PLUGIN, 'skills/running-a-software-workflow'), { recursive: true });
fs.copyFileSync(path.join(SOFTWARE, 'process.yaml'), path.join(PLUGIN, 'process.yaml'));

// session returns a call of the checks script in a run of the stub, from the checkout. As qory
// does, it sets qory.outbox of the inputs of w to the outbox folder of the run, call.outbox,
// and qory.run_id to the run, call.run, and writes the same bytes to inputs.json of the home
// of the plugin: HOME, or the folder above w.plugin, the harness home that screenPlugin makes.
// number is qory.session, which qory writes only on the computer of a member.
let runs = 0;
function session(w, run = `run-${++runs}`, number = undefined) {
  const env = { ...w.env, ARTIFACTS: w.artifacts, QORY_RUN_ID: run,
    PATH: `${w.bin}${path.delimiter}${process.env.PATH}` };
  const outbox = path.join(w.repo, '.qory/outbox', run);
  const data = JSON.parse(read(w.inputs));
  fs.writeFileSync(w.inputs, JSON.stringify({ ...data,
    qory: { ...data.qory, outbox, run_id: run, session: number } }));
  for (const name of ['inputs.json', 'outputs.json']) {
    fs.copyFileSync(path.join(w.in, name), path.join(w.plugin ? path.dirname(w.plugin) : HOME,
      name));
  }
  // at runs the call in the folder cwd, such as the checkout of a folder of the run.
  const at = (cwd, ...argv) => {
    let out = '';
    let err = '';
    const first = watch();
    const status = main(argv, {
      cwd, artifacts: [w.artifacts], env, plugin: w.plugin || PLUGIN, qory: w.qory,
      ...(w.preflight ? { preflight: w.preflight } : {}),
      ...(w.trusted ? { trusted: w.trusted } : {}),
      out: { write: (text) => { out += text; } },
      err: { write: (text) => { err += text; } },
      firstLine: first.firstLine,
    });
    first.check(status, err);
    return { status, out, err, lines: out.split('\n').filter(Boolean) };
  };
  const call = (...argv) => at(w.repo, ...argv);
  call.at = at;
  call.run = run;
  call.env = env;
  call.outbox = outbox;
  return call;
}

// qory runs a command of the stub, as the session runs `<qory> ...`.
function qory(w, call, ...argv) {
  const ran = childProcess.spawnSync(w.qory, argv, { cwd: w.repo, encoding: 'utf8',
    env: call.env });
  return { status: ran.status, out: ran.stdout, err: ran.stderr };
}

const logOf = (w) => (fs.existsSync(w.log) ? fs.readFileSync(w.log, 'utf8').split('\n')
  .filter(Boolean) : []);

// newest returns the parsed newest version of type in the store.
function newest(w, type, file) {
  const base = path.join(w.store, type, 'main');
  const number = fs.readdirSync(base).map((name) => Number(name.slice(1))).sort((a, b) => a - b)
    .at(-1);
  return JSON.parse(read(base, `v${number}`, file));
}

// commands returns the two commands of the code block of "The end" of the skill, each on one
// line.
function commands() {
  const block = section(WORKFLOW, 'The end').split('\n```\n').find((one) =>
    one.startsWith('git add '));
  assert.ok(block, '"The end" lists no git add');
  return block.replace(/ \\\n +/g, ' ').trim().split('\n');
}

// commitChange runs the two commands of "The end" of the skill in the checkout of w, or in
// the checkout dir, with no git identity in the environment, and returns the new head.
function commitChange(w, message, dir = w.repo) {
  const env = { PATH: process.env.PATH, HOME: fresh('home'), GIT_CONFIG_NOSYSTEM: '1' };
  const [add, commit] = commands();
  for (const command of [add, commit.replace('"<what changed>"', `"${message}"`)]) {
    const ran = childProcess.spawnSync('/bin/sh', ['-c', command], { cwd: dir, env,
      encoding: 'utf8' });
    assert.equal(ran.status, 0, ran.stdout + ran.stderr);
  }
  return git(dir, w.env, 'rev-parse', 'HEAD');
}

// developerReport is a report of the developer in implement-fast-track, with the line Pages: and
// ending with leftOut.
const developerReport = (w, files, pages = 'none', leftOut = 'Left out: none') =>
  `What you read:\n- ${w.inputs}\n- ${w.proposal}\n\nFiles:\n` +
  `${files.map((one) => `- ${one}`).join('\n')}\n\nChecks:\n- run lint: green; record r1; ` +
  `"Ran lint."\n\nChange: The label of the button reads OK.\nPages: ${pages}\n\n${leftOut}\n\n` +
  'done\n';

let reports = 0;
function report(w, name, text) {
  const file = path.join(w.artifacts, '.reports', `${name}-${++reports}.md`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

const DEVELOPER = 'software-developer,developer,thinking';
const I = (w) => ['--inputs', w.inputs];

// withOutput writes a copy of the inputs of w with an outputs.json that lists pull-request as
// required, as qory writes it for Build, and returns the path of the inputs.
function withOutput(w) {
  const inputs = path.join(fresh('in'), 'inputs.json');
  const data = JSON.parse(read(w.inputs));
  homes.writeInputs(inputs, { ...data, qory: { ...data.qory,
    outputs: [{ type: 'pull-request', required: true, schema: {} }] } });
  return inputs;
}

// begin does steps 1 to 4 of "The order of the run" and step 1 of "The step": the pull, resume,
// the points of feedback and step begin with the files that the skill lists. It returns the
// result of step begin, with the lines of the points of step 4 as points.
function begin(w, call, more = []) {
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  const points = takePoints(w, call);
  return { ...stepBegin(w, call, more), points };
}

// changed does steps 3 and 4 of "The step": the developer writes each [path, text] of files and
// its report, which report records. It returns the path of the report.
function changed(w, call, files, pages, leftOut) {
  for (const [name, text] of files) writeFile(w, name, text);
  const written = report(w, 'software-developer', developerReport(w, files.map((one) => one[0]),
    pages, leftOut));
  const reported = call('report', 'software-developer', written);
  assert.equal(reported.status, 0, reported.out + reported.err);
  return written;
}

// checks runs the four calls of step 7 of "The step" for step, each separately, and stops at
// the first red one, as the skill lists: a call that exits 1, a prove whose first line starts
// with "Commit the change of the fast track", a run whose last line says red, or a freeze
// whose last line starts with "Froze nothing" or "Checked". It returns [verb, result] of each
// call that ran.
function checks(w, call, step = 'small-change') {
  const ran = [];
  for (const argv of [['prove'], ['run', 'lint'], ['run', 'build'], ['freeze', step]]) {
    const got = call(...argv, ...I(w));
    assert.ok([0, 1].includes(got.status), got.out + got.err);
    ran.push([argv.join(' '), got]);
    const last = got.lines.at(-1) || '';
    if (got.status === 1
      || (argv[0] === 'prove' && /^Commit the change of the fast track/.test(got.lines[0]))
      || (argv[0] === 'run' && /: red[,.]/.test(last))
      || (argv[0] === 'freeze' && /^(Froze nothing|Checked)/.test(last))) break;
  }
  return ran;
}

const SUBMISSION = ['# Change the label of the order button to OK', '', '## Problem', '',
  'The button of the order page reads "Go".', '', '## Change', '',
  'The label "Go" becomes "OK".', ''].join('\n');

// submit does "The submission" of the skill: the submission writer writes its text and its
// report, report records it, report-build --fast writes build-report.md and the outbox
// file, check build-report passes, and the push stores a version of build-report. It returns
// the paths of the two files.
function submit(w, call) {
  fs.writeFileSync(path.join(w.artifacts, '.reports', 'submission.md'), SUBMISSION);
  const written = path.join(w.artifacts, '.reports', 'submission-writer-1.md');
  fs.writeFileSync(written, `What you read:\n- ${w.inputs}\n- ${w.proposal}\n\nFiles:\n- ` +
    `${path.join(w.artifacts, '.reports', 'submission.md')}\n\ndone\n`);
  const reported = call('report', 'submission-writer', written);
  assert.equal(reported.status, 0, reported.out);
  const built = call('report-build', '--fast', ...I(w));
  assert.equal(built.status, 0, built.out + built.err);
  const file = path.join(w.artifacts, 'build-report.md');
  const checked = call('check', 'build-report', ...I(w), file);
  assert.equal(checked.status, 0, checked.out + checked.err);
  const pushed = qory(w, call, 'artifact', 'push', 'build-report', file);
  assert.equal(pushed.status, 0, pushed.out + pushed.err);
  return { handoff: path.join(call.outbox, 'pull-request', 'pull-request.json'), report: file };
}

// passes runs a whole session of the skill for the files that the developer changes, and
// asserts each step: the commit, the four green checks, the done row, the short report of the
// kind, the output file with the commit, and an end with no verdict.
function passes(w, kind, files, message) {
  const call = session(w);
  const begun = begin(w, call);
  assert.equal(begun.status, 0, begun.out);
  assert.equal(begun.lines.at(-1), 'Run small-change as pass 1: start its agent, then run ' +
    'step end.');
  const written = changed(w, call, files);
  // freeze before the commit names the step that the skill puts first.
  const early = call('freeze', 'small-change', ...I(w));
  assert.equal(early.status, 0, early.out);
  assert.equal(early.lines[0], 'Commit the change, then freeze again.');
  const commit = commitChange(w, message);
  const ran = checks(w, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0], ['run lint', 0],
    ['run build', 0], ['freeze small-change', 0]]);
  assert.equal(ran[0][1].lines.at(-1), `Passed: ${files.length} changed ` +
    `path${files.length === 1 ? '' : 's'} prove "${kind}".`);
  assert.match(ran[1][1].lines.at(-1), /^Ran lint on [0-9a-f]{12}: green\.$/);
  assert.match(ran[2][1].lines.at(-1), /^Ran no build command on [0-9a-f]{12}: qory\.yaml sets none\.$/);
  // freeze makes no commit on the fast track.
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD'), commit);
  const ended = call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER);
  assert.equal(ended.status, 0, ended.out + ended.err);
  const ledger = newest(w, 'build-ledger', 'build-ledger.json');
  assert.deepEqual(ledger.steps.map((row) => [row.id, row.kind, row.workflow, row.state,
    row.commit]), [['small-change', 'small-change', 'implement-fast-track', 'done', commit]]);
  const { handoff, report: built } = submit(w, call);
  const sent = JSON.parse(fs.readFileSync(handoff, 'utf8'));
  assert.equal(sent.title, 'Change the label of the order button to OK');
  assert.deepEqual(sent.steps, [{ commit, step: 'small-change' }]);
  assert.equal('draft' in sent, false);
  const text = fs.readFileSync(built, 'utf8');
  assert.ok(text.startsWith(`# Build report: Fast track\n\nThe change is ${kind}, made on ` +
    `commit ${commit.slice(0, 12)}.\n\n## Checks that the change is ${kind}\n`), text);
  // The report has no sentence on the review and no state of a criterion.
  assert.doesNotMatch(text, /review|criterion|Met/i);
  assert.equal(read(w.store, 'build-report/main/v1/build-report.md'), text);
  // The end check passes with no verdict: the stack entry sets judges to false.
  const ready = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ready.status, 0, ready.out + ready.err);
  assert.deepEqual(logOf(w).filter((line) => line.startsWith('run verdict')), []);
  return { call, commit, written };
}

// ---- Sessions --------------------------------------------------------------------------------

test('a change to a translation file passes with the short report and the text of the change', () => {
  const w = work();
  const { call } = passes(w, TEXT_KIND, [['locales/en.json', EN('OK')],
    ['locales/de.json', DE('OK')]], 'Change the label "Go" to "OK"');
  // qory's push step runs scope --plan on the commits with the inputs: the same proof passes.
  const pushed = call('scope', '--plan', ...I(w), '--base', w.startCommit, '--artifacts', w.start);
  assert.equal(pushed.status, 0, pushed.out + pushed.err);
  assert.equal(pushed.lines.at(-1), `Passed: 2 changed paths prove "${TEXT_KIND}", 1 commit ` +
    'with no key.');
  // The step replays with the same inputs, so a session that starts again makes no second change.
  const again = stepBegin(w, call);
  assert.equal(again.status, 0, again.out);
  assert.match(again.lines.at(-1), /^Replay small-change from pass 1: /);
});

const VERSION_KIND = 'a version update';
const GO_MOD = (version) => `module example.com/shop\n\nrequire example.com/acme ${version}\n`;
const GO_SUM = (version) => `example.com/acme ${version} h1:Zm9v=\n`;

// updateWork is a work item of a version update of go.mod and go.sum, whose tests fail with the
// version v9.0.0. qory.yaml sets no type check.
function updateWork() {
  const w = work({ kind: VERSION_KIND, change: 'acme moves from "v1.2.3" to "v1.3.0" in ' +
    '`go.mod` and `go.sum`.', build: true });
  writeFile(w, 'go.mod', GO_MOD('v1.2.3'));
  writeFile(w, 'go.sum', GO_SUM('v1.2.3'));
  writeFile(w, 'tool/test.cjs', "process.exit(require('node:fs').readFileSync('go.mod', 'utf8')" +
    ".includes('v9') ? 1 : 0);\n");
  w.startCommit = commitChange(w, 'Add the module');
  const data = JSON.parse(read(w.inputs));
  data.qory.commands.test = 'node tool/test.cjs';
  data.qory.start_commits[0].commit = w.startCommit;
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  return w;
}

// updateChecks runs the calls of "The checks before the commit", and stops at a red one. It
// returns the last line of each.
function updateChecks(w, call) {
  const ran = [];
  for (const kind of ['lint', 'types', 'build', 'targeted']) {
    const got = call('run', kind, ...I(w));
    assert.ok([0, 1].includes(got.status), got.out + got.err);
    ran.push(got.lines.at(-1));
    if (got.status === 1 || /: red[,.]/.test(ran.at(-1))) break;
  }
  return ran;
}

// takeBack runs the two commands of "Take the change back" in the checkout of w, and asserts
// that nothing of the change is left to push.
function takeBack(w) {
  const block = section(WORKFLOW, 'Take the change back').split('```')[1];
  const ran = childProcess.spawnSync('/bin/sh', ['-ec', block.replaceAll('<checkout>', w.repo)],
    { env: { PATH: process.env.PATH, HOME: fresh('home'), GIT_CONFIG_NOSYSTEM: '1' },
      encoding: 'utf8' });
  assert.equal(ran.status, 0, ran.stdout + ran.stderr);
  assert.equal(git(w.repo, w.env, 'status', '--porcelain', '--', '.', ':!.qory'), '');
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD'), w.startCommit);
}

test('a version update passes with its four checks before the commit, and a report of its kind', () => {
  const w = updateWork();
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, [['go.mod', GO_MOD('v1.3.0')], ['go.sum', GO_SUM('v1.3.0')]]);
  const ran = updateChecks(w, call);
  assert.equal(ran.length, 4);
  // A project with no type check has none to pass.
  assert.match(ran[1], /^Ran no types command on /);
  for (const line of [ran[0], ran[2], ran[3]]) assert.match(line, /: green[,.]/);
  commitChange(w, 'Move acme to v1.3.0');
  // Lint and build ran before the commit, and prove, freeze and the push need no other run.
  for (const argv of [['prove'], ['freeze', 'small-change']]) {
    const got = call(...argv, ...I(w));
    assert.equal(got.status, 0, got.out + got.err);
    assert.doesNotMatch(got.lines.at(-1), /^(Froze nothing|Checked)/);
  }
  assert.equal(call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  const text = read(submit(w, call).report);
  assert.ok(text.includes('| The change is a version update | passed |\n'), text);
  assert.doesNotMatch(text, /sensitive area/);
  const pushed = call('scope', '--plan', ...I(w), '--base', w.startCommit, '--artifacts', w.start);
  assert.equal(pushed.status, 0, pushed.out + pushed.err);
});

test('a version update whose tests fail is taken back before any commit, and goes to a member', () => {
  const w = updateWork();
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, [['go.mod', GO_MOD('v9.0.0')], ['go.sum', GO_SUM('v9.0.0')],
    ['go.work.sum', GO_SUM('v9.0.0')]]);
  const ran = updateChecks(w, call);
  assert.equal(ran.length, 4);
  assert.match(ran[3], /: red[,.]/);
  takeBack(w);
  contains(section(WORKFLOW, 'A step that fails'), '"the project\'s lint check failed with the new ' +
    'versions", or "type check", "build" or "tests" in place of "lint check"');
  failedEnd(w, call, written, 'the project\'s tests failed with the new versions', { listed: false });
});

test('a version update that cannot be installed is taken back, and goes to a member', () => {
  const w = updateWork();
  const data = JSON.parse(read(w.inputs));
  data.qory.install = 'exit 1';
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  // The install runs once per session of a run, which has the harness home.
  w.env = { ...w.env, QORY_HARNESS_HOME: HOME };
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, [['go.mod', GO_MOD('v9.0.0')], ['go.sum', GO_SUM('v9.0.0')]]);
  const got = call('run', 'lint', ...I(w));
  assert.equal(got.status, 3, got.out + got.err);
  assert.match(got.lines[0], /^Report to a member that the install command /);
  takeBack(w);
  failedEnd(w, call, written, 'the new versions could not be installed');
});

for (const [blocked, cause] of [
  ['the change needs the Standard track: the orders page calls a removed function',
    'the update changes what the product does, or needs a redesign'],
  ['the update gets another version: acme v9.0.0, the lockfile has v9.0.1',
    'the update gets another version than the proposal states'],
  ['the install command of qory.yaml failed', 'the new versions could not be installed'],
  ['command update-go exited 1: no matching versions', 'the run could not make the update'],
]) test(`a version update with "Blocked: ${blocked}" goes to a member, with nothing to push`, () => {
  const w = updateWork();
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  writeFile(w, 'go.mod', GO_MOD('v9.0.0'));
  const written = report(w, 'software-developer', 'What you read:\n- proposal.md\n\nBlocked: ' +
    `${blocked}\nblocked\n`);
  const reported = call('report', 'software-developer', written);
  assert.equal(reported.status, 0, reported.out + reported.err);
  takeBack(w);
  failedEnd(w, call, written, cause);
});

// FILE_KINDS has, for each kind whose proof reads the paths of the changed files, the files that
// ## Track lists, the change, its ending and the text of the check in the report.
const FILE_KINDS = [
  { kind: 'a small bug fix', track: ['src/orders.js'], row: 'Only listed files, tests and documents ' +
    'changed', files: [['src/orders.js', "exports.label = 'OK';\n"],
    ['tests/orders.test.js', 'exports.check = 1;\n']] },
  { kind: 'an undo of a merged change', track: ['src/orders.js'], row: 'Only listed files and ' +
    'documents changed', files: [['src/orders.js', "exports.label = 'OK';\n"]] },
  { kind: 'a tests-only change', track: ['tests/orders.test.js'], row: 'Only tests and documents ' +
    'changed', files: [['tests/orders.test.js', 'exports.check = 1;\n']] },
  { kind: 'a removal of unused code', track: ['src/orders.js', 'go.mod'], area: true, row: 'Only ' +
    'listed files and documents changed', files: [['src/orders.js', "exports.label = 'OK';\n"],
    ['go.mod', 'module example.com/shop\n']] },
];

// kindWork is a work item of one of FILE_KINDS. Its tests fail while src/orders.js has the word
// BAD, and with test set to null, qory.yaml sets no test command.
function kindWork({ kind, track }, test = 'node tool/test.cjs') {
  const w = work({ kind, change: `The orders have the right label in ${track.map((file) =>
    `\`${file}\``).join(', ')}.`, build: true });
  writeFile(w, 'go.mod', GO_MOD('v1.2.3'));
  writeFile(w, 'tool/test.cjs', "process.exit(require('node:fs').readFileSync('src/orders.js', " +
    "'utf8').includes('BAD') ? 1 : 0);\n");
  w.startCommit = commitChange(w, 'Add the tests');
  const data = JSON.parse(read(w.inputs));
  if (test) data.qory.commands.test = test;
  data.qory.start_commits[0].commit = w.startCommit;
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  return w;
}

for (const one of FILE_KINDS) {
  test(`${one.kind} passes with its checks before the commit, and a report of the changed files`, () => {
    const w = kindWork(one);
    const call = session(w);
    assert.equal(begin(w, call).status, 0);
    const written = changed(w, call, one.files);
    assert.equal(updateChecks(w, call).length, 4);
    const commit = commitChange(w, 'Give the orders the right label');
    for (const argv of [['prove'], ['freeze', 'small-change']]) {
      const got = call(...argv, ...I(w));
      assert.equal(got.status, 0, got.out + got.err);
      assert.doesNotMatch(got.lines.at(-1), /^(Froze nothing|Checked)/);
    }
    assert.equal(call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
      DEVELOPER).status, 0);
    const text = read(submit(w, call).report);
    const area = one.area ? 'Each changed file in a sensitive area is one that you approved'
      : 'No changed file is in a sensitive area';
    assert.ok(text.startsWith(`# Build report: Fast track\n\nThe change is ${one.kind}, made on ` +
      `commit ${commit.slice(0, 12)}.\n\n## Checks of the changed files\n\n| Check | Result |\n` +
      `|---|---|\n| ${one.row} | passed |\n| ${area} | passed |\n`), text);
    assert.ok(text.includes('\n- Shape: a member picked the Fast track in Explore, for ' +
      `${one.kind}.\n`), text);
    const pushed = call('scope', '--plan', ...I(w), '--base', w.startCommit, '--artifacts', w.start);
    assert.equal(pushed.status, 0, pushed.out + pushed.err);
  });

  test(`${one.kind} goes to a member when a file changes that the kind does not allow`, () => {
    const tests = one.kind === 'a tests-only change';
    for (const [others, point] of [
      [['src/other.js'], tests ? 'The change touches 1 file that is not a test.'
        : 'The change touches 1 file that the proposal does not list.'],
      [['src/other.js', 'src/third.js'], tests ? 'The change touches 2 files that are not tests.'
        : 'The change touches 2 files that the proposal does not list.'],
      [['src/other.js', 'src/billing/total.js'], AREA_TEXT('billing')]]) {
      const w = kindWork(one);
      const call = session(w);
      assert.equal(begin(w, call).status, 0);
      const written = changed(w, call, [...one.files, ...others.map((file) =>
        [file, 'exports.a = 1;\n'])]);
      commitChange(w, 'Give the orders the right label');
      assert.deepEqual(checks(w, call).map(([verb, got]) => [verb, got.status]), [['prove', 1]]);
      assert.equal(call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
        DEVELOPER).status, 0);
      const text = escalated(w, call, { text: point });
      assert.ok(text.includes(`| ${one.row} | failed |\n`), text);
    }
  });

  test(`${one.kind} with a red test or no test command is taken back, and goes to a member`, () => {
    for (const [test, last, cause] of [
      ['node tool/fails.cjs', /: red[,.]/, 'the project\'s checks failed with the change'],
      [null, /^Ran no test command on .* so the check is red\.$/, 'the project has no test command'],
    ]) {
      const w = kindWork(one, test);
      const call = session(w);
      assert.equal(begin(w, call).status, 0);
      const written = changed(w, call, one.files);
      const ran = updateChecks(w, call);
      assert.equal(ran.length, 4);
      assert.match(ran[3], last);
      takeBack(w);
      failedEnd(w, call, written, cause, { listed: false });
      contains(section(WORKFLOW, 'A step that fails'), `"${cause}"`);
    }
  });

  test(`a review that finds more than the proposal states in ${one.kind} goes to a member`, () => {
    const w = kindWork(one);
    const call = session(w);
    assert.equal(begin(w, call).status, 0);
    const written = changed(w, call, one.files);
    commitChange(w, 'Give the orders the right label');
    assert.equal(call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
      DEVELOPER).status, 0);
    submit(w, call);
    toMember(w, prefixFinding(w, 1, 'Not a fast-track change: the orders page has a new button.'),
      { text: 'The change does more than the proposal states: the orders page has a new button.' });
  });
}

test('a removal that changes a manifest that ## Track does not list says that, not a sensitive area', () => {
  const w = kindWork({ ...FILE_KINDS[3], track: ['src/orders.js'] });
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, FILE_KINDS[3].files);
  commitChange(w, 'Remove the old label');
  assert.deepEqual(checks(w, call).map(([verb, got]) => [verb, got.status]), [['prove', 1]]);
  assert.equal(call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  escalated(w, call, { text: 'The change touches 1 file that the proposal does not list.' });
});

test('a small bug fix whose developer needs more ends with its words, and nothing to push', () => {
  const w = kindWork(FILE_KINDS[0]);
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  writeFile(w, 'src/orders.js', "exports.label = 'BAD';\n");
  const written = report(w, 'software-developer', 'What you read:\n- proposal.md\n\nBlocked: the ' +
    'change needs the Standard track: the export page still uses this code\nblocked\n');
  const reported = call('report', 'software-developer', written);
  assert.equal(reported.status, 0, reported.out + reported.err);
  takeBack(w);
  failedEnd(w, call, written, 'the export page still uses this code', { listed: false });
  contains(section(WORKFLOW, 'A step that fails'), '`Blocked: the change needs the Standard ' +
    'track:`: the words after it, without their full stop');
});

test('a wrong locked check ends the step failed with no verdict, and the review sends it back',
  () => {
    inOrder(section(WORKFLOW, 'The step'), 'One that starts with `Blocked: the check of` in a ' +
      'kind with tests ends the run as "A wrong check" lists.', 'Any other `blocked` report');
    inOrder(section(WORKFLOW, 'A wrong check'), 'Run `step end <step> failed --report <file>`',
      'Start no agent again, do no later step, and skip "The submission". Write no ' +
      '`points.json`, run no verdict command');
    inOrder(section(skill('workflow-review-fast-track'), 'The order of the run'),
      '`<skill folder>/checks.cjs go-back --inputs <inputs>`', 'a last line that starts with ' +
      '"Start no reviewer", start no reviewer, run no verdict', 'Do "The reviewer", then "The ' +
      'round".');
  });

// undoWork is a work item that undoes a merged change of src/orders.js, whose label it set to "OK"
// and to which it added src/extra.js, with the full id of its commit in ## Track.
function undoWork() {
  const kind = 'an undo of a merged change';
  const w = kindWork({ kind, track: ['src/orders.js', 'src/extra.js'] });
  writeFile(w, 'src/orders.js', "exports.label = 'OK';\n");
  writeFile(w, 'src/extra.js', 'exports.extra = 1;\n');
  w.merged = commitChange(w, 'Change the label of the orders (#42)');
  writeFile(w, 'README.md', 'The shop has orders.\n');
  w.startCommit = commitChange(w, 'Describe the shop');
  fs.writeFileSync(w.proposal, proposal(kind, `The change "${w.merged}" is undone in ` +
    '`src/orders.js` and `src/extra.js`.'));
  const data = JSON.parse(read(w.inputs));
  data.qory.start_commits[0].commit = w.startCommit;
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  return w;
}

// undone starts a session of w in which the developer runs undo, then writes more, and the session
// commits. It returns the report of the developer and the call that the green prove prints, as
// its words.
function undone(w, call, more = []) {
  assert.equal(begin(w, call).status, 0);
  const ran = call('undo', w.merged, ...I(w));
  assert.equal(ran.status, 0, ran.out + ran.err);
  assert.deepEqual(ran.lines.slice(0, -1).sort(), ['src/extra.js', 'src/orders.js']);
  const written = changed(w, call, more);
  commitChange(w, 'Undo the change of the label');
  return { written, compare: compareCall(w, call) };
}

// compareCall returns the words of the one call that a green prove prints for w.
function compareCall(w, call) {
  const proved = call('prove', ...I(w));
  assert.equal(proved.status, 0, proved.out + proved.err);
  const lines = proved.lines.filter((line) => line.startsWith('Compare: '));
  assert.deepEqual(lines, [`Compare: undo ${w.merged} --compare --inputs ${w.inputs}`]);
  return lines[0].slice('Compare: '.length).split(' ');
}

// pushedLater returns a session of w after a push of the head, with the commit where the work
// branch was cut as qory.branch_base.
function pushedLater(w, base) {
  const later = laterSession(w);
  const data = JSON.parse(read(w.inputs));
  data.qory.branch_base = { commit: base, tree: git(w.repo, w.env, 'rev-parse', `${base}^{tree}`) };
  for (const file of [w.inputs, path.join(HOME, 'inputs.json')]) {
    fs.writeFileSync(file, JSON.stringify(data));
  }
  return later;
}

test('an undo is found, checked, written and compared, and passes when it is the reverse', () => {
  const w = undoWork();
  const call = session(w);
  // Explore finds the commit by its number, and lists the files for the writer.
  const found = call('undo', '--find', '#42');
  assert.equal(found.status, 0, found.out + found.err);
  assert.ok(found.lines[0].startsWith(`${w.merged} `), found.out);
  const checked = call('undo', w.merged, '--check');
  assert.equal(checked.status, 0, checked.out + checked.err);
  assert.deepEqual(checked.lines.slice(0, -1).sort(), ['src/extra.js', 'src/orders.js']);
  const { written, compare } = undone(w, call);
  assert.equal(read(w.repo, 'src/orders.js'), "exports.label = 'Go';\n");
  assert.equal(fs.existsSync(path.join(w.repo, 'src/extra.js')), false);
  const same = call(...compare);
  assert.equal(same.status, 0, same.out + same.err);
  assert.equal(call('freeze', 'small-change', ...I(w)).status, 0);
  assert.equal(call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  submit(w, call);
});

test('an undo with another line goes to a member, and one with a document goes on', () => {
  const w = undoWork();
  const call = session(w);
  const { written, compare } = undone(w, call, [['src/orders.js', "exports.label = 'Run';\n"]]);
  const other = call(...compare);
  assert.equal(other.status, 1, other.out + other.err);
  assert.deepEqual(other.lines.slice(0, 2), ['Differs from the reverse:', 'src/orders.js']);
  failedEnd(w, call, written, 'the change is more than the undo');
  const documented = undoWork();
  const next = session(documented);
  const got = next(...undone(documented, next, [['README.md', 'The shop.\n']]).compare);
  assert.equal(got.status, 1, got.out + got.err);
  assert.deepEqual(got.lines.slice(0, 2), ['Differs from the reverse:', 'README.md']);
  const step = section(WORKFLOW, 'The step');
  contains(step, 'When a green `prove` prints lines "Compare: undo <commit>... --compare", run ' +
    'the call of each line of the checks script next, as it is printed, with the longest ' +
    'tool timeout. Do "A step that fails", and run no later call, when one exits with 1 and its ' +
    'first line starts with "Not found in", or is "Differs from the reverse:" and a file that it ' +
    'lists is no document and no locked check. With 0 or any other 1, go on.');
  // The session of Explore runs the calls, as the writer and the reviewer have no shell.
  const explore = section(skill('workflow-analyze-request'), 'An undo');
  inOrder(explore, "`<script folder>/checks.cjs undo --find '<text>'`",
    '`<script folder>/checks.cjs undo <commit>... --check`',
    'Give the proposal writer and the proposal reviewer, at each start, the line "Undo:"');
});

test('a later session keeps an undo that the branch has, and takes back what is beside it', () => {
  // The first session commits the undo with another line, and its commits are pushed.
  const w = undoWork();
  const first = session(w);
  const base = w.startCommit;
  const { written } = undone(w, first, [['src/orders.js', "exports.label = 'Run';\n"]]);
  assert.equal(first('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  const next = pushedLater(w, base);
  assert.match(begin(w, next).lines.at(-1), /^Run small-change as pass 2/);
  const again = next('undo', w.merged, ...I(w));
  assert.equal(again.status, 1, again.out + again.err);
  assert.match(again.lines[0], /^Does not apply cleanly: /);
  const compare = ['undo', w.merged, '--compare', ...I(w)];
  const differs = next(...compare);
  assert.deepEqual([differs.status, ...differs.lines], [1, 'Differs from the reverse:',
    'src/orders.js']);
  const shown = next('diff', '--from', base);
  assert.equal(shown.status, 0, shown.out + shown.err);
  const fixed = changed(w, next, [['src/orders.js', "exports.label = 'Go';\n"]]);
  commitChange(w, 'Take the other line back');
  const same = next(...compareCall(w, next));
  assert.equal(same.status, 0, same.out + same.err);
  assert.equal(next('step', 'end', 'small-change', 'done', '--report', fixed, '--attempt',
    DEVELOPER).status, 0);
  // Now the branch has the undo alone: undo has nothing to write, and the comparison passes.
  const last = pushedLater(w, base);
  const nothing = last('undo', w.merged, ...I(w));
  assert.equal(nothing.status, 1, nothing.out + nothing.err);
  assert.match(nothing.lines[0], /^Nothing to undo: /);
  assert.equal(last(...compare).status, 0);
  const text = agent('software-developer');
  contains(text, 'With 1, the branch can have the undo already: run `undo <commit>... --compare ' +
    '--inputs <path>`, with the same `--folder`.');
  inOrder(text, 'With 0, the undo is there: go on with what you got to fix.',
    'With "Differs from the reverse:", take back the differences in each listed file that is no ' +
    'document and no locked check, then go on.',
    'With another 1, the undo does not apply. But when both calls print "Nothing to undo", an ' +
    'earlier run undid it there: go on.');
});

test('an undo in two folders gets the commits of each folder, and compares each', () => {
  const name = 'web-12-1a2b3c4d';
  const w = undoWork();
  const folder = inFolder(w, name);
  fs.writeFileSync(path.join(folder, 'locales/en.json'), EN('OK'));
  const there = commitChange(w, 'Change the label (#42)', folder);
  const data = JSON.parse(read(w.inputs));
  data.qory.start_commits[1].commit = there;
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  fs.writeFileSync(w.proposal, read(w.proposal).replace(/The change .*\n/, `The changes ` +
    `"${w.merged}" and "${name}: ${there}" are undone in \`src/orders.js\`, \`src/extra.js\` ` +
    `and \`${name}: locales/en.json\`.\n`));
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  for (const argv of [[w.merged, ...I(w)], [there, ...I(w), '--folder', name]]) {
    const got = call('undo', ...argv);
    assert.equal(got.status, 0, got.out + got.err);
  }
  assert.equal(read(folder, 'locales/en.json'), EN('Go'));
  commitChange(w, 'Undo the change of the label');
  commitChange(w, 'Undo the change of the label', folder);
  const proved = call('prove', ...I(w));
  assert.equal(proved.status, 0, proved.out + proved.err);
  assert.deepEqual(proved.lines.slice(0, -1), [
    `Compare: undo ${w.merged} --compare --inputs ${w.inputs}`,
    `Compare: undo ${there} --compare --inputs ${w.inputs} --folder ${name}`]);
  for (const line of proved.lines.slice(0, -1)) {
    const got = call(...line.slice('Compare: '.length).split(' '));
    assert.equal(got.status, 0, got.out + got.err);
  }
  contains(agent('software-developer'), 'A commit "<name>: <commit id>" is of the folder ' +
    '`<name>`: undo the commits of each folder in a separate call, with `--folder <name>` at its ' +
    'end.');
});

test('a check before the commit that is red for a variable that is not set names it', () => {
  for (const kind of ['build', 'test']) {
    const w = kindWork(FILE_KINDS[0]);
    const data = JSON.parse(read(w.inputs));
    data.qory.commands[kind] = NEEDS_URL;
    fs.writeFileSync(w.inputs, JSON.stringify(data));
    const call = session(w);
    assert.equal(begin(w, call).status, 0);
    const written = changed(w, call, FILE_KINDS[0].files);
    const verb = kind === 'test' ? 'targeted' : kind;
    assert.match(updateChecks(w, call).at(-1), /: red[,.]/);
    // The change goes back first, so the revert of the section finds a clean checkout.
    takeBack(w);
    const atStart = call('run', verb, ...I(w), '--start');
    assert.equal(atStart.status, 0, atStart.out + atStart.err);
    assert.match(atStart.lines.at(-1), /on the start commit [0-9a-f]{12}.*: red\.$/);
    assert.equal(call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
      DEVELOPER).status, 0);
    const { base } = JSON.parse(read(w.artifacts, '.reports', 'build-ledger.json')).steps.at(-1);
    const reverted = call('revert-attempt', '--base', base);
    assert.equal(reverted.status, 0, reverted.out + reverted.err);
    assert.match(reverted.lines.at(-1), /^Nothing to revert: /);
    assert.equal(call('report-build', '--fast', '--variables', 'SITE_URL', ...I(w)).status, 0);
    assert.deepEqual(JSON.parse(read(w.artifacts, 'points.json')), [{ text: 'SITE_URL is not set.',
      action: 'run_again', variables: ['SITE_URL'] }]);
  }
});

test('the texts name the commits of another folder, and a test-like file that ships', () => {
  contains(skill('writing-proposals'), 'A commit of a folder on the line "Folders:" is "<name>: ' +
    '<commit id>", in the same quotes.');
  contains(skill('workflow-analyze-request'), 'Run the calls also for each folder of "Folders ' +
    'of the run", with `--folder <name>`.');
  // A folder without the commit says "Not found in", which is no reason for the Standard track.
  contains(skill('workflow-analyze-request'), 'Leave out the "Not found in" lines of a folder ' +
    'when another folder has the commit.');
  contains(skill('writing-proposals'), 'or when they say that the change was not found in any ' +
    'folder, or does not apply in one, write "Standard track.".');
  contains(agent('code-reviewer'), 'and a changed file that ships with the product, also when ' +
    'its name looks like that of a test, such as `src/tests/ExamPage.tsx`.');
});

test('an undo that does not apply writes nothing, and goes to a member with the words of the developer', () => {
  const w = undoWork();
  writeFile(w, 'src/orders.js', "exports.label = 'New';\n");
  w.startCommit = commitChange(w, 'Change the label again');
  const data = JSON.parse(read(w.inputs));
  data.qory.start_commits[0].commit = w.startCommit;
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const got = call('undo', w.merged, ...I(w));
  assert.equal(got.status, 1, got.out + got.err);
  assert.match(got.lines[0], /^Does not apply cleanly: /);
  const written = report(w, 'software-developer', 'What you read:\n- proposal.md\n\nBlocked: the ' +
    'change needs the Standard track: newer changes touch the same lines\nblocked\n');
  assert.equal(call('report', 'software-developer', written).status, 0);
  takeBack(w);
  failedEnd(w, call, written, 'newer changes touch the same lines', { listed: false });
});

// inFolder adds to w the folder of a change request with name, a checkout below its working
// folder with the translation file of w and a lint tool of its own, as qory makes it, and lists
// it in the inputs of w as a folder that every run of the work item has, whose qory.yaml sets
// that lint tool and no build. The proposal gets ## Commands in <name>. It returns the path of
// the folder.
test('a locked check that write-acceptance-checks committed is no change of the kind', () => {
  // The run that wrote the checks committed one, pushed it and stored its lock, which
  // qory.start_artifacts does not have. The session starts at that push, so its commits have no
  // check. A later one with no commit proves the change since the work branch was cut, which adds
  // the check: the proof reads the lock from the store.
  const w = work();
  const cut = w.startCommit;
  const CHECK = "require('node:assert').equal(require('../locales/en.json')['checkout.go'], 'OK');\n";
  writeFile(w, 'tests/label.check.cjs', CHECK);
  git(w.repo, w.env, 'add', '-A');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'checks');
  homes.storeLock(w.store, [['tests/label.check.cjs', CHECK]], cut);
  pushedLater(w, cut);
  const { call, commit } = passes(w, TEXT_KIND, [['locales/en.json', EN('OK')],
    ['locales/de.json', DE('OK')]], 'Change the label "Go" to "OK"');
  const pushed = call('scope', '--plan', ...I(w), '--base',
    git(w.repo, w.env, 'rev-parse', `${commit}~1`), '--artifacts', w.start);
  assert.equal(pushed.lines.at(-1), `Passed: 2 changed paths prove "${TEXT_KIND}", 1 commit ` +
    'with no key.', pushed.out);
  const later = pushedLater(w, cut)('prove', ...I(w));
  assert.equal(later.status, 0, later.out + later.err);
  assert.deepEqual(later.lines, ['The branch already has the change.',
    `Passed: 2 changed paths prove "${TEXT_KIND}".`]);
});

function inFolder(w, name) {
  const folder = path.join(w.repo, '.qory/change-requests', name);
  fs.mkdirSync(path.join(folder, 'locales'), { recursive: true });
  fs.mkdirSync(path.join(folder, 'tool'));
  fs.writeFileSync(path.join(folder, 'locales/en.json'), EN('Go'));
  fs.writeFileSync(path.join(folder, 'tool/lint.cjs'), LINT.replace("['src', 'locales']",
    "['locales']"));
  const table = ['| Kind | Command | Test files | Result file | Result format | Rerun | Source |',
    '|---|---|---|---|---|---|---|'].join('\n');
  for (const root of [w.artifacts, w.store, w.start]) {
    const file = path.join(root, 'proposal/main/v1/proposal.md');
    fs.writeFileSync(file, `${read(file)}\n## Commands in ${name}\n\n${table}\n`);
  }
  git(folder, w.env, 'init', '-q');
  git(folder, w.env, 'add', '-A');
  git(folder, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Start');
  const data = JSON.parse(read(w.inputs));
  homes.writeInputs(w.inputs, { ...data, qory: { ...data.qory,
    start_commits: [...data.qory.start_commits,
      { path: folder, commit: git(folder, w.env, 'rev-parse', 'HEAD') }],
    change_requests: [{ name: 'shop-3-0a0b0c0d', folder: '.', why: 'source' },
      { name, folder: `.qory/change-requests/${name}`, why: 'source',
        harness_extensions: {}, commands: { lint: 'node tool/lint.cjs' } }] } });
  return folder;
}

test('a fast-track change in another folder of the run is made, proved and frozen there', () => {
  // The skill and the agents read a file <name>: <path> of ## Track as a file of that folder.
  contains(WORKFLOW, 'A path `<name>: <path>` is in the folder `.qory/change-requests/<name>`');
  contains(WORKFLOW, 'then `run lint --inputs <inputs> --folder <name>`, `run build --inputs ' +
    '<inputs> --folder <name>` and `freeze <step> --inputs <inputs> --folder <name>` for each ' +
    'folder of the change');
  contains(WORKFLOW, 'with `--folder <name>` for a folder of the change');
  contains(WORKFLOW, 'with the exact change as the message, in the working folder and in ' +
    'each folder of the change.');
  contains(skill('changing-code'), 'In implement-fast-track, a file `<name>: <path>` of ' +
    '`## Track` is `<path>` in `.qory/change-requests/<name>`.');
  contains(agent('code-reviewer'), 'A file `<name>: <path>` in it is the file `<path>` of the ' +
    'entry of `repositories` with that `name`.');
  const name = 'web-12-1a2b3c4d';
  const w = work({ change: `The label "Go" becomes "OK" in \`${name}: locales/en.json\`.` });
  const folder = inFolder(w, name);
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  // With no commit in any folder, the session has no commit.
  const none = call('prove', ...I(w));
  assert.equal(none.status, 0, none.out);
  assert.match(none.lines[0], /^Commit the change of the fast track: /);
  const written = changed(w, call, [[`.qory/change-requests/${name}/locales/en.json`, EN('OK')]]);
  const head = git(w.repo, w.env, 'rev-parse', 'HEAD');
  const commit = commitChange(w, 'Change the label "Go" to "OK"', folder);
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD'), head);
  // prove proves both folders; freeze passes the working folder, which has no commit, and
  // proves the folder of the change with --folder.
  const ran = checks(w, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0], ['run lint', 0],
    ['run build', 0], ['freeze small-change', 0]]);
  assert.equal(ran[0][1].lines.at(-1), `Passed: 1 changed path prove "${TEXT_KIND}".`);
  assert.equal(ran[3][1].lines.at(-1), `Passed: 0 changed paths prove "${TEXT_KIND}", 0 commits ` +
    'with no key.');
  // lint and build of the folder run in its checkout, with ## Commands in <name>.
  const linted = call('run', 'lint', ...I(w), '--folder', name);
  assert.equal(linted.status, 0, linted.out + linted.err);
  assert.equal(linted.lines.at(-1), `Ran lint on ${commit.slice(0, 12)}: green.`);
  // --start runs it on the folder's start commit, where the attempt began there.
  const atStart = call('run', 'lint', ...I(w), '--folder', name, '--start');
  assert.equal(atStart.status, 0, atStart.out + atStart.err);
  assert.equal(atStart.lines.at(-1), 'Ran lint on the start commit ' +
    `${git(folder, w.env, 'rev-parse', `${commit}^`).slice(0, 12)}: green.`);
  const built = call('run', 'build', ...I(w), '--folder', name);
  assert.equal(built.status, 0, built.out + built.err);
  fs.writeFileSync(path.join(folder, 'locales/en.json'), EN('OK FIXME'));
  assert.match(call('run', 'lint', ...I(w), '--folder', name).lines.at(-1), /: red\.$/);
  assert.equal(call('run', 'lint', ...I(w)).status, 0);
  git(folder, w.env, 'checkout', '-q', '--', 'locales/en.json');
  // film pages of the folder reads its serve row there: the folder has none.
  const pictures = call('film', 'pages', '/orders', ...I(w), '--folder', name);
  assert.equal(pictures.status, 3, pictures.out + pictures.err);
  assert.deepEqual(pictures.lines.slice(0, 2), ['Add a serve row with a command to the ' +
    'folder\'s section of the proposal, then get it approved.',
  `  The section is ## Commands in ${name}.`]);
  const there = call('freeze', 'small-change', ...I(w), '--folder', name);
  assert.equal(there.status, 0, there.out + there.err);
  assert.equal(there.lines.at(-1), `Passed: 1 changed path prove "${TEXT_KIND}", 1 commit with ` +
    'no key.');
  assert.equal(git(folder, w.env, 'rev-parse', 'HEAD'), commit);
  const ended = call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER);
  assert.equal(ended.status, 0, ended.out + ended.err);
  // report-build --fast proves both folders again, and the end check of the output passes.
  submit(w, call);
  const ready = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ready.status, 0, ready.out + ready.err);
});

test('a step stopped for a variable that is not set reverts its commit in each checkout ' +
  'where it committed', () => {
  contains(WORKFLOW, 'In the working folder, run `<skill folder>/checks.cjs revert-attempt ' +
    '--base <base>`, with the `base` of the last row of `steps`');
  contains(WORKFLOW, 'In the checkout of each folder of its `folder_bases`, run it with the ' +
    '`base` of that folder.');
  const name = 'web-12-1a2b3c4d';
  const w = work({ change: `The label "Go" becomes "OK" in \`${name}: locales/en.json\`.` });
  const folder = inFolder(w, name);
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, [[`.qory/change-requests/${name}/locales/en.json`, EN('OK')]]);
  const commit = commitChange(w, 'Change the label "Go" to "OK"', folder);
  const failed = call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER);
  assert.equal(failed.status, 0, failed.out + failed.err);
  const row = JSON.parse(read(w.artifacts, '.reports', 'build-ledger.json')).steps.at(-1);
  const there = git(folder, w.env, 'rev-parse', `${commit}^`);
  assert.deepEqual(row.folder_bases, [{ folder: name, base: there }]);
  const here = call('revert-attempt', '--base', row.base);
  assert.equal(here.status, 0, here.out + here.err);
  assert.match(here.lines.at(-1), /^Nothing to revert: /);
  const reverted = call.at(folder, 'revert-attempt', '--base', there);
  assert.equal(reverted.status, 0, reverted.out + reverted.err);
  assert.equal(git(folder, w.env, 'rev-parse', 'HEAD^'), commit);
  assert.equal(git(folder, w.env, 'rev-parse', 'HEAD^{tree}'),
    git(folder, w.env, 'rev-parse', `${there}^{tree}`));
});

test('a change of another kind in another folder of the run goes to a member', () => {
  const name = 'web-12-1a2b3c4d';
  const w = work({ change: `The label "Go" becomes "OK" in \`${name}: locales/en.json\`.` });
  const folder = inFolder(w, name);
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  // The developer renames the key too, which is code, not a text that the product shows.
  const written = changed(w, call, [[`.qory/change-requests/${name}/locales/en.json`,
    '{\n  "checkout.ok": "OK"\n}\n']]);
  commitChange(w, 'Change the label "Go" to "OK"', folder);
  const ran = checks(w, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 1]]);
  assert.ok(ran[0][1].lines.includes(`  In the folder ${name}.`), ran[0][1].out);
  assert.equal(call('freeze', 'small-change', ...I(w), '--folder', name).status, 0);
  assert.equal(call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  const text = escalated(w, call, { text: KIND_TEXT(TEXT_KIND, '1 of its changes is') });
  assert.ok(text.includes(`In the folder ${name}.`), text);
});

test('the check of the short report compares its opening and sections with the records', () => {
  const w = work();
  const { call, commit } = passes(w, TEXT_KIND, [['locales/en.json', EN('OK')],
    ['locales/de.json', DE('OK')]], 'Change the label "Go" to "OK"');
  const file = path.join(w.artifacts, 'build-report.md');
  const text = read(file);
  // checked writes text with the change of edit to the report, and returns the check.
  const checked = (edit, ...flags) => {
    fs.writeFileSync(file, edit(text));
    return call('check', 'build-report', ...flags, file);
  };
  const again = 'Run report-build --fast to write ';
  const left = checked((md) => `${md}\n## Left out\n\n- A text.\n`, ...I(w));
  assert.equal(left.status, 0, left.out + left.err);
  assert.deepEqual(left.lines.slice(2, 4), [`${again}## Left out of build-report.md again.`,
    '  The records give the report no section with that heading.']);
  const table = checked((md) => md.replace('| passed |', '| failed |'), ...I(w));
  assert.equal(table.status, 0, table.out + table.err);
  assert.equal(table.lines[0], `${again}## Checks that the change is a text th... of ` +
    'build-report.md again.');
  const opening = checked((md) => md.replace(commit.slice(0, 12), 'a'.repeat(12)), ...I(w));
  assert.equal(opening.status, 0, opening.out + opening.err);
  assert.deepEqual(opening.lines.slice(0, 2), [`${again}the opening of build-report.md again.`,
    '  The text before the first ## heading differs from the records.']);
  // Without --inputs, the kind of the proposal is unknown: the check compares nothing.
  const bare = checked((md) => `${md}\n## Left out\n\n- A text.\n`);
  assert.equal(bare.status, 0, bare.out + bare.err);
  assert.match(bare.err, /^Pass --inputs with inputs\.json of a fast-track session: the fast-track sections were not checked\.$/m);
  assert.equal(checked((md) => md, ...I(w)).status, 0);
});

test('a changed button label in a code file passes with the short report and the text of the change', {
  skip: childProcess.spawnSync('python3', ['-c', '']).status !== 0 ? 'python3 is missing'
    : !rootOnly(firstOnPath('python3', process.env.PATH)) ? 'a user other than root can change python3'
      : false,
}, () => {
  const w = work({ kind: CODE_KIND, change: 'The label "Go" of the order button becomes "OK" ' +
    'in `src/button.py`.' });
  passes(w, CODE_KIND, [['src/button.py', BUTTON('OK')]], 'Change the label of the order button');
});

// failedEnd does "A step that fails" of the skill for the red call with cause: step end failed,
// no text of the change, and the line of "Failures" of running-a-workflow, as one run_again
// point, or with stops as the reason of fault.json, which no person reads. It asserts that the
// end check passes, that escalate runs once in this session, or with stops no verdict, and that
// the session has no output file. Unless earlier, when a session before pushed a build report,
// it asserts that the work item has none. With listed false, the skill has the cause in parts.
function failedEnd(w, call, written, cause,
  { earlier = false, stops = false, listed = true } = {}) {
  const verdicts = () => logOf(w).filter((one) => one.startsWith('run verdict'));
  const before = verdicts().length;
  const failed = call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER);
  assert.equal(failed.status, 0, failed.out + failed.err);
  assert.equal(newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1).state, 'failed');
  const [stop, member] = section(WORKFLOW, 'A step that fails').split('End as "Points" of ' +
    '`running-a-workflow` lists, with the line, for:');
  if (listed) contains(stops ? stop : member, `"${cause}"`);
  const points = path.join(w.artifacts, 'points.json');
  const text = `The change did not finish: ${cause}.`;
  if (stops) {
    fs.writeFileSync(path.join(w.artifacts, 'fault.json'), JSON.stringify({ reason: text,
      module: 'software-factory' }));
  } else {
    fs.writeFileSync(points, JSON.stringify([{ text, action: 'run_again' }]));
    const checked = call('check', 'points', points);
    assert.equal(checked.status, 0, checked.out + checked.err);
  }
  const ended = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.deepEqual(verdicts().slice(before), stops ? []
    : [`run verdict escalate --points ${points}`]);
  assert.equal(fs.existsSync(points), !stops);
  if (stops) {
    assert.equal(JSON.parse(fs.readFileSync(path.join(call.outbox, 'fault.json'), 'utf8'))
      .reason, text);
  }
  assert.equal(fs.existsSync(path.join(call.outbox, 'pull-request')), false);
  if (earlier) return;
  assert.equal(fs.existsSync(path.join(w.artifacts, 'build-report.md')), false);
  assert.equal(fs.existsSync(path.join(w.store, 'build-report')), false);
}

// escalated does steps 2 to 4 of "Escalation" of the skill after step end failed: report-build
// --fast --escalate writes the report and the one point, the report passes its check and is
// pushed, the points check and the end check pass, and the run gets the verdict escalate once.
// It asserts the point and that the session has no output file, and returns the report text.
// For an open finding of a review, the skill first runs report-build before step end: with
// running, the row of the session is still running, and escalated runs that call, ends the
// row as failed, and then does the steps.
function escalated(w, call, point, running = false) {
  const verdicts = () => logOf(w).filter((one) => one.startsWith('run verdict'));
  const before = verdicts().length;
  const state = () => newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1).state;
  if (running) {
    assert.equal(state(), 'running');
    assert.equal(call('report-build', '--fast', '--escalate', ...I(w)).status, 0);
    assert.equal(call('step', 'end', 'small-change', 'failed', '--escalated', 'finding')
      .status, 0);
  }
  assert.equal(state(), 'failed');
  const built = call('report-build', '--fast', '--escalate', ...I(w));
  assert.equal(built.status, 0, built.out + built.err);
  assert.match(built.lines.at(-1),
    /^Wrote build-report\.md and points\.json for the case (review|area|check|kind)\.$/);
  const points = path.join(w.artifacts, 'points.json');
  assert.deepEqual(JSON.parse(read(points)), [{ text: point.text, action: 'run_again' }]);
  const file = path.join(w.artifacts, 'build-report.md');
  const checked = call('check', 'build-report', ...I(w), file);
  assert.equal(checked.status, 0, checked.out + checked.err);
  const pushed = qory(w, call, 'artifact', 'push', 'build-report', file);
  assert.equal(pushed.status, 0, pushed.out + pushed.err);
  const sound = call('check', 'points', points);
  assert.equal(sound.status, 0, sound.out + sound.err);
  const ended = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.deepEqual(verdicts().slice(before), [`run verdict escalate --points ${points}`]);
  assert.equal(fs.existsSync(path.join(call.outbox, 'pull-request', 'pull-request.json')), false);
  const text = read(file);
  // The member reads the pushed report: the newest version in the store.
  assert.equal(read(w.store, 'build-report/main', `v${versions(w, 'build-report')}`,
    'build-report.md'), text);
  assert.match(text, new RegExp(`^# Build report: not a ${FAST} change\n\n## Checks (?:that the ` +
    'change is|of the changed files\n)'));
  assert.ok(text.includes(`\n## Escalation\n\n${point.text}\nThe run sent no ` +
    'change to the destination for review.'), text);
  assert.ok(text.includes(`\n### Why the change is not for the ${FAST}\n\n- `), text);
  return text;
}

const RESULTS = (kind, area) => `| The change is ${TEXT_KIND} | ${kind} |\n` +
  `| No changed file is in a sensitive area | ${area} |\n`;

test('a changed code file is not of the kind: the session goes to a member with the report and one point', () => {
  const w = work();
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  // The developer also changes a code file, which is no text that the product shows.
  const written = changed(w, call, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')],
    ['src/orders.js', "exports.label = 'OK';\n"]]);
  commitChange(w, 'Change the label "Go" to "OK"');
  const ran = checks(w, call);
  // prove is red, so the session runs no lint, no build and no freeze.
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 1]]);
  assert.match(ran[0][1].lines[0], /^Take "src\/orders\.js" out of the commits since the base: /);
  // The scope check of qory's push stops the push of that commit too.
  const pushed = call('scope', '--plan', ...I(w), '--base', w.startCommit, '--artifacts', w.start);
  assert.equal(pushed.status, 1, pushed.out);
  // report-build --fast would write no report for these commits, and an earlier session left
  // an output file, which the escalation removes.
  fs.mkdirSync(path.join(w.artifacts, '.reports'), { recursive: true });
  fs.writeFileSync(path.join(w.artifacts, '.reports', 'submission.md'), SUBMISSION);
  const built = call('report-build', '--fast', ...I(w));
  assert.equal(built.status, 1, built.out);
  assert.match(built.lines.at(-1), /^Wrote no file: the proof of the kind has 1 finding\.$/);
  fs.mkdirSync(path.join(call.outbox, 'pull-request'), { recursive: true });
  fs.writeFileSync(path.join(call.outbox, 'pull-request', 'pull-request.json'), '{}');
  assert.equal(call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  // A finding of a review that is no longer open is no case: the point is that of the kind.
  fs.writeFileSync(path.join(w.in, 'open-findings.json'), JSON.stringify({ round: 1,
    findings: [{ ...PREFIX_FINDING, id: 'f1', stage: 'review', source: { kind: 'reviewer',
      name: 'code-reviewer' }, state: 'fixed', disputed: false, replies: [] }] }));
  const text = escalated(w, call, { text: KIND_TEXT(TEXT_KIND, '1 of its changes is') });
  assert.ok(text.includes(RESULTS('failed', 'passed')), text);
  // qory pushed no commit of this session, so the report names no commit of the branch.
  assert.ok(text.includes('\nThe run sent no change to the destination for review.\n'), text);
  assert.match(text, /\n- .*"src\/orders\.js" matches no file pattern of that kind/);
  // The check of the report compares ## Not run and ## Left out with the records, not the
  // results of the proof, which it does not run.
  const file = path.join(w.artifacts, 'build-report.md');
  fs.writeFileSync(file, text.replace('## Not run\n\n', '## Not run\n\n- A step.\n'));
  const notRun = call('check', 'build-report', ...I(w), file);
  assert.equal(notRun.status, 0, notRun.out + notRun.err);
  assert.equal(notRun.lines[0], 'Run report-build --fast --escalate to write ## Not run of ' +
    'build-report.md again.');
  fs.writeFileSync(file, text.replace(RESULTS('failed', 'passed'), RESULTS('passed', 'passed')));
  const results = call('check', 'build-report', ...I(w), file);
  assert.equal(results.status, 0, results.out + results.err);
});

test('a changed file in a sensitive area goes to a member as that case, also beside a file that is not of the kind', () => {
  const w = work();
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')],
    ['src/billing/total.js', 'exports.total = 1;\n'], ['src/orders.js', "exports.label = 'OK';\n"]]);
  commitChange(w, 'Change the label "Go" to "OK"');
  assert.deepEqual(checks(w, call).map(([verb, got]) => [verb, got.status]), [['prove', 1]]);
  assert.equal(call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  const text = escalated(w, call, { text: AREA_TEXT('billing') });
  assert.ok(text.includes(RESULTS('failed', 'failed')), text);
  assert.match(text, /\n- "src\/billing\/total\.js" is in the sensitive area "billing" /);
  assert.ok(text.includes('\nThe run sent no change to the destination for review.\n'), text);
});

// prefixFinding writes open-findings.json of the inputs folder of w with the finding of a review
// that the change is not for the track, as qory writes it in round, and returns its path.
function prefixFinding(w, round = 1, point = PREFIX_FINDING.point) {
  const open = path.join(w.in, 'open-findings.json');
  fs.writeFileSync(open, JSON.stringify({ round, findings: [{ ...PREFIX_FINDING, point,
    id: `f${round}`, stage: 'review', source: { kind: 'reviewer', name: 'code-reviewer' },
    state: 'open', disputed: false, replies: [] }] }));
  return open;
}

const REVIEW_POINT = { text: 'The change can alter what the product does: the check of an ' +
  'order compares the label that the change rewords.' };
const SECOND = { ...REQUEST, id: 'gd_request2', note: 'Keep the check of an order as it is.',
  at: '2026-11-30T12:00:00Z' };

// asked does the first case of "Escalation" in a new session: step begin, then report-build
// --fast --escalate before any agent starts. It exits 0, and returns the call of the session
// and none: false sends the session to a member, and true, the first line "No case.", starts
// the developer.
function asked(w, open) {
  const call = laterSession(w);
  const begun = begin(w, call, [open]);
  assert.match(begun.lines.at(-1), /^Run small-change as pass /, begun.out);
  const asks = call('report-build', '--fast', '--escalate', ...I(w));
  assert.equal(asks.status, 0, asks.out);
  const none = asks.lines[0] === 'No case.';
  if (none) {
    assert.equal(asks.lines.at(-1), 'Wrote no file: the run has no cause for an escalation.');
  }
  return { call, none, out: asks.out };
}

// toMember is a session that goes to a member for the finding, and firstRound a work item
// after round 1: a change that passed, the finding of its review, and that session.
function toMember(w, open, point = REVIEW_POINT) {
  const call = laterSession(w);
  assert.match(begin(w, call, [open]).lines.at(-1), /^Run small-change as pass /);
  return escalated(w, call, point, true);
}

function firstRound() {
  const w = work();
  const first = passes(w, TEXT_KIND, [['locales/en.json', EN('OK')],
    ['locales/de.json', DE('OK')]], 'Change the label "Go" to "OK"');
  const open = prefixFinding(w);
  return { w, open, first };
}

// developerPass is the rest of a session after exit 1: the developer writes label to both
// locale files and the session commits. It returns the report and the checks that ran.
function developerPass(w, call, label) {
  const written = changed(w, call, [['locales/en.json', EN(label)],
    ['locales/de.json', DE(label)]]);
  commitChange(w, `Change the label to ${label}`);
  return { written, ran: checks(w, call).map(([verb, got]) => [verb, got.status]) };
}

const GREEN = [['prove', 0], ['run lint', 0], ['run build', 0], ['freeze small-change', 0]];
const lastRow = (w) => newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1);

test('an open finding that the change is not for the fast track goes to a member before any developer start', () => {
  const { w, open, first } = firstRound();
  const call = laterSession(w);
  assert.equal(call('findings', 'open', open).status, 0);
  // The row of this session: a begin, and an end with no report and no start of an agent.
  const begun = begin(w, call, [open]);
  assert.match(begun.lines.at(-1), /^Run small-change as pass 2: /);
  const text = escalated(w, call, REVIEW_POINT, true);
  const row = lastRow(w);
  assert.deepEqual([row.pass, row.state, row.attempts, row.escalated, row.notes],
    [2, 'failed', [], 'finding', []]);
  // The proof of round 1 passed, and qory pushed its commit: the report names it.
  assert.ok(text.includes(RESULTS('passed', 'passed')), text);
  assert.ok(text.includes('\nThe run sent no change to the destination for review. Its ' +
    `commits are on the work item's branch; the last one is ${first.commit.slice(0, 12)}.\n`),
  text);
  assert.ok(text.includes(`\n- Finding, src/orders.js line 1: ${PREFIX_FINDING.point}\n` +
    `- Evidence: ${PREFIX_FINDING.proof}\n`), text);
  // The session changed no file and made no commit.
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD'), first.commit);
  assert.equal(git(w.repo, w.env, 'status', '--porcelain', '--', '.', ':!.qory'), '');
  assert.equal(versions(w, 'build-report'), 2);
});

test('another round with no new note goes to a member again, also when only the round of the findings file changed', () => {
  const { w, open } = firstRound();
  toMember(w, open);
  // qory writes the round of the stage into the file, so the inputs of the pass differ.
  const before = lastRow(w).inputs;
  assert.equal(asked(w, prefixFinding(w, 2)).none, false);
  assert.notEqual(lastRow(w).inputs, before);
});

test('a note of a member after the session that went to a member for a finding runs the developer again', () => {
  const { w, open } = firstRound();
  toMember(w, open);
  const report = read(w.artifacts, 'build-report.md');
  const points = read(w.artifacts, 'points.json');
  // The member picks another round and writes a note: the finding is still open, and the
  // session does not go to the member before the developer tried again.
  writeNotes(w, [REQUEST]);
  const { call, none, out } = asked(w, open);
  assert.equal(none, true, out);
  assert.match(out, /or a member wrote a note after the pass that went to a member for it\./);
  assert.deepEqual(lastRow(w).notes, [REQUEST.id]);
  assert.equal(read(w.artifacts, 'build-report.md'), report);
  assert.equal(read(w.artifacts, 'points.json'), points);
  // The developer meets the note within the kind, and the checks judge the commit as usual.
  const { written, ran } = developerPass(w, call, 'Okay');
  assert.deepEqual(ran, GREEN);
  assert.equal(call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  // The reviewer judges the round and writes the finding again. A change is done since the
  // session that went to a member, so the same note asks for nothing more: the session goes
  // to the member again, and its pass is now the newest one that did.
  const again = prefixFinding(w, 2);
  toMember(w, again);
  assert.deepEqual([lastRow(w).escalated, lastRow(w).notes], ['finding', [REQUEST.id]]);
  assert.equal(asked(w, prefixFinding(w, 3)).none, false);
});

test('a member\'s reply on a comment, which has no id, runs the developer again too', () => {
  const { w, open } = firstRound();
  toMember(w, open);
  writeNotes(w, [{ ...REQUEST, id: null, kind: 'answer', comment: 'c1', on: { run: 2 } }]);
  const { none, out } = asked(w, open);
  assert.equal(none, true, out);
  assert.match(lastRow(w).notes[0], /^cm_[0-9a-f]{16}$/);
});

test('after the reviewer wrote the finding again, a further note runs the developer again', () => {
  const { w, open } = firstRound();
  toMember(w, open);
  writeNotes(w, [REQUEST]);
  const one = asked(w, open);
  assert.equal(one.none, true, one.out);
  const { written, ran } = developerPass(w, one.call, 'Okay');
  assert.deepEqual(ran, GREEN);
  assert.equal(one.call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  const again = prefixFinding(w, 2);
  toMember(w, again);
  writeNotes(w, [REQUEST, SECOND]);
  const two = asked(w, again);
  assert.equal(two.none, true, two.out);
});

test('after such a note and a red lint check, the next session runs the developer, with a second note or none', () => {
  const { w, open } = firstRound();
  toMember(w, open);
  writeNotes(w, [REQUEST]);
  const one = asked(w, open);
  assert.equal(one.none, true, one.out);
  const red = developerPass(w, one.call, 'Okay FIXME');
  assert.deepEqual(red.ran, [['prove', 0], ['run lint', 0]]);
  assert.equal(one.call('step', 'end', 'small-change', 'failed', '--report', red.written,
    '--attempt', DEVELOPER).status, 0);
  // The pass before has an attempt and did not go to a member for the finding. With no second
  // note, the note of the member still waits for a change that is done.
  const two = asked(w, open);
  assert.equal(two.none, true, two.out);
  const still = developerPass(w, two.call, 'Okay then FIXME');
  assert.deepEqual(still.ran, [['prove', 0], ['run lint', 0]]);
  assert.equal(two.call('step', 'end', 'small-change', 'failed', '--report', still.written,
    '--attempt', DEVELOPER).status, 0);
  // With a second note, the developer runs too.
  writeNotes(w, [REQUEST, SECOND]);
  const three = asked(w, open);
  assert.equal(three.none, true, three.out);
});

test('after such a note, a session that stopped before step end leaves a failed pass with no attempt, and the next one runs the developer', () => {
  const { w, open } = firstRound();
  toMember(w, open);
  writeNotes(w, [REQUEST]);
  const lost = asked(w, open);
  assert.equal(lost.none, true, lost.out);
  // The row of the lost session ends as resume ends it: failed, with no attempt.
  assert.equal(lost.call('step', 'end', 'small-change', 'failed').status, 0);
  assert.deepEqual([lastRow(w).state, lastRow(w).attempts, lastRow(w).escalated],
    ['failed', [], undefined]);
  const next = asked(w, open);
  assert.equal(next.none, true, next.out);
});

test('after such a note, a commit that fails the proof goes to a member as that case, not as the finding', () => {
  const { w, open } = firstRound();
  toMember(w, open);
  writeNotes(w, [REQUEST]);
  const { call, none } = asked(w, open);
  assert.equal(none, true);
  const written = changed(w, call, [['src/orders.js', "exports.label = 'Okay';\n"]]);
  commitChange(w, 'Change the label to "Okay"');
  assert.deepEqual(checks(w, call).map(([verb, got]) => [verb, got.status]), [['prove', 1]]);
  assert.equal(call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  escalated(w, call, { text: KIND_TEXT(TEXT_KIND, '1 of its changes is') });
});

test('an open finding that does not say so starts the developer: the line of the script decides, not a line of the finding', () => {
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  const other = asked(w, openFinding(w));
  assert.equal(other.none, true, other.out);
  assert.doesNotMatch(other.out, /a member wrote a note/);
  // While the step runs, the proof is no case: the developer has not run yet.
  assert.match(other.out, /The step is running, so the proof is no case yet\./);
});

test('a finding whose words break the rules of a point goes to a member with the sentence alone, and the report passes its check', () => {
  // A point with "): " inside it, which a session cannot cut at the last "): ".
  const { w } = firstRound();
  const colon = toMember(w, prefixFinding(w, 1, 'Not a fast-track change: check(order): the ' +
    'label is compared.'), { text: 'The change can alter what the product does: ' +
    'check(order): the label is compared.' });
  assert.ok(colon.includes('- Finding, src/orders.js line 1: Not a fast-track change: ' +
    'check(order): the label is compared.\n'), colon);
  // A code span, bold, a link and a second sentence stay as written; a path of a machine
  // breaks the check of the report, so the point has the sentence alone. escalated runs check
  // points and check build-report on what the script wrote.
  const bare = { text: 'The change can alter what the product does.' };
  for (const [words, point] of [
    ['`check(order)` compares the label.', null], ['the check **compares** the label.', null],
    ['see [the check](https://example.com/check) of an order.', null],
    ['the check in /Users/sam/code/shop/server/check.js compares the label.', bare],
    ['the label is compared. A second sentence says more.', null]]) {
    const marked = firstRound();
    const open = path.join(marked.w.in, 'open-findings.json');
    fs.writeFileSync(open, JSON.stringify({ round: 1, findings: [{ ...PREFIX_FINDING,
      point: `Not a fast-track change: ${words}`, proof: `failing input: ${words}`, id: 'f1',
      stage: 'review', source: { kind: 'reviewer', name: 'code-reviewer' }, state: 'open',
      disputed: false, replies: [] }] }));
    toMember(marked.w, open, point ||
      { text: `The change can alter what the product does: ${words}` });
  }
});

test('a proof that could not finish goes to a member with that point, and not as a change of another kind', () => {
  const w = work();
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]]);
  // The proof reads at most 200 files of a change.
  for (let n = 1; n < 200; n += 1) writeFile(w, `locales/more/l${n}.json`, EN('OK'));
  commitChange(w, 'Change the label "Go" to "OK"');
  const ran = checks(w, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 1]]);
  assert.match(ran[0][1].lines[0], /^Propose the standard track: the change has too many files\./);
  assert.equal(call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  const text = escalated(w, call, { text: 'The check of the change could not finish: the ' +
    'change has 201 files, and the check reads at most 200.' });
  // The proof checked neither the kind nor the areas, and the point does not say "is not".
  assert.ok(text.includes(RESULTS('did not finish', 'did not finish')), text);
  assert.doesNotMatch(text, /The change is not /);
  assert.match(text, /\n- The change touches 201 files, and the fast track proves at most 200\.\n/);
});

test('a red freeze whose proof fails after a green prove goes to a member as a change that is not of the kind', () => {
  const w = work();
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]]);
  commitChange(w, 'Change the label "Go" to "OK"');
  for (const verb of [['prove'], ['run', 'lint'], ['run', 'build']]) {
    assert.equal(call(...verb, ...I(w)).status, 0, verb.join(' '));
  }
  // A commit after the green prove changes a code file, so the proof inside freeze fails.
  writeFile(w, 'src/orders.js', "exports.label = 'OK';\n");
  commitChange(w, 'Change the label in the code');
  const frozen = call('freeze', 'small-change', ...I(w));
  assert.equal(frozen.status, 0, frozen.out);
  assert.notEqual(frozen.lines[0], 'Commit the change, then freeze again.');
  assert.ok(frozen.lines.some((line) => /^Take "src\/orders\.js" out of the commits/.test(line)),
    frozen.out);
  assert.equal(call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  const text = escalated(w, call, { text: KIND_TEXT(TEXT_KIND, '1 of its changes is') });
  assert.ok(text.includes(RESULTS('failed', 'passed')), text);
});

test('with no case of an escalation, report-build --fast --escalate writes no file, exit 0', () => {
  const w = work();
  const { call } = passes(w, TEXT_KIND, [['locales/en.json', EN('OK')],
    ['locales/de.json', DE('OK')]], 'Change the label "Go" to "OK"');
  const before = read(w.artifacts, 'build-report.md');
  const handoff = path.join(call.outbox, 'pull-request', 'pull-request.json');
  assert.ok(fs.existsSync(handoff));
  const built = call('report-build', '--fast', '--escalate', ...I(w));
  assert.equal(built.status, 0, built.out + built.err);
  assert.equal(built.lines[0], 'No case.');
  assert.equal(built.lines.at(-1), 'Wrote no file: the run has no cause for an escalation.');
  assert.equal(read(w.artifacts, 'build-report.md'), before);
  assert.equal(fs.existsSync(path.join(w.artifacts, 'points.json')), false);
  // An earlier outbox file is removed, as with a case.
  assert.equal(fs.existsSync(handoff), false);
  // --escalate comes only after --fast.
  const wrong = call('report-build', '--escalate', ...I(w));
  assert.equal(wrong.status, 2, wrong.out + wrong.err);
});

test('a proposal with no Fast track change goes to a member before any step: ' +
  'one point, no report', () => {
  const order = section(WORKFLOW, 'The order of the run');
  inOrder(order, 'Type none of the commands of `## Commands`.',
    'When `## Track` has no line "Fast track: <kind>. <exact change>", start no agent and ' +
    'begin no step. Run `<skill folder>/checks.cjs report-build --fast --escalate --inputs ' +
    '<inputs>`', 'end as "Points" of `running-a-workflow` lists, from its `check points` on, ' +
    'with that `points.json`, and no other point.', 'Run `findings open');
  const w = work();
  const standard = read(w.start, 'proposal/main/v1/proposal.md')
    .replace(/Fast track: .*\n\nReason: .*\n/, 'Standard track.\n');
  assert.match(standard, /\n## Track\n\nStandard track\.\n\n## Commands\n/);
  for (const root of [w.artifacts, w.store, w.start]) {
    fs.writeFileSync(path.join(root, 'proposal/main/v1/proposal.md'), standard);
  }
  const call = session(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  // Without --escalate the verb still refuses the run.
  assert.equal(call('report-build', '--fast', ...I(w)).status, 3);
  const built = call('report-build', '--fast', '--escalate', ...I(w));
  assert.equal(built.status, 0, built.out + built.err);
  assert.equal(built.lines.at(-1), 'Wrote points.json for the case track.');
  const points = path.join(w.artifacts, 'points.json');
  assert.deepEqual(JSON.parse(read(points)), [{ text: TRACK_TEXT, action: 'run_again' }]);
  assert.equal(fs.existsSync(path.join(w.artifacts, 'build-report.md')), false);
  assert.equal(fs.existsSync(path.join(w.artifacts, '.reports/build-ledger.json')), false);
  const sound = call('check', 'points', points);
  assert.equal(sound.status, 0, sound.out + sound.err);
  const ended = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.deepEqual(logOf(w).filter((one) => one.startsWith('run verdict')),
    [`run verdict escalate --points ${points}`]);
  // With another member track, the run is on the standard track, and --escalate refuses it too.
  const other = work({ track: 'standard' });
  const refused = session(other)('report-build', '--fast', '--escalate', ...I(other));
  assert.equal(refused.status, 3, refused.out + refused.err);
  assert.equal(refused.lines[0], 'Run report-build without --fast.');
});

test('a red lint check ends the session after the proof passed', () => {
  const w = work();
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, [['locales/en.json', EN('OK FIXME')],
    ['locales/de.json', DE('OK FIXME')]]);
  commitChange(w, 'Change the label "Go" to "OK"');
  const ran = checks(w, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0], ['run lint', 0]]);
  failedEnd(w, call, written, 'its lint check failed', { stops: true });
});

test('a red build check ends the session after lint passed', () => {
  const w = work({ build: true });
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, [['locales/en.json', EN('OK BROKEN')],
    ['locales/de.json', DE('OK BROKEN')]]);
  commitChange(w, 'Change the label "Go" to "OK"');
  const ran = checks(w, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0], ['run lint', 0],
    ['run build', 0]]);
  assert.match(ran[2][1].lines.at(-1), /^Ran build on [0-9a-f]{12}: red\.$/);
  failedEnd(w, call, written, 'its build check failed', { stops: true });
});

// buildsOn returns the commits of the records of run build in the artifact folder.
const buildsOn = (artifacts) => {
  const folder = path.join(artifacts, '.reports', 'runs');
  return (fs.existsSync(folder) ? fs.readdirSync(folder) : [])
    .filter((one) => one.endsWith('.json'))
    .map((one) => JSON.parse(fs.readFileSync(path.join(folder, one), 'utf8')))
    .filter((one) => one.kind === 'build').map((one) => one.commit);
};

// NEEDS_URL is a build command that fails while SITE_URL is not set.
const NEEDS_URL = 'node -e "if (!process.env.SITE_URL) { console.log(\'Missing required env ' +
  'var: SITE_URL\'); process.exit(1); }"';

test('a build red for a variable that is not set, also on the start commit, ends the step ' +
  'with one point of its names, and the next session does the step again', () => {
  const w = work({ build: true });
  const data = JSON.parse(read(w.inputs));
  fs.writeFileSync(w.inputs, JSON.stringify({ ...data, qory: { ...data.qory,
    commands: { ...data.qory.commands, build: NEEDS_URL } } }));
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  // The developer quotes the red lines of run build in its report.
  for (const [name, text] of [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]]) {
    writeFile(w, name, text);
  }
  const written = report(w, 'software-developer', developerReport(w, ['locales/en.json',
    'locales/de.json']).replace('"Ran lint."\n', '"Ran lint."\n- run build: red; "Missing ' +
    'required env var: SITE_URL"\n'));
  const quoted = call('report', 'software-developer', written);
  assert.equal(quoted.status, 0, quoted.out + quoted.err);
  const commit = commitChange(w, 'Change the label "Go" to "OK"');
  // The session runs the calls before run build, and does the section in place of run build.
  contains(section(WORKFLOW, 'The step'), 'do "A variable that is not set", and run no later call');
  contains(section(WORKFLOW, 'The step'), 'When the report of the developer quotes such lines ' +
    'of lint or build, do that section in place of that `run`.');
  for (const argv of [['prove'], ['run', 'lint']]) {
    assert.equal(call(...argv, ...I(w)).status, 0, argv.join(' '));
  }
  assert.deepEqual(buildsOn(w.artifacts), []);
  const text = section(WORKFLOW, 'A variable that is not set');
  contains(text, 'take none from `.env.example`, and guess none');
  // The build at the start commit, the base of the attempt's row, is red for the same variable.
  const atStart = call('run', 'build', ...I(w), '--start');
  assert.equal(atStart.status, 0, atStart.out);
  assert.equal(atStart.lines.at(-1), `Ran build on the start commit ${w.startCommit.slice(0, 12)}: red.`);
  assert.deepEqual(buildsOn(w.artifacts), [w.startCommit]);
  const failed = call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER);
  assert.equal(failed.status, 0, failed.out + failed.err);
  // The session reverts the commit to the base of the step's row.
  contains(text, 'In the working folder, run `<skill folder>/checks.cjs revert-attempt --base ' +
    '<base>`, with the `base` of the last row of `steps`');
  const base = JSON.parse(read(w.artifacts, '.reports', 'build-ledger.json')).steps.at(-1).base;
  assert.equal(base, w.startCommit);
  const reverted = call('revert-attempt', '--base', base);
  assert.equal(reverted.status, 0, reverted.out + reverted.err);
  assert.match(reverted.lines.at(-1), /^Reverted to the tree of [0-9a-f]{12} in commit /);
  contains(text, '`<skill folder>/checks.cjs report-build --fast --variables <names> --inputs ' +
    '<inputs>`');
  const built = call('report-build', '--fast', '--variables', 'SITE_URL', ...I(w));
  assert.equal(built.status, 0, built.out + built.err);
  const points = path.join(w.artifacts, 'points.json');
  assert.deepEqual(JSON.parse(read(points)), [{ text: 'SITE_URL is not set.',
    action: 'run_again', variables: ['SITE_URL'] }]);
  assert.equal(call('check', 'points', points).status, 0);
  const ended = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.deepEqual(logOf(w).filter((one) => one.startsWith('run verdict')),
    [`run verdict escalate --points ${points}`]);
  assert.equal(fs.existsSync(path.join(call.outbox, 'pull-request')), false);
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD^'), commit);
  // The next session starts at the pushed revert, with the variable set, and does the step as
  // pass 2: the change, the four checks, the report and the output file.
  const next = laterSession(w);
  next.env.SITE_URL = 'http://localhost:3000';
  const begun = begin(w, next);
  assert.equal(begun.lines.at(-1), 'Run small-change as pass 2: start its agent, then run ' +
    'step end.');
  const again = changed(w, next, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]]);
  const redone = commitChange(w, 'Change the label "Go" to "OK"');
  assert.deepEqual(checks(w, next).map(([verb, got]) => [verb, got.status, got.lines.at(-1)]),
    [['prove', 0, `Passed: 2 changed paths prove "${TEXT_KIND}".`],
      ['run lint', 0, `Ran lint on ${redone.slice(0, 12)}: green.`],
      ['run build', 0, `Ran build on ${redone.slice(0, 12)}: green.`],
      ['freeze small-change', 0, `Passed: 2 changed paths prove "${TEXT_KIND}", 1 commit with ` +
        'no key.']]);
  assert.equal(next('step', 'end', 'small-change', 'done', '--report', again, '--attempt',
    DEVELOPER).status, 0);
  const { handoff } = submit(w, next);
  assert.deepEqual(JSON.parse(read(handoff)).steps, [{ commit: redone, step: 'small-change' }]);
});

test('a red freeze ends the session with the cause of its lines', () => {
  // A check wrote a file after the commit: freeze proves nothing, and prints a fix that the
  // session does not do.
  const stray = work();
  let call = session(stray);
  assert.equal(begin(stray, call).status, 0);
  let written = changed(stray, call, [['locales/en.json', EN('OK')],
    ['locales/de.json', DE('OK')]]);
  commitChange(stray, 'Change the label "Go" to "OK"');
  writeFile(stray, '.lintcache', 'cache\n');
  let ran = checks(stray, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0], ['run lint', 0],
    ['run build', 0], ['freeze small-change', 0]]);
  assert.equal(ran[3][1].lines[0], 'Commit the change, then freeze again.');
  failedEnd(stray, call, written, 'a check changed the code after the run committed it',
    { stops: true });
  // A key in a text that the product shows passes the proof, and the scan of freeze finds it.
  const key = work();
  call = session(key);
  assert.equal(begin(key, call).status, 0);
  const label = `OK ghp_${'A1b2C3d4E5'.repeat(4)}`;
  written = changed(key, call, [['locales/en.json', EN(label)], ['locales/de.json', DE(label)]]);
  commitChange(key, 'Change the label "Go" to "OK"');
  ran = checks(key, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0], ['run lint', 0],
    ['run build', 0], ['freeze small-change', 0]]);
  assert.match(ran[3][1].lines.find((line) => line.startsWith('Scanned ')),
    /^Scanned 1 commit since [0-9a-f]{12} for keys: 2 findings\.$/);
  assert.match(ran[3][1].lines.at(-1), /: 0 findings\.$/);
  failedEnd(key, call, written, 'a commit of the change did not pass the scan for keys',
    { stops: true });
});

// screenPlugin returns the plugin of PLUGIN in a harness home with the modules core and
// software-factory, and a module example-web whose surface rules map locales/** to the screen browser-screens, or with screen
// false, to texts, a surface that is no screen.
function screenPlugin(screen, address) {
  const home = fresh('harness');
  fs.mkdirSync(path.join(home, 'modules', 'example-web'), { recursive: true });
  fs.symlinkSync(CORE, path.join(home, 'modules', 'core'));
  fs.symlinkSync(SOFTWARE, path.join(home, 'modules', 'software-factory'));
  // browser-screens has the demo surface whose replay program film pages starts; with
  // address, a copy has that address.
  const screens = path.join(home, 'modules', 'browser-screens');
  if (address) {
    fs.cpSync(path.join(CORE, '..', 'browser-screens'), screens, { recursive: true });
    const file = path.join(screens, 'surface-rules.json');
    const rules = JSON.parse(fs.readFileSync(file, 'utf8'));
    rules.demo_surface.address = address;
    fs.writeFileSync(file, JSON.stringify(rules));
  } else {
    fs.symlinkSync(path.join(CORE, '..', 'browser-screens'), screens);
  }
  fs.writeFileSync(path.join(home, 'modules/example-web/surface-rules.json'), JSON.stringify({
    rules: [{ glob: 'locales/**', surface: screen ? 'browser-screens' : 'texts' }],
    screens: ['browser-screens'] }));
  const plugin = path.join(home, 'plugin');
  fs.cpSync(PLUGIN, plugin, { recursive: true });
  return plugin;
}

// PAGES_RUNNER takes the place of the runner of film pages: it starts no app and no browser,
// and writes a small file for each picture that the runner names, at each width of the capture.
// As an app may do, it writes in the checkout: a new dev.log, a changed README.md, and a
// change to locales/en.json, which the developer changed before. The page /broken fails to
// load, so the run fails in its step, and the page /gone answers with 404.
const PAGES_RUNNER = path.join(tmp, 'pages-runner.cjs');
fs.writeFileSync(PAGES_RUNNER, `const fs = require('fs');
const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
// With no serve, the film looks only for the browser, which the fake has.
if (!spec.serve) {
  fs.writeFileSync(spec.resultFile, JSON.stringify({ app: { started: false, ran: false,
    why: null }, signIns: [], part: 'the browser' }));
  process.exit(0);
}
const top = spec.serve.cwd;
fs.writeFileSync(top + '/dev.log', 'started');
fs.appendFileSync(top + '/README.md', 'Served.');
fs.appendFileSync(top + '/locales/en.json', ' ');
const runs = spec.runs.map(({ capture, steps }) => {
const gone = steps.findIndex((step) => JSON.stringify(step).includes('/gone'));
const files = steps.filter((step, at) => at !== gone).flatMap((step, at) =>
  capture.widths.map((width) => 'pages-' + (at + 1) + '-' + width + '.png'));
const refused = gone < 0 ? [] : [{ step: gone + 1, status: 404 }];
for (const file of files) fs.writeFileSync(capture.dir + '/' + file, 'png');
const broken = steps.findIndex((step) => JSON.stringify(step).includes('/broken'));
return broken < 0
  ? { ok: true, step: null, why: null, outside: null, capture: { kind: 'pages', files, refused } }
  : { ok: false, step: broken + 1, why: 'action 1 (open /broken) failed: no page',
    outside: null };
});
fs.writeFileSync(spec.resultFile, JSON.stringify({ app: { started: true, ran: true, why: null },
  signIns: [], runs, unfinished: null }) + '\\n', { flag: 'wx' });
`);
const PICTURES = { runner: PAGES_RUNNER, browsers: [process.execPath] };

// linesOf returns the arguments of qory of each line of film, the result of film pages, that
// starts with word, as a shell reads them.
const linesOf = (film, word) => film.lines.filter((line) => line.startsWith(`${word}: `))
  .map((line) => childProcess.execFileSync('/bin/sh', ['-c', `printf '%s\\0' ${line
    .slice(word.length + 2)}`], { encoding: 'utf8' }).split('\0').slice(0, -1));

// DUE is the last line of film pages --due with paths.
const DUE = (...paths) => `Pages: ${paths.map((one) => `'${one}'`).join(' ')}`;

// pictures does "Pictures" of the skill, with written, the developer's report of the step, or
// none: film pages --due, then film pages of the pages that it lists, and the push of each. It
// returns the result of each call that ran, push the last one of a push, and pushed, the
// arguments of step end.
function pictures(w, call, written) {
  fs.rmSync(path.join(w.artifacts, '.film', 'pages'), { recursive: true, force: true });
  const got = { pushed: [], due: call('film', 'pages', '--due', ...I(w),
    ...(written ? ['--report', written] : [])) };
  assert.equal(got.due.status, 0, got.due.out + got.due.err);
  const pages = [...got.due.lines.at(-1).matchAll(/'([^']*)'/g)].map((one) => one[1]);
  if (!pages.length) return got;
  got.film = call('film', 'pages', ...pages, ...I(w));
  if (got.film.status !== 0) return got;
  for (const line of linesOf(got.film, 'Push')) {
    got.push = qory(w, call, ...line);
    const version = /^Pushed screenshot (page-[a-z0-9-]+) version ([0-9]+)\./.exec(got.push.out);
    if (version) got.pushed.push('--pushed', `screenshot/${version[1]}/${version[2]}`);
  }
  for (const line of linesOf(got.film, 'Withdraw')) {
    assert.equal(qory(w, call, ...line).status, 0, line.join(' '));
  }
  return got;
}

// filmed returns the paths of the pages that film pages --due and film pages listed.
const filmed = (w) => JSON.parse(read(w.artifacts, '.film', 'pages', 'pages.json')).pages
  .map((one) => one.path);

// finish does the rest of the step and the submission after "Pictures", and returns the text
// of the build report.
function finish(w, call, written, pushed = []) {
  commitChange(w, 'Change the label "Go" to "OK"');
  assert.deepEqual(checks(w, call).map(([verb, got]) => [verb, got.status]), [['prove', 0],
    ['run lint', 0], ['run build', 0], ['freeze small-change', 0]]);
  assert.equal(call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER, ...pushed).status, 0);
  return read(submit(w, call).report);
}

const LABELS = [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]];
const ADDRESS = 'http://127.0.0.1:41111/';
const PICTURE_LINE = /^Check the pictures of the changed page/m;

test('a fast-track change with a screen file: the session takes pictures of its pages, pushes ' +
  'them, and the build report lists them', () => {
  const w = work({ serve: ADDRESS });
  w.plugin = screenPlugin(true);
  w.preflight = PICTURES;
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, LABELS, '/orders, /settings');
  const got = pictures(w, call, written);
  // No criterion needs a picture, so the screen files of the change decide.
  assert.deepEqual(got.due.lines, ['Picture due: 2 changed screen files.',
    DUE('/orders', '/settings')]);
  // film pages reads the serve row and the App address of the approved proposal.
  assert.equal(got.film.status, 0, got.film.out + got.film.err);
  assert.equal(got.film.lines[1], 'Took 6 pictures of 2 pages in .film/pages/ at 360, 768, ' +
    '1280 px.');
  // What the app wrote in the checkout is put back: the commit and the proof see only the change.
  assert.equal(got.film.lines[0], 'Restored 3 paths that the app changed: "README.md", ' +
    '"dev.log", "locales/en.json".');
  assert.equal(fs.existsSync(path.join(w.repo, 'dev.log')), false);
  assert.equal(read(w.repo, 'README.md'), 'The shop.\n');
  assert.equal(read(w.repo, 'locales/en.json'), EN('OK'));
  assert.deepEqual(filmed(w), ['/orders', '/settings']);
  // Each page is an artifact of its own, whose note has the page.
  assert.deepEqual(linesOf(got.film, 'Push').map((line) => line.slice(0, 7)), ['orders',
    'settings'].map((one) => ['artifact', 'push', 'screenshot', '--name', `page-${one}`, '--note',
    `/${one}`]));
  assert.deepEqual(got.pushed, ['--pushed', 'screenshot/page-orders/1', '--pushed',
    'screenshot/page-settings/1']);
  for (const one of ['orders', 'settings']) {
    assert.deepEqual(fs.readdirSync(path.join(w.store, 'screenshot', `page-${one}`, 'v1')).sort(),
      [`page-${one}-1280.png`, `page-${one}-360.png`, `page-${one}-768.png`]);
  }
  const text = finish(w, call, written);
  // The lines follow the table of the checks, in the first section of the report.
  assert.ok(text.includes('| No changed file is in a sensitive area | passed |\n\n' +
    `${PICTURE('/orders')}\n${PICTURE('/settings')}\n\n` +
    '## Not run\n'), text);
  // The end check passes with the pictures in the artifact folder.
  const ready = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ready.status, 0, ready.out + ready.err);
  // report-build lists a page only when the check of the report takes its line, with the widths
  // of its pictures, from a list that it can read.
  const listed = path.join(w.artifacts, '.film', 'pages', 'pages.json');
  const lines = () => {
    const built = call('report-build', '--fast', ...I(w));
    assert.equal(built.status, 0, built.out + built.err);
    return read(w.artifacts, 'build-report.md').split('\n')
      .filter((line) => PICTURE_LINE.test(line));
  };
  const names = JSON.parse(fs.readFileSync(listed, 'utf8'));
  fs.writeFileSync(listed, JSON.stringify({ pages: [
    { path: '/workspace/settings', name: 'page-orders' },
    { path: '/login?next=http://localhost:3000/x', name: 'page-settings' }] }));
  assert.deepEqual(lines(), []);
  fs.writeFileSync(listed, JSON.stringify(names));
  fs.rmSync(path.join(w.artifacts, '.film', 'pages', 'page-settings-768.png'));
  assert.deepEqual(lines(), [PICTURE('/orders'), PICTURE('/settings', '360 and 1280')]);
  for (const width of [360, 1280]) {
    fs.rmSync(path.join(w.artifacts, '.film', 'pages', `page-settings-${width}.png`));
  }
  assert.deepEqual(lines(), [PICTURE('/orders')]);
  fs.writeFileSync(listed, '{"pages": [');
  assert.deepEqual(lines(), []);
  // A run that fails prints the fix first, and the paths that it put back in the finding.
  const failed = call('film', 'pages', '/broken', ...I(w));
  assert.equal(failed.status, 1, failed.out + failed.err);
  assert.equal(failed.lines[0], 'Check step 1 against the app, then run film pages again.');
  assert.deepEqual(failed.lines.slice(-2).map((line) => line.trim()), ['Restored 3 paths ' +
    'that the app changed: ' +
    '"README.md", "dev.log", "locales/en.json".', 'Stored no pictures of pages: it failed in ' +
    'step 1.']);
  assert.equal(fs.existsSync(path.join(w.repo, 'dev.log')), false);
  assert.equal(read(w.repo, 'README.md'), 'The shop.\n');
});

test('a page of a file and a page with no picture are in the build report by their names', () => {
  const w = work({ serve: ADDRESS });
  w.plugin = screenPlugin(true);
  w.preflight = PICTURES;
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const name = 'The labels after a search';
  const folder = path.join(w.artifacts, '.demo', 'pages');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, `${name}.json`), JSON.stringify({ address: '/orders',
    setup: [{ do: 'type', target: '#search', text: '1042' }] }));
  const unseen = 'No picture: The download page: only the link in the mail opens it';
  const written = changed(w, call, LABELS, `"${name}"\n${unseen}`);
  const got = pictures(w, call, written);
  assert.equal(got.due.lines.at(-1), DUE(name));
  assert.deepEqual(got.pushed, ['--pushed', 'screenshot/page-the-labels-after-a-search/1']);
  const text = finish(w, call, written, got.pushed);
  assert.ok(text.includes(`Check the pictures of the changed page ${name} at 360, 768 and 1280 ` +
    'pixels wide, in screenshot page-the-labels-after-a-search under Outputs of Build.\n'), text);
  assert.ok(text.includes('## Changed pages with no picture\n\n- The download page: ' +
    'only the link in the mail opens it\n'), text);
  // The reason of a page that answered with an error, and none that the report cannot have.
  const lines = (...paths) => {
    fs.writeFileSync(path.join(w.artifacts, '.film', 'pages', 'pages.json'), JSON.stringify({
      pages: paths.map((one) => ({ path: one, name: `page-${one.slice(1)}` })) }));
    assert.equal(call('film', 'pages', ...paths, ...I(w)).status, 1);
    assert.equal(call('report-build', '--fast', ...I(w)).status, 0);
    return read(w.artifacts, 'build-report.md').split('## Changed pages with no picture\n\n')[1]
      .split('\n')[0];
  };
  assert.equal(lines('/gone'), '- /gone: the page showed an error (404)');
  const list = path.join(w.artifacts, '.film', 'pages', 'pages.json');
  fs.writeFileSync(list, JSON.stringify({ pages: [{ path: '/help', name: 'page-help',
    why: 'see <http://localhost:3000/x>' }] }));
  assert.equal(call('report-build', '--fast', ...I(w)).status, 0);
  assert.match(read(w.artifacts, 'build-report.md'), /\n- \/help\n/);
  // With no other page, nothing is due, and the report still names it.
  const none = report(w, 'software-developer', developerReport(w, ['README.md'],
    `none\n${unseen}`));
  const bare = work({ serve: ADDRESS });
  Object.assign(bare, { plugin: w.plugin, preflight: PICTURES });
  const again = session(bare);
  assert.equal(begin(bare, again).status, 0);
  changed(bare, again, LABELS, 'none');
  const late = again('film', 'pages', '--due', ...I(bare), '--report', none);
  assert.deepEqual(late.lines, ['Pages: none: no criterion and no report has the address of a page.']);
  assert.deepEqual(filmed(bare), ['The download page']);
});

// A later step on a new commit whose developer lists no page still takes the pictures of the
// pages of the whole change, which Verify reads as the proof of a Demo criterion at its commit.
test('a later step with Pages: none takes the pictures of the pages of the earlier steps', () => {
  const w = work({ serve: ADDRESS });
  w.plugin = screenPlugin(true);
  w.preflight = PICTURES;
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, LABELS, '/orders');
  assert.equal(pictures(w, call, written).push.status, 0);
  finish(w, call, written);
  // The next step changes a file that is no screen file, on a new commit.
  writeFile(w, 'README.md', 'The shop, with labels.\n');
  const commit = commitChange(w, 'Describe the labels');
  const got = pictures(w, call);
  assert.equal(got.film.status, 0, got.film.out + got.film.err);
  assert.deepEqual(filmed(w), ['/orders']);
  assert.deepEqual(got.pushed, ['--pushed', 'screenshot/page-orders/2']);
  // The pages of this step come first, then those of the done steps, newest first.
  const later = report(w, 'software-developer', developerReport(w, ['README.md'], '/settings'));
  assert.equal(pictures(w, call, later).film.status, 0);
  assert.deepEqual(filmed(w), ['/settings', '/orders']);
  assert.notEqual(commit, JSON.parse(read(w.artifacts, '.reports', 'build-ledger.json'))
    .steps[0].commit);
});

test('a session that takes no picture lists none, also with pictures that an earlier ' +
  'session left', () => {
  const w = work({ serve: ADDRESS });
  w.plugin = screenPlugin(false);
  w.preflight = PICTURES;
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const stale = path.join(w.artifacts, '.film', 'pages');
  fs.mkdirSync(stale, { recursive: true });
  for (const width of PAGE_WIDTHS) {
    fs.writeFileSync(path.join(stale, `page-orders-${width}.png`), 'png');
  }
  fs.writeFileSync(path.join(stale, 'pages.json'), JSON.stringify({ pages: [{ path: '/orders',
    name: 'page-orders' }] }));
  const written = changed(w, call, LABELS, '/orders');
  assert.deepEqual(Object.keys(pictures(w, call, written)), ['pushed', 'due']);
  assert.equal(fs.existsSync(stale), false);
  assert.doesNotMatch(finish(w, call, written), PICTURE_LINE);
});

test('a session that goes to a member lists the pictures in its report', () => {
  const w = work({ serve: ADDRESS });
  w.plugin = screenPlugin(true);
  w.preflight = PICTURES;
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  // The developer also changes a code file, which is no text that the product shows.
  const written = changed(w, call, [...LABELS, ['src/orders.js', "exports.label = 'OK';\n"]],
    '/orders');
  const got = pictures(w, call, written);
  assert.equal(got.push.status, 0, got.push.out + got.push.err);
  commitChange(w, 'Change the label "Go" to "OK"');
  assert.deepEqual(checks(w, call).map(([verb, got]) => [verb, got.status]), [['prove', 1]]);
  assert.equal(call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  const built = call('report-build', '--fast', '--escalate', ...I(w));
  assert.equal(built.status, 0, built.out + built.err);
  const file = path.join(w.artifacts, 'build-report.md');
  assert.ok(read(file).includes('| No changed file is in a sensitive area | passed |\n\n' +
    `${PICTURE('/orders')}\n\n` +
    '## Not run\n'), read(file));
  const checked = call('check', 'build-report', ...I(w), file);
  assert.equal(checked.status, 0, checked.out + checked.err);
});

test('a fast-track change with no screen file takes no pictures', () => {
  const w = work({ serve: ADDRESS });
  w.plugin = screenPlugin(false);
  w.preflight = PICTURES;
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, LABELS, '/orders');
  const got = pictures(w, call, written);
  assert.deepEqual(got.due.lines, ['Pages: none: no criterion needs a picture, and no screen ' +
    'file among 2 changed files.']);
  assert.deepEqual(Object.keys(got), ['pushed', 'due']);
  assert.equal(fs.existsSync(path.join(w.artifacts, '.film')), false);
  assert.doesNotMatch(finish(w, call, written), PICTURE_LINE);
});

test('a picture that cannot be taken ends nothing, and the build report lists no picture', () => {
  // The proposal has no serve row: film pages exits 3 with the fix of the fast track.
  const w = work();
  w.plugin = screenPlugin(true);
  w.preflight = PICTURES;
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, LABELS, '/orders');
  const got = pictures(w, call, written);
  assert.equal(got.film.status, 3, got.film.out + got.film.err);
  assert.equal(`${got.film.out}${got.film.err}`.split('\n')[0], 'Add a serve row with a ' +
    'command to ## Commands of the proposal, then get it approved.');
  assert.deepEqual(fs.readdirSync(path.join(w.artifacts, '.film', 'pages')), ['pages.json']);
  // The step goes on as the skill lists: the call ended nothing.
  assert.doesNotMatch(finish(w, call, written), PICTURE_LINE);
  // A serve row with no App address is no address either.
  const bare = work({ serve: ADDRESS });
  for (const root of [bare.start, bare.artifacts, bare.store]) {
    const file = path.join(root, 'proposal/main/v1/proposal.md');
    fs.writeFileSync(file, read(file).replace(/\nApp address: .*\n/, '\n'));
  }
  const again = session(bare);
  assert.equal(begin(bare, again).status, 0);
  const film = again('film', 'pages', '/orders', ...I(bare));
  assert.equal(film.status, 3, film.out + film.err);
  assert.equal(`${film.out}${film.err}`.split('\n')[0], 'Add the line "App address: <url>" to ' +
    '## Commands of the proposal, then get it approved.');
  // On a demo surface whose address kind is none, the replay program starts the app, so
  // film pages needs no address and takes any path.
  bare.plugin = screenPlugin(true, { kind: 'none' });
  // The copy of browser-screens counts with its hash in the list.
  const { readTrusted, treeHash } =
    require(path.join(CORE, 'skills/running-a-workflow/lib/registry.cjs'));
  bare.trusted = [...readTrusted(),
    treeHash(path.join(path.dirname(bare.plugin), 'modules', 'browser-screens'))];
  bare.preflight = PICTURES;
  const none = session(bare)('film', 'pages', '/orders', ...I(bare));
  assert.equal(none.status, 0, none.out + none.err);
  assert.match(none.lines.at(-2), /^Took 3 pictures of 1 page in \.film\/pages\//);
});

// RESTORE is lib/restore.cjs of film pages, with the library of core that it reads.
const RESTORE = require(path.join(SOFTWARE, 'skills/running-a-software-workflow/lib/restore.cjs'))(
  require(path.join(CORE, 'skills/running-a-workflow/lib/base.cjs')));
const GIT_ENV = { PATH: process.env.PATH, HOME: tmp };

// checkout returns a new checkout with one commit of files, a map of path to text.
function checkout(files) {
  const top = fresh('checkout');
  git(top, GIT_ENV, 'init', '-q');
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(top, file)), { recursive: true });
    fs.writeFileSync(path.join(top, file), text);
  }
  git(top, GIT_ENV, 'add', '-A');
  git(top, GIT_ENV, '-c', 'user.name=Dev', '-c', 'user.email=dev@example.com', 'commit', '-qm',
    'Start');
  return top;
}

test('film pages puts back the files of the app, and keeps the pictures when the artifact ' +
  'folder is the top of the checkout', () => {
  const top = checkout({ 'README.md': 'The shop.\n' });
  fs.mkdirSync(path.join(top, '.notes'));
  fs.writeFileSync(path.join(top, '.notes', 'step-files.txt'), 'README.md\n');
  const before = RESTORE.changes(GIT_ENV, top, top, true);
  // The app writes a log, the run takes pictures, and a further repository appears.
  fs.writeFileSync(path.join(top, 'dev.log'), 'started');
  fs.mkdirSync(path.join(top, '.film', 'pages'), { recursive: true });
  fs.writeFileSync(path.join(top, '.film', 'pages', 'pages-1-360.png'), 'png');
  fs.mkdirSync(path.join(top, 'vendor'));
  git(path.join(top, 'vendor'), GIT_ENV, 'init', '-q');
  assert.equal(RESTORE.putBack(GIT_ENV, top, top, before),
    'Restored 1 path that the app changed: "dev.log".');
  assert.equal(fs.existsSync(path.join(top, 'dev.log')), false);
  assert.equal(read(top, '.film', 'pages', 'pages-1-360.png'), 'png');
  assert.equal(read(top, '.notes', 'step-files.txt'), 'README.md\n');
  // A folder, such as a further repository, is left as it is and not counted.
  assert.equal(fs.existsSync(path.join(top, 'vendor', '.git')), true);
});

test('film pages puts back the permission bits that the app changed', () => {
  const top = checkout({ 'run.sh': 'echo 1\n', 'build.sh': 'echo 2\n' });
  // The developer changed run.sh before the run; build.sh is as committed.
  fs.writeFileSync(path.join(top, 'run.sh'), 'echo 3\n');
  fs.chmodSync(path.join(top, 'run.sh'), 0o644);
  fs.chmodSync(path.join(top, 'build.sh'), 0o644);
  const root = fresh('artifacts');
  const before = RESTORE.changes(GIT_ENV, top, root, true);
  fs.chmodSync(path.join(top, 'run.sh'), 0o755);
  fs.chmodSync(path.join(top, 'build.sh'), 0o755);
  assert.equal(RESTORE.putBack(GIT_ENV, top, root, before),
    'Restored 2 paths that the app changed: "build.sh", "run.sh".');
  assert.equal(fs.statSync(path.join(top, 'run.sh')).mode & 0o777, 0o644);
  assert.equal(fs.statSync(path.join(top, 'build.sh')).mode & 0o777, 0o644);
  assert.equal(read(top, 'run.sh'), 'echo 3\n');
});

test('film pages puts back a .gitignore first, so that git lists the other paths by it', () => {
  const kept = { '.env': 'KEY=1\n', 'shop.sqlite': 'orders' };
  const start = () => {
    const top = checkout({ '.gitignore': '.env\n*.sqlite\n' });
    for (const [name, text] of Object.entries(kept)) fs.writeFileSync(path.join(top, name), text);
    const root = fresh('artifacts');
    return { top, root, before: RESTORE.changes(GIT_ENV, top, root, true) };
  };
  // Without the lines of .env and the database, git lists both as new files.
  const lost = start();
  fs.writeFileSync(path.join(lost.top, '.gitignore'), 'log/\n');
  assert.equal(RESTORE.putBack(GIT_ENV, lost.top, lost.root, lost.before),
    'Restored 1 path that the app changed: ".gitignore".');
  // With a line for the folder of the app, git lists no file in it.
  const hidden = start();
  fs.appendFileSync(path.join(hidden.top, '.gitignore'), 'cache/\n');
  fs.mkdirSync(path.join(hidden.top, 'cache'));
  fs.writeFileSync(path.join(hidden.top, 'cache', 'pages.txt'), 'cached');
  assert.equal(RESTORE.putBack(GIT_ENV, hidden.top, hidden.root, hidden.before),
    'Restored 2 paths that the app changed: ".gitignore", "cache/pages.txt".');
  assert.equal(fs.existsSync(path.join(hidden.top, 'cache', 'pages.txt')), false);
  // A .gitignore that cannot be restored leaves the other paths as they are.
  const stuck = start();
  fs.writeFileSync(path.join(stuck.top, '.gitignore'), 'log/\n');
  stuck.before.set('.gitignore', { code: ' M', kind: 'file', id: '0'.repeat(40), mode: 0o644 });
  assert.equal(RESTORE.putBack(GIT_ENV, stuck.top, stuck.root, stuck.before),
    'Could not restore: ".gitignore", ".env", "shop.sqlite".');
  assert.equal(read(stuck.top, '.gitignore'), 'log/\n');
  for (const { top } of [lost, hidden, stuck]) {
    for (const [name, text] of Object.entries(kept)) assert.equal(read(top, name), text);
  }
  for (const { top } of [lost, hidden]) {
    assert.equal(read(top, '.gitignore'), '.env\n*.sqlite\n');
  }
});

test('film pages restores each path apart, and a path that it cannot restore keeps the ' +
  'content of the app', () => {
  const top = checkout({ 'README.md': 'The shop.\n' });
  fs.writeFileSync(path.join(top, 'notes.txt'), 'mine');
  const root = fresh('artifacts');
  const before = RESTORE.changes(GIT_ENV, top, root, true);
  // The object of notes.txt is gone from the store, so its write fails.
  before.set('notes.txt', { ...before.get('notes.txt'), id: '0'.repeat(40) });
  fs.writeFileSync(path.join(top, 'notes.txt'), 'the app');
  fs.writeFileSync(path.join(top, 'dev.log'), 'started');
  fs.appendFileSync(path.join(top, 'README.md'), 'Served.');
  assert.equal(RESTORE.putBack(GIT_ENV, top, root, before),
    'Restored 2 paths that the app changed: "README.md", "dev.log".\n' +
    'Could not restore: "notes.txt".');
  assert.equal(read(top, 'README.md'), 'The shop.\n');
  assert.equal(fs.existsSync(path.join(top, 'dev.log')), false);
  assert.equal(read(top, 'notes.txt'), 'the app');
  // With no checkout to read, it throws nothing and says so.
  fs.rmSync(path.join(top, '.git'), { recursive: true });
  assert.match(RESTORE.putBack(GIT_ENV, top, root, before),
    /^Could not restore the files that the app changed: /);
});

test('the type screenshot accepts the pictures of pages or of checks, and none of a scenario', () => {
  const w = work();
  const call = session(w);
  const folder = path.join(w.artifacts, 'shots');
  const shot = (...names) => {
    fs.rmSync(folder, { recursive: true, force: true });
    fs.mkdirSync(folder);
    return names.map((name) => {
      fs.writeFileSync(path.join(folder, name), 'png');
      return path.join(folder, name);
    });
  };
  const check = (...names) => call('check', 'screenshot', ...shot(...names));
  // A picture that was too large to store is missing, and a version of an earlier work item has
  // the pictures of several pages.
  for (const names of [['page-orders-360.png', 'page-orders-768.png', 'page-orders-1280.png'],
    ['page-orders-360.png'], ['pages-1-360.png', 'pages-2-360.png']]) {
    const passed = check(...names);
    assert.equal(passed.status, 0, passed.out + passed.err);
    assert.match(passed.err, /; 0 findings\./, names.join(' '));
  }
  const wide = check('page-orders-360.png', 'page-orders-768.png', 'page-orders-1024.png');
  assert.equal(wide.status, 0, wide.out);
  assert.match(wide.out, /Remove page-orders-1024\.png: film pages takes pictures 360, 768, 1280 px wide\./);
  const mixed = check('page-orders-360.png', 'ac-2-1.png');
  assert.equal(mixed.status, 0, mixed.out);
  assert.match(mixed.out, /Give the screenshot version the pictures of pages or of checks alone\./);
  const many = check(...[1, 2, 3, 4].flatMap((page) => PAGE_WIDTHS.map((width) =>
    `pages-${page}-${width}.png`)));
  assert.equal(many.status, 0, many.out);
  assert.match(many.out, /Give the screenshot version at most 10 pictures of pages\.\s+The version has 12\./);
  // The pictures of the locked checks need no script: at most the file limit, and no others.
  const taken = (count) => Array.from({ length: count }, (unused, at) => `ac-2-${at + 1}.png`);
  assert.match(check(...taken(SCREENSHOT_MOST_FILES)).err, /; 0 findings\./);
  assert.match(check(...taken(SCREENSHOT_MOST_FILES + 1)).out,
    /Give the screenshot version at most 10 pictures of checks\.\s+The version has 11\./);
  // The one film shows a scenario, so its pictures and a name of no form are refused.
  const scenario = check('scenario-1-step-1.png');
  assert.equal(scenario.status, 0, scenario.out);
  assert.match(scenario.out, /Remove scenario-1-step-1\.png from the files\./);
  assert.equal(check('pages-1.png').status, 0);
});

// laterSession returns a session of w that starts after a push: as qory does before each
// session, it writes the head, the newest commit that it pushed, as the start commit of the
// inputs.
// With run, the run of an earlier session, it is a later session of that run.
function laterSession(w, run) {
  const data = JSON.parse(read(w.inputs));
  const head = git(w.repo, w.env, 'rev-parse', 'HEAD');
  fs.writeFileSync(w.inputs, JSON.stringify({ ...data, qory: { ...data.qory,
    start_commits: [{ path: w.repo, commit: head }] } }));
  return session(w, run);
}

// openFinding writes open-findings.json of the inputs folder of w with one blocking finding of
// the review in the stage of the work item, as qory writes it before the session of the next
// round, and returns its path.
function openFinding(w) {
  const open = path.join(w.in, 'open-findings.json');
  fs.writeFileSync(open, JSON.stringify({ round: 1, findings: [{ id: 'f1', stage: 'st_6ns22c4pav',
    source: { kind: 'reviewer', name: 'code-reviewer' }, severity: 'blocking', state: 'open',
    quote: '"checkout.go": "OK"', point: 'The German label reads "OK", and the ticket asks for ' +
      '"Okay" there.', problem: 'The German file has the English word.',
    fix: 'Write "Okay" in the German file.', proof: 'failing input: locales/de.json line 2.',
    file: 'locales/de.json', line: 2, disputed: false, replies: [] }] }));
  return open;
}

const NO_COMMIT = 'Commit the change of the fast track: the commits since the base change no file.';
const versions = (w, type) => fs.readdirSync(path.join(w.store, type, 'main')).length;

test('the session of round 2 fixes an open finding as pass 2, and its report is made on the commit of the fix', () => {
  const w = work();
  const first = passes(w, TEXT_KIND, [['locales/en.json', EN('OK')],
    ['locales/de.json', DE('OK')]], 'Change the label "Go" to "OK"');
  // The review found a finding: qory starts the next session with open-findings.json, at the
  // commit that it pushed.
  const open = openFinding(w);
  const call = laterSession(w);
  const listed = call('findings', 'open', open);
  assert.equal(listed.status, 0, listed.out + listed.err);
  assert.match(listed.lines[0], /^Fix first: f1 \(blocking, from code-reviewer, locales\/de\.json:2\): /);
  const begun = begin(w, call, [open]);
  assert.equal(begun.status, 0, begun.out);
  assert.equal(begun.lines.at(-1), 'Run small-change as pass 2: start its agent, then run ' +
    'step end.');
  const written = changed(w, call, [['locales/de.json', DE('Okay')]]);
  const commit = commitChange(w, 'Write "Okay" in the German file');
  const ran = checks(w, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0],
    ['run lint', 0], ['run build', 0], ['freeze small-change', 0]]);
  // The proof reads the commits since the start commit of this session: the fix alone.
  assert.equal(ran[0][1].lines.at(-1), `Passed: 1 changed path prove "${TEXT_KIND}".`);
  assert.equal(call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  // submit asserts that report-build --fast and check build-report exit 0, and pushes.
  const { handoff, report: built } = submit(w, call);
  const sent = JSON.parse(fs.readFileSync(handoff, 'utf8'));
  // The steps are the done rows of the ledger, so the commit of round 1 is among them. It lies
  // before the start commit, and qory uses no step of a commit that the run did not make.
  assert.deepEqual(sent.steps, [{ commit: first.commit, step: 'small-change' },
    { commit, step: 'small-change' }]);
  assert.ok(fs.readFileSync(built, 'utf8').startsWith('# Build report: Fast track\n\nThe change ' +
    `is ${TEXT_KIND}, made on commit ${commit.slice(0, 12)}.\n`));
  assert.equal(versions(w, 'build-report'), 2);
  // qory's push step checks the same commits, with --base at the start of the session.
  const pushed = call('scope', '--plan', ...I(w), '--base', first.commit, '--artifacts', w.start);
  assert.equal(pushed.status, 0, pushed.out + pushed.err);
  const ready = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ready.status, 0, ready.out + ready.err);
});

test('a session of round 2 that fixes no finding ends its step as done, with no report and no verdict', () => {
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  const open = openFinding(w);
  const call = laterSession(w);
  assert.equal(begin(w, call, [open]).status, 0);
  // The developer finds the finding untrue, and changes no file.
  const written = report(w, 'software-developer', developerReport(w, ['none']));
  assert.equal(call('report', 'software-developer', written).status, 0);
  assert.equal(git(w.repo, w.env, 'status', '--porcelain', '--', ':/', ':!/.qory'), '');
  // prove is red with the line of a session with no commit, so the session runs no later call.
  const ran = checks(w, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0]]);
  assert.equal(ran[0][1].lines[0], NO_COMMIT);
  contains(section(WORKFLOW, 'The step'), 'When the first line of `prove` starts with ' +
    '"Commit the change of the fast track"');
  // With qory.branch_base, prove proves the change of the branch. With an open finding, that
  // line too leads to "A session with no commit", and the session runs no later call.
  const data = JSON.parse(read(w.inputs));
  data.qory.branch_base = { commit: w.startCommit,
    tree: git(w.repo, w.env, 'rev-parse', `${w.startCommit}^{tree}`) };
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  const proved = call('prove', ...I(w));
  assert.equal(proved.status, 0, proved.out + proved.err);
  assert.equal(proved.lines[0], 'The branch already has the change.');
  contains(section(WORKFLOW, 'The step'), 'In a step `fix:p<N>`, or with an open finding, ' +
    'when the first line of `prove` is "The branch already has the change.", do "A session ' +
    'with no commit"');
  const verdicts = logOf(w).filter((line) => line.startsWith('run verdict')).length;
  // "A session with no commit": with an open finding, the step ends as done.
  const ended = call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER);
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.deepEqual(newest(w, 'build-ledger', 'build-ledger.json').steps.map((row) =>
    [row.id, row.pass, row.state]), [['small-change', 1, 'done'], ['small-change', 2, 'done']]);
  // With an open finding, the change of the branch does not count for the report either.
  const built = call('report-build', '--fast', ...I(w));
  assert.equal(built.status, 1, built.out + built.err);
  assert.equal(built.lines[0], NO_COMMIT);
  // No submission: the session writes no output file and pushes no version of the report.
  const ready = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ready.status, 0, ready.out + ready.err);
  assert.equal(fs.existsSync(path.join(call.outbox, 'pull-request')), false);
  assert.equal(versions(w, 'build-report'), 1);
  assert.equal(logOf(w).filter((line) => line.startsWith('run verdict')).length, verdicts);
  assert.equal(fs.existsSync(path.join(w.artifacts, 'points.json')), false);
});

test('a later session with no commit and no open finding fails its step: the run changed nothing', () => {
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  // A member asked for a change that the work has already, so the notes of the step differ
  // and it runs again.
  writeNotes(w, [{ ...REQUEST, note: 'Keep "OK" on the button.' }]);
  const call = laterSession(w);
  const begun = begin(w, call);
  assert.equal(begun.status, 0, begun.out);
  assert.match(begun.lines.at(-1), /^Run small-change as pass 2: /);
  // The change is made already, so the developer changes no file.
  const written = report(w, 'software-developer', developerReport(w, ['none']));
  assert.equal(call('report', 'software-developer', written).status, 0);
  const ran = checks(w, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0]]);
  assert.equal(ran[0][1].lines[0], NO_COMMIT);
  failedEnd(w, call, written, 'the run changed nothing', { earlier: true, stops: true });
  assert.equal(versions(w, 'build-report'), 1);
});

test('a later session with no commit or open finding is done on the change of the branch', () => {
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  writeNotes(w, [{ ...REQUEST, note: 'Keep "OK" on the button.' }]);
  // qory gives branch_base, the commit where the work branch was cut.
  const data = JSON.parse(read(w.inputs));
  data.qory.branch_base = { commit: w.startCommit,
    tree: git(w.repo, w.env, 'rev-parse', `${w.startCommit}^{tree}`) };
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  const call = laterSession(w);
  assert.equal(begin(w, call).status, 0);
  const written = report(w, 'software-developer', developerReport(w, ['none']));
  assert.equal(call('report', 'software-developer', written).status, 0);
  // prove and freeze prove the change of the branch, and the step ends done.
  const ran = checks(w, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0], ['run lint', 0],
    ['run build', 0], ['freeze small-change', 0]]);
  assert.deepEqual(ran[0][1].lines, ['The branch already has the change.',
    `Passed: 2 changed paths prove "${TEXT_KIND}".`]);
  const ended = call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER);
  assert.equal(ended.status, 0, ended.out + ended.err);
  // The submission writes the report and the output file, and the end check passes.
  const { handoff } = submit(w, call);
  assert.equal(fs.existsSync(handoff), true);
  assert.equal(versions(w, 'build-report'), 2);
  const ready = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ready.status, 0, ready.out + ready.err);
});

// approve adds approved acceptance criteria with the given [check, text] rows to the work item
// of w: ac-1, ac-2 and so on.
function approve(w, ...rows) {
  const data = { summary: 'The button reads "OK".', criteria: rows.map(([check, text], at) =>
    ({ id: `ac-${at + 1}`, text: text || 'The button of the order page reads "OK".', check })) };
  for (const root of [w.artifacts, w.store, w.start]) {
    const folder = path.join(root, 'acceptance-criteria/main/v1');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'acceptance-criteria.json'), JSON.stringify(data));
    const index = JSON.parse(read(root, 'index.json'));
    index.artifacts.push({ type: 'acceptance-criteria', name: 'main', approved_version: 'av_c1',
      newest_version: 1, versions: [{ id: 'av_c1', number: 1, writer: { kind: 'run',
        run_id: 'run_0', workflow: 'analyze-request' }, at: T,
      files: [{ filename: 'acceptance-criteria.json' }] }] });
    fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index));
  }
}

// shop returns a work item whose app film pages starts, with approved criteria of rows, and
// whose changed files no screen rule matches.
function shop(...rows) {
  const w = work({ serve: ADDRESS });
  w.plugin = screenPlugin(false);
  w.preflight = PICTURES;
  approve(w, ...rows);
  // qory gives branch_base, the commit where the work branch was cut.
  const data = JSON.parse(read(w.inputs));
  data.qory.branch_base = { commit: w.startCommit,
    tree: git(w.repo, w.env, 'rev-parse', `${w.startCommit}^{tree}`) };
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  return w;
}

const DEMO = ['Demo: Order page'];
const due = (w, call, ...more) => {
  const got = call('film', 'pages', '--due', ...I(w), ...more);
  assert.equal(got.status, 0, got.out + got.err);
  return got.lines;
};
const PICTURED = 'Pages: none: the change has the pictures of ac-1.';
const NO_ADDRESS = 'Pages: none: no criterion and no report has the address of a page.';

// way returns the line of film pages --way at the start or the end of the session.
const way = (w, call, moment = 'start') => {
  const got = call('film', 'pages', '--way', moment, ...I(w));
  assert.equal(got.status, 0, got.out + got.err);
  assert.equal(got.lines.length, 1, got.out);
  return got.lines[0];
};
const rowsOf = (w) => newest(w, 'build-ledger', 'build-ledger.json').steps;

// alone does "The pictures alone" of the skill with the given files of step 1 of "The step",
// and returns the result of pictures.
function alone(w, call, ...more) {
  const begun = stepBegin(w, call, [...more, path.join(w.artifacts, '.reports/ledger.json')]);
  assert.equal(begun.status, 0, begun.out + begun.err);
  assert.match(begun.lines.at(-1), /^Run small-change as pass [0-9]+: /);
  const got = pictures(w, call);
  const ended = call('step', 'end', 'small-change', 'done', ...got.pushed);
  assert.equal(ended.status, 0, ended.out + ended.err);
  return got;
}

// states returns the state of each row of the matrix of a verification of HEAD.
function states(w) {
  const call = laterSession(w);
  const got = call('matrix', '--no-lock');
  assert.equal(got.status, 0, got.out + got.err);
  return JSON.parse(read(w.artifacts, 'verification.json')).matrix.map((row) => row.state);
}

// built builds the change of w in a first session, whose step ends with no picture, and returns
// the next session, of a later run, which has no draft of the report. With take, the session
// does "Pictures".
function built(w, pages = '/orders', take = false) {
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, LABELS, pages);
  if (take) assert.equal(pictures(w, call, written).film.lines.at(-1), 'Took no pictures of pages.');
  finish(w, call, written);
  assert.deepEqual(rowsOf(w).map((row) => row.pushed), [undefined]);
  fs.rmSync(path.join(w.artifacts, 'build-report.md'));
  return laterSession(w);
}

test('a changed file that no screen rule matches still gets the picture of a criterion', () => {
  const w = shop(DEMO);
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, LABELS, '/orders');
  const got = pictures(w, call, written);
  assert.deepEqual(got.due.lines, ['Picture due: ac-1.', DUE('/orders')]);
  assert.deepEqual(got.pushed, ['--pushed', 'screenshot/page-orders/1']);
  finish(w, call, written, got.pushed);
  assert.deepEqual(states(w), ['met']);
});

test('with the change there and nothing open, a session takes only the missing picture', () => {
  const w = shop(DEMO, ['Tests'], ['Person', 'The label is easy to read.']);
  const call = built(w);
  assert.equal(begin(w, call).status, 0);
  assert.deepEqual(due(w, call), ['Picture due: ac-1, ac-3.', DUE('/orders')]);
  const commit = git(w.repo, w.env, 'rev-parse', 'HEAD');
  assert.equal(alone(w, call).push.status, 0);
  // The new row has no agent and no report, and the version of the pictures at the commit.
  const row = rowsOf(w).at(-1);
  assert.deepEqual([row.state, row.commit, row.attempts, row.pushed], ['done', commit, [],
    [{ type: 'screenshot', name: 'page-orders', version: 1 }]]);
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD'), commit);
  // The report of the change of the branch lists the new picture.
  assert.ok(read(submit(w, call).report).includes(`\n${PICTURE('/orders')}\n`));
  const ready = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ready.status, 0, ready.out + ready.err);
  // With the picture at the head, the next session takes nothing again.
  const next = laterSession(w);
  assert.equal(begin(w, next).status, 0);
  assert.deepEqual(due(w, next), ['Pages: none: the change has the pictures of ac-1, ac-3.']);
  assert.deepEqual(Object.keys(pictures(w, next)), ['pushed', 'due']);
  // A change that no commit has yet needs a new picture.
  writeFile(w, 'locales/en.json', EN('Okay'));
  assert.equal(due(w, next)[0], 'Picture due: ac-1, ac-3.');
});

// unpictured writes open-findings.json as openFinding does, with the finding that the
// criterion ac-1 is not met for want of a picture, beside one of a reviewer of the report, and
// returns its path.
function unpictured(w) {
  const open = openFinding(w);
  const data = JSON.parse(read(open));
  const [first] = data.findings;
  delete first.file;
  delete first.line;
  data.findings = [{ ...first, source: { kind: 'check', name: 'report-tamper-reviewer' } },
    { ...first, id: 'f2', source: { kind: 'criterion', name: 'ac-1' },
      point: 'Acceptance criterion ac-1 is not met.', problem: 'No picture shows it.',
      proof: 'No picture shows it.' }];
  fs.writeFileSync(open, JSON.stringify(data));
  return open;
}

for (const [name, address, take, corrected] of [
  ['the only address answers 404, and the developer corrects it', '/gone', true, '/orders'],
  ['the address is right and "Pictures" was left out, and the developer changes nothing',
    '/orders', false, 'none'],
]) {
  test('after a run that took no due picture, a developer runs and the picture is taken: ' +
    `${name}`, () => {
    const w = shop(DEMO);
    built(w, address, take);
    const commit = git(w.repo, w.env, 'rev-parse', 'HEAD');
    const call = laterSession(w);
    const open = unpictured(w);
    assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
    assert.equal(call('resume').status, 0);
    assert.equal(way(w, call), 'Way: build');
    assert.equal(begin(w, call, [open]).status, 0);
    const written = report(w, 'software-developer', developerReport(w, ['none'], corrected));
    assert.equal(call('report', 'software-developer', written).status, 0);
    const got = pictures(w, call, written);
    assert.deepEqual(got.pushed, ['--pushed', 'screenshot/page-orders/1'], JSON.stringify(got));
    // "A session with no commit": the step ends done, with the picture.
    assert.equal(call('prove', ...I(w)).lines[0], 'The branch already has the change.');
    const ended = call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
      DEVELOPER, ...got.pushed);
    assert.equal(ended.status, 0, ended.out + ended.err);
    assert.equal(way(w, call, 'end'), 'Way: submission');
    assert.deepEqual([rowsOf(w).at(-1).commit, git(w.repo, w.env, 'rev-parse', 'HEAD')],
      [commit, commit]);
    assert.deepEqual(states(w), ['met']);
    // With the picture there, no later session starts a developer for it.
    fs.rmSync(open);
    const next = laterSession(w);
    assert.equal(qory(w, next, 'artifact', 'pull').status, 0);
    assert.equal(next('resume').status, 0);
    assert.equal(way(w, next), 'Way: report');
  });
}

test('with the change there and its criterion open for want of a picture, a session takes ' +
  'the picture and starts no developer', () => {
  const w = shop(DEMO);
  built(w);
  assert.deepEqual(states(w), ['not_met']);
  // The session of the change is an earlier one of the same run.
  const call = laterSession(w, rowsOf(w).at(-1).run);
  const open = unpictured(w);
  const data = JSON.parse(read(open));
  const [first] = data.findings;
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  // The two sources that the skill names are in the lines of findings open.
  const lines = call('findings', 'open', open).lines.filter((line) => /^Fix first/.test(line));
  assert.match(lines[0], /^Fix first: f1 \(blocking, from report-tamper-reviewer\): /);
  assert.match(lines[1], /^Fix first: f2 \(blocking, from criterion ac-1\): /);
  assert.deepEqual(due(w, call), ['Picture due: ac-1.', DUE('/orders')]);
  assert.equal(way(w, call), 'Way: pictures');
  // A further finding, also one that a person accepted, is left to build.
  const both = read(open);
  fs.writeFileSync(open, JSON.stringify({ ...data, findings: [...data.findings, { ...first,
    id: 'f3', source: { kind: 'reviewer', name: 'code-reviewer' }, state: 'accepted' }] }));
  assert.equal(way(w, call), 'Way: build');
  // A finding of a reviewer of the report beside no criterion of a picture is no picture.
  fs.writeFileSync(open, JSON.stringify({ ...data, findings: [data.findings[0]] }));
  assert.equal(way(w, call), 'Way: build');
  fs.writeFileSync(open, both);
  assert.equal(alone(w, call, open).push.status, 0);
  assert.equal(call('report-build', '--fast', ...I(w)).lines[0], NO_COMMIT);
  const ready = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ready.status, 0, ready.out + ready.err);
  assert.deepEqual(states(w), ['met']);
});

test('film pages --way start: build with no change or an open point, pictures, then report', () => {
  const w = shop(DEMO);
  const first = session(w);
  assert.equal(qory(w, first, 'artifact', 'pull').status, 0);
  assert.equal(first('resume').status, 0);
  assert.equal(way(w, first), 'Way: build');
  const call = built(w);
  const started = (next) => {
    assert.equal(qory(w, next, 'artifact', 'pull').status, 0);
    assert.equal(next('resume').status, 0);
    return way(w, next);
  };
  assert.equal(started(call), 'Way: pictures');
  alone(w, call);
  assert.equal(started(laterSession(w)), 'Way: report');
  // The commit of the change is not on the branch.
  const made = git(w.repo, w.env, 'rev-parse', 'HEAD');
  git(w.repo, w.env, 'reset', '-q', '--hard', w.startCommit);
  assert.equal(started(laterSession(w)), 'Way: build');
  git(w.repo, w.env, 'reset', '-q', '--hard', made);
  // An open point is left to build, also with the picture there.
  sorted(w, 1, OKAY);
  assert.equal(started(laterSession(w)), 'Way: build');
  // With no address of a page, a due picture cannot be taken, so nothing is left to do.
  const bare = shop(DEMO);
  const next = built(bare, 'none');
  assert.equal(qory(bare, next, 'artifact', 'pull').status, 0);
  assert.equal(next('resume').status, 0);
  assert.deepEqual(due(bare, next), [NO_ADDRESS]);
  assert.equal(way(bare, next), 'Way: report');
});

test('film pages --way end: pictures only when each step replayed and a picture is due', () => {
  const w = shop(DEMO);
  const call = built(w);
  const open = openFinding(w);
  assert.equal(begin(w, call, [open]).status, 0);
  const written = report(w, 'software-developer', developerReport(w, ['none']));
  assert.equal(call('report', 'software-developer', written).status, 0);
  assert.equal(call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  // This session ran the step, so it filmed or could not: it takes no second try.
  assert.equal(way(w, call, 'end'), 'Way: submission');
  // On the computer of a member, qory.session of inputs.json tells one session from the next.
  assert.equal(way(w, session(w, call.run, 1), 'end'), 'Way: submission');
  assert.equal(way(w, session(w, call.run, 2), 'end'), 'Way: pictures');
  // The next session has the same files, so the step replays and nothing filmed.
  const next = laterSession(w);
  assert.match(begin(w, next, [open]).lines.at(-1), /^Replay small-change from pass 2: /);
  assert.equal(way(w, next), 'Way: build');
  assert.equal(way(w, next, 'end'), 'Way: pictures');
  assert.equal(alone(w, next, open).push.status, 0);
  assert.equal(way(w, next, 'end'), 'Way: submission');
  // A replay with the picture there goes to the submission.
  const last = laterSession(w);
  assert.equal(begin(w, last, [open]).status, 0);
  assert.equal(way(w, last, 'end'), 'Way: submission');
});

test('film pages --due finds a changed screen file in another folder of the run', () => {
  const name = 'web-12-1a2b3c4d';
  const w = work({ change: `The label "Go" becomes "OK" in \`${name}: locales/en.json\`.` });
  inFolder(w, name);
  w.plugin = screenPlugin(true);
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  assert.deepEqual(due(w, call), ['Pages: none: no criterion needs a picture, and no screen ' +
    'file among 0 changed files.']);
  const written = changed(w, call, [[`.qory/change-requests/${name}/locales/en.json`, EN('OK')]],
    '/orders');
  const lines = ['Picture due: 1 changed screen file.', DUE('/orders')];
  assert.deepEqual(due(w, call, '--report', written), lines);
  // A commit of the change leaves it a change of the run.
  commitChange(w, 'Change the label', path.join(w.repo, '.qory/change-requests', name));
  assert.deepEqual(due(w, call, '--report', written), lines);
});

test('a step that changes nothing records the pictures that it pushed', () => {
  const w = shop(DEMO);
  const call = built(w);
  const open = openFinding(w);
  assert.equal(begin(w, call, [open]).status, 0);
  const written = report(w, 'software-developer', developerReport(w, ['none']));
  assert.equal(call('report', 'software-developer', written).status, 0);
  const got = pictures(w, call, written);
  assert.equal(call('prove', ...I(w)).lines[0], 'The branch already has the change.');
  assert.equal(call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER, ...got.pushed).status, 0);
  assert.deepEqual(states(w), ['met']);
});

test('a picture that fails leaves its criterion not met, and the step ends once', () => {
  const w = shop(DEMO);
  const call = built(w, '/broken');
  assert.equal(begin(w, call).status, 0);
  const got = alone(w, call);
  assert.equal(got.film.status, 1);
  assert.equal(got.push, undefined);
  assert.equal(rowsOf(w).at(-1).state, 'done');
  assert.deepEqual(states(w), ['not_met']);
});

test('an open finding on what the pictures show makes a session film again, once', () => {
  const w = shop(DEMO);
  const call = built(w);
  assert.equal(begin(w, call).status, 0);
  alone(w, call);
  const open = openFinding(w);
  const from = (source) => {
    const data = JSON.parse(read(open));
    data.findings[0].source = source;
    fs.writeFileSync(open, JSON.stringify(data));
  };
  const next = laterSession(w);
  // The finding of a review of the code, or on another criterion, leaves the pictures.
  for (const source of [{ kind: 'reviewer', name: 'code-reviewer' },
    { kind: 'criterion', name: 'ac-7' }]) {
    from(source);
    assert.deepEqual(due(w, next), [PICTURED], source.name);
    assert.equal(way(w, next), 'Way: build', source.name);
  }
  for (const source of [{ kind: 'criterion', name: 'ac-1' },
    { kind: 'reviewer', name: 'verification-reviewer' }]) {
    from(source);
    assert.deepEqual(due(w, next), ['Picture due: ac-1.', DUE('/orders')], source.name);
    // Only the finding on the criterion is one of the picture alone.
    assert.equal(way(w, next), `Way: ${source.kind === 'criterion' ? 'pictures' : 'build'}`);
  }
  assert.equal(begin(w, next, [open]).status, 0);
  const written = report(w, 'software-developer', developerReport(w, ['none'], '/orders/1'));
  assert.equal(next('report', 'software-developer', written).status, 0);
  const got = pictures(w, next, written);
  // The newest report of the change gives the first page.
  assert.deepEqual(got.due.lines, ['Picture due: ac-1.', DUE('/orders/1', '/orders')]);
  assert.deepEqual(got.pushed, ['--pushed', 'screenshot/page-orders-1/1', '--pushed',
    'screenshot/page-orders/2']);
  assert.equal(next('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER, ...got.pushed).status, 0);
  // The pictures of this run count until Verify judges them.
  assert.equal(due(w, next)[0], PICTURED);
  assert.deepEqual(states(w), ['met']);
});

test('film pages --due lists only pages of the app, and an error page is no picture', () => {
  // Each criterion has an address that is no page of the app, or a / that is no address.
  const w = shop(['Demo: Order page', 'The page shows "3 / 4 done" and links to /../../x\\y.'],
    ['Demo: Settings page', 'The page /settings shows "OK".']);
  const call = built(w, '/gone, /orders');
  assert.equal(begin(w, call).status, 0);
  assert.deepEqual(due(w, call), ['Picture due: ac-1, ac-2.', DUE('/settings', '/gone', '/orders')]);
  const got = alone(w, call);
  assert.equal(got.film.lines[0], 'Check "/gone" against the app: it answered 404.');
  assert.deepEqual(fs.readdirSync(path.join(w.store, 'screenshot')), ['page-orders',
    'page-settings']);
  // A / that is the whole title is the first page of the app.
  const home = shop(['Demo: /']);
  const first = session(home);
  assert.equal(begin(home, first).status, 0);
  assert.deepEqual(due(home, first), ['Picture due: ac-1.', DUE('/')]);
});

test('the pages of the criteria come before the added pages, with no limit', () => {
  // The address in the criterion comes first, then the pages of the change, then of a point.
  const w = shop(DEMO, ['Demo: Settings page', 'The page `/settings` shows "OK".']);
  const call = built(w, '/orders');
  const commit = git(w.repo, w.env, 'rev-parse', 'HEAD');
  sorted(w, 1, OKAY);
  assert.equal(begin(w, call).status, 0);
  const feedback = path.join(w.artifacts, 'feedback/main/v1/feedback.json');
  assert.equal(call('step', 'begin', 'fix:p1', 'implement-fast-track', ...I(w), feedback).status, 0);
  const written = report(w, 'software-developer', developerReport(w, ['none'],
    '/help, /about, /orders'));
  assert.deepEqual(due(w, call, '--report', written), ['Picture due: ac-1, ac-2.',
    DUE('/settings', '/orders', '/help', '/about')]);
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD'), commit);
});

test('film pages --due with no criterion that a picture shows, and with no address', () => {
  const none = work({ serve: ADDRESS });
  none.preflight = PICTURES;
  const first = built(none, '/orders, /settings');
  assert.equal(begin(none, first).status, 0);
  assert.deepEqual(due(none, first), ['Pages: none: no criterion needs a picture, and no ' +
    'screen rule matches 2 changed files.']);
  const tests = shop(['Tests']);
  const second = session(tests);
  assert.equal(begin(tests, second).status, 0);
  assert.deepEqual(due(tests, second), ['Pages: none: no criterion needs a picture, and no ' +
    'screen file among 0 changed files.']);
  const named = shop(DEMO);
  const third = session(named);
  assert.equal(begin(named, third).status, 0);
  assert.deepEqual(due(named, third), [NO_ADDRESS]);
  // A changed screen file needs an address too.
  named.plugin = screenPlugin(true);
  approve(named, ['Tests']);
  assert.equal(third('film', 'pages', '--due').status, 2);
  assert.equal(third('film', 'pages', '--due', '/orders', ...I(named)).status, 2);
  assert.equal(third('film', 'pages', '--way', ...I(named)).status, 2);
  assert.equal(third('film', 'pages', '--way', 'later', ...I(named)).status, 2);
  // The standard track has no --way. scripts/implement-plan.test.js has its --due.
  const standard = work({ track: 'standard' });
  const got = session(standard)('film', 'pages', '--way', 'start', ...I(standard));
  assert.equal(got.status, 3, got.out + got.err);
});

// The point that analyze-feedback sorts from the note of Request changes, in its first version.
const OKAY = { sources: [{ kind: 'note', id: REQUEST.id, at: REQUEST.at, by: 'Sam Example',
  text: REQUEST.note }], points: [{ id: 'p1', source: REQUEST.id,
  quote: REQUEST.note, sort: 'fix', change: 'The button reads "Okay".',
  reply: 'The run writes "Okay" on the button.' }] };

// fixPoint does "A point of feedback" for the point id in the feedback version number: step
// begin, the developer's change of each [path, text] of files with the reply, the commit, the
// four checks and step end done. With no files, the developer changes nothing and the session
// makes no commit. It returns the commit, the head after the step.
function fixPoint(w, call, id, number, files, reply) {
  const feedback = path.join(w.artifacts, 'feedback/main', `v${number}`, 'feedback.json');
  const begun = call('step', 'begin', `fix:${id}`, 'implement-fast-track', ...I(w), feedback);
  assert.equal(begun.status, 0, begun.out + begun.err);
  assert.match(begun.lines.at(-1), new RegExp(`^Run fix:${id} as pass 1: `));
  for (const [name, text] of files) writeFile(w, name, text);
  const written = report(w, 'software-developer', developerReport(w, files.map((one) => one[0]))
    .replace('\n\nLeft out: none', `\nReply: fixed: ${reply}\n\nLeft out: none`));
  const reported = call('report', 'software-developer', written);
  assert.equal(reported.status, 0, reported.out + reported.err);
  if (files.length) commitChange(w, reply);
  const ran = checks(w, call, `fix:${id}`);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0],
    ['run lint', 0], ['run build', 0], [`freeze fix:${id}`, 0]]);
  const ended = call('step', 'end', `fix:${id}`, 'done', '--report', written, '--attempt',
    DEVELOPER);
  assert.equal(ended.status, 0, ended.out + ended.err);
  return git(w.repo, w.env, 'rev-parse', 'HEAD');
}

test('after Request changes at Verify\'s gate, the next session builds the point as its step fix:p1', () => {
  const w = work();
  const first = passes(w, TEXT_KIND, [['locales/en.json', EN('OK')],
    ['locales/de.json', DE('OK')]], 'Change the label "Go" to "OK"');
  // A member asks for a change at Verify's gate. Qory Apiary returns the work item to Build,
  // and analyze-feedback sorts the note into a point before this session. qory writes no
  // open-findings.json: no review found anything.
  writeNotes(w, [REQUEST, RETURN]);
  sorted(w, 1, OKAY);
  const call = laterSession(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  // The session takes the open point, with the words of the person. The change of the
  // proposal is built, so it begins no step small-change: the point is the step.
  const points = takePoints(w, call);
  assert.deepEqual(points, ['Fix first: p1: The button reads "Okay".',
    'Words of p1: Write \'Okay\' on the button, not \'OK\'']);
  assert.equal(way(w, call), 'Way: build');
  const commit = fixPoint(w, call, 'p1', 1, [['locales/en.json', EN('Okay')],
    ['locales/de.json', DE('Okay')]], 'The button reads "Okay".');
  // The row of the point has its reply, which the build report of the standard track lists.
  const ledger = newest(w, 'build-ledger', 'build-ledger.json').steps;
  assert.deepEqual(ledger.map((row) => [row.id, row.pass, row.state]),
    [['small-change', 1, 'done'], ['fix:p1', 1, 'done']]);
  assert.deepEqual(ledger[1].reply, { kind: 'fixed', reason: 'The button reads "Okay".' });
  // The submission writer gets the point too, and states the change that met it.
  contains(section(WORKFLOW, 'The submission'), 'the path of the proposal, the lines that ' +
    '`left-out` printed, unchanged, or none when it failed, and each point of feedback of step 4 of "The order of the run", as its two lines, unchanged.');
  const fast = section(skill('writing-submissions'), 'The fast track');
  contains(fast, 'When the session also passes you points of feedback of members, that item ' +
    'states the whole change from the base, with its final values: the exact change of ' +
    '`## Track` as the points changed it');
  contains(fast, 'It lists the files of the `report` of every `done` row `small-change` and ' +
    '`fix:p<N>` of the ledger after its newest `done` row `revert` that qory pushed, not only ' +
    'of the newest: a revert takes back the change of each row before it. A `done` row ' +
    '`revert` whose `commit` differs from its `base` while the head of the checkout is still ' +
    'that `base` is one that qory did not push, and it takes back nothing.');
  assert.doesNotMatch(oneLine(fast), /the newest `report` of the row/);
  const { handoff, report: built } = submit(w, call);
  assert.deepEqual(JSON.parse(fs.readFileSync(handoff, 'utf8')).steps,
    [{ commit: first.commit, step: 'small-change' }, { commit, step: 'fix:p1' }]);
  // qory's push checks the commits of the session against the kind, as for the step
  // small-change.
  const pushed = call('scope', '--plan', ...I(w), '--base', first.commit, '--artifacts', w.start);
  assert.equal(pushed.status, 0, pushed.out + pushed.err);
  assert.ok(fs.readFileSync(built, 'utf8').startsWith('# Build report: Fast track\n\nThe change ' +
    `is ${TEXT_KIND}, made on commit ${commit.slice(0, 12)}.\n`));
  assert.equal(versions(w, 'build-report'), 2);
  const ready = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ready.status, 0, ready.out + ready.err);
  // After the pull of the next session, the done row closes the point: feedback points lists
  // it no more.
  const next = laterSession(w);
  assert.equal(qory(w, next, 'artifact', 'pull', 'build-ledger').status, 0);
  assert.equal(next('resume').status, 0);
  const closed = next('feedback', 'points');
  assert.equal(closed.status, 0, closed.out + closed.err);
  assert.deepEqual(closed.lines, ['Open points: 0 to fix; 0 groups of criterion changes.']);
  // So the same note again, a move back with no note, and a note that sorts into no point,
  // such as a thanks, end the session at once: the change and the point are built. The
  // session starts no agent, begins no step and pushes nothing, and its end check passes.
  assert.equal(way(w, next), 'Way: report');
  const stepsBefore = newest(w, 'build-ledger', 'build-ledger.json').steps.length;
  const reportsBefore = versions(w, 'build-report');
  const quiet = next('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(quiet.status, 0, quiet.out + quiet.err);
  assert.equal(newest(w, 'build-ledger', 'build-ledger.json').steps.length, stepsBefore);
  assert.equal(versions(w, 'build-report'), reportsBefore);
  // A point of an answer is open with no new note, and is the next step.
  const answer = { kind: 'answer', id: 'an_1', at: '2026-11-30T12:00:00Z', by: 'Sam Example',
    text: 'Write "Okay!" on the button.' };
  sorted(w, 2, { sources: [...OKAY.sources, answer], points: [...OKAY.points, { id: 'p2',
    source: 'an_1', quote: answer.text, sort: 'fix', change: 'The button reads "Okay!".' }] });
  assert.equal(qory(w, next, 'artifact', 'pull').status, 0);
  const open = takePoints(w, next);
  assert.deepEqual(open.map((line) => line.split(': ')[0]), ['Fix first', 'Words of p2']);
  assert.equal(open[0], 'Fix first: p2: The button reads "Okay!".');
  assert.equal(way(w, next), 'Way: build');
  fixPoint(w, next, 'p2', 2, [['locales/en.json', EN('Okay!')],
    ['locales/de.json', DE('Okay!')]], 'The button reads "Okay!".');
  assert.deepEqual(newest(w, 'build-ledger', 'build-ledger.json').steps.map((row) =>
    [row.id, row.state]), [['small-change', 'done'], ['fix:p1', 'done'], ['fix:p2', 'done']]);
});

// Catches: on the fast track, a point that no way can build ends the run as a failure, or the
// next round tries it again.
test('a point that cannot be built stops for a person after the review of the others', () => {
  contains(section(WORKFLOW, 'The order of the run'), 'When this session ended or replayed no ' +
    'step as done, do only "The end".');
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  writeNotes(w, [REQUEST, RETURN]);
  sorted(w, 1, { sources: OKAY.sources, points: [{ ...OKAY.points[0], id: 'p1',
    change: 'The button has the logo.' }, { ...OKAY.points[0], id: 'p2' }] });
  const call = laterSession(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  const TEXT = '"Show the logo" can\'t be built: a label has only text.';
  assert.equal(call('step', 'begin', 'fix:p1', 'implement-fast-track', ...I(w),
    path.join(w.artifacts, 'feedback/main/v1/feedback.json')).status, 0);
  // The file is the one that the skill names, so that step end takes it.
  const stop = path.join(w.artifacts, /Write to `<folder>\/([^`]+)`/.exec(section(
    read(SOFTWARE, 'skills/running-a-software-workflow/SKILL.md'),
    'A part that cannot be built'))[1]);
  fs.mkdirSync(path.dirname(stop), { recursive: true });
  fs.writeFileSync(stop, `Blocked: cannot be built: ${TEXT}\n`);
  const ended = call('step', 'end', 'fix:p1', 'failed', '--report', stop, '--attempt', DEVELOPER);
  assert.equal(ended.status, 0, ended.out + ended.err);
  fixPoint(w, call, 'p2', 1, [['locales/en.json', EN('Okay')], ['locales/de.json', DE('Okay')]],
    'The button reads "Okay".');
  assert.ok(fs.readFileSync(submit(w, call).report, 'utf8')
    .startsWith('# Build report: Fast track\n'));
  // The next session of the run has nothing left to build, and the review records the stop.
  assert.equal(qory(w, call, 'artifact', 'pull', 'build-ledger').status, 0);
  assert.deepEqual(call('feedback', 'points').lines,
    ['Open points: 0 to fix; 0 groups of criterion changes.']);
  assert.equal(way(w, call), 'Way: report');
  const again = call('resume').lines;
  assert.deepEqual(again.slice(0, 2), ['Cannot be built: fix:p1', `  ${TEXT}`]);
  const reports = fresh('reports');
  fs.writeFileSync(path.join(reports, 'code-reviewer.json'),
    '{"reviewer": "code-reviewer", "findings": []}');
  call.env.QORY_SESSION = String(Number(call.env.QORY_SESSION || 1) + 1);
  const stopped = call('cannot-build', ...I(w), reports, '--reviewers', 'code-reviewer');
  assert.deepEqual(stopped.lines.slice(0, 1), [TEXT], stopped.out + stopped.err);
  assert.match(stopped.lines.at(-1), /^Stopped: /);
});

// The line of ## Left out for a point outside the fast track, as lib/report-build.cjs writes it.
const NOT_BUILT = (request) => `- Not built: ${request}, because the Fast track is only for ` +
  `${TEXT_KIND}.`;

// newOutside compares the count of points outside the fast track that the report would list
// with the count of lines "- Not built: " in the newest build report: two points with the same
// line count as two, and after a revert the newest report, of the Standard track, has none.
test('newOutside counts the points outside the fast track against the lines of the newest ' +
  'report', () => {
  const { LIBRARY } = require(path.join(CORE, 'skills/running-a-workflow/lib/registry.cjs'));
  const lib = { ...LIBRARY, ...require(path.join(SOFTWARE,
    'skills/running-a-software-workflow/lib/documents.cjs'))(LIBRARY) };
  const { newOutside } = require(path.join(SOFTWARE,
    'skills/running-a-software-workflow/lib/report-build.cjs'))(lib);
  const twice = { change: 'Make the button send the order twice.' };
  const fast = (count) => `# Build report: Fast track\n\n## Left out\n\n${
    Array(count).fill(NOT_BUILT('Make the button send the order twice')).join('\n')}\n`;
  const standard = '## Summary\n\n**1 of 1 step** done. **1 of 1 acceptance check** green.\n';
  assert.equal(newOutside({ outside: [twice], previous: null }), true);
  assert.equal(newOutside({ outside: [twice], previous: fast(1) }), false);
  // A second point with the same line is new.
  assert.equal(newOutside({ outside: [twice, twice], previous: fast(1) }), true);
  assert.equal(newOutside({ outside: [twice, twice], previous: fast(2) }), false);
  // After a revert, the newest report is of the Standard track: one more point is new.
  assert.equal(newOutside({ outside: [twice], previous: standard }), true);
  assert.equal(newOutside({ outside: [], previous: fast(1) }), false);
});

test('a point outside the fast track is not built, and the short build report lists it under Left out', () => {
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  // The note asks for a fix of the kind and for a change of what the product does, which
  // analyze-feedback sorted as a point outside the fast track before the member picked another
  // round.
  writeNotes(w, [REQUEST, RETURN]);
  sorted(w, 1, { sources: OKAY.sources, points: [...OKAY.points, { id: 'p2',
    source: REQUEST.id, quote: REQUEST.note, sort: 'outside',
    change: 'Make the button send the order twice.' }] });
  const call = laterSession(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  // feedback points lists the fix only: no step builds a point outside the fast track.
  const points = takePoints(w, call);
  assert.deepEqual(points.map((line) => line.split(': ')[0]), ['Fix first', 'Words of p1']);
  fixPoint(w, call, 'p1', 1, [['locales/en.json', EN('Okay')], ['locales/de.json', DE('Okay')]],
    'The button reads "Okay".');
  const { report } = submit(w, call);
  const left = fs.readFileSync(report, 'utf8').split('\n## Left out\n\n')[1];
  assert.equal(left, `${NOT_BUILT('Make the button send the order twice')}\n`);
});

// A note whose only request is outside the fast track: analyze-feedback sorted it as a point of
// the sort outside, and the member picked another round. The session has no point to build,
// and pushes the short build report with the request under Left out, with no agent.
test('a note whose only request is outside the fast track gets its line under Left out', () => {
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  const ASK = { ...REQUEST, note: 'Make the button send the order twice.' };
  writeNotes(w, [ASK, RETURN]);
  sorted(w, 1, { sources: [{ kind: 'note', id: ASK.id, at: ASK.at, by: 'Sam Example',
    text: ASK.note }], points: [{ id: 'p1', source: ASK.id, quote: ASK.note, sort: 'outside',
    change: 'Make the button send the order twice.' }] });
  const call = laterSession(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  const points = takePoints(w, call);
  assert.deepEqual(points, []);
  assert.equal(way(w, call), 'Way: report');
  // Steps 2 to 4 of "The submission", with no agent: no submission writer writes its text.
  fs.rmSync(path.join(w.artifacts, '.reports', 'submission.md'));
  // An output file of an earlier session is gone: qory sends no change of this session.
  const earlier = path.join(call.outbox, 'pull-request', 'pull-request.json');
  fs.mkdirSync(path.dirname(earlier), { recursive: true });
  fs.writeFileSync(earlier, '{}\n');
  const built = call('report-build', '--fast', ...I(w));
  assert.equal(built.status, 0, built.out + built.err);
  assert.equal(fs.existsSync(earlier), false);
  const file = path.join(w.artifacts, 'build-report.md');
  const checked = call('check', 'build-report', ...I(w), file);
  assert.equal(checked.status, 0, checked.out + checked.err);
  assert.equal(qory(w, call, 'artifact', 'push', 'build-report', file).status, 0);
  assert.equal(versions(w, 'build-report'), 2);
  const left = read(file).split('\n## Left out\n\n')[1];
  assert.equal(left, `${NOT_BUILT('Make the button send the order twice')}\n`);
  const ready = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ready.status, 0, ready.out + ready.err);
  // The next session with the same feedback writes no report: the newest one has the line.
  // The pull of the stub fills the folder of a type only when the call names it.
  const next = laterSession(w);
  assert.equal(qory(w, next, 'artifact', 'pull', 'build-report').status, 0);
  const again = next('report-build', '--fast', ...I(w));
  assert.equal(again.status, 1, again.out + again.err);
  assert.equal(again.lines[0], NO_COMMIT);
  assert.equal(versions(w, 'build-report'), 2);
});

test('a point that the code already meets ends its step done with no commit, and the session pushes no report', () => {
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  writeNotes(w, [REQUEST, RETURN]);
  sorted(w, 1, { ...OKAY, points: [{ ...OKAY.points[0], change: 'The button reads "OK".' }] });
  // qory gives branch_base, the commit where the work branch was cut: the branch has the
  // change of round 1 since it.
  const data = JSON.parse(read(w.inputs));
  data.qory.branch_base = { commit: w.startCommit,
    tree: git(w.repo, w.env, 'rev-parse', `${w.startCommit}^{tree}`) };
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  const call = laterSession(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  const begun = call('step', 'begin', 'fix:p1', 'implement-fast-track', ...I(w),
    path.join(w.artifacts, 'feedback/main/v1/feedback.json'));
  assert.match(begun.lines.at(-1), /^Run fix:p1 as pass 1: /);
  // The developer changes no file and replies to the point.
  const written = report(w, 'software-developer', developerReport(w, [])
    .replace('Files:\n\n', 'Files:\n- none\n\n')
    .replace('\n\nLeft out: none', '\nReply: fixed: The button already reads "OK".\n\n' +
      'Left out: none'));
  const reported = call('report', 'software-developer', written);
  assert.equal(reported.status, 0, reported.out + reported.err);
  // prove finds no commit of the session and proves the change of round 1; in a step
  // fix:p<N>, "A session with no commit" ends the step done.
  const proved = call('prove', ...I(w));
  assert.equal(proved.status, 0, proved.out);
  assert.equal(proved.lines[0], 'The branch already has the change.');
  contains(section(WORKFLOW, 'A session with no commit'), 'In a step `fix:p<N>`, run ' +
    '`step end <step> done --report <file>`');
  const ended = call('step', 'end', 'fix:p1', 'done', '--report', written, '--attempt',
    DEVELOPER);
  assert.equal(ended.status, 0, ended.out + ended.err);
  // The submission finds no commit either: the change of round 1 does not count in a step
  // fix:p<N>, so the session writes no report and ends.
  const built = call('report-build', '--fast', ...I(w));
  assert.equal(built.status, 1, built.out);
  assert.equal(built.lines[0], NO_COMMIT);
  assert.equal(versions(w, 'build-report'), 1);
  const ready = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ready.status, 0, ready.out + ready.err);
  // The point is closed for the next session.
  const next = laterSession(w);
  assert.equal(qory(w, next, 'artifact', 'pull', 'build-ledger').status, 0);
  assert.deepEqual(takePoints(w, next), []);
});

test('a point whose change is not of the kind goes to a member from its step fix:p<N>', () => {
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  writeNotes(w, [REQUEST, RETURN]);
  sorted(w, 1, OKAY);
  const call = laterSession(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  const begun = call('step', 'begin', 'fix:p1', 'implement-fast-track', ...I(w),
    path.join(w.artifacts, 'feedback/main/v1/feedback.json'));
  assert.match(begun.lines.at(-1), /^Run fix:p1 as pass 1: /);
  // The developer also changes a code file, which is no text that the product shows.
  const files = [['locales/en.json', EN('Okay')], ['src/orders.js', "exports.label = 'Okay';\n"]];
  for (const [name, text] of files) writeFile(w, name, text);
  const written = report(w, 'software-developer', developerReport(w, files.map((one) => one[0]))
    .replace('\n\nLeft out: none', '\nReply: fixed: The button reads "Okay".\n\nLeft out: none'));
  assert.equal(call('report', 'software-developer', written).status, 0);
  commitChange(w, 'Write "Okay"');
  const ran = checks(w, call, 'fix:p1');
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 1]]);
  assert.equal(call('step', 'end', 'fix:p1', 'failed', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  const text = escalated(w, call, { text: KIND_TEXT(TEXT_KIND, '1 of its changes is') });
  assert.match(text, /\n- .*"src\/orders\.js" matches no file pattern of that kind/);
});

test('the triager report of a point outside the fast track passes its check with the draft', () => {
  const w = work();
  const call = session(w);
  const written = report(w, 'feedback-triager', `What you read:\n- ${w.inputs}\n- ` +
    `${w.proposal}\n\nFiles:\n- feedback.json\n\nPoints:\n- fix: 1\n- question: 0\n\n` +
    'What only a person can settle:\n- none\n\nDecided:\n- none\n\nLeft out:\n- gd_3: the ' +
    'button would then send each order twice.\n\nBlocked: outside the fast track: "Make the ' +
    'button send the order twice" is not a text that the product shows: the button would ' +
    'then send each order twice.\nblocked\n');
  const reported = call('report', 'feedback-triager', written);
  assert.equal(reported.status, 0, reported.out + reported.err);
});

test('step begin fails when work-item show fails, and when a note of a member has no id', () => {
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  const { id, ...noId } = REQUEST;
  assert.equal(id, 'gd_request1');
  writeNotes(w, [noId]);
  const call = laterSession(w);
  const begun = begin(w, call);
  assert.equal(begun.status, 3, begun.out);
  assert.equal(begun.lines[0], 'Start no agent: step begin could not read the notes of the ' +
    'work item.');
  assert.match(begun.lines[1], /work-item show printed a note with no id\.$/);
  fs.writeFileSync(w.workItem, '{}');
  const none = stepBegin(w, call);
  assert.equal(none.status, 3, none.out);
  assert.match(none.lines[1], /work-item show printed no list notes\.$/);
  // Neither call started a row.
  assert.deepEqual(newest(w, 'build-ledger', 'build-ledger.json').steps.map((row) => row.pass),
    [1]);
});

test('a note that asks for more than the kind fails the step before any change, with a cause for the member', () => {
  const w = work();
  const first = passes(w, TEXT_KIND, [['locales/en.json', EN('OK')],
    ['locales/de.json', DE('OK')]], 'Change the label "Go" to "OK"');
  // The note asks for a change of code, which is no text that the product shows.
  writeNotes(w, [{ ...REQUEST, note: 'Also make the button open the order in a new tab.' },
    RETURN]);
  const call = laterSession(w);
  const begun = begin(w, call);
  assert.match(begun.lines.at(-1), /^Run small-change as pass 2: /);
  // The developer changes no file and stops with the line that the skill reads.
  const written = report(w, 'software-developer', 'What you read:\n- proposal.md\n\nBlocked: ' +
    'the note asks for more than the Fast track: the button opens the order in a new tab, ' +
    'which is a change of code.\nblocked\n');
  const reported = call('report', 'software-developer', written);
  assert.equal(reported.status, 0, reported.out + reported.err);
  assert.equal(git(w.repo, w.env, 'status', '--porcelain', '--', '.', ':!.qory'), '');
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD'), first.commit);
  contains(section(WORKFLOW, 'The step'), 'ends the step as "A step that fails" lists');
  // The point of this cause has no fix: the buttons of the escalation are the steps.
  failedEnd(w, call, written, 'your note asks for more than the Fast track allows',
    { earlier: true });
  assert.equal(versions(w, 'build-report'), 1);
});

// blockedEnd does the end of a session whose developer stopped with a line on a criterion:
// report records the report and exits 0, and step end fails the step. The fast track has no
// criteria to change, so the run ends as "Failures" lists: the session writes its point, and
// the first end check passes and runs the verdict escalate once.
function blockedEnd(w, call, step) {
  const written = report(w, 'software-developer', 'What you read:\n- proposal.md\n\nBlocked: ' +
    'needs a change to criterion ac-1: the button opens the order in a new tab.\nblocked\n');
  const reported = call('report', 'software-developer', written);
  assert.equal(reported.status, 0, reported.out + reported.err);
  const failed = call('step', 'end', step, 'failed', '--report', written, '--attempt',
    DEVELOPER);
  assert.equal(failed.status, 0, failed.out + failed.err);
  // The session pulls the ledger that step end pushed.
  assert.equal(qory(w, call, 'artifact', 'pull', 'build-ledger').status, 0);
  const verdicts = () => logOf(w).filter((one) => one.startsWith('run verdict'));
  const before = verdicts().length;
  const points = path.join(w.artifacts, 'points.json');
  fs.writeFileSync(points, JSON.stringify([{ text: 'The change did not finish: the button ' +
    'needs a change to its criterion.', action: 'run_again' }]));
  const checked = call('check', 'points', points);
  assert.equal(checked.status, 0, checked.out + checked.err);
  const ended = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.ok(!(ended.out + ended.err).includes('Add an answer point'), ended.out);
  assert.deepEqual(verdicts().slice(before), [`run verdict escalate --points ${points}`]);
}

test('a criterion line in the step small-change ends the run as Failures lists', () => {
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  writeNotes(w, [{ ...REQUEST, note: 'Also make the button open the order in a new tab.' },
    RETURN]);
  const call = laterSession(w);
  begin(w, call);
  blockedEnd(w, call, 'small-change');
});

// The line of an answer that the developer cannot follow ends the step failed: the run asks
// the question again, as "A blocked answer" of running-a-software-workflow lists.
const ANSWER_LINE = 'What you read:\n- proposal.md\n\nBlocked: needs a change to the answer of ' +
  'q2: the shop opens each order in the same tab.\nblocked\n';

test('an answer line in the step small-change ends the step failed and asks anew', () => {
  contains(section(WORKFLOW, 'The step'), 'One that starts with `Blocked: needs a change to ' +
    'the answer of` ends the run as "A blocked answer" of `running-a-software-workflow` ' +
    'lists, with `step end <step> failed --report <file>` as its step 1.');
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  writeNotes(w, [{ ...REQUEST, note: 'Also make the button open the order in a new tab.' },
    RETURN]);
  const call = laterSession(w);
  begin(w, call);
  const written = report(w, 'software-developer', ANSWER_LINE);
  const reported = call('report', 'software-developer', written);
  assert.equal(reported.status, 0, reported.out + reported.err);
  const ended = call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER);
  assert.equal(ended.status, 0, ended.out + ended.err);
});

test('a criterion line in a step fix:p<N> of the fast track ends the run the same way', () => {
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  writeNotes(w, [REQUEST, RETURN]);
  sorted(w, 1, OKAY);
  const call = laterSession(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  const begun = call('step', 'begin', 'fix:p1', 'implement-fast-track', ...I(w),
    path.join(w.artifacts, 'feedback/main/v1/feedback.json'));
  assert.equal(begun.status, 0, begun.out + begun.err);
  blockedEnd(w, call, 'fix:p1');
});

test('after a replay in a later session with no commit, the submission writes no report', () => {
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  // The same files as in the first session: the step replays, and the session goes on with
  // "The submission".
  const call = laterSession(w);
  const begun = begin(w, call);
  assert.equal(begun.status, 0, begun.out);
  assert.match(begun.lines.at(-1), /^Replay small-change from pass 1: /);
  const built = call('report-build', '--fast', ...I(w));
  assert.equal(built.status, 1, built.out);
  assert.equal(built.lines[0], NO_COMMIT);
  assert.equal(built.lines.at(-1), 'Wrote no file: the proof of the kind has 1 finding.');
  // The skill ends such a session with no report and no point.
  const text = section(WORKFLOW, 'The submission');
  contains(text, 'When the first line starts with "Commit the change of the fast track", write ' +
    'no report, and do "The end"');
  assert.equal(fs.existsSync(path.join(call.outbox, 'pull-request')), false);
  assert.equal(versions(w, 'build-report'), 1);
  const ready = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ready.status, 0, ready.out + ready.err);
});

test('on the standard track the same session gets no short report', () => {
  // After a switch to the standard track, track of the inputs is standard, and ## Track of the
  // approved proposal still has the fast track.
  const w = work({ track: 'standard' });
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  changed(w, call, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]]);
  commitChange(w, 'Change the label "Go" to "OK"');
  const proved = call('prove', ...I(w));
  assert.equal(proved.status, 0, proved.out);
  assert.equal(proved.lines.at(-1), 'Proved nothing: the run is on the standard track.');
  // The standard track has no step small-change, so freeze judges nothing.
  const frozen = call('freeze', 'small-change', ...I(w));
  assert.equal(frozen.status, 2, frozen.out + frozen.err);
  assert.equal(frozen.err.split('\n')[0], 'Give freeze small-change only on the fast track.');
});

// ---- The review session of the fast track -------------------------------------------------

const REVIEW = skill('workflow-review-fast-track');

test('the review skill starts only code-reviewer, the one member of its group', () => {
  assert.match(REVIEW, /\nThis workflow requires subagents\. The session is a review session/);
  assert.deepEqual([...new Set(REVIEW.match(/\$\{qory:agents\/[a-z-]+\}/g))],
    ['${qory:agents/code-reviewer}']);
  const reviewer = section(REVIEW, 'The reviewer');
  contains(reviewer, 'The reviewer is ${qory:agents/code-reviewer}, the one member of the ' +
    'group role `small-change-reviewers`.');
  contains(reviewer, 'Start no other reviewer.');
  contains(reviewer, 'with `review-fast-track-1-code-reviewer` as `<name>`');
  // The reviewer gets the newest feedback, with each point that a step built, and nothing
  // else, and checks that the change meets each point.
  contains(reviewer, 'Pass it the path of the input file, `<inputs>`, and the path ' +
    '`<folder>/feedback/main/v<F>/feedback.json` of step 1 of "The order of the run" when it ' +
    'has a point of feedback, and each line "Cannot be built: <step>" that `resume` printed, ' +
    'with the lines under it. Pass nothing else. The reviewer checks that the change meets ' +
    'each point.');
  assert.doesNotMatch(oneLine(REVIEW), /"the notes" of `running-a-workflow`/);
  // feedback points lists only the points that no step built, so the review reads the file.
  contains(section(REVIEW, 'The order of the run'), 'Each entry of its `points` whose `sort` is ' +
    '`fix`, or `criterion-change` with the `output` `acceptance-criteria`, is a point of ' +
    'feedback. Do not take them from `feedback points`: it lists only a point that no step ' +
    'has built yet.');
  // Catches: a developer that guesses which test the work item added, and deletes one that the
  // project had before the work.
  contains(section(WORKFLOW, 'A point of feedback'), 'For a point that withdraws a criterion or ' +
    'removes its test, also pass the line of "The files of this work item" of ' +
    '`running-a-software-workflow`.');
  contains(agent('software-developer'), 'When the point withdraws a criterion or removes its ' +
    'test, delete the file of that test when it is on the line "Added by this work item:" and ' +
    'an earlier `acceptance-lock.json` lists it, unless it has a locked check. With no such ' +
    'line, keep that file.');
  // The diff of the review starts where the branch was cut, so it has no test that the branch
  // added and deleted: a deleted test there is one of the project.
  assert.doesNotMatch(agent('code-reviewer'), /deleted test/);
  for (const name of ['test-reviewer', 'acceptance-reviewer', 'security-reviewer',
    'data-reviewer', 'failure-reviewer', 'submission-writer']) {
    assert.ok(!REVIEW.includes(name), name);
  }
  // The stack entry and the group: one reviewer, read only, and no plan.
  const stack = read(ROOT, 'stacks/software/qory-stack.yaml');
  assert.ok(stack.includes('\n  review-fast-track: {name: Review (fast track), tier: thinking, ' +
    'access: read,\n    review_group: small-change-reviewers,\n    hook_points: ' +
    '{after-small-change: {at: end, kinds: [check, review, enrich]}}}\n'));
  const manifest = read(SOFTWARE, 'qory-module.yaml');
  assert.ok(manifest.includes('\n    small-change-reviewers: many\n'));
  assert.ok(manifest.includes('\n    small-change-reviewers: [code-reviewer]\n'));
  const settings = JSON.parse(read(SOFTWARE, 'settings/claude/settings.json'));
  assert.ok(settings.permissions.allow.includes('Skill(harness:workflow-review-fast-track)'));
  // The group of a review session is the agents whose description lists that session.
  assert.match(agent('code-reviewer'), /\ndescription: [^\n]*as an agent of the review-fast-track session\./);
});

test('the review skill needs no build plan and no lock, and sends no verdict of its own', () => {
  // review-implementation ends a work item with no build plan with this line; the fast track has
  // none.
  contains(skill('workflow-review-implementation'), 'The work item has no build plan, so the ' +
    'change was not reviewed.');
  assert.doesNotMatch(REVIEW, /so the change was not reviewed|Run Plan implementation/);
  assert.doesNotMatch(REVIEW, /`lock --verify`|checks\.cjs panel|build-ledger\.json|build-plan\.md|Deliverables/);
  // resume prints each part that cannot be built from the ledger that implement-fast-track pushed.
  contains(section(REVIEW, 'The order of the run'),
    'then `<skill folder>/checks.cjs resume` once.');
  contains(REVIEW, 'reads no build plan or acceptance lock.');
  contains(REVIEW, 'Run no `step begin` and no `step end`.');
  const round = section(REVIEW, 'The round');
  contains(round, 'Run `<skill folder>/checks.cjs findings round <reports> --reviewers ' +
    'code-reviewer <suite> <previous>` once.');
  // With no commands.test in qory.yaml, qory writes no suite_result: the round has no --suite.
  contains(REVIEW, '`<suite>` is `--suite <qory.review_session.suite_result>`, and ' +
    '`<previous>` is `--previous <qory.review_session.previous_findings>`, each when the ' +
    'input file has that member, else nothing.');
  assert.doesNotMatch(oneLine(section(REVIEW, 'The order of the run')), /`<suite>`/);
  contains(round, 'With 0 otherwise, run no verdict, and end with the last line of ' +
    '`findings round`.');
  contains(round, 'qory then sends the verdict: `changes-requested` while a blocking finding ' +
    'of the stage is open, else `passed`.');
  assert.doesNotMatch(REVIEW, /run verdict|## The end|## Changes requested/);
  contains(REVIEW, 'Write `points.json` only for an end through "Points" of ' +
    '`running-a-workflow`, and no other file.');
});

test('code-reviewer confirms each changed text value and reports a change of behaviour with the prefix', () => {
  const text = agent('code-reviewer');
  // The one reviewer of the fast track leaves no finding to a reviewer of another area.
  contains(text, 'On the fast track you are the one reviewer of review-fast-track, and no ' +
    'other reviewer writes it: write a finding on a test or on data too.');
  contains(text, 'When `track` of the input file is `fast-track`, the change is a small change ' +
    'on the fast track');
  contains(text, 'Read `<start>/proposal/main/v<N>/proposal.md`');
  // The points of feedback are part of what the work item asks for, and the reviewer checks
  // that the change meets each point that counts.
  contains(text, '`## Track` together with these points is what the work item asks for: a ' +
    'change that follows a point is no departure from `## Track`');
  contains(text, 'Of two points that ask for different things, the newer one, with the higher ' +
    'number, counts.');
  contains(text, 'Confirm that the change meets each point of feedback that counts. Report a ' +
    'point that the change does not meet as a `blocking` finding whose `point` quotes the ' +
    'words of the person in double quotes. In each text of the finding, write `\'` for a `"` ' +
    'in their words. What "A part that is asked for" of `judging-findings` lists as no finding ' +
    'is none here.');
  contains(text, 'Except in `a version update`, confirm that each text value that the change ' +
    'changes in a code file is text that a person reads, and not a key, an address, a selector, a test id or a query.');
  contains(text, 'Report a change that can alter what the product does as a `blocking` finding ' +
    'whose `point` starts with `Not a fast-track change:`');
  // In a version update, a package that moved blocks without the prefix, also in a manifest.
  contains(text, 'In `a version update`, judge each changed line outside the lockfiles, and in ' +
    'the lockfiles each package that moved, as `managing-dependencies` lists.');
  contains(text, 'Outside the lockfiles, a line that changes what the product does, a redesign, ' +
    'and a line that the new versions do not need is a finding `Not a fast-track change:`. A ' +
    'package that moved, as `managing-dependencies` lists, also in a manifest, is a `blocking` ' +
    'finding without those words, and so is a test that is gone or checks less than before.');
  contains(text, 'Its proof is a `failing input`');
});

// The finding of a reviewer on a changed label that code compares.
const PREFIX_FINDING = {
  severity: 'blocking', quote: "exports.label = 'OK';",
  problem: 'The check of an order compares the label with "Go", so the changed value makes ' +
    'the comparison false.',
  fix: 'Keep the value that the check compares, or build the change on the standard track.',
  proof: 'failing input: server/check.js line 4 compares label with "Go"; with "OK" it returns ' +
    'false.',
  point: 'Not a fast-track change: the check of an order compares the label that the change ' +
    'rewords.',
  file: 'src/orders.js', line: 1,
};

// reviewWork returns a work item of work with options, on the fast track unless options give
// another track, in a review session: the change is committed, the artifact folder has the
// approved proposal and no build plan, no acceptance lock and no build ledger, the harness home
// has the group small-change-reviewers in roles.json, and the input file has
// qory.review_session with the diff, the report folder and the result of the suite.
function reviewWork(options) {
  const w = work(options);
  // The make session of the round: step begin and step end push the build ledger with the row
  // small-change, so the work item of a review session has a ledger.
  const make = session(w);
  assert.equal(begin(w, make).status, 0);
  const written = changed(w, make, [['src/orders.js', "exports.label = 'OK';\n"]]);
  commitChange(w, 'Change the label');
  assert.equal(make('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  w.home = fresh('harness');
  w.reports = fresh('reports');
  fs.writeFileSync(path.join(w.home, 'roles.json'), JSON.stringify({ roles: [{
    role: 'agents/small-change-reviewers', agent: 'code-reviewer', from: 'software-factory',
    group: true }] }));
  w.diff = path.join(fresh('diff'), 'change.diff');
  fs.writeFileSync(w.diff, `${git(w.repo, w.env, 'diff', `${w.startCommit}..HEAD`)}\n`);
  w.suite = path.join(fresh('suite'), 'suite-result.json');
  fs.writeFileSync(w.suite, JSON.stringify({ exit: 0, output_tail: '# pass 8' }));
  const data = JSON.parse(read(w.inputs));
  fs.writeFileSync(w.inputs, JSON.stringify({ ...data, qory: { ...data.qory,
    workflow: { name: 'review-fast-track', judges: true },
    review_session: { commit: git(w.repo, w.env, 'rev-parse', 'HEAD'),
      diff: w.diff, reports: w.reports, suite_result: w.suite } } }));
  w.env = { ...w.env, QORY_HARNESS_HOME: w.home };
  return w;
}

test('a review round runs with one reviewer on a work item with no build plan, and reads no row of its ledger', () => {
  const w = reviewWork();
  const call = session(w);
  // The work item has the proposal and the ledger of the make session, and no build plan.
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.deepEqual(JSON.parse(read(w.artifacts, 'index.json')).artifacts.map((one) => one.type),
    ['proposal', 'build-ledger']);
  assert.deepEqual(newest(w, 'build-ledger', 'build-ledger.json').steps.map((row) =>
    [row.id, row.state]), [['small-change', 'done']]);
  const calls = logOf(w).length;
  // The start of the one reviewer counts under the name that the skill lists.
  const counted = call('starts', call.run, 'review-fast-track-1-code-reviewer', '3');
  assert.equal(counted.status, 0, counted.out + counted.err);
  // A clean report: the round passes, and the session sends no verdict.
  const file = path.join(w.reports, 'code-reviewer.json');
  fs.writeFileSync(file, JSON.stringify({ reviewer: 'code-reviewer', findings: [] }));
  const clean = call('findings', 'round', w.reports, '--reviewers', 'code-reviewer', '--suite',
    w.suite);
  assert.equal(clean.status, 0, clean.out + clean.err);
  assert.match(clean.lines.at(-1), /^Checked 1 report and the suite result: 0 blocking, 0 non-blocking open findings; 0 closed\.$/);
  // A change that can alter what the product does is one blocking finding with the prefix.
  fs.writeFileSync(file, JSON.stringify({ reviewer: 'code-reviewer',
    findings: [PREFIX_FINDING] }));
  const found = call('findings', 'round', w.reports, '--reviewers', 'code-reviewer', '--suite',
    w.suite);
  assert.equal(found.status, 0, found.out + found.err);
  assert.deepEqual(found.lines.slice(0, 2), [
    `Blocking finding of code-reviewer, src/orders.js:1: ${PREFIX_FINDING.point}`,
    `  Proof: ${PREFIX_FINDING.proof}`]);
  assert.match(found.lines.at(-1), /^Checked 1 report and the suite result: 1 blocking, 0 non-blocking open findings; 0 closed\.$/);
  // A reviewer that wrote no report is one blocking finding too.
  fs.rmSync(file);
  const none = call('findings', 'round', w.reports, '--reviewers', 'code-reviewer', '--suite',
    w.suite);
  assert.equal(none.status, 0, none.out + none.err);
  // No call of the round pulled or pushed the ledger, or any other artifact.
  assert.deepEqual(logOf(w).slice(calls), []);
  // The session records no verdict and writes nothing into the checkout.
  assert.deepEqual(logOf(w).filter((line) => line.startsWith('run verdict')), []);
  assert.equal(git(w.repo, w.env, 'status', '--porcelain'), '');
});

// The review session takes the points of feedback from the newest feedback, also those that a
// step built, and a point that the change does not meet is one blocking finding of the round,
// with the words of the person.
test('a review round reads the points of feedback, and a point that is not met blocks', () => {
  const w = reviewWork();
  sorted(w, 1, OKAY);
  const call = session(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  // The session reads the points of the newest feedback, which the reviewer gets as a path.
  const points = JSON.parse(read(w.artifacts, 'feedback/main/v1/feedback.json')).points
    .filter((one) => one.sort === 'fix');
  assert.deepEqual(points.map((one) => [one.id, one.change]),
    [['p1', 'The button reads "Okay".']]);
  const unmet = { severity: 'blocking', quote: "exports.label = 'OK';",
    problem: 'The member asked for "Okay", and the label still reads "OK".',
    fix: 'Write "Okay" as the label.',
    proof: 'failing input: src/orders.js line 1 holds "OK", and point p1 asks for "Okay".',
    point: 'The change does not meet the feedback "Write \'Okay\' on the button": the button ' +
      'still reads "OK".',
    file: 'src/orders.js', line: 1 };
  fs.writeFileSync(path.join(w.reports, 'code-reviewer.json'), JSON.stringify({
    reviewer: 'code-reviewer', findings: [unmet] }));
  const found = call('findings', 'round', w.reports, '--reviewers', 'code-reviewer', '--suite',
    w.suite);
  assert.equal(found.status, 0, found.out + found.err);
  assert.equal(found.lines[0],
    `Blocking finding of code-reviewer, src/orders.js:1: ${unmet.point}`);
});

// reviewStops returns the output of film pages in a review session of the track: first with
// the mark in the inputs.json of the harness home, which session copies there, then with the
// mark only in the file of --inputs.
function reviewStops(track) {
  const w = reviewWork({ track });
  const call = session(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  const stops = [];
  for (const marked of [true, false]) {
    if (!marked) {
      const data = JSON.parse(read(w.inputs));
      delete data.qory.review_session;
      fs.writeFileSync(path.join(HOME, 'inputs.json'), JSON.stringify(data));
    }
    const film = call('film', 'pages', '/orders', ...I(w));
    assert.equal(film.status, 3, film.out + film.err);
    stops.push(`${film.out}${film.err}`);
  }
  return stops;
}

const GIVEN_REVIEW = '  The file of --inputs has qory.review_session, so the session reviews the ' +
  'change and runs no code from it.';
const HOME_REVIEW = '  $QORY_HARNESS_HOME/inputs.json has qory.review_session, so the session ' +
  'reviews the change and runs no code from it.';

test('film pages on the fast track stops in a review session with one line, before it reads the proposal', () => {
  const line = 'Run film pages in the session that builds the change, not in a review session.\n';
  assert.deepEqual(reviewStops('fast-track'), [line, line]);
});

test('film pages on the standard track stops in a review session with the line of implement-plan', () => {
  const line = 'Run film pages in implement-plan: a review session runs no command from the ' +
    'checkout.';
  const after = 'Checked nothing: the film could not read its input.\n';
  assert.deepEqual(reviewStops('standard'), [`${line}\n${HOME_REVIEW}\n${after}`,
    `${line}\n${GIVEN_REVIEW}\n${after}`]);
});
