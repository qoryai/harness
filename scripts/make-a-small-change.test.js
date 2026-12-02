// Tests of the workflow make-a-small-change, the Build session of the fast track: its skill,
// its agents and its stack entry, and scripted sessions that make a change to a translation
// file and to a button label in a code file, each with the short build report and the text of
// the change, end on a failed proof and on a red lint check with a point, go on when no
// picture of a page can be taken, and run a second pass for an open finding. The tests of
// review-a-small-change, the review session of the fast track, follow: its skill, its group
// and its stack entry, and a round with one reviewer on a work item with no build plan.
// scripts/check.sh runs them. A session is a script of the calls that the skill lists, on a
// checkout with a qory stub: a push runs the push check of its type and stores the version in
// a store folder, a pull copies the store into the artifact folder, and a verdict is a line in
// a log.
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
const PUSH = path.join(SOFTWARE, 'skills/running-a-software-workflow/workflow-checks.cjs');
const { main } = require(SCRIPT);
const { watch } = require('./first-line.js');
const proofComments = require(path.join(SOFTWARE,
  'skills/running-a-software-workflow/lib/proof-comments.cjs'));
if (process.env.PROOF_TEST_PYTHON) proofComments.TOOLS.python = process.env.PROOF_TEST_PYTHON;

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'make-a-small-change-test-')));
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
const WORKFLOW = skill('workflow-make-a-small-change');
const SKILL_FILE = path.join(SOFTWARE, 'skills/workflow-make-a-small-change/SKILL.md');
const AGENT_FILE = path.join(SOFTWARE, 'agents/software-developer.md');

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
  const order = section(WORKFLOW, 'The order of the run');
  inOrder(order, 'Pull, then run `<qory> work-item show`', '`<skill folder>/checks.cjs resume` once',
    'whose `id` is its `approved_version`', '`<start>/proposal/main/v<N>/proposal.md`',
    'the first line of `## Track`', '`findings open <in>/open-findings.json`',
    'Take the notes of the work item', 'Do "The step".', 'Do "The submission", then "The end".');
  // The notes are those of running-a-workflow, and a new one keys a new pass of the step.
  contains(order, '"the notes" of `running-a-workflow`, each whose `note` is not blank.');
  contains(read(CORE, 'skills/running-a-workflow/SKILL.md'), '"The notes" are the `notes` with ' +
    '`kind` `request_changes`, `move` or `escalation`');
  // The commands come from the approved proposal: the session types none.
  contains(order, '`## Commands` has the commands that `run lint` and `run build` read: type ' +
    'none of them.');
  const step = section(WORKFLOW, 'The step');
  // The commit comes before prove and freeze: on the fast track both read only commits, and
  // freeze makes none.
  inOrder(step, '`step begin small-change make-a-small-change --inputs <inputs> --notes <file>...`',
    'With `--notes`, the script reads the notes of', 'Start the developer', 'Do "Pictures".', 'Commit the change with the two commands of "The end"',
    '`<skill folder>/checks.cjs prove --inputs <inputs>`', '`run lint --inputs <inputs>`',
    '`run build --inputs <inputs>`', '`freeze small-change --inputs <inputs>`',
    '`step end small-change done --report <file>`');
  contains(step, 'the work item, so a new note runs the step as a new pass with that note.');
  contains(step, 'On the fast track, `freeze` makes no commit');
  contains(step, 'Any other call that exits with 1 is red: do "A step that fails", and run no ' +
    'later call.');
  // A session with no commit since its start commit is no failed proof of a change: the first
  // line of prove decides it, not whether step 6 made a commit.
  contains(step, 'When `prove` exits with 1 and its first line starts with "Commit the change ' +
    'of the fast track", no commit lies between the start commit of this session and the ' +
    'head: do "A session with no commit", and run no later call.');
  contains(step, 'step 7 proves the commits since the start commit of this session, the ' +
    'commit in `qory.start_commits`.');
  const none = section(WORKFLOW, 'A session with no commit');
  contains(none, 'never because step 6 made no commit');
  contains(none, 'Skip "The submission", and do "The end"');
  contains(none, '"The build report did not change, so the run pushed no new version."');
  contains(section(read(CORE, 'skills/running-a-workflow/SKILL.md'), 'The end'), 'end with "The <output> did not ' +
    'change, so the run pushed no new version."');
  contains(none, 'With no open finding, do "A step that fails", with the cause "the session ' +
    'changed no file".');
  // Each call of the checks script on the change has the inputs of the run, which have the track.
  // `prove` alone is the name of the verb in a sentence, not a call.
  for (const call of step.match(/`(?:<skill folder>\/checks\.cjs )?(?:prove|run lint|run build|freeze small-change|step begin small-change)[^`]*`/g)) {
    if (call !== '`prove`') assert.match(call, /--inputs <inputs>/, call);
  }
  // The fast track has no command for these two, which exit 3 there.
  assert.doesNotMatch(WORKFLOW, /run types|run targeted|run locked/);
  // One start of the developer, and no debugger.
  assert.doesNotMatch(WORKFLOW, /debugger/);
  contains(section(WORKFLOW, 'A step that fails'), 'Start no agent again');
});

test('the session starts only the developer and the submission writer, and records no verdict', () => {
  const started = [...new Set(WORKFLOW.match(/\$\{qory:agents\/[a-z-]+\}/g))].sort();
  assert.deepEqual(started, ['${qory:agents/developer}', '${qory:agents/submission-writer}']);
  // The review is the next session of the loop, and qory sends the verdict of the round.
  contains(section(WORKFLOW, 'The end'), 'Do "The end" of `running-a-workflow`, and run no ' +
    'verdict command: the review session of the round comes next, and qory sends the verdict ' +
    'of the round after it.');
  assert.doesNotMatch(WORKFLOW, /run verdict|-reviewer|review-changes/);
});

// The names that the texts of an escalation take from process.yaml: the track of the fast
// track, the other track, and the first stage that the other track runs.
const template = require(path.join(SOFTWARE,
  'skills/running-a-software-workflow/lib/template.cjs'));
const named = (id) => `${id[0].toUpperCase()}${id.slice(1).replace(/-/g, ' ')}`;
const FAST = named(require(path.join(SOFTWARE,
  'skills/running-a-software-workflow/short-path.json')).track);
const OTHER = named(template.trackIds().find((id) => named(id) !== FAST));
const NEXT_STAGE = template.firstStage(template.trackIds().find((id) => named(id) !== FAST));
const SWITCH = `Pick Switch to ${OTHER} to build this change on the ${OTHER} track`;
const NOTE_FIX = `${SWITCH}.`;
const KIND_FIX = (kind) => `${SWITCH}, because the ${FAST} is only for ${kind}.`;
const AREA_FIX = `${SWITCH}, because a change to a sensitive area needs that track.`;
const REVIEW_FIX = `Pick Switch to ${OTHER} so that ${NEXT_STAGE} writes a spec first: the ` +
  `${FAST} is only for changes that keep what the product does.`;
const CHOOSE = `Choose one: **Switch to ${OTHER}** to start ${NEXT_STAGE} or **Close** to end ` +
  `the work item, on the ${template.trackStage('fast-track')} card; or **Run another round**, ` +
  `under the note, to run ${FAST} implementation again.`;

test('the names of an escalation come from the tracks and the stages of the process', () => {
  assert.deepEqual([FAST, OTHER, NEXT_STAGE], ['Fast track', 'Standard', 'Shape']);
  assert.equal(template.trackStage('fast-track'), 'Build');
  // A process with other names gives other words: no name is in the code.
  const process = ['process:', '  tracks:', '    - id: full', '    - id: quick', '  stages:',
    '    - id: st_1', '      name: Intake', '      gate: {kind: person, tracks: [full, quick]}',
    '    - id: st_2', '      name: Design', '      unless: {track: quick}',
    '    - id: st_3', '      name: Make', '      sequence:', '        - loop:',
    '          when: {track: quick}', ''].join('\n');
  assert.deepEqual(template.trackIds(process), ['full', 'quick']);
  assert.equal(template.firstStage('full', process), 'Design');
  assert.equal(template.firstStage('quick', process), 'Make');
  assert.equal(template.trackStage('quick', process), 'Make');
  assert.equal(template.trackStage('full', process), null);
});

test('a change that is not for the fast track goes to a member: the skill lists the three cases, the report and the points', () => {
  const text = section(WORKFLOW, 'Escalation');
  contains(text, 'in the first of these cases');
  contains(text, 'an open finding whose point starts with `Not a fast-track change:`');
  contains(text, 'Run step 1 of "The step", then step 2 of this section, before any agent ' +
    'starts. With exit 0, start no agent, change no file, and do steps 1 to 4 of this ' +
    'section: step 2 runs again after the `step end`, so that `points.json` is the newest ' +
    'file.');
  // A note of a member after that session asks for another try: the developer runs.
  contains(text, 'With exit 1, a member wrote a note after the session that went to a member ' +
    'for this finding, and asks for another try: leave this section, and go on with step 2 ' +
    'of "The step" and the rest of the run, with the finding and each note;');
  contains(text, 'a red `prove` of step 7 of "The step" with any other first line than ' +
    '"Commit the change of the fast track"');
  contains(text, 'a red `freeze` with none of the two lines that "A step that fails" lists');
  inOrder(text, 'Run `step end small-change failed`',
    'Run `<skill folder>/checks.cjs report-build --fast --escalate --inputs <inputs>`',
    'Run `<skill folder>/checks.cjs check build-report --inputs <inputs> <folder>/build-report.md`',
    'End as "Points" of `running-a-workflow` lists');
  contains(text, 'removes an earlier outbox file');
  // The texts of the three points and each fix, with the names of the process.
  contains(text, '"The change is not <kind>: the check of that kind found <n> problems in ' +
    'the commits of the run."');
  contains(text, `"${KIND_FIX('<kind>')}"`);
  contains(text, '"The change touches <area>, which is on the list of sensitive areas."');
  contains(text, `"${AREA_FIX}"`);
  contains(text, '"The review shows that the change can alter what the product does: <the ' +
    'words of the finding>."');
  contains(text, `"${REVIEW_FIX}"`);
  // The steps of the run send each case there.
  contains(section(WORKFLOW, 'The order of the run'), 'starts with `Not a fast-track ' +
    'change:`, the review found that the change can alter what the product does: after step ' +
    '4, do the first case of "Escalation" before step 5.');
  contains(section(WORKFLOW, 'The step'), 'Any other `prove` that exits with 1 is red: the ' +
    'change is not for the Fast track. Do "Escalation", and run no later call.');
  contains(section(WORKFLOW, 'A step that fails'), 'is the proof inside it: do "Escalation" ' +
    'in place of this section.');
  // A note that asks for more than the track has a fix, and no other cause of a failed step.
  contains(section(WORKFLOW, 'A step that fails'), 'Only the point of this clause has a ' +
    `\`fix\`: "${NOTE_FIX}"`);
});

