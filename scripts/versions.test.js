// Tests of the versions script of running-a-workflow. scripts/check.sh runs them.
'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { main } = require(path.join(__dirname, '../modules/core/skills/running-a-workflow/versions.cjs'));
const composed = require('./composed-home.js');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'versions-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// setup makes an artifact folder with proposal version 2 and mockup version 1.
function setup(name) {
  const root = path.join(tmp, name);
  const proposal = path.join(root, 'proposal', 'main', 'v2');
  const mockup = path.join(root, 'mockup', 'main', 'v1');
  fs.mkdirSync(proposal, { recursive: true });
  fs.mkdirSync(mockup, { recursive: true });
  fs.mkdirSync(path.join(root, 'mockup-draft'));
  fs.writeFileSync(path.join(proposal, 'proposal.md'), 'text\n');
  fs.writeFileSync(path.join(proposal, 'sources.json'), '{}\n');
  fs.writeFileSync(path.join(proposal, 'checkout.svg'), '<svg/>\n');
  fs.writeFileSync(path.join(mockup, 'screens.json'), '{"screens":[]}\n');
  fs.writeFileSync(path.join(mockup, 'order.html'), '<p>a</p>\n');
  return root;
}

function run(root, ...argv) {
  let out = '';
  let err = '';
  const status = main(argv, {
    artifacts: root,
    out: { write: (text) => { out += text; } },
    err: { write: (text) => { err += text; } },
  });
  // check, push and end print the line of what they checked on stderr, first. out has it last,
  // as a session reads it.
  const stdout = out;
  if (['check', 'push', 'end'].includes(argv[0]) && [0, 1, 3].includes(status)) {
    const at = err.indexOf('\n') + 1;
    out += err.slice(0, at);
    err = err.slice(at);
  }
  return { status, out, stdout, err };
}

const top = (root, ...names) => names.map((name) => path.join(root, name));

test('copy writes every file of the version to the top of the folder', () => {
  const root = setup('copy');
  assert.equal(run(root, 'copy', 'proposal', '2').status, 0);
  assert.equal(fs.readFileSync(path.join(root, 'proposal.md'), 'utf8'), 'text\n');
  assert.ok(fs.existsSync(path.join(root, 'checkout.svg')));
});

test('compare is 0 for a copy with no change', () => {
  const root = setup('same');
  run(root, 'copy', 'proposal', '2');
  const result = run(root, 'compare', 'proposal', '2', ...top(root, 'proposal.md', 'sources.json', 'checkout.svg'));
  assert.equal(result.status, 0);
  assert.equal(result.out, 'Same as proposal version 2.\n');
});

// A change is an answer, not a failure: compare exits 0, and its first line names the change.
test('compare reports a changed, an added and a dropped file, and exits 0', () => {
  const root = setup('changed');
  run(root, 'copy', 'proposal', '2');
  fs.writeFileSync(path.join(root, 'proposal.md'), 'other\n');
  fs.writeFileSync(path.join(root, 'cart.svg'), '<svg/>\n');
  const result = run(root, 'compare', 'proposal', '2', ...top(root, 'proposal.md', 'sources.json', 'cart.svg'));
  assert.equal(result.status, 0);
  assert.equal(result.out.split('\n')[0], 'changed: proposal.md');
  assert.match(result.out, /changed: proposal\.md/);
  assert.match(result.out, /added: cart\.svg/);
  assert.match(result.out, /dropped: checkout\.svg/);
});

test('compare of a mockup compares every page byte for byte', () => {
  const root = setup('mockup');
  const draft = (name) => path.join(root, 'mockup-draft', name);
  fs.writeFileSync(draft('screens.json'), '{"screens":[]}\n');
  fs.writeFileSync(draft('order.html'), '<p>a</p>\n');
  const files = ['screens.json', 'order.html'].map(draft);
  assert.equal(run(root, 'compare', 'mockup', '1', ...files).status, 0);
  fs.writeFileSync(draft('order.html'), '<p>b</p>\n');
  const changed = run(root, 'compare', 'mockup', '1', ...files);
  assert.equal(changed.status, 0);
  assert.equal(changed.out, 'changed: order.html\n');
  const dropped = run(root, 'compare', 'mockup', '1', draft('screens.json'));
  assert.equal(dropped.status, 0);
  assert.equal(dropped.out, 'dropped: order.html\n');
});

