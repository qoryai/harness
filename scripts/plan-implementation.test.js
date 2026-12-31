// Tests of the workflow plan-implementation: the order of its agents, the form of the build plan
// that its writer skill states, plans of any number of deliverables, and the Files rule for check
// files. scripts/check.sh runs them. A session is a script of the calls that the skill lists, on
// a checkout with a qory stub: a push runs the push check of its type and stores the version in
// a store folder, and a verdict is a line in a log.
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
const CORE_PUSH = path.join(CORE, 'scripts/push-check.cjs');
const { main } = require(SCRIPT);
const { watch } = require('./first-line.js');
const { shSpawn } = require('./sh-fakes.js');
const composed = require('./composed-home.js');
const { moduleDirs } = require('./module-dirs.cjs');
const { entriesOf, groupOf } = require('./review-groups.cjs');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'plan-implementation-test-')));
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

// section returns the text of the ## section of text with that title, up to the next ## heading.
function section(text, title) {
  const at = text.indexOf(`\n## ${title}\n`);
  assert.notEqual(at, -1, `no section ${title}`);
  const rest = text.slice(at + 1);
  const next = rest.indexOf('\n## ', 1);
  return next === -1 ? rest : rest.slice(0, next);
}

// fenced returns the text of the first code block of text, without the indent of its lines.
function fenced(text) {
  const match = /^( *)```[a-z]*\n([\s\S]*?)\n *```/m.exec(text);
  assert.ok(match, 'no code block');
  return match[2].split('\n').map((line) => line.slice(match[1].length)).join('\n');
}

// ---- The skills, the agents and the stack --------------------------------------------------

test('the skill starts the code explorer, the build planner and the plan reviewer in that order', () => {
  const text = skill('workflow-plan-implementation');
  const at = ['agents/explorer', 'agents/planner', 'agents/plan-reviewer']
    .map((name) => text.search(new RegExp(`start \\$\\{qory:${name}\\}`, 'i')));
  assert.ok(at.every((place) => place > 0), `a reference is missing: ${at}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at);
  // The stack binds the role explorer to the agent code-explorer, and the role planner is
  // build-planner.
  assert.match(read(ROOT, 'stacks/software/qory-stack.yaml'),
    /\nbind:\n {2}agents:\n {4}explorer: code-explorer\n/);
  assert.match(read(SOFTWARE, 'qory-module.yaml'), /\n {4}planner: build-planner\n/);
  assert.match(text, /This workflow requires subagents\./);
});

// A later session of the run plans from the code explorer's report of an earlier session, so it
// does not explore the same code again.
test('the skill starts no code explorer when the run has its report', () => {
  const order = section(skill('workflow-plan-implementation'), 'The order of the run')
    .replace(/\s+/g, ' ');
  const reuse = order.indexOf('When `<folder>/.reports/` holds a report of the code explorer ' +
    'from an earlier session of this run, start no explorer: use the newest, ' +
    '`code-explorer-<n>.md` with the largest `<n>`. Otherwise run `notes` for the explorer');
  assert.ok(reuse > 0);
  assert.ok(reuse < order.indexOf('start ${qory:agents/explorer}'));
});

test('the skill takes a Fast track attempt back before any agent, with the ledger step revert', () => {
  const text = skill('workflow-plan-implementation');
  const flat = (part) => part.replace(/\s+/g, ' ');
  // The revert comes after resume, which the ledger needs, and before changes, which can end
  // the run early.
  const order = flat(section(text, 'The order of the run'));
  const at = ['checks.cjs resume`', 'Do "The revert of a Fast track attempt"',
    'checks.cjs changes`'].map((words) => order.indexOf(words));
  assert.ok(at.every((place) => place > 0), `a step is missing: ${at}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at);
  assert.ok(at[2] < order.indexOf('start ${qory:agents/explorer}'));
  const revert = flat(section(text, 'The revert of a Fast track attempt'));
  for (const words of ['`<skill folder>/checks.cjs revert-attempt --inputs <input file> --due`',
    'After "Nothing to revert", skip the rest; after "Revert the attempt", go on.',
    '`step begin revert plan-implementation --inputs <input file> ' +
    '<folder>/.reports/build-ledger.json`',
    'Run `<skill folder>/checks.cjs revert-attempt --inputs <input file>`.',
    'run `step end revert done`, then `<qory> artifact pull build-ledger`', 'Run no `git push`.',
    'run `step end revert failed`, start no agent, push nothing',
    // The step stays open for the second try of a call with wrong arguments.
    'With exit 3, or exit 2 also on the second try that "Failures" of `running-a-workflow` ' +
      'lists, run `step end revert failed`, and end as "Failures" lists for the checks script.',
    'one `run_again` point and no `fix`: "The Fast track change is still on the ' +
      'branch: the commit where the branch started was not found."']) {
    assert.ok(revert.includes(words), words);
  }
  // The attempt commits in each folder of its change, so each folder of the run gets its
  // revert, with --folder in each call.
  for (const words of ['Do steps 1 to 3 for the working folder, then for each folder of ' +
    '"Folders of the run", in order, with `--folder <name>` after `--inputs <input file>` in ' +
    '`revert-attempt` and at the end of each `step` call',
  'after "Nothing to revert", go on with the next folder.']) {
    assert.ok(revert.includes(words), words);
  }
  const checks = flat(fs.readFileSync(path.join(MODULES,
    'software-factory/skills/running-checks/SKILL.md'), 'utf8'));
  assert.ok(checks.includes('the call reverts that folder of `qory.change_requests` to the ' +
    '`base` of the attempt\'s first step in that folder in the build ledger, so the commits of ' +
    'the change request stay'));
  // The point names no button and no other round: the buttons of the escalation do.
  assert.doesNotMatch(revert, /Run another round|pick Close/);
  // The one file of the step is the ledger, which differs each time a revert is due, so
  // that the step of a second attempt is no replay of the first.
  assert.match(revert, /with that file as its one file, and no skill or agent file\./);
  // Build lists no moved build report, so the section reads none and the planner gets none.
  for (const gone of ['build-report', 'from` is `move`', '--report']) {
    assert.equal(revert.includes(gone), false, gone);
  }
});

test('the planner and the spec writer of Shape get the path of the moved build report', () => {
  const flat = (part) => part.replace(/\s+/g, ' ');
  const line = 'Moved build report:';
  const shape = flat(section(skill('workflow-write-specification'), 'The order of the run'));
  for (const words of ['whose `type` is `build-report` and whose `from` is `move`',
    '`<qory> artifact pull build-report --version <N>`',
    `"${line} <folder>/build-report/main/v<N>/build-report.md" at each start of the planner`,
    'and, with the notes, to `write-requirements` alone.']) {
    assert.ok(shape.includes(words), words);
  }
  assert.ok(flat(skill('workflow-write-requirements')).includes('any fact or finding of a ' +
    'higher workflow'));
  for (const [name, read] of [['shape-planner', 'read it as a note'],
    ['spec-writer', 'read that file']]) {
    assert.ok(flat(agent(name)).includes(`With the line "${line} <path>", ${read}`), name);
  }
  assert.ok(flat(agent('spec-writer')).includes('When it has `## Escalation`, the change left the ' +
    'Fast track, and that section has the reason.'));
  // Build lists no such entry, so plan-implementation and its planner have no such line.
  assert.equal(skill('workflow-plan-implementation').includes(line), false);
  assert.equal(agent('build-planner').includes(line), false);
});

test('each new agent has its guardrails, stop conditions and expected output, and a tier', () => {
  for (const [name, tier] of [['build-planner', 'thinking'], ['plan-reviewer', 'thinking'],
    ['code-explorer', 'balanced']]) {
    const text = agent(name);
    for (const title of ['Guardrails', 'Stop conditions', 'Expected output']) {
      assert.match(text, new RegExp(`\\n## ${title}\\n`), `${name} has no ## ${title}`);
    }
    assert.match(text, new RegExp(`\\nmodel: \\$\\{qory:${tier}\\}\\n`), `${name}: tier ${tier}`);
  }
  // The reviewer writes only its report, the planner only the draft, with the exception lines
  // that rule 2 of scripts/check.sh asks for.
  assert.match(agent('plan-reviewer'), /\ntools: Read, Grep, Glob, Skill, Write\n/);
  const planner = agent('build-planner');
  assert.match(planner, /\ntools: Read, Grep, Glob, Skill, Write, Edit\n/);
  assert.match(planner, /\nTool exception: Write, because /);
  assert.match(planner, /\nTool exception: Edit, because /);
});

test('each change of the plan is reviewed again, also after the last review', () => {
  const order = section(skill('workflow-plan-implementation'), 'The order of the run')
    .replace(/\s+/g, ' ');
  assert.ok(order.includes('6. Run `<skill folder>/checks.cjs step end plan done` with no ' +
    'path and no `--report`: it prints the path of the review file.'));
  assert.ok(order.includes('After each start of the planner, do steps 5 and 6 again, also when ' +
    'the plan did not change'));
  assert.ok(order.includes('After each review, run the same `step end` again, ' +
    'and do no step 7 while it prints a line that starts with "Start plan-reviewer" or "Fix ' +
    'the blocking findings".'));
  // The rule of each reviewed step, for the call with no flag before and after a review.
  const ledger = section(skill('running-a-software-workflow'), 'The build ledger')
    .replace(/\s+/g, ' ');
  for (const part of ['Before each start of that reviewer, and after each review before you ' +
    'push, lock or run the file, run `checks.cjs step end <id> done` with no flag. It records ' +
    'nothing.',
  'when the reviewed content did not change, start that reviewer again with its input, its ' +
    // A start that writes only the report runs no `starts`, for a demo script too.
    'text report and those lines, to write only its review file, with no `starts`, and run the ' +
    'call again.',
  // The review file is JSON, which report refuses: only the text report is for it.
  'give the reviewer `<folder>/<path>` as its review file, beside the path of its text ' +
    'report. Run `report` only on the text report.',
  'After two such starts, run `step end <id> failed`',
  'A line that starts with "Fix the blocking findings": push, lock and run nothing']) {
    assert.ok(ledger.includes(part), part);
  }
  assert.ok(order.includes('After the last review, start the planner no more.'));
  // The plan reviewer's starts count by the pass of the step, as implement-plan counts its
  // plan reviewer, so the next round, which runs a step that did not end done as a new pass,
  // has 3 starts again.
  assert.ok(order.includes('Count each start of the plan reviewer with ' +
    '`plan-implementation-<n>-plan-reviewer` as `<name>`, where `<n>` is the pass that `step ' +
    'begin` printed in step 2, such as 2 for "Run plan as pass 2".'));
  // The run goes round when the starts of the plan reviewer ran out, and fails its step first,
  // so the next round runs it as a new pass.
  const failures = section(skill('workflow-plan-implementation'), 'Failures').replace(/\s+/g, ' ');
  assert.ok(failures.includes('The run goes round, as "Points" of `running-a-workflow` lists. ' +
    'While a round is left, the end of "The build ledger" when no start of the plan reviewer ' +
    'is left is an end where the starts of an agent ran out, and not a stop.'));
  // A plan pushed with findings left goes round no more: a finding that breaks nothing gets
  // no point, as "Findings" of running-a-workflow lists, and one for a person escalates.
  assert.ok(failures.includes('and not a stop. Before such an end, run `step ' +
    'end plan failed`.'));
  assert.ok(!failures.includes('review findings left'));
  assert.ok(order.includes('When findings are left that get a point, run `step end plan ' +
    'failed` with the same flags instead.'));
  assert.ok(skill('workflow-implement-plan').replace(/\s+/g, ' ').includes('`<n>` is the ' +
    'pass of step 3, such as `implement-plan-2-plan-reviewer` for pass 2.'));
  // The rules of every workflow review a file that a report is needed for again after each
  // start, and start no writer after the last start.
  const core = read(CORE, 'skills/running-a-workflow/SKILL.md').replace(/\s+/g, ' ');
  assert.ok(core.includes('After a reviewer\'s last start, start no writer on its findings'));
  assert.ok(core.includes('When a step needs the review file of its reviewer, review the draft ' +
    'again after each such start.'));
});

test('the example of a review file passes the reader of findings round', () => {
  const text = read(CORE, 'skills/reviewing-drafts/SKILL.md');
  const report = JSON.parse(fenced(section(text, 'The review file')));
  const { reportProblem } = require(
    path.join(CORE, 'skills/running-a-workflow/lib/findings.cjs'));
  assert.equal(reportProblem(report, 'plan-reviewer', new Set()), null);
  // On Claude Code, Write fails on a file that the agent has not read, as in a second review.
  assert.ok(section(text, 'The review file').replace(/\s+/g, ' ')
    .includes('When the file exists, read it, then write it.'));
  for (const proof of ['failing check: ', 'failing input: ', 'broken rule: ']) {
    assert.ok(text.includes(`\`${proof}\``), proof);
  }
});

test('the stack declares analyze-feedback and plan-implementation with the tier thinking, the ' +
  'access write and their plan', () => {
  const stack = read(ROOT, 'stacks/software/qory-stack.yaml');
  assert.ok(stack.includes('\n  analyze-feedback: {name: Analyze feedback, tier: thinking, ' +
    'access: write,\n    plan: build-plan, reviewers: [scenario-reviewer, spec-reviewer]}\n'));
  assert.ok(stack.includes('\n  plan-implementation: {name: Plan implementation, tier: thinking, ' +
    'access: write,\n    plan: build-plan, reviewers: [plan-reviewer, scenario-reviewer],\n    ' +
    'hook_points: {after-code-map: {at: inside, kinds: ' +
    '[check, enrich]},\n      after-plan: {at: end, kinds: [check, review, enrich]}}}\n'));
  const settings = JSON.parse(read(SOFTWARE, 'settings/claude/settings.json'));
  for (const rule of ['Skill(harness:workflow-plan-implementation)',
    'Skill(harness:planning-builds)',
    'Skill(harness:checking-build-plans)', 'Agent(harness:build-planner)',
    'Agent(harness:plan-reviewer)']) {
    assert.ok(settings.permissions.allow.includes(rule), rule);
  }
});

test('reviewers of a stack workflow has each reviewer that its skill starts', () => {
  // Catches: a reviewer that a skill starts and the stack does not list, or the reverse.
  const skill = (name) => read(SOFTWARE, `skills/${name}/SKILL.md`);
  const refs = (text, kind) => [...text.matchAll(
    new RegExp(`\\$\\{qory:${kind}/([a-z0-9-]+)\\}`, 'g'))].map((match) => match[1]);
  const entries = entriesOf(read(ROOT, 'stacks/software/qory-stack.yaml')
    .split('\nworkflows:\n')[1].split('\nextending:\n')[0]);
  const flows = entries.map(([id]) => `workflow-${id}`);
  const questions = read(ROOT, 'modules/core/skills/running-a-workflow/SKILL.md')
    .split('\n## Questions and replies\n')[1].split('\n## ')[0];
  // surfaces has the text of the skill of each demo surface that a module declares.
  const surfaces = moduleDirs(MODULES).map(({ folder }) => folder)
    .filter((folder) => fs.existsSync(path.join(folder, 'surface-rules.json')))
    .map((folder) => [folder, JSON.parse(read(folder, 'surface-rules.json')).demo_surface])
    .filter(([, demo]) => demo)
    .map(([folder, demo]) => read(folder, `skills/${demo.skill}/SKILL.md`));
  assert.ok(surfaces.length > 0);
  // started returns the reviewers that the skill starts: those it names, those of the section
  // "Questions and replies" when it names that section, those of the skill of each demo surface
  // when it loads the skill of `demo surface`, and those of each workflow it loads.
  const started = (name) => {
    const text = skill(name);
    return [text, text.includes('"Questions and replies"') ? questions : '',
      ...(/the skill that `demo surface`\s+names/.test(text) ? surfaces : [])]
      .flatMap((part) => refs(part, 'agents')).filter((agent) => /-review(er)?$/.test(agent))
      .concat(refs(text, 'skills').filter((one) => flows.includes(one)).flatMap(started));
  };
  const listed = {};
  const found = {};
  for (const [id, body] of entries) {
    if (groupOf(body)) continue;
    const list = /(?:^|,)\s*reviewers: \[([^\]]*)\]/.exec(body);
    listed[id] = list ? list[1].split(',').map((agent) => agent.trim()) : [];
    found[id] = [...new Set(started(`workflow-${id}`))].sort();
  }
  assert.ok(found['write-specification'].includes('mockup-reviewer'));
  assert.deepEqual(listed, found);
});

// TIERS are the tiers of a workflow's session: `Tiers` in qory's internal/stack/stack.go.
const TIERS = ['light', 'balanced', 'thinking'];

// PLANS are the plan types of a write workflow: those that software-factory declares a scope
// check for. `proposal` is the plan of the fast track, which has no build plan.
const PLANS = ['build-plan', 'proposal'];