test('the session writes the short build report after the step, checks it and pushes it', () => {
  const text = section(WORKFLOW, 'The submission');
  inOrder(text, 'Start ${qory:agents/submission-writer} in the foreground',
    '`<folder>/.reports/submission-writer-1.md`',
    'Run `<skill folder>/checks.cjs report-build --fast --inputs <inputs>`',
    'Run `<skill folder>/checks.cjs check build-report --inputs <inputs> <folder>/build-report.md`',
    '<qory> artifact push build-report <folder>/build-report.md');
  contains(text, 'with the input file\'s path, `<folder>`, the path of the proposal');
  // The lines that end the run are those of implement-changes, word for word.
  const pattern = section(skill('workflow-implement-changes'), 'The submission');
  for (const line of ['"The change is not ready, because the text of the change still breaks ' +
    'the rules for it."', '"The change is not ready, because the build report differs from ' +
    'the records of the run."', '"The run could not push its build report."']) {
    contains(text, line);
    contains(pattern, line);
  }
  // The submission writer reads the proposal in place of the build plan.
  contains(agent('submission-writer'), 'In make-a-small-change, which has no build plan, it ' +
    'contains the path of the approved `proposal.md` in its place');
  contains(section(skill('writing-submissions'), 'The fast track'), '`## Change` has one item: ' +
    'the exact change of the first line of `## Track`');
});

test('a change that shows on a screen never stops the run, and no sentence promises a picture', () => {
  const text = section(WORKFLOW, 'Pictures');
  contains(text, 'A change that shows on a screen never stops this workflow.');
  contains(text, 'Run `<skill folder>/checks.cjs film pages <path>... --inputs <inputs>`');
  contains(text, 'No exit of this call ends the run or fails the step.');
  contains(text, 'Go on with the step, whatever the exit of the call, 2, 3 and 4 too.');
  // film pages takes no picture on the fast track, so no text states that a picture is taken.
  contains(text, 'On the fast track the call exits 3, because a proposal has no `serve` row ' +
    'and no App address, so the run takes no picture yet.');
  for (const one of [WORKFLOW, agent('software-developer')]) {
    assert.doesNotMatch(oneLine(one), /takes? (a picture|pictures)|the pictures are/);
  }
  contains(agent('software-developer'), 'so that the session runs `film pages` for them');
  // The section "Failures" ends the run on an exit 2, 3 or 4 of the checks script, and lists
  // this call as the exception.
  contains(section(WORKFLOW, 'Failures'), 'The one exception is the call `film pages` of ' +
    '"Pictures": no exit of it ends the run.');
  // No rule of the skill ends the run on a changed screen, and none asks for a demo scenario.
  assert.doesNotMatch(WORKFLOW, /demo scenario|demo criterion|mockup/i);
  assert.doesNotMatch(section(WORKFLOW, 'A step that fails'), /screen|page|picture/i);
  // The line that film pages prints has the fix of the standard track, so no line of it goes
  // into the output of the session.
  assert.doesNotMatch(text, /in your output/);
  // The developer lists the pages in its report.
  contains(agent('software-developer'), 'list the address path of each page that shows it in ' +
    'the line "Pages:" of your report');
  assert.match(section(agent('software-developer'), 'Expected output'),
    /\nPages: <none, or the address path of each page that shows the change>\n/);
});

