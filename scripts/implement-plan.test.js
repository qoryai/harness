// Tests of the workflow implement-plan: its skill, its agents and its stack entry, and
// scripted sessions that build two deliverables as two frozen commits, fix a finding of
// open-findings.json, end a step as failed after its third red attempt, withdraw the demo
// script of a removed demo scenario, change the build plan for the next round after a writer's
// stop on it, and end on another blocked report as "Failures" lists. scripts/check.sh runs them. A
// session is a script of the calls that the skill lists, on a checkout with a qory stub: a
// push runs the push check of its type and stores the version in a store folder, a pull
// copies the store into the artifact folder, a withdrawal adds a withdrawn version or exits 4
// as qory does, and a verdict is a line in a log.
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
const { main } = require(SCRIPT);
const { watch } = require('./first-line.js');
const { shSpawn } = require('./sh-fakes.js');
const composed = require('./composed-home.js');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'implement-plan-test-')));
// PUSH is the push check of software-factory in a home with the modules core and
// software-factory, as qory runs it from the home: the readers of the Result formats are in
// its modules.
const PUSH = (() => {
  const modules = path.join(tmp, 'push-home', 'modules');
  fs.mkdirSync(modules, { recursive: true });
  for (const name of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, name), path.join(modules, name));
  }
  return path.join(modules, 'software-factory/skills/running-a-software-workflow',
    'workflow-checks.cjs');
})();
// viaSh starts each fake program in tmp through /bin/sh; see scripts/sh-fakes.js.
const viaSh = shSpawn(tmp);
// DECOY is the QORY_HARNESS_HOME of the calls: its inputs.json has start commits and a start
// folder of build plans that no test has, and the checks read only the home of the plugin.
const DECOY = composed.decoy(path.join(tmp, 'decoy-home'), {
  start_commits: [{ path: path.join(tmp, 'decoy-work'), commit: 'f'.repeat(40) }],
  start_artifacts: path.join(tmp, 'decoy-artifacts') });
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
const WORKFLOW = skill('workflow-implement-plan');
const AGENT_FILES = ['software-developer', 'software-debugger']
  .map((name) => path.join(SOFTWARE, 'agents', `${name}.md`));

// resolve returns node with each $ref resolved as qory resolves it in outputs.json: the keywords
// beside the $ref stay, and the definition goes under allOf. It is the resolve of
// scripts/proof.test.js.
function resolve(node, defs) {
  if (Array.isArray(node)) return node.map((one) => resolve(one, defs));
  if (node === null || typeof node !== 'object') return node;
  const out = {};
  for (const [key, value] of Object.entries(node)) {
    if (key !== '$ref') out[key] = resolve(value, defs);
  }
  if (typeof node.$ref !== 'string') return out;
  const [id, pointer] = node.$ref.startsWith('#') ? [null, node.$ref.slice(1)]
    : node.$ref.split('#');
  const home = id === null ? defs : PRIMITIVES.$defs;
  assert.ok(id === null || id === PRIMITIVES.$id, node.$ref);
  const definition = home[pointer.replace('/$defs/', '')];
  assert.ok(definition, node.$ref);
  out.allOf = [...(out.allOf || []), resolve(definition, home)];
  return out;
}

const SCHEMAS = path.join(SOFTWARE, 'skills/running-a-software-workflow/schemas');
const PRIMITIVES = JSON.parse(read(SCHEMAS, 'primitives.schema.json'));
const { $defs: DEFS, ...WITHOUT_DEFS } = JSON.parse(read(SCHEMAS, 'pull-request.schema.json'));
// submits returns whether the session does "The submission" by its skip: only when a step of
// this session ended with step end done. A row that an earlier run ended done, or that this
// session replayed, made no commit of this run. A session that did only steps script: on the
// head of the newest pull request leaves that pull request and its build report as they are.
function submits(w) {
  const ledger = JSON.parse(read(w.artifacts, '.reports', 'build-ledger.json'));
  // The mark of the session lists the rows that it started, each as "<id>\n<pass>".
  const mine = JSON.parse(read(w.artifacts, '.reports', 'ledger.json')).rows;
  const done = ledger.steps.filter((one) => one.state === 'done' &&
    mine.includes(`${one.id}\n${one.pass}`));
  const sent = JSON.parse(read(w.artifacts, 'index.json')).artifacts
    .find((one) => one.type === 'pull-request');
  const head = sent && JSON.parse(read(w.artifacts, 'pull-request', sent.name,
    `v${sent.newest_version}`, 'pull-request.json')).head.address.path;
  return done.length > 0 && !(done.every((one) => one.id.startsWith('script:')) &&
    head === git(w.repo, w.env, 'rev-parse', 'HEAD'));
}

// PULL_REQUEST is the schema of the output pull-request, which Build declares as required, as
// qory writes it in outputs.json.
const PULL_REQUEST = resolve(WITHOUT_DEFS, DEFS);

// withOutput writes a copy of the inputs of w with an outputs.json that lists pull-request as
// required, as qory writes it for Build, and returns the path of the inputs.
function withOutput(w) {
  const inputs = path.join(fresh('in'), 'inputs.json');
  const qory = JSON.parse(read(w.inputs)).qory;
  composed.writeInputs(inputs, { qory: { ...qory, outputs: [{ type: 'pull-request',
    required: true, schema: PULL_REQUEST }] } });
  return inputs;
}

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

test('the session starts the developer twice and the debugger once per step, then ends', () => {
  assert.match(WORKFLOW, /\nThis workflow requires subagents\.\n/);
  contains(WORKFLOW, 'The developer is ${qory:agents/developer}, the debugger ' +
    '${qory:agents/debugger}, and `<agent>` is the one you start');
  const step = section(WORKFLOW, 'A step');
  contains(step, 'Do at most 3 attempts: the first two start the developer, the third the ' +
    'debugger.');
  // After each start: scope, the checks of code, then freeze, then step end done.
  inOrder(step, '`<skill folder>/checks.cjs scope <id> --inputs <inputs>`', '`run lint --inputs',
    '`run types --inputs', '`run build --inputs', 'and the targeted checks of the step',
    '`<skill folder>/checks.cjs freeze <id> --inputs <inputs>`',
    'run `step end <id> done --report <file>`');
  contains(step, 'When the third attempt is red, do "A step that fails".');
  contains(step, 'one `--attempt <agent>,<role>,thinking` per start of an attempt');
  // A blocked report other than a change to the build plan ends the run; it is no red attempt.
  contains(step, 'Any other `blocked` report ends the run as "Failures" lists.');
  assert.doesNotMatch(oneLine(step), /makes the attempt red/);
  // A step that fails stays open, and the session starts nothing after it.
  const failed = section(WORKFLOW, 'A step that fails');
  // With no done row, the run has no commit, and the step's line is the point of the end.
  contains(failed, 'When this session ran no `step end <id> done`, skip "The submission"');
  contains(failed, 'end as "Points" of `running-a-workflow` lists, with one `run_again` ' +
    'point, the line of this section, and `changes-requested`.');
  inOrder(failed, 'Otherwise, with `<base>` the `base` of the last row of `steps` in ' +
    '`<folder>/.reports/build-ledger.json`:',
    '1. Run `git reset -q <base>`, never with `--hard`.',
    '2. When the checkout has a change, commit it with the two commands of "The end".');
  assert.doesNotMatch(oneLine(failed), /git checkout|rm -rf|scope --plan|same: /);
  contains(failed, 'Then do "The submission", and run no verdict command.');
  assert.doesNotMatch(oneLine(failed), /next round of Build starts the step again/);
  // The order of the steps: the deliverables not built, then the findings, Fix first first.
  contains(section(WORKFLOW, 'The order of the run'), 'for each deliverable that is not ' +
    'built, in the order of the plan, as the step `deliverable:<id>`');
  inOrder(section(WORKFLOW, 'The order of the run'), 'each `Fix first` finding',
    'the findings of Verify', 'each `open` `Left unfixed` finding that you choose to fix');
  contains(section(WORKFLOW, 'The order of the run'), 'Run the `find` of "Further ' +
    'repositories"');
});

test('the session reads open-findings.json of the inputs folder, Verify\'s inputs and the ' +
  'lock', () => {
  contains(WORKFLOW, '`<inputs>` is the input file, and `<in>` its folder.');
  const facts = section(WORKFLOW, 'The facts of the steps');
  contains(facts, 'run `findings open <in>/open-findings.json`');
  contains(facts, 'Each line `Fix first: <id>` or `Left unfixed: <id>` is one finding, and ' +
    'the indented lines `Problem:` and `Proof:` after it are its problem and the proof of it. ' +
    'After a line `<n> more findings in <file>`, read the rest from the file.');
  assert.doesNotMatch(oneLine(WORKFLOW),
    /when the prompt contains the path of `open-findings\.json`/);
  contains(section(WORKFLOW, 'The order of the run'), 'take each entry of `inputs` whose `from` ' +
    'is `return`');
  // inputs lists the newest return of each stage: one of each later stage, and the go-back
  // of Build beside them. Two of one stage are refused.
  contains(section(WORKFLOW, 'The order of the run'), 'With two of one type whose versions ' +
    'have one `stage_id`, stop the run as "Failures" lists, with "The run got two inputs of ' +
    'one type, so it built nothing."');
  contains(facts, 'Each point of `points` in the verdict is one finding');
  // Catches: a developer who builds, as a fix, what the planner of the same Build plans again.
  contains(facts, 'Skip a verdict with a `go_back` point: the planner took it.');
  // qory raises the finding of each criterion that is not met, with its cause as the proof,
  // and findings open prints it: a row of the verification is no second finding.
  assert.doesNotMatch(oneLine(facts), /`not_met`/);
  // The fix of such a finding reads its source, which findings open prints, not its text.
  contains(WORKFLOW, 'A fix of a finding from `criterion <ac-N>`, as `findings open` prints ' +
    'its source, when the build plan has a locked check of it: first `run locked <ac-N> ' +
    '--inputs <inputs>`');
  assert.doesNotMatch(oneLine(WORKFLOW), /is not met/);
  // Catches: a number that starts again at each return or moves with a finding of a later round,
  // so that the step of one return replays for another, or one point is repaired twice.
  contains(facts, 'Its id is `f<N>`, with `<N>` 1000 times `<number>` plus its place in ' +
    '`points`, such as `f12003` for the third point of version 12. Each counts as `blocking`.');
  // The lock that counts is the newest that no cancelled run wrote, as run locked reads it.
  contains(facts, 'where `<L>` is the newest version with no `cancelled` set to `true`');
  // The build plan comes from the start of the run only.
  contains(section(WORKFLOW, 'The order of the run'),
    'read `<start>/build-plan/main/v<N>/build-plan.md`');
  assert.doesNotMatch(WORKFLOW, /when the input file has no `qory\.start_artifacts`/);
});

test('the session starts only the developer, the debugger, the planner, the plan reviewer, ' +
  'the demo reviewer and the submission writer', () => {
  const roles = [...new Set([...WORKFLOW.matchAll(/\$\{qory:agents\/([a-z0-9-]+)\}/g)]
    .map((one) => one[1]))].sort();
  assert.deepEqual(roles, ['debugger', 'demo-reviewer', 'developer', 'plan-reviewer', 'planner',
    'submission-writer']);
  // Each sentence on a verdict, so that no new one, such as a verdict command passed, comes in.
  const line = oneLine(WORKFLOW);
  const sentences = ['Skip a verdict with a `go_back` point: the planner took it.',
    'Each point of `points` in the verdict is one finding',
    'Then do "The submission", and run no verdict command.',
    'Write no `points.json`, run no verdict command, and do no later step.',
    // A step that needs a change of the plan: the review records the go-back, never this
    // session.
    'Start no `questions-writer`, write no `points.json` and run no `<qory> run verdict`.'];
  for (const one of sentences) contains(WORKFLOW, one);
  assert.equal(line.match(/verdict/gi).length, sentences.length, 'a new sentence on a verdict');
  contains(section(WORKFLOW, 'The end'), 'then "The end" of `running-a-workflow`');
  assert.doesNotMatch(WORKFLOW, /stage\.reviewers|has reviewers/);
  // A reviewer of the change starts in review-implementation, after the session, by any name or
  // group role. The plan reviewer reviews only a change to the build plan, and demo-reviewer
  // only the frames of a demo.
  assert.doesNotMatch(WORKFLOW.replace(section(WORKFLOW, 'A change to the build plan'), '')
    .replace(/plan-reviewer|the plan reviewer|demo-reviewer/g, ''), /reviewer|group role/i);
  // The verdict of a go-back of Build is in inputs with from: return too, until Build's
  // gate passes: its points are for the plan, and give the developer no finding.
  contains(section(WORKFLOW, 'The facts of the steps'), 'for each entry of `inputs` that step ' +
    '1 took whose version does not have the `stage_id` of `stage.id`');
});

test('the text of the change gives a value as a member\'s comment changed it', () => {
  // Catches: a pull request whose description states the planned value after a comment changed it.
  contains(section(WORKFLOW, 'The submission'), 'When `feedback` has a version with no ' +
    '`cancelled` set to `true`, also pass the path of the newest such one, ' +
    '`<folder>/feedback/main/v<F>/feedback.json`.');
  contains(section(skill('writing-submissions'), 'The sources'), 'A point of `feedback.json` ' +
    'with a `done` row `fix:<id>` in the ledger changes what the plan states: the title, ' +
    '`## Problem` and `## Change` give each value as the point changed it. ' +
    'Of two such points on one value, use the later.');
  const writer = agent('submission-writer');
  contains(writer, 'In `submission.md`, you state only what the build ledger, `build-plan.md` ' +
    'and the points of feedback show.');
  contains(writer, 'when members commented, the path of `feedback.json`: read that file too.');
});

// Catches: a writer that takes a part as built when it is not sure, or that writes for the team.
test('the submission writer says of each part that a step left out whether the work has it now', () => {
  const left = section(skill('writing-submissions'), 'The parts that the steps left out');
  inOrder(left, 'With the line "Left out by the steps:" in the prompt, also write ' +
    '`.reports/left-out.md`', 'one line for each line under it, in the same order, and no ' +
    'other line', 'The code has the whole part: write only `built` after the colon.',
  'It does not, or you are not sure: write what the change does not do',
  'Name no step, file, path or link, and write no code.');
  contains(agent('submission-writer'), 'When you cannot write `.reports/left-out.md`, go on.');
  for (const name of ['workflow-implement-plan', 'workflow-implement-fast-track']) {
    inOrder(section(skill(name), 'The submission'),
      '1. Run `<skill folder>/checks.cjs left-out`. Start ${qory:agents/submission-writer}',
      'the lines that `left-out` printed, unchanged, or none when it failed',
      'checks.cjs report-build ');
  }
});

test('the session writes the text of the change after the last step, and not on a stop', () => {
  const submission = section(WORKFLOW, 'The submission');
  inOrder(submission, 'Start ${qory:agents/submission-writer} in the foreground',
    '<folder>/.reports/submission-writer-1.md',
    'Run `<skill folder>/checks.cjs report-build --inputs <inputs>`',
    'With 0 and a last line that starts with "Wrote no file", start the submission writer ' +
      'again with its lines quoted', 'at most twice',
    'With 0 and any other last line, go on with step 3.',
    'With exit 2, 3 or 4, end as "Failures" lists for the checks script.',
    'Run `<skill folder>/checks.cjs check build-report --inputs <inputs> ' +
      '<folder>/build-report.md`.',
    'run `<skill folder>/checks.cjs report-build --drop --inputs <inputs>`',
    'The change is not ready, because the build report differs from the records of the run.',
    '<qory> artifact push build-report <folder>/build-report.md',
    'When it fails, do steps 2 to 4 again, at most twice more.',
    'run `report-build --drop` as in step 3',
    'The run could not push its build report.',
    '5. Do "Replies to comments" of `running-a-software-workflow`',
    'Go back to the section that started this one.');
  // The skip list, and the two ends that "The submission" writes.
  contains(submission, 'Skip this section where another says so and at an end as "Failures" ' +
    'lists. Do only step 5 when this session ran no `step end <id> done`, unless the build ' +
    'plan has no deliverable. Do only step 5 too when each step that it ended done is a step ' +
    '`script:`, or a step `fix:` of a finding in a ' +
    'line "Start no developer for", and `head.address.path` in ' +
    '`<folder>/pull-request/<name>/v<N>/pull-request.json`, with the `name` and ' +
    '`newest_version` of its entry in `index.json`, is the commit that `git rev-parse HEAD` ' +
    'prints: that pull request and its build report stand.');
  for (const cause of ['the text of the change still breaks the rules for it',
    'the build report differs from the records of the run']) {
    contains(submission, 'stop the run as "Failures" of `running-a-workflow` lists, with ' +
      `"The change is not ready, because ${cause}."`);
  }
  contains(submission, 'With exit 3 and the first line `Build the change in fewer commits`, ' +
    'start no agent, and stop the run with the line of "Any other case" of "Failures" and ' +
    'that line as the cause.');
  // The last line after a failure of the writer names its cause, and no claim of what qory
  // does next.
  contains(submission, 'with "The run wrote no text of the change, because <the cause>." in ' +
    'place of the line of its case "Any other case".');
  assert.doesNotMatch(oneLine(submission), /pushed no change/);
  // A fix of a non-blocking finding that needs a change to the build plan fails and leaves the
  // session at its end, as a done step does.
  contains(section(WORKFLOW, 'The order of the run'), 'A step that ends otherwise than done ' +
    'ends the steps, unless it fixes a `non-blocking` finding and needs a change to the build ' +
    'plan, or its part cannot be built.');
  contains(section(WORKFLOW, 'The end'), 'Do "The demos of the final code", then "Pictures", ' +
    'then "The submission", then "The end" of `running-a-workflow`');
  // Such a finding stays open, so the end line says so, also when no step ended done.
  inOrder(section(WORKFLOW, 'The end'), 'and no finding is open."',
    'or, when the last line of `findings open` counts answered findings, "The change is ready ' +
      'for review: each planned change was built before this run."',
    '`<f>` counts the steps `fix:f<N>` of a `non-blocking` finding that ended failed as step 2 ' +
      'of "A change to the build plan" lists.',
    'When `<f>` is 1 or more, add "<f> non-blocking findings stay open, because their fix ' +
      'needs a change to the build plan." at the end of that line, or "1 non-blocking finding ' +
      'stays open, because its fix needs a change to the build plan." for one.',
    'With no step of the other kinds, that sentence follows the line of the corrected scripts, ' +
      'or with none "The change is ready for review: each planned change was built before this ' +
      'run."');
  inOrder(section(WORKFLOW, 'A step that fails'), 'Run `step end <id> failed',
    'commit it with the two commands of "The end"', 'Then do "The submission"',
    'End with "The run stopped, because');
  // A change to the build plan does "The submission" only after a done step of this session.
  contains(section(WORKFLOW, 'A change to the build plan'), 'When a `deliverable:` or `fix:` ' +
    'step of this session ended done, do "The submission".');
});

test('the session withdraws the demo script of a removed scenario, approved ones too', () => {
  const removed = section(WORKFLOW, 'Removed demo scenarios');
  contains(removed, 'For each `demo-script` named as a removed scenario whose newest version ' +
    'is not withdrawn and whose `writer` has not the `kind` `person`, run `<qory> artifact ' +
    'push demo-script --name <scenario> --withdraw`. With a failure other than 4, stop ' +
    'the run as "Failures" lists');
  contains(removed, 'For each entry that a member uploaded and each push that exited with 4, ' +
    'write the line "<scenario>: removed by Shape, still on the gate"');
});

test('the session scripts the demos after the last deliverable and before the first finding',
  () => {
    const order = section(WORKFLOW, 'The order of the run');
    inOrder(order, 'each deliverable that is not built', 'Then do "Demo scripts"',
      'then each feedback point, then each `Fix first` finding', 'in the order printed, ' +
      'as the step `fix:<id>`, such as `fix:p2` or `fix:f3`');
    const demos = section(WORKFLOW, 'Demo scripts');
    contains(demos, 'Run `<skill folder>/checks.cjs demo check --inputs <inputs>`.');
    contains(demos, 'With 0 and a last line that starts with "No demo script to write", go on ' +
      'with step 4.');
    contains(demos, 'With 1 and the first line "Add a module that films demos, such as ' +
      'browser-screens, to the harness.", start no agent, and end as "Points" of ' +
      '`running-a-workflow` lists, with one `run_again` point. Its text is "The demo ' +
      'scenarios need a module that scripts demos, and this workspace has none, so the run ' +
      'wrote no demo script." and its `fix` is that first line.');
    contains(demos, 'With 2 or 3, end as "Failures" lists, with the step "the check of the demo ' +
      'scripts".');
    contains(demos, 'Otherwise load the skill that the line "Load the skill <skill> of ' +
      'module <module>." of `demo check` names, and follow it for the scenarios that `demo ' +
      'check` names.');
    // The skill and the role are named in plain words: a ${qory:...} reference would fail the
    // compose of a stack with no module that ships them, and a stack has no optional role.
    assert.doesNotMatch(WORKFLOW, /\$\{qory:(skills\/scripting-demos|agents\/demo-author)\}/);
    contains(demos, 'When the skill ends the run, end as it lists, and skip "The submission". ' +
      'Otherwise run the call of step 1 again.');
  });

test('the frames of a demo run get the review of Verify, and a defect goes to the developer', () => {
  const frames = section(WORKFLOW, 'The frames of a demo');
  inOrder(frames, 'notes demo-reviewer', 'starts <run> implement-plan-<id>-demo-reviewer 9',
    'Start ${qory:agents/demo-reviewer}', '`<folder>/.demo/<id>.json`, the path of each file in ' +
    '`<frames>`');
  // Catches: a defect of the app that waits for Verify, or whose script is changed for it.
  const defect = section(WORKFLOW, 'A defect that a demo shows');
  inOrder(defect, 'When this session still does a step `fix:<f>` for the same defect',
    'It does none for a finding that this correction of the script answers.',
    'Write the line `Repair: <d>`', 'end its step with `<file>` as the `--report`',
    'Do "A step" for `<d>` once more, with `<file>`, written when it is missing, as a further ' +
      'file of `step begin`', 'When it ends done, run `hooks after-deliverable`.',
    'to `<folder>/.demo/<id>.json`, run `demo run <id>`, and do "The frames of a demo"',
    'With each step passed, add the line `Look passed: <id>` to the newest report of the agent',
    'With `Reply: disputed: <why>`', 'count it as green', 'correct the script');
  // Catches: a session that builds the deliverable again with no word of its known defect.
  contains(section(WORKFLOW, 'The order of the run'), 'For each line "Repair <id>: the ' +
    'demo of <scenario> shows a defect." of `resume` about one, do "A defect that a demo shows" ' +
    'instead, from step 3 on, with the lines under it as the defect, unless `demo check ' +
    '--inputs <inputs>` has a fault line about the scenario: its script comes first.');
});

test('the session starts no developer for a finding that a corrected demo script answers', () => {
  // Catches: a developer that gets the finding of a fault of the script, which no change of the
  // code closes, and a finding of the product whose developer does not get the cause.
  const demos = section(WORKFLOW, 'Demo scripts');
  contains(demos, '"Start no developer for <ids>: the script of <scenario> was corrected.": do ' +
    'no step `fix:<id>` for these findings. The next verification closes them.');
  contains(demos, '"Give the developer of <ids> the cause of the failed demo of <scenario>.": ' +
    'in the step `fix:<id>` of each, give `<agent>` the lines under it too, quoted.');
  // Catches: a developer who finds the app right, after which nobody repairs the script.
  contains(demos, 'When that step ends done with the line `Reply: disputed: <why>`, start no ' +
    'other developer for these ids, and do steps 1 to 4 again: `demo check` then asks for a ' +
    'correction of the script.');
  // Catches: a fix of a finding that blocks nothing, whose commit voids every review and film.
  contains(demos, '"Fix no finding left unfixed: only a demo script was at fault.": do no step ' +
    '`fix:<id>` for a `Left unfixed` finding, so that the reviewed commit stays.');
  contains(read(MODULES, 'software-factory/skills/changing-code/SKILL.md'), 'A failed demo is ' +
    'not true when the app does what the step expects: the reason is what its script must do ' +
    'instead.');
  // The author of a script takes none of these lines for a fault of the script.
  contains(read(MODULES, 'browser-screens/skills/scripting-demos/SKILL.md'), 'starts with none ' +
    'of "Start check-reviewer", "Start no developer", "Give the developer", "Fix no finding" ' +
    'and "Load the skill".');
  // Catches: a way back that passes over the second demo check, so a developer starts as before.
  contains(read(MODULES, 'browser-screens/skills/scripting-demos/SKILL.md'), 'When every ' +
    'scenario has its script, go back to step 3 of "Demo scripts" of `workflow-implement-plan`.');
  contains(section(WORKFLOW, 'The order of the run'), 'but no finding that step 4 of "Demo ' +
    'scripts" leaves out');
  contains(section(WORKFLOW, 'The end'), 'With no step of these kinds, and a line "Start no ' +
    'developer for" in step 4 of "Demo scripts", end with "The change is ready for review: the ' +
    'script of 1 demo was corrected.", or "the scripts of 2 demos were corrected" for 2 such ' +
    'lines.');
});