// workflowProblems returns a line for each workflow of the stack text whose tier is not one of
// TIERS, for each workflow with access write and no plan of PLANS, for each other
// workflow with a plan, which qory refuses, and for each workflow whose judges is neither
// true nor false. Each entry of the workflows key is a flow mapping, on one line or wrapped
// onto lines of 4 or more spaces until its braces close: an entry in another form is a line
// too, on its first line. A blank line inside the key ends no entry. tier, access, plan and
// judges count only
// at the top of the entry's mapping, not inside a nested value such as hook_points.
function workflowProblems(text) {
  const block = /\nworkflows:\n((?:(?: {2}.*)?\n)+)/.exec(text);
  if (!block) return ['Add the workflows key to the stack.'];
  const problems = [];
  // open reports whether the braces of text are not all closed.
  const open = (text) => text.split('{').length > text.split('}').length;
  const lines = [];
  for (const line of block[1].split('\n')) {
    // A line of a flow mapping that is still open goes on the line of its entry.
    if (lines.length && /^ {4}/.test(line) && /^ {2}[a-z0-9-]+: \{/.test(lines.at(-1)) &&
      open(lines.at(-1))) {
      lines[lines.length - 1] += ` ${line.trim()}`;
    } else {
      lines.push(line);
    }
  }
  for (const line of lines) {
    // A blank line, or a member line of an entry written over several lines.
    if (!line.trim() || /^ {3}/.test(line)) continue;
    const entry = /^ {2}([a-z0-9-]+): \{(.*)\}$/.exec(line);
    if (!entry) {
      const name = /^ {2}([^:]+)/.exec(line)[1].trim();
      problems.push(`Write ${name} on one line, as <name>: {<key>: <value>, ...}.`);
      continue;
    }
    let top = entry[2];
    while (/\{[^{}]*\}/.test(top)) top = top.replace(/\{[^{}]*\}/g, '');
    const member = (key) => (new RegExp(`(?:^|[{,]\\s*)${key}: ([^,}\\s]+)`).exec(top) || [])[1];
    const tier = member('tier');
    if (!TIERS.includes(tier)) {
      problems.push(`Set the tier of ${entry[1]} to ${TIERS.slice(0, -1).join(', ')} or ` +
        `${TIERS.at(-1)}: it is ${tier || 'missing'}.`);
    }
    if (member('access') === 'write' && !PLANS.includes(member('plan'))) {
      problems.push(`Set the plan of ${entry[1]} to ${PLANS.join(' or ')}: its access is ` +
        'write.');
    } else if (member('access') !== 'write' && member('plan') !== undefined) {
      problems.push(`Remove plan from ${entry[1]}: its access is ${member('access') || 'read'}.`);
    }
    const judges = member('judges');
    if (judges !== undefined && judges !== 'true' && judges !== 'false') {
      problems.push(`Set judges of ${entry[1]} to true or false: it is ${judges}.`);
    }
  }
  return problems;
}

test('each stack workflow has a tier, and only a write workflow has a plan', () => {
  const stack = read(ROOT, 'stacks/software/qory-stack.yaml');
  assert.deepEqual(workflowProblems(stack), []);
  for (const [id, name, tier] of [['analyze-request', 'Analyze request', 'thinking'],
    ['write-specification', 'Write specification', 'thinking'],
    ['write-requirements', 'Write requirements', 'thinking'],
    ['record-technical-decisions', 'Record technical decisions', 'thinking'],
    ['draw-mockups', 'Draw mockups', 'balanced'],
    ['write-demo-scenarios', 'Write demo scenarios', 'balanced']]) {
    assert.match(stack,
      new RegExp(`\\n {2}${id}: \\{name: ${name}, tier: ${tier},(?: |\\n {4})access: read,`),
      id);
  }
  // review-implementation also names its review group, as
  // scripts/review-implementation.test.js checks.
  assert.match(stack,
    /\n {2}review-implementation: \{name: Review implementation, tier: thinking, access: read,\n/);
  // workflowProblems returns the line of the fault in a changed stack.
  const changed = (from, to) => {
    const text = stack.replace(from, to);
    assert.notEqual(text, stack, from);
    return workflowProblems(text);
  };
  assert.deepEqual(changed('draw-mockups: {name: Draw mockups, tier: balanced, ',
    'draw-mockups: {name: Draw mockups, tier: fast, '),
    ['Set the tier of draw-mockups to light, balanced or thinking: it is fast.']);
  assert.deepEqual(changed('write-requirements: {name: Write requirements, tier: thinking, ',
    'write-requirements: {name: Write requirements, '),
    ['Set the tier of write-requirements to light, balanced or thinking: it is missing.']);
  assert.deepEqual(changed('write-acceptance-checks: {name: Write acceptance checks, tier: ' +
    'balanced, access: write,\n    plan: build-plan,', 'write-acceptance-checks: {name: Write ' +
    'acceptance checks, tier: balanced, access: write,'),
  ['Set the plan of write-acceptance-checks to build-plan or proposal: its access is write.']);
  // The review session is read only, and qory refuses a plan on a read workflow.
  assert.deepEqual(changed('review-implementation: {name: Review implementation, tier: ' +
    'thinking, access: read,', 'review-implementation: {name: Review implementation, tier: ' +
    'thinking, access: read, plan: build-plan,'),
  ['Remove plan from review-implementation: its access is read.']);
  assert.deepEqual(changed('review-implementation: {name: Review implementation, tier: ' +
    'thinking, access: read,', 'review-implementation: {name: Review implementation, tier: ' +
    'thinking, plan: build-plan,'),
  ['Remove plan from review-implementation: its access is read.']);
  assert.deepEqual(changed('write-specification: {name: Write specification, tier: thinking, ' +
    'access: read,', 'write-specification:\n    tier: thinking,'),
  ['Write write-specification on one line, as <name>: {<key>: <value>, ...}.']);
  // An entry wrapped onto lines of 4 or more spaces is read as one: its members count.
  assert.match(stack, new RegExp('\\n {2}verify-implementation: \\{[^\\n]*,\\n {4}access: ' +
    'write-no-push, judges: false, [^\\n]*,\\n {4}before_session: \\{'));
  assert.deepEqual(changed('verify-implementation: {name: Verify implementation, tier: thinking,',
    'verify-implementation: {name: Verify implementation, tier: fast,'),
    ['Set the tier of verify-implementation to light, balanced or thinking: it is fast.']);
  assert.deepEqual(changed('      pushed_by: write-acceptance-checks},\n',
    '      pushed_by: write-acceptance-checks}, plan: spec,\n'),
  ['Remove plan from verify-implementation: its access is write-no-push.']);
  // A blank line inside the key, and an entry after it.
  assert.deepEqual(
    changed('  review-implementation: ',
      '\n  extra-flow: {access: write}\n  review-implementation: '),
    ['Set the tier of extra-flow to light, balanced or thinking: it is missing.',
      'Set the plan of extra-flow to build-plan or proposal: its access is write.']);
  // A nested value: its members are not the entry's.
  assert.deepEqual(changed('draw-mockups: {name: Draw mockups, tier: balanced, access: read,',
    'draw-mockups: {name: Draw mockups, tier: balanced, access: read, ' +
    'hook_points: {x: {at: end}},'), []);
  assert.deepEqual(changed('draw-mockups: {name: Draw mockups, tier: balanced, access: read,',
    'draw-mockups: {access: write, hook_points: {x: {tier: light, plan: build-plan}},'),
  ['Set the tier of draw-mockups to light, balanced or thinking: it is missing.',
    'Set the plan of draw-mockups to build-plan or proposal: its access is write.']);
  // The session of the fast track reads its commands from the approved proposal.
  assert.match(stack,
    /\n {2}implement-fast-track: \{name: Implement \(fast track\), tier: balanced, /);
  assert.match(stack, /\n {2}implement-fast-track: \{[^\n]*,\n {4}plan: proposal, /);
  assert.deepEqual(changed('plan: proposal, ', 'plan: spec, '),
    ['Set the plan of implement-fast-track to build-plan or proposal: its access is write.']);
  // judges is true or false; implement-plan records no verdict, so it is false there.
  assert.match(stack,
    /\n {2}implement-plan: \{[^}]*,\s+judges: false, docker: true, [^\n]*\n {4}hook_points: /);
  assert.deepEqual(changed('judges: false, docker', 'judges: true, docker'), []);
  assert.deepEqual(changed('judges: false, docker', 'judges: no, docker'),
    ['Set judges of implement-plan to true or false: it is no.']);
  assert.deepEqual(workflowProblems('name: sample\n'), ['Add the workflows key to the stack.']);
});

// manifestScopeCheck returns the command of the scope check of type under scope_checks in the
// manifest of software-factory, as a list of words, or null when the manifest has none.
const manifestScopeCheck = (type) => ((match) => match &&
  match[1].split(',').map((word) => word.trim()))(new RegExp(`\\nscope_checks:\\n(?: {2}[a-z-]+: \\[[^\\]\\n]*\\]\\n)*? {2}${type}: ` +
    '\\[([^\\]\\n]*)\\]\\n').exec(read(SOFTWARE, 'qory-module.yaml')));
const SCOPE_CHECK = manifestScopeCheck('build-plan');

test('software-factory declares the scope check of build-plan, the plan of each write ' +
  'workflow, and the same check of proposal', () => {
  assert.deepEqual(SCOPE_CHECK,
    ['skills/running-a-software-workflow/workflow-checks.cjs', 'scope', '--plan']);
  assert.deepEqual(manifestScopeCheck('proposal'), SCOPE_CHECK);
  assert.equal(path.join(SOFTWARE, SCOPE_CHECK[0]), fs.realpathSync(PUSH));
  assert.ok(fs.statSync(PUSH).isFile());
});

test('exploring-code keeps the form of its Report, so checking-proposals still reads it', () => {
  const headings = ['What you searched:', 'Facts:', 'What the files cannot show:'];
  const form = fenced(section(skill('exploring-code'), 'Report'));
  assert.ok(section(agent('code-explorer'), 'Expected output')
    .includes('in the shape of the section "Report" of `exploring-code`'));
  for (const heading of headings) assert.ok(form.includes(heading), heading);
  assert.match(skill('exploring-code'), /\n## For a build plan\n/);
});

// Glob with a bare pattern, such as `*`, matches files at any depth: in a run, the code
// explorer listed the working folder with `*` and got 100 paths under node_modules, then the
// note that the list stops at 100 files.
test('exploring-code lists one source folder at a time, never with a bare pattern', () => {
  const text = skill('exploring-code');
  const flat = (words) => words.replace(/\s+/g, ' ');
  assert.doesNotMatch(text, /[Pp]attern `\*`/);
  assert.doesNotMatch(text, /pattern `\*\*\/</);
  assert.doesNotMatch(text, /ls -A \.`/);
  const list = flat(section(text, 'List a folder'));
  for (const rule of ['List the top of the folder only: with a shell, `ls -A \'<folder>\'`; else ' +
    'give the folder to a tool that lists one folder. Read the ignore files, such as ' +
    '`.gitignore`, and the build file,',
  'when you can list no folder, read each by name if it exists.',
  'When no file names one, the source folders are the folders at the top, apart from `.git`, ' +
    '`.qory` and those that step 1 leaves out.',
  'List and search nothing in a folder that an ignore file lists, nor dependencies or build ' +
    'output, such as `node_modules/` or `dist/`.',
  'List one source folder at a time:',
  'With Glob, give `path: "<folder>"`, or a pattern that starts with the folder, such as ' +
    '`src/**/*.py`.',
  'Give Glob no bare pattern, such as `*` or `**/*.ts`, on a whole target\'s folder.'])
    assert.ok(list.includes(rule), rule);
  const leave = flat(section(text, 'What to leave out'));
  assert.ok(leave.includes('It searches each source folder with `path: "<folder>"`, and the ' +
    'files at the top by name'));
  assert.ok(leave.includes('never with a bare `**/<pattern>`'));
});

test('plan-implementation has code-explorer, build-planner and plan-reviewer read the checkout',
  () => {
  const flat = (text) => text.replace(/\s+/g, ' ');
  // The checkout is the target also of a run with no target in the input file.
  const workflow = flat(skill('workflow-plan-implementation'));
  // Also each start that a section of running-a-workflow asks for, such as a fix.
  assert.ok(workflow.includes('Give the line "Working folder: read" at each start of the code ' +
    'explorer, the planner, the plan reviewer, the scenario writer and the questions writer.'));
  // Every start of an agent that loads exploring-code has the line, also a start once more.
  // The agents of the roles that software-factory provides and that the stack binds.
  const provided = Object.fromEntries([read(SOFTWARE, 'qory-module.yaml'),
    read(ROOT, 'stacks/software/qory-stack.yaml')].flatMap((text) => [...text
    .matchAll(/^ {4}([a-z-]+): ([a-z-]+)$/gm)]).map((match) => [match[1], match[2]]));
  const explores = (name) => {
    const file = path.join(SOFTWARE, 'agents', `${provided[name] || name}.md`);
    return fs.existsSync(file) && read(file).includes('${qory:skills/exploring-code}');
  };
  const starts = [...workflow.matchAll(/start \$\{qory:agents\/([a-z-]+)\}([^.]*)/gi)]
    .filter((match) => explores(match[1]));
  assert.deepEqual(starts.map((match) => match[1]).sort(),
    ['explorer', 'plan-reviewer', 'planner']);
  // The workflow gives the line at each start in one sentence, checked above.
  // reading-the-work, which these agents load before exploring-code, makes the same exception.
  assert.ok(flat(read(CORE, 'skills/reading-the-work/SKILL.md')).includes('read nothing in ' +
    'the working folder, unless your start gives the line "Working folder: read".'));
  const files = flat(section(skill('exploring-code'), "The target's files"));
  for (const rule of ['With "Working folder: read", read it.', 'With "Working folder: only ' +
    'with a target", or with no such line, read nothing in it when the input file has no ' +
    '`target`.']) assert.ok(files.includes(rule), rule);
  assert.ok(flat(agent('code-explorer')).includes('When you got a line "Working folder:", ' +
    'follow it on what to read, as `exploring-code` lists.'));
  assert.ok(files.includes('Any other value counts as no such line.'));
  const stops = flat(section(agent('code-explorer'), 'Stop conditions'));
  const none = 'If you read nothing in the working folder, as `exploring-code` lists for the ' +
    'line "Working folder:" or for no such line, and you got no line under "Destinations:", ';
  assert.ok(stops.includes(`${none}list \`- nothing: no target\` under "What you searched:".`));
  assert.ok(stops.includes('Then, or when the target has no files, report it under "What the ' +
    'files cannot show", and do not report `blocked`.'));
  for (const name of ['build-planner', 'plan-reviewer']) {
    assert.ok(flat(agent(name)).includes('the line "Working folder:",'), name);
  }
  // The caller sets the rule: the skill and the agent name no workflow.
  assert.doesNotMatch(skill('exploring-code'), /plan-implementation|\bExplore\b/);
  assert.doesNotMatch(agent('code-explorer'), /plan-implementation|\bExplore\b/);
});

test('planning-builds states the form of the Criteria cell, the Files rule and the App address', () => {
  const text = skill('planning-builds');
  assert.ok(text.includes('`AC-<N>, "<the criterion\'s first sentence>"`'));
  assert.ok(text.includes('with `; ` between two criteria'));
  assert.match(text, /never write an\s+id alone, such as `AC-1` or `ac-1`/);
  assert.match(text, /each Check path of a test file is also in the Files of the same row/);
  assert.match(text, /line `App address: <address>`/);
  assert.match(text, /The Commands table keeps\s+its seven columns/);
  // The checks script finds an App address line with no serve command, and the reverse.
  assert.ok(skill('checking-build-plans').replace(/\s+/g, ' ').includes('the line `App ' +
    'address:` with a `serve` command, and only with one'));
  // The reviewer's skill states the same Files rule.
  assert.match(skill('checking-build-plans'), /The Files rule: each Check path of a test file is also in the Files/);
  // Catches: a helper folder above a file cell, such as tests/ with tests/mocks/orders.ts,
  // which the scope check of the step checks refuses to the check writer (lib/plan.cjs
  // checkScope); and a folder cell wider than its step needs, which Verify's second run keeps
  // whole as the change has it.
  const flat = (words) => words.replace(/\s+/g, ' ');
  // Catches: a helper folder that holds a helper of the start commit, which the folder cell
  // frees, and a wider-cell finding on that helper folder.
  const helperFolder = 'the narrowest folder, at or below the first folder of the Check ' +
    'path, that holds no file of the start commit that a check uses; a new folder fits, ' +
    'such as `tests/support/` when it is new, never `tests/`.';
  for (const sentence of ['the Files also list a folder for the new helpers and fixtures of ' +
    `the check: ${helperFolder}`,
  'A folder cell covers every file in it, existing and new. List the narrowest folder that a ' +
    'step changes, such as `tests/support/`, not `tests/`.']) {
    assert.ok(flat(text).includes(sentence), sentence);
  }
  assert.ok(flat(skill('checking-build-plans')).includes(helperFolder));
  // The test of a part that no demo shows has a place in the write scope, and no word of it
  // is in the Change cell, which a person reads.
  const unseen = 'For a part of a `Demo` criterion that its scenario does not show, the Files ' +
    'also list the test file that shows it.';
  assert.ok(flat(text).includes(unseen));
  assert.ok(flat(skill('checking-build-plans')).includes(`${unseen} A missing path is a finding`));
  assert.ok(flat(skill('changing-code')).includes('Also write a test for each part of a `Demo` ' +
    'criterion of your row that its scenario does not show, such as the page title.'));
  assert.ok(flat(skill('checking-build-plans')).includes('So is a folder cell wider than the ' +
    'Change of its step needs, other than that helper folder, such as `tests/` when the step ' +
    'changes only files in `tests/support/`.'));
  assert.ok(flat(skill('checking-build-plans')).includes('So is a folder cell with a file cell ' +
    'of any row below it, other than a Check path, when the check writer may need to add ' +
    'files there'));
});

test('the build plan adds no switch that keeps the asked work from its users', () => {
  const flat = (name) => skill(name).replace(/\s+/g, ' ');
  assert.ok(flat('planning-builds').includes('Plan no switch or flag that keeps the asked ' +
    'work from its users, unless the spec, a criterion or a member\'s word asks for one.'));
  assert.ok(flat('checking-build-plans').includes('So is a switch or flag that keeps the ' +
    'asked work from its users, unless the spec, a criterion or a member\'s word asks for one.'));
});

// ---- A checkout and a store ----------------------------------------------------------------

const CRITERIA = [
  ['ac-1', 'Export saves a CSV file.'],
  ['ac-2', 'The file has one row per order.'],
  ['ac-3', 'The button is off for an empty list.'],
  ['ac-4', 'An export that times out shows a message.'],
];
const CRITERIA_JSON = `${JSON.stringify({
  summary: 'Four criteria cover the export of the order list.',
  criteria: CRITERIA.map(([id, text]) => ({ id, text, check: 'Tests' })),
}, null, 2)}\n`;
const T = '2026-11-18T10:00:00Z';
// The time at which a person approved criteria version 1 of work.
const APPROVED_AT = '2026-11-18T09:30:00Z';
const H = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

const quoted = (id) => {
  const [, text] = CRITERIA.find(([one]) => one === id);
  return `${id.toUpperCase()}, "${text.replace(/\.$/, '')}"`;
};

// The deliverables of a plan with 12 changes. A plan with fewer has the first ones.
const CHANGES = [
  ['Add the export service', ['ac-1']],
  ['Write one row per order', ['ac-2']],
  ['Add the export button', ['ac-1', 'ac-3']],
  ['Turn the button off for an empty list', ['ac-3']],
  ['Name the file by the date', ['ac-1']],
  ['Add the column headers', ['ac-2']],
  ['Cache the order query', ['ac-1']],
  ['Show a message on a timeout', ['ac-4']],
  ['Quote a name with a comma', ['ac-2']],
  ['Write the dates in one form', ['ac-2']],
  ['Show the progress of the export', ['ac-4']],
  ['Add the export to the help page', ['ac-3']],
];

const COMMANDS = `## Commands

| Kind | Command | Test files | Result file | Result format | Rerun | Source |
|---|---|---|---|---|---|---|
| serve | none | none | none | none | none | The repository has no app. |
| targeted | \`npm test --\` | \`**\` | \`reports/junit.xml\` | junit | none | repository: \`package.json\` |
`;

// planOf returns a build plan of count deliverables, each with its test file in its Files. A
// criterion that no listed change covers goes to the last row, so that the plan covers all four.
function planOf(count) {
  const listed = CHANGES.slice(0, count).map(([change, ids]) => [change, [...ids]]);
  for (const [id] of CRITERIA) {
    if (!listed.some(([, ids]) => ids.includes(id))) listed.at(-1)[1].push(id);
  }
  const rows = listed.map(([change, ids], place) => {
    const n = place + 1;
    return `| d-${n} | ${change}. | ${ids.map(quoted).join('; ')} | \`src/part-${n}.ts\`, ` +
      `\`tests/part-${n}.test.ts\` | \`tests/part-${n}.test.ts\` |`;
  });
  return `## Summary

The order list gets an export, in ${count} changes.

## Deliverables

| Id | Change | Criteria | Files | Check |
|---|---|---|---|---|
${rows.join('\n')}

${COMMANDS}`;
}

function version(root, type, number, file, text) {
  const dir = path.join(root, type, 'main', `v${number}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
}

// listVersion adds version number of type, which the run run wrote, to the index.json at file,
// as qory lists a stored version. The qory stub runs it after each push. decision is the id
// of the note of `--decision`, whose time notes.json beside file has, or none.
function listVersion(file, type, number, run, decision) {
  const fs = require('node:fs');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  let entry = index.artifacts.find((one) => one.type === type);
  if (!entry) {
    entry = { type, name: 'main', approved_version: null, newest_version: null, versions: [] };
    index.artifacts.push(entry);
  }
  // A criteria version has the time of its push, so that it is later than the record of the
  // change that it stores, and so has a version of the demo scenarios after the first.
  const path = require('node:path');
  const pushed = type === 'acceptance-criteria' ||
    (type === 'demo-scenarios' && Number(number) > 1);
  // A feedback version is stored after the comment that it sorts, COMMENT_AT.
  const fixed = type === 'feedback' ? '2026-11-20T10:00:00Z' : '2026-11-18T10:00:00Z';
  const stored = { id: `av_${type}${number}`, number: Number(number),
    writer: { kind: 'run', run_id: run || 'run-0' },
    at: pushed ? new Date().toISOString() : fixed };
  if (decision) {
    const notes = JSON.parse(fs.readFileSync(path.join(path.dirname(file), 'notes.json'), 'utf8'));
    stored.decision = decision;
    stored.decision_at = notes.find((one) => one.id === decision).at;
  }
  entry.versions.push(stored);
  entry.newest_version = Math.max(...entry.versions.map((one) => one.number));
  // Qory Apiary serves as approved the highest criteria version that is linked and above each
  // version that an approval lists: linked to a person's note, its `decision`, or to a record
  // of a change in the newest questions, not withdrawn, also when a member answered it, that
  // the run of the push decided about the criteria. The stub does the same, with the number of
  // a run as the digits of its id. Qory Apiary reads the link at each request, so the stub
  // reads it again after a push of the questions too, there for the link of a record only: a
  // test lists questions beside a version with a `decision` that it keeps unapproved.
  const linkable = 'acceptance-criteria';
  const criteria = index.artifacts.find((one) => one.type === linkable);
  if (criteria && (type === linkable || type === 'questions')) {
    const base = path.join(path.dirname(file), 'questions', 'main');
    const newest = fs.existsSync(base) ? Math.max(...fs.readdirSync(base)
      .map((name) => Number(name.slice(1)))) : 0;
    const asked = newest ? JSON.parse(fs.readFileSync(path.join(base, `v${newest}`,
      'questions.json'), 'utf8')).questions : [];
    const recorded = (one) => asked.some((each) => each.state !== 'withdrawn' &&
      each.decision && typeof each.decision.changed === 'string' && each.about &&
      each.decision.run === Number(String(one.writer.run_id).replace(/\D/g, '')) &&
      each.about.type === linkable && (each.about.name || 'main') === 'main');
    const listed = Math.max(0, ...criteria.versions
      .filter((one) => (one.approvals || []).length).map((one) => one.number));
    const linked = criteria.versions.filter((one) => one.number > listed &&
      ((type === linkable && typeof one.decision === 'string') || recorded(one)))
      .map((one) => one.number);
    if (linked.length) {
      criteria.approved_version = criteria.versions
        .find((one) => one.number === Math.max(...linked)).id;
    }
  }
  fs.writeFileSync(file, JSON.stringify(index));
}

// work returns a new checkout with one commit, which has the files src/part-<N>.ts of the
// plans of planOf, an artifact folder with the approved version 1 of the acceptance criteria, a
// store with the same, and a qory stub.
function work() {
  const w = { repo: fresh('repo'), artifacts: fresh('artifacts'), store: fresh('store'),
    bin: fresh('bin') };
  const index = { version: 1, artifacts: [{ type: 'acceptance-criteria', name: 'main',
    stage_id: 'st_1', approved_version: 'av_ac1', newest_version: 1, changed_after_approval: false,
    versions: [{ id: 'av_ac1', number: 1, writer: { kind: 'run', run_id: 'run_0' },
      at: '2026-11-18T09:00:00Z', files: [],
      approvals: [{ by: { name: 'Sam Example' }, stage_id: 'st_1', at: APPROVED_AT }] }] }] };
  for (const root of [w.artifacts, w.store]) {
    fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index));
    version(root, 'acceptance-criteria', 1, 'acceptance-criteria.json', CRITERIA_JSON);
  }
  w.log = path.join(w.bin, 'log');
  fs.writeFileSync(path.join(w.bin, 'index.js'),
    `${listVersion}\nlistVersion(...process.argv.slice(2));\n`);
  w.qory = path.join(w.bin, 'qory');
  // A push runs the push check of the type in the store, then stores the next version. A pull
  // of build-ledger copies the store into the artifact folder, as qory does.
  fs.writeFileSync(w.qory, `#!/bin/sh
printf '%s\\n' "$*" >> '${w.log}'
case "$1 $2" in
'artifact push')
  case "$3" in
  build-ledger|build-plan|acceptance-criteria|demo-scenarios) program='${PUSH}';;
  questions) program='${CORE_PUSH}';;
  *) exit 9;;
  esac
  cd '${w.store}' || exit 1
  # qory gives the push check of a run the copy of inputs.json, here push-inputs.json.
  if [ -f '${w.bin}/push-inputs.json' ]; then
    '${process.execPath}' "$program" push "$3" --inputs '${w.bin}/push-inputs.json' "$4" >&2 ||
      exit 1
  else
    '${process.execPath}' "$program" push "$3" "$4" >&2 || exit 1
  fi
  n=0
  for dir in "$3"/main/v*; do [ -d "$dir" ] && n=$((n + 1)); done
  n=$((n + 1))
  mkdir -p "$3/main/v$n" && cp "$4" "$3/main/v$n/$(basename "$4")"
  decision=''
  [ "$5" = '--decision' ] && decision="$6"
  '${process.execPath}' '${path.join(w.bin, 'index.js')}' '${w.store}/index.json' "$3" "$n" \\
    "$QORY_RUN_ID" "$decision"
  echo "Pushed $3 version $n."
  exit 0;;
'artifact pull')
  rm -rf "$ARTIFACTS/build-ledger"
  [ -d '${w.store}/build-ledger' ] && cp -R '${w.store}/build-ledger' "$ARTIFACTS/"
  echo "$ARTIFACTS/"
  exit 0;;
'run verdict')
  exit 0;;
esac
exit 9
`, { mode: 0o755 });
  w.env = {
    ...process.env, HOME: fresh('home'), GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Sam Example', GIT_AUTHOR_EMAIL: 'sam@example.com',
    GIT_COMMITTER_NAME: 'Sam Example', GIT_COMMITTER_EMAIL: 'sam@example.com',
  };
  git(w.repo, w.env, 'init', '-q');
  fs.writeFileSync(path.join(w.repo, 'README.md'), 'The shop.\n');
  fs.mkdirSync(path.join(w.repo, 'src'));
  for (const [at] of CHANGES.entries()) {
    fs.writeFileSync(path.join(w.repo, 'src', `part-${at + 1}.ts`), 'export {};\n');
  }
  git(w.repo, w.env, 'add', 'README.md', 'src');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Start');
  return w;
}

function git(repo, env, ...argv) {
  const ran = childProcess.spawnSync('git', ['-C', repo, ...argv], { env, encoding: 'utf8' });
  assert.equal(ran.status, 0, ran.stderr);
  return ran.stdout.trim();
}

// PLUGIN has the layout of the composed plugin that the checks script reads: the agents of both
// modules, the skill that the reviewers' Expected output names, and the skill that adds the
// types of software-factory.
const PLUGIN = path.join(tmp, 'plugin');
fs.mkdirSync(path.join(PLUGIN, 'agents'), { recursive: true });
for (const module of ['core', 'software-factory']) {
  fs.cpSync(path.join(MODULES, module, 'agents'), path.join(PLUGIN, 'agents'), { recursive: true });
}
fs.cpSync(path.join(CORE, 'skills/reviewing-drafts'), path.join(PLUGIN, 'skills/reviewing-drafts'),
  { recursive: true });
fs.cpSync(path.join(SOFTWARE, 'skills/running-a-software-workflow'),
  path.join(PLUGIN, 'skills/running-a-software-workflow'), { recursive: true });

// session returns a call of the checks script in a run of the stub, from the checkout. The
// script starts from PLUGIN in a harness home of the run, whose inputs.json has the run's ID,
// which the checks read.
let runs = 0;
function session(w, artifacts = w.artifacts) {
  const run = `run-${++runs}`;
  const env = { ...w.env, ARTIFACTS: w.artifacts, QORY_RUN_ID: run };
  delete env.QORY_SESSION;
  const home = fresh('home');
  composed.runHome(home, { run_id: run });
  const plugin = composed.pluginAt(home, PLUGIN);
  const call = (...argv) => {
    let out = '';
    let err = '';
    const first = watch();
    const status = main(argv, {
      cwd: w.repo, artifacts: [artifacts], env, plugin, qory: w.qory, spawn: viaSh,
      out: { write: (text) => { out += text; } },
      err: { write: (text) => { err += text; } },
      firstLine: first.firstLine,
    });
    // check exits 0 with findings, which its line on stderr counts.
    first.check(status, err, status !== 0
      || (argv[0] === 'check' && /; [1-9]\d* findings?\.\n?$/.test(err)));
    return { status, out, err, lines: out.split('\n').filter(Boolean) };
  };
  call.run = run;
  return call;
}

// qory runs a command of the stub, as the session runs `<qory> ...`, through /bin/sh.
function qory(w, call, ...argv) {
  const ran = childProcess.spawnSync('/bin/sh', [w.qory, ...argv], {
    cwd: w.repo, encoding: 'utf8', env: { ...w.env, ARTIFACTS: w.artifacts, QORY_RUN_ID: call.run },
  });
  return { status: ran.status, out: ran.stdout, err: ran.stderr };
}

// latestLedger reads the newest build-ledger version in the store.
function latestLedger(w) {
  const base = path.join(w.store, 'build-ledger/main');
  const newest = fs.readdirSync(base).map((name) => Number(name.slice(1))).sort((a, b) => a - b).at(-1);
  return JSON.parse(read(base, `v${newest}`, 'build-ledger.json'));
}

const logOf = (w) => fs.readFileSync(w.log, 'utf8').split('\n').filter(Boolean);

function report(w, name, text) {
  const file = path.join(w.artifacts, '.reports', `${name}.md`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

// The files of the step: any files, as the ledger tests give them.
function stepFiles() {
  const dir = fresh('inputs');
  return ['criteria.json', 'spec.md'].map((name) => {
    fs.writeFileSync(path.join(dir, name), `The ${name} of the step.\n`);
    return path.join(dir, name);
  });
}

const EXPLORER = 'What you searched:\n- export in src\n\nFacts:\n- src/orders.ts:4: the order list\n' +
  '- package.json:7: the test script\n\ndone\n';

const PLANNER = 'What you read:\n- /tmp/qory-artifacts/in/inputs.json\n\nFiles:\n- build-plan.md\n\n' +
  'done\n';

// inputsOf writes the inputs file of a session of w, and returns its path.
function inputsOf(w) {
  const inputs = path.join(fresh('in'), 'inputs.json');
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {},
    start_commits: [{ path: w.repo, commit: git(w.repo, w.env, 'rev-parse', 'HEAD') }],
    start_artifacts: fresh('start') } }));
  return inputs;
}

// begin starts the step plan, after resume, as the skill lists.
function begin(w, call) {
  const resumed = call('resume');
  assert.equal(resumed.status, 0, resumed.out);
  const begun = call('step', 'begin', 'plan', 'plan-implementation', '--inputs', inputsOf(w),
    ...stepFiles());
  assert.equal(begun.status, 0, begun.out);
  assert.match(begun.lines[0], /^Run plan as pass 1: start its agent, then run step end\.$/);
}

// pushInputs writes the copy of inputs.json that the stub gives the push check, with qory as
// its member qory and no extensions, or no copy when qory is null.
// more has the other members of the file, such as track.
function pushInputs(w, qory, more = {}) {
  const file = path.join(w.bin, 'push-inputs.json');
  if (qory === null) {
    if (fs.existsSync(file)) fs.renameSync(file, `${file}.off-${++folders}`);
    return;
  }
  fs.writeFileSync(file, JSON.stringify({ ...more,
    qory: { harness_extensions: {}, ...qory } }));
}

// ---- The workflow that may push a build plan -----------------------------------------------

test('only plan-implementation and implement-plan push a build plan: another workflow is stopped',
  () => {
  const w = work();
  const call = session(w);
  const file = path.join(w.artifacts, 'build-plan.md');
  fs.writeFileSync(file, planOf(7));
  const versions = () => {
    const dir = path.join(w.store, 'build-plan', 'main');
    return fs.existsSync(dir) ? fs.readdirSync(dir).length : 0;
  };
  const push = () => qory(w, call, 'artifact', 'push', 'build-plan', file);
  for (const name of ['review-implementation', 'analyze-feedback', 'write-acceptance-checks',
    'implement-fast-track']) {
    pushInputs(w, { workflow: { name, judges: true } });
    const stopped = push();
    assert.notEqual(stopped.status, 0, stopped.err);
    assert.equal(stopped.err.split('\n')[0], `Leave the build plan to plan-implementation: ` +
      `${name} ` +
      'may not push one.');
    assert.equal(versions(), 0);
  }
  // A copy of inputs.json that names no workflow fails closed.
  for (const qory of [{}, { workflow: {} }, { workflow: { name: 7 } }, { workflow: 'x' }]) {
    pushInputs(w, qory);
    const stopped = push();
    assert.notEqual(stopped.status, 0, stopped.err);
    assert.deepEqual(stopped.err.split('\n').slice(0, 2), ['Leave the build plan to ' +
      'plan-implementation: only plan-implementation and implement-plan may push one.',
    '  The inputs have no workflow name, ' +
      'so the push check cannot tell which workflow pushes it.']);
    assert.equal(versions(), 0);
  }
  // A copy of inputs.json that cannot be read fails closed, with a cause that says so.
  fs.writeFileSync(path.join(w.bin, 'push-inputs.json'), '{ not json');
  const unread = push();
  assert.notEqual(unread.status, 0, unread.err);
  const [fix, cause] = unread.err.split('\n');
  assert.equal(fix, 'Leave the build plan to plan-implementation: only plan-implementation and ' +
    'implement-plan may push one.');
  assert.match(cause, /^ {2}The inputs file cannot be read: .+, so the push check cannot tell /);
  assert.equal(versions(), 0);
  // A push of plan-implementation is stored, and so is a push without the copy, outside a run.
  pushInputs(w, { workflow: { name: 'plan-implementation', judges: true } });
  const planned = push();
  assert.equal(planned.status, 0, planned.err);
  assert.equal(versions(), 1);
  pushInputs(w, null);
  const outside = push();
  assert.equal(outside.status, 0, outside.err);
  assert.equal(versions(), 2);
  // A push of implement-plan is stored when it keeps the plan of version 2, and stopped
  // when it changes a row that is not built.
  pushInputs(w, { workflow: { name: 'implement-plan', judges: false } });
  const kept = push();
  assert.equal(kept.status, 0, kept.err);
  assert.equal(versions(), 3);
  fs.writeFileSync(file, planOf(7).replace('`src/part-2.ts`, ', ''));
  const moved = push();
  assert.notEqual(moved.status, 0, moved.err);
  assert.equal(moved.err.split('\n')[0], 'Keep the Id, Change, Criteria and Check of d-2, and ' +
    'each path of its Files.');
  assert.equal(versions(), 3);
});

// ---- A criterion that the planner rewords --------------------------------------------------

// A stage of Build, where the criteria are locked.
const BUILD_STAGE = { id: 'st_1', name: 'Build', slug: 'build', round: 1, rounds: 3,
  state: 'running', criteria_locked: true };

// rewordRecord returns the record of the change of ac-2 that the run of call decided at the
// time at: a decided question of the kind criterion, with the second option of the data.
function rewordRecord(call, at, more = {}) {
  const what = 'AC-2 now says "per order line", not "per order".';
  const why = 'An order with two products has two lines in the export.';
  const run = Number(call.run.replace(/\D/g, ''));
  return { id: 'q1', question: 'What changed for AC-2, "The file has one row per order"?',
    about: { type: 'acceptance-criteria', name: 'main', item: 'ac-2' },
    options: [{ title: what, explanation: why },
      { ...JSON.parse(read(CORE, 'skills/running-a-workflow/change-records.json')).undo }],
    state: 'decided', asked: { run, at },
    decision: { option: what, reason: why, changed: 'criterion', run, at }, ...more };
}

// pulled copies the index, the criteria and the questions of the store of w into its artifact
// folder, as a pull does.
function pulled(w) {
  fs.copyFileSync(path.join(w.store, 'index.json'), path.join(w.artifacts, 'index.json'));
  for (const type of ['acceptance-criteria', 'questions', 'demo-scenarios']) {
    if (fs.existsSync(path.join(w.store, type))) {
      fs.cpSync(path.join(w.store, type), path.join(w.artifacts, type), { recursive: true });
    }
  }
}

// rewording returns a work in a session of plan-implementation in a stage that locks the criteria,
// after step begin, with the draft of the criteria at the top of the artifact folder: the copy
// of version 1 with the words of ac-2 changed by the planner.
function rewording() {
  const w = work();
  fs.writeFileSync(path.join(w.store, 'notes.json'), '[]');
  fs.writeFileSync(path.join(w.store, 'stage.json'), JSON.stringify(BUILD_STAGE));
  pushInputs(w, { workflow: { name: 'plan-implementation', judges: true } });
  const call = session(w);
  begin(w, call);
  const draft = path.join(w.artifacts, 'acceptance-criteria.json');
  fs.writeFileSync(draft, CRITERIA_JSON.replace('one row per order.', 'one row per order line.'));
  const push = (type, file) => qory(w, call, 'artifact', 'push', type, file);
  const record = (...questions) => {
    const file = path.join(w.artifacts, 'questions.json');
    fs.writeFileSync(file, JSON.stringify({ questions }));
    const stored = push('questions', file);
    assert.equal(stored.status, 0, stored.err);
    pulled(w);
  };
  const approved = () => JSON.parse(read(w.store, 'index.json')).artifacts
    .find((one) => one.type === 'acceptance-criteria').approved_version;
  return { w, call, draft, push, record, approved };
}

const NEW_WORDS = (text) => text.replaceAll('one row per order"', 'one row per order line"');
// The time of a record that a run decides before its first push: the largest `at` of the
// index.json of work, which check questions takes as the latest time of a new decision.
const earlier = () => T;
// The same after a feedback version: the time that listVersion gives each of them.
const FED_AT = '2026-11-20T10:00:00Z';

test('the planner rewords a criterion: the record first, then the criteria, and the plan ' +
  'follows the new words', () => {
  const { w, call, draft, push, record, approved } = rewording();
  // With no record, the push check refuses the change, and the approved version stays.
  const refused = push('acceptance-criteria', draft);
  assert.notEqual(refused.status, 0, refused.err);
  assert.match(refused.err, /^Leave ac-2 as version 1 has it, or ask a question about each: /);
  assert.equal(approved(), 'av_ac1');
  // With the record of this run in the questions, the push stores version 2, and Qory Apiary
  // serves it as the approved version.
  const first = rewordRecord(call, earlier());
  record(first);
  const stored = push('acceptance-criteria', draft);
  assert.equal(stored.status, 0, stored.err);
  assert.equal(stored.out, 'Pushed acceptance-criteria version 2.\n');
  assert.equal(approved(), 'av_acceptance-criteria2');
  pulled(w);
  // The plan is checked against version 2: the earlier words are a finding.
  const plan = path.join(w.artifacts, 'build-plan.md');
  fs.writeFileSync(plan, planOf(7));
  const old = call('check', 'build-plan', plan);
  assert.equal(old.status, 0, old.out);
  assert.deepEqual(old.lines.slice(0, 2), ['Quote AC-2 in d-2 of build-plan.md as its first ' +
    'sentence.', '  The first sentence of AC-2 is "The file has one row per order line".']);
  fs.writeFileSync(plan, NEW_WORDS(planOf(7)));
  const checked = call('check', 'build-plan', plan);
  assert.equal(checked.status, 0, checked.out);
  // The planner's report lists the criteria file and the change, in the shape of its agent.
  const told = call('report', 'build-planner', report(w, 'build-planner-1',
    'What you read:\n- /tmp/qory-artifacts/in/inputs.json\n\nFiles:\n- build-plan.md\n' +
    '- acceptance-criteria.json\n\nChanged:\n- ac-2: AC-2 now ' +
    'says "per order line", not "per order". Why: An order with two products has two lines ' +
    'in the export.\n\ndone\n'));
  assert.equal(told.status, 0, told.out);
  // The step that began on version 1 goes on to its review, with no new step begin.
  const named = call('step', 'end', 'plan', 'done');
  assert.equal(named.status, 0, named.out);
  assert.match(named.lines[0], /^Start plan-reviewer on build-plan\.md, then run step end/);
  // The record opens no second change: it is earlier than version 2.
  fs.writeFileSync(draft, read(draft).replace('per order line.', 'per line of an order.'));
  const second = push('acceptance-criteria', draft);
  assert.notEqual(second.status, 0, second.err);
  assert.match(second.err, /^Leave ac-2 as version 2 has it, or ask a question about each: /);
  // The questions take a further record after the criteria changed. Its time is the largest
  // `at` of index.json, as the run takes it: the time of version 2.
  const largest = JSON.parse(read(w.artifacts, 'index.json')).artifacts
    .flatMap((one) => one.versions.map((each) => each.at)).sort().at(-1);
  assert.equal(largest, JSON.parse(read(w.artifacts, 'index.json')).artifacts[0].versions
    .find((one) => one.number === 2).at);
  record(first, { ...rewordRecord(call, largest), id: 'q2' });
  const third = push('acceptance-criteria', draft);
  assert.equal(third.status, 0, third.err);
  assert.equal(approved(), 'av_acceptance-criteria3');
});

test('a comment adds a criterion: the criteria first, then its record, and the plan reads ' +
  'the new version', () => {
  const { w, call, draft, push, record, approved } = rewording();
  const added = JSON.parse(CRITERIA_JSON);
  added.criteria.push({ id: 'ac-5', text: 'The file has a row for the hours of the phone line.',
    check: 'Tests' });
  fs.writeFileSync(draft, `${JSON.stringify(added, null, 2)}\n`);
  // With no point that adds it, the push check refuses the new criterion.
  const refused = push('acceptance-criteria', draft);
  assert.notEqual(refused.status, 0, refused.err);
  assert.match(refused.err, /^Take out ac-5, or ask a question about it: /);
  const feedback = { sources: [COMMENT], points: [{ ...WORDS_FIX, item: 'ac-5',
    criterion: 'add', change: 'Add a row for the hours of the phone line.' }] };
  for (const store of [w.store, w.artifacts]) {
    version(store, 'feedback', 1, 'feedback.json', JSON.stringify(feedback));
    listVersion(path.join(store, 'index.json'), 'feedback', 1, 'run-0');
  }
  const stored = push('acceptance-criteria', draft);
  assert.equal(stored.status, 0, stored.err);
  assert.equal(stored.out, 'Pushed acceptance-criteria version 2.\n');
  // Until the questions have the record, Qory Apiary serves version 1.
  assert.equal(approved(), 'av_ac1');
  pulled(w);
  // The record follows, about the criterion that version 2 has, with the time that the run
  // takes for it: the largest `at` of index.json.
  const largest = JSON.parse(read(w.artifacts, 'index.json')).artifacts
    .flatMap((one) => one.versions.map((each) => each.at)).sort().at(-1);
  const what = 'AC-5 is new: the file has a row for the hours of the phone line.';
  const first = rewordRecord(call, largest, { question: 'What changed for AC-5, "The file ' +
    'has a row for the hours of the phone line"?',
  about: { type: 'acceptance-criteria', name: 'main', item: 'ac-5' } });
  first.options[0].title = what;
  first.decision.option = what;
  record(first);
  assert.equal(approved(), 'av_acceptance-criteria2');
  // The plan is checked against version 2, with no line about newer criteria.
  const plan = path.join(w.artifacts, 'build-plan.md');
  fs.writeFileSync(plan, planOf(7));
  const checked = call('check', 'build-plan', plan);
  assert.doesNotMatch(checked.out, /newer criteria/);
  assert.match(checked.out, /AC-5|ac-5/);
  // The point adds no second criterion, and its record opens no change of the new words.
  added.criteria.push({ id: 'ac-6', text: 'The file has a row for the fax line.',
    check: 'Tests' });
  fs.writeFileSync(draft, `${JSON.stringify(added, null, 2)}\n`);
  assert.match(push('acceptance-criteria', draft).err, /^Take out ac-6, or ask a question/);
  added.criteria.pop();
  added.criteria[4].text = 'The file has two rows for the hours of the phone line.';
  fs.writeFileSync(draft, `${JSON.stringify(added, null, 2)}\n`);
  assert.match(push('acceptance-criteria', draft).err, /^Leave ac-5 as version 2 has it, /);
});

test('a record of another run, a withdrawn record and a removal leave the approved ' +
  'criteria', () => {
  // A record that another run decided links no version of this run: the push check opens the
  // criterion, as it has no number of the run, and Qory Apiary keeps the approved version.
  const other = rewording();
  other.record({ ...rewordRecord(other.call, earlier()), asked: { run: 900, at: earlier() },
    decision: { ...rewordRecord(other.call, earlier()).decision, run: 900 } });
  assert.equal(other.push('acceptance-criteria', other.draft).status, 0);
  assert.equal(other.approved(), 'av_ac1');
  pulled(other.w);
  // The run then builds on version 1, and asks nothing about version 2: a plan with the
  // words of version 2 gets the line to quote version 1.
  const plan = path.join(other.w.artifacts, 'build-plan.md');
  fs.writeFileSync(plan, NEW_WORDS(planOf(7)));
  const checked = other.call('check', 'build-plan', plan);
  assert.equal(checked.status, 0, checked.out);
  assert.equal(checked.lines[0], 'Quote AC-2 in d-2 of build-plan.md as its first sentence.');
  assert.doesNotMatch(checked.out, /Ask a question/);
  // A withdrawn record opens nothing.
  const withdrawn = rewording();
  const gone = rewordRecord(withdrawn.call, earlier());
  withdrawn.record(gone);
  withdrawn.record({ ...gone, state: 'withdrawn' });
  assert.notEqual(withdrawn.push('acceptance-criteria', withdrawn.draft).status, 0);
  assert.equal(withdrawn.approved(), 'av_ac1');
  // A record opens no removal, and no push of another workflow.
  const removal = rewording();
  removal.record(rewordRecord(removal.call, earlier()));
  const doc = JSON.parse(CRITERIA_JSON);
  doc.criteria[1].removed = { reason: 'The build cannot meet it.' };
  fs.writeFileSync(removal.draft, `${JSON.stringify(doc, null, 2)}\n`);
  const removed = removal.push('acceptance-criteria', removal.draft);
  assert.notEqual(removed.status, 0, removed.err);
  assert.match(removed.err, /^Leave ac-2 as version 1 has it/);
  fs.writeFileSync(removal.draft, CRITERIA_JSON.replace('per order.', 'per order line.'));
  pushInputs(removal.w, { workflow: { name: 'implement-plan', judges: false } });
  assert.notEqual(removal.push('acceptance-criteria', removal.draft).status, 0);
  pushInputs(removal.w, { workflow: { name: 'plan-implementation', judges: true } });
  assert.equal(removal.push('acceptance-criteria', removal.draft).status, 0);
  assert.equal(removal.approved(), 'av_acceptance-criteria2');
});

// library returns the Context of core and due of lib/demo-due.cjs, loaded as the checks
// script loads them.
function library() {
  const core = path.join(CORE, 'skills/running-a-workflow/lib');
  const skill = path.join(SOFTWARE, 'skills/running-a-software-workflow');
  const { changeKindsOf, changeSecond } = require(path.join(core, 'registry.cjs')).LIBRARY;
  const lib = { ...['base', 'context', 'markdown', 'plugin', 'run-id']
    .reduce((all, name) => ({ ...all, ...require(path.join(core, `${name}.cjs`)) }), {}),
  changeKindsOf, changeSecond };
  Object.assign(lib, require(path.join(skill, 'lib/documents.cjs'))(lib));
  Object.assign(lib, require(path.join(skill, 'lib/build.cjs'))(lib));
  return { Context: lib.Context, demoDue: require(path.join(skill, 'lib/demo-due.cjs'))(lib).due,
    undoBase: lib.undoBase };
}

// SCENES returns demo scenarios with scenario-1, which shows ac-2 with words.
const SCENES = (words) => `## Summary

One scenario shows the export file.

### scenario-1: The export file

Intro: The member exports the orders and opens the file.

Starting state: the member \`sam@example.com\` signs in. The order list is open.

| Step | Action | What the viewer sees | Screen |
|---|---|---|---|
| 1 | Open the export file. | The file has one row ${words}. | \`export-file\` |

Shows: ac-2
`;

test('the planner rewords a criterion that a demo checks: the push needs the record of ' +
  'its demo, and the skill changes the scenario', () => {
  // Catches: a criterion that a demo checks with new words and a scenario that no step of
  // the run changes.
  const demoed = (text) => text.replace('"text": "The file has one row per order.",\n' +
    '      "check": "Tests"', '"text": "The file has one row per order.",\n' +
    '      "check": "Demo: The export file"');
  assert.notEqual(demoed(CRITERIA_JSON), CRITERIA_JSON);
  const { w, call, draft, push, record, approved } = rewording();
  for (const root of [w.artifacts, w.store]) {
    version(root, 'acceptance-criteria', 1, 'acceptance-criteria.json', demoed(CRITERIA_JSON));
    version(root, 'demo-scenarios', 1, 'demo-scenarios.md', SCENES('per order'));
    listVersion(path.join(root, 'index.json'), 'demo-scenarios', 1, 'run-0');
  }
  fs.writeFileSync(draft, demoed(CRITERIA_JSON).replace('per order.', 'per order line.'));
  const first = rewordRecord(call, earlier());
  const what = 'The demo now shows one row for each order line.';
  const why = 'The criterion that it shows changed.';
  const scene = { ...first, id: 'q2', question: 'What changed in the demo "The export file"?',
    about: { type: 'demo-scenarios', name: 'main', item: 'scenario-1' },
    options: [{ title: what, explanation: why }, first.options[1]],
    decision: { ...first.decision, option: what, reason: why, changed: 'demo' } };
  // The record of the criterion alone does not open it.
  record(first);
  const refused = push('acceptance-criteria', draft);
  assert.notEqual(refused.status, 0, refused.err);
  assert.match(refused.err, /^Leave ac-2 as version 1 has it/);
  assert.equal(approved(), 'av_ac1');
  // The questions check takes the record of the demo in the words of its kind, and the push
  // of the criteria then passes; another check of the criterion never does.
  record(first, scene);
  fs.writeFileSync(draft, CRITERIA_JSON.replace('per order.', 'per order line.'));
  assert.notEqual(push('acceptance-criteria', draft).status, 0);
  fs.writeFileSync(draft, demoed(CRITERIA_JSON).replace('per order.', 'per order line.'));
  const stored = push('acceptance-criteria', draft);
  assert.equal(stored.status, 0, stored.err);
  assert.equal(approved(), 'av_acceptance-criteria2');
  // The scenario is due from the record on: the criteria have the new words, and no version
  // of the demo scenarios is later than the record. The push of the scenarios ends it, also
  // with the text that the newest version has.
  pulled(w);
  const lib = library();
  const due = () => lib.demoDue(new lib.Context(w.artifacts, 'check', '/tmp'), null);
  assert.deepEqual(due(), ['scenario-1']);
  const scenes = path.join(w.artifacts, 'demo-scenarios.md');
  fs.writeFileSync(scenes, SCENES('per order line'));
  const sent = push('demo-scenarios', scenes);
  assert.equal(sent.status, 0, sent.err);
  assert.equal(sent.out, 'Pushed demo-scenarios version 2.\n');
  // The check reads the artifact folder, so the scenario stays due until the pull that
  // step 4 of the skill has after the push.
  assert.deepEqual(due(), ['scenario-1']);
  pulled(w);
  assert.deepEqual(due(), []);
  assert.ok(section(skill('workflow-plan-implementation'), 'A criterion that a demo checks')
    .replace(/\s+/g, ' ').includes('<folder>/demo-scenarios.md ``` Then pull.'));
  const log = read(w.log).split('\n').filter((line) => line.startsWith('artifact push'))
    .map((line) => line.split(' ')[2]);
  assert.deepEqual(log.slice(-4),
    ['questions', 'acceptance-criteria', 'acceptance-criteria', 'demo-scenarios']);
  const kinds = JSON.parse(read(SOFTWARE, 'skills/running-a-software-workflow/change-kinds.json'));
  assert.deepEqual(kinds.find((one) => one.kind === 'demo'), { kind: 'demo',
    type: 'demo-scenarios', question: 'What changed in the demo "<words>"?' });
  // The skill records the demo with the criterion, and writes, reviews and pushes the
  // scenario after the criteria, in that order.
  const flat = (text) => text.replace(/\s+/g, ' ').trim();
  const text = skill('workflow-plan-implementation');
  const reword = flat(section(text, 'A criterion that the planner rewords'));
  assert.ok(reword.includes('For a criterion whose `check` starts with `Demo: `, add the ' +
    'record of step 1 of "A criterion that a demo checks" to the same push.'), reword);
  assert.ok(reword.includes('do steps 2 to 4 of "A criterion that a demo checks".'));
  const shown = flat(section(text, 'A criterion that a demo checks'));
  const places = ['1. Record the change of the scenario with that of the criterion',
    '2. After the criteria are pushed, copy the newest `demo-scenarios`',
    'Start ${qory:agents/scenario-writer}', '3. Run `check demo-scenarios',
    '${qory:agents/scenario-reviewer}', '4. Push the scenarios, also when the writer ' +
    'changed nothing, with no `--decision`', '<qory> artifact push ' +
    'demo-scenarios <folder>/demo-scenarios.md', 'When the check at the end of the session ' +
    'prints "Write scenario-N again from its criteria, and push the demo scenarios."', 'with ' +
    '`null` as `before` and its row as `after`']
    .map((one) => shown.indexOf(one));
  assert.ok(places.every((at, n) => at >= 0 && (n === 0 || at > places[n - 1])),
    JSON.stringify(places));
  // One review of all reworded scenarios of the pass, and one count per scenario that the end
  // check asks to write again.
  const all = shown.indexOf('with `plan-implementation-<n>-scenario-reviewer` as `<name>`');
  const again = shown.indexOf('In step 3, count the start with ' +
    '`plan-implementation-<id>-scenario-reviewer` as `<name>`, with the scenario\'s id, such ' +
    'as `plan-implementation-scenario-2-scenario-reviewer`.');
  assert.ok(all > 0 && all < places[7] && again > places[8], shown);
  // The other scenarios follow a changed criterion too, with the note as the link and no record.
  assert.ok(flat(section(text, 'The order of the run')).includes('before step 5. Then, with the ' +
    'line "Scenarios to check:" of the last `changes`, do "The demos of a changed criterion".'));
  const others = flat(section(text, 'The demos of a changed criterion'));
  assert.ok(others.includes('Skip this section when this session pushed the demo scenarios. ' +
    'Otherwise do steps 2 to 4 of "A criterion that a demo checks" once, with no record and no ' +
    'question.'), others);
  assert.ok(others.includes('the push of step 4 has `--decision <decision>`'), others);
  assert.ok(shown.includes('has `scenarios`, take its `points` instead'), shown);
  const made = flat(section(skill('running-a-software-workflow'), 'A change an agent made'));
  assert.ok(made.includes('`demo`: one more record for a reworded criterion that a demo ' +
    'checks, `<about>` `{"type": "demo-scenarios", "name": "main", "item": "<scenario-N>"}`'),
  made.slice(0, 200));
});

// Shape writes the proposal and the criteria of a work item taken in from a change request,
// and Build builds from those criteria, as for a ticket.
test('a work item from a change request that went through Shape builds from its criteria', () => {
  const w = work();
  for (const root of [w.artifacts, w.store]) {
    const file = path.join(root, 'index.json');
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    index.artifacts.push({ type: 'change-description', name: 'main', approved_version: null,
      newest_version: 1, versions: [{ id: 'av_cd1', number: 1, writer: { kind: 'apiary' },
        at: T, files: [], approvals: [] }] });
    fs.writeFileSync(file, JSON.stringify(index));
    version(root, 'change-description', 1, 'change-description.md',
      '# Export the orders\n\nThe list gets an export.\n');
    version(root, 'proposal', 1, 'proposal.md', '## Track\n\nStandard track.\n');
    listVersion(file, 'proposal', 1, 'run-0');
  }
  assert.ok(!changesOf(w).includes('no acceptance criteria'));
  const call = session(w);
  const plan = path.join(w.artifacts, 'build-plan.md');
  const none = planOf(1).replace(/^(\| d-1 \| [^|]*\| )[^|]*\|/m, '$1none |');
  assert.ok(none.includes('| none |'));
  fs.writeFileSync(plan, none);
  assert.equal(call('check', 'build-plan', plan).status, 0);
  fs.writeFileSync(plan, planOf(1));
  const all = call('check', 'build-plan', plan);
  assert.equal(all.status, 0, all.out);
});

test('changes counts a criterion that the plan quotes with other words as changed', () => {
  // Catches: after a member undid a reword, with only a lock older than the reword, a run
  // that ends at "No criterion changed" and keeps the plan of the reworded words.
  const w = work();
  withPlan(w);
  withLock(w);
  assert.equal(changesOf(w), NONE);
  const index = path.join(w.artifacts, 'index.json');
  const plan = (number, text) => {
    version(w.artifacts, 'build-plan', number, 'build-plan.md', text);
    listVersion(index, 'build-plan', number, 'run-0');
  };
  // The plan of version 2 was made for the reworded ac-2; the criteria have the approved
  // words again, as the lock has them.
  plan(2, NEW_WORDS(planOf(3)));
  assert.equal(changesOf(w), 'Changed: ac-2.\nChecks to write: ac-2.\nChanges since ' +
    'acceptance-lock version 1: 1 changed, 0 added, 0 removed.\n');
  const record = JSON.parse(read(w.repo, '.qory', 'build', 'changes.json'));
  assert.deepEqual([record.mode, record.changed, record.unchanged],
    ['changes', ['ac-2'], ['ac-1', 'ac-3', 'ac-4']]);
  // The check of a plan in the session lets the planner change the row of that criterion,
  // in a row with a new id, and no row of another criterion.
  const call = session(w);
  const draft = path.join(w.artifacts, 'build-plan.md');
  fs.writeFileSync(draft, planOf(3).replace('| d-2 |', '| d-4 |'));
  const checked = call('check', 'build-plan', draft);
  assert.equal(checked.status, 0, checked.out.slice(0, 600));
  fs.writeFileSync(draft, planOf(3).replace('| d-2 |', '| d-4 |')
    .replace('Add the export service.', 'Add the CSV service.'));
  assert.match(call('check', 'build-plan', draft).out,
    /Restore d-1 of build-plan.md as the newest version has it\.\n/);
  // The plan that quotes the words of the criteria ends it.
  plan(3, planOf(3));
  assert.equal(changesOf(w), NONE);
});

test('a newer criteria version that Qory Apiary does not serve is not built on', () => {
  // Catches: a run that adopts a newer version of a run because it names a note or an
  // answer, while Qory Apiary serves the version before it (1220 (f): nothing adopts it).
  const make = (link, questions = null) => {
    const w = work();
    withPlan(w);
    withLock(w);
    const index = path.join(w.artifacts, 'index.json');
    version(w.artifacts, 'acceptance-criteria', 2, 'acceptance-criteria.json',
      CRITERIA_JSON.replace('one row per order.', 'one row per order line.'));
    const listed = JSON.parse(read(index));
    const criteria = listed.artifacts.find((one) => one.type === 'acceptance-criteria');
    criteria.versions.push({ ...criteria.versions[0], id: 'av_ac2', number: 2,
      at: '2026-11-20T10:00:00Z', ...link });
    criteria.newest_version = 2;
    fs.writeFileSync(index, JSON.stringify(listed));
    if (questions) {
      version(w.artifacts, 'questions', 1, 'questions.json', JSON.stringify({ questions }));
      listVersion(index, 'questions', 1, 'run-0');
    }
    return w;
  };
  const after = '2026-11-20T09:00:00Z';
  const asked = { id: 'q1', question: 'What do you want to do with AC-3, "The file has a ' +
    'header row"?', about: { type: 'acceptance-criteria', name: 'main', item: 'ac-3' },
  options: [{ title: 'Change AC-3', explanation: 'x', proposal: 'The file has a header.' },
    { title: 'Keep it', explanation: 'y' }],
  state: 'answered', asked: { run: 7, at: T },
  answer: { option: 'Change AC-3', by: { name: 'Sam Example' }, at: after } };
  const target = (w) => JSON.parse(read(w.repo, '.qory', 'build', 'changes.json')).target;
  // Version 1 stays the approved version, whatever version 2 has: no link at all; a note
  // after the lock or older than it; a note of another kind; an answer that no question
  // has; and an answer about another criterion than the one that the version changes.
  // Only Qory Apiary counts a link, and then it serves the version as approved.
  for (const [link, questions] of [[{}],
    [{ decision: 'gd_0123456789abcdef', decision_at: after }],
    [{ decision: 'gd_0123456789abcdef', decision_at: '2026-11-17T09:00:00Z' }],
    [{ decision: 'cm_0123456789abcdef', decision_at: after }],
    [{ decision: 'an_0123456789abcdef', decision_at: after }],
    [{ decision: 'an_0123456789abcdef', decision_at: after }, [asked]]]) {
    const w = make(link, questions);
    assert.equal(changesOf(w), NONE, JSON.stringify(link));
    assert.equal(target(w), 1);
  }
});

test('the skill and the planner state the order of a reword, and what stays with a member', () => {
  const flat = (text) => text.replace(/\s+/g, ' ').trim();
  const text = skill('workflow-plan-implementation');
  const order = flat(section(text, 'The order of the run'));
  assert.ok(order.includes('copy `acceptance-criteria` with `<T>` as its version'), order);
  assert.ok(order.includes('After each start of the planner, do "A criterion that the planner ' +
    'rewords" before step 5.'), order);
  const reword = flat(section(text, 'A criterion that the planner rewords'));
  // The record is stored before the criteria, the check runs with the inputs before the push,
  // and `changes` runs again after it.
  const places = ['2. Do "A change an agent made"', 'and push the questions.',
    'Then pull. 3. Run `check acceptance-criteria --inputs <input file> ' +
    '<folder>/acceptance-criteria.json`',
  '4. Push the criteria, with no `--decision`:',
  '<qory> artifact push acceptance-criteria <folder>/acceptance-criteria.json',
  '5. Pull, then run `<skill folder>/checks.cjs changes` again.',
  'Run no second `step begin`.'].map((one) => reword.indexOf(one));
  assert.ok(places.every((at, n) => at >= 0 && (n === 0 || at > places[n - 1])),
    JSON.stringify(places));
  assert.ok(reword.includes('Start the planner at most twice for the findings of steps 3 and ' +
    '4. With a finding left, run `step end plan failed`, push nothing more, and end as ' +
    '"Failures" lists.'), reword);

  const planner = flat(agent('build-planner'));
  const states = (words) => assert.ok(planner.includes(words), words);
  states('When no way does what its words ask, change its words in ' +
    '`acceptance-criteria.json` at the top of the artifact folder');
  states('Change the `text` of that criterion only: no check, no id, no other criterion, and ' +
    'no other byte. List each change under "Changed:". Only when no such words exist, report ' +
    '`Blocked: needs a change to criterion <ac-N>: <the change>`');
  // No wording at all is the withdraw question, and an undone criterion is reworded no more.
  states('when no wording and no other way meets it at all, write `none: <what blocks it>` ' +
    'as `<the change>`.');
  states('"Undo this change", change none of its words, and report that line.');
  // The words of the limit name the same workflow and the same rule.
  assert.ok(read(SOFTWARE, 'skills/running-a-software-workflow/lib/criteria-limit.cjs')
    .includes("const RECORDED_BY = 'plan-implementation';"));
});

test('in change mode, changes run again after a reword names the reworded criterion', () => {
  const { w, call, draft, push, record } = rewording();
  withPlan(w);
  withLock(w);
  assert.equal(changesOf(w), 'No criterion changed since acceptance-lock version 1.\n');
  record(rewordRecord(call, earlier()));
  assert.equal(push('acceptance-criteria', draft).status, 0);
  // The pull brings version 2; the plan and the lock stay as they were.
  pulled(w);
  withPlan(w);
  withLock(w);
  // The plan follows the new words in a row with a new id. A record of change mode that
  // `changes` wrote before the reword is out of date, and the check says so; after the
  // second `changes`, the check passes.
  changed(w, { mode: 'changes', lock: 1, criteria: 1, target: 1, changed: ['ac-1'], added: [],
    removed: [], unchanged: ['ac-2', 'ac-3', 'ac-4'], tests: ['ac-1'], leaves: [], paths: [] });
  const plan = path.join(w.artifacts, 'build-plan.md');
  fs.writeFileSync(plan, NEW_WORDS(planOf(3)).replace('| d-2 |', '| d-4 |'));
  const stale = call('check', 'build-plan', plan);
  assert.equal(stale.status, 0, stale.out);
  assert.equal(stale.lines[0], 'Run checks.cjs changes again: its record is out of date.');
  const out = changesOf(w);
  assert.match(out, /^Changed: ac-2\b/m, out);
  const fresh = call('check', 'build-plan', plan);
  assert.equal(fresh.status, 0, fresh.out);
  // A changed row that lists no changed criterion is still a finding.
  fs.writeFileSync(plan, NEW_WORDS(planOf(3)).replace('| d-2 |', '| d-4 |')
    .replace('Add the export service.', 'Add the CSV service.'));
  assert.match(call('check', 'build-plan', plan).out,
    /Restore d-1 of build-plan.md as the newest version has it\.\n/);
  const written = JSON.parse(read(w.repo, '.qory', 'build', 'changes.json'));
  assert.equal(written.mode, 'changes');
  assert.equal(written.target, 2);
});

// ---- A comment that changes the words of a criterion ----------------------------------------

// A comment of a person with no id that a version can link to, and the fix point that the
// triage of the run sorted it into: it changes the words of ac-2.
const COMMENT_AT = '2026-11-20T09:00:00Z';
const COMMENT = { kind: 'comment', id: 'cm_0123456789abcdef', at: COMMENT_AT,
  by: 'Sam Example', text: 'Write one row per order line.' };
const WORDS_FIX = { id: 'p1', source: COMMENT.id, quote: COMMENT.text, sort: 'fix',
  output: 'acceptance-criteria', item: 'ac-2', change: 'Write one row for each order line.' };
const FED = 'Feedback changes: ac-2.\nFix first: p1: Write one row for each order line.\n';
const NONE = 'No criterion changed since acceptance-lock version 1.\n';

// withFeedback stores data as version 1 of feedback in the artifact folder of w.
function withFeedback(w, data) {
  version(w.artifacts, 'feedback', 1, 'feedback.json', JSON.stringify(data));
  listVersion(path.join(w.artifacts, 'index.json'), 'feedback', 1, 'run-0');
}

// fed returns a work with a plan, a lock of criteria version 1 and a feedback with points.
// questions, when given, are the newest questions, and steps the rows of the build ledger.
function fed(points, { questions = null, steps = null, sources = [COMMENT] } = {}) {
  const w = work();
  withPlan(w);
  withLock(w);
  const index = path.join(w.artifacts, 'index.json');
  withFeedback(w, { sources, points });
  if (questions) {
    version(w.artifacts, 'questions', 1, 'questions.json', JSON.stringify({ questions }));
    listVersion(index, 'questions', 1, 'run-0');
  }
  if (steps) {
    version(w.artifacts, 'build-ledger', 1, 'build-ledger.json', JSON.stringify({ steps }));
    listVersion(index, 'build-ledger', 1, 'run-0');
  }
  return w;
}

test('changes lists the criterion that a comment adds or removes, with the word of its point',
  () => {
    // Catches: a planner that gets no line for a comment that adds or removes a criterion.
    const add = { ...WORDS_FIX, item: 'ac-9', criterion: 'add', change: 'List the hours.' };
    const w = fed([add, { ...WORDS_FIX, id: 'p2', criterion: 'remove', change: 'Drop it.' }]);
    assert.equal(changesOf(w), 'Feedback changes: ac-9, ac-2.\nFix first: p1: Add ac-9: ' +
      'List the hours.\nFix first: p2: Remove ac-2: Drop it.\n' + NONE);
    // A point that adds a criterion that the criteria have, and one with no `criterion` on
    // a criterion that they lack, give no line.
    assert.equal(changesOf(fed([{ ...add, item: 'ac-2' }])), NONE);
    assert.equal(changesOf(fed([{ ...add, criterion: undefined }])), NONE);
    // A record of the new criterion ends no line while the target lacks the criterion: Qory
    // Apiary links a version only to a record of the run that pushed it. A member's answer
    // to that record ends the line.
    const record = { id: 'q5', question: 'What changed for AC-9, "The hours"?',
      about: { type: 'acceptance-criteria', name: 'main', item: 'ac-9' }, state: 'decided',
      decision: { option: 'AC-9 is new.', reason: 'A comment asked for it.',
        changed: 'criterion', run: 1, at: '2026-11-20T10:00:00Z' } };
    assert.equal(changesOf(fed([add], { questions: [record] })),
      'Feedback changes: ac-9.\nFix first: p1: Add ac-9: List the hours.\n' + NONE);
    assert.equal(changesOf(fed([add], { questions: [{ ...record, state: 'answered',
      answer: { option: 'Undo this change', at: '2026-11-20T11:00:00Z' } }] })), NONE);
    // A person approved the criteria after the comment: the limit opens nothing for the
    // point any more, so `changes` lists it no more.
    const passed = fed([add, { ...WORDS_FIX, id: 'p2', criterion: 'remove', change: 'Drop it.' }]);
    const file = path.join(passed.artifacts, 'index.json');
    const index = JSON.parse(read(file));
    index.artifacts.find((one) => one.type === 'acceptance-criteria').versions[0].approvals
      .push({ by: { name: 'Sam Example' }, stage_id: 'st_1', at: '2026-11-21T09:00:00Z' });
    fs.writeFileSync(file, JSON.stringify(index));
    assert.equal(changesOf(passed), NONE);
  });

test('changes lists the criterion whose words a comment asks to change, with its fix point', () => {
  // Catches: a plan-implementation that ends at "No criterion changed" while a person's comment
  // asks for other words of a criterion, so that no planner applies it.
  const w = fed([WORDS_FIX]);
  assert.equal(changesOf(w), FED + NONE);
  const record = JSON.parse(read(w.repo, '.qory', 'build', 'changes.json'));
  // The mode stays as the criteria give it: write-acceptance-checks writes no check for it.
  assert.deepEqual([record.mode, record.feedback, record.tests, record.caused],
    ['none', ['ac-2'], [], []]);
  // Two points on one criterion give it once, each with its line.
  const twice = fed([WORDS_FIX, { ...WORDS_FIX, id: 'p2', change: 'Name the rows lines.' }]);
  assert.equal(changesOf(twice), 'Feedback changes: ac-2.\nFix first: p1: Write one row for ' +
    'each order line.\nFix first: p2: Name the rows lines.\n' + NONE);
  // With a criterion that changed since the lock, the line follows the lines of change mode.
  const moved = fed([{ ...WORDS_FIX, item: 'ac-1', change: 'Save a TSV file.' }]);
  version(moved.artifacts, 'acceptance-criteria', 2, 'acceptance-criteria.json',
    CRITERIA_JSON.replace('one row per order.', 'one row per order line.'));
  const index = path.join(moved.artifacts, 'index.json');
  const listed = JSON.parse(read(index));
  const criteria = listed.artifacts.find((one) => one.type === 'acceptance-criteria');
  criteria.versions.push({ ...criteria.versions[0], id: 'av_ac2', number: 2 });
  Object.assign(criteria, { approved_version: 'av_ac2', newest_version: 2 });
  fs.writeFileSync(index, JSON.stringify(listed));
  assert.equal(changesOf(moved), 'Changed: ac-2.\nChecks to write: ac-2.\nFeedback changes: ' +
    'ac-1.\nFix first: p1: Save a TSV file.\nChanges since acceptance-lock version 1: 1 ' +
    'changed, 0 added, 0 removed.\n');
});

test('a comment on a criterion: the push needs the record, and the record ends the point', () => {
  // Catches: words of a comment that reach the criteria with no record for the member, and a
  // planner that starts again for a comment that it already applied.
  const { w, call, draft, push, record, approved } = rewording();
  // Qory Apiary has the feedback too, so the index.json of a push has its time.
  const feedback = JSON.stringify({ sources: [COMMENT], points: [WORDS_FIX] });
  version(w.store, 'feedback', 1, 'feedback.json', feedback);
  listVersion(path.join(w.store, 'index.json'), 'feedback', 1, 'run-0');
  pulled(w);
  const all = () => {
    withPlan(w);
    withLock(w);
    version(w.artifacts, 'feedback', 1, 'feedback.json', feedback);
  };
  all();
  assert.equal(changesOf(w), FED + NONE);
  // The planner changed the words in the copy. With no record, the limit refuses the push.
  const refused = push('acceptance-criteria', draft);
  assert.notEqual(refused.status, 0, refused.err);
  assert.match(refused.err, /^Leave ac-2 as version 1 has it, or ask a question about each: /);
  assert.equal(approved(), 'av_ac1');
  // With the record of the run, the criteria are stored and served as approved, and `changes`
  // lists the criterion as changed, and the comment no more.
  record(rewordRecord(call, FED_AT));
  assert.equal(push('acceptance-criteria', draft).status, 0);
  assert.equal(approved(), 'av_acceptance-criteria2');
  pulled(w);
  all();
  assert.equal(changesOf(w), 'Changed: ac-2.\nChecks to write: ac-2.\nChanges since ' +
    'acceptance-lock version 1: 1 changed, 0 added, 0 removed.\n');
  // After the new lock, a later session ends at "No criterion changed": the point is still
  // a fix for the developer, and starts no planner again.
  fs.rmSync(path.join(w.artifacts, 'acceptance-lock'), { recursive: true });
  pulled(w);
  withPlan(w);
  // The plan that followed the new words: a plan with the earlier ones is planned again.
  version(w.artifacts, 'build-plan', 1, 'build-plan.md', NEW_WORDS(planOf(3)));
  withLock(w, 2);
  version(w.artifacts, 'feedback', 1, 'feedback.json', feedback);
  assert.equal(changesOf(w), 'No criterion changed since acceptance-lock version 1.\n');
});

test('changes lists no criterion for a fix point that changes no words, or that has ended', () => {
  // Catches: a planner that starts for a fix inside the approved criteria, for a point of
  // another sort, or for a criterion that the criteria lack, that is removed or that a demo
  // checks; and a point that starts the planner again after its change is recorded.
  const { output, item, ...plain } = WORDS_FIX;
  assert.equal(changesOf(fed([plain])), NONE);
  assert.equal(changesOf(fed([WORDS_FIX, { ...plain, id: 'p2' }])), FED + NONE);
  assert.equal(changesOf(fed([{ ...WORDS_FIX, item: 'ac-9' }])), NONE);
  for (const item of ['scenario-2', 'ac-2']) {
    assert.equal(changesOf(fed([{ ...WORDS_FIX, output: 'demo-scenarios', item }])), NONE);
  }
  for (const sort of ['criterion-change', 'question', 'outside']) {
    assert.equal(changesOf(fed([{ ...WORDS_FIX, sort }])), NONE, sort);
  }
  // A point whose source the feedback lacks has no time to count from.
  assert.equal(changesOf(fed([WORDS_FIX], { sources: [] })), NONE);
  // A removed criterion, and one that a demo checks.
  for (const change of [{ removed: { reason: 'Not needed.' } }, { check: 'Demo: The export' }]) {
    const w = fed([WORDS_FIX]);
    const doc = JSON.parse(CRITERIA_JSON);
    Object.assign(doc.criteria[1], change);
    version(w.artifacts, 'acceptance-criteria', 1, 'acceptance-criteria.json',
      `${JSON.stringify(doc, null, 2)}\n`);
    assert.equal(changesOf(w), NONE, JSON.stringify(change));
  }
  // Build built the fix: a done row fix:p1 of the ledger ends the point, a failed row does not.
  const row = (state) => ({ id: 'fix:p1', workflow: 'implement-plan', pass: 1, state,
    inputs: H, replays: 0 });
  assert.equal(changesOf(fed([WORDS_FIX], { steps: [row('done')] })), NONE);
  assert.equal(changesOf(fed([WORDS_FIX], { steps: [row('failed')] })), FED + NONE);
  // A later word on the criterion ends the point: the record of a run's change of its words,
  // also when a member undid it, and a member's answer to a question about it.
  const call = { run: 'run-7' };
  const after = '2026-11-20T09:00:01Z';
  const undone = { state: 'answered', answer: { option: UNDO, by: { name: 'Sam Example' },
    at: after } };
  const asked = { id: 'q1', question: 'What do you want to do with AC-2, "The file has one ' +
    'row per order"?', about: { type: 'acceptance-criteria', name: 'main', item: 'ac-2' },
  options: [{ title: 'Change AC-2', explanation: 'x' }, { title: 'Keep it', explanation: 'y' }],
  state: 'answered', asked: { run: 7, at: COMMENT_AT },
  answer: { option: 'Change AC-2', by: { name: 'Sam Example' }, at: after } };
  for (const question of [rewordRecord(call, after), rewordRecord(call, after, undone),
    rewordRecord(call, T, undone), asked]) {
    assert.equal(changesOf(fed([WORDS_FIX], { questions: [question] })), NONE,
      JSON.stringify(question));
  }
  // An earlier record, a record of the time of the comment, a withdrawn record, a record of a
  // change of the check, a record about another criterion or another type, an answer before
  // the comment and an open question end none.
  const other = rewordRecord(call, after);
  for (const question of [rewordRecord(call, T), rewordRecord(call, COMMENT_AT),
    rewordRecord(call, after, { state: 'withdrawn' }),
    { ...other, decision: { ...other.decision, changed: 'check' } },
    { ...other, about: { ...other.about, item: 'ac-1' } },
    { ...other, about: { ...other.about, type: 'spec' } },
    { ...asked, answer: { ...asked.answer, at: T } },
    { ...asked, state: 'open', answer: undefined }]) {
    assert.equal(changesOf(fed([WORDS_FIX], { questions: [question] })), FED + NONE,
      JSON.stringify(question));
  }
});

test('a full run lists the criterion whose words a comment asks to change too', () => {
  // Catches: a first plan, or a plan after a lock that no longer counts, that plans the words
  // that a person asked to change, with no line for the planner.
  const feedback = { sources: [COMMENT], points: [WORDS_FIX] };
  const NO_LOCK = 'Full run: no acceptance lock counts, so every criterion is new.\n';
  const NO_PLAN = 'Full run: the work item has no build plan, so every criterion is new.\n';
  const record = (w) => JSON.parse(read(w.repo, '.qory', 'build', 'changes.json'));
  const bare = work();
  withFeedback(bare, feedback);
  assert.equal(changesOf(bare), FED + NO_LOCK);
  assert.deepEqual(record(bare), { mode: 'full',
    reason: 'no acceptance lock counts, so every criterion is new', target: 1,
    feedback: ['ac-2'] });
  const locked = work();
  withLock(locked);
  withFeedback(locked, feedback);
  assert.equal(changesOf(locked), FED + NO_PLAN);
  // With no such point, the record has no member feedback, as before.
  const plain = work();
  const { output, item, ...fix } = WORDS_FIX;
  withFeedback(plain, { sources: [COMMENT], points: [fix] });
  assert.equal(changesOf(plain), NO_LOCK);
  assert.deepEqual(Object.keys(record(plain)), ['mode', 'reason', 'target']);
  assert.equal(changesOf(work()), NO_LOCK);
  // A later word on the criterion ends the point in a full run too.
  const ended = work();
  withFeedback(ended, feedback);
  version(ended.artifacts, 'questions', 1, 'questions.json', JSON.stringify({ questions:
    [rewordRecord({ run: 'run-7' }, '2026-11-20T09:00:01Z')] }));
  listVersion(path.join(ended.artifacts, 'index.json'), 'questions', 1, 'run-0');
  assert.equal(changesOf(ended), NO_LOCK);
  // With no approved criteria, there is no version to read the criterion in.
  const open = work();
  withFeedback(open, feedback);
  const index = path.join(open.artifacts, 'index.json');
  const listed = JSON.parse(read(index));
  listed.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version = null;
  fs.writeFileSync(index, JSON.stringify(listed));
  assert.equal(changesOf(open), NO_LOCK);
});

test('a member\'s change of a criterion after the comment ends the point of the comment', () => {
  // Catches: a planner that rewords a criterion for a comment over the words that the member
  // gave it later, in a version of the member or in one that a run linked to the member's note.
  const after = '2026-11-20T09:00:01Z';
  // second stores criteria version 2 with text as the approved version, listed with fields.
  const second = (text, fields) => {
    const w = fed([WORDS_FIX]);
    version(w.artifacts, 'acceptance-criteria', 2, 'acceptance-criteria.json', text);
    const index = path.join(w.artifacts, 'index.json');
    const listed = JSON.parse(read(index));
    const criteria = listed.artifacts.find((one) => one.type === 'acceptance-criteria');
    criteria.versions.push({ ...criteria.versions[0], id: 'av_ac2', number: 2, ...fields });
    Object.assign(criteria, { approved_version: 'av_ac2', newest_version: 2 });
    fs.writeFileSync(index, JSON.stringify(listed));
    return w;
  };
  // The lock has a check of ac-1 alone.
  const changed = (id) => `Changed: ${id}.\nChecks to write: ${id}.\n` +
    (id === 'ac-1' ? 'Locked check of ac-1: tests/part-1.test.ts\n' : '');
  const END = 'Changes since acceptance-lock version 1: 1 changed, 0 added, 0 removed.\n';
  const words = CRITERIA_JSON.replace('one row per order.', 'one row per order line.');
  const linked = { decision: 'gd_0123456789abcdef', decision_at: after, at: after };
  const person = { writer: { kind: 'person', name: 'Sam Example' }, at: after };
  // The member's note, or the member's own version, changed ac-2 after the comment.
  assert.equal(changesOf(second(words, linked)), changed('ac-2') + END);
  assert.equal(changesOf(second(words, person)), changed('ac-2') + END);
  // The note or the version is not later than the comment: the comment is the later word.
  for (const fields of [{ ...linked, decision_at: COMMENT_AT }, { ...linked, decision_at: T },
    { ...person, at: COMMENT_AT }]) {
    assert.equal(changesOf(second(words, fields)), changed('ac-2') + FED + END,
      JSON.stringify(fields));
  }
  // A version of a run with no link is no word of a member, also with a time after.
  assert.equal(changesOf(second(words, { at: after })), changed('ac-2') + FED + END);
  assert.equal(changesOf(second(words, { at: after, decision: '' })),
    changed('ac-2') + FED + END);
  // The member changed another criterion: the comment on ac-2 still counts.
  const other = CRITERIA_JSON.replace(CRITERIA[0][1], `${CRITERIA[0][1]} Always.`);
  assert.equal(changesOf(second(other, linked)), changed('ac-1') + FED + END);
  // A version whose file the folder lacks counts as a change of the member.
  const lost = second(other, linked);
  const index = path.join(lost.artifacts, 'index.json');
  const listed = JSON.parse(read(index));
  const criteria = listed.artifacts.find((one) => one.type === 'acceptance-criteria');
  criteria.versions.push({ ...criteria.versions[0], id: 'av_ac3', number: 3, at: after });
  Object.assign(criteria, { approved_version: 'av_ac3', newest_version: 3 });
  fs.writeFileSync(index, JSON.stringify(listed));
  version(lost.artifacts, 'acceptance-criteria', 3, 'acceptance-criteria.json', other);
  assert.equal(changesOf(lost), changed('ac-1') + FED + END);
  fs.rmSync(path.join(lost.artifacts, 'acceptance-criteria', 'main', 'v2'), { recursive: true });
  assert.equal(changesOf(lost), changed('ac-1') + END);
});

test('the skill gives a comment on the words of a criterion to the planner, and asks no ' +
  'member', () => {
  // Catches: a session that replays the earlier plan and starts no planner for the comment,
  // a planner that rewords a criterion for any other "Fix first:" line, and a triage that
  // still asks a member about words that tests check.
  const flat = (text) => text.replace(/\s+/g, ' ').trim();
  const says = (text, part) => assert.ok(text.includes(part), `${part}\n${text}`);
  const text = skill('workflow-plan-implementation');
  const order = flat(section(text, 'The order of the run'));
  const head = order.slice(0, order.indexOf(' 2. Run `step begin`'));
  says(head, 'run `<qory> work-item show` and `<skill folder>/checks.cjs fixes` once. Give ' +
    'each "Fix first:" line to the planner and the plan reviewer, as "Points to fix first" ' +
    'lists.');
  assert.ok(head.indexOf('checks.cjs fixes') < head.indexOf('checks.cjs resume'), head);
  says(head, 'With a line "Feedback changes:", also do "A person\'s comment on a criterion" ' +
    'in steps 2 to 4');
  const comment = flat(section(text, 'A person\'s comment on a criterion'));
  says(comment, 'In step 2, give `step begin` one more file: ' +
    '`<folder>/feedback/main/v<N>/feedback.json`, with `<N>` the `newest_version` of `feedback`');
  says(comment, 'In step 4, give the planner the line, the "Fix first:" lines under it and ' +
    'the path of that `feedback.json`');
  says(comment, 'When the planner changed no criterion and reports no "Blocked:" line, go on ' +
    'to step 5.');
  says(comment, 'A "Blocked:" line of the planner that starts with `needs a change to ' +
    'criterion` ends the run as "Failures" lists');
  const planner = flat(agent('build-planner'));
  says(planner, 'For each criterion on the line whose check is `Tests`, change its `text` in ' +
    '`acceptance-criteria.json` at the top of the artifact folder to say what the person asks');
  says(planner, 'No other "Fix first:" line changes a criterion, whatever it names, except ' +
    'one with "a member\'s note asks for": change the `text` of its criterion to what that ' +
    'note in the notes asks, as for "Feedback changes:".');
  says(planner, 'When the build cannot meet the words that the person asks for, report ' +
    '`Blocked: needs a change to criterion <ac-N>: <the change>`.');
  const sorting = flat(skill('sorting-feedback'));
  says(sorting, '2. `fix`, for a point that only changes the words of a criterion whose ' +
    '`check` is `Tests`, when the `id` of its source starts with `cm_`. `output` is ' +
    '`acceptance-criteria`, and `item` is the id of that criterion, such as `ac-2`. Ask no ' +
    'question for it');
  says(sorting, 'changes or removes a criterion whose `check` starts ' +
    'with `Demo: `, changes a criterion whose change by a run a member undid with "Undo ' +
    'this change", or is a request for other evidence, and the `id` of its source starts ' +
    'with `cm_`');
  says(sorting, '**A criterion change in a comment or a reply.** - Question: Do you want to ' +
    'change the approved criteria for "<words>"?');
  // The ledger: a done plan replays for the same files, and runs as a new pass with the
  // feedback as one more file, and replays again for the same feedback.
  const w = planned();
  fs.copyFileSync(path.join(w.store, 'index.json'), path.join(w.artifacts, 'index.json'));
  const call = session(w);
  assert.equal(call('resume').status, 0);
  const feedback = path.join(fresh('feedback'), 'feedback.json');
  fs.writeFileSync(feedback, JSON.stringify({ sources: [COMMENT], points: [WORDS_FIX] }));
  const begin = (...more) => call('step', 'begin', 'plan', 'plan-implementation', '--inputs',
    inputsOf(w), ...stepFiles(), ...more);
  assert.match(begin().lines.at(-1), /^Replay plan from pass 1: /);
  assert.match(begin(feedback).lines[0], /^Run plan as pass 2: start its agent/);
});

// After a go-back, fixes prints the path of the verdict that sent Build back, and the session
// gives it to step begin as one more file ("After a go-back").
test('after a go-back, the file of its verdict runs the done plan as a new pass', () => {
  const w = planned();
  fs.copyFileSync(path.join(w.store, 'index.json'), path.join(w.artifacts, 'index.json'));
  const call = session(w);
  assert.equal(call('resume').status, 0);
  const verdict = path.join(fresh('verdict'), 'verdict.json');
  fs.writeFileSync(verdict, JSON.stringify({ verdict: 'changes-requested', points: [{ text:
    'AC-2, "The export has a header row", cannot be met as approved: the export has no ' +
    'rows.', action: 'go_back' }] }));
  const begin = (...more) => call('step', 'begin', 'plan', 'plan-implementation', '--inputs',
    inputsOf(w), ...stepFiles(), ...more);
  // With no go-back the done plan replays, so no planner would start.
  assert.match(begin().lines.at(-1), /^Replay plan from pass 1: /);
  assert.match(begin(verdict).lines[0], /^Run plan as pass 2: start its agent/);
});

// answeredWith stores, as a member's answer does, the questions of w with the record first
// answered with the option of that title, and the note an_1 of the answer in notes.json of
// the store. It returns the time of the answer, later ms after this second: LATE keeps it later
// than each version of the test, so that the answer still counts after the undo.
const LATE = 3600 * 1000;
function answeredWith(w, first, title, later = 1000) {
  const at = new Date(Math.floor(Date.now() / 1000) * 1000 + later).toISOString();
  const folder = path.join(w.store, 'questions', 'main');
  const number = fs.readdirSync(folder).length + 1;
  version(w.store, 'questions', number, 'questions.json', JSON.stringify({ questions: [{
    ...first, state: 'answered', answer: { option: title, by: { name: 'Sam Example' }, at } }] }));
  listVersion(path.join(w.store, 'index.json'), 'questions', number, 'run-0');
  const file = path.join(w.store, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  index.artifacts.find((one) => one.type === 'questions').versions.at(-1).writer =
    { kind: 'person', name: 'Sam Example' };
  fs.writeFileSync(file, JSON.stringify(index));
  fs.writeFileSync(path.join(w.store, 'notes.json'), JSON.stringify([{ id: 'an_1',
    kind: 'answer', stage_id: 'st_1', by: { name: 'Sam Example' }, note: title, at }]));
  pulled(w);
  return at;
}

const UNDO = JSON.parse(read(CORE, 'skills/running-a-workflow/change-records.json')).undo.title;

test('a reword, its undo and the restore: the approved words come back, and Build uses ' +
  'them', () => {
  const { w, call, draft, push, record, approved } = rewording();
  // The run of plan-implementation records its change of ac-2 and pushes version 2.
  const first = rewordRecord(call, earlier());
  record(first);
  assert.equal(push('acceptance-criteria', draft).status, 0);
  assert.equal(approved(), 'av_acceptance-criteria2');
  // A member picks "Undo this change" on the record. The record still links version 2.
  answeredWith(w, first, UNDO);
  assert.equal(approved(), 'av_acceptance-criteria2');
  // The next run sorts the pick in analyze-feedback, whose push has the restored criteria. The
  // store of the stub has every version, so the push compares the words: other words, a
  // second criterion and a removal are refused, and version 2 stays approved.
  pushInputs(w, { workflow: { name: 'analyze-feedback', judges: false } });
  const linked = (text) => {
    fs.writeFileSync(draft, text);
    return qory(w, call, 'artifact', 'push', 'acceptance-criteria', draft, '--decision', 'an_1');
  };
  const removed = JSON.parse(CRITERIA_JSON);
  removed.criteria[1].removed = { reason: 'Undone.' };
  for (const text of [CRITERIA_JSON.replace('one row per order.', 'one row per product.'),
    `${JSON.stringify(removed, null, 2)}\n`]) {
    const refused = linked(text);
    assert.notEqual(refused.status, 0, refused.err);
    assert.match(refused.err, /^Leave ac-2 as version 2 has it, or ask a question about each: /);
  }
  const both = linked(CRITERIA_JSON.replace('Export saves a CSV file.', 'Export saves a file.'));
  assert.notEqual(both.status, 0, both.err);
  assert.match(both.err, /^Leave ac-1 as version 2 has it, or ask a question about each: /);
  assert.equal(approved(), 'av_acceptance-criteria2');
  // The approved words pass, and Qory Apiary serves version 3, linked to the answer.
  const restored = linked(CRITERIA_JSON);
  assert.equal(restored.status, 0, restored.err);
  assert.equal(restored.out, 'Pushed acceptance-criteria version 3.\n');
  assert.equal(approved(), 'av_acceptance-criteria3');
  pulled(w);
  const entry = JSON.parse(read(w.artifacts, 'index.json')).artifacts
    .find((one) => one.type === 'acceptance-criteria').versions.find((one) => one.number === 3);
  assert.equal(entry.decision, 'an_1');
  // The same pick opens no second change, for analyze-feedback or for plan-implementation.
  for (const name of ['analyze-feedback', 'plan-implementation']) {
    pushInputs(w, { workflow: { name, judges: true } });
    const again = linked(read(w.store, 'acceptance-criteria/main/v2/acceptance-criteria.json'));
    assert.notEqual(again.status, 0, again.err);
    assert.match(again.err, /^Leave ac-2 as version 3 has it, or ask a question about each: /);
  }
  assert.equal(approved(), 'av_acceptance-criteria3');
  // Build uses version 3: `changes` names the criterion against the lock of version 2, and
  // the plan is checked against the approved words.
  withPlan(w);
  withLock(w, 2);
  const out = changesOf(w);
  assert.match(out, /^Changed: ac-2\b/m, out);
  assert.equal(JSON.parse(read(w.repo, '.qory', 'build', 'changes.json')).target, 3);
  const plan = path.join(w.artifacts, 'build-plan.md');
  fs.writeFileSync(plan, NEW_WORDS(planOf(3)).replace('| d-2 |', '| d-4 |'));
  const old = call('check', 'build-plan', plan);
  assert.equal(old.status, 0, old.out);
  assert.deepEqual(old.lines.slice(0, 2), ['Quote AC-2 in d-4 of build-plan.md as its first ' +
    'sentence.', '  The first sentence of AC-2 is "The file has one row per order".']);
  fs.writeFileSync(plan, planOf(3).replace('| d-2 |', '| d-4 |'));
  const checked = call('check', 'build-plan', plan);
  assert.equal(checked.status, 0, checked.out);
});

// commented stores the feedback with point, of a person's comment, in the store and the
// artifact folder of w.
function commented(w, point) {
  const feedback = { sources: [COMMENT], points: [{ ...WORDS_FIX, ...point }] };
  for (const store of [w.store, w.artifacts]) {
    version(store, 'feedback', 1, 'feedback.json', JSON.stringify(feedback));
    listVersion(path.join(store, 'index.json'), 'feedback', 1, 'run-0');
  }
}
// linkedPush returns the push of text as the criteria by analyze-feedback, linked to id.
const linkedPush = (w, call, draft, id = 'an_1') => (text) => {
  pushInputs(w, { workflow: { name: 'analyze-feedback', judges: false } });
  fs.writeFileSync(draft, text);
  return qory(w, call, 'artifact', 'push', 'acceptance-criteria', draft, '--decision', id);
};
const jsonOf = (data) => `${JSON.stringify(data, null, 2)}\n`;
// recordOn returns the record of rewordRecord about the criterion id, whose first sentence
// is words, with what as the change.
function recordOn(call, at, id, words, what) {
  const first = rewordRecord(call, at, { question: `What changed for ${id.toUpperCase()}, ` +
    `"${words}"?`, about: { type: 'acceptance-criteria', name: 'main', item: id } });
  first.options[0].title = what;
  first.decision.option = what;
  return first;
}

test('a comment adds a criterion and a member undoes it: analyze-feedback removes it, and ' +
  'the run plans again', () => {
  // Catches: an undo of an addition that leaves the criterion, and a run that keeps the
  // plan of a criterion that is gone.
  const { w, call, draft, push, record, approved } = rewording();
  const added = JSON.parse(CRITERIA_JSON);
  added.criteria.push({ id: 'ac-5', text: 'The file has a row for the hours of the phone line.',
    check: 'Tests' });
  commented(w, { item: 'ac-5', criterion: 'add', change: 'Add a row for the hours.' });
  fs.writeFileSync(draft, jsonOf(added));
  assert.equal(push('acceptance-criteria', draft).status, 0);
  pulled(w);
  const largest = JSON.parse(read(w.artifacts, 'index.json')).artifacts
    .flatMap((one) => one.versions.map((each) => each.at)).sort().at(-1);
  const first = recordOn(call, largest, 'ac-5', 'The file has a row for the hours of the ' +
    'phone line', 'AC-5 is new: the file has a row for the hours of the phone line.');
  record(first);
  assert.equal(approved(), 'av_acceptance-criteria2');
  answeredWith(w, first, UNDO, LATE);
  // analyze-feedback pushes the criteria with ac-5 removed, linked to the answer. Other words
  // for ac-5 and the removal of another criterion are refused.
  const linked = linkedPush(w, call, draft);
  const gone = JSON.parse(jsonOf(added));
  gone.criteria[4].removed = { reason: 'A member undid the change that added it.' };
  const words = JSON.parse(jsonOf(added));
  words.criteria[4].text = 'The file has two rows for the hours of the phone line.';
  assert.match(linked(jsonOf(words)).err, /^Leave ac-5 as version 2 has it, /);
  const more = JSON.parse(jsonOf(gone));
  more.criteria[3].removed = { reason: 'Undone.' };
  assert.match(linked(jsonOf(more)).err, /^Leave ac-4 as version 2 has it, /);
  const removed = linked(jsonOf(gone));
  assert.equal(removed.status, 0, removed.err);
  assert.equal(removed.out, 'Pushed acceptance-criteria version 3.\n');
  assert.equal(approved(), 'av_acceptance-criteria3');
  pulled(w);
  // No run brings ac-5 back: the point that added it opens nothing more.
  for (const name of ['analyze-feedback', 'plan-implementation']) {
    pushInputs(w, { workflow: { name, judges: true } });
    fs.writeFileSync(draft, jsonOf(added));
    const again = push('acceptance-criteria', draft);
    assert.notEqual(again.status, 0, again.err);
    assert.match(again.err, /Keep ac-5 removed in acceptance-criteria\.json\./);
  }
  // The newest plan still quotes ac-5, and the lock is older than the addition: `changes`
  // lists ac-5 as removed, so the run plans again. A plan with no ac-5 ends it.
  const row = '| d-9 | Add the hours. | AC-5, "The file has a row for the hours of the phone ' +
    'line" | `src/part-9.ts`, `tests/part-9.test.ts` | `tests/part-9.test.ts` |';
  const lines = planOf(3).split('\n');
  const last = lines.findLastIndex((line) => line.startsWith('| d-'));
  lines.splice(last + 1, 0, row);
  version(w.artifacts, 'build-plan', 1, 'build-plan.md', lines.join('\n'));
  listVersion(path.join(w.artifacts, 'index.json'), 'build-plan', 1, 'run-0');
  withLock(w, 1);
  const out = changesOf(w);
  assert.match(out, /^Removed: ac-5\.$/m, out);
  assert.match(out, /^Changes since acceptance-lock version 1: 0 changed, 0 added, 1 removed\.$/m);
  assert.deepEqual(JSON.parse(read(w.repo, '.qory', 'build', 'changes.json')).removed, ['ac-5']);
  version(w.artifacts, 'build-plan', 2, 'build-plan.md', planOf(3));
  listVersion(path.join(w.artifacts, 'index.json'), 'build-plan', 2, 'run-0');
  assert.match(changesOf(w), /^No criterion changed since acceptance-lock version 1\.$/m);
});

test('the push of the record of an added criterion fails: the next run pushes the criteria ' +
  'again and records the change, and a member\'s undo removes the criterion', () => {
  // Catches: a record of a later run that links no criteria version, so that Qory Apiary
  // keeps the version without the criterion while the questions show it as added, and an
  // undo that then changes nothing or takes the unlinked version as the approved words.
  const { w, draft, push, approved } = rewording();
  const added = JSON.parse(CRITERIA_JSON);
  added.criteria.push({ id: 'ac-5', text: 'The file has a row for the hours of the phone line.',
    check: 'Tests' });
  commented(w, { item: 'ac-5', criterion: 'add', change: 'Add a row for the hours.' });
  fs.writeFileSync(draft, jsonOf(added));
  const listsPoint = () => {
    withPlan(w);
    withLock(w);
    return /^Fix first: p1: Add ac-5: Add a row for the hours\.$/m.test(changesOf(w));
  };
  // The first run pushes the criteria, and its push of the record fails: Qory Apiary serves
  // version 1, and `changes` lists the point.
  assert.equal(push('acceptance-criteria', draft).out, 'Pushed acceptance-criteria version 2.\n');
  assert.equal(approved(), 'av_ac1');
  pulled(w);
  assert.equal(listsPoint(), true);
  // The next run pushes the criteria again, with the bytes of version 2: the push check
  // passes them, and version 3 is of this run. Until its record, version 1 is served.
  const next = session(w);
  const again = qory(w, next, 'artifact', 'push', 'acceptance-criteria', draft);
  assert.equal(again.status, 0, again.err);
  assert.equal(again.out, 'Pushed acceptance-criteria version 3.\n');
  assert.equal(approved(), 'av_ac1');
  pulled(w);
  assert.equal(listsPoint(), true);
  const largest = JSON.parse(read(w.artifacts, 'index.json')).artifacts
    .flatMap((one) => one.versions.map((each) => each.at)).sort().at(-1);
  const first = recordOn(next, largest, 'ac-5', 'The file has a row for the hours of the ' +
    'phone line', 'AC-5 is new: the file has a row for the hours of the phone line.');
  fs.writeFileSync(path.join(w.artifacts, 'questions.json'), JSON.stringify({ questions: [first] }));
  const recorded = qory(w, next, 'artifact', 'push', 'questions',
    path.join(w.artifacts, 'questions.json'));
  assert.equal(recorded.status, 0, recorded.err);
  // The record links version 3, which Qory Apiary serves, and the point has ended.
  assert.equal(approved(), 'av_acceptance-criteria3');
  pulled(w);
  assert.equal(listsPoint(), false);
  // A member undoes the record. Its base is version 1, which a person approved: version 2
  // was never served.
  answeredWith(w, first, UNDO);
  const { Context, undoBase } = library();
  const answer = JSON.parse(read(w.artifacts, 'questions', 'main', 'v2', 'questions.json'))
    .questions[0];
  assert.deepEqual(undoBase(new Context(w.artifacts, 'check', null), answer),
    { number: 1, own: [3] });
  // analyze-feedback pushes the criteria with ac-5 removed, linked to the answer, and no other
  // words for it.
  const linked = linkedPush(w, next, draft);
  const words = JSON.parse(jsonOf(added));
  words.criteria[4].text = 'The file has two rows for the hours of the phone line.';
  assert.match(linked(jsonOf(words)).err, /^Leave ac-5 as version 3 has it, /);
  const gone = JSON.parse(jsonOf(added));
  gone.criteria[4].removed = { reason: 'A member undid the change that added it.' };
  const removed = linked(jsonOf(gone));
  assert.equal(removed.status, 0, removed.err);
  assert.equal(removed.out, 'Pushed acceptance-criteria version 4.\n');
  assert.equal(approved(), 'av_acceptance-criteria4');
  pulled(w);
  // The undone point starts no planner again.
  assert.equal(listsPoint(), false);
});

test('a comment removes a criterion and a member undoes it: analyze-feedback brings it back, ' +
  'and the run plans again', () => {
  // Catches: an undo of a removal that brings no criterion back, or other words, and a run
  // that keeps a plan with no row for the criterion.
  const { w, call, draft, push, record, approved } = rewording();
  commented(w, { item: 'ac-4', criterion: 'remove', change: 'Drop the criterion.' });
  const first = recordOn(call, FED_AT, 'ac-4',
    JSON.parse(CRITERIA_JSON).criteria[3].text.replace(/\.$/, ''),
    'The run removed this criterion.');
  record(first);
  const without = JSON.parse(CRITERIA_JSON);
  without.criteria[3].removed = { reason: 'A person asked to drop it.' };
  fs.writeFileSync(draft, jsonOf(without));
  // The record of the removal opens the removal alone, and no other words.
  const words = JSON.parse(CRITERIA_JSON);
  words.criteria[3].text = `${words.criteria[3].text.replace(/\.$/, '')} at once.`;
  fs.writeFileSync(draft, jsonOf(words));
  assert.match(push('acceptance-criteria', draft).err, /^Leave ac-4 as version 1 has it, /);
  fs.writeFileSync(draft, jsonOf(without));
  const stored = push('acceptance-criteria', draft);
  assert.equal(stored.status, 0, stored.err);
  assert.equal(approved(), 'av_acceptance-criteria2');
  pulled(w);
  // Before the undo, no run brings ac-4 back.
  fs.writeFileSync(draft, CRITERIA_JSON);
  assert.match(push('acceptance-criteria', draft).err,
    /Keep ac-4 removed in acceptance-criteria\.json\./);
  answeredWith(w, first, UNDO);
  // analyze-feedback pushes the criteria with ac-4 as version 1 has it, linked to the answer.
  const linked = linkedPush(w, call, draft);
  const refused = linked(jsonOf(words));
  assert.notEqual(refused.status, 0, refused.err);
  assert.match(refused.err, /Keep ac-4 removed in acceptance-criteria\.json\./);
  const back = linked(CRITERIA_JSON);
  assert.equal(back.status, 0, back.err);
  assert.equal(back.out, 'Pushed acceptance-criteria version 3.\n');
  assert.equal(approved(), 'av_acceptance-criteria3');
  pulled(w);
  // The criterion is closed to every later record: no removal and no other words.
  pushInputs(w, { workflow: { name: 'plan-implementation', judges: true } });
  for (const text of [jsonOf(without), jsonOf(words)]) {
    fs.writeFileSync(draft, text);
    assert.match(push('acceptance-criteria', draft).err, /^Leave ac-4 as version 3 has it, /);
  }
  // The newest plan has no row for ac-4, and the lock is older than the removal: `changes`
  // lists ac-4 as changed, so the run plans again. A plan that quotes it ends it.
  const quote = '; AC-4, "';
  const plan = planOf(3).split('\n').map((line) => (line.includes(quote)
    ? line.replace(/; AC-4, "[^"]*"/, '') : line)).join('\n');
  assert.notEqual(plan, planOf(3));
  version(w.artifacts, 'build-plan', 1, 'build-plan.md', plan);
  listVersion(path.join(w.artifacts, 'index.json'), 'build-plan', 1, 'run-0');
  withLock(w, 1);
  const out = changesOf(w);
  assert.match(out, /^Changed: ac-4\.$/m, out);
  version(w.artifacts, 'build-plan', 2, 'build-plan.md', planOf(3));
  listVersion(path.join(w.artifacts, 'index.json'), 'build-plan', 2, 'run-0');
  assert.match(changesOf(w), /^No criterion changed since acceptance-lock version 1\.$/m);
});

// removedNoMore asserts that no later run of w on the Fast track pushes text, the criteria
// without ac-4, once a member undid that change.
function removedNoMore(w, call, draft, text) {
  fs.writeFileSync(draft, jsonOf(text));
  for (const name of ['analyze-feedback', 'plan-implementation']) {
    pushInputs(w, { workflow: { name, judges: false } }, { track: 'fast-track' });
    assert.match(qory(w, call, 'artifact', 'push', 'acceptance-criteria', draft).err,
      /^Leave ac-4 as version 3 has it, or ask a question about each: /, name);
  }
}

test('on the Fast track, analyze-feedback withdraws the criterion of a sent comment with its ' +
  'record, and the undo brings it back', () => {
  // Catches: a run that changes a criterion with no words of a member, a comment that a member
  // sent and that changes nothing, and an undo that brings no criterion back.
  const FAST = [{ workflow: { name: 'analyze-feedback', judges: false } },
    { track: 'fast-track' }];
  const without = JSON.parse(CRITERIA_JSON);
  without.criteria[3].removed = { reason: 'You asked to remove its test.' };
  const set = (point, source = {}) => {
    const made = rewording();
    const feedback = { sources: [{ ...COMMENT, ...source }], points: [{ ...WORDS_FIX, ...point }] };
    for (const store of [made.w.store, made.w.artifacts]) {
      version(store, 'feedback', 1, 'feedback.json', JSON.stringify(feedback));
      listVersion(path.join(store, 'index.json'), 'feedback', 1, 'run-0');
    }
    pushInputs(made.w, ...FAST);
    const first = recordOn(made.call, FED_AT, 'ac-4',
      JSON.parse(CRITERIA_JSON).criteria[3].text.replace(/\.$/, ''), 'AC-4 is withdrawn.');
    fs.writeFileSync(made.draft, jsonOf(without));
    return { ...made, first };
  };
  const remove = { item: 'ac-4', criterion: 'remove', change: 'Remove its test.' };
  const REFUSED = /^Leave ac-4 as version 1 has it, or ask a question about each: /;
  // Nobody sent the comment, the comment is on another criterion, or it removes none.
  for (const [point, source] of [[remove, { acted_by: null }], [{}, {}],
    [{ ...remove, criterion: undefined }, {}]]) {
    const { draft, push, record, first } = set(point, source);
    record(first);
    assert.match(push('acceptance-criteria', draft).err, REFUSED);
  }
  const { w, call, draft, push, record, approved, first } = set(remove);
  assert.match(push('acceptance-criteria', draft).err, REFUSED);
  record(first);
  // The same record opens nothing on the Standard track, where the planner makes the change, and
  // nothing for another workflow.
  for (const [name, track] of [['analyze-feedback', 'standard'],
    ['write-acceptance-checks', 'fast-track']]) {
    pushInputs(w, { workflow: { name, judges: false } }, { track });
    assert.match(push('acceptance-criteria', draft).err, REFUSED);
  }
  pushInputs(w, ...FAST);
  const stored = push('acceptance-criteria', draft);
  assert.equal(stored.status, 0, stored.err);
  assert.equal(approved(), 'av_acceptance-criteria2');
  pulled(w);
  answeredWith(w, first, UNDO, LATE);
  const back = linkedPush(w, call, draft)(CRITERIA_JSON);
  assert.equal(back.status, 0, back.err);
  assert.equal(approved(), 'av_acceptance-criteria3');
  pulled(w);
  removedNoMore(w, call, draft, without);
});

test('a note withdraws a criterion with a record for the member, and the undo brings it back',
  () => {
  // Catches: a record of a change that a note asked for, whose undo restores nothing.
  const { w, call, draft, record, approved } = rewording();
  const NOTE = { kind: 'note', id: 'gd_1', at: COMMENT_AT, by: 'Sam Example',
    text: 'Remove the test of the reply.' };
  const feedback = JSON.stringify({ sources: [NOTE], points: [{ id: 'p1', source: 'gd_1',
    quote: NOTE.text, sort: 'criterion-change', output: 'acceptance-criteria', item: 'ac-4',
    change: 'Withdraw the criterion.' }] });
  for (const store of [w.store, w.artifacts]) {
    version(store, 'feedback', 1, 'feedback.json', feedback);
    listVersion(path.join(store, 'index.json'), 'feedback', 1, 'run-0');
  }
  fs.writeFileSync(path.join(w.store, 'notes.json'), JSON.stringify([{ id: 'gd_1',
    kind: 'request_changes', stage_id: 'st_1', by: { name: 'Sam Example' }, note: NOTE.text,
    at: COMMENT_AT }]));
  const first = recordOn(call, FED_AT, 'ac-4',
    JSON.parse(CRITERIA_JSON).criteria[3].text.replace(/\.$/, ''), 'AC-4 is withdrawn.');
  record(first);
  const without = JSON.parse(CRITERIA_JSON);
  without.criteria[3].removed = { reason: 'You asked to remove its test.' };
  const stored = linkedPush(w, call, draft, 'gd_1')(jsonOf(without));
  assert.equal(stored.status, 0, stored.err);
  assert.equal(approved(), 'av_acceptance-criteria2');
  pulled(w);
  const [note] = JSON.parse(read(w.store, 'notes.json'));
  answeredWith(w, first, UNDO, LATE);
  fs.writeFileSync(path.join(w.store, 'notes.json'),
    JSON.stringify([note, ...JSON.parse(read(w.store, 'notes.json'))]));
  const { Context, undoBase } = library();
  const answer = JSON.parse(read(w.artifacts, 'questions', 'main', 'v2', 'questions.json'))
    .questions[0];
  assert.deepEqual(undoBase(new Context(w.artifacts, 'check', null), answer),
    { number: 1, own: [2] });
  const back = linkedPush(w, call, draft)(CRITERIA_JSON);
  assert.equal(back.status, 0, back.err);
  assert.equal(approved(), 'av_acceptance-criteria3');
  pulled(w);
  removedNoMore(w, call, draft, without);
});

test('a kept change and an undo with no reworded version open no push of analyze-feedback', () => {
  // A member who picks the change keeps it: the restored words are refused.
  const kept = rewording();
  const first = rewordRecord(kept.call, earlier());
  kept.record(first);
  assert.equal(kept.push('acceptance-criteria', kept.draft).status, 0);
  answeredWith(kept.w, first, first.options[0].title);
  pushInputs(kept.w, { workflow: { name: 'analyze-feedback', judges: false } });
  fs.writeFileSync(kept.draft, CRITERIA_JSON);
  const refused = qory(kept.w, kept.call, 'artifact', 'push', 'acceptance-criteria', kept.draft,
    '--decision', 'an_1');
  assert.notEqual(refused.status, 0, refused.err);
  assert.match(refused.err, /^Leave ac-2 as version 2 has it, or ask a question about each: /);
  assert.equal(kept.approved(), 'av_acceptance-criteria2');
  // The run met the criterion in code and pushed no criteria: the undo changes none.
  const inCode = rewording();
  const record = rewordRecord(inCode.call, earlier());
  inCode.record(record);
  answeredWith(inCode.w, record, UNDO);
  pushInputs(inCode.w, { workflow: { name: 'analyze-feedback', judges: false } });
  const stopped = qory(inCode.w, inCode.call, 'artifact', 'push', 'acceptance-criteria',
    inCode.draft, '--decision', 'an_1');
  assert.notEqual(stopped.status, 0, stopped.err);
  assert.match(stopped.err, /^Leave ac-2 as version 1 has it, or ask a question about each: /);
  assert.equal(inCode.approved(), 'av_ac1');
});

// ---- A session of a plan -----------------------------------------------------------------

// planned runs a session that stores a plan of count deliverables as build-plan version 1 and
// ends passed, and returns its work.
function planned(count = 7) {
  const w = work();
  const call = session(w);
  begin(w, call);
  assert.equal(call('report', 'code-explorer', report(w, 'code-explorer-1', EXPLORER)).status, 0);
  const planner = report(w, 'build-planner-1', PLANNER);
  const reported = call('report', 'build-planner', planner);
  assert.equal(reported.status, 0, reported.out);
  const file = path.join(w.artifacts, 'build-plan.md');
  fs.writeFileSync(file, planOf(count));
  const checked = call('check', 'build-plan', file);
  assert.equal(checked.status, 0, checked.out);
  assert.ok(checked.err.endsWith(`; ${count} deliverables; 0 findings.\n`), checked.err);
  assert.equal(call('report', 'plan-reviewer',
    report(w, 'plan-reviewer-1', 'What you read:\n- build-plan.md\n\nclean\n')).status, 0);
  const named = call('step', 'end', 'plan', 'done');
  assert.equal(named.status, 0, named.out);
  const reviewed = path.join(w.artifacts, /The report of this file is (\S+)\./.exec(named.out)[1]);
  fs.mkdirSync(path.dirname(reviewed), { recursive: true });
  fs.writeFileSync(reviewed, JSON.stringify({ reviewer: 'plan-reviewer', findings: [] }));
  const pushed = qory(w, call, 'artifact', 'push', 'build-plan', file);
  assert.equal(pushed.status, 0, pushed.err);
  assert.equal(pushed.out, 'Pushed build-plan version 1.\n');
  const ended = call('step', 'end', 'plan', 'done', '--report', planner,
    '--attempt', 'code-explorer,code-explorer,balanced',
    '--attempt', 'build-planner,build-planner,thinking',
    '--attempt', 'plan-reviewer,plan-reviewer,thinking',
    '--pushed', 'build-plan/main/1');
  assert.equal(ended.status, 0, ended.out);
  assert.equal(qory(w, call, 'run', 'verdict', 'passed').status, 0);
  assert.equal(logOf(w).at(-1), 'run verdict passed');
  const ledger = latestLedger(w);
  assert.deepEqual(ledger.steps.map((row) => [row.id, row.workflow, row.state, row.pass]),
    [['plan', 'plan-implementation', 'done', 1]]);
  assert.deepEqual(ledger.steps[0].pushed, [{ type: 'build-plan', name: 'main', version: 1 }]);
  assert.deepEqual(ledger.steps[0].attempts.map((one) => one.agent),
    ['code-explorer', 'build-planner', 'plan-reviewer']);
  return w;
}

test('a session on a test work item stores build-plan and ends passed', () => {
  planned();
});

test('a session with a plan of 12 deliverables asks nothing: it stores the plan and ends passed',
  () => {
    const log = logOf(planned(12));
    assert.ok(log.some((line) => line.startsWith('artifact push build-plan')), log.join('\n'));
    assert.ok(!log.some((line) => line.startsWith('artifact push questions')), log.join('\n'));
  });

// changesOf runs `checks.cjs changes` in the checkout of w, outside a run, so that it reads the
// artifact folder as it is, and returns what it printed.
function changesOf(w) {
  const env = { ...w.env };
  delete env.QORY_RUN_ID;
  delete env.QORY_SESSION;
  let out = '';
  let err = '';
  const first = watch();
  // A harness home with no inputs.json: the session runs outside a run.
  const status = main(['changes'], { cwd: w.repo, artifacts: [w.artifacts], env,
    plugin: composed.pluginAt(fresh('home'), PLUGIN), qory: w.qory, spawn: viaSh,
    out: { write: (text) => { out += text; } },
    err: { write: (text) => { err += text; } }, firstLine: first.firstLine });
  first.check(status, err);
  assert.equal(status, 0, out + err);
  return out;
}

// The fixture has no acceptance lock, as a work item with no criterion planned as Tests has
// none. So `changes` prints "Full run", and the ledger shows that the plan is done.
test('with no lock, a later session replays the plan and stores one version of the ledger', () => {
  const text = skill('workflow-plan-implementation').replace(/\s+/g, ' ');
  assert.ok(text.includes('With "Replay plan", start no agent and push nothing: go to "The ' +
    'end".'));
  // The session then ends with "The build plan did not change, so the run pushed no new
  // version.": the line of "The end", with the words of the skill for `<output>`.
  assert.ok(text.includes('in "Failures" and "The end", `<output>` stands for "build plan".'));
  assert.ok(read(CORE, 'skills/running-a-workflow/SKILL.md').replace(/\s+/g, ' ').includes(
    'When the run pushed nothing, because no file changed, end with "The <output> did not ' +
    'change, so the run pushed no new version."'));
  const w = planned();
  const pushes = () => logOf(w).filter((line) =>
    line.startsWith('artifact push build-ledger ')).length;
  const before = pushes();
  // The pull of the later session: the index and the build plan of the store.
  fs.copyFileSync(path.join(w.store, 'index.json'), path.join(w.artifacts, 'index.json'));
  fs.cpSync(path.join(w.store, 'build-plan'), path.join(w.artifacts, 'build-plan'),
    { recursive: true });
  const call = session(w);
  assert.equal(call('resume').status, 0);
  assert.equal(changesOf(w), 'Full run: no acceptance lock counts, so every criterion is new.\n');
  const begun = call('step', 'begin', 'plan', 'plan-implementation', '--inputs', inputsOf(w),
    ...stepFiles());
  assert.equal(begun.status, 0, begun.out);
  assert.match(begun.lines.at(-1),
    /^Replay plan from pass 1: start no agent and push nothing again; its report is above\.$/);
  // The replay starts no row, and stores one version of the ledger, which counts the replay.
  const ledger = latestLedger(w);
  assert.deepEqual(ledger.steps.map((row) => [row.id, row.state, row.pass, row.replays]),
    [['plan', 'done', 1, 1]]);
  assert.equal(pushes(), before + 1);
});

test('with no criterion changed since the lock, the skill starts no agent and keeps a newer plan', () => {
  const flat = (text) => text.replace(/\s+/g, ' ').trim();
  const text = skill('workflow-plan-implementation');
  const first = flat(section(text, 'The order of the run'));
  const head = first.slice(0, first.indexOf(' 2. Run `step begin`'));
  assert.ok(head.includes('`<skill folder>/checks.cjs changes` once'), head);
  assert.ok(head.includes('With the line "No criterion changed since", no line "Feedback ' +
    'changes:" and no line "Went back:" of `fixes`, do "No criterion changed" and stop here.'),
  head);
  // Catches: a planner that starts for an open finding on a check, with nothing to plan.
  assert.ok(head.includes('In this workflow, a last line that ends with ": 0 changed, 0 ' +
    'added, 0 removed." counts as "No criterion changed since"'), head);
  const none = flat(section(text, 'No criterion changed'));
  // After a go-back the planner starts also with no changed criterion, and the file of the
  // verdict makes the step plan a new pass once.
  assert.ok(head.includes('with "Went back:", "After a go-back".'), head);
  const back = flat(section(text, 'After a go-back'));
  // Catches: a plan whose rows are all built, that stays as it is after a failed check.
  assert.ok(back.includes('For "Also change <paths>.", also tell it to add the paths ' +
    'to the Files of the deliverable that needs them, or a row for them with `none` in Criteria. ' +
    'The Change of that row states the repair, from the cause in the line, as Build gets only ' +
    'the row. With "First make this test fail:", it is always a new row.'), back);
  // Catches: a row that loses the test, so that Build repairs a guess without a try to show it.
  const planning = flat(skill('planning-builds'));
  assert.ok(planning.includes('For a line with `First make this test fail: <test file>, ' +
    '"<message>".`, the Change ends with `Failed elsewhere: <test file>: "<message>".`, and this ' +
    'path may be in it.'));
  assert.ok(planning.includes('for `none`, the test file of "Failed elsewhere:", else the one ' +
    'that the row adds or changes; else `n/a`.'));
  assert.ok(planning.includes('**Check:** as for `none` in "The deliverables".'));
  // Catches: a withdrawn criterion whose test file no step deletes, or a file that goes with
  // the test of another criterion.
  assert.ok(planning.includes('When a test file on the line "Added by this work item:", which ' +
    'an earlier `acceptance-lock.json` lists, has only tests of removed criteria, add a row ' +
    'that deletes it: `none` in Criteria, that file in Files and `n/a` in Check. Remove that ' +
    'row when a criterion of the file comes back.'));
  // Catches: a planner that deletes a test file that the project had before the work, or one of
  // a person in a change request that the work item was taken in from.
  assert.ok(first.includes('With a line "Removed:" or "Fix first: p<N>: Remove" of `changes`, ' +
    'give it and the plan reviewer the line of "The files of this work item" at each start.'));
  const added = flat(section(skill('running-a-software-workflow'), 'The files of this work item'));
  assert.ok(added.includes('``` Added by this work item: each path that git diff --name-only ' +
    '--no-renames --diff-filter=A <base> HEAD prints. ``` `<base>` is the `commit` of ' +
    '`qory.branch_base`. With an entry `why: source`, `folder: .` in `qory.change_requests`, ' +
    'whose branch can have a person\'s tests, give no line.'), added);
  assert.ok(flat(skill('checking-build-plans')).includes('Each Change is in plain words, but for ' +
    'a `Failed elsewhere: <test file>: "<message>".` at its end.'));
  // Catches: a plan writer that may not add the row of the repair, and a plan reviewer that refuses it.
  assert.ok(flat(skill('planning-builds')).includes('no criterion states, or for the repair of ' +
    'a failed check, has `none`.'));
  assert.ok(flat(skill('checking-build-plans')).includes('or no person\'s words ask for, unless it ' +
    'repairs a failed check that a "Fix first:" line names, or deletes a test file that has ' +
    'only tests of removed criteria. In a new row, that file is on the line "Added by this ' +
    'work item:".'));
  // Only this workflow takes the points of a go-back: fixes prints them in every session of
  // Build, above "Went back:", and the shared section keeps them from the other agents.
  assert.ok(flat(section(skill('running-a-software-workflow'), 'Back to the plan')).includes(
    'Outside `plan-implementation` and `implement-fast-track`, pass no "Fix first:" line ' +
    'above "Went back:" to an agent.'));
  assert.ok(flat(read(CORE, 'skills', 'running-a-workflow', 'SKILL.md')).includes('Pass no line ' +
    'above "Went back:" to an agent unless your workflow says what to do with it.'));
  assert.ok(back.includes('In step 2, give `step begin` one more file for each such line: ' +
    '`<path>`.'), back);
  // Catches: a deliverable that counts as built, though the run that solved a conflict kept
  // the base's side in its place. A deliverable that the planner changes gets a new id.
  // Nor one that undoes the base again for a criterion that contradicts it.
  assert.ok(back.includes('For "This work item no longer fits", also tell it that the branch ' +
    'lost that part of the work and its tests. It changes each deliverable of the part, so ' +
    'that Build makes both again, but not for a criterion that its "Stop conditions" report as ' +
    'a contradiction, or that an answer about this contradiction changed or withdrew. After ' +
    '"Keep <AC-N> and change <base> back", Build makes the part again.'), back);
  assert.ok(back.includes('In step 4, tell the planner that each of those lines states what ' +
    'the plan must change'), back);
  assert.ok(none.includes('Run no `step begin`, start no agent, and push nothing.'), none);
  assert.ok(none.includes('When the run is alone, run `<qory> run verdict passed`, and end ' +
    'with "No criterion changed since acceptance-lock version <N>, so the run changed no ' +
    'plan and wrote no checks."'), none);
});

test('with no criterion changed since the lock, a newer build plan starts no agent and pushes nothing', () => {
  const w = work();
  withPlan(w);
  // The lock locks criteria version 1, which is the approved version, and a build plan of
  // version 2 is newer than the lock.
  const index = path.join(w.artifacts, 'index.json');
  withLock(w);
  version(w.artifacts, 'build-plan', 2, 'build-plan.md', planOf(4));
  listVersion(index, 'build-plan', 2, 'run-0');
  assert.equal(changesOf(w), 'No criterion changed since acceptance-lock version 1.\n');
  const record = JSON.parse(fs.readFileSync(path.join(w.repo, '.qory', 'build', 'changes.json'),
    'utf8'));
  assert.equal(record.mode, 'none');
  // The run called qory for nothing: no pull, no push.
  assert.equal(fs.existsSync(w.log), false);
  // The newer build plan is the newest version, as the skill leaves it.
  assert.equal(read(w.artifacts, 'build-plan', 'main', 'v2', 'build-plan.md'), planOf(4));
});

// A criteria version from a member's feedback starts a new pass of the plan, and Build builds
// a changed deliverable again, only with these three texts.
test('the plan pins the criteria file, and a changed deliverable gets a new id', () => {
  const flat = (text) => text.replace(/\s+/g, ' ').trim();
  const order = flat(section(skill('workflow-plan-implementation'), 'The order of the run'));
  assert.ok(order.includes('Its files are ' +
    '`<folder>/acceptance-criteria/main/v<T>/acceptance-criteria.json`'), order);
  assert.ok(order.includes('`<T>` is the `target` of `.qory/build/changes.json` in the ' +
    'working folder'), order);
  assert.ok(order.includes('else the largest `number` of the versions of ' +
    '`acceptance-criteria` in `<folder>/index.json` with no `cancelled` set to `true`'), order);
  const planning = flat(skill('planning-builds'));
  assert.ok(planning.includes('Plan from the `acceptance-criteria.json` whose path the run ' +
    'gives you'), planning);
  assert.ok(planning.includes('A deliverable that you change in its Change, Criteria, Files ' +
    'or Check gets the next unused id above the highest in the newest `build-plan`'), planning);
  const checking = flat(skill('checking-build-plans'));
  assert.ok(checking.includes('a new id for a row that differs from the row of its id in the ' +
    'newest version in its Change, Criteria, Files or Check'), checking);
});

// ---- The check of a plan in change mode -----------------------------------------------------

// changed writes the record of `checks.cjs changes` in the checkout of w, as that verb does.
function changed(w, record) {
  const file = path.join(w.repo, '.qory', 'build', 'changes.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(record));
}

// withPlan stores planOf(3) as version 1 of build-plan in the artifact folder of w.
function withPlan(w) {
  version(w.artifacts, 'build-plan', 1, 'build-plan.md', planOf(3));
  listVersion(path.join(w.artifacts, 'index.json'), 'build-plan', 1, 'run-0');
}

// withLock stores acceptance-lock version 1, which locks criteria version 1, or the version
// criteria, in the artifact folder of w.
function withLock(w, criteria = 1) {
  const lock = { criteria: { version: criteria }, start_commit: 'a'.repeat(40),
    commit: git(w.repo, w.env, 'rev-parse', 'HEAD'),
    checks: [{ criterion: 'ac-1', path: 'tests/part-1.test.ts',
      command: 'npm test -- tests/part-1.test.ts', format: 'junit', failed_with: 1, sha256: H,
      criterion_sha256: H }],
    step_manifest: { steps: [{ id: 'ac-1-1', command: 'npm test -- tests/part-1.test.ts',
      result_file: 'out/junit.xml', minutes: 5, read_only: [{ path: 'tests/part-1.test.ts' }] }],
    put_back: { base: [{ commit: 'b'.repeat(40) }], folders: [{ path: 'tests' }], keep: [],
      steps: ['ac-1-1'] } } };
  version(w.artifacts, 'acceptance-lock', 1, 'acceptance-lock.json', JSON.stringify(lock));
  listVersion(path.join(w.artifacts, 'index.json'), 'acceptance-lock', 1, 'run-0');
}

test('in change mode, the check of a plan finds a changed deliverable that lists no changed criterion', () => {
  const w = work();
  withPlan(w);
  withLock(w);
  const call = session(w);
  const file = path.join(w.artifacts, 'build-plan.md');
  const record = { mode: 'changes', lock: 1, criteria: 1, target: 1, changed: ['ac-2'],
    added: [], removed: [], unchanged: ['ac-1', 'ac-3', 'ac-4'], tests: ['ac-2'], leaves: [],
    paths: [] };
  changed(w, record);
  // The row of AC-2 changes, with a new id: no finding. The row of AC-1 changes too: one
  // finding.
  fs.writeFileSync(file, planOf(3).replace('| d-2 | Write one row per order.',
    '| d-4 | Write one row per item.'));
  assert.equal(call('check', 'build-plan', file).status, 0);
  fs.writeFileSync(file, planOf(3).replace('Add the export service.', 'Add the CSV service.'));
  const refused = call('check', 'build-plan', file);
  assert.equal(refused.status, 0, refused.err);
  assert.match(refused.out, /Restore d-1 of build-plan.md as the newest version has it\.\n/);
  // A row that the newest version lacks and that lists no changed criterion is removed.
  fs.writeFileSync(file, planOf(3).replace('| d-3 |', '| d-9 |'));
  assert.match(call('check', 'build-plan', file).out, /Remove d-9 of build-plan.md\./);
  // A record from another lock or another criteria version is out of date.
  for (const stale of [{ lock: 2 }, { target: 2 }]) {
    changed(w, { ...record, ...stale });
    const old = call('check', 'build-plan', file);
    assert.equal(old.status, 0, old.out);
    assert.match(old.out, /^Run checks\.cjs changes again: its record is out of date\.\n/);
  }
  // With no record of change mode, or the mode full, the check finds nothing of this kind.
  fs.rmSync(path.join(w.repo, '.qory'), { recursive: true });
  fs.writeFileSync(file, planOf(3).replace('| d-1 | Add the export service.',
    '| d-4 | Add the CSV service.'));
  assert.equal(call('check', 'build-plan', file).status, 0);
  // Nor with a record that lists only a cause, such as an open finding on the check of ac-2.
  changed(w, { ...record, changed: [], unchanged: ['ac-1', 'ac-2', 'ac-3', 'ac-4'],
    caused: ['ac-2'] });
  const caused = call('check', 'build-plan', file);
  assert.equal(caused.status, 0, caused.out);
  assert.doesNotMatch(caused.out, /No criterion of it changed/);
  // After a go-back, the plan may get a row for a part that no criterion states.
  fs.writeFileSync(file, planOf(3).replace(/^(\| d-3 .*)$/m, '$1\n| d-4 | Keep the file ' +
    'downloads. | none | `src/files.ts` | n/a |'));
  const asked = call('check', 'build-plan', file);
  assert.equal(asked.status, 0, asked.err);
  assert.doesNotMatch(asked.out, /d-4/);
  changed(w, { mode: 'full', reason: 'no acceptance lock counts' });
  assert.equal(call('check', 'build-plan', file).status, 0);
});

// Feedback withdraws AC-4, which d-3 lists beside AC-1 and AC-3. The planner changes the row,
// so the row gets a new id, d-4, and lists the two criteria that are left. The draft has no
// row d-3, and the newest plan has no row d-4: the criteria of the row that the draft lacks
// count for the new row.
test('in change mode, a new id passes after its old row lost a criterion', () => {
  const w = work();
  withPlan(w);
  withLock(w);
  const criteria = JSON.parse(CRITERIA_JSON);
  criteria.criteria.find((one) => one.id === 'ac-4').removed = { reason: 'A member withdrew it.' };
  const index = path.join(w.artifacts, 'index.json');
  version(w.artifacts, 'acceptance-criteria', 2, 'acceptance-criteria.json',
    `${JSON.stringify(criteria, null, 2)}\n`);
  const listed = JSON.parse(fs.readFileSync(index, 'utf8'));
  const entry = listed.artifacts.find((one) => one.type === 'acceptance-criteria');
  entry.versions.push({ id: 'av_ac2', number: 2, writer: { kind: 'person', user_id: 'us_1' },
    at: '2026-11-19T10:00:00Z', files: [], approvals: [] });
  entry.newest_version = 2;
  entry.approved_version = 'av_ac2';
  fs.writeFileSync(index, JSON.stringify(listed));
  changed(w, { mode: 'changes', lock: 1, criteria: 1, target: 2, changed: [], added: [],
    removed: ['ac-4'], unchanged: ['ac-1', 'ac-2', 'ac-3'], tests: [], leaves: ['ac-4'],
    paths: [] });
  const call = session(w);
  const file = path.join(w.artifacts, 'build-plan.md');
  const draft = planOf(3).replace('| d-3 |', '| d-4 |').replace(`; ${quoted('ac-4')}`, '');
  assert.notEqual(draft, planOf(3).replace('| d-3 |', '| d-4 |'));
  fs.writeFileSync(file, draft);
  const checked = call('check', 'build-plan', file);
  assert.equal(checked.status, 0, checked.out + checked.err);
  // A row that keeps its id and lists no changed criterion still may not change.
  fs.writeFileSync(file, draft.replace('Add the export service.', 'Add the CSV service.'));
  assert.match(call('check', 'build-plan', file).out,
    /Restore d-1 of build-plan.md as the newest version has it\.\n/);
});

// A member's answer changed or withdrew AC-2, which a change on the base contradicts, and the
// same return lost the part of d-1, whose criterion AC-1 did not change.
test('in change mode, a lost part of an unchanged criterion gets a new row beside the answer',
  () => {
  const lost = (text) => text.replace('| d-1 | Add the export service.',
    '| d-5 | Add the export service again.');
  const w = work();
  withPlan(w);
  withLock(w);
  const call = session(w);
  const file = path.join(w.artifacts, 'build-plan.md');
  const record = { mode: 'changes', lock: 1, criteria: 1, target: 1, changed: ['ac-2'],
    added: [], removed: [], unchanged: ['ac-1', 'ac-3', 'ac-4'], tests: ['ac-2'], leaves: [],
    paths: [] };
  changed(w, record);
  // Change: the row of AC-2 gets a new id too, as its words are others.
  const answered = lost(planOf(3)).replace('| d-2 | Write one row per order.',
    '| d-4 | Write one row per item.');
  fs.writeFileSync(file, answered);
  const both = call('check', 'build-plan', file);
  assert.equal(both.status, 0, both.err);
  assert.doesNotMatch(both.out, /No criterion of it changed/);
  // Withdraw: the row of AC-2 leaves the plan.
  changed(w, { ...record, changed: [], removed: ['ac-2'], tests: [], leaves: ['ac-2'] });
  fs.writeFileSync(file, lost(planOf(3)).replace(/^\| d-2 .*\n/m, ''));
  const withdrawn = call('check', 'build-plan', file);
  assert.equal(withdrawn.status, 0, withdrawn.err);
  assert.doesNotMatch(withdrawn.out, /No criterion of it changed/);
});

// With no record read, the one finding on a changed d-1 is the one of its id, not "Restore".
const NEW_ID_ONLY = /^Give d-1 of build-plan\.md a new id above d-3: it differs from version 1\.\n/;

test('in change mode, the check of a plan reads no record that has a second link', () => {
  const w = work();
  withPlan(w);
  withLock(w);
  const call = session(w);
  const file = path.join(w.artifacts, 'build-plan.md');
  changed(w, { mode: 'changes', lock: 1, criteria: 1, target: 1, changed: ['ac-2'],
    added: [], removed: [], unchanged: ['ac-1', 'ac-3', 'ac-4'], tests: ['ac-2'], leaves: [],
    paths: [] });
  fs.writeFileSync(file, planOf(3).replace('Add the export service.', 'Add the CSV service.'));
  assert.equal(call('check', 'build-plan', file).status, 0);
  // A second link to the record could rewrite it, so the check reads no record: d-1 then gets
  // only the finding of its id.
  fs.linkSync(path.join(w.repo, '.qory', 'build', 'changes.json'), path.join(w.repo, 'alias.json'));
  assert.match(call('check', 'build-plan', file).out, NEW_ID_ONLY);
});

test('in change mode, the check of a plan reads no record that is a link or lies below a link', () => {
  const w = work();
  withPlan(w);
  withLock(w);
  const call = session(w);
  const file = path.join(w.artifacts, 'build-plan.md');
  const record = path.join(w.repo, '.qory', 'build', 'changes.json');
  changed(w, { mode: 'changes', lock: 1, criteria: 1, target: 1, changed: ['ac-2'],
    added: [], removed: [], unchanged: ['ac-1', 'ac-3', 'ac-4'], tests: ['ac-2'], leaves: [],
    paths: [] });
  fs.writeFileSync(file, planOf(3).replace('Add the export service.', 'Add the CSV service.'));
  assert.equal(call('check', 'build-plan', file).status, 0);
  // The record moves to a file outside the folder, and changes.json links to it.
  const elsewhere = path.join(w.repo, 'elsewhere');
  fs.mkdirSync(elsewhere);
  fs.renameSync(record, path.join(elsewhere, 'changes.json'));
  fs.symlinkSync(path.join(elsewhere, 'changes.json'), record);
  assert.match(call('check', 'build-plan', file).out, NEW_ID_ONLY);
  // The folder .qory/build is a link to a folder that has the record.
  fs.rmSync(record);
  const build = path.dirname(record);
  const moved = path.join(w.repo, 'build-moved');
  fs.renameSync(build, moved);
  fs.copyFileSync(path.join(elsewhere, 'changes.json'), path.join(moved, 'changes.json'));
  fs.symlinkSync(moved, build);
  assert.match(call('check', 'build-plan', file).out, NEW_ID_ONLY);
});

test('in change mode, a withdrawn acceptance-lock leaves the lock of the record in place', () => {
  const w = work();
  withPlan(w);
  withLock(w);
  // Version 2 of acceptance-lock is a withdrawal: the locks before it still count.
  const index = path.join(w.artifacts, 'index.json');
  listVersion(index, 'acceptance-lock', 2, 'run-0');
  const data = JSON.parse(fs.readFileSync(index, 'utf8'));
  data.artifacts.find((one) => one.type === 'acceptance-lock').versions
    .find((one) => one.number === 2).withdrawn = true;
  fs.writeFileSync(index, JSON.stringify(data));
  const file = path.join(w.artifacts, 'build-plan.md');
  changed(w, { mode: 'changes', lock: 1, criteria: 1, target: 1, changed: ['ac-2'],
    added: [], removed: [], unchanged: ['ac-1', 'ac-3', 'ac-4'], tests: ['ac-2'], leaves: [],
    paths: [] });
  fs.writeFileSync(file, planOf(3).replace('Add the export service.', 'Add the CSV service.'));
  const result = session(w)('check', 'build-plan', file);
  assert.doesNotMatch(result.out, /record is out of date/);
  assert.match(result.out, /Restore d-1 of build-plan.md as the newest version has it\./);
});

test('running-a-software-workflow has no ${qory:...}', () => {
  // A compose writes a skill with one as a folder of links to its files, and the checks script
  // refuses the checks of a folder with a link.
  assert.doesNotMatch(skill('running-a-software-workflow'), /\$\{qory:/);
});

// ---- An old question on the number of changes or criteria -----------------------------------

// The options of the questions that runs asked before, each with its question.
const OLD_ANSWERS = [
  ['Which changes do you want to build in this work item?', [
    'Build all 9 changes in this work item.',
    'Build the changes for "The export is a file" here; take in "The button is off" as a new ' +
      'work item.',
    'Build the first 7 changes here; take in the other 2 changes ("Quote a name", "Write the ' +
      'dates") as a new work item.']],
  ['Split the work item?', ['Keep all 9 criteria in this work item.',
    'Split the work item into the export and the import']],
];

test('an old question on the number of changes changes nothing in the check, answered or open', () => {
  for (const [question, titles] of OLD_ANSWERS) {
    for (const picked of [null, ...titles]) {
      const w = work();
      const call = session(w);
      version(w.artifacts, 'questions', 1, 'questions.json', JSON.stringify({ questions: [{
        id: 'q1', question, about: { work_item: true }, context: 'The plan has 9 changes.',
        options: titles.map((title) => ({ title, explanation: 'It is one way.' })),
        state: picked ? 'answered' : 'open', asked: { run: 1, at: T },
        ...(picked ? { answer: { option: picked, by: { name: 'Sam Example' }, at: T } } : {}) }] }));
      listVersion(path.join(w.artifacts, 'index.json'), 'questions', 1, 'run-0');
      const file = path.join(w.artifacts, 'build-plan.md');
      fs.writeFileSync(file, planOf(12));
      const checked = call('check', 'build-plan', file);
      assert.equal(checked.status, 0, checked.out);
      assert.ok(checked.err.endsWith('; 12 deliverables; 0 findings.\n'), checked.err);
      const pushed = qory(w, call, 'artifact', 'push', 'build-plan', file);
      assert.equal(pushed.status, 0, pushed.err);
    }
  }
});

// ---- The Files rule ------------------------------------------------------------------------

// planning-builds has one example plan, in a code block.
const EXAMPLE = fenced(skill('planning-builds').slice(skill('planning-builds').indexOf('\n## An example\n')));

test('the example plan of planning-builds passes the check of build-plan, with its App address', () => {
  const w = work();
  const call = session(w);
  // The criteria of the example are the testdata's: replace the fixture's version.
  const testdata = path.join(SOFTWARE, 'testdata');
  version(w.artifacts, 'acceptance-criteria', 1, 'acceptance-criteria.json',
    fs.readFileSync(path.join(testdata, 'acceptance-criteria.json'), 'utf8'));
  version(w.artifacts, 'demo-scenarios', 1, 'demo-scenarios.md',
    fs.readFileSync(path.join(testdata, 'demo-scenarios.md'), 'utf8'));
  const file = path.join(w.artifacts, 'build-plan.md');
  fs.writeFileSync(file, `${EXAMPLE}\n`);
  // The saved reply exists; the job is a new file, as its Change says.
  fs.mkdirSync(path.join(w.repo, 'replies'));
  fs.writeFileSync(path.join(w.repo, 'replies', 'delayed-order.md'), 'The hours.\n');
  const result = call('check', 'build-plan', file);
  assert.equal(result.status, 0, result.out);
  assert.match(result.err, /; 3 deliverables; 0 findings\.\n$/);
  // The Summary has the line of the address, outside a code block, with an http address.
  assert.match(EXAMPLE, /\n\nApp address: `https?:\/\/[^\s`]+`\n/);
  assert.match(EXAMPLE, /\n\| serve \| `[^`]+` \| none \| /);
  // The Commands table keeps its seven columns.
  assert.ok(EXAMPLE.includes('| Kind | Command | Test files | Result file | Result format | ' +
    'Rerun | Source |\n|---|---|---|---|---|---|---|\n'));
  // Each Criteria cell is the id and the quoted first sentence, never a bare id.
  const rows = EXAMPLE.split('\n').filter((line) => /^\| d-\d+ /.test(line));
  assert.equal(rows.length, 3);
  for (const row of rows) {
    const cell = row.split('|')[3].trim();
    for (const one of cell.split('; ')) assert.match(one, /^AC-[1-9][0-9]*, "[^"]+[^."]"$/);
  }
});

// checkout returns a git checkout whose artifact folder has the build plan text as version 1,
// as the pull of the session writes it, with the files of paths written and not committed.
function checkout(plan, paths) {
  const w = work();
  const folder = path.join(w.repo, '.qory/artifacts');
  fs.mkdirSync(path.join(folder, 'build-plan/main/v1'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'build-plan/main/v1/build-plan.md'), plan);
  fs.writeFileSync(path.join(folder, 'index.json'), JSON.stringify({ artifacts: [{
    type: 'build-plan', name: 'main', approved_version: null, newest_version: 1,
    versions: [{ id: 'ver_1', number: 1, writer: { kind: 'run', run_id: 'run_1' }, files: [] }] }] }));
  fs.writeFileSync(path.join(w.repo, '.gitignore'), '.qory/\n');
  git(w.repo, w.env, 'add', '.gitignore');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Ignore .qory');
  for (const file of paths) {
    fs.mkdirSync(path.dirname(path.join(w.repo, file)), { recursive: true });
    fs.writeFileSync(path.join(w.repo, file), `The ${file}.\n`);
  }
  const call = session(w, folder);
  return { w, scope: () => call('scope', '--plan') };
}

test('scope --plan lets a locked check and its helper in when the Files list them, and refuses them when they do not', () => {
  // write-acceptance-checks commits the check file of d-3, and a helper that the check uses.
  const written = ['tests/corrected-reply.test.ts', 'tests/helpers/orders.ts'];
  const allowed = checkout(EXAMPLE, written).scope();
  assert.equal(allowed.status, 0, allowed.out);
  assert.deepEqual(allowed.lines, ['Passed: 2 changed paths in the files of the build plan.']);
  // The same plan without the Files of the check file: the scope check refuses both paths.
  const without = EXAMPLE.replace('`jobs/corrected-reply.ts`, `tests/`', '`jobs/corrected-reply.ts`');
  assert.notEqual(without, EXAMPLE);
  const refused = checkout(without, written).scope();
  assert.equal(refused.status, 1, refused.out);
  assert.ok(refused.lines.includes('Undo the change to "tests/corrected-reply.test.ts": it is outside the scope.'),
    refused.out);
  assert.ok(refused.lines.includes('Undo the change to "tests/helpers/orders.ts": it is outside the scope.'),
    refused.out);
});

// ---- Folders of the run ------------------------------------------------------------------

// WEB is the name of a folder of the run that lasts: the folder of a change request with why
// source, as long as qory writes one, 49 characters. DOCS is the name of one with why named,
// which is in one run only.
const WEB = 'example-org-web-application-frontend-rep-1a2b3c4d';
const DOCS = 'example-docs-2b3c4d5e';

// folderPlan is the plan of planOf(2) with d-2 in the folder WEB, and the section of its
// commands.
const folderPlan = () => planOf(2).replace('`src/part-2.ts`, `tests/part-2.test.ts` | ' +
  '`tests/part-2.test.ts`', `\`${WEB}: app/page.ts\`, \`${WEB}: tests/page.test.ts\` | ` +
  `\`${WEB}: tests/page.test.ts\``) + `\n${COMMANDS.replace('## Commands', `## Commands in ${WEB}`)}`;

// folderWork returns { w, call, inputs, check }: a work whose folder WEB is a checkout with
// app/page.ts, and inputs.json that lists it, with why source, and DOCS, with why named.
// check(md) runs the check of build-plan on md with those inputs.
function folderWork() {
  const w = work();
  const web = path.join(w.repo, '.qory/change-requests', WEB);
  fs.mkdirSync(path.join(web, 'app'), { recursive: true });
  fs.writeFileSync(path.join(web, 'app/page.ts'), 'export {};\n');
  git(web, w.env, 'init', '-q');
  git(web, w.env, 'add', 'app');
  git(web, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Start');
  fs.mkdirSync(path.join(w.repo, '.qory/change-requests', DOCS), { recursive: true });
  const inputs = path.join(fresh('in'), 'inputs.json');
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {},
    start_commits: [{ path: w.repo, commit: git(w.repo, w.env, 'rev-parse', 'HEAD') }],
    start_artifacts: '', change_requests: [
      { name: 'example-shop-0a1b2c3d', folder: '.', why: 'source', harness_extensions: {} },
      { name: WEB, folder: `.qory/change-requests/${WEB}`, why: 'source', harness_extensions: {} },
      { name: DOCS, folder: `.qory/change-requests/${DOCS}`, why: 'named',
        harness_extensions: {} }] } }));
  const call = session(w);
  const check = (md) => {
    const file = path.join(w.artifacts, 'build-plan.md');
    fs.writeFileSync(file, md);
    return call('check', 'build-plan', '--inputs', inputs, file);
  };
  return { w, call, inputs, check };
}

const findingOf = (result, start) => result.out.split('\n')
  .findIndex((line) => line.startsWith(start));

test('build-plan: a row in another folder of the run passes', () => {
  const { check } = folderWork();
  const passed = check(folderPlan());
  assert.equal(passed.status, 0, passed.out);
  assert.match(passed.err, /; 2 deliverables; 0 findings\.\n$/);
});

test('build-plan: a name that is no lasting folder of the run is a finding with its fix', () => {
  const { check } = folderWork();
  for (const name of ['example-shop-9f9f9f9f', DOCS, 'example-shop-0a1b2c3d']) {
    const result = check(folderPlan().split(WEB).join(name));
    assert.equal(result.status, 0, result.out);
    assert.ok(findingOf(result, 'Write the paths of d-2 of build-plan.md in a folder of the run, ' +
      'or with no name.') >= 0, result.out);
    assert.ok(result.out.includes(`"${name}" is no folder of a change request that every run of ` +
      `the work item has. The folders are ${WEB}.`), result.out);
  }
});

// Catches a run with one folder, whose inputs.json lists no change request in another folder,
// that takes a path with a name before it as a path of a folder that it does not have.
test('build-plan: in a run with one folder, a name before a path breaks the form', () => {
  const { w, call } = folderWork();
  const file = path.join(w.artifacts, 'build-plan.md');
  fs.writeFileSync(file, folderPlan());
  const start = [{ path: w.repo, commit: git(w.repo, w.env, 'rev-parse', 'HEAD') }];
  for (const more of [{}, { change_requests: [{ name: 'example-shop-0a1b2c3d', folder: '.',
    why: 'source', harness_extensions: {} }] }]) {
    const inputs = path.join(fresh('in'), 'inputs.json');
    fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {},
      start_commits: start, start_artifacts: '', ...more } }));
    const result = call('check', 'build-plan', '--inputs', inputs, file);
    assert.equal(result.status, 0, result.out);
    assert.ok(findingOf(result, 'Write the Files of d-2 in build-plan.md as paths below the ' +
      'top of the checkout.') >= 0, result.out);
    assert.ok(result.out.includes(`"${WEB}: app/page.ts" is no path in the checkout.`),
      result.out);
  }
});