test('the developer takes ## Track with the notes of members as the approved plan, and ends with Left out:', () => {
  const text = agent('software-developer');
  assert.match(text, /\ndescription: [^\n]*Use in implement-changes, for the first and the second change of a step, and in make-a-small-change, for the change of the fast track\.\n/);
  // One rule in each place: the approved plan is ## Track together with the notes of members.
  contains(text, '${qory:skills/making-small-changes}, before you change code: the approved ' +
    'plan is build-plan.md, or in make-a-small-change `## Track` of the approved proposal ' +
    'together with the notes of members that you get, and your report of what you left out ' +
    'is the list "Left out:" of your report.');
  contains(section(text, 'Guardrails'), 'In make-a-small-change, which has no build plan, the ' +
    'approved plan is `## Track` of the approved proposal together with the notes of members ' +
    'that you get: change only the files that the first line of `## Track` lists in code ' +
    'spans, and the files of the same kind that a note needs.');
  contains(text, 'That line, with the notes of members that you get, is the approved plan and ' +
    'the whole change: make it as they state, and change nothing that they do not state.');
  assert.doesNotMatch(oneLine(text), /the exact change in `## Track`/);
  // A note of a member changes the work within the kind, and the newer of two notes counts.
  contains(text, 'meet each note, also where it changes the exact change of that line or needs ' +
    'another file of the same kind.');
  contains(text, 'When two notes ask for different things, meet the newer one, the one with ' +
    'the later `at`.');
  contains(text, '`prove` checks that the commits are still of the kind.');
  // A note beyond the kind stops the developer before any change, with the line that the
  // skill reads.
  const stop = section(text, 'Stop conditions');
  contains(stop, 'In make-a-small-change, if a note asks for more than the kind of the first ' +
    'line of `## Track`, change no file, and report `Blocked: the note asks for more than the ' +
    'Fast track: <what the note asks for>`.');
  contains(stop, 'In make-a-small-change, if the change cannot be made as `## Track` and the ' +
    'notes state it for another reason, change no file');
  assert.doesNotMatch(oneLine(stop), /neither the line nor a note lists/);
  assert.match(section(text, 'Expected output'), /\nBlocked: the note asks for more than the Fast track: <what the note asks for>\n/);
  for (const one of [section(WORKFLOW, 'The step'), section(WORKFLOW, 'A step that fails')]) {
    contains(one, '`Blocked: the note asks for more than the Fast track:`');
  }
  contains(text, 'Run only `run lint --inputs <path>` and `run build --inputs <path>`');
  assert.match(section(text, 'Expected output'), /\nLeft out: none\n<done or blocked>\n```/);
});

test('the stack declares make-a-small-change with the proposal as its plan, and no verdict', () => {
  const stack = read(ROOT, 'stacks/software/qory-stack.yaml');
  assert.ok(stack.includes('\n  make-a-small-change: {tier: balanced, access: write, plan: ' +
    'proposal, judges: false}\n'));
  const settings = JSON.parse(read(SOFTWARE, 'settings/claude/settings.json'));
  assert.ok(settings.permissions.allow.includes('Skill(harness:workflow-make-a-small-change)'));
  // qory checks the push of a session whose plan is the proposal with this scope check.
  assert.match(read(SOFTWARE, 'qory-module.yaml'),
    /\nscope_checks:\n(?: {2}[a-z-]+: \[[^\]\n]*\]\n)*? {2}proposal: \[skills\/running-a-software-workflow\/workflow-checks\.cjs, scope, --plan\]\n/);
});

// ---- A checkout, a store and a session -----------------------------------------------------

const T = '2026-11-30T10:00:00Z';
const TEXT_KIND = 'a text that the product shows';
const CODE_KIND = 'a text value in a code file';

// proposal returns an approved proposal on the fast track for the kind and the exact change,
// with the commands that the run reads: a build command only with build set.
const proposal = (kind, change, build) => `# Change the label of the button

## Summary

The button of the order page reads "Go". It reads "OK" after the change.

## Track

Fast track: ${kind}. ${change}

Reason: only the words that a person reads change.

## Commands

| Kind | Command | Result file | Source |
|---|---|---|---|
| lint | \`node tool/lint.cjs\` | none | repository: \`package.json:12\` |
| build | ${build ? '\`node tool/build.cjs\` | none | repository: \`package.json:13\`'
    : 'none | none | The repository has no build.'} |
| full | \`node tool/runner.cjs\` | \`out/junit.xml\` | repository: \`package.json:14\` |
`;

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

// listVersion adds version number of type, which the run run wrote, to the index.json at file,
// as qory lists a stored version. The qory stub runs it after each push.
function listVersion(file, type, number, run) {
  const fs = require('node:fs');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  let entry = index.artifacts.find((one) => one.type === type && one.name === 'main');
  if (!entry) {
    entry = { type, name: 'main', approved_version: null, versions: [] };
    index.artifacts.push(entry);
  }
  entry.versions.push({ id: `av_${type}${number}_${process.pid}`, number: Number(number),
    writer: { kind: 'run', run_id: run || 'run-0' }, files: [] });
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
// proposal has a build command.
function work({ kind = TEXT_KIND, change = 'The label "Go" becomes "OK" in ' +
  '`locales/en.json` and `locales/de.json`.', track = 'fast-track', build = false } = {}) {
  const w = { repo: fresh('repo'), artifacts: fresh('artifacts'), store: fresh('store'),
    start: fresh('start'), bin: fresh('bin') };
  const index = { version: 1, artifacts: [{ type: 'proposal', name: 'main',
    approved_version: 'av_p1', newest_version: 1, versions: [{ id: 'av_p1', number: 1,
      writer: { kind: 'run', run_id: 'run_0' }, at: T, files: [] }] }] };
  for (const root of [w.artifacts, w.store, w.start]) {
    fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index));
    fs.mkdirSync(path.join(root, 'proposal/main/v1'), { recursive: true });
    fs.writeFileSync(path.join(root, 'proposal/main/v1/proposal.md'), proposal(kind, change, build));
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
  const qory = { harness_extensions: {}, start_commits: [{ path: w.repo, commit: w.startCommit }],
    start_artifacts: w.start, workflow: { judges: false } };
  fs.writeFileSync(w.inputs, JSON.stringify({ ...(track ? { track } : {}), qory }));
  return w;
}

// writeNotes writes the work item that the qory stub prints for `work-item show`, with notes,
// the open notes of the work item as Qory Apiary sends them, oldest first.
function writeNotes(w, notes) {
  fs.writeFileSync(w.workItem, JSON.stringify({ run: { number: 1, id: 'run_1',
    workflow: 'make-a-small-change' }, stage: { id: 'st_6ns22c4pav' }, notes }));
}

// The note of Request changes at Verify's gate, and the move back to Build that the return
// writes with no note.
const REQUEST = { id: 'gd_request1', kind: 'request_changes', stage_id: 'st_m1mqbeywdg',
  by: { name: 'Sam Example' }, note: 'Write "Okay" on the button, not "OK".',
  artifact_version_id: null, at: '2026-11-30T11:00:00Z' };
const RETURN = { id: 'gd_move1', kind: 'move', stage_id: 'st_m1mqbeywdg', by: null,
  note: null, artifact_version_id: null, at: '2026-11-30T11:00:01Z' };

// takeNotes does step 4 of "The order of the run": it reads the notes of `work-item show`, and
// returns each of "the notes" of running-a-workflow whose note is not blank.
function takeNotes(w, call) {
  const shown = qory(w, call, 'work-item', 'show');
  assert.equal(shown.status, 0, shown.err);
  return JSON.parse(shown.out).notes.filter((one) =>
    ['request_changes', 'move', 'escalation'].includes(one.kind) &&
    typeof one.note === 'string' && one.note.trim());
}

// stepBegin runs step 1 of "The step": step begin with --notes and the files that the skill lists.
function stepBegin(w, call, more = []) {
  return call('step', 'begin', 'small-change', 'make-a-small-change', ...I(w), '--notes',
    w.proposal, SKILL_FILE, AGENT_FILE, ...more);
}

function writeFile(w, name, text) {
  fs.mkdirSync(path.dirname(path.join(w.repo, name)), { recursive: true });
  fs.writeFileSync(path.join(w.repo, name), text);
}

// PLUGIN has the layout of the composed plugin that the report check reads: the agents of both
// modules, the skill that the reviewers' Expected output names, and the skill that adds the
// types and the stops of software-factory.
const PLUGIN = path.join(tmp, 'plugin');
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
// does, it sets qory.outbox of the inputs of w to the outbox folder of the run, call.outbox.
let runs = 0;
function session(w) {
  const run = `run-${++runs}`;
  const env = { ...w.env, ARTIFACTS: w.artifacts, QORY_RUN_ID: run,
    PATH: `${w.bin}${path.delimiter}${process.env.PATH}` };
  const outbox = path.join(w.repo, '.qory/outbox', run);
  const data = JSON.parse(read(w.inputs));
  fs.writeFileSync(w.inputs, JSON.stringify({ ...data, qory: { ...data.qory, outbox } }));
  const call = (...argv) => {
    let out = '';
    let err = '';
    const first = watch();
    const status = main(argv, {
      cwd: w.repo, artifacts: [w.artifacts], env, plugin: PLUGIN, qory: w.qory,
      out: { write: (text) => { out += text; } },
      err: { write: (text) => { err += text; } },
      firstLine: first.firstLine,
    });
    first.check(status, err);
    return { status, out, err, lines: out.split('\n').filter(Boolean) };
  };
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

// commitChange runs the two commands of "The end" of the skill in the checkout of w, with no
// git identity in the environment, and returns the new head.
function commitChange(w, message) {
  const env = { PATH: process.env.PATH, HOME: fresh('home'), GIT_CONFIG_NOSYSTEM: '1' };
  const [add, commit] = commands();
  for (const command of [add, commit.replace('"<what changed>"', `"${message}"`)]) {
    const ran = childProcess.spawnSync('/bin/sh', ['-c', command], { cwd: w.repo, env,
      encoding: 'utf8' });
    assert.equal(ran.status, 0, ran.stdout + ran.stderr);
  }
  return git(w.repo, w.env, 'rev-parse', 'HEAD');
}

// developerReport is a report of the developer in make-a-small-change, with the line Pages: and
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

// withOutput writes a copy of the inputs of w whose qory.outputs lists pull-request as required,
// as qory writes it for Build, and returns its path.
function withOutput(w) {
  const inputs = path.join(fresh('in'), 'inputs.json');
  const data = JSON.parse(read(w.inputs));
  fs.writeFileSync(inputs, JSON.stringify({ ...data, qory: { ...data.qory,
    outputs: [{ type: 'pull-request', required: true, schema: {} }] } }));
  return inputs;
}

// begin does steps 1 to 4 of "The order of the run" and step 1 of "The step": the pull, resume,
// the notes and step begin with the files that the skill lists. It returns the result of step
// begin, with the notes of step 4 as notes.
function begin(w, call, more = []) {
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  const notes = takeNotes(w, call);
  return { ...stepBegin(w, call, more), notes };
}

// changed does steps 3 and 4 of "The step": the developer writes each [path, text] of files and
// its report, which passes the report check. It returns the path of the report.
function changed(w, call, files, pages, leftOut) {
  for (const [name, text] of files) writeFile(w, name, text);
  const written = report(w, 'software-developer', developerReport(w, files.map((one) => one[0]),
    pages, leftOut));
  const reported = call('report', 'software-developer', written);
  assert.equal(reported.status, 0, reported.out + reported.err);
  return written;
}

// checks runs the four calls of step 7 of "The step", each separately, and stops at the first
// red one, as the skill lists. It returns [verb, result] of each call that ran.
function checks(w, call) {
  const ran = [];
  for (const argv of [['prove'], ['run', 'lint'], ['run', 'build'], ['freeze', 'small-change']]) {
    const got = call(...argv, ...I(w));
    assert.ok([0, 1].includes(got.status), got.out + got.err);
    ran.push([argv.join(' '), got]);
    if (got.status === 1) break;
  }
  return ran;
}

const SUBMISSION = ['# Change the label of the order button to OK', '', '## Problem', '',
  'The button of the order page reads "Go".', '', '## Change', '',
  'The label "Go" becomes "OK".', '', '## Tests', '', 'The lint check ran.', '',
  '## Disclosed', '', 'Nothing.', ''].join('\n');

// submit does "The submission" of the skill: the submission writer writes its text and its
// report, the report check passes, report-build --fast writes build-report.md and the outbox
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
  assert.equal(early.status, 1, early.out);
  assert.equal(early.lines[0], 'Commit the change, then freeze again.');
  const commit = commitChange(w, message);
  const ran = checks(w, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0], ['run lint', 0],
    ['run build', 0], ['freeze small-change', 0]]);
  assert.equal(ran[0][1].lines.at(-1), `Passed: ${files.length} changed ` +
    `path${files.length === 1 ? '' : 's'} prove "${kind}".`);
  assert.match(ran[1][1].lines.at(-1), /^Ran lint on [0-9a-f]{12}: green\.$/);
  assert.match(ran[2][1].lines.at(-1), /^Ran no build command on [0-9a-f]{12}: the approved proposal has none\.$/);
  // freeze makes no commit on the fast track.
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD'), commit);
  const ended = call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER);
  assert.equal(ended.status, 0, ended.out + ended.err);
  const ledger = newest(w, 'build-ledger', 'build-ledger.json');
  assert.deepEqual(ledger.steps.map((row) => [row.id, row.kind, row.workflow, row.state,
    row.commit]), [['small-change', 'small-change', 'make-a-small-change', 'done', commit]]);
  const { handoff, report: built } = submit(w, call);
  const sent = JSON.parse(fs.readFileSync(handoff, 'utf8'));
  assert.equal(sent.title, 'Change the label of the order button to OK');
  assert.deepEqual(sent.steps, [{ commit, step: 'small-change' }]);
  assert.equal(sent.draft, true);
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

test('a changed button label in a code file passes with the short report and the text of the change', {
  skip: fs.existsSync(proofComments.TOOLS.python) ? false : 'python3 is missing',
}, () => {
  const w = work({ kind: CODE_KIND, change: 'The label "Go" of the order button becomes "OK" ' +
    'in `src/button.py`.' });
  passes(w, CODE_KIND, [['src/button.py', BUTTON('OK')]], 'Change the label of the order button');
});

// failedEnd does "A step that fails" of the skill for the red call with cause: step end failed,
// no text of the change, and one run_again point with the line of "Failures" of
// running-a-workflow. It asserts that the points check and the end check pass, that escalate
// runs once in this session, and that the session has no output file. Unless an earlier session
// of w pushed a build report, it asserts that the work item has none.
function failedEnd(w, call, written, cause, earlier = false, fix = null) {
  const verdicts = () => logOf(w).filter((one) => one.startsWith('run verdict'));
  const before = verdicts().length;
  const failed = call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER);
  assert.equal(failed.status, 0, failed.out + failed.err);
  assert.equal(newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1).state, 'failed');
  contains(section(WORKFLOW, 'A step that fails'), `"${cause}"`);
  const points = path.join(w.artifacts, 'points.json');
  fs.writeFileSync(points, JSON.stringify([{ text: `The change did not finish, because ${cause}, ` +
    'so the run pushed no build report.', action: 'run_again', ...(fix ? { fix } : {}) }]));
  const checked = call('check', 'points', points);
  assert.equal(checked.status, 0, checked.out + checked.err);
  const ended = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.deepEqual(verdicts().slice(before), [`run verdict escalate --points ${points}`]);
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
    assert.equal(call('step', 'end', 'small-change', 'failed').status, 0);
  }
  assert.equal(state(), 'failed');
  const built = call('report-build', '--fast', '--escalate', ...I(w));
  assert.equal(built.status, 0, built.out + built.err);
  assert.equal(built.lines.at(-1), `Wrote build-report.md and points.json: ${point.text}`);
  const points = path.join(w.artifacts, 'points.json');
  assert.deepEqual(JSON.parse(read(points)), [{ text: point.text, action: 'run_again',
    fix: point.fix }]);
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
  assert.ok(text.startsWith(`# Build report: not a ${FAST} change\n\n## Checks that the ` +
    'change is '), text);
  assert.ok(text.includes(`\n## Escalation\n\n${CHOOSE}\n${point.text}\nThe run sent no ` +
    'draft to the destination.'), text);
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
  const text = escalated(w, call, { text: `The change is not ${TEXT_KIND}: the check of that ` +
    'kind found 1 problem in the commits of the run.', fix: KIND_FIX(TEXT_KIND) });
  assert.ok(text.includes(RESULTS('failed', 'passed')), text);
  // qory pushed no commit of this session, so the report names no commit of the branch.
  assert.ok(text.includes('\nThe run sent no draft to the destination.\n'), text);
  assert.match(text, /\n- .*"src\/orders\.js" matches no file pattern of that kind/);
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
  const text = escalated(w, call, { text: 'The change touches billing, which is on the list of ' +
    'sensitive areas.', fix: AREA_FIX });
  assert.ok(text.includes(RESULTS('failed', 'failed')), text);
  assert.match(text, /\n- "src\/billing\/total\.js" is in the sensitive area "billing" /);
  assert.ok(text.includes('\nThe run sent no draft to the destination.\n'), text);
});