test('each new agent has guardrails, stop conditions, expected output and tier thinking', () => {
  for (const name of ['software-developer', 'software-debugger']) {
    const text = agent(name);
    for (const title of ['Guardrails', 'Stop conditions', 'Expected output']) {
      assert.match(text, new RegExp(`\\n## ${title}\\n`), `${name} has no ## ${title}`);
    }
    assert.match(text, /\nmodel: \$\{qory:thinking\}\n/, name);
    assert.match(text, /\ntools: Read, Skill, Write, Edit, Bash\n/, name);
    for (const tool of ['Bash', 'Write', 'Edit']) {
      assert.match(text, new RegExp(`\\nTool exception: ${tool}, because `), `${name}: ${tool}`);
    }
    contains(section(text, 'Guardrails'),
      'Change only the paths that the build plan lists for the deliverable');
    contains(section(text, 'Stop conditions'),
      'report `Blocked: needs a change to the build plan: <the change>`');
    // The fix of a screen change with no demo criterion is a member's choice: the writer
    // changes no file and reports the line of `screens`, with the file of the finding.
    // The condition is for a step fix:<id> only: the fast track, whose step is small-change,
    // never stops on a screen change.
    contains(section(text, 'Stop conditions'), 'In a step `fix:<id>`, if the finding to fix ' +
      'is a screen change that the acceptance criteria plan no demo for, change no file, and ' +
      'report `Blocked: needs a demo criterion for a screen change: <path>`, with the ' +
      '`file` of the finding as `<path>`.');
    assert.match(section(text, 'Expected output'), /\nLeft out: none\n<done or blocked>\n```/);
    // The guardrail forbids a change under .qory/, so no sentence sends a writer there, but for
    // a merge of resolve-conflicts in the folder of a change request.
    contains(text, 'the line "Further repositories: yes" or "no"');
    assert.doesNotMatch(text.replace(/nothing (?:else )?under `\.qory\/`/, '')
      .replaceAll('`.qory/change-requests/<name>`', ''), /\.qory\//, name);
  }
  assert.match(agent('software-debugger'), /- \$\{qory:skills\/debugging-failures\}, next:/);
  assert.doesNotMatch(agent('software-developer'), /debugging-failures/);
});

test('the stack declares implement-plan, and binds developer and debugger', () => {
  const stack = read(ROOT, 'stacks/software/qory-stack.yaml');
  assert.ok(stack.includes(
    '\n  implement-plan: {name: Implement plan, tier: balanced, access: write, plan: ' +
    'build-plan,\n    judges: false, docker: true, reviewers: [check-reviewer, demo-reviewer, ' +
    'plan-reviewer],\n    hook_points: {after-deliverable: ' +
    '{at: inside, kinds: [check, enrich]},\n      after-implementation-round: {at: end, ' +
    'kinds: [check, review, enrich]}}}\n'));
  const settings = JSON.parse(read(SOFTWARE, 'settings/claude/settings.json'));
  for (const rule of ['Skill(harness:workflow-implement-plan)',
    'Skill(harness:changing-code)', 'Skill(harness:debugging-failures)',
    'Skill(harness:making-small-changes)', 'Agent(harness:software-developer)',
    'Agent(harness:software-debugger)']) {
    assert.ok(settings.permissions.allow.includes(rule), rule);
  }
  // The stack binds the roles that a module, such as a plugin of the software factory, may
  // replace, and the module software-factory provides none of them, so the provides of such a
  // module replaces the stack's agent.
  assert.ok(stack.includes('\nbind:\n  agents:\n    explorer: code-explorer\n' +
    '    developer: software-developer\n    debugger: software-debugger\nworkflows:\n'));
  const manifest = read(SOFTWARE, 'qory-module.yaml');
  const provided = /\nprovides:\n {2}agents:\n((?: {4}.*\n| {6}.*\n)+)/.exec(manifest)[1];
  assert.doesNotMatch(provided, /^ {4}(explorer|developer|debugger):/m);
  // The end check after a run's session expects spec-reviewer, so the module keeps spec-review.
  assert.match(provided, /^ {4}spec-review: spec-reviewer$/m);
  contains(manifest, 'the workflow-implement-plan skill, which builds one ticket\'s planned ' +
    'changes');
});

// ---- A checkout, a store and a session -----------------------------------------------------

const T = '2026-11-18T10:00:00Z';
const CRITERIA = `${JSON.stringify({
  summary: 'Two criteria cover the export of the order list.',
  criteria: [
    { id: 'ac-1', text: 'The export has one line per order.', check: 'Tests' },
    { id: 'ac-2', text: 'The export starts with a header line.', check: 'Demo: The header' },
  ],
}, null, 2)}\n`;

// The runner of the checks, in the start commit: each check file exports a list of
// [name, test]; the runner writes reports/junit.xml and exits 1 when a test failed.
const RUNNER = `'use strict';
const fs = require('node:fs');
const path = require('node:path');
const cases = [];
let failed = 0;
for (const file of process.argv.slice(2)) {
  for (const [name, check] of require(path.resolve(file))) {
    try {
      check();
      cases.push('<testcase classname="' + file + '" name="' + name + '"/>');
    } catch (error) {
      failed += 1;
      cases.push('<testcase classname="' + file + '" name="' + name + '"><failure message="' +
        String(error.message).replace(/[<&"]/g, ' ') + '"/></testcase>');
    }
  }
}
fs.mkdirSync('reports', { recursive: true });
fs.writeFileSync('reports/junit.xml', '<testsuite tests="' + cases.length + '" failures="' +
  failed + '">' + cases.join('') + '</testsuite>');
process.exit(failed ? 1 : 0);
`;

// The code at the start commit, the locked check of ac-1, and what each deliverable writes.
const START = "'use strict';\nmodule.exports = { exportOrders: () => '' };\n";
const LINES = "'use strict';\nmodule.exports = { exportOrders: (orders) => " +
  "orders.map((one) => String(one.id)).join('\\n') };\n";
const HEADER = "'use strict';\nmodule.exports = { exportOrders: (orders) => " +
  "['id', ...orders.map((one) => String(one.id))].join('\\n') };\n";
const WRONG = "'use strict';\nmodule.exports = { exportOrders: () => 'id' };\n";
const CHECK_1 = `'use strict';
const assert = require('node:assert');
const { exportOrders } = require('../src/orders.cjs');
module.exports = [['AC-1: the export has one line per order', () => {
  const lines = exportOrders([{ id: 1 }, { id: 2 }]).split('\\n');
  assert.equal(lines.filter((line) => /^[0-9]+$/.test(line)).length, 2);
}]];
`;
const HEADER_TEST = `'use strict';
const assert = require('node:assert');
const { exportOrders } = require('../src/orders.cjs');
module.exports = [['the export starts with a header line', () => {
  assert.equal(exportOrders([{ id: 1 }]).split('\\n')[0], 'id');
}]];
`;

const PLAN = `## Summary

The order list gets an export, in two changes.

## Deliverables

| Id | Change | Criteria | Files | Check |
|---|---|---|---|---|
| d-1 | Write one line per order. | AC-1, "The export has one line per order" | \
\`src/orders.cjs\`, \`tests/\` | \`tests/lines.check.cjs\` |
| d-2 | Start the export with a header line. | AC-2, "The export starts with a header line" | \
\`src/orders.cjs\`, \`tests/header.test.cjs\` | \`tests/header.test.cjs\` |

## Commands

| Kind | Command | Test files | Result file | Result format | Rerun | Source |
|---|---|---|---|---|---|---|
| targeted | \`node check-runner.cjs\` | \`**\` | \`reports/junit.xml\` | junit | none | repository: \`check-runner.cjs\` |
| lint | none | none | none | none | none | The repository has no linter. |
| types | none | none | none | none | none | The repository has no type check. |
| build | none | none | none | none | none | The repository has no build. |
| full | \`node check-runner.cjs\` | none | \`reports/junit.xml\` | junit | none | found: \`check-runner.cjs:1\` |
`;

// The newest demo scenarios remove scenario-2, whose demo script stays listed.
const SCENARIOS = `## Summary

One scenario shows the export of the order list.

### scenario-1: Export the orders

Starting state: the member \`sam@example.com\` signs in. The order list is open.

| Step | Action | What the viewer sees | Screen |
|---|---|---|---|
| 1 | Export the orders. | The export has one line per order. | \`orders\` |

Shows: ac-1

Evidence: pictures

### scenario-2: Read the header

Removed, because the rework checks the header by tests.
`;

function version(root, type, number, file, text, name = 'main') {
  const dir = path.join(root, type, name, `v${number}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
}

// listVersion adds version number of type, which the run run wrote, to the index.json at file,
// with the SHA-256 of each file of stored, a file or a folder, as qory lists a stored version.
// The qory stub runs it after each push; with withdraw, it adds a withdrawn version of the name
// with no file.
function listVersion(file, type, number, run, stored, name = 'main', withdraw = '') {
  const fs = require('node:fs');
  const crypto = require('node:crypto');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  let entry = index.artifacts.find((one) => one.type === type && one.name === name);
  if (!entry) {
    entry = { type, name, approved_version: null, newest_version: null, versions: [] };
    index.artifacts.push(entry);
  }
  const { basename, join } = require('node:path');
  const stores = withdraw ? [] : fs.statSync(stored).isDirectory()
    ? fs.readdirSync(stored).map((one) => join(stored, one)) : [stored];
  const files = stores.map((one) => ({ filename: basename(one),
    sha256: crypto.createHash('sha256').update(fs.readFileSync(one)).digest('hex') }));
  entry.versions.push({ id: `av_${type}${name}${number}`, number: Number(number),
    writer: { kind: 'run', run_id: run || 'run-0' }, at: new Date().toISOString(), files,
    ...(withdraw ? { withdrawn: true } : {}) });
  entry.newest_version = Math.max(...entry.versions.map((one) => one.number));
  fs.writeFileSync(file, JSON.stringify(index));
}

function git(repo, env, ...argv) {
  const ran = childProcess.spawnSync('git', ['-C', repo, ...argv], { env, encoding: 'utf8' });
  assert.equal(ran.status, 0, ran.stderr);
  return ran.stdout.trim();
}

const entry = (type, number, name = 'main', extra = {}) => ({ type, name, approved_version: null,
  newest_version: number, versions: Array.from({ length: number }, (_, at) => ({
    id: `av_${type}${name}${at + 1}`, number: at + 1, writer: { kind: 'run', run_id: 'run_0' },
    at: T, files: [] })), ...extra });

// withdrawCheck is the check of a withdrawal that the qory stub runs, as withdrawRefusal of
// qory's cmd/withdraw.go orders it: it prints the cause and exits 4 for a name whose newest
// version that no cancelled run wrote is approved, is missing, is a withdrawal, or is an
// upload by a member.
function withdrawCheck(file, type, name) {
  const index = JSON.parse(require('node:fs').readFileSync(file, 'utf8'));
  const one = index.artifacts.find((a) => a.type === type && a.name === name);
  const newest = (one ? one.versions : []).filter((v) => !v.cancelled)
    .sort((a, b) => a.number - b.number).at(-1);
  const why = (newest && newest.id === one.approved_version &&
    'A member approved its newest version.') ||
    (!newest && 'It has no version outside cancelled runs.') ||
    (newest.withdrawn && 'Its newest version is already a withdrawal.') ||
    (newest.writer.kind === 'person' && 'Its newest version is an upload by a member.');
  if (why) {
    process.stderr.write(`${why}\n`);
    process.exit(4);
  }
}

// SCRIPT_STATES are the states of the demo script of scenario-2 that work sets: approved by
// a member, uploaded by a member, or written only by a cancelled run.
const SCRIPT_STATES = {
  approved: (one) => { one.approved_version = one.versions[0].id; },
  person: (one) => { one.versions[0].writer = { kind: 'person', name: 'Sam Example' }; },
  cancelled: (one) => { one.versions[0].cancelled = true; },
};

// work returns a new checkout with the runner and the code in its start commit, an artifact
// folder and a store with the criteria, the build plan, two versions of the demo scenarios and
// a demo script of each scenario, the demo script of scenario-2 in the state script, a qory
// stub, and the input file with the start members, qory.workflow.name set to the bare name
// of the workflow, as qory writes it, and qory.workflow.judges set to false.
function work({ script } = {}) {
  const w = { repo: fresh('repo'), artifacts: fresh('artifacts'), store: fresh('store'),
    bin: fresh('bin') };
  const index = { version: 1, artifacts: [
    entry('acceptance-criteria', 1, 'main', { stage_id: 'st_1',
      approved_version: 'av_acceptance-criteriamain1' }),
    entry('build-plan', 1), entry('demo-scenarios', 2),
    entry('demo-script', 1, 'scenario-1'), entry('demo-script', 1, 'scenario-2')] };
  if (script) SCRIPT_STATES[script](index.artifacts.at(-1));
  // lock records the SHA-256 of the build plan that index.json lists.
  index.artifacts.find((one) => one.type === 'build-plan').versions[0].files = [{
    filename: 'build-plan.md', sha256: crypto.createHash('sha256').update(PLAN).digest('hex') }];
  for (const root of [w.artifacts, w.store]) {
    fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index));
    version(root, 'acceptance-criteria', 1, 'acceptance-criteria.json', CRITERIA);
    version(root, 'build-plan', 1, 'build-plan.md', PLAN);
    version(root, 'demo-scenarios', 2, 'demo-scenarios.md', SCENARIOS);
  }
  w.log = path.join(w.bin, 'log');
  fs.writeFileSync(path.join(w.bin, 'index.js'),
    `${listVersion}\nlistVersion(...process.argv.slice(2));\n`);
  fs.writeFileSync(path.join(w.bin, 'withdraw-check.js'),
    `${withdrawCheck}\nwithdrawCheck(...process.argv.slice(2));\n`);
  w.qory = path.join(w.bin, 'qory');
  const index_js = `'${process.execPath}' '${path.join(w.bin, 'index.js')}' ` +
    `'${w.store}/index.json'`;
  // A withdrawal that withdrawCheck stops exits 4, as qory does.
  fs.writeFileSync(w.qory, `#!/bin/sh
printf '%s\\n' "$*" >> '${w.log}'
case "$1 $2" in
'artifact push')
  cd '${w.store}' || exit 1
  if [ "$4 $6" = '--name --withdraw' ]; then
    '${process.execPath}' '${path.join(w.bin, 'withdraw-check.js')}' \\
      '${w.store}/index.json' "$3" "$5" ||
      exit 4
    n=$(( $(ls -d "$3/$5"/v* 2>/dev/null | wc -l) + 1 ))
    mkdir -p "$3/$5/v$n"
    ${index_js} "$3" "$n" "$QORY_RUN_ID" '' "$5" withdraw
    echo "Withdrew $3 $5 as version $n."
    exit 0
  fi
  if [ "$3 $4" = 'screenshot --name' ]; then
    name=$5
    shift 5
    [ "$1" = --note ] || exit 9
    shift 2
    # The test names an artifact here whose push qory refuses.
    if [ "$(cat '${w.bin}/refused' 2>/dev/null)" = "$name" ]; then
      echo 'Shrink the files.' >&2
      exit 4
    fi
    out=$('${process.execPath}' '${PUSH}' push screenshot "$@" 2>&1) ||
      { printf '%s\\n' "$out" >&2; exit 4; }
    n=$(( $(ls -d "screenshot/$name"/v* 2>/dev/null | wc -l) + 1 ))
    mkdir -p "screenshot/$name/v$n" && cp "$@" "screenshot/$name/v$n/"
    ${index_js} screenshot "$n" "$QORY_RUN_ID" "screenshot/$name/v$n" "$name"
    echo "Pushed screenshot $name version $n."
    exit 0
  fi
  case "$3" in
  build-ledger|acceptance-lock|build-report|build-plan) program='${PUSH}';;
  *) exit 9;;
  esac
  # qory gives the push check of the plan the inputs of the session.
  if [ "$3" = build-plan ]; then
    out=$('${process.execPath}' "$program" push "$3" --inputs "$STUB_INPUTS" "$4" 2>&1)
  else
    out=$('${process.execPath}' "$program" push "$3" "$4" 2>&1)
  fi ||
    { printf '%s\\n' "$out" >&2; exit 4; }
  n=0
  for dir in "$3"/main/v*; do [ -d "$dir" ] && n=$((n + 1)); done
  n=$((n + 1))
  mkdir -p "$3/main/v$n" && cp "$4" "$3/main/v$n/$(basename "$4")"
  ${index_js} "$3" "$n" "$QORY_RUN_ID" "$3/main/v$n/$(basename "$4")"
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
  # With show.json in the stub's folder, as endsWithPoint writes it, the stub stores the
  # verdict as a version of the run, which work-item show and the pull then give to end.
  if [ -f '${w.bin}/show.json' ]; then
    cd '${w.store}' || exit 1
    n=$(( $(ls -d verdict/main/v* 2>/dev/null | wc -l) + 1 ))
    mkdir -p "verdict/main/v$n"
    printf '{"verdict": "%s", "points": %s}\n' "$3" "$(cat "$5")" > "verdict/main/v$n/verdict.json"
    ${index_js} verdict "$n" "$QORY_RUN_ID" "verdict/main/v$n/verdict.json"
  fi
  exit 0;;
'work-item show')
  [ -f '${w.bin}/show.json' ] || exit 9
  cat '${w.bin}/show.json'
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
  const files = { 'README.md': 'The shop.\n', '.gitignore': 'reports/\n',
    'check-runner.cjs': RUNNER, 'src/orders.cjs': START };
  for (const [name, text] of Object.entries(files)) writeFile(w, name, text);
  git(w.repo, w.env, 'add', '-A');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Start');
  w.start = git(w.repo, w.env, 'rev-parse', 'HEAD');
  // The run's inputs folder has inputs.json and start-artifacts, as qory writes both.
  const start = path.join(fresh('in'), 'start-artifacts');
  fs.cpSync(w.artifacts, start, { recursive: true });
  w.inputs = path.join(path.dirname(start), 'inputs.json');
  const qory = { harness_extensions: {}, start_commits: [{ path: w.repo, commit: w.start }],
    start_artifacts: start, workflow: { name: 'implement-plan', judges: false } };
  composed.writeInputs(w.inputs, { qory });
  return w;
}

// PLUGIN has the layout of the composed plugin that the checks script reads: the agents of both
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
// With earlier, it is the session number of the run of earlier, such as after Run another
// round.
let runs = 0;
function session(w, earlier, number) {
  const run = earlier ? earlier.run : `run-${++runs}`;
  const env = { ...w.env, ARTIFACTS: w.artifacts, QORY_RUN_ID: run, STUB_INPUTS: w.inputs,
    PATH: `${w.bin}${path.delimiter}${process.env.PATH}`,
    ...(earlier ? { QORY_SESSION: number } : {}) };
  const outbox = path.join(w.repo, '.qory/outbox', run);
  const data = JSON.parse(read(w.inputs));
  fs.writeFileSync(w.inputs, JSON.stringify({ ...data, qory: { ...data.qory, outbox,
    run_id: run } }));
  // As qory does, the harness home of the run has a copy of the inputs with the same bytes,
  // which run locked reads in a run, and whose qory.run_id is the run that the checks read.
  // The session starts from the plugin in that home, and QORY_HARNESS_HOME is DECOY.
  const home = fresh('home');
  fs.copyFileSync(w.inputs, path.join(home, 'inputs.json'));
  fs.copyFileSync(path.join(path.dirname(w.inputs), 'outputs.json'),
    path.join(home, 'outputs.json'));
  // film pages starts the app only from a skill whose home it finds: the plugin is a copy there.
  if (w.roles) {
    fs.writeFileSync(path.join(home, 'roles.json'), JSON.stringify(w.roles));
    fs.cpSync(PLUGIN, path.join(home, 'claude', 'plugin'), { recursive: true });
  }
  env.QORY_HARNESS_HOME = DECOY;
  const call = (...argv) => {
    let out = '';
    let err = '';
    const first = watch();
    const status = main(argv, {
      cwd: w.repo, artifacts: [w.artifacts], env, plugin: composed.pluginAt(home, PLUGIN),
      qory: w.qory, spawn: viaSh, ...(w.preflight ? { preflight: w.preflight } : {}),
      ...(w.walled ? { walled: () => true } : {}),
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

// screens runs `checks.cjs screens --inputs <inputs> --plan` of w, as the session runs it, from
// a harness home with the modules of the repository and, with rules, a module whose
// surface-rules.json is rules. more has further arguments.
function screens(w, env, rules, more = []) {
  const home = fresh('home-screens');
  fs.mkdirSync(path.join(home, 'modules'));
  for (const module of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, module), path.join(home, 'modules', module));
  }
  if (rules) {
    fs.mkdirSync(path.join(home, 'modules', 'example-web'));
    fs.writeFileSync(path.join(home, 'modules', 'example-web', 'surface-rules.json'),
      JSON.stringify(rules));
  }
  let out = '';
  let err = '';
  const first = watch();
  const status = main(['screens', '--inputs', w.inputs, '--plan', ...more], {
    cwd: w.repo, artifacts: [w.artifacts], env, plugin: path.join(home, 'modules', 'core'),
    out: { write: (text) => { out += text; } },
    err: { write: (text) => { err += text; } },
    firstLine: first.firstLine,
  });
  first.check(status, err);
  return { status, out, err };
}

// qory runs a command of the stub, as the session runs `<qory> ...`, through /bin/sh.
function qory(w, call, ...argv) {
  const ran = childProcess.spawnSync('/bin/sh', [w.qory, ...argv], { cwd: w.repo,
    encoding: 'utf8', env: call.env });
  return { status: ran.status, out: ran.stdout, err: ran.stderr };
}

const logOf = (w) => (fs.existsSync(w.log) ? fs.readFileSync(w.log, 'utf8').split('\n')
  .filter(Boolean) : []);

function writeFile(w, name, text) {
  fs.mkdirSync(path.dirname(path.join(w.repo, name)), { recursive: true });
  fs.writeFileSync(path.join(w.repo, name), text);
}

// newest returns the parsed newest version of type in the store.
function newest(w, type, file) {
  const base = path.join(w.store, type, 'main');
  const number = fs.readdirSync(base).map((name) => Number(name.slice(1))).sort((a, b) => a - b)
    .at(-1);
  return JSON.parse(read(base, `v${number}`, file));
}

// lockFirst does what write-acceptance-checks does before this workflow: it commits the check
// of ac-1, which fails on the start commit, and locks it with acceptance-lock version 1.
function lockFirst(w, call) {
  writeFile(w, 'tests/lines.check.cjs', CHECK_1);
  const ran = call('run', 'targeted', 'tests/lines.check.cjs', '--inputs', w.inputs);
  assert.equal(ran.status, 0, ran.out);
  const frozen = call('freeze', 'checks', '--inputs', w.inputs);
  assert.equal(frozen.status, 0, frozen.out);
  const commit = /^Froze checks as commit ([0-9a-f]{40}): /.exec(frozen.lines.at(-1));
  assert.ok(commit, frozen.out);
  const file = path.join(w.artifacts, 'acceptance-lock.json');
  fs.writeFileSync(file, JSON.stringify({ criteria: { version: 1 }, start_commit: w.start,
    commit: commit[1], checks: [{ criterion: 'ac-1', path: 'tests/lines.check.cjs',
      command: 'node check-runner.cjs tests/lines.check.cjs', failed_with: 1,
        observed: 'The reply shows the new hours.' }] }, null, 2));
  // The new check needs a clear report of check-reviewer before the lock.
  const asked = call('lock', file, '--inputs', w.inputs);
  assert.equal(asked.lines[0], 'Start check-reviewer on acceptance-lock.json, then lock again.',
    asked.out);
  const report = path.join(w.artifacts, /The report of this file is (\S+)\./.exec(asked.out)[1]);
  fs.mkdirSync(path.dirname(report), { recursive: true });
  fs.writeFileSync(report, JSON.stringify({ reviewer: 'check-reviewer', findings: [] }));
  const locked = call('lock', file, '--inputs', w.inputs);
  assert.equal(locked.status, 0, locked.out);
  fs.rmSync(file);
}

let reports = 0;
function report(w, name, text) {
  const file = path.join(w.artifacts, '.reports', `${name}-${++reports}.md`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

// writerReport is a report of the developer or the debugger, ending with leftOut.
const writerReport = (files, change, leftOut = 'Left out: none', cause = '') =>
  `What you read:\n- /tmp/qory-artifacts/in/inputs.json\n\nFiles:\n` +
  `${files.map((one) => `- ${one}`).join('\n')}\n\nChecks:\n- run targeted: green; record r1; ` +
  `"Ran 1 test."\n\n${cause}Change: ${change}\n\n${leftOut}\n\ndone\n`;

// The files of step begin: the build plan. step begin adds the skill and the agent files.
const stepFiles = (w) => [path.join(w.artifacts, 'build-plan/main/v1/build-plan.md')];

// checksOf runs the calls that the skill lists after an agent, each separately, and returns
// whether none is red: scope, lint, types, build, and the targeted checks of the step. A call
// is red when it exits 1, a scope whose last line starts with "Checked", or a run whose last
// line says red.
function checksOf(w, call, id, targeted) {
  const calls = [['scope', id], ['run', 'lint'], ['run', 'types'], ['run', 'build'], ...targeted]
    .map((argv) => [argv[0], call(...argv, '--inputs', w.inputs)]);
  for (const [, one] of calls) assert.ok([0, 1].includes(one.status), one.out + one.err);
  return calls.every(([verb, one]) => one.status === 0
    && !(verb === 'scope' && /^Checked/.test(one.lines.at(-1)))
    && !(verb === 'run' && /: red[,.]|[1-9]\d* red\.$/.test(one.lines.at(-1))));
}

// withdrawRemoved does "Removed demo scenarios" of the skill for the names that its rule
// keeps, as the skill text that a test above checks lists them: one push per name, and the
// line for each push that exits 4 and each name in uploaded, which a member uploaded. It
// returns the lines.
function withdrawRemoved(w, call, names, uploaded = []) {
  const lines = uploaded.map((name) => `${name}: removed by Shape, still on the gate`);
  for (const name of names) {
    const pushed = qory(w, call, 'artifact', 'push', 'demo-script', '--name', name, '--withdraw');
    assert.ok([0, 4].includes(pushed.status), pushed.err);
    if (pushed.status === 4) lines.push(`${name}: removed by Shape, still on the gate`);
  }
  return lines;
}

const withdrawals = (w) => logOf(w).filter((line) => line.includes('--withdraw'));

const SUBMISSION = ['# Write the order lines and a header in the export', '', '## Problem', '',
  'The export of orders has no lines.', '', '## Change', '',
  'The export writes one line per order.', ''].join('\n');

// submit does "The submission" of the skill: the submission writer writes its text and its
// report, report records it, report-build writes build-report.md and the outbox file,
// check build-report passes, and the push stores version 1 of build-report. It returns the
// paths of the two files.
function submit(w, call) {
  fs.writeFileSync(path.join(w.artifacts, '.reports', 'submission.md'), SUBMISSION);
  const written = path.join(w.artifacts, '.reports', 'submission-writer-1.md');
  fs.writeFileSync(written, `What you read:\n- ${w.inputs}\n\nFiles:\n- ` +
    `${path.join(w.artifacts, '.reports', 'submission.md')}\n\ndone\n`);
  const reported = call('report', 'submission-writer', written);
  assert.equal(reported.status, 0, reported.out);
  const built = call('report-build', '--inputs', w.inputs);
  assert.equal(built.status, 0, built.out + built.err);
  const file = path.join(w.artifacts, 'build-report.md');
  const checked = call('check', 'build-report', '--inputs', w.inputs, file);
  assert.equal(checked.status, 0, checked.out + checked.err);
  const pushed = qory(w, call, 'artifact', 'push', 'build-report', file);
  assert.equal(pushed.status, 0, pushed.out + pushed.err);
  assert.equal(read(w.store, 'build-report/main/v1/build-report.md'), read(file));
  return { handoff: path.join(call.outbox, 'pull-request', 'pull-request.json'),
    report: file };
}

// doneStep builds one step in one attempt of the developer, which writes file with code and each
// [path, text] of more, and returns the commit of the step.
function doneStep(w, call, id, file, code, more, targeted, leftOut = 'Left out: none',
  pass = 1) {
  const begun = call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w));
  assert.equal(begun.status, 0, begun.out);
  assert.equal(begun.lines.at(-1), `Run ${id} as pass ${pass}: start its agent, then run step ` +
    'end.');
  writeFile(w, file, code);
  for (const [name, text] of more) writeFile(w, name, text);
  const written = report(w, 'software-developer', writerReport([file, ...more.map((one) =>
    one[0])], 'The export writes the change of the step.', leftOut));
  const reported = call('report', 'software-developer', written);
  assert.equal(reported.status, 0, reported.out);
  assert.ok(checksOf(w, call, id, targeted), id);
  const frozen = call('freeze', id, '--inputs', w.inputs);
  assert.equal(frozen.status, 0, frozen.out);
  const ended = call('step', 'end', id, 'done', '--report', written, '--attempt', DEVELOPER);
  assert.equal(ended.status, 0, ended.out);
  return git(w.repo, w.env, 'rev-parse', 'HEAD');
}

// failStep ends a step failed after 3 red attempts, two of the developer and one of the
// debugger, each of which writes the [path, text] files.
function failStep(w, call, id, files, targeted) {
  assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).status, 0);
  let last;
  for (const name of ['software-developer', 'software-developer', 'software-debugger']) {
    for (const [file, text] of files) writeFile(w, file, text);
    const cause = name === 'software-debugger' ? 'Cause: not found: "Fix the code."\n' : '';
    last = report(w, name, writerReport(files.map((one) => one[0]), 'The export is wrong.',
      'Left out: none', cause));
    assert.equal(call('report', name, last).status, 0);
    assert.equal(checksOf(w, call, id, targeted), false);
  }
  const failed = call('step', 'end', id, 'failed', '--report', last, '--attempt', DEVELOPER,
    '--attempt', DEVELOPER, '--attempt', DEBUGGER);
  assert.equal(failed.status, 0, failed.out);
}

// The two steps of the plan: d-1 runs its locked check, d-2 its test file.
const LOCKED_1 = [['run', 'locked', 'ac-1']];
const TARGETED_2 = [['run', 'targeted', 'tests/header.test.cjs']];
const DEVELOPER = 'software-developer,developer,thinking';
const DEBUGGER = 'software-debugger,debugger,thinking';

test('the session builds two deliverables as two frozen commits with two ledger rows', () => {
  const w = work();
  const call = session(w);
  lockFirst(w, call);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  const commits = [];
  const steps = [
    ['deliverable:d-1', 'src/orders.cjs', LINES, [], LOCKED_1, 'Left out: none'],
    // Items end with the line # End, so that a list after it, such as the role notes, and the
    // last word stay out of the list.
    ['deliverable:d-2', 'src/orders.cjs', HEADER, [['tests/header.test.cjs', HEADER_TEST]],
      TARGETED_2, 'Left out:\n- The export has no footer line: a reader cannot tell a cut file ' +
      'from a whole one.\n# End\n\nRole notes read:\n- none'],
  ];
  for (const [id, file, code, more, targeted, leftOut] of steps) {
    commits.push(doneStep(w, call, id, file, code, more, targeted, leftOut));
  }
  // Two commits, the second on the first, each with the files of its step.
  assert.notEqual(commits[0], commits[1]);
  assert.equal(git(w.repo, w.env, 'rev-parse', `${commits[1]}^`), commits[0]);
  assert.equal(git(w.repo, w.env, 'show', '--name-only', '--format=', commits[0]),
    'src/orders.cjs');
  assert.equal(git(w.repo, w.env, 'show', '--name-only', '--format=', commits[1]),
    'src/orders.cjs\ntests/header.test.cjs');
  const ledger = newest(w, 'build-ledger', 'build-ledger.json');
  assert.deepEqual(ledger.steps.map((row) => [row.id, row.workflow, row.state, row.commit]),
    [['deliverable:d-1', 'implement-plan', 'done', commits[0]],
      ['deliverable:d-2', 'implement-plan', 'done', commits[1]]]);
  assert.deepEqual(ledger.steps[0].attempts, [{ agent: 'software-developer', role: 'developer',
    tier: 'thinking', model: 'unknown' }]);
  // "The submission" leaves pull-request.json with the text and the two commits, and
  // build-report.md with the two rows.
  assert.equal(submits(w), true);
  const { handoff, report: built } = submit(w, call);
  const sent = JSON.parse(fs.readFileSync(handoff, 'utf8'));
  assert.equal(sent.title, 'Write the order lines and a header in the export');
  assert.deepEqual(sent.steps, [{ commit: commits[0], step: 'deliverable:d-1' },
    { commit: commits[1], step: 'deliverable:d-2' }]);
  assert.match(fs.readFileSync(built, 'utf8'),
    /\| deliverable:d-2 \| 1 \| deliverable \| done \|/);
  // The end check passes on the artifact folder after the two steps, with judges false in the
  // inputs; the log of the stub has no verdict call. That the session runs none is the rule of
  // "The end" of running-a-workflow, which checks.test.js checks. The end check reads the
  // pull-request.json that report-build wrote: the same file with an empty title fails it.
  const inputs = withOutput(w);
  const written = fs.readFileSync(handoff, 'utf8');
  fs.writeFileSync(handoff, JSON.stringify({ ...sent, title: '' }));
  const broken = call('end', w.artifacts, '--inputs', inputs);
  assert.equal(broken.status, 1);
  assert.match(broken.out + broken.err, /<outbox>\/pull-request\/pull-request\.json/);
  fs.writeFileSync(handoff, written);
  const ended = call('end', w.artifacts, '--inputs', inputs);
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.deepEqual(logOf(w).filter((line) => line.startsWith('run verdict')), []);
  // A step that is built replays with the same inputs, so a later session builds it once.
  const again = call('step', 'begin', 'deliverable:d-1', 'implement-plan', '--inputs',
    w.inputs, ...stepFiles(w));
  assert.equal(again.status, 0, again.out);
  assert.match(again.lines.at(-1), /^Replay deliverable:d-1 from pass 1: /);
});

test('a step runs the tests of its touched files, and only one that failed before the build ' +
  'too is not red', () => {
  // Catches: a test of a changed file that nobody ran, a step that fails for a test that was red
  // before the build, and a test that an earlier step broke taken as such a one.
  const step = section(WORKFLOW, 'A step');
  inOrder(step, 'Add these lines: ``` Do "The tests of the touched files" of `running-checks` for ' +
    'each file that this step changes, also in an earlier attempt. No locked check is one of ' +
    'these tests. Name in your report each test file that stays red and that your change did not ' +
    'break. ```', 'The targeted checks of a step:', 'Then, in each step, make the calls of ' +
    'item 2 alone of "The tests of the touched files" of `running-a-software-workflow`, for ' +
    'the lines of the newest report', 'none for a locked check, or for a path that a call of ' +
    'the list ran.', 'make it once more with `--start`, on the commit before the build, in ' +
    'place of "A variable that is not set". When it fails there in the same way, it is not red.',
    // Catches: a repair that is held by a test file that was red before the work item.
    'When a `run targeted` of the list is red, run `run targeted \'<path>\' --start --inputs ' +
    '<inputs>` once in the step for each failed file that is the Check cell of a row and no locked ' +
    'check. The call is not red when each failed file is such a file, exists on the start commit ' +
    'and fails there in the same way, and the newest report of the agent names it. This holds for ' +
    'no row with "Failed elsewhere:".');
  // Catches: a delay that Build commits, and a more patient test in place of a repair.
  contains(section(skill('workflow-implement-plan'), 'A step'), 'For a row with "Failed ' +
    'elsewhere:", the attempt is red when `git diff HEAD` shows a delay made for the proof, or a ' +
    'test that is weaker or waits or retries more. When no call is red, run ' +
    '`<skill folder>/checks.cjs freeze <id> --inputs <inputs>`.');
  contains(section(skill('running-a-software-workflow'), 'Types in plain words'),
    'Quote the Change cell of a deliverable without its "Failed elsewhere:" part.');
  contains(section(skill('running-a-software-workflow'), 'The tests of the touched files'),
    '2. `run targeted \'<path>\'` for each test file of those lines, one path per call.');

  const w = work();
  const checks = { 'tests/old.check.cjs': "module.exports = [['old', () => { throw new " +
    "Error('It was red before.'); }]];\n", 'tests/empty.check.cjs': HEADER_TEST
    .replace("[{ id: 1 }]).split('\\n')[0], 'id'", "[]), ''") };
  for (const [file, text] of Object.entries(checks)) writeFile(w, file, text);
  assert.equal(commitChanges(w, 'Add tests').status, 0);
  w.start = git(w.repo, w.env, 'rev-parse', 'HEAD');
  const data = JSON.parse(read(w.inputs));
  data.qory.start_commits[0].commit = w.start;
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  const call = session(w);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  const begin = (id) => assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs',
    w.inputs, ...stepFiles(w)).status, 0);
  const extra = (name, ...more) => call('run', 'targeted', `tests/${name}.check.cjs`, '--inputs',
    w.inputs, ...more);
  const state = (got) => [got.status, /: (green|red),/.exec(got.lines.at(-1))[1]];

  begin('deliverable:d-1');
  writeFile(w, 'src/orders.cjs', LINES);
  assert.ok(checksOf(w, call, 'deliverable:d-1', LOCKED_1));
  assert.deepEqual(state(extra('empty')), [0, 'green']);
  const [here, before] = [extra('old'), extra('old', '--start')];
  assert.deepEqual([state(here), state(before)], [[0, 'red'], [0, 'red']]);
  assert.ok(before.lines.at(-1).startsWith('Ran targeted on the start commit '));
  // The red calls do not stop the freeze and the end of the step.
  const frozen = call('freeze', 'deliverable:d-1', '--inputs', w.inputs);
  assert.match(frozen.lines.at(-1), /^Froze deliverable:d-1 as commit /, frozen.out);
  const written = report(w, 'software-developer', writerReport(['src/orders.cjs'],
    'The export has one line per order.'));
  assert.equal(call('report', 'software-developer', written).status, 0);
  assert.equal(call('step', 'end', 'deliverable:d-1', 'done', '--report', written, '--attempt',
    DEVELOPER).status, 0);

  // The header breaks the test of the empty export, which --start runs before all steps.
  begin('deliverable:d-2');
  writeFile(w, 'src/orders.cjs', HEADER);
  assert.deepEqual(state(extra('empty')), [0, 'red']);
  const start = extra('empty', '--start');
  assert.deepEqual(state(start), [0, 'green']);
  const { steps } = JSON.parse(read(w.artifacts, '.reports', 'build-ledger.json'));
  assert.notEqual(steps[0].base, steps.at(-1).base);
  assert.ok(start.lines.at(-1).includes(steps[0].base.slice(0, 12)), start.out);
});

// scriptStep runs the step id of the demo script of scenario-1 with text, the draft that
// check-reviewer passed, and stores it as version number, as the skill of the demo surface does.
// more is further arguments of step end.
function scriptStep(w, call, id, number, text, more = []) {
  const begun = call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w));
  assert.equal(begun.status, 0, begun.out + begun.err);
  fs.mkdirSync(path.join(w.artifacts, '.demo'), { recursive: true });
  fs.writeFileSync(path.join(w.artifacts, '.demo', 'scenario-1.json'), text);
  const sha = crypto.createHash('sha256').update(text).digest('hex');
  const passed = path.join(w.artifacts, '.step-reports', 'check-reviewer', `${sha}.json`);
  fs.mkdirSync(path.dirname(passed), { recursive: true });
  fs.writeFileSync(passed, JSON.stringify({ reviewer: 'check-reviewer', findings: [] }));
  const ended = call('step', 'end', id, 'done', '--script-sha256', sha, ...more);
  assert.equal(ended.status, 0, ended.out + ended.err);
  version(w.store, 'demo-script', number, 'scenario-1.json', text, 'scenario-1');
  const index = path.join(w.store, 'index.json');
  const data = JSON.parse(read(index));
  const one = data.artifacts.find((each) => each.type === 'demo-script' &&
    each.name === 'scenario-1');
  one.versions = one.versions.filter((each) => each.number !== number);
  fs.writeFileSync(index, JSON.stringify(data));
  listVersion(index, 'demo-script', number, call.run,
    path.join(w.store, 'demo-script', 'scenario-1', `v${number}`, 'scenario-1.json'),
    'scenario-1');
  // The pull after the push.
  fs.cpSync(w.store, w.artifacts, { recursive: true });
}

// approveScenarios stores text as version number of the demo scenarios of w, unless it is the
// one there, and has a member approve it.
function approveScenarios(w, number = 2, text = SCENARIOS) {
  const file = path.join(w.store, 'index.json');
  if (number > 2) {
    version(w.store, 'demo-scenarios', number, 'demo-scenarios.md', text);
    listVersion(file, 'demo-scenarios', number, 'run-0',
      path.join(w.store, `demo-scenarios/main/v${number}/demo-scenarios.md`));
  }
  const index = JSON.parse(read(file));
  const listed = index.artifacts.find((one) => one.type === 'demo-scenarios');
  listed.approved_version = listed.versions.at(-1).id;
  listed.versions.at(-1).files = [{ filename: 'demo-scenarios.md',
    sha256: crypto.createHash('sha256').update(text).digest('hex') }];
  fs.writeFileSync(file, JSON.stringify(index));
  fs.copyFileSync(file, path.join(w.artifacts, 'index.json'));
}