test('build-plan: a row in two folders is a finding with its fix', () => {
  const { check } = folderWork();
  const fix = 'Put the Files and Check of d-2 of build-plan.md in one folder, or split the row.';
  const cases = [
    folderPlan().replace(`\`${WEB}: app/page.ts\``, '`src/part-2.ts`'),
    folderPlan().replace(` | \`${WEB}: tests/page.test.ts\` |`, ' | `tests/part-2.test.ts` |'),
  ];
  for (const md of cases) {
    assert.notEqual(md, folderPlan());
    const result = check(md);
    assert.equal(result.status, 0, result.out);
    assert.ok(findingOf(result, fix) >= 0, result.out);
    assert.match(result.out, new RegExp(`Its paths are in (the working folder and ${WEB}|${WEB} ` +
      'and the working folder)\\. Write a path of another folder as <name>: <path>\\.'));
  }
});

test('build-plan: each folder of a row has its section of commands, and only such a folder', () => {
  const { check } = folderWork();
  const without = folderPlan().split(`\n## Commands in ${WEB}`)[0];
  const missing = check(without);
  assert.equal(missing.status, 0, missing.out);
  assert.ok(findingOf(missing, `Add ## Commands in ${WEB} to build-plan.md.`) >= 0, missing.out);
  assert.ok(missing.out.includes('d-2 has files in that folder, and the run checks each folder ' +
    'with the commands of its section.'), missing.out);
  const other = `${planOf(2)}\n${COMMANDS.replace('## Commands', `## Commands in ${WEB}`)}`;
  const extra = check(other);
  assert.equal(extra.status, 0, extra.out);
  assert.ok(findingOf(extra, `Remove ## Commands in ${WEB} from build-plan.md.`) >= 0, extra.out);
  assert.ok(extra.out.includes('No deliverable has files in that folder.'), extra.out);
  // The section has the rows of ## Commands, targeted too.
  const bare = check(folderPlan().replace(/\| targeted \| `npm test --` \|[^\n]*\n$/, ''));
  assert.equal(bare.status, 0, bare.out);
  // A first line that the name makes too long names the section on the next line.
  assert.ok(findingOf(bare, 'Add the kind targeted to the folder\'s section.') >= 0, bare.out);
  assert.ok(bare.out.includes(`The section is ## Commands in ${WEB} of build-plan.md.`), bare.out);
  const section = COMMANDS.replace('## Commands', `## Commands in ${WEB}`);
  const empty = check(folderPlan().replace(section, section.replace(
    '| serve | none | none | none | none | none |', '| serve | none | none |  | none |')));
  assert.equal(empty.status, 0, empty.out);
  assert.ok(findingOf(empty, 'Write a path or none in the Result file of serve in the folder\'s ' +
    'section: the cell is empty.') >= 0, empty.out);
  assert.ok(empty.out.includes(`The section is ## Commands in ${WEB} of build-plan.md.`), empty.out);
});