test('an open finding that the change is not for the fast track goes to a member before any developer start', () => {
  const w = work();
  const first = passes(w, TEXT_KIND, [['locales/en.json', EN('OK')],
    ['locales/de.json', DE('OK')]], 'Change the label "Go" to "OK"');
  // The review of round 1 wrote the finding with the prefix, and qory starts the next session.
  const open = path.join(w.in, 'open-findings.json');
  fs.writeFileSync(open, JSON.stringify({ round: 1, findings: [{ ...PREFIX_FINDING, id: 'f1',
    stage: 'review', source: { kind: 'reviewer', name: 'code-reviewer' }, state: 'open',
    disputed: false, replies: [] }] }));
  const call = laterSession(w);
  const listed = call('findings', 'open', open);
  assert.equal(listed.status, 1, listed.out + listed.err);
  // The skill reads the prefix after the last "): " of the line.
  assert.ok(listed.lines[0].split('): ').at(-1).startsWith('Not a fast-track change:'),
    listed.lines[0]);
  // The row of this session: a begin, and an end with no report and no start of an agent.
  const begun = begin(w, call, [open]);
  assert.match(begun.lines.at(-1), /^Run small-change as pass 2: /);
  const point = { text: 'The review shows that the change can alter what the product does: ' +
    'the check of an order compares the label that the change rewords.', fix: REVIEW_FIX };
  const text = escalated(w, call, point, true);
  const row = newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1);
  assert.deepEqual([row.pass, row.state, row.attempts], [2, 'failed', []]);
  // The proof of round 1 passed, and qory pushed its commit: the report names it.
  assert.ok(text.includes(RESULTS('passed', 'passed')), text);
  assert.ok(text.includes("\nThe run sent no draft to the destination. Its commits are on the " +
    `work item's branch; the last one is ${first.commit.slice(0, 12)}.\n`), text);
  assert.ok(text.includes(`\n- Finding, src/orders.js line 1: ${PREFIX_FINDING.point}\n` +
    `- Evidence: ${PREFIX_FINDING.proof}\n`), text);
  // The session changed no file and made no commit.
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD'), first.commit);
  assert.equal(git(w.repo, w.env, 'status', '--porcelain', '--', '.', ':!.qory'), '');
  assert.equal(versions(w, 'build-report'), 2);
  // A member picks another round and writes no note: the next session, with the same finding,
  // replays nothing and goes to the member again.
  const second = laterSession(w);
  assert.match(begin(w, second, [open]).lines.at(-1), /^Run small-change as pass 3: /);
  escalated(w, second, point, true);
  assert.equal(versions(w, 'build-report'), 3);
});