test('a defect of the app that a demo showed stays open for each later session until a pass ' +
  'repairs it', () => {
  // Catches: a known defect that Verify films, because the session that found it ended before
  // the repair, or the repair failed, and the next one saw a built deliverable.
  const w = work();
  approveScenarios(w);
  const id = 'deliverable:d-1';
  const script = (target) => JSON.stringify({ scenario: 'scenario-1',
    title: 'Export the orders', evidence: 'pictures', source: { version: 2 }, setup: [],
    steps: [{ step: 1, title: 'Export the orders.',
      expected: 'The export has one line per order.', actions: [{ do: 'click', target }] }] });
  const first = session(w);
  lockFirst(w, first);
  assert.equal(first('resume').status, 0);
  doneStep(w, first, id, 'src/orders.cjs', LINES, [], LOCKED_1);
  const defect = ['Step 1: failed: The export has no line.', 'Cause: step 1: The list is empty.'];
  const shown = () => ['--report',
    report(w, 'scenario-1-defect', ['Repair: d-1', ...defect, ''].join('\n'))];
  scriptStep(w, first, 'script:scenario-1', 1, script('text=Export'), shown());
  const lines = (call = session(w)) => call('resume').lines.slice(0, -1);
  const open = ['Built: none.', 'Repair d-1: the demo of scenario-1 shows a defect.',
    ...defect.map((one) => `  ${one}`)];
  // The run stopped before the pass.
  const call = session(w);
  assert.deepEqual(lines(call), open);
  const file = path.join(w.artifacts, '.reports', 'scenario-1-defect.md');
  fs.writeFileSync(file, defect.join('\n'));
  const begin = (one) => one('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w), file).lines;
  assert.equal(begin(call).at(-1), `Run ${id} as pass 2: start its agent, then run step end.`);
  // The session died in the pass, then the next pass failed.
  const next = session(w);
  assert.deepEqual(lines(next).slice(-4), open);
  begin(next);
  assert.equal(next('step', 'end', id, 'failed').status, 0);
  assert.deepEqual(lines(), open);
  // The developer disputed the defect, and no session corrected the script yet: the pass replays
  // its reply.
  const end = (one, reply) => {
    begin(one);
    const ended = one('step', 'end', id, 'done', '--report',
      report(w, 'software-developer', writerReport([], 'None.').replace('\ndone\n',
        `\n${reply}\n\ndone\n`)), '--attempt', DEVELOPER);
    assert.equal(ended.status, 0, ended.out + ended.err);
  };
  const third = session(w);
  lines(third);
  end(third, 'Reply: disputed: The list has the orders of the member.');
  const last = session(w);
  assert.deepEqual(lines(last), open);
  assert.match(begin(last).join('\n'),
    /Reply: disputed: The list has the orders of the member\.[^]*Replay deliverable:d-1 /);
  // A scenario that Shape removed asks for no repair.
  const kept = read(path.join(w.store, 'index.json'));
  approveScenarios(w, 3, SCENARIOS.replace(/(### scenario-1: .*\n)[^]*?(?=### scenario-2)/,
    '$1\nRemoved, because the export has no screen.\n\n'));
  assert.deepEqual(lines(), ['Built: d-1.']);
  fs.writeFileSync(path.join(w.store, 'index.json'), kept);
  // A corrected script whose frames pass closes the defect, and so does a pass that repairs it.
  const fourth = session(w);
  lines(fourth);
  scriptStep(w, fourth, 'script:scenario-1#2', 2, script('text=Export all'));
  assert.deepEqual(lines(), ['Built: d-1.']);
  const fifth = session(w);
  lines(fifth);
  scriptStep(w, fifth, 'script:scenario-1#3', 3, script('text=Export each'), shown());
  fs.writeFileSync(file, 'Step 1: failed: The export has one line.');
  // Catches: a pass whose last look faulted the script, or passed another demo.
  end(fifth, 'Reply: fixed: The export has each line.\nLook passed: scenario-10');
  const sixth = session(w);
  assert.deepEqual(lines(sixth), open);
  // Catches: a pass that did not repair the defect and replays with the same defect, so that the
  // deliverable stays not built in each Build.
  end(sixth, 'Reply: fixed: The export has each line.\nLook passed: scenario-1');
  assert.deepEqual(lines(), ['Built: d-1.']);
});

test('a run that only corrected a demo script ends with its findings open and no step for them',
  () => {
    // Catches: an end check, or a check of the build report, that needs a step or a reply for
    // each open finding.
    const w = work();
    const file = path.join(w.store, 'index.json');
    approveScenarios(w);
    const script = (target) => JSON.stringify({ scenario: 'scenario-1',
      title: 'Export the orders', evidence: 'pictures', source: { version: 2 }, setup: [],
      steps: [{ step: 1, title: 'Export the orders.',
        expected: 'The export has one line per order.', actions: [{ do: 'click', target }] }] });
    // The first run of Build wrote the script.
    const first = session(w);
    lockFirst(w, first);
    assert.equal(first('resume').status, 0);
    scriptStep(w, first, 'script:scenario-1', 1, script('text=Export'));
    // Verify failed its demo, and qory opened a finding for the criterion and the scenario.
    const line = 'The demo "Export the orders" failed in step 1: The page shows no export.';
    version(w.store, 'demo-evidence', 1, 'scenario-1.json', JSON.stringify({
      scenario: 'scenario-1', title: 'Export the orders', verdict: 'failed', class: 'script',
      cause: 'The click opens the menu "Export" and chooses nothing.',
      script: { type: 'demo-script', name: 'scenario-1', version: 1 },
      steps: [{ step: 1, verdict: 'failed', finding: 'The page shows no export.' }] }),
    'scenario-1');
    listVersion(file, 'demo-evidence', 1, 'run-verify', path.join(w.store,
      'demo-evidence/scenario-1/v1/scenario-1.json'), 'scenario-1');
    fs.cpSync(w.store, w.artifacts, { recursive: true });
    const finding = (id, kind, name) => ({ id, stage: 'verify', source: { kind, name },
      severity: 'blocking', state: 'open', quote: '', problem: line, fix: '', proof: '',
      point: line, disputed: false, replies: [] });
    fs.writeFileSync(path.join(path.dirname(w.inputs), 'open-findings.json'), JSON.stringify({
      round: 1, findings: [finding('f7', 'criterion', 'ac-1'),
        finding('f8', 'scenario', 'scenario-1')] }));
    const call = session(w);
    assert.equal(call('resume').status, 0);
    const check = () => call('demo', 'check', '--inputs', w.inputs);
    const fault = check();
    assert.equal(fault.lines[0],
      'Fix the actions of scenario-1: Verify found the script at fault in step 1.', fault.err);
    assert.doesNotMatch(fault.out, /Start no developer/);
    scriptStep(w, call, 'script:scenario-1#2', 2, script('text=Export all'));
    const after = check();
    assert.deepEqual(after.lines, ['Start no developer for f7, f8: the script of scenario-1 ' +
      'was corrected.', 'Fix no finding left unfixed: only a demo script was at fault.',
    'No demo script to write: each scenario has one.'], after.err);
    // No step fix:f7 and no step fix:f8. Catches: a Build with no pull request, after a run that
    // built the plan and wrote no text, and an old pull request on a head that has the base
    // merged. With the pull request of this head, the run writes no text and ends.
    // qory names a delivered output for its target, never main.
    const name = `t-${'a'.repeat(32)}`;
    const sent = (number, head) => {
      version(w.store, 'pull-request', number, 'pull-request.json',
        JSON.stringify({ head: { address: { path: head } } }), name);
      listVersion(file, 'pull-request', number, 'run-0',
        path.join(w.store, `pull-request/${name}/v${number}/pull-request.json`), name);
      fs.cpSync(w.store, w.artifacts, { recursive: true });
    };
    assert.equal(submits(w), true);
    sent(1, 'c'.repeat(40));
    assert.equal(submits(w), true);
    sent(2, git(w.repo, w.env, 'rev-parse', 'HEAD'));
    assert.equal(submits(w), false);
    const ended = call('end', w.artifacts, '--inputs', withOutput(w));
    assert.equal(ended.status, 0, ended.out + ended.err);
    const { steps } = newest(w, 'build-ledger', 'build-ledger.json');
    assert.deepEqual(steps.map((one) => [one.id, one.state, one.reply]),
      [['script:scenario-1', 'done', undefined], ['script:scenario-1#2', 'done', undefined]]);
  });

test('the session counts a check as green that the developer ran green on the same commit', () => {
  // Catches: each check run by the developer and again by the session in each step, and a last
  // line that the rules of the session read as red, or as a run whose every test was skipped.
  const w = work();
  const ran = path.join(fresh('ran'), 'ran');
  const data = JSON.parse(read(w.inputs));
  fs.writeFileSync(w.inputs, JSON.stringify({ ...data, qory: { ...data.qory, commands: {
    lint: `echo lint >> ${ran}`, types: `echo types >> ${ran}`,
    build: `echo build >> ${ran}` } } }));
  const call = session(w);
  call.env.QORY_SESSION = '1';
  lockFirst(w, call);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  doneStep(w, call, 'deliverable:d-1', 'src/orders.cjs', LINES, [], LOCKED_1);
  const id = 'deliverable:d-2';
  assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).status, 0);
  // The developer changes no file and runs each check, on the commit of d-1.
  const kinds = [['run', 'lint'], ['run', 'types'], ['run', 'build'], ...LOCKED_1];
  for (const argv of kinds) assert.equal(call(...argv, '--inputs', w.inputs).status, 0);
  const records = () => fs.readdirSync(path.join(w.artifacts, '.reports', 'runs')).sort();
  const before = [read(ran), records()];
  assert.equal(checksOf(w, call, id, LOCKED_1), true);
  assert.deepEqual([read(ran), records()], before);
  for (const argv of kinds) {
    const last = call(...argv, '--inputs', w.inputs).lines.at(-1);
    assert.match(last, new RegExp(`^Did not run ${argv.slice(1).join(' ')} again on `));
    // The words of a run whose every test was skipped before (step 2.6).
    assert.ok(!last.includes(': not run'), last);
  }
  contains(section(WORKFLOW, 'A step'), 'When the last line of a `run targeted` says ": not run"');
  contains(skill('running-checks'), 'counts as green, and "Ran no check, so nothing passed or ' +
    'failed." does not.');
});

test('a list Left out: that the ledger cannot read ends no step done with a finding', () => {
  const w = work();
  const call = session(w);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  assert.equal(call('step', 'begin', 'deliverable:d-1', 'implement-plan', '--inputs',
    w.inputs, ...stepFiles(w)).status, 0);
  writeFile(w, 'src/orders.cjs', LINES);
  assert.equal(call('freeze', 'deliverable:d-1', '--inputs', w.inputs).status, 0);
  // Without # End, the last word is a line of the list, which the ledger cannot read: the
  // build report says so, and the step still ends done.
  const open = report(w, 'software-developer', writerReport(['src/orders.cjs'], 'The lines.',
    'Left out:\n- The footer: a cut file looks whole.'));
  assert.equal(call('report', 'software-developer', open).status, 0);
  const done = call('step', 'end', 'deliverable:d-1', 'done', '--report', open,
    '--attempt', DEVELOPER);
  assert.equal(done.status, 0, done.out);
});

test('the session ends a step failed after its third red attempt, and starts no fourth', () => {
  const w = work();
  const call = session(w);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  const id = 'deliverable:d-1';
  assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).status, 0);
  const attempts = [];
  let last;
  for (const [name, attempt] of [['software-developer', DEVELOPER],
    ['software-developer', DEVELOPER], ['software-debugger', DEBUGGER]]) {
    writeFile(w, 'src/orders.cjs', WRONG);
    const cause = name === 'software-debugger' ? 'Cause: not found: "Fix the code until the ' +
      'locked check of ac-1 passes."\n' : '';
    last = report(w, name, writerReport(['src/orders.cjs'], 'The export writes a header only.',
      'Left out: none', cause));
    const reported = call('report', name, last);
    assert.equal(reported.status, 0, reported.out);
    attempts.push(attempt);
    // The locked check of ac-1 stays red, so the attempt is red and nothing is frozen.
    assert.equal(checksOf(w, call, id, LOCKED_1), false);
  }
  const failed = call('step', 'end', id, 'failed', '--report', last,
    ...attempts.flatMap((one) => ['--attempt', one]));
  assert.equal(failed.status, 0, failed.out);
  const row = newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1);
  assert.equal(row.state, 'failed');
  assert.deepEqual(row.attempts.map((one) => one.role), ['developer', 'developer', 'debugger']);
  // The first step of the session failed, so the session ran no step end done, and it skips
  // "The submission": it starts no submission writer and runs no report-build.
  assert.equal(submits(w), false);
  assert.equal(fs.existsSync(path.join(call.outbox, 'pull-request')), false);
  assert.equal(fs.existsSync(path.join(w.artifacts, '.reports', 'submission-writer-1.md')),
    false);
  // The session ends through points.json, with the line after "End with" of "A step that
  // fails" as its one run_again point.
  endsWithPoint(w, call, 'the planned change d-1, "Write one line per order"');
});

// D2_RED are the files of a red attempt at d-2: the code has no header line, which the test of
// d-2 checks.
const D2_RED = [['src/orders.cjs', LINES], ['tests/header.test.cjs', HEADER_TEST]];

// openIn runs findings open on file while work-item show prints a work item in the stage
// review, the stage of the findings that the tests write.
function openIn(w, call, file) {
  fs.writeFileSync(path.join(w.bin, 'show.json'), JSON.stringify({ run: { id: call.run },
    stage: { id: 'review' } }));
  try {
    return call('findings', 'open', file);
  } finally {
    fs.rmSync(path.join(w.bin, 'show.json'));
  }
}

// endsWithPoint checks the end of a session whose step failed and that ran no step end done:
// the session stashes the files of the failed step, so that qory commits none of them and the
// review of the next round starts; points.json has one run_again point, the line after "End
// with" of "A step that fails" for the step; the session records changes-requested with it, as
// "Points" of running-a-workflow lists for a run that goes round; the end check then finds
// that verdict of the run and sends no second one; and no pull-request output exists. qory
// takes only run_again points on changes-requested.
function endsWithPoint(w, call, step) {
  const failed = oneLine(section(WORKFLOW, 'A step that fails'));
  const line = /End with "(The run stopped, because [^"]+)"/.exec(failed)[1];
  contains(failed, 'with one `run_again` point, the line of this section, and ' +
    '`changes-requested`.');
  contains(failed, 'run `git stash push --include-untracked -- \':/\' \':!/[.]qory/*\'`');
  git(w.repo, w.env, 'stash', 'push', '-q', '--include-untracked', '--', ':/', ':!/[.]qory/*');
  assert.equal(git(w.repo, w.env, 'status', '--porcelain', '--untracked-files=all'), '');
  const points = path.join(w.artifacts, 'points.json');
  fs.writeFileSync(points, JSON.stringify([{ text: line.replace('<the step>', step),
    action: 'run_again' }]));
  assert.equal(call('check', 'points', points).status, 0);
  fs.writeFileSync(path.join(w.bin, 'show.json'), JSON.stringify({ run: { id: call.run } }));
  try {
    assert.equal(qory(w, call, 'run', 'verdict', 'changes-requested', '--points', points).status,
      0);
    const ended = call('end', w.artifacts, '--inputs', buildInputs(w));
    assert.equal(ended.status, 0, ended.out + ended.err);
    assert.match(ended.out + ended.err,
      /the run has points\.json and stored version \d+ of verdict, so it has ended\./);
  } finally {
    fs.rmSync(path.join(w.bin, 'show.json'));
  }
  assert.deepEqual(logOf(w).filter((one) => one.startsWith('run verdict')),
    [`run verdict changes-requested --points ${points}`]);
  assert.deepEqual(JSON.parse(read(points)), [{ text: 'The run stopped, because the checks ' +
    `still fail after 3 changes to ${step}.`, action: 'run_again' }]);
  assert.equal(fs.existsSync(path.join(call.outbox, 'pull-request')), false);
}

// The first two lines of the end check on changes that no commit contains.
const COMMIT_FIX = 'Commit these changes, or remove a result file that a check left, then end ' +
  'the session:';
const COMMIT_WHY = '  qory pushes only committed work.';

// buildInputs writes inputs of w for a Build write session, with pull-request in outputs.json
// and the members of extra, where extra.outputs replaces the list. It returns the path.
function buildInputs(w, extra = {}) {
  const inputs = path.join(fresh('in'), 'inputs.json');
  const qory = JSON.parse(read(w.inputs)).qory;
  composed.writeInputs(inputs, { qory: { ...qory, outputs: [{ type: 'pull-request',
    required: false, schema: {} }], ...extra } });
  return inputs;
}

// shell runs command in the checkout of w with no git identity in the environment and an
// empty folder as HOME.
// restoreCall runs the call of "A screen file with no demo" that restores paths, with call,
// in the checkout, from the commit at, and returns its lines.
function restoreCall(call, checkout, at, ...paths) {
  const block = /```\n([\s\S]*?)\n *```/.exec(section(WORKFLOW, 'A screen file with no demo'));
  const argv = block[1].trim().replace('<skill folder>/checks.cjs ', '').split(' ').slice(0, -1)
    .map((one) => ({ "'<checkout>'": checkout, '<base>': at }[one] || one));
  const ran = call(...argv, ...paths);
  assert.equal(ran.status, 0, ran.out);
  return ran.lines;
}

const shell = (w, command) => childProcess.spawnSync('/bin/sh', ['-c', command], { cwd: w.repo,
  env: { PATH: process.env.PATH, HOME: fresh('home'), GIT_CONFIG_NOSYSTEM: '1' },
  encoding: 'utf8' });

// endCommands returns the commands of the code block of "The end" that starts with first.
function endCommands(first) {
  const block = section(WORKFLOW, 'The end').split('\n```\n').find((one) => one.startsWith(first));
  assert.ok(block, `"The end" lists no ${first}`);
  return block.replace(/ \\\n +/g, ' ').trim().split('\n');
}

// commitChanges runs the two commands of "The end" of the skill in the checkout of w, with
// message. It returns the result of the second, with the exit status of the first as added.
function commitChanges(w, message) {
  const [add, commit] = endCommands('git add ');
  const added = shell(w, add);
  return { ...shell(w, commit.replace('"<what changed>"', `"${message}"`)), added: added.status };
}

// commandOf returns the command that pattern finds in the section of the skill with that title.
function commandOf(title, pattern) {
  const found = pattern.exec(section(WORKFLOW, title));
  assert.ok(found, `"${title}" lists no ${pattern}`);
  return found[1];
}

const RESET = commandOf('A step that fails', /Run `(git reset [^`]+)`/);

test('after one step done and one step failed, the session does "The submission"', () => {
  const w = work();
  const call = session(w);
  lockFirst(w, call);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  const commit = doneStep(w, call, 'deliverable:d-1', 'src/orders.cjs', LINES, [], LOCKED_1);
  failStep(w, call, 'deliverable:d-2', D2_RED, TARGETED_2);
  // d-1 ended done in this session, so the run has its commit and does "The submission".
  assert.equal(submits(w), true);
  // Until the session commits the files of the failed step, the end check stops the end.
  const stopped = call('end', w.artifacts, '--inputs', buildInputs(w));
  assert.equal(stopped.status, 1, stopped.out + stopped.err);
  assert.deepEqual(stopped.out.split('\n').filter(Boolean), [COMMIT_FIX, COMMIT_WHY,
    '  Not committed: tests/header.test.cjs (1 in all)']);
  // The commit of "The end" takes them and leaves no change.
  const kept = commitChanges(w, 'Keep the files of the failed step');
  assert.equal(kept.status, 0, kept.stderr);
  assert.equal(git(w.repo, w.env, 'status', '--porcelain', '--untracked-files=all',
    '--', ':!.qory'), '');
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD~1'), commit);
  // Both commits have the identity that freeze sets.
  assert.deepEqual(git(w.repo, w.env, 'log', '-2', '--format=%an %ae %cn %ce').split('\n'),
    Array(2).fill('qory qory@localhost qory qory@localhost'));
  assert.equal(git(w.repo, w.env, 'show', '--format=', '--name-only', 'HEAD'),
    'tests/header.test.cjs');
  const { handoff, report: built } = submit(w, call);
  const sent = JSON.parse(fs.readFileSync(handoff, 'utf8'));
  assert.deepEqual(sent.steps, [{ commit, step: 'deliverable:d-1' }]);
  const text = fs.readFileSync(built, 'utf8');
  assert.match(text, /\| deliverable:d-1 \| 1 \| deliverable \| done \|/);
  assert.match(text, /\| deliverable:d-2 \| 1 \| deliverable \| failed \|/);
  // The session writes no point and runs no verdict command, and the end check passes on the
  // pull-request.json of report-build.
  assert.equal(fs.existsSync(path.join(w.artifacts, 'points.json')), false);
  const ended = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.deepEqual(logOf(w).filter((one) => one.startsWith('run verdict')), []);
});

test('the reset after a step that fails uses the last row, not an older one of the step', () => {
  const w = work();
  const first = session(w);
  lockFirst(w, first);
  const start = git(w.repo, w.env, 'rev-parse', 'HEAD');
  assert.equal(qory(w, first, 'artifact', 'pull').status, 0);
  assert.equal(first('resume').status, 0);
  const lost = doneStep(w, first, 'deliverable:d-1', 'src/orders.cjs', LINES, [], LOCKED_1);
  failStep(w, first, 'deliverable:d-2', D2_RED, TARGETED_2);
  // The next run starts without the commit of d-1, so it builds d-1 again, and d-2 fails again.
  git(w.repo, w.env, 'reset', '-q', '--hard', start);
  git(w.repo, w.env, 'clean', '-q', '-f', '-d');
  const call = session(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  const done = doneStep(w, call, 'deliverable:d-1', 'src/orders.cjs', `${LINES}// Again.\n`, [],
    LOCKED_1, undefined, 2);
  failStep(w, call, 'deliverable:d-2', D2_RED, TARGETED_2);
  const { steps } = JSON.parse(read(w.artifacts, '.reports/build-ledger.json'));
  assert.deepEqual(steps.filter((one) => one.id === 'deliverable:d-2')
    .map((one) => [one.state, one.base]), [['failed', lost], ['failed', done]]);
  assert.equal(commitChanges(w, 'Keep the files of the failed step').status, 0);
  const ran = shell(w, RESET.replace('<base>', steps.at(-1).base));
  assert.equal(ran.status, 0, ran.stderr);
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD'), done);
  assert.notEqual(done, lost);
  assert.equal(fs.existsSync(path.join(w.repo, 'tests/header.test.cjs')), true);
});

test('a built step whose files are on the branch under another commit ends again with no edit', () => {
  const w = work();
  const first = session(w);
  lockFirst(w, first);
  const cut = git(w.repo, w.env, 'rev-parse', 'HEAD');
  assert.equal(first('resume').status, 0);
  const lost = doneStep(w, first, 'deliverable:d-1', 'src/orders.cjs', LINES, [], LOCKED_1);
  // The branch gets the files of d-1 in a commit with another id, where the next run starts.
  git(w.repo, w.env, 'reset', '-q', '--soft', cut);
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Write the lines');
  const head = git(w.repo, w.env, 'rev-parse', 'HEAD');
  assert.notEqual(head, lost);
  withBase(w, w.start);
  const data = JSON.parse(read(w.inputs));
  data.qory.start_commits[0].commit = head;
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  const next = session(w);
  assert.deepEqual(next('resume').lines.slice(0, -1), ['Built: none.', 'Not on the branch: d-1.']);
  const id = 'deliverable:d-1';
  assert.equal(next('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).lines.at(-1), `Run ${id} as pass 2: start its agent, then run step end.`);
  const written = report(w, 'software-developer', writerReport([], 'The code has the lines.'));
  assert.equal(next('report', 'software-developer', written).status, 0);
  assert.ok(checksOf(w, next, id, LOCKED_1));
  const frozen = next('freeze', id, '--inputs', w.inputs);
  assert.equal(frozen.status, 0, frozen.out);
  assert.match(frozen.lines.at(-1), /^Froze no new commit for deliverable:d-1: no change; /);
  assert.equal(next('step', 'end', id, 'done', '--report', written, '--attempt', DEVELOPER)
    .status, 0);
  const row = newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1);
  assert.deepEqual([row.id, row.pass, row.state, row.base, row.commit],
    [id, 2, 'done', head, head]);
  assert.deepEqual(session(w)('resume').lines.slice(0, -1), ['Built: d-1.']);
});

test('a result file that git does not ignore stops no step, goes with its run, and stops the ' +
  'end when it is left', () => {
  const w = work();
  writeFile(w, '.gitignore', '.pytest_cache/\n');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-a', '-m', 'Ignore less');
  w.start = git(w.repo, w.env, 'rev-parse', 'HEAD');
  const data = JSON.parse(read(w.inputs));
  data.qory.start_commits[0].commit = w.start;
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  const call = session(w);
  const file = path.join(w.repo, 'reports/junit.xml');
  const status = () => git(w.repo, w.env, 'status', '--porcelain', '--untracked-files=all');
  lockFirst(w, call);
  assert.equal(status(), '');
  // A result file from before the run stays, and stops no step begin and no step end. The end
  // names it, because qory commits what a session leaves, and the skill has it removed.
  writeFile(w, 'reports/junit.xml', '<testsuite/>\n');
  assert.equal(call('resume').status, 0);
  doneStep(w, call, 'deliverable:d-1', 'src/orders.cjs', LINES, [], LOCKED_1);
  assert.equal(status(), '?? reports/junit.xml');
  assert.equal(notCommitted(call('end', w.artifacts, '--inputs', buildInputs(w))),
    '  Not committed: reports/junit.xml (1 in all)');
  contains(section(WORKFLOW, 'The end'), 'Commit every change before you end, but remove an ' +
    'untracked Result file of a check.');
  // A run removes the result file that it made.
  fs.rmSync(path.join(w.repo, 'reports'), { recursive: true });
  const run = () => call('run', 'targeted', 'tests/lines.check.cjs', '--inputs', w.inputs);
  assert.match(run().lines.at(-1), /: green, 1 test/);
  assert.equal(fs.existsSync(file), false);
  // One that the project tracks is put back as it was.
  writeFile(w, 'reports/junit.xml', '<testsuite/>\n');
  git(w.repo, w.env, 'add', '-A');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Track the file');
  assert.match(run().lines.at(-1), /: green, 1 test/);
  assert.equal(read(file), '<testsuite/>\n');
});

test('no hook and no signing key of the checkout stops the commit of the session', () => {
  const w = work();
  const hooks = path.join(w.repo, '.git/hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const name of ['pre-commit', 'commit-msg']) {
    fs.writeFileSync(path.join(hooks, name), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  }
  git(w.repo, w.env, 'config', 'commit.gpgsign', 'true');
  git(w.repo, w.env, 'config', 'gpg.program', 'false');
  writeFile(w, 'src/orders.cjs', LINES);
  // Without the two options, the hook stops the commit, and with no hook, the signature does.
  const bare = 'git -c user.name=qory -c user.email=qory@localhost';
  assert.equal(shell(w, `${bare} commit -qam One`).status, 1);
  assert.equal(shell(w, `${bare} -c core.hooksPath=/dev/null commit -qam One`).status, 128);
  const done = commitChanges(w, 'Write one line per order');
  assert.equal(done.status, 0, done.stderr);
  assert.equal(git(w.repo, w.env, 'log', '-1', '--format=%s %G?'), 'Write one line per order N');
});

test('git reset ends a merge or a cherry-pick and keeps each file for the commit', () => {
  const end = section(WORKFLOW, 'The end');
  contains(end, 'When a merge or a cherry-pick is in progress, run `git reset -q` first');
  const reset = /run `(git reset -q)` first/.exec(end)[1];
  for (const verb of ['merge', 'cherry-pick']) {
    const w = work();
    const commit = (message) => git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q',
      '-a', '-m', message);
    const first = git(w.repo, w.env, 'rev-parse', '--abbrev-ref', 'HEAD');
    git(w.repo, w.env, 'checkout', '-q', '-b', 'other');
    writeFile(w, 'src/orders.cjs', HEADER);
    writeFile(w, 'tests/added.txt', 'added\n');
    git(w.repo, w.env, 'add', '-A');
    commit('Other');
    git(w.repo, w.env, 'checkout', '-q', first);
    writeFile(w, 'src/orders.cjs', WRONG);
    commit('Ours');
    assert.equal(shell(w, `git -c user.name=a -c user.email=a@b ${verb} other`).status, 1, verb);
    writeFile(w, 'src/orders.cjs', LINES);
    writeFile(w, 'tests/new.txt', 'new\n');
    const stopped = commitChanges(w, 'Write one line per order');
    assert.equal(stopped.status, 128, verb);
    const ran = shell(w, reset);
    assert.equal(ran.status, 0, ran.stderr);
    const done = commitChanges(w, 'Write one line per order');
    assert.equal(done.status, 0, `${verb}: ${done.stderr}`);
    assert.deepEqual(git(w.repo, w.env, 'show', '--format=', '--name-status', 'HEAD').split('\n'),
      ['M\tsrc/orders.cjs', 'A\ttests/added.txt', 'A\ttests/new.txt'], verb);
    assert.equal(git(w.repo, w.env, 'show', 'HEAD:src/orders.cjs'), LINES.trim(), verb);
    assert.equal(git(w.repo, w.env, 'log', '-1', '--format=%P').split(' ').length, 1, verb);
  }
});

test('the session commits its changes with no git identity set, and nothing of .qory', () => {
  const outside = fresh('outside');
  const link = (w) => fs.symlinkSync(outside, path.join(w.repo, '.qory'));
  const track = (w, message) => git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q',
    '-m', message);
  // Each case sets up .qory of the checkout.
  const cases = [
    ['a folder', (w) => writeFile(w, '.qory/x.json', '{}\n')],
    ['a link', link],
    ['a link that the index has', (w) => {
      link(w);
      git(w.repo, w.env, 'add', '-f', '.qory');
    }],
    ['a file that the index has', (w) => {
      writeFile(w, '.qory/x.json', '{}\n');
      git(w.repo, w.env, 'add', '-f', '.qory/x.json');
    }],
    ['a changed file that a commit has', (w) => {
      writeFile(w, '.qory/x.json', '{}\n');
      git(w.repo, w.env, 'add', '-f', '.qory/x.json');
      track(w, 'Add .qory');
      writeFile(w, '.qory/x.json', '[]\n');
    }],
    ['a link in place of a folder that a commit has', (w) => {
      writeFile(w, '.qory/x.json', '{}\n');
      git(w.repo, w.env, 'add', '-f', '.qory/x.json');
      track(w, 'Add .qory');
      fs.rmSync(path.join(w.repo, '.qory'), { recursive: true });
      link(w);
    }],
    ['an ignored folder', (w) => {
      writeFile(w, '.gitignore', 'reports/\n.qory/\n');
      git(w.repo, w.env, 'add', '.gitignore');
      track(w, 'Ignore .qory');
      writeFile(w, '.qory/x.json', '{}\n');
    }],
    ['a folder that .git/info/exclude lists', (w) => {
      fs.appendFileSync(path.join(w.repo, '.git/info/exclude'), '/.qory\n');
      writeFile(w, '.qory/x.json', '{}\n');
    }],
    ['an ignored link', (w) => {
      writeFile(w, '.gitignore', 'reports/\n.qory\n');
      git(w.repo, w.env, 'add', '.gitignore');
      track(w, 'Ignore .qory');
      link(w);
    }],
  ];
  for (const [what, setUp] of cases) {
    const w = work();
    fs.rmSync(path.join(w.repo, '.qory'), { recursive: true, force: true });
    setUp(w);
    // Git takes no identity from the machine, as in the agent's image.
    git(w.repo, w.env, 'config', 'user.useConfigOnly', 'true');
    writeFile(w, 'src/orders.cjs', LINES);
    writeFile(w, 'notes/new.txt', 'new\n');
    fs.rmSync(path.join(w.repo, 'README.md'));
    const done = commitChanges(w, 'Write one line per order');
    assert.equal(done.status, 0, `${what}: ${done.stderr}`);
    assert.equal(done.added, 0, what);
    assert.deepEqual(git(w.repo, w.env, 'show', '--format=', '--name-status', 'HEAD').split('\n'),
      ['D\tREADME.md', 'A\tnotes/new.txt', 'M\tsrc/orders.cjs'], what);
    assert.equal(git(w.repo, w.env, 'log', '-1', '--format=%an %ae %cn %ce %s'),
      'qory qory@localhost qory qory@localhost Write one line per order', what);
    const inputs = buildInputs(w);
    assert.equal(session(w)('end', w.artifacts, '--inputs', inputs).status, 0, what);
  }
  // Only .qory at the top is left out: these paths are in the commit.
  const named = work();
  fs.appendFileSync(path.join(named.repo, '.git/info/exclude'), '/.qory\n');
  const names = ['.qory.txt', '.qoryx/a', 'src/.qory/a', 'x.qory'];
  for (const name of [...names, '.qory/a']) writeFile(named, name, 'x\n');
  const took = commitChanges(named, 'Add the files');
  assert.deepEqual([took.added, took.status], [0, 0], took.stderr);
  assert.deepEqual(git(named.repo, named.env, 'show', '--format=', '--name-only', 'HEAD')
    .split('\n'), names);
  assert.equal(git(named.repo, named.env, 'status', '--porcelain', '--untracked-files=all'), '');
  // With no identity in the command, the same commit exits with 128.
  const w = work();
  git(w.repo, w.env, 'config', 'user.useConfigOnly', 'true');
  writeFile(w, 'src/orders.cjs', LINES);
  const bare = childProcess.spawnSync('git', ['commit', '-am', 'Write one line per order'],
    { cwd: w.repo, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: fresh('home'),
      GIT_CONFIG_NOSYSTEM: '1' } });
  assert.equal(bare.status, 128, bare.stderr);
  assert.match(bare.stderr, /Author identity unknown/);
});

// A new repository folder with no commit makes git add exit 128, so the commit takes only the
// change to a tracked file, and the end check stops the end on what stays.
test('with a new repository folder with no commit, the commit has no new file', () => {
  const w = work();
  writeFile(w, 'src/orders.cjs', LINES);
  writeFile(w, 'tests/new.txt', 'new\n');
  writeFile(w, 'tests/nested/a.txt', 'a\n');
  git(path.join(w.repo, 'tests/nested'), w.env, 'init', '-q');
  const before = git(w.repo, w.env, 'rev-parse', 'HEAD');
  const done = commitChanges(w, 'Keep the files of the failed step');
  assert.equal(done.added, 128);
  assert.equal(done.status, 0, done.stderr);
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD~1'), before);
  assert.equal(git(w.repo, w.env, 'show', '--format=', '--name-only', 'HEAD'), 'src/orders.cjs');
  const ended = session(w)('end', w.artifacts, '--inputs', buildInputs(w));
  assert.equal(ended.status, 1, ended.out + ended.err);
  assert.equal(ended.out.split('\n')[0], COMMIT_FIX);
  assert.match(notCommitted(ended), /tests\/nested.*tests\/new\.txt \(2 in all\)$/);
});