// asked writes questions version 3 and a draft of the questions, and returns the output of
// compare on the two.
function asked(name, stored, draft) {
  const root = setup(name);
  fs.mkdirSync(path.join(root, 'questions', 'main', 'v3'), { recursive: true });
  fs.writeFileSync(path.join(root, 'questions', 'main', 'v3', 'questions.json'),
    JSON.stringify({ questions: stored }));
  fs.writeFileSync(path.join(root, 'questions.json'),
    typeof draft === 'string' ? draft : JSON.stringify({ questions: draft }));
  const result = run(root, 'compare', 'questions', '3', ...top(root, 'questions.json'));
  assert.equal(result.status, 0, result.err);
  return result.out;
}
const question = (id, more = {}) => ({ id, question: 'Which day?', state: 'open',
  asked: { run: 4, at: '2026-10-17T10:20:00Z' }, ...more });

// The questions reviewer reads the questions on these lines whole, and no version.
test('compare questions prints the ids of the new and of the changed questions', () => {
  const old = [question('q1'), question('q2'), question('q3')];
  const pending = { asked: { run: 5, at: 'pending' } };
  assert.equal(asked('new', old, [...old, question('q4', pending), question('q5', pending)]),
    'changed: questions.json\nNew questions: q4, q5\nChanged questions: none\n');
  // The order of the keys is no change.
  const { id, ...rest } = old[2];
  assert.equal(asked('withdrawn', old, [old[0], { ...old[1], state: 'withdrawn' }, { ...rest, id }]),
    'changed: questions.json\nNew questions: none\nChanged questions: q2\n');
});

test('compare questions lists no question of which only the time changed', () => {
  const decided = (at) => question('q1', { state: 'decided', asked: { run: 4, at },
    decision: { option: 'Monday', reason: 'It is the first day.', run: 4, at } });
  assert.equal(asked('time-only', [decided('2026-10-17T10:20:00Z')], [decided('pending')]),
    'changed: questions.json\nNew questions: none\nChanged questions: none\n');
  const other = decided('pending');
  other.decision.option = 'Tuesday';
  assert.match(asked('decision', [decided('2026-10-17T10:20:00Z')], [other]),
    /\nChanged questions: q1\n$/);
});

test('compare questions prints no ids for the same bytes, a draft that is no list, or no version', () => {
  const old = [question('q1')];
  assert.equal(asked('same-questions', old, old), 'Same as questions version 3.\n');
  assert.equal(asked('no-json', old, '{"questions": ['), 'changed: questions.json\n');
  assert.equal(asked('no-list', old, '{}'), 'changed: questions.json\n');
  // With no version, compare exits 1, and the reviewer reads the whole draft.
  const root = setup('no-version');
  fs.writeFileSync(path.join(root, 'questions.json'), JSON.stringify({ questions: old }));
  const none = run(root, 'compare', 'questions', '1', ...top(root, 'questions.json'));
  assert.equal(none.status, 1);
  assert.equal(none.out, '');
  assert.match(none.err, /^Pull questions version 1 first\.\n/);
});

// Qory Apiary stores the questions on one line after a member's answer, and Read shows only
// the start of a long line.
test('copy gives JSON on one line line breaks, and compare still finds it the same', () => {
  const root = setup('one-line');
  const dir = path.join(root, 'questions', 'main', 'v3');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(root, 'questions.json');
  const compare = () => run(root, 'compare', 'questions', '3', file).out;
  fs.writeFileSync(path.join(dir, 'questions.json'),
    JSON.stringify({ questions: [question('q1'), question('q2')] }));
  assert.equal(run(root, 'copy', 'questions', '3').status, 0);
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /\n {6}"id": "q2",\n/);
  assert.equal(compare(), 'Same as questions version 3.\n');
  fs.writeFileSync(file, text.replace('"id": "q2"', '"id": "q3"'));
  assert.equal(compare(), 'changed: questions.json\nNew questions: q3\nChanged questions: none\n');
  // A file with line breaks, and one that is no JSON, keep their bytes.
  for (const kept of ['{"questions":\n []}', '{"questions": [']) {
    fs.writeFileSync(path.join(dir, 'questions.json'), kept);
    assert.equal(run(root, 'copy', 'questions', '3').status, 0);
    assert.equal(fs.readFileSync(file, 'utf8'), kept);
  }
});

test('a wrong type or number exits 2', () => {
  const root = setup('wrong');
  assert.equal(run(root, 'copy', '../proposal', '2').status, 2);
  assert.equal(run(root, 'copy', 'Proposal', '2').status, 2);
  assert.equal(run(root, 'copy', 'proposal', '2a').status, 2);
  assert.equal(run(root, 'move', 'proposal', '2').status, 2);
  assert.equal(run(root, 'compare', 'proposal', '2').status, 2);
});

