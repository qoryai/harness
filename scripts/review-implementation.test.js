// Tests of the workflow review-implementation, the review session of Build: its skill, its stack
// entry and the agents it starts, and scripted sessions on a checkout with a planted defect, a
// clean change and a reviewer that writes no report. scripts/check.sh runs them. A session is
// a script of the calls that the skill lists, on a checkout with a qory stub: a push runs the
// push check of its type and stores the version, and a verdict is a line in a log. The test
// writes each reviewer's report as the reviewer agent would, to <reports>/<agent>.json.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const MODULES = path.join(ROOT, 'modules');
const CORE = path.join(MODULES, 'core');
const SOFTWARE = path.join(MODULES, 'software-factory');
const SCRIPT = path.join(CORE, 'skills/running-a-workflow/checks.cjs');
const { main } = require(SCRIPT);
const { watch } = require('./first-line.js');
const { shSpawn } = require('./sh-fakes.js');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'review-implementation-test-')));
// viaSh starts each fake program in tmp through /bin/sh; see scripts/sh-fakes.js.
const viaSh = shSpawn(tmp);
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
const WORKFLOW = skill('workflow-review-implementation');

// section returns the text of the ## section of text with that title, up to the next ## heading.
function section(text, title) {
  const at = text.indexOf(`\n## ${title}\n`);
  assert.notEqual(at, -1, `no section ${title}`);
  const rest = text.slice(at + 1);
  const next = rest.indexOf('\n## ', 1);
  return next === -1 ? rest : rest.slice(0, next);
}

const oneLine = (text) => text.replace(/\s+/g, ' ').trim();
const says = (text, phrase) => assert.ok(oneLine(text).includes(phrase), `no "${phrase}"`);

// inOrder asserts that each phrase is in text, with its white space joined, in that order.
function inOrder(text, ...phrases) {
  const line = oneLine(text);
  const at = phrases.map((phrase) => line.indexOf(phrase));
  assert.ok(at.every((place) => place >= 0), `a phrase is missing: ${phrases[at.indexOf(-1)]}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at, `the order is ${at}`);
}

const REVIEWERS = ['code-reviewer', 'test-reviewer', 'acceptance-reviewer'];
// The members of qory.review_session that each reviewer of a review session reads, in the
// words of judging-findings. Change the names here, and the test shows each text to change.
const SESSION_VALUES = 'Read each value from `qory.review_session`, which qory writes: ' +
  '`commit`, `commit_folder`, `diff`, `suite_result` and, when qory writes them, ' +
  '`repositories`, `previous_findings`, ' +
  '`build_report` and `outputs`.';
// The members of the group role reviewers with paths; REVIEWERS have none, so they start for
// every change.
const GROUP = ['security-reviewer', 'data-reviewer', 'failure-reviewer'];

// ---- The skill, the agents and the stack ----------------------------------------------------

test('the skill starts the members of the group reviewers that panel starts, in turn', () => {
  assert.match(WORKFLOW, /\nThis workflow requires subagents\. The session is a review session/);
  const reviewers = section(WORKFLOW, 'The reviewers');
  assert.doesNotMatch(WORKFLOW, /`git /);
  says(reviewers, '${qory:agents/code-reviewer}, ${qory:agents/test-reviewer} and ' +
    '${qory:agents/acceptance-reviewer} start for every change');
  inOrder(reviewers, 'Read the diff of the change, the file at `qory.review_session.diff`',
    'not from its `diff --git` lines, where a path may contain ` b/`',
    'Run `<skill folder>/checks.cjs panel --names "${qory:agents/reviewers}" --files <paths>`',
    'Start each member of a `Start:` line in turn');
  says(reviewers, 'Pass each reviewer the path of the input file, `<inputs>`, and nothing ' +
    'else, except the lines of step 2, which `acceptance-reviewer` gets after that path, and ' +
    '`<lock>` and `<criteria>` of "The lock", which `test-reviewer` gets after that path, in ' +
    'that order, when they exist.');
  says(reviewers, 'reads every value of the review from `qory.review_session` of the input file');
  says(reviewers, 'Read no report of a reviewer, start no reviewer again, and fix no report');
});

test('the skill starts no submission-writer and writes no build report or submission text', () => {
  assert.doesNotMatch(WORKFLOW,
    /submission-writer|QORY_SUBMISSION_HANDOFF|qory\.outbox|<outbox>|pull-request\.json/);
  assert.doesNotMatch(WORKFLOW, /report-build|build-report|artifact push/);
  says(section(WORKFLOW, 'What the session writes'), 'write no outbox file, no build report ' +
    'and no submission text. Start no agent that is not a reviewer.');
  says(WORKFLOW, 'The session pushes no artifact');
});