test('a later run whose first new step fails ends with a point, though an earlier run built ' +
  'a step', () => {
  const w = work();
  const first = session(w);
  lockFirst(w, first);
  assert.equal(qory(w, first, 'artifact', 'pull').status, 0);
  assert.equal(first('resume').status, 0);
  doneStep(w, first, 'deliverable:d-1', 'src/orders.cjs', LINES, [], LOCKED_1);
  // The next run pulls the ledger with the done row of d-1, which the first run pushed with its
  // commit, and its first new step, d-2, fails.
  const call = session(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  failStep(w, call, 'deliverable:d-2', D2_RED, TARGETED_2);
  const ledger = JSON.parse(read(w.artifacts, '.reports', 'build-ledger.json'));
  assert.deepEqual(ledger.steps.map((one) => [one.id, one.state]),
    [['deliverable:d-1', 'done'], ['deliverable:d-2', 'failed']]);
  // This run ran no step end done, so it has no commit: it skips "The submission".
  assert.equal(submits(w), false);
  assert.equal(fs.existsSync(path.join(w.artifacts, '.reports', 'submission.md')), false);
  endsWithPoint(w, call, 'the planned change d-2, "Start the export with a header line"');
});

// buildsOn returns the commits of the records of run build in the artifact folder.
const buildsOn = (artifacts) => {
  const folder = path.join(artifacts, '.reports', 'runs');
  return (fs.existsSync(folder) ? fs.readdirSync(folder) : [])
    .filter((one) => one.endsWith('.json'))
    .sort().map((one) => JSON.parse(fs.readFileSync(path.join(folder, one), 'utf8')))
    .filter((one) => one.kind === 'build').map((one) => one.commit);
};

// NEEDS_URL is a build command that fails while SITE_URL is not set.
const NEEDS_URL = 'node -e "if (!process.env.SITE_URL) { console.log(\'Missing required env ' +
  'var: SITE_URL\'); process.exit(1); }"';

test('a build that needs a variable that is not set ends the step with a point, and the next ' +
  'run builds the step from the pushed commit', () => {
  const w = work();
  const data = JSON.parse(read(w.inputs));
  fs.writeFileSync(w.inputs, JSON.stringify({ ...data, qory: { ...data.qory,
    commands: { build: NEEDS_URL } } }));
  withBase(w, w.start);
  contains(oneLine(agent('software-developer')), 'Set no value of a variable that is not set: ' +
    'take none from `.env.example`, and guess none.');
  contains(oneLine(skill('changing-code')), 'run that check no more: quote those lines of its ' +
    'output under `Checks:` of your report');
  contains(oneLine(skill('running-checks')), 'The session runs a red check once more with ' +
    '`--start`, on the start commit, when its output says that a variable is not set, or when ' +
    'it is a test of a touched file.');
  const call = session(w);
  lockFirst(w, call);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  call.env.SITE_URL = 'http://localhost:3000';
  const first = doneStep(w, call, 'deliverable:d-1', 'src/orders.cjs', LINES, [], LOCKED_1);
  delete call.env.SITE_URL;
  // d-2: the build is red for the variable, also at the start commit.
  assert.equal(call('step', 'begin', 'deliverable:d-2', 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).status, 0);
  for (const [file, text] of [['src/orders.cjs', HEADER], ['tests/header.test.cjs', HEADER_TEST]]) {
    writeFile(w, file, text);
  }
  // The developer quotes the red lines of run build in its report.
  const written = report(w, 'software-developer', writerReport(['src/orders.cjs',
    'tests/header.test.cjs'], 'The export starts with a header line.').replace('"Ran 1 test."\n',
    '"Ran 1 test."\n- run build: red; "Missing required env var: SITE_URL"\n'));
  const quoted = call('report', 'software-developer', written);
  assert.equal(quoted.status, 0, quoted.out + quoted.err);
  // The session runs the calls before run build, and does the section in place of run build.
  contains(oneLine(WORKFLOW), 'When the report of the agent quotes such lines of such a `run`, ' +
    'do that section in place of that `run`, but not for a test of a touched file.');
  for (const argv of [['scope', 'deliverable:d-2'], ['run', 'lint'], ['run', 'types']]) {
    assert.equal(call(...argv, '--inputs', w.inputs).status, 0, argv.join(' '));
  }
  const builds = buildsOn(w.artifacts);
  const text = section(WORKFLOW, 'A variable that is not set');
  contains(text, 'take none from `.env.example`, and guess none');
  const atStart = call('run', 'build', '--inputs', w.inputs, '--start');
  assert.equal(atStart.status, 0, atStart.out);
  assert.match(atStart.lines.at(-1), /^Ran build on the start commit [0-9a-f]{12}: red\.$/);
  // The start commit is the base of the first row in the build ledger, that of d-1.
  const start = JSON.parse(read(w.artifacts, '.reports', 'build-ledger.json')).steps[0].base;
  assert.deepEqual(buildsOn(w.artifacts), [...builds, start]);
  assert.equal(call('step', 'end', 'deliverable:d-2', 'failed', '--report', written,
    '--attempt', DEVELOPER).status, 0);
  assert.equal(commitChanges(w, 'Start the export with a header line').status, 0);
  contains(text, 'then run `<skill folder>/checks.cjs revert-attempt --base <base>`');
  const base = JSON.parse(read(w.artifacts, '.reports', 'build-ledger.json')).steps.at(-1).base;
  assert.equal(base, first);
  const reverted = call('revert-attempt', '--base', base);
  assert.equal(reverted.status, 0, reverted.out + reverted.err);
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD^{tree}'),
    git(w.repo, w.env, 'rev-parse', `${first}^{tree}`));
  const pushed = git(w.repo, w.env, 'rev-parse', 'HEAD');
  contains(text, '`<skill folder>/checks.cjs report-build --variables <names> --inputs ' +
    '<inputs>`');
  const built = call('report-build', '--variables', 'SITE_URL', '--inputs', w.inputs);
  assert.equal(built.status, 0, built.out + built.err);
  const points = path.join(w.artifacts, 'points.json');
  assert.deepEqual(JSON.parse(read(points)), [{ text: 'SITE_URL is not set.',
    action: 'run_again', variables: ['SITE_URL'] }]);
  assert.equal(call('check', 'points', points).status, 0);
  const ended = call('end', w.artifacts, '--inputs', buildInputs(w));
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.deepEqual(logOf(w).filter((one) => one.startsWith('run verdict')),
    [`run verdict escalate --points ${points}`]);
  assert.equal(fs.existsSync(path.join(call.outbox, 'pull-request')), false);
  // The next run starts at the pushed commit, with the variable set.
  const next = JSON.parse(read(w.inputs));
  fs.writeFileSync(w.inputs, JSON.stringify({ ...next, qory: { ...next.qory,
    start_commits: [{ path: w.repo, commit: pushed }] } }));
  const again = session(w);
  again.env.SITE_URL = 'http://localhost:3000';
  assert.equal(qory(w, again, 'artifact', 'pull').status, 0);
  assert.equal(again('resume').status, 0);
  const begun = again('step', 'begin', 'deliverable:d-2', 'implement-plan', '--inputs',
    w.inputs, ...stepFiles(w));
  assert.equal(begun.status, 0, begun.out);
  assert.equal(begun.lines.at(-1), 'Run deliverable:d-2 as pass 2: start its agent, then run ' +
    'step end.');
  // The developer makes the change again, and freeze commits it.
  for (const [file, code] of [['src/orders.cjs', HEADER], ['tests/header.test.cjs', HEADER_TEST]]) {
    writeFile(w, file, code);
  }
  const kept = report(w, 'software-developer', writerReport(['src/orders.cjs',
    'tests/header.test.cjs'], 'The export starts with a header line.'));
  assert.equal(again('report', 'software-developer', kept).status, 0);
  assert.equal(checksOf(w, again, 'deliverable:d-2', TARGETED_2), true);
  const frozen = again('freeze', 'deliverable:d-2', '--inputs', w.inputs);
  assert.equal(frozen.status, 0, frozen.out);
  assert.match(frozen.lines.at(-1), /^Froze deliverable:d-2 as commit [0-9a-f]{40}: /);
  const redone = git(w.repo, w.env, 'rev-parse', 'HEAD');
  const done = again('step', 'end', 'deliverable:d-2', 'done', '--report', kept, '--attempt',
    DEVELOPER);
  assert.equal(done.status, 0, done.out + done.err);
  assert.deepEqual(newest(w, 'build-ledger', 'build-ledger.json').steps.map((one) =>
    [one.id, one.pass, one.state]), [['deliverable:d-1', 1, 'done'],
    ['deliverable:d-2', 1, 'failed'], ['deliverable:d-2', 2, 'done']]);
  // The pull request has the commit of each step.
  const { handoff } = submit(w, again);
  assert.deepEqual(JSON.parse(read(handoff)).steps, [{ commit: first, step: 'deliverable:d-1' },
    { commit: redone, step: 'deliverable:d-2' }]);
});

test('the session withdraws the demo script of removed scenario-2 once', () => {
  const w = work();
  const call = session(w);
  assert.deepEqual(withdrawRemoved(w, call, ['scenario-2']), []);
  assert.deepEqual(withdrawals(w), ['artifact push demo-script --name scenario-2 --withdraw']);
  // After the pull, the newest version of scenario-2 is a withdrawal, which the skill skips:
  // a second withdrawal exits 4.
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  const index = JSON.parse(read(w.artifacts, 'index.json'));
  const two = index.artifacts.find((a) => a.type === 'demo-script' && a.name === 'scenario-2');
  assert.equal(two.versions.at(-1).withdrawn, true);
  assert.equal(qory(w, call, 'artifact', 'push', 'demo-script', '--name', 'scenario-2',
    '--withdraw').status, 4);
  // scenario-1 is not removed, and keeps its demo script.
  const one = index.artifacts.find((a) => a.type === 'demo-script' && a.name === 'scenario-1');
  assert.equal(one.versions.at(-1).withdrawn, undefined);
});

test('the session pushes one --withdraw for an approved demo script', () => {
  const w = work({ script: 'approved' });
  const call = session(w);
  withdrawRemoved(w, call, ['scenario-2']);
  assert.deepEqual(withdrawals(w), ['artifact push demo-script --name scenario-2 --withdraw']);
});

test('the session writes the line of a withdrawal that exits 4, and goes on to its steps', () => {
  // qory exits 4 for an approved demo script: the script stays on the gate.
  const w = work({ script: 'approved' });
  const call = session(w);
  lockFirst(w, call);
  assert.deepEqual(withdrawRemoved(w, call, ['scenario-2']),
    ['scenario-2: removed by Shape, still on the gate']);
  assert.equal(call('resume').status, 0);
  const begun = call('step', 'begin', 'deliverable:d-1', 'implement-plan', '--inputs',
    w.inputs, ...stepFiles(w));
  assert.equal(begun.status, 0, begun.out);
});

test('the session pushes no --withdraw for a demo script that a member uploaded', () => {
  const w = work({ script: 'person' });
  const call = session(w);
  // The skill skips the entry, and writes its line: a push would exit 4.
  assert.deepEqual(withdrawRemoved(w, call, [], ['scenario-2']),
    ['scenario-2: removed by Shape, still on the gate']);
  assert.deepEqual(withdrawals(w), []);
  const tried = qory(w, call, 'artifact', 'push', 'demo-script', '--name', 'scenario-2',
    '--withdraw');
  assert.equal(tried.status, 4);
  assert.match(tried.err, /an upload by a member/);
  // A name with only a cancelled version has no version to withdraw either.
  const gone = work({ script: 'cancelled' });
  assert.equal(qory(gone, session(gone), 'artifact', 'push', 'demo-script', '--name',
    'scenario-2', '--withdraw').status, 4);
});

test('the session builds each fix of a member\'s feedback as a step fix:p<N>', () => {
  const facts = section(WORKFLOW, 'The facts of the steps');
  contains(facts, 'run `<skill folder>/checks.cjs feedback points`. Each line `Fix ' +
    'first: p<N>: <change>` is one feedback point');
  contains(facts, 'Take no other line. With 2 or 3, end as "Failures" lists for the checks ' +
    'script.');
  assert.ok(!facts.includes('An exit with 1 means'));
  contains(facts, 'The file of each point is `<folder>/feedback/main/v<F>/feedback.json`');
  const step = section(WORKFLOW, 'A step');
  contains(step, 'the finding quoted: its `Fix first:` or `Left unfixed:` line with its ' +
    '`Problem:` and `Proof:` lines, or its text');
  contains(step, 'the path of its file, and the line of "The files of a change request".');
  // The end line counts the findings as before, and adds the points of feedback fixed when
  // the session built one.
  contains(section(WORKFLOW, 'The end'), 'A step `fix:p<N>` counts in neither `<m>` nor ' +
    '`<d>`. When this session ended such a step done, write ", and <p> points of feedback ' +
    'fixed" before the full stop');
  contains(section(WORKFLOW, 'The end'), 'and "1 point of feedback fixed" for one.');
  contains(section(WORKFLOW, 'A step that fails'), '`the fix of the feedback "<words>"` for a ' +
    'feedback point, with its line `Words of p<N>: <words>`.');
  assert.doesNotMatch(WORKFLOW, /fixes from feedback|fix from a member's feedback/);
});

test('the session passes the replies of a finding and counts the fixed and disputed ones', () => {
  contains(section(WORKFLOW, 'A step'), 'its `Fix first:` or `Left unfixed:` line with its ' +
    '`Problem:` and `Proof:` lines, or its text, the `replies` and `disputed` of an open ' +
    'finding, the path of its file');
  contains(section(WORKFLOW, 'The end'), 'end with "The change is ready for review: <k> planned ' +
    'changes built, <m> findings fixed, <d> disputed." `<k>` counts the deliverables ' +
    'with a step that this session ended done, each once, and `<m>` and `<d>` the steps `fix:` that it ended done ' +
    'whose report has the line `Reply: fixed:` or `Reply: disputed:`.');
  for (const agent of AGENT_FILES) {
    const text = oneLine(fs.readFileSync(agent, 'utf8'));
    contains(text, 'Reply: <fixed or disputed>: <what changed, or why the finding is not true>');
    contains(text, 'Only a fix of a finding has "Reply:"');
    // Catches: a developer who finds the app right and never says so for a finding of a demo.
    contains(text, 'A step `deliverable:` that you get with the finding of a demo has the line ' +
      'too.');
    // A fix of a point of feedback has the reply fixed, which the build report lists.
    contains(text, 'A fix of a point of feedback, a step `fix:p<N>`, has the line ' +
      '`Reply: fixed: <what changed>` too. A person\'s point has no dispute: when you ' +
      'cannot build it in the paths of the build plan, report the "Blocked:" line of a change ' +
      'to the build plan, or the one that `changing-code` lists for a locked check.');
    assert.doesNotMatch(text, /`fix:p<N>`, has none/);
  }
});

test('the session fixes a finding of open-findings.json in the inputs folder', () => {
  const w = work();
  const call = session(w);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  const file = path.join(path.dirname(w.inputs), 'open-findings.json');
  fs.writeFileSync(file, JSON.stringify({ round: 2, findings: [{ id: 'f3', stage: 'review',
    source: { kind: 'reviewer', name: 'code-reviewer' }, severity: 'blocking', state: 'open',
    quote: "exportOrders: () => ''", problem: 'The export is empty.',
    fix: 'Write one line per order.', proof: 'AC-1, "The export has one line per order"',
    point: 'The export has no line per order.', file: 'src/orders.cjs', line: 2,
    disputed: true, replies: [{ kind: 'disputed', reason: 'The export is empty by design.',
      round: 1 }] }] }));
  const open = openIn(w, call, file);
  assert.equal(open.status, 0, open.out);
  // The developer gets the finding's line with its problem and its proof.
  assert.deepEqual(open.lines.slice(0, 3), ['Fix first: f3 (blocking, from code-reviewer, ' +
    'disputed, src/orders.cjs:2): The export has no line per order.',
  '  Problem: The export is empty.', '  Proof: AC-1, "The export has one line per order"']);
  const id = 'fix:f3';
  assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w), file).status, 0);
  writeFile(w, 'src/orders.cjs', HEADER);
  writeFile(w, 'tests/header.test.cjs', HEADER_TEST);
  const written = report(w, 'software-developer', writerReport(['src/orders.cjs',
    'tests/header.test.cjs'], 'The export writes a header and one line per order.\n' +
    'Reply: fixed: The export writes one line per order.'));
  assert.equal(call('report', 'software-developer', written).status, 0);
  // A fix runs the check paths that are not locked, and the locked checks.
  assert.ok(checksOf(w, call, id, [...TARGETED_2, ['run', 'locked']]));
  assert.equal(call('freeze', id, '--inputs', w.inputs).status, 0);
  assert.equal(call('step', 'end', id, 'done', '--report', written, '--attempt', DEVELOPER)
    .status, 0);
  const row = newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1);
  assert.deepEqual([row.id, row.reply], [id, { kind: 'fixed',
    reason: 'The export writes one line per order.' }]);
});

for (const id of ['fix:f3', 'fix:p1']) test('after the acceptance checks were written again, ' +
  `the step ${id} ends with no change`, () => {
  // Catches: a step that needs a change of a file, so that a finding or a person's point that
  // only the check writer fixes never ends its step and sends Build back again.
  const w = work();
  const call = session(w);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  const file = path.join(path.dirname(w.inputs), 'open-findings.json');
  fs.writeFileSync(file, JSON.stringify({ round: 2, findings: [{ id: 'f3', stage: 'review',
    source: { kind: 'reviewer', name: 'test-reviewer' }, severity: 'blocking', state: 'open',
    quote: 'now()', problem: 'The check of ac-1 reads the clock.', fix: 'Write the check again.',
    proof: 'failing input: the same code a day later.', disputed: false, replies: [],
    point: 'A locked check fails later by itself.' }] }));
  const begin = () => call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w), file);
  assert.equal(begin().status, 0);
  const blocked = report(w, 'software-developer',
    'Blocked: needs the acceptance checks written again\nblocked\n');
  assert.equal(call('report', 'software-developer', blocked).status, 0);
  assert.equal(call('step', 'end', id, 'failed', '--report', blocked, '--attempt', DEVELOPER)
    .status, 0);
  const again = begin();
  assert.match(again.lines.at(-1), new RegExp(`^Run ${id} as pass 2: `));
  const written = report(w, 'software-developer', writerReport([], 'none\n' +
    'Reply: fixed: the check was written again'));
  assert.equal(call('report', 'software-developer', written).status, 0);
  const frozen = call('freeze', id, '--inputs', w.inputs);
  assert.equal(frozen.status, 0, frozen.out);
  assert.match(frozen.lines.at(-1), new RegExp(`^Froze no new commit for ${id}: no change; `));
  assert.equal(call('step', 'end', id, 'done', '--report', written, '--attempt', DEVELOPER)
    .status, 0);
  const row = newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1);
  assert.deepEqual([row.id, row.state, row.reply], [id, 'done', { kind: 'fixed',
    reason: 'the check was written again' }]);
});

test('a fix of a non-blocking finding that needs a change to the build plan fails, and the ' +
  'session goes on with the next step and changes no plan', () => {
  inOrder(section(WORKFLOW, 'A change to the build plan'), '1. Run `step end <id> failed',
    '2. When the step fixes a finding that counts as `non-blocking`, change no plan, and go ' +
      'on with the next step.');
  const w = work();
  const call = session(w);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  const file = path.join(path.dirname(w.inputs), 'open-findings.json');
  const finding = (id, line) => ({ id, stage: 'review', severity: 'non-blocking',
    source: { kind: 'reviewer', name: 'code-reviewer' }, state: 'open', quote: 'id',
    problem: 'The header is not in a shared file.', fix: 'Move the header to src/csv.cjs.',
    proof: 'AC-2, "The export starts with a header line"', point: 'The header is inline.',
    file: 'src/orders.cjs', line });
  fs.writeFileSync(file, JSON.stringify({ round: 2, findings: [finding('f3', 2),
    finding('f4', 3)] }));
  const begun = call('step', 'begin', 'fix:f3', 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w), file);
  assert.equal(begun.status, 0, begun.out);
  const blocked = report(w, 'software-developer', 'Blocked: needs a change to the build ' +
    'plan: the header needs `src/csv.cjs`, which no Files cell lists.\nblocked\n');
  assert.equal(call('report', 'software-developer', blocked).status, 0);
  assert.equal(call('step', 'end', 'fix:f3', 'failed', '--report', blocked, '--attempt',
    DEVELOPER).status, 0);
  // The row has the severity of open-findings.json, so the review session leaves it out.
  const failed = newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1);
  assert.deepEqual([failed.id, failed.state, failed.severity],
    ['fix:f3', 'failed', 'non-blocking']);
  // The next step begins, and the session starts no step plan.
  const next = call('step', 'begin', 'fix:f4', 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w), file);
  assert.equal(next.status, 0, next.out);
  assert.match(next.lines.at(-1), /^Run fix:f4 as pass 1: start its agent/);
  const rows = newest(w, 'build-ledger', 'build-ledger.json').steps;
  assert.deepEqual(rows.filter((row) => row.id === 'plan'), []);
  assert.equal(fs.existsSync(path.join(w.store, 'build-plan/main/v2')), false);
});

test('a writer\'s stop on the build plan changes the plan for the next round, with no point',
  () => {
  const change = section(WORKFLOW, 'A change to the build plan');
  inOrder(change, '1. Run `step end <id> failed --inputs <inputs> --report <file>`',
    '2. When the step fixes a finding that counts as `non-blocking`, change no plan',
    '3. Run `step begin plan implement-plan --inputs <inputs> <file>...`',
    'With "Change no plan", end as steps 2 and 3 of "A plan that must change" list, with ' +
      '"Qory could not change the build plan for <the step>, so it is not built." as the last ' +
      'sentence, or after "No round is left", with "Build starts again at its plan, because ' +
      '<the step> needs a change to it."',
    'Start ${qory:agents/planner} with the input file\'s path',
    '5. Run `<skill folder>/checks.cjs check build-plan --inputs <inputs> ' +
      '<folder>/build-plan.md`.',
    'run `<skill folder>/checks.cjs screens --inputs <inputs> --plan`',
    '`<skill folder>/checks.cjs starts <run> implement-plan-<n>-plan-reviewer 2`, where ' +
      '`<n>` is the pass of step 3, such as `implement-plan-2-plan-reviewer` for pass 2.',
    '<qory> artifact push build-plan <folder>/build-plan.md',
    '8. When a `deliverable:` or `fix:` step of this session ended done, do "The submission".',
    'After the push of step 7, end with "The run added to the build plan what <the step> ' +
      'needs, so the next round can build it."',
    'When the plan does not change, the second start of the planner still leaves a finding ' +
      'of `check`, a start of an agent fails, or the push fails, run `step end plan failed`, ' +
      'then stop the run as "Failures" of `running-a-workflow` lists, with "The run could not ' +
      'change the build plan for <the step>, so <the step> is not built."',
    'When the second start of the reviewer still leaves a finding, run `step end plan ' +
      'failed`, then do step 8, and end with that line.');
  // Catches: a plan that the planner left as it was, or could not make pass `check`, sent to a
  // member as a point. Only a change to the harness fixes it, so the run stops with
  // fault.json. A finding of the reviewer that stays keeps its point.
  assert.doesNotMatch(oneLine(change), /When the plan does not change, or when/);
  // The criterion stop and a screen file with no demo still ask a member; a change to the
  // build plan asks none.
  assert.doesNotMatch(oneLine(change), /questions-writer|`answer` point/);
  // The planner gets the newest questions, and its line on an answer asks the question again.
  contains(change, 'and the newest `<folder>/questions/main/v<N>/questions.json`.');
  contains(change, 'A "Blocked:" line of the planner that starts with `needs a change to the ' +
    'answer of` ends the run as "A blocked answer" of `running-a-software-workflow` lists, and ' +
    'another one that starts with `needs` as "Stops on the spec" lists.');
  assert.doesNotMatch(oneLine(WORKFLOW), /A stop on the build/);
  assert.doesNotMatch(oneLine(change), /second line of this section/);
  const w = work();
  const call = session(w);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  // After the lock, ac-2 is planned as Tests, so that the plan passes its check and its push.
  for (const root of [w.artifacts, w.store]) {
    version(root, 'acceptance-criteria', 1, 'acceptance-criteria.json',
      CRITERIA.replace('"check": "Demo: The header"', '"check": "Tests"'));
  }
  const id = 'deliverable:d-2';
  assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).status, 0);
  const line = 'Blocked: needs a change to the build plan: the header needs `src/csv.cjs`, ' +
    'which no Files cell lists.';
  const blocked = report(w, 'software-developer', `${line}\nblocked\n`);
  assert.equal(call('report', 'software-developer', blocked).status, 0);
  assert.equal(call('step', 'end', id, 'failed', '--report', blocked, '--attempt', DEVELOPER)
    .status, 0);
  // The step plan of this session, with the plan and the report.
  const planned = call('step', 'begin', 'plan', 'implement-plan', '--inputs', w.inputs,
    stepFiles(w)[0], blocked);
  assert.equal(planned.status, 0, planned.out);
  assert.match(planned.lines.at(-1), /^Run plan as pass 1: start its agent/);
  // The planner adds the path to the Files of d-2; the check with --inputs compares the plan.
  const file = path.join(w.artifacts, 'build-plan.md');
  const draft = PLAN.replace('`src/orders.cjs`, `tests/header.test.cjs`',
    '`src/orders.cjs`, `src/csv.cjs`, `tests/header.test.cjs`');
  fs.writeFileSync(file, draft);
  const checked = call('check', 'build-plan', '--inputs', w.inputs, file);
  assert.equal(checked.status, 0, checked.out + checked.err);
  // screens --plan reads the draft at the top of the artifact folder. With no module that
  // lists screens, it passes. When a module maps src/csv.cjs to a screen, the added path
  // needs a demo criterion, and no criterion has one, so it exits 1 and nothing is pushed.
  assert.equal(screens(w, call.env, null).status, 0);
  // --plan takes no --list: its paths come from the draft, and the session prints each line.
  const listed = screens(w, call.env, null, ['--list', path.join(w.artifacts, 'list.txt')]);
  assert.equal(listed.status, 2, listed.err);
  assert.match(listed.err, /^Give --list once, with --files and the path of the file to write\./);
  const screen = screens(w, call.env, { rules: [{ glob: 'src/csv.cjs',
    surface: 'browser-screens' }], screens: ['browser-screens'] });
  assert.equal(screen.status, 0, screen.out);
  assert.equal(screen.out.split('\n')[0],
    'needs a demo criterion for a screen change: src/csv.cjs');
  // A changed command of the Commands table fails the check: it keeps the version before it.
  const commands = draft.replace('| full | `node check-runner.cjs` |',
    '| full | `node check-runner.cjs --all` |');
  assert.notEqual(commands, draft);
  fs.writeFileSync(file, commands);
  const refused = call('check', 'build-plan', '--inputs', w.inputs, file);
  assert.equal(refused.status, 0, refused.out);
  assert.match(refused.out, /Keep the section Commands of build-plan\.md as version 1 has it\./);
  fs.writeFileSync(file, draft);
  const reviewed = path.join(w.artifacts, '.step-reports', 'plan-reviewer',
    `${crypto.createHash('sha256').update(draft).digest('hex')}.json`);
  fs.mkdirSync(path.dirname(reviewed), { recursive: true });
  fs.writeFileSync(reviewed, JSON.stringify({ reviewer: 'plan-reviewer', findings: [] }));
  // The push check of the plan compares it with the version before it, as the check did.
  fs.writeFileSync(file, draft.replace('Start the export with a header line.',
    'Start the export with a title line.'));
  assert.equal(qory(w, call, 'artifact', 'push', 'build-plan', file).status, 4);
  fs.writeFileSync(file, draft);
  const pushed = qory(w, call, 'artifact', 'push', 'build-plan', file);
  assert.equal(pushed.status, 0, pushed.err);
  assert.match(pushed.out, /^Pushed build-plan version 2\./);
  const planner = report(w, 'build-planner', 'Files:\n- build-plan.md\n\ndone\n');
  const ended = call('step', 'end', 'plan', 'done', '--report', planner, '--pushed',
    'build-plan/main/2');
  assert.equal(ended.status, 0, ended.out);
  const rows = newest(w, 'build-ledger', 'build-ledger.json').steps;
  assert.deepEqual(rows.slice(-2).map((row) => [row.id, row.state, row.run, row.session]),
    [[id, 'failed', call.run, 1], ['plan', 'done', call.run, 1]]);
  // The session wrote no point and ran no verdict: review-implementation runs next.
  assert.equal(fs.existsSync(path.join(w.artifacts, 'points.json')), false);
  assert.deepEqual(logOf(w).filter((one) => one.startsWith('run verdict')), []);
  // The push widens no scope of this session: its scope check reads the plan of its start,
  // which has no src/csv.cjs, so a change there is refused until the next round.
  writeFile(w, 'src/csv.cjs', "'use strict';\nmodule.exports = { header: 'id' };\n");
  const narrow = call('scope', id, '--inputs', w.inputs);
  assert.equal(narrow.status, 0, narrow.out);
  assert.match(narrow.out, /src\/csv\.cjs/);
  // The next round reads the changed plan of its start, so d-2 may change src/csv.cjs.
  assert.equal(qory(w, call, 'artifact', 'pull', 'build-plan').status, 0);
  const scope = call('scope', id, '--inputs', w.inputs);
  assert.equal(scope.status, 0, scope.out);
  // A second start of the step plan with the same files replays: no second plan change.
  fs.rmSync(path.join(w.repo, 'src/csv.cjs'));
  assert.match(call('step', 'begin', 'plan', 'implement-plan', '--inputs', w.inputs,
    stepFiles(w)[0], blocked)
    .lines.at(-1), /^Replay plan/);
  // A second session of the run, as after Run another round, needs no change to the plan for
  // d-2: scope passes with the added path, and the session starts no step plan.
  const second = session(w, call, '2');
  assert.equal(second('resume').status, 0);
  const changed = path.join(w.artifacts, 'build-plan/main/v2/build-plan.md');
  const begun = second('step', 'begin', id, 'implement-plan', '--inputs', w.inputs, changed);
  assert.equal(begun.status, 0, begun.out);
  writeFile(w, 'src/csv.cjs', "'use strict';\nmodule.exports = { header: 'id' };\n");
  const again = second('scope', id, '--inputs', w.inputs);
  assert.equal(again.status, 0, again.out);
  const after = newest(w, 'build-ledger', 'build-ledger.json').steps;
  assert.equal(after.filter((row) => row.id === 'plan').length, 1);
  assert.deepEqual([after.at(-1).id, after.at(-1).state, after.at(-1).session],
    [id, 'running', 2]);
  assert.equal(fs.existsSync(path.join(w.store, 'build-plan/main/v3')), false);
});

test('a plan change that adds a screen file with no live Demo: ends with the screen question, ' +
  'not "could not change"', () => {
  const change = section(WORKFLOW, 'A change to the build plan');
  inOrder(change, 'run `<skill folder>/checks.cjs screens --inputs <inputs> --plan`. When it ' +
    'prints a line that starts with `needs a demo criterion for a screen change: `, push ' +
    'nothing, run `step end plan failed` with the planner\'s last report, print each such ' +
    'line, ask as "A screen change with no demo" of `running-a-software-workflow` lists, do ' +
    'no later step, and skip "The submission".',
  '6. Run `<skill folder>/checks.cjs step end plan done`',
  'When the plan does not change');
  // Step 5 no longer sends a screen file to the ending of a plan that does not change.
  const five = oneLine(change).split('5. Run')[1].split('6. Run')[0];
  assert.doesNotMatch(five, /could not change|plan that does not change|step 8/);
  // Step 3 of "Outside the Files" asks no member: the plan can list the file.
  inOrder(section(WORKFLOW, 'A screen file with no demo'), '- **Outside the Files:**',
    '3. Run `git stash push --include-untracked -- \':/\' \':!/[.]qory/*\'`, and end as steps 2 ' +
      'and 3 of "A plan that must change" list.');
  assert.doesNotMatch(oneLine(section(WORKFLOW, 'A screen file with no demo')),
    /A screen change with no demo/);
  const offer = oneLine(section(skill('running-a-software-workflow'),
    'A screen change with no demo'));
  assert.ok(offer.includes('after a change to the build plan in implement-plan "**Why:** ' +
    'The build plan changes <paths>'), offer);
  const w = work();
  const call = session(w);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  const id = 'deliverable:d-2';
  assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).status, 0);
  const blocked = report(w, 'software-developer', 'Blocked: needs a change to the build plan: ' +
    'the header needs `src/csv.cjs`, which no Files cell lists.\nblocked\n');
  assert.equal(call('report', 'software-developer', blocked).status, 0);
  assert.equal(call('step', 'end', id, 'failed', '--report', blocked, '--attempt', DEVELOPER)
    .status, 0);
  const planned = call('step', 'begin', 'plan', 'implement-plan', '--inputs', w.inputs,
    stepFiles(w)[0], blocked);
  assert.equal(planned.status, 0, planned.out);
  const file = path.join(w.artifacts, 'build-plan.md');
  fs.writeFileSync(file, PLAN.replace('`src/orders.cjs`, `tests/header.test.cjs`',
    '`src/orders.cjs`, `src/csv.cjs`, `tests/header.test.cjs`'));
  const rules = { rules: [{ glob: 'src/csv.cjs', surface: 'browser-screens' }],
    screens: ['browser-screens'] };
  // With the live Demo: of ac-2, which d-2 lists, the added screen file is covered.
  assert.equal(screens(w, call.env, rules).status, 0);
  // With ac-2 checked by Tests, no live Demo: covers it: screens exits 1 with the path.
  for (const root of [w.artifacts, w.store]) {
    version(root, 'acceptance-criteria', 1, 'acceptance-criteria.json',
      CRITERIA.replace('"check": "Demo: The header"', '"check": "Tests"'));
  }
  const screen = screens(w, call.env, rules);
  assert.equal(screen.status, 0, screen.out);
  assert.equal(screen.out.split('\n')[0],
    'needs a demo criterion for a screen change: src/csv.cjs');
  // The step plan ends failed with the planner's report, and no plan is pushed.
  const planner = report(w, 'build-planner', 'Files:\n- build-plan.md\n\ndone\n');
  const ended = call('step', 'end', 'plan', 'failed', '--report', planner);
  assert.equal(ended.status, 0, ended.out);
  const rows = newest(w, 'build-ledger', 'build-ledger.json').steps;
  assert.deepEqual(rows.slice(-2).map((row) => [row.id, row.state]),
    [[id, 'failed'], ['plan', 'failed']]);
  assert.equal(fs.existsSync(path.join(w.store, 'build-plan/main/v2')), false);
});

test('each change to the build plan has 2 starts of the plan reviewer, named by its pass', () => {
  const command = commandOf('A change to the build plan',
    /`<skill folder>\/checks\.cjs (starts <run> \S+ 2)`/);
  const w = work();
  const begin = (call, blocked) => {
    const begun = call('step', 'begin', 'plan', 'implement-plan', '--inputs', w.inputs,
      stepFiles(w)[0], blocked);
    assert.equal(begun.status, 0, begun.out);
    return /^Run plan as pass (\d+): /.exec(begun.lines.at(-1))[1];
  };
  // starts runs the command of the skill for the pass of the step plan.
  const starts = (call, pass) => call(...command.replace('<run>', call.run)
    .replace('<n>', pass).split(' '));
  const first = session(w);
  assert.equal(first('resume').status, 0);
  const pass = begin(first, report(w, 'software-developer', 'Blocked: needs a change to the ' +
    'build plan: the header needs `src/csv.cjs`.\nblocked\n'));
  assert.equal(pass, '1');
  for (let at = 0; at < 2; at += 1) assert.equal(starts(first, pass).status, 0);
  assert.equal(starts(first, pass).status, 1);
  const failed = report(w, 'build-planner', 'blocked\n');
  assert.equal(first('step', 'end', 'plan', 'failed', '--report', failed).status, 0);
  // The next session of the run changes the plan again, with 2 new starts of the reviewer.
  const second = session(w, first, '2');
  assert.equal(second('resume').status, 0);
  const next = begin(second, report(w, 'software-developer', 'Blocked: needs a change to the ' +
    'build plan: the footer needs `src/footer.cjs`.\nblocked\n'));
  assert.equal(next, '2');
  const started = starts(second, next);
  assert.equal(started.status, 0, started.out);
  assert.deepEqual(started.lines, ['implement-plan-2-plan-reviewer: start 1 of 2.']);
});