test('a note of a member after the session that went to a member for a finding runs the developer again', () => {
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  const open = path.join(w.in, 'open-findings.json');
  fs.writeFileSync(open, JSON.stringify({ round: 1, findings: [{ ...PREFIX_FINDING, id: 'f1',
    stage: 'review', source: { kind: 'reviewer', name: 'code-reviewer' }, state: 'open',
    disputed: false, replies: [] }] }));
  const first = laterSession(w);
  assert.match(begin(w, first, [open]).lines.at(-1), /^Run small-change as pass 2: /);
  escalated(w, first, { text: 'The review shows that the change can alter what the product ' +
    'does: the check of an order compares the label that the change rewords.', fix: REVIEW_FIX },
  true);
  const report = read(w.artifacts, 'build-report.md');
  const points = read(w.artifacts, 'points.json');
  // The member picks another round and writes a note: the finding is still open, and the
  // session does not go to the member before the developer tried again.
  writeNotes(w, [REQUEST]);
  const call = laterSession(w);
  const begun = begin(w, call, [open]);
  assert.match(begun.lines.at(-1), /^Run small-change as pass 3: /);
  assert.deepEqual(begun.notes, [REQUEST]);
  const asked = call('report-build', '--fast', '--escalate', ...I(w));
  assert.equal(asked.status, 1, asked.out + asked.err);
  assert.match(asked.out, /or a member wrote a note after the pass that went to a member for it\.\n/);
  assert.equal(asked.lines.at(-1), 'Wrote no file: the run has no cause for an escalation.');
  assert.equal(read(w.artifacts, 'build-report.md'), report);
  assert.equal(read(w.artifacts, 'points.json'), points);
  // The developer meets the note within the kind, and the checks judge the commit as usual.
  const written = changed(w, call, [['locales/en.json', EN('Okay')],
    ['locales/de.json', DE('Okay')]]);
  commitChange(w, 'Change the label "OK" to "Okay"');
  assert.deepEqual(checks(w, call).map(([verb, got]) => [verb, got.status]), [['prove', 0],
    ['run lint', 0], ['run build', 0], ['freeze small-change', 0]]);
  assert.equal(call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  // The reviewer judges the round. When it writes the finding again, the session after the
  // review goes to the member again: no note is newer than that review.
  fs.writeFileSync(open, JSON.stringify({ round: 2, findings: [{ ...PREFIX_FINDING, id: 'f2',
    stage: 'review', source: { kind: 'reviewer', name: 'code-reviewer' }, state: 'open',
    disputed: false, replies: [] }] }));
  const next = laterSession(w);
  assert.match(begin(w, next, [open]).lines.at(-1), /^Run small-change as pass 4: /);
  const again = next('report-build', '--fast', '--escalate', ...I(w));
  assert.equal(again.status, 0, again.out + again.err);
});

test('after such a note, a commit that fails the proof goes to a member as that case, not as the finding', () => {
  const w = work();
  passes(w, TEXT_KIND, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    'Change the label "Go" to "OK"');
  const open = path.join(w.in, 'open-findings.json');
  fs.writeFileSync(open, JSON.stringify({ round: 1, findings: [{ ...PREFIX_FINDING, id: 'f1',
    stage: 'review', source: { kind: 'reviewer', name: 'code-reviewer' }, state: 'open',
    disputed: false, replies: [] }] }));
  const first = laterSession(w);
  assert.equal(begin(w, first, [open]).status, 0);
  escalated(w, first, { text: 'The review shows that the change can alter what the product ' +
    'does: the check of an order compares the label that the change rewords.', fix: REVIEW_FIX },
  true);
  writeNotes(w, [REQUEST]);
  const call = laterSession(w);
  assert.equal(begin(w, call, [open]).status, 0);
  assert.equal(call('report-build', '--fast', '--escalate', ...I(w)).status, 1);
  const written = changed(w, call, [['src/orders.js', "exports.label = 'Okay';\n"]]);
  commitChange(w, 'Change the label to "Okay"');
  assert.deepEqual(checks(w, call).map(([verb, got]) => [verb, got.status]), [['prove', 1]]);
  assert.equal(call('step', 'end', 'small-change', 'failed', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  escalated(w, call, { text: `The change is not ${TEXT_KIND}: the check of that kind found ` +
    '1 problem in the commits of the run.', fix: KIND_FIX(TEXT_KIND) });
});

test('with no case of an escalation, report-build --fast --escalate writes no file', () => {
  const w = work();
  const { call } = passes(w, TEXT_KIND, [['locales/en.json', EN('OK')],
    ['locales/de.json', DE('OK')]], 'Change the label "Go" to "OK"');
  const before = read(w.artifacts, 'build-report.md');
  const built = call('report-build', '--fast', '--escalate', ...I(w));
  assert.equal(built.status, 1, built.out + built.err);
  assert.equal(built.lines.at(-1), 'Wrote no file: the run has no cause for an escalation.');
  assert.equal(read(w.artifacts, 'build-report.md'), before);
  assert.equal(fs.existsSync(path.join(w.artifacts, 'points.json')), false);
  // --escalate comes only after --fast.
  const wrong = call('report-build', '--escalate', ...I(w));
  assert.equal(wrong.status, 2, wrong.out + wrong.err);
});

test('a red lint check ends the session after the proof passed', () => {
  const w = work();
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, [['locales/en.json', EN('OK FIXME')],
    ['locales/de.json', DE('OK FIXME')]]);
  commitChange(w, 'Change the label "Go" to "OK"');
  const ran = checks(w, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0], ['run lint', 1]]);
  failedEnd(w, call, written, 'its lint check failed');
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
    ['run build', 1]]);
  assert.match(ran[2][1].lines.at(-1), /^Ran build on [0-9a-f]{12}: red\.$/);
  failedEnd(w, call, written, 'its build check failed');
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
    ['run build', 0], ['freeze small-change', 1]]);
  assert.equal(ran[3][1].lines[0], 'Commit the change, then freeze again.');
  failedEnd(stray, call, written, 'a check changed a file after the run committed the change');
  // A key in a text that the product shows passes the proof, and the scan of freeze finds it.
  const key = work();
  call = session(key);
  assert.equal(begin(key, call).status, 0);
  const label = `OK ghp_${'A1b2C3d4E5'.repeat(4)}`;
  written = changed(key, call, [['locales/en.json', EN(label)], ['locales/de.json', DE(label)]]);
  commitChange(key, 'Change the label "Go" to "OK"');
  ran = checks(key, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0], ['run lint', 0],
    ['run build', 0], ['freeze small-change', 1]]);
  assert.match(ran[3][1].lines.find((line) => line.startsWith('Scanned ')),
    /^Scanned 1 commit since [0-9a-f]{12} for keys: 2 findings\.$/);
  assert.match(ran[3][1].lines.at(-1), /: 0 findings\.$/);
  failedEnd(key, call, written, 'a commit of the change did not pass the scan for keys');
});