test('the skill prints the round once with the earlier findings, and qory sends its verdict',
  () => {
  const round = section(WORKFLOW, 'The round');
  says(round, '`<skill folder>/checks.cjs findings round <reports> --reviewers <names> ' +
    '--suite <suite>` once, with `<previous>` at the end.');
  says(WORKFLOW, '`<previous>` is `--previous <qory.review_session.previous_findings>`, the ' +
    'file of the earlier findings of the stage, when the input file has that member, and ' +
    'nothing when it has none.');
  says(section(WORKFLOW, 'The reviewers'), '`<skill folder>/checks.cjs panel --names ' +
    '"${qory:agents/reviewers}" --files <paths>`, with `<previous>` at the end.');
  says(round, 'With 0 or 1, run no verdict, and end with the last line of `findings round`.');
  says(round, 'qory posts the reports to the findings of the work item, and sends the ' +
    'verdict: `changes-requested` while a blocking finding of the stage is open, else ' +
    '`passed`.');
  // Only an earlier exit records a verdict, and never passed: the command of "Changes
  // requested", and the verdicts that go-back and built record: each other phrase states
  // that `qory run verdict` failed in one of them.
  assert.doesNotMatch(WORKFLOW, /changes-requested --points|run verdict passed|## The end/);
  assert.equal(WORKFLOW.match(/run verdict/g).length, 2);
  says(round, 'A reviewer that wrote no valid report is one blocking finding');
  // The suite result and the plan come from the input file; the plan from the start only.
  says(WORKFLOW, '`<suite>` is the result of the full suite, `qory.review_session.suite_result`');
  says(section(WORKFLOW, 'The ledger check'), 'Read `<start>/index.json`');
  assert.doesNotMatch(WORKFLOW, /or `<folder>` when the input file has no `qory\.start_artifacts`/);
});

test('the stack lists review-implementation read only, with its review group and no plan', () => {
  const stack = read(ROOT, 'stacks/software/qory-stack.yaml');
  assert.ok(stack.includes('\n  review-implementation: {name: Review implementation, tier: ' +
    'thinking, access: read,\n    review_group: reviewers}\n'));
  const manifest = read(SOFTWARE, 'qory-module.yaml');
  assert.match(manifest, /\n {2}agents:\n {4}reviewers: many\n/);
  assert.ok(manifest.includes('\n    reviewers: [code-reviewer, test-reviewer, ' +
    'acceptance-reviewer, security-reviewer,\n      data-reviewer, failure-reviewer]\n'));
  // A member with no paths key counts for every change; qory refuses paths: [].
  for (const name of REVIEWERS) assert.doesNotMatch(agent(name), /\npaths:/, name);
  for (const name of GROUP) assert.match(agent(name), /\npaths: \[\n/, name);
});

test('the session runs screens and passes the line of the files that the script did not check: ' +
  'a screen file that the script finds is a finding only with no branch base', () => {
  const reviewers = section(WORKFLOW, 'The reviewers');
  // The script finds the screen files before panel starts the reviewers.
  inOrder(reviewers, 'Write those paths, one per line, to `<folder>/.notes/changed-files.txt`',
    'Also write them, one per line, to `<folder>/.notes/folder-paths.txt`, which is `<folder ' +
    'paths>`: a path of the diff at `qory.review_session.diff` as it is, and a path of the ' +
    'diff of an entry as `<name>: <path>`, with the entry\'s `name`',
    '2. Run `<skill folder>/checks.cjs screens --inputs <inputs> --files <folder paths> --list ' +
    '<folder>/.notes/screen-files.txt`. It matches the rules by the path after the name, and ' +
    'shows a path of another folder with its name.',
    'With 0 or 1, keep the line that starts with `Check the review for screen changes: `, and ' +
    'pass it, unchanged, to `acceptance-reviewer` after the path of the input file',
    // The line lists at most 20 paths, and the file of --list has each of them.
    'When that line ends with ", and <n> more.", pass the path ' +
    '`<folder>/.notes/screen-files.txt` after it: that file lists every such path.',
    // A screen file that the script finds sends the work back to the plan: no reviewer starts.
    'With 1 and a line `needs a demo criterion for a screen change: `, a screen file of the ' +
    'change has no demo criterion, so the plan must change: run `<skill folder>/checks.cjs ' +
    'go-back --inputs <inputs> --screens <folder>/.notes/screen-files.txt`.',
    'With 1, it recorded `changes-requested` with one `go_back` point, recorded it with no ' +
    'point because qory refused the points, or printed that `qory ' +
    'run verdict` failed: start no reviewer, run no verdict, and end with the first line that ' +
    'it printed, the point.',
    'With 0, 2 or 3, end as "Failures" lists for the checks script. So pass no such line to a ' +
    'reviewer: it is no finding.',
    '`acceptance-reviewer` gets nothing else besides the path of the input file.',
    // screens exits 0 to 3, or 1 with no line when Node cannot load the checks script.
    'With 2 or 3 of `screens`, end as "Failures" lists for the checks script. With 1 and none ' +
    'of these lines, end as "Points" lists, with "The run stopped at the check of the screen ' +
    'changes, because its format checks could not load."',
    '3. Run `<skill folder>/checks.cjs panel --names "${qory:agents/reviewers}" --files <paths>`');
  assert.equal(WORKFLOW.match(/checks\.cjs screens --/g).length, 1);
  const checking = skill('checking-acceptance');
  const steps = section(checking, 'Review of the acceptance');
  inOrder(steps, '7. Screen changes with no demo criterion. A screen file that `checks.cjs ' +
    'screens` finds is no finding: the session of `review-implementation` runs that script on ' +
    'the whole change, and sends the work back to the plan for such a file before it starts you.',
    'the session of `review-implementation` copies its line that starts with `Check the review ' +
    'for screen changes: ` into your prompt, after the path of the input file.',
    'With no line `Check the review for screen changes: `, judge no file from the diff for a ' +
    'new finding of this step.',
    '8. A change that meets every criterion and builds every deliverable, with no finding of ' +
    'step 7, gets an empty `findings` list.');
  // The reviewer gets no line of a screen file that the script found, so nothing of the
  // skill tells it to write a finding for one.
  assert.doesNotMatch(checking, /needs a demo criterion for a screen change: ` of your prompt/);
  const sorted = section(checking, 'Blocking in this area');
  const [blocking, rest] = oneLine(sorted).split('- `non-blocking`: ');
  says(blocking, '- `blocking`: a screen file of step 7, one finding per file, with its path ' +
    'as `file`, in the form that `judging-findings` lists.');
  assert.doesNotMatch(rest, /step 7/);
  // An earlier finding of the script follows the lines of the prompt; a judged one is judged
  // again in a review session, and a session of qory.review gets no line, so it stays open.
  says(steps, 'Close one whose proof is a `failing check` as `dismissed`: the script found ' +
    'its `file`, and the run sends the work back to the plan for such a file.');
  says(steps, 'Judge the `file` of each other earlier finding of this step from the diff ' +
    'again, and repeat it or close it as `fixed`.');
  says(steps, 'In a session that qory starts for this review alone, you get no line, so ' +
    'neither repeat nor close an earlier finding of this step: it stays open.');
  // The check list agrees with step 7 on such a finding.
  says(section(checking, 'Check list'), 'The one exception is a finding of step 7 in a ' +
    'session that qory starts for this review alone: it stays open, as step 7 lists.');
  says(section(checking, 'Earlier findings'), 'repeat or close each of them by its id, ' +
    'except a finding of step 7 that stays open as that step lists.');
  const judging = skill('judging-findings');
  says(judging, 'the session passes none, except the lines that step 7 of ' +
    '`checking-acceptance` lists for the review of the acceptance, and the path');
  assert.doesNotMatch(judging, /The one exception is the `failing check` of step 7/);
  says(blocking, 'You judge the file after the line `Check the review for screen changes: `, ' +
    'so the proof is a `failing input`');
  says(blocking, 'The `point` is "The change alters a screen that the acceptance criteria plan ' +
    'no demo for: <path>."');
  says(blocking, 'The `fix` is "Either a member adds a demo of the screen in <path> to the ' +
    'acceptance criteria, or the change to <path> is undone."');
  says(blocking, 'the writer of the fix changes no file and reports `Blocked: needs a demo ' +
    'criterion for a screen change: <path>`.');
  says(agent('acceptance-reviewer'), 'The prompt contains the path of the input file and, in ' +
    'a review session, the lines of `checks.cjs screens` that step 7 of ' +
    '`checking-acceptance` lists.');
});

test('the session passes the acceptance lock to the test reviewer, which judges each changed ' +
  'test file against the locked checks', () => {
  // The session takes the lock from the pulled folder, as implement-plan does, and also
  // leaves out a withdrawal, which is no lock. Build's launch snapshot has only the approved
  // version of a type that is no plan type, so it has no lock that Build wrote.
  inOrder(WORKFLOW, '5. Do "The lock", then "The reviewers", then "The round".',
    '## The lock', '## The reviewers');
  const lock = section(WORKFLOW, 'The lock');
  inOrder(lock, '1. Take `<L>`, the largest `number` of the versions of `acceptance-lock` in ' +
    '`<folder>/index.json` with no `cancelled` and no `withdrawn` set to `true`. With no such ' +
    'version, no check is locked: there is no `<lock>` and no `<criteria>`, and you are done.',
    // index.json lists the lock and the pull lacks it: the review must not skip the checks.
    '2. `<lock>` is `<folder>/acceptance-lock/main/v<L>/acceptance-lock.json`. When it does ' +
    'not exist, is no JSON or has no whole number `criteria.version`, end as "Failures" ' +
    'lists, with "The review didn\'t start: the locked checks couldn\'t be read."',
    // The criteria are the version that the lock proves, not the approved version of the
    // launch snapshot: a newer version can add or reword a criterion.
    '3. `<V>` is `criteria.version` of `<lock>`, and `<criteria>` is ' +
    '`<folder>/acceptance-criteria/main/v<V>/acceptance-criteria.json`. When it does not ' +
    'exist, run `<qory> artifact pull acceptance-criteria --version <V>`. When the pull exits ' +
    'with a status other than 0, or the file still does not exist, end as "Failures" lists, ' +
    'with "The review didn\'t start: the acceptance criteria couldn\'t be read."');
  says(section(WORKFLOW, 'Failures'), 'and a lock or its criteria that cannot be read end the ' +
    'run as "Failures" of `running-a-workflow` lists.');
  says(section(WORKFLOW, 'The reviewers'), 'and `<lock>` and `<criteria>` of "The lock", which ' +
    '`test-reviewer` gets after that path, in that order, when they exist.');
  assert.doesNotMatch(WORKFLOW, /<start>\/acceptance-(lock|criteria)/);
  // judging-findings names the two more values of the prompt.
  says(skill('judging-findings'), 'the session passes none, except the lines that step 7 of ' +
    '`checking-acceptance` lists for the review of the acceptance, and the paths of the ' +
    'acceptance lock and of its criteria that `checking-tests` lists for the review of the ' +
    'tests.');
  // The reviewer reads both files from its prompt, never the criteria of the launch snapshot;
  // a file that it cannot read is no report, so a blocking finding of the round.
  const checking = skill('checking-tests');
  const reads = section(checking, 'What the review reads');
  inOrder(reads, 'The review also reads the acceptance lock and the acceptance criteria that ' +
    'the lock proves, when the session of `review-implementation` passes their two paths in your ' +
    'prompt, after the path of the input file: first the lock, then the criteria.',
    'With no such path, no check is locked, and step 7 has nothing to judge.',
    // A check of another folder of the run has the name of that folder as its repository.
    'An entry whose `repository` is the `name` of an entry of `repositories` is a check of ' +
    'that folder: read its `path` and trace its command in the `commit_folder` of that entry.',
    'Leave out an entry with any other `repository`, a check of a further repository: no ' +
    'review copy holds its folder, which is under `.qory/repositories`. Each check with no ' +
    '`repository` is of the first folder. A file with the same path in another folder is not ' +
    'the file of the check.',
    'The acceptance criteria: the version `criteria.version` of the lock, which the session ' +
    'pulled for this review.',
    'The criterion of a locked check is the entry of `criteria` whose `id` is the check\'s ' +
    '`criterion`. Leave out a check whose criterion has no such entry, or one with `removed`',
    'When your prompt has the path of the lock, and the path of the criteria is missing, or ' +
    'the lock or the criteria do not exist or are no JSON, stop and write no file.');
  assert.doesNotMatch(reads, /<start>|start_artifacts|newest_version|approved_version/);
  const reviewer = agent('test-reviewer');
  says(reviewer, 'The prompt contains the path of the input file and, in a review session, ' +
    'the paths of the acceptance lock and of its criteria when the change has a lock, as ' +
    '`checking-tests` lists.');
  says(section(reviewer, 'Stop conditions'), 'The prompt has the path of the acceptance lock, ' +
    'and the path of its criteria is missing, or the lock or the criteria cannot be read, as ' +
    '`checking-tests` lists.');
  says(reviewer.split('\n').find((line) => line.startsWith('description: ')), 'and on a ' +
    'change after which a locked acceptance check no longer proves its criterion.');
  // The area: helpers, runner configs and setup files count; dependency lists and lockfiles
  // go to the review of the code.
  const area = section(checking, 'The area');
  says(area, 'a config of the test runner, a setup file, a helper or a fixture that a test uses.');
  says(area, 'A dependency list or a lockfile is no test file: the review of the code reads it.');
  says(area, 'a change after which a locked check no longer proves its criterion.');
  // The step judges the goal: does the check still prove its criterion. No bookkeeping.
  const steps = section(checking, 'Review of the tests');
  inOrder(steps, '6. The test setup', '7. The locked checks: for each locked check, find each ' +
    'file that the change adds, changes or deletes and that the check runs or reads',
    'judge whether the check still proves its criterion: it fails on code that does not meet ' +
    'the `text` of the criterion, and passes on code that meets it.',
    'The `fix` changes that helper, fixture, setup file or config, never the check file.',
    'An entry, hash or version of the lock is no finding: the run checks them.', '8. The suite');
  assert.doesNotMatch(checking, /warns early|the one that binds/);
  const [blocking, rest] = oneLine(section(checking, 'Blocking in this area'))
    .split('- `non-blocking`: ');
  says(blocking, 'Also `blocking`: a change of step 7 after which a locked check passes on ' +
    'code that does not meet its criterion, or no longer runs, with a `failing input`');
  says(rest, 'and a change of step 7 that no such input shows.');
  says(section(checking, 'Check list'), 'Each locked check that runs or reads a file of the ' +
    'change is judged against its criterion.');
  // The docs of the locked checks say what Build's test review reads.
  const doc = read(SOFTWARE, 'docs/run-locked.md');
  const build = section(doc, 'What test-reviewer reads in Build');
  says(build, 'In Build, `review-implementation` passes `test-reviewer` the paths of the newest ' +
    'acceptance lock that counts and of the criteria version that the lock proves, ' +
    '`criteria.version`.');
  says(build, 'The review covers every folder that a session of Build pushes: the first one, ' +
    'and that of each other change request of the run. It reads a check whose `repository` is ' +
    'the name of another folder in the `commit_folder` of that folder');
  says(build, 'It judges no check of a further repository: no review copy holds its folder, ' +
    'which is under `.qory/repositories`.');
  // The tamper review of Verify reads such a check in the same copy.
  says(skill('checking-tampering'), 'A check whose `repository` is the `name` of an entry is ' +
    'of that folder: read its file, and trace its command and imports, in the `commit_folder` ' +
    'of that entry.');
  says(agent('tamper-reviewer'), 'A locked check whose `repository` is the `name` of such a ' +
    'folder is in the `commit_folder` of that folder.');
  // A dependency list goes to the code review, so the doc names Build's review, not one
  // reviewer.
  assert.doesNotMatch(doc, /only `test-reviewer` in Build/);
  assert.equal(doc.match(/only Build's review and the tamper review read/g).length, 2);
});

test('each reviewer reads qory.review, or qory.review_session in a review session', () => {
  const judging = skill('judging-findings');
  says(judging, 'When `inputs.json` has the member `qory.review`, qory started you as the main ' +
    'agent of a session for this review.');
  says(judging, 'When `inputs.json` has no `qory.review` and has the member ' +
    '`qory.review_session`, the session of `review-implementation` started you as one of its ' +
    'agents.');
  says(judging, SESSION_VALUES);
  // outputs is no path: the outputs that passed their schema check, inline, by type.
  says(judging, '`outputs`: no path. An object in the input file whose members are the ' +
    'outputs that the stage declares, keyed by type, written inline');
  says(judging, 'When `outputs` is missing, go on: it is no reason to stop.');
  says(agent('acceptance-reviewer'), 'With no `outputs`, check no text of a pull request and ' +
    'go on.');
  says(judging, '`report` is `<reports>/<your agent name>.json`, where `<reports>` is ' +
    '`qory.review_session.reports`');
  for (const name of [...REVIEWERS, ...GROUP]) {
    const text = agent(name);
    says(text, 'You write one file: the report, at the path `report` that "The values of the ' +
      'review" of `judging-findings` lists');
    says(text, 'has neither `qory.review` nor `qory.review_session`');
    says(text, 'In a review session, also `reports` is missing from `qory.review_session`.');
    says(text, '`previous_findings` is given, and the file at its path cannot be read.');
    says(text, 'With no `previous_findings`, the stage has no earlier finding of a reviewer: ' +
      'go on.');
    assert.doesNotMatch(text, /`qory\.review\.report`/, name);
  }
});

// The reviewer of each module that the group reviewers may have, with the skill of its area.
const AREAS = [['code-reviewer', 'checking-code'], ['test-reviewer', 'checking-tests'],
  ['acceptance-reviewer', 'checking-acceptance'], ['security-reviewer', 'checking-security'],
  ['data-reviewer', 'checking-data-changes'], ['failure-reviewer', 'checking-failure-handling'],
  ['nextjs-reviewer', 'checking-nextjs']];

test('each reviewer reads every folder of the change, and a finding has the name of its folder',
  () => {
  const values = section(skill('judging-findings'), 'The values of the review');
  inOrder(values, '- `repositories`: in a review session, the other folders of the change, a ' +
    'list with one entry per folder. It is missing when the change has one folder.',
    'Two folders may be of one repository.',
    'each step and each stop condition of your review that names the diff, the copy or a file ' +
    'of the change covers those of each entry too. A criterion, a deliverable or a point of ' +
    'feedback that the folders together meet is met.',
    'In a finding in such a folder, `file` is `<name>: <path>`: the entry\'s `name`, a ' +
    'colon, a space and the path as the entry\'s `diff` has it, with no `a/` or `b/`',
    'In a finding in the first folder, `file` is the path alone.',
    '`suite_result` and `build_report` are of the first folder only: prove a `blocking` ' +
    'finding in another one with a `failing input`.');
  const nextjs = (...parts) => read(SOFTWARE, 'plugins/nextjs', ...parts);
  for (const [name, area] of AREAS) {
    const own = name === 'nextjs-reviewer';
    says(own ? nextjs('agents', `${name}.md`) : agent(name), 'or the copy at `commit` or the ' +
      'file at `diff` cannot be read, also of an entry of `repositories`.');
    says(section(own ? nextjs('skills', area, 'SKILL.md') : skill(area),
      'What the review reads'), '- `repositories`, when it exists: the `diff` and the copy of ' +
      'each other folder of the change.');
  }
  // The session takes the paths of every diff, with no folder name, as qory does.
  inOrder(section(WORKFLOW, 'The reviewers'), 'When `qory.review_session` has `repositories`, ' +
    'the change has other folders: also read the file at the `diff` of each entry.',
    'each path once, also one that two diffs have, and with no name of a folder, because ' +
    'qory selects the reviewers by the paths alone.',
    // screens gets the paths with the name of each other folder, from its own file.
    'so that a path that two diffs have is two lines. When a diff cannot be read, end as ' +
    '"Failures" lists',
    'the other folders of the change in `repositories`');
  says(read(SOFTWARE, 'skills/workflow-review-fast-track/SKILL.md'),
    'the diff, the other folders of the change in `repositories`, the earlier findings');
});

// ---- A checkout, a store and a session -----------------------------------------------------

const T = '2026-11-18T10:00:00Z';
const START = "'use strict';\nmodule.exports = { first: (rows, limit) => rows };\n";
const CLEAN = "'use strict';\nmodule.exports = { first: (rows, limit) => rows.slice(0, limit) };\n";
const DEFECT = "'use strict';\nmodule.exports = { first: (rows, limit) => " +
  'rows.slice(0, limit - 1) };\n';

const PLAN = `## Summary

The export keeps at most the limit of rows.

## Deliverables

| Id | Change | Criteria | Files | Check |
|---|---|---|---|---|
| d-1 | Keep the first rows up to the limit. | AC-1, "The export has at most the limit of rows" | \`src/jobs/export.cjs\` | n/a |

## Commands

| Kind | Command | Test files | Result file | Result format | Source |
|---|---|---|---|---|---|
| targeted | none | none | none | none | The repository has no runner. |
| lint | none | none | none | none | The repository has no linter. |
| types | none | none | none | none | The repository has no type check. |
| build | none | none | none | none | The repository has no build. |
| full | none | none | none | none | The repository has no runner. |
`;

function git(repo, env, ...argv) {
  const ran = childProcess.spawnSync('git', ['-C', repo, ...argv], { env, encoding: 'utf8' });
  assert.equal(ran.status, 0, ran.stderr);
  return ran.stdout.trim();
}

// groupRows returns the rows of roles.json for the six members of the group role reviewers,
// as qory writes them: the paths that an agent file sets, and no paths key for one with none.
function groupRows() {
  return [...REVIEWERS, ...GROUP].map((name) => {
    const found = /\npaths: (\[[\s\S]*?\n\])\n/.exec(agent(name));
    return { role: 'agents/reviewers', agent: name, from: 'software-factory', group: true,
      ...(found ? { paths: JSON.parse(found[1]) } : {}) };
  });
}

// The suite results in qory's form {tests, failed, skipped, output_tail}.
const SUITES = {
  passed: { tests: 8, failed: 0, skipped: 0, output_tail: '# pass 8' },
  failed: { tests: 8, failed: 1, skipped: 0, output_tail: 'not ok 3 - first keeps the limit' },
};

// work returns a checkout whose change commits text to src/jobs/export.cjs, an artifact folder with
// the build plan and a ledger whose one deliverable has the state done, unless given, a harness
// home with roles.json and PLUGIN linked in it as the plugin folder of the calls, a report folder,
// the suite result suite and a qory stub. In round 1 the input file has no previous_findings, as
// qory writes it; in a later round it has the path of open-findings.json beside it, with one
// finding.
function work(text, suite = SUITES.passed, done = 'done', round = 1) {
  const w = { repo: fresh('repo'), artifacts: fresh('artifacts'), store: fresh('store'),
    bin: fresh('bin'), home: fresh('home'), reports: fresh('reports') };
  w.env = {
    ...process.env, HOME: fresh('user'), GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Sam Example', GIT_AUTHOR_EMAIL: 'sam@example.com',
    GIT_COMMITTER_NAME: 'Sam Example', GIT_COMMITTER_EMAIL: 'sam@example.com',
    QORY_RUN_REPOSITORIES: 'example-org/shop', QORY_HARNESS_HOME: w.home,
  };
  git(w.repo, w.env, 'init', '-q');
  fs.mkdirSync(path.join(w.repo, 'src/jobs'), { recursive: true });
  fs.writeFileSync(path.join(w.repo, 'README.md'), 'The shop.\n');
  fs.writeFileSync(path.join(w.repo, 'src/jobs/export.cjs'), START);
  git(w.repo, w.env, 'add', '-A');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Start');
  w.start = git(w.repo, w.env, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(w.repo, 'src/jobs/export.cjs'), text);
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-am', 'Keep the limit');
  w.head = git(w.repo, w.env, 'rev-parse', 'HEAD');
  // qory writes the diff of the change and passes its path in qory.review_session.diff.
  w.diff = path.join(fresh('diff'), 'change.diff');
  fs.writeFileSync(w.diff, `${git(w.repo, w.env, 'diff', `${w.start}..HEAD`)}\n`);
  const index = { version: 1, artifacts: [{ type: 'build-plan', name: 'main',
    approved_version: null, newest_version: 1, versions: [{ id: 'av_plan1', number: 1,
      writer: { kind: 'run', run_id: 'run_0' }, at: T, files: [] }] }] };
  for (const root of [w.artifacts, w.store]) {
    fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index));
    fs.mkdirSync(path.join(root, 'build-plan/main/v1'), { recursive: true });
    fs.writeFileSync(path.join(root, 'build-plan/main/v1/build-plan.md'), PLAN);
  }
  const ledger = { steps: [{ id: 'deliverable:d-1', pass: 1, kind: 'deliverable',
    workflow: 'implement-plan', inputs: 'a'.repeat(64), state: done, base: w.start,
    commit: w.head, attempts: [], replays: 0, started_at: T, ended_at: T }], escalations: [] };
  fs.mkdirSync(path.join(w.artifacts, '.reports'), { recursive: true });
  fs.writeFileSync(path.join(w.artifacts, '.reports/build-ledger.json'), JSON.stringify(ledger));
  fs.writeFileSync(path.join(w.home, 'roles.json'), JSON.stringify({ roles: groupRows() }));
  fs.mkdirSync(path.join(w.home, 'modules'));
  fs.symlinkSync(path.join(MODULES, 'core'), path.join(w.home, 'modules', 'core'));
  w.plugin = path.join(w.home, 'plugin');
  fs.symlinkSync(PLUGIN, w.plugin);
  w.suite = path.join(fresh('suite'), 'suite-result.json');
  fs.writeFileSync(w.suite, JSON.stringify(suite));
  w.inputs = path.join(fresh('in'), 'inputs.json');
  const session = { commit: w.head, diff: w.diff, reports: w.reports, suite_result: w.suite };
  if (round > 1) {
    session.previous_findings = path.join(path.dirname(w.inputs), 'review-session',
      'open-findings.json');
    fs.mkdirSync(path.dirname(session.previous_findings));
    const earlier = (id, name) => ({ id, stage: 'review', source: { kind: 'reviewer', name },
      severity: 'blocking', state: 'open', quote: DEFECT_FINDING.quote,
      point: DEFECT_FINDING.point, problem: DEFECT_FINDING.problem, fix: DEFECT_FINDING.fix,
      proof: DEFECT_FINDING.proof, disputed: false, replies: [] });
    fs.writeFileSync(session.previous_findings, JSON.stringify({ round: round - 1,
      findings: [earlier('f1', 'code-reviewer'), earlier('f2', 'data-reviewer')] }));
  }
  fs.writeFileSync(w.inputs, JSON.stringify({ qory: {
    start_commits: [{ path: w.repo, commit: w.start }], start_artifacts: w.artifacts,
    review_session: session } }));
  fs.copyFileSync(w.inputs, path.join(w.home, 'inputs.json'));
  w.log = path.join(w.bin, 'log');
  w.qory = path.join(w.bin, 'qory');
  fs.writeFileSync(w.qory, `#!/bin/sh
printf '%s\\n' "$*" >> '${w.log}'
case "$1 $2" in
'run verdict')
  # qory takes --points only with escalate and changes-requested.
  case " $* " in
  *' --points '*) [ "$3" = escalate ] || [ "$3" = changes-requested ] ||
    { echo "qory refuses --points with $3" >&2; exit 2; };;
  esac
  exit 0;;
esac
exit 9
`, { mode: 0o755 });
  return w;
}

// PLUGIN has the layout of the composed plugin that the checks read: the agents of both
// modules and the skill that adds the types of software-factory.
const PLUGIN = path.join(tmp, 'plugin');
fs.mkdirSync(path.join(PLUGIN, 'agents'), { recursive: true });
for (const module of ['core', 'software-factory']) {
  fs.cpSync(path.join(MODULES, module, 'agents'), path.join(PLUGIN, 'agents'), { recursive: true });
}
fs.cpSync(path.join(SOFTWARE, 'skills/running-a-software-workflow'),
  path.join(PLUGIN, 'skills/running-a-software-workflow'), { recursive: true });
fs.copyFileSync(path.join(SOFTWARE, 'process.yaml'), path.join(PLUGIN, 'process.yaml'));

// session returns a call of the checks script from the checkout, in a run of the stub.
let runs = 0;
function session(w) {
  const env = { ...w.env, QORY_RUN_ID: `run-${++runs}`,
    PATH: `${w.bin}${path.delimiter}${process.env.PATH}` };
  const call = (...argv) => {
    let out = '';
    let err = '';
    const first = watch();
    const status = main(argv, {
      cwd: w.repo, artifacts: [w.artifacts], env, plugin: w.plugin, qory: w.qory, spawn: viaSh,
      out: { write: (text) => { out += text; } },
      err: { write: (text) => { err += text; } },
      firstLine: first.firstLine,
    });
    first.check(status, err);
    return { status, out, err, lines: out.split('\n').filter(Boolean) };
  };
  call.env = env;
  return call;
}

// qory runs a command of the stub, as the session runs `<qory> ...`, through /bin/sh.
function qory(w, call, ...argv) {
  const ran = childProcess.spawnSync('/bin/sh', [w.qory, ...argv], { cwd: w.repo,
    encoding: 'utf8', env: call.env });
  return { status: ran.status, out: ran.stdout, err: ran.stderr };
}

const logOf = (w) => (fs.existsSync(w.log) ? read(w.log).split('\n').filter(Boolean) : []);

// report writes the report of the reviewer name with findings, as that agent would.
const report = (w, name, findings) => fs.writeFileSync(path.join(w.reports, `${name}.json`),
  JSON.stringify({ reviewer: name, findings }));

const DEFECT_FINDING = {
  severity: 'blocking', quote: 'rows.slice(0, limit - 1)',
  problem: 'An export of as many rows as the limit or more returns one row fewer than the limit.',
  fix: 'Return the first limit rows: rows.slice(0, limit).',
  proof: 'failing input: first([1, 2, 3], 3) reaches line 2, where slice(0, 2) returns 2 rows; ' +
    'the limit allows 3.',
  point: 'An export of as many rows as the limit drops the last row that the limit allows.',
  file: 'src/jobs/export.cjs', line: 2,
};

// diffPaths returns the paths of the diff text by the rule of step 1 of "The reviewers": the
// +++ lines, the --- line for a deleted file, git's quotes, both paths of a rename or a copy,
// and diff --git for any other file with no +++ line.
function diffPaths(text) {
  const unquote = (rest) => {
    if (!rest.startsWith('"')) return rest;
    const bytes = [];
    const body = rest.slice(1, -1);
    for (let at = 0; at < body.length; at += 1) {
      if (body[at] !== '\\') {
        bytes.push(...Buffer.from(body[at]));
      } else if (/^[0-7]{3}$/.test(body.slice(at + 1, at + 4))) {
        bytes.push(parseInt(body.slice(at + 1, at + 4), 8));
        at += 3;
      } else {
        at += 1;
        bytes.push(...Buffer.from({ t: '\t', n: '\n' }[body[at]] || body[at]));
      }
    }
    return Buffer.from(bytes).toString('utf8');
  };
  const name = (rest) => unquote(rest.replace(/\t$/, '')).slice(2);
  const paths = [];
  let header = false;
  let before = null;
  for (const line of text.split('\n')) {
    const moved = /^(?:rename|copy) (?:from|to) (.*)$/.exec(line);
    if (line.startsWith('diff --git ')) {
      if (header) paths.push(header);
      const both = line.slice('diff --git '.length);
      header = both.slice(2, (both.length - 1) / 2);
    } else if (moved) {
      paths.push(unquote(moved[1]));
      header = false;
    } else if (line.startsWith('--- ')) {
      before = line.slice(4);
    } else if (line.startsWith('+++ ')) {
      const rest = line.slice(4);
      paths.push(rest === '/dev/null' ? name(before) : name(rest));
      header = false;
    }
  }
  if (header) paths.push(header);
  return [...new Set(paths)];
}

// reviewers does "The reviewers" of the skill up to the starts: the paths of the change, then
// those of each folder in repositories of the input file, then panel with the names of the six
// members. It also writes w.folderPaths, the paths with the name of each other folder, for
// screens. It returns the names that panel starts, in order.
function reviewers(w, call, previous) {
  const files = path.join(w.artifacts, '.notes/changed-files.txt');
  fs.mkdirSync(path.dirname(files), { recursive: true });
  const session = JSON.parse(read(w.inputs)).qory.review_session;
  const folders = [session, ...(session.repositories || [])];
  const paths = new Set(folders.flatMap((one) => diffPaths(read(one.diff))));
  fs.writeFileSync(files, `${[...paths].join('\n')}\n`);
  w.folderPaths = path.join(w.artifacts, '.notes/folder-paths.txt');
  fs.writeFileSync(w.folderPaths, `${folders.flatMap((one, at) => diffPaths(read(one.diff))
    .map((file) => (at ? `${one.name}: ${file}` : file))).join('\n')}\n`);
  const panel = call('panel', '--names', [...REVIEWERS, ...GROUP].join(', '), '--files', files,
    ...(previous ? ['--previous', previous] : []));
  assert.equal(panel.status, 0, panel.out);
  return panel.lines.map((line) => /^Start: ([a-z-]+),/.exec(line))
    .filter(Boolean).map((match) => match[1]);
}

// countReads runs body and returns how often it opened or read the file.
function countReads(file, body) {
  const opened = { count: 0 };
  const [open, readFile] = [fs.openSync, fs.readFileSync];
  fs.openSync = (target, ...rest) => {
    if (String(target) === file) opened.count += 1;
    return open(target, ...rest);
  };
  fs.readFileSync = (target, ...rest) => {
    if (String(target) === file) opened.count += 1;
    return readFile(target, ...rest);
  };
  try {
    return { result: body(), count: opened.count };
  } finally {
    [fs.openSync, fs.readFileSync] = [open, readFile];
  }
}

const roundOf = (w, call, names, previous) => call('findings', 'round', w.reports, '--reviewers',
  names.join(','), '--suite', w.suite, ...(previous ? ['--previous', previous] : []));

test('a planted defect gives changes-requested with the finding and its proof', () => {
  const w = work(DEFECT);
  const call = session(w);
  const names = reviewers(w, call);
  // The three with no paths start for every change; of the others, the change in src/jobs/
  // starts only failure-reviewer.
  assert.deepEqual(names, [...REVIEWERS, 'failure-reviewer']);
  report(w, 'code-reviewer', [DEFECT_FINDING]);
  for (const name of names.slice(1)) report(w, name, []);
  const round = roundOf(w, call, names);
  assert.equal(round.status, 1, round.out);
  assert.deepEqual(round.lines.slice(0, 2), [
    `Blocking finding of code-reviewer, src/jobs/export.cjs:2: ${DEFECT_FINDING.point}`,
    `  Proof: ${DEFECT_FINDING.proof}`]);
  // findings round writes no file and records no verdict: qory posts the reports and sends
  // the verdict after the session.
  assert.deepEqual(written(w, names), { checkout: '', reports: [] });
  assert.deepEqual(logOf(w), []);
  // The session wrote nothing into the checkout.
  assert.equal(git(w.repo, w.env, 'status', '--porcelain'), '');
});

test('a change in another folder counts for panel, notes and screens, and its finding has the ' +
  'name of the folder', () => {
  const w = screenWork('Tests', []);
  // A role note of the reviewers for the migrations.
  fs.writeFileSync(path.join(w.home, 'role-notes.json'), JSON.stringify({ notes: [{
    name: 'migration-review', roles: ['agents/reviewers'], paths: ['db/migrations/**'],
    module: 'example-web', layer: 0 }] }));
  fs.mkdirSync(path.join(w.home, 'skills/migration-review'), { recursive: true });
  fs.writeFileSync(path.join(w.home, 'skills/migration-review/SKILL.md'),
    '---\nname: migration-review\n---\n\nRead each migration.\n');
  const call = session(w);
  const notes = () => call('notes', 'code-reviewer', '--files', w.paths);
  assert.ok(!reviewers(w, call).includes('data-reviewer'));
  assert.match(notes().out, /^No role note: /);
  assert.equal(screens(w).status, 0);
  // The other folder changes the file that the first one changes, and two more.
  const diff = path.join(path.dirname(w.diff), 'commit-web-35-1a2b3c4d.diff');
  const added = (file, line) => [`diff --git a/${file} b/${file}`, 'new file mode 100644',
    '--- /dev/null', `+++ b/${file}`, '@@ -0,0 +1 @@', `+${line}`, ''].join('\n');
  fs.writeFileSync(diff, read(w.diff) + added('db/migrations/2.sql', 'DROP TABLE orders;') +
    added('src/pages/list.cjs', 'module.exports = {};'));
  const inputs = JSON.parse(read(w.inputs));
  inputs.qory.review_session.repositories = [{ name: 'web-35-1a2b3c4d',
    folder: '.qory/change-requests/web-35-1a2b3c4d', base: w.start, commit: w.head,
    commit_folder: w.repo, diff }];
  inputs.qory.change_requests = [{ name: 'web-35-1a2b3c4d', why: 'source',
    folder: '.qory/change-requests/web-35-1a2b3c4d' }];
  fs.writeFileSync(w.inputs, JSON.stringify(inputs));
  fs.copyFileSync(w.inputs, path.join(w.home, 'inputs.json'));
  const names = reviewers(w, call);
  // The paths have no name of a folder, so the globs match them as qory's do, and the path
  // that both diffs have is there once.
  assert.equal(read(w.paths), 'src/jobs/export.cjs\ndb/migrations/2.sql\nsrc/pages/list.cjs\n');
  assert.ok(names.includes('data-reviewer'), names.join(','));
  const noted = notes();
  assert.equal(noted.status, 0, noted.out + noted.err);
  assert.match(noted.out, /^Pass the notes file to code-reviewer: /m);
  // screens gets each path of the other folder with its name, and shows it so.
  assert.equal(read(w.folderPaths), 'src/jobs/export.cjs\nweb-35-1a2b3c4d: src/jobs/export.cjs\n' +
    'web-35-1a2b3c4d: db/migrations/2.sql\nweb-35-1a2b3c4d: src/pages/list.cjs\n');
  const list = path.join(w.artifacts, '.notes', 'screen-files.txt');
  const screen = screens({ ...w, paths: w.folderPaths }, ['--list', list]);
  assert.equal(screen.status, 1, screen.out + screen.err);
  assert.equal(screen.lines[0], 'needs a demo criterion for a screen change: web-35-1a2b3c4d: ' +
    'src/pages/list.cjs');
  assert.deepEqual(passedLines(screen.lines), ['Check the review for screen changes: no screen ' +
    'rule matches 1 of 4 changed files: web-35-1a2b3c4d: db/migrations/2.sql.']);
  // The go-back point shows the file with the name of its folder.
  const back = sessionWith(w, '2')('go-back', '--inputs', w.inputs, '--screens', list);
  assert.equal(back.status, 1, back.out + back.err);
  assert.equal(back.lines[0], 'The change alters a screen that has no demo in the acceptance ' +
    'criteria: web-35-1a2b3c4d: src/pages/list.cjs.');
  for (const name of names) report(w, name, []);
  report(w, 'data-reviewer', [{ ...DEFECT_FINDING,
    file: 'web-35-1a2b3c4d: db/migrations/2.sql', line: 1 }]);
  const round = roundOf(w, call, names);
  assert.equal(round.status, 1, round.out);
  assert.equal(round.lines[0], 'Blocking finding of data-reviewer, web-35-1a2b3c4d: ' +
    `db/migrations/2.sql:1: ${DEFECT_FINDING.point}`);
  // The later rounds read the finding as qory stores it, with the same file.
  const previous = path.join(path.dirname(w.inputs), 'open-findings.json');
  fs.writeFileSync(previous, JSON.stringify({ round: 1, findings: [{ ...DEFECT_FINDING, id: 'f1',
    stage: 'review', source: { kind: 'reviewer', name: 'data-reviewer' }, state: 'open',
    disputed: false, replies: [], file: 'web-35-1a2b3c4d: db/migrations/2.sql', line: 1 }] }));
  assert.ok(reviewers(w, call, previous).includes('data-reviewer'));
  report(w, 'data-reviewer', []);
  assert.equal(roundOf(w, call, names, previous).lines[0], 'Blocking finding f1 of ' +
    'data-reviewer, web-35-1a2b3c4d: db/migrations/2.sql:1, open and not in its report: ' +
    DEFECT_FINDING.point);
  assert.equal(call('findings', 'open', previous).lines[0], 'Fix first: f1 (blocking, from ' +
    `data-reviewer, web-35-1a2b3c4d: db/migrations/2.sql:1): ${DEFECT_FINDING.point}`);
});

// written returns the files of the session's folders that no reviewer writes: the checkout's
// changes and each file of the report folder that is no report.
function written(w, names) {
  const reports = new Set(names.map((name) => `${name}.json`));
  return { checkout: git(w.repo, w.env, 'status', '--porcelain'),
    reports: fs.readdirSync(w.reports).filter((name) => !reports.has(name)) };
}

test('a clean change gives no blocking finding, reads the suite result once and writes no ' +
  'build report', () => {
  const w = work(CLEAN);
  const call = session(w);
  const names = reviewers(w, call);
  for (const name of names) report(w, name, []);
  const { result: round, count } = countReads(w.suite, () => roundOf(w, call, names));
  assert.equal(round.status, 0, round.out);
  assert.equal(count, 1);
  assert.equal(round.lines.at(-1), `Checked ${names.length} reports and the suite result: 0 ` +
    'blocking, 0 non-blocking open findings; 0 closed.');
  assert.deepEqual(logOf(w), []);
  // The session wrote no build report, no submission text and nothing into the checkout.
  assert.deepEqual(written(w, names), { checkout: '', reports: [] });
  const files = [w.repo, w.artifacts, w.reports].flatMap((dir) =>
    fs.readdirSync(dir, { recursive: true }).map(String));
  assert.deepEqual(files.filter((name) => /(?:^|\/)(?:pull-request\.json|build-report\.md)$/
    .test(name)), []);
  assert.equal(fs.existsSync(path.join(w.repo, '.qory')), false);
});

// shortcut: the session does the ledger check with its file tool, so no harness code computes
// the line of the deliverables that are not built or the line of the open step, and the tests
// of the ledger check assert the text of the skill only; replace them with a run of the verb
// when a verb prints the lines.
test('a planned deliverable that is not built gives changes-requested with no point', () => {
  const ledger = section(WORKFLOW, 'The ledger check');
  // The decisions, in their order: no build plan, a ledger that cannot be read, then a
  // deliverable that is not built or an open step.
  inOrder(ledger, 'Then decide, in this order, and go no further when a case ends the run:',
    'the work item has no build plan. Start nothing and end as "Points" lists',
    'When the ledger of item 2 exists and cannot be read, end as "Failures" lists',
    'When one or more deliverables are not built, or the build has an open step, end as ' +
      '"Changes requested" lists');
  says(ledger, 'the line "<k> of <n> planned changes are not built: <list>."');
  says(ledger, 'With one, write "1 of <n> planned changes is not built".');
  says(ledger, 'While the line has more than 500 characters, cut each Change cell to its ' +
    'first 8 words and "...", then leave out the last item and end with "and <m> more"');
  says(section(WORKFLOW, 'Changes requested'), 'Run `<qory> run verdict changes-requested` ' +
    'with no point');
  // The session starts no reviewer and runs no findings round: it records the verdict.
  const w = work(CLEAN, SUITES.passed, 'failed');
  const call = session(w);
  assert.equal(qory(w, call, 'run', 'verdict', 'changes-requested').status, 0);
  assert.deepEqual(logOf(w), ['run verdict changes-requested']);
  assert.deepEqual(written(w, []), { checkout: '', reports: [] });
});

test('the session runs no lock --verify: its copy of the commit has no git folder', () => {
  // Catches: a step that runs the verb in the review copy, where it exits 3.
  const order = section(WORKFLOW, 'The order of the run');
  says(order, 'Run no `lock --verify` in this session: the verb reads the checkout of the ' +
    'work with git, and the session has a copy of the commit with no git folder.');
  assert.doesNotMatch(order, /checks\.cjs lock/);
  assert.doesNotMatch(WORKFLOW, /locked files? differs?/);
});

test('the session counts a planned deliverable as built only when its newest row is done', () => {
  says(section(WORKFLOW, 'The ledger check'), 'A deliverable `d-<N>` is built when the ledger ' +
    'has a row in `steps` with the `id` `deliverable:d-<N>`, and the row of that id with the ' +
    'highest `pass` has the `state` `done`. Each other deliverable of the plan is not built, ' +
    'also one with no row.');
});

test('the acceptance reviewer leaves to the tools only the cases that they check', () => {
  // Catches: a rule that dismisses a finding of a deliverable whose Files the work branch does
  // not change, in a case where freeze does not check it (verbs/scope.cjs notBuilt).
  const tools = oneLine(section(skill('checking-acceptance'), 'What the tools check'));
  says(tools, 'The run checks these with tools, so a break of them is no finding: a ' +
    'deliverable that is not `done` in the build ledger, a changed path that no Files cell ' +
    'lists, and the build report, which the run writes from its records and checks against ' +
    'them.');
  // The tool checks a deliverable at its freeze only, so a later fix: step can undo it.
  says(tools, 'A tool also checks that the work branch changes the Files of each deliverable, ' +
    'only when it freezes the step of that deliverable: a later `fix:` step that undoes the ' +
    'change is a finding of step 3.');
  // Each case in which notBuilt prints "Did not check that <id> changes its Files".
  says(tools, 'The tool does not check a deliverable with a Files path under `.qory` or in a ' +
    'further repository, or with no Files path in the copy of the first folder. It checks none ' +
    'in a run whose input file has no `qory.branch_base`, or whose checkout lacks the tree of ' +
    '`qory.branch_base`. In those cases, a deliverable whose Files the diff does not change ' +
    'is a finding of step 3.');
  assert.doesNotMatch(tools, /or whose Files the work branch does not change/);
  says(section(skill('checking-acceptance'), 'Earlier findings'), 'Close as `dismissed` each ' +
    'earlier finding that "What the tools check" lists as no finding.');
});

test('a newest row of implement-plan that failed gives the line of the open step', () => {
  const ledger = section(WORKFLOW, 'The ledger check');
  says(ledger, 'of the rows in `steps` whose `workflow` is `implement-plan`, take the one ' +
    'with the latest `started_at`, and of two with the same `started_at`, the one that comes ' +
    'later in `steps`.');
  says(ledger, 'The build has an open step only when that row has the `state` `failed`, and ' +
    'the open step is the `id` of that row, whatever the `kind` of the row.');
  says(ledger, 'the line "The build stopped at the step <id>, which did not finish." ' +
    '`<id>` is the `id` of the row as it is, such as `fix:f1`.');
  // The line has one id, so it has no count, no list and no cut of its length: the cut is
  // that of the planned changes and that of the points of feedback.
  assert.doesNotMatch(oneLine(ledger), /steps of the build|did not finish: /);
  assert.equal(oneLine(ledger).split('more than 500 characters').length, 3);
  const description = WORKFLOW.match(/^description: .*$/m);
  assert.ok(description, 'no description in the front matter');
  says(description[0], 'end with changes requested while a planned deliverable or a point of ' +
    'feedback is not built or the build stopped at a step that did not finish');
});

// implement-plan adds a row plan after a step that needs a change to the build plan. When
// that change fails, the line names the step that needed it, which a person knows.
test('a newest failed change to the build plan gives the line of the step before it', () => {
  const ledger = section(WORKFLOW, 'The ledger check');
  inOrder(ledger, 'take the one with the latest `started_at`',
    'When that row is a failed change to the build plan, the row whose id is plan, take the ' +
      'row before it by the same order: the step that needed the change, which the person ' +
      'knows.',
    'The build has an open step only when that row has the `state` `failed`');
  // The rule, as the skill states it, on the rows of a done step, a blocked fix:f1 and a
  // failed plan change: the open step is fix:f1, not plan.
  const rows = [
    { id: 'deliverable:d-1', workflow: 'implement-plan', state: 'done',
      started_at: '2026-11-18T10:00:00Z' },
    { id: 'fix:f1', workflow: 'implement-plan', state: 'failed',
      started_at: '2026-11-18T10:05:00Z', severity: 'blocking' },
    { id: 'plan', workflow: 'implement-plan', state: 'failed',
      started_at: '2026-11-18T10:09:00Z' },
  ];
  const ordered = rows.filter((row) => row.workflow === 'implement-plan');
  let at = ordered.length - 1;
  if (ordered[at].id === 'plan' && ordered[at].state === 'failed') at -= 1;
  assert.deepEqual([ordered[at].id, ordered[at].state], ['fix:f1', 'failed']);
  assert.doesNotMatch(oneLine(ledger), /`plan`/);
});

test('an older failed row with a newer done row of another step gives no line', () => {
  const ledger = section(WORKFLOW, 'The ledger check');
  // Only the newest row is read, and only its state: a done row gives no open step.
  inOrder(ledger, 'take the one with the latest `started_at`',
    'The build has an open step only when that row has the `state` `failed`',
    'An older `failed` row never counts: a session of `implement-plan` starts no step ' +
      'after one that fails, so a later session either began that step again or did not ' +
      'need it.');
  says(ledger, 'After the `resume` of step 1 of "The order of the run", each row is `done` or ' +
    '`failed`.');
});

test('a newer row of another workflow neither hides nor becomes the open step', () => {
  const ledger = section(WORKFLOW, 'The ledger check');
  inOrder(ledger, 'of the rows in `steps` whose `workflow` is `implement-plan`, take the ' +
    'one with the latest `started_at`',
  'A row of another workflow, such as a row of `plan-implementation`, is never that row, also ' +
    'when it started later.',
  'The build has an open step only when that row has the `state` `failed`');
});

test('a newest row that is a failed deliverable of the plan gives the first line only', () => {
  const ledger = section(WORKFLOW, 'The ledger check');
  inOrder(ledger, 'with the line of each of these two cases that applies, on separate ' +
    'lines, the line of the deliverables first:',
  'One or more deliverables are not built: the line "<k> of <n> planned changes are not ' +
    'built: <list>."',
  'The build has an open step, and it is not the step `deliverable:d-<N>` of a deliverable ' +
    'of the plan: the line "The build stopped at the step <id>',
  'When the open step is the step of a deliverable of the plan, that deliverable is not ' +
    'built and the first line reports it, so write no second line.');
  says(section(WORKFLOW, 'Changes requested'), 'end with each line that the case lists.');
  says(section(WORKFLOW, 'Changes requested'), 'When the command fails, end with the same ' +
    'lines, and the run ends with no verdict.');
});

// The points of feedback that no done row builds: feedback points prints them, with the
// words of each, and the session lists them in the line of changes requested.
test('a point of feedback that is not built ends the run with changes requested and its words', () => {
  const ledger = section(WORKFLOW, 'The ledger check');
  inOrder(ledger, '5. The points of feedback: run `<skill folder>/checks.cjs feedback points` ' +
    'once, from the working folder.',
  'Each line `Fix first: p<N>: <change>` is a point of feedback that a person gave on the ' +
    'change and that no done row `fix:p<N>` after the newest done row `revert` that qory ' +
    'pushed builds, and the ' +
    'line `Words of p<N>: <words>` ' +
    'after it has the person\'s words.',
  'With 2 or 3, end as "Failures" lists for the checks script.',
  'Then decide, in this order',
  'When one or more deliverables are not built, or the build has an open step',
  'When one or more points of feedback of item 5 are not built, end as "Changes requested" ' +
    'lists, with the line "<k> of <n> points of feedback are not built: <list>."');
  says(ledger, '`<list>` is each of them in the order of `feedback points`, as its id and its ' +
    'words in quotes, joined by ", ", such as `p1, "Add a header row"`. With one, write "1 of ' +
    '<n> points of feedback is not built".');
  // The open step keeps its line as it was.
  says(ledger, 'the line "The build stopped at the step <id>, which did not finish."');
});

test('the ledger check has no list of the kinds of steps', () => {
  const ledger = section(WORKFLOW, 'The ledger check');
  // The rule reads the workflow, the time and the state of a row, so of the ids of the
  // ledger the text has only the two examples, and it gives no kind.
  assert.deepEqual([...new Set(ledger.match(/\b[a-z-]+:[a-z]+-?(?:<N>|\d+)/g))].sort(),
    ['deliverable:d-<N>', 'fix:f1', 'fix:f<N>', 'fix:p<N>']);
  assert.doesNotMatch(ledger, /`(?:script|plan|checks|small-change)`/);
  assert.doesNotMatch(ledger, /`kind` (?:is|of) `/);
});

test('a reviewer that writes no report gives one blocking finding', () => {
  const w = work(CLEAN);
  const call = session(w);
  const names = reviewers(w, call);
  for (const name of names.filter((one) => one !== 'test-reviewer')) report(w, name, []);
  const round = roundOf(w, call, names);
  assert.equal(round.status, 1, round.out);
  assert.deepEqual(round.lines, ['Blocking finding of test-reviewer: Reviewer test-reviewer ' +
    'wrote no report.', `Checked ${names.length} reports and the suite result: 1 blocking, ` +
    '0 non-blocking open findings; 0 closed.']);
  assert.deepEqual(written(w, names), { checkout: '', reports: [] });
});

test('a suite that failed is one blocking finding of full-suite', () => {
  const w = work(CLEAN, SUITES.failed);
  const call = session(w);
  const names = reviewers(w, call);
  for (const name of names) report(w, name, []);
  const round = roundOf(w, call, names);
  assert.equal(round.status, 1, round.out);
  assert.equal(round.lines[0], 'Blocking finding of full-suite: The full suite failed.');
});

test('round 1 has no previous_findings, and a later round passes its path the same way', () => {
  const w = work(CLEAN);
  assert.equal(Object.hasOwn(JSON.parse(read(w.inputs)).qory.review_session,
    'previous_findings'), false);
  const call = session(w);
  const names = reviewers(w, call);
  for (const name of names) report(w, name, []);
  assert.equal(roundOf(w, call, names).status, 0);
});

test('a later round starts each reviewer with an open finding, which stays open until its ' +
  'report closes it', () => {
  const w = work(CLEAN, SUITES.passed, 'done', 2);
  const previous = JSON.parse(read(w.inputs)).qory.review_session.previous_findings;
  const call = session(w);
  // data-reviewer has no path of the change, and starts for its open finding f2.
  const names = reviewers(w, call, previous);
  assert.ok(names.includes('data-reviewer'), names.join(','));
  assert.ok(!reviewers(w, call).includes('data-reviewer'));
  for (const name of names) report(w, name, []);
  const left = roundOf(w, call, names, previous);
  assert.equal(left.status, 1, left.out);
  assert.equal(left.lines[0], 'Blocking finding f1 of code-reviewer, open and not in its ' +
    `report: ${DEFECT_FINDING.point}`);
  // A report closes its finding by id; the finding of another reviewer stays with it.
  const close = (name, id) => fs.writeFileSync(path.join(w.reports, `${name}.json`),
    JSON.stringify({ reviewer: name, findings: [], closes: [{ id, state: 'fixed',
      reason: 'The export returns the first limit rows.' }] }));
  close('code-reviewer', 'f1');
  close('data-reviewer', 'f2');
  const closed = roundOf(w, call, names, previous);
  assert.equal(closed.status, 0, closed.out);
  assert.equal(closed.lines.at(-1), `Checked ${names.length} reports and the suite result: 0 ` +
    'blocking, 0 non-blocking open findings; 2 closed.');
  close('code-reviewer', 'f2');
  const other = roundOf(w, call, names, previous);
  assert.equal(other.status, 1, other.out);
  // A report that closes the finding of another reviewer counts as no report, and the
  // reviewer's open finding stays open.
  assert.deepEqual(other.lines.slice(0, 2), ['Blocking finding of code-reviewer: Remove f2 ' +
    "from the closed findings in code-reviewer's report: f2 is not a finding of that reviewer.",
  `Blocking finding f1 of code-reviewer, open and not in its report: ${DEFECT_FINDING.point}`]);
  assert.deepEqual(logOf(w), []);
});

// ---- The screen files of the change, in a review session ------------------------------------

// screenWork returns work() made as a review session has it: a working folder with no file
// and no .git, which is also the one path of start_commits, a git on PATH that only writes
// w.gitLog, and the surface rules of a module in the home. The start artifacts are w.store,
// whose build plan alone has the Files src/jobs/export.cjs and the folder src/pages/. The
// artifact folder of the session alone has the acceptance criteria, version 1 with ac-1
// checked by check, and paths as the paths of the change in .notes/changed-files.txt.
function screenWork(check, paths) {
  const w = work(CLEAN);
  w.empty = fresh('empty');
  w.gitLog = path.join(w.bin, 'git-log');
  fs.writeFileSync(path.join(w.bin, 'git'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${w.gitLog}'\n` +
    'exit 1\n', { mode: 0o755 });
  fs.mkdirSync(path.join(w.home, 'modules', 'example-web'));
  fs.writeFileSync(path.join(w.home, 'modules', 'example-web', 'surface-rules.json'),
    JSON.stringify({ rules: [{ glob: 'src/pages/**', surface: 'browser-screens' },
      { glob: 'src/jobs/**', surface: 'jobs' }], screens: ['browser-screens'] }));
  const index = JSON.parse(read(w.artifacts, 'index.json'));
  index.artifacts.push({ type: 'acceptance-criteria', name: 'main', stage_id: 'st_1',
    approved_version: 'av_ac1', newest_version: 1, changed_after_approval: false,
    versions: [{ id: 'av_ac1', number: 1, writer: { kind: 'run', run_id: 'run_0' }, at: T,
      files: [], approvals: [] }] });
  fs.writeFileSync(path.join(w.artifacts, 'index.json'), JSON.stringify(index));
  fs.writeFileSync(path.join(w.store, 'build-plan/main/v1/build-plan.md'),
    PLAN.replace('`src/jobs/export.cjs`', '`src/jobs/export.cjs`, `src/pages/`'));
  const inputs = JSON.parse(read(w.inputs));
  inputs.qory.start_commits = [{ path: w.empty, commit: w.head }];
  inputs.qory.start_artifacts = w.store;
  // The verb reads the run's ID from the home copy, which qory writes with qory.run_id and
  // with the bytes of the input file.
  inputs.qory.run_id = inputs.qory.run_id || 'run_1';
  fs.writeFileSync(w.inputs, JSON.stringify(inputs));
  fs.copyFileSync(w.inputs, path.join(w.home, 'inputs.json'));
  fs.mkdirSync(path.join(w.artifacts, 'acceptance-criteria/main/v1'), { recursive: true });
  fs.writeFileSync(path.join(w.artifacts, 'acceptance-criteria/main/v1',
    'acceptance-criteria.json'), `${JSON.stringify({ summary: 'One criterion covers the export.',
    criteria: [{ id: 'ac-1', text: 'The export has at most the limit of rows', check }] },
  null, 2)}\n`);
  w.paths = path.join(w.artifacts, '.notes', 'changed-files.txt');
  fs.mkdirSync(path.dirname(w.paths), { recursive: true });
  fs.writeFileSync(w.paths, paths.map((one) => `${one}\n`).join(''));
  return w;
}

// screens runs `screens --inputs <inputs> --files <paths>` from the empty working folder of w,
// with more, its further arguments.
function screens(w, more = [], number = null) {
  const call = session(w);
  if (number !== null) call.env.QORY_SESSION = number;
  let out = '';
  let err = '';
  const first = watch();
  const status = main(['screens', '--inputs', w.inputs, '--files', w.paths, ...more], {
    cwd: w.empty, artifacts: [w.artifacts], env: call.env, plugin: w.plugin, qory: w.qory,
    out: { write: (text) => { out += text; } },
    err: { write: (text) => { err += text; } },
    firstLine: first.firstLine,
  });
  first.check(status, err);
  return { status, out, err, lines: out.split('\n').filter(Boolean) };
}

test('screens runs in a review session: an empty working folder, no .git and no call of git',
  () => {
  const changed = ['src/jobs/export.cjs', 'src/pages/list.cjs'];
  // No Demo: criterion: the folder cell of the Files does not cover the screen file.
  const bare = screenWork('Tests', changed);
  const found = screens(bare);
  assert.equal(found.status, 1, found.out + found.err);
  assert.deepEqual(found.lines, ['needs a demo criterion for a screen change: ' +
    'src/pages/list.cjs', 'Checked 1 screen file against build plan version 1: 1 with no ' +
    'demo criterion.']);
  // A live Demo: criterion covers it. The criteria are read in the artifact folder of the
  // session, and the build plan in the start artifacts of the input file.
  const shown = screenWork('Demo: A member sees the list of exports', changed);
  const passed = screens(shown);
  assert.equal(passed.status, 0, passed.out + passed.err);
  assert.deepEqual(passed.lines,
    ['Passed: 1 screen file of 2 changed files, each covered by build plan version 1.']);
  for (const w of [bare, shown]) {
    assert.deepEqual(fs.readdirSync(w.empty), [], 'screens wrote into the working folder');
    assert.equal(fs.existsSync(w.gitLog), false, 'screens called git');
    assert.deepEqual(logOf(w), [], 'screens called qory');
  }
});

// Catches a file of another folder that the Files of the working folder cover, and a call of
// git for a file of another folder in a review session.
test('screens judges a file of another folder by the Files of that folder', () => {
  const changed = ['src/pages/list.cjs', 'web-35-1a2b3c4d: src/pages/list.cjs'];
  const w = screenWork('Demo: A member sees the list of exports', changed);
  const inputs = JSON.parse(read(w.inputs));
  inputs.qory.change_requests = [{ name: 'web-35-1a2b3c4d', why: 'source',
    folder: '.qory/change-requests/web-35-1a2b3c4d' }];
  fs.writeFileSync(w.inputs, JSON.stringify(inputs));
  // `src/pages/` of the working folder covers its file alone.
  const found = screens(w);
  assert.equal(found.status, 1, found.out + found.err);
  assert.deepEqual(found.lines, ['needs a demo criterion for a screen change: ' +
    'web-35-1a2b3c4d: src/pages/list.cjs', 'Checked 2 screen files against build plan ' +
    'version 1: 1 with no demo criterion.']);
  // A Files cell of that folder covers it.
  const plan = path.join(w.store, 'build-plan/main/v1/build-plan.md');
  fs.writeFileSync(plan, read(plan).replace('\n\n## Commands', '\n| d-2 | Show the list. | ' +
    'AC-1, "The export has at most the limit of rows" | `web-35-1a2b3c4d: src/pages/` | n/a |' +
    '\n\n## Commands'));
  const passed = screens(w);
  assert.equal(passed.status, 0, passed.out + passed.err);
  assert.deepEqual(passed.lines,
    ['Passed: 2 screen files of 2 changed files, each covered by build plan version 1.']);
  assert.deepEqual(fs.readdirSync(w.empty), [], 'screens wrote into the working folder');
  assert.equal(fs.existsSync(w.gitLog), false, 'screens called git');
});

// passedLines returns the lines of screens that step 2 of the skill passes to acceptance-reviewer.
const PASSED = 'Check the review for screen changes: ';
const passedLines = (lines) => lines.filter((line) => line.startsWith(PASSED));

test('with no rules that find screens, or a file that no rule matches, the session passes the ' +
  'line of screens and the acceptance reviewer judges the change from the diff', () => {
  // No module has surface rules: screens exits 0 with one line, which the session passes.
  const none = screenWork('Tests', ['src/pages/list.cjs']);
  fs.rmSync(path.join(none.home, 'modules', 'example-web', 'surface-rules.json'));
  const stale = path.join(none.artifacts, '.notes', 'screen-files.txt');
  fs.writeFileSync(stale, 'no screen rule matches: an/earlier/run.md\n');
  const noRules = screens(none, ['--list', stale]);
  assert.equal(noRules.status, 0, noRules.out + noRules.err);
  assert.equal(read(stale), '');
  assert.deepEqual(passedLines(noRules.lines),
    ['Check the review for screen changes: no module has rules that find screens.']);
  // A file that no rule matches, as the only file of the change: the same, with its count.
  const unknown = screens(screenWork('Tests', ['docs/guide.md']));
  assert.equal(unknown.status, 0, unknown.out + unknown.err);
  assert.deepEqual(passedLines(unknown.lines),
    ['Check the review for screen changes: no screen rule matches 1 changed file.']);
  // A "Passed:" line is not passed.
  const known = screens(screenWork('Tests', ['src/jobs/export.cjs']));
  assert.equal(known.status, 0, known.out + known.err);
  assert.deepEqual(passedLines(known.lines), []);
  // A file that no rule matches, beside a file that a rule matches: the session passes the
  // line that lists it, and not the line of the screen file, which is no finding.
  const mixed = screens(screenWork('Tests', ['docs/guide.md', 'src/pages/list.cjs']));
  assert.equal(mixed.status, 1, mixed.out + mixed.err);
  assert.equal(mixed.lines[0], 'needs a demo criterion for a screen change: src/pages/list.cjs');
  assert.deepEqual(passedLines(mixed.lines), ['Check the review for screen changes: no screen ' +
    'rule matches 1 of 2 changed files: docs/guide.md.']);
  // With more than 20 files that no rule matches, the line lists 20, and the file of --list
  // has each of them, for the reviewer to judge those and no screen file that the script found.
  const docs = Array.from({ length: 22 }, (_, at) => `docs/page-${String(at).padStart(2, '0')}.md`);
  const wide = screenWork('Tests', [...docs, 'src/pages/list.cjs']);
  const list = path.join(wide.artifacts, '.notes', 'screen-files.txt');
  const most = screens(wide, ['--list', list]);
  assert.equal(most.status, 1, most.out + most.err);
  assert.deepEqual(passedLines(most.lines), ['Check the review for screen changes: no screen ' +
    `rule matches 22 of 23 changed files: ${docs.slice(0, 20).join(', ')}, and 2 more.`]);
  assert.deepEqual(read(list).split('\n').filter(Boolean),
    ['needs a demo criterion for a screen change: src/pages/list.cjs',
      ...docs.map((one) => `no screen rule matches: ${one}`)]);
  // In a session with a number, the list has the mark of that session, for the end check;
  // with none, it has no mark.
  assert.ok(!fs.existsSync(`${list}.session`));
  assert.equal(screens(wide, ['--list', list], '3').status, 1);
  assert.equal(JSON.parse(read(`${list}.session`)).session, 3);
  // go-back --screens reads that file as screens wrote it: the one screen file is its point.
  const back = builtWork([{ id: 'deliverable:d-1', state: 'done', base: 'a'.repeat(40) }]);
  assert.equal(goBack(back, '--screens', list).status, 1);
  assert.deepEqual(JSON.parse(read(back.w.artifacts, '.reports', 'go-back.json')), [{ text:
    'The change alters a screen that has no demo in the acceptance criteria: ' +
    'src/pages/list.cjs.', action: 'go_back' }]);
  // When no rule matches any path, the file lists each path too.
  const only = screenWork('Tests', docs);
  const whole = path.join(only.artifacts, '.notes', 'screen-files.txt');
  assert.equal(screens(only, ['--list', whole]).status, 0);
  assert.deepEqual(read(whole).split('\n').filter(Boolean),
    docs.map((one) => `no screen rule matches: ${one}`));

  const reviewers = section(WORKFLOW, 'The reviewers');
  says(reviewers, 'When no module has rules that find screens, or no rule matches any path of ' +
    'the change, it prints one line that starts with `Check the review for screen changes: `: ' +
    'the script checked no file, so the reviewer judges the change from the diff.');
  says(reviewers, 'When a rule matches some paths of the change and no rule matches others, it ' +
    'also prints such a line, which lists those others: the reviewer judges them from the diff.');
  assert.doesNotMatch(oneLine(reviewers), /changes nothing in the review/);
  const checking = skill('checking-acceptance');
  const steps = section(checking, 'Review of the acceptance');
  says(steps, 'When the script did not check some files of the change, the session of ' +
    '`review-implementation` copies its line that starts with `Check the review for screen ' +
    'changes: ` into your prompt, after the path of the input file.');
  says(steps, 'With that line, judge those files from the diff: - When the line ' +
    'lists paths after "changed files: ", no rule matches those paths, though a rule matches ' +
    'other files of the change: judge each path that it lists. When the line ends with ", and ' +
    '<n> more.", it lists only the first 20, and the path of a file follows it in your prompt: ' +
    'read that file, and judge the path of each of its lines `no screen rule matches: <path>`. ' +
    '- Else no module has rules that find screens, or no rule matches any path of ' +
    'the change, so the script checked no file: judge each file of the change. When no live ' +
    'criterion has a `check` that starts with `Demo: `, find each file that you judge whose ' +
    'lines change what a person sees on a screen of the product, such as a text, a field or a ' +
    'button. Judge by the lines of the diff, not by the name or the kind of the file.');
  says(steps, 'Judge the `file` of each other earlier finding of this step from the diff again');
  // A judged finding is blocking with a failing input, never judgement alone.
  const [blocking] = oneLine(section(checking, 'Blocking in this area'))
    .split('- `non-blocking`: ');
  says(blocking, 'the proof is a `failing input`: the path, the lines of the diff that change ' +
    'what a person sees, and the version of the acceptance criteria, in which no live ' +
    'criterion has a `check` that starts with `Demo: `.');
  says(section(checking, 'Check list'), 'With the line `Check the review for screen changes: ` ' +
    'and no live `Demo:` criterion, each file that you judge after that line, whose lines ' +
    'change what a person sees on a screen, has a `blocking` finding.');
  // A report with a judged finding passes the check of the round.
  const w = work(CLEAN);
  const file = 'src/pages/list.cjs';
  report(w, 'code-reviewer', []);
  report(w, 'test-reviewer', []);
  report(w, 'acceptance-reviewer', [{ severity: 'blocking',
    quote: "+  title: 'Exports of the month',",
    problem: 'The change renames the title of the list of exports, and no criterion plans a ' +
      'demo of it.',
    fix: `Either a member adds a demo of the screen in ${file} to the acceptance criteria, ` +
      `or the change to ${file} is undone.`,
    proof: `failing input: the line "+  title: 'Exports of the month'," of ${file} changes ` +
      'the title that a person sees; acceptance criteria version 1 has no live criterion ' +
      'whose check starts with "Demo: ".',
    point: `The change alters a screen that the acceptance criteria plan no demo for: ${file}.`,
    file }]);
  const round = session(w)('findings', 'round', w.reports, '--reviewers', REVIEWERS.join(','),
    '--suite', w.suite);
  assert.equal(round.status, 1, round.out + round.err);
  assert.ok(round.out.includes(`plan no demo for: ${file}.`), round.out);
  assert.doesNotMatch(round.out, /wrote no valid report|has a proof/);
});

test('the rule of step 1 reads each path of a git diff whole', () => {
  const repo = fresh('paths');
  const env = { ...process.env, HOME: fresh('user'), GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Sam Example', GIT_AUTHOR_EMAIL: 'sam@example.com',
    GIT_COMMITTER_NAME: 'Sam Example', GIT_COMMITTER_EMAIL: 'sam@example.com' };
  const put = (name, bytes) => {
    fs.mkdirSync(path.dirname(path.join(repo, name)), { recursive: true });
    fs.writeFileSync(path.join(repo, name), bytes);
  };
  git(repo, env, 'init', '-q');
  put('src/old.js', 'gone\n');
  put('img/logo.bin', Buffer.from([0, 1, 2]));
  const kept = 'one\ntwo\nthree\nfour\nfive\n';
  put('src/moved.js', kept);
  put('src/edited.js', `${kept}six\n`);
  git(repo, env, 'add', '-A');
  git(repo, env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Start');
  const start = git(repo, env, 'rev-parse', 'HEAD');
  fs.rmSync(path.join(repo, 'src/old.js'));
  // Two renames: one with the same text, so no +++ line, and one with a changed line.
  fs.rmSync(path.join(repo, 'src/moved.js'));
  put('lib/a b/moved.js', kept);
  fs.rmSync(path.join(repo, 'src/edited.js'));
  put('lib/edited.js', `${kept}seven\n`);
  put('img/logo.bin', Buffer.from([0, 1, 3]));
  for (const name of ['docs/a b/c.md', 'src/"q".js', 'src/café.js']) put(name, 'x\n');
  git(repo, env, 'add', '-A');
  git(repo, env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Change');
  const text = git(repo, env, 'diff', '-M', start, 'HEAD');
  assert.match(text, /\nrename from src\/moved\.js\nrename to lib\/a b\/moved\.js\n(?!---)/);
  assert.match(text, /\nrename from src\/edited\.js\nrename to lib\/edited\.js\n/);
  const want = git(repo, env, 'diff', '--name-only', '-z', '--no-renames', start, 'HEAD')
    .split('\0').filter(Boolean);
  assert.deepEqual(diffPaths(text).sort(), want.sort());
});

// ---- built: a last session of implement-plan that built nothing ----------------------------

// builtWork returns a checkout of work and a call of a session with the number session, whose
// ledger copy has rows, each a row of implement-plan of the run of the call, of session 1,
// with the base of the review commit, unless the row sets them.
function builtWork(rows, session = '2', feedback = null) {
  const w = work(CLEAN);
  const call = sessionWith(w, session);
  // The run of the session is qory.run_id of the home copy, which built reads; the rows of
  // the ledger have the same id.
  const inputs = JSON.parse(read(w.inputs));
  inputs.qory.run_id = call.env.QORY_RUN_ID;
  fs.writeFileSync(w.inputs, JSON.stringify(inputs));
  fs.copyFileSync(w.inputs, path.join(w.home, 'inputs.json'));
  const ledger = { steps: rows.map((row) => ({ pass: 1, kind: String(row.id).split(':')[0],
    workflow: 'implement-plan', run: call.env.QORY_RUN_ID, session: 1, inputs: 'a'.repeat(64),
    base: w.head, attempts: [], replays: 0, started_at: T, ended_at: T, ...row })),
  escalations: [] };
  fs.writeFileSync(path.join(w.artifacts, '.reports/build-ledger.json'), JSON.stringify(ledger));
  if (feedback) {
    const index = JSON.parse(read(w.artifacts, 'index.json'));
    index.artifacts.push({ type: 'feedback', name: 'main', approved_version: null,
      newest_version: 1, versions: [{ id: 'av_fb1', number: 1,
        writer: { kind: 'run', run_id: 'run_0' }, at: T, files: [] }] });
    fs.writeFileSync(path.join(w.artifacts, 'index.json'), JSON.stringify(index));
    fs.mkdirSync(path.join(w.artifacts, 'feedback/main/v1'), { recursive: true });
    fs.writeFileSync(path.join(w.artifacts, 'feedback/main/v1/feedback.json'),
      JSON.stringify(feedback));
  }
  return { w, call, built: () => call('built', '--inputs', w.inputs) };
}

// sessionWith returns a call of session, with QORY_SESSION set to number, or unset for null.
function sessionWith(w, number) {
  const call = session(w);
  if (number === null) delete call.env.QORY_SESSION;
  else call.env.QORY_SESSION = number;
  return call;
}

const NOTHING = (w) => `run verdict changes-requested --points ${path.join(w.artifacts,
  '.reports', 'nothing-built.json')}`;
const RECORDED = 'Start no reviewer: the run recorded changes-requested with that point.';
const STOP = 'Blocked: needs a change to the build plan: add src/jobs/header.cjs to d-1.';

test('the session runs built before the ledger check, and starts no reviewer on exit 1', () => {
  const order = section(WORKFLOW, 'The order of the run');
  inOrder(order, '3. When `work-item show` printed a `run.id`, run ' +
    '`<skill folder>/checks.cjs go-back --inputs <inputs>` from the working folder, then ' +
    '`<skill folder>/checks.cjs built --inputs <inputs>`.',
  // go-back comes first: a step that stopped on a criterion is also a session that built
  // nothing, or an open step, and each of those would end as a point run_again.
  'When `go-back` exits with 1, a step of that session stopped on a criterion that it cannot ' +
    'meet, an answer that it cannot follow, a screen file with no demo criterion, a file ' +
    'that the plan does not list or a fourth change to the build plan in the run: the plan ' +
    'must change.',
  'recorded it with no point because qory refused the points, or printed that `qory run ' +
    'verdict` failed.',
  'Run no `built`, start no reviewer, run no verdict, and end with the lines that `go-back` ' +
    'printed before its last line, the points.',
  'With 1, that session built nothing: `built` recorded `changes-requested` with one point, ' +
    'recorded it with no point because qory refused the points, or ' +
    'printed that `qory run verdict` failed. Start no reviewer, run no verdict, and end with ' +
    'the first line that `built` printed, the point.',
  '4. Do "The ledger check".', '5. Do "The lock", then "The reviewers", then "The round".');
  // The session has a copy of the commit with no git folder, so no step runs lock --verify.
  assert.doesNotMatch(order, /checks\.cjs lock/);
});

test('built records changes-requested with one point when the last session built nothing', () => {
  const FEEDBACK = { sources: [], points: [{ id: 'p1', source: 'gd_1', sort: 'fix',
    quote: 'The export has no header row.', change: 'Add a header row to the export.' }] };
  // A step that needs a change to the build plan, with the plan row of the session done.
  let { w, built } = builtWork([{ id: 'fix:p1', state: 'failed', report: `Change: none\n${STOP}` },
    { id: 'plan', state: 'done', pass: 2 }], '2', FEEDBACK);
  let result = built();
  assert.equal(result.status, 1, result.out + result.err);
  const N1 = 'Nothing was built: the fix of the feedback "The export has no header row" needs ' +
    'a change to the build plan, which the run made for the next round.';
  assert.deepEqual(result.lines, [N1, RECORDED]);
  assert.deepEqual(logOf(w), [NOTHING(w)]);
  assert.deepEqual(JSON.parse(read(w.artifacts, '.reports', 'nothing-built.json')),
    [{ text: N1, action: 'run_again' }]);
  // With the plan row failed, or with none, the run could not change the plan; a point with
  // no stored feedback has no words.
  ({ w, built } = builtWork([{ id: 'fix:p1', state: 'failed', report: STOP },
    { id: 'plan', state: 'failed' }]));
  assert.deepEqual(built().lines, ['Nothing was built: the fix of a point of feedback needs a ' +
    'change to the build plan, which the run could not make.', RECORDED]);
  // The point quotes the reason of another report, without a control character or a code mark.
  ({ w, built } = builtWork([{ id: 'deliverable:d-1', state: 'failed',
    report: 'Cause: src/jobs/export.cjs:2 drops the `limit`\u0007 row. More.' }]));
  assert.deepEqual(built().lines, ['Nothing was built: the run could not build the planned ' +
    'change d-1, "Keep the first rows up to the limit": src/jobs/export.cjs:2 drops the limit ' +
    'row.', RECORDED]);
  // The last failed row counts, and the point of a report with no reason has none.
  ({ w, built } = builtWork([{ id: 'script:scenario-1', state: 'failed', report: STOP },
    { id: 'fix:f2', state: 'failed', report: 'Change: none' }]));
  assert.deepEqual(built().lines, ['Nothing was built: the run could not build the fix of a ' +
    'finding.', RECORDED]);
});

// ---- go-back: a change that only the plan makes --------------------------------------------

const WENT_BACK = (w) => `run verdict changes-requested --points ${path.join(w.artifacts,
  '.reports', 'go-back.json')}`;
const CRITERION_STOP = 'Blocked: needs a change to criterion ac-2: the export has no "limit" ' +
  'setting to read. More.';
const ANSWER_STOP = 'Blocked: needs a change to the answer of q4: the mail service sends no ' +
  'attachment.';
const SCREEN_STOP = 'Blocked: needs a demo criterion for a screen change: src/pages/orders.html';
const goBack = (made, ...more) => made.call('go-back', '--inputs', made.w.inputs, ...more);

test('go-back records changes-requested with a go_back point for each criterion, answer and ' +
  'screen file that stopped a step', () => {
  // The session built one change, so built would go on: go-back reads the failed rows alone.
  const made = builtWork([{ id: 'deliverable:d-1', state: 'done', base: 'a'.repeat(40) },
    { id: 'deliverable:d-2', state: 'failed', report: `Change: none\n${CRITERION_STOP}` },
    { id: 'fix:f1', state: 'failed', report: `${ANSWER_STOP}\n${SCREEN_STOP}\n${SCREEN_STOP}` }]);
  // With no stored criteria and no stored questions, the points quote neither.
  const bare = goBack(made);
  assert.equal(bare.status, 1, bare.out + bare.err);
  assert.deepEqual(bare.lines.slice(0, 2), ['An acceptance criterion cannot be met as ' +
    'approved: the export has no \'limit\' setting to read.',
  'The build cannot follow an answer of a member: the mail service sends no attachment.']);
  const index = JSON.parse(read(made.w.artifacts, 'index.json'));
  for (const type of ['acceptance-criteria', 'questions']) {
    index.artifacts.push({ type, name: 'main', approved_version: null, newest_version: 1,
      versions: [{ id: `av_${type}`,
      number: 1, writer: { kind: 'run', run_id: 'run_0' }, at: T, files: [] }] });
    fs.mkdirSync(path.join(made.w.artifacts, type, 'main', 'v1'), { recursive: true });
  }
  fs.writeFileSync(path.join(made.w.artifacts, 'index.json'), JSON.stringify(index));
  fs.writeFileSync(path.join(made.w.artifacts, 'acceptance-criteria/main/v1',
    'acceptance-criteria.json'), JSON.stringify({ summary: 'Two criteria cover the export.',
    criteria: [{ id: 'ac-1', text: 'The export has a header row.', check: 'Tests' },
      { id: 'ac-2', text: 'The export has at most the "limit" of rows. It warns.',
        check: 'Tests' }] }));
  fs.writeFileSync(path.join(made.w.artifacts, 'questions/main/v1', 'questions.json'),
    JSON.stringify({ questions: [{ id: 'q4', state: 'answered', question: 'How is it sent?',
      answer: { option: 'Send the export by mail' } }] }));
  const before = logOf(made.w).length;
  const result = goBack(made);
  assert.equal(result.status, 1, result.out + result.err);
  const points = JSON.parse(read(made.w.artifacts, '.reports', 'go-back.json'));
  assert.deepEqual(points, [
    { text: 'AC-2, "The export has at most the \'limit\' of rows", cannot be met as approved: ' +
      'the export has no \'limit\' setting to read.', action: 'go_back' },
    { text: 'The build cannot follow the answer "Send the export by mail": the mail service ' +
      'sends no attachment.', action: 'go_back' },
    { text: 'The change alters a screen that has no demo in the acceptance criteria: ' +
      'src/pages/orders.html.', action: 'go_back' }]);
  assert.deepEqual(result.lines, [...points.map((one) => one.text),
    'Start no reviewer: the run recorded changes-requested with those points.']);
  assert.deepEqual(logOf(made.w).slice(before), [WENT_BACK(made.w)]);
  // The points have the mark of the session, for the end check.
  assert.deepEqual(JSON.parse(read(made.w.artifacts, '.reports', 'go-back.json.session')),
    { run: made.call.env.QORY_RUN_ID, session: 2 });
  // The session of the review records no other verdict after it: built is not reached, and a
  // step that only fails stays a point run_again of built.
  const first = builtWork([{ id: 'deliverable:d-1', state: 'failed', report: CRITERION_STOP }]);
  assert.equal(goBack(first).status, 1);
  assert.equal(JSON.parse(read(first.w.artifacts, '.reports', 'go-back.json')).length, 1);
});

test('go-back records one go_back point for the files that the plan does not list', () => {
  const line = (name) => `Blocked: needs a file that the plan does not list: app/${name}.tsx`;
  const made = builtWork([{ id: 'deliverable:d-1', state: 'failed',
    report: `${['a', 'b', 'a', 'c', 'd'].map(line).join('\n')}\n` }]);
  const result = goBack(made);
  assert.equal(result.status, 1, result.out + result.err);
  assert.deepEqual(JSON.parse(read(made.w.artifacts, '.reports', 'go-back.json')), [{ text:
    'The change needs a file that the plan does not list: app/a.tsx, app/b.tsx, app/c.tsx, ' +
    'and 1 more.', action: 'go_back' }]);
  const one = builtWork([{ id: 'deliverable:d-1', state: 'failed', report: line('a') }]);
  assert.equal(goBack(one).lines[0],
    'The change needs a file that the plan does not list: app/a.tsx.');
});

test('go-back records one go_back point for a step at the limit of changes to the build plan',
  () => {
  const report = 'Blocked: needs the build plan done again: the run started 3 changes to ' +
    'the build plan.\nBlocked: needs a change to the build plan: the header needs `src/csv.cjs`.\n';
  const made = builtWork([{ id: 'deliverable:d-1', state: 'failed', report }]);
  const result = goBack(made);
  assert.equal(result.status, 1, result.out + result.err);
  const points = JSON.parse(read(made.w.artifacts, '.reports', 'go-back.json'));
  assert.equal(points.length, 1);
  assert.equal(points[0].action, 'go_back');
  assert.match(points[0].text,
    /^Qory could not change the build plan for the planned change d-1.*, so it is not built\.$/);
  // The line of the writer alone, with no line of the script, is no cause.
  const other = builtWork([{ id: 'deliverable:d-1', state: 'failed',
    report: 'Blocked: needs a change to the build plan: the header needs `src/csv.cjs`.\n' }]);
  assert.equal(goBack(other).status, 0);
});

test('go-back goes on with no such line, and reads only the failed rows that built reads', () => {
  const on = ['Go on: the last implement-plan session of this run reported no change that ' +
    'the plan must make.'];
  const ran = (rows, session = '4') => goBack(builtWork(rows, session));
  const stop = { id: 'deliverable:d-2', state: 'failed', report: CRITERION_STOP };
  for (const rows of [[], [{ id: 'fix:f1', state: 'failed', report: 'Cause: a test fails.' }],
    // A later row ended the step done; the row plan is the planner's, which asks a member; a
    // done row with the line is a report from before a later start.
    [stop, { ...stop, state: 'done', report: 'Change: done', pass: 2 }],
    [{ ...stop, id: 'plan' }], [{ ...stop, state: 'done' }],
    // A row of this session or a later one, of another run or of another workflow.
    [{ ...stop, session: 4 }], [{ ...stop, run: 'run-other' }],
    [{ ...stop, workflow: 'plan-implementation' }], [{ ...stop, session: undefined }]]) {
    const result = ran(rows);
    assert.deepEqual([result.status, result.lines], [0, on], JSON.stringify(rows));
  }
  // Session 3 is the last one below the review: its line counts, and that of session 1 not.
  assert.equal(ran([stop, { id: 'fix:f1', state: 'done', session: 3 }]).status, 0);
  assert.equal(ran([{ id: 'fix:f1', state: 'done' }, { ...stop, session: 3 }]).status, 1);
});

test('go-back --screens records one go_back point for the screen files of the change', () => {
  const made = builtWork([{ id: 'deliverable:d-1', state: 'failed', report: CRITERION_STOP }]);
  const list = path.join(made.w.artifacts, '.notes', 'screen-files.txt');
  fs.mkdirSync(path.dirname(list), { recursive: true });
  const line = (name) => `needs a demo criterion for a screen change: src/pages/${name}.html`;
  fs.writeFileSync(list, `${['a', 'b', 'a', 'c', 'd', 'e'].map(line).join('\n')}\n` +
    'no screen rule matches: src/jobs/export.cjs\n');
  const result = goBack(made, '--screens', list);
  assert.equal(result.status, 1, result.out + result.err);
  // The rows of the ledger do not count with --screens: step 3 read them before.
  assert.deepEqual(JSON.parse(read(made.w.artifacts, '.reports', 'go-back.json')), [{ text:
    'The change alters a screen that has no demo in the acceptance criteria: ' +
    'src/pages/a.html, src/pages/b.html, src/pages/c.html, and 2 more.', action: 'go_back' }]);
  assert.equal(result.lines.at(-1), 'Start no reviewer: the run recorded changes-requested ' +
    'with that point.');
  fs.writeFileSync(list, 'no screen rule matches: src/jobs/export.cjs\n');
  assert.deepEqual(goBack(made, '--screens', list).lines,
    ['Go on: no screen file of the change needs a demo criterion.']);
  // A file of another folder keeps the name of its folder, as screens wrote it.
  const named = (name) => 'needs a demo criterion for a screen change: ' +
    `example-org-web-12-1a2b3c4d: src/pages/${name}.html`;
  fs.writeFileSync(list, `${['a', 'b', 'c'].map(named).join('\n')}\n`);
  assert.equal(goBack(made, '--screens', list).status, 1);
  assert.deepEqual(JSON.parse(read(made.w.artifacts, '.reports', 'go-back.json')), [{ text:
    'The change alters a screen that has no demo in the acceptance criteria: ' +
    'example-org-web-12-1a2b3c4d: src/pages/a.html, example-org-web-12-1a2b3c4d: ' +
    'src/pages/b.html, example-org-web-12-1a2b3c4d: src/pages/c.html.', action: 'go_back' }]);
});

test('go-back exits 3 for a ledger or a file of screens that it cannot read, and 2 for wrong ' +
  'arguments', () => {
  const made = builtWork([{ id: 'deliverable:d-1', state: 'failed', report: CRITERION_STOP }]);
  const missing = goBack(made, '--screens', path.join(made.w.artifacts, '.notes', 'none.txt'));
  assert.equal(missing.status, 3, missing.out);
  fs.writeFileSync(path.join(made.w.artifacts, '.reports/build-ledger.json'), '{');
  assert.equal(goBack(made).status, 3);
  assert.deepEqual(logOf(made.w), []);
  assert.equal(made.call('go-back').status, 2);
  assert.equal(made.call('go-back', '--inputs', made.w.inputs, '--screens').status, 2);
  assert.match(made.call('go-back', '--inputs').err, /^Give go-back --inputs <path of inputs\.json>, and --screens <file> for the list of screens\.\n/);
  const none = sessionWith(made.w, null);
  assert.equal(none('go-back', '--inputs', made.w.inputs).status, 3);
  // A ledger that is missing, or a QORY_SESSION that is no number, never counts as no line.
  const word = sessionWith(builtWork([]).w, 'two');
  assert.equal(word('go-back', '--inputs', made.w.inputs).status, 3);
  fs.rmSync(path.join(made.w.artifacts, '.reports/build-ledger.json'));
  const gone = goBack(made);
  assert.equal(gone.status, 3, gone.out);
  assert.match(gone.out + gone.err, /Run checks\.cjs resume, then go-back again\./);
});

test('built takes the rows of the highest session below the review, of this run only', () => {
  const failed = { id: 'fix:f1', state: 'failed', report: 'Change: none' };
  const done = { id: 'deliverable:d-1', state: 'done' };
  const ran = (rows, session = '4') => builtWork(rows, session).built();
  // Session 1 built a change and session 3 built nothing: the review of session 4 reads 3.
  assert.equal(ran([done, { ...failed, session: 3 }]).status, 1);
  // A row of this session or a later one is forged, and counts for none.
  for (const at of [4, 5]) {
    assert.deepEqual(ran([done, { ...failed, session: at }]).lines, ['Review the change: the ' +
      'last implement-plan session of this run has 1 done and 0 failed steps.']);
  }
  // A row with no run or no session, of another run or another workflow counts for none.
  for (const row of [{ run: undefined }, { session: undefined }, { run: 'run-other' },
    { workflow: 'plan-implementation' }, { session: '1' }]) {
    const result = ran([{ ...failed, ...row }]);
    assert.deepEqual([result.status, result.lines], [0, ['Review the change: the last ' +
      'implement-plan session of this run has 0 done and 0 failed steps.']], JSON.stringify(row));
  }
  // A number of the session that is no whole number from 1 to 999999 is 0, below every row.
  assert.equal(ran([failed], 'x2').status, 0);
  assert.equal(ran([failed], '1000000').status, 0);
});

test('built goes on when the last session built a change or did not start at the review', () => {
  const failed = { id: 'fix:f1', state: 'failed', report: 'Change: none' };
  let { w, built } = builtWork([{ id: 'deliverable:d-1', state: 'done' }, failed]);
  assert.deepEqual([built().status, built().lines], [0, ['Review the change: the last ' +
    'implement-plan session of this run has 1 done and 1 failed step.']]);
  assert.deepEqual(logOf(w), []);
  // A first row whose base is not the commit of the review: the session started elsewhere.
  ({ w, built } = builtWork([{ ...failed, base: w.start }]));
  assert.equal(built().status, 0);
  // With no ledger copy, or a plan row alone, the session has no failed step.
  ({ w, built } = builtWork([{ id: 'plan', state: 'failed' }]));
  assert.equal(built().status, 0);
  fs.rmSync(path.join(w.artifacts, '.reports/build-ledger.json'));
  assert.equal(built().status, 0);
  assert.equal(fs.existsSync(path.join(w.artifacts, '.reports/nothing-built.json')), false);
});

// Catches a session that built nothing in each folder but whose other folder's first row is
// read against the commit of the working folder, and a session that left commits in another
// folder that counts as one that built nothing.
test('built reads the first row of each folder against the commit of that folder', () => {
  const failed = { id: 'fix:f1', state: 'failed', report: 'Change: none' };
  const other = 'c'.repeat(40);
  const ran = (rows, repositories) => {
    const { w, built } = builtWork(rows);
    const inputs = JSON.parse(read(w.inputs));
    if (repositories) inputs.qory.review_session.repositories = repositories;
    fs.writeFileSync(w.inputs, JSON.stringify(inputs));
    return built();
  };
  const entry = (commit) => [{ name: 'r-2', folder: '.qory/change-requests/r-2',
    base: 'd'.repeat(40), commit }];
  // The folder r-2 starts at its commit of the review: nothing was built.
  const inFolder = [failed, { ...failed, id: 'fix:f2', folder: 'r-2', base: other }];
  assert.equal(ran(inFolder, entry(other)).status, 1);
  // A first row of the folder that did not start at its commit of the review, or a folder with
  // no entry: the session started elsewhere there, and the reviewers start.
  for (const repositories of [entry('e'.repeat(40)), null, []]) {
    const result = ran(inFolder, repositories);
    assert.deepEqual([result.status, result.lines], [0, ['Review the change: the last ' +
      'implement-plan session of this run has 0 done and 2 failed steps.']],
    JSON.stringify(repositories));
  }
  // A row of the folder first: the working folder still reads its own commit.
  assert.equal(ran([...inFolder].reverse(), entry(other)).status, 1);
  assert.equal(ran([{ ...failed, folder: 'r-2', base: other }], entry(other)).status, 1);
});

// A failed fix of a non-blocking finding that needs a change to the build plan changes no plan,
// and implement-plan goes on, so built and the open step leave the row out.
test('a failed non-blocking fix that needs a plan change counts as neither done nor failed',
  () => {
  const minor = { id: 'fix:f2', state: 'failed', severity: 'non-blocking', report: STOP };
  let { w, built } = builtWork([minor]);
  assert.deepEqual([built().status, built().lines], [0, ['Review the change: the last ' +
    'implement-plan session of this run has 0 done and 0 failed steps.']]);
  assert.deepEqual(logOf(w), []);
  // A blocking fix, a row with no severity, and another reason of a non-blocking fix count.
  for (const row of [{ severity: 'blocking' }, { severity: undefined },
    { report: 'Cause: the export test stays red.' }]) {
    ({ w, built } = builtWork([{ ...minor, ...row }]));
    assert.equal(built().status, 1, JSON.stringify(row));
  }
  // Beside it, a failed blocking fix still makes a session that built nothing.
  ({ w, built } = builtWork([minor, { id: 'fix:f1', state: 'failed', report: STOP }]));
  assert.equal(built().status, 1);
  says(section(WORKFLOW, 'The ledger check'), 'Leave out each `failed` row `fix:f<N>` whose ' +
    '`severity` is `non-blocking` and whose `report` has a line that starts with `Blocked: ' +
    'needs a change to the build plan:`');
});

// A qory that refuses the points, such as a version that does not know an action: the verb
// sends changes-requested once more with no points, so that the session, which starts no
// reviewer, never ends as qory decides for a session with no verdict.
test('built and go-back record changes-requested with no point when qory refuses the points',
  () => {
  const refuses = (w) => fs.writeFileSync(w.qory, `#!/bin/sh\nprintf '%s\\n' "$*" >> ` +
    `'${w.log}'\ncase "$*" in *--points*) exit 4;; esac\nexit 0\n`);
  const LAST = 'Start no reviewer: qory refused the points, so the run recorded ' +
    'changes-requested with no point.';
  const nothing = builtWork([{ id: 'fix:f1', state: 'failed', report: 'Change: none' }]);
  refuses(nothing.w);
  const built = nothing.built();
  assert.deepEqual([built.status, built.lines.at(-1)], [1, LAST]);
  assert.deepEqual(logOf(nothing.w).filter((one) => one.startsWith('run verdict')),
    [NOTHING(nothing.w), 'run verdict changes-requested']);
  const made = builtWork([{ id: 'deliverable:d-1', state: 'failed', report: CRITERION_STOP }]);
  refuses(made.w);
  const back = goBack(made);
  assert.deepEqual([back.status, back.lines.at(-1)], [1, LAST]);
  assert.deepEqual(logOf(made.w).filter((one) => one.startsWith('run verdict')),
    [WENT_BACK(made.w), 'run verdict changes-requested']);
  // When both fail, the line says so.
  fs.writeFileSync(made.w.qory, `#!/bin/sh\nexit 1\n`);
  assert.equal(goBack(made).lines.at(-1), 'Start no reviewer: qory run verdict failed, so ' +
    'the run ends with no verdict.');
});

test('built ends with no verdict when qory run verdict fails, and exits 2 and 3', () => {
  const failed = { id: 'fix:f1', state: 'failed', report: 'Change: none' };
  let { w, call, built } = builtWork([failed]);
  fs.writeFileSync(w.qory, `#!/bin/sh\nprintf '%s\\n' "$*" >> '${w.log}'\nexit 1\n`);
  assert.deepEqual([built().status, built().lines.at(-1)], [1, 'Start no reviewer: qory run ' +
    'verdict failed, so the run ends with no verdict.']);
  assert.equal(call('built').status, 2);
  assert.match(call('built', '--inputs').err, /^Give built --inputs <path of inputs\.json>\./);
  // With no number of the session, built cannot select the rows of this session.
  ({ w, call, built } = builtWork([failed], null));
  let result = built();
  assert.equal(result.status, 3);
  assert.match(result.out + result.err, /Run built in a session of qory\.\n {2}QORY_SESSION is not set, so built cannot select the rows of this session\./);
  ({ w, call, built } = builtWork([failed]));
  fs.writeFileSync(path.join(w.artifacts, '.reports/build-ledger.json'), '{');
  result = built();
  assert.equal(result.status, 3);
  assert.match(result.out + result.err, /Run checks\.cjs resume, then built again\./);
  ({ w, call, built } = builtWork([failed]));
  fs.writeFileSync(w.inputs, JSON.stringify({ qory: {} }));
  result = built();
  assert.equal(result.status, 3);
  assert.match(result.out + result.err, /Give built --inputs the inputs\.json that qory wrote for the run\.\n.*has no qory\.review_session\.commit\./);
});

test('built leaves out a reason with a key', () => {
  const key = `ghp_${'a1B2'.repeat(10)}`;
  const { w, built } = builtWork([{ id: 'fix:f1', state: 'failed',
    report: `Cause: the token ${key} is wrong.` }]);
  const result = built();
  assert.deepEqual(result.lines, ['Nothing was built: the run could not build the fix of a ' +
    'finding.', RECORDED]);
  assert.ok(!read(w.artifacts, '.reports', 'nothing-built.json').includes(key));
});