test('step begin refuses the fourth change to the build plan of one run', () => {
  const w = work();
  // change begins the step plan in a session, for a new report of a developer, and ends it.
  let reports = 0;
  const change = (call) => {
    assert.equal(call('resume').status, 0);
    const begun = call('step', 'begin', 'plan', 'implement-plan', '--inputs', w.inputs,
      stepFiles(w)[0], report(w, 'software-developer', 'Blocked: needs a change to the build ' +
        `plan: the header needs \`src/file-${++reports}.cjs\`.\nblocked\n`));
    if (begun.status === 0) {
      assert.equal(call('step', 'end', 'plan', 'failed', '--report',
        report(w, 'build-planner', 'blocked\n')).status, 0);
    }
    return begun;
  };
  const plans = () => newest(w, 'build-ledger', 'build-ledger.json').steps
    .filter((row) => row.id === 'plan').map((row) => row.run);
  // The first session of the run changes the plan, and its row ends done.
  const first = session(w);
  lockFirst(w, first);
  assert.equal(first('resume').status, 0);
  // After the lock, ac-2 is planned as Tests, so that the plan passes its push.
  for (const root of [w.artifacts, w.store]) {
    version(root, 'acceptance-criteria', 1, 'acceptance-criteria.json',
      CRITERIA.replace('"check": "Demo: The header"', '"check": "Tests"'));
  }
  assert.equal(first('step', 'begin', 'plan', 'implement-plan', '--inputs', w.inputs,
    stepFiles(w)[0], report(w, 'software-developer', 'Blocked: needs a change to the build ' +
      'plan: the header needs `src/csv.cjs`.\nblocked\n')).status, 0);
  const file = path.join(w.artifacts, 'build-plan.md');
  const draft = PLAN.replace('`src/orders.cjs`, `tests/header.test.cjs`',
    '`src/orders.cjs`, `src/csv.cjs`, `tests/header.test.cjs`');
  fs.writeFileSync(file, draft);
  const reviewed = path.join(w.artifacts, '.step-reports', 'plan-reviewer',
    `${crypto.createHash('sha256').update(draft).digest('hex')}.json`);
  fs.mkdirSync(path.dirname(reviewed), { recursive: true });
  fs.writeFileSync(reviewed, JSON.stringify({ reviewer: 'plan-reviewer', findings: [] }));
  const pushed = qory(w, first, 'artifact', 'push', 'build-plan', file);
  assert.equal(pushed.status, 0, pushed.err);
  const done = first('step', 'end', 'plan', 'done', '--report',
    report(w, 'build-planner', 'Files:\n- build-plan.md\n\ndone\n'), '--pushed',
    'build-plan/main/2');
  assert.equal(done.status, 0, done.out);
  // The next sessions have the pushed plan, as their pull brings it.
  fs.rmSync(file);
  version(w.artifacts, 'build-plan', 2, 'build-plan.md', draft);
  fs.copyFileSync(path.join(w.store, 'index.json'), path.join(w.artifacts, 'index.json'));
  // A session of plan-implementation of the same run adds a row plan, which is no change.
  const named = (name) => {
    const data = JSON.parse(read(w.inputs));
    fs.writeFileSync(w.inputs, JSON.stringify({ ...data,
      qory: { ...data.qory, workflow: { ...data.qory.workflow, name } } }));
  };
  named('plan-implementation');
  const planning = session(w, first, '2');
  assert.equal(planning('resume').status, 0);
  const began = planning('step', 'begin', 'plan', 'plan-implementation', '--inputs', w.inputs,
    stepFiles(w)[0]);
  assert.equal(began.status, 0, began.out);
  assert.equal(planning('step', 'end', 'plan', 'failed', '--report',
    report(w, 'build-planner', 'blocked\n')).status, 0);
  named('implement-plan');
  // Two more sessions of the run change the plan, and their rows end failed.
  for (const call of [session(w, first, '3'), session(w, first, '4')]) {
    const begun = change(call);
    assert.equal(begun.status, 0, begun.out);
  }
  const states = () => newest(w, 'build-ledger', 'build-ledger.json').steps
    .filter((row) => row.id === 'plan').map((row) => [row.workflow, row.state]);
  assert.deepEqual(states(), [['implement-plan', 'done'], ['plan-implementation', 'failed'],
    ['implement-plan', 'failed'], ['implement-plan', 'failed']]);
  // Another workflow name passes no limit: the session runs implement-plan.
  const fourth = session(w, first, '5');
  assert.equal(fourth('resume').status, 0);
  const wrong = fourth('step', 'begin', 'plan', 'implement-change', '--inputs', w.inputs,
    stepFiles(w)[0]);
  assert.equal(wrong.status, 1, wrong.out);
  assert.deepEqual(wrong.lines.slice(0, 2), ['Give step begin plan the workflow ' +
    'implement-plan.', '  The session runs implement-plan, and the argument is ' +
    '"implement-change".']);
  // The fourth change of the run starts no row.
  const refused = change(fourth);
  assert.equal(refused.status, 1, refused.out);
  assert.deepEqual(refused.lines, [
    'Change no plan, and go on as step 3 of "A change to the build plan" lists.',
    '  The run started 3 changes to the build plan, the most for one run.',
    'Started no row of plan: the ledger is unchanged.']);
  assert.equal(plans().length, 4);
  // A step of the session that ends failed with the writer's line on the build plan keeps
  // the line of the limit as the first line of its report.
  const id = 'deliverable:d-2';
  assert.equal(fourth('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).status, 0);
  const blocked = report(w, 'software-developer', 'Blocked: needs a change to the build ' +
    'plan: the header needs `src/csv.cjs`.\nblocked\n');
  assert.equal(fourth('step', 'end', id, 'failed', '--report', blocked, '--attempt', DEVELOPER)
    .status, 0);
  const LIMIT = 'Blocked: needs the build plan done again: the run started 3 changes to ' +
    'the build plan.';
  const row = newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1);
  assert.deepEqual([row.id, row.state, row.report],
    [id, 'failed', `${LIMIT}\n${read(blocked)}`]);
  const again = fourth('step', 'begin', 'plan', 'implement-plan', '--inputs', w.inputs,
    stepFiles(w)[0], blocked);
  assert.equal(again.status, 1, again.out);
  assert.equal(again.lines[0], refused.lines[0]);
  assert.equal(plans().length, 4);
  // go-back of the review session reads the row and writes the point.
  const back = session(w, first, '6')('go-back', '--inputs', w.inputs);
  assert.equal(back.status, 0, back.out + back.err);
  assert.deepEqual(JSON.parse(read(path.join(w.artifacts, '.reports', 'go-back.json'))),
    [{ text: 'Qory could not change the build plan for the planned change d-2, "Start the ' +
      'export with a header line", so it is not built.', action: 'go_back' }]);
  // A step that the session began under another workflow name gets the line too.
  const seventh = session(w, first, '7');
  assert.equal(seventh('resume').status, 0);
  assert.equal(seventh('step', 'begin', 'deliverable:d-1', 'implement-change', '--inputs',
    w.inputs, ...stepFiles(w)).status, 0);
  assert.equal(seventh('step', 'end', 'deliverable:d-1', 'failed', '--report', blocked,
    '--attempt', DEVELOPER).status, 0);
  assert.equal(newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1).report,
    `${LIMIT}\n${read(blocked)}`);
  // The rows of that run do not count for another run.
  const other = session(w);
  assert.notEqual(other.run, first.run);
  const begun = change(other);
  assert.equal(begun.status, 0, begun.out);
  assert.deepEqual(plans(), [first.run, first.run, first.run, first.run, other.run]);
  // A ledger that cannot be read starts no row.
  const last = session(w, other, '2');
  assert.equal(last('resume').status, 0);
  fs.writeFileSync(path.join(w.artifacts, '.reports', 'build-ledger.json'), '{');
  const unread = last('step', 'begin', 'plan', 'implement-plan', '--inputs', w.inputs,
    stepFiles(w)[0], report(w, 'software-developer', 'blocked\n'));
  assert.equal(unread.status, 3, unread.out);
  assert.match(unread.lines[0], /^Run checks\.cjs resume, then the verb again\.$/);
  assert.equal(plans().length, 5);
});

test('in the last round, a step that needs a change to the build plan sends Build back to it',
  () => {
  const w = work();
  const first = session(w);
  lockFirst(w, first);
  // show gives work-item show of the stub the round of the stage.
  const show = (round, rounds) => fs.writeFileSync(path.join(w.bin, 'show.json'),
    JSON.stringify({ run: { id: first.run }, stage: { id: 'st_1', round, rounds } }));
  const findings = path.join(path.dirname(w.inputs), 'open-findings.json');
  const finding = (id, severity) => ({ id, stage: 'verify', source: { kind: 'reviewer',
    name: 'verification-reviewer' }, severity, state: 'open', quote: 'Keep the file downloads.',
  problem: 'The export has no download.', fix: 'Add the download.', proof: 'failing input: x',
  point: 'The file downloads are missing.', disputed: false, replies: [] });
  fs.writeFileSync(findings, JSON.stringify({ round: 2, findings: [finding('f1', 'blocking'),
    finding('f2', 'non-blocking')] }));
  const text = 'Blocked: needs a change to the build plan: the download needs `src/files.cjs`.\n' +
    'blocked\n';
  const rows = () => newest(w, 'build-ledger', 'build-ledger.json').steps;
  // stop begins the step id and ends it failed, as a session of the number does.
  const stop = (call, id) => {
    assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
      ...stepFiles(w), findings).status, 0);
    const blocked = report(w, 'software-developer', text);
    const ended = call('step', 'end', id, 'failed', '--inputs', w.inputs, '--report', blocked,
      '--attempt', DEVELOPER);
    assert.equal(ended.status, 0, ended.out + ended.err);
    return blocked;
  };
  const plan = (call, blocked) => call('step', 'begin', 'plan', 'implement-plan', '--inputs',
    w.inputs, stepFiles(w)[0], blocked);
  // With a round left, or a round that qory does not give, the row has no line, and the
  // session changes the plan.
  for (const [number, round, rounds] of [['1', 1, 2], ['2', 2, null]]) {
    show(round, rounds);
    const call = session(w, first, number);
    assert.equal(call('resume').status, 0);
    const blocked = stop(call, 'fix:f1');
    assert.equal(rows().at(-1).report, text);
    assert.equal(plan(call, blocked).status, 0);
    assert.equal(call('step', 'end', 'plan', 'failed', '--report', blocked).status, 0);
  }
  // In the last round, the plan stays, and the row names the finding. A finding that is not
  // blocking sends nothing back.
  show(2, 2);
  const last = session(w, first, '3');
  assert.equal(last('resume').status, 0);
  stop(last, 'fix:f2');
  assert.equal(rows().at(-1).report, text);
  const blocked = stop(last, 'fix:f1');
  const count = rows().length;
  assert.equal(rows().at(-1).report, 'Blocked: needs the build plan done again: no round is ' +
    `left for "The file downloads are missing.".\n${text}`);
  const refused = plan(last, blocked);
  assert.equal(refused.status, 1, refused.out);
  assert.deepEqual(refused.lines, [
    'Change no plan, and go on as step 3 of "A change to the build plan" lists.',
    '  No round is left to build a changed plan, so Build starts again at its plan.',
    'Started no row of plan: the ledger is unchanged.']);
  assert.equal(rows().length, count);
  // The review session sends Build back with the missing part, and the finding stays open.
  const back = session(w, first, '4')('go-back', '--inputs', w.inputs);
  assert.equal(back.status, 0, back.out + back.err);
  const points = path.join(w.artifacts, '.reports', 'go-back.json');
  assert.deepEqual(JSON.parse(read(points)), [{ text: '"The file downloads are missing" ' +
    'needs a change to the build plan: the download needs src/files.cjs.',
  action: 'go_back' }]);
});

// fileIn returns the path below the artifact folder that text, a section of a skill, tells the
// session to write a report to, so that a test ends its step with the file that the skill names.
const fileIn = (text) => /Write to `<folder>\/([^`]+)`/.exec(oneLine(text))[1];
const CANNOT_BE_BUILT = fileIn(section(skill('running-a-software-workflow'),
  'A part that cannot be built'));

// writeNamed writes text to file, a path of fileIn, in the artifact folder of w.
function writeNamed(w, file, text) {
  const full = path.join(w.artifacts, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
  return full;
}

// The session ends such a step, goes on with the others, and leaves the stop to the review.
test('a part that cannot be built ends its step, and the session goes on', () => {
  const part = section(skill('running-a-software-workflow'), 'A part that cannot be built');
  inOrder(part, '1. Write to `<folder>/.reports/cannot-be-built.md`, with Write or, on Codex, ' +
    '`apply_patch`, the one line `Blocked: cannot be built: "<their words>" can\'t be built: ' +
    '<why>.`',
  '`<their words>` is the `quote` of the finding or the point, or for a deliverable, of the ' +
    'finding that it was added for',
  '2. Run `step end <id> failed --report <that file>`', '3. Go on with the next step.',
  'Run no verdict for it: the review after this session records the stop.');
  contains(section(WORKFLOW, 'The order of the run'), 'or its part cannot be built.');
  contains(section(WORKFLOW, 'A step'), '`Blocked: cannot be built:` as "A part that cannot be ' +
    'built" of `running-a-software-workflow` lists.');
  contains(read(SOFTWARE, 'skills/workflow-implement-fast-track/SKILL.md'), 'One that starts ' +
    'with `Blocked: cannot be built:` ends the step as "A part that cannot be built" there ' +
    'lists.');
  for (const [agent, more] of [['software-developer', ', in `small-change` with an open finding'],
    ['software-debugger', '']]) {
    contains(read(SOFTWARE, 'agents', `${agent}.md`), `In a step \`fix:f<N>\` or \`fix:p<N>\`${
      more}, or for a deliverable with \`none\` in Criteria, if no way can build any part of the ` +
      'step that is left, also not with a change to the build plan, a criterion or an answer, ' +
      'change no file, and report `Blocked: cannot be built: <why, in words that a member ' +
      'knows>`.');
  }
  contains(read(SOFTWARE, 'skills/changing-code/SKILL.md'),
    'When no way can build a part of the step, list it with the reason, and build the rest.');
});

// Catches: the rest of the build left out or passed on with no review, a second try of the part
// in the same run, a stop for each return, and a part that a person accepted and that comes back.
test('of two missing parts, one is built and reviewed, and the other stops the work once', () => {
  const w = work();
  w.walled = true;
  const show = (run, round, notes = [], stage = 'st_1') => fs.writeFileSync(
    path.join(w.bin, 'show.json'), JSON.stringify({ run: { id: run }, notes,
      stage: { id: stage, round, rounds: 2 } }));
  const as = (name, run, number) => {
    const data = JSON.parse(read(w.inputs));
    data.qory.workflow = { name, judges: name.startsWith('review') };
    fs.writeFileSync(w.inputs, JSON.stringify(data));
    const call = session(w, run, number);
    return call;
  };
  const first = as('implement-plan');
  show(first.run, 1);
  lockFirst(w, first);
  const LINE = '"Keep the file downloads" can\'t be built: the host stores no files.';
  const findings = path.join(path.dirname(w.inputs), 'open-findings.json');
  fs.writeFileSync(findings, JSON.stringify({ round: 1, findings: ['f1', 'f2'].map((id) => ({ id,
    stage: 'st_2', source: { kind: 'reviewer', name: 'verification-reviewer' },
    severity: 'blocking', state: 'open', quote: 'Keep the file downloads.', problem: 'P.',
    fix: 'F.', proof: 'failing input: x', point: 'A part is missing.', disputed: false,
    replies: [] })) }));
  const stop = writeNamed(w, CANNOT_BE_BUILT, `Blocked: cannot be built: ${LINE}\n`);
  const begin = (call, id) => call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w), findings);
  assert.equal(first('resume').status, 0);
  // The step of f1 stops, and the step of f2 is built in the same session.
  assert.equal(begin(first, 'fix:f1').status, 0);
  const ended = first('step', 'end', 'fix:f1', 'failed', '--report', stop, '--attempt', DEVELOPER);
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.equal(begin(first, 'fix:f2').status, 0);
  const fixed = first('step', 'end', 'fix:f2', 'done', '--report', report(w,
    'software-developer', 'Reply: fixed: the total is back.\n'), '--attempt', DEVELOPER);
  assert.equal(fixed.status, 0, fixed.out + fixed.err);
  // The review runs, and a new finding of it goes to the next round first.
  const PART = ['Cannot be built: fix:f1', `  ${LINE}`];
  const parts = (call) => {
    const lines = call('resume').lines;
    const at = lines.indexOf(PART[0]);
    return at < 0 ? [] : lines.slice(at, at + 2);
  };
  const reports = fresh('reports');
  const review = (call, found) => {
    fs.writeFileSync(path.join(reports, 'acceptance-reviewer.json'), JSON.stringify({
      reviewer: 'acceptance-reviewer', findings: found }));
    return call('cannot-build', '--inputs', w.inputs, reports, '--reviewers',
      'acceptance-reviewer');
  };
  const NEW = { severity: 'blocking', quote: 'Q.', problem: 'P.', fix: 'F.',
    proof: 'failing input: x', point: 'The total is wrong.' };
  const verdicts = () => logOf(w).filter((line) => line.startsWith('run verdict'));
  const second = as('review-implementation', first, '2');
  assert.deepEqual(parts(second), PART);
  const other = review(second, [NEW]);
  assert.equal(other.status, 0, other.out + other.err);
  assert.deepEqual(other.lines, ['Go on: the next round fixes 1 other blocking finding first.']);
  assert.deepEqual(verdicts(), []);
  // Round 2 does not try the part again, and its review stops the work item.
  show(first.run, 2);
  assert.deepEqual(parts(as('implement-plan', first, '3')), PART);
  const last = as('review-implementation', first, '4');
  assert.deepEqual(parts(last), PART);
  const stopped = review(last, []);
  assert.equal(stopped.status, 0, stopped.out + stopped.err);
  assert.deepEqual(stopped.lines, [LINE, 'Stopped: the run recorded escalate with the points.']);
  const points = path.join(w.artifacts, '.reports', 'cannot-build.json');
  assert.deepEqual(JSON.parse(read(points)), [{ text: LINE, action: 'run_again' }]);
  assert.deepEqual(verdicts(), [`run verdict escalate --points ${points}`]);
  const checked = last('check', 'points', points);
  assert.equal(checked.status, 0, checked.out + checked.err);
  // Verify gets the part, so its reviewer raises no finding on it.
  const note = (resolution) => [{ kind: 'escalation', stage_id: 'st_1', by: null, note: null,
    at: '2099-01-01T00:00:00Z', ...(resolution ? { resolution } : {}) }];
  const verify = as('review-verification');
  show(verify.run, 1, note('accepted'), 'st_2');
  assert.deepEqual(parts(verify), PART);
  // Back in Build for another finding, a run does not try the part and does not stop for it.
  const later = as('implement-plan');
  show(later.run, 1, note('accepted'));
  assert.deepEqual(parts(later), PART);
  const passed = as('review-implementation', later, '2');
  assert.deepEqual(parts(passed), PART);
  assert.deepEqual(review(passed, []).lines,
    ['Go on: no step of this run has a part that cannot be built.']);
  assert.equal(verdicts().length, 1);
  // A person who asked for another round gets a new try.
  const again = as('implement-plan');
  show(again.run, 1, note(null));
  assert.deepEqual(parts(again), []);
});

test('in the last round, a stop also lists each other blocking finding', () => {
  const w = work();
  const first = session(w);
  assert.equal(first('resume').status, 0);
  const text = '"Keep the file downloads. And their names" can\'t be built: the host stores none.';
  for (const id of ['fix:p1', 'deliverable:d-2']) {
    assert.equal(first('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
      ...stepFiles(w)).status, 0);
    assert.equal(first('step', 'end', id, 'failed', '--report', writeNamed(w,
      CANNOT_BE_BUILT, `Blocked: cannot be built: ${text}\n`)).status, 0);
  }
  fs.writeFileSync(path.join(w.bin, 'show.json'), JSON.stringify({ run: { id: first.run },
    stage: { id: 'st_1', round: 2, rounds: 2 } }));
  const second = session(w, first, '2');
  assert.equal(second('resume').status, 0);
  const reports = fresh('reports');
  const review = (points) => {
    fs.writeFileSync(path.join(reports, 'acceptance-reviewer.json'), JSON.stringify({
      reviewer: 'acceptance-reviewer', findings: points.map((point) => ({ severity: 'blocking',
        quote: 'Q.', problem: 'P.', fix: 'F.', proof: 'failing input: x', point })) }));
    const result = second('cannot-build', '--inputs', w.inputs, reports, '--reviewers',
      'acceptance-reviewer');
    assert.equal(result.status, 0, result.out + result.err);
    assert.equal(result.lines.at(-1), 'Stopped: the run recorded escalate with the points.');
    return result.lines.slice(0, -1);
  };
  // Two steps of one part are one point, and the findings follow it with their own points.
  assert.deepEqual(review(['The total is wrong.', 'The date is missing.']),
    [text, 'The total is wrong.', 'The date is missing.']);
  const points = JSON.parse(read(w.artifacts, '.reports', 'cannot-build.json'));
  assert.deepEqual(points.map((one) => one.action), Array(3).fill('run_again'));
  // 20 points fit. Of more, the last one counts those left out.
  const many = Array.from({ length: 21 }, (_, at) => `The total of row ${at + 1} is wrong.`);
  assert.deepEqual(review(many.slice(0, 19)), [text, ...many.slice(0, 19)]);
  assert.deepEqual(review(many), [text, ...many.slice(0, 18),
    'The run left out 3 more points.']);
  assert.equal(second('cannot-build', '--inputs', w.inputs).status, 2);
});

// ---- A screen file with no demo, a criterion a writer cannot meet, an answer it cannot follow

// screensOf returns a call of `checks.cjs screens` in the session of w, from a harness home with
// the modules of this repository and example-web, whose surface rules make each .tsx file under
// app/ or tests/ a screen. The call takes the file of paths and the id of the step, as step 2.4
// of "A step" runs it, or null for no id, as "The screen files of the change" runs it, and
// list, the further arguments, such as --list with its file. lines has the lines of stdout,
// then those of stderr.
function screensOf(w, call, inRun = false) {
  const home = fresh('home');
  // inRun: the home has the inputs.json of the run, so the script knows the run of the call.
  if (inRun) fs.copyFileSync(w.inputs, path.join(home, 'inputs.json'));
  fs.mkdirSync(path.join(home, 'modules', 'example-web'), { recursive: true });
  for (const module of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, module), path.join(home, 'modules', module));
  }
  fs.writeFileSync(path.join(home, 'modules', 'example-web', 'surface-rules.json'),
    JSON.stringify({ rules: [{ glob: 'app/**/*.tsx', surface: 'browser-screens' },
      { glob: 'tests/**/*.tsx', surface: 'browser-screens' }], screens: ['browser-screens'] }));
  return (file, step = 'deliverable:d-1', list = []) => {
    let out = '';
    let err = '';
    const first = watch();
    const status = main(['screens', ...(step ? [step] : []), '--inputs', w.inputs, '--files',
      file, ...list], {
      cwd: w.repo, artifacts: [w.artifacts], env: call.env,
      plugin: path.join(home, 'modules', 'core'), qory: w.qory,
      out: { write: (text) => { out += text; } }, err: { write: (text) => { err += text; } },
      firstLine: first.firstLine,
    });
    return { status, lines: `${out}\n${err}`.split('\n').filter(Boolean) };
  };
}

// stepPaths writes the paths that the step changed, by the two git commands of step 2.4 of "A
// step", to .notes/step-files.txt, and returns its path and the base of the step.
function stepPaths(w) {
  const step = section(WORKFLOW, 'A step');
  const commands = [...oneLine(step).matchAll(/`(git -c core\.quotePath=false [^`]+)`/g)]
    .map((one) => one[1]);
  assert.equal(commands.length, 2, step);
  const ledger = JSON.parse(read(w.artifacts, '.reports', 'build-ledger.json'));
  const base = ledger.steps.at(-1).base;
  const paths = commands.flatMap((command) => {
    const ran = shell(w, command.replace('<base>', base));
    assert.equal(ran.status, 0, ran.stderr);
    return ran.stdout.split('\n').filter(Boolean);
  });
  const file = path.join(w.artifacts, '.notes', 'step-files.txt');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, paths.map((one) => `${one}\n`).join(''));
  return { file, base, paths };
}

const screenLine = (file) => `needs a demo criterion for a screen change: ${file}`;

test('a screen file outside the Files: the paths are restored, and the step ends failed', () => {
  const screen = section(WORKFLOW, 'A screen file with no demo');
  contains(section(WORKFLOW, 'A step'), 'Run `<skill folder>/checks.cjs screens <id> --inputs ' +
    '<inputs> --files <folder>/.notes/step-files.txt`. Do "A screen file with no demo" for ' +
    'each line that starts with `needs a demo criterion for a screen change: `.');
  inOrder(section(WORKFLOW, 'A step'), 'checks.cjs screens <id> --inputs',
    'checks.cjs scope <id>');
  // The paths of the section come only from the lines of screen files, never from the line
  // for the review.
  contains(screen, 'Each case has its paths: those of the lines of `screens` that start with ' +
    '`needs a demo criterion for a screen change: `, or the path of the writer\'s "Blocked:" ' +
    'line.');
  contains(screen, 'Run `step end <id> failed --report <folder>/.reports/outside-files.md`, ' +
    'with one `--attempt` per start of an attempt of the step.');
  contains(screen, 'and end as steps 2 and 3 of "A plan that must change" list.');
  const w = work();
  const call = session(w);
  const screens = screensOf(w, call);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  const id = 'deliverable:d-1';
  // A file under .qory, which no commit has, is there before the step: step begin passes it,
  // and the paths of the step leave it out.
  writeFile(w, '.qory/outbox/note.json', '{}\n');
  assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).status, 0);
  // The developer changes src/orders.cjs, in the Files of d-1, and adds a page and changes the
  // README, which no Files cell lists.
  writeFile(w, 'src/orders.cjs', LINES);
  writeFile(w, 'app/orders/page.tsx', 'export default function Orders() { return null; }\n');
  writeFile(w, 'README.md', 'The shop, with pages.\n');
  const { file, base, paths } = stepPaths(w);
  assert.deepEqual([...paths].sort(), ['README.md', 'app/orders/page.tsx', 'src/orders.cjs']);
  // The harness keeps its own state under .qory/build, such as the cache of the lock that the
  // lock above left.
  assert.equal(git(w.repo, w.env, 'status', '--porcelain', '--untracked-files=all', '--', '.qory',
    ':(exclude).qory/build'), '?? .qory/outbox/note.json');
  const found = screens(file);
  assert.equal(found.status, 0, found.lines.join('\n'));
  assert.equal(found.lines[0], screenLine('app/orders/page.tsx'));
  // No Files cell of d-1 that ends in / contains the path, so it is outside the Files: the
  // commands of the section restore it, and leave the other changes as they are.
  const block = /```\n([\s\S]*?)\n *```/.exec(screen);
  assert.ok(block, screen);
  const restore = (at, ...given) => restoreCall(call, '.', at, ...given);
  // A path that the checkout does not have is left, and the call goes on.
  assert.deepEqual(restore(base, 'app/orders/page.tsx', 'app/gone.tsx'),
    ['Left app/gone.tsx: the checkout has no such path.', 'Restored 1 path.']);
  assert.equal(fs.existsSync(path.join(w.repo, 'app/orders/page.tsx')), false);
  assert.equal(read(w.repo, 'src/orders.cjs'), LINES);
  assert.equal(git(w.repo, w.env, 'status', '--porcelain', '--', 'app'), '');
  assert.equal(screens(stepPaths(w).file).status, 0);
  // screens wrote the path to the report of the step, and the call after the restore, which
  // finds no such path, keeps it. At the end of this test the step ends failed with that
  // report, the row keeps the line, and go-back of the review session writes the point.
  const outside = path.join(w.artifacts, '.reports', 'outside-files.md');
  assert.equal(read(outside),
    'Blocked: needs a file that the plan does not list: app/orders/page.tsx\n');
  // A changed file that git tracks comes back as it was at the base.
  writeFile(w, 'app/orders/page.tsx', 'export default function Orders() { return null; }\n');
  git(w.repo, w.env, 'add', '-A');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Add the page');
  const later = git(w.repo, w.env, 'rev-parse', 'HEAD');
  writeFile(w, 'app/orders/page.tsx', 'export default function Orders() { return 1; }\n');
  restore(later, 'app/orders/page.tsx');
  assert.equal(read(w.repo, 'app/orders/page.tsx'),
    'export default function Orders() { return null; }\n');
  // Each path is read as it is: the restore of app/[id]/page.tsx leaves app/i/page.tsx, which
  // the pattern [id] would match.
  writeFile(w, 'app/[id]/page.tsx', 'export default function Order() { return null; }\n');
  writeFile(w, 'app/i/page.tsx', 'export default function Index() { return null; }\n');
  git(w.repo, w.env, 'add', '-A');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Add the pages');
  const pages = git(w.repo, w.env, 'rev-parse', 'HEAD');
  writeFile(w, 'app/[id]/page.tsx', 'export default function Order() { return 1; }\n');
  writeFile(w, 'app/i/page.tsx', 'export default function Index() { return 1; }\n');
  restore(pages, 'app/[id]/page.tsx');
  assert.equal(read(w.repo, 'app/[id]/page.tsx'),
    'export default function Order() { return null; }\n');
  assert.equal(read(w.repo, 'app/i/page.tsx'), 'export default function Index() { return 1; }\n');
  git(w.repo, w.env, 'reset', '-q', base);
  fs.rmSync(path.join(w.repo, 'app'), { recursive: true, force: true });
  // The step ends failed, with the report that screens wrote.
  const written = report(w, 'software-developer', writerReport(['src/orders.cjs',
    'app/orders/page.tsx'], 'The export writes one line per order.'));
  assert.equal(call('report', 'software-developer', written).status, 0);
  const ended = call('step', 'end', id, 'failed', '--report', outside, '--attempt', DEVELOPER);
  assert.equal(ended.status, 0, ended.out);
  const row = newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1);
  assert.deepEqual([row.state, row.report], ['failed', read(outside)]);
  // The session stashes the other changes of the step, so the end check finds no change
  // outside a commit, and no finding on the report that screens wrote.
  contains(screen, '3. Run `git stash push --include-untracked -- \':/\' \':!/[.]qory/*\'`');
  const dirty = call('end', w.artifacts, '--inputs', buildInputs(w));
  assert.match(dirty.out, /Not committed: /, JSON.stringify([dirty.status, dirty.err,
    git(w.repo, w.env, 'status', '--porcelain')]));
  git(w.repo, w.env, 'stash', 'push', '-q', '--include-untracked', '--', ':/', ':!/[.]qory/*');
  const last = call('end', w.artifacts, '--inputs', buildInputs(w));
  assert.doesNotMatch(last.out, /Not committed: |outside-files/, last.out);
  const back = session(w, call, '2')('go-back', '--inputs', w.inputs);
  assert.equal(back.status, 0, back.out + back.err);
  assert.deepEqual(JSON.parse(read(path.join(w.artifacts, '.reports', 'go-back.json'))),
    [{ text: 'The change needs a file that the plan does not list: app/orders/page.tsx.',
      action: 'go_back' }]);
});

test('screens <step> keeps the paths outside the Files of its session in its report, and ' +
  'starts the report again in another session', () => {
  const w = work();
  const call = session(w);
  call.env.QORY_SESSION = '1';
  const screens = screensOf(w, call, true);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  assert.equal(call('step', 'begin', 'deliverable:d-1', 'implement-plan', '--inputs',
    w.inputs, ...stepFiles(w)).status, 0);
  const outside = path.join(w.artifacts, '.reports', 'outside-files.md');
  const line = (name) => `Blocked: needs a file that the plan does not list: app/${name}/page.tsx`;
  const linesOf = () => read(outside).split('\n').filter(Boolean);
  writeFile(w, 'app/a/page.tsx', 'export default function A() { return null; }\n');
  assert.equal(screens(stepPaths(w).file).status, 0);
  assert.deepEqual(linesOf(), [line('a')]);
  assert.equal(JSON.parse(read(`${outside}.session`)).session, 1);
  // The session restored a: a later call that finds b keeps the line of a.
  fs.rmSync(path.join(w.repo, 'app/a'), { recursive: true });
  writeFile(w, 'app/b/page.tsx', 'export default function B() { return null; }\n');
  assert.equal(screens(stepPaths(w).file).status, 0);
  assert.deepEqual(linesOf(), [line('a'), line('b')]);
  // A call with no step, as of a review, writes nothing there.
  fs.rmSync(outside);
  assert.equal(screens(stepPaths(w).file, null).status, 0);
  assert.equal(fs.existsSync(outside), false);
  // Another session of the run starts the report again: the lines of session 1 are stale.
  fs.writeFileSync(outside, `${line('a')}\n`);
  call.env.QORY_SESSION = '2';
  assert.equal(screens(stepPaths(w).file).status, 0);
  assert.deepEqual(linesOf(), [line('b')]);
});

test('a screen file inside the Files: the step goes on, and the end is the question', () => {
  const screen = section(WORKFLOW, 'A screen file with no demo');
  contains(screen, '**Inside the Files:** a path below a Files cell that ends in `/`, of the ' +
    'deliverable of the step, or of any deliverable for a fix. Go on with the step.');
  // The session asks no member for such a file, and keeps no path for its end.
  assert.doesNotMatch(oneLine(section(WORKFLOW, 'The end')), /screen/);
  const w = work();
  const call = session(w);
  const screens = screensOf(w, call);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  const id = 'deliverable:d-1';
  assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).status, 0);
  // tests/view.tsx is below `tests/`, a Files cell of d-1. With ac-2 checked by Demo:, the
  // folder covers it; with no criterion checked by Demo:, it is inside the Files and not
  // covered.
  writeFile(w, 'src/orders.cjs', LINES);
  writeFile(w, 'tests/view.tsx', 'export default function View() { return null; }\n');
  const { file } = stepPaths(w);
  assert.equal(screens(file).status, 0);
  const criteria = path.join(w.artifacts, 'acceptance-criteria/main/v1/acceptance-criteria.json');
  fs.writeFileSync(criteria, read(criteria).replace('"Demo: The header"', '"Tests"'));
  const found = screens(file);
  assert.equal(found.status, 0, found.lines.join('\n'));
  assert.equal(found.lines[0], screenLine('tests/view.tsx'));
  // The scope of the step has the path, so the step goes on: scope passes and freeze commits.
  const scope = call('scope', id, '--inputs', w.inputs);
  assert.equal(scope.status, 0, scope.out);
  const frozen = call('freeze', id, '--inputs', w.inputs);
  assert.equal(frozen.status, 0, frozen.out);
  assert.equal(git(w.repo, w.env, 'show', '--format=', '--name-only', 'HEAD').split('\n')
    .includes('tests/view.tsx'), true);
});

test('screens: a folder of the change is a screen file when a screen rule matches a path ' +
  'below it, and a folder cell covers it', () => {
  const w = work();
  // With a base, a path that is not in the checkout and not at the base counts as no change;
  // a folder always counts.
  withBase(w, git(w.repo, w.env, 'rev-parse', 'HEAD'));
  const call = session(w);
  const screens = screensOf(w, call);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  assert.equal(call('step', 'begin', 'deliverable:d-1', 'implement-plan', '--inputs',
    w.inputs, ...stepFiles(w)).status, 0);
  const listed = (...paths) => {
    const file = path.join(w.artifacts, '.notes', 'folder-files.txt');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, paths.map((one) => `${one}\n`).join(''));
    return file;
  };
  // tests/support is below `tests/`, a Files cell of d-1, and tests/**/*.tsx matches a path
  // below it. With ac-2 checked by Demo:, the folder cell covers it.
  const covered = screens(listed('tests/support/'));
  assert.equal(covered.status, 0, covered.lines.join('\n'));
  assert.match(covered.lines.at(-1), /^Passed: 1 screen file of 1 changed file, /);
  // The folder of the cell itself is below the cell too.
  const cell = screens(listed('tests/'));
  assert.equal(cell.status, 0, cell.lines.join('\n'));
  assert.match(cell.lines.at(-1), /^Passed: 1 screen file of 1 changed file, /);
  // A folder of the checkout with no / at the end counts the same.
  fs.mkdirSync(path.join(w.repo, 'tests', 'support'), { recursive: true });
  assert.match(screens(listed('tests/support')).lines.at(-1), /^Passed: 1 screen file of /);
  // A folder below which no rule matches is a path that no rule matches.
  const other = screens(listed('docs/'));
  assert.equal(other.status, 0, other.lines.join('\n'));
  assert.match(other.lines.at(-1), /no screen rule matches 1 changed file\.$/);
  // app/pages is below no Files cell of d-1.
  const outside = screens(listed('app/pages/'));
  assert.equal(outside.status, 0, outside.lines.join('\n'));
  assert.equal(outside.lines[0], screenLine('app/pages'));
  assert.equal(read(path.join(w.artifacts, '.reports', 'outside-files.md')),
    'Blocked: needs a file that the plan does not list: app/pages\n');
  // With no criterion checked by Demo:, the folder inside the Files is not covered.
  const criteria = path.join(w.artifacts, 'acceptance-criteria/main/v1/acceptance-criteria.json');
  fs.writeFileSync(criteria, read(criteria).replace('"Demo: The header"', '"Tests"'));
  const found = screens(listed('tests/support/'));
  assert.equal(found.status, 0, found.lines.join('\n'));
  assert.equal(found.lines[0], screenLine('tests/support'));
});