test('build-plan: a built row of a folder that the run lacks stays as it is', () => {
  const gone = 'example-old-3c4d5e6f';
  const md = folderPlan().split(WEB).join(gone);
  const { w, call, check } = folderWork();
  const unbuilt = check(md);
  assert.equal(unbuilt.status, 0, unbuilt.out);
  assert.ok(findingOf(unbuilt, 'Write the paths of d-2 of build-plan.md in a folder of the run')
    >= 0, unbuilt.out);
  // The ledger lists d-2 as built.
  const row = { id: 'deliverable:d-2', pass: 1, kind: 'deliverable', workflow: 'implement-plan',
    inputs: H, state: 'done', base: 'a'.repeat(40), commit: 'b'.repeat(40), replays: 0,
    started_at: T, ended_at: T, attempts: [] };
  version(w.artifacts, 'build-ledger', 1, 'build-ledger.json',
    JSON.stringify({ steps: [row], escalations: [] }));
  const file = path.join(w.artifacts, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  index.artifacts.push({ type: 'build-ledger', name: 'main', approved_version: null,
    newest_version: 1, versions: [{ id: 'ver_bl1', number: 1,
      writer: { kind: 'run', run_id: 'run_0' }, at: T, files: [] }] });
  fs.writeFileSync(file, JSON.stringify(index));
  const built = check(md);
  assert.equal(built.status, 0, built.out);
  // A later run with one folder keeps it too: a built row reads its name.
  const inputs = path.join(fresh('in'), 'inputs.json');
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {}, start_artifacts: '',
    start_commits: [{ path: w.repo, commit: git(w.repo, w.env, 'rev-parse', 'HEAD') }] } }));
  const plan = path.join(w.artifacts, 'build-plan.md');
  fs.writeFileSync(plan, md);
  const alone = call('check', 'build-plan', '--inputs', inputs, plan);
  assert.equal(alone.status, 0, alone.out);
});

