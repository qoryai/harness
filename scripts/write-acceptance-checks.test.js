// Tests of the workflow write-acceptance-checks: its agents and skills, a scripted session that
// writes two checks, runs them on the start commit, commits and locks them and ends passed, the
// question of a locked check that does not fail in two runs, the lock refusal for a criterion
// planned as Tests with no check, the rules of check-reviewer as far as a fixture shows them,
// the scope of the step checks, and the run of the locked checks, which starts no app check.
// scripts/check.sh runs them. A session is a script of the calls that the skill lists, on a
// checkout with a qory stub: a push runs the push check of its type and stores the version in
// a store folder, a pull copies the store into the artifact folder, and a verdict is a line in
// a log.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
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

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'write-checks-test-')));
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
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
const WORKFLOW = skill('workflow-write-acceptance-checks');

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

const oneLine = (text) => text.replace(/\s+/g, ' ').trim();

// says asserts that text, with its white space joined to single spaces, contains phrase.
function says(text, phrase) {
  assert.ok(oneLine(text).includes(phrase), `no "${phrase}"`);
}

// ---- The skills, the agents and the stack --------------------------------------------------

test('the texts say where the checks read a changed check and a criterion already met',
  () => {
    // Catches: a text that still has the end check read the writer's words or a note for
    // these two records, so that the session waits for a list "Changed:" that never comes.
    const change = section(skill('running-a-software-workflow'), 'A change an agent made');
    says(change, '`already_met`: a criterion whose locked checks passed on the start commit');
    says(change, 'Record a changed check or a criterion already met that `check questions` or ' +
      'the end check finds, and run that check again; after a line "Run `qory artifact pull", ' +
      'run that command first.');
    // Catches: a command that the session guard of qory refuses, as it takes one form of each.
    says(WORKFLOW, 'Run `step begin checks write-acceptance-checks --inputs <inputs> <file>...`');
    says(skill('running-a-software-workflow'), 'Give `step end` no `--inputs`, unless your ' +
      'workflow\'s skill writes it there.');
    says(fs.readFileSync(path.join(MODULES, 'core/skills/running-a-workflow/SKILL.md'), 'utf8'),
      'is no folder: run `notes` with their name alone, also with the line "Working folder: ' +
      'read".');
    // No finding on a record starts an agent again for its list "Changed:".
    assert.ok(!change.includes('to change nothing but its list "Changed:"'), change);
    const start = section(WORKFLOW, 'The run on the start commit');
    says(start, 'unless the lock has it with `"already_met": true`: that check must pass there.');
    says(start, 'When `step end checks done` prints "Write the check of <criterion> again, then ' +
      'end the step again.", do "A locked check that does not fail" for that check.');
    const writer = agent('acceptance-check-writer');
    says(writer, 'keep it as `writing-acceptance-checks` lists, and list it as `- <ac-N>: ' +
      'kept: the start commit already meets <ac-N>: <what you checked in its code>`, with no ' +
      '"Blocked:" line.');
    says(writer, 'Its item has the criterion id, then what the new check tests that the ' +
      'locked one did not, and why.');
    const process = read(SOFTWARE, 'docs', 'process.md');
    says(process, 'the end check compares the lock of the run with the lock that the newest ' +
      'stored verification ran on, and stops a session that has no record of a check that ' +
      'changed since.');
    says(process, 'the newest lock that a run stored before that verification, for the ' +
      'criteria version that the verification judged. With no verification, no record is due');
    says(read(CORE, 'skills', 'writing-questions', 'SKILL.md'),
      '- adds, changes or removes an `answer`; - changes the state of a question that a ' +
      'member answered;');
  });

test('the skill starts the writer, then the reviewer', () => {
  const at = ['agents/check-writer', 'agents/check-reviewer']
    .map((name) => WORKFLOW.search(new RegExp(`Start \\$\\{qory:${name}\\}`)));
  assert.ok(at.every((place) => place > 0), `a reference is missing: ${at}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at);
  // The role check-writer is the agent acceptance-check-writer.
  assert.match(read(SOFTWARE, 'qory-module.yaml'), /\n {4}check-writer: acceptance-check-writer\n/);
  assert.match(WORKFLOW, /\nThis workflow requires subagents\.\n/);
  // The agents start only when the build plan has a path of a check, a criterion planned as
  // Tests: else the run starts no agent and ends passed.
  const none = section(WORKFLOW, 'No check to write');
  says(none, 'Run no `step begin`, start no agent, and push nothing.');
  says(none, 'When the run is alone, run `<qory> run verdict passed`, and end with "No ' +
    'criterion is planned as Tests, so the run wrote no acceptance checks."');
  assert.match(oneLine(section(WORKFLOW, 'The order of the run')),
    /With no live Tests criterion and no line "Checks to drop:", do "No check to write"\./);
  // A member's pick of Fast for a proposal written for the standard track has no build plan
  // and no fast-track proposal: the run ends passed, not with "Run Plan implementation", which
  // the fast track never runs, so the run would go round until its limit.
  const order = oneLine(section(WORKFLOW, 'The order of the run'));
  // Its end line says only that no check was written: it is no case of a criterion.
  const picked = order.indexOf('With no version of `build-plan`, `track` of `inputs.json` ' +
    '`fast-track`, and an approved proposal with no such line, do "No check to write", and ' +
    'end with "The run wrote no acceptance checks." in place of its line.');
  assert.ok(picked > order.indexOf('"Fast track: the plan is the approved proposal."'), order);
  assert.ok(picked < order.indexOf('With no version of `build-plan` otherwise'), order);
  // The check reviewer's starts count by the pass of the step, so the next round, which runs a
  // step that did not end done as a new pass, has 3 starts again.
  says(section(WORKFLOW, 'The order of the run'), 'Before each start, run ' +
    '`<skill folder>/checks.cjs starts <run> write-acceptance-checks-<n>-check-reviewer 2`, ' +
    'where `<n>` is the pass that `step begin` printed in step 3, such as ' +
    '`write-acceptance-checks-2-check-reviewer` for pass 2.');
  // The run goes round when the starts of an agent ran out. A lock with findings left goes
  // round no more: a finding that breaks nothing gets no point, as "Findings" of
  // running-a-workflow lists, and one for a person escalates.
  // The checkout keeps no file of the failed step, which qory would commit after the session.
  // The two verdict commands, each in the literal form that qory allows this session.
  says(section(WORKFLOW, 'Failures'), 'When the starts of an agent ran out, also at an end ' +
    'of "The build ledger", run `git stash ' +
    'push --include-untracked -- \':/\' \':!/[.]qory/*\'` after `step end checks failed`. With ' +
    'a review finding left, or while a round is left, as "Points" of `running-a-workflow` ' +
    'lists, record the verdict with `<qory> run verdict changes-requested --points ' +
    '<folder>/points.json`, as an end as "Back to the plan" ' +
    'does. Otherwise stop the run as "Failures" there lists. Any other end through "Points" records it with `<qory> run verdict escalate ' +
    '--points <folder>/points.json`.');
  assert.ok(!section(WORKFLOW, 'Failures').includes('review findings left'));
  // A setup and an approval are the member's to fix; any other line for a member is not.
  says(section(WORKFLOW, 'The order of the run'), 'A line that starts with "Report to a ' +
    'member": start no writer, and end as "The criteria version that counts" of ' +
    '`running-a-software-workflow` lists for a line about the criteria, else as "Failures" ' +
    'lists. - A line that starts with "Fix the setup": start no writer, and end as "Points" ' +
    'lists, with the line of "Any other case" of "Failures" of `running-a-workflow`.');
  says(section(WORKFLOW, 'The order of the run'), 'With a review finding left that gets a ' +
    'point, run `step end checks failed` instead, as "Failures" lists.');
  assert.ok(!WORKFLOW.includes('only a member opens'));
  assert.ok(!read(SOFTWARE, 'docs', 'process.md').includes('only a member opens a new lock'));
});

test('the skill reads the criteria, and ends with run_again for a Tests criterion, no path', () => {
  const order = oneLine(section(WORKFLOW, 'The order of the run'));
  // The criteria are the approved version, which changes, the lock and the build plan read.
  says(order, '`<folder>/acceptance-criteria/main/v<M>/acceptance-criteria.json`. In ' +
    '`index.json`, `<N>` is the `newest_version` of `build-plan`, and `<M>` the `number` of ' +
    'the version that `approved_version` of `acceptance-criteria` names.');
  says(order, 'each entry of `criteria` whose `check` is `Tests` and that has no `removed` ' +
    'member');
  // A live Tests criterion that no row with a check path lists: no agent, no push, no passed.
  says(order, 'When a live Tests criterion is in the Criteria cell of no row with a check ' +
    'path, start no agent, push nothing, and end as "Points" lists, with one `run_again` ' +
    'point for each.');
  says(order, '"The build plan has no check path for <criterion>, a criterion planned as ' +
    'Tests, so the run wrote no acceptance checks."');
  says(order, '"Run Plan implementation again, with a check path for <criterion>."');
  // The points of the three cases pin their texts and pass the check of points.
  says(order, '"The work item has no build plan, so the run wrote no acceptance checks." and its ' +
    '`fix` is "Run Plan implementation, so that a run pushes the build plan."');
  says(order, '"The work item has no acceptance criteria, so the run wrote no acceptance ' +
    'checks." and its `fix` is "Move the work item back to Shape, so that a run there writes ' +
    'the acceptance criteria."');
  // The fast track skips Shape: Explore writes its criteria.
  says(order, 'On the fast track, which the first case of this list finds, the `fix` is "Move ' +
    'the work item back to Explore, so that a run there writes the acceptance criteria."');
  const w = work();
  const call = session(w);
  const file = path.join(w.artifacts, 'points.json');
  const check = (points) => {
    fs.writeFileSync(file, JSON.stringify(points));
    return call('check', 'points', file);
  };
  const missing = (quote) => [{ text: `The build plan has no check path for ${quote}, a ` +
    'criterion planned as Tests, so the run wrote no acceptance checks.', action: 'run_again',
  fix: `Run Plan implementation again, with a check path for ${quote}.` }];
  for (const points of [[{ text: 'The work item has no build plan, so the run wrote no ' +
    'acceptance checks.', action: 'run_again',
  fix: 'Run Plan implementation, so that a run pushes the build plan.' }],
  [{ text: 'The work item has no acceptance criteria, so the run wrote no acceptance checks.',
    action: 'run_again',
    fix: 'Move the work item back to Shape, so that a run there writes the acceptance criteria.' }],
  [{ text: 'The work item has no acceptance criteria, so the run wrote no acceptance checks.',
    action: 'run_again',
    fix: 'Move the work item back to Explore, so that a run there writes the acceptance ' +
      'criteria.' }],
  missing('AC-3, "The export has a footer line"')]) {
    const checked = check(points);
    assert.equal(checked.status, 0, checked.out + checked.err);
  }
  // A sentence of 450 characters makes the text and the fix more than 500 characters, which
  // the check refuses. The cut of the skill, the first 8 words and "...", brings both under.
  says(order, 'While the text or the `fix` has more than 500 characters, cut the quote to its ' +
    'first 8 words and "...".');
  const sentence = Array.from({ length: 75 }, (_, at) => `word${at}`).join(' ').slice(0, 450);
  assert.equal(sentence.length, 450);
  const whole = `AC-3, "${sentence}"`;
  const cut = `AC-3, "${sentence.split(' ').slice(0, 8).join(' ')}..."`;
  assert.ok(missing(whole)[0].text.length > 500, 'the text is over 500 characters');
  assert.equal(check(missing(whole)).status, 0);
  assert.ok(missing(cut)[0].text.length <= 500 && missing(cut)[0].fix.length <= 500);
  assert.equal(check(missing(cut)).status, 0);
});

test('each new agent has guardrails, stop conditions, expected output and tier thinking', () => {
  for (const name of ['acceptance-check-writer', 'check-reviewer']) {
    const text = agent(name);
    for (const title of ['Guardrails', 'Stop conditions', 'Expected output']) {
      assert.match(text, new RegExp(`\\n## ${title}\\n`), `${name} has no ## ${title}`);
    }
    assert.match(text, /\nmodel: \$\{qory:thinking\}\n/, name);
  }
  assert.match(agent('check-reviewer'), /\ntools: Read, Grep, Glob, Skill, Write\n/);
  const writer = agent('acceptance-check-writer');
  // Claude Code removes Glob and Grep from an agent that also lists Bash, so the writer lists
  // no Glob or Grep. It reads with Read, or on Codex, which has no Read, with the forms of
  // run-artifacts that read one file. It lists and searches with three shell forms, which
  // the allow list of qory for the check-writer session matches byte for byte.
  assert.match(writer, /\ntools: Read, Skill, Write, Edit, Bash\n/);
  const forms = ["ls -a '<folder>'", "find '<folder>' -name '<pattern>'",
    'grep -r -n -I --exclude-from=<harness home>/modules/core/skills/run-artifacts/' +
      "secret-files.txt -- '<word>' '<folder>'"];
  assert.deepEqual(fenced(section(writer, 'Guardrails')).split('\n'), forms);
  says(section(writer, 'Guardrails'), 'when you lack Read, the forms of `run-artifacts` that ' +
    'read one file; and these three forms, which list a folder, find files ' +
    'by name and search files for a word. Run one plain command in each call, with a folder of ' +
    'the target as `<folder>`:');
  says(section(writer, 'Guardrails'), 'These three forms replace each shell form that a skill ' +
    'you load lists to list or search files, such as the forms of `run-artifacts` and ' +
    '`exploring-code`. With Read, read files only with it. List no links.');
  assert.doesNotMatch(writer, /\bGlob\b|\bGrep\b|You run no `ls`/);
  // The file that the grep form reads keeps files with secrets out of a search.
  assert.equal(read(ROOT, 'modules/core/skills/run-artifacts/secret-files.txt'), '.env*\n');
  assert.doesNotMatch(writer, /`find`[^.]*lists the links|the `find` of `exploring-code`/);
  // run-artifacts gives the rules of a run; the commands are only those of "Guardrails".
  says(writer, '${qory:skills/run-artifacts}, first: the rules of a run, because you have a ' +
    'shell. You run only the commands that "Guardrails" lists, in place of the forms of that ' +
    'skill.');
  assert.doesNotMatch(writer, /the commands you may run/);
  // exploring-code, which the writer loads, keeps the shell forms for an agent without them.
  const explore = read(SOFTWARE, 'skills/exploring-code/SKILL.md');
  says(explore, 'When your guardrails list the shell forms you may run, use them in place of ' +
    'each shell form of both skills.');
  says(explore, 'An agent with Glob lists with Glob, also when it has a shell, and runs no ' +
    '`ls` but the one of step 1 of "List a folder".');
  // The links are listed by every agent with a shell whose guardrails allow the find, so that
  // it never reads through one. The writer's guardrails name the only command it runs.
  says(explore, 'With a shell, list the links before you read, also when you have Glob, ' +
    'unless your guardrails name the only commands you run and these `find` forms are not ' +
    'among them.');
  says(explore, 'An agent with Grep and Glob searches with Grep, `glob: "!.env*"`, also when it ' +
    'has a shell, and runs no `grep`, and no `find` to search.');
  for (const tool of ['Bash', 'Write', 'Edit']) {
    assert.match(writer, new RegExp(`\\nTool exception: ${tool}, because `), tool);
  }
  // The writer runs only run targeted, and writes only in the Files of its rows.
  // Every listing and search keeps out dependencies, build output, .git and .qory, for any
  // stack: the writer's three forms stay as qory's allow list has them, and the rule is in
  // the guidance of both texts.
  const rule = 'Start each search, and each listing below one level, at one source folder at ' +
    'a time: never at `.` or at a folder that is or holds dependencies, build output, `.git` ' +
    'or `.qory`.';
  says(section(writer, 'Guardrails'), rule);
  says(section(writer, 'Guardrails'), '`ls -a` lists one level, so give it `.` to see the top ' +
    'of the working folder.');
  says(section(explore, 'What to leave out'), rule);
  says(section(explore, 'What to leave out'), 'This holds for every form you run on the ' +
    'target, of any tool or skill.');
  // No recursive form of exploring-code starts at the whole working folder.
  for (const form of explore.matchAll(/`((?:grep -r|find) [^`]*)`/g)) {
    assert.doesNotMatch(form[1], / \.(?: |$)/, form[1]);
    if (!/-maxdepth 1 /.test(form[1])) assert.match(form[1], /<source folder>/, form[1]);
  }
  // The link forms list one level of a folder on the path, or every link of a source folder,
  // and end as the find rule of qory's allow list for the session that writes the checks,
  // `find * -name .git -prune -o -type l -print`.
  assert.deepEqual(fenced(section(explore, "The target's files")).split('\n'), [
    "find '<folder>' -maxdepth 1 -name .git -prune -o -type l -print",
    "find '<source folder>' -name .git -prune -o -type l -print"]);
  says(section(explore, "The target's files"), 'List the links of each folder on the path of ' +
    'a file before you read it, and every link in a source folder before you read in it');
  assert.doesNotMatch(explore, /search the whole folder/);
  says(section(writer, 'Guardrails'), 'You run no command, except ' +
    '`<skill folder>/checks.cjs run targeted \'<path>\'... --inputs <path>`');
  says(section(writer, 'Guardrails'), 'below a folder of the check scope of that row, which is ' +
    'its Check path, and each folder of its Files that is the first folder of the Check path ' +
    'or lies below it');
});

// Claude Code removes Glob and Grep from an agent that also lists Bash, unless the session is
// started with them named: in a run, the check writer listed all three, and its Glob call
// failed with "No such tool available".
test('no agent lists Bash together with Glob or Grep', () => {
  const { moduleDirs } = require('./module-dirs.cjs');
  let agents = 0;
  for (const { folder } of moduleDirs(path.join(ROOT, 'modules'))) {
    const dir = path.join(folder, 'agents');
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.md'))) {
      const line = /^tools: (.*)$/m.exec(read(dir, file));
      assert.ok(line, `${file} has no tools key`);
      agents += 1;
      const tools = line[1].split(/,\s*/);
      if (!tools.includes('Bash')) continue;
      for (const tool of ['Glob', 'Grep']) {
        assert.ok(!tools.includes(tool), `Remove ${tool} from the tools key of ${file}: an ` +
          'agent with Bash gets no Glob or Grep, so it lists and searches with its shell.');
      }
    }
  }
  assert.ok(agents > 30, `${agents} agents`);
});

test('the stack names the step manifest that qory runs before the session of Verify', () => {
  // Catches: a declaration that names another artifact, member or pin, or a manifest that a
  // workflow other than write-acceptance-checks may push, which qory would run.
  const stack = read(ROOT, 'stacks/software/qory-stack.yaml');
  // entryOf returns the text of the entry of name between its braces, as one line: an entry
  // is one line, or goes on in lines that start with 4 or more spaces.
  const entryOf = (name) => {
    const found = new RegExp(`\\n {2}${name}: \\{((?:.|\\n {4})*)\\}\\n`).exec(stack);
    assert.ok(found, `no entry of ${name}`);
    return found[1].replace(/\n +/g, ' ');
  };
  const entry = entryOf('verify-implementation');
  assert.ok(entry.includes(', before_session: {artifact: acceptance-lock, member: ' +
    'step_manifest, pinned_by: {artifact: acceptance-criteria, member: criteria.version}, ' +
    'pushed_by: write-acceptance-checks}'), entry);
  // record-demos, the first session of the Verify run when the work item has demo
  // scenarios, declares the same: qory runs the steps before the first session only, and
  // starts a later session only when its workflow has the same declaration.
  const declared = (name) => {
    const line = entryOf(name);
    const start = line.indexOf(', before_session: ');
    return line.slice(start, line.indexOf('}', line.indexOf('pushed_by: ', start)) + 1);
  };
  assert.equal(declared('record-demos'), declared('verify-implementation'));
  // No other workflow runs steps before its session.
  assert.equal(stack.split('before_session:').length, 3);
});

test('the stack declares write-acceptance-checks with tier balanced, access write and its ' +
  'plan', () => {
  const stack = read(ROOT, 'stacks/software/qory-stack.yaml');
  assert.ok(stack.includes('\n  write-acceptance-checks: {name: Write acceptance checks, tier: ' +
    'balanced, access: write,\n    plan: build-plan, reviewers: [check-reviewer],\n    ' +
    'hook_points: {after-checks-locked: ' +
    '{at: end, kinds: [check, review, enrich]}}}\n'));
  const settings = JSON.parse(read(SOFTWARE, 'settings/claude/settings.json'));
  for (const rule of ['Skill(harness:workflow-write-acceptance-checks)',
    'Skill(harness:writing-acceptance-checks)', 'Skill(harness:checking-acceptance-checks)',
    'Agent(harness:acceptance-check-writer)', 'Agent(harness:check-reviewer)']) {
    assert.ok(settings.permissions.allow.includes(rule), rule);
  }
  says(read(SOFTWARE, 'qory-module.yaml'), 'the workflow-write-acceptance-checks skill, ' +
    "which orchestrates one ticket's acceptance checks");
});

test('the skill runs no preflight: scripting-demos runs it before the first demo run', () => {
  const text = oneLine(WORKFLOW);
  assert.ok(!text.includes('preflight'));
  assert.ok(!text.includes('App address:'));
  const runs = oneLine(section(WORKFLOW, 'The run on the start commit'));
  assert.ok(runs.indexOf('checks.cjs run locked --inputs <inputs>') > 0);
  const demos = oneLine(read(ROOT, 'modules/browser-screens/skills/scripting-demos/SKILL.md'));
  assert.ok(demos.indexOf('checks.cjs preflight --inputs <inputs>') > 0);
});

// ---- A checkout, a store and a session -----------------------------------------------------

const CRITERIA = [
  ['ac-1', 'The export has one line per order.', 'Tests'],
  ['ac-2', 'The export starts with a header line.', 'Tests'],
];
const criteriaJson = (list = CRITERIA) => `${JSON.stringify({
  summary: 'Two criteria cover the export of the order list.',
  criteria: list.map(([id, text, check]) => ({ id, text, check })),
}, null, 2)}\n`;
const T = '2026-11-18T10:00:00Z';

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

// The code under test at the start commit: the export does not exist yet.
const ORDERS = "'use strict';\nmodule.exports = { exportOrders: () => '' };\n";
const HELPER = "'use strict';\nmodule.exports = { orders: () => [{ id: 1 }, { id: 2 }] };\n";
const CHECK_1 = `'use strict';
const assert = require('node:assert');
const { exportOrders } = require('../src/orders.cjs');
const { orders } = require('./helpers/orders.cjs');
module.exports = [['AC-1: the export has one line per order', () => {
  assert.equal(exportOrders(orders()).split('\\n').filter(Boolean).length, 3);
}]];
`;
const CHECK_2 = `'use strict';
const assert = require('node:assert');
const { exportOrders } = require('../src/orders.cjs');
module.exports = [['AC-2: the export starts with a header line', () => {
  assert.equal(exportOrders([]).split('\\n')[0], 'id');
}]];
`;

// The cells of the plan that its rows repeat.
const Q1 = 'AC-1, "The export has one line per order"';
const Q2 = 'AC-2, "The export starts with a header line"';
const L = '`tests/lines.check.cjs`';
const H = '`tests/header.check.cjs`';
const PLAN = `## Summary

The order list gets an export, in three changes.

## Deliverables

| Id | Change | Criteria | Files | Check |
|---|---|---|---|---|
| d-1 | Write one line per order. | ${Q1} | \`src/orders.cjs\`, \`tests/fixtures/\`, ${L} | ${L} |
| d-2 | Start the export with a header line. | ${Q2} | \`src/orders.cjs\`, ${H} | ${H} |
| d-3 | Describe the export. | ${Q1} | \`docs/export.md\` | n/a |

## Commands

| Kind | Command | Test files | Result file | Result format | Rerun | Source |
|---|---|---|---|---|---|---|
| targeted | \`node check-runner.cjs\` | \`**\` | \`reports/junit.xml\` | junit | none | repository: \`check-runner.cjs\` |
| lint | none | none | none | none | none | The repository has no linter. |
| types | none | none | none | none | none | The repository has no type check. |
| build | none | none | none | none | none | The repository has no build. |
| full | \`node check-runner.cjs\` | none | \`reports/junit.xml\` | junit | none | found: \`check-runner.cjs:1\` |
`;

function version(root, type, number, file, text) {
  const dir = path.join(root, type, 'main', `v${number}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
}

// listVersion adds version number of type, which the run run wrote, to the index.json at file,
// with the SHA-256 of its file, as qory lists a stored version. The qory stub runs it after
// each push. The time of the version is the text of the file clock beside index.json, which
// clock writes, or else one fixed time.
function listVersion(file, type, number, run, stored) {
  const fs = require('node:fs');
  const crypto = require('node:crypto');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  const clock = require('node:path').join(require('node:path').dirname(file), 'clock');
  const at = fs.existsSync(clock) ? fs.readFileSync(clock, 'utf8') : '2026-11-18T10:00:00Z';
  let entry = index.artifacts.find((one) => one.type === type);
  if (!entry) {
    entry = { type, name: 'main', approved_version: null, newest_version: null, versions: [] };
    index.artifacts.push(entry);
  }
  const bytes = fs.readFileSync(stored);
  entry.versions.push({ id: `av_${type}${number}`, number: Number(number),
    writer: { kind: 'run', run_id: run || 'run-0' }, at,
    files: [{ filename: require('node:path').basename(stored),
      sha256: crypto.createHash('sha256').update(bytes).digest('hex') }] });
  entry.newest_version = Math.max(...entry.versions.map((one) => one.number));
  fs.writeFileSync(file, JSON.stringify(index));
}

// asPulled stores lock, the document of a lock, as versions 2 to 5 of the lock in the store of w,
// and gives next the artifact folder that a plain pull of qory leaves in the session of call: an
// index.json with each version, and the folder of the newest version of each type alone. It
// returns the path of the draft there, a copy of version 5.
function asPulled(w, next, call, lock) {
  const text = JSON.stringify(lock);
  const file = path.join(w.store, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  const entry = index.artifacts.find((one) => one.type === 'acceptance-lock');
  for (const number of [2, 3, 4, 5]) {
    version(w.store, 'acceptance-lock', number, 'acceptance-lock.json', text);
    entry.versions.push({ ...entry.versions[0], id: `av_acceptance-lock${number}`, number,
      files: [{ filename: 'acceptance-lock.json', sha256: sha(text) }] });
  }
  entry.newest_version = 5;
  fs.writeFileSync(file, JSON.stringify(index));
  fs.rmSync(next.artifacts, { recursive: true });
  fs.mkdirSync(next.artifacts);
  assert.equal(qory(next, call, 'artifact', 'pull').status, 0);
  assert.deepEqual(fs.readdirSync(path.join(next.artifacts, 'acceptance-lock/main')), ['v5']);
  const draft = path.join(next.artifacts, 'acceptance-lock.json');
  fs.copyFileSync(path.join(next.artifacts, 'acceptance-lock/main/v5/acceptance-lock.json'),
    draft);
  return draft;
}

// clock sets the time at which the store of w lists each later push.
function clock(w, at) {
  fs.writeFileSync(path.join(w.store, 'clock'), at);
}

// verify stores verification version number in the store of w at the time at, as a Verify
// session does that judged criteria version criteria. more are further members of its line
// in index.json.
function verify(w, at, { criteria = 1, number = 1, more = {} } = {}) {
  const text = JSON.stringify({ target_version: w.start, criteria_version: criteria });
  version(w.store, 'verification', number, 'verification.json', text);
  const file = path.join(w.store, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  let entry = index.artifacts.find((one) => one.type === 'verification');
  if (!entry) {
    entry = { type: 'verification', name: 'main', approved_version: null, versions: [] };
    index.artifacts.push(entry);
  }
  entry.versions.push({ id: `av_verification${number}`, number,
    writer: { kind: 'run', run_id: 'run-v' }, at, approvals: [],
    files: [{ filename: 'verification.json', sha256: sha(text) }], ...more });
  const live = entry.versions.filter((one) => one.cancelled !== true);
  entry.newest_version = live.length ? Math.max(...live.map((one) => one.number)) : null;
  fs.writeFileSync(file, JSON.stringify(index));
}

// restore writes data as lock version number of the store of w, with its SHA-256 in
// index.json, as a lock that was stored with those bytes.
function restore(w, number, data) {
  const text = JSON.stringify(data);
  version(w.store, 'acceptance-lock', number, 'acceptance-lock.json', text);
  const file = path.join(w.store, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  index.artifacts.find((one) => one.type === 'acceptance-lock').versions
    .find((one) => one.number === number).files[0].sha256 = sha(text);
  fs.writeFileSync(file, JSON.stringify(index));
}


function git(repo, env, ...argv) {
  const ran = childProcess.spawnSync('git', ['-C', repo, ...argv], { env, encoding: 'utf8' });
  assert.equal(ran.status, 0, ran.stderr);
  return ran.stdout.trim();
}

// work returns a new checkout with the runner, the code and a helper in its start commit, an
// artifact folder and a store with the approved version 1 of criteria and version 1 of the
// build plan, and a qory stub.
// FAST is an approved proposal on the fast track whose ## Commands has the targeted row of
// PLAN: a work item with no build plan, whose checks follow the proposal's commands.
const FAST = `# Change the order export

## Summary

The order export gets one line per order, with a header.

## Track

Fast track: a text that the product shows. The export writes one line per order.

Reason: only the words that a person reads change.

## Commands

| Kind | Command | Test files | Result file | Result format | Rerun | Source |
|---|---|---|---|---|---|---|
| targeted | \`node check-runner.cjs\` | \`**\` | \`reports/junit.xml\` | junit | none | repository: \`check-runner.cjs\` |
`;

function work({ criteria = criteriaJson(), plan: given = PLAN, fast = false,
  proposal = FAST, more = {} } = {}) {
  const w = { repo: fresh('repo'), artifacts: fresh('artifacts'), store: fresh('store'),
    bin: fresh('bin') };
  // A plan can be a function of w, for a path in the checkout.
  const plan = typeof given === 'function' ? given(w) : given;
  const index = { version: 1, artifacts: [{ type: 'acceptance-criteria', name: 'main',
    stage_id: 'st_1', approved_version: 'av_ac1', newest_version: 1, changed_after_approval: false,
    versions: [{ id: 'av_ac1', number: 1, writer: { kind: 'run', run_id: 'run_0' }, at: T,
      files: [], approvals: [] }] }, { type: 'build-plan', name: 'main', approved_version: null,
    newest_version: 1, versions: [{ id: 'av_bp1', number: 1,
      writer: { kind: 'run', run_id: 'run_0' }, at: T, files: [{ filename: 'build-plan.md',
        sha256: crypto.createHash('sha256').update(plan).digest('hex') }] }] }] };
  // On the fast track the work item has an approved proposal and no build plan.
  if (fast) {
    index.artifacts[1] = { type: 'proposal', name: 'main', approved_version: 'av_p1',
      newest_version: 1, versions: [{ id: 'av_p1', number: 1,
        writer: { kind: 'run', run_id: 'run_0' }, at: T, files: [] }] };
  }
  for (const root of [w.artifacts, w.store]) {
    fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index));
    version(root, 'acceptance-criteria', 1, 'acceptance-criteria.json', criteria);
    if (fast) version(root, 'proposal', 1, 'proposal.md', proposal);
    else version(root, 'build-plan', 1, 'build-plan.md', plan);
  }
  w.log = path.join(w.bin, 'log');
  fs.writeFileSync(path.join(w.bin, 'index.js'),
    `${listVersion}\nlistVersion(...process.argv.slice(2));\n`);
  w.qory = path.join(w.bin, 'qory');
  // A push runs the push check of the type in the store, then stores the next version. A pull
  // copies index.json and one version of the type from the store into the artifact folder,
  // as qory does: version N with --version N, else the newest, and with no type the newest
  // of each. It removes nothing, so a folder that the store lacks stays as it is.
  fs.writeFileSync(w.qory, `#!/bin/sh
printf '%s\\n' "$*" >> '${w.log}'
case "$1 $2" in
'artifact push')
  case "$3" in
  build-ledger|acceptance-lock|build-plan|feedback) program='${PUSH}';;
  questions) program='${CORE_PUSH}';;
  *) exit 9;;
  esac
  cd '${w.store}' || exit 1
  # qory gives the push check of a build plan or a lock the copy of inputs.json,
  # push-inputs.json.
  if { [ "$3" = build-plan ] || [ "$3" = acceptance-lock ]; } &&
    [ -f '${w.bin}/push-inputs.json' ]; then
    out=$('${process.execPath}' "$program" push "$3" --inputs '${w.bin}/push-inputs.json' "$4" \
      2>&1) || { printf '%s\n' "$out" >&2; exit 4; }
  else
    out=$('${process.execPath}' "$program" push "$3" "$4" 2>&1) ||
      { printf '%s\n' "$out" >&2; exit 4; }
  fi
  n=0
  for dir in "$3"/main/v*; do [ -d "$dir" ] && n=$((n + 1)); done
  n=$((n + 1))
  mkdir -p "$3/main/v$n" && cp "$4" "$3/main/v$n/$(basename "$4")"
  # qory keeps the pushed version in the artifact folder, and writes no index.json there.
  if [ -n "$ARTIFACTS" ] && [ "$ARTIFACTS" != '${w.store}' ]; then
    mkdir -p "$ARTIFACTS/$3/main/v$n" && cp "$4" "$ARTIFACTS/$3/main/v$n/$(basename "$4")"
  fi
  '${process.execPath}' '${path.join(w.bin, 'index.js')}' '${w.store}/index.json' \\
    "$3" "$n" "$QORY_RUN_ID" "$3/main/v$n/$(basename "$4")"
  echo "Pushed $3 version $n."
  exit 0;;
'artifact pull')
  cp '${w.store}/index.json' "$ARTIFACTS/index.json"
  types="$3"
  [ -n "$types" ] || types=$(cd '${w.store}' && for d in */main; do
    [ -d "$d" ] && echo "\${d%/main}"; done)
  for type in $types; do
    from='${w.store}'/"$type/main"
    if [ "$4" = --version ]; then
      n="$5"
      [ -d "$from/v$n" ] || { echo "$type has no version $n." >&2; exit 2; }
    else
      n=0
      for dir in "$from"/v*; do
        [ -d "$dir" ] && [ "\${dir##*/v}" -gt "$n" ] && n="\${dir##*/v}"
      done
    fi
    [ "$n" -gt 0 ] || continue
    mkdir -p "$ARTIFACTS/$type/main/v$n" && cp -R "$from/v$n/." "$ARTIFACTS/$type/main/v$n/"
  done
  echo "$ARTIFACTS/"
  exit 0;;
'run verdict')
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
  // The helper is outside tests/fixtures/, the folder cell of d-1, and no Files cell names it,
  // so the lock holds it.
  const files = { 'README.md': 'The shop.\n', '.gitignore': 'reports/\n',
    'check-runner.cjs': RUNNER, 'src/orders.cjs': ORDERS, 'tests/helpers/orders.cjs': HELPER,
    ...more };
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(w.repo, name)), { recursive: true });
    fs.writeFileSync(path.join(w.repo, name), text);
  }
  git(w.repo, w.env, 'add', '-A');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Start');
  w.start = git(w.repo, w.env, 'rev-parse', 'HEAD');
  // The run's inputs folder has inputs.json and start-artifacts, as qory writes both.
  w.started = path.join(fresh('in'), 'start-artifacts');
  composed.launchSnapshot(w.artifacts, w.started);
  w.inputs = path.join(path.dirname(w.started), 'inputs.json');
  composed.writeInputs(w.inputs, { ...(fast ? { track: 'fast-track' } : {}),
    qory: { harness_extensions: {}, start_commits: [{ path: w.repo, commit: w.start }],
      start_artifacts: w.started,
      // qory names the workflow of the run, and the work branch was cut at the start commit.
      ...(fast ? { workflow: { name: 'write-acceptance-checks', judges: true },
        branch_base: { commit: w.start,
          tree: git(w.repo, w.env, 'rev-parse', `${w.start}^{tree}`) } } : {}) } });
  // qory writes the same bytes to inputs.json and outputs.json of the harness home; run locked
  // reads them in a run. The session starts from the plugin in that home; QORY_HARNESS_HOME is
  // DECOY.
  w.home = fresh('harness');
  fs.copyFileSync(w.inputs, path.join(w.home, 'inputs.json'));
  fs.copyFileSync(path.join(path.dirname(w.inputs), 'outputs.json'),
    path.join(w.home, 'outputs.json'));
  return w;
}

// putOpen writes open-findings.json with findings as qory does, read-only and only to the run's
// inputs folder, the one of inputs, and returns its path.
function putOpen(inputs, findings, round = { round: 1 }) {
  const file = path.join(path.dirname(inputs), 'open-findings.json');
  fs.rmSync(file, { force: true });
  fs.writeFileSync(file, JSON.stringify({ ...round, findings }), { mode: 0o400 });
  return file;
}

// PLUGIN has the layout of the composed plugin that the checks script reads: the agents of both
// modules, the skill that the reviewers' Expected output names, and the skill that adds the
// types of software-factory. It is in a harness home, as qory composes it, whose modules hold
// the manifest of core, and of software-factory the credential list, which preflight reads
// above a copied skill, and the process, which the check of feedback reads.
const HOME = path.join(tmp, 'home');
for (const [module, file] of [['core', 'qory-module.yaml'],
  ['software-factory', 'credential-variables.json'], ['software-factory', 'process.yaml']]) {
  fs.mkdirSync(path.join(HOME, 'modules', module), { recursive: true });
  fs.copyFileSync(path.join(MODULES, module, file), path.join(HOME, 'modules', module, file));
}
const PLUGIN = path.join(HOME, 'claude', 'plugin');
fs.mkdirSync(path.join(PLUGIN, 'agents'), { recursive: true });
for (const module of ['core', 'software-factory']) {
  fs.cpSync(path.join(MODULES, module, 'agents'), path.join(PLUGIN, 'agents'), { recursive: true });
}
fs.cpSync(path.join(CORE, 'skills/reviewing-drafts'), path.join(PLUGIN, 'skills/reviewing-drafts'),
  { recursive: true });
fs.cpSync(path.join(SOFTWARE, 'skills/running-a-software-workflow'),
  path.join(PLUGIN, 'skills/running-a-software-workflow'), { recursive: true });

// session returns a call of the checks script in a run of the stub, from the checkout.
let runs = 0;
function session(w, { run = `run-${++runs}`, ...extra } = {}) {
  // lock and lock --verify run the qory on PATH, the stub.
  const env = { ...w.env, ARTIFACTS: w.artifacts, QORY_RUN_ID: run,
    PATH: `${w.bin}${path.delimiter}${process.env.PATH}` };
  const call = (...argv) => {
    let out = '';
    let err = '';
    const first = watch();
    // The checks take the run from qory.run_id of inputs.json in the harness home, never from
    // QORY_RUN_ID: each session is a separate run, as qory writes it in both copies.
    const inputs = JSON.parse(fs.readFileSync(w.inputs, 'utf8'));
    if (inputs.qory.run_id !== run) {
      inputs.qory.run_id = run;
      fs.writeFileSync(w.inputs, JSON.stringify(inputs));
      fs.copyFileSync(w.inputs, path.join(w.home, 'inputs.json'));
    }
    const status = main(argv, {
      cwd: w.repo, artifacts: [w.artifacts], env: { ...env, QORY_HARNESS_HOME: DECOY },
      plugin: composed.pluginAt(w.home, PLUGIN), qory: w.qory, spawn: viaSh,
      out: { write: (text) => { out += text; } },
      err: { write: (text) => { err += text; } },
      firstLine: first.firstLine, ...extra,
    });
    first.check(status, err);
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

const logOf = (w) => (fs.existsSync(w.log) ? fs.readFileSync(w.log, 'utf8').split('\n')
  .filter(Boolean) : []);

function report(w, name, text) {
  const file = path.join(w.artifacts, '.reports', `${name}.md`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

// newest returns the parsed newest version of type in the store.
function newest(w, type, file) {
  const base = path.join(w.store, type, 'main');
  const number = fs.readdirSync(base).map((name) => Number(name.slice(1))).sort((a, b) => a - b)
    .at(-1);
  return JSON.parse(read(base, `v${number}`, file));
}

// writeFile writes text to the path name below the checkout.
function writeFile(w, name, text) {
  fs.mkdirSync(path.dirname(path.join(w.repo, name)), { recursive: true });
  fs.writeFileSync(path.join(w.repo, name), text);
}

// recordOf returns the record that the last line of a call of run names.
function recordOf(w, result) {
  const id = /as (\S+)\.$/.exec(result.lines.find((line) => line.startsWith('The output and ' +
    'the record')) || '');
  assert.ok(id, result.out);
  return JSON.parse(read(w.artifacts, '.reports/runs', `${id[1]}.json`));
}

// writeChecks does what the writer does: it writes the two checks and runs each on the start
// commit, and drafts the lock with the exit of each run. It returns the lines of its report.
function writeChecks(w, call, { checks = [['ac-1', 'tests/lines.check.cjs', CHECK_1],
  ['ac-2', 'tests/header.check.cjs', CHECK_2]] } = {}) {
  const items = [];
  const entries = [];
  for (const [criterion, file, text] of checks) {
    writeFile(w, file, text);
    const ran = call('run', 'targeted', file, '--inputs', w.inputs);
    // A check that failed a test is a result, which exits 0.
    assert.equal(ran.status, 0, ran.out);
    const record = recordOf(w, ran);
    assert.equal(record.state, 'red');
    entries.push({ criterion, path: file, command: `node check-runner.cjs ${file}`,
      failed_with: record.exit, observed: 'The reply shows the new hours.' });
    items.push(`- ${criterion}: ${file}; command: node check-runner.cjs ${file}; failed with ` +
      `${record.exit}; record ${record.id}; "${ran.lines[0]}"`);
  }
  const draft = { criteria: { version: 1 }, start_commit: w.start, commit: w.start,
    checks: entries };
  fs.writeFileSync(path.join(w.artifacts, 'acceptance-lock.json'), JSON.stringify(draft, null, 2));
  return items;
}

const writerReport = (items, files) => `What you read:\n- /tmp/qory-artifacts/in/inputs.json\n\n` +
  `Files:\n${files.map((one) => `- ${one}`).join('\n')}\n- acceptance-lock.json\n\n` +
  `Checks:\n${items.join('\n')}\n\ndone\n`;

// listBoth writes the first report of the writer of w, which lists both checks under
// "Files:", so that step end finds no changed path that no report lists.
const listBoth = (w, items = []) => report(w, 'acceptance-check-writer-1',
  writerReport(items, ['tests/lines.check.cjs', 'tests/header.check.cjs']));

// begin starts the step checks, after resume, as the skill lists, as pass 1 unless given.
function begin(w, call, pass = 1, { fast = false, resume = true } = {}) {
  if (resume) {
    const resumed = call('resume');
    assert.equal(resumed.status, 0, resumed.out);
  }
  const files = [path.join(w.artifacts, 'acceptance-criteria/main/v1/acceptance-criteria.json'),
    path.join(w.artifacts, fast ? 'proposal/main/v1/proposal.md'
      : 'build-plan/main/v1/build-plan.md')];
  const begun = call('step', 'begin', 'checks', 'write-acceptance-checks', '--inputs', w.inputs,
    ...files);
  assert.equal(begun.status, 0, begun.out);
  assert.equal(begun.lines[0], `Run checks as pass ${pass}: start its agent, then run step end.`);
}

// lockChecks does steps 5 to 8 of the skill after a clean review: scope, freeze, the commit in
// the draft, and lock. It returns the commit of the checks and the call of lock.
function lockChecks(w, call) {
  const scoped = call('scope', 'checks', '--inputs', w.inputs);
  assert.equal(scoped.status, 0, scoped.out);
  const frozen = call('freeze', 'checks', '--inputs', w.inputs);
  assert.equal(frozen.status, 0, frozen.out);
  const commit = /^Froze checks as commit ([0-9a-f]{40}): /.exec(frozen.lines.at(-1));
  assert.ok(commit, frozen.out);
  const file = path.join(w.artifacts, 'acceptance-lock.json');
  const draft = JSON.parse(fs.readFileSync(file, 'utf8'));
  draft.commit = commit[1];
  fs.writeFileSync(file, JSON.stringify(draft, null, 2));
  return { commit: commit[1], locked: reviewedLock(w, call, file) };
}

// reviewedLock runs lock on file. A lock that asks for the check review gets a clear report of
// check-reviewer and runs again, as a session does after step 6 of the skill.
function reviewedLock(w, call, file) {
  const locked = call('lock', file, '--inputs', w.inputs);
  if (locked.lines[0] !== 'Start check-reviewer on acceptance-lock.json, then lock again.') {
    return locked;
  }
  const at = /The report of this file is (\S+)\./.exec(locked.out)[1];
  fs.mkdirSync(path.dirname(path.join(w.artifacts, at)), { recursive: true });
  fs.writeFileSync(path.join(w.artifacts, at),
    JSON.stringify({ reviewer: 'check-reviewer', findings: [] }));
  return call('lock', file, '--inputs', w.inputs);
}

// reviewFile runs the call of step end with no flag and returns its lines and the review file.
// The call only answers, with exit 0, also while the checks are not committed yet: freeze
// commits them after the review.
function reviewFile(w, call) {
  const named = call('step', 'end', 'checks', 'done');
  assert.equal(named.status, 0, named.out);
  assert.ok(!named.lines.includes('Commit each change in the step, or undo it.'), named.out);
  return { lines: named.lines,
    file: path.join(w.artifacts, /The report of this file is (\S+)\./.exec(named.out)[1]) };
}

test('an invalid report at the third review stores no lock, and the next session locks', () => {
  const w = work();
  const first = session(w);
  begin(w, first);
  const items = writeChecks(w, first);
  const writer = report(w, 'acceptance-check-writer-1',
    writerReport(items, ['tests/lines.check.cjs', 'tests/header.check.cjs']));
  const started = () => first('starts', first.run, 'write-acceptance-checks-1-check-reviewer',
    '3').status;
  const bad = () => {
    const { file } = reviewFile(w, first);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'clean');
    const { lines } = reviewFile(w, first);
    const at = lines.indexOf('Start check-reviewer on acceptance-lock.json, then run step end ' +
      'checks done again.');
    assert.ok(at >= 0, lines.join('\n'));
    assert.equal(lines[at + 1], '  Reviewer check-reviewer wrote a report that is not one JSON ' +
      'object: it is no JSON.');
  };
  assert.deepEqual([started(), started(), started(), started()], [0, 0, 0, 1]);
  // The third review, and its two starts to write the review file, which run no `starts`.
  for (let write = 0; write < 3; write += 1) bad();
  assert.equal(first('step', 'end', 'checks', 'failed', '--report', writer).status, 0);
  assert.equal(newest(w, 'build-ledger', 'build-ledger.json').steps[0].state, 'failed');
  assert.ok(!fs.existsSync(path.join(w.store, 'acceptance-lock')));
  // The next session, on a new checkout, writes the same checks, reviews and locks them.
  git(w.repo, w.env, 'stash', 'push', '-q', '--include-untracked', '--', ':/', ':!/[.]qory/*');
  const next = session(w);
  begin(w, next, 2);
  writeChecks(w, next);
  const { file } = reviewFile(w, next);
  fs.writeFileSync(file, JSON.stringify({ reviewer: 'check-reviewer', findings: [] }));
  assert.deepEqual(reviewFile(w, next).lines.filter((line) => /^(?:Start|Fix) /.test(line)), []);
  const { locked } = lockChecks(w, next);
  assert.equal(locked.status, 0, locked.out);
  next('run', 'locked', '--inputs', w.inputs);
  const ended = next('step', 'end', 'checks', 'done', '--report', writer, '--pushed',
    'acceptance-lock/main/1');
  assert.equal(ended.status, 0, ended.out);
});

test('a member\'s session that took a file out of its start commit locks and ends the checks', () => {
  // Catches: a lock whose start_commit or commit the review or run locked no longer matches, so
  // that the step never ends, and a lock with a commit that only this checkout had.
  const checks = { 'tests/lines.check.cjs': CHECK_1, 'tests/header.check.cjs': CHECK_2 };
  // left is the checks that the commit of the earlier run has: none, or both.
  for (const left of [{}, checks]) {
    const w = work();
    const base = w.start;
    const commit = (files) => {
      for (const [name, text] of Object.entries(files)) writeFile(w, name, text);
      git(w.repo, w.env, 'add', '-A');
      git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Changes left');
      return git(w.repo, w.env, 'rev-parse', 'HEAD');
    };
    const gone = commit({ ...left, 'notes.txt': 'A file outside the plan.\n' });
    w.start = gone;
    const inputs = JSON.parse(fs.readFileSync(w.inputs, 'utf8'));
    Object.assign(inputs.qory, { session: 1, repositories: ['example-org/shop'],
      start_commits: [{ path: w.repo, commit: gone }] });
    fs.writeFileSync(w.inputs, JSON.stringify(inputs));
    const call = session(w, { walled: () => false });
    assert.equal(call('resume').status, 0);
    git(w.repo, w.env, 'reset', '-q', '--hard', base);
    if (left === checks) commit(checks);
    begin(w, call, 1, { resume: false });
    const items = writeChecks(w, call);
    const writer = report(w, 'acceptance-check-writer-1',
      writerReport(items, ['tests/lines.check.cjs', 'tests/header.check.cjs']));
    const { file: reviewed } = reviewFile(w, call);
    fs.mkdirSync(path.dirname(reviewed), { recursive: true });
    fs.writeFileSync(reviewed, JSON.stringify({ reviewer: 'check-reviewer', findings: [] }));
    if (left === checks) {
      // freeze has nothing to commit, so the draft keeps the start commit, as the skill lists.
      const frozen = call('freeze', 'checks', '--inputs', w.inputs);
      assert.match(frozen.lines.at(-1), /^Froze no new commit for checks/, frozen.out);
      const locked = call('lock', path.join(w.artifacts, 'acceptance-lock.json'), '--inputs',
        w.inputs);
      assert.equal(locked.status, 0, locked.out);
    } else {
      assert.equal(lockChecks(w, call).locked.status, 0);
    }
    const head = git(w.repo, w.env, 'rev-parse', 'HEAD');
    const lock = newest(w, 'acceptance-lock', 'acceptance-lock.json');
    assert.deepEqual([lock.start_commit, lock.commit, lock.step_manifest.put_back.base],
      [base, head, [{ commit: head }]]);
    call('run', 'locked', '--inputs', w.inputs);
    const ended = call('step', 'end', 'checks', 'done', '--report', writer, '--pushed',
      'acceptance-lock/main/1');
    assert.equal(ended.status, 0, ended.out);
    assert.equal(newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1).state, 'done',
      ended.out);
  }
});

test('lock writes the command of the plan after the review, and the review still counts', () => {
  const w = work();
  const call = session(w);
  begin(w, call);
  const items = writeChecks(w, call);
  // The writer wrote another command; lock writes the one of the build plan after the review.
  const draft = path.join(w.artifacts, 'acceptance-lock.json');
  const doc = JSON.parse(fs.readFileSync(draft, 'utf8'));
  const planned = doc.checks[0].command;
  doc.checks[0].command = `${planned}; true`;
  fs.writeFileSync(draft, JSON.stringify(doc, null, 2));
  const writer = report(w, 'acceptance-check-writer-1',
    writerReport(items, ['tests/lines.check.cjs', 'tests/header.check.cjs']));
  assert.equal(call('report', 'acceptance-check-writer', writer).status, 0);
  assert.equal(call('report', 'check-reviewer',
    report(w, 'check-reviewer-1', 'What you read:\n- acceptance-lock.json\n\nclean\n')).status, 0);
  const { file: reviewed } = reviewFile(w, call);
  fs.mkdirSync(path.dirname(reviewed), { recursive: true });
  fs.writeFileSync(reviewed, JSON.stringify({ reviewer: 'check-reviewer', findings: [] }));
  const { locked } = lockChecks(w, call);
  assert.equal(locked.status, 0, locked.out);
  call('run', 'locked', '--inputs', w.inputs);
  const ended = call('step', 'end', 'checks', 'done', '--report', writer,
    '--attempt', 'acceptance-check-writer,acceptance-check-writer,thinking',
    '--attempt', 'check-reviewer,check-reviewer,thinking',
    '--pushed', 'acceptance-lock/main/1');
  assert.equal(ended.status, 0, ended.out);
  assert.equal(newest(w, 'acceptance-lock', 'acceptance-lock.json').checks[0].command, planned);
});

test('lock cuts a long observed line after the review, and the review still counts', () => {
  // Catches: checks that are written and reviewed again for the length of a line.
  const w = work();
  const call = session(w);
  begin(w, call);
  const writer = listBoth(w, writeChecks(w, call));
  const draft = path.join(w.artifacts, 'acceptance-lock.json');
  const doc = JSON.parse(fs.readFileSync(draft, 'utf8'));
  doc.checks[1].observed = 'x'.repeat(338);
  fs.writeFileSync(draft, JSON.stringify(doc, null, 2));
  const { file: reviewed } = reviewFile(w, call);
  fs.mkdirSync(path.dirname(reviewed), { recursive: true });
  fs.writeFileSync(reviewed, JSON.stringify({ reviewer: 'check-reviewer', findings: [] }));
  call('freeze', 'checks', '--inputs', w.inputs);
  const commit = git(w.repo, w.env, 'rev-parse', 'HEAD').trim();
  fs.writeFileSync(draft, JSON.stringify({ ...doc, commit }, null, 2));
  const locked = call('lock', draft, '--inputs', w.inputs);
  assert.match(locked.lines.at(-1), /^Locked 2 files /, locked.out);
  const cut = `${'x'.repeat(297)}...`;
  assert.equal(JSON.parse(fs.readFileSync(draft, 'utf8')).checks[1].observed, cut);
  assert.equal(newest(w, 'acceptance-lock', 'acceptance-lock.json').checks[1].observed, cut);
  call('run', 'locked', '--inputs', w.inputs);
  const ended = call('step', 'end', 'checks', 'done', '--report', writer,
    '--pushed', 'acceptance-lock/main/1');
  assert.equal(ended.status, 0, ended.out);
});

test('a changed criterion keeps its locked check while the check still tests its new words', () => {
  // The writer keeps the check and says so, the reviewer judges it against the new words, and
  // only words that no check can test end in a question.
  for (const [text, line] of [[skill('writing-acceptance-checks'),
    'for a changed criterion: `- <id>: <path>; kept from acceptance-lock version <N>`'],
  [skill('checking-acceptance-checks'), 'In change mode, a check kept for a changed criterion ' +
    'that does not test its new words is such a finding.']]) {
    assert.ok(oneLine(text).includes(line), line);
  }
});

test('a lock that changes no check keeps the stored lock, and the step ends with it', () => {
  // Catches: a session that pushes a lock that changes nothing, a kept lock that the end check
  // stops, and a last call with no --pushed, which qory's rules for the session deny.
  const order = oneLine(section(WORKFLOW, 'The order of the run'));
  says(order, 'and do steps 9 and 10 with lock version `<N>`. 9.');
  says(order, 'and `--pushed acceptance-lock/main/<N>`, with the version `<N>` that the last ' +
    '`lock` stored or kept.');
  const w = work();
  const first = session(w);
  begin(w, first);
  const items = writeChecks(w, first);
  const writer = report(w, 'acceptance-check-writer-1',
    writerReport(items, ['tests/lines.check.cjs', 'tests/header.check.cjs']));
  assert.equal(first('report', 'acceptance-check-writer', writer).status, 0);
  const { file: reviewed } = reviewFile(w, first);
  fs.mkdirSync(path.dirname(reviewed), { recursive: true });
  fs.writeFileSync(reviewed, JSON.stringify({ reviewer: 'check-reviewer', findings: [] }));
  assert.equal(lockChecks(w, first).locked.status, 0);
  // The session pulls the store, as the skill does before it reads a lock.
  fs.cpSync(w.store, w.artifacts, { recursive: true });
  // Lock 1 locks criteria version 2, with the same words, and Qory Apiary serves version 1
  // again: no lock of version 1 opens below lock 1.
  const lockPath = ['acceptance-lock', 'main', 'v1', 'acceptance-lock.json'];
  const locked = JSON.parse(fs.readFileSync(path.join(w.artifacts, ...lockPath), 'utf8'));
  for (const root of [w.store, w.artifacts]) {
    version(root, 'acceptance-criteria', 2, 'acceptance-criteria.json', criteriaJson());
    const text = JSON.stringify({ ...locked, criteria: { ...locked.criteria, version: 2 } });
    fs.writeFileSync(path.join(root, ...lockPath), text);
    const file = path.join(root, 'index.json');
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    const entry = index.artifacts.find((one) => one.type === 'acceptance-criteria');
    entry.versions.push({ ...entry.versions[0], id: 'av_ac2', number: 2,
      at: '2026-01-01T00:00:00Z' });
    entry.newest_version = 2;
    for (const one of index.artifacts.find((each) => each.type === 'acceptance-lock').versions) {
      for (const listed of one.files || []) {
        if (listed.filename === 'acceptance-lock.json') {
          listed.sha256 = crypto.createHash('sha256').update(text).digest('hex');
        }
      }
    }
    fs.writeFileSync(file, JSON.stringify(index));
  }
  // The draft locks version 1 with the checks of lock 1: lock keeps lock 1.
  const draft = path.join(w.artifacts, 'acceptance-lock.json');
  const stored = path.join(w.artifacts, ...lockPath);
  fs.writeFileSync(draft, JSON.stringify(locked, null, 2));
  const kept = first('lock', draft, '--inputs', w.inputs);
  assert.equal(kept.status, 0, kept.out);
  assert.deepEqual(kept.lines.slice(0, 2), ['Keep acceptance-lock version 1: it locks these ' +
    'checks already.', '  The new lock changes no check, so push nothing more.']);
  assert.equal(locks(w), 1);
  // Step 8: the session writes the draft as a copy of lock 1, then does steps 9 and 10 with
  // lock 1.
  fs.copyFileSync(stored, draft);
  const { file: again } = reviewFile(w, first);
  fs.mkdirSync(path.dirname(again), { recursive: true });
  fs.writeFileSync(again, JSON.stringify({ reviewer: 'check-reviewer', findings: [] }));
  first('run', 'locked', '--inputs', w.inputs);
  const ended = first('step', 'end', 'checks', 'done', '--report', writer,
    '--attempt', 'acceptance-check-writer,acceptance-check-writer,thinking',
    '--attempt', 'check-reviewer,check-reviewer,thinking',
    '--pushed', 'acceptance-lock/main/1');
  assert.equal(ended.status, 0, ended.out);
  const step = newest(w, 'build-ledger', 'build-ledger.json').steps.at(-1);
  assert.equal(step.state, 'done');
  assert.deepEqual([step.lock, step.pushed], [1,
    [{ type: 'acceptance-lock', name: 'main', version: 1 }]]);
  assert.equal(locks(w), 1);
  // The end check skips the draft, an unchanged copy of the stored lock. It runs on a copy of
  // the folder with no ledger draft, whose check needs the process of a composed home.
  const copy = fresh('ended');
  fs.cpSync(w.artifacts, copy, { recursive: true });
  fs.rmSync(path.join(copy, 'build-ledger.json'), { force: true });
  // The folder has a / at its end, as the skills write the call.
  const end = first('end', `${copy}/`, '--inputs', w.inputs);
  assert.equal(end.status, 0, end.out + end.err);
  assert.equal(end.err, 'Checked the drafts and reports at the end: 0 findings.\n');
  assert.ok(!`${end.out}${end.err}`.includes('Keep acceptance-lock'), end.out + end.err);
});

test('a check path of no targeted row is a lock finding, and the writer locks again',
  () => {
    // Catches: a path that no row of the build plan matches as a stop of the run (exit 3),
    // which the writer never sees, and a step manifest written for a check with no command.
    const w = work();
    const call = session(w);
    begin(w, call);
    writeChecks(w, call);
    // The plan of the start artifacts gets a targeted row of src/ only, after the checks are
    // frozen.
    const planFile = path.join(w.started, 'build-plan', 'main', 'v1', 'build-plan.md');
    const narrow = PLAN.replace(/(\| targeted \| `node check-runner\.cjs` \| )`\*\*`/,
      '$1`src/**`');
    assert.notEqual(narrow, PLAN);
    const { locked } = lockChecks(w, (...args) => {
      if (args[0] === 'lock') fs.writeFileSync(planFile, narrow);
      return call(...args);
    });
    assert.equal(locked.status, 0, locked.out);
    const rowFor = (file, criterion) => [`Add a targeted row whose Test files match the check ` +
      `of ${criterion} to the build plan, then lock again.`, '  No targeted row of build-plan ' +
      `version 1 matches ${file}.`];
    assert.deepEqual(locked.lines, [...rowFor('tests/lines.check.cjs', 'ac-1'),
      ...rowFor('tests/header.check.cjs', 'ac-2'), 'Locked nothing: 2 findings on the draft.']);
    const draft = path.join(w.artifacts, 'acceptance-lock.json');
    assert.equal(JSON.parse(fs.readFileSync(draft, 'utf8')).step_manifest, undefined);
    assert.ok(!fs.existsSync(path.join(w.store, 'acceptance-lock')));
    // The writer gets the lines; with the row fixed, the same draft locks.
    fs.writeFileSync(planFile, PLAN);
    const again = reviewedLock(w, call, draft);
    assert.equal(again.status, 0, again.out);
    assert.deepEqual(fs.readdirSync(path.join(w.store, 'acceptance-lock', 'main')), ['v1']);
  });

test('a session on a test work item stores the checks and acceptance-lock and ends passed', () => {
  // A later session whose `step begin` replays the step writes and locks nothing.
  says(section(WORKFLOW, 'The order of the run'), 'With "Replay checks", start no agent, push ' +
    'nothing, and go to "The end".');
  const w = work();
  const call = session(w);
  begin(w, call);
  const items = writeChecks(w, call);
  const writer = report(w, 'acceptance-check-writer-1',
    writerReport(items, ['tests/lines.check.cjs', 'tests/header.check.cjs']));
  const reported = call('report', 'acceptance-check-writer', writer);
  assert.equal(reported.status, 0, reported.out);
  // The runs on the start commit failed with a failed test, as the writer's skill asks.
  assert.ok(items.every((item) => item.includes('failed with 1;') && !item.includes('"Fix ')),
    items.join('\n'));
  assert.equal(call('report', 'check-reviewer',
    report(w, 'check-reviewer-1', 'What you read:\n- acceptance-lock.json\n\nclean\n')).status, 0);
  const { file: reviewed } = reviewFile(w, call);
  fs.mkdirSync(path.dirname(reviewed), { recursive: true });
  fs.writeFileSync(reviewed, JSON.stringify({ reviewer: 'check-reviewer', findings: [] }));
  const { commit, locked } = lockChecks(w, call);
  assert.equal(locked.status, 0, locked.out);
  assert.equal(locked.lines.at(-1), 'Locked 2 files in acceptance-lock: Pushed acceptance-lock ' +
    'version 1.');
  call('run', 'locked', '--inputs', w.inputs);
  const ended = call('step', 'end', 'checks', 'done', '--report', writer,
    '--attempt', 'acceptance-check-writer,acceptance-check-writer,thinking',
    '--attempt', 'check-reviewer,check-reviewer,thinking',
    '--pushed', 'acceptance-lock/main/1');
  assert.equal(ended.status, 0, ended.out);
  // The run on the start commit: each locked check fails right, with a failed test.
  // A red result exits 0, and no line names a check that failed right.
  const ran = call('run', 'locked', '--inputs', w.inputs);
  assert.equal(ran.status, 0, ran.out);
  for (const id of ['ac-1', 'ac-2']) {
    assert.ok(!ran.lines.some((line) => line.includes(id)), ran.out);
  }
  assert.match(ran.lines.at(-1), /^Ran 2 locked checks of acceptance-lock version 1 on [0-9a-f]+: each failed a test, as a new check must before the build\.$/);
  assert.equal(qory(w, call, 'run', 'verdict', 'passed').status, 0);
  assert.equal(logOf(w).at(-1), 'run verdict passed');
  // The store has the lock with the hash of each check, the commit of the checks, and the
  // exit of each run on the start commit. It lists no helper.
  const lock = newest(w, 'acceptance-lock', 'acceptance-lock.json');
  assert.equal(lock.start_commit, w.start);
  assert.equal(lock.commit, commit);
  assert.deepEqual(lock.checks.map((one) => [one.criterion, one.path, one.failed_with, one.sha256]),
    [['ac-1', 'tests/lines.check.cjs', 1, sha(CHECK_1)],
      ['ac-2', 'tests/header.check.cjs', 1, sha(CHECK_2)]]);
  assert.equal(lock.support, undefined);
  assert.deepEqual(lock.step_manifest.steps[0].read_only.map((one) => one.path),
    ['tests/lines.check.cjs', 'tests/header.check.cjs']);
  // The commit of the checks has the two checks, on the start commit.
  assert.equal(git(w.repo, w.env, 'rev-parse', `${commit}^`), w.start);
  assert.equal(git(w.repo, w.env, 'show', '--name-only', '--format=', commit),
    'tests/header.check.cjs\ntests/lines.check.cjs');
  const ledger = newest(w, 'build-ledger', 'build-ledger.json');
  assert.deepEqual(ledger.steps.map((row) => [row.id, row.workflow, row.state, row.commit]),
    [['checks', 'write-acceptance-checks', 'done', commit]]);
  assert.deepEqual(ledger.steps[0].pushed, [{ type: 'acceptance-lock', name: 'main', version: 1 }]);
  // lock --verify passes on the checkout, as the early warning of Build.
  assert.equal(call('lock', '--verify').status, 0);
});

// On the fast track there is no build plan: the checks follow the targeted row of the approved
// proposal's ## Commands, and the lock records its command (1333).
test('a fast-track session locks its checks by the commands of the approved proposal', () => {
  const w = work({ fast: true });
  const call = session(w);
  // qory gives the push check the run's inputs.json, with its member track.
  fs.copyFileSync(w.inputs, path.join(w.bin, 'push-inputs.json'));
  // qory's push of the run checks the commits against the launch snapshot, which has no lock.
  const snapshot = fresh('snapshot');
  fs.cpSync(w.artifacts, snapshot, { recursive: true });
  const first = call('changes');
  assert.equal(first.status, 0, first.out + first.err);
  assert.equal(first.lines.at(-1), 'Full run: no acceptance lock counts, so every criterion is ' +
    'new.');
  begin(w, call, 1, { fast: true });
  const items = writeChecks(w, call);
  const writer = report(w, 'acceptance-check-writer-1',
    writerReport(items, ['tests/lines.check.cjs', 'tests/header.check.cjs']));
  assert.equal(call('report', 'acceptance-check-writer', writer).status, 0);
  assert.equal(call('report', 'check-reviewer',
    report(w, 'check-reviewer-1', 'What you read:\n- acceptance-lock.json\n\nclean\n')).status, 0);
  const { file: reviewed } = reviewFile(w, call);
  fs.mkdirSync(path.dirname(reviewed), { recursive: true });
  fs.writeFileSync(reviewed, JSON.stringify({ reviewer: 'check-reviewer', findings: [] }));
  const { locked } = lockChecks(w, call);
  assert.equal(locked.lines.at(-1), 'Locked 2 files in acceptance-lock: Pushed acceptance-lock ' +
    'version 1.', locked.out + locked.err);
  const ran = call('run', 'locked', '--inputs', w.inputs);
  assert.equal(ran.status, 0, ran.out + ran.err);
  const ended = call('step', 'end', 'checks', 'done', '--report', writer,
    '--attempt', 'acceptance-check-writer,acceptance-check-writer,thinking',
    '--pushed', 'acceptance-lock/main/1');
  assert.equal(ended.status, 0, ended.out + ended.err);
  const lock = newest(w, 'acceptance-lock', 'acceptance-lock.json');
  assert.deepEqual(lock.checks.map((one) => [one.criterion, one.command]),
    [['ac-1', 'node check-runner.cjs tests/lines.check.cjs'],
      ['ac-2', 'node check-runner.cjs tests/header.check.cjs']]);
  assert.equal(lock.build_plan, undefined);
  const verified = call('lock', '--verify');
  assert.equal(verified.status, 0, verified.out + verified.err);
  const data = JSON.parse(fs.readFileSync(w.inputs, 'utf8'));
  data.qory.start_artifacts = snapshot;
  const atLaunch = path.join(fresh('launch'), 'inputs.json');
  fs.writeFileSync(atLaunch, JSON.stringify(data));
  const pushed = call('scope', '--plan', '--inputs', atLaunch, '--base', w.start);
  assert.equal(pushed.status, 0, pushed.out + pushed.err);
  assert.equal(pushed.lines.at(-1), 'Passed: 2 changed paths in the paths that a targeted row ' +
    'of the proposal matches, 1 commit with no key.');
  // With no build plan, the approved proposal keeps the lock: a later round writes no check.
  const later = call('changes');
  assert.equal(later.status, 0, later.out + later.err);
  assert.deepEqual(later.lines, ['No criterion changed since acceptance-lock version 1.']);
  // lock --verify reads the proposal that qory pulled at the start, not the one in the artifact
  // folder, which a session can write.
  const pinned = fresh('pinned');
  fs.cpSync(w.artifacts, pinned, { recursive: true });
  for (const file of [w.inputs, path.join(w.home, 'inputs.json')]) {
    const inputs = JSON.parse(fs.readFileSync(file, 'utf8'));
    inputs.qory.start_artifacts = pinned;
    fs.writeFileSync(file, JSON.stringify(inputs));
  }
  const written = path.join(w.artifacts, 'proposal/main/v1/proposal.md');
  fs.writeFileSync(written, FAST.replace('reports/junit.xml', 'reports/other.xml'));
  const kept = call('lock', '--verify');
  assert.equal(kept.status, 0, kept.out + kept.err);
});

// An approved proposal whose targeted row lists only a file that exists: a new check stands
// beside that file, in its folder and with its ending, and runs with the row's command.
const listsFile = (text) => text.replace('| `**` |', '| `tests/orders.check.cjs` |');
const OLD_CHECKS = { 'tests/orders.check.cjs': 'one\n', 'tests/old.check.cjs': 'one\n' };

test('on the fast track, a new check beside a file that the targeted row lists runs and locks',
  () => {
    const w = work({ fast: true, proposal: listsFile(FAST), more: OLD_CHECKS });
    const call = session(w);
    fs.copyFileSync(w.inputs, path.join(w.bin, 'push-inputs.json'));
    begin(w, call, 1, { fast: true });
    // Another folder and another ending match no row, as with any row.
    for (const other of ['tests/more/lines.check.cjs', 'lines.check.cjs', 'tests/lines.cjs',
      'tests/lines.test.cjs']) {
      const refused = call('run', 'targeted', other, '--inputs', w.inputs);
      assert.equal(refused.status, 3, refused.out + refused.err);
      assert.ok((refused.out + refused.err).includes(`${other} matches no targeted row of the ` +
        'approved proposal.'), refused.out + refused.err);
    }
    listBoth(w, writeChecks(w, call));
    // lockChecks runs scope checks and freeze first, and each must pass.
    const { locked } = lockChecks(w, call);
    assert.equal(locked.lines.at(-1), 'Locked 2 files in acceptance-lock: Pushed acceptance-lock ' +
      'version 1.', locked.out + locked.err);
    assert.deepEqual(newest(w, 'acceptance-lock', 'acceptance-lock.json').checks
      .map((one) => one.command), ['node check-runner.cjs tests/lines.check.cjs',
      'node check-runner.cjs tests/header.check.cjs']);
    const ran = call('run', 'locked', '--inputs', w.inputs);
    assert.equal(ran.status, 0, ran.out + ran.err);
    assert.match(ran.lines.at(-1), /^Ran 2 locked checks of acceptance-lock version 1 on /);
  });

test('on the fast track, scope checks refuses a changed file beside a file that the row lists',
  () => {
    const w = work({ fast: true, proposal: listsFile(FAST), more: OLD_CHECKS });
    const call = session(w);
    begin(w, call, 1, { fast: true });
    writeFile(w, 'tests/lines.check.cjs', CHECK_1);
    writeFile(w, 'tests/old.check.cjs', 'two\n');
    writeFile(w, 'tests/more/lines.check.cjs', CHECK_1);
    const scoped = call('scope', 'checks', '--inputs', w.inputs);
    assert.equal(scoped.lines.at(-1), 'Checked 3 changed paths against the paths that a ' +
      'targeted row of the proposal matches: 2 outside.', scoped.out + scoped.err);
    assert.ok(scoped.out.includes('"tests/old.check.cjs" is at the base: a check of the ' +
      'fast track is a new file or a locked one.'), scoped.out);
    assert.ok(scoped.out.includes('"tests/more/lines.check.cjs"'), scoped.out);
    assert.ok(!scoped.out.includes('"tests/lines.check.cjs"'), scoped.out);
  });

test('with a build plan, a targeted row that lists a file matches only that file', () => {
  const w = work({ plan: listsFile(PLAN), more: OLD_CHECKS });
  const call = session(w);
  begin(w, call);
  const refused = call('run', 'targeted', 'tests/lines.check.cjs', '--inputs', w.inputs);
  assert.equal(refused.status, 3, refused.out + refused.err);
  assert.ok((refused.out + refused.err).includes('tests/lines.check.cjs matches no targeted ' +
    'row of build-plan version 1.'), refused.out + refused.err);
});

test('a small bug fix with no check that fails before the change locks nothing', () => {
  const STOP = 'Stop the run: no test shows the bug.';
  // locked writes checks for both criteria, those of green as already met, and locks them for a
  // proposal of kind.
  const locked = (kind, green) => {
    const w = work({ fast: true, proposal: FAST.replace('a text that the product shows', kind) });
    const call = session(w);
    fs.copyFileSync(w.inputs, path.join(w.bin, 'push-inputs.json'));
    begin(w, call, 1, { fast: true });
    const red = [['ac-1', 'tests/lines.check.cjs', CHECK_1], ['ac-2', 'tests/header.check.cjs', CHECK_2]]
      .filter(([criterion]) => !green.includes(criterion));
    writeChecks(w, call, { checks: red });
    listBoth(w);
    const file = path.join(w.artifacts, 'acceptance-lock.json');
    const draft = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const [criterion, name] of [['ac-1', 'lines'], ['ac-2', 'header']]) {
      if (!green.includes(criterion)) continue;
      writeFile(w, `tests/${name}.check.cjs`, GREEN_CHECK(1)
        .replace('AC-2', criterion.toUpperCase()));
      draft.checks.push({ criterion, path: `tests/${name}.check.cjs`, already_met: true,
        command: `node check-runner.cjs tests/${name}.check.cjs`,
        observed: 'The reply shows the new hours.' });
    }
    fs.writeFileSync(file, JSON.stringify(draft));
    return { ...lockChecks(w, call), stored: fs.existsSync(path.join(w.store, 'acceptance-lock')) };
  };
  const none = locked('a small bug fix', ['ac-1', 'ac-2']);
  assert.equal(none.stored, false);
  assert.ok(none.locked.lines.includes(STOP), none.locked.out + none.locked.err);
  // One check that fails shows the bug, and another kind needs none.
  for (const [kind, green] of [['a small bug fix', ['ac-2']],
    ['an undo of a merged change', ['ac-1', 'ac-2']]]) {
    const got = locked(kind, green);
    assert.equal(got.stored, true, got.locked.out + got.locked.err);
  }
  // The skill ends the run with the line for the member.
  const text = section(WORKFLOW, 'No test shows the bug');
  says(text, 'with one `run_again` point: "The change did not finish: no test shows the bug."');
  says(WORKFLOW, `The line "${STOP}": start no writer, and do "No test shows the bug".`);
  // A check that the writer keeps as already met is no such check either.
  says(section(WORKFLOW, 'A locked check that does not fail'), 'But for the kind `a small bug ' +
    'fix`, when no check of the lock failed on the start commit, do "No test shows the bug".');
});

// The commits of a fast track's checks become the run's start, which implement-fast-track's
// proof never reads: the push takes only new regular files outside the sensitive areas.
test('the push of a fast track\'s checks refuses a changed test, a link and a sensitive path',
  () => {
    const w = work({ fast: true });
    const call = session(w);
    const put = (name, text) => {
      fs.mkdirSync(path.dirname(path.join(w.repo, name)), { recursive: true });
      fs.writeFileSync(path.join(w.repo, name), text);
    };
    put('tests/orders.check.cjs', 'one\n');
    put('tests/helpers/orders.cjs', 'changed\n');
    put('tests/auth/sign-in.check.cjs', 'two\n');
    fs.symlinkSync('../src/orders.cjs', path.join(w.repo, 'tests/linked.check.cjs'));
    git(w.repo, w.env, 'add', '-A');
    git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Checks');
    const pushed = call('scope', '--plan', '--inputs', w.inputs, '--base', w.start);
    assert.equal(pushed.status, 1, pushed.out + pushed.err);
    const text = pushed.out;
    // The line of a finding has at most 98 characters, so it cuts a long path, which the finding
    // above it has in full.
    for (const line of ['Take "tests/helpers/orders.cjs" out of the commits since the base',
      '"tests/helpers/orders..." is at the base: a check of the fast track is a new file or a ' +
      'locked one.', '"tests/linked.check.cjs" is no regular file: ' +
      'each check of the fast track is one.', '"tests/auth/sign-in.check.cjs" is in the ' +
      'sensitive area "sign-in and permissions" ("**/auth/**").']) {
      assert.ok(text.includes(line), text);
    }
    assert.ok(!text.includes('"tests/orders.check.cjs"'), text);
    assert.equal(pushed.lines.at(-1), 'Checked 4 changed paths against the paths that a ' +
      'targeted row of the proposal matches: 3 outside.');
  });

// pushScope runs scope --plan as qory does before the push of a session of w that started at
// base: with the start artifacts of that session, and no qory or network to reach.
function pushScope(w, run, base) {
  const none = () => assert.fail('scope --plan must start no program for the store');
  return session(w, { run, qory: '/none/qory', spawn: none })('scope', '--plan', '--inputs',
    w.inputs, '--base', base, '--artifacts', path.join(path.dirname(w.inputs), 'start-artifacts'));
}

// The whole way of a locked check that is itself wrong: it passes on the start commit and cannot
// read what the change writes. The developer names it, the review sends the work item back, and
// the next run writes the check again, whose file is at the base then, and makes the change. The
// proposal names one test file, and the checks are new files beside it. The criterion and the
// reason are long: the print cuts the criterion and never the reason. When the writer writes the
// file of the proposal, the session sets it aside with the stash of the skill, each time.
test('on the fast track, a locked check that the change shows to be wrong is written again', () => {
  const FILE = 'tests/header.check.cjs';
  const reads = (value) => GREEN_CHECK("require('node:fs').readFileSync('versions.lock', " +
    `'utf8')${value}`);
  const HEADER_LONG = 'The export starts with a header line that has the name of each column in ' +
    'the order of the table, in the language of the person who exports, and with the unit of ' +
    'each amount in brackets after its name';
  const LONG_WHY = 'it reads the lock file as one document, and the new version writes two ' +
    'documents, of which the first has only the package manager and the second has each package ' +
    'of the product with its version and its dependencies';
  assert.ok(LONG_WHY.length > 200);
  const w = work({ fast: true, criteria: criteriaJson([CRITERIA[0],
    ['ac-2', `${HEADER_LONG}.`, 'Tests']]),
  proposal: FAST.replace('a text that the product shows. The export ' +
    'writes one line per order.', 'a version update. The name moves to 2 in `versions.lock`.')
    .replace('| `**` |', '| `tests/old.check.cjs` |'),
    more: { 'versions.lock': 'name: 1\n', 'tests/old.check.cjs': 'one\n' } });
  fs.copyFileSync(w.inputs, path.join(w.bin, 'push-inputs.json'));
  // as makes the inputs file of on that of a session of the workflow name.
  const as = (on, name, judges = true) => {
    const data = JSON.parse(fs.readFileSync(on.inputs, 'utf8'));
    data.track = 'fast-track';
    data.qory.workflow = { name, judges };
    fs.writeFileSync(on.inputs, JSON.stringify(data));
    fs.copyFileSync(on.inputs, path.join(on.home, 'inputs.json'));
  };
  const ok = (result) => {
    assert.equal(result.status, 0, result.out + result.err);
    return result;
  };
  // at is w in the session number of its run.
  const at = (number) => ({ ...w, env: { ...w.env, QORY_SESSION: number } });
  const checks = session(at('1'));
  const { run } = checks;
  ok(reviewedLock(w, checks, metDraft(w, checks, reads(" === 'name: 1\\n'"), { fast: true })));
  ok(checks('run', 'locked', '--inputs', w.inputs));
  ok(checks('step', 'end', 'checks', 'done', '--report', listBoth(w), '--pushed',
    'acceptance-lock/main/1'));
  const checked = git(w.repo, w.env, 'rev-parse', 'HEAD');

  // implement-fast-track: the change turns the check red, and nothing of it stays.
  as(w, 'implement-fast-track', false);
  const change = session(at('2'), { run });
  ok(change('resume'));
  ok(change('step', 'begin', 'small-change', 'implement-fast-track', '--inputs', w.inputs,
    path.join(w.artifacts, 'proposal/main/v1/proposal.md')));
  writeFile(w, 'versions.lock', 'name: 2\n---\nother: 1\n');
  assert.equal(recordOf(w, change('run', 'locked', 'ac-2', '--inputs', w.inputs)).state, 'red');
  const blocked = report(w, 'software-developer-1', 'What you read:\n- a\n\nChange: none\n\n' +
    `Blocked: the check of ac-2 is wrong: ${LONG_WHY}\nLeft out: none\nblocked\n`);
  ok(change('report', 'software-developer', blocked));
  git(w.repo, w.env, 'stash', 'push', '-q', '--include-untracked', '--', ':/', ':!/[.]qory/*');
  ok(change('step', 'end', 'small-change', 'failed', '--report', blocked, '--attempt',
    'software-developer,developer,thinking'));
  assert.equal(git(w.repo, w.env, 'status', '--porcelain', '--', ':!.qory'), '');
  assert.equal(git(w.repo, w.env, 'rev-parse', 'HEAD'), checked);

  // review-fast-track: go-back records the two points, and no reviewer starts.
  as(w, 'review-fast-track');
  const review = session(at('3'), { run });
  ok(review('resume'));
  const WRONG = `The check of AC-2, "${HEADER_LONG}", is wrong: ${LONG_WHY}.`;
  assert.deepEqual(ok(review('go-back', '--inputs', w.inputs)).lines, ['The acceptance checks ' +
    'must be written again.', WRONG,
  'Start no reviewer: the run recorded changes-requested with those points.']);
  assert.ok(logOf(w).some((line) => line.startsWith('run verdict changes-requested --points ')));
  const points = [{ text: 'The acceptance checks must be written again.', action: 'go_back' },
    { text: WRONG, action: 'run_again' }];

  // The next run starts at the commit of the wrong check, with that lock and the verdict.
  const listed = JSON.parse(read(w.store, 'index.json'));
  listed.artifacts.push({ type: 'verdict', name: 'main', newest_version: 1, approved_version: null,
    versions: [{ id: 'av_v1', number: 1, stage_id: 'st_build' }] });
  fs.writeFileSync(path.join(w.store, 'index.json'), JSON.stringify(listed));
  const next = { ...w, artifacts: fresh('artifacts'), start: checked };
  fs.cpSync(w.store, next.artifacts, { recursive: true });
  next.inputs = startOf(next);
  const data = JSON.parse(fs.readFileSync(next.inputs, 'utf8'));
  data.qory.branch_base = JSON.parse(fs.readFileSync(w.inputs, 'utf8')).qory.branch_base;
  fs.writeFileSync(next.inputs, JSON.stringify(data));
  as(next, 'write-acceptance-checks');
  fs.copyFileSync(next.inputs, path.join(w.bin, 'push-inputs.json'));
  const item = { stage: { id: 'st_build' }, verdict: { verdict: 'changes-requested', points,
    version: { id: 'av_v1' } } };
  const call = session(next, { walled: () => true, spawn: (program, args, options) =>
    (args.join(' ') === 'work-item show'
      ? { status: 0, stdout: JSON.stringify(item), stderr: '' }
      : viaSh(program, args, options)) });
  // printed returns the lines of changes with the lines more after the reason.
  const printed = (more) => ['Causes of the run: ac-2.',
    `${`Fix first: ${WRONG}`.slice(0, 197)}...`, `  Why: ${LONG_WHY}.`, ...more,
    'Checks to write: ac-2.', `Locked check of ac-2: ${FILE}`,
    'Changes since acceptance-lock version 1: 0 changed, 0 added, 0 removed.'];
  // The writer gets the developer's report as a file with its line breaks. With no failed row
  // of the change, there is no file and no line.
  const reported = path.join(next.artifacts, '.notes/developer-report.md');
  const stored = path.join(next.artifacts, 'build-ledger/main');
  const newest = path.join(stored, `v${fs.readdirSync(stored).length}`, 'build-ledger.json');
  const ledger = fs.readFileSync(newest, 'utf8');
  const { steps, ...others } = JSON.parse(ledger);
  const withSteps = (rows) => {
    const text = JSON.stringify({ ...others, steps: rows });
    const index = JSON.parse(read(next.artifacts, 'index.json'));
    index.artifacts.find((one) => one.type === 'build-ledger').versions.at(-1).files[0].sha256 =
      sha(text);
    fs.writeFileSync(newest, text);
    fs.writeFileSync(path.join(next.artifacts, 'index.json'), JSON.stringify(index));
  };
  const listing = read(next.artifacts, 'index.json');
  const failed = steps.findLast((one) => one.workflow === 'implement-fast-track');
  assert.equal(failed.state, 'failed');
  withSteps(steps.filter((one) => one !== failed));
  assert.deepEqual(ok(call('changes')).lines, printed([]));
  assert.ok(!fs.existsSync(reported));
  // Earlier rows make the ledger, one line, longer than a tool of the runtime reads.
  const earlier = [1, 2, 3, 4].map((pass) => ({ ...failed, pass,
    report: `${pass} ${'earlier '.repeat(1000)}` }));
  withSteps([...steps.filter((one) => one !== failed), ...earlier, { ...failed, pass: 5 }]);
  assert.ok(fs.statSync(newest).size > 24576);
  const { lines } = ok(call('changes'));
  assert.deepEqual(lines, printed([`  Report: ${reported}`]));
  assert.equal(fs.readFileSync(reported, 'utf8'), fs.readFileSync(blocked, 'utf8'));
  fs.writeFileSync(newest, ledger);
  fs.writeFileSync(path.join(next.artifacts, 'index.json'), listing);
  assert.deepEqual(ok(call('changes')).lines, lines);
  // Step 3 of the skill gives step begin the causes, so the done step runs again.
  const causes = path.join(next.artifacts, '.notes/check-causes.txt');
  fs.mkdirSync(path.dirname(causes), { recursive: true });
  fs.writeFileSync(causes, `${lines.slice(0, 3).join('\n')}\nWent back: av_v1\n`);
  ok(call('resume'));
  assert.equal(ok(call('step', 'begin', 'checks', 'write-acceptance-checks', '--inputs',
    next.inputs, path.join(next.artifacts,
      'acceptance-criteria/main/v1/acceptance-criteria.json'),
    path.join(next.artifacts, 'proposal/main/v1/proposal.md'), causes)).lines[0],
  'Run checks as pass 2: start its agent, then run step end.');
  // Another file at the base stays refused. The stash of the skill takes it back, a second time
  // too, and keeps the files of the session under .qory.
  const [, stash] = /`(git stash push [^`]+)`/.exec(oneLine(section(WORKFLOW,
    'The order of the run')));
  writeFile(next, '.qory/kept.txt', 'a draft\n');
  for (const tried of ['1', '2']) {
    writeFile(next, FILE, reads(".startsWith('name: ')"));
    writeFile(next, 'tests/old.check.cjs', 'two\n');
    writeFile(next, 'tests/new-helper.cjs', `${tried}\n`);
    const refused = ok(call('scope', 'checks', '--inputs', next.inputs));
    assert.ok(refused.lines.some((line) =>
      line.startsWith('Undo the change to "tests/old.check.cjs"')), refused.out);
    assert.match(refused.lines.at(-1), /^Checked /);
    assert.ok(refused.out.includes('"tests/old.check.cjs" is at the base'), refused.out);
    assert.ok(!refused.out.includes(`"${FILE}"`), refused.out);
    const ran = childProcess.spawnSync('sh', ['-c', stash], { cwd: w.repo, encoding: 'utf8',
      env: { ...w.env, GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@example.com',
        GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@example.com' } });
    assert.equal(ran.status, 0, ran.stdout + ran.stderr);
    assert.equal(git(w.repo, w.env, 'status', '--porcelain', '--', ':!.qory'), '');
    assert.equal(read(w.repo, '.qory/kept.txt'), 'a draft\n');
  }
  writeFile(next, FILE, reads(".startsWith('name: ')"));
  assert.match(ok(call('scope', 'checks', '--inputs', next.inputs)).lines.at(-1), /^Passed: /);
  const lock = JSON.parse(read(next.artifacts, 'acceptance-lock/main/v1/acceptance-lock.json'));
  // After a failed step of the change, the start commit can have Build's commits, so the entry of
  // the new check has no result.
  const entries = lock.checks.map((entry) => (entry.criterion === 'ac-2'
    ? { ...entry, already_met: undefined, not_run: 'branch-commits' } : entry));
  fs.writeFileSync(path.join(next.artifacts, 'acceptance-lock.json'), JSON.stringify({ ...lock,
    checks: entries, start_commit: checked, commit: checked }));
  const written = report(next, 'acceptance-check-writer-1', writerReport([`- ac-2: ${FILE}`],
    [FILE]));
  const { locked } = lockChecks(next, call);
  assert.match(ok(locked).lines.at(-1), /Pushed acceptance-lock version 2\./, locked.out);
  ok(call('run', 'locked', 'ac-2', '--inputs', next.inputs));
  ok(call('step', 'end', 'checks', 'done', '--report', written, '--pushed',
    'acceptance-lock/main/2'));
  assert.equal(ledgerRow(next).state, 'done');

  // qory's check before the push takes the check again, and no change to a test of the base.
  const again = git(w.repo, w.env, 'rev-parse', 'HEAD');
  assert.equal(ok(pushScope(next, call.run, checked)).lines.at(-1), 'Passed: 1 changed path in ' +
    'the paths that a targeted row of the proposal matches, 1 commit with no key.');
  writeFile(next, 'tests/old.check.cjs', 'two\n');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-a', '-m', 'Old test');
  const old = pushScope(next, call.run, checked);
  assert.equal(old.status, 1, old.out);
  assert.ok(old.out.includes('"tests/old.check.cjs" is at the base'), old.out);
  assert.ok(!old.out.includes(`"${FILE}"`), old.out);
  git(w.repo, w.env, 'reset', '-q', '--hard', again);
  // In a work item taken in from a change request, a file that the branch added can be a person's.
  const own = fs.readFileSync(next.inputs, 'utf8');
  const taken = JSON.parse(own);
  taken.qory.change_requests = [{ name: 'shop-1', folder: '.', why: 'source' }];
  fs.writeFileSync(next.inputs, JSON.stringify(taken));
  assert.ok(pushScope(next, call.run, checked).out.includes(`"${FILE}" is at the base`));
  fs.writeFileSync(next.inputs, own);

  // implement-fast-track starts at that push. Its run locked runs the check written again,
  // before Verify does.
  fs.writeFileSync(path.join(w.bin, 'show.json'), JSON.stringify({ ...item, notes: [],
    run: { number: 2, id: call.run, workflow: 'implement-fast-track' } }));
  data.qory.start_commits[0].commit = again;
  fs.writeFileSync(next.inputs, JSON.stringify(data));
  as(next, 'implement-fast-track', false);
  const build = session({ ...next, env: { ...next.env, QORY_SESSION: '2' } }, { run: call.run });
  ok(build('resume'));
  assert.equal(ok(build('step', 'begin', 'small-change', 'implement-fast-track', '--inputs',
    next.inputs, '--notes', path.join(next.artifacts, 'proposal/main/v1/proposal.md'))).lines[0],
  'Run small-change as pass 2: start its agent, then run step end.');
  writeFile(next, 'versions.lock', 'name: 2\n---\nother: 1\n');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-a', '-m', 'Update the name');
  assert.equal(ok(build('prove', '--inputs', next.inputs)).lines.at(-1),
    'Passed: 1 changed path prove "a version update".');
  assert.match(ok(build('run', 'locked', 'ac-2', '--inputs', next.inputs)).lines.at(-1),
    /^Ran 1 locked check of acceptance-lock version 2 on [0-9a-f]{12}: 1 green, 0 red\.$/);
  ok(build('freeze', 'small-change', '--inputs', next.inputs));
  ok(build('step', 'end', 'small-change', 'done', '--report', report(next, 'software-developer-1',
    'What you read:\n- a\n\nFiles:\n- versions.lock\n\nChecks:\n- run lint: green; record r1; ' +
    '"Ran lint."\n\nChange: The name moves to 2.\nPages: none\n\nLeft out: none\n\ndone\n'),
  '--attempt', 'software-developer,developer,thinking'));
  ok(pushScope(next, call.run, again));
});

// withdraw stores the version of the criteria without the ids of gone as the approved one of w,
// as analyze-feedback pushes it. It returns a function that makes next the start of a session of
// the workflow name, from the commit HEAD, with its call. The run is on the fast track, or on
// the Standard track with fast false.
function withdraw(w, gone, { fast = true } = {}) {
  const data = JSON.parse(criteriaJson());
  for (const one of data.criteria) {
    if (gone.includes(one.id)) one.removed = { reason: 'You asked to remove its test.' };
  }
  version(w.store, 'acceptance-criteria', 2, 'acceptance-criteria.json', JSON.stringify(data));
  const listed = JSON.parse(read(w.store, 'index.json'));
  const entry = listed.artifacts.find((one) => one.type === 'acceptance-criteria');
  entry.versions.push({ id: 'av_ac2', number: 2, writer: { kind: 'run', run_id: 'run_1' },
    at: T, files: [], approvals: [], decision: 'gd_1' });
  Object.assign(entry, { approved_version: 'av_ac2', newest_version: 2 });
  fs.writeFileSync(path.join(w.store, 'index.json'), JSON.stringify(listed));
  return (name, judges, number, run) => {
    const next = { ...w, artifacts: fresh('artifacts'),
      env: { ...w.env, QORY_SESSION: number } };
    fs.cpSync(w.store, next.artifacts, { recursive: true });
    next.inputs = startOf(next);
    const given = JSON.parse(fs.readFileSync(next.inputs, 'utf8'));
    if (fast) given.track = 'fast-track';
    given.qory.workflow = { name, judges };
    given.qory.start_commits[0].commit = git(w.repo, w.env, 'rev-parse', 'HEAD');
    given.qory.branch_base = JSON.parse(fs.readFileSync(w.inputs, 'utf8')).qory.branch_base;
    for (const file of [next.inputs, path.join(w.home, 'inputs.json'),
      path.join(w.bin, 'push-inputs.json')]) {
      fs.writeFileSync(file, JSON.stringify(given));
    }
    return { next, call: session(next, { ...(run ? { run } : {}) }) };
  };
}

// The whole way of a criterion that a member withdrew after its check was locked: the new lock
// leaves its test out, and the developer deletes the file. With the last Tests criterion gone,
// the lock has no check and no step manifest.
for (const [left, gone] of [['one check', ['ac-2']], ['no check', ['ac-1', 'ac-2']]]) {
  test(`on the fast track, the tests of withdrawn criteria go, and the lock has ${left}`, () => {
    // Catches: a withdrawn criterion whose test stays locked, or whose deletion a check refuses.
    const FILES = { 'ac-1': 'tests/lines.check.cjs', 'ac-2': 'tests/header.check.cjs' };
    const ok = (result) => {
      assert.equal(result.status, 0, result.out + result.err);
      return result;
    };
    const w = work({ fast: true });
    fs.copyFileSync(w.inputs, path.join(w.bin, 'push-inputs.json'));
    const first = session(w);
    begin(w, first, 1, { fast: true });
    const items = writeChecks(w, first);
    ok(lockChecks(w, first).locked);
    ok(first('run', 'locked', '--inputs', w.inputs));
    ok(first('step', 'end', 'checks', 'done', '--report', listBoth(w, items), '--pushed',
      'acceptance-lock/main/1'));
    const checked = git(w.repo, w.env, 'rev-parse', 'HEAD');

    const as = withdraw(w, gone);
    const { next, call } = as('write-acceptance-checks', true, '1');
    const { out } = ok(call('changes'));
    for (const line of ['Removed', 'Checks to drop']) {
      assert.ok(out.includes(`${line}: ${gone.join(', ')}.\n`), out);
    }
    ok(call('resume'));
    ok(call('step', 'begin', 'checks', 'write-acceptance-checks', '--inputs', next.inputs,
      path.join(next.artifacts, 'acceptance-criteria/main/v2/acceptance-criteria.json'),
      path.join(next.artifacts, 'proposal/main/v1/proposal.md')));
    const lock = JSON.parse(read(next.artifacts, 'acceptance-lock/main/v1/acceptance-lock.json'));
    const stays = lock.checks.filter((one) => !gone.includes(one.criterion));
    fs.writeFileSync(path.join(next.artifacts, 'acceptance-lock.json'), JSON.stringify({
      criteria: { version: 2 }, start_commit: checked, commit: checked, checks: stays }));
    if (stays.length) {
      // A lock with no check is refused while a live criterion is planned as Tests.
      const draft = path.join(next.artifacts, 'acceptance-lock.json');
      const right = fs.readFileSync(draft, 'utf8');
      fs.writeFileSync(draft, JSON.stringify({ ...JSON.parse(right), checks: [] }));
      const refused = reviewedLock(next, call, draft);
      assert.equal(refused.lines[0], 'Add a check of ac-1 to acceptance-lock.json, then lock ' +
        'again.', refused.out);
      fs.writeFileSync(draft, right);
    }
    const written = report(next, 'acceptance-check-writer-1', writerReport([], []));
    ok(call('scope', 'checks', '--inputs', next.inputs));
    ok(call('freeze', 'checks', '--inputs', next.inputs));
    const locked = reviewedLock(next, call, path.join(next.artifacts, 'acceptance-lock.json'));
    assert.match(ok(locked).lines.at(-1), /Pushed acceptance-lock version 2\./, locked.out);
    const stored = newest(w, 'acceptance-lock', 'acceptance-lock.json');
    assert.deepEqual([stored.checks.length, 'step_manifest' in stored],
      [2 - gone.length, gone.length < 2]);
    ok(call('run', 'locked', '--inputs', next.inputs));
    ok(call('step', 'end', 'checks', 'done', '--report', written, '--pushed',
      'acceptance-lock/main/2'));
    ok(call('lock', '--verify'));
    ok(pushScope(next, call.run, checked));
    assert.deepEqual(ok(call('changes')).lines,
      ['No criterion changed since acceptance-lock version 2.']);

    // implement-fast-track: the point is a fix, and its step ends on the deleted file.
    const point = { id: 'p1', source: 'gd_1', quote: 'Remove its test.', sort: 'criterion-change',
      output: 'acceptance-criteria', change: 'Withdraw the criterion.' };
    version(w.store, 'feedback', 1, 'feedback.json', JSON.stringify({ sources: [{ kind: 'note',
      id: 'gd_1', at: T, by: 'Sam Example', text: 'Remove its test.' }],
    points: gone.map((item, at) => ({ ...point, id: `p${at + 1}`, item })) }));
    const index = JSON.parse(read(w.store, 'index.json'));
    index.artifacts.push({ type: 'feedback', name: 'main', approved_version: null,
      newest_version: 1, versions: [{ id: 'av_f1', number: 1, writer: { kind: 'run',
        run_id: 'run_1' }, at: T, files: [] }] });
    fs.writeFileSync(path.join(w.store, 'index.json'), JSON.stringify(index));
    fs.writeFileSync(path.join(w.bin, 'show.json'), JSON.stringify({ stage: { id: 'st_build' },
      notes: [], run: { number: 2, id: call.run, workflow: 'implement-fast-track' } }));
    const { next: made, call: build } = as('implement-fast-track', false, '2', call.run);
    ok(build('resume'));
    for (const [at, id] of gone.entries()) {
      assert.ok(ok(build('feedback', 'points')).lines
        .includes(`Fix first: p${at + 1}: Withdraw the criterion.`));
      ok(build('step', 'begin', `fix:p${at + 1}`, 'implement-fast-track', '--inputs',
        made.inputs, path.join(made.artifacts, 'feedback/main/v1/feedback.json')));
      git(w.repo, w.env, 'rm', '-q', FILES[id]);
      git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Remove the test');
      // A locked check is no change of the kind, so the skill does "A session with no commit",
      // which ends the step.
      assert.match(build('prove', '--inputs', made.inputs).lines[0],
        /^Commit the change of the fast track: /);
      ok(build('step', 'end', `fix:p${at + 1}`, 'done', '--report', report(made,
        `software-developer-${at + 1}`, `What you read:\n- a\n\nFiles:\n- ${FILES[id]}\n\n` +
        'Checks:\n- run lint: green; record r1; "Ran lint."\n\nChange: The test is gone.\n' +
        'Reply: fixed: The test is gone.\nPages: none\n\nLeft out: none\n\ndone\n'),
      '--attempt', 'software-developer,developer,thinking'));
    }
    assert.equal(qory(made, build, 'artifact', 'pull').status, 0);
    assert.ok(!ok(build('feedback', 'points')).out.includes('Fix first:'));
    ok(build('lock', '--verify'));
    ok(pushScope(made, call.run, checked));
    // The skill ends well on this line of the build report, and on no other of the proof.
    const given = JSON.parse(fs.readFileSync(made.inputs, 'utf8'));
    given.qory.outbox = fresh('outbox');
    for (const file of [made.inputs, path.join(w.home, 'inputs.json')]) {
      fs.writeFileSync(file, JSON.stringify(given));
    }
    fs.writeFileSync(path.join(made.artifacts, '.reports/submission.md'), '# Change the label\n\n' +
      '## Problem\n\nThe test is not needed.\n\n## Change\n\n- The test is gone.\n');
    const built = build('report-build', '--fast', '--inputs', made.inputs);
    assert.match(built.lines[0], /^Commit the change of the fast track: /, built.out + built.err);
    // A file that the work branch did not add stays in the proof.
    git(w.repo, w.env, 'rm', '-q', 'tests/helpers/orders.cjs');
    git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Remove the helper');
    const more = pushScope(made, call.run, checked);
    assert.equal(more.status, 1, more.out);
    assert.ok(more.out.includes('"tests/helpers/orders.cjs"'), more.out);
  });
}

test('on the Standard track, a deliverable deletes the test file of a withdrawn criterion', () => {
  // Catches: a plan row, a scope or a freeze that refuses the deletion, or a file that stays
  // locked in Build.
  const ok = (result) => {
    assert.equal(result.status, 0, result.out + result.err);
    return result;
  };
  const FILE = 'tests/header.check.cjs';
  const w = work();
  const data = JSON.parse(fs.readFileSync(w.inputs, 'utf8'));
  data.qory.branch_base = { commit: w.start,
    tree: git(w.repo, w.env, 'rev-parse', `${w.start}^{tree}`) };
  for (const file of [w.inputs, path.join(w.home, 'inputs.json')]) {
    fs.writeFileSync(file, JSON.stringify(data));
  }
  const first = session(w);
  begin(w, first);
  const items = writeChecks(w, first);
  ok(lockChecks(w, first).locked);
  ok(first('run', 'locked', '--inputs', w.inputs));
  ok(first('step', 'end', 'checks', 'done', '--report', listBoth(w, items), '--pushed',
    'acceptance-lock/main/1'));
  const checked = git(w.repo, w.env, 'rev-parse', 'HEAD');

  // plan-implementation: the row of the withdrawn criterion gives way to one that deletes its
  // test file, in the form that planning-builds states. The branch added both test files.
  assert.equal(git(w.repo, w.env, 'diff', '--name-only', '--no-renames', '--diff-filter=A',
    w.start, 'HEAD'), `${FILE}\ntests/lines.check.cjs`);
  const as = withdraw(w, ['ac-2'], { fast: false });
  const { next: planning, call: plan } = as('plan-implementation', true, '1');
  ok(plan('resume'));
  assert.ok(ok(plan('changes')).lines.includes('Removed: ac-2.'));
  const draft = path.join(planning.artifacts, 'build-plan.md');
  const text = PLAN.replace(/^\| d-2 .*$/m,
    `| d-4 | Delete the test of the header line. | none | ${H} | n/a |`);
  fs.writeFileSync(draft, text);
  const valid = ok(plan('check', 'build-plan', '--inputs', planning.inputs, draft));
  assert.match(valid.err, /; 0 findings\.\n/, valid.out);
  version(w.store, 'build-plan', 2, 'build-plan.md', text);
  listVersion(path.join(w.store, 'index.json'), 'build-plan', 2, plan.run,
    path.join(w.store, 'build-plan/main/v2/build-plan.md'));

  // write-acceptance-checks: the lock drops the check, and the file stays.
  const { next, call } = as('write-acceptance-checks', true, '2');
  assert.ok(ok(call('changes')).lines.includes('Checks to drop: ac-2.'));
  ok(call('resume'));
  ok(call('step', 'begin', 'checks', 'write-acceptance-checks', '--inputs', next.inputs,
    path.join(next.artifacts, 'acceptance-criteria/main/v2/acceptance-criteria.json'),
    path.join(next.artifacts, 'build-plan/main/v2/build-plan.md')));
  const lock = JSON.parse(read(next.artifacts, 'acceptance-lock/main/v1/acceptance-lock.json'));
  fs.writeFileSync(path.join(next.artifacts, 'acceptance-lock.json'), JSON.stringify({
    criteria: { version: 2 }, start_commit: checked, commit: checked,
    checks: lock.checks.filter((one) => one.criterion !== 'ac-2') }));
  const written = report(next, 'acceptance-check-writer-1', writerReport([], []));
  ok(call('scope', 'checks', '--inputs', next.inputs));
  ok(call('freeze', 'checks', '--inputs', next.inputs));
  ok(reviewedLock(next, call, path.join(next.artifacts, 'acceptance-lock.json')));
  ok(call('run', 'locked', '--inputs', next.inputs));
  ok(call('step', 'end', 'checks', 'done', '--report', written, '--pushed',
    'acceptance-lock/main/2'));

  // implement-plan: the developer deletes the file as its step.
  const { next: made, call: build } = as('implement-plan', false, '3');
  ok(build('resume'));
  ok(build('step', 'begin', 'deliverable:d-4', 'implement-plan', '--inputs', made.inputs,
    path.join(made.artifacts, 'build-plan/main/v2/build-plan.md')));
  fs.rmSync(path.join(w.repo, FILE));
  ok(build('scope', 'deliverable:d-4', '--inputs', made.inputs));
  assert.match(ok(build('freeze', 'deliverable:d-4', '--inputs', made.inputs)).lines.at(-1),
    /^Froze deliverable:d-4 as commit /);
  assert.equal(git(w.repo, w.env, 'diff', '--name-status', checked, 'HEAD'), `D\t${FILE}`);
  ok(build('step', 'end', 'deliverable:d-4', 'done', '--report', report(made,
    'software-developer-1', `What you read:\n- a\n\nFiles:\n- ${FILE}\n\nChecks:\n- run lint: ` +
    'not run\n\nChange: The test is gone.\nPages: none\n\nLeft out: none\n\ndone\n'),
  '--attempt', 'software-developer,developer,thinking'));
  ok(build('lock', '--verify'));
  ok(pushScope(made, build.run, checked));
});

test('the test of a withdrawn criterion leaves a file that also has a test that stays', () => {
  // Catches: a file that stays locked with a test of a withdrawn criterion, which the developer
  // may not change.
  const w = work({ fast: true });
  fs.copyFileSync(w.inputs, path.join(w.bin, 'push-inputs.json'));
  const first = session(w);
  begin(w, first, 1, { fast: true });
  const FILE = 'tests/lines.check.cjs';
  const both = `${CHECK_1}module.exports.push(['AC-2: the export starts with a header line', ` +
    "() => {\n  assert.equal(exportOrders([]).split('\\n')[0], 'id');\n}]);\n";
  writeChecks(w, first, { checks: [['ac-1', FILE, both], ['ac-2', FILE, both]] });
  assert.equal(lockChecks(w, first).locked.status, 0);
  const { next, call } = withdraw(w, ['ac-2'])('write-acceptance-checks', true, '1');
  const { lines } = call('changes');
  for (const line of ['Causes of the run: ac-1.',
    `Fix first: Remove only the test of ac-2 from ${FILE}.`, 'Checks to write: ac-1.',
    'Checks to drop: ac-2.']) assert.ok(lines.includes(line), lines.join('\n'));
  assert.equal(call('resume').status, 0);
  const begun = call('step', 'begin', 'checks', 'write-acceptance-checks', '--inputs',
    next.inputs, path.join(next.artifacts,
      'acceptance-criteria/main/v2/acceptance-criteria.json'),
    path.join(next.artifacts, 'proposal/main/v1/proposal.md'));
  assert.equal(begun.status, 0, begun.out);
  writeFile(w, FILE, CHECK_1);
  const scoped = call('scope', 'checks', '--inputs', next.inputs);
  assert.match(scoped.lines.at(-1), /^Passed: /, scoped.out);
});

// A member's pick of Fast for a proposal written for the standard track: the run has the
// track fast-track, an approved proposal with no Fast track line and no build plan. The calls
// before the skill's cases end with no stop, and the run ends passed with nothing pushed.
test('a fast-track run of a standard proposal reaches "No check to write" and ends passed',
  () => {
    const w = work({ fast: true });
    const standard = FAST.replace(/Fast track: [^\n]*/, 'Standard track.');
    for (const root of [w.artifacts, w.store]) {
      fs.writeFileSync(path.join(root, 'proposal/main/v1/proposal.md'), standard);
    }
    const call = session(w);
    const resumed = call('resume');
    assert.equal(resumed.status, 0, resumed.out + resumed.err);
    const changed = call('changes');
    assert.equal(changed.status, 0, changed.out + changed.err);
    assert.equal(changed.lines.at(-1), 'Full run: no acceptance lock counts, so every ' +
      'criterion is new.');
    assert.equal(qory(w, call, 'run', 'verdict', 'passed').status, 0);
    assert.deepEqual(logOf(w).filter((line) => line.startsWith('artifact push')), []);
    assert.equal(logOf(w).at(-1), 'run verdict passed');
  });

// offBase gives the run of w the inputs.json of a later round of write-acceptance-checks: the
// work branch was cut at another commit than the start commit, so the checkout can have
// Build's commits. qory writes the same bytes to the input file and to the harness home.
function offBase(w) {
  const inputs = JSON.parse(fs.readFileSync(w.inputs, 'utf8'));
  inputs.qory.workflow = { name: 'write-acceptance-checks', judges: true };
  inputs.qory.branch_base = { commit: 'b'.repeat(40), tree: 'c'.repeat(40) };
  fs.writeFileSync(w.inputs, JSON.stringify(inputs));
  fs.copyFileSync(w.inputs, path.join(w.home, 'inputs.json'));
}

// storeLedger stores the build ledger with steps, each [id, kind, state] at the start commit of
// w, as the version 1 that resume pulls: a done row has the start commit as its commit.
function storeLedger(w, steps) {
  const rows = steps.map(([id, kind, state]) => ({ id, pass: 1, kind, workflow: 'example',
    inputs: 'a'.repeat(64), state, base: w.start, ...(state === 'done' ? { commit: w.start } : {}),
    attempts: [], replays: 0, started_at: T, ended_at: T }));
  version(w.store, 'build-ledger', 1, 'build-ledger.json', JSON.stringify({ steps: rows,
    escalations: [] }));
  listVersion(path.join(w.store, 'index.json'), 'build-ledger', 1, 'run-0',
    path.join(w.store, 'build-ledger/main/v1/build-ledger.json'));
}

// editLedger changes the newest stored build ledger of w with edit.
function editLedger(w, edit) {
  const listed = path.join(w.store, 'index.json');
  const index = JSON.parse(fs.readFileSync(listed, 'utf8'));
  const stored = index.artifacts.find((one) => one.type === 'build-ledger').versions.at(-1);
  const file = path.join(w.store, 'build-ledger', 'main', `v${stored.number}`,
    'build-ledger.json');
  const ledger = JSON.parse(fs.readFileSync(file, 'utf8'));
  edit(ledger);
  fs.writeFileSync(file, JSON.stringify(ledger));
  stored.files[0].sha256 = sha(JSON.stringify(ledger));
  fs.writeFileSync(listed, JSON.stringify(index));
}

test('off the base with no step of Build in the build ledger, the writer runs each check', () => {
  // Catches: a later attempt whose start commit holds only the changes that a failed step
  // checks left, taken for Build's commits, so that no check fails before the change.
  const w = work();
  offBase(w);
  storeLedger(w, [['plan', 'plan', 'done'], ['checks', 'checks', 'failed']]);
  const call = session(w);
  begin(w, call, 2);
  const items = writeChecks(w, call);
  const writer = report(w, 'acceptance-check-writer-1',
    writerReport(items, ['tests/lines.check.cjs', 'tests/header.check.cjs']));
  assert.equal(call('report', 'acceptance-check-writer', writer).status, 0);
  const { locked } = lockChecks(w, call);
  assert.equal(locked.status, 0, locked.out);
  assert.deepEqual(newest(w, 'acceptance-lock', 'acceptance-lock.json').checks
    .map((one) => [one.criterion, one.not_run, one.failed_with]),
  [['ac-1', undefined, 1], ['ac-2', undefined, 1]]);
});

test('with Build\'s commits in the checkout, the writer runs no check and locks not_run', () => {
  // Catches: a check that runs code of Build's commits before the lock exists, and a lock or a
  // push check that takes only failed_with.
  const step = oneLine(WORKFLOW);
  says(oneLine(section(WORKFLOW, 'The run on the start commit')), 'When the first line of the ' +
    'call is "Run no check on this checkout: Verify runs the locked checks first.", no check ' +
    'ran: go to step 10.');
  const writing = oneLine(section(read(SOFTWARE, 'skills/writing-acceptance-checks/SKILL.md'),
    'When the checkout can have Build\'s commits'));
  says(writing, 'draft its entry with `"not_run": "branch-commits"` in place of `failed_with`');
  says(oneLine(agent('acceptance-check-writer')), '- <ac-N>: <path>; command: <command>; not ' +
    'run: Build\'s commits possible');
  // A later start of the writer is told to run none, once a report shows the stop.
  says(step, 'give each later start of the writer the line "Run no check: the checkout can ' +
    'have Build\'s commits."');
  says(oneLine(agent('acceptance-check-writer')), 'or your start has the line "Run no check: ' +
    'the checkout can have Build\'s commits.", you run no check');
  says(oneLine(CHECKING), 'A missing record and no failure on the start commit are no finding ' +
    'for an entry with `"not_run": "branch-commits"`');
  const w = work();
  offBase(w);
  storeLedger(w, [['plan', 'plan', 'done'], ['deliverable:d-1', 'deliverable', 'done']]);
  const call = session(w);
  begin(w, call);
  const items = [];
  const entries = [];
  for (const [criterion, file, text] of [['ac-1', 'tests/lines.check.cjs', CHECK_1],
    ['ac-2', 'tests/header.check.cjs', CHECK_2]]) {
    writeFile(w, file, text);
    const ran = call('run', 'targeted', file, '--inputs', w.inputs);
    assert.equal(ran.status, 0, ran.out);
    assert.deepEqual(ran.lines, ['Write each check with "not_run": ' +
      '"branch-commits", and run none: Verify runs each check first.', `  The start commit is ` +
      `${w.start.slice(0, 12)}, and the commit where the work branch was cut is bbbbbbbbbbbb: ` +
      'the checkout can have Build\'s commits.', 'Ran no check, so nothing passed or failed.']);
    entries.push({ criterion, path: file, command: `node check-runner.cjs ${file}`,
      not_run: 'branch-commits', observed: 'The reply shows the new hours.' });
    items.push(`- ${criterion}: ${file}; command: node check-runner.cjs ${file}; not run: ` +
      'Build\'s commits possible');
  }
  assert.ok(!fs.existsSync(path.join(w.artifacts, '.reports/runs')), 'a check ran');
  fs.writeFileSync(path.join(w.artifacts, 'acceptance-lock.json'), JSON.stringify({
    criteria: { version: 1 }, start_commit: w.start, commit: w.start, checks: entries },
  null, 2));
  const writer = report(w, 'acceptance-check-writer-1',
    writerReport(items, ['tests/lines.check.cjs', 'tests/header.check.cjs']));
  assert.equal(call('report', 'acceptance-check-writer', writer).status, 0);
  // No check ran, so no check is already met: such an entry does not lock.
  const lockFile = path.join(w.artifacts, 'acceptance-lock.json');
  const asWritten = fs.readFileSync(lockFile, 'utf8');
  const claimed = JSON.parse(asWritten);
  delete claimed.checks[1].not_run;
  claimed.checks[1].already_met = true;
  fs.writeFileSync(lockFile, JSON.stringify(claimed));
  const met = reviewedLock(w, call, lockFile);
  assert.equal(met.status, 0, met.out);
  assert.equal(met.lines[0], 'Set "not_run": "branch-commits" in check 2 of ' +
    'acceptance-lock.json, in place of failed_with.');
  assert.ok(!fs.existsSync(path.join(w.store, 'acceptance-lock')));
  fs.writeFileSync(lockFile, asWritten);
  const { locked } = lockChecks(w, call);
  assert.equal(locked.status, 0, locked.out);
  assert.deepEqual(newest(w, 'acceptance-lock', 'acceptance-lock.json').checks
    .map((one) => [one.criterion, one.not_run, one.failed_with]),
  [['ac-1', 'branch-commits', undefined], ['ac-2', 'branch-commits', undefined]]);
  const ran = call('run', 'locked', '--inputs', w.inputs);
  assert.equal(ran.status, 0, ran.out);
  assert.equal(ran.lines[0], 'Run no check on this checkout: Verify runs the locked checks ' +
    'first.');
  assert.equal(ran.lines.at(-1), 'Ran no check, so nothing passed or failed.');
});

test('with no criterion changed since the lock, the skill ends before any plan stop and pushes nothing', () => {
  const order = oneLine(section(WORKFLOW, 'The order of the run'));
  const first = order.slice(0, order.indexOf(' 2. Read'));
  says(first, '`<skill folder>/checks.cjs changes` once');
  says(first, 'With the line "No criterion changed since", do "No criterion changed", or with ' +
    'a line "Commands to lock again:" too, "Commands to lock again", and run no later step.');
  const none = oneLine(section(WORKFLOW, 'No criterion changed'));
  says(none, 'Read no build plan, run no `step begin`, start no agent, and push nothing.');
  says(none, 'When the run is alone, run `<qory> run verdict passed`, and end with "No ' +
    'criterion changed since acceptance-lock version <N>, so the run changed no plan and ' +
    'wrote no checks."');
  // A lock whose commands the build plan no longer builds is locked again, with no agent.
  const again = oneLine(section(WORKFLOW, 'Commands to lock again'));
  says(again, 'Start no agent and run no `step begin`.');
  says(again, 'Copy `<folder>/acceptance-lock/main/v<N>/acceptance-lock.json` to ' +
    '`<folder>/acceptance-lock.json`');
  says(again, 'Run `lock` as step 8 lists.');
  says(again, 'When the run is alone, run `<qory> run verdict passed`, and end with "No ' +
    'criterion changed. The plan\'s test command changed, so the run locked the checks again ' +
    'with it."');
  says(order, 'Run `<skill folder>/checks.cjs lock <folder>/acceptance-lock.json --inputs ' +
    '<inputs>` from the working folder');
  // The run: the lock is stored, then a newer build plan exists and no criterion changed.
  const w = work();
  const call = session(w);
  begin(w, call);
  writeChecks(w, call);
  assert.equal(lockChecks(w, call).locked.status, 0);
  const plan = path.join(w.artifacts, 'build-plan', 'main');
  fs.mkdirSync(path.join(plan, 'v2'), { recursive: true });
  fs.copyFileSync(path.join(plan, 'v1', 'build-plan.md'), path.join(plan, 'v2', 'build-plan.md'));
  const index = path.join(w.artifacts, 'index.json');
  const listed = JSON.parse(fs.readFileSync(index, 'utf8'));
  const entry = listed.artifacts.find((one) => one.type === 'build-plan');
  entry.versions.push({ ...entry.versions.at(-1), id: 'av_bp2', number: 2 });
  entry.newest_version = 2;
  fs.writeFileSync(index, JSON.stringify(listed));
  const pushes = () => logOf(w).filter((line) => line.startsWith('artifact push')).length;
  const before = pushes();
  const result = call('changes');
  assert.equal(result.status, 0, result.out + result.err);
  assert.deepEqual(result.lines, ['No criterion changed since acceptance-lock version 1.']);
  assert.equal(pushes(), before);
  const record = JSON.parse(fs.readFileSync(path.join(w.repo, '.qory', 'build', 'changes.json'),
    'utf8'));
  assert.equal(record.mode, 'none');
  // An open finding in the run's inputs folder, such as one of Verify, names the
  // check of ac-2, which did not change: the run writes that check again, reviews it, locks it
  // and runs it on the start commit, as in change mode.
  // The writer gets the "Fix first:" line of each blocking finding that names a cause, in one
  // line and cut to 200 characters, as each printed line is; a finding that names no
  // criterion gives none.
  // Catches: a finding that is no longer open, or a non-blocking one, that makes ac-1 a
  // cause, a disputed finding with no mark, and a line of a finding that names only ac-9,
  // which is no cause.
  // As qory writes it: each open finding of a review, with its source, state and replies.
  const finding = (fields) => ({ stage: 'build', source: { kind: 'reviewer',
    name: 'code-reviewer' }, state: 'open', disputed: false, replies: [],
  quote: 'the check', problem: 'It checks nothing.', fix: 'Check the reply.',
  proof: 'failing input: an empty reply.', ...fields });
  const open = putOpen(w.inputs, [finding({ id: 'f7',
    severity: 'blocking', file: 'tests/ac-2.test.js', line: 4,
    point: 'The check of AC-2 passes\nwithout the change.' }), finding({ id: 'f8',
    severity: 'non-blocking', point: 'The page of AC-1 is slow.' }), finding({ id: 'f9',
    severity: 'blocking', point: `AC-2 ${'x'.repeat(600)}` }), finding({ id: 'f10',
    severity: 'blocking', state: 'fixed', point: 'The check of AC-1 is wrong.' }),
  finding({ id: 'f11', severity: 'blocking', disputed: true,
    point: 'The check of AC-2 reads no header.' }), finding({ id: 'f12',
    severity: 'blocking', point: 'AC-9 is not met.' })]);
  try {
    const caused = call('changes');
    assert.equal(caused.status, 0, caused.out + caused.err);
    assert.deepEqual(caused.lines, ['Causes of the run: ac-2.',
      'Fix first: f7 (blocking, from code-reviewer, tests/ac-2.test.js:4): The check of AC-2 ' +
        'passes without the change.',
      `Fix first: f9 (blocking, from code-reviewer): AC-2 ${'x'.repeat(600)}`.slice(0, 197) +
        '...',
      'Fix first: f11 (blocking, from code-reviewer, disputed): The check of AC-2 reads ' +
        'no header.',
      'Checks to write: ac-2.', 'Locked check of ac-2: tests/header.check.cjs',
      'Changes since acceptance-lock version 1: 0 changed, 0 added, 0 removed.']);
    const again = JSON.parse(fs.readFileSync(path.join(w.repo, '.qory', 'build',
      'changes.json'), 'utf8'));
    assert.deepEqual([again.mode, again.caused, again.tests], ['changes', ['ac-2'], ['ac-2']]);
  } finally {
    fs.rmSync(open, { force: true });
  }
  for (const [text, line] of [[skill('writing-acceptance-checks'), 'Either way the ' +
    'blocking finding or the point stays open: Build\'s developer fixes the code for it, and a ' +
    'kept check closes none.'],
  [skill('checking-acceptance-checks'), 'the why holds when the check tests what the ' +
    'criterion asks, and its "Fix first:" line is about the code, or weakens what the ' +
    'criterion asks.'],
  [agent('acceptance-check-writer'), 'A kept check closes no finding and answers no point.']]) {
    says(oneLine(text), line);
  }
  // Build's developer gets each open finding as a fix step, those of Verify included.
  says(oneLine(skill('workflow-implement-plan')), 'each `Fix first` finding, the findings of ' +
    'Verify, and each `open` `Left unfixed` finding that you choose to fix, in the order ' +
    'printed, as the step `fix:<id>`');
});

// afterFeedback returns the lines of changes and the input causes of a later session of w, whose
// first session locked its checks, with documents, each [type, data], as version 1 of its type
// in the store, and with the rows steps, each [id, kind, state], in the build ledger.
function afterFeedback(w, documents, steps = null) {
  for (const [type, data] of documents) {
    version(w.store, type, 1, `${type}.json`, JSON.stringify(data));
    listVersion(path.join(w.store, 'index.json'), type, 1, 'run-0',
      path.join(w.store, type, 'main', 'v1', `${type}.json`));
  }
  if (steps) {
    // The build ledger of the first session is in the store: the rows go after its rows,
    // as the next version.
    const folder = path.join(w.store, 'build-ledger', 'main');
    const number = fs.readdirSync(folder).length;
    const ledger = JSON.parse(read(folder, `v${number}`, 'build-ledger.json'));
    ledger.steps.push(...steps.map(([id, kind, state]) => ({ id, pass: 1, kind,
      workflow: 'example', inputs: 'a'.repeat(64), state, base: w.start,
      ...(state === 'done' ? { commit: w.start } : {}), attempts: [], replays: 0,
      started_at: T, ended_at: T })));
    version(w.store, 'build-ledger', number + 1, 'build-ledger.json', JSON.stringify(ledger));
    listVersion(path.join(w.store, 'index.json'), 'build-ledger', number + 1, 'run-0',
      path.join(folder, `v${number + 1}`, 'build-ledger.json'));
  }
  const next = { ...w, artifacts: fresh('artifacts') };
  fs.cpSync(w.store, next.artifacts, { recursive: true });
  next.inputs = startOf(w);
  const call = session(next);
  const { lines } = call('changes');
  begin(next, call, 2);
  return { lines, next, call, input: JSON.parse(fs.readFileSync(path.join(next.artifacts,
    '.reports', 'rewrites', call.run, '0', 'input.json'), 'utf8')) };
}

test('a pick of the second option of a record of a check is a cause until its fix is built',
  () => {
    // Catches: a member's "It isn't met yet" that reaches no writer, because no criterion
    // changed; a pick that stays a cause after Build built its fix point; and a pick on a
    // record of a kind that is not about a check.
    const kinds = JSON.parse(read(SOFTWARE, 'skills/running-a-software-workflow',
      'change-kinds.json'));
    const core = JSON.parse(read(ROOT, 'modules/core/skills/running-a-workflow',
      'change-records.json'));
    const met = kinds.find((one) => one.kind === 'already_met');
    const at = '2026-11-19T09:00:00Z';
    const words = 'The export starts with a header line';
    const change = 'Write the header line, which the note says is missing.';
    // run returns the lines of changes and the input causes of a later session, after a
    // member answered the record of kind about ac-2 with option, and with the rows steps in
    // the build ledger.
    const run = (kind, option, steps = null, lockFirst = null) => {
      const w = work();
      const first = session(w);
      if (lockFirst) {
        lockFirst(w, first);
      } else {
        begin(w, first);
        listBoth(w, writeChecks(w, first));
        assert.equal(lockChecks(w, first).locked.status, 0);
      }
      const second = kind.second || core.undo;
      const record = { id: 'q1', question: kind.question.replace('<ID>', 'AC-2')
        .replace('<words>', words), about: { type: 'acceptance-criteria', name: 'main',
        item: 'ac-2' }, options: [{ title: 'The check reads the header.',
        explanation: 'The export has one.' }, { ...second }], state: 'answered',
      asked: { run: 1, at: T }, decision: { option: 'The check reads the header.',
        reason: 'The export has one.', changed: kind.kind, run: 1, at: T },
      answer: { option, note: 'The header lacks the date.', by: { name: 'Sam Example' }, at } };
      const feedback = { sources: [{ kind: 'answer', id: 'an_1', at, text: option }],
        points: [{ id: 'p1', source: 'an_1', quote: 'The header lacks the date.', sort: 'fix',
          change }] };
      return afterFeedback(w, [['questions', { questions: [record] }], ['feedback', feedback]],
        steps);
    };
    const none = ['No criterion changed since acceptance-lock version 1.'];
    const picked = run(met, met.second.title);
    assert.deepEqual(picked.lines, ['Causes of the run: ac-2.', `Fix first: p1: ${change}`,
      'Checks to write: ac-2.', 'Locked check of ac-2: tests/header.check.cjs',
      'Changes since acceptance-lock version 1: 0 changed, 0 added, 0 removed.']);
    assert.deepEqual(picked.input, ['ac-2']);
    // The same pick on a check that the lock has as already met: the criterion is a cause,
    // so a lock that keeps the check needs the check review again.
    const lockedMet = run(met, met.second.title, null, metLock);
    assert.deepEqual(lockedMet.input, ['ac-2']);
    const draft = path.join(lockedMet.next.artifacts, 'acceptance-lock.json');
    fs.copyFileSync(path.join(lockedMet.next.artifacts, 'acceptance-lock', 'main', 'v1',
      'acceptance-lock.json'), draft);
    const again = lockedMet.call('lock', draft, '--inputs', lockedMet.next.inputs);
    assert.equal(again.status, 0, again.out);
    assert.equal(again.lines[0],
      'Start check-reviewer on acceptance-lock.json, then lock again.');
    // "Undo this change" of a changed check sends the check back to its writer too.
    assert.deepEqual(run(kinds.find((one) => one.kind === 'check'), core.undo.title).input,
      ['ac-2']);
    // The first option keeps the record, and a criterion met another way is no word on its
    // check: neither is a cause.
    for (const [kind, option] of [[met, 'The check reads the header.'],
      [kinds.find((one) => one.kind === 'criterion'), core.undo.title]]) {
      const kept = run(kind, option);
      assert.deepEqual([kept.lines, kept.input], [none, []]);
    }
    // Build built the fix point: the cause ends.
    const built = run(met, met.second.title, [['fix:p1', 'fix', 'done']]);
    assert.deepEqual([built.lines, built.input], [none, []]);
    const failed = run(met, met.second.title, [['fix:p1', 'fix', 'failed']]);
    assert.deepEqual(failed.input, ['ac-2']);
    says(oneLine(skill('sorting-feedback')), 'For a change of the kind `already_met`, the ' +
      'point builds what the note says is missing from the criterion');
    says(oneLine(section(WORKFLOW, 'A locked check that does not fail')), 'Once the review is ' +
      'clean, keep the check, ask no one, and record it');
  });

test('a point on the file of a locked check is a cause until its fix is built', () => {
  // Catches: a comment on a locked check that starts no writer, so that Build's developer, who
  // may change no locked file, cannot end its step; and a check that the words of a commenter
  // lift.
  const HEADER = 'tests/header.check.cjs';
  // run returns the result of afterFeedback for the comment quote that analyze-feedback sorted
  // into the fix points p1, p2 and so on, with changes. members are changes of the checks of
  // lock 1, and folder the name of another folder of the run.
  const run = (changes, { quote = 'This file contains the version.', steps, members, folder }
  = {}) => {
    const w = work();
    if (folder) {
      const inputs = JSON.parse(fs.readFileSync(w.inputs, 'utf8'));
      inputs.qory.change_requests = [{ collection: 'web', ref: 'main', why: 'source',
        name: folder, folder: `.qory/change-requests/${folder}`, harness_extensions: {} }];
      composed.writeInputs(w.inputs, inputs);
    }
    const first = session(w);
    begin(w, first);
    listBoth(w, writeChecks(w, first));
    assert.equal(lockChecks(w, first).locked.status, 0);
    if (members) {
      const lock = newest(w, 'acceptance-lock', 'acceptance-lock.json');
      restore(w, 1, { ...lock, checks: lock.checks.map((one, at) => ({ ...one,
        ...members[at] })) });
    }
    return afterFeedback(w, [['feedback', { sources: [{ kind: 'comment', id: 'cm_1',
      at: '2026-11-19T09:00:00Z', text: quote }], points: changes.map((change, at) => ({
      id: `p${at + 1}`, source: 'cm_1', quote, sort: 'fix', change })) }]], steps);
  };
  const GROUP = 'app/(group)/[id]/page.check.cjs';
  const change = `The check \`${HEADER}\` no longer contains the version.`;
  const named = run([change]);
  assert.deepEqual(named.lines, ['Causes of the run: ac-2.', `Fix first: p1: ${change}`,
    'Checks to write: ac-2.', 'Locked check of ac-2: tests/header.check.cjs',
    'Changes since acceptance-lock version 1: 0 changed, 0 added, 0 removed.']);
  assert.deepEqual(named.input, ['ac-2']);
  // The tool guard lifts a file only when each of its checks may change.
  const shared = run([`Read the version in ${HEADER}.`], { members: [{ path: HEADER }] });
  assert.deepEqual([shared.lines[0], shared.input],
    ['Causes of the run: ac-1, ac-2.', ['ac-1', 'ac-2']]);
  const group = [{}, { path: GROUP }];
  const web = { folder: 'web', members: [{}, { repository: 'web' }] };
  // Each change that names the file has its line.
  for (const [changes, options] of [
    [[`Change this file: ${HEADER}, and no other.`, `Drop the version (${HEADER}).`,
      `${HEADER}:3 reads the version.`]],
    [[`Drop the version of ${GROUP}.`, `Drop it in [\`${GROUP}\`]`], { members: group }],
    [[`Drop the version of web: ${HEADER}.`, `Change \`web: ${HEADER}\`.`], web],
    [[change], { steps: [['fix:p1', 'fix', 'failed']] }]]) {
    const caused = run(changes, options);
    assert.deepEqual(caused.lines.slice(0, changes.length + 1), ['Causes of the run: ac-2.',
      ...changes.map((one, at) => `Fix first: p${at + 1}: ${one}`)]);
    assert.deepEqual(caused.input, ['ac-2']);
  }
  for (const [changes, options] of [
    [['Drop the version.'], { quote: `${HEADER} contains the version.` }],
    [[`Do what "${HEADER} contains the version" asks.`, `Drop the version of b/${HEADER}.`,
      `Drop the version of ${HEADER}x.`, `Drop the version of ${HEADER}.snap.`,
      'Drop the version of header.check.cjs.']],
    [[`Drop the version of ${GROUP.replace('[id]', 'i')}.`], { members: group }],
    [[`Drop the version of web: ${HEADER}.`], { folder: 'web' }], [[change], web],
    [[change], { steps: [['fix:p1', 'fix', 'done']] }]]) {
    const kept = run(changes, options);
    assert.deepEqual([kept.lines.at(-1), kept.input],
      ['No criterion changed since acceptance-lock version 1.', []], changes[0]);
  }
  // The writer writes the check again, and the run locks it only after the check review.
  const { next, call } = named;
  writeFile(next, HEADER, `${CHECK_2}// again\n`);
  const draft = path.join(next.artifacts, 'acceptance-lock.json');
  fs.copyFileSync(path.join(next.artifacts, 'acceptance-lock/main/v1/acceptance-lock.json'),
    draft);
  assert.equal(call('lock', draft, '--inputs', next.inputs).lines[0],
    'Start check-reviewer on acceptance-lock.json, then lock again.');
  assert.equal(locks(next), 1);
  report(next, 'acceptance-check-writer-1', writerReport([], [HEADER]));
  const { locked } = lockChecks(next, call);
  assert.equal(locked.status, 0, locked.out);
  assert.equal(locks(next), 2, locked.out);
});

test('a comment on a locked check gets a new check in its round, and its step ends', () => {
  // Catches: a break between the steps from the comment to the new lock, such as a change that
  // the check of feedback refuses, or a cause that stays after Build answered the point.
  const w = work();
  const { next, draft } = keptSession(w);
  const at = '2026-11-19T09:00:00Z';
  const notes = [{ id: null, kind: 'answer', stage_id: 'st_1', by: { name: 'Sam Example' },
    note: 'The header test hardcodes the version.', artifact_version_id: null, at }];
  // The push check reads the notes from the folder of the push.
  fs.writeFileSync(path.join(w.store, 'notes.json'), JSON.stringify(notes));
  const sorting = session(next, { spawn: (program, args, options) =>
    (args.join(' ') === 'work-item show' ? { status: 0, stderr: '', stdout: JSON.stringify({
      stage: { id: 'st_1' }, notes }) } : viaSh(program, args, options)) });
  const opened = sorting('feedback', 'open');
  assert.match(opened.lines.at(-1), /^Open feedback: 1 source; /, opened.out);
  const source = JSON.parse(opened.lines[0]);
  // The comment names no file. The triager takes the path from the newest lock.
  says(oneLine(skill('sorting-feedback')), 'For a request about a test, read the `checks` of ' +
    'the newest `acceptance-lock`. When one of them is that test, `change` has its `path` ' +
    'outside double quotes, after `<repository>: ` when it has a `repository`. A request that ' +
    'the test checks less than its criterion asks changes that criterion: sort it as 1 to 3 list.');
  const { path: file } = JSON.parse(fs.readFileSync(draft, 'utf8')).checks
    .find((one) => one.criterion === 'ac-2');
  const change = `The test \`${file}\` no longer contains the version.`;
  const feedback = path.join(next.artifacts, 'feedback.json');
  fs.writeFileSync(feedback, JSON.stringify({ sources: [source], points: [{ id: 'p1',
    source: source.id, quote: source.text, sort: 'fix', change,
    reply: 'The run writes the test again with no version in it.' }] }));
  const checked = sorting('check', 'feedback', '--inputs', next.inputs, feedback);
  assert.match(checked.err, /; 0 findings\.\n/, checked.out);
  const pushed = qory(next, sorting, 'artifact', 'push', 'feedback', feedback);
  assert.equal(pushed.status, 0, pushed.err);
  assert.equal(qory(next, sorting, 'artifact', 'pull').status, 0);
  assert.equal(sorting('feedback', 'points').lines[0], `Fix first: p1: ${change}`);

  // The check writer's session of the same round.
  const call = session(next);
  const { lines } = call('changes');
  assert.deepEqual(lines.slice(0, 3), ['Causes of the run: ac-2.', `Fix first: p1: ${change}`,
    'Checks to write: ac-2.']);
  // The step of the first session is done: it runs again because the causes are in a file.
  const causes = path.join(next.artifacts, '.notes', 'check-causes.txt');
  fs.mkdirSync(path.dirname(causes), { recursive: true });
  fs.writeFileSync(causes, `${lines.slice(0, 2).join('\n')}\n`);
  assert.equal(call('resume').status, 0);
  assert.equal(call('step', 'begin', 'checks', 'write-acceptance-checks', '--inputs',
    next.inputs, path.join(next.artifacts, 'acceptance-criteria/main/v1/acceptance-criteria.json'),
    path.join(next.artifacts, 'build-plan/main/v1/build-plan.md'), causes).lines[0],
  'Run checks as pass 2: start its agent, then run step end.');
  assert.deepEqual(causesOf(next, call), ['ac-2']);
  writeFile(next, file, `${CHECK_2}// again\n`);
  const writer = report(next, 'acceptance-check-writer-1', writerReport([], [file]));
  const { locked } = lockChecks(next, call);
  assert.equal(locked.status, 0, locked.out);
  assert.equal(locks(next), 2, locked.out);
  call('run', 'locked', 'ac-2', '--inputs', next.inputs);
  const ended = call('step', 'end', 'checks', 'done', '--report', writer, '--attempt',
    'acceptance-check-writer,check-writer,thinking', '--pushed', 'acceptance-lock/main/2');
  assert.equal(ended.status, 0, ended.out);

  // Build's developer changes no file.
  const build = session(next);
  assert.equal(qory(next, build, 'artifact', 'pull').status, 0);
  assert.equal(build('resume').status, 0);
  const begun = build('step', 'begin', 'fix:p1', 'implement-plan', '--inputs', next.inputs,
    path.join(next.artifacts, 'feedback/main/v1/feedback.json'));
  assert.match(begun.lines.at(-1), /^Run fix:p1 as pass 1: /, begun.out);
  const fixed = report(next, 'software-developer-1', 'What you read:\n- a\n\nFiles:\n- none\n\n' +
    'Checks:\n- none\n\nReply: fixed: the check was written again\nLeft out: none\n\ndone\n');
  assert.equal(build('freeze', 'fix:p1', '--inputs', next.inputs).status, 0);
  const done = build('step', 'end', 'fix:p1', 'done', '--report', fixed, '--attempt',
    'software-developer,developer,thinking');
  assert.equal(done.status, 0, done.out);
  const after = session(next);
  assert.equal(qory(next, after, 'artifact', 'pull').status, 0);
  assert.deepEqual(after('changes').lines,
    ['No criterion changed since acceptance-lock version 2.']);
  assert.ok(!after('feedback', 'points').out.includes('Fix first:'));
});

test('the round after a step checks that failed with its lock stored does the checks again',
  () => {
    // Catches: a round that ends passed with "No criterion changed" after the round before
    // locked its checks and went round on a review finding left, or on a locked check that
    // still does not fail on the start commit.
    // inWall returns the lines of changes inside the wall of a run whose newest verdict went
    // round with two points.
    const POINTS = { stage: { id: 'st_build' }, verdict: { verdict: 'changes-requested',
      version: { id: 'av_v9' }, points: [
        { text: 'The check of AC-2 reads no header line.', action: 'run_again' },
        { text: 'The run pushed acceptance lock with review findings left.',
          action: 'run_again' }] } };
    // noted is a work item with no verdict and one note of an escalation of Build that a
    // member resolved after the step ended, with change on the note.
    const noted = (change = {}) => ({ stage: { id: 'st_build' }, notes: [{ id: 'es_1',
      kind: 'escalation', stage_id: 'st_build', by: { name: 'Dana' }, note: null,
      resolution: 'accepted', criteria: [], artifact_version_id: null,
      at: '2099-01-01T00:00:00Z', ...change }] });
    // With sorted, analyze-feedback recorded passed in Build after that verdict.
    const SORTED = { stage: { id: 'st_build' }, verdict: { verdict: 'passed', points: null,
      version: { id: 'av_v10' } } };
    const inWall = (next, item = POINTS, sorted = false) => {
      // changes pulls, so the store lists the verdict too.
      const files = [next.artifacts, next.store].map((folder) => path.join(folder, 'index.json'));
      const texts = files.map((file) => fs.readFileSync(file, 'utf8'));
      for (const [at, file] of files.entries()) {
        const index = JSON.parse(texts[at]);
        index.artifacts.push({ type: 'verdict', name: 'main', newest_version: sorted ? 2 : 1,
          approved_version: null,
          versions: [{ id: 'av_v9', number: 1, stage_id: 'st_build' },
            ...(sorted ? [{ id: 'av_v10', number: 2, stage_id: 'st_build',
              writer: { kind: 'run', run_id: 'run_2', workflow: 'analyze-feedback' } }] : [])] });
        fs.writeFileSync(file, JSON.stringify(index));
        if (sorted) {
          const body = path.join(path.dirname(file), 'verdict', 'main', 'v1', 'verdict.json');
          fs.mkdirSync(path.dirname(body), { recursive: true });
          fs.writeFileSync(body, JSON.stringify({ verdict: POINTS.verdict.verdict,
            points: POINTS.verdict.points }));
        }
      }
      const spawn = (program, args, options) => (args.join(' ') === 'work-item show'
        ? { status: 0, stdout: JSON.stringify(item), stderr: '' }
        : viaSh(program, args, options));
      const { lines } = session(next, { walled: () => true, spawn })('changes');
      for (const [at, file] of files.entries()) {
        fs.writeFileSync(file, texts[at]);
        fs.rmSync(path.join(path.dirname(file), 'verdict'), { recursive: true, force: true });
      }
      return lines;
    };
    const round = (state, items = []) => {
      const w = work();
      const first = session(w);
      begin(w, first);
      const kept = listBoth(w, writeChecks(w, first));
      assert.equal(lockChecks(w, first).locked.status, 0);
      first('run', 'locked', '--inputs', w.inputs);
      const ended = first('step', 'end', 'checks', state, '--report', kept,
        ...(state === 'done' ? ['--attempt', 'acceptance-check-writer,check-writer,thinking',
          '--pushed', 'acceptance-lock/main/1'] : []));
      assert.equal(ended.status, 0, ended.out);
      const next = { ...w, artifacts: fresh('artifacts') };
      fs.cpSync(w.store, next.artifacts, { recursive: true });
      next.inputs = startOf(w);
      const call = session(next);
      const lines = call('changes').lines;
      const walled = inWall(next);
      const sorted = inWall(next, SORTED, true);
      const notes = items.map((item) => inWall(next, item));
      const resumed = call('resume');
      assert.equal(resumed.status, 0, resumed.out);
      const begun = call('step', 'begin', 'checks', 'write-acceptance-checks', '--inputs',
        next.inputs, path.join(next.artifacts,
          'acceptance-criteria/main/v1/acceptance-criteria.json'),
        path.join(next.artifacts, 'build-plan/main/v1/build-plan.md'));
      const input = path.join(next.artifacts, '.reports', 'rewrites', call.run, '0',
        'input.json');
      return { lines, walled, sorted, notes, begun, next, call, input: fs.existsSync(input)
        ? JSON.parse(fs.readFileSync(input, 'utf8')) : null };
    };
    // two has two notes of the stage after the step: first, at an earlier time, and last.
    const two = (first, last) => ({ stage: { id: 'st_build' }, notes: [
      { ...noted(last).notes[0], id: 'es_2' },
      { ...noted({ ...first, at: '2098-01-01T00:00:00Z' }).notes[0] }] });
    const failed = round('failed', [noted(), two({}, { resolution: undefined }),
      two({ resolution: undefined }, {}), noted({ resolution: undefined }),
      noted({ stage_id: 'st_verify' }), noted({ at: '2001-01-01T00:00:00Z' }),
      noted({ kind: 'request_changes' }), { stage: { id: 'st_build' }, notes: null }]);
    assert.deepEqual(failed.lines, ['Causes of the run: ac-1, ac-2.',
      'Fix first: The step checks failed after the run stored acceptance-lock version 1: ' +
        'judge each of these checks again.',
      'Checks to write: ac-1, ac-2.', 'Locked check of ac-1: tests/lines.check.cjs',
      'Locked check of ac-2: tests/header.check.cjs',
      'Changes since acceptance-lock version 1: 0 changed, 0 added, 0 removed.']);
    // Inside the wall, each run_again point of the round's verdict is a line too, also one
    // that names no criterion: it is about the checks of the stored lock.
    assert.deepEqual(failed.walled, ['Causes of the run: ac-1, ac-2.',
      'Fix first: The check of AC-2 reads no header line.',
      'Fix first: The run pushed acceptance lock with review findings left.',
      failed.lines[1], ...failed.lines.slice(2)]);
    // A later verdict of analyze-feedback in Build leaves those points.
    assert.deepEqual(failed.sorted, failed.walled);
    // A member accepted the escalation of the failed step: its checks are no cause. A note
    // with no accept, of another stage, from before the step ended or of another kind, and
    // a work item with no notes, leave them causes.
    // The accept counts only as the first escalation that a member resolved after the step:
    // a later accept, of an escalation of another session of the stage, ends no cause.
    for (const lines of failed.notes.slice(0, 2)) {
      assert.deepEqual(lines, ['No criterion changed since acceptance-lock version 1.']);
    }
    assert.equal(failed.notes.length, 8);
    for (const lines of failed.notes.slice(2)) assert.deepEqual(lines, failed.lines);
    // step begin runs the step as a new pass and records both criteria as causes, so the
    // tool guard lifts their checks for the writer.
    assert.equal(failed.begun.lines[0], 'Run checks as pass 2: start its agent, then run step ' +
      'end.', failed.begun.out);
    assert.deepEqual(failed.input, ['ac-1', 'ac-2']);
    // A second call of changes, after step begin, prints the causes again: "No criterion
    // changed" there would end the session passed with the step open.
    assert.deepEqual(failed.call('changes').lines, failed.lines);
    // The writer of that round writes the check of ac-2 again and keeps the other, and the
    // run locks again by itself: no member opens the lock.
    const { next, call } = failed;
    writeFile(next, 'tests/header.check.cjs', `${CHECK_2}// The header line comes first.\n`);
    const draft = JSON.parse(fs.readFileSync(path.join(next.artifacts, 'acceptance-lock',
      'main', 'v1', 'acceptance-lock.json'), 'utf8'));
    delete draft.checks[1].sha256;
    fs.writeFileSync(path.join(next.artifacts, 'acceptance-lock.json'), JSON.stringify(draft));
    clock(next, '2026-11-18T12:00:00Z');
    const again = lockChecks(next, call).locked;
    assert.equal(again.status, 0, again.out);
    assert.equal(again.lines.at(-1),
      'Locked 2 files in acceptance-lock: Pushed acceptance-lock version 2.');
    // No verification is stored: lock 1 is of the round before of the same unfinished Build,
    // the fix of its check is the run's own redo, and no record of it is due.
    // Each call is the first end check of its session: the third failed one would escalate.
    const ending = () => {
      fs.rmSync(path.join(next.artifacts, '.reports', 'end.json'), { force: true });
      return session(next)('end', next.artifacts);
    };
    const changed = () => ending().lines.filter((line) => line.startsWith('Record ') &&
      !line.includes('already'));
    const DUE = ['Record the change of the check of ac-2 in the questions.'];
    assert.deepEqual(changed(), []);
    // A verification that was stored after both locks ran on lock 2: nothing changed since.
    const index = fs.readFileSync(path.join(next.store, 'index.json'), 'utf8');
    const stores = (...args) => {
      fs.writeFileSync(path.join(next.store, 'index.json'), index);
      verify(next, ...args);
    };
    stores('2026-11-18T13:00:00Z');
    assert.deepEqual(changed(), []);
    // A verification of the second of lock 2 counts as stored before it.
    stores('2026-11-18T12:00:00Z');
    assert.deepEqual(changed(), DUE);
    // A verification that was stored between the locks ran on lock 1, as a return from
    // Verify leaves it: the change is one to a check that Verify ran, and its record
    // is due. No lock has an approval, as Qory Apiary serves the index in Build, and the
    // artifact folder is as the pulls of the session left it.
    stores('2026-11-18T11:00:00Z');
    assert.deepEqual(JSON.parse(index).artifacts.find((one) => one.type === 'acceptance-lock')
      .versions.map((one) => one.approvals), [undefined, undefined]);
    assert.deepEqual(changed(), DUE);
    // No write of an agent in the artifact folder ends the record: the end check reads both
    // locks, the verification and index.json from pulls of its call.
    const folder = path.join(next.artifacts, 'acceptance-lock', 'main');
    const lockFile = (number) => path.join(folder, `v${number}`, 'acceptance-lock.json');
    const probes = {
      'an empty folder of a higher version': () => fs.mkdirSync(path.join(folder, 'v3')),
      'a copy of lock 1 as a higher version': () => fs.cpSync(path.join(folder, 'v1'),
        path.join(folder, 'v3'), { recursive: true }),
      'no folder of lock 1': () => fs.rmSync(path.join(folder, 'v1'), { recursive: true }),
      'lock 2 written over lock 1': () => fs.copyFileSync(lockFile(2), lockFile(1)),
      'an empty file of lock 2': () => fs.writeFileSync(lockFile(2), ''),
      'no folder of the lock': () => fs.rmSync(path.join(next.artifacts, 'acceptance-lock'),
        { recursive: true }),
      'an index.json with no verification': () => fs.writeFileSync(
        path.join(next.artifacts, 'index.json'), index),
      'an approval of lock 2 in index.json': () => {
        const file = path.join(next.artifacts, 'index.json');
        const own = JSON.parse(fs.readFileSync(file, 'utf8'));
        own.artifacts.find((one) => one.type === 'acceptance-lock').versions[1].approvals =
          [{ by: null, automatic: true, at: '2026-11-18T12:30:00Z' }];
        fs.writeFileSync(file, JSON.stringify(own));
      },
      'another verification file': () => fs.writeFileSync(path.join(next.artifacts,
        'verification', 'main', 'v1', 'verification.json'), '{"criteria_version":7}'),
    };
    for (const [name, probe] of Object.entries(probes)) {
      probe();
      assert.deepEqual(changed(), DUE, name);
      fs.rmSync(path.join(folder, 'v3'), { recursive: true, force: true });
    }
    // An index.json that cannot be read ends the check with exit 3, before any result.
    fs.writeFileSync(path.join(next.artifacts, 'index.json'), '{');
    const broken = ending();
    assert.equal(broken.status, 3, broken.out);
    assert.ok(broken.out.startsWith('Pull the artifacts again: the index.json of the store ' +
      'cannot be read.'), broken.out);
    fs.writeFileSync(path.join(next.artifacts, 'index.json'), index);
    // A stored version that the pull cannot give is a line of the end check, never "nothing
    // due": here the store lost the file of the verification.
    const lost = path.join(next.store, 'verification', 'main', 'v1', 'verification.json');
    const text = fs.readFileSync(lost, 'utf8');
    fs.writeFileSync(lost, '{}');
    const unread = ending();
    assert.ok(unread.out.includes('Run `qory artifact pull verification --version 1`, then ' +
      'end again.\n  The stored verification.json of verification version 1 differs from ' +
      'index.json.'), unread.out);
    fs.writeFileSync(lost, text);
    // The lock is the one of the criteria version that the verification judged, and a
    // verification of a cancelled run or a withdrawn one counts for nothing.
    stores('2026-11-18T11:00:00Z', { criteria: 2 });
    assert.deepEqual(changed(), []);
    stores('2026-11-18T11:00:00Z', { more: { cancelled: true } });
    assert.deepEqual(changed(), []);
    stores('2026-11-18T11:00:00Z', { more: { withdrawn: true } });
    assert.deepEqual(changed(), []);
    // The newest verification counts: a later one that ran on lock 2 ends the change.
    stores('2026-11-18T11:00:00Z');
    verify(next, '2026-11-18T13:00:00Z', { number: 2 });
    assert.deepEqual(changed(), []);
    fs.writeFileSync(path.join(next.store, 'index.json'), index);
    // A step that ended done leaves nothing to do again: a point that names no criterion is
    // no cause by itself.
    const byFile = { ...POINTS, verdict: { ...POINTS.verdict, points: [
      { text: 'The check `tests/header.check.cjs` reads the clock.', action: 'run_again' }] } };
    const done = round('done', [byFile]);
    assert.deepEqual(done.lines, ['No criterion changed since acceptance-lock version 1.']);
    // A point names a check also by its file.
    assert.deepEqual(done.notes[0].slice(0, 2), ['Causes of the run: ac-2.',
      'Fix first: The check `tests/header.check.cjs` reads the clock.']);
    assert.deepEqual(done.walled, ['Causes of the run: ac-2.',
      'Fix first: The check of AC-2 reads no header line.', 'Checks to write: ac-2.',
    'Locked check of ac-2: tests/header.check.cjs',
      'Changes since acceptance-lock version 1: 0 changed, 0 added, 0 removed.']);
  });

test('changes keeps a comment on ac-2 when a member then changed ac-1 alone', () => {
  // Catches: a comment dropped as if the member's later version had changed its criterion,
  // because a plain pull had not fetched the version before that one.
  const w = work();
  const first = session(w);
  begin(w, first);
  writeChecks(w, first);
  assert.equal(lockChecks(w, first).locked.status, 0);
  const file = path.join(w.store, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  const criteria = index.artifacts.find((one) => one.type === 'acceptance-criteria');
  // Versions 2 and 3 are of a member, one before the comment and one after it.
  for (const [number, at] of [[2, '2026-11-18T11:00:00Z'], [3, '2026-11-18T13:00:00Z']]) {
    version(w.store, 'acceptance-criteria', number, 'acceptance-criteria.json', criteriaJson([
      ['ac-1', `The export has ${number} lines per order.`, 'Tests'], CRITERIA[1]]));
    criteria.versions.push({ id: `av_ac${number}`, number, at, files: [], approvals: [],
      writer: { kind: 'person', name: 'Sam Example' } });
  }
  Object.assign(criteria, { approved_version: 'av_ac3', newest_version: 3 });
  fs.writeFileSync(file, JSON.stringify(index));
  const comment = { kind: 'comment', id: 'cm_0123456789abcdef', at: '2026-11-18T12:00:00Z',
    by: 'Sam Example', text: 'Start with the names.' };
  version(w.store, 'feedback', 1, 'feedback.json', JSON.stringify({ sources: [comment],
    points: [{ id: 'p1', source: comment.id, quote: comment.text, sort: 'fix',
      output: 'acceptance-criteria', item: 'ac-2', change: 'Name the header line.' }] }));
  listVersion(file, 'feedback', 1, 'run-0',
    path.join(w.store, 'feedback', 'main', 'v1', 'feedback.json'));
  // The next session has the newest version of each type, as its first pull gives them.
  const next = { ...w, artifacts: fresh('artifacts') };
  next.inputs = startOf(w);
  const call = session(next);
  assert.equal(qory(next, call, 'artifact', 'pull').status, 0);
  assert.ok(!fs.existsSync(path.join(next.artifacts, 'acceptance-criteria', 'main', 'v2')));
  const ran = call('changes');
  assert.equal(ran.status, 0, ran.out + ran.err);
  assert.ok(ran.lines.includes('Feedback changes: ac-2.'), ran.out);
});

// ---- A check file that two criteria share --------------------------------------------------

const { sharedText } = require(path.join(SOFTWARE,
  'skills/running-a-software-workflow/lib/own-tests.cjs'));
// SHARED is a check file with the tests of ac-1 and ac-2, a helper and a constant.
const SHARED_HEAD = `'use strict';
const assert = require('node:assert');
const { exportOrders } = require('../src/orders.cjs');
const { orders } = require('./helpers/orders.cjs');
const HEADER = 'id';
const tests = [];
const test = (name, check) => tests.push([name, check]);
function firstLine(list) {
  return exportOrders(list).split('\\n')[0];
}
`;
const SHARED_1 = `// Each order has a line.
test('AC-1: the export has one line per order', () => {
  assert.equal(exportOrders(orders()).split('\\n').length, 3);
});
`;
const SHARED_2 = `test('AC-2: the export starts with a header line', () => {
  assert.equal(firstLine([]), HEADER);
});
`;
const SHARED_END = 'module.exports = tests;\n';
const SHARED = `${SHARED_HEAD}\n${SHARED_1}\n${SHARED_2}\n${SHARED_END}`;
// The same file after a change of the tests of ac-1 alone, which also adds one.
const ONE_CHANGED = SHARED
  .replace("length, 3);\n});\n", `filter(Boolean).length, 3);
});

test('AC-1: the export of no order has no line', () => {
  assert.equal(exportOrders([]).split('\\n').length, 1);
});
`);

test('the text of a check file tells whether the tests of one criterion are the same', () => {
  const same = (before, after, id = 'ac-2') => {
    const [old, now] = [sharedText(before, id), sharedText(after, id)];
    return old !== null && old === now;
  };
  assert.notEqual(ONE_CHANGED, SHARED);
  assert.ok(same(SHARED, ONE_CHANGED));
  assert.ok(!same(SHARED, ONE_CHANGED, 'ac-1'));
  // A plain number after the test of ac-1 is its own time-out.
  const closed = (end) => SHARED.replace('length, 3);\n});', `length, 3);\n${end}`);
  for (const end of ['}, 5000);', '}, 20_000)']) assert.ok(same(SHARED, closed(end)), end);
  for (const end of ['}, limit);', '}, 5000); go();', '}, 5000 + go());']) {
    assert.ok(!same(SHARED, closed(end)), end);
  }
  // The dangerous direction: the title and the test of ac-2 can stay the same while what the
  // test checks changes. Each change of shared code counts, and so does each doubt.
  const changed = (from, to) => {
    assert.ok(ONE_CHANGED.includes(from), from);
    return ONE_CHANGED.replace(from, to);
  };
  for (const [name, after] of Object.entries({
    'the test itself': changed('firstLine([]), HEADER', 'firstLine([]), "id"'),
    'its title': changed('starts with a header line', 'has a header line'),
    'a constant': changed("HEADER = 'id'", "HEADER = ''"),
    'a helper': changed("return exportOrders(list).split('\\n')[0];", "return 'id';"),
    'an import': changed('../src/orders.cjs', './helpers/fake-orders.cjs'),
    'a comment that can be a directive': changed('// Each order has a line.',
      '// @vitest-environment jsdom'),
    'a set-up block': changed('// Each order', 'before(() => {\n  reset();\n});\n// Each order'),
    'no test of ac-2 left': changed(SHARED_2, ''),
    'a second test of ac-2': changed(SHARED_2, SHARED_2 + SHARED_2),
    'a test with no id': changed(SHARED_2, `${SHARED_2}test('more', () => {\n  go();\n});\n`),
    'only the test of ac-1 runs': changed("test('AC-1: the export of no",
      "test.only('AC-1: the export of no"),
    'a test of both criteria': changed('the export of no order has no line',
      'as AC-2, the export of no order has no line'),
    'a test of ac-1 on one line': changed(SHARED_2,
      `${SHARED_2}test('AC-1: one', () => go());\n`),
    'more code after the test of ac-1': changed('length, 3);\n});',
      'length, 3);\n}); globalThis.total = () => 5;'),
    'a mock of a module in the test of ac-1': changed('  assert.equal(exportOrders([])',
      "  vi.mock('../src/orders.cjs');\n  assert.equal(exportOrders([])"),
    'a value with the id of ac-1': changed("const HEADER = 'id'",
      "const LIMITS = ['AC-1: 4'];\nconst HEADER = 'id'"),
  })) assert.ok(!same(SHARED, after), name);
  // A step of another criterion inside the test of ac-2, or inside a helper, is no test of it.
  const step = (words) => SHARED.replace('  assert.equal(firstLine([]), HEADER);\n',
    `  step('AC-1: open', () => {\n    ${words};\n  });\n  assert.equal(firstLine([]), HEADER);\n`);
  assert.ok(!same(step('open(1)'), step('open(2)')));
  const inHelper = (words) => SHARED.replace("  return exportOrders(list)",
    `  step('AC-1: open', () => {\n    ${words};\n  });\n  return exportOrders(list)`);
  assert.ok(!same(inHelper('open(1)'), inHelper('open(2)')));
  // A file whose tests have no criterion id in the title tells nothing, even when equal.
  assert.equal(sharedText(SHARED.replaceAll('AC-', 'case '), 'ac-2'), null);
  // The rule is on the title alone, so it holds for a tool of another language.
  const go = (body) => `package shop\n\nfunc TestExport(t *testing.T) {
\tt.Run("AC-1: one line per order", func(t *testing.T) {\n\t\t${body}\n\t})
\tt.Run("AC-2: a header line", func(t *testing.T) {\n\t\theader(t)\n\t})\n}\n`;
  assert.ok(same(go('lines(t, 3)'), go('lines(t, 2)')));
  assert.ok(!same(go('lines(t, 3)'), go('lines(t, 2)').replace('header(t)', 'any(t)')));
  const ruby = (body) => `describe "The export" do\n  it "AC-1: one line per order" do
    ${body}\n  end\n\n  it "AC-2: a header line" do\n    header\n  end\nend\n`;
  assert.ok(same(ruby('lines 3'), ruby('lines 2')));
  // A test that its tool names by a function name has no title to go by.
  const python = (body) => `def test_ac_1_lines():\n    ${body}\n\ndef test_ac_2_header():
    header()\n`;
  assert.ok(!same(python('lines(3)'), python('lines(2)')));
});

// sharing locks checks, as writeChecks takes them, in a work of given, and returns round, a
// function of the files that a later lock changes.
function sharing(checks, given) {
  const w = work(given);
  const first = session(w);
  begin(w, first);
  const kept = report(w, 'acceptance-check-writer-1',
    writerReport(writeChecks(w, first, { checks }), [...new Set(checks.map((one) => one[1]))]));
  assert.equal(lockChecks(w, first).locked.status, 0);
  first('run', 'locked', '--inputs', w.inputs);
  assert.equal(first('step', 'end', 'checks', 'failed', '--report', kept).status, 0);
  const base = git(w.repo, w.env, 'rev-parse', 'HEAD');
  // The checks find the commits of the check writer by the message that freeze writes.
  assert.equal(git(w.repo, w.env, 'log', '-1', '--format=%s'), 'checks');
  const stored = fs.readFileSync(path.join(w.store, 'index.json'), 'utf8');
  // round writes the files of changes over those of lock 1, locks them again after Verify ran
  // lock 1, and returns the ids that check questions and end ask a record for. frozen are
  // files that an earlier session of the round committed. With result, each check of lock 2
  // has it in place of failed_with.
  return (changes, { frozen = {}, qory: more = {}, result = null } = {}) => {
    git(w.repo, w.env, 'checkout', '-q', '--detach', base);
    fs.rmSync(path.join(w.store, 'acceptance-lock', 'main', 'v2'),
      { recursive: true, force: true });
    fs.writeFileSync(path.join(w.store, 'index.json'), stored);
    // Build's own commit, between the two locks.
    const commit = (files, message) => {
      for (const [name, text] of Object.entries(files)) writeFile(w, name, text);
      git(w.repo, w.env, 'add', '-A');
      git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty',
        '-m', message);
    };
    commit({ 'src/orders.cjs': `${ORDERS}// ${Object.keys(changes)}\n` }, 'd-1: Write lines');
    if (Object.keys(frozen).length) commit(frozen, 'checks');
    commit(changes, 'checks');
    const lock = JSON.parse(read(w.store, 'acceptance-lock/main/v1/acceptance-lock.json'));
    lock.commit = git(w.repo, w.env, 'rev-parse', 'HEAD');
    for (const check of lock.checks) {
      check.sha256 = sha(read(w.repo, check.path));
      if (result) {
        delete check.failed_with;
        Object.assign(check, result);
      }
    }
    const text = path.join(fresh('lock'), 'acceptance-lock.json');
    fs.writeFileSync(text, JSON.stringify(lock));
    version(w.store, 'acceptance-lock', 2, 'acceptance-lock.json', JSON.stringify(lock));
    clock(w, '2026-11-18T12:00:00Z');
    listVersion(path.join(w.store, 'index.json'), 'acceptance-lock', 2, 'run-0', text);
    verify(w, '2026-11-18T11:00:00Z');
    const next = { ...w, artifacts: fresh('artifacts'), inputs: path.join(fresh('in'),
      'inputs.json') };
    const inputs = JSON.parse(fs.readFileSync(w.inputs, 'utf8'));
    fs.writeFileSync(next.inputs, JSON.stringify({ ...inputs,
      qory: { ...inputs.qory, ...more, run_id: 'run-0' } }));
    const call = session(next);
    assert.equal(qory(next, call, 'artifact', 'pull').status, 0);
    const draft = path.join(next.artifacts, 'questions.json');
    fs.writeFileSync(draft, JSON.stringify({ questions: [] }));
    const idsOf = (result) => [...result.out.matchAll(
      /^Record the change of the check of (ac-[0-9]+) in the questions\.$/gm)].map((one) => one[1]);
    const checked = call('check', 'questions', draft);
    assert.equal(checked.status, 0, checked.out);
    const ids = idsOf(checked);
    // The end check gives the same findings, and the last line of check counts them.
    assert.deepEqual(idsOf(call('end', next.artifacts)), ids);
    assert.match(checked.err, new RegExp(`; ${ids.length} findings?\\.\\n$`));
    return ids;
  };
}

test('a change of the tests of ac-1 in a shared file needs no record for ac-2', () => {
  // Catches: a question that tells a member of a changed check of ac-2 that nobody changed, a
  // changed check with no record, and a finding that only the end check gives, after the
  // verdict.
  const file = 'tests/lines.check.cjs';
  const round = sharing([['ac-1', file, SHARED], ['ac-2', file, SHARED]],
    { plan: PLAN.replaceAll(H, L) });
  assert.deepEqual(round({ [file]: ONE_CHANGED }), ['ac-1']);
  // The same change of the file with a change of what its tests share, in the file, in a
  // helper and in a fixture, which an earlier session of the round may have committed.
  const all = ['ac-1', 'ac-2'];
  assert.deepEqual(round({ [file]: ONE_CHANGED.replace("HEADER = 'id'", "HEADER = ''") }), all);
  assert.deepEqual(round({ [file]: ONE_CHANGED,
    'tests/helpers/orders.cjs': `${HELPER}// Two orders.\n` }), all);
  assert.deepEqual(round({ [file]: ONE_CHANGED }, { frozen: { 'data/orders.json': '[]\n' } }), all);
  // A file whose tests have no title with an id.
  assert.deepEqual(round({ [file]: ONE_CHANGED.replaceAll('AC-', 'Case ') }), all);
});

test('a check with only another result needs a record when a file beside it changed', () => {
  // Catches: a record of a change that nobody made, and a changed helper of a check that ran
  // nowhere, which no person sees.
  const file = 'tests/lines.check.cjs';
  const round = sharing([['ac-1', file, SHARED], ['ac-2', file, SHARED]],
    { plan: PLAN.replaceAll(H, L) });
  const result = { not_run: 'branch-commits' };
  assert.deepEqual(round({}, { result }), []);
  assert.deepEqual(round({ 'tests/helpers/orders.cjs': `${HELPER}// Two orders.\n` },
    { result }), ['ac-1', 'ac-2']);
});

// GROUPED is a check file with a header comment that names both criteria and a describe for
// each, and FOOTER the check file of ac-3 beside it.
const GROUPED = `// The export of the order list: one line per order in format 2.5.2 (AC-1), and a header
// line (AC-2).
const assert = require('node:assert');
const { exportOrders } = require('../src/orders.cjs');
const tests = [];
const describe = (name, group) => group();
const it = (name, check) => tests.push([name, check]);

describe("AC-1: the export has one line per order", () => {
  it("AC-1: writes format 2.5.2", () => {
    assert.equal(exportOrders([]).split('\\n')[1], '2.5.2');
  });
});

describe("AC-2: the export starts with a header line", () => {
  it("AC-2: names the id", () => {
    assert.equal(exportOrders([]).split('\\n')[0], 'id');
  });
});

module.exports = tests;
`;
const FOOTER = `const assert = require('node:assert');
const { exportOrders } = require('../src/orders.cjs');
module.exports = [['AC-3: the export ends with a footer line', () => {
  assert.equal(exportOrders([]).split('\\n').at(-1), 'end');
}]];
`;
// grouped locks the checks of ac-1 and ac-2 in file with text, and that of ac-3 in FOOTER_FILE.
const FOOTER_FILE = 'tests/footer.check.cjs';
const grouped = (file, text = GROUPED) => sharing([['ac-3', FOOTER_FILE, FOOTER],
  ['ac-1', file, text], ['ac-2', file, text]], {
  criteria: criteriaJson([...CRITERIA, ['ac-3', 'The export ends with a footer line.', 'Tests']]),
  plan: PLAN.replaceAll(H, L).replace('| d-3 |', '| d-4 | End the export with a footer line. | ' +
    `AC-3, "The export ends with a footer line" | \`src/orders.cjs\`, \`${FOOTER_FILE}\` | ` +
    `\`${FOOTER_FILE}\` |\n| d-3 |`) });
const FOOTER_NEXT = FOOTER.replace("'end'", "'the end'");

test('another check file that changed counts only when the shared file names it', () => {
  // Catches: a record asked for ac-2 because the check of ac-3 beside its file changed too, and
  // no record when the shared file takes code from that check.
  const file = 'tests/lines.check.cjs';
  const next = GROUPED.replaceAll('format 2.5.2"', 'format 2.5.3"').replace("'2.5.2'", "'2.5.3'");
  assert.notEqual(next, GROUPED);
  const round = grouped(file);
  assert.deepEqual(round({ [file]: next, [FOOTER_FILE]: FOOTER_NEXT }), ['ac-3', 'ac-1']);
  // A changed file beside them that is no check counts, as before.
  assert.deepEqual(round({ [file]: next, 'tests/rows.cjs': 'module.exports = 1;\n' }),
    ['ac-1', 'ac-2']);
  // So does the header comment on a machine with no parser packages: no proof, so it asks.
  assert.deepEqual(round({ [file]: next.replace('format 2.5.2 (', 'format 2.5.3 (') }),
    ['ac-1', 'ac-2']);
  // The shared file takes code from the other check.
  const uses = (text) => text.replace('const tests', "require('./footer.check.cjs');\nconst tests");
  assert.deepEqual(grouped(file, uses(GROUPED))({ [file]: uses(next),
    [FOOTER_FILE]: FOOTER_NEXT }), ['ac-3', 'ac-1', 'ac-2']);
});

const PARSERS = process.env.PROOF_TEST_PARSERS || '/opt/qory/parsers/node_modules';
const NO_PARSERS = fs.existsSync(path.join(PARSERS, 'typescript', 'package.json')) ? false
  : 'the parsers are not installed';

test('a changed comment of the header needs no record for ac-2, and a directive does',
  { skip: NO_PARSERS }, () => {
    // Catches: a record asked for ac-2 because the header comment names both criteria, and no
    // record for a comment that the test tool reads.
    const file = 'tests/lines.check.cjs';
    const packages = { qory: { parsers_path: PARSERS } };
    const next = GROUPED.replaceAll('2.5.2', '2.5.3');
    const round = grouped(file);
    assert.deepEqual(round({ [file]: next, [FOOTER_FILE]: FOOTER_NEXT }, packages),
      ['ac-3', 'ac-1']);
    const all = ['ac-1', 'ac-2'];
    for (const line of ['// @vitest-environment jsdom', '/** @jest-environment jsdom */',
      '// @ts-nocheck']) {
      assert.deepEqual(round({ [file]: `${line}\n${next}` }, packages), all, line);
    }
    // Code beside the comment, and a rest that does not parse.
    assert.deepEqual(round({ [file]: next.replace('const tests = []', 'const tests = [1]') },
      packages), all);
    assert.deepEqual(round({ [file]: next.replace('const tests = []', 'const tests = [') },
      packages), all);
  });

// CLEAN is a report of check-reviewer with no finding, and wrongCheck one with a blocking
// finding on quote.
const CLEAN = JSON.stringify({ reviewer: 'check-reviewer', findings: [] });
const wrongCheck = (quote) => JSON.stringify({ reviewer: 'check-reviewer', findings: [{
  severity: 'blocking', quote, problem: 'The check asserts nothing of the header.',
  fix: 'Assert the header line.', proof: 'failing input: an export with no header line ' +
    'passes the check.', point: 'The check of ac-2 does not test its criterion.' }] });

test('a kept check of a cause needs a review of the session, and its finding stays open', () => {
  // Catches: a kept check of a cause that no reviewer judged, a review of an earlier session
  // that counts for it, and a kept check that closes the finding that made it a candidate.
  const w = work();
  const first = session(w);
  begin(w, first);
  listBoth(w, writeChecks(w, first));
  assert.equal(lockChecks(w, first).locked.status, 0);
  const earlier = reviewFile(w, first).file;
  assert.equal(fs.readFileSync(earlier, 'utf8'), CLEAN);
  // A later session of write-acceptance-checks, with the clean review of the first session
  // in its artifact folder. A finding of Verify, which qory writes beside inputs.json, names
  // ac-2: "AC-2 is not met" is about the code, and the check of ac-2 is right.
  const next = { ...w, artifacts: fresh('artifacts') };
  fs.cpSync(w.store, next.artifacts, { recursive: true });
  fs.cpSync(path.join(w.artifacts, '.step-reports'), path.join(next.artifacts, '.step-reports'),
    { recursive: true });
  next.inputs = startOf(w);
  const finding = { id: 'f7', stage: 'verify', severity: 'blocking', state: 'open',
    source: { kind: 'reviewer', name: 'acceptance-verifier' }, disputed: false, replies: [],
    quote: 'the export', point: 'AC-2 is not met.', problem: 'The export has no header line.',
    fix: 'Write the header line.', proof: 'failing input: an export of 1 order.' };
  const open = putOpen(next.inputs, [finding]);
  try {
    const call = session(next);
    begin(next, call, 2);
    // step begin records ac-2 as a cause of the run, and changes lists it as a check to write.
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(next.artifacts, '.reports',
      'rewrites', call.run, '0', 'input.json'), 'utf8')), ['ac-2']);
    const line = 'Fix first: f7 (blocking, from acceptance-verifier): AC-2 is not met.';
    assert.deepEqual(call('changes').lines, ['Causes of the run: ac-2.', line,
      'Checks to write: ac-2.', 'Locked check of ac-2: tests/header.check.cjs',
      'Changes since acceptance-lock version 1: 0 changed, 0 added, 0 removed.']);
    // The writer keeps the check of ac-2, and its report passes with the kept form.
    const kept = report(next, 'acceptance-check-writer-1', 'What you read:\n- a\n\nFiles:\n' +
      '- acceptance-lock.json\n\nChecks:\n- ac-2: kept: the check asserts the header line, and ' +
      'the finding is about the export\n\ndone\n');
    assert.equal(call('report', 'acceptance-check-writer', kept).status, 0);
    const draft = path.join(next.artifacts, 'acceptance-lock.json');
    fs.copyFileSync(path.join(next.artifacts, 'acceptance-lock', 'main', 'v1',
      'acceptance-lock.json'), draft);
    // lock asks for the review of this session: the report of the first session, of the same
    // draft, is at another path.
    const lock = () => call('lock', draft, '--inputs', next.inputs);
    const asked = lock();
    assert.equal(asked.status, 0, asked.out);
    assert.equal(asked.lines[0], 'Start check-reviewer on acceptance-lock.json, then lock ' +
      'again.');
    const judged = path.join(next.artifacts,
      /The report of this file is (\S+)\./.exec(asked.out)[1]);
    assert.notEqual(path.basename(judged), path.basename(earlier));
    assert.ok(fs.existsSync(path.join(path.dirname(judged), path.basename(earlier))));
    // A why that does not hold sends the check back to the writer.
    fs.writeFileSync(judged, wrongCheck('ac-2: kept: the check asserts the header line'));
    assert.equal(lock().lines[0], 'Fix the blocking findings on acceptance-lock.json, then ' +
      'start check-reviewer again.');
    // A why that holds: lock goes on with the check of ac-2 as lock 1 has it, and the finding
    // stays open for Build's developer. lock stores version 2 here also with no finding: the
    // session has other start artifacts than the one that stored lock 1.
    fs.writeFileSync(judged, CLEAN);
    const stays = lock();
    assert.equal(stays.status, 0, stays.out);
    const shaOf = (number) => JSON.parse(read(w.store, `acceptance-lock/main/v${number}`,
      'acceptance-lock.json')).checks.find((one) => one.criterion === 'ac-2').sha256;
    assert.equal(shaOf(locks(w)), shaOf(1));
    assert.deepEqual(JSON.parse(fs.readFileSync(open, 'utf8')).findings, [finding]);
    // work-item show prints a work item in the stage of the finding.
    fs.writeFileSync(path.join(w.bin, 'show.json'), JSON.stringify({ stage: { id: 'verify' } }));
    const left = call('findings', 'open', open);
    fs.rmSync(path.join(w.bin, 'show.json'));
    assert.equal(left.status, 0, left.out);
    assert.ok(left.lines.includes(line), left.out);
    // The next session has the finding still open, and needs a review of that session: the
    // clean report of this one is at another path.
    const later = session(next);
    begin(next, later, 3);
    const again = later('lock', draft, '--inputs', next.inputs);
    assert.equal(again.lines[0], 'Start check-reviewer on acceptance-lock.json, then lock ' +
      'again.', again.out);
    assert.notEqual(path.join(next.artifacts,
      /The report of this file is (\S+)\./.exec(again.out)[1]), judged);
  } finally {
    fs.rmSync(open, { force: true });
  }
  for (const [text, said] of [[skill('writing-acceptance-checks'), 'Either way the ' +
    'blocking finding or the point stays open: Build\'s developer fixes the code for it, and a ' +
    'kept check closes none.'],
  [skill('checking-acceptance-checks'), 'the why holds when the check tests what the ' +
    'criterion asks, and its "Fix first:" line is about the code, or weakens what the ' +
    'criterion asks.'],
  [skill('checking-acceptance-checks'), 'Each finding below marked `writer`, `no direction` ' +
    'and `break` makes the writer write the check again.'],
  [skill('checking-acceptance-checks'), 'A why that does not hold is such a finding'],
  [agent('acceptance-check-writer'), 'A kept check closes no finding and answers no point.']]) {
    says(oneLine(text), said);
  }
  // Build's developer gets each open finding as a fix step, those of Verify included.
  says(oneLine(skill('workflow-implement-plan')), 'each `Fix first` finding, the findings of ' +
    'Verify, and each `open` `Left unfixed` finding that you choose to fix, in the order ' +
    'printed, as the step `fix:<id>`');
});

test('a claim that the start commit meets a criterion needs a review before the step ends', () => {
  // Catches: a kept check that the run takes on the writer's word, with the review from
  // before the run on the start commit.
  const GREEN = `'use strict';\nconst assert = require('node:assert');\n` +
    "module.exports = [['AC-2: the export starts with a header line', () => {\n" +
    '  assert.ok(true);\n}]];\n';
  const w = work();
  const call = session(w);
  begin(w, call);
  writeChecks(w, call, { checks: [['ac-1', 'tests/lines.check.cjs', CHECK_1]] });
  writeFile(w, 'tests/header.check.cjs', GREEN);
  listBoth(w);
  const file = path.join(w.artifacts, 'acceptance-lock.json');
  const draft = JSON.parse(fs.readFileSync(file, 'utf8'));
  draft.checks.push({ criterion: 'ac-2', path: 'tests/header.check.cjs',
    command: 'node check-runner.cjs tests/header.check.cjs', failed_with: 1,
      observed: 'The reply shows the new hours.' });
  fs.writeFileSync(file, JSON.stringify(draft));
  assert.equal(lockChecks(w, call).locked.status, 0);
  // The review of the draft is clean, and the step could end.
  const before = reviewFile(w, call);
  assert.deepEqual(before.lines.filter((line) => /^(?:Start|Fix) /.test(line)), []);
  // The check of ac-2 is green in both runs on the start commit: run locked records ac-2.
  for (const ids of [[], ['ac-2']]) call('run', 'locked', ...ids, '--inputs', w.inputs);
  const records = path.join(w.artifacts, '.reports', 'rewrites', call.run, '0');
  for (const name of ['run-locked-1.json', 'run-locked-2.json']) {
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(records, name), 'utf8')), ['ac-2']);
  }
  // The writer keeps the check and claims that the start commit meets ac-2.
  const kept = report(w, 'acceptance-check-writer-2', 'What you read:\n- a\n\nFiles:\n' +
    '- acceptance-lock.json\n\nChecks:\n- ac-2: kept: the start commit already meets ac-2: the ' +
    'export writes the header line\n\ndone\n');
  assert.equal(call('report', 'acceptance-check-writer', kept).status, 0);
  // The draft has the same bytes, and the review of it from before the run does not count.
  call('run', 'locked', 'ac-1', '--inputs', w.inputs);
  const end = () => call('step', 'end', 'checks', 'done', '--report', kept, '--pushed',
    'acceptance-lock/main/1');
  const asked = reviewFile(w, call);
  assert.notEqual(asked.file, before.file);
  assert.equal(asked.lines[0], 'Start check-reviewer on acceptance-lock.json, then run step ' +
    'end checks done again.');
  assert.equal(end().status, 0);
  // A wrong claim holds the step, and goes back to the writer.
  fs.writeFileSync(asked.file, wrongCheck('kept: the start commit already meets ac-2'));
  assert.equal(reviewFile(w, call).lines[0], 'Fix the blocking findings on ' +
    'acceptance-lock.json, then start check-reviewer again.');
  assert.equal(end().status, 0);
  // A claim that holds: the step ends, and no question is due.
  fs.writeFileSync(asked.file, CLEAN);
  const ended = end();
  assert.equal(ended.status, 0, ended.out);
  assert.ok(!fs.existsSync(path.join(w.artifacts, '.reports', 'questions')));
  says(oneLine(QUESTION), 'For a check that the writer\'s report lists as `- <id>: kept: the ' +
    'start commit already meets <id>: <what it checked>`, do step 6 of "The order of the run".');
  // The writer may keep such a check where the line asks to write it again.
  says(oneLine(skill('writing-acceptance-checks')), 'When the line says that the check did ' +
    'not fail on the start commit, and the code of the start commit already does what the ' +
    'criterion asks, keep the check and list the claim.');
});

// GREEN_CHECK is a check of ac-2 that is green on any commit, with value in its assert.
const GREEN_CHECK = (value) => `'use strict';\nconst assert = require('node:assert');\n` +
  "module.exports = [['AC-2: the export starts with a header line', () => {\n" +
  `  assert.ok(${value});\n}]];\n`;
// CLAIM is the text of a report of the writer that keeps the check of ac-2 with the claim.
const CLAIM = 'What you read:\n- a\n\nFiles:\n- acceptance-lock.json\n\nChecks:\n' +
  '- ac-2: kept: the start commit already meets ac-2: the export writes the header line\n\n' +
  'done\n';

// greenLock locks, in the session call of w, the right check of ac-1 and a check of ac-2 that
// is green on the start commit, with a failed_with that no run gave it.
function greenLock(w, call) {
  begin(w, call);
  writeChecks(w, call, { checks: [['ac-1', 'tests/lines.check.cjs', CHECK_1]] });
  writeFile(w, 'tests/header.check.cjs', GREEN_CHECK(1));
  listBoth(w);
  const file = path.join(w.artifacts, 'acceptance-lock.json');
  const draft = JSON.parse(fs.readFileSync(file, 'utf8'));
  draft.checks.push({ criterion: 'ac-2', path: 'tests/header.check.cjs',
    command: 'node check-runner.cjs tests/header.check.cjs', failed_with: 1,
      observed: 'The reply shows the new hours.' });
  fs.writeFileSync(file, JSON.stringify(draft));
  assert.equal(lockChecks(w, call).locked.status, 0);
  return file;
}

// claimHeld checks that the claim of the report kept needs a new review in the session call:
// step end prints another path than reviewed, the path of the last clean report, and exits
// with 1 until the report at the new path is clean. number is the lock version to end with.
// The done row then has ac-2 as already met, and the end check asks for its record, whatever
// text, the report of the writer, says about the check.
function claimHeld(w, call, reviewed, number, text = CLAIM) {
  const kept = report(w, 'acceptance-check-writer-9', text);
  assert.equal(call('report', 'acceptance-check-writer', kept).status, 0);
  call('run', 'locked', 'ac-1', '--inputs', w.inputs);
  const end = () => call('step', 'end', 'checks', 'done', '--report', kept, '--pushed',
    `acceptance-lock/main/${number}`);
  const asked = reviewFile(w, call);
  assert.notEqual(asked.file, reviewed);
  assert.equal(asked.lines[0], 'Start check-reviewer on acceptance-lock.json, then run step ' +
    'end checks done again.');
  assert.equal(end().status, 0);
  fs.mkdirSync(path.dirname(asked.file), { recursive: true });
  fs.writeFileSync(asked.file, wrongCheck('kept: the start commit already meets ac-2'));
  assert.equal(end().status, 0);
  fs.writeFileSync(asked.file, CLEAN);
  const ended = end();
  assert.equal(ended.status, 0, ended.out);
  assert.deepEqual([ledgerRow(w).lock, ledgerRow(w).already_met], [number, ['ac-2']]);
  assert.deepEqual(due(w, call), ['Record that ac-2 was already met in the questions.']);
}

// metDraft writes, in the session call of w, the right check of ac-1 and a check of ac-2 that
// passes on the start commit, or text, with the entry "already_met": true and no failed_with
// in the draft of the lock, then runs scope and freeze. It returns the draft's path.
function metDraft(w, call, text = GREEN_CHECK(1), given = {}) {
  begin(w, call, 1, given);
  writeChecks(w, call, { checks: [['ac-1', 'tests/lines.check.cjs', CHECK_1]] });
  writeFile(w, 'tests/header.check.cjs', text);
  listBoth(w);
  const file = path.join(w.artifacts, 'acceptance-lock.json');
  const draft = JSON.parse(fs.readFileSync(file, 'utf8'));
  draft.checks.push({ criterion: 'ac-2', path: 'tests/header.check.cjs',
    command: 'node check-runner.cjs tests/header.check.cjs', already_met: true,
      observed: 'The reply shows the new hours.' });
  fs.writeFileSync(file, JSON.stringify(draft));
  scoped(call('scope', 'checks', '--inputs', w.inputs), false);
  const frozen = call('freeze', 'checks', '--inputs', w.inputs);
  const commit = /^Froze checks as commit ([0-9a-f]{40}): /.exec(frozen.lines.at(-1));
  assert.ok(commit, frozen.out);
  fs.writeFileSync(file, JSON.stringify({ ...draft, commit: commit[1] }, null, 2));
  return file;
}

// causesOf returns the criteria of the records of the causes of the session call in w.
// metLock locks, in the session call of w, the draft of metDraft with a clean check review.
function metLock(w, call) {
  assert.equal(reviewedLock(w, call, metDraft(w, call)).status, 0);
}

// ledgerRow returns the newest row checks of the build ledger of the session of w.
function ledgerRow(w) {
  return JSON.parse(fs.readFileSync(path.join(w.artifacts, '.reports', 'build-ledger.json'),
    'utf8')).steps.findLast((one) => one.id === 'checks');
}

// due returns the first line of each finding of the end check of the session call of w that
// asks for a record of a change.
function due(w, call) {
  return call('end', w.artifacts).lines.filter((line) => line.startsWith('Record '));
}

function causesOf(w, call) {
  const folder = path.join(w.artifacts, '.reports', 'rewrites', call.run, '0');
  return [...new Set(fs.readdirSync(folder).flatMap((name) =>
    JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'))))].sort();
}

test('a new check that passes on the start commit locks only with its review', () => {
  // Catches: a question to a member about a criterion that the start commit already meets and
  // that no lock has a check of; a check locked as already met before the check reviewer
  // judged it; and a criterion already met that the end check does not ask the record of.
  const w = work();
  const call = session(w);
  const file = metDraft(w, call);
  const lock = () => call('lock', file, '--inputs', w.inputs);
  const stored = path.join(w.store, 'acceptance-lock');
  // The draft has a new check, so lock asks for the check review first.
  const asked = lock();
  assert.equal(asked.lines[0], 'Start check-reviewer on acceptance-lock.json, then lock again.');
  const judged = path.join(w.artifacts, /The report of this file is (\S+)\./.exec(asked.out)[1]);
  fs.mkdirSync(path.dirname(judged), { recursive: true });
  // The reviewer rejects the claim, which is the member "already_met" of the draft: no lock.
  fs.writeFileSync(judged, wrongCheck('the start commit does not meet ac-2'));
  const rejected = lock();
  assert.equal(rejected.status, 0, rejected.out);
  assert.ok(!fs.existsSync(stored));
  // The review of a draft with failed_with is at another path: it does not count for the
  // claim.
  const plain = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete plain.checks[1].already_met;
  plain.checks[1].failed_with = 1;
  fs.writeFileSync(file, JSON.stringify(plain));
  const other = /The report of this file is (\S+)\./.exec(lock().out)[1];
  assert.notEqual(path.join(w.artifacts, other), judged);
  plain.checks[1].already_met = true;
  delete plain.checks[1].failed_with;
  fs.writeFileSync(file, JSON.stringify(plain));
  // With a clean review, the run locks the check. No report has to say a word about it.
  fs.writeFileSync(judged, CLEAN);
  const locked = lock();
  assert.equal(locked.status, 0, locked.out);
  assert.equal(newest(w, 'acceptance-lock', 'acceptance-lock.json').checks[1].already_met, true);
  for (const name of ['met', 'relocks']) {
    assert.ok(!fs.existsSync(path.join(w.artifacts, '.reports', name)));
  }
  const report = path.join(w.artifacts, '.reports', 'acceptance-check-writer-1.md');
  const end = () => call('step', 'end', 'checks', 'done', '--report', report, '--attempt',
    'acceptance-check-writer,check-writer,thinking', '--pushed', 'acceptance-lock/main/1');
  // The step does not end before the checks ran on the start commit.
  const early = end();
  assert.equal(early.status, 1, early.out);
  assert.deepEqual(early.lines.slice(0, 2), ['Run the locked checks on the start commit, then ' +
    'end the step again.', '  No run locked has a result of the check of ' +
    'ac-1 in acceptance-lock version 1 on the start commit.']);
  // No write of an agent in the artifact folder ends the need for the result: an empty
  // folder of a higher version, an approval of lock 1 in index.json, and no lock folder.
  const folder = path.join(w.artifacts, 'acceptance-lock', 'main');
  const listed = path.join(w.artifacts, 'index.json');
  const probes = {
    'an empty folder of a higher version': () => fs.mkdirSync(path.join(folder, 'v2')),
    'an approval of lock 1': () => {
      const index = JSON.parse(fs.readFileSync(listed, 'utf8'));
      index.artifacts.find((one) => one.type === 'acceptance-lock').versions[0].approvals =
        [{ by: null, automatic: true, at: '2026-11-18T11:00:00Z' }];
      fs.writeFileSync(listed, JSON.stringify(index));
    },
    'an index.json with no lock': () => fs.writeFileSync(listed, '{"artifacts":[]}'),
    'no folder of the lock': () => fs.rmSync(path.join(w.artifacts, 'acceptance-lock'),
      { recursive: true }),
  };
  for (const [name, probe] of Object.entries(probes)) {
    probe();
    const probed = end();
    assert.equal(probed.status, 1, name);
    assert.deepEqual(probed.lines.slice(0, 2), early.lines.slice(0, 2), name);
    assert.equal(ledgerRow(w).state, 'running', name);
    fs.rmSync(path.join(folder, 'v2'), { recursive: true, force: true });
  }
  // On the start commit, the check passes as the lock has it: it is no cause of the run.
  const before = causesOf(w, call);
  const ran = call('run', 'locked', '--inputs', w.inputs);
  assert.ok(ran.lines.includes('Keep the check of ac-2: it passed, and it is locked as already ' +
    'met on the start commit.'), ran.out);
  assert.match(ran.lines.at(-1), /: 1 green, 1 red\.$/);
  assert.deepEqual(causesOf(w, call), before);
  // The done row has the lock that counts and the criterion that is already met, and the end
  // check asks for its record.
  const ended = end();
  assert.equal(ended.status, 0, ended.out);
  const row = ledgerRow(w);
  assert.deepEqual([row.state, row.lock, row.already_met], ['done', 1, ['ac-2']]);
  assert.deepEqual(due(w, call), ['Record that ac-2 was already met in the questions.']);
});

test('a later session has the result of a kept check, and runs the check of a cause again',
  () => {
    // Catches: a session of a later round that must run each kept check again to end its
    // step, or that loses the criteria already met; and a check of a cause of the run that
    // ends the step with the result of an earlier round.
    const doneMet = (w, first) => {
      metLock(w, first);
      first('run', 'locked', '--inputs', w.inputs);
      const writer = path.join(w.artifacts, '.reports', 'acceptance-check-writer-1.md');
      assert.equal(first('step', 'end', 'checks', 'done', '--report', writer, '--attempt',
        'acceptance-check-writer,check-writer,thinking', '--pushed', 'acceptance-lock/main/1')
        .status, 0);
    };
    const finding = { id: 'f7', stage: 'verify', severity: 'blocking', state: 'open',
      source: { kind: 'reviewer', name: 'acceptance-verifier' }, disputed: false, replies: [],
      quote: 'the export', point: 'AC-2 is not met.', problem: 'The export has no header.',
      fix: 'Write the header line.', proof: 'failing input: an export of 1 order.' };
    // later ends the step checks of a session after a new build plan, which keeps each check
    // of lock 1 under the new command and runs no locked check, with findings as the open
    // findings of the round.
    // With accept, the step of the first session failed after its lock, a member accepted
    // its escalation, as the work item's note states, and, with accept.verified, Verify then
    // ran on lock 1 and stored its verification.
    const failedMet = (w, first) => {
      metLock(w, first);
      first('run', 'locked', '--inputs', w.inputs);
      assert.equal(first('step', 'end', 'checks', 'failed', '--report',
        path.join(w.artifacts, '.reports', 'acceptance-check-writer-1.md')).status, 0);
    };
    const item = { stage: { id: 'st_build' }, notes: [{ id: 'es_1', kind: 'escalation',
      stage_id: 'st_build', by: { name: 'Dana' }, note: null, resolution: 'accepted',
      criteria: [], artifact_version_id: null, at: '2099-01-01T00:00:00Z' }] };
    const spawn = (program, args, options) => (args.join(' ') === 'work-item show'
      ? { status: 0, stdout: JSON.stringify(item), stderr: '' }
      : viaSh(program, args, options));
    // With rowLock, the stored build ledger has that number as the lock of its done row
    // checks. With built, the commands stay, the criteria have version 2 with the same words,
    // and the work branch was cut at another commit: true has a step of Build in the ledger,
    // so the checkout can have Build's commits, and false has none.
    const later = (findings, changed = false, accept = null, rowLock = null, built = null) => {
      const made = relocked({ lockFirst: accept ? failedMet : doneMet,
        criteria2: built !== null, text: built !== null ? `${PLAN}\n` : PLAN.replace(
          '| targeted | `node check-runner.cjs` |', '| targeted | `node ./check-runner.cjs` |') });
      const { w, next } = made;
      if (accept && accept.verified) verify(w, '2026-11-18T11:00:00Z');
      clock(w, '2026-11-18T12:00:00Z');
      const call = accept ? session(next, { walled: () => true, spawn }) : made.call;
      const open = putOpen(next.inputs, findings);
      if (rowLock !== null) {
        editLedger(w, ({ steps }) => {
          const row = steps.findLast((one) => one.id === 'checks' && one.state === 'done');
          assert.equal(row.lock, 1);
          row.lock = rowLock;
        });
      }
      if (built !== null) offBase(next);
      if (built) {
        editLedger(w, ({ steps }) => steps.push({ id: 'deliverable:d-1', pass: 1,
          kind: 'deliverable', workflow: 'example', inputs: 'a'.repeat(64), state: 'done',
          base: w.start, commit: w.start, attempts: [], replays: 0, started_at: T,
          ended_at: T }));
      }
      try {
        assert.equal(call('resume').status, 0);
        const begun = call('step', 'begin', 'checks', 'write-acceptance-checks', '--inputs',
          next.inputs, path.join(next.artifacts,
            'acceptance-criteria/main/v1/acceptance-criteria.json'),
          path.join(next.artifacts, 'build-plan/main/v2/build-plan.md'));
        assert.equal(begun.lines[0], 'Run checks as pass 2: start its agent, then run step ' +
          'end.', begun.out);
        const draft = path.join(next.artifacts, 'acceptance-lock.json');
        fs.copyFileSync(path.join(next.artifacts, 'acceptance-lock', 'main', 'v1',
          'acceptance-lock.json'), draft);
        if (built !== null) {
          const doc = JSON.parse(fs.readFileSync(draft, 'utf8'));
          doc.criteria.version = 2;
          fs.writeFileSync(draft, JSON.stringify(doc));
        }
        const locked = reviewedLock(next, call, draft);
        assert.equal(locked.status, 0, locked.out);
        const kept = report(next, 'acceptance-check-writer-1', 'What you read:\n- a\n\n' +
          'Files:\n- acceptance-lock.json\n\nChecks:\n- ac-1: tests/lines.check.cjs; kept ' +
          'from acceptance-lock version 1\n- ac-2: tests/header.check.cjs; kept from ' +
          'acceptance-lock version 1\n\ndone\n');
        assert.equal(call('report', 'acceptance-check-writer', kept).status, 0);
        if (changed) {
          // The stored lock 1 gets other bytes for the check of ac-1, so that lock 2 does
          // not keep it. The artifact folder keeps a lock 1 that lock 2 keeps, as an agent
          // could write it: the step reads the stored one.
          const old = JSON.parse(fs.readFileSync(path.join(w.store, 'acceptance-lock', 'main',
            'v1', 'acceptance-lock.json'), 'utf8'));
          if (changed === 'refused') delete old.step_manifest;
          else old.checks[0].sha256 = 'a'.repeat(64);
          restore(w, 1, old);
        }
        const end = () => call('step', 'end', 'checks', 'done', '--report', kept,
          '--attempt', 'acceptance-check-writer,check-writer,thinking', '--pushed',
          'acceptance-lock/main/2');
        // The new folder has no report of the check review of the lock yet, unless lock asked
        // for it.
        const first = end();
        const asked = /The report of this file is (\S+)\./.exec(first.out);
        if (asked) {
          fs.mkdirSync(path.dirname(path.join(next.artifacts, asked[1])), { recursive: true });
          fs.writeFileSync(path.join(next.artifacts, asked[1]), CLEAN);
        }
        const ended = asked ? end() : first;
        return { next, ended, ran: built === null ? null
          : call('run', 'locked', 'ac-1', 'ac-2', '--inputs', next.inputs) };
      } finally {
        fs.rmSync(open, { force: true });
      }
    };
    const carried = later([]);
    assert.equal(carried.ended.status, 0, carried.ended.out);
    const row = ledgerRow(carried.next);
    assert.deepEqual([row.state, row.lock, row.already_met], ['done', 2, ['ac-2']]);
    // A check that lock 2 does not keep from lock 1 has no result of the first session.
    const other = later([], true);
    assert.equal(other.ended.status, 1, other.ended.out);
    assert.ok(other.ended.out.includes('No run locked has a result of the ' +
      'check of ac-1 in acceptance-lock version 2 on the start commit.'), other.ended.out);
    // A stored lock 1 that the schema of its type refuses holds no check, though its checks
    // are the ones that lock 2 keeps: each check needs a result.
    const refused = later([], 'refused');
    assert.equal(refused.ended.status, 1, refused.ended.out);
    assert.ok(refused.ended.out.includes('No run locked has a result of the check of ac-1 in ' +
      'acceptance-lock version 2 on the start commit.'), refused.ended.out);
    // A done row whose lock index.json does not list holds no check: each check needs a
    // result, and the step can still end with one.
    const unlisted = later([], false, null, 7);
    assert.equal(unlisted.ended.status, 1, unlisted.ended.out);
    assert.ok(unlisted.ended.out.includes('Run the locked checks on the start commit, then ' +
      'end the step again.\n  No run locked has a result of the check of ac-1 in ' +
      'acceptance-lock version 2 on the start commit.'), unlisted.ended.out);
    // A member accepted the escalation of the failed step that stored lock 1, and Verify ran
    // on that lock: the checks that lock 2 keeps from it need no result, and none is
    // recorded as already met. With no verification, the step does not end.
    const taken = later([], false, { verified: true });
    assert.equal(taken.ended.status, 0, taken.ended.out);
    const after = ledgerRow(taken.next);
    assert.deepEqual([after.state, after.lock, after.already_met], ['done', 2, []]);
    const open = later([], false, { verified: false });
    assert.equal(open.ended.status, 1, open.ended.out);
    assert.ok(open.ended.out.includes('Run the locked checks on the start commit'),
      open.ended.out);
    // A finding after the accept names ac-2: its check is a cause again and needs a result.
    const named = later([finding], false, { verified: true });
    assert.equal(named.ended.status, 1, named.ended.out);
    assert.ok(named.ended.out.includes('has a result of the check of ac-2 in'),
      named.ended.out);
    // A finding names ac-2: the step does not end before its check ran in this session.
    const caused = later([finding]);
    assert.equal(caused.ended.status, 1, caused.ended.out);
    assert.ok(caused.ended.out.includes('Run the locked checks on the start commit, then end ' +
      'the step again.\n  No run locked has a result of the check of ac-2 in ' +
      'acceptance-lock version 2 on the start commit.'), caused.ended.out);
    // Where run locked runs no check, the result of lock 1 counts for a kept check of a cause:
    // ac-1 has failed_with, and ac-2 is already met.
    const both = [{ ...finding, id: 'f6', point: 'AC-1 is not met.' }, finding];
    const none = 'Run no check on this checkout: Verify runs the locked checks first.';
    const off = later(both, false, null, null, true);
    assert.equal(off.ran.lines[0], none);
    assert.equal(off.ended.status, 0, off.ended.out);
    const kept = ledgerRow(off.next);
    assert.deepEqual([kept.state, kept.lock, kept.already_met], ['done', 2, ['ac-2']]);
    const seen = later(both, false, { verified: true }, null, true);
    assert.equal(seen.ended.status, 0, seen.ended.out);
    // There, a check that lock 2 does not keep, and one with no earlier result, still need one.
    // So does the check of a cause where run locked runs the checks.
    for (const [made, runs] of [[later(both, true, null, null, true), false],
      [later(both, false, { verified: false }, null, true), false],
      [later(both, false, null, null, false), true]]) {
      assert.equal(made.ended.status, 1, made.ended.out);
      assert.ok(made.ended.out.includes('No run locked has a result of the check of ac-1 in ' +
        'acceptance-lock version 2 on the start commit.'), made.ended.out);
      assert.equal(made.ran.lines[0] !== none, runs, made.ran.out);
    }
  });

test('step end checks done counts only a result of the lock that counts, on its commit', () => {
  // Catches: a result of run locked for another lock version, whose command can differ, or
  // on another commit, whose files can differ, that ends the step as the result of this lock.
  const w = work();
  const call = session(w);
  metLock(w, call);
  call('run', 'locked', '--inputs', w.inputs);
  const folder = path.join(w.artifacts, '.reports', 'runs');
  const files = fs.readdirSync(folder).filter((name) => name.endsWith('.json'))
    .map((name) => path.join(folder, name))
    .filter((file) => /"kind": ?"locked"/.test(fs.readFileSync(file, 'utf8')));
  const texts = files.map((file) => fs.readFileSync(file, 'utf8'));
  assert.ok(files.length > 0);
  const end = () => call('step', 'end', 'checks', 'done', '--report',
    path.join(w.artifacts, '.reports', 'acceptance-check-writer-1.md'), '--attempt',
    'acceptance-check-writer,check-writer,thinking', '--pushed', 'acceptance-lock/main/1');
  for (const change of [{ lock: 9 }, { commit: 'b'.repeat(40) }]) {
    files.forEach((file, at) => fs.writeFileSync(file,
      JSON.stringify({ ...JSON.parse(texts[at]), ...change })));
    const ended = end();
    assert.equal(ended.status, 1, ended.out);
    assert.ok(ended.out.includes('Run the locked checks on the start commit, then end the ' +
      'step again.'), ended.out);
  }
  files.forEach((file, at) => fs.writeFileSync(file, texts[at]));
  assert.equal(end().status, 0);
});

test('a check locked as already met that fails on the start commit goes back to its writer',
  () => {
    // Catches: a claim on a check that fails, which Build would then make pass.
    const w = work();
    const call = session(w);
    const file = metDraft(w, call, CHECK_2);
    assert.equal(reviewedLock(w, call, file).status, 0);
    const ran = call('run', 'locked', '--inputs', w.inputs);
    const line = ran.lines.find((one) => one.includes('ac-2'));
    assert.equal(line, 'Write the check of ac-2 again: it is locked as already met and did ' +
      'not pass on the start commit.', ran.out);
    assert.ok(!ran.out.includes('Fix the code until'), ran.out);
    assert.ok(!ran.lines.some((one) => one.includes('ac-1')), ran.out);
    assert.ok(causesOf(w, call).includes('ac-2'));
    assert.ok(!causesOf(w, call).includes('ac-1'));
    // The step does not end done with a check that is locked as already met and failed.
    const ended = call('step', 'end', 'checks', 'done', '--report',
      path.join(w.artifacts, '.reports', 'acceptance-check-writer-1.md'), '--pushed',
      'acceptance-lock/main/1');
    assert.equal(ended.status, 1, ended.out);
    assert.ok(ended.out.includes('Write the check of ac-2 again, then end the step again.\n' +
      '  It is locked as already met, and it did not pass in its last run on the start ' +
      'commit.'), ended.out);
  });

test('a locked check that failed becomes already met only with its review', () => {
  // Catches: a draft that keeps the bytes of a locked check under a new command and swaps its
  // failed_with for "already_met": true, which no review would stand behind.
  const { next } = relocked({ lockFirst: greenLock, text: PLAN.replace(
    '| targeted | `node check-runner.cjs` |', '| targeted | `node ./check-runner.cjs` |') });
  const draft = path.join(next.artifacts, 'acceptance-lock.json');
  const data = JSON.parse(fs.readFileSync(path.join(next.artifacts, 'acceptance-lock', 'main',
    'v1', 'acceptance-lock.json'), 'utf8'));
  delete data.checks[1].failed_with;
  data.checks[1].already_met = true;
  fs.writeFileSync(draft, JSON.stringify(data));
  const lock = () => session(next, { firstLine: () => {} })('lock', draft, '--inputs',
    next.inputs);
  // The review comes first, though each check keeps its bytes.
  const asked = lock();
  assert.equal(asked.status, 0, asked.out);
  assert.equal(asked.lines[0], 'Start check-reviewer on acceptance-lock.json, then lock again.');
  assert.equal(locks(next), 1);
  const judged = path.join(next.artifacts,
    /The report of this file is (\S+)\./.exec(asked.out)[1]);
  fs.mkdirSync(path.dirname(judged), { recursive: true });
  fs.writeFileSync(judged, CLEAN);
  // With the review, the run locks it.
  const locked = lock();
  assert.equal(locked.status, 0, locked.out);
  assert.equal(locks(next), 2);
  assert.equal(newest(next, 'acceptance-lock', 'acceptance-lock.json').checks[1].already_met,
    true);
});

test('a check locked as already met keeps its form under a new command while it passes', () => {
  // Catches: a kept check that is already met and that a new test command sends to a review
  // or to its writer though it still passes, and one that no longer passes and stays locked.
  const again = (command) => {
    const { w, next } = relocked({ lockFirst: metLock, text: PLAN.replace(
      '| targeted | `node check-runner.cjs` |', `| targeted | \`${command}\` |`) });
    const draft = path.join(next.artifacts, 'acceptance-lock.json');
    fs.copyFileSync(path.join(next.artifacts, 'acceptance-lock', 'main', 'v1',
      'acceptance-lock.json'), draft);
    return { w, locked: session(next, { firstLine: () => {} })('lock', draft, '--inputs',
      next.inputs) };
  };
  // The check still passes with the new command: the run locks again, with no claim in this
  // session and no review, and the check stays already met.
  const kept = again('node ./check-runner.cjs');
  assert.equal(kept.locked.status, 0, kept.locked.out);
  assert.equal(locks(kept.w), 2);
  assert.equal(newest(kept.w, 'acceptance-lock', 'acceptance-lock.json').checks[1].already_met,
    true);
  // With QUIET no check passes: the check goes back to its writer.
  const failed = again(QUIET);
  assert.equal(failed.locked.status, 0, failed.locked.out);
  assert.equal(failed.locked.lines[0], 'Write the check of ac-2 again: its locked check did ' +
    'not pass with the build plan\'s new command.');
  assert.equal(locks(failed.w), 1);
});

test('a check written again and then kept with a claim needs a new review', () => {
  // Catches: a claim on a criterion that the session already has as a cause, which ends the
  // step with the review of the check that the writer wrote again.
  const w = work();
  const call = session(w);
  const file = greenLock(w, call);
  for (const ids of [[], ['ac-2']]) call('run', 'locked', ...ids, '--inputs', w.inputs);
  // The writer writes the check again: another check that is green on the start commit.
  writeFile(w, 'tests/header.check.cjs', GREEN_CHECK(2));
  const again = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete again.checks[1].sha256;
  fs.writeFileSync(file, JSON.stringify(again));
  const { file: reviewed } = reviewFile(w, call);
  fs.mkdirSync(path.dirname(reviewed), { recursive: true });
  fs.writeFileSync(reviewed, CLEAN);
  assert.equal(lockChecks(w, call).locked.status, 0);
  // A run that fails right changes no path: the check of ac-1 is red with a failed test.
  call('run', 'locked', 'ac-1', '--inputs', w.inputs);
  assert.equal(reviewFile(w, call).file, reviewed);
  // Both runs of the new check are green too, and the writer keeps it with the claim.
  for (const ids of [['ac-2'], ['ac-2']]) {
    const ran = call('run', 'locked', ...ids, '--inputs', w.inputs);
    assert.match(ran.lines.at(-1), /: 0 failed a test, as a new check must, and 1 did not\.$/);
  }
  claimHeld(w, call, reviewed, 2);
});

test('a locked check that passes on the start commit is already met, whatever its report says',
  () => {
    // Catches: a criterion already met that passes with no record because the writer words
    // the claim another way, gives another why, or has the claim only in an older report.
    const item = (rest) => CLAIM.replace(/- ac-2: kept: [^\n]*/, `- ac-2: ${rest}`);
    for (const text of [
      item('kept: the code of the start commit already does what ac-2 asks: it writes the header'),
      item('kept: the check reads the header line, which the export already writes'),
      item('tests/header.check.cjs; kept from acceptance-lock version 1')]) {
      const w = work();
      const call = session(w);
      greenLock(w, call);
      const { file: reviewed } = reviewFile(w, call);
      report(w, 'acceptance-check-writer-8', CLAIM);
      for (const ids of [['ac-2'], ['ac-2']]) {
        const ran = call('run', 'locked', ...ids, '--inputs', w.inputs);
        assert.match(ran.lines.at(-1), /: 0 failed a test, as a new check must, and 1 did not\.$/);
      }
      claimHeld(w, call, reviewed, 1, text);
    }
  });

test('a kept check of a cause that is then green twice needs a new review of the claim', () => {
  // Catches: a claim that the start commit meets the criterion that a finding of Verify says
  // is not met, which ends the step with the review of the kept check.
  const w = work();
  greenLock(w, session(w));
  const next = { ...w, artifacts: fresh('artifacts') };
  fs.cpSync(w.store, next.artifacts, { recursive: true });
  next.inputs = startOf(w);
  const finding = { id: 'f7', stage: 'verify', severity: 'blocking', state: 'open',
    source: { kind: 'reviewer', name: 'acceptance-verifier' }, disputed: false, replies: [],
    quote: 'the export', point: 'AC-2 is not met.', problem: 'The export has no header line.',
    fix: 'Write the header line.', proof: 'failing input: an export of 1 order.' };
  putOpen(next.inputs, [finding]);
  const call = session(next);
  begin(next, call, 2);
  // The writer keeps the check of ac-2 with a why, the review of it is clean, and lock passes.
  const draft = path.join(next.artifacts, 'acceptance-lock.json');
  fs.copyFileSync(path.join(next.artifacts, 'acceptance-lock', 'main', 'v1',
    'acceptance-lock.json'), draft);
  const lock = () => call('lock', draft, '--inputs', next.inputs);
  const judged = path.join(next.artifacts,
    /The report of this file is (\S+)\./.exec(lock().out)[1]);
  fs.mkdirSync(path.dirname(judged), { recursive: true });
  fs.writeFileSync(judged, CLEAN);
  assert.equal(lock().status, 0);
  assert.equal(reviewFile(next, call).file, judged);
  // The kept check is green in both runs on the start commit, and the writer claims that
  // the start commit meets ac-2.
  for (const ids of [['ac-2'], ['ac-2']]) {
    const ran = call('run', 'locked', ...ids, '--inputs', next.inputs);
    assert.match(ran.lines.at(-1), /: 0 failed a test, as a new check must, and 1 did not\.$/);
  }
  claimHeld(next, call, judged, locks(w));
});

test('a step that a session left open after its lock is a cause once resume recorded it', () => {
  // Catches: a round that ends passed with the lock of a stopped session unjudged.
  const w = work();
  const first = session(w);
  begin(w, first);
  listBoth(w, writeChecks(w, first));
  assert.equal(lockChecks(w, first).locked.status, 0);
  const next = { ...w, artifacts: fresh('artifacts') };
  fs.cpSync(w.store, next.artifacts, { recursive: true });
  next.inputs = startOf(w);
  const call = session(next);
  const causes = ['Causes of the run: ac-1, ac-2.',
    'Fix first: The step checks failed after the run stored acceptance-lock version 1: ' +
      'judge each of these checks again.',
    'Checks to write: ac-1, ac-2.', 'Locked check of ac-1: tests/lines.check.cjs',
    'Locked check of ac-2: tests/header.check.cjs',
    'Changes since acceptance-lock version 1: 0 changed, 0 added, 0 removed.'];
  // The skill runs resume first: before it, the row of the stopped session is still open.
  assert.deepEqual(call('changes').lines,
    ['No criterion changed since acceptance-lock version 1.']);
  assert.equal(call('resume').status, 0);
  assert.deepEqual(call('changes').lines, causes);
  begin(next, call, 2);
  assert.deepEqual(call('changes').lines, causes);
});

test('changes limits the lines of the open blocking findings, and stops on a refused file', () => {
  const w = work();
  const first = session(w);
  begin(w, first);
  const kept = listBoth(w, writeChecks(w, first));
  assert.equal(lockChecks(w, first).locked.status, 0);
  // The step ends done: a step that a session left open after its lock is a cause by itself.
  first('run', 'locked', '--inputs', w.inputs);
  assert.equal(first('step', 'end', 'checks', 'done', '--report', kept, '--attempt',
    'acceptance-check-writer,check-writer,thinking', '--pushed', 'acceptance-lock/main/1')
    .status, 0);
  const next = { ...w, artifacts: fresh('artifacts') };
  fs.cpSync(w.store, next.artifacts, { recursive: true });
  next.inputs = startOf(w);
  const finding = (id, fields) => ({ id, stage: 'verify', severity: 'blocking',
    state: 'open', source: { kind: 'reviewer', name: 'acceptance-verifier' }, disputed: false,
    replies: [], quote: 'the export', point: 'AC-2 is not met.', problem: 'No header line.',
    fix: 'Write the header line.', proof: 'failing input: an export of 1 order.', ...fields });
  const open = path.join(path.dirname(next.inputs), 'open-findings.json');
  const changes = (findings, round) => {
    putOpen(next.inputs, findings, round);
    return session(next)('changes');
  };
  try {
    // Catches: a line of a non-blocking finding, which Build's developer may leave.
    const blocking = changes([finding('f1', { severity: 'non-blocking' }), finding('f2', {})]);
    assert.deepEqual(blocking.lines.slice(0, 3), ['Causes of the run: ac-2.',
      'Fix first: f2 (blocking, from acceptance-verifier): AC-2 is not met.',
      'Checks to write: ac-2.']);
    // Catches: a line for each of 201 findings. The last one, the only one that names ac-1,
    // has no line, and ac-1 is still a cause.
    const many = Array.from({ length: 201 }, (_, at) => finding(`f${at + 1}`,
      at === 200 ? { point: 'AC-1 is not met.' } : {}));
    const limited = changes(many);
    assert.equal(limited.status, 0, limited.out + limited.err);
    assert.equal(limited.lines[0], 'Causes of the run: ac-1, ac-2.');
    // A verb prints fewer lines than that, so the limit is read from openCauses.
    const base = require(path.join(CORE, 'skills/running-a-workflow/lib/base.cjs'));
    const { readOpen } = require(path.join(CORE, 'skills/running-a-workflow/lib/findings.cjs'));
    const causes = require(path.join(SOFTWARE,
      'skills/running-a-software-workflow/lib/rewrites.cjs'))({ ...base, readOpen })
      .openCauses({ registry: () => ({ finding_kinds: new Map([['reviewer', 'reviewer']]) }) },
        next.inputs);
    assert.equal(causes.length, 201);
    assert.equal(causes[199].line, 'Fix first: f200 (blocking, from reviewer ' +
      'acceptance-verifier): AC-2 is not met.');
    assert.deepEqual(causes[200], { ids: ['ac-1'],
      line: `Fix first: 1 more findings in ${base.fullQuote(open)}` });
    // Catches: a file that readOpen refuses that gives no cause, so that the run ends passed
    // with the finding hidden. A finding of a source kind that no module adds stands beside
    // a valid one, and a file has no round.
    for (const [refused, said] of [
      [changes([finding('f7', {}), finding('f8', { source: { kind: 'scanner', name: 's' } })]),
        'Add the module that adds source kind scanner to the harness.'],
      [changes([finding('f7', {})], {}), 'End the run: it cannot read the open-findings.json ' +
        'that qory wrote.']]) {
      assert.equal(refused.status, 3, refused.out + refused.err);
      assert.ok(`${refused.out}${refused.err}`.includes(said), refused.out + refused.err);
      assert.ok(!refused.out.includes('No criterion changed'), refused.out);
    }
    // step begin of the checks stops on such a file too.
    const call = session(next);
    assert.equal(call('resume').status, 0);
    const begun = call('step', 'begin', 'checks', 'write-acceptance-checks', '--inputs',
      next.inputs, path.join(next.artifacts, 'build-plan/main/v1/build-plan.md'));
    assert.equal(begun.status, 3, begun.out + begun.err);
    // With no file, no finding is a cause.
    fs.rmSync(open);
    assert.deepEqual(session(next)('changes').lines, ['No criterion changed since ' +
      'acceptance-lock version 1.']);
  } finally {
    fs.rmSync(open, { force: true });
  }
});

test('a check with two results on the start commit goes to the reviewer with both runs', () => {
  const run = oneLine(section(WORKFLOW, 'The run on the start commit'));
  says(run, 'do step 6 for it, and give the reviewer, for each such check, the lines that ' +
    'both runs printed for it, quoted, and the line "The check of <id> gave two results on ' +
    'the start commit."');
  says(oneLine(section(WORKFLOW, 'The order of the run')), 'and the lines that step 2 of "The ' +
    'run on the start commit" lists.');
  says(oneLine(skill('checking-acceptance-checks')), 'With the line "The check of <id> gave ' +
    'two results on the start commit.", you get the lines that both runs printed.');
});

test('in change mode, the skill passes the writer the changed Tests criteria only and runs only their checks', () => {
  const order = oneLine(section(WORKFLOW, 'The order of the run'));
  says(order, 'In change mode (`changes` printed "Changes since"), the Tests criteria that ' +
    'need a check are the ids of its line "Checks to write:"');
  says(order, 'give the writer only the criteria of "Checks to write:" and the check paths of ' +
    'their rows');
  // Catches: a writer that gets a caused criterion with no word of what is wrong with its
  // check.
  says(order, '"Causes of the run:" with the "Fix first:" and "Why:" lines under it');
  // Catches: a check written again in the test file of the proposal's targeted row.
  says(order, 'On the fast track, the check path of a criterion with a line "Locked check of ' +
    '<criterion>:" is the file of that line, never the test file of a targeted row.');
  says(order, 'For a line "Report:" under "Why:", also give the writer, and never the check ' +
    'reviewer, its path and the line "It is the developer\'s report. It shows the form of the ' +
    'right result; the criterion still decides what the check asks."');
  // Catches: a writer that gets "Undo the change", for which it has no command, and a session
  // that types a stash with no paths, which the rules of qory deny.
  says(order, 'Before such a start, when a line starts with "Undo the change", run `git stash ' +
    'push --include-untracked -- \':/\' \':!/[.]qory/*\'`, and give the writer also the line ' +
    '"The working folder has none of your changes any more: undo nothing, and write your ' +
    'checks again."');
  // Catches: a writer that judges a check by a finding cut to one line.
  says(order, 'With "Causes of the run:", run `<skill folder>/checks.cjs findings open ' +
    '<file>` once, with `open-findings.json` in the folder of `<inputs>` as `<file>`, and give ' +
    'below the line of each finding its `Problem:` and `Proof:` lines.');
  const run = oneLine(section(WORKFLOW, 'The run on the start commit'));
  says(run, 'In change mode, run `<skill folder>/checks.cjs run locked <criterion>... ' +
    '--inputs <inputs>` with the criteria of "Checks to write:" instead');
  const drafting = oneLine(section(read(SOFTWARE, 'skills/writing-acceptance-checks/SKILL.md'),
    'The draft in change mode'));
  says(drafting, 'Copy the `checks` entry of each other criterion');
  says(drafting, 'Leave out the `checks` entry of each criterion on "Checks to drop:"; with no ' +
    'entry left, `checks` is `[]`. When the file of a removed one also has a test of a ' +
    'criterion that stays, take only the test of the removed one out of it. Else leave the file.');
  // Catches: a check of one criterion that keeps the value of another criterion after that
  // criterion changes, since change mode writes again only the checks of changed criteria.
  says(oneLine(section(read(SOFTWARE, 'skills/writing-acceptance-checks/SKILL.md'),
    'What a check tests')), 'Assert no value that only a criterion outside the row ' +
    'states.');
});

// ---- Locking again with the commands of a newer build plan ---------------------------------

const GUARD = require(path.join(CORE, 'hooks', 'tool-guard.cjs'));
// A script of the hooks of a harness home whose modules are those of this repository: the
// guard finds the checks script from it.
const GUARD_SCRIPT = path.join(ROOT, 'hooks', 'tool-guard-claude.cjs');
// The targeted command of the build plan that Plan implementation pushes again in the run.
const QUIET = 'node check-runner.cjs --quiet';

// startOf returns an input file of a session whose qory.start_artifacts is the launch snapshot of
// the store as it is, as qory takes the start artifacts of each session when the session starts.
function startOf(w) {
  const start = path.join(fresh('in'), 'start-artifacts');
  composed.launchSnapshot(w.store, start);
  const inputs = path.join(path.dirname(start), 'inputs.json');
  const { change_requests: folders } = JSON.parse(fs.readFileSync(w.inputs, 'utf8')).qory;
  composed.writeInputs(inputs, { qory: { harness_extensions: {},
    start_commits: [{ path: w.repo, commit: w.start }], start_artifacts: start,
    ...(folders ? { change_requests: folders } : {}) } });
  return inputs;
}

// relocked returns a run of Build after its first lock. first is the input file of a session
// that started before plan-implementation pushed build plan version 2, whose targeted command is
// QUIET; next is a later session of write-acceptance-checks, with an artifact folder and start
// artifacts that qory pulled after that push, and call runs its checks script.
// With criteria2 set, a member then approves criteria version 2, which changes no criterion,
// so that it is the target while the lock locks version 1. With text, version 2 of the plan
// is text in place of the one with QUIET.
test('a criterion with two checks is already met only when each of them passes', () => {
  // Catches: a criterion recorded as already met by its last check alone, while another
  // check of it failed on the start commit.
  const w = work();
  const call = session(w);
  metLock(w, call);
  const lock = newest(w, 'acceptance-lock', 'acceptance-lock.json');
  assert.deepEqual(lock.checks.map((one) => one.criterion), ['ac-1', 'ac-2']);
  // The stored lock gets a second check of ac-2 before the one that passes: the check of
  // ac-1, which fails on the start commit.
  lock.checks.splice(1, 0, { ...lock.checks[0], criterion: 'ac-2',
    criterion_sha256: lock.checks[1].criterion_sha256 });
  restore(w, 1, lock);
  const ran = call('run', 'locked', '--inputs', w.inputs);
  assert.match(ran.lines.at(-1), /: 1 green, 2 red\.$/, ran.out);
  const end = () => call('step', 'end', 'checks', 'done', '--report', path.join(w.artifacts,
    '.reports', 'acceptance-check-writer-1.md'), '--attempt',
  'acceptance-check-writer,check-writer,thinking', '--pushed', 'acceptance-lock/main/1');
  // The lock has other bytes now, so the step asks for the check review of it first.
  const first = end();
  const asked = /The report of this file is (\S+)\./.exec(first.out);
  if (asked) {
    fs.mkdirSync(path.dirname(path.join(w.artifacts, asked[1])), { recursive: true });
    fs.writeFileSync(path.join(w.artifacts, asked[1]), CLEAN);
  }
  const ended = asked ? end() : first;
  assert.equal(ended.status, 0, ended.out);
  const row = ledgerRow(w);
  assert.deepEqual([row.state, row.lock, row.already_met], ['done', 1, []]);
});

test('check-reviewer judges the claim of each entry with already_met', () => {
  // Catches: a reviewer text that no longer names the member, so a claim locks unjudged.
  const text = oneLine(skill('checking-acceptance-checks'));
  for (const phrase of ['is a locked check that the writer did not change, or a new check ' +
    'whose entry has `"already_met": true`.', 'An entry with `"already_met": true` whose ' +
    'check the report does not list with this claim, or whose check would pass whatever the ' +
    'code does, is such a finding.', 'Judge an entry with `"already_met": true` as above.']) {
    assert.ok(text.includes(phrase), phrase);
  }
});

test('check-reviewer reports an observed line or a result that covers another criterion', () => {
  // Catches: a line of one criterion that repeats what the check of another shows.
  // A person reads the text that the check wrote, or the observed line without one.
  says(oneLine(CHECKING), "is true of its check, in the member's words, and covers only the " +
    "entry's criterion.");
  says(oneLine(CHECKING), "The sentence covers only the entry's criterion.");
});

function relocked({ criteria2 = false, text = null, lockFirst = null } = {}) {
  const w = work();
  const first = session(w);
  if (lockFirst) {
    lockFirst(w, first);
  } else {
    begin(w, first);
    writeChecks(w, first);
    assert.equal(lockChecks(w, first).locked.status, 0);
  }
  if (criteria2) {
    version(w.store, 'acceptance-criteria', 2, 'acceptance-criteria.json', criteriaJson());
    const file = path.join(w.store, 'index.json');
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    const entry = index.artifacts.find((one) => one.type === 'acceptance-criteria');
    entry.versions.push({ ...entry.versions[0], id: 'av_ac2', number: 2 });
    entry.approved_version = 'av_ac2';
    entry.newest_version = 2;
    fs.writeFileSync(file, JSON.stringify(index));
  }
  const before = startOf(w);
  const plan = text || PLAN.replace('| targeted | `node check-runner.cjs` |',
    `| targeted | \`${QUIET}\` |`);
  assert.notEqual(plan, PLAN);
  // A session of plan-implementation pushes the plan, with its workflow in the copy of inputs.json.
  const planFile = path.join(fresh('plan'), 'build-plan.md');
  fs.writeFileSync(planFile, plan);
  fs.writeFileSync(path.join(w.bin, 'push-inputs.json'), JSON.stringify({ qory: {
    harness_extensions: {}, workflow: { name: 'plan-implementation', judges: true } } }));
  const planned = qory(w, first, 'artifact', 'push', 'build-plan', planFile);
  assert.equal(planned.status, 0, planned.err);
  assert.equal(planned.out, 'Pushed build-plan version 2.\n');
  const next = { ...w, artifacts: fresh('artifacts') };
  fs.cpSync(w.store, next.artifacts, { recursive: true });
  next.inputs = startOf(w);
  return { w, first: before, next, call: session(next) };
}

// locks returns the number of versions of the lock in the store.
const locks = (w) => fs.readdirSync(path.join(w.store, 'acceptance-lock', 'main')).length;

test('changes and lock read the same build plan in a later session of the run', () => {
  const { w, first, next, call } = relocked();
  const listed = call('changes');
  assert.equal(listed.status, 0, listed.out + listed.err);
  assert.deepEqual(listed.lines, ['Commands to lock again: ac-1, ac-2.',
    'No criterion changed since acceptance-lock version 1.']);
  const draft = path.join(next.artifacts, 'acceptance-lock.json');
  const copy = () => fs.copyFileSync(path.join(next.artifacts, 'acceptance-lock', 'main', 'v1',
    'acceptance-lock.json'), draft);
  // With the start artifacts of a session that started before the plan was pushed, lock
  // writes the commands of build plan version 1, and the push check stops them.
  // The stub prints every line of the push check, its last line too, where qory prints only
  // the findings below its error line, so this call does not watch the first lines.
  copy();
  const stale = session(next, { firstLine: () => {} })('lock', draft, '--inputs', first);
  assert.equal(stale.status, 0, stale.out);
  assert.equal(stale.lines[0], 'Set the command of the check of ac-1 to the command on the ' +
    'next line, then lock again.');
  assert.equal(stale.lines[1], '  The command for "tests/lines.check.cjs" is "' +
    `${QUIET} tests/lines.check.cjs", and acceptance-lock.json has "node check-runner.cjs ` +
    'tests/lines.check.cjs".');
  assert.equal(locks(w), 1);
  // With the start artifacts of the later session, lock writes the commands that changes
  // compared with, and the push passes.
  copy();
  const relock = call('lock', draft, '--inputs', next.inputs);
  assert.equal(relock.status, 0, relock.out);
  assert.equal(locks(w), 2);
  assert.deepEqual(newest(w, 'acceptance-lock', 'acceptance-lock.json').checks
    .map((check) => check.command), ['tests/lines.check.cjs', 'tests/header.check.cjs']
    .map((file) => `${QUIET} ${file}`));
  const after = call('changes');
  assert.equal(after.status, 0, after.out + after.err);
  assert.deepEqual(after.lines, ['No criterion changed since acceptance-lock version 2.']);
});

test('lock and the end check read the plan of the start artifacts, and the push the store', () => {
  const VERBOSE = 'node check-runner.cjs --verbose';
  // planIn writes, as version 2 of the build plan in folder, a plan whose targeted command is
  // VERBOSE, with its SHA-256 in index.json of folder, as a pull lists it.
  const planIn = (folder) => {
    const text = PLAN.replace('| targeted | `node check-runner.cjs` |',
      `| targeted | \`${VERBOSE}\` |`);
    fs.writeFileSync(path.join(folder, 'build-plan', 'main', 'v2', 'build-plan.md'), text);
    const file = path.join(folder, 'index.json');
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    index.artifacts.find((one) => one.type === 'build-plan').versions
      .find((one) => one.number === 2).files = [{ filename: 'build-plan.md', sha256: sha(text) }];
    fs.writeFileSync(file, JSON.stringify(index));
  };
  const startOf2 = (next) => JSON.parse(fs.readFileSync(next.inputs, 'utf8')).qory
    .start_artifacts;
  const relock = (next, call) => {
    const draft = path.join(next.artifacts, 'acceptance-lock.json');
    fs.copyFileSync(path.join(next.artifacts, 'acceptance-lock', 'main', 'v1',
      'acceptance-lock.json'), draft);
    // The stub prints every line of the push check, as the test of the stale start says.
    return session(next, { firstLine: () => {} })('lock', draft, '--inputs', next.inputs);
  };
  // The artifact folder has another plan; the start artifacts and the store agree: stored.
  {
    const { w, next, call } = relocked();
    planIn(next.artifacts);
    const locked = relock(next, call);
    assert.equal(locked.status, 0, locked.out);
    assert.equal(locks(w), 2);
    assert.equal(newest(w, 'acceptance-lock', 'acceptance-lock.json').checks[0].command,
      `${QUIET} tests/lines.check.cjs`);
    // The end check with --inputs reads the plan of the start artifacts too, so it passes
    // the draft that lock wrote.
    const ended = call('end', next.artifacts, '--inputs', next.inputs);
    assert.equal(ended.status, 0, ended.out);
    assert.equal(ended.err, 'Checked the drafts and reports at the end: 0 findings.\n');
  }
  // A draft whose commands follow the plan of the artifact folder, not that of the start
  // artifacts, is stopped by the end check with --inputs.
  {
    const { next, call } = relocked();
    planIn(next.artifacts);
    const doc = JSON.parse(fs.readFileSync(path.join(next.artifacts, 'acceptance-lock', 'main',
      'v1', 'acceptance-lock.json'), 'utf8'));
    for (const check of doc.checks) check.command = `${VERBOSE} ${check.path}`;
    fs.writeFileSync(path.join(next.artifacts, 'acceptance-lock.json'),
      JSON.stringify(doc, null, 2));
    const ended = call('end', next.artifacts, '--inputs', next.inputs);
    assert.equal(ended.status, 1, ended.out);
    // The draft keeps the locked checks with a command that the plan does not build: a line
    // for the session, which made the draft, and no question.
    const line = (file, id) => [`Set the command of the check of ${id} to the command on the ` +
      'next line, then lock again.', `  The command for "${file}" is "${QUIET} ${file}", and ` +
      `acceptance-lock.json has "${VERBOSE} ${file}".`];
    assert.deepEqual(ended.lines, ['Fix the 2 findings of the acceptance-lock draft in the ' +
      'lines after this one:', '  The acceptance-lock draft has 1 file: acceptance-lock.json.',
    ...line('tests/lines.check.cjs', 'ac-1'), ...line('tests/header.check.cjs', 'ac-2')]);
  }
  // In a run whose inputs have an empty start_artifacts, a run with no store, the end check
  // reads the plan of the session's folder, and lock stops: its step manifest needs a plan
  // that the run pulled. The session writes the same file to the harness home: a file of
  // --inputs with "" in a run whose home copy names a folder stops.
  {
    const { w, next, call } = relocked();
    const doc = JSON.parse(fs.readFileSync(path.join(next.artifacts, 'acceptance-lock', 'main',
      'v1', 'acceptance-lock.json'), 'utf8'));
    for (const check of doc.checks) check.command = `${QUIET} ${check.path}`;
    fs.writeFileSync(path.join(next.artifacts, 'acceptance-lock.json'),
      JSON.stringify(doc, null, 2));
    const empty = next.inputs;
    fs.writeFileSync(empty, JSON.stringify({ qory: { harness_extensions: {},
      start_commits: [{ path: next.repo, commit: next.start }], start_artifacts: '' } }));
    const draft = path.join(next.artifacts, 'acceptance-lock.json');
    const locked = call('lock', draft, '--inputs', empty);
    assert.equal(locked.status, 3, locked.out + locked.err);
    assert.equal(locked.lines[0], 'Push a build plan, then lock the checks in a new run.');
    assert.equal(locks(w), 1);
    // The commands follow the plan of the session's folder, and the copied draft keeps the
    // step manifest of version 1, with the old commands, which no lock wrote again: the end
    // check stops it as a self-relock whose steps changed, not on its commands, with a line
    // for the session and no question.
    const ended = call('end', next.artifacts, '--inputs', empty);
    assert.equal(ended.status, 1, ended.out);
    assert.deepEqual(ended.lines.slice(2), ['Lock the draft again with checks.cjs lock: its ' +
      'step_manifest is not the one of the build plan.', '  acceptance-lock.json locks ' +
      'criteria version 1 again, and lock records the step manifest of build plan version 2.']);
  }
  // The start artifacts have another plan than the store: the draft check passes, and the
  // push check stops the commands, so nothing is stored.
  {
    const { w, next, call } = relocked();
    planIn(startOf2(next));
    const locked = relock(next, call);
    assert.equal(locked.status, 0, locked.out);
    assert.deepEqual(locked.lines.slice(0, 2), ['Set the command of the check of ac-1 to the ' +
      'command on the next line, then lock again.', '  The command for ' +
      `"tests/lines.check.cjs" is "${QUIET} tests/lines.check.cjs", and acceptance-lock.json ` +
      `has "${VERBOSE} tests/lines.check.cjs".`]);
    assert.equal(locks(w), 1);
  }
});

// guarded returns the answer of the tool guard to a call of tool with args by the main
// session of next, in its checkout: null when the guard allows it.
function guarded(next, call, tool, args) {
  const env = { ...next.env, ARTIFACTS: next.artifacts, QORY_RUN_ID: call.run,
    PATH: `${next.bin}${path.delimiter}${process.env.PATH}` };
  return GUARD.decide({ env, root: next.repo, runFolder: next.artifacts, script: GUARD_SCRIPT,
    locked: (args2) => GUARD.lockedFiles({ ...args2, artifacts: [next.artifacts],
      plugin: PLUGIN }),
    input: { session_id: 's-1', transcript_path: '/t.jsonl', cwd: next.repo,
      permission_mode: 'dontAsk', hook_event_name: 'PreToolUse', tool_name: tool,
      tool_input: args, tool_use_id: 'toolu_1' },
    adapter: require(path.join(CORE, 'hooks', 'runtime-claude.cjs')) });
}

// The guard keeps the lock it read in the cache of the run. A program that the guard can name,
// such as node, holds no cache, so a verb that it runs and that pushes the lock invalidates the
// cache itself: the next write to a locked file reads the new lock.
test('a lock pushed through a node call refuses the next write to a locked file', () => {
  const w = work();
  const call = session(w);
  begin(w, call);
  writeChecks(w, call);
  const env = { ...w.env, ARTIFACTS: w.artifacts, QORY_RUN_ID: call.run,
    PATH: `${w.bin}${path.delimiter}${process.env.PATH}` };
  const plugin = composed.pluginAt(w.home, PLUGIN);
  const guard = (tool, args) => GUARD.decide({ env, root: w.repo, runFolder: w.artifacts,
    script: GUARD_SCRIPT, adapter: require(path.join(CORE, 'hooks', 'runtime-claude.cjs')),
    locked: (args2) => GUARD.lockedFiles({ ...args2, artifacts: [w.artifacts], plugin }),
    input: { session_id: 's-1', agent_id: 'a1', agent_type: 'implementer', cwd: w.repo,
      hook_event_name: 'PreToolUse', tool_name: tool, tool_input: args, tool_use_id: 't1' } });
  const write = () => guard('Write', { file_path: path.join(w.repo, 'tests/lines.check.cjs'),
    content: CHECK_1 });
  const pulls = () => logOf(w).filter((line) => line === 'artifact pull acceptance-lock').length;
  // No lock counts yet: the guard reads that once, and keeps it.
  assert.equal(write(), null);
  const read = pulls();
  assert.equal(write(), null);
  assert.equal(pulls(), read);
  // The node call, which runs the verb lock of the checks script.
  assert.equal(guard('Bash', { command: 'node tools/lock-the-checks.cjs' }), null);
  const { locked } = lockChecks(w, call);
  assert.equal(locked.status, 0, locked.out);
  const lockedStart = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
  const refused = write();
  assert.ok(refused && refused.startsWith(lockedStart), refused);
  // lock --verify pulls, and writes the lock it read to the cache, also over an entry that
  // shows no lock.
  const file = path.join(fs.realpathSync(w.repo), '.qory', 'build', 'lock-cache', 'cache.json');
  const cache = JSON.parse(fs.readFileSync(file, 'utf8'));
  cache.entries['lock/acceptance-lock'].value = { version: null };
  fs.writeFileSync(file, JSON.stringify(cache));
  assert.equal(write(), null);
  const before = pulls();
  assert.equal(call('lock', '--verify').status, 0);
  assert.ok(pulls() > before);
  const after = write();
  assert.ok(after && after.startsWith(lockedStart), after);
  // index.json lists the SHA-256 of the criteria file, as qory's store does.
  const storeIndex = path.join(w.store, 'index.json');
  const listed = JSON.parse(fs.readFileSync(storeIndex, 'utf8'));
  const bytes = fs.readFileSync(path.join(w.store, 'acceptance-criteria', 'main', 'v1',
    'acceptance-criteria.json'));
  listed.artifacts[0].versions[0].files = [{ filename: 'acceptance-criteria.json',
    sha256: crypto.createHash('sha256').update(bytes).digest('hex') }];
  fs.writeFileSync(storeIndex, JSON.stringify(listed));
  // changes and run locked bind the build, so they pull the lock, past the cache.
  const kept = pulls();
  const changes = call('changes');
  assert.equal(changes.status, 0, changes.out + changes.err);
  assert.equal(pulls(), kept + 1);
  // A version of the criteria never changes: the next changes takes its pull from the cache.
  const criteriaPulls = () => logOf(w).filter((line) => line.startsWith('artifact pull ' +
    'acceptance-criteria')).length;
  const pulled = criteriaPulls();
  assert.ok(pulled > 0);
  const first = call('changes');
  assert.equal(first.status, 0);
  assert.deepEqual([criteriaPulls(), pulls()], [pulled, kept + 2]);
  // A kept folder whose file an agent's process changed, or a forged folder, counts for
  // nothing: changes pulls the version again, and its result stays.
  const name = 'pull/acceptance-criteria/v1';
  const keptFolder = JSON.parse(fs.readFileSync(file, 'utf8')).entries[name].value;
  const criteriaOf = (folder) => path.join(folder, 'acceptance-criteria', 'main', 'v1',
    'acceptance-criteria.json');
  fs.appendFileSync(criteriaOf(keptFolder), '\n');
  const edited = call('changes');
  assert.deepEqual([edited.status, edited.lines], [0, first.lines]);
  assert.equal(criteriaPulls(), pulled + 1);
  const fake = path.join(w.repo, '..', `forged-${path.basename(w.repo)}`);
  fs.mkdirSync(path.dirname(criteriaOf(fake)), { recursive: true });
  fs.writeFileSync(criteriaOf(fake), '{}\n');
  fs.copyFileSync(path.join(keptFolder, 'index.json'), path.join(fake, 'index.json'));
  const forgedCache = JSON.parse(fs.readFileSync(file, 'utf8'));
  forgedCache.entries[name].value = fake;
  fs.writeFileSync(file, JSON.stringify(forgedCache));
  const faked = call('changes');
  assert.deepEqual([faked.status, faked.lines], [0, first.lines]);
  assert.equal(criteriaPulls(), pulled + 2);
  // A cache that a process of the agent forged, with the hash of a changed locked file, turns
  // no run locked green: run locked pulls the lock, and writes it to the cache.
  const changed = `${CHECK_1}// changed\n`;
  fs.writeFileSync(path.join(w.repo, 'tests/lines.check.cjs'), changed);
  const forged = JSON.parse(fs.readFileSync(file, 'utf8'));
  const entry = forged.entries['lock/acceptance-lock'];
  const check = entry.value.data.checks.find((one) => one.path === 'tests/lines.check.cjs');
  check.sha256 = crypto.createHash('sha256').update(changed).digest('hex');
  fs.writeFileSync(file, JSON.stringify(forged));
  const ran = call('run', 'locked', '--inputs', w.inputs);
  assert.notEqual(ran.status, 0, ran.out);
  assert.ok(ran.lines.some((line) => line.startsWith('Restore ')), ran.out);
  assert.notEqual(JSON.parse(fs.readFileSync(file, 'utf8')).entries['lock/acceptance-lock'].value
    .data.checks.find((one) => one.path === 'tests/lines.check.cjs').sha256, check.sha256);
});

// relockSession runs the session of "Commands to lock again" through the tool guard, with
// edit as the change that the session makes to the copy of the newest lock, and returns the
// call of lock and of the end check.
function relockSession(next, call, edit = () => {}) {
  const stored = path.join(next.artifacts, 'acceptance-lock', 'main', 'v1',
    'acceptance-lock.json');
  const draft = path.join(next.artifacts, 'acceptance-lock.json');
  const shell = (command) => guarded(next, call, 'Bash', { command });
  assert.equal(shell(`${SCRIPT} changes`), null);
  const listed = call('changes');
  assert.equal(listed.status, 0, listed.out + listed.err);
  // The copy gets the criteria version that changes read as the target, from its record.
  const record = path.join(next.repo, '.qory', 'build', 'changes.json');
  assert.equal(guarded(next, call, 'Read', { file_path: record }), null);
  assert.equal(guarded(next, call, 'Read', { file_path: stored }), null);
  const doc = JSON.parse(fs.readFileSync(stored, 'utf8'));
  doc.criteria.version = JSON.parse(fs.readFileSync(record, 'utf8')).target;
  edit(doc);
  const content = JSON.stringify(doc, null, 2);
  assert.equal(guarded(next, call, 'Write', { file_path: draft, content }), null);
  fs.writeFileSync(draft, content);
  assert.equal(shell(`${SCRIPT} lock ${draft} --inputs ${next.inputs}`), null);
  // A changed check needs the check review first; keptFiles then judges it.
  const locked = reviewedLock({ artifacts: next.artifacts, inputs: next.inputs }, call, draft);
  // lock exits 0 also with findings: its last line then starts with "Locked nothing".
  if (locked.status === 0 && !/^Locked nothing/.test(locked.lines.at(-1) || '')) {
    assert.equal(shell('qory run verdict passed'), null);
    assert.equal(qory(next, call, 'run', 'verdict', 'passed').status, 0);
  }
  return { locked, ended: call('end', next.artifacts, '--inputs', next.inputs) };
}

test('a relock to a newer criteria version that changes no criterion is stored', () => {
  const { w, next, call } = relocked({ criteria2: true });
  const listed = call('changes');
  assert.deepEqual(listed.lines, ['Commands to lock again: ac-1, ac-2.',
    'No criterion changed since acceptance-lock version 1.']);
  // An unchanged copy of lock 1 locks criteria version 1, which is not the target.
  const draft = path.join(next.artifacts, 'acceptance-lock.json');
  fs.copyFileSync(path.join(next.artifacts, 'acceptance-lock', 'main', 'v1',
    'acceptance-lock.json'), draft);
  const unchanged = call('lock', draft, '--inputs', next.inputs);
  assert.equal(unchanged.status, 0, unchanged.out);
  assert.equal(unchanged.lines[0], 'Set /criteria/version of acceptance-lock.json to 2.');
  // The copy with the target that changes read is stored, and the end check passes.
  const { locked, ended } = relockSession(next, call);
  assert.equal(locked.status, 0, locked.out);
  assert.equal(locks(w), 2);
  const stored = newest(w, 'acceptance-lock', 'acceptance-lock.json');
  assert.equal(stored.criteria.version, 2);
  assert.equal(stored.checks[0].command, `${QUIET} tests/lines.check.cjs`);
  assert.equal(ended.status, 0, ended.out);
  assert.equal(ended.err, 'Checked the drafts and reports at the end: 0 findings.\n');
  says(oneLine(section(WORKFLOW, 'Commands to lock again')), 'with `criteria.version` set to ' +
    '`target` of `.qory/build/changes.json` in the working folder');
});

test('a relock with a newer plan passes the tool guard and the end check', () => {
  const { w, next, call } = relocked();
  assert.deepEqual(call('changes').lines[0], 'Commands to lock again: ac-1, ac-2.');
  const { locked, ended } = relockSession(next, call);
  assert.equal(locked.status, 0, locked.out);
  assert.equal(locks(w), 2);
  assert.ok(logOf(w).includes('run verdict passed'), logOf(w));
  assert.equal(ended.status, 0, ended.out);
  assert.equal(ended.err, 'Checked the drafts and reports at the end: 0 findings.\n');
  says(oneLine(section(WORKFLOW, 'Commands to lock again')), 'end with "No criterion ' +
    'changed. The plan\'s test command changed, so the run locked the checks again with it."');
});

// INSTALLED is the qory.commands of a run whose repository has an install command, and SERVED a
// build plan with a serve row.
const INSTALLED = { install: 'cd app && npm ci' };
const SERVED = `${PLAN.replace('## Deliverables', 'App address: `http://localhost:3000/`\n\n' +
  '## Deliverables')}| serve | \`npm start\` | none | none | none | none | ` +
  'repository: `package.json` |\n';

// staleSession returns { w, next, call, draft } of keptSession for SERVED and INSTALLED, with the
// artifact folder of asPulled, whose lock 5 has the app start of a lock from before start had
// the install, and in its two checks the results, such as { already_met: true }.
function staleSession(results = [{ failed_with: 1 }, { failed_with: 1 }]) {
  const w = work({ plan: SERVED });
  // The session has no Docker daemon, so no run starts the app or uses one on the port.
  w.env.DOCKER_HOST = `unix://${path.join(path.dirname(w.repo), 'no-docker.sock')}`;
  const inputs = JSON.parse(fs.readFileSync(w.inputs, 'utf8'));
  inputs.qory.commands = INSTALLED;
  fs.writeFileSync(w.inputs, JSON.stringify(inputs));
  fs.writeFileSync(path.join(w.bin, 'push-inputs.json'), JSON.stringify({ qory: {
    harness_extensions: {}, commands: INSTALLED } }));
  const { next, call } = keptSession(w);
  const old = newest(w, 'acceptance-lock', 'acceptance-lock.json');
  old.step_manifest.start = { command: 'npm start', port: 3000, minutes: 5 };
  old.checks.forEach((check, at) => {
    delete check.failed_with;
    Object.assign(check, results[at]);
  });
  return { w, next, call, draft: asPulled(w, next, call, old) };
}

// relocksStart asserts that version 6 of the lock in the store of w has the checks of version 5
// and the app start with the install.
function relocksStart(w) {
  assert.equal(locks(w), 6);
  const [was, now] = [5, 6].map((number) => JSON.parse(read(w.store,
    `acceptance-lock/main/v${number}`, 'acceptance-lock.json')));
  assert.deepEqual(now.checks, was.checks);
  assert.deepEqual(now.step_manifest.start, { command: '(\ncd app && npm ci\n) && {\nnpm start\n}',
    port: 3000, minutes: 60 });
}

test('a lock whose app start lacks the install is locked again once, with no agent', () => {
  // Catches: a stored lock whose app never starts in Verify and that no round of Build
  // replaces, a relock that asks for a review, runs a check or needs the pull of an older
  // lock, and one in each round.
  for (const results of [[{ failed_with: 1 }, { not_run: 'branch-commits' }],
    [{ already_met: true }, { failed_with: 1 }]]) {
    const { w, next, call, draft } = staleSession(results);
    const listed = call('changes');
    assert.deepEqual(listed.lines, ['Commands to lock again: app start.',
      'No criterion changed since acceptance-lock version 5.']);
    const record = JSON.parse(read(next.repo, '.qory/build/changes.json'));
    assert.deepEqual([record.mode, record.commands], ['none', ['app start']]);
    const locked = call('lock', draft, '--inputs', next.inputs);
    assert.equal(locked.status, 0, locked.out);
    assert.match(locked.lines.at(-1), /^Locked 2 files in acceptance-lock: /);
    assert.equal(fs.existsSync(path.join(next.artifacts, '.reports', 'runs')), false);
    relocksStart(w);
    assert.deepEqual(call('changes').lines, ['No criterion changed since acceptance-lock ' +
      'version 6.']);
  }
  says(oneLine(section(WORKFLOW, 'Commands to lock again')), 'or after "Commands to lock ' +
    'again: app start." with "No criterion changed. The run locked the checks again with the ' +
    'app\'s new start command."');
});

test('a lock stops with the pull of the newest lock when the artifact folder lacks it', () => {
  // Catches: a missing newest lock that counts as no lock, so that each check is new.
  const { w, next, call, draft } = staleSession();
  fs.rmSync(path.join(next.artifacts, 'acceptance-lock'), { recursive: true });
  const locked = call('lock', draft, '--inputs', next.inputs);
  assert.equal(locked.status, 3, locked.out);
  assert.equal(locked.lines[0], 'Run `qory artifact pull acceptance-lock --version 5`, then ' +
    'check the lock again.');
  assert.equal(locks(w), 5);
});

test('a lock whose app start lacks the install loses it once the plan has no serve row', () => {
  // Catches: a relock in each round for a plan that no longer starts an app.
  const { w, next, call, draft } = staleSession();
  // The build plan of the store, of the session and of its start artifacts has no serve row.
  for (const root of [w.store, next.artifacts, w.started]) {
    version(root, 'build-plan', 1, 'build-plan.md', PLAN);
    const file = path.join(root, 'index.json');
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    index.artifacts.find((one) => one.type === 'build-plan').versions[0].files[0].sha256 =
      sha(PLAN);
    fs.writeFileSync(file, JSON.stringify(index));
  }
  assert.equal(call('changes').lines[0], 'Commands to lock again: app start.');
  const locked = call('lock', draft, '--inputs', next.inputs);
  assert.equal(locked.status, 0, locked.out);
  assert.equal(locks(w), 6, locked.out);
  assert.equal('start' in newest(w, 'acceptance-lock', 'acceptance-lock.json').step_manifest,
    false);
  assert.deepEqual(call('changes').lines, ['No criterion changed since acceptance-lock ' +
    'version 6.']);
});

test('a lock whose app start lacks the install is locked again after a Verify with no app', () => {
  // Catches: a round after a Verify whose app did not start, which has a finding for each
  // criterion, so that it takes no "Commands to lock again" and keeps the old start.
  const { w, next, call, draft } = staleSession();
  const findings = ['1', '2'].map((id) => ({ id: `f${id}`, stage: 'verify', severity: 'blocking',
    state: 'open', source: { kind: 'reviewer', name: 'acceptance-verifier' }, disputed: false,
    replies: [], quote: 'the export', point: `Acceptance criterion ac-${id} is not met.`,
    problem: 'The app did not start.', fix: 'Make the app start.', proof: 'exit 1' }));
  const open = putOpen(next.inputs, findings);
  try {
    assert.equal(call('resume').status, 0);
    const listed = call('changes').lines;
    assert.equal(listed[0], 'Causes of the run: ac-1, ac-2.');
    assert.deepEqual(listed.slice(-5), ['Checks to write: ac-1, ac-2.',
      'Locked check of ac-1: tests/lines.check.cjs', 'Locked check of ac-2: tests/header.check.cjs',
      'Commands to lock again: app start.',
      'Changes since acceptance-lock version 5: 0 changed, 0 added, 0 removed.']);
    // The causes in the files of the step run it again, as the skill lists.
    const causes = path.join(next.artifacts, '.notes', 'check-causes.txt');
    fs.mkdirSync(path.dirname(causes), { recursive: true });
    fs.writeFileSync(causes, `${listed.slice(0, 3).join('\n')}\n`);
    assert.equal(call('step', 'begin', 'checks', 'write-acceptance-checks', '--inputs',
      next.inputs, path.join(next.artifacts, 'acceptance-criteria/main/v1/' +
        'acceptance-criteria.json'), path.join(next.artifacts,
        'build-plan/main/v1/build-plan.md'), causes).lines[0],
    'Run checks as pass 2: start its agent, then run step end.');
    // The writer keeps both checks, and the review of the draft is clean.
    const kept = report(next, 'acceptance-check-writer-1', 'What you read:\n- a\n\nFiles:\n' +
      '- acceptance-lock.json\n\nChecks:\n- ac-1: kept: the finding is about the app start\n' +
      '- ac-2: kept: the finding is about the app start\n\ndone\n');
    assert.equal(call('report', 'acceptance-check-writer', kept).status, 0);
    const asked = call('lock', draft, '--inputs', next.inputs);
    assert.equal(asked.lines[0], 'Start check-reviewer on acceptance-lock.json, then lock again.');
    const locked = reviewedLock(next, call, draft);
    assert.equal(locked.status, 0, locked.out);
    assert.match(locked.lines.at(-1), /^Locked 2 files in acceptance-lock: /);
    relocksStart(w);
  } finally {
    fs.rmSync(open, { force: true });
  }
});

test('a relock with one changed command ends with a lock after one run of that check', () => {
  // Catches: a kept check locked with a new command and the failed_with of the old one, a
  // relock stopped for want of that run, and a run of a check whose command stays.
  const row = (command, files) => `| targeted | \`${command}\` | \`${files}\` | ` +
    '`reports/junit.xml` | junit | none | repository: `check-runner.cjs` |';
  const planned = PLAN.replace(row('node check-runner.cjs', '**'),
    `${row(QUIET, 'tests/lines.check.cjs')}\n${row('node check-runner.cjs', 'tests/header.*')}`);
  const { w, next, call } = relocked({ text: planned });
  assert.deepEqual(call('changes').lines[0], 'Commands to lock again: ac-1.');
  const draft = path.join(next.artifacts, 'acceptance-lock.json');
  fs.copyFileSync(path.join(next.artifacts, 'acceptance-lock', 'main', 'v1',
    'acceptance-lock.json'), draft);
  const folder = path.join(next.artifacts, '.reports', 'runs');
  const runs = () => (fs.existsSync(folder) ? fs.readdirSync(folder)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'))) : []);
  assert.deepEqual(runs(), []);
  // lock runs the check of ac-1, whose command changed, once, as run targeted does, and
  // stores the lock with the exit of that run.
  const locked = call('lock', draft, '--inputs', next.inputs);
  assert.equal(locked.status, 0, locked.out);
  assert.deepEqual(runs().map((one) => [one.kind, one.paths, one.command, one.state, one.exit]),
    [['targeted', ['tests/lines.check.cjs'], `${QUIET} tests/lines.check.cjs`, 'red', 1]]);
  assert.equal(locks(w), 2);
  assert.deepEqual(newest(w, 'acceptance-lock', 'acceptance-lock.json').checks
    .map((check) => [check.command, check.failed_with]), [
    [`${QUIET} tests/lines.check.cjs`, 1], ['node check-runner.cjs tests/header.check.cjs', 1]]);
  // Off the base, as run targeted runs no check there, lock runs none and locks that check
  // with "not_run": "branch-commits"; Verify runs it first.
  const off = relocked({ text: planned });
  offBase(off.next);
  const offDraft = path.join(off.next.artifacts, 'acceptance-lock.json');
  fs.copyFileSync(path.join(off.next.artifacts, 'acceptance-lock', 'main', 'v1',
    'acceptance-lock.json'), offDraft);
  const offLocked = off.call('lock', offDraft, '--inputs', off.next.inputs);
  assert.equal(offLocked.status, 0, offLocked.out);
  assert.ok(!fs.existsSync(path.join(off.next.artifacts, '.reports', 'runs')), 'a check ran');
  assert.deepEqual(newest(off.w, 'acceptance-lock', 'acceptance-lock.json').checks
    .map((check) => [check.command, check.failed_with, check.not_run]), [
    [`${QUIET} tests/lines.check.cjs`, undefined, 'branch-commits'],
    ['node check-runner.cjs tests/header.check.cjs', 1, undefined]]);
});

test('a relock whose check passes with its new command goes back to the writer', () => {
  // Catches: a kept check locked on a green run, which proves nothing, and a writer who cannot
  // write that check again. The line names the criterion, and lock records it as a cause of the
  // run, so the guard lifts the check for the writer.
  const { w, next, call } = relocked({ text: PLAN.replace('| targeted | `node check-runner.cjs` |',
    '| targeted | `node ./check-runner.cjs` |') });
  writeFile(next, 'src/orders.cjs', "'use strict';\nmodule.exports = { exportOrders: (list) " +
    "=> ['id', ...list.map((one) => String(one.id))].join('\\n') };\n");
  const { locked } = relockSession(next, call);
  // A run locked of a session that did not begin the step checks, such as one of Build,
  // records no cause, also for a check that did not fail with a failed test.
  const other = call('run', 'locked', 'ac-1', '--inputs', next.inputs);
  assert.ok(!other.lines.includes('Fix the code until the locked check of ac-1 passes.'),
    other.out);
  assert.equal(fs.existsSync(path.join(next.artifacts, '.reports', 'rewrites', call.run, '0',
    'run-locked-1.json')), false);
  assert.equal(locked.status, 0, locked.out);
  assert.deepEqual(locked.lines.slice(0, 3), ['Write the check of ac-1 again: its locked check ' +
    'passed with the build plan\'s new command.', '  Path: "tests/lines.check.cjs"',
  '  Command: node ./check-runner.cjs tests/lines.check.cjs']);
  assert.equal(locks(w), 1);
  assert.ok(!logOf(w).includes('run verdict passed'), logOf(w));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(next.artifacts, '.reports', 'rewrites',
    call.run, '0', 'lock.json'), 'utf8')), ['ac-1', 'ac-2']);
  const order = oneLine(section(WORKFLOW, 'Commands to lock again'));
  says(order, 'A line that starts with "Write the check of <criterion> again" sends the run to ' +
    'step 2 of "The order of the run"');
});

test('a session that locks again with a changed check or a dropped check is stopped', () => {
  // A check of an unchanged criterion that no cause of the run names keeps the locked check:
  // a line for the session, and no question.
  const stopped = (w, { locked, ended }, lines) => {
    assert.equal(locked.status, 0, locked.out);
    assert.deepEqual(locked.lines.slice(0, -1), lines, locked.out);
    assert.equal(locks(w), 1);
    assert.ok(!logOf(w).includes('run verdict passed'), logOf(w));
    assert.equal(ended.status, 1, ended.out);
    assert.ok(!ended.lines.some((line) => line.startsWith('Add an answer point')), ended.out);
  };
  // The guard denies a write of a locked check. A check whose bytes change anyway gets a new
  // sha256 from lock, which the kept check refuses.
  {
    const { w, next, call } = relocked();
    const check = path.join(next.repo, 'tests', 'lines.check.cjs');
    const denied = guarded(next, call, 'Write', { file_path: check, content: 'changed\n' });
    assert.equal(String(denied).split('\n')[0], 'Leave the locked file as it is: ' +
      'acceptance-lock version 1 locks it.');
    fs.writeFileSync(check, `${CHECK_1}// changed\n`);
    stopped(w, relockSession(next, call), ['Restore check 1 of acceptance-lock.json as ' +
      'acceptance-lock version 1 has it.', '  ac-1 did not change, and no cause of the run ' +
      'names it, so its checks keep their sha256, path, and failed_with or not_run.']);
  }
  // A copy of the newest lock that drops a check.
  {
    const { w, next, call } = relocked();
    stopped(w, relockSession(next, call, (doc) => { doc.checks.pop(); }), ['Add a check of ' +
      'ac-2 to acceptance-lock.json, then lock again.', '  Criteria version 1 plans ac-2 as ' +
      'Tests, and no check of the lock has it.']);
  }
});

// keptSession locks the two right checks of w in a first session and ends its step.
// It returns { next, call, draft } of a later session: draft is a copy of lock 1.
function keptSession(w) {
  const first = session(w);
  begin(w, first);
  listBoth(w, writeChecks(w, first));
  assert.equal(lockChecks(w, first).locked.status, 0);
  first('run', 'locked', '--inputs', w.inputs);
  assert.equal(first('step', 'end', 'checks', 'done', '--report',
    path.join(w.artifacts, '.reports', 'acceptance-check-writer-1.md'), '--attempt',
    'acceptance-check-writer,check-writer,thinking', '--pushed', 'acceptance-lock/main/1')
    .status, 0);
  const next = { ...w, artifacts: fresh('artifacts') };
  fs.cpSync(w.store, next.artifacts, { recursive: true });
  const draft = path.join(next.artifacts, 'acceptance-lock.json');
  fs.copyFileSync(path.join(next.artifacts, 'acceptance-lock/main/v1/acceptance-lock.json'),
    draft);
  return { next, call: session(next), draft };
}

// clockFinding returns a report of check-reviewer with one blocking finding on the check of
// file, whose texts mention ac-1 in passing.
const clockFinding = (file) => JSON.stringify({ reviewer: 'check-reviewer', findings: [{
  severity: 'blocking', quote: 'now()', problem: 'The check reads the clock.',
  fix: 'Compare with a fixed date.', proof: 'failing input: the same code a day later.',
  point: 'This check, unlike that of AC-1, fails later by itself.', file }] });

test('a blocking finding on a kept check lets the run write that check again and lock it', () => {
  // Catches: a finding of the check review that the run cannot settle, because lock refuses each
  // change of a check whose criterion did not change; and a finding that opens the check of an
  // id that it only mentions; and a changed check whose lock needs the pull of an older lock.
  for (const green of [false, true]) {
    const w = work();
    const { next, call } = keptSession(w);
    const draft = asPulled(w, next, call, newest(w, 'acceptance-lock', 'acceptance-lock.json'));
    // With other files than the first session, the step runs again.
    assert.equal(call('resume').status, 0);
    assert.equal(call('step', 'begin', 'checks', 'write-acceptance-checks', '--inputs',
      next.inputs, path.join(next.artifacts, 'build-plan/main/v1/build-plan.md')).lines[0],
    'Run checks as pass 2: start its agent, then run step end.');
    const asked = reviewFile(next, call);
    fs.mkdirSync(path.dirname(asked.file), { recursive: true });
    fs.writeFileSync(asked.file, clockFinding('tests/header.check.cjs'));
    // The call that reads the finding prints it, though it records the cause.
    const found = reviewFile(next, call);
    assert.equal(found.lines[0], 'Fix the blocking findings on acceptance-lock.json, then ' +
      'start check-reviewer again.');
    assert.equal(found.file, asked.file);
    assert.deepEqual(causesOf(next, call), ['ac-2']);
    // The report no longer counts, and a repeated call changes the path no more.
    const after = reviewFile(next, call);
    assert.notEqual(after.file, asked.file);
    fs.writeFileSync(after.file, clockFinding('tests/header.check.cjs'));
    assert.equal(reviewFile(next, call).file, after.file);
    assert.equal(reviewFile(next, call).file, after.file);
    // The writer writes the check of ac-2 again. A change of the check of ac-1 is refused.
    const write = (at, file, text) => {
      writeFile(next, file, text);
      const doc = JSON.parse(fs.readFileSync(draft, 'utf8'));
      if (green && at === 1) {
        delete doc.checks[at].failed_with;
        doc.checks[at].already_met = true;
      }
      fs.writeFileSync(draft, JSON.stringify(doc));
    };
    write(1, 'tests/header.check.cjs', green ? GREEN_CHECK(1) : `${CHECK_2}// again\n`);
    if (!green) {
      write(0, 'tests/lines.check.cjs', `${CHECK_1}// again\n`);
      const refused = reviewedLock(next, call, draft);
      assert.equal(refused.lines[0], 'Restore check 1 of acceptance-lock.json as ' +
        'acceptance-lock version 5 has it.', refused.out);
      assert.ok(!refused.out.includes('Restore check 2'), refused.out);
      write(0, 'tests/lines.check.cjs', CHECK_1);
    }
    const writer = report(next, 'acceptance-check-writer-1',
      writerReport([], ['tests/header.check.cjs']));
    const { locked } = lockChecks(next, call);
    assert.equal(locked.status, 0, locked.out);
    assert.equal(locks(w), 6, locked.out);
    call('run', 'locked', 'ac-2', '--inputs', next.inputs);
    const ended = call('step', 'end', 'checks', 'done', '--report', writer, '--attempt',
      'acceptance-check-writer,check-writer,thinking', '--pushed', 'acceptance-lock/main/6');
    assert.equal(ended.status, 0, ended.out);
    const row = ledgerRow(next);
    assert.deepEqual([row.state, row.lock, row.already_met], ['done', 6, green ? ['ac-2'] : []]);
  }
  says(oneLine(skill('writing-acceptance-checks')), 'Change no other check, unless a blocking ' +
    'finding of the review is about it.');
  says(oneLine(section(WORKFLOW, 'The order of the run')), 'After a blocking finding of the ' +
    'check reviewer on a check, each criterion with a check in the same file counts as one of ' +
    '"Checks to write:" for the rest of the session, also with no such line.');
  says(oneLine(skill('checking-acceptance-checks')), 'a finding on a check also has the ' +
    'member `file`: the `path` of its entry, after `<repository>: ` when the entry has a ' +
    '`repository`.');
});

test('a blocking test review of a locked check that reads the clock opens it in the next round', () => {
  // Catches: a locked check that goes red by itself, which the next round of Build never writes
  // again, because the finding of the test review is non-blocking.
  const w = work();
  const { next, call } = keptSession(w);
  const open = path.join(path.dirname(next.inputs), 'open-findings.json');
  const put = (severity, fields) => putOpen(next.inputs, [{
    id: 'f8', stage: 'build', severity, state: 'open', disputed: false, replies: [],
    source: { kind: 'reviewer', name: 'test-reviewer' }, quote: 'now()',
    point: 'A locked check fails later by itself.',
    problem: 'The check of ac-2 reads the clock.', fix: 'Write the check again.',
    proof: 'failing input: the same code a day later.', file: 'tests/header.check.cjs',
    ...fields }]);
  try {
    // The file alone names the check, as the member file or in a text, and not in quoted words.
    const problem = 'The check reads the clock.';
    for (const [fields, line] of [[{ problem }, 'Causes of the run: ac-2.'],
      [{ problem: 'The check tests/header.check.cjs reads the clock.', file: undefined },
        'Causes of the run: ac-2.'],
      [{ problem: 'The feedback "Fix tests/header.check.cjs" is open.', file: undefined },
        'No criterion changed since acceptance-lock version 1.'],
      [{ problem, file: 'web: tests/header.check.cjs' },
        'No criterion changed since acceptance-lock version 1.']]) {
      put('blocking', fields);
      assert.equal(call('changes').lines[0], line, JSON.stringify(fields));
    }
    put('non-blocking');
    assert.equal(call('changes').lines.at(-1), 'No criterion changed since acceptance-lock ' +
      'version 1.');
    put('blocking');
    const listed = call('changes').lines;
    assert.equal(listed[0], 'Causes of the run: ac-2.');
    assert.ok(listed.includes('Checks to write: ac-2.'), listed.join('\n'));
    // The criteria and the plan are those of the done step, which replays without the causes.
    const start = (...more) => {
      assert.equal(call('resume').status, 0);
      return call('step', 'begin', 'checks', 'write-acceptance-checks', '--inputs', next.inputs,
        path.join(next.artifacts, 'acceptance-criteria/main/v1/acceptance-criteria.json'),
        path.join(next.artifacts, 'build-plan/main/v1/build-plan.md'), ...more).lines.at(-1);
    };
    assert.match(start(), /^Replay checks from pass 1: /);
    const causes = path.join(next.artifacts, '.notes', 'check-causes.txt');
    fs.mkdirSync(path.dirname(causes), { recursive: true });
    fs.writeFileSync(causes, `${listed.slice(0, 2).join('\n')}\n`);
    assert.equal(start(causes), 'Run checks as pass 2: start its agent, then run step end.');
    assert.deepEqual(causesOf(next, call), ['ac-2']);
  } finally {
    fs.rmSync(open, { force: true });
  }
  says(oneLine(section(WORKFLOW, 'The order of the run')), 'When `changes` printed "Causes of ' +
    'the run:", write that line and the "Fix first:" and "Why:" lines under it to ' +
    '`<folder>/.notes/check-causes.txt`.');
  const checking = oneLine(skill('checking-tests'));
  says(checking, 'Also `blocking`: a locked check that is a finding of step 5');
  says(checking, 'Its `problem` has the id of each criterion with a check in that file, such ' +
    'as `ac-4`, outside double quotes, and its `fix` is to write the check again');
  // The writer keeps the check of a cause only when the finding is about the code or weakens it.
  says(oneLine(skill('writing-acceptance-checks')), 'When the line is about the code, or ' +
    'weakens what the criterion asks, and the check tests what its criterion asks, keep it');
});

test('changes reads the open findings of the run\'s inputs folder, not of the harness home', () => {
  // Catches: a blocking finding on a locked check that starts no check writer, because changes
  // looks for its file in the harness home, where qory writes none.
  const { next } = keptSession(work());
  const finding = (file) => ({ id: 'f8', stage: 'build', severity: 'blocking', state: 'open',
    disputed: false, replies: [], source: { kind: 'reviewer', name: 'test-reviewer' },
    quote: 'now()', point: 'A locked check fails later by itself.',
    problem: 'The check reads the clock.', fix: 'Write the check again.',
    proof: 'failing input: the same code a day later.', file });
  const none = ['No criterion changed since acceptance-lock version 1.'];
  // The file in the home alone is not read, then or later.
  putOpen(path.join(next.home, 'inputs.json'), [finding('tests/lines.check.cjs')]);
  assert.deepEqual(session(next)('changes').lines, none);
  // A run with no store has no findings to read, also beside such a file.
  putOpen(next.inputs, [finding('tests/header.check.cjs')]);
  const inputs = read(next.inputs);
  const { qory: members } = JSON.parse(inputs);
  fs.writeFileSync(next.inputs, JSON.stringify({ qory: { ...members, start_artifacts: '' } }));
  assert.deepEqual(session(next)('changes').lines, none);
  fs.writeFileSync(next.inputs, inputs);
  const call = session(next);
  const caused = ['Causes of the run: ac-2.', 'Fix first: f8 (blocking, from test-reviewer, ' +
    'tests/header.check.cjs): A locked check fails later by itself.', 'Checks to write: ac-2.',
  'Locked check of ac-2: tests/header.check.cjs',
  'Changes since acceptance-lock version 1: 0 changed, 0 added, 0 removed.'];
  assert.deepEqual(call('changes').lines, caused);
  // step begin records the same cause from the folder of --inputs, and changes still has it.
  assert.equal(call('resume').status, 0);
  assert.equal(call('step', 'begin', 'checks', 'write-acceptance-checks', '--inputs', next.inputs,
    path.join(next.artifacts, 'build-plan/main/v1/build-plan.md')).lines[0],
  'Run checks as pass 2: start its agent, then run step end.');
  assert.deepEqual(causesOf(next, call), ['ac-2']);
  assert.deepEqual(call('changes').lines, caused);
});

test('a return with an open finding keeps the plan, then has its check written again', () => {
  // Catches: a plan-implementation that an open finding on a check stops, or that may not make
  // the change of the plan that the return asks for.
  const w = work();
  const { next } = keptSession(w);
  putOpen(next.inputs, [{ id: 'f1', stage: 'build', severity: 'blocking', state: 'open',
    disputed: false, replies: [], source: { kind: 'reviewer', name: 'acceptance-reviewer' },
    quote: 'the export', point: 'AC-2 is not met.', problem: 'The export has no header line.',
    fix: 'Write the header line.', proof: 'failing input: an export of 1 order.' }]);
  // sessionOf returns the call of a session of the workflow name, as qory writes its inputs.
  const sessionOf = (name) => {
    const { qory: members } = JSON.parse(read(next.inputs));
    fs.writeFileSync(next.inputs, JSON.stringify({ qory: { ...members,
      workflow: { name, judges: false } } }));
    return session(next);
  };
  const caused = ['Causes of the run: ac-2.',
    'Fix first: f1 (blocking, from acceptance-reviewer): AC-2 is not met.',
    'Checks to write: ac-2.', 'Locked check of ac-2: tests/header.check.cjs',
    'Changes since acceptance-lock version 1: 0 changed, 0 added, 0 removed.'];
  const plan = sessionOf('plan-implementation');
  assert.equal(plan('resume').status, 0);
  assert.deepEqual(plan('changes').lines, caused);
  const draft = path.join(next.artifacts, 'build-plan.md');
  const check = () => plan('check', 'build-plan', '--inputs', next.inputs, draft);
  fs.writeFileSync(draft, PLAN.replace('| d-2 | Start', '| d-4 | Start')
    .replace(`\`src/orders.cjs\`, ${H} |`, `\`src/orders.cjs\`, \`src/header.cjs\`, ${H} |`));
  assert.match(read(draft), /`src\/header\.cjs`/);
  const moved = check();
  assert.equal(moved.status, 0, moved.out + moved.err);
  assert.doesNotMatch(moved.out, /No criterion of it changed/);
  fs.writeFileSync(draft, PLAN);
  assert.equal(check().status, 0);
  const ended = plan('end', next.artifacts, '--inputs', next.inputs);
  assert.equal(ended.status, 0, ended.out + ended.err);
  fs.rmSync(draft);
  const checks = sessionOf('write-acceptance-checks');
  assert.equal(checks('resume').status, 0);
  assert.deepEqual(checks('changes').lines, caused);
});

test('a second return with the same finding runs the step checks again, and a stop does not', () => {
  // Catches: a check that still has the problem after the writer wrote it again, whose second
  // return replays the done step, so that no writer starts and Build comes to its limit.
  const order = oneLine(section(WORKFLOW, 'The order of the run'));
  const rule = /After them, for each entry of `inputs` of `work-item show` whose `from` is `return`, in their order, write the line `(Went back: )<id>`, with the `id` of its `version`\. Add this file to the files/
    .exec(order);
  assert.ok(rule, order);
  const w = work();
  const { next, call } = keptSession(w);
  const open = putOpen(next.inputs, [{ id: 'f8', stage: 'build',
    severity: 'blocking', state: 'open', disputed: false, replies: [],
    source: { kind: 'reviewer', name: 'test-reviewer' }, quote: 'now()',
    point: 'A locked check fails later by itself.',
    problem: 'The check of ac-2 reads the clock.', fix: 'Write the check again.',
    proof: 'failing input: the same code a day later.', file: 'tests/header.check.cjs' }]);
  const causes = path.join(next.artifacts, '.notes', 'check-causes.txt');
  // start does steps 1 and 3 of the skill, with the ids of the versions of the returns.
  const start = (...ids) => {
    assert.equal(call('resume').status, 0);
    const lines = call('changes').lines.slice(0, 2);
    assert.equal(lines[0], 'Causes of the run: ac-2.');
    assert.match(lines[1], /^ *Fix first: f8 /);
    fs.mkdirSync(path.dirname(causes), { recursive: true });
    fs.writeFileSync(causes, `${[...lines, ...ids.map((id) => rule[1] + id)].join('\n')}\n`);
    return call('step', 'begin', 'checks', 'write-acceptance-checks', '--inputs', next.inputs,
      path.join(next.artifacts, 'acceptance-criteria/main/v1/acceptance-criteria.json'),
      path.join(next.artifacts, 'build-plan/main/v1/build-plan.md'), causes).lines.at(-1);
  };
  try {
    assert.equal(start('av_21'), 'Run checks as pass 2: start its agent, then run step end.');
    writeFile(next, 'tests/header.check.cjs', `${CHECK_2}// again\n`);
    const writer = report(next, 'acceptance-check-writer-1',
      writerReport([], ['tests/header.check.cjs']));
    const { locked } = lockChecks(next, call);
    assert.equal(locked.status, 0, locked.out);
    call('run', 'locked', 'ac-2', '--inputs', next.inputs);
    const ended = call('step', 'end', 'checks', 'done', '--report', writer, '--attempt',
      'acceptance-check-writer,check-writer,thinking', '--pushed', 'acceptance-lock/main/2');
    assert.equal(ended.status, 0, ended.out);
    fs.cpSync(w.store, next.artifacts, { recursive: true });
    // The session starts again with no new return: the done step replays.
    assert.match(start('av_21'), /^Replay checks from pass 2: /);
    // The second return has the same finding and another version.
    assert.equal(start('av_34'), 'Run checks as pass 3: start its agent, then run step end.');
  } finally {
    fs.rmSync(open, { force: true });
  }
});

// ---- The lock refusal ----------------------------------------------------------------------

test('lock refuses a lock with no check of a criterion planned as Tests, and names it', () => {
  const w = work();
  const call = session(w);
  writeChecks(w, call, { checks: [['ac-1', 'tests/lines.check.cjs', CHECK_1]] });
  const { locked } = lockChecks(w, call);
  assert.equal(locked.status, 0, locked.out);
  assert.equal(locked.lines[0], 'Add a check of ac-2 to acceptance-lock.json, then lock again.');
  assert.equal(locked.lines[1], '  Criteria version 1 plans ac-2 as Tests, and no check of the ' +
    'lock has it.');
  assert.ok(!logOf(w).some((line) => line.startsWith('artifact push acceptance-lock')), logOf(w));
  // A second freeze with no changed check makes no new commit, so the draft keeps its commit.
  const first = JSON.parse(fs.readFileSync(path.join(w.artifacts, 'acceptance-lock.json'), 'utf8'))
    .commit;
  const same = call('freeze', 'checks', '--inputs', w.inputs);
  assert.equal(same.status, 0, same.out);
  assert.match(same.lines.at(-1), /^Froze no new commit for checks: no change; /);
  says(WORKFLOW, 'After "Froze no new commit for checks", keep `commit` as it is.');
  // The writer adds the check of ac-2, and steps 5 to 8 run again: the new freeze commits it
  // on the first commit of the checks, and the lock passes with the new commit.
  writeChecks(w, call);
  const retried = lockChecks(w, call);
  assert.equal(retried.locked.status, 0, retried.locked.out);
  assert.equal(git(w.repo, w.env, 'rev-parse', `${retried.commit}^`), first);
  assert.equal(newest(w, 'acceptance-lock', 'acceptance-lock.json').commit, retried.commit);
  // The skill gives the line to the writer, and the writer's skill sends it the criterion.
  // A criterion that is not planned as Tests needs no check: with ac-2 a demo, the lock passes.
  const demo = work({ criteria: criteriaJson([CRITERIA[0],
    ['ac-2', CRITERIA[1][1], 'Demo: The header']]) });
  const again = session(demo);
  writeChecks(demo, again, { checks: [['ac-1', 'tests/lines.check.cjs', CHECK_1]] });
  const passed = lockChecks(demo, again).locked;
  assert.equal(passed.status, 0, passed.out);
});

// ---- A locked check that does not fail -----------------------------------------------------

const QUESTION = section(WORKFLOW, 'A locked check that does not fail');

test('a check judged wrong 2 times goes back to the writer, and a met criterion goes on', () => {
  // The check of ac-2 passes on the start commit: the code already starts with an empty line,
  // so the check is wrong, and it is wrong in both runs.
  const GREEN = `'use strict';\nconst assert = require('node:assert');\n` +
    "module.exports = [['AC-2: the export starts with a header line', () => {\n" +
    '  assert.ok(true);\n}]];\n';
  const w = work();
  const call = session(w);
  begin(w, call);
  writeChecks(w, call, { checks: [['ac-1', 'tests/lines.check.cjs', CHECK_1]] });
  // The writer's draft has the green check of ac-2 too: its run on the start commit passed.
  writeFile(w, 'tests/header.check.cjs', GREEN);
  listBoth(w);
  const file = path.join(w.artifacts, 'acceptance-lock.json');
  const draft = JSON.parse(fs.readFileSync(file, 'utf8'));
  draft.checks.push({ criterion: 'ac-2', path: 'tests/header.check.cjs',
    command: 'node check-runner.cjs tests/header.check.cjs', failed_with: 1,
      observed: 'The reply shows the new hours.' });
  fs.writeFileSync(file, JSON.stringify(draft));
  assert.equal(lockChecks(w, call).locked.status, 0);
  const first = call('run', 'locked', '--inputs', w.inputs);
  assert.equal(first.status, 0, first.out);
  assert.ok(!first.lines.some((line) => line.includes('ac-1')), first.out);
  assert.ok(first.lines.includes('Write the check of ac-2 again: it did not fail on the start ' +
    'commit.'), first.out);
  assert.match(first.lines.at(-1), /: 1 failed a test, as a new check must, and 1 did not\.$/);
  // The second run, of the wrong check only, is green again.
  const second = call('run', 'locked', 'ac-2', '--inputs', w.inputs);
  assert.equal(second.status, 0, second.out);
  assert.match(second.lines.at(-1), /: 0 failed a test, as a new check must, and 1 did not\.$/);
  // run locked records ac-2, and not ac-1, whose check failed right, as a cause of the run.
  const causes = path.join(w.artifacts, '.reports', 'rewrites', call.run, '0');
  assert.deepEqual(fs.readdirSync(causes).sort(), ['input.json', 'run-locked-1.json',
    'run-locked-2.json']);
  for (const name of ['run-locked-1.json', 'run-locked-2.json']) {
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(causes, name), 'utf8')), ['ac-2']);
  }
  says(oneLine(QUESTION), 'Start the writer with each such check: its path, the lines that ' +
    'both runs printed for it, quoted, and one line. For a check that did not fail, the ' +
    'line is "Write the check of <id> again: it did not fail on the start commit.", as `run ' +
    'locked` prints it. For a check locked as already met, it is the line that `run locked` ' +
    'printed: "Write the check of <id> again: it is locked as already met and did not pass ' +
    'on the start commit."');
  // The guard lets the writer write the check of ac-2 again, as scripts/tool-guard.test.js
  // shows for a record of a cause. The writer writes a check that fails, and the run locks it
  // again by itself.
  writeFile(w, 'tests/header.check.cjs', CHECK_2);
  const ran = call('run', 'targeted', 'tests/header.check.cjs', '--inputs', w.inputs);
  assert.equal(ran.status, 0, ran.out);
  const again = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete again.checks[1].sha256;
  again.checks[1].failed_with = recordOf(w, ran).exit;
  fs.writeFileSync(file, JSON.stringify(again));
  // The check reviewer reviews the new draft, as steps 5 to 8 run again.
  const { file: reviewed } = reviewFile(w, call);
  fs.mkdirSync(path.dirname(reviewed), { recursive: true });
  fs.writeFileSync(reviewed, JSON.stringify({ reviewer: 'check-reviewer', findings: [] }));
  const relocked = lockChecks(w, call).locked;
  assert.equal(relocked.status, 0, relocked.out);
  assert.deepEqual(fs.readdirSync(path.join(w.store, 'acceptance-lock', 'main')).sort(),
    ['v1', 'v2']);
  const rerun = call('run', 'locked', 'ac-2', '--inputs', w.inputs);
  assert.ok(!rerun.lines.some((line) => line.includes('ac-2')), rerun.out);
  assert.match(rerun.lines.at(-1), /: each failed a test, as a new check must before the build\.$/);
  // When the writer finds that the check tests ac-2 and that the start commit already meets
  // it, the writer keeps the check and claims so, check-reviewer judges the claim, and the run
  // goes on with no question once the review is clean.
  says(oneLine(QUESTION), 'do step 6 of "The order of the run". A finding sends the check ' +
    'back to the writer, as step 1 lists; with no start left, end as "Failures" lists.');
  says(oneLine(agent('acceptance-check-writer')), 'list it as `- <ac-N>: kept: the start ' +
    'commit already meets <ac-N>: <what you checked in its code>`');
  says(oneLine(skill('checking-acceptance-checks')), 'the claim holds when the check tests ' +
    'what the criterion asks, and the code of the start commit already does it');
  assert.ok(!agent('acceptance-check-writer').includes('Blocked: the start commit meets'));
  const kept = report(w, 'acceptance-check-writer-2', 'What you read:\n- a\n\nFiles:\n' +
    '- acceptance-lock.json\n\nChecks:\n- ac-1: tests/lines.check.cjs; kept from ' +
    'acceptance-lock version 2\n- ac-2: kept: the start commit already meets ac-2: the export ' +
    'writes the header line\n\ndone\n');
  const reported = call('report', 'acceptance-check-writer', kept);
  assert.equal(reported.status, 0, reported.out);
  // A finding of the reviewer on the claim holds the step until its report is clean.
  const { file: judged } = reviewFile(w, call);
  fs.writeFileSync(judged, wrongCheck('kept: the start commit already meets ac-2'));
  assert.equal(reviewFile(w, call).lines[0], 'Fix the blocking findings on ' +
    'acceptance-lock.json, then start check-reviewer again.');
  call('run', 'locked', 'ac-1', '--inputs', w.inputs);
  const held = call('step', 'end', 'checks', 'done', '--report', kept, '--pushed',
    'acceptance-lock/main/2');
  assert.equal(held.status, 0, held.out);
  fs.writeFileSync(judged, CLEAN);
  // The lock is stored, so the step ends done with the writer's last report, and no question
  // is due.
  const ended = call('step', 'end', 'checks', 'done', '--report', kept, '--pushed',
    'acceptance-lock/main/2');
  assert.equal(ended.status, 0, ended.out);
  assert.ok(!fs.existsSync(path.join(w.artifacts, '.reports', 'questions')));
});

// ---- The rules of check-reviewer -----------------------------------------------------------

const CHECKING = skill('checking-acceptance-checks');

test('a check shares no folder, file or port with a test file that runs at the same time', () => {
  // Catches: checks that delete and fill one temporary folder with a fixed name, and fail when
  // the test tool runs them at the same time.
  says(oneLine(section(skill('writing-acceptance-checks'), 'Where each check goes')), 'A check ' +
    'makes its temporary folder with a new name in each run, and shares no folder or file ' +
    'that it writes, and no port that it listens on, with another test file.');
  // The finding blocks: it stands before the finding marked `no break`.
  says(oneLine(section(CHECKING, 'Review of the checks')), 'a check whose temporary folder has ' +
    'a fixed name, or that shares a folder or file that it writes, or a port that it ' +
    'listens on, with another test file, is such a finding too. A check that compares');
});

test('a check compares with no state before the change, and passes after later changes', () => {
  // Catches: a check with a copy of the state before the change, which fails at the next update
  // of any package, and a writer or a reviewer that keeps such a check.
  const writing = skill('writing-acceptance-checks');
  says(oneLine(section(writing, 'What a check tests')), '- A check asserts what the product ' +
    'does, so it also passes after later ordinary changes of the project, such as an update of ' +
    'another package. It compares with no copy, hash or count of the state before the change, ' +
    'and asserts a version as the lowest one. When only such a comparison can show a ' +
    'criterion, report `Blocked: needs a change to criterion <ac-N>: <the change>`.');
  says(oneLine(section(writing, 'The draft in change mode')), 'A line on a check that a later ' +
    'ordinary change makes fail weakens nothing: write that check again.');
  const review = oneLine(section(CHECKING, 'Review of the checks'));
  says(review, 'A check that a later ordinary change of the project makes fail, such as an ' +
    'update of another package, is such a finding: one that compares with a copy, a hash or a ' +
    'count of the state before the change, or with an exact version in place of the lowest ' +
    'one. A "Fix first:" line on such a check weakens no criterion.');
  // The lowest version of a criterion is no weaker check, in no review.
  says(review, 'A version asserted as the lowest one does not differ from its criterion.');
  says(oneLine(section(skill('judging-criteria'), 'Review of the matrix')), 'A check that ' +
    'asserts the version of the criterion as the lowest one asserts its outcome.');
});

test('a check that opens the app also runs with the test config of the project', () => {
  // Catches: a check that stops without QORY_APP_ADDRESS, so the project's documented test
  // command fails on it, and a rule that refuses such a check when it passes at the freeze.
  says(oneLine(section(skill('writing-acceptance-checks'), 'What a check tests')), 'When that ' +
    'is not set, it takes the address of the project\'s test config, if it has one. It never ' +
    'writes one. It fails on the start commit when no app runs there; when it passes, it is ' +
    '`already_met` like any other check.');
  const review = oneLine(section(CHECKING, 'Review of the checks'));
  says(review, 'When it passes, it is `already_met` like any other check.');
  says(review, 'So is a check that stops without `QORY_APP_ADDRESS` though the project\'s ' +
    'test config has an address.');
});

test('no rule of check-reviewer or of the writer asks to list a helper in the lock', () => {
  // Catches: a rule of the reviewer or of the writer that asks to list a helper in the lock,
  // which `lock` refuses with the line of the schema, so that the writer and the reviewer loop.
  for (const text of [CHECKING, skill('writing-acceptance-checks'),
    agent('check-reviewer'), agent('acceptance-check-writer')]) {
    assert.ok(!/support|test tool/.test(text), /.*(?:support|test tool).*/.exec(text));
  }
  const text = oneLine(section(CHECKING, 'Review of the checks'));
  says(oneLine(section(skill('writing-acceptance-checks'), 'The helpers')), 'The lock holds ' +
    'only the files of the checks, so list no helper in the draft.');
  says(text, '7. A note or a "Fix first:" line that concerns the checks is applied, except ' +
    'for a kept check whose why holds. A check that follows a line which weakens what the ' +
    'criterion asks is such a finding.');
  says(text, 'A check whose command or files change the setup of the tests, such as a flag or ' +
    'a variable in the command that the targeted row lacks, is such a finding.');
  // A finding marked break fails the push, so the run locks nothing.
  says(read(CORE, 'skills/running-a-workflow/SKILL.md'), 'A finding marked `break` fails a ' +
    'push: push no <output>');
  // report records the report with such a finding as that of check-reviewer.
  const w = work();
  const call = session(w);
  const finding = 'What you read:\n- acceptance-lock.json\n\nFindings:\n' +
    '1. Quote: "writeFileSync(\'vitest.config.ts\'"\n' +
    '   Problem: The check of AC-1 writes to the config of the test runner.\n' +
    '   Fix: The check leaves the config as it is.\n' +
    '   Point: The acceptance check of the line count changes the setup of every other ' +
    'test, so their results no longer show what the code does.\n' +
    '   Marks: writer, no direction, break\n\n' +
    'changes-needed\n';
  const result = call('report', 'check-reviewer', report(w, 'check-reviewer-1', finding));
  assert.equal(result.status, 0, result.out);
});

test('a helper is no locked file: lock --verify and run locked pass a changed one', () => {
  // The lock holds the checks alone. A change to a helper is for Build's test review and the
  // tamper review of Verify, which read each change to a test file.
  const w = work();
  const call = session(w);
  writeChecks(w, call);
  assert.equal(lockChecks(w, call).locked.status, 0);
  // A later step changes only the helper. No call stops on it, and both checks run.
  writeFile(w, 'tests/helpers/orders.cjs',
    "'use strict';\nmodule.exports = { orders: () => [] };\n");
  const verify = call('lock', '--verify');
  assert.equal(verify.status, 0, verify.out);
  const ran = call('run', 'locked', '--inputs', w.inputs);
  assert.match(ran.lines.at(-1), /^Ran 2 locked checks of acceptance-lock version 1 on /,
    ran.out);
  // A changed check is a changed locked file: run locked runs no check then, and the skill
  // ends the run as Failures lists.
  writeFile(w, 'tests/lines.check.cjs', `${CHECK_1}// changed\n`);
  const changed = call('lock', '--verify');
  assert.equal(changed.status, 1, changed.out);
  assert.equal(changed.lines[0], 'Restore "tests/lines.check.cjs".');
  const none = call('run', 'locked', '--inputs', w.inputs);
  assert.equal(none.status, 1, none.out);
  assert.match(none.lines.at(-1), /^Ran no locked check on [0-9a-f]+/);
  assert.match(oneLine(section(WORKFLOW, 'The run on the start commit')),
    /or a last line that starts with "Ran no locked check", end as "Failures" lists\./);
});

test('the writer and the reviewer take a new check beside a file that a row lists', () => {
  says(section(skill('writing-acceptance-checks'), 'Where each check goes'), 'In that ' +
    'proposal, a row that lists a file, such as `tests/export.test.ts`, also matches a new ' +
    'path in the same folder whose name is the same from its first dot, such as ' +
    '`tests/export-header.test.ts`.');
  says(section(CHECKING, 'Review of the checks'), 'a row that lists a file also matches a new ' +
    'path in the same folder whose name is the same from its first dot.');
});

test('the writer gives each check a path that a targeted row matches', () => {
  // run targeted, probe and lock stop on a check path that no targeted row matches, that two
  // rows match, or with a first -; checks of two criteria share no folder of a
  // {folder} row.
  const command = section(skill('writing-acceptance-checks'), 'The command');
  says(command, 'Give each check a path that exactly one targeted row matches, with no `-` ' +
    'first: `run targeted`, `probe` and `lock` stop on another path.');
  says(command, 'Put checks of two criteria that share a folder under a `{folder}` row in one ' +
    'test file, or in separate folders.');
});

test('check-reviewer reports a skip, xfail or only mark, and a skipped test is red', () => {
  const text = oneLine(section(CHECKING, 'Review of the checks'));
  says(text, 'A test of a check with a skip, xfail or only mark, such as `test.skip`, ' +
    '`it.only`, `xit`, `@pytest.mark.skip`, `@pytest.mark.xfail`, `t.Skip()` or `@Disabled`, ' +
    'is such a finding.');
  says(skill('writing-acceptance-checks'), 'A check has no skip, xfail or only mark');
  // A check whose test is skipped does not count as a check that fails: its run is red for the
  // skip, with no failed test.
  const w = work();
  const call = session(w);
  const passing = "'\"/>');";
  const runner = RUNNER.replace(passing,
    "'\"' + (name.includes('skip') ? '><skipped/></testcase>' : '/>'));");
  assert.notEqual(runner, RUNNER);
  writeFile(w, 'check-runner.cjs', runner);
  writeFile(w, 'tests/lines.check.cjs', "module.exports = [['skip AC-1', () => {}]];\n");
  const ran = call('run', 'targeted', 'tests/lines.check.cjs', '--inputs', w.inputs);
  assert.equal(ran.status, 1, ran.out);
  assert.equal(ran.lines[0], 'Remove the skip from the skipped test, or end the step as failed.');
  assert.ok(!ran.lines.some((line) => line.startsWith('Fix the code or the test of each failed')));
  const finding = 'What you read:\n- tests/lines.check.cjs\n\nFindings:\n' +
    '1. Quote: "skip AC-1"\n   Problem: The test of the check of AC-1 has a skip mark.\n' +
    '   Fix: The check has no skip mark.\n' +
    '   Point: The acceptance check of the line count skips its test, so it shows nothing.\n' +
    '   Marks: writer, no direction, break\n\nchanges-needed\n';
  assert.equal(call('report', 'check-reviewer', report(w, 'check-reviewer-1', finding)).status, 0);
});

// A red run that the step checks needs ends with DESIGNED; no other red run does, nor the same
// run outside that step or off the start commit. A red result exits 0, so that the runtime
// records no failed tool call, and a run with no result exits 1. The record stays red.
test('run targeted in the step checks says when its check failed a test', () => {
  const DESIGNED = 'The check failed a test, as a new check must before the build.';
  const red = (ran, status, designed = false) => {
    assert.equal(ran.status, status, ran.out);
    assert.match(ran.lines.at(-1), /: red[,.]/, ran.out);
    assert.equal(ran.lines.at(-1).endsWith(DESIGNED), designed, ran.out);
    assert.equal(recordOf(w, ran).state, 'red');
  };
  const targeted = (...paths) => call('run', 'targeted', ...paths, '--inputs', w.inputs);
  // FILED names the file of each test, so a failed file runs again alone.
  const FILED = RUNNER.replace(/classname="' \+ file \+ '"/g,
    'classname="\' + file + \'" file="\' + file + \'"');
  assert.notEqual(FILED, RUNNER);
  const w = work();
  const call = session(w);
  begin(w, call);
  writeFile(w, 'tests/lines.check.cjs', CHECK_1);
  writeFile(w, 'tests/header.check.cjs', CHECK_2);
  // RUNNER names the file of a test only as its classname, as vitest does. A failed test of
  // the check exits 0 with no finding, and its file does not run again, as its run alone is
  // the same command.
  for (const runner of [RUNNER, FILED]) {
    writeFile(w, 'check-runner.cjs', runner);
    const ran = targeted('tests/lines.check.cjs');
    red(ran, 0, true);
    assert.ok(!ran.lines.some((line) => line.startsWith('Fix ')), ran.out);
    // The writer checks why the test failed, so the results are named here too.
    assert.ok(ran.lines.includes('Read the test results in .reports/runs/' +
      `${recordOf(w, ran).result_files[0]}.`), ran.out);
    assert.deepEqual([recordOf(w, ran).reruns, recordOf(w, ran).logs.length], [[], 1]);
  }
  says(oneLine(skill('running-checks')), 'and no failed test in another file that the result ' +
    'file names. A failed test whose file the result file does not name counts only when a ' +
    'word of the command is the path of the check. A green run there ends with "A new check ' +
    'must fail a test before the build."');
  // Two paths do not end so: the writer runs one check per call.
  red(targeted('tests/lines.check.cjs', 'tests/header.check.cjs'), 0);
  // A failed test in another file that the result file names does not end so, with or
  // without a file of the check's own tests.
  writeFile(w, 'tests/header.check.cjs', "module.exports = [['AC-2 passes', () => {}]];\n");
  writeFile(w, 'check-runner.cjs', FILED.replace("fs.mkdirSync('reports'",
    "failed += 1;\ncases.push('<testcase classname=\"tests/other.cjs\" name=\"other\" " +
    "file=\"tests/other.cjs\"><failure message=\"x\"/></testcase>');\nfs.mkdirSync('reports'"));
  red(targeted('tests/header.check.cjs'), 0);
  writeFile(w, 'check-runner.cjs', RUNNER.replace("fs.mkdirSync('reports'",
    "failed += 1;\ncases.push('<testcase classname=\"tests/other.cjs\" name=\"other\" " +
    "file=\"tests/other.cjs\"><failure message=\"x\"/></testcase>');\nfs.mkdirSync('reports'"));
  red(targeted('tests/lines.check.cjs'), 0);
  // A skip beside a failed test of its file is a result of that failure, which exits 0. Zero
  // tests and no result file exit 1, and a check that passes is a result, which exits 0.
  writeFile(w, 'tests/header.check.cjs', "module.exports = [['skip AC-2', () => {}],\n" +
    "  ['AC-2 fails', () => { throw new Error('missing'); }]];\n");
  writeFile(w, 'check-runner.cjs', FILED.replace("'\"/>');",
    "'\"' + (name.includes('skip') ? '><skipped/></testcase>' : '/>'));"));
  red(targeted('tests/header.check.cjs'), 0);
  writeFile(w, 'check-runner.cjs', FILED);
  writeFile(w, 'tests/header.check.cjs', 'module.exports = [];\n');
  red(targeted('tests/header.check.cjs'), 1);
  writeFile(w, 'tests/header.check.cjs', "module.exports = [['AC-2 passes', () => {}]];\n");
  const green = targeted('tests/header.check.cjs');
  assert.equal(green.status, 0, green.out);
  assert.match(green.lines.at(-1), /: green, 1 test\. A new check must fail a test before the /);
  assert.equal(recordOf(w, green).state, 'green');
  writeFile(w, 'check-runner.cjs', "'use strict';\nprocess.exit(1);\n");
  red(targeted('tests/lines.check.cjs'), 1);
  writeFile(w, 'check-runner.cjs', FILED);
  // Off the start commit, the same red check does not end so.
  git(w.repo, w.env, 'add', '-A');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Later');
  red(targeted('tests/lines.check.cjs'), 0);
  git(w.repo, w.env, 'reset', '-q', '--soft', w.start);
  red(targeted('tests/lines.check.cjs'), 0, true);
  // With no running row of the step checks, as after the step ends, it does not end so, and a
  // green check has no line of the step.
  assert.equal(call('step', 'end', 'checks', 'failed').status, 0);
  red(targeted('tests/lines.check.cjs'), 0);
  writeFile(w, 'tests/header.check.cjs', "module.exports = [['AC-2 passes', () => {}]];\n");
  const after = targeted('tests/header.check.cjs');
  assert.equal(after.status, 0, after.out);
  assert.match(after.lines.at(-1), /: green, 1 test\.$/);
});

test('run targeted in the step checks says so too after a member\'s session took a commit back',
  () => {
    // Catches: a new check that fails as it must, with no line that says so, as the start commit
    // is gone and HEAD is the commit before it.
    const DESIGNED = 'The check failed a test, as a new check must before the build.';
    const w = work();
    let walled = false;
    const call = session(w, { walled: () => walled });
    begin(w, call);
    git(w.repo, w.env, 'add', '-A');
    git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m',
      'Changes left');
    const inputs = JSON.parse(fs.readFileSync(w.inputs, 'utf8'));
    inputs.qory.session = 1;
    inputs.qory.repositories = ['example-org/web'];
    inputs.qory.start_commits[0].commit = git(w.repo, w.env, 'rev-parse', 'HEAD').trim();
    fs.writeFileSync(w.inputs, JSON.stringify(inputs));
    fs.copyFileSync(w.inputs, path.join(w.home, 'inputs.json'));
    git(w.repo, w.env, 'reset', '-q', '--soft', w.start);
    writeFile(w, 'tests/lines.check.cjs', CHECK_1);
    const ends = () => {
      const ran = call('run', 'targeted', 'tests/lines.check.cjs', '--inputs', w.inputs);
      assert.match(ran.lines.at(-1), /: red[,.]/, ran.out);
      return ran.lines.at(-1).endsWith(DESIGNED);
    };
    assert.equal(ends(), true);
    walled = true;
    assert.equal(ends(), false);
  });

// A run that ran out of memory shows no missing outcome, so it is not the failure that a new
// check needs: with a failed test in the Result file, and when only the failed file, run again
// alone, ran out of memory.
test('run in the step checks: a check that ran out of memory did not fail as a new check must',
  () => {
    // The Rerun command starts alone.cjs, which raises oom_kill as the kernel does.
    const w = work({ plan: PLAN.replace('| junit | none |',
      '| junit | `node alone.cjs {file} {name}` |') });
    const events = path.join(w.artifacts, 'memory-events');
    const rise = `require('node:fs').writeFileSync(${JSON.stringify(events)}, 'oom_kill 1\\n');\n`;
    const call = session(w, { memoryEvents: events });
    begin(w, call);
    writeFile(w, 'tests/lines.check.cjs', CHECK_1);
    const filed = RUNNER.replace(/classname="' \+ file \+ '"/g,
      'classname="\' + file + \'" file="\' + file + \'"');
    writeFile(w, 'alone.cjs', `${rise}process.exit(1);\n`);
    for (const [runner, counts] of [[filed.replace("const cases", `${rise}const cases`), null],
      [filed, { tests: 1, failed: 1, skipped: 0 }]]) {
      fs.writeFileSync(events, 'oom_kill 0\n');
      writeFile(w, 'check-runner.cjs', runner);
      const ran = call('run', 'targeted', 'tests/lines.check.cjs', '--inputs', w.inputs);
      assert.equal(ran.status, 1, ran.out);
      assert.ok(ran.lines.some((line) => line.startsWith('Make the targeted command use less ' +
        'memory, ')), ran.out);
      assert.match(ran.lines.at(-1), /: red[,.]/);
      assert.ok(!ran.lines.at(-1).includes('as a new check must'), ran.out);
      assert.deepEqual([recordOf(w, ran).oom_killed, recordOf(w, ran).counts], [true, counts]);
    }
  });

// A failed test with no file in the result file is the check's only when the command ran the
// check's path: a command of {folder} runs more than the check.
test('run targeted in the step checks is red with no line of the step for an unnamed failure ' +
  'beside a passing one', () => {
  const w = work({ plan: PLAN.replace('`node check-runner.cjs` | `**`',
    '`node check-runner.cjs {folder}` | `**`') });
  const call = session(w);
  begin(w, call);
  writeFile(w, 'tests/header.check.cjs', "module.exports = [['AC-2 passes', () => {}]];\n");
  // The runner of the folder: the check passes, and a test of another file, with no file
  // attribute, fails.
  writeFile(w, 'check-runner.cjs', "'use strict';\nconst fs = require('node:fs');\n" +
    "fs.mkdirSync('reports', { recursive: true });\n" +
    "fs.writeFileSync('reports/junit.xml', '<testsuite tests=\"2\" failures=\"1\">' +\n" +
    "  '<testcase classname=\"tests/header.check.cjs\" name=\"AC-2 passes\"/>' +\n" +
    "  '<testcase classname=\"tests/other.cjs\" name=\"other\"><failure message=\"x\"/>' +\n" +
    "  '</testcase></testsuite>');\nprocess.exit(1);\n");
  const ran = call('run', 'targeted', 'tests/header.check.cjs', '--inputs', w.inputs);
  assert.equal(ran.status, 0, ran.out);
  assert.match(ran.lines.at(-1), /on [0-9a-f]{12} with uncommitted changes: red, 2 tests\.$/,
    ran.out);
  assert.equal(recordOf(w, ran).command, 'node check-runner.cjs tests');
});

// A command can give the path in a word such as --spec={path}: the word after its "=" is the
// path of the check, so the command ran the check, and a failure with no file counts.
test('run targeted in the step checks reads the path of a --flag={path} word', () => {
  const w = work({ plan: PLAN.replace('`node check-runner.cjs` | `**`',
    '`node check-runner.cjs --spec={path}` | `**`') });
  const call = session(w);
  begin(w, call);
  const runner = RUNNER.replace('for (const file of process.argv.slice(2)) {',
    "for (const file of process.argv.slice(2).map((word) => word.replace(/^--spec=/, ''))) {");
  assert.notEqual(runner, RUNNER);
  writeFile(w, 'check-runner.cjs', runner);
  writeFile(w, 'tests/lines.check.cjs', CHECK_1);
  const ran = call('run', 'targeted', 'tests/lines.check.cjs', '--inputs', w.inputs);
  assert.equal(recordOf(w, ran).command, 'node check-runner.cjs --spec=tests/lines.check.cjs');
  assert.equal(ran.status, 0, ran.out);
  assert.ok(ran.lines.at(-1).endsWith('The check failed a test, as a new check must before the ' +
    'build.'), ran.out);
});

// Catches a moved submodule, committed by the step checks, that its ignore setting hides from
// the comparison of the tests of a shared check file.
test('a moved submodule with ignore = all can change what the tests of a criterion check', () => {
  const w = work();
  const { LIBRARY } = require(path.join(__dirname,
    '../modules/core/skills/running-a-workflow/lib/registry.cjs'));
  const { sameTests } = require(path.join(SOFTWARE,
    'skills/running-a-software-workflow/lib/own-tests.cjs'))(LIBRARY);
  writeFile(w, '.gitmodules', '[submodule "sub"]\n\tpath = sub\n' +
    '\turl = https://example.com/sub.git\n\tignore = all\n');
  writeFile(w, 'tests/shared.check.cjs', SHARED);
  git(w.repo, w.env, 'add', '.gitmodules', 'tests');
  const at = (digit) => {
    git(w.repo, w.env, 'update-index', '--add', '--cacheinfo', `160000,${digit.repeat(40)},sub`);
    git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'checks');
    return git(w.repo, w.env, 'rev-parse', 'HEAD');
  };
  const check = { criterion: 'ac-2', path: 'tests/shared.check.cjs',
    sha256: crypto.createHash('sha256').update(SHARED).digest('hex') };
  const lock = (commit) => ({ commit, checks: [check] });
  const [old, now] = [lock(at('1')), lock(at('2'))];
  const io = { cwd: w.repo, env: w.env };
  assert.equal(sameTests(io, old, old, check, check), true);
  assert.equal(sameTests(io, old, now, check, check), false);
});

// The "Files:" of every report of the writer in the run must list each path that changed since
// the base of the step: step end finds a change that none lists, as a line for the writer.
test('step end checks done finds a change that no report of the writer lists', () => {
  const UNDO = 'Undo each change that no report of the writer lists under "Files:", or list ' +
    'it there.';
  const w = work();
  const call = session(w);
  begin(w, call);
  const items = writeChecks(w, call);
  const ask = () => call('step', 'end', 'checks', 'done');
  // No report yet: each check is unlisted.
  let ran = ask();
  assert.equal(ran.status, 1, ran.out);
  assert.equal(ran.lines[0], UNDO);
  assert.equal(ran.lines[1], '  2 changed paths are in no such list, such as ' +
    '"tests/header.check.cjs".');
  // The first start lists one check, and a second start the other, with code marks: the union
  // counts.
  report(w, 'acceptance-check-writer-1', writerReport(items, ['tests/lines.check.cjs']));
  ran = ask();
  assert.equal(ran.lines[1], '  1 changed path is in no such list, such as ' +
    '"tests/header.check.cjs".');
  report(w, 'acceptance-check-writer-2', writerReport(items, ['`tests/header.check.cjs`']));
  assert.ok(!ask().lines.includes(UNDO));
  // A change to a tracked file that no report lists.
  writeFile(w, 'src/orders.cjs', `${ORDERS}// changed\n`);
  ran = ask();
  assert.equal(ran.status, 1, ran.out);
  assert.equal(ran.lines[1], '  1 changed path is in no such list, such as "src/orders.cjs".');
  writeFile(w, 'src/orders.cjs', ORDERS);
  assert.ok(!ask().lines.includes(UNDO));
  // A report of another agent counts for nothing.
  report(w, 'software-developer-1', writerReport(items, ['tests/extra.check.cjs']));
  writeFile(w, 'tests/extra.check.cjs', CHECK_2);
  assert.equal(ask().lines[1], '  1 changed path is in no such list, such as ' +
    '"tests/extra.check.cjs".');
});

// A writer can list a path from the working folder, or absolute, and git lists each from the
// top of the checkout. A Result file that git does not ignore, a file under .qory/ that git
// tracks, and the reports of the agent that roles.json binds to the role check-writer count.
test('step end checks done reads listed paths from the top, and leaves out results', () => {
  const UNDO = 'Undo each change that no report of the writer lists under "Files:", or list ' +
    'it there.';
  const results = 'out/junit.xml';
  const w = work({ plan: PLAN.replace(/reports\/junit\.xml/g, results) });
  const call = session(w);
  begin(w, call);
  const ask = () => call('step', 'end', 'checks', 'done');
  writeFile(w, 'tests/lines.check.cjs', CHECK_1);
  writeFile(w, 'tests/new/header.check.cjs', CHECK_2);
  // Absolute paths: one through a link to the checkout, one through its real path, and a
  // deleted file through the link, which has no real path of its own.
  const link = path.join(path.dirname(w.repo), `link-${path.basename(w.repo)}`);
  fs.symlinkSync(w.repo, link);
  fs.rmSync(path.join(w.repo, 'README.md'));
  report(w, 'acceptance-check-writer-1', writerReport([], [
    path.join(link, 'tests', 'lines.check.cjs'),
    path.join(fs.realpathSync(w.repo), 'tests', 'new', 'header.check.cjs'),
    path.join(link, 'README.md')]));
  let ran = ask();
  assert.ok(!ran.lines.includes(UNDO), ran.out);
  // The Result file of the plan, untracked and not ignored, is the output of a check.
  writeFile(w, results, '<testsuite tests="0"/>');
  assert.match(git(w.repo, w.env, 'status', '--porcelain', '--untracked-files=all'),
    /^\?\? out\/junit\.xml$/m);
  ran = ask();
  assert.ok(!ran.lines.includes(UNDO), ran.out);
  // A file under .qory/ that git tracks shows only in the diff from the base.
  writeFile(w, '.qory/kept.txt', 'kept\n');
  git(w.repo, w.env, 'add', '-f', '.qory/kept.txt', 'tests');
  git(w.repo, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Checks');
  assert.match(git(w.repo, w.env, 'diff', '--name-only', w.start), /^\.qory\/kept\.txt$/m);
  ran = ask();
  assert.ok(!ran.lines.includes(UNDO), ran.out);
  // roles.json binds the role to another agent: only its reports count.
  fs.writeFileSync(path.join(w.home, 'roles.json'), JSON.stringify({ roles: [
    { role: 'agents/check-writer', agent: 'orders-check-writer' }] }));
  ran = ask();
  assert.equal(ran.lines[0], UNDO, ran.out);
  report(w, 'orders-check-writer-1', writerReport([], ['tests/lines.check.cjs',
    'tests/new/header.check.cjs', 'README.md']));
  ran = ask();
  assert.ok(!ran.lines.includes(UNDO), ran.out);
});

// A session in a folder below the top: a listed path is from that folder. An absolute Result
// file is the output of a check too.
test('step end checks done reads listed paths from a working folder below the top', () => {
  const UNDO = 'Undo each change that no report of the writer lists under "Files:", or list ' +
    'it there.';
  const w = work({ plan: (one) => PLAN.replace(/reports\/junit\.xml/g,
    path.join(fs.realpathSync(one.repo), 'out', 'junit.xml')) });
  fs.mkdirSync(path.join(w.repo, 'tests'), { recursive: true });
  const call = session(w, { cwd: path.join(w.repo, 'tests') });
  begin(w, call);
  const ask = () => call('step', 'end', 'checks', 'done');
  writeFile(w, 'tests/lines.check.cjs', CHECK_1);
  report(w, 'acceptance-check-writer-1', writerReport([], ['lines.check.cjs']));
  let ran = ask();
  assert.ok(!ran.lines.includes(UNDO), ran.out);
  writeFile(w, 'out/junit.xml', '<testsuite tests="0"/>');
  ran = ask();
  assert.ok(!ran.lines.includes(UNDO), ran.out);
  // The same name at the top is another file.
  writeFile(w, 'lines.check.cjs', CHECK_1);
  ran = ask();
  assert.deepEqual(ran.lines.slice(0, 2), [UNDO, '  1 changed path is in no such list, such ' +
    'as "lines.check.cjs".'], ran.out);
});

// ---- The scope of the step checks ----------------------------------------------------------

// scoped asserts that scope checks exits 0, as it does also with findings, and that its last
// line says whether a path is outside the scope: "Checked" with one, "Passed" with none.
function scoped(result, outside) {
  assert.equal(result.status, 0, result.out);
  assert.match(result.lines.at(-1), outside ? /^Checked .* [1-9]\d* outside\.$/ : /^Passed: /,
    result.out);
}

// freezes asserts that freeze checks exits 0, as it does also with findings, and that its last
// line starts with "Froze nothing" exactly when found.
function freezes(result, found) {
  assert.equal(result.status, 0, result.out);
  assert.equal(/^Froze nothing/.test(result.lines.at(-1)), found, result.out);
}

test('scope checks takes the Files of the rows with a check, and refuses another row', () => {
  const w = work();
  const call = session(w);
  writeFile(w, 'tests/lines.check.cjs', CHECK_1);
  writeFile(w, 'tests/header.check.cjs', CHECK_2);
  const passed = call('scope', 'checks', '--inputs', w.inputs);
  assert.equal(passed.status, 0, passed.out);
  assert.deepEqual(passed.lines, ['Passed: 2 changed paths in the files of the acceptance ' +
    'checks, 0 commits with no key.']);
  // docs/export.md is in the Files of d-3, whose Check is n/a.
  writeFile(w, 'docs/export.md', 'The export.\n');
  const refused = call('scope', 'checks', '--inputs', w.inputs);
  assert.equal(refused.status, 0, refused.out);
  assert.equal(refused.lines[0], 'Undo the change to "docs/export.md", or end the step as ' +
    'failed: it is outside the scope.');
  assert.equal(refused.lines[2], '  tests/lines.check.cjs, tests/fixtures/, ' +
    'tests/header.check.cjs.');
  const frozen = call('freeze', 'checks', '--inputs', w.inputs);
  assert.equal(frozen.status, 0, frozen.out);
  assert.equal(frozen.lines.at(-1), 'Froze nothing: 1 changed path is outside the files of ' +
    'the acceptance checks.');
  // A step id that the ledger does not have is refused.
  assert.equal(call('scope', 'check', '--inputs', w.inputs).status, 2);
});

test('scope checks refuses the code under test of a row with a check, and any Files cell', () => {
  const w = work();
  const call = session(w);
  writeFile(w, 'tests/lines.check.cjs', CHECK_1);
  // A helper below the folder of the Files of d-1, which contains its Check path, is in.
  writeFile(w, 'tests/fixtures/orders.json', '[]\n');
  scoped(call('scope', 'checks', '--inputs', w.inputs), false);
  // src/orders.cjs is in the Files of d-1 and d-2, rows with a check, but it is code under test.
  writeFile(w, 'src/orders.cjs', `${ORDERS}// changed\n`);
  const refused = call('scope', 'checks', '--inputs', w.inputs);
  assert.equal(refused.status, 0, refused.out);
  assert.equal(refused.lines[0], 'Undo the change to "src/orders.cjs", or end the step as ' +
    'failed: it is outside the scope.');
  assert.ok(!refused.lines.join('\n').includes('  src/orders.cjs,'), refused.out);
  const frozen = call('freeze', 'checks', '--inputs', w.inputs);
  assert.equal(frozen.status, 0, frozen.out);
  assert.equal(frozen.lines.at(-1), 'Froze nothing: 1 changed path is outside the files of ' +
    'the acceptance checks.');
  // The step of a deliverable still takes the whole Files cell.
  const deliverable = call('scope', 'deliverable:d-1', '--inputs', w.inputs);
  assert.equal(deliverable.status, 0, deliverable.out);
  assert.match(deliverable.out, /^Passed: 3 changed paths in the files of d-1/m);
});

test('scope checks takes a helper folder below the first folder of the Check path', () => {
  const rule = 'its Check path, and each folder of its Files that is the first folder of the ' +
    'Check path or lies below it (`src/` and `src/test/resources/` for ' +
    '`src/test/java/x/FooTest.java`), unless the folder contains a Files entry of any row ' +
    'that is a file and no Check path, such as `src/` with `src/a.ts`; a Check path with no ' +
    'folder adds none. A code folder that contains its check, such as `src/export/` for ' +
    '`src/export/export.test.ts`, is in scope, and `check-reviewer` reports a write there to ' +
    'code under test';
  for (const text of [skill('checking-acceptance-checks')]) says(text, rule);
  // Check tests/lines.check.cjs, Files src/orders.cjs, tests/helpers/ and the Check path.
  const plan = PLAN.replace('`src/orders.cjs`, `tests/fixtures/`,',
    '`src/orders.cjs`, `tests/helpers/`,');
  assert.notEqual(plan, PLAN);
  const w = work({ plan });
  const call = session(w);
  writeFile(w, 'tests/lines.check.cjs', CHECK_1);
  writeFile(w, 'tests/helpers/h.js', 'module.exports = {};\n');
  scoped(call('scope', 'checks', '--inputs', w.inputs), false);
  const frozen = call('freeze', 'checks', '--inputs', w.inputs);
  assert.equal(frozen.status, 0, frozen.out);
  // The code under test of the row is still outside the scope.
  writeFile(w, 'src/orders.cjs', `${ORDERS}// changed\n`);
  const refused = call('scope', 'checks', '--inputs', w.inputs);
  assert.equal(refused.status, 0, refused.out);
  assert.equal(refused.lines[0], 'Undo the change to "src/orders.cjs", or end the step as ' +
    'failed: it is outside the scope.');
  freezes(call('freeze', 'checks', '--inputs', w.inputs), true);
  // A folder outside the folder of the Check path is not in the scope.
  const other = PLAN.replace('`src/orders.cjs`, `tests/fixtures/`,',
    '`src/orders.cjs`, `helpers/`,');
  const x = work({ plan: other });
  writeFile(x, 'tests/lines.check.cjs', CHECK_1);
  writeFile(x, 'helpers/h.js', 'module.exports = {};\n');
  scoped(session(x)('scope', 'checks', '--inputs', x.inputs), true);
  // A Check path with no folder adds no folder of the Files, though d-1 lists tests/fixtures/.
  const flat = PLAN.replace(`\`tests/fixtures/\`, ${L} | ${L} |`,
    '`tests/fixtures/`, `lines.check.cjs` | `lines.check.cjs` |');
  assert.notEqual(flat, PLAN);
  const y = work({ plan: flat });
  writeFile(y, 'lines.check.cjs', CHECK_1);
  scoped(session(y)('scope', 'checks', '--inputs', y.inputs), false);
  writeFile(y, 'tests/fixtures/n.js', 'module.exports = {};\n');
  const nofolder = session(y)('scope', 'checks', '--inputs', y.inputs);
  assert.equal(nofolder.status, 0, nofolder.out);
  assert.equal(nofolder.lines[0], 'Undo the change to "tests/fixtures/n.js", or end the step as ' +
    'failed: it is outside the scope.');
});

// planOf returns PLAN with the rows of ## Deliverables set to rows, each [files, check].
function planOf(rows) {
  const head = PLAN.slice(0, PLAN.indexOf('| d-1 |'));
  const tail = PLAN.slice(PLAN.indexOf('\n## Commands'));
  const body = rows.map(([files, check], at) => `| d-${at + 1} | Change ${at + 1}. | ${Q1} | ` +
    `${files} | ${check} |`).join('\n');
  return `${head}${body}\n${tail}`;
}

test('scope checks refuses the code under test near the check, as src/ or src/main/', () => {
  // Case A: the check sits in src/ with the code under test src/a.cjs, and src/ is listed.
  const a = work({ plan: planOf([['`src/a.cjs`, `src/`', '`src/a.test.cjs`']]) });
  writeFile(a, 'src/a.test.cjs', CHECK_1);
  scoped(session(a)('scope', 'checks', '--inputs', a.inputs), false);
  writeFile(a, 'src/a.cjs', "'use strict';\n");
  const refusedA = session(a)('scope', 'checks', '--inputs', a.inputs);
  assert.equal(refusedA.status, 0, refusedA.out);
  assert.equal(refusedA.lines[0], 'Undo the change to "src/a.cjs", or end the step as failed: ' +
    'it is outside the scope.');
  assert.equal(refusedA.lines[2], '  src/a.test.cjs.');
  freezes(session(a)('freeze', 'checks', '--inputs', a.inputs), true);
  // A new file in src/ is no helper either: src/ is out.
  const a2 = work({ plan: planOf([['`src/a.cjs`, `src/`', '`src/a.test.cjs`']]) });
  writeFile(a2, 'src/a.test.cjs', CHECK_1);
  writeFile(a2, 'src/helper.cjs', "'use strict';\n");
  scoped(session(a2)('scope', 'checks', '--inputs', a2.inputs), true);
  // Maven: src/test/resources/ is below src/, the first folder of the Check path, so a write
  // there passes scope checks and freeze checks.
  const maven = '`src/test/java/x/FooTest.java`';
  const resources = work({ plan: planOf([['`src/test/resources/`', maven]]) });
  writeFile(resources, 'src/test/java/x/FooTest.java', 'class FooTest {}\n');
  writeFile(resources, 'src/test/resources/r.txt', 'r\n');
  const mavenScope = session(resources)('scope', 'checks', '--inputs', resources.inputs);
  assert.equal(mavenScope.status, 0, mavenScope.out);
  freezes(session(resources)('freeze', 'checks', '--inputs', resources.inputs), false);
  // Rails: spec/fixtures/ is below spec/.
  const rails = work({ plan: planOf([['`spec/fixtures/`', '`spec/models/x_spec.rb`']]) });
  writeFile(rails, 'spec/models/x_spec.rb', 'describe X\n');
  writeFile(rails, 'spec/fixtures/x.yml', 'a: 1\n');
  const railsScope = session(rails)('scope', 'checks', '--inputs', rails.inputs);
  assert.equal(railsScope.status, 0, railsScope.out);
  freezes(session(rails)('freeze', 'checks', '--inputs', rails.inputs), false);
  // Maven with Files src/main/java/x/: that folder is below src/, so it is in scope as long as
  // no code file of any row lies under it, and a write to Foo.java passes. This is the limit of
  // the rule: check-reviewer reports the write, and no check refuses it.
  const main = work({ plan: planOf([['`src/main/java/x/`', maven]]) });
  writeFile(main, 'src/test/java/x/FooTest.java', 'class FooTest {}\n');
  writeFile(main, 'src/main/java/x/Foo.java', 'class Foo {}\n');
  const mainScope = session(main)('scope', 'checks', '--inputs', main.inputs);
  assert.equal(mainScope.status, 0, mainScope.out);
  // With the code file Foo.java in the Files of a row, src/main/java/x/ is out.
  const both = '`src/main/java/x/Foo.java`, `src/main/java/x/`';
  const listed = work({ plan: planOf([[both, maven]]) });
  writeFile(listed, 'src/test/java/x/FooTest.java', 'class FooTest {}\n');
  scoped(session(listed)('scope', 'checks', '--inputs', listed.inputs), false);
  writeFile(listed, 'src/main/java/x/Foo.java', 'class Foo {}\n');
  const refusedListed = session(listed)('scope', 'checks', '--inputs', listed.inputs);
  assert.equal(refusedListed.status, 0, refusedListed.out);
  assert.equal(refusedListed.lines[0], 'Undo the change to "src/main/java/x/Foo.java", or end ' +
    'the step as failed: it is outside the scope.');
  const frozen = session(listed)('freeze', 'checks', '--inputs', listed.inputs);
  assert.equal(frozen.status, 0, frozen.out);
  assert.match(frozen.lines.at(-1), /^Froze nothing/);
  // A code folder that contains its check is in scope: no check refuses a write there.
  const near = work({ plan: planOf([['`src/export/`', '`src/export/export.test.cjs`']]) });
  writeFile(near, 'src/export/export.test.cjs', CHECK_1);
  writeFile(near, 'src/export/export.cjs', "'use strict';\n");
  scoped(session(near)('scope', 'checks', '--inputs', near.inputs), false);
  // The folder of the Check path with a file of another row that is no check: out.
  const d = work({ plan: planOf([['`tests/`', '`tests/x.check.cjs`'],
    ['`tests/other.cjs`', 'n/a']]) });
  writeFile(d, 'tests/x.check.cjs', CHECK_1);
  writeFile(d, 'tests/helpers/h.cjs', "'use strict';\n");
  scoped(session(d)('scope', 'checks', '--inputs', d.inputs), true);
  // tests/ and tests/helpers/ stay in for a check with no code of another row below them.
  const e = work({ plan: planOf([['`src/x.cjs`, `tests/helpers/`', '`tests/x.check.cjs`'],
    ['`docs/export.md`', 'n/a']]) });
  writeFile(e, 'tests/x.check.cjs', CHECK_1);
  writeFile(e, 'tests/helpers/h.cjs', "'use strict';\n");
  scoped(session(e)('scope', 'checks', '--inputs', e.inputs), false);
});

test('a Check cell of none, N/A, - or TBD is no check path, and its Files stay out', () => {
  for (const cell of ['none', 'N/A', '-', 'TBD', 'docs/', 'scenario-1']) {
    const plan = PLAN.replace('| `docs/export.md` | n/a |', `| \`docs/export.md\` | ${cell} |`);
    assert.notEqual(plan, PLAN);
    const w = work({ plan });
    const call = session(w);
    writeFile(w, 'tests/lines.check.cjs', CHECK_1);
    scoped(call('scope', 'checks', '--inputs', w.inputs), false);
    writeFile(w, 'docs/export.md', 'The export.\n');
    const refused = call('scope', 'checks', '--inputs', w.inputs);
    assert.equal(refused.status, 0, `${cell}\n${refused.out}`);
    assert.equal(refused.lines[0], 'Undo the change to "docs/export.md", or end the step as ' +
      'failed: it is outside the scope.', cell);
  }
  // A path with a file name that has an extension is a check path, with or without a folder.
  const plan = PLAN.replace('| `docs/export.md` | n/a |',
    '| `docs/export.md` | `docs/export.md` |');
  const w = work({ plan });
  writeFile(w, 'docs/export.md', 'The export.\n');
  scoped(session(w)('scope', 'checks', '--inputs', w.inputs), false);
  // The workflow and two skills state the same definition of a check path.
  const phrase = 'A check path is a relative path with no space and no `.` or `..` part, ' +
    'whose file name has an extension, such as `tests/export.test.ts`; `n/a`, `none`, `-`, ' +
    '`TBD` and a scenario id are none.';
  for (const text of [skill('writing-acceptance-checks'),
    skill('checking-acceptance-checks')]) says(text, phrase);
  says(WORKFLOW, 'A check path is a relative path with no space and no `.` or `..` part, ' +
    'whose file name has an extension.');
});

test('check-reviewer gets the changed paths, writes one file and marks each missing path', () => {
  const order = oneLine(section(WORKFLOW, 'The order of the run'));
  says(order, 'Before each review, run in the working folder, each in a separate Bash call, ' +
    '`git status --porcelain --untracked-files=all`, `git diff --name-only --no-renames <start ' +
    'commit>` and `<skill folder>/checks.cjs diff --from <start commit> --uncommitted`.');
  // The guard writes the cache of the lock under .qory/, which the writer never changes.
  says(order, 'Leave out of both git outputs each path under `.qory/`.');
  // step end checks the "Files:" of the writer's reports, so the reviewer gets none but the
  // newest report.
  says(order, 'the writer\'s newest report, unchanged, the two git outputs under "Changed ' +
    'paths:", the path that `diff` printed under "Diff:", in change mode the line "Causes of ' +
    'the run:" and the "Fix first:" and "Why:" lines under it, as step 4 gives them to the ' +
    'writer, and the lines');
  assert.ok(!WORKFLOW.includes('Writer reports:'));
  says(oneLine(skill('checking-acceptance-checks')), 'run in the working folder before each ' +
    'review, with no line of a path under `.qory/`.');
  const reviewer = agent('check-reviewer');
  assert.match(reviewer, /\ntools: Read, Grep, Glob, Skill, Write\n/);
  assert.ok(!reviewer.includes('Writer reports:'));
  says(reviewer, 'the review file, at the path that the run gives you, and your report, at the ' +
    'path that the run gives.');
  says(reviewer, 'Write it as the section "The review file" of `reviewing-drafts` lists');
  says(order, '`<skill folder>/checks.cjs step end checks done` with no path and no ' +
    '`--report`, also when no file changed: it prints the path of the review file.');
  says(order, 'a line on the draft or on a listed file, such as "Write acceptance-lock.json as ' +
    'valid JSON.", or the line "Undo each change that no report of the writer lists under ' +
    '"Files:", or list it there.", do with it as step 8 lists for a line of `lock`.');
  says(order, 'After each review, run the same `step end` again, and do ' +
    'no step 7 or 8 while it prints a line that starts with "Start ' +
    'check-reviewer" or "Fix the blocking findings".');
  says(order, 'and starts no writer.');
  const checking = oneLine(skill('checking-acceptance-checks'));
  // The comparison of the changes with the "Files:" of the writer's reports is step end's.
  says(checking, 'Each other path of "Changed paths:", but a Result file of a row of ' +
    '`## Commands` in the build plan, is a new helper or fixture below a folder of the check ' +
    'scope of such a row.');
  assert.ok(!checking.includes('Writer reports:'));
  assert.ok(!checking.includes('"Files:"'));
  // Verify's second run keeps each file of a Files cell (acceptance-lock.cjs, manifestOf):
  // the reviewer gets the rule, so no finding rests on a put-back of such a file.
  // A deleted file is put back too (lib/second-run.cjs).
  says(checking, 'no finding rests on a put-back of Verify\'s second run.');
  says(checking, 'is a finding marked `writer`, `no direction` and `break`');
  // What break means in this review.
  says(checking, 'Here `break` means that the run must not push the lock while the finding is ' +
    'left.');
  // The two commands list each changed file, also one in a new folder.
  const w = work();
  writeFile(w, 'tests/new/deep/orders.check.cjs', CHECK_1);
  writeFile(w, 'src/orders.cjs', `${ORDERS}// changed\n`);
  const status = git(w.repo, w.env, 'status', '--porcelain', '--untracked-files=all');
  assert.match(status, /^M src\/orders\.cjs$/m);
  assert.match(status, /^\?\? tests\/new\/deep\/orders\.check\.cjs$/m);
  assert.equal(git(w.repo, w.env, 'diff', '--name-only', '--no-renames', w.start),
    'src/orders.cjs');
});

// The records of an earlier session are not pushed, so the writer and the reviewer read only
// those of this session, and take no report of an earlier session for a result.
test('the writer and the reviewer take no report of an earlier session as evidence', () => {
  const none = 'A run of an earlier session has no record there, and its report, such as one ' +
    'in the build ledger, is no evidence of how a check ran';
  says(oneLine(skill('writing-acceptance-checks')), '`.reports/runs/` has only the records of ' +
    `the runs in this session. ${none}: state no result of it.`);
  says(oneLine(skill('checking-acceptance-checks')), 'Only the checks script writes those ' +
    'records, for the runs of this session; no report is evidence of how a check ran.');
});

// A locked check runs with the limit of the targeted checks in Verify, after the build, so the
// writer fits the steps of a check in it and splits a criterion's steps over the check paths
// that the plan has. A criterion with one path over the limit needs a change of the plan,
// which the writer cannot make, so the check list has no rule on the time. After the first
// run over the limit, the writer runs and changes that check no more.
test('the writer fits the steps of a check in the limit, over the paths of the plan, and stops after a run over it', () => {
  const { KEY, DEFAULTS } = require(path.join(SOFTWARE,
    'skills/running-a-software-workflow/lib/limits.cjs'));
  const time = oneLine(section(skill('writing-acceptance-checks'), 'The time of a check'));
  says(time, `\`${KEY}.targeted_checks\` of \`qory.harness_extensions.software-factory\` in ` +
    `the input file, or ${DEFAULTS.targeted_checks} minutes when it is not set.`);
  says(time, 'keep the sum of these time limits below the limit of the check.');
  says(time, 'When the steps of a criterion need more time and the plan has more than one ' +
    'check path for it, the paths of the rows whose Criteria cell lists it, split the steps ' +
    'over checks at these paths. Each of these checks has its entry under `checks`, with the ' +
    'criterion. One check may cover a criterion that has several check paths.');
  says(oneLine(skill('writing-acceptance-checks')), '`checks`: one entry for each check of ' +
    'each criterion planned as `Tests`, in the order of the criteria.');
  says(oneLine(skill('writing-acceptance-checks')), 'After a timeout, or a failure on a ' +
    'step\'s time limit, run and change that check no more: report it as over the limit.');
  says(oneLine(agent('acceptance-check-writer')), '- If a check cannot fit the limit of the ' +
    'targeted checks, or a run of it timed out, or a step it starts did, run and change it no ' +
    'more: report `Blocked: needs a change to criterion <ac-N>: its check would take longer ' +
    'than <L> minutes (<the slow step>)`.');
  // lock refuses a criterion planned as Tests with no check, so the review makes no finding.
  says(oneLine(skill('checking-acceptance-checks')), '`lock` checks the path, the command and ' +
    'the criteria of each entry');
});

// notes takes the role notes of the first paths first, so the checks come first in the file.
test('the writer and the reviewer get the role notes of the check paths first', () => {
  const order = oneLine(section(WORKFLOW, 'The order of the run'));
  says(order, 'Write the check paths of step 2, then its other Files, to ' +
    '`<folder>/.notes/acceptance-check-writer-files.txt`');
  says(order, 'run `notes` for the writer with `--files <that file> --ranked`.');
  says(order, 'Write to `acceptance-check-writer-files.txt` only the check paths, then the ' +
    'Files, of the rows that list a criterion of "Checks to write:".');
  // The reviewer fills a role that the role notes of the checks list, and gets them.
  says(order, 'Run `notes` for the reviewer as for the writer.');
  assert.match(read(SOFTWARE, 'qory-module.yaml'), /\n {4}check-review: check-reviewer\n/);
});

// ---- The preflight -------------------------------------------------------------------------

// freePort resolves to a port of 127.0.0.1 that nothing listens on, a different one at each
// call. It is below the ports that Linux, from 32768, and macOS, from 49152, give to a socket
// that asks for any port, so that none of these gets it before the app listens.
const takenPorts = new Set();
async function freePort() {
  const port = 20000 + Math.floor(Math.random() * 12000);
  if (takenPorts.has(port)) return freePort();
  takenPorts.add(port);
  const free = await new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
  return free ? port : freePort();
}

// A demo script whose setup types no variable.
const SCRIPT_1 = { scenario: 'scenario-1', title: 'The export', evidence: 'film',
  source: { version: 1 }, setup: [{ do: 'open', url: '/orders' }],
  steps: [{ step: 1, title: 'Open the export.', expected: 'The export shows.',
    actions: [{ do: 'click', target: 'text=Export' }] }] };

test('preflight: an app that does not start ends the session, and a draft counts', async () => {
  const port = await freePort();
  const command = 'node app/missing.cjs';
  const plan = PLAN.replace('The order list gets an export, in three changes.\n',
    'The order list gets an export, in three changes.\n\n' +
    `App address: \`http://127.0.0.1:${port}/\`\n`)
    .concat(`| serve | \`${command}\` | none | none | none | none | repository: \`check-runner.cjs\` |\n`);
  const w = work({ plan });
  // The demo scripts come from the artifact folder of the session.
  const dir = path.join(w.artifacts, 'demo-script', 'scenario-1', 'v1');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'scenario-1.json'), JSON.stringify(SCRIPT_1));
  const index = JSON.parse(read(w.artifacts, 'index.json'));
  index.artifacts.push({ type: 'demo-script', name: 'scenario-1', approved_version: null,
    newest_version: 1, versions: [{ id: 'av_ds1', number: 1,
      writer: { kind: 'run', run_id: 'run_0' }, at: T, files: [] }] });
  fs.writeFileSync(path.join(w.artifacts, 'index.json'), JSON.stringify(index));
  const call = session(w, { preflight: { browsers: [process.execPath], startMs: 5000 } });
  const done = call('preflight', '--inputs', w.inputs);
  assert.equal(done.status, 1, done.out + done.err);
  assert.equal(done.lines[0], 'End the session with points.json: the app did not start in ' +
    'the dev ' +
    'container.');
  const points = path.join(w.artifacts, 'points.json');
  const [point] = JSON.parse(fs.readFileSync(points, 'utf8'));
  assert.equal(point.action, 'run_again');
  assert.equal(point.fix, `Make ${command} start the app in the dev container.`);
  assert.equal(call('check', 'points', points).status, 0);
  // With no demo script, the preflight of a plan that starts the app exits 3.
  const bare = work({ plan });
  const none = session(bare, { preflight: { browsers: [process.execPath], startMs: 5000 } });
  const missing = none('preflight', '--inputs', bare.inputs);
  assert.equal(missing.status, 3, missing.out + missing.err);
  assert.match(missing.out + missing.err, /Cause: no demo script exists for the app\./);
  // The draft .demo/scenario-1.json of the artifact folder counts as a demo script too.
  const draft = work({ plan });
  fs.mkdirSync(path.join(draft.artifacts, '.demo'));
  fs.writeFileSync(path.join(draft.artifacts, '.demo', 'scenario-1.json'),
    JSON.stringify(SCRIPT_1));
  const drafted = session(draft, { preflight: { browsers: [process.execPath], startMs: 5000 } });
  assert.equal(drafted('preflight', '--inputs', draft.inputs).lines[0],
    'End the session with points.json: the app did not start in the dev container.');
});

// ---- A member's answer that the check writer cannot follow (blocked answer) ---------------

test('blocked answer: a Blocked: line of acceptance-check-writer on an answer ends the run as ' +
  '"Back to the plan" lists', () => {
  const w = work();
  const call = session(w);
  begin(w, call);
  const failures = section(WORKFLOW, 'Failures').replace(/\s+/g, ' ');
  assert.ok(failures.includes('or with `needs a change to the answer of` ends the run as ' +
    '"Back to the plan" of `running-a-software-workflow` lists'), failures);
  assert.ok(failures.includes('Another one that starts with `needs` ends it as "Stops on ' +
    'the spec"'), failures);
  const writer = agent('acceptance-check-writer');
  assert.ok(writer.replace(/\s+/g, ' ').includes('If a check cannot follow a member\'s ' +
    'answer in the newest questions as given, meet its intent another way, and list the ' +
    'change under "Changed:". Only when no way exists, report `Blocked: needs a change to the ' +
    'answer of <question id>: <what blocks it>`'));
  assert.ok(writer.includes('\nBlocked: needs a change to the answer of <question id>: <what ' +
    'blocks it>\n'));
  assert.ok(writer.replace(/\s+/g, ' ').includes('in one of these eight forms'));
  const blocked = report(w, 'acceptance-check-writer-1', 'What you read:\n- a\n\nFiles:\n' +
    '- none\n\nBlocked: needs a change to the answer of q2: the test runner of the repository ' +
    'cannot start the app.\n\nblocked\n');
  const reported = call('report', 'acceptance-check-writer', blocked);
  assert.equal(reported.status, 0, reported.out);
});

// ---- The question about a criterion that cannot be met (blocked-criterion) -----------------

test('blocked-criterion: a Blocked: line of acceptance-check-writer sends the work back to ' +
  'the plan, and its go_back point passes', () => {
  const w = work();
  const call = session(w);
  begin(w, call);
  const failures = section(WORKFLOW, 'Failures').replace(/\s+/g, ' ');
  assert.ok(failures.includes('a "Blocked:" line of the writer that starts with `needs a ' +
    'change to criterion` or with `needs a change to the answer of` ends the run as "Back to ' +
    'the plan" of `running-a-software-workflow` lists.'), failures);
  const [id, sentence] = CRITERIA[1];
  const name = id.toUpperCase();
  const quoted = `${name}, "${sentence.replace(/\.$/, '')}"`;
  const blocked = report(w, 'acceptance-check-writer-1', 'What you read:\n- a\n\nFiles:\n' +
    `- none\n\nBlocked: needs a change to criterion ${id}: The code has no such state.\n\n` +
    'blocked\n');
  assert.equal(call('report', 'acceptance-check-writer', blocked).status, 0);
  const inputs = JSON.parse(fs.readFileSync(w.inputs, 'utf8'));
  inputs.qory.workflow = { name: 'write-acceptance-checks', judges: true };
  fs.writeFileSync(w.inputs, JSON.stringify(inputs));
  fs.copyFileSync(w.inputs, path.join(w.home, 'inputs.json'));
  // The go_back point in the form of "Back to the plan" passes the check of points.
  const points = path.join(w.artifacts, 'points.json');
  fs.writeFileSync(points, JSON.stringify([{ text: `${quoted}, cannot be met as approved: ` +
    'the code has no such state.', action: 'go_back' }]));
  const went = call('check', 'points', points);
  assert.equal(went.status, 0, went.out);
});

// ---- A check in the folder of a change request ---------------------------------------------

// NAME is the name of the folder of a change request of the run, with its own runner and code,
// and FOLDER that folder below the working folder. FOLDER_PLAN plans the check of AC-2 there,
// with another command in ## Commands in NAME than in ## Commands.
const NAME = 'example-org-web-12-1a2b3c4d';
const FOLDER = `.qory/change-requests/${NAME}`;
const FOLDER_PLAN = PLAN.replace(`| ${Q2} | \`src/orders.cjs\`, ${H} | ${H} |`,
  `| ${Q2} | \`${NAME}: src/orders.cjs\`, \`${NAME}: tests/header.check.cjs\` | ` +
  `${NAME}: tests/header.check.cjs |`) + `
## Commands in ${NAME}

| Kind | Command | Test files | Result file | Result format | Rerun | Source |
|---|---|---|---|---|---|---|
| targeted | \`node ./check-runner.cjs\` | \`**\` | \`reports/junit.xml\` | junit | none | repository: \`check-runner.cjs\` |
| lint | none | none | none | none | none | The repository has no linter. |
| types | none | none | none | none | none | The repository has no type check. |
| build | none | none | none | none | none | The repository has no build. |
| full | \`node ./check-runner.cjs\` | none | \`reports/junit.xml\` | junit | none | found: \`check-runner.cjs:1\` |
`;

// folderWork returns work() with FOLDER_PLAN and FOLDER, a checkout of its change request
// with the runner and the code at its start commit, which inputs.json lists with why source.
function folderWork() {
  const w = work({ plan: FOLDER_PLAN });
  fs.appendFileSync(path.join(w.repo, '.git', 'info', 'exclude'), '/.qory\n');
  w.folder = path.join(w.repo, FOLDER);
  fs.mkdirSync(w.folder, { recursive: true });
  git(w.folder, w.env, 'init', '-q');
  for (const [name, text] of Object.entries({ '.gitignore': 'reports/\n',
    'check-runner.cjs': RUNNER, 'src/orders.cjs': ORDERS })) {
    fs.mkdirSync(path.dirname(path.join(w.folder, name)), { recursive: true });
    fs.writeFileSync(path.join(w.folder, name), text);
  }
  git(w.folder, w.env, 'add', '-A');
  git(w.folder, w.env, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Start');
  const inputs = JSON.parse(fs.readFileSync(w.inputs, 'utf8'));
  inputs.qory.start_commits.push({ path: w.folder,
    commit: git(w.folder, w.env, 'rev-parse', 'HEAD') });
  inputs.qory.change_requests = [{ collection: 'web', ref: 'main', why: 'source', name: NAME,
    folder: FOLDER, harness_extensions: {} }];
  composed.writeInputs(w.inputs, inputs);
  fs.copyFileSync(w.inputs, path.join(w.home, 'inputs.json'));
  // The push check of the lock reads the folders of the run from its copy of inputs.json.
  fs.copyFileSync(w.inputs, path.join(w.bin, 'push-inputs.json'));
  return w;
}

test('a check in the folder of a change request locks, runs there and passes lock --verify',
  () => {
    // Catches: a check of another folder that lock reads from the working folder, run locked
    // runs with the commands of ## Commands or in the working folder, or lock --verify cannot
    // find.
    const w = folderWork();
    const call = session(w);
    writeChecks(w, call, { checks: [['ac-1', 'tests/lines.check.cjs', CHECK_1]] });
    fs.mkdirSync(path.join(w.folder, 'tests'), { recursive: true });
    fs.writeFileSync(path.join(w.folder, 'tests/header.check.cjs'), CHECK_2);
    const ran = call('run', 'targeted', 'tests/header.check.cjs', '--inputs', w.inputs,
      '--folder', NAME);
    assert.equal(ran.status, 0, ran.out);
    const file = path.join(w.artifacts, 'acceptance-lock.json');
    const draft = JSON.parse(fs.readFileSync(file, 'utf8'));
    draft.checks.push({ criterion: 'ac-2', repository: NAME, path: 'tests/header.check.cjs',
      command: 'node ./check-runner.cjs tests/header.check.cjs',
      failed_with: recordOf(w, ran).exit, observed: 'The reply shows the new hours.' });
    fs.writeFileSync(file, JSON.stringify(draft, null, 2));
    // Steps 5 and 7 of the skill in the folder: scope and freeze with --folder.
    const scoped = call('scope', 'checks', '--inputs', w.inputs, '--folder', NAME);
    assert.equal(scoped.status, 0, scoped.out);
    const frozen = call('freeze', 'checks', '--inputs', w.inputs, '--folder', NAME);
    assert.equal(frozen.status, 0, frozen.out);
    const head = git(w.folder, w.env, 'rev-parse', 'HEAD');
    const { locked } = lockChecks(w, call);
    assert.equal(locked.status, 0, locked.out);
    const lock = newest(w, 'acceptance-lock', 'acceptance-lock.json');
    assert.deepEqual(lock.step_manifest.put_back.base.at(-1), { repository: NAME, commit: head });
    const verified = call('lock', '--verify');
    assert.equal(verified.status, 0, verified.out);
    // run locked runs the check of the folder there: its code lacks the header, so it fails a
    // test, as the check of the working folder does.
    const locally = call('run', 'locked', '--inputs', w.inputs);
    assert.match(locally.lines.at(-1), /^Ran 2 locked checks of acceptance-lock version 1 on /,
      locally.out);
    const record = recordOf(w, locally);
    assert.deepEqual(record.checks.map((one) => [one.criterion, one.state, one.counts.tests]),
      [['ac-1', 'red', 1], ['ac-2', 'red', 1]]);
    // The second run puts the folder back from its base in the lock, the folder's head when
    // the checks were locked, not its start commit, which lacks the check.
    const second = call('run', 'locked', '--second-run', '--inputs', w.inputs);
    assert.deepEqual(recordOf(w, second).bases, [{ folder: '', commit: lock.commit },
      { folder: FOLDER, commit: head }], second.out);
    // The check of the folder is a locked file there: a change to it stops run locked.
    fs.appendFileSync(path.join(w.folder, 'tests/header.check.cjs'), '// changed\n');
    const changed = call('run', 'locked', '--inputs', w.inputs);
    assert.equal(changed.status, 1, changed.out);
    assert.match(changed.lines.at(-1), /^Ran no locked check on [0-9a-f]+/);
  });

// Catches the rules of the folders of a run kept only in the maintainers' docs, which no agent
// reads.
test('running-a-software-workflow has the rules of the folders of a run', () => {
  const folders = section(skill('running-a-software-workflow'), 'Folders of a run');
  for (const rule of ['When every `folder` is `.`, skip this section.', 'Plan a row of the ' +
    'build plan, a locked check or a change of the Fast track only in the folder of an entry ' +
    'with `why` `source`.', 'Write a file of a folder other than `.` as `<name>: ' +
    '<path>`.', 'A deliverable has the files of ' +
    'one folder.', 'a section `## Commands in <name>` after `## Commands`', 'run git there ' +
    'as `git -C .qory/change-requests/<name>`. `run locked` takes no `--folder`']) {
    says(folders, rule);
  }
});

test('the writer and the skill write a check of another folder in that folder', () => {
  const writing = skill('writing-acceptance-checks');
  says(writing, 'For a check whose Check cell is `<name>: <path>`, a check of another folder of ' +
    'the run, write `"repository": "<name>"` and `"path": "<path>"`, the path relative to that ' +
    'folder.');
  says(agent('acceptance-check-writer'), 'or at `<folder>/<path>` for a Check cell `<name>: ' +
    '<path>`, with the `<folder>` of that name in your line "Folders:"');
  // Each form ends in --folder <name>, the one form that qory allows the writer to type.
  says(agent('acceptance-check-writer'), 'for the checks of a folder `<name>` of your line ' +
    '"Folders:", `<skill folder>/checks.cjs run targeted \'<path>\'... --inputs <path> --folder ' +
    '<name>`, with their paths in that folder');
  const folders = section(WORKFLOW, 'Folders of the run');
  says(folders, 'A Check cell `<name>: <path>`, with the name of such a folder, is a check ' +
    'path of that folder when `<path>` is a check path');
  says(folders, 'Give the writer and the check reviewer, at each start, the line `Folders: ' +
    '<name> at <folder>; <name> at <folder>`');
  says(folders, 'For each folder that a Check path names, run the calls of steps 5 to 7 of ' +
    '"The order of the run" in that folder too: `scope` and `freeze` with `--folder <name>`, ' +
    'after which `commit` stays as it is, and `git -C .qory/change-requests/<name> status ' +
    '--porcelain --untracked-files=all` and `git -C .qory/change-requests/<name> diff ' +
    '--name-only --no-renames <start commit>` with that folder\'s start commit, and ' +
    '`<name>: ` before each path.');
  says(agent('acceptance-check-writer'), 'and a file of a folder of your line "Folders:" by its ' +
    'path `<folder>/<path>`');
  says(folders, 'is the file `<folder>/<path>`.');
  for (const form of ['give `step begin` and each `step end checks` `--folder <name>`',
    'Where step 5 or "Failures" runs `git stash push`, run `git -C ' +
      '.qory/change-requests/<name> stash push --include-untracked -- ' +
      '\':/\' \':!/[.]qory/*\'`',
    'When `step begin` prints "Run the git command below", run the line under it.']) {
    says(folders, form);
  }
});

test('with no acceptance criteria, the skill writes no check, before it reads the criteria', () => {
  const order = oneLine(section(WORKFLOW, 'The order of the run'));
  // The line of `changes` comes in step 1, before step 2 reads the criteria.
  const at = order.indexOf('With "Full run: the work item has no acceptance criteria", do "No ' +
    'check to write" with "No acceptance checks: the work item has no acceptance criteria."');
  assert.ok(at > 0 && at < order.indexOf('2. Read `<folder>/build-plan'), String(at));
});

test('the step checks start no app: a check runs with no app and no address, and fails',
  async () => {
    // Catches: a run in Write acceptance checks, whose session has no Docker daemon
    // (1273 (a)), that starts the app of the serve row, so that a check stops on an app that
    // cannot start.
    const port = await freePort();
    const plan = PLAN.replace('The order list gets an export, in three changes.\n',
      'The order list gets an export, in three changes.\n\n' +
      `App address: \`http://127.0.0.1:${port}/\`\n`)
      .concat('| serve | `exit 1` | none | none | none | none | repository: `check-runner.cjs` |\n');
    const w = work({ plan });
    // The session has no Docker daemon: DOCKER_HOST names no socket.
    w.env.DOCKER_HOST = `unix://${path.join(path.dirname(w.repo), 'no-docker.sock')}`;
    const call = session(w);
    begin(w, call);
    const seen = path.join(path.dirname(w.repo), 'app-address.txt');
    writeFile(w, 'tests/lines.check.cjs', CHECK_1.replace("'use strict';\n",
      `'use strict';\nrequire('node:fs').writeFileSync(${JSON.stringify(seen)}, ` +
      'String(process.env.QORY_APP_ADDRESS));\n'));
    const ran = call('run', 'targeted', 'tests/lines.check.cjs', '--inputs', w.inputs);
    assert.equal(ran.status, 0, ran.out);
    assert.ok(ran.lines.at(-1).endsWith(': red, 1 test. The check failed a test, as a new ' +
      'check must before the build.'), ran.out);
    assert.equal(recordOf(w, ran).state, 'red');
    assert.equal(fs.readFileSync(seen, 'utf8'), 'undefined');
    assert.equal(fs.existsSync(path.join(w.artifacts, '.reports', 'preflight', 'serve.log')),
      false);
  });