// Catches a path <name>: <path> of another folder of the run that screens reads as a path of the
// working folder: by its rules, its Files, its folder test, its base or the name it shows.
test('screens: a path of another folder is matched, covered and shown in that folder', () => {
  const w = work();
  withBase(w, git(w.repo, w.env, 'rev-parse', 'HEAD'));
  const call = session(w);
  const files = screensOf(w, call);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  assert.equal(call('step', 'begin', 'deliverable:d-1', 'implement-plan', '--inputs',
    w.inputs, ...stepFiles(w)).status, 0);
  // The checkout of the folder r-2, with app/pages/a.tsx at the base of its entry.
  const dir = path.join(w.repo, '.qory', 'change-requests', 'r-2');
  fs.mkdirSync(path.join(dir, 'app', 'pages'), { recursive: true });
  git(dir, w.env, 'init', '-q');
  fs.writeFileSync(path.join(dir, 'app', 'pages', 'a.tsx'), 'export {};\n');
  git(dir, w.env, 'add', '-A');
  git(dir, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Start');
  const base = git(dir, w.env, 'rev-parse', 'HEAD');
  const data = JSON.parse(read(w.inputs));
  data.qory.change_requests = [{ name: 'r-2', folder: '.qory/change-requests/r-2',
    why: 'source', branch_base: { commit: base,
      tree: git(dir, w.env, 'rev-parse', `${base}^{tree}`) } }];
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  const listed = (...paths) => {
    const file = path.join(w.artifacts, '.notes', 'folder-files.txt');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, paths.map((one) => `${one}\n`).join(''));
    return file;
  };
  // tests/support/b.tsx is below `tests/`, a Files cell of d-1 in the working folder only: the
  // same path in r-2 is outside the Files, and its lines show the name.
  for (const top of [w.repo, dir]) {
    fs.mkdirSync(path.join(top, 'tests', 'support'), { recursive: true });
    fs.writeFileSync(path.join(top, 'tests', 'support', 'b.tsx'), 'export {};\n');
  }
  const both = files(listed('tests/support/b.tsx', 'r-2: tests/support/b.tsx'));
  assert.equal(both.status, 0, both.lines.join('\n'));
  assert.deepEqual(both.lines, [screenLine('r-2: tests/support/b.tsx'), 'Checked 2 screen ' +
    'files against build plan version 1: 1 with no demo criterion.']);
  assert.equal(read(path.join(w.artifacts, '.reports', 'outside-files.md')),
    'Blocked: needs a file that the plan does not list: r-2: tests/support/b.tsx\n');
  // A file of r-2 as at the base of its entry is no change; changed, it counts.
  const same = files(listed('r-2: app/pages/a.tsx'));
  assert.equal(same.status, 0, same.lines.join('\n'));
  assert.equal(same.lines.at(-1), 'Passed: no screen file among 1 changed file.');
  fs.writeFileSync(path.join(dir, 'app', 'pages', 'a.tsx'), 'export const a = 1;\n');
  assert.equal(files(listed('r-2: app/pages/a.tsx')).lines[0], screenLine('r-2: app/pages/a.tsx'));
  // A folder of the checkout of r-2, with no / at the end, is a folder.
  const folder = files(listed('r-2: app/pages'));
  assert.equal(folder.status, 0, folder.lines.join('\n'));
  assert.equal(folder.lines[0], screenLine('r-2: app/pages'));
  // A name that is no folder of the run is part of a path of the working folder.
  const other = files(listed('r-9: app/pages/a.tsx'));
  assert.equal(other.status, 0, other.lines.join('\n'));
  assert.match(other.lines.at(-1), /no screen rule matches 1 changed file\.$/);
  // screens --plan shows a Files cell of r-2 with its name.
  const criteria = path.join(w.artifacts, 'acceptance-criteria/main/v1/acceptance-criteria.json');
  fs.writeFileSync(criteria, read(criteria).replace('"Demo: The header"', '"Tests"'));
  fs.writeFileSync(path.join(w.artifacts, 'build-plan.md'), PLAN.replace('\n\n## Commands',
    '\n| d-3 | Show the page. | AC-2, "The export starts with a header line" | ' +
    '`r-2: app/pages/b.tsx` | n/a |\n\n## Commands'));
  const plan = screens(w, call.env, { rules: [{ glob: 'app/**/*.tsx',
    surface: 'browser-screens' }], screens: ['browser-screens'] });
  assert.equal(plan.status, 0, plan.out + plan.err);
  assert.equal(plan.out.split('\n')[0], screenLine('r-2: app/pages/b.tsx'));
});

test('screens lists the paths outside the Files first, and the session restores them all', () => {
  const screen = oneLine(section(WORKFLOW, 'A screen file with no demo'));
  contains(screen, 'It leaves a path that the checkout does not have.');
  contains(screen, 'Then do step 2.4 of "A step" again, and this step for each new path ' +
    'outside the Files.');
  const w = work();
  const views = Array.from({ length: 20 },
    (_, at) => `tests/v${String(at + 1).padStart(2, '0')}.tsx`);
  for (const one of views) writeFile(w, one, 'export default function View() { return null; }\n');
  git(w.repo, w.env, 'add', '-A');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Add the views');
  const data = JSON.parse(read(w.inputs));
  data.qory.start_commits[0].commit = git(w.repo, w.env, 'rev-parse', 'HEAD');
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  const call = session(w);
  const screens = screensOf(w, call);
  lockFirst(w, call);
  const criteria = path.join(w.artifacts, 'acceptance-criteria/main/v1/acceptance-criteria.json');
  fs.writeFileSync(criteria, read(criteria).replace('"Demo: The header"', '"Tests"'));
  assert.equal(call('resume').status, 0);
  assert.equal(call('step', 'begin', 'deliverable:d-1', 'implement-plan', '--inputs',
    w.inputs, ...stepFiles(w)).status, 0);
  // 20 views inside the Files of d-1 change, and two new pages outside the Files come after
  // them in the list.
  for (const one of views) writeFile(w, one, 'export default function View() { return 1; }\n');
  const pages = ['app/late/page.tsx', 'app/later/page.tsx'];
  for (const one of pages) writeFile(w, one, 'export default function Page() { return null; }\n');
  const { file, base, paths } = stepPaths(w);
  assert.deepEqual(paths.slice(-2), pages);
  const found = screens(file);
  assert.equal(found.status, 0, found.lines.join('\n'));
  assert.deepEqual(found.lines.slice(0, 3), [...pages, views[0]].map(screenLine));
  assert.equal(found.lines[20], '2 more screen files with no demo criterion.');
  restoreCall(call, '.', base, ...pages);
  // Run again, screens prints no path outside the Files: the session keeps the views.
  const again = screens(stepPaths(w).file);
  assert.equal(again.status, 0);
  assert.deepEqual(again.lines.slice(0, 20), views.map(screenLine));
  assert.equal(again.lines.some((line) => line.includes('app/')), false);
  // A path that the checkout does not have is left, and the other paths are restored.
  assert.deepEqual(restoreCall(call, '.', base, views[0], 'app/no-such/page.tsx'),
    ['Left app/no-such/page.tsx: the checkout has no such path.', 'Restored 1 path.']);
  assert.equal(read(w.repo, views[0]), 'export default function View() { return null; }\n');
  assert.equal(git(w.repo, w.env, 'diff', '--cached', '--name-only'), '');
});

test('the paths of a step list both paths of a move or of a deletion beside a copy', () => {
  const w = work();
  const page = 'export default function Page() { return null; }\n';
  writeFile(w, 'app/old/page.tsx', page);
  writeFile(w, 'app/gone/page.tsx', `${page}// gone\n`);
  git(w.repo, w.env, 'add', '-A');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Add the pages');
  // The run starts on that commit.
  const data = JSON.parse(read(w.inputs));
  data.qory.start_commits[0].commit = git(w.repo, w.env, 'rev-parse', 'HEAD');
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  const call = session(w);
  const screens = screensOf(w, call);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  assert.equal(call('step', 'begin', 'deliverable:d-1', 'implement-plan', '--inputs',
    w.inputs, ...stepFiles(w)).status, 0);
  // A move with git mv, and a deletion with a new file of the same content, which git pairs
  // as a rename.
  fs.mkdirSync(path.join(w.repo, 'app/new'));
  git(w.repo, w.env, 'mv', 'app/old/page.tsx', 'app/new/page.tsx');
  git(w.repo, w.env, 'rm', '-q', 'app/gone/page.tsx');
  writeFile(w, 'app/copy/page.tsx', `${page}// gone\n`);
  git(w.repo, w.env, 'add', 'app/copy/page.tsx');
  const { file, paths } = stepPaths(w);
  assert.deepEqual([...paths].sort(), ['app/copy/page.tsx', 'app/gone/page.tsx',
    'app/new/page.tsx', 'app/old/page.tsx']);
  const found = screens(file);
  assert.equal(found.status, 0, found.lines.join('\n'));
  assert.deepEqual(found.lines.slice(0, 4).sort(), ['app/copy/page.tsx', 'app/gone/page.tsx',
    'app/new/page.tsx', 'app/old/page.tsx'].map(screenLine));
});

// withBase sets qory.branch_base of the inputs of w to commit, as qory writes it, or removes
// it for null.
function withBase(w, commit) {
  const data = JSON.parse(read(w.inputs));
  delete data.qory.branch_base;
  if (commit) {
    data.qory.branch_base = { commit, tree: git(w.repo, w.env, 'rev-parse', `${commit}^{tree}`) };
  }
  fs.writeFileSync(w.inputs, JSON.stringify(data));
}

test('a step that undoes a screen change, as a member asked, ends in one round', () => {
  const w = work();
  // The work branch was cut at a commit with the page tests/old.tsx.
  const page = 'export default function Old() { return null; }\n';
  writeFile(w, 'tests/old.tsx', page);
  git(w.repo, w.env, 'add', '-A');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Add the old page');
  const cut = git(w.repo, w.env, 'rev-parse', 'HEAD');
  withBase(w, cut);
  // Round 1: d-1 changes tests/old.tsx and adds tests/view.tsx, both inside the Files with no
  // criterion checked by Demo:, so the step goes on and the run asks at its end.
  const first = session(w);
  const screens = screensOf(w, first);
  lockFirst(w, first);
  const criteria = path.join(w.artifacts, 'acceptance-criteria/main/v1/acceptance-criteria.json');
  fs.writeFileSync(criteria, read(criteria).replace('"Demo: The header"', '"Tests"'));
  assert.equal(first('resume').status, 0);
  const id = 'deliverable:d-1';
  assert.equal(first('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).status, 0);
  writeFile(w, 'src/orders.cjs', LINES);
  writeFile(w, 'tests/old.tsx', 'export default function Old() { return 1; }\n');
  writeFile(w, 'tests/view.tsx', 'export default function View() { return null; }\n');
  const asked = screens(stepPaths(w).file);
  assert.equal(asked.status, 0, asked.lines.join('\n'));
  assert.deepEqual(asked.lines.slice(0, 2), [screenLine('tests/old.tsx'),
    screenLine('tests/view.tsx')]);
  assert.equal(first('freeze', id, '--inputs', w.inputs).status, 0);
  const built = report(w, 'software-developer', writerReport(['src/orders.cjs',
    'tests/old.tsx', 'tests/view.tsx'], 'The export writes one line per order.'));
  assert.equal(first('report', 'software-developer', built).status, 0);
  assert.equal(first('step', 'end', id, 'done', '--report', built, '--attempt', DEVELOPER)
    .status, 0);
  // Round 2: the member picked Undo the screen change, and the step fix:p1 brings the page back
  // and removes the new one. Both paths are as they are at the cut, so screens passes, and the
  // round ends with no question.
  const second = session(w);
  assert.equal(second('resume').status, 0);
  assert.equal(second('step', 'begin', 'fix:p1', 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).status, 0);
  writeFile(w, 'tests/old.tsx', page);
  fs.rmSync(path.join(w.repo, 'tests/view.tsx'));
  const { file, paths } = stepPaths(w);
  assert.deepEqual([...paths].sort(), ['tests/old.tsx', 'tests/view.tsx']);
  const undone = screens(file, 'fix:p1');
  assert.equal(undone.status, 0, undone.lines.join('\n'));
  assert.equal(undone.lines.at(-1), 'Passed: no screen file among 2 changed files.');
  // With no branch_base, each path counts, as before.
  withBase(w, null);
  assert.equal(screens(file, 'fix:p1').status, 0);
  withBase(w, cut);
  // A deleted page that the cut has is a change.
  fs.rmSync(path.join(w.repo, 'tests/old.tsx'));
  assert.equal(screens(stepPaths(w).file, 'fix:p1').lines[0], screenLine('tests/old.tsx'));
  writeFile(w, 'tests/old.tsx', page);
  assert.equal(second('freeze', 'fix:p1', '--inputs', w.inputs).status, 0);
  const fixed = report(w, 'software-developer', writerReport(['tests/old.tsx',
    'tests/view.tsx'], 'The page is as it was, and the new page is gone.\n' +
    'Reply: fixed: The page is as it was, and the new page is gone.'));
  assert.equal(second('report', 'software-developer', fixed).status, 0);
  assert.equal(second('step', 'end', 'fix:p1', 'done', '--report', fixed, '--attempt',
    DEVELOPER).status, 0);
  assert.equal(git(w.repo, w.env, 'diff', '--name-only', cut, 'HEAD', '--', 'tests/old.tsx',
    'tests/view.tsx'), '');
});

test('the end checks the whole change with screens and keeps each screen file, with no start', () => {
  // The session of review-implementation runs screens on the whole change, with no step id, and
  // sends the work back to the plan for each screen file: this workflow has no such check.
  assert.doesNotMatch(WORKFLOW, /## The screen files of the change|change-files\.txt/);
  assert.doesNotMatch(oneLine(agent('software-developer')), /lines of `screens`/);
  const w = work();
  const cut = git(w.repo, w.env, 'rev-parse', 'HEAD');
  withBase(w, cut);
  const call = session(w);
  const screens = screensOf(w, call);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  const id = 'deliverable:d-1';
  assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).status, 0);
  // tests/view.tsx is below `tests/`, a Files cell of d-1, and ac-2 is checked by Demo:, so
  // the step covers it and ends done.
  writeFile(w, 'src/orders.cjs', LINES);
  writeFile(w, 'tests/view.tsx', 'export default function View() { return null; }\n');
  assert.equal(screens(stepPaths(w).file).status, 0);
  assert.equal(call('freeze', id, '--inputs', w.inputs).status, 0);
  const built = report(w, 'software-developer', writerReport(['src/orders.cjs',
    'tests/view.tsx'], 'The export writes one line per order.'));
  assert.equal(call('report', 'software-developer', built).status, 0);
  assert.equal(call('step', 'end', id, 'done', '--report', built, '--attempt', DEVELOPER)
    .status, 0);
  // The paths of the whole change, by the commands of step 2.4 from the cut.
  const commands = [...oneLine(section(WORKFLOW, 'A step'))
    .matchAll(/`(git -c core\.quotePath=false [^`]+)`/g)].map((one) => one[1]);
  const file = path.join(w.artifacts, '.notes', 'change-files.txt');
  fs.writeFileSync(file, commands.flatMap((command) => shell(w, command.replace('<base>', cut))
    .stdout.split('\n').filter(Boolean)).map((one) => `${one}\n`).join(''));
  // The lock of lockFirst committed its check file after the cut too.
  assert.deepEqual(read(file).split('\n').filter(Boolean).sort(),
    ['src/orders.cjs', 'tests/lines.check.cjs', 'tests/view.tsx']);
  // With the live Demo: of ac-2, the whole change passes.
  const passed = screens(file, null);
  assert.equal(passed.status, 0, passed.lines.join('\n'));
  // A newer version of the criteria checks ac-2 by Tests: the change keeps a screen file that
  // no demo criterion covers, and the line goes to the developer.
  const criteria = path.join(w.artifacts, 'acceptance-criteria/main/v1/acceptance-criteria.json');
  fs.writeFileSync(criteria, read(criteria).replace('"Demo: The header"', '"Tests"'));
  const list = path.join(w.artifacts, '.notes', 'screen-files.txt');
  const found = screens(file, null, ['--list', list]);
  assert.equal(found.status, 0, found.lines.join('\n'));
  assert.deepEqual(found.lines.slice(0, 1), [screenLine('tests/view.tsx')]);
  assert.deepEqual(read(list).split('\n').filter(Boolean), [screenLine('tests/view.tsx'),
    'no screen rule matches: src/orders.cjs', 'no screen rule matches: tests/lines.check.cjs']);
  // With more than 20 such files, the script prints 20 and the file has each of them.
  const many = Array.from({ length: 23 }, (_, at) => `tests/view-${String(at).padStart(2, '0')}.tsx`);
  for (const one of many) writeFile(w, one, 'export default function View() { return null; }\n');
  fs.writeFileSync(file, [...many, 'docs/guide.md'].map((one) => `${one}\n`).join(''));
  const most = screens(file, null, ['--list', list]);
  assert.equal(most.status, 0, most.lines.join('\n'));
  assert.deepEqual(most.lines.slice(0, 22), [...many.slice(0, 20).map(screenLine),
    '3 more screen files with no demo criterion.', 'Check the review for screen changes: no ' +
    'screen rule matches 1 of 24 changed files: docs/guide.md.']);
  assert.deepEqual(read(list).split('\n').filter(Boolean),
    [...many.map(screenLine), 'no screen rule matches: docs/guide.md']);
  // A run that passes writes the file again, with no line of a screen file.
  fs.writeFileSync(criteria, read(criteria).replace('"Tests"', '"Demo: The header"'));
  fs.writeFileSync(file, 'tests/view.tsx\n');
  fs.writeFileSync(list, 'an earlier list\n');
  assert.equal(screens(file, null, ['--list', list]).status, 0);
  assert.equal(read(list), '');
  // A path of --list that is not absolute is in the working folder.
  assert.equal(screens(file, null, ['--list', 'screen-files.txt']).status, 0);
  assert.equal(read(path.join(w.repo, 'screen-files.txt')), '');
  fs.rmSync(path.join(w.repo, 'screen-files.txt'));
  // --list goes once, with its file. screens makes its folder, and stops on one it cannot make.
  for (const args of [['--list', list, '--list', list], ['--list']]) {
    const wrong = screens(file, null, args);
    assert.equal(wrong.status, 2, wrong.lines.join('\n'));
    assert.equal(wrong.lines[0], 'Give --list once, with --files and the path of the file to write.');
  }
  const made = path.join(w.artifacts, 'new-folder', 'list.txt');
  assert.equal(screens(file, null, ['--list', made]).status, 0);
  assert.equal(read(made), '');
  const absent = screens(file, null, ['--list', path.join(made, 'list.txt')]);
  assert.equal(absent.status, 3, absent.lines.join('\n'));
  assert.match(absent.lines.join('\n'),
    /Give --list a file in a folder that exists, then run screens again\./);
});

test('a writer\'s line on a screen file, a criterion or an answer ends the step failed and ' +
  'asks', () => {
  const step = section(WORKFLOW, 'A step');
  contains(step, '`Blocked: needs a demo criterion for a screen change:` as "A screen file ' +
    'with no demo" lists, and `Blocked: needs a change to criterion` or `Blocked: needs a ' +
    'change to the answer of` as "A plan that must change" lists.');
  contains(section(WORKFLOW, 'A screen file with no demo'), '**The writer\'s line** `Blocked: ' +
    'needs a demo criterion for a screen change: <path>`: end as "A plan that must change" ' +
    'lists.');
  const criterion = section(WORKFLOW, 'A plan that must change');
  contains(criterion, 'or `Blocked: needs a change to the answer of <question id>: <what ' +
    'blocks it>`:');
  contains(criterion, 'When the newest report of a developer or the debugger lists a change ' +
    'under "Changed:", do "A change an agent made" of `running-a-software-workflow` before ' +
    '`step end <id> done`.');
  inOrder(criterion, '1. Run `step end <id> failed --report <file>`, with that report and one ' +
    '`--attempt` per start of an attempt of the step.',
  '2. Do no later step, and skip "The submission".',
  '3. Start no `questions-writer`, write no `points.json` and run no `<qory> run verdict`',
  'End with "The build stopped at the step <id>, because the plan must change first."');
  for (const name of ['software-developer', 'software-debugger']) {
    const text = agent(name);
    // A criterion is for a step of implement-plan only; an answer is for either track.
    contains(section(text, 'Stop conditions'), 'If the step cannot meet a criterion as a member ' +
      'approved it, in a step `deliverable:<id>` or `fix:<id>`, or follow a member\'s answer in ' +
      'the newest questions as given, meet its intent another way, and list the change under ' +
      '"Changed:". Only when no way exists, change no file, and report `Blocked: needs a ' +
      'change to criterion <ac-N>: <the change>` or `Blocked: needs a change to the answer ' +
      'of <question id>: <what blocks it>`.');
    // A member's note that lists a criterion of the step goes back to the planner.
    contains(section(text, 'Stop conditions'), 'If, in a step `deliverable:<id>` or ' +
      '`fix:<id>`, a note lists a criterion of the step in its `criteria` and asks for other ' +
      'than what that criterion states, change no file, and report `Blocked: needs a change ' +
      'to criterion <ac-N>: a member\'s note asks for <what the note asks>`. When the note ' +
      'differs only from the build plan, report `Blocked: needs a change to the ' +
      'build plan: a member\'s note asks for <what the note asks>`.');
    assert.match(section(text, 'Expected output'),
      /\nChanged:\n- <ac-N or question id>: <what changed> Why: <why>\n/);
  }
  contains(step, 'Pass the notes unchanged: never tell the agent to follow a criterion or ' +
    'the build plan over a note.');
  contains(section(skill('running-a-software-workflow'), 'A blocked answer'), 'such an ' +
    'agent\'s "Blocked:" line');
  contains(section(skill('running-a-software-workflow'), 'A blocked criterion'), 'a "Blocked:" ' +
    'line of the planner, the check writer, the developer or the debugger');
  const w = work();
  const call = session(w);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  for (const [id, name, line] of [
    ['fix:f1', 'software-developer', screenLine('app/orders/page.tsx')],
    ['deliverable:d-1', 'software-debugger', 'needs a change to criterion ac-1: the export ' +
      'cannot write a line for an order with no id'],
    ['deliverable:d-1', 'software-developer', 'needs a change to the answer of q2: the export ' +
      'service writes JSON only']]) {
    assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
      ...stepFiles(w)).status, 0);
    const blocked = report(w, name, `Blocked: ${line}\nblocked\n`);
    const reported = call('report', name, blocked);
    assert.equal(reported.status, 0, reported.out);
    const ended = call('step', 'end', id, 'failed', '--report', blocked, '--attempt',
      name === 'software-developer' ? DEVELOPER : DEBUGGER);
    assert.equal(ended.status, 0, ended.out);
    assert.equal(newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1).state, 'failed');
  }
  // The rows keep the lines, so go-back of the review session, the next session of the run,
  // makes one point of each.
  const back = session(w, call, '2')('go-back', '--inputs', w.inputs);
  assert.equal(back.status, 0, back.out + back.err);
  assert.deepEqual(JSON.parse(read(path.join(w.artifacts, '.reports', 'go-back.json')))
    .map((one) => [one.action, one.text.replace(/^[^:]*: /, '')]), [
    ['go_back', 'the export cannot write a line for an order with no id.'],
    ['go_back', 'the export service writes JSON only.'],
    ['go_back', 'app/orders/page.tsx.']]);
});

test('the session ends on another blocked report as "Failures" lists, with no red attempt', () => {
  const w = work();
  const call = session(w);
  lockFirst(w, call);
  assert.equal(call('resume').status, 0);
  const id = 'deliverable:d-1';
  assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).status, 0);
  const blocked = report(w, 'software-developer', 'Blocked: writing src/orders.cjs failed, ' +
    'because the disk is full; no file changed\nblocked\n');
  assert.equal(call('report', 'software-developer', blocked).status, 0);
  // "Failures": step end failed after step begin, with the one start, then the point of the
  // failure, with "change" as the output.
  assert.equal(call('step', 'end', id, 'failed', '--report', blocked, '--attempt', DEVELOPER)
    .status, 0);
  const row = newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1);
  assert.deepEqual([row.state, row.attempts.length], ['failed', 1]);
  const points = path.join(w.artifacts, 'points.json');
  fs.writeFileSync(points, JSON.stringify([{ text: 'Change "Write the order lines" did not ' +
    'finish: the disk of the run is full.', action: 'run_again' }]));
  assert.equal(call('check', 'points', points).status, 0);
  const ended = call('end', w.artifacts, '--inputs', w.inputs);
  assert.equal(ended.status, 0, ended.out);
  assert.deepEqual(logOf(w).filter((one) => one.startsWith('run verdict')),
    [`run verdict escalate --points ${points}`]);
});

test('a lock of a cancelled run stops run locked with the line that sends the run back to the plan',
  () => {
    const w = work();
    const call = session(w);
    lockFirst(w, call);
    // The run that pushed the lock was cancelled, such as after its push failed. The pull
    // lists the SHA-256 of the approved criteria, which run locked reads for a Tests criterion.
    const file = path.join(w.store, 'index.json');
    const index = JSON.parse(read(file));
    const lock = index.artifacts.find((one) => one.type === 'acceptance-lock');
    lock.newest_version = null;
    for (const one of lock.versions) one.cancelled = true;
    const criteria = index.artifacts.find((one) => one.type === 'acceptance-criteria');
    criteria.versions[0].files = [{ filename: 'acceptance-criteria.json',
      sha256: crypto.createHash('sha256').update(CRITERIA).digest('hex') }];
    fs.writeFileSync(file, JSON.stringify(index));
    const ran = call('run', 'locked', 'ac-1', '--inputs', w.inputs);
    assert.equal(ran.status, 3, ran.out);
    assert.equal(ran.lines[0], 'Write the acceptance checks again: index.json lists no ' +
      'acceptance-lock version that counts.');
    // The second run of Verify reads no loss of Build.
    const second = call('run', 'locked', '--second-run', '--inputs', w.inputs);
    assert.ok(second.status !== 0 && !second.out.includes('Write the acceptance checks again'),
      second.out);
    // With no approved criteria, no checks were approved, so none is lost.
    criteria.approved_version = null;
    fs.writeFileSync(file, JSON.stringify(index));
    assert.equal(call('run', 'locked', 'ac-1', '--inputs', w.inputs).lines[0],
      'Pull the artifacts, then run locked again.');
  });

test('a lock whose commit the checkout lacks stops run locked, and the run goes back to the plan',
  () => {
    const w = work();
    const call = session(w);
    lockFirst(w, call);
    // The checkout of the next run lacks the commit of the lock, such as after a push failed.
    git(w.repo, w.env, 'reset', '-q', '--hard', w.start);
    assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
    assert.equal(call('resume').status, 0);
    const id = 'deliverable:d-1';
    assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
      ...stepFiles(w)).status, 0);
    writeFile(w, 'src/orders.cjs', LINES);
    const written = report(w, 'software-developer', writerReport(['src/orders.cjs'],
      'The export writes the order lines.'));
    assert.equal(call('report', 'software-developer', written).status, 0);
    const ran = call('run', 'locked', 'ac-1', '--inputs', w.inputs);
    assert.equal(ran.status, 3, ran.out);
    assert.equal(ran.lines[0], 'Write the acceptance checks again: the checkout lacks the ' +
      'commit of acceptance-lock version 1.');
    // "Lost acceptance checks": the session gives the lines of its run locked as the report of
    // the failed step, stashes its files, and records no verdict: go-back of the review reads
    // the line from the row.
    const lost = oneLine(section(WORKFLOW, 'Lost acceptance checks'));
    assert.match(lost, /`<folder>\/\.reports\/lost-checks\.md`/);
    assert.match(lost, /end as steps 2 and 3 of "A plan that must change" list/);
    const file = path.join(w.artifacts, '.reports', 'lost-checks.md');
    fs.writeFileSync(file, `${ran.lines.join('\n')}\n`);
    assert.equal(call('step', 'end', id, 'failed', '--report', file, '--attempt', DEVELOPER)
      .status, 0);
    git(w.repo, w.env, 'stash', 'push', '-q', '--include-untracked', '--', ':/', ':!/[.]qory/*');
    const row = JSON.parse(fs.readFileSync(path.join(w.artifacts, '.reports',
      'build-ledger.json'), 'utf8')).steps.at(-1);
    assert.deepEqual([row.id, row.state], [id, 'failed']);
    assert.match(row.report, /^Write the acceptance checks again: /m);
    const ended = call('end', w.artifacts, '--inputs', buildInputs(w));
    assert.equal(ended.status, 0, ended.out + ended.err);
    assert.deepEqual(logOf(w).filter((one) => one.startsWith('run verdict')), []);
  });

// brokenDraft writes a review-comments draft that is no JSON at the top of the artifact folder
// of w, so that each end check fails on it alone, with one point.
function brokenDraft(w) {
  fs.writeFileSync(path.join(w.artifacts, 'review-comments.json'), '{');
}

// endThrice runs the end check of a session three times on a draft that fails its check, and
// returns the three results. A stage never ends as failed: with an outbox folder, the third
// check stops the run with fault.json, whatever qory.workflow.judges is.
function endThrice(w, call, inputs) {
  brokenDraft(w);
  return [1, 2, 3].map(() => call('end', w.artifacts, '--inputs', inputs));
}

const stops = (w, results, inputs) => {
  assert.deepEqual(results.map((one) => one.status), [1, 1, 0]);
  assert.match(results[2].out + results[2].err, new RegExp('; check 3 of 3, so the run stops: ' +
    'wrote fault\\.json in the outbox, and the session ends with no verdict\\.'));
  assert.deepEqual(logOf(w).filter((line) => line.startsWith('run verdict')), []);
  assert.equal(fs.existsSync(path.join(w.artifacts, 'points.json')), false);
  const fault = path.join(JSON.parse(read(inputs)).qory.outbox, 'fault.json');
  assert.equal(JSON.parse(read(fault)).reason,
    "The run stopped because it couldn't finish its own checks.");
  assert.equal(JSON.parse(read(fault)).module, 'core');
};

test('an implement-plan session whose end check fails three times stops the run', () => {
  const w = work();
  const call = session(w);
  assert.equal(call('resume').status, 0);
  // The inputs of implement-plan have judges false.
  stops(w, endThrice(w, call, w.inputs), w.inputs);
});

// The qory.workflow of a review-implementation session, as qory writes it.
const REVIEW_WORKFLOW = { judges: true, name: 'review-implementation' };

test('a review-implementation session whose end check fails three times stops the run', () => {
  const w = work();
  const call = session(w);
  assert.equal(call('resume').status, 0);
  // review-implementation has no judges in its stack entry, so qory writes the default, true,
  // beside the name of the workflow.
  const inputs = path.join(fresh('in'), 'inputs.json');
  const qory = JSON.parse(read(w.inputs)).qory;
  composed.writeInputs(inputs, { qory: { ...qory, workflow: REVIEW_WORKFLOW } });
  stops(w, endThrice(w, call, inputs), inputs);
});

// The stage has reviewers both when the member is true and when it is a group role.
for (const reviewers of [true, 'reviewers']) {
  test(`a review-implementation session with qory.stage.reviewers ${JSON.stringify(reviewers)} ` +
    'stops the run at the third end check', () => {
    const w = work();
    const call = session(w);
    assert.equal(call('resume').status, 0);
    const inputs = path.join(fresh('in'), 'inputs.json');
    const qory = JSON.parse(read(w.inputs)).qory;
    composed.writeInputs(inputs, { qory: { ...qory, workflow: REVIEW_WORKFLOW,
      stage: { reviewers } } });
    stops(w, endThrice(w, call, inputs), inputs);
  });
}

// CORE_PLUGIN is a composed plugin of the module core alone, whose registry has no end check
// of a module, at <home>/claude/plugin of a harness home of a run.
const CORE_FOLDER = path.join(tmp, 'core-plugin');
fs.cpSync(path.join(CORE, 'agents'), path.join(CORE_FOLDER, 'agents'), { recursive: true });
composed.runHome(path.join(tmp, 'core-home'));
const CORE_PLUGIN = composed.pluginAt(path.join(tmp, 'core-home'), CORE_FOLDER);

// notCommitted returns the line after COMMIT_FIX and COMMIT_WHY in the output of an end check, or null.
function notCommitted(ended) {
  const lines = ended.out.split('\n');
  const at = lines.indexOf(COMMIT_FIX);
  if (at === -1) return null;
  assert.equal(lines[at + 1], COMMIT_WHY);
  return lines[at + 2];
}

test('the end check of a Build write session lists each kind of change that no commit ' +
  'contains', () => {
  const w = work();
  const sub = fresh('sub');
  git(sub, w.env, 'init', '-q');
  git(sub, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'One');
  git(w.repo, w.env, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub,
    'lib/sub');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Add lib/sub');
  const call = session(w);
  const inputs = buildInputs(w);
  // Tracked, staged, untracked and deleted files, an ignored file, a file under .qory, and a
  // new commit in the submodule.
  writeFile(w, 'src/orders.cjs', LINES);
  writeFile(w, 'src/staged.cjs', START);
  git(w.repo, w.env, 'add', 'src/staged.cjs');
  writeFile(w, 'notes/new.txt', 'new\n');
  fs.rmSync(path.join(w.repo, 'README.md'));
  writeFile(w, 'reports/junit.xml', '<testsuite/>\n');
  writeFile(w, '.qory/outbox/x.json', '{}\n');
  git(path.join(w.repo, 'lib/sub'), w.env, '-c', 'commit.gpgsign=false', 'commit', '-q',
    '--allow-empty', '-m', 'Two');
  const ended = call('end', w.artifacts, '--inputs', inputs);
  assert.equal(ended.status, 1, ended.out + ended.err);
  assert.equal(notCommitted(ended), '  Not committed: README.md, lib/sub, notes/new.txt, ' +
    'src/orders.cjs, src/staged.cjs (5 in all)');
  // A change of the files in the submodule counts as its path too.
  git(path.join(w.repo, 'lib/sub'), w.env, 'reset', '-q', '--hard', 'HEAD~1');
  writeFile(w, 'lib/sub/new.txt', 'new\n');
  git(w.repo, w.env, 'checkout', '-q', '--', 'README.md', 'src/orders.cjs');
  git(w.repo, w.env, 'rm', '-q', '--cached', 'src/staged.cjs');
  for (const file of ['src/staged.cjs', 'notes/new.txt']) fs.rmSync(path.join(w.repo, file));
  assert.equal(notCommitted(call('end', w.artifacts, '--inputs', inputs)),
    '  Not committed: lib/sub (1 in all)');
});