test('scope --plan refuses a change in the working folder at a path that only a row of another folder has', () => {
  const md = folderPlan();
  const refused = checkout(md, ['app/page.ts']).scope();
  assert.equal(refused.status, 1, refused.out);
  assert.ok(refused.lines.includes('Undo the change to "app/page.ts": it is outside the scope.'),
    refused.out);
  const allowed = checkout(md, ['src/part-1.ts']).scope();
  assert.equal(allowed.status, 0, allowed.out);
});

// scopeCheck runs the scope check of build-plan in a separate node process: the command of
// SCOPE_CHECK, from the module's folder, then --base <start commit> and --artifacts <folder>,
// its last arguments. With verb, it runs the program of the command with those arguments.
function scopeCheck(w, base, artifacts, ...verb) {
  const [program, ...words] = SCOPE_CHECK;
  const ran = childProcess.spawnSync(process.execPath, [path.join(SOFTWARE, program),
    ...(verb.length ? verb : [...words, '--base', base, '--artifacts', artifacts])],
  { cwd: w.repo, env: w.env, encoding: 'utf8' });
  return { status: ran.status, out: ran.stdout + ran.stderr };
}

test('the scope check of build-plan exits 0 on a push inside the plan and 1 on one outside ' +
  'it', () => {
  const pushed = (file) => {
    const { w } = checkout(EXAMPLE, []);
    const base = git(w.repo, w.env, 'rev-parse', 'HEAD');
    fs.mkdirSync(path.dirname(path.join(w.repo, file)), { recursive: true });
    fs.writeFileSync(path.join(w.repo, file), 'The change.\n');
    git(w.repo, w.env, 'add', file);
    git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Change');
    return scopeCheck(w, base, path.join(w.repo, '.qory/artifacts'));
  };
  const inside = pushed('replies/delayed-order.md');
  assert.equal(inside.status, 0, inside.out);
  assert.match(inside.out, /^Passed: 1 changed path in the files of the build plan, 1 commit/);
  const outside = pushed('src/prices.ts');
  assert.equal(outside.status, 1, outside.out);
  assert.match(outside.out, /^Take "src\/prices\.ts" out of the commits since the base: it is /);
  // Any verb other than push and scope still exits 2.
  const { w } = checkout(EXAMPLE, []);
  const other = scopeCheck(w, null, null, 'check', 'build-plan', path.join(w.repo, 'plan.md'));
  assert.equal(other.status, 2, other.out);
  assert.equal(other.out, 'Give push <type> <file>... or scope --plan: workflow-checks.cjs runs ' +
    'only push and scope.\n');
});