test('no picture of a page can be taken on the fast track yet, and the session goes on', () => {
  const w = work();
  const call = session(w);
  assert.equal(begin(w, call).status, 0);
  const written = changed(w, call, [['locales/en.json', EN('OK')], ['locales/de.json', DE('OK')]],
    '/orders');
  // The proposal of the fast track has no serve row and no App address, so film pages exits 3.
  const film = call('film', 'pages', '/orders', ...I(w));
  assert.equal(film.status, 3, film.out + film.err);
  assert.equal(`${film.out}${film.err}`.split('\n')[0], 'Add a serve row with a command to ' +
    '## Commands of the build plan, then plan the build again.');
  // The step goes on as the skill lists: the call ended nothing.
  commitChange(w, 'Change the label "Go" to "OK"');
  assert.deepEqual(checks(w, call).map(([verb, got]) => [verb, got.status]), [['prove', 0],
    ['run lint', 0], ['run build', 0], ['freeze small-change', 0]]);
  assert.equal(call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER).status, 0);
});

// laterSession returns a session of w that starts after a push: as qory does before each
// session, it writes the head, the newest commit that it pushed, as the start commit of the
// inputs.
function laterSession(w) {
  const data = JSON.parse(read(w.inputs));
  const head = git(w.repo, w.env, 'rev-parse', 'HEAD');
  fs.writeFileSync(w.inputs, JSON.stringify({ ...data, qory: { ...data.qory,
    start_commits: [{ path: w.repo, commit: head }] } }));
  return session(w);
}