test('the end check lists at most 20 changes, and fewer when the line would pass 200 ' +
  'characters', () => {
  const w = work();
  const call = session(w);
  const inputs = buildInputs(w);
  const names = Array.from({ length: 21 }, (_, at) => `f${String(at + 1).padStart(2, '0')}`);
  for (const name of names) writeFile(w, name, 'x\n');
  assert.equal(notCommitted(call('end', w.artifacts, '--inputs', inputs)),
    `  Not committed: ${names.slice(0, 20).join(', ')}, … (21 in all)`);
  for (const name of names) fs.rmSync(path.join(w.repo, name));
  const long = Array.from({ length: 4 }, (_, at) => `${'d'.repeat(55)}/${at + 1}.txt`);
  for (const name of long) writeFile(w, name, 'x\n');
  const line = notCommitted(call('end', w.artifacts, '--inputs', inputs));
  assert.equal(line, `  Not committed: ${long.slice(0, 2).join(', ')}, … (4 in all)`);
});

test('the end check counts a pull-request in outputs.json, and not one left in inputs.json',
  () => {
    const w = work();
    const call = session(w);
    writeFile(w, 'notes/new.txt', 'new\n');
    assert.equal(notCommitted(call('end', w.artifacts, '--inputs', buildInputs(w))),
      '  Not committed: notes/new.txt (1 in all)');
    // qory.outputs in inputs.json, beside an empty outputs.json, marks no session that commits.
    const left = buildInputs(w, { outputs: [] });
    const data = JSON.parse(read(left));
    data.qory.outputs = [{ type: 'pull-request', required: false, schema: {} }];
    fs.writeFileSync(left, JSON.stringify(data));
    const ended = call('end', w.artifacts, '--inputs', left);
    assert.equal(ended.status, 0, ended.out + ended.err);
  });

test('the end check finds no change for a session that makes no commit, or with none left',
  () => {
    const w = work();
    const call = session(w);
    const end = (...argv) => call('end', w.artifacts, ...argv);
    // A clean checkout, and one with only an ignored file and a file under .qory.
    assert.equal(end('--inputs', buildInputs(w)).status, 0);
    writeFile(w, 'reports/junit.xml', '<testsuite/>\n');
    writeFile(w, '.qory/outbox/x.json', '{}\n');
    // A .gitignore file that ignores itself, as pytest writes it.
    writeFile(w, '.pytest_cache/.gitignore', '*\n');
    assert.equal(end('--inputs', buildInputs(w)).status, 0);
    // With an untracked file: a review, a reviewer and a hook session, a session of another
    // output, one with no output, and one with no inputs file.
    writeFile(w, 'notes/new.txt', 'new\n');
    for (const extra of [{ review: {} }, { review_session: {} }, { hook_session: {} }]) {
      const ended = end('--inputs', buildInputs(w, extra));
      assert.equal(ended.status, 0, `${JSON.stringify(extra)}: ${ended.out}`);
    }
    assert.equal(end('--inputs', buildInputs(w, { outputs: [{ type: 'verification',
      required: false, schema: {} }] })).status, 0);
    assert.equal(end('--inputs', w.inputs).status, 0);
    assert.equal(end().status, 0);
    // A stack of core alone has no end check of a module.
    const core = main(['end', w.artifacts, '--inputs', buildInputs(w)], {
      cwd: w.repo, artifacts: [w.artifacts], env: call.env, plugin: CORE_PLUGIN, qory: w.qory,
      spawn: viaSh, out: { write() {} }, err: { write() {} } });
    assert.equal(core, 0);
    // A checkout that the session cannot write, as qory mounts the checkout of a review.
    if (process.getuid?.() !== 0) {
      fs.chmodSync(w.repo, 0o555);
      try {
        assert.equal(end('--inputs', buildInputs(w)).status, 0);
      } finally {
        fs.chmodSync(w.repo, 0o755);
      }
    }
    assert.equal(notCommitted(end('--inputs', buildInputs(w))),
      '  Not committed: notes/new.txt (1 in all)');
  });

// With no outbox folder, the third failed check escalates with its points.
test('at the third end check with changes, the point says that the run left them', () => {
  const w = work();
  const call = session(w);
  const inputs = buildInputs(w, { outbox: undefined });
  // The first check fails on a draft alone, and the next two on a change.
  brokenDraft(w);
  const first = call('end', w.artifacts, '--inputs', inputs);
  assert.equal(first.status, 1);
  assert.equal(notCommitted(first), null);
  writeFile(w, 'notes/new.txt', 'new\n');
  const results = [2, 3].map(() => call('end', w.artifacts, '--inputs', inputs));
  assert.deepEqual(results.map((one) => one.status), [1, 0]);
  const points = path.join(w.artifacts, 'points.json');
  const texts = JSON.parse(read(points)).map((one) => one.text);
  assert.ok(texts.includes('The run left changes uncommitted.'), texts.join('\n'));
  assert.ok(!fs.existsSync(path.join(w.artifacts, '.reports', 'uncommitted.json')));
  const checked = call('check', 'points', points);
  assert.equal(checked.status, 0, checked.out + checked.err);
});

test('the end check lists a checkout once, whatever paths of it the session has', () => {
  const w = work();
  const call = session(w);
  const link = path.join(fresh('links'), 'repo');
  fs.symlinkSync(w.repo, link);
  const starts = [w.repo, `${w.repo}/`, path.join(w.repo, 'src'), link].map((one) => ({
    path: one, commit: w.start }));
  writeFile(w, 'notes/new.txt', 'new\n');
  const ended = call('end', w.artifacts, '--inputs', buildInputs(w, { start_commits: starts }));
  assert.equal(ended.status, 1, ended.out + ended.err);
  assert.deepEqual(ended.out.split('\n').filter(Boolean), [COMMIT_FIX, COMMIT_WHY,
    '  Not committed: notes/new.txt (1 in all)']);
});

test('the end check looks for no uncommitted work in a read target', () => {
  // Each check runs in a new work item, so that no count of failed checks ends the run.
  const ended = (entry) => {
    const w = work();
    writeFile(w, 'notes/new.txt', 'new\n');
    return session(w)('end', w.artifacts, '--inputs', buildInputs(w, {
      start_commits: [{ path: w.repo, commit: w.start, ...entry }] }));
  };
  // A read target, read_only true, is no checkout to commit in.
  const read = ended({ read_only: true });
  assert.equal(read.status, 0, read.out + read.err);
  // A write target, with read_only absent or false, and a read_only that is no boolean, are
  // checked.
  for (const entry of [{}, { read_only: false }, { read_only: 'yes' }]) {
    const got = ended(entry);
    assert.equal(got.status, 1, JSON.stringify(entry) + got.out);
    assert.deepEqual(got.out.split('\n').filter(Boolean), [COMMIT_FIX, COMMIT_WHY,
      '  Not committed: notes/new.txt (1 in all)']);
  }
});

test('the end check lists a submodule whatever its ignore setting', () => {
  for (const file of ['.gitmodules', '.git/config']) {
    const w = work();
    const sub = fresh('sub');
    git(sub, w.env, 'init', '-q');
    git(sub, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'One');
    git(w.repo, w.env, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub,
      'lib/sub');
    git(w.repo, w.env, 'config', '-f', file, 'submodule.lib/sub.ignore', 'all');
    git(w.repo, w.env, 'add', '.gitmodules');
    git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Add lib/sub');
    const call = session(w);
    const inputs = buildInputs(w);
    const line = '  Not committed: lib/sub (1 in all)';
    assert.equal(call('end', w.artifacts, '--inputs', inputs).status, 0, file);
    // An untracked file in the submodule, then a commit of it.
    writeFile(w, 'lib/sub/new.txt', 'new\n');
    assert.equal(notCommitted(call('end', w.artifacts, '--inputs', inputs)), line, file);
    git(path.join(w.repo, 'lib/sub'), w.env, 'add', '-A');
    git(path.join(w.repo, 'lib/sub'), w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m',
      'Two');
    assert.equal(notCommitted(call('end', w.artifacts, '--inputs', inputs)), line, file);
    // scope counts the new commit too, whatever the ignore setting.
    const start = git(w.repo, w.env, 'rev-parse', 'HEAD');
    const plan = call('scope', '--plan', '--inputs', buildInputs(w, { start_commits: [
      { path: w.repo, commit: start }] }));
    assert.equal(plan.status, 1, plan.out);
  }
});

test('the end check reads each checkout, hides a key in a path, and skips a folder that git ' +
  'cannot read', () => {
  const w = work();
  const other = work();
  const call = session(w);
  const starts = [w.repo, other.repo, fresh('no-checkout')].map((one) => ({ path: one,
    commit: w.start }));
  const inputs = buildInputs(w, { start_commits: starts });
  assert.equal(call('end', w.artifacts, '--inputs', inputs).status, 0);
  writeFile(other, 'notes/new.txt', 'new\n');
  assert.equal(notCommitted(call('end', w.artifacts, '--inputs', inputs)),
    '  Not committed: notes/new.txt (1 in all)');
  call.env.SHOP_TOKEN = 'example-value-1234';
  fs.rmSync(path.join(other.repo, 'notes/new.txt'));
  writeFile(w, 'notes/example-value-1234.txt', 'new\n');
  const ended = call('end', w.artifacts, '--inputs', inputs);
  assert.equal(notCommitted(ended), '  Not committed: a path with a key in its name (1 in all)');
  assert.ok(!(ended.out + ended.err).includes('example-value-1234'));
});

test('with no outbox folder, escalates with the point that the run left changes uncommitted', () => {
  const w = work();
  const call = session(w);
  // An end.json that cannot be read counts as the last check.
  fs.mkdirSync(path.join(w.artifacts, '.reports'), { recursive: true });
  fs.writeFileSync(path.join(w.artifacts, '.reports', 'end.json'), '{');
  writeFile(w, 'notes/new.txt', 'new\n');
  const ended = call('end', w.artifacts, '--inputs', buildInputs(w, { outbox: undefined }));
  assert.equal(ended.status, 0, ended.out);
  const points = path.join(w.artifacts, 'points.json');
  assert.deepEqual(JSON.parse(read(points)), [{ text: 'The run left changes uncommitted.',
    action: 'run_again' }]);
  assert.equal(call('check', 'points', points).status, 0);
});

// ---- Folders of the run -----------------------------------------------------------------------

// WEB is the name of a folder of the run that lasts: the checkout of a change request with why
// source, at .qory/change-requests/<name>. A step of a row of that folder runs there.
const WEB = 'web-12-1a2b3c4d';
const WEB_FOLDER = `.qory/change-requests/${WEB}`;
const PAGE_START = "'use strict';\nmodule.exports = { title: () => '' };\n";
const PAGE = "'use strict';\nmodule.exports = { title: () => 'Orders' };\n";
const PAGE_TEST = `'use strict';
const assert = require('node:assert');
const { title } = require('../src/page.cjs');
module.exports = [['the page has the title Orders', () => {
  assert.equal(title(), 'Orders');
}]];
`;
// TWO_FOLDERS is a plan with d-1 in the working folder and d-2 in WEB, with the commands of each.
const COMMANDS_TABLE = PLAN.slice(PLAN.indexOf('\n## Commands\n') + '\n## Commands\n'.length);
const TWO_FOLDERS = `## Summary

The export gets a header, and the page of the orders a title.

## Deliverables

| Id | Change | Criteria | Files | Check |
|---|---|---|---|---|
| d-1 | Start the export with a header line. | AC-2, "The export starts with a header line" | \
\`src/orders.cjs\`, \`tests/header.test.cjs\` | \`tests/header.test.cjs\` |
| d-2 | Give the page of the orders its title. | AC-1, "The export has one line per order" | \
\`${WEB}: src/page.cjs\`, \`${WEB}: tests/page.test.cjs\` | \`${WEB}: tests/page.test.cjs\` |

## Commands
${COMMANDS_TABLE}
## Commands in ${WEB}
${COMMANDS_TABLE}`;

// twoFolders gives w the plan TWO_FOLDERS and the checkout of WEB below its working folder, as
// qory makes it: its first commit is the branch_base of the change request, and its second,
// with docs/notes.md, the change request as a member took it in, the start commit of the run.
// inputs.json lists the folder with why source. It returns the path of the folder.
function twoFolders(w) {
  const sha = crypto.createHash('sha256').update(TWO_FOLDERS).digest('hex');
  for (const root of [w.artifacts, w.store]) {
    version(root, 'build-plan', 1, 'build-plan.md', TWO_FOLDERS);
    const index = JSON.parse(read(root, 'index.json'));
    index.artifacts.find((one) => one.type === 'build-plan').versions[0].files = [{
      filename: 'build-plan.md', sha256: sha }];
    fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index));
  }
  const folder = path.join(w.repo, WEB_FOLDER);
  const files = { 'README.md': 'The web app.\n', '.gitignore': 'reports/\n',
    'check-runner.cjs': RUNNER, 'src/page.cjs': PAGE_START };
  for (const [name, text] of Object.entries(files)) writeFile(w, `${WEB_FOLDER}/${name}`, text);
  git(folder, w.env, 'init', '-q');
  git(folder, w.env, 'add', '-A');
  git(folder, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Start');
  const base = git(folder, w.env, 'rev-parse', 'HEAD');
  const tree = git(folder, w.env, 'rev-parse', 'HEAD^{tree}');
  writeFile(w, `${WEB_FOLDER}/docs/notes.md`, 'The page shows the orders.\n');
  git(folder, w.env, 'add', '-A');
  git(folder, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Note the page');
  const data = JSON.parse(read(w.inputs));
  composed.writeInputs(w.inputs, { ...data, qory: { ...data.qory,
    start_commits: [...data.qory.start_commits,
      { path: folder, commit: git(folder, w.env, 'rev-parse', 'HEAD') }],
    change_requests: [{ name: WEB, folder: WEB_FOLDER, why: 'source',
      branch_base: { commit: base, tree }, harness_extensions: {} }] } });
  return folder;
}

// inWeb runs each git command in the checkout of WEB, as "The folder of a step" lists: with
// git -C .qory/change-requests/<name> in place of git.
const inWeb = (command) => command.replace(/^git /, `git -C ${WEB_FOLDER} `);

// webPaths writes the paths that a step of WEB changed, by the two git commands of step 2.4 of
// "A step" run in that folder, each with <name>: before it, and returns them.
function webPaths(w) {
  const commands = [...oneLine(section(WORKFLOW, 'A step'))
    .matchAll(/`(git -c core\.quotePath=false [^`]+)`/g)].map((one) => one[1]);
  assert.equal(commands.length, 2);
  const base = JSON.parse(read(w.artifacts, '.reports', 'build-ledger.json')).steps.at(-1).base;
  return commands.flatMap((command) => {
    const ran = shell(w, inWeb(command.replace('<base>', base)));
    assert.equal(ran.status, 0, ran.stderr);
    return ran.stdout.split('\n').filter(Boolean).map((one) => `${WEB}: ${one}`);
  }).sort();
}

// webChecks runs the calls after an agent of a step of WEB, each with --folder WEB but run
// locked, and returns whether none is red.
function webChecks(w, call, id, targeted) {
  const calls = [['scope', id], ['run', 'lint'], ['run', 'types'], ['run', 'build'],
    ['run', 'targeted', ...targeted]]
    .map((argv) => call(...argv, '--inputs', w.inputs, '--folder', WEB));
  for (const one of calls) assert.ok([0, 1].includes(one.status), one.out + one.err);
  return calls.every((one) => one.status === 0);
}

test('the skill runs each step in the folder of its row or of its finding\'s file', () => {
  const folder = section(WORKFLOW, 'The folder of a step');
  contains(folder, 'A Files or Check cell `<name>: <path>` is the file `<path>` of ' +
    '`.qory/change-requests/<name>`.');
  contains(folder, 'A deliverable is in the folder of its Files cell, and a fix in that of its ' +
    'finding\'s `file`, else in the working folder.');
  contains(folder, 'For a step in a folder `<name>`, give `--folder <name>` to `step begin` ' +
    'and to each `step end` of the step, to `scope`, `freeze`, `run lint`, `run types`, `run ' +
    'build` and `run targeted`. `run locked` takes none.');
  contains(folder, 'Give the developer and the debugger the line `Folder: <name> at ' +
    '.qory/change-requests/<name>`.');
  contains(folder, 'Write `<name>: ` before each path of the notes file and of step 2.4 of "A ' +
    'step", and run each git command of the step with `git -C .qory/change-requests/<name>`.');
  contains(section(WORKFLOW, 'A step'), 'with each check path of the build plan in its folder ' +
    'that is not the path of a locked check');
  contains(folder, 'run `git -C .qory/change-requests/<name> stash push --include-untracked -- ' +
    '\':/\' \':!/[.]qory/*\'`');
  contains(folder, 'give the planner the line `Folders: <name> at <folder>; <name> at ' +
    '<folder>`, one item per folder');
  contains(skill('changing-code'), 'With the line "Folder: <name> at <folder>", the step is in ' +
    'that folder: a path `<name>: <path>` of a Files cell is `<path>` in `<folder>`.');
  contains(skill('changing-code'), 'With the line "Folder: <name> at <folder>", add `--folder ' +
    '<name>` after it to each `run` but `run locked`, which runs each locked check in its own ' +
    'folder, and to `command`.');
  for (const name of ['software-developer', 'software-debugger']) {
    const text = agent(name);
    assert.doesNotMatch(text, /The check runs in/);
    contains(section(text, 'Stop conditions'), 'A file of another folder than the step\'s, ' +
      'which is that of your line "Folder:", else the working folder, is such a path: name ' +
      'its folder in `<the change>`.');
    contains(section(text, 'Stop conditions'), 'with the `file` of the finding as `<path>`. ' +
      'A `file` `<name>: <path>` of another folder keeps its name there.');
    contains(section(text, 'Expected output'), 'and a file of the folder of your line ' +
      '"Folder:" by its path `<folder>/<path>`.');
  }
});

test('a plan with rows in two folders builds both, and a fix in the folder of its finding', () => {
  const w = work();
  const folder = twoFolders(w);
  const call = session(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  // The start artifacts have the plan of both folders.
  fs.cpSync(w.artifacts, path.join(path.dirname(w.inputs), 'start-artifacts'),
    { recursive: true });
  assert.equal(call('resume').status, 0);
  const webHead = () => git(folder, w.env, 'rev-parse', 'HEAD');
  const start = webHead();
  // d-1 is in the working folder, as with one folder.
  const first = doneStep(w, call, 'deliverable:d-1', 'src/orders.cjs', HEADER,
    [['tests/header.test.cjs', HEADER_TEST]], TARGETED_2);
  assert.equal(webHead(), start);
  // d-2 is in WEB: each call has --folder, and git runs in that folder.
  const id = 'deliverable:d-2';
  const begun = call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w), '--folder', WEB);
  assert.equal(begun.status, 0, begun.out + begun.err);
  writeFile(w, `${WEB_FOLDER}/src/page.cjs`, PAGE);
  writeFile(w, `${WEB_FOLDER}/tests/page.test.cjs`, PAGE_TEST);
  // A screen file outside the Files of the step comes back as it was, in the folder of its
  // name: the commands of "A screen file with no demo" run there, by the path after the name.
  writeFile(w, `${WEB_FOLDER}/app/orders/page.tsx`, 'export default function O() {}\n');
  assert.deepEqual(webPaths(w), [`${WEB}: app/orders/page.tsx`, `${WEB}: src/page.cjs`,
    `${WEB}: tests/page.test.cjs`]);
  // screens <id> judges the paths of WEB by the Files of d-2 in WEB: the page is outside them,
  // and src/page.cjs, which the Files list as WEB: src/page.cjs, is inside.
  const screens = screensOf(w, call);
  const listed = path.join(w.artifacts, '.notes', 'step-files.txt');
  fs.mkdirSync(path.dirname(listed), { recursive: true });
  const judged = (paths) => {
    fs.writeFileSync(listed, paths.map((one) => `${one}\n`).join(''));
    return screens(listed, id);
  };
  const found = judged(webPaths(w));
  assert.equal(found.status, 0, found.lines.join('\n'));
  assert.deepEqual(found.lines.filter((one) => one.startsWith('needs a demo')),
    [screenLine(`${WEB}: app/orders/page.tsx`)]);
  assert.equal(read(w.artifacts, '.reports', 'outside-files.md'), 'Blocked: needs a file that ' +
    `the plan does not list: ${WEB}: app/orders/page.tsx\n`);
  const row = JSON.parse(read(w.artifacts, '.reports', 'build-ledger.json')).steps.at(-1);
  assert.deepEqual([row.id, row.folder, row.base], [id, WEB, start]);
  const line = found.lines[0];
  const file = line.slice(line.indexOf(`${WEB}: `) + WEB.length + 2);
  restoreCall(call, WEB_FOLDER, row.base, file);
  assert.equal(fs.existsSync(path.join(folder, 'app/orders/page.tsx')), false);
  assert.deepEqual(webPaths(w), [`${WEB}: src/page.cjs`, `${WEB}: tests/page.test.cjs`]);
  assert.equal(judged(webPaths(w)).status, 0);
  // The working folder has no file of the step, so its git commands list none.
  assert.equal(shell(w, 'git -c core.quotePath=false ls-files --others --exclude-standard -- ' +
    "':!/[.]qory' ':!/[.]qory/*'").stdout, '');
  const written = report(w, 'software-developer', writerReport([`${WEB_FOLDER}/src/page.cjs`,
    `${WEB_FOLDER}/tests/page.test.cjs`], 'The page has its title.'));
  assert.equal(call('report', 'software-developer', written).status, 0);
  // The check of the folder runs only with --folder: the working folder has no such file.
  assert.notEqual(call('run', 'targeted', 'tests/page.test.cjs', '--inputs', w.inputs).status,
    0);
  assert.ok(webChecks(w, call, id, ['tests/page.test.cjs']));
  const frozen = call('freeze', id, '--inputs', w.inputs, '--folder', WEB);
  assert.equal(frozen.status, 0, frozen.out + frozen.err);
  const built = webHead();
  assert.notEqual(built, start);
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD'), first);
  assert.equal(call('step', 'end', id, 'done', '--report', written, '--attempt', DEVELOPER,
    '--folder', WEB).status, 0);
  // A finding on a file of WEB is fixed in WEB, in the Files of the rows of WEB, and no other
  // file of WEB.
  const findings = path.join(path.dirname(w.inputs), 'open-findings.json');
  fs.writeFileSync(findings, JSON.stringify({ round: 2, findings: [{ id: 'f1', stage: 'review',
    source: { kind: 'reviewer', name: 'code-reviewer' }, severity: 'blocking', state: 'open',
    quote: "title: () => 'Orders'", problem: 'The notes do not name the title.',
    fix: 'Name the title in the notes.', proof: 'docs/notes.md:1',
    point: 'The page title is not noted.', file: `${WEB}: src/page.cjs`, line: 2,
    disputed: false, replies: [] }] }));
  const open = openIn(w, call, findings);
  assert.equal(open.status, 0, open.out + open.err);
  assert.equal(open.lines[0], `Fix first: f1 (blocking, from code-reviewer, ${WEB}: ` +
    'src/page.cjs:2): The page title is not noted.');
  const fix = 'fix:f1';
  assert.equal(call('step', 'begin', fix, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w), findings, '--folder', WEB).status, 0);
  writeFile(w, `${WEB_FOLDER}/src/page.cjs`, `${PAGE}// The page is titled Orders.\n`);
  writeFile(w, `${WEB_FOLDER}/README.md`, 'The web app, with a title.\n');
  assert.equal(call('scope', fix, '--inputs', w.inputs, '--folder', WEB).status, 0);
  git(folder, w.env, 'checkout', '-q', '--', 'README.md');
  const fixed = report(w, 'software-developer', writerReport([`${WEB_FOLDER}/src/page.cjs`],
    'The page notes its title.\nReply: fixed: The page notes its title.'));
  assert.equal(call('report', 'software-developer', fixed).status, 0);
  // The check paths of the fix are those of the rows of WEB.
  assert.ok(webChecks(w, call, fix, ['tests/page.test.cjs']));
  assert.equal(call('freeze', fix, '--inputs', w.inputs, '--folder', WEB).status, 0);
  assert.equal(call('step', 'end', fix, 'done', '--report', fixed, '--attempt', DEVELOPER,
    '--folder', WEB).status, 0);
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD'), first);
  assert.equal(git(folder, w.env, 'rev-parse', 'HEAD^'), built);
  const rows = newest(w, 'build-ledger', 'build-ledger.json').steps;
  assert.deepEqual(rows.map((one) => [one.id, one.state, one.folder || '.']), [
    ['deliverable:d-1', 'done', '.'], [id, 'done', WEB], [fix, 'done', WEB]]);
  // The build report and the end check read the commits of both folders.
  // The build report and pull-request.json cover both folders: the commits of WEB are its own
  // list of steps, with its name, and the report names the head and the steps of WEB.
  const sent = submit(w, call);
  const fixedAt = webHead();
  assert.deepEqual(JSON.parse(read(sent.handoff)).steps, [
    { commit: first, step: 'deliverable:d-1' },
    { commit: built, step: id, folder: WEB }, { commit: fixedAt, step: fix, folder: WEB }]);
  const text = read(sent.report);
  assert.match(text, /^## Summary\n\n\*\*\d+ of \d+ steps\*\* done\. /);
  assert.ok(text.includes('\n- **Review rounds**: 2\n'), text);
  assert.ok(text.includes('\n| Step | Folder | Pass | Kind | State | Commit | Role | Tier | ' +
    'Model |\n'), text);
  // The working folder's cell is empty.
  assert.ok(text.includes(`\n| deliverable:d-1 |  | 1 | deliverable | done | ${first} |`), text);
  assert.ok(text.includes(`\n| ${id} | ${WEB} | 1 | deliverable | done | ${built} |`), text);
  // The end hook gives end the inputs.json of the harness home, which has no
  // open-findings.json beside it: end reads that of the run's inputs folder, as report-build did.
  const ended = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ended.status, 0, ended.out + ended.err);
});

test('a finding in the folder of a change request of this run only goes to a member', () => {
  const named = oneLine(section(WORKFLOW, 'A finding in a folder of this run only'));
  contains(named, 'in place of "A step":');
  const file = fileIn(named);
  contains(named, `Start no agent. Write to \`<folder>/${file}\`, with Write or, on Codex, ` +
    '`apply_patch`, the one line `Blocked: <text>`, and run `step end <id> failed --report ' +
    `<folder>/${file}\`, with no \`--attempt\`.`);
  contains(named, 'For a `blocking` finding, do no later step, do "The submission", and end as ' +
    '"Points" of `running-a-workflow` lists, with `escalate` and one `run_again` point.');
  const text = /`<text>` is "([^"]+)"/.exec(named)[1];
  const fix = /its `fix` is "([^"]+)"/.exec(named)[1];
  assert.deepEqual([text, fix], ['Build can\'t fix <file>: this run can only read its change ' +
    'request.', 'Fix it in that change request.']);
  const name = 'docs-2b3c4d5e';
  const w = work();
  const data = JSON.parse(read(w.inputs));
  composed.writeInputs(w.inputs, { ...data, qory: { ...data.qory, change_requests: [{ name,
    folder: `.qory/change-requests/${name}`, why: 'named', harness_extensions: {} }] } });
  const call = session(w);
  assert.equal(call('resume').status, 0);
  const findings = path.join(path.dirname(w.inputs), 'open-findings.json');
  fs.writeFileSync(findings, JSON.stringify({ round: 2, findings: [{ id: 'f1', stage: 'review',
    source: { kind: 'reviewer', name: 'code-reviewer' }, severity: 'blocking', state: 'open',
    quote: 'Orders', problem: 'The guide names no export.', fix: 'Name the export.',
    proof: 'guide.md:1', point: 'The guide names no export.', file: `${name}: guide.md`,
    line: 1, disputed: false, replies: [] }] }));
  const id = 'fix:f1';
  assert.equal(call('step', 'begin', id, 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w), findings).status, 0);
  const reason = text.replace('<file>', `${name}: guide.md`);
  const blocked = writeNamed(w, file, `Blocked: ${reason}\n`);
  const ended = call('step', 'end', id, 'failed', '--report', blocked);
  assert.equal(ended.status, 0, ended.out + ended.err);
  const row = newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1);
  assert.deepEqual([row.id, row.state, row.attempts, row.report],
    [id, 'failed', [], `Blocked: ${reason}\n`]);
  // The point passes the check of points, so the member reads the text and its fix.
  const points = path.join(w.artifacts, 'points.json');
  fs.writeFileSync(points, JSON.stringify([{ text: reason, fix, action: 'run_again' }]));
  const checked = call('check', 'points', points);
  assert.equal(checked.status, 0, checked.out + checked.err);
});

// ---- A work item with no acceptance criteria ------------------------------------------------

// described makes w a work item that was taken in from a change request and skipped Shape: the
// index lists a change description, a feedback with a fix and the build plan, whose Criteria
// cells are none. With criteria, it also keeps the criteria. With empty, the build plan has no
// deliverable and the feedback no fix.
function described(w, criteria = false, empty = false) {
  const none = PLAN.replace(/AC-\d, "[^"]*"/g, 'none');
  const plan = empty ? none.replace(/^\| d-.*\n/gm, '') : none;
  const keep = ['build-plan', ...(criteria ? ['acceptance-criteria'] : [])];
  const point = { id: 'p1', source: 'cm_0123456789abcdef', quote: 'End with an empty line.',
    sort: 'fix', change: 'End the export with an empty line.' };
  const feedback = JSON.stringify({ sources: [{ kind: 'comment', id: point.source, at: T,
    by: 'Sam Example', text: point.quote }], points: empty ? [] : [point] });
  for (const root of [w.artifacts, w.store]) {
    const file = path.join(root, 'index.json');
    const index = JSON.parse(read(file));
    index.artifacts = index.artifacts.filter((one) => keep.includes(one.type));
    index.artifacts.find((one) => one.type === 'build-plan').versions[0].files[0].sha256 =
      crypto.createHash('sha256').update(plan).digest('hex');
    index.artifacts.push(entry('change-description', 1), entry('feedback', 1));
    index.artifacts.at(-2).versions[0].writer = { kind: 'apiary' };
    fs.writeFileSync(file, JSON.stringify(index));
    version(root, 'build-plan', 1, 'build-plan.md', plan);
    version(root, 'change-description', 1, 'change-description.md', '# Export the orders\n');
    version(root, 'feedback', 1, 'feedback.json', feedback);
    for (const type of ['demo-scenarios', ...(criteria ? [] : ['acceptance-criteria'])]) {
      fs.renameSync(path.join(root, type), path.join(fresh('off'), type));
    }
  }
}

// reported does "The submission" of the skill for a work item from a change request: no agent
// writes a text, and report-build writes build-report.md alone, with no file in the outbox,
// also not one of an earlier run. Its check, its push and the end check pass. It returns the
// report.
function reported(w, call) {
  const handoff = path.join(call.outbox, 'pull-request', 'pull-request.json');
  fs.mkdirSync(path.dirname(handoff), { recursive: true });
  fs.writeFileSync(handoff, '{}');
  const built = call('report-build', '--inputs', w.inputs);
  assert.equal(built.status, 0, built.out + built.err);
  assert.equal(fs.existsSync(handoff), false);
  assert.equal(fs.existsSync(path.join(w.artifacts, '.reports', 'submission.md')), false);
  const file = path.join(w.artifacts, 'build-report.md');
  const checked = call('check', 'build-report', '--inputs', w.inputs, file);
  assert.equal(checked.status, 0, checked.out + checked.err);
  const pushed = qory(w, call, 'artifact', 'push', 'build-report', file);
  assert.equal(pushed.status, 0, pushed.out + pushed.err);
  const ended = call('end', w.artifacts, '--inputs', withOutput(w));
  assert.equal(ended.status, 0, ended.out + ended.err);
  return read(file);
}

const NO_CHECKS = '## Checks\n\nNo acceptance checks: the work item has no acceptance ' +
  'criteria.\n\n## Counts\n';