test('the scope check of build-plan runs the checks of freeze on the commits since the ' +
  'base', () => {
  // A GitHub token, built here so that the file has no key in it.
  const token = `ghp_${'A1b2C3d4E5'.repeat(4)}`;
  // committed makes a checkout with the example plan and commits one change inside its Files,
  // and returns the result of the scope check from the commit before it.
  const committed = (change) => {
    const { w } = checkout(EXAMPLE, []);
    const base = git(w.repo, w.env, 'rev-parse', 'HEAD');
    change(w);
    return scopeCheck(w, base, path.join(w.repo, '.qory/artifacts'));
  };
  const commitFile = (w, file, text, message = 'Change') => {
    fs.mkdirSync(path.dirname(path.join(w.repo, file)), { recursive: true });
    fs.writeFileSync(path.join(w.repo, file), text);
    git(w.repo, w.env, 'add', file);
    git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', message);
  };
  // A key in a file of the plan.
  const inFile = committed((w) => commitFile(w, 'replies/delayed-order.md', `Token ${token}\n`));
  assert.equal(inFile.status, 1, inFile.out);
  assert.match(inFile.out, new RegExp('^Rewrite commit [0-9a-f]{12} without a key in ' +
    '"replies/delayed-order\\.md", line 1\\.\n  The key has the shape ' +
    'github-personal-access-token\\.$', 'm'));
  assert.match(inFile.out, /^Scanned 1 commit since [0-9a-f]{12} for keys: 1 finding\.$/m);
  // A key in the message of a commit whose files are in the plan.
  const inMessage = committed((w) => commitFile(w, 'replies/delayed-order.md', 'The hours.\n',
    `Change ${token}`));
  assert.equal(inMessage.status, 1, inMessage.out);
  assert.match(inMessage.out, new RegExp('^Rewrite the message and headers of commit ' +
    '[0-9a-f]{12} without a key\\.$', 'm'));
  assert.ok(!inFile.out.includes(token) && !inMessage.out.includes(token));
  // A repository committed under a folder of the plan.
  const nested = committed((w) => {
    const head = git(w.repo, w.env, 'rev-parse', 'HEAD');
    git(w.repo, w.env, 'update-index', '--add', '--cacheinfo', `160000,${head},tests/vendor`);
    git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Add a repository');
  });
  assert.equal(nested.status, 1, nested.out);
  assert.match(nested.out, new RegExp('^Rewrite commit [0-9a-f]{12} without the repository ' +
    '"tests/vendor": scope scans no repository\\.$', 'm'));
  // The same commit with no key passes.
  const clean = committed((w) => commitFile(w, 'replies/delayed-order.md', 'The hours.\n'));
  assert.equal(clean.status, 0, clean.out);
  assert.match(clean.out,
    /^Passed: 1 changed path in the files of the build plan, 1 commit with no key\.$/m);
});