test('a file outside the artifact folder, or a missing version, is refused', () => {
  const root = setup('outside');
  const outside = path.join(tmp, 'outside.md');
  fs.writeFileSync(outside, 'x');
  const result = run(root, 'compare', 'proposal', '2', outside);
  assert.equal(result.status, 1);
  assert.match(result.err, /^Name a file under the artifact folder\.\n {2}\S*outside\.md is no file under /);
  assert.match(run(root, 'copy', 'proposal', '9').err, /Pull proposal version 9 first/);
});

// index writes index.json with proposal versions 1 and 2, an approval of version 2 later than
// every version, and spec version 1, and returns the root.
function index(root) {
  const version = (number, at, approvals = []) => ({ number, at, approvals });
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({ artifacts: [
    { type: 'proposal', name: 'main', newest_version: 2, versions: [
      version(2, '2026-10-17T10:20:00Z', [{ at: '2026-10-18T08:00:00Z' }]),
      version(1, '2026-10-17T09:40:00Z')] },
    { type: 'spec', name: 'main', newest_version: 1, versions: [
      version(1, '2026-10-17T11:00:00Z')] },
  ] }));
  return root;
}

test('time prints the at of a version', () => {
  const root = index(setup('time'));
  const result = run(root, 'time', 'proposal', '1');
  assert.equal(result.status, 0, result.err);
  assert.equal(result.out, '2026-10-17T09:40:00Z\n');
  // The approval of version 2 is later, and it is not the time of the version.
  assert.equal(run(root, 'time', 'proposal', '2').out, '2026-10-17T10:20:00Z\n');
});

// time alone prints the time that a run takes when it pushes no version: the largest `at`
// of index.json, of any type, an approval included.
test('time alone prints the largest at of index.json', () => {
  const root = index(setup('newest'));
  const result = run(root, 'time');
  assert.equal(result.status, 0, result.err);
  assert.equal(result.out, '2026-10-18T08:00:00Z\n');
});

test('time exits 1 for a missing version or index.json, and 2 for wrong arguments', () => {
  const root = index(setup('no-time'));
  const missing = run(root, 'time', 'proposal', '9');
  assert.equal(missing.status, 1);
  assert.equal(missing.err,
    'Pull proposal again.\n  index.json has no time of proposal version 9.\n');
  assert.equal(run(root, 'time', 'mockup', '1').status, 1);
  const none = run(setup('no-index'), 'time', 'proposal', '2');
  assert.equal(none.status, 1);
  assert.match(none.err,
    /^Pull the work item's artifacts first\.\n {2}\S*index\.json does not exist\.\n$/);
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({ artifacts: [] }));
  const empty = run(root, 'time');
  assert.equal(empty.status, 1);
  assert.equal(empty.err, 'Push a version first.\n  index.json has no time.\n');
  assert.equal(run(setup('no-index-alone'), 'time').status, 1);
  // A type needs a number.
  assert.equal(run(root, 'time', 'proposal').status, 2);
  assert.equal(run(root, 'time', 'proposal', '2a').status, 2);
  assert.equal(run(root, 'time', 'proposal', '2', 'more').status, 2);
});

// The bytes around each time stay, so the push has no other change: a space before a colon, a
// line break of Windows, an escape, a text that quotes the members, and no line break at the end.
test('time --into writes the time in place of each pending at, and changes no other byte', () => {
  const root = index(setup('into'));
  const file = path.join(root, 'questions.json');
  const draft = (first, second) => '{ "questions" : [\r\n' +
    '  {"id":"q1","asked":{"run":3,"at":"2026-10-16T08:00:00Z"},"question":"Is it pending?"},\n' +
    `\t{"id":"q2","asked":{"run":4,"at" : ${first}},"context":"\\"at\\": \\"pending\\" \\u00e9 é",\n` +
    `   "note":"pending","decision":{"option":"pending","run":4,"at":\n${second}}}]}`;
  const into = (...version) => {
    fs.writeFileSync(file, draft('"pending"', '"pending"'));
    return run(root, 'time', ...version, '--into', file);
  };
  for (const [version, at] of [[['proposal', '2'], '2026-10-17T10:20:00Z'],
    [[], '2026-10-18T08:00:00Z']]) {
    const result = into(...version);
    assert.equal(result.status, 0, result.err);
    assert.equal(result.out, `${at}\n`);
    assert.equal(fs.readFileSync(file, 'utf8'), draft(`"${at}"`, `"${at}"`));
  }
  // With no pending left, the file stays as it is.
  const kept = fs.readFileSync(file);
  assert.equal(run(root, 'time', 'proposal', '1', '--into', file).status, 0);
  assert.deepEqual(fs.readFileSync(file), kept);
});