test('a session on a work item with no acceptance criteria builds its steps and a fix point, ' +
  'and its report says that it has no acceptance checks', () => {
  const w = work();
  described(w);
  const call = session(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  const points = call('feedback', 'points');
  assert.equal(points.status, 0, points.out);
  assert.equal(points.lines[0], 'Fix first: p1: End the export with an empty line.');
  // The steps of the two deliverables, then the point, whose files the plan lists.
  const commits = [
    doneStep(w, call, 'deliverable:d-1', 'src/orders.cjs', LINES, [], []),
    doneStep(w, call, 'deliverable:d-2', 'src/orders.cjs', HEADER,
      [['tests/header.test.cjs', HEADER_TEST]], TARGETED_2),
    doneStep(w, call, 'fix:p1', 'src/orders.cjs', `${HEADER}// The end.\n`, [], TARGETED_2,
      'Reply: fixed: the export ends with an empty line.\n\nLeft out: none')];
  assert.equal(new Set(commits).size, 3);
  // Nothing covers a path that no Files cell lists, as for any work item.
  assert.equal(call('step', 'begin', 'fix:f1', 'implement-plan', '--inputs', w.inputs,
    ...stepFiles(w)).status, 0);
  writeFile(w, 'src/other.cjs', LINES);
  assert.equal(call('scope', 'fix:f1', '--inputs', w.inputs).status, 0);
  fs.rmSync(path.join(w.repo, 'src/other.cjs'));
  assert.equal(call('step', 'end', 'fix:f1', 'failed', '--attempt', DEVELOPER).status, 0);
  const text = reported(w, call);
  assert.ok(text.includes(NO_CHECKS), text);
});

test('a session on a build plan with no deliverable writes its report, and the review finds ' +
  'nothing that it did not build', () => {
  const w = work();
  described(w, false, true);
  // The ledger has the step of plan-implementation.
  const ledger = JSON.stringify({ steps: [{ id: 'plan', pass: 1, kind: 'plan',
    workflow: 'plan-implementation', inputs: 'a'.repeat(64), state: 'done', base: w.start,
    commit: w.start, attempts: [], replays: 0, started_at: T, ended_at: T }],
  escalations: [] });
  for (const root of [w.artifacts, w.store]) {
    version(root, 'build-ledger', 1, 'build-ledger.json', ledger);
    listVersion(path.join(root, 'index.json'), 'build-ledger', 1, 'run-0',
      path.join(root, 'build-ledger/main/v1/build-ledger.json'));
  }
  const call = session(w);
  assert.equal(qory(w, call, 'artifact', 'pull').status, 0);
  assert.equal(call('resume').status, 0);
  const points = call('feedback', 'points');
  assert.ok(!points.out.includes('Fix first:'), points.out);
  const demo = call('demo', 'check', '--inputs', w.inputs);
  assert.equal(demo.status, 0, demo.out);
  const text = reported(w, call);
  assert.ok(text.includes(NO_CHECKS), text);
  // The session of review-implementation after it reads a ledger with no step of this one.
  const data = JSON.parse(read(w.inputs));
  data.qory.review_session = { commit: w.start };
  fs.writeFileSync(w.inputs, JSON.stringify(data));
  const review = session(w, call, '2');
  for (const verb of ['built', 'go-back']) {
    const got = review(verb, '--inputs', w.inputs);
    assert.equal(got.status, 0, got.out + got.err);
  }
  contains(section(WORKFLOW, 'The submission'), 'when this session ran no `step end <id> ' +
    'done`, unless the build plan has no deliverable.');
  contains(section(WORKFLOW, 'The end'), 'or, with no deliverable, "The change already does ' +
    'what was asked."');
});

test('the report of a work item with criteria and no lock says None, also with a change ' +
  'description', () => {
  const w = work();
  described(w, true);
  const call = session(w);
  assert.equal(call('resume').status, 0);
  doneStep(w, call, 'deliverable:d-1', 'src/orders.cjs', LINES, [], []);
  const text = reported(w, call);
  assert.ok(text.includes('## Checks\n\nNo acceptance check.\n\n## Counts\n'), text);
});

test('the skill starts no submission writer for a work item from a change request', () => {
  contains(section(WORKFLOW, 'The submission'), 'With a `change-description` in `index.json`, ' +
    'skip step 1: the change request is the record, and `report-build` writes ' +
    '`build-report.md` alone.');
});

test('the session gives the writers the change description of a work item with no acceptance ' +
  'criteria', () => {
  contains(WORKFLOW, 'For "A work item with no acceptance criteria" of ' +
    '`running-a-software-workflow`, give its lines to the developer, the debugger, the planner ' +
    'and the plan reviewer.');
  contains(section(skill('changing-code'), 'The step'), 'With `none` in Criteria, the ' +
    'outcome is its Change cell, as the person\'s words ask, such as the description and the ' +
    '`fix` points; keep the rest of the change request\'s code.');
});

// ---- The demos of the final code ------------------------------------------------------------

test('the demos that ran before the last change of the code play again, and none ends the run',
  () => {
    // Catches: a fix that breaks an older demo, which Verify is the first to see, and a Build
    // that ends with nothing submitted because a demo script has no correction left.
    const demos = section(WORKFLOW, 'The demos of the final code');
    inOrder(demos, 'No demo ends the run here: Verify films each demo.',
      '1. Take the last step `deliverable:` or `fix:` that this session ended done with a ' +
        'change of the code. With none, end this section.',
      'of which this session ran no `demo run` after that step.',
      '2. Copy the pushed script with the largest `<N>`',
      'run `<skill folder>/checks.cjs demo run <id> --inputs <inputs>`, alone in its call',
      // Catches: a demo that played before the app stopped, and that nobody looks at or names.
      'With another exit than 0, play no other demo. For this one and each that you did not ' +
        'play, write `The demo "<title>" did not run: `',
      // Catches: a script that plays to its end while the frames do not show the result.
      '3. Then do "The frames of a demo" for each that printed its frames',
      'cannot start, fails or ends `blocked`, write `Nobody looked at the demo "<title>": `',
      '4. Repair each demo that fails, once',
      'do "A defect that a demo shows" from step 3 on, for the `<d>` that its step 2 names.',
      // Catches: a built deliverable that a repair of its demo ends as failed, so that the
      // review finds it not built and the work never reaches Verify.
      '`<d>` was built before, and stays built: take the attempt as green, with the demo not ' +
        'repaired, when only that demo is red after the third attempt or a `blocked` report.',
      // Catches: code that no check saw and that goes on to Verify.
      'When a blocked agent changed a file, run the checks of the attempt first.',
      // Catches: a repair that breaks the start of the app and that no developer gets again.
      'A demo that does not run is red.', 'Run `freeze` only when the checkout has a change.',
      'Otherwise, load the skill that `demo surface` names',
      // Catches: a defect that stays open in the ledger, so that resume takes a built
      // deliverable as not built.
      'write no line `Repair:`, and give the author\'s last report as `--report`.',
      // Catches: an author who starts for a script with no correction left.
      'With 2 done corrections `script:<id>#<k>` whose `run` is this run', 'the script has no correction left: start no author.',
      'Give each `step end <step> failed` of a script here `--report ' +
        '<folder>/.reports/<id>-replay.md`, a file with the one line `Replay: the pushed ' +
        'script stays.`',
      'or a step of the skill would end or stop the run, run that `step end`',
      'copy the pushed script to `<folder>/.demo/<id>.json` again', 'go on with the next.',
      // Catches: demos that play and get repaired with no end.
      '5. When step 4 changed the code, do steps 1 to 3 once more. Then repair nothing');
  });

// ---- The pictures of the changed pages ------------------------------------------------------

test('the skill takes the pictures before the submission, and no exit of a call ends the run', () => {
  const pictures = section(WORKFLOW, 'Pictures');
  inOrder(pictures, 'No exit of a call of this section ends the run.',
    'Run `<skill folder>/checks.cjs film pages --due --inputs <inputs>`.',
    'With 0 and no line that starts with "Picture due:", end this section.',
    'write each of its lines that starts with "No picture of" or "No page known for" in your ' +
      'output. When its last line starts with "Pages: none", end this section.',
    'Run `<skill folder>/checks.cjs film pages <path>... --inputs <inputs>` with each path or name of ' +
      'that last line',
    'With any exit, write any line that starts with "Could not restore" in your output.',
    'also write "No picture of <the paths>: " and its first line, and end this section.',
    'Run each line `Push: <arguments>` that step 2 printed as `<qory> <arguments>`.',
    'With 4, or after a third failure, remove the files of that line',
    'When the last line of step 2 is `Still due: \'<path>\'...`, do steps 2 to 4 with those paths.',
    // One start of the developer corrects the files of all pages, each once.
    'When lines "No picture of <name>: <why>" of step 2 have a name, not a path, do this once: ' +
      'start the developer with all these lines, for no step and no attempt, and do steps 2 to 4 ' +
      'with their names.',
    // A refused push leaves the older pictures of the pages in place.
    'When each push of step 3 exited with 0, run each line `Withdraw: <arguments>` of the last ' +
      'call of step 2',
    'write "The run could not withdraw older pictures: "');
  contains(section(WORKFLOW, 'Failures'), 'an exit of the checks script with 3 or 4, or with 2 ' +
    'also on the second try that "Failures" of `running-a-workflow` lists, but in ' +
    '"The demos of the final code" and "Pictures", end the run');
  // The developer lists the pages in each step, not only on the fast track.
  contains(agent('software-developer'), 'In every step whose change shows on a screen, list its ' +
    'pages in the line "Pages:" of your report');
  inOrder(section(agent('software-developer'), 'The pages of the change'),
    'A page by its address path, also with a query',
    'A token is only a test value that the project\'s own tests use, never a real one.',
    'When the address alone does not show the change, a page by a name in plain words',
    'at most 80 characters, with only letters, digits, spaces and commas.',
    'Only for such a file, run `demo surface`',
    'When neither works, a line `No picture: <the page>: <why, in plain words>`.',
    'write or correct only the files of those pages, and keep their names.');
});

// The runner of film pages: it starts no app and no browser, and writes a small file for each
// picture. As an app may do, it writes a new dev.log and changes README.md. With the file
// down beside it, the app does not start. The pictures of the page /large have 12 MiB in all. A
// page of a file with an action on #broken fails.
// With LIMIT in its environment, the time of the call has room for that many pages.
const PAGES_RUNNER = path.join(tmp, 'pages-runner.cjs');
const DOWN = path.join(tmp, 'down');
const MIB = 1024 * 1024;
fs.writeFileSync(PAGES_RUNNER, `const fs = require('fs');
const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
const save = (result) => fs.writeFileSync(spec.resultFile, JSON.stringify({ signIns: [],
  ...result }), { flag: 'wx' });
if (!spec.serve) {
  save({ app: { started: false, ran: false, why: null }, part: 'the browser' });
} else {
  fs.writeFileSync(spec.serve.cwd + '/dev.log', 'started');
  fs.appendFileSync(spec.serve.cwd + '/README.md', 'Served.');
  if (fs.existsSync('${DOWN}')) {
    save({ app: { started: false, ran: true, why: 'it ended with code 1' }, runs: [],
      part: 'the app' });
  } else {
    const runs = spec.runs.map(({ capture, steps }) => {
    const reached = Math.min(Number(process.env.LIMIT || steps.length), steps.length);
    const files = steps.slice(0, reached).flatMap((step, at) => capture.widths.map((width, place) => {
      const file = 'pages-' + (at + 1) + '-' + width + '.png';
      const large = JSON.stringify(step).includes('/large');
      fs.writeFileSync(capture.dir + '/' + file, large ? Buffer.alloc((3 + place) * ${MIB}) : 'png');
      return file;
    }));
    const refused = JSON.stringify(steps).includes('#broken')
      ? [{ step: 1, why: 'action 1 (click #broken) failed: no element', action: 'click' }] : [];
    return { ok: true, step: null, why: null, outside: null,
      capture: { kind: 'pages', files, refused, reached } };
    });
    save({ app: { started: true, ran: true, why: null }, unfinished: null, runs });
  }
}
`);

// screenWork returns a work item whose build plan has views/ in the Files of d-1 and d-2, whose demo
// script of scenario-1 opens each page of opens, and whose harness home has the roles.json of
// the two screen reviewers, with their paths, and of a reviewer of another module.
function screenWork(opens = []) {
  const w = work();
  const plan = PLAN.replace('`src/orders.cjs`, `tests/` |', '`src/orders.cjs`, `tests/`, `views/` |')
    .replace('`tests/header.test.cjs` | `', '`tests/header.test.cjs`, `views/` | `');
  const script = JSON.stringify({ scenario: 'scenario-1', title: 'Export the orders',
    evidence: 'pictures', source: { version: 2 }, setup: [], steps: [{ step: 1,
      title: 'Export the orders.', expected: 'The export has one line per order.',
      actions: [{ do: 'click', target: 'text=Export' },
        ...opens.map((url) => ({ do: 'open', url }))] }] });
  const start = JSON.parse(read(w.inputs)).qory.start_artifacts;
  for (const root of [w.artifacts, w.store, start]) {
    version(root, 'build-plan', 1, 'build-plan.md', plan);
    version(root, 'demo-script', 1, 'scenario-1.json', script, 'scenario-1');
    const index = JSON.parse(read(root, 'index.json'));
    index.artifacts = index.artifacts.filter((one) => one.name !== 'scenario-2');
    index.artifacts.find((one) => one.type === 'build-plan').versions[0].files = [{
      filename: 'build-plan.md', sha256: crypto.createHash('sha256').update(plan).digest('hex') }];
    fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index));
  }
  const row = (name, from, paths) => ({ role: 'agents/reviewers', agent: name, from, group: true,
    paths });
  w.roles = { roles: [row('data-reviewer', 'provides software-factory', ['**/*.cjs']),
    ...['interface-reviewer', 'accessibility-reviewer'].map((name) =>
      row(name, 'provides browser-screens', JSON.parse(/\npaths: (\[[\s\S]*?\])\n/
        .exec(read(MODULES, 'browser-screens/agents', `${name}.md`))[1].replace(/,\s*\]$/, ']'))))] };
  w.preflight = { runner: PAGES_RUNNER, browsers: [process.execPath] };
  return w;
}

// screenStep builds d-2 of w with the files of more, whose report has pages in its line Pages:.
// Then the build plan gets a serve row and an App address: with them, run targeted would start
// an app.
function screenStep(w, call, more, pages) {
  assert.equal(call('resume').status, 0);
  doneStep(w, call, 'deliverable:d-2', 'src/orders.cjs', HEADER,
    [['tests/header.test.cjs', HEADER_TEST], ...more], TARGETED_2,
    `Pages: ${pages}\n\nLeft out: none`);
  const file = path.join(JSON.parse(read(w.inputs)).qory.start_artifacts,
    'build-plan/main/v1/build-plan.md');
  fs.writeFileSync(file, read(file)
    .replace('in two changes.\n', 'in two changes.\n\nApp address: `http://127.0.0.1:41111/`\n')
    .replace('| full |', '| serve | `node app.cjs` | none | none | none | none | found: ' +
      '`app.cjs:1` |\n| full |'));
}

const VIEW = [['views/orders.html', '<h1>Orders</h1>\n']];
const duePages = (w, call) => {
  const got = call('film', 'pages', '--due', '--inputs', w.inputs);
  assert.equal(got.status, 0, got.out + got.err);
  return got.lines;
};
// filmPages runs film pages for paths and does steps 3 to 5 of "Pictures" with what it printed. It
// returns its lines without those of the pushes, and the exit of each push and withdrawal by name.
function filmPages(w, call, ...paths) {
  const film = call('film', 'pages', ...paths, '--inputs', w.inputs);
  assert.equal(film.status, 0, film.out + film.err);
  const run = (word) => film.lines.filter((line) => line.startsWith(`${word}: `)).map((line) => {
    const words = childProcess.execFileSync('/bin/sh', ['-c', `printf '%s\\0' ${line
      .slice(word.length + 2)}`], { encoding: 'utf8' }).split('\0').slice(0, -1);
    const { status } = qory(w, call, ...words);
    if (status !== 0) for (const file of words.slice(7)) fs.rmSync(file);
    return [words[4], status];
  });
  const pushed = run('Push');
  const withdrawn = pushed.every(([, status]) => status === 0) ? run('Withdraw') : [];
  return { lines: film.lines.filter((line) => !/^(?:Push|Withdraw|Restored)\b/.test(line)), pushed,
    withdrawn };
}
// DUE is the last line of film pages --due with paths.
const DUE = (...paths) => `Pages: ${paths.map((one) => `'${one}'`).join(' ')}`;
const TOOK = (pages) => `Took ${3 * pages} pictures of ${pages} page${pages === 1 ? '' : 's'} in ` +
  '.film/pages/ at 360, 768, 1280 px.';
const NO_SCREEN = 'Pages: none: no screen file among the changed files.';
const PICTURED = 'Pages: none: the stage has the pictures of the change.';

test('film pages --due on the standard track: a change to a screen gets its pictures once', () => {
  const w = screenWork();
  const call = session(w);
  screenStep(w, call, VIEW, '/orders');
  assert.deepEqual(duePages(w, call), ['Picture due: 1 changed screen file.', DUE('/orders')]);
  // What the app writes in the checkout is put back, a new file too: "The end" commits all.
  const film = call('film', 'pages', '/orders', '--inputs', w.inputs);
  assert.equal(film.status, 0, film.out + film.err);
  assert.deepEqual(film.lines.slice(0, 2), ['Restored 2 paths that the app changed: ' +
    '"README.md", "dev.log".', TOOK(1)]);
  assert.equal(git(w.repo, w.env, 'status', '--porcelain'), '');
  assert.deepEqual(filmPages(w, call, '/orders').pushed, [['page-orders', 0]]);
  assert.deepEqual(duePages(w, call), [PICTURED]);
  // A later run, which starts at the pushed commit, takes new pictures after any new commit, as
  // a text or a data file can change a page too.
  const data = JSON.parse(read(w.inputs));
  composed.writeInputs(w.inputs, { ...data, qory: { ...data.qory, start_commits: [{
    path: w.repo, commit: git(w.repo, w.env, 'rev-parse', 'HEAD') }] } });
  const later = session(w);
  assert.equal(later('resume').status, 0);
  assert.deepEqual(duePages(w, later), [PICTURED]);
  doneStep(w, later, 'deliverable:d-1', 'src/orders.cjs', LINES, [], []);
  assert.equal(duePages(w, later).at(-1), DUE('/orders'));
  assert.deepEqual(filmPages(w, later, '/orders').pushed, [['page-orders', 0]]);
  assert.deepEqual(duePages(w, later), [PICTURED]);
  // With the pictures withdrawn, the stage has none.
  assert.equal(qory(w, later, 'artifact', 'push', 'screenshot', '--name', 'page-orders',
    '--withdraw').status, 0);
  assert.equal(duePages(w, later).at(-1), DUE('/orders'));
});

test('film pages --due on the standard track: a fix in the second session of one run gets ' +
  'new pictures', () => {
  const w = screenWork();
  const call = session(w);
  screenStep(w, call, VIEW, '/orders');
  assert.deepEqual(filmPages(w, call, '/orders').pushed, [['page-orders', 0]]);
  // The second round of Build and its review is session 2 of the same run.
  const second = session(w, call, '2');
  assert.equal(second('resume').status, 0);
  assert.deepEqual(duePages(w, second), [PICTURED]);
  doneStep(w, second, 'deliverable:d-1', 'src/orders.cjs', LINES,
    [['views/orders.html', '<h1>All orders</h1>\n']], []);
  // The report of the first session has the page of the file.
  assert.deepEqual(duePages(w, second), ['Picture due: 1 changed screen file.',
    DUE('/orders')]);
});

test('film pages --due on the standard track: the commit of the first step that a member\'s ' +
  'session took out', () => {
  // Catches: a screen that the commit of an earlier run changed and the rewrite kept, left out
  // of the change, and a next session on another computer, whose git lacks that commit, stopped.
  const w = screenWork();
  const base = git(w.repo, w.env, 'rev-parse', 'HEAD');
  const commit = (files) => {
    for (const [name, text] of files) writeFile(w, name, text);
    git(w.repo, w.env, 'add', '-A');
    git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Changes');
    return git(w.repo, w.env, 'rev-parse', 'HEAD');
  };
  const gone = commit([...VIEW, ['notes.txt', 'A file outside the plan.\n']]);
  // next is the inputs of a session that starts at commit, on the computer of a member.
  const next = (at) => {
    const data = JSON.parse(read(w.inputs));
    composed.writeInputs(w.inputs, { ...data, qory: { ...data.qory, session: 1,
      repositories: ['example-org/shop'], start_commits: [{ path: w.repo, commit: at }],
      branch_base: { commit: base, tree: git(w.repo, w.env, 'rev-parse', `${base}^{tree}`) } } });
  };
  next(gone);
  const call = session(w);
  screenStep(w, call, [], '/orders');
  const rows = JSON.parse(read(w.artifacts, 'build-ledger.json')).steps;
  assert.equal(rows[0].base, gone);
  git(w.repo, w.env, 'reset', '-q', '--hard', base);
  const kept = commit([...VIEW, ['src/orders.cjs', HEADER]]);
  assert.equal(duePages(w, call)[0], 'Picture due: 1 changed screen file.');
  // The next session finds the row in the stored ledger, and a git without its base.
  next(kept);
  const later = session(w);
  assert.equal(later('resume').status, 0);
  git(w.repo, w.env, 'reflog', 'expire', '--expire=now', '--all');
  git(w.repo, w.env, 'gc', '-q', '--prune=now');
  assert.notEqual(childProcess.spawnSync('git', ['-C', w.repo, 'cat-file', '-e', gone]).status, 0);
  // The screen changed before this session began, so the change counts from the branch base.
  assert.equal(duePages(w, later)[0], 'Picture due: 1 changed screen file.');
  // A new screen of this session counts too.
  commit([['views/items.html', '<h1>Items</h1>\n']]);
  assert.equal(duePages(w, later)[0], 'Picture due: 2 changed screen files.');
});

// storeReport stores text as version 1 of the build report of the stage of w.
function storeReport(w, call, text) {
  version(w.store, 'build-report', 1, 'build-report.md', text);
  listVersion(path.join(w.store, 'index.json'), 'build-report', 1, call.run,
    path.join(w.store, 'build-report/main/v1/build-report.md'));
}

test('a page of a file gets its pictures under its name, and one with no picture is named', () => {
  const w = screenWork(['/orders']);
  const call = session(w);
  screenStep(w, call, VIEW, '"The cart with two products", /cart?t=test, "The menu"\n' +
    'No picture: The download page: only the link in the mail opens it\nNo picture: The menu: no');
  const names = ['/cart?t=test', 'The cart with two products', 'The menu', '/orders'];
  assert.deepEqual(duePages(w, call), ['Picture due: 1 changed screen file.', DUE(...names)]);
  const file = (name, target) => {
    fs.mkdirSync(path.join(w.artifacts, '.demo', 'pages'), { recursive: true });
    fs.writeFileSync(path.join(w.artifacts, '.demo', 'pages', `${name}.json`), JSON.stringify({
      address: '/shop', setup: [{ do: 'click', target }] }));
  };
  file('The cart with two products', '#add');
  file('The menu', '#broken');
  const got = filmPages(w, call, ...names);
  assert.deepEqual(got.lines, ['No picture of The menu: action 1 (click #broken) failed: no element.',
    TOOK(3)]);
  assert.deepEqual(got.pushed, [['page-cart-t-test', 0], ['page-orders', 0],
    ['page-the-cart-with-two-products', 0]]);
  assert.deepEqual(JSON.parse(read(w.artifacts, '.film/pages/pages.json')).pages
    .map(({ path: page, why }) => [page, why]), [...names.map((one) => [one, one === 'The menu'
    ? 'a click on the way there failed' : undefined]), ['The download page',
    'only the link in the mail opens it']]);
  assert.equal(duePages(w, call).at(-1), DUE('The menu'));
  // The review takes the reason of a page of a file from the stored build report.
  const NOT_SEEN = 'Nobody looked at the layout of these pages. The menu: ';
  const MAIL = 'The download page: only the link in the mail opens it.';
  assert.equal(seen(w, call).at(-1), `${NOT_SEEN}no picture. ${MAIL}`);
  storeReport(w, call, '# Build report\n\n## Changed pages with no picture\n\n' +
    '- The menu: a click on the way there failed\n- The download page\n');
  assert.equal(seen(w, call).at(-1), `${NOT_SEEN}a click on the way there failed. ${MAIL}`);
  // The developer corrects the file, and the next call has only that page.
  file('The menu', '#open');
  assert.deepEqual(filmPages(w, call, 'The menu').pushed, [['page-the-menu', 0]]);
  assert.deepEqual(duePages(w, call), [PICTURED]);
  assert.equal(seen(w, call).at(-1), `Nobody looked at the layout of this page. ${MAIL}`);
});

test('the review leaves out a reason of the developer that the build report cannot have', () => {
  const told = (...lines) => {
    const w = screenWork();
    const call = session(w);
    screenStep(w, call, VIEW, `none\n${lines.join('\n')}`);
    duePages(w, call);
    return seen(w, call).at(-1);
  };
  const LINK = 'No picture: The download page: only http://localhost:3000/download?t=abc opens it';
  assert.equal(told(LINK, 'No picture: The help page: no action opens it'),
    'Nobody looked at the layout of these pages. The download page: no picture. The help page: ' +
    'no action opens it.');
  assert.equal(told(LINK), 'Nobody looked at the layout of The download page: the run has no ' +
    'picture of it.');
});

test('film pages: 13 pages in several calls, each page an artifact of its own', () => {
  const paths = Array.from({ length: 13 }, (_, at) => `/orders/${at + 1}`);
  const w = screenWork();
  const call = session(w);
  screenStep(w, call, VIEW, paths.join(', '));
  // The line has every path, however long it is.
  assert.equal(duePages(w, call).at(-1), DUE(...paths));
  w.env.LIMIT = '6';
  const some = session(w, call, '1');
  const names = (from, to) => paths.slice(from, to)
    .map((one) => [`page-orders-${one.slice('/orders/'.length)}`, 0]);
  const first = filmPages(w, some, ...paths);
  assert.deepEqual(first.lines, [TOOK(6), DUE(...paths.slice(6)).replace('Pages', 'Still due')]);
  assert.deepEqual(first.pushed, names(0, 6));
  // A session that ended here leaves the other pages due, and the review names them.
  assert.equal(duePages(w, some).at(-1), DUE(...paths.slice(6)));
  const second = filmPages(w, some, ...paths.slice(6));
  assert.deepEqual(second.lines, [TOOK(6), "Still due: '/orders/13'"]);
  assert.deepEqual(filmPages(w, some, '/orders/13'), { lines: [TOOK(1)], pushed: names(12, 13),
    withdrawn: [] });
  assert.deepEqual(duePages(w, some), [PICTURED]);
  const index = JSON.parse(read(w.store, 'index.json'));
  assert.equal(index.artifacts.filter((one) => one.type === 'screenshot').length, 13);
});

test('film pages: the largest picture of a page over 10 MiB is left out, and the review names it',
  () => {
    const w = screenWork();
    const call = session(w);
    screenStep(w, call, VIEW, '/orders, /large');
    assert.equal(duePages(w, call).at(-1), DUE('/orders', '/large'));
    const got = filmPages(w, call, '/orders', '/large');
    assert.deepEqual(got, { lines: [TOOK(2), 'No picture of /large at 1280 px: it is too large ' +
      'to store.'], pushed: [['page-orders', 0], ['page-large', 0]], withdrawn: [] });
    assert.deepEqual(fs.readdirSync(path.join(w.store, 'screenshot/page-large/v1')).sort(),
      ['page-large-360.png', 'page-large-768.png']);
    // The page has pictures, so it is not due again, and the list keeps it for the build report.
    assert.deepEqual(duePages(w, call), [PICTURED]);
    assert.deepEqual(JSON.parse(read(w.artifacts, '.film/pages/pages.json')).pages, [{
      path: '/large', name: 'page-large', files: ['page-large-360.png', 'page-large-768.png'] }]);
    assert.equal(seen(w, call).at(-1), 'Nobody looked at the layout of /large at 1280 px: the run ' +
      'has no picture of it.');
  });

// seen returns the lines of the verb pictures in the review session after call.
function seen(w, call) {
  for (const type of ['build-ledger', 'screenshot']) {
    assert.equal(qory(w, call, 'artifact', 'pull', type).status, 0);
  }
  const before = read(w.inputs);
  const data = JSON.parse(before);
  data.qory.review_session = { commit: git(w.repo, w.env, 'rev-parse', 'HEAD') };
  composed.writeInputs(w.inputs, data);
  const got = session(w, call, '2')('pictures', '--inputs', w.inputs);
  assert.equal(got.status, 0, got.out + got.err);
  composed.writeInputs(w.inputs, JSON.parse(before));
  return got.lines;
}

test('one refused push of three withdraws nothing, and the review opens the other pages and ' +
  'names this one', () => {
  const w = screenWork();
  const call = session(w);
  screenStep(w, call, VIEW, '/orders, /settings, /old');
  duePages(w, call);
  assert.equal(filmPages(w, call, '/orders', '/settings', '/old').pushed.length, 3);
  const folder = path.join(w.artifacts, '.notes', 'pictures-pages');
  // A reviewer runs no command, so the line has the name of each file.
  const files = (...pages) => pages.flatMap((page) => [1280, 360, 768].map((width) =>
    `page-${page}-${width}.png`)).join(', ');
  assert.deepEqual(seen(w, call),
    [`Pictures of the changed pages: ${folder}, with ${files('orders', 'settings', 'old')}`]);
  // The next step makes a new commit, so each stored picture is of an older change.
  const second = session(w, call, '3');
  assert.equal(second('resume').status, 0);
  doneStep(w, second, 'deliverable:d-1', 'src/orders.cjs', LINES, [], []);
  assert.deepEqual(seen(w, second), ['No current pictures of the changed pages.',
    'Nobody looked at the layout of /orders, /settings and /old: the run has no picture of them.']);
  fs.writeFileSync(path.join(w.bin, 'refused'), 'page-settings');
  assert.equal(duePages(w, second).at(-1), DUE('/orders', '/settings', '/old'));
  const film = filmPages(w, second, '/orders', '/settings');
  assert.deepEqual([film.pushed, film.withdrawn], [[['page-orders', 0], ['page-settings', 4]], []]);
  assert.deepEqual(seen(w, second), [`Pictures of the changed pages: ${folder}, with ` +
    files('orders'),
    'Nobody looked at the layout of /settings and /old: the run has no picture of them.']);
  // Parts from several artifacts are in one folder, with no picture of an earlier call.
  assert.deepEqual(fs.readdirSync(folder).sort(), ['page-orders-1280.png', 'page-orders-360.png',
    'page-orders-768.png']);
  // With each push stored, the older pictures of a page that got none are withdrawn.
  fs.rmSync(path.join(w.bin, 'refused'));
  assert.equal(duePages(w, second).at(-1), DUE('/settings', '/old'));
  assert.deepEqual(filmPages(w, second, '/settings').withdrawn, [['page-old', 0]]);
});

test('the artifact pages, from before each page had its own, shows no page and is withdrawn', () => {
  const w = screenWork();
  const call = session(w);
  screenStep(w, call, VIEW, '/orders, /settings');
  const folder = path.join(w.artifacts, '.film', 'old');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'pages-1-360.png'), 'png');
  assert.equal(qory(w, call, 'artifact', 'push', 'screenshot', '--name', 'pages', '--note', 'Old',
    path.join(folder, 'pages-1-360.png')).status, 0);
  assert.equal(seen(w, call)[0], 'No current pictures of the changed pages.');
  assert.equal(duePages(w, call).at(-1), DUE('/orders', '/settings'));
  assert.deepEqual(filmPages(w, call, '/orders', '/settings').withdrawn, [['pages', 0]]);
});

test('the name of a page has the words of its path, at most 64 characters, and is its own', () => {
  const { namedPages } = require(path.join(path.dirname(PUSH), 'lib/page-names.cjs'));
  assert.deepEqual(namedPages(['/', '/orders', '/Orders/', '/orders?tab=open', '/orders-2',
    '/\u0437\u0430\u043a\u0430\u0437', `/${'a'.repeat(80)}`, `/${'a'.repeat(81)}`])
    .map((one) => one.name), ['page-home', 'page-orders', 'page-orders-2', 'page-orders-tab-open',
    'page-orders-2-2', 'page-other', `page-${'a'.repeat(59)}`, `page-${'a'.repeat(57)}-2`]);
});

// addRow stores a new version of the build ledger with one more row: its first with fields.
function addRow(w, call, fields) {
  const names = fs.readdirSync(path.join(w.store, 'build-ledger/main'));
  const number = Math.max(...names.map((name) => Number(name.slice(1))));
  const ledger = JSON.parse(read(w.store, `build-ledger/main/v${number}`, 'build-ledger.json'));
  ledger.steps.push({ ...ledger.steps[0], ...fields });
  for (const root of [w.artifacts, w.store]) {
    version(root, 'build-ledger', number + 1, 'build-ledger.json', JSON.stringify(ledger));
    listVersion(path.join(root, 'index.json'), 'build-ledger', number + 1, call.run,
      path.join(root, `build-ledger/main/v${number + 1}/build-ledger.json`));
  }
}

test('a step that commits only in another folder makes the pictures older ones', () => {
  const w = screenWork();
  const call = session(w);
  screenStep(w, call, VIEW, '/orders');
  filmPages(w, call, '/orders');
  const commit = git(w.repo, w.env, 'rev-parse', 'HEAD');
  const later = { id: 'fix:p1', base: commit, commit, ended_at: '2099-01-01T00:00:00Z' };
  addRow(w, call, later);
  assert.deepEqual(duePages(w, call), [PICTURED]);
  addRow(w, call, { ...later, folder_bases: [{ folder: 'api', base: 'a'.repeat(40) }] });
  assert.equal(duePages(w, call).at(-1), DUE('/orders'));
});

test('film pages --due on the standard track: a line names the screen files of a report with no ' +
  'address, unless another report has one', () => {
  const w = screenWork();
  const call = session(w);
  screenStep(w, call, [...VIEW, ['views/help.html', '<h1>Help</h1>\n']], 'none');
  doneStep(w, call, 'deliverable:d-1', 'src/orders.cjs', LINES,
    [['views/orders.html', '<h1>All orders</h1>\n']], [], 'Pages: /orders\n\nLeft out: none');
  assert.deepEqual(duePages(w, call), ['Picture due: 2 changed screen files.',
    'No page known for views/help.html: the report of deliverable:d-2 has no address.',
    DUE('/orders')]);
  // A line "No picture:" names the page of the file.
  const other = screenWork();
  const again = session(other);
  screenStep(other, again, VIEW, 'none\nNo picture: The help page: no action opens it');
  assert.deepEqual(duePages(other, again), ['Picture due: 1 changed screen file.', 'No picture of ' +
    'views/orders.html: no report and no demo script has the address of a page.',
  'Pages: none: no page has an address.']);
  // A built row of a folder that this run lacks changes nothing.
  addRow(w, call, { id: 'deliverable:d-3', folder: 'gone', base: 'a'.repeat(40),
    commit: 'b'.repeat(40) });
  assert.deepEqual(duePages(w, call), ['Picture due: 2 changed screen files.',
    'No page known for views/help.html: the report of deliverable:d-2 has no address.',
    DUE('/orders')]);
});

test('film pages --due on the standard track: a change with no screen file gets no picture', () => {
  const w = screenWork(['/orders']);
  const call = session(w);
  screenStep(w, call, [], 'none');
  assert.deepEqual(duePages(w, call), [NO_SCREEN]);
  // Neither does a screen file that a merge of the base brought.
  writeFile(w, 'views/orders.html', '<h1>Orders</h1>\n');
  git(w.repo, w.env, 'add', '-A');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Merge the base');
  assert.equal(duePages(w, call).at(-1), DUE('/orders'));
  const data = JSON.parse(read(w.inputs));
  composed.writeInputs(w.inputs, { ...data, qory: { ...data.qory, branch_base: {
    commit: git(w.repo, w.env, 'rev-parse', 'HEAD'),
    tree: git(w.repo, w.env, 'rev-parse', 'HEAD^{tree}') } } });
  assert.deepEqual(duePages(w, call), [NO_SCREEN]);
  // A harness whose module of the demo surface has no reviewer takes none.
  w.roles.roles = w.roles.roles.slice(0, 1);
  assert.deepEqual(duePages(w, session(w)), ['Pages: none: no reviewer of the harness reads ' +
    'pictures of pages.']);
});

test('film pages --due on the standard track: the pages of the report come first', () => {
  // The address outside the app would fail the whole film.
  const w = screenWork(['/', '/orders', '/help', '//example.com/x']);
  const call = session(w);
  screenStep(w, call, VIEW, '/orders, /settings');
  assert.deepEqual(duePages(w, call), ['Picture due: 1 changed screen file.',
    DUE('/orders', '/settings', '/', '/help')]);
});

test('film pages --due on the standard track: with no address, a line has the changed screens', () => {
  const w = screenWork();
  const call = session(w);
  screenStep(w, call, [...VIEW, ['views/orders.css', 'h1 { color: red; }\n']], 'none');
  assert.deepEqual(duePages(w, call), ['Picture due: 2 changed screen files.',
    'No picture of views/orders.css, views/orders.html: no report and no demo script has the ' +
      'address of a page.', 'Pages: none: no page has an address.']);
});

test('an app that does not start leaves no picture and no file, and ends nothing', (t) => {
  const w = screenWork();
  const call = session(w);
  screenStep(w, call, VIEW, '/orders');
  fs.writeFileSync(DOWN, '');
  t.after(() => fs.rmSync(DOWN, { force: true }));
  const film = call('film', 'pages', '/orders', '--inputs', w.inputs);
  assert.equal(film.status, 3, film.out + film.err);
  assert.equal(film.lines[0], 'Make "node app.cjs" start the app in the dev container, then run ' +
    'film pages again.');
  assert.deepEqual(fs.readdirSync(path.join(w.artifacts, '.film')), []);
  // The app is no step on the way to the page: the page has no reason.
  duePages(w, call);
  assert.equal(call('film', 'pages', '/orders', '--inputs', w.inputs).status, 3);
  assert.deepEqual(JSON.parse(read(w.artifacts, '.film/pages/pages.json')).pages
    .map(({ path: page, why }) => [page, why]), [['/orders', undefined]]);
  assert.equal(git(w.repo, w.env, 'status', '--porcelain'), '');
  submit(w, call);
});