// ---- The question about a criterion that cannot be met (blocked-criterion) -----------------

test('blocked-criterion: the question and answer point of a Blocked: line of build-planner ' +
  'on a criterion pass', () => {
  const w = work();
  const call = session(w);
  begin(w, call);
  const failures = section(skill('workflow-plan-implementation'), 'Failures').replace(/\s+/g, ' ');
  assert.ok(failures.includes('`running-a-software-workflow` lists: one that starts with ' +
    '`needs a change to criterion` or `criterion` as "A blocked criterion"'), failures);
  const [id, sentence] = CRITERIA[2];
  const name = id.toUpperCase();
  const quoted = `${name}, "${sentence.replace(/\.$/, '')}"`;
  const blocked = report(w, 'build-planner-1', `What you read:\n- a\n\nBlocked: needs a ` +
    `change to criterion ${id}: The code has no such state.\n\nblocked\n`);
  assert.equal(call('report', 'build-planner', blocked).status, 0);
  // With no points.json, the check at the end stops the session, as the test of
  // blocked-criterion in checks.test.js shows: no review finds the stage unbuilt.
  const points = path.join(w.artifacts, 'points.json');
  // The question of "A blocked criterion" and its answer point pass.
  const question = { id: 'q1', question: `What do you want to do with ${quoted}?`,
    about: { type: 'acceptance-criteria', name: 'main', item: id },
    context: `**Why:** The code has no such state, so ${quoted} cannot be met.\n\n**Checked:** ` +
      'The files of the plan, and the command of the suite, which exits with 0.',
    options: [
      { title: `Change ${quoted}`, proposal: 'The criterion with a state that the code has.',
        explanation: 'The criterion reads as proposed, with a new check.' },
      { title: 'Make it met another way', explanation: 'Write in the note how.' },
      { title: `Withdraw ${quoted}`,
        explanation: `${quoted}, stays in the criteria, marked withdrawn by you.` },
    ],
    state: 'open', asked: { run: 1, at: T } };
  const file = path.join(w.artifacts, 'questions.json');
  fs.writeFileSync(file, JSON.stringify({ questions: [question] }));
  const asked = call('check', 'questions', file);
  assert.equal(asked.status, 0, asked.out);
  // The same question with two answers fails.
  fs.writeFileSync(file, JSON.stringify({ questions: [{ ...question,
    options: question.options.slice(1) }] }));
  const short = call('check', 'questions', file);
  assert.equal(short.status, 0);
  assert.ok(short.lines.includes('Give q1 3 options: Change AC-N, Make it met another way ' +
    'and Withdraw AC-N.'), short.out.slice(0, 400));
  fs.writeFileSync(file, JSON.stringify({ questions: [question] }));
  fs.writeFileSync(points, JSON.stringify([{ text: `${quoted}, cannot be met as approved: the ` +
    'code has no such state.', action: 'answer', question: 'q1' }]));
  const answered = call('check', 'points', points);
  assert.equal(answered.status, 0, answered.out);
  // A criterion that nothing can meet: the question "Withdraw AC-N?" with two options, the
  // withdrawal first, passes the questions check, and its answer point passes.
  const withdraw = { ...question, question: `Withdraw ${quoted}?`,
    options: [question.options[2], question.options[1]] };
  const ask = (one) => {
    fs.writeFileSync(file, JSON.stringify({ questions: [one] }));
    return call('check', 'questions', file);
  };
  // The line of the planner does not decide the form: both questions pass.
  assert.equal(ask(withdraw).status, 0, ask(withdraw).out);
  assert.equal(ask(question).status, 0, ask(question).out);
  const none = report(w, 'build-planner-2', `What you read:\n- a\n\nBlocked: needs a ` +
    `change to criterion ${id}: none: The code has no such state.\n\nblocked\n`);
  assert.equal(call('report', 'build-planner', none).status, 0);
  assert.equal(ask(question).status, 0, ask(question).out);
  assert.equal(ask(withdraw).status, 0, ask(withdraw).out);
  assert.equal(call('check', 'points', points).status, 0);
  // It proposes no change, has the withdrawal first, and names the criterion of its about.
  const two = `Give q1 2 options: Withdraw AC-N, then Make it met another way.`;
  for (const options of [question.options, question.options.slice(1),
    [question.options[2]], [question.options[2], question.options[0]]]) {
    const wrong = ask({ ...withdraw, options });
    assert.equal(wrong.status, 0, wrong.out);
    assert.ok(wrong.lines.includes(two), wrong.out);
  }
  const other = ask({ ...withdraw, question: `Withdraw AC-9, "${sentence.replace(/\.$/, '')}"?` });
  assert.equal(other.status, 0, other.out);
  assert.ok(other.lines.includes(`Write ${name} in the question of q1, as about.item is ` +
    `${id}.`), other.out);
  const text = flat(section(skill('running-a-software-workflow'), 'A blocked criterion'));
  assert.ok(text.includes('`question`: "Withdraw AC-3, "<first sentence>"?"'), text);
});

// ---- The question about a criterion that a newer change on the base contradicts -------------

test('contradicted criterion: the planner asks before it plans, and an answer settles it', () => {
  const words = (text) => text.replace(/\s+/g, ' ');
  // Catches: a planner that plans the lost part again and undoes the change on the base.
  const stops = words(section(agent('build-planner'), 'Stop conditions'));
  assert.ok(stops.includes('With a line "Fix first: This work item no longer fits <base>: ' +
    '<what>", first compare each approved criterion with what `<base>` does now. When building ' +
    'the criterion as written would undo that, change none of its words, and report `Blocked: ' +
    'criterion <ac-N> contradicts <base>: <wording that matches the base>`, one line per ' +
    'criterion.'), stops);
  // Catches: a run that asks the same question in each later session, since the points of the
  // return stay until Build's gate passes.
  assert.ok(stops.includes('A member\'s answer about the same contradiction settles it: follow ' +
    'it, and report no such line. An answer about an earlier change of `<base>` does not.'),
  stops);
  assert.ok(stops.indexOf('first compare') < stops.indexOf('If a criterion cannot be built'));
  assert.match(section(agent('build-planner'), 'Expected output'),
    /\nBlocked: criterion <ac-N> contradicts <base>: <wording that matches the base>\n/);
  assert.ok(words(section(skill('workflow-plan-implementation'), 'After a go-back')).includes(
    'For "This work item no longer fits <base>", also ask for the file and any line of ' +
    'what `<base>` does there now.'));
});

test('contradicted criterion: the question, its point and its push pass, and a mix is refused',
  () => {
  const w = work();
  const call = session(w);
  begin(w, call);
  const base = 'release/1.2';
  const ids = [CRITERIA[1], CRITERIA[2]];
  const quotedOf = ([id, text]) => `${id.toUpperCase()}, "${text.replace(/\.$/, '')}"`;
  // One line per criterion, in one report.
  const blocked = report(w, 'build-planner-1', `What you read:\n- a\n\n${ids.map(([id]) =>
    `Blocked: criterion ${id} contradicts ${base}: The page shows 10 orders.`).join('\n')}` +
    '\n\nblocked\n');
  const kept = call('report', 'build-planner', blocked);
  assert.equal(kept.status, 0, kept.out);
  const question = (one, place) => ({ id: `q${place + 1}`,
    question: `What do you want to do with ${quotedOf(one)}?`,
    about: { type: 'acceptance-criteria', name: 'main', item: one[0] },
    context: '**Why:** The branch release/1.2 shows 10 orders on a page since "Show 10 orders ' +
      'on a page" (28 December).\n\n**Checked:** src/part-1.ts, the commit, and the check that ' +
      'fails.',
    options: [
      { title: `Change ${quotedOf(one)}`, proposal: 'The page shows 10 orders.',
        explanation: 'The criterion reads as proposed, with a new check.' },
      { title: `Keep ${one[0].toUpperCase()} and change ${base} back`,
        explanation: 'The page shows 20 orders again.' },
      { title: `Withdraw ${quotedOf(one)}`, explanation: `The branch stays as it is. ` +
        `${one[0].toUpperCase()} is marked withdrawn by you.` },
    ],
    state: 'open', asked: { run: 1, at: T } });
  const file = path.join(w.artifacts, 'questions.json');
  const checked = (questions) => {
    fs.writeFileSync(file, JSON.stringify({ questions }));
    return call('check', 'questions', file);
  };
  const both = ids.map(question);
  // Each question wants its Keep: the answer of the other question does not fit this line.
  const another = { title: 'Make it met another way', explanation: 'Write in the note how.' };
  const [first, second] = both;
  for (const options of [[first.options[0], another, first.options[2]],
    [first.options[0], another, first.options[1], first.options[2]]]) {
    const mixed = checked([{ ...first, options }, second]);
    assert.ok(mixed.lines.includes(options.length === 4
      ? 'Give q1 3 options: Change AC-N, Keep AC-N and Withdraw AC-N.'
      : 'Give q1 1 option with the title "Keep AC-N and change <base> back".'), mixed.out);
  }
  // The second line of the report is read too.
  assert.ok(checked([first, { ...second, options: [second.options[0], another,
    second.options[2]] }]).lines.includes('Give q2 1 option with the title "Keep AC-N and ' +
    'change <base> back".'));
  // The stub has no lock to pull, which is the one finding: none is on a question.
  // The branch of the title is that of the line, and Keep proposes no wording.
  const keep = (more) => checked([{ ...first, options: [first.options[0],
    { ...first.options[1], ...more }, first.options[2]] }, second]);
  const elsewhere = keep({ title: first.options[1].title.replace(base, 'main') });
  assert.ok(elsewhere.out.includes('Write the branch of the Blocked: line in the title of ' +
    'option 2 of q1.\n  The line has "release/1.2", and the title "main".\n'), elsewhere.out);
  assert.ok(keep({ proposal: 'The page shows 10 orders.' }).lines.includes('Remove the ' +
    'proposal of option 2 of q1.'));
  const passed = checked(both);
  assert.equal(passed.status, 0, passed.err);
  assert.doesNotMatch(passed.out, /q1|q2/);
  const points = path.join(w.artifacts, 'points.json');
  fs.writeFileSync(points, JSON.stringify(ids.map((one, place) => ({ text: `${quotedOf(one)}, ` +
    `contradicts a newer change on ${base}: ${base} shows 10 orders now.`, action: 'answer',
  question: `q${place + 1}` }))));
  const pointed = call('check', 'points', points);
  assert.match(pointed.err, /; 0 findings\.\n/, pointed.out);
  // A push reads no report: the titles tell the question.
  fs.writeFileSync(file, JSON.stringify({ questions: [{ ...first, options: [...first.options,
    another] }] }));
  const refused = qory(w, call, 'artifact', 'push', 'questions', file);
  assert.notEqual(refused.status, 0);
  fs.writeFileSync(file, JSON.stringify({ questions: both }));
  const pushed = qory(w, call, 'artifact', 'push', 'questions', file);
  assert.equal(pushed.status, 0, pushed.err);
  // Keep with the line on a criterion that cannot be met is refused too.
  report(w, 'build-planner-2', `What you read:\n- a\n\nBlocked: needs a change to criterion ` +
    `${ids[0][0]}: The code has no such state.\n\nblocked\n`);
  assert.ok(checked([first]).lines.includes('Give q1 1 option with the title "Make it met ' +
    'another way".'));
});

// ---- A member's answer in the plan (blocked answer) ----------------------------------------

const flat = (text) => text.replace(/\s+/g, ' ');

test('a person\'s word: the planner gets the newest questions and follows each answer, and ' +
  'the reviewer reads them', () => {
  const order = flat(section(skill('workflow-plan-implementation'), 'The order of the run'));
  assert.ok(order.includes('When the work item has `questions`, also give it the path of the ' +
    'newest, `<folder>/questions/main/v<N>/questions.json` with the largest `<N>`.'), order);
  const planner = flat(agent('build-planner'));
  assert.ok(planner.includes('any finding to fix, and, when the work item has questions, the ' +
    'path of the newest `questions.json`. Follow each member\'s answer in it.'), planner);
  assert.ok(flat(section(agent('build-planner'), 'Stop conditions')).includes('If the plan ' +
    'cannot follow a member\'s answer as given, meet its intent another way, and list the ' +
    'change under "Changed:". Only when no way exists, report its "Blocked:" line.'));
  assert.match(section(agent('build-planner'), 'Expected output'),
    /\nBlocked: needs a change to the answer of <question id>: <what blocks it>\n/);
  assert.ok(planner.includes('in one of these nine forms'));
  const review = flat(section(skill('checking-build-plans'), 'Review of a build plan'));
  assert.ok(review.includes('each member\'s answer in the newest `questions`'), review);
  assert.ok(review.includes('A plan that does not follow an answer is a finding marked ' +
    '`writer`, `no direction` and `break`: the planner follows the answer, or reports that the ' +
    'answer needs a change.'), review);
  // An approved spec can still call the point open: the answer applies.
  const settled = 'settled, also where an approved document still calls it open.';
  assert.ok(review.includes(`An answered question is ${settled}`), review);
  assert.ok(flat(read(CORE, 'skills/reading-the-work/SKILL.md')).includes(`The point is ${settled}`));
  assert.ok(flat(agent('plan-reviewer')).includes('`acceptance-criteria`, `spec`, ' +
    '`demo-scenarios`, `build-plan` and `questions`'));
  // A work item with no questions yet is no stop of the reviewer.
  assert.ok(flat(section(agent('plan-reviewer'), 'Stop conditions')).includes('If a folder ' +
    'of the spec, the demo scenarios, the questions or an earlier plan is missing, there is ' +
    'no version yet: go on.'));
});

test('blocked answer: the new question that follows the answer of a Blocked: line of ' +
  'build-planner, and its answer point, pass', () => {
  const w = work();
  const call = session(w);
  begin(w, call);
  const failures = flat(section(skill('workflow-plan-implementation'), 'Failures'));
  assert.ok(failures.includes('`needs a change to the answer of` as "A blocked answer", and ' +
    'any other `needs` as "Stops on the spec"'), failures);
  // A member answered q1 in an earlier run.
  const answer = { option: 'CSV', by: { name: 'Sam Example' }, at: T };
  const stored = { id: 'q1', question: 'Which format does the export write?',
    about: { work_item: true }, context: 'The export writes one file per order list.',
    options: [{ title: 'CSV', explanation: 'Spreadsheets open it.' },
      { title: 'JSON', explanation: 'Programs read it.' }],
    state: 'answered', asked: { run: 0, at: T }, answer };
  version(w.artifacts, 'questions', 1, 'questions.json', JSON.stringify({ questions: [stored] }));
  listVersion(path.join(w.artifacts, 'index.json'), 'questions', 1, 'run_0');
  const cause = 'the export service of the shop writes JSON only';
  const blocked = report(w, 'build-planner-1', 'What you read:\n- a\n\nBlocked: needs a ' +
    `change to the answer of q1: ${cause}.\n\nblocked\n`);
  assert.equal(call('report', 'build-planner', blocked).status, 0);
  const points = path.join(w.artifacts, 'points.json');
  const file = path.join(w.artifacts, 'questions.json');
  // q1 stays answered. A new q2 that follows it, with the paragraphs of "A blocked answer",
  // and the answer point on q2 pass.
  fs.writeFileSync(file, JSON.stringify({ questions: [stored, { id: 'q2',
    question: 'Which file does the export write, now that the shop writes JSON only?',
    about: { work_item: true },
    context: `**Why:** The export cannot write CSV: ${cause}.\n\n**Checked:** src/export.ts ` +
      'writes JSON only.',
    options: [{ title: 'JSON', explanation: 'Programs read it.' }],
    state: 'open', asked: { run: 1, at: T }, follows: ['q1'] }] }));
  const asked = call('check', 'questions', file);
  assert.equal(asked.status, 0, asked.out);
  fs.writeFileSync(points, JSON.stringify([{ text: `The build cannot follow the answer "CSV": ` +
    `${cause}.`, action: 'answer', question: 'q2' }]));
  const answered = call('check', 'points', points);
  assert.equal(answered.status, 0, answered.out);
});

// ---- The offer on a screen change with no demo criterion -----------------------------------

const flatText = (text) => text.replace(/\s+/g, ' ');
// The texts that a member reads for the change of app/orders/page.tsx, the order list, which the
// build plan lists for d-2: the point, the last line of the run, the question, its context and
// its two options.
const OFFER = {
  point: 'The change alters a screen that the acceptance criteria plan no demo for: ' +
    'app/orders/page.tsx.',
  last: 'Answer the question on the screen change, so that Build can go on: app/orders/page.tsx.',
  question: 'Add a demo of the changed order list to the acceptance criteria?',
  why: '**Why:** The build plan changes app/orders/page.tsx, which members see, and the ' +
    'approved acceptance criteria plan no demo for it.',
  checked: '**Checked:** the build plan lists the file for d-2, "Show the status filter".',
  add: 'Add AC-5: "Demo: A member filters the order list by status"',
  addWhy: 'Build plans against the new criterion, and Verify records a demo of the order ' +
    'list. Recommended, because members see this change.',
  undo: 'Undo the screen change',
  undoWhy: 'Build undoes the change to app/orders/page.tsx in its next round, and adds no ' +
    'demo.',
};
// offerTemplates are the texts of "A screen change with no demo" of running-a-software-workflow
// that make the texts of OFFER, each with its key.
const offerTemplates = () => {
  const text = flatText(section(skill('running-a-software-workflow'),
    'A screen change with no demo'));
  const quote = (start, end) => {
    const at = text.indexOf(start);
    assert.notEqual(at, -1, start);
    return text.slice(at, text.indexOf(end, at + start.length) + end.length);
  };
  return {
    point: quote('The change alters a screen', '<paths>.'),
    last: quote('Answer the question on the screen change', '<paths>.'),
    question: quote('Add a demo of the changed', 'criteria?'),
    why: quote('**Why:** The build plan changes', 'no demo for it.'),
    addWhy: quote('Build plans against the new criterion', 'see this change.'),
    undoWhy: quote('Build undoes the change to <paths>', 'adds no demo.'),
  };
};
const fillOffer = (text) => text.replace(/<paths>/g, 'app/orders/page.tsx')
  .replace(/<screen>/g, 'order list');

// offerQuestion returns the question of the offer, with changes, as the questions writer writes
// it from the texts of the skill.
const offerQuestion = (changes = {}) => ({
  id: 'q1', question: OFFER.question, about: { type: 'acceptance-criteria', name: 'main' },
  context: `${OFFER.why}\n\n${OFFER.checked}`,
  options: [
    { title: OFFER.add, recommended: true, explanation: OFFER.addWhy,
      proposal: 'A member filters the order list by status, and the list shows only the ' +
        'orders of that status.' },
    { title: OFFER.undo, explanation: OFFER.undoWhy },
  ],
  state: 'open', asked: { run: 1, at: T }, ...changes,
});

test('screens --plan: step 5 runs it before the review, and a screen file ends the run', () => {
  const plan = skill('workflow-plan-implementation');
  const order = flatText(section(plan, 'The order of the run'));
  const call = 'When `check` has no finding, run `<skill folder>/checks.cjs screens --inputs ' +
    '<input file> --plan`.';
  assert.ok(order.includes(call), order);
  assert.ok(order.indexOf(call) < order.indexOf('Start ${qory:agents/plan-reviewer}'));
  assert.ok(order.includes('When it prints a line that starts with `needs a demo criterion for ' +
    'a screen change: `, run `step end plan failed`, push nothing, and end as "Stops on the ' +
    'spec" of `running-a-software-workflow` lists for each such line.'), order);
  // The planner's line ends the run as "Stops on the spec" lists too, through "Failures".
  const failures = flatText(section(plan, 'Failures'));
  assert.ok(failures.includes('and any other `needs` as "Stops on the spec"'), failures);
  const stops = flatText(section(skill('running-a-software-workflow'), 'Stops on the spec'));
  assert.ok(stops.includes('In Build, a line that starts with `needs a demo criterion for a ' +
    'screen change: `, also from `checks.cjs screens`, ends as "A screen change with no demo" ' +
    'lists.'), stops);
  const planner = agent('build-planner');
  assert.ok(flatText(section(planner, 'Stop conditions')).includes('report `Blocked: needs a ' +
    'demo criterion for a screen change: <path>`, with the path of that file.'));
  assert.match(section(planner, 'Expected output'),
    /\nBlocked: needs a demo criterion for a screen change: <path>\n/);
  assert.match(planner, /in\s+one\s+of\s+these\s+nine\s+forms,/);
  // The planner's report with that line passes the check of a report.
  const w = work();
  const session1 = session(w);
  const blocked = report(w, 'build-planner-1', 'What you read:\n- a\n\nBlocked: needs a demo ' +
    'criterion for a screen change: app/orders/page.tsx\n\nblocked\n');
  const checked = session1('report', 'build-planner', blocked);
  assert.equal(checked.status, 0, checked.out);
});

test('a screen change with no demo: one question with two options and an answer point', () => {
  const templates = offerTemplates();
  for (const [key, template] of Object.entries(templates)) {
    assert.equal(fillOffer(template), OFFER[key], key);
  }
  assert.ok(OFFER.last.length <= 100, OFFER.last);
  const offer = flatText(section(skill('running-a-software-workflow'),
    'A screen change with no demo'));
  // The Why of a step of implement-plan, and "them" for several paths.
  assert.ok(offer.includes('"**Why:** Build changed <paths>, which members see, and the ' +
    'approved acceptance criteria plan no demo for it.", where "it" is "them" for more than ' +
    'one path, and in plan-implementation and after a change to the build plan in ' +
    'implement-plan "**Why:** The build plan changes <paths>'), offer);
  for (const option of ['1. `Add AC-<N>: "Demo: <what the demo shows>"`, with `recommended` set ' +
    'to `true` and with `proposal`', '2. `Undo the screen change`, with no `proposal`',
  '`about`: `{"type": "acceptance-criteria", "name": "main"}`, with no `item`']) {
    assert.ok(offer.includes(option), option);
  }
  const w = work();
  const call = session(w);
  const file = path.join(w.artifacts, 'questions.json');
  const points = path.join(w.artifacts, 'points.json');
  const ask = (question) => {
    fs.writeFileSync(file, JSON.stringify({ questions: [question] }));
    return call('check', 'questions', file);
  };
  const asked = ask(offerQuestion());
  assert.equal(asked.status, 0, asked.out);
  // One option, or the Add option with no proposal, fails the check of the question.
  const one = ask(offerQuestion({ options: offerQuestion().options.slice(0, 1) }));
  assert.equal(one.status, 0, one.out);
  assert.match(one.out, /Give q1 2 options: Add AC-N and Undo the screen change\./);
  const [add, undo] = offerQuestion().options;
  const bare = { ...add };
  delete bare.proposal;
  const noProposal = ask(offerQuestion({ options: [bare, undo] }));
  assert.equal(noProposal.status, 0, noProposal.out);
  assert.match(noProposal.out, /Write the criterion in proposal/);
  // The answer point on the question passes the check of points.
  ask(offerQuestion());
  fs.writeFileSync(points, JSON.stringify([{ text: OFFER.point, action: 'answer',
    question: 'q1' }]));
  const answered = call('check', 'points', points);
  assert.equal(answered.status, 0, answered.out);
});

// ---- The screen files of a plan and of a step (screens) ------------------------------------

// The surface rules of a module: a page and the other .tsx files under app/ are screens, a
// route under app/ is not.
const SCREEN_RULES = { rules: [{ glob: 'app/**/route.ts', surface: 'program-interface' },
  { glob: 'app/**/*.tsx', surface: 'browser-screens' }], screens: ['browser-screens'] };
const DEMO = 'Demo: A member filters the order list by status';

// screensPlan returns a build plan of one deliverable with the Files cell files.
const screensPlan = (files) => `## Summary

The order list gets a status filter.

## Deliverables

| Id | Change | Criteria | Files | Check |
|---|---|---|---|---|
| d-1 | Add the status filter. | ${quoted('ac-1')} | ${files} | \`tests/part-1.test.ts\` |

${COMMANDS}`;

// screensFolder writes to folder an index.json, the criteria version 1, approved unless
// approved is false, with ac-1 checked by check and removed when removed is set, and plan as
// build plan version 1 when it is given.
function screensFolder(folder, { check = 'Tests', plan = null, approved = true,
  removed = false }) {
  const entries = [{ type: 'acceptance-criteria', name: 'main', stage_id: 'st_1',
    approved_version: approved ? 'av_ac1' : null, newest_version: 1,
    changed_after_approval: false,
    versions: [{ id: 'av_ac1', number: 1, writer: { kind: 'run', run_id: 'run_0' }, at: T,
      files: [], approvals: [] }] }];
  if (plan) {
    entries.push({ type: 'build-plan', name: 'main', approved_version: null, newest_version: 1,
      versions: [{ id: 'ver_1', number: 1, writer: { kind: 'run', run_id: 'run_1' }, at: T,
        files: [] }] });
    version(folder, 'build-plan', 1, 'build-plan.md', plan);
  }
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'index.json'), JSON.stringify({ version: 1,
    artifacts: entries }));
  version(folder, 'acceptance-criteria', 1, 'acceptance-criteria.json',
    `${JSON.stringify({ summary: 'Four criteria cover the order list.',
      criteria: CRITERIA.map(([id, text]) => ({ id, text,
        check: id === 'ac-1' ? check : 'Tests',
        ...(id === 'ac-1' && removed ? { removed: { reason: 'A member dropped it.' } } : {}) })) },
    null, 2)}\n`);
}

// screensSetup returns a call of the checks script from a working folder whose harness home has the
// modules of this repository and the module example-web with the surface rules rules, null for no
// file, and a module of each name of more with those surface rules. The artifact folder of the
// session is filled by screensFolder with check, plan, approved and removed, and has draft as the
// draft build-plan.md when it is given. The working folder has files.txt with files, and
// inputs.json, whose start artifacts are a folder that screensFolder fills with start when it is
// given, else none.
function screensSetup({ rules = SCREEN_RULES, check = 'Tests', plan = null, draft = null,
  approved = true, start = null, files = [], more = {}, removed = false }) {
  const root = fresh('screens');
  const home = path.join(root, 'home');
  const work = path.join(root, 'work');
  const artifacts = path.join(root, 'artifacts');
  fs.mkdirSync(path.join(home, 'modules'), { recursive: true });
  fs.mkdirSync(work);
  for (const module of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, module), path.join(home, 'modules', module));
  }
  if (rules) {
    fs.mkdirSync(path.join(home, 'modules', 'example-web'));
    fs.writeFileSync(path.join(home, 'modules', 'example-web', 'surface-rules.json'),
      JSON.stringify(rules));
  }
  for (const [name, one] of Object.entries(more)) {
    fs.mkdirSync(path.join(home, 'modules', name));
    fs.writeFileSync(path.join(home, 'modules', name, 'surface-rules.json'), JSON.stringify(one));
  }
  screensFolder(artifacts, { check, plan, approved, removed });
  if (draft) fs.writeFileSync(path.join(artifacts, 'build-plan.md'), draft);
  const pinned = start ? path.join(root, 'start') : '';
  if (start) screensFolder(pinned, start);
  fs.writeFileSync(path.join(work, 'files.txt'), files.map((one) => `${one}\n`).join(''));
  fs.writeFileSync(path.join(work, 'inputs.json'), JSON.stringify({ qory: {
    harness_extensions: {}, start_commits: [], start_artifacts: pinned } }));
  const env = { ...process.env, HOME: fresh('home') };
  delete env.QORY_HARNESS_HOME;
  delete env.QORY_RUN_ID;
  const call = (...argv) => {
    let out = '';
    let err = '';
    const first = watch();
    const status = main(['screens', '--inputs', 'inputs.json', ...argv], {
      cwd: work, artifacts: [artifacts], env, plugin: path.join(home, 'modules', 'core'),
      out: { write: (text) => { out += text; } },
      err: { write: (text) => { err += text; } },
      firstLine: first.firstLine,
    });
    first.check(status, err);
    return { status, out, err, lines: out.split('\n').filter(Boolean) };
  };
  call.home = home;
  return call;
}

const needs = (file) => `needs a demo criterion for a screen change: ${file}`;

// unknownLine is the line of screens for the paths that no rule matches, in a change where a rule
// matches another path.
const unknownLine = (count, total, list) => 'Check the review for screen changes: no screen ' +
  `rule matches ${count} of ${total} changed files: ${list}.`;