test('time --into refuses a draft that is missing, no JSON, outside the folder or a link', () => {
  const root = index(setup('into-refused'));
  const pending = '{"questions":[{"asked":{"at":"pending"}}]}';
  const outside = path.join(tmp, 'outside.json');
  fs.writeFileSync(outside, pending);
  const real = path.join(root, 'real.json');
  fs.writeFileSync(real, pending);
  const link = path.join(root, 'questions.json');
  fs.symlinkSync(real, link);
  const broken = path.join(root, 'broken.json');
  fs.writeFileSync(broken, `${pending},`);
  for (const [file, why] of [[path.join(root, 'none.json'), /^Name a file that exists\.\n/],
    [root, /^Name a file under the artifact folder\.\n/],
    [outside, /^Name a file under the artifact folder\.\n/], [link, /^Write to no link\.\n/],
    [broken, /^Name a JSON file\.\n {2}\S*broken\.json is no JSON\.\n$/]]) {
    const result = run(root, 'time', 'proposal', '2', '--into', file);
    assert.equal(result.status, 1, file);
    assert.equal(result.out, '');
    assert.match(result.err, why);
  }
  // With no time, the draft stays as it is.
  assert.equal(run(root, 'time', 'proposal', '9', '--into', real).status, 1);
  assert.equal(fs.readFileSync(outside, 'utf8') + fs.readFileSync(real, 'utf8'), pending + pending);
  assert.equal(fs.readFileSync(broken, 'utf8'), `${pending},`);
  for (const wrong of [['--into'], ['proposal', '2', '--into'], ['proposal', '--into', real],
    ['proposal', '2', real], ['proposal', '2', '--into', real, real]]) {
    assert.equal(run(root, 'time', ...wrong).status, 2, wrong.join(' '));
  }
  assert.equal(run(root, 'copy', 'proposal', '2', '--into', real).status, 2);
});

test('copy writes over no link', () => {
  const root = setup('link');
  fs.symlinkSync(path.join(tmp, 'elsewhere.md'), path.join(root, 'proposal.md'));
  const result = run(root, 'copy', 'proposal', '2');
  assert.equal(result.status, 1);
  assert.match(result.err, /Copy over no link/);
});

test('compare exits 1 for two files with the same name', () => {
  const root = setup('twice');
  run(root, 'copy', 'proposal', '2');
  fs.writeFileSync(path.join(root, 'mockup-draft', 'proposal.md'), 'other\n');
  const files = [path.join(root, 'proposal.md'), path.join(root, 'mockup-draft', 'proposal.md')];
  const result = run(root, 'compare', 'proposal', '2', ...files);
  assert.equal(result.status, 1);
  assert.match(result.err, /Name each file once/);
});

test('a file whose name starts with two dots is inside the folder', () => {
  const root = setup('dots');
  run(root, 'copy', 'proposal', '2');
  fs.writeFileSync(path.join(root, '..draft.md'), 'x');
  const result = run(root, 'compare', 'proposal', '2', ...top(root, 'proposal.md', '..draft.md'));
  assert.equal(result.status, 0);
  assert.match(result.out, /added: \.\.draft\.md/);
});

test('a missing artifact folder exits 1 with no stack trace', () => {
  const result = run(path.join(tmp, 'no-folder'), 'copy', 'proposal', '2');
  assert.equal(result.status, 1);
  assert.match(result.err, /^Pull the work item's artifacts first\.\n {2}The artifact folder /);
  assert.doesNotMatch(result.err, /at /);
});

// Started from a harness home, as a session starts it, the script takes the artifact folder
// that the tool guard allows: outside a run, .qory/artifacts of the checkout, also from a
// folder below it.
test('copy takes the artifact folder of the tool guard', () => {
  const home = path.join(tmp, 'home');
  const plugin = composed.runHome(home);
  const checkout = path.join(tmp, 'checkout');
  fs.mkdirSync(path.join(checkout, '.qory'), { recursive: true });
  fs.mkdirSync(path.join(checkout, 'src'));
  fs.renameSync(setup('guarded'), path.join(checkout, '.qory', 'artifacts'));
  const env = { ...process.env, CLAUDE_PROJECT_DIR: checkout };
  delete env.QORY_RUN_ID;
  const result = spawnSync(process.execPath, [path.join(plugin, 'skills', 'running-a-workflow',
    'versions.cjs'), 'copy', 'proposal', '2'],
    { cwd: path.join(checkout, 'src'), env, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(fs.existsSync(path.join(checkout, '.qory', 'artifacts', 'proposal.md')));
});