// openFinding writes open-findings.json of the inputs folder of w with one blocking finding of
// the review, as qory writes it before the session of the next round, and returns its path.
function openFinding(w) {
  const open = path.join(w.in, 'open-findings.json');
  fs.writeFileSync(open, JSON.stringify({ round: 1, findings: [{ id: 'f1', stage: 'review',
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
  assert.equal(listed.status, 1, listed.out + listed.err);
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
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 1]]);
  assert.equal(ran[0][1].lines[0], NO_COMMIT);
  contains(section(WORKFLOW, 'The step'), 'its first line starts with "Commit the change of ' +
    'the fast track"');
  const verdicts = logOf(w).filter((line) => line.startsWith('run verdict')).length;
  // "A session with no commit": with an open finding, the step ends as done.
  const ended = call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER);
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.deepEqual(newest(w, 'build-ledger', 'build-ledger.json').steps.map((row) =>
    [row.id, row.pass, row.state]), [['small-change', 1, 'done'], ['small-change', 2, 'done']]);
  // No submission: the session writes no output file and pushes no version of the report.
  const ready = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ready.status, 0, ready.out + ready.err);
  assert.equal(fs.existsSync(path.join(call.outbox, 'pull-request')), false);
  assert.equal(versions(w, 'build-report'), 1);
  assert.equal(logOf(w).filter((line) => line.startsWith('run verdict')).length, verdicts);
  assert.equal(fs.existsSync(path.join(w.artifacts, 'points.json')), false);
});

test('a later session with no commit and no open finding fails its step: the session changed no file', () => {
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
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 1]]);
  assert.equal(ran[0][1].lines[0], NO_COMMIT);
  failedEnd(w, call, written, 'the session changed no file', true);
  assert.equal(versions(w, 'build-report'), 1);
});