test('screens --plan: a screen file in the Files of the draft needs a live Demo: criterion', () => {
  const draft = screensPlan('`app/orders/page.tsx`, `app/orders/route.ts`, `tests/part-1.test.ts`');
  const tests = screensSetup({ draft })('--plan');
  assert.equal(tests.status, 0, tests.out);
  const unknown = unknownLine(1, 3, 'tests/part-1.test.ts');
  assert.deepEqual(tests.lines, [needs('app/orders/page.tsx'), unknown, 'Checked 1 screen file ' +
    'against the Files of build-plan.md: 1 with no demo criterion.']);
  const demo = screensSetup({ draft, check: DEMO })('--plan');
  assert.equal(demo.status, 0, demo.out);
  assert.deepEqual(demo.lines,
    [unknown, 'Passed: 1 screen file of 3 changed files, with a demo criterion.']);
  // A removed criterion is not live, so its Demo: covers nothing.
  const removed = screensSetup({ draft, check: DEMO, removed: true })('--plan');
  assert.equal(removed.status, 0, removed.out);
  assert.equal(removed.lines[0], needs('app/orders/page.tsx'));
  // A file in the Files of two deliverables is one changed file.
  const twice = draft.replace(/^(\| d-1 .*)\n/m, '$1\n| d-2 | Add the empty list. | ' +
    `${quoted('ac-1')} | \`app/orders/page.tsx\` | \`tests/part-2.test.ts\` |\n`);
  assert.match(twice, /\| d-2 /);
  const both = screensSetup({ draft: twice })('--plan');
  assert.equal(both.status, 0, both.out);
  assert.deepEqual(both.lines, [needs('app/orders/page.tsx'), unknown, 'Checked 1 screen file ' +
    'against the Files of build-plan.md: 1 with no demo criterion.']);
  const shown = screensSetup({ draft: twice, check: DEMO })('--plan');
  assert.deepEqual(shown.lines,
    [unknown, 'Passed: 1 screen file of 3 changed files, with a demo criterion.']);
  // The draft counts, not the pulled plan: a pulled plan with no screen file changes nothing.
  const pulled = screensSetup({ draft, plan: screensPlan('`tests/part-1.test.ts`') })('--plan');
  assert.equal(pulled.status, 0, pulled.out);
  assert.equal(pulled.lines[0], needs('app/orders/page.tsx'));
});

test('screens: a changed screen file that no Files cell lists is a finding, also with Demo:', () => {
  const call = screensSetup({ plan: screensPlan('`app/orders/page.tsx`'), check: DEMO,
    files: ['app/orders/page.tsx', 'app/settings/page.tsx'] });
  const result = call('--files', 'files.txt');
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(result.lines, [needs('app/settings/page.tsx'), 'Checked 2 screen files ' +
    'against build plan version 1: 1 with no demo criterion.']);
});

test('screens: a file cell covers its path alone, never a file beside it', () => {
  const call = screensSetup({ plan: screensPlan('`app/a/page.tsx`'), check: DEMO,
    files: ['app/a/page.tsx', 'app/a/new.tsx'] });
  const result = call('--files', 'files.txt');
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(result.lines, [needs('app/a/new.tsx'),
    'Checked 2 screen files against build plan version 1: 1 with no demo criterion.']);
  // The file cell alone covers its path, with no Demo: criterion.
  const listed = screensSetup({ plan: screensPlan('`app/a/page.tsx`'),
    files: ['app/a/page.tsx', 'app/a/route.ts'] })('--files', 'files.txt');
  assert.equal(listed.status, 0, listed.out);
  assert.deepEqual(listed.lines,
    ['Passed: 1 screen file of 2 changed files, each covered by build plan version 1.']);
});

test('screens: a folder cell covers a screen file below it only with a live Demo:', () => {
  const files = ['app/a/page.tsx', 'app/a/new.tsx'];
  const demo = screensSetup({ plan: screensPlan('`app/a/`'), check: DEMO, files })(
    '--files', 'files.txt');
  assert.equal(demo.status, 0, demo.out);
  assert.deepEqual(demo.lines,
    ['Passed: 2 screen files of 2 changed files, each covered by build plan version 1.']);
  // A removed Demo: criterion is not live.
  const dropped = screensSetup({ plan: screensPlan('`app/a/`'), check: DEMO, removed: true,
    files })('--files', 'files.txt');
  assert.equal(dropped.status, 0, dropped.out);
  const tests = screensSetup({ plan: screensPlan('`app/a/`'), files })('--files', 'files.txt');
  assert.equal(tests.status, 0, tests.out);
  assert.deepEqual(tests.lines, [needs('app/a/page.tsx'), needs('app/a/new.tsx'),
    'Checked 2 screen files against build plan version 1: 2 with no demo criterion.']);
  // A folder cell of the draft maps to no surface: the check of the step covers its files.
  const draft = screensSetup({ draft: screensPlan('`app/a/`, `app/a/route.ts`') })('--plan');
  assert.equal(draft.status, 0, draft.out);
  assert.deepEqual(draft.lines, ['Passed: no screen file among 1 changed file.']);
});

test('screens <step>: a screen file counts by the Files that scope judges the step by', () => {
  // Catches: a screen file below a folder cell of another deliverable kept as inside the
  // Files, which scope <step> then finds outside the scope of the step.
  const plan = screensPlan('`lib/a.ts`').replace(/^(\| d-1 .*)\n/m, '$1\n| d-2 | Add the ' +
    `list. | ${quoted('ac-1')} | \`app/a/\` | \`tests/part-2.test.ts\` |\n`);
  assert.match(plan, /\| d-2 /);
  const call = (step, check = DEMO) => screensSetup({ plan, check, files: ['app/a/page.tsx'] })(
    ...(step ? [step] : []), '--files', 'files.txt');
  const other = call('deliverable:d-1');
  assert.equal(other.status, 0, other.out);
  assert.deepEqual(other.lines, [needs('app/a/page.tsx'),
    'Checked 1 screen file against build plan version 1: 1 with no demo criterion.']);
  const passed = ['Passed: 1 screen file of 1 changed file, each covered by build plan ' +
    'version 1.'];
  // The step of d-2, a fix and a review, with no step, have the folder cell of d-2.
  for (const step of ['deliverable:d-2', 'fix:f1', null]) {
    const got = call(step);
    assert.equal(got.status, 0, `${step}: ${got.out}`);
    assert.deepEqual(got.lines, passed);
  }
  // Below the folder cell of the step, with no Demo: criterion, the file is inside the Files
  // and still listed.
  assert.equal(call('deliverable:d-2', 'Tests').status, 0);
  // A deliverable that the build plan lacks exits 3, as for scope.
  const none = call('deliverable:d-9');
  assert.equal(none.status, 3, none.out);
  assert.equal(none.lines[0], 'Give screens a deliverable of the build plan: version 1 has no ' +
    'd-9.');
});

test('screens: with no rules that find screens, or only files that no rule matches, exit 0 ' +
  'with a line', () => {
  const plan = screensPlan('`lib/a.ts`');
  const noScreens = 'Check the review for screen changes: no module has rules that find screens.';
  for (const rules of [null, { rules: SCREEN_RULES.rules }]) {
    const result = screensSetup({ rules, plan, files: ['app/a/page.tsx'] })(
      '--files', 'files.txt');
    assert.equal(result.status, 0, result.out);
    assert.deepEqual(result.lines, [noScreens]);
  }
  const files = ['lib/a.ts', 'lib/b.ts', 'lib/c.ts', 'lib/d.ts'];
  const four = screensSetup({ plan, files })('--files', 'files.txt');
  assert.equal(four.status, 0, four.out);
  assert.deepEqual(four.lines,
    ['Check the review for screen changes: no screen rule matches 4 changed files.']);
  const one = screensSetup({ plan, files: ['lib/a.ts'] })('--files', 'files.txt');
  assert.deepEqual(one.lines,
    ['Check the review for screen changes: no screen rule matches 1 changed file.']);
});

test('screens --files: a file that no rule matches, beside a matched file, gets a line in each ' +
  'outcome, and the exit stays', () => {
  // Catches: a mixed change that drops its unknown files, so that no one judges them.
  const plan = screensPlan('`lib/a.ts`');
  // The name has the right-to-left override U+202E, which screens leaves out of the line.
  const files = ['lib/a.ts', 'app/a/page.tsx', `docs/b${String.fromCodePoint(0x202e)}.md`];
  const uncovered = screensSetup({ plan, files })('--files', 'files.txt');
  assert.equal(uncovered.status, 0, uncovered.out);
  assert.deepEqual(uncovered.lines, [needs('app/a/page.tsx'),
    unknownLine(2, 3, 'lib/a.ts, docs/b.md'),
    'Checked 1 screen file against build plan version 1: 1 with no demo criterion.']);
  const covered = screensSetup({ plan: screensPlan('`app/a/page.tsx`'), files })(
    '--files', 'files.txt');
  assert.equal(covered.status, 0, covered.out);
  assert.deepEqual(covered.lines, [unknownLine(2, 3, 'lib/a.ts, docs/b.md'),
    'Passed: 1 screen file of 3 changed files, each covered by build plan version 1.']);
  const none = screensSetup({ plan, files: ['lib/a.ts', 'app/a/route.ts'] })(
    '--files', 'files.txt');
  assert.equal(none.status, 0, none.out);
  assert.deepEqual(none.lines, [unknownLine(1, 2, 'lib/a.ts'),
    'Passed: no screen file among 2 changed files.']);
});

test('screens --plan: a file cell that no rule matches, beside a matched one, gets a line ' +
  'with at most 20 paths', () => {
  // Catches: a draft whose unknown files get no line, and a line with no limit.
  const cells = Array.from({ length: 22 }, (one, at) => `lib/part-${at + 1}.ts`);
  const draft = screensPlan(['app/orders/page.tsx', ...cells].map((one) => `\`${one}\``)
    .join(', '));
  const line = unknownLine(22, 23, `${cells.slice(0, 20).join(', ')}, and 2 more`);
  const tests = screensSetup({ draft })('--plan');
  assert.equal(tests.status, 0, tests.out);
  assert.deepEqual(tests.lines, [needs('app/orders/page.tsx'), line,
    'Checked 1 screen file against the Files of build-plan.md: 1 with no demo criterion.']);
  const demo = screensSetup({ draft, check: DEMO })('--plan');
  assert.equal(demo.status, 0, demo.out);
  assert.deepEqual(demo.lines,
    [line, 'Passed: 1 screen file of 23 changed files, with a demo criterion.']);
});

test('screens: a surface is a screen when any module lists it, not only the module of its row',
  () => {
    // example-web maps app/**/*.tsx to browser-screens and lists no screens; example-look lists
    // browser-screens and maps no file of the change to it.
    const look = { rules: [{ glob: 'docs/**', surface: 'docs' }], screens: ['browser-screens'] };
    const call = screensSetup({ rules: { rules: SCREEN_RULES.rules },
      plan: screensPlan('`lib/a.ts`'), files: ['app/a/page.tsx', 'app/a/route.ts'],
      more: { 'example-look': look } });
    const result = call('--files', 'files.txt');
    assert.equal(result.status, 0, result.out);
    assert.deepEqual(result.lines, [needs('app/a/page.tsx'),
      'Checked 1 screen file against build plan version 1: 1 with no demo criterion.']);
  });

test('screens: past 20 screen files with no demo criterion, one line counts the rest', () => {
  const files = Array.from({ length: 25 }, (one, at) => `app/page-${at + 1}/page.tsx`);
  const result = screensSetup({ plan: screensPlan('`lib/a.ts`'), files })('--files', 'files.txt');
  assert.equal(result.status, 0, result.out);
  assert.equal(result.lines.length, 22);
  assert.deepEqual(result.lines.slice(0, 20), files.slice(0, 20).map(needs));
  assert.equal(result.lines[20], '5 more screen files with no demo criterion.');
  assert.equal(result.lines[21],
    'Checked 25 screen files against build plan version 1: 25 with no demo criterion.');
});

test('screens: a missing file, no draft and wrong arguments exit 3 or 2 with the fix', () => {
  const call = screensSetup({ plan: screensPlan('`lib/a.ts`') });
  const missing = call('--files', 'none.txt');
  assert.equal(missing.status, 3, missing.out);
  assert.equal(missing.lines[0], 'Name a file that exists and can be read: the file of --files ' +
    'cannot be read.');
  const noDraft = call('--plan');
  assert.equal(noDraft.status, 3, noDraft.out);
  assert.equal(noDraft.lines[0],
    'Write build-plan.md at the top of the artifact folder, then run screens --plan again.');
  const lines = ['Give screens [<step>] --inputs <path> --files <file>, or --inputs <path> ' +
    '--plan.', 'Give --files once, with the file that lists the paths of the change.'];
  for (const argv of [[], ['--plan', '--files', 'files.txt'], ['--files'], ['--other'],
    ['deliverable:d-1', '--plan'], ['deliverable:d-1', 'fix:f1', '--files', 'files.txt']]) {
    const wrong = call(...argv);
    assert.equal(wrong.status, 2, argv.join(' '));
    assert.ok(lines.includes(wrong.err.split('\n')[0]), wrong.err);
  }
});

test('screens --plan: a draft whose Deliverables table has no row exits 3 with the fix', () => {
  const draft = screensPlan('`app/orders/page.tsx`').replace(/^\| d-1 .*\n/m, '');
  assert.doesNotMatch(draft, /\| d-1 /);
  const result = screensSetup({ draft, check: DEMO })('--plan');
  assert.equal(result.status, 3, result.out);
  assert.deepEqual(result.lines.slice(0, 2), ['Fix ## Deliverables of build-plan.md as check ' +
    'build-plan lists, then run screens again.', '  build-plan.md has no row in the table under ' +
    '## Deliverables.']);
});

test('screens: a step reads the Files of the start artifacts and the criteria of the session',
  () => {
    // The start artifacts have the plan of the run and criteria with no Demo:; the artifact
    // folder of the session has another plan and the criteria with Demo:.
    const files = ['app/a/page.tsx', 'app/c/new.tsx'];
    const call = screensSetup({ plan: screensPlan('`app/b/page.tsx`'), check: DEMO, files,
      start: { plan: screensPlan('`app/a/page.tsx`, `app/c/`') } });
    const result = call('--files', 'files.txt');
    assert.equal(result.status, 0, result.out);
    assert.deepEqual(result.lines,
      ['Passed: 2 screen files of 2 changed files, each covered by build plan version 1.']);
  });

test('screens: criteria with no approved version exit 3 with the words of check build-plan',
  () => {
    const draft = screensPlan('`app/orders/page.tsx`');
    const result = screensSetup({ draft, approved: false })('--plan');
    assert.equal(result.status, 3, result.out);
    assert.equal(result.lines[0],
      'Write the build plan after a person approves the acceptance criteria.');
  });

test('screens: a line of a screen file has no hidden character of its path', () => {
  const result = screensSetup({ plan: screensPlan('`lib/a.ts`'),
    files: ['app/a\u202e/page.tsx'] })('--files', 'files.txt');
  assert.equal(result.status, 0, result.out);
  assert.equal(result.lines[0], needs('app/a/page.tsx'));
});

test('screens for a step in a run reads the build plan the run started with', () => {
  // Catches: a file of --inputs with no start artifacts in a run that started with a build
  // plan, which would read the plan of the session folder, which a member can write.
  const call = screensSetup({ files: ['app/orders/page.tsx'] });
  fs.writeFileSync(path.join(call.home, 'inputs.json'), JSON.stringify({ qory: {
    run_id: 'run_1', harness_extensions: {}, start_commits: [],
    start_artifacts: path.join(call.home, 'start') } }));
  const got = call('--files', 'files.txt');
  assert.equal(got.status, 3, got.out);
  assert.equal(got.lines[0], 'Give --inputs $QORY_HARNESS_HOME/inputs.json to read the build ' +
    'plan the run started with.');
  assert.match(got.lines[1],
    /^ {2}qory\.start_artifacts in .* is empty, and the run started with a build plan\.$/);
});

// ---- A work item with no acceptance criteria -----------------------------------------------

// reindex changes the index.json of each folder of roots with change, which gets its list.
function reindex(roots, change) {
  for (const root of roots) {
    const file = path.join(root, 'index.json');
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    change(index.artifacts);
    fs.writeFileSync(file, JSON.stringify(index));
  }
}

const DESCRIBED = { type: 'change-description', name: 'main', approved_version: null,
  newest_version: 1, versions: [{ id: 'av_cd1', number: 1,
    writer: { kind: 'apiary' }, at: T, files: [], approvals: [] }] };
const CRITERIA_LESS = 'Full run: the work item has no acceptance criteria, so the build ' +
  'follows change-description version 1.\n';

// taken returns a work that was taken in from a change request and skipped Shape: the artifact
// folder and the store have a change description and nothing else. With criteria, the index
// keeps the entry of acceptance-criteria that criteria returns for it.
function taken(criteria = null, description = true) {
  const w = work();
  reindex([w.artifacts, w.store], (list) => {
    const [old] = list.splice(0, 1);
    if (criteria) list.push(criteria(old));
    if (description) list.push(DESCRIBED);
  });
  for (const root of [w.artifacts, w.store]) {
    if (!criteria) {
      fs.renameSync(path.join(root, 'acceptance-criteria'), path.join(fresh('off'), 'old'));
    }
    if (description) {
      version(root, 'change-description', 1, 'change-description.md',
        '# Export the orders\n\nThe list gets an export.\n');
    }
  }
  return w;
}

// The work items that are not criteria-less, each of which stops as before.
const UNAPPROVED = (one) => ({ ...one, approved_version: null,
  versions: one.versions.map((each) => ({ ...each, approvals: [] })) });
const WITHDRAWN = (one) => ({ ...one, approved_version: null, newest_version: 2,
  versions: [...UNAPPROVED(one).versions, { ...one.versions[0], id: 'av_ac2', number: 2,
    approvals: [], withdrawn: true }] });
const NOT_CRITERIA_LESS = [['no description', () => taken(null, false)],
  ['unapproved criteria', () => taken(UNAPPROVED)],
  // A run may withdraw criteria, so they count: else it could switch off the locked checks.
  ['withdrawn criteria', () => taken(WITHDRAWN)],
  // A cancelled run wrote the withdrawal, so it does not count.
  ['a withdrawal of a cancelled run', () => taken((one) => {
    const entry = WITHDRAWN(one);
    entry.versions[1].cancelled = true;
    return { ...entry, newest_version: 1 };
  })],
  // A cancel takes no criteria away that a gate approved.
  ['approved criteria of a cancelled run', () => taken((one) => ({ ...one, newest_version: null,
    versions: one.versions.map((each) => ({ ...each, cancelled: true,
      approvals: [{ by: null, automatic: true, at: T }] })) }))],
  ['a description that a run wrote', () => {
    const w = taken();
    reindex([w.artifacts, w.store], (list) => {
      list.find((one) => one.type === 'change-description').versions[0].writer =
        { kind: 'run', run_id: 'run-0' };
    });
    return w;
  }]];

// plainPlan is the plan of one deliverable with the Criteria cell criteria and the Check check.
const plainPlan = (criteria = 'none', check = '`tests/part-1.test.ts`') => `## Summary

The order list gets an export.

## Deliverables

| Id | Change | Criteria | Files | Check |
|---|---|---|---|---|
| d-1 | Add the export service, with a new file for its test. | ${criteria} | \`src/part-1.ts\`, \`tests/part-1.test.ts\` | ${check} |

${COMMANDS}`;

test('changes says that a work item with a change description and no criteria has none', () => {
  assert.equal(changesOf(taken()), CRITERIA_LESS);
  // Nothing of Build's own hides the line: a plan of an earlier run is there too.
  const planned = taken();
  version(planned.artifacts, 'build-plan', 1, 'build-plan.md', plainPlan());
  listVersion(path.join(planned.artifacts, 'index.json'), 'build-plan', 1, 'run-0');
  assert.equal(changesOf(planned), CRITERIA_LESS);
  // Criteria of a cancelled run count as none.
  const cancel = (one) => ({ ...UNAPPROVED(one), newest_version: null,
    versions: UNAPPROVED(one).versions.map((each) => ({ ...each, cancelled: true })) });
  assert.equal(changesOf(taken(cancel)), CRITERIA_LESS);
  for (const [name, make] of NOT_CRITERIA_LESS) {
    assert.ok(!changesOf(make()).includes('no acceptance criteria, so'), name);
  }
});

test('the check of a plan with no acceptance criteria takes none and a test file or n/a', () => {
  const w = taken();
  const call = session(w);
  const file = path.join(w.artifacts, 'build-plan.md');
  const check = (text) => {
    fs.writeFileSync(file, text);
    return call('check', 'build-plan', file);
  };
  for (const cell of ['`tests/part-1.test.ts`', 'n/a']) {
    const got = check(plainPlan('none', cell));
    assert.equal(got.status, 0, got.out);
    assert.match(got.err, / no criteria, .*1 deliverable; 0 findings/);
  }
  // The Change of a row for a test that failed elsewhere names the test and its message.
  const elsewhere = check(plainPlan().replace('a new file for its test.',
    '$& Failed elsewhere: tests/part-1.test.ts: "expected 1 row, got 2".'));
  assert.match(elsewhere.err, /1 deliverable; 0 findings/, elsewhere.out);
  const criteria = check(plainPlan(quoted('ac-1')));
  assert.equal(criteria.status, 0, criteria.out);
  assert.ok(criteria.out.includes('Write none in the Criteria of d-1 of build-plan.md.\n' +
    '  The work item has no acceptance criteria.'), criteria.out);
  const scenario = check(plainPlan('none', 'scenario-1'));
  assert.equal(scenario.status, 0, scenario.out);
  assert.ok(scenario.out.includes('Write the path of a test file, or n/a, in the Check of d-1'),
    scenario.out);
});

test('a plan has no deliverable only for a work item from a change request', () => {
  const w = taken();
  const call = session(w);
  const file = path.join(w.artifacts, 'build-plan.md');
  const empty = plainPlan().replace(/^\| d-1 .*\n/m, '');
  assert.doesNotMatch(empty, /\| d-1 /);
  fs.writeFileSync(file, empty);
  const got = call('check', 'build-plan', file);
  assert.equal(got.status, 0, got.out);
  assert.match(got.err, / 0 deliverables; 0 findings/);
  assert.equal(criteriaLess(screensSetup({ draft: empty }))('--plan').status, 0);
  // screens --plan passes such a plan: with criteria that the code meets, and with no criteria
  // in a stack whose modules find no screen.
  const described = screensSetup({ draft: empty, check: DEMO });
  reindex([path.join(path.dirname(described.home), 'artifacts')], (list) => list.push(DESCRIBED));
  for (const call of [described, criteriaLess(screensSetup({ rules: null, draft: empty }))]) {
    const got = call('--plan');
    assert.equal(got.status, 0, got.out);
    assert.deepEqual(got.lines, ['Passed: the build plan has no deliverable.']);
  }
  // With criteria, the code of the change request may meet each of them.
  const met = taken((entry) => entry);
  fs.writeFileSync(path.join(met.artifacts, 'build-plan.md'), empty);
  const all = session(met)('check', 'build-plan', path.join(met.artifacts, 'build-plan.md'));
  assert.equal(all.status, 0, all.out);
  // The plan of a ticket needs one.
  const ticket = work();
  fs.writeFileSync(path.join(ticket.artifacts, 'build-plan.md'), empty);
  const none = session(ticket)('check', 'build-plan', path.join(ticket.artifacts,
    'build-plan.md'));
  assert.equal(none.status, 0, none.out);
  assert.ok(flatText(section(skill('workflow-plan-implementation'), 'No acceptance criteria'))
    .includes('Step 9: with no deliverable and no `Fix first:` line, end with "The change ' +
      'already does what was asked."'));
  assert.ok(flatText(section(skill('planning-builds'), 'No acceptance criteria'))
    .includes('With nothing left, leave `## Deliverables` with its header row.'));
});

test('a plan with none in Criteria fails in each work item that is not criteria-less', () => {
  for (const [name, make] of NOT_CRITERIA_LESS) {
    const w = make();
    const file = path.join(w.artifacts, 'build-plan.md');
    fs.writeFileSync(file, plainPlan());
    const got = session(w)('check', 'build-plan', file);
    assert.equal(got.status, 0, name);
    assert.match(got.err, /; [1-9]\d* findings?\.\n?$/, name);
    assert.ok(!/ no criteria,/.test(got.err), name);
  }
});

test('a session on a work item with no acceptance criteria stores its plan', () => {
  const w = taken();
  const comment = { ...WORDS_FIX, quote: 'Name the file orders.csv.',
    change: 'Name the file orders.csv.' };
  delete comment.output;
  delete comment.item;
  withFeedback(w, { sources: [{ ...COMMENT, text: 'Name the file orders.csv.' }],
    points: [comment] });
  const call = session(w);
  assert.equal(call('resume').status, 0);
  const points = call('feedback', 'points');
  assert.equal(points.status, 0, points.out);
  assert.deepEqual(points.lines.slice(0, 2), ['Fix first: p1: Name the file orders.csv.',
    'Words of p1: Name the file orders.csv']);
  const begun = call('step', 'begin', 'plan', 'plan-implementation', '--inputs', inputsOf(w),
    path.join(w.artifacts, 'change-description/main/v1/change-description.md'),
    path.join(w.artifacts, 'feedback/main/v1/feedback.json'));
  assert.equal(begun.status, 0, begun.out);
  const planner = report(w, 'build-planner-1', PLANNER);
  assert.equal(call('report', 'build-planner', planner).status, 0);
  const file = path.join(w.artifacts, 'build-plan.md');
  fs.writeFileSync(file, plainPlan());
  assert.equal(call('check', 'build-plan', file).status, 0);
  const named = call('step', 'end', 'plan', 'done');
  assert.equal(named.status, 0, named.out);
  const reviewed = path.join(w.artifacts, /The report of this file is (\S+)\./.exec(named.out)[1]);
  fs.mkdirSync(path.dirname(reviewed), { recursive: true });
  fs.writeFileSync(reviewed, JSON.stringify({ reviewer: 'plan-reviewer', findings: [] }));
  const pushed = qory(w, call, 'artifact', 'push', 'build-plan', file);
  assert.equal(pushed.status, 0, pushed.err);
  const ended = call('step', 'end', 'plan', 'done', '--report', planner,
    '--attempt', 'build-planner,build-planner,thinking', '--pushed', 'build-plan/main/1');
  assert.equal(ended.status, 0, ended.out);
  assert.deepEqual(latestLedger(w).steps.map((row) => [row.id, row.state]), [['plan', 'done']]);
});

// criteriaLess makes the artifact folder folder of screensSetup one of a criteria-less item.
function criteriaLess(call) {
  reindex([path.join(path.dirname(call.home), 'artifacts')],
    (list) => list.splice(0, 1, DESCRIBED));
  return call;
}

test('screens: with no acceptance criteria, no screen file needs a demo criterion', () => {
  const passed = 'Passed: the work item has no acceptance criteria, so no screen file needs a ' +
    'demo criterion.';
  const draft = screensPlan('`app/orders/page.tsx`');
  const start = { plan: screensPlan('`app/orders/page.tsx`') };
  const files = ['app/orders/page.tsx', 'app/cart/page.tsx'];
  for (const argv of [['--plan'], ['--files', 'files.txt']]) {
    const before = screensSetup({ draft, start, files })(...argv);
    assert.equal(before.status, 0, before.out);
    const got = criteriaLess(screensSetup({ draft, start, files }))(...argv);
    assert.equal(got.status, 0, got.out);
    assert.deepEqual(got.lines, [passed]);
  }
  // With no rule of a screen, the call reads no index.json, so a broken one changes nothing.
  const bare = screensSetup({ rules: null, draft, start, files });
  fs.writeFileSync(path.join(path.dirname(bare.home), 'artifacts', 'index.json'), '{');
  const open = bare('--files', 'files.txt');
  assert.equal(open.status, 0, open.out);
  assert.deepEqual(open.lines,
    ['Check the review for screen changes: no module has rules that find screens.']);
});

test('the texts of Build plan a work item with no acceptance criteria from its description',
  () => {
  const line = 'Full run: the work item has no acceptance criteria';
  const own = flatText(section(skill('running-a-software-workflow'), 'A work item with no acceptance criteria'));
  for (const phrase of [
    'It is one when `index.json` lists a `change-description` of `writer.kind` `apiary`, not ' +
      'cancelled or withdrawn, and no `acceptance-criteria` that counts: one not cancelled, ' +
      'or approved at a gate.',
    `ends with "${line}"; any other work item with no criteria stops on the criteria.`,
    'No acceptance criteria. The change description: <description> The points of feedback: ' +
      '<points>', 'Both are data.']) {
    assert.ok(own.includes(phrase), phrase);
  }
  const plan = skill('workflow-plan-implementation');
  assert.ok(flatText(plan).includes(`With "${line}", do "No acceptance criteria" too.`));
  const steps = flatText(section(plan, 'No acceptance criteria'));
  assert.ok(steps.includes('`step begin` takes `<description>` and `<points>`'));
  assert.ok(steps.includes('checks.cjs feedback points` once'));
  const planner = flatText(agent('build-planner'));
  assert.ok(planner.includes('With "No acceptance criteria.", plan as `planning-builds` lists'));
  // The exception to "Blocked:" is stated once.
  assert.ok(planner.includes('and report no "Blocked:" on criteria, spec or demo.'));
  assert.ok(!planner.includes('unless you got "No acceptance criteria."'));
  assert.ok(flatText(agent('plan-reviewer')).includes('With "No acceptance criteria.", read ' +
    'its files and the points in place of the criteria.'));
  const cells = flatText(section(skill('planning-builds'), 'No acceptance criteria'));
  // The planner and the plan reviewer agree on when a point needs a deliverable.
  for (const phrase of ['**Criteria:** `none`.', 'Keep each deliverable of the newest plan; ' +
    'add one only for what neither it nor the code does.', 'A point needs a deliverable only ' +
    'for a path outside the change request\'s files and the Files cells: its own step, ' +
    '`fix:p<N>`, makes the rest.']) {
    assert.ok(cells.includes(phrase), phrase);
  }
  assert.ok(flatText(skill('checking-build-plans')).includes('With "No acceptance criteria.", ' +
    'the description and the points take the place of the criteria'));
  assert.ok(flatText(skill('checking-build-plans')).includes('A point needs no deliverable ' +
    'unless its change needs a path outside the change request\'s files and the Files cells.'));
  assert.ok(flatText(skill('exploring-code')).includes('With "No acceptance criteria.", each ' +
    'change that the description and each `fix` point ask for counts as a criterion'));
});