test('after Request changes at Verify\'s gate, the next session runs the step as a new pass with the note', () => {
  const w = work();
  const first = passes(w, TEXT_KIND, [['locales/en.json', EN('OK')],
    ['locales/de.json', DE('OK')]], 'Change the label "Go" to "OK"');
  // A member asks for a change at Verify's gate. Qory Apiary returns the work item to Build,
  // and the next session reads the note in `work-item show`. qory writes no open-findings.json:
  // no review found anything.
  writeNotes(w, [REQUEST, RETURN]);
  const call = laterSession(w);
  const begun = begin(w, call);
  assert.equal(begun.status, 0, begun.out);
  assert.equal(begun.lines.at(-1), 'Run small-change as pass 2: start its agent, then run ' +
    'step end.');
  // The move of the return has no note: the step takes the note of Request changes alone.
  assert.deepEqual(begun.notes, [REQUEST]);
  // The session passes the note to the developer, who meets it in the files of the kind.
  contains(section(WORKFLOW, 'The step'), 'Also pass each note of step 4 of "The order of the ' +
    'run", unchanged.');
  const written = changed(w, call, [['locales/en.json', EN('Okay')],
    ['locales/de.json', DE('Okay')]]);
  const commit = commitChange(w, 'Write "Okay" on the button');
  const ran = checks(w, call);
  assert.deepEqual(ran.map(([verb, got]) => [verb, got.status]), [['prove', 0],
    ['run lint', 0], ['run build', 0], ['freeze small-change', 0]]);
  assert.equal(call('step', 'end', 'small-change', 'done', '--report', written, '--attempt',
    DEVELOPER).status, 0);
  // The submission writer gets the note too, and states the change that met it.
  contains(section(WORKFLOW, 'The submission'), 'the path of the proposal of step 2 of "The ' +
    'order of the run", and each note of step 4 of that section, unchanged.');
  const fast = section(skill('writing-submissions'), 'The fast track');
  contains(fast, 'When the session also passes you notes of members, that item states the ' +
    'whole change from the base, with its final values: the exact change of `## Track` as ' +
    'the notes changed it');
  contains(fast, 'It lists the files of the `report` of every `done` row `small-change` of the ' +
    'ledger, not only of the newest.');
  assert.doesNotMatch(oneLine(fast), /the newest `report` of the row/);
  const { handoff, report: built } = submit(w, call);
  assert.deepEqual(JSON.parse(fs.readFileSync(handoff, 'utf8')).steps,
    [{ commit: first.commit, step: 'small-change' }, { commit, step: 'small-change' }]);
  assert.ok(fs.readFileSync(built, 'utf8').startsWith('# Build report: Fast track\n\nThe change ' +
    `is ${TEXT_KIND}, made on commit ${commit.slice(0, 12)}.\n`));
  assert.equal(versions(w, 'build-report'), 2);
  const ready = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ready.status, 0, ready.out + ready.err);
  // A later session with the same note, such as one after a stopped run, replays the step,
  // also when the member changed the name they show: the key has the id of the note only.
  writeNotes(w, [{ ...REQUEST, by: { name: 'Sam Other' } }, RETURN]);
  const again = begin(w, laterSession(w));
  assert.equal(again.status, 0, again.out);
  assert.match(again.lines.at(-1), /^Replay small-change from pass 2: /);
  // Verify approves, which closes the note, and a member moves the work item back to Build
  // with no note. No note is open, so the step replays the pass with no note, and the session
  // goes on with "The submission".
  writeNotes(w, [RETURN]);
  const closed = begin(w, laterSession(w));
  assert.equal(closed.status, 0, closed.out);
  assert.match(closed.lines.at(-1), /^Replay small-change from pass 1: /);
  assert.deepEqual(newest(w, 'build-ledger', 'build-ledger.json').steps.map((row) =>
    [row.pass, row.state]), [[1, 'done'], [2, 'done']]);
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
  // The point of this cause tells the member the step: the other track.
  failedEnd(w, call, written, 'your note asks for more than the Fast track allows', true,
    NOTE_FIX);
  assert.equal(versions(w, 'build-report'), 1);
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
  contains(text, 'After "Replay small-change", when the first line starts with "Commit the ' +
    'change of the fast track", this session has no commit: write no report, and do "The end"');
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

const REVIEW = skill('workflow-review-a-small-change');

test('the review skill starts only code-reviewer, the one member of its group', () => {
  assert.match(REVIEW, /\nThis workflow requires subagents\. The session is a review session/);
  assert.deepEqual([...new Set(REVIEW.match(/\$\{qory:agents\/[a-z-]+\}/g))],
    ['${qory:agents/code-reviewer}']);
  const reviewer = section(REVIEW, 'The reviewer');
  contains(reviewer, 'The reviewer is ${qory:agents/code-reviewer}, the one member of the ' +
    'group role `small-change-reviewers`.');
  contains(reviewer, 'Start no other reviewer.');
  contains(reviewer, 'with `review-a-small-change-1-code-reviewer` as `<name>`');
  // The reviewer gets each note of a member, as the developer does, and nothing else.
  contains(reviewer, 'Pass it the path of the input file, `<inputs>`, and each note of a ' +
    'member, unchanged: "the notes" of `running-a-workflow` in the output of `work-item show` ' +
    'of step 1 of "The order of the run", each whose `note` is not blank');
  contains(reviewer, 'Pass nothing else.');
  for (const name of ['test-reviewer', 'acceptance-reviewer', 'security-reviewer',
    'data-reviewer', 'failure-reviewer', 'submission-writer']) {
    assert.ok(!REVIEW.includes(name), name);
  }
  // The stack entry and the group: one reviewer, read only, and no plan.
  const stack = read(ROOT, 'stacks/software/qory-stack.yaml');
  assert.ok(stack.includes('\n  review-a-small-change: {tier: thinking, access: read, ' +
    'review_group: small-change-reviewers}\n'));
  const manifest = read(SOFTWARE, 'qory-module.yaml');
  assert.ok(manifest.includes('\n    small-change-reviewers: many\n'));
  assert.ok(manifest.includes('\n    small-change-reviewers: [code-reviewer]\n'));
  const settings = JSON.parse(read(SOFTWARE, 'settings/claude/settings.json'));
  assert.ok(settings.permissions.allow.includes('Skill(harness:workflow-review-a-small-change)'));
  // The group of a review session is the agents whose description lists that session.
  assert.match(agent('code-reviewer'), /\ndescription: [^\n]*as an agent of the review-a-small-change session\./);
});

test('the review skill needs no build plan, no lock and no ledger, and sends no verdict', () => {
  // review-changes ends a work item with no build plan with this line; the fast track has none.
  contains(skill('workflow-review-changes'), 'The work item has no build plan, so the change ' +
    'was not reviewed.');
  assert.doesNotMatch(REVIEW, /so the change was not reviewed|Plan the build/);
  assert.doesNotMatch(REVIEW, /`lock --verify`|checks\.cjs resume|checks\.cjs panel|build-ledger\.json|build-plan\.md|Deliverables/);
  contains(section(REVIEW, 'The order of the run'), 'Run no `resume`: the session has no step ' +
    'of the build ledger.');
  // The work item has a ledger, which make-a-small-change pushed: the session reads no row of it.
  contains(REVIEW, 'It has no build plan and no acceptance lock, and this session needs no ' +
    'row of the build ledger, so it reads none of the three.');
  assert.doesNotMatch(oneLine(REVIEW), /no build ledger/);
  const round = section(REVIEW, 'The round');
  contains(round, 'Run `<skill folder>/checks.cjs findings round <reports> --reviewers ' +
    'code-reviewer --suite <suite>` once, with `<previous>` at the end.');
  contains(round, 'With 0 or 1, run no verdict, and end with the last line of `findings round`.');
  contains(round, 'qory posts the report to the findings of the work item, and sends the ' +
    'verdict: `changes-requested` while a blocking finding of the stage is open, else `passed`.');
  assert.doesNotMatch(REVIEW, /run verdict|## The end|## Changes requested/);
  contains(section(REVIEW, 'What the session writes'), 'write no outbox file, no build report ' +
    'and no submission text. Start no agent that is not the reviewer.');
});

test('code-reviewer confirms each changed text value and reports a change of behaviour with the prefix', () => {
  const text = agent('code-reviewer');
  // The one reviewer of the fast track leaves no finding to a reviewer of another area.
  contains(text, 'On the fast track you are the one reviewer of review-a-small-change, and no ' +
    'other reviewer writes it: write a finding on a test or on data too.');
  contains(text, 'When `track` of the input file is `fast-track`, the change is a small change ' +
    'on the fast track');
  contains(text, 'Read `<start>/proposal/main/v<N>/proposal.md`');
  // The notes of members are part of what the work item asks for.
  contains(text, '`## Track` together with these notes is what the work item asks for: a ' +
    'change that follows a note is no departure from `## Track`');
  contains(text, 'Of two notes that ask for different things, the newer one, with the later ' +
    '`at`, counts.');
  contains(text, 'Confirm that each text value that the change changes in a code file is text ' +
    'that a person reads, and not a key, an address, a selector, a test id or a query.');
  contains(text, 'Report a change that can alter what the product does as a `blocking` finding ' +
    'whose `point` starts with `Not a fast-track change:`');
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

// reviewWork returns a work item on the fast track in a review session: the change is
// committed, the artifact folder has the approved proposal and no build plan, no acceptance
// lock and no build ledger, the harness home has the group small-change-reviewers in
// roles.json, and the input file has qory.review_session with the diff, the report folder and
// the result of the suite.
function reviewWork() {
  const w = work();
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
  fs.writeFileSync(w.suite, JSON.stringify({ tests: 8, failed: 0, skipped: 0,
    output_tail: '# pass 8' }));
  const data = JSON.parse(read(w.inputs));
  fs.writeFileSync(w.inputs, JSON.stringify({ ...data, qory: { ...data.qory,
    workflow: { judges: true }, review_session: { commit: git(w.repo, w.env, 'rev-parse', 'HEAD'),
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
  const counted = call('starts', call.run, 'review-a-small-change-1-code-reviewer', '3');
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
  assert.equal(found.status, 1, found.out + found.err);
  assert.deepEqual(found.lines.slice(0, 2), [
    `Blocking finding of code-reviewer, src/orders.js:1: ${PREFIX_FINDING.point}`,
    `  Proof: ${PREFIX_FINDING.proof}`]);
  assert.match(found.lines.at(-1), /^Checked 1 report and the suite result: 1 blocking, 0 non-blocking open findings; 0 closed\.$/);
  // A reviewer that wrote no report is one blocking finding too.
  fs.rmSync(file);
  const none = call('findings', 'round', w.reports, '--reviewers', 'code-reviewer', '--suite',
    w.suite);
  assert.equal(none.status, 1, none.out + none.err);
  // No call of the round pulled or pushed the ledger, or any other artifact.
  assert.deepEqual(logOf(w).slice(calls), []);
  // The session records no verdict and writes nothing into the checkout.
  assert.deepEqual(logOf(w).filter((line) => line.startsWith('run verdict')), []);
  assert.equal(git(w.repo, w.env, 'status', '--porcelain'), '');
});
