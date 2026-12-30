// Tests of the lock on the acceptance checks: `checks.cjs lock`, `checks.cjs lock --verify`, and
// the rule of the acceptance-lock check that a lock of a cancelled run counts for nothing.
// scripts/check.sh runs them. A fake qory on PATH records each call: its push prints a stored
// version, and its pull copies a folder that stands for Qory Apiary into the store.
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const childProcess = require('node:child_process');

const MODULES = path.join(__dirname, '../modules');
const SCRIPT = path.join(MODULES, 'core/skills/running-a-workflow/checks.cjs');
const TESTDATA = path.join(MODULES, 'software-factory/testdata');
const { main } = require(SCRIPT);
const { watch } = require('./first-line.js');
const { shSpawn } = require('./sh-fakes.js');
const composed = require('./composed-home.js');

const C1 = '5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e';
// C2, the commit of LOCK, is the commit that withLockCommit makes.
const C2 = 'f0dd3d49487e82733743f688c9094f12e56f0eeb';
const LOCKED = '2026-11-15T09:00:00Z';
const LATER = '2026-11-15T11:00:00Z';
const LATEST = '2026-11-15T12:00:00Z';
const PERSON = { kind: 'person', name: 'Sam Example' };

const CHECK_PATH = 'checks/corrected-reply.check.ts';
const CHECK_TEXT = "expect(reply('order-12')).toContain('8:00 to 20:00');\n";
// A helper of the check at the top folder, which no lock holds.
const HELPER_PATH = 'check.config.js';
const HELPER_TEXT = "module.exports = { roots: ['checks'] };\n";

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lock-test-')));
// PUSH_SCRIPT is the checks script in a home with the modules core and software-factory, as qory
// runs a push check from the home: the readers of the Result formats are in its modules.
const PUSH_SCRIPT = (() => {
  const modules = path.join(tmp, 'push-home', 'modules');
  fs.mkdirSync(modules, { recursive: true });
  for (const name of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, name), path.join(modules, name));
  }
  return path.join(modules, 'core/skills/running-a-workflow/checks.cjs');
})();
// viaSh starts each fake program in tmp through /bin/sh; see scripts/sh-fakes.js.
const viaSh = shSpawn(tmp);

// DECOY is the QORY_HARNESS_HOME of every call with an env: its inputs.json has step results, a
// start folder of build plans and start commits that no test has.
const DECOY = composed.decoy(path.join(tmp, 'decoy-home'), {
  step_results: path.join(tmp, 'decoy-steps'), start_artifacts: path.join(tmp, 'decoy-artifacts'),
  start_commits: [{ path: path.join(tmp, 'decoy-work'), commit: 'f'.repeat(40) }],
  workflow: { name: 'write-acceptance-checks' } });
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// OUTSIDE is the plugin folder of a call outside a run: <home>/modules/core of a harness home
// with no inputs.json.
const OUTSIDE = composed.compose(path.join(tmp, 'outside-home'));
// NO_RUN_ID returns the first two lines of verb from a harness home whose inputs.json has no
// qory.run_id.
const NO_RUN_ID = (verb) => ['Restore $QORY_HARNESS_HOME/inputs.json as qory wrote it, then ' +
  `${verb} again.`, '  inputs.json has no member qory.run_id, which qory writes, so the start ' +
  'of the run is unknown.'];

let folders = 0;
const next = (name) => path.join(tmp, `${name}-${++folders}`);
const clone = (value) => JSON.parse(JSON.stringify(value));
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

// DRAFT is the draft that the session writes before lock, with no SHA-256.
const DRAFT = {
  criteria: { version: 1 },
  start_commit: C1,
  commit: C2,
  checks: [{ criterion: 'ac-4', path: CHECK_PATH, command: `npm test -- ${CHECK_PATH}`,
    format: 'junit', failed_with: 1, observed: 'The reply shows the new hours.' }],
};

// criterionHash is the hash that a lock lists for the check of a criterion: the SHA-256 of the
// JSON text [<text>, <check>] of the criterion.
const criterionHash = (criterion) => sha(JSON.stringify([criterion.text, criterion.check]));

// hashesOf returns the hash of each live criterion of a criteria document by id: the record
// that a lock keeps as /criteria/sha256.
const hashesOf = (doc) => Object.fromEntries(doc.criteria.filter((one) => !one.removed)
  .map((one) => [one.id, criterionHash(one)]));

// AC4 is the criterion that the testdata plan as Tests, which DRAFT locks.
const AC4 = JSON.parse(fs.readFileSync(path.join(TESTDATA, 'acceptance-criteria.json'), 'utf8'))
  .criteria.find((one) => one.id === 'ac-4');

// LOCK is DRAFT with the SHA-256 of the files of a new working folder and of the criterion.
const LOCK = clone(DRAFT);
LOCK.checks[0].sha256 = sha(CHECK_TEXT);
LOCK.checks[0].criterion_sha256 = criterionHash(AC4);
LOCK.criteria.sha256 = hashesOf(JSON.parse(fs.readFileSync(path.join(TESTDATA,
  'acceptance-criteria.json'), 'utf8')));

// RESULT_FILE is the Result file of targeted in each build plan of planText, and PLAN_FILES the
// Files cells of its one deliverable: a file at the top folder, a file and a locked file in the
// folder of the check, and a folder.
const RESULT_FILE = 'reports/checks.xml';
const PLAN_FILES = ['src/reply.ts', 'checks/orders.json', CHECK_PATH, 'docs/'];

// planText returns the text of build-plan version number, one per version, with the Files cells
// files.
const planText = (number, files = PLAN_FILES) => `# Plan ${number}\n\n## Deliverables\n\n` +
  '| Id | Change | Criteria | Files | Check |\n|---|---|---|---|---|\n' +
  `| d-1 | Reply with the hours | ac-4 | ${files.map((one) => `\`${one}\``).join(', ')} | ` +
  `${CHECK_PATH} |\n\n## Commands\n\n` +
  '| Kind | Command | Test files | Result file | Result format | Rerun | Source |\n' +
  '|---|---|---|---|---|---|---|\n' +
  `| targeted | npm test -- | \`**\` | ${RESULT_FILE} | junit | none | package.json |\n`;

// The step manifest of LOCK: one step for its check, which runs for the default limit of the
// targeted checks, 5 minutes, and the put-back of the folder of the check, with the Files
// cells in it, and no locked file.
LOCK.build_plan = { version: 1, sha256: sha(planText(1)) };
LOCK.step_manifest = {
  steps: [{ id: 'ac-4-1', command: DRAFT.checks[0].command, result_file: RESULT_FILE,
    minutes: 5, read_only: [{ path: CHECK_PATH }] }],
  put_back: { base: [{ commit: C2 }], folders: [{ path: 'checks' }],
    keep: [{ path: 'checks/orders.json' }], steps: ['ac-4-1'] },
};

// SECOND is another lock of criteria version 1: its check fails with another exit status.
const SECOND = clone(LOCK);
SECOND.checks[0].failed_with = 2;

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value, null, 2));
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

// indexed changes the index.json of root by change, a function of its parsed text.
function indexed(root, change) {
  const file = path.join(root, 'index.json');
  const index = readJson(file);
  change(index);
  writeJson(file, index);
}

// artifacts returns a new artifact folder: the testdata, version 1 of the acceptance criteria,
// approved, build-plan version 1 unless plan is false, and an index.json with no lock.
function artifacts({ plan = true } = {}) {
  const root = next('artifacts');
  fs.cpSync(TESTDATA, root, { recursive: true });
  const criteria = fs.readFileSync(path.join(root, 'acceptance-criteria.json'), 'utf8');
  writeJson(path.join(root, 'acceptance-criteria', 'main', 'v1', 'acceptance-criteria.json'),
    criteria);
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version = 'av_ac1';
  });
  return plan === false ? root : plansUpTo(root, 1);
}

// listed adds version number of type to the index.json of root as its newest version, stored by
// a run at LOCKED, with the members of fields in place of those.
function listed(root, type, number, fields = {}) {
  indexed(root, (index) => {
    let artifact = index.artifacts.find((one) => one.type === type);
    if (!artifact) {
      artifact = { type, name: 'main', stage_id: 'st_6ns22c4pav', approved_version: null,
        newest_version: null, changed_after_approval: false, versions: [] };
      index.artifacts.push(artifact);
    }
    artifact.versions.unshift({ id: `av_${type}${number}`, number,
      writer: { kind: 'run', run_id: 'run_7c3k1' }, cancelled: false, stage_id: artifact.stage_id,
      note: null, at: LOCKED, files: [], approvals: [], ...fields });
    const live = artifact.versions.filter((one) => one.cancelled !== true);
    artifact.newest_version = live.length ? Math.max(...live.map((one) => one.number)) : null;
    // Each lock that a person or a run stores is approved, unless a cancelled run wrote it.
    if (type === 'acceptance-lock' && fields.cancelled !== true) {
      artifact.approved_version = `av_${type}${number}`;
    }
    // Qory Apiary serves as approved the highest criteria version that a note links, above
    // each version that an approval lists, whatever the note is.
    if (type === 'acceptance-criteria' && typeof fields.decision === 'string' &&
      fields.cancelled !== true && fields.withdrawn !== true &&
      !(fields.writer && fields.writer.kind === 'person')) {
      artifact.approved_version = `av_${type}${number}`;
    }
  });
}

// stored adds doc as acceptance-lock version number to root, and lists it with fields and the
// SHA-256 and size of its file.
function stored(root, number, doc, fields = {}) {
  const text = JSON.stringify(doc, null, 2);
  writeJson(path.join(root, 'acceptance-lock', 'main', `v${number}`, 'acceptance-lock.json'), text);
  listed(root, 'acceptance-lock', number, { files: [{ filename: 'acceptance-lock.json',
    content_type: 'application/json', size: Buffer.byteLength(text), sha256: sha(text) }],
  ...fields });
  return root;
}

// criteriaVersion adds version number of the acceptance criteria, with the text of version 1.
function criteriaVersion(root, number, fields, edit = null) {
  listed(root, 'acceptance-criteria', number, fields);
  const file = path.join(root, 'acceptance-criteria', 'main', `v${number}`,
    'acceptance-criteria.json');
  const doc = JSON.parse(fs.readFileSync(path.join(TESTDATA, 'acceptance-criteria.json'), 'utf8'));
  if (edit) edit(doc);
  writeJson(file, doc);
  return root;
}

// withLockCommit makes C2, a commit with no files, the HEAD of the repository at dir, and
// returns dir.
function withLockCommit(dir) {
  const env = { ...process.env, GIT_AUTHOR_NAME: 'Sam Example', GIT_AUTHOR_EMAIL:
    'sam@example.com', GIT_COMMITTER_NAME: 'Sam Example', GIT_COMMITTER_EMAIL: 'sam@example.com',
    GIT_AUTHOR_DATE: LOCKED, GIT_COMMITTER_DATE: LOCKED };
  const made = childProcess.execFileSync('git', ['-C', dir, '-c', 'commit.gpgSign=false',
    'commit-tree', '4b825dc642cb6eb9a060e54bf8d69288fbee4904', '-m', 'The commit of the lock'],
  { env, encoding: 'utf8' }).trim();
  assert.equal(made, C2);
  childProcess.execFileSync('git', ['-C', dir, 'update-ref', 'HEAD', C2]);
  return dir;
}

// working returns a new working folder, the top folder of a new repository, with the locked
// check and its helper.
function working() {
  const dir = next('work');
  fs.mkdirSync(dir, { recursive: true });
  childProcess.execFileSync('git', ['init', '-q', dir]);
  // qory leaves .qory/ out of git, where the verbs of a run keep the cache of the lock.
  fs.appendFileSync(path.join(dir, '.git', 'info', 'exclude'), '/.qory\n');
  writeJson(path.join(dir, CHECK_PATH), CHECK_TEXT);
  writeJson(path.join(dir, HELPER_PATH), HELPER_TEXT);
  return dir;
}

// fakeQory returns { env, calls }: a PATH whose qory records each call in calls, and, when run is
// set, QORY_RUN_ID and a harness home whose inputs.json has qory.run_id. push prints the stored
// version, or exits with pushStatus and the lines of refusal. pull copies server, when set, into
// store and prints store, or printed when set; a pull with --version copies later in place of
// server when later is set. With pullStatus a pull exits with that status. In a run,
// QORY_RUN_REPOSITORIES is repositories, and with null it is not set; outside a run it is not set.
// With checkIn, a push store as pushStore returns, the push runs the real push check of the
// type there, as qory does, and exits 6 with its lines when the check fails.
function fakeQory({ run = false, server = null, store = null, pushStatus = 0, refusal = [],
  pullStatus = 0, later = null, printed = null, repositories = 'example-org/shop',
  checkIn = null } = {}) {
  const bin = next('bin');
  fs.mkdirSync(bin);
  const calls = path.join(bin, 'calls');
  const refused = refusal.map((line) => `printf '%s\\n' '${line}' >&2`).join('\n');
  const copy = server ? `cp -R '${server}/.' '${store}/'` : ':';
  const copyLater = later ? `cp -R '${later}/.' '${store}/'` : copy;
  const checked = checkIn ? `out=$(cd '${checkIn}' && '${process.execPath}' '${PUSH_SCRIPT}' push ` +
    '"$3" "$4" 2>&1) || { printf \'%s\\n\' "$out" >&2; exit 6; }' : ':';
  fs.writeFileSync(path.join(bin, 'qory'), `#!/bin/sh
printf '%s\\n' "$*" >> '${calls}'
case "$1 $2" in
'artifact push')
  if [ ${pushStatus} -ne 0 ]; then
${refused}
    exit ${pushStatus}
  fi
  ${checked}
  echo "Stored $3 version 1."
  exit 0;;
'artifact pull')
  if [ ${pullStatus} -ne 0 ]; then exit ${pullStatus}; fi
  mkdir -p '${store}'
  if [ "$4" = --version ]; then
    ${copyLater}
  else
    ${copy}
  fi
  echo '${printed || store}'
  exit 0;;
esac
exit 9
`, { mode: 0o755 });
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  delete env.QORY_RUN_REPOSITORIES;
  if (run) env.QORY_RUN_ID = 'run-1';
  else delete env.QORY_RUN_ID;
  // A run has the inputs.json of qory in its harness home, here with no start artifacts.
  if (run) {
    env.QORY_HARNESS_HOME = path.join(bin, 'home');
    writeJson(path.join(env.QORY_HARNESS_HOME, 'inputs.json'), { qory: {
      run_id: 'run-1', harness_extensions: {}, start_commits: [], start_artifacts: '' } });
  }
  if (run && repositories !== null) env.QORY_RUN_REPOSITORIES = repositories;
  return { env, calls: () => (fs.existsSync(calls)
    ? fs.readFileSync(calls, 'utf8').split('\n').filter(Boolean) : []) };
}

// call runs the checks script with the plugin folder of the module core of a harness home with
// no inputs.json, OUTSIDE, so that the registry has the types of software-factory. A
// QORY_HARNESS_HOME of deps.env names the home of the session, as qory sets it, so the script
// starts from <home>/modules/core of that home, composed; deps.plugin gives another plugin
// folder. The call itself gets a decoy
// QORY_HARNESS_HOME, whose inputs.json differs, since the checks read the home of the plugin
// folder only.
// REVIEW is the first line of lock for a draft that changes a check with no clear report of
// check-reviewer.
const REVIEW = 'Start check-reviewer on acceptance-lock.json, then lock again.';

// call runs the checks script with argv and deps. A lock that asks for the check review gets
// a clear report of check-reviewer and runs again, as a session does after its review, unless
// deps.review is false.
function call(deps, argv) {
  const first = callOnce(deps, argv);
  if (argv[0] !== 'lock' || deps.review === false || first.lines[0] !== REVIEW) return first;
  const report = /The report of this file is (\S+)\./.exec(first.out);
  const root = deps.artifacts ? deps.artifacts[0] : path.dirname(argv[1]);
  writeJson(path.join(root, report[1]), { reviewer: 'check-reviewer', findings: [] });
  return callOnce(deps, argv);
}

function callOnce(deps, argv) {
  let out = '';
  let err = '';
  const first = watch();
  const plugin = deps.plugin || composed.pluginOf(deps.env, OUTSIDE);
  const status = main(argv, {
    out: { write: (chunk) => { out += chunk; } },
    err: { write: (chunk) => { err += chunk; } },
    plugin,
    firstLine: first.firstLine,
    spawn: viaSh,
    ...deps,
    ...(deps.env ? { env: { ...deps.env, QORY_HARNESS_HOME: DECOY } } : {}),
  });
  // check and lock exit 0 with findings, and their first lines are still findings.
  first.check(status, err, status !== 0 || (['check', 'lock'].includes(argv[0]) &&
    argv[1] !== '--verify'));
  // check, push and end print the line of what they checked on stderr, first. out has it last,
  // as a session reads it.
  const stdout = out;
  if (['check', 'push', 'end'].includes(argv[0]) && [0, 1, 3].includes(status)) {
    const at = err.indexOf('\n') + 1;
    out += err.slice(0, at);
    err = err.slice(at);
  }
  return { status, out, stdout, err, lines: out.split('\n').filter(Boolean) };
}

// lock writes draft to the artifact folder root and runs lock on it in the working folder work.
// In a run, lock gets --inputs with the inputs.json of the harness home, as the skill gives it.
// With review false, no report of check-reviewer is written for it (call).
function lock(root, work, draft, qory = fakeQory(), review = true) {
  const file = path.join(root, 'acceptance-lock.json');
  writeJson(file, draft);
  const home = qory.env.QORY_HARNESS_HOME && path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json');
  const inputs = home && fs.existsSync(home) ? ['--inputs', home] : [];
  const result = call({ cwd: work, artifacts: [root], env: qory.env, review,
    ...(qory.walled ? { walled: qory.walled } : {}) }, ['lock', file, ...inputs]);
  return { ...result, file, calls: qory.calls() };
}

// verify runs lock --verify in the working folder work, with root as the artifact folder.
function verify(root, work, extra = [], qory = fakeQory()) {
  const result = call({ cwd: work, artifacts: [root], env: qory.env,
    ...(qory.walled ? { walled: qory.walled } : {}) }, ['lock', '--verify', ...extra]);
  return { ...result, calls: qory.calls() };
}

// UNFIT is what lock --verify prints for a stored lock version 1 that the schema of the type
// refuses: such a lock counts as no lock, and no verify passes it.
const UNFIT = ['Write the acceptance-lock again: the stored acceptance-lock version 1 counts as ' +
  'no lock.',
  '  The stored acceptance-lock version 1 does not pass the schema of its type.',
  'Verified nothing: the stored acceptance-lock counts as no lock.'];

// unfit asserts that result, of lock --verify, refuses the stored lock as UNFIT.
function unfit(result, why = '') {
  assert.equal(result.status, 1, `${why}: ${result.out}`);
  assert.deepEqual(result.lines, UNFIT, why);
}

function exitsWith(result, status, pattern) {
  assert.equal(result.status, status, result.out + result.err);
  if (pattern) assert.ok(result.lines.some((line) => pattern.test(line)), result.out);
}

// ---- lock ----------------------------------------------------------------------------------

test('lock fills the SHA-256 of each listed file, checks the draft and pushes it', () => {
  const root = artifacts();
  const result = lock(root, working(), DRAFT);
  exitsWith(result, 0);
  assert.deepEqual(readJson(result.file), LOCK);
  assert.deepEqual(result.calls, [`artifact push acceptance-lock ${result.file}`]);
  assert.equal(result.lines.at(-1),
    'Locked 1 file in acceptance-lock: Stored acceptance-lock version 1.');
});

test('lock pushes a changed check only with a clear report of check-reviewer for the draft', () => {
  // Catches: a lock that pushes a new or changed check that no review judged, as after a
  // crash before the review, or a session that locks before the review ends; and a report of
  // another draft, or with a blocking finding, taken as clear.
  const root = artifacts();
  const work = working();
  const none = lock(root, work, DRAFT, fakeQory(), false);
  exitsWith(none, 0);
  assert.equal(none.lines[0], REVIEW);
  const at = /The report of this file is (\S+)\./.exec(none.out)[1];
  assert.match(at, /^\.step-reports\/check-reviewer\/[0-9a-f]{64}\.json$/);
  assert.equal(none.lines.at(-1), 'Locked nothing: 1 finding on the draft.');
  // Nothing is pushed, so a session that ends here leaves no lock that no review judged.
  assert.deepEqual(none.calls, []);
  assert.deepEqual(readJson(none.file), DRAFT);
  const blocking = { severity: 'blocking', quote: 'The check.', problem: 'It checks nothing.',
    fix: 'It checks the reply.', proof: 'failing input: "order-12".',
    point: 'The check passes without the change.' };
  writeJson(path.join(root, at), { reviewer: 'check-reviewer', findings: [blocking] });
  const refused = lock(root, work, DRAFT, fakeQory(), false);
  exitsWith(refused, 0);
  assert.deepEqual(refused.lines.slice(0, 3), ['Fix the blocking findings on ' +
    'acceptance-lock.json, then start check-reviewer again.', '  1 blocking finding in the ' +
    'report, such as: The check passes without the change.',
  `  The report of this file is ${at}.`]);
  assert.deepEqual(refused.calls, []);
  // A report of another draft does not count.
  const other = clone(DRAFT);
  other.checks[0].failed_with = 2;
  writeJson(path.join(root, at), { reviewer: 'check-reviewer', findings: [] });
  const changed = lock(root, work, other, fakeQory(), false);
  exitsWith(changed, 0);
  assert.equal(changed.lines[0], REVIEW);
  const passed = lock(root, work, DRAFT, fakeQory(), false);
  exitsWith(passed, 0);
  assert.deepEqual(passed.calls, [`artifact push acceptance-lock ${passed.file}`]);
});

// runQory returns fakeQory with QORY_RUN_ID set and no run in the harness home: the run id
// that keys the records of the causes of a run (lib/rewrites.cjs).
function runQory() {
  const qory = fakeQory();
  qory.env.QORY_RUN_ID = 'run-1';
  return qory;
}

// plansUpTo adds the build-plan versions after the newest one of root up to newest to its
// index.json, with the file of each and its SHA-256, so that newest is the version that a pull
// reads. With files, each new version has those Files cells.
function plansUpTo(root, newest, files = PLAN_FILES) {
  const plan = readJson(path.join(root, 'index.json')).artifacts
    .find((one) => one.type === 'build-plan');
  for (let number = (plan ? plan.newest_version : 0) + 1; number <= newest; number += 1) {
    listed(root, 'build-plan', number, { files: [{ filename: 'build-plan.md',
      sha256: sha(planText(number, files)) }] });
    writeJson(path.join(root, 'build-plan', 'main', `v${number}`, 'build-plan.md'),
      planText(number, files));
  }
  return root;
}

// NO_PLAN is the stop of a lock whose run pulled no build plan at its start.
const NO_PLAN = ['Push a build plan, then lock the checks in a new run.', '  The lock reads the ' +
  'Result file and the Files of the build plan that the run pulled at its start, and it ' +
  'pulled none.'];

test('lock records the newest pulled build-plan version, and stops when none is pulled', () => {
  // Catches: no build_plan written, or one that the draft has kept, which leaves the second
  // run of Verify with no plan of the lock or with a plan that the session chose; and a lock
  // with no build plan, whose step manifest has no Result file.
  const root = plansUpTo(artifacts(), 2);
  const result = lock(root, working(), { ...DRAFT, build_plan: { version: 1 } });
  exitsWith(result, 0);
  assert.deepEqual(readJson(result.file), { ...LOCK,
    build_plan: { version: 2, sha256: sha(planText(2)) } });
  const none = lock(artifacts({ plan: false }), working(), { ...DRAFT,
    build_plan: { version: 1 } });
  exitsWith(none, 3);
  assert.deepEqual(none.lines.slice(0, 2), NO_PLAN);
  assert.deepEqual(none.calls, []);
});

// commitAll makes dir a repository with one commit of its files, and returns that commit.
function commitAll(dir) {
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args) => childProcess.execFileSync('git', ['-C', dir, ...args],
    { env, encoding: 'utf8' });
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.name=Sam Example', '-c', 'user.email=sam@example.com', 'commit', '-q', '-m',
    'start');
  return git('rev-parse', 'HEAD').trim();
}

// withFurther returns doc with a second check of ac-4 at file of the further repository
// repository, in its list and in its step manifest, with commit as the base of that
// repository.
function withFurther(doc, repository, file, commit) {
  const out = clone(doc);
  const command = `npm test -- ${file}`;
  out.checks.push({ ...out.checks[0], repository, path: file, command, sha256: sha(CHECK_TEXT) });
  const manifest = out.step_manifest;
  for (const step of manifest.steps) step.read_only.push({ repository, path: file });
  manifest.steps.push({ ...manifest.steps[0], id: 'ac-4-2', repository, command });
  manifest.put_back.folders.push({ repository, path: path.posix.dirname(file) });
  manifest.put_back.base.push({ repository, commit });
  manifest.put_back.steps.push('ac-4-2');
  return out;
}

// furtherRun returns a fake qory of a run of the working folder work, whose further
// repositories are the keys of commits, each with its start commit, and whose start artifacts
// are root. pulls has the server and the store of fakeQory.
function furtherRun(root, work, commits, pulls = {}) {
  const qory = fakeQory({ run: true, ...pulls,
    repositories: ['example-org/shop', ...Object.keys(commits)].join(',') });
  writeJson(path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json'), { qory: {
    run_id: 'run-1', harness_extensions: {}, start_artifacts: root,
    start_commits: [{ path: work, commit: C1 },
      ...Object.entries(commits).map(([repository, commit]) => ({
        path: path.join(work, '.qory/repositories', repository), commit }))] } });
  return qory;
}

// lockType returns the type acceptance-lock of the registry of this checkout.
function lockType() {
  const { LIBRARY } = require(path.join(path.dirname(SCRIPT), 'lib/registry.cjs'));
  return require(path.join(MODULES, 'software-factory/skills/running-a-software-workflow',
    'workflow-checks.cjs'))(LIBRARY).types.find((one) => one.type === 'acceptance-lock');
}

// The path of a further repository, and its check, below the working folder.
const WEB = 'example-org/web';
const WEB_FOLDER = `.qory/repositories/${WEB}`;
const WEB_CHECK = 'checks/web.check.ts';

test('lock writes the step manifest of checks in two repositories, with the base of each', () => {
  // Catches: a step of a further repository with no repository, a step id that does not count
  // the checks of its criterion, a further base that is not its start commit, and a Files cell
  // of a further repository kept in the run's repository or outside a folder.
  const work = working();
  writeJson(path.join(work, WEB_FOLDER, WEB_CHECK), CHECK_TEXT);
  const base = commitAll(path.join(work, WEB_FOLDER));
  const root = plansUpTo(artifacts({ plan: false }), 1, [...PLAN_FILES,
    `${WEB_FOLDER}/checks/web-data.json`, `${WEB_FOLDER}/src/web.ts`]);
  const draft = clone(DRAFT);
  draft.checks.push({ criterion: 'ac-4', repository: WEB, path: WEB_CHECK,
    command: `npm test -- ${WEB_CHECK}`, format: 'junit', failed_with: 1,
      observed: 'The reply shows the new hours.' });
  const result = lock(root, work, draft, furtherRun(root, work, { [WEB]: base }));
  exitsWith(result, 0);
  // Each step keeps every locked file read-only, the check of the further repository with
  // its repository. The Result file of each step is relative to the folder of its
  // repository, where qory runs the step.
  const readOnly = [{ path: CHECK_PATH }, { repository: WEB, path: WEB_CHECK }];
  assert.deepEqual(readJson(result.file).step_manifest, {
    steps: [{ id: 'ac-4-1', command: DRAFT.checks[0].command, result_file: RESULT_FILE,
      minutes: 5, read_only: readOnly }, { id: 'ac-4-2', repository: WEB,
      command: `npm test -- ${WEB_CHECK}`, result_file: RESULT_FILE, minutes: 5,
      read_only: readOnly }],
    put_back: {
      base: [{ commit: C2 }, { repository: WEB, commit: base }],
      folders: [{ path: 'checks' }, { repository: WEB, path: 'checks' }],
      keep: [{ path: 'checks/orders.json' }, { repository: WEB, path: 'checks/web-data.json' }],
      steps: ['ac-4-1', 'ac-4-2'],
    },
  });
  // The lock that it wrote passes lock --verify, with the base an ancestor of HEAD.
  // The pull folder has the index.json of the start, with the build plan that the lock read.
  const server = next('server');
  fs.cpSync(root, server, { recursive: true });
  stored(server, 1, readJson(result.file));
  exitsWith(verify(server, work, [], furtherRun(root, work, { [WEB]: base },
    { server, store: next('store') })), 0);
  // A lock with no file of the run's repository has no base of it.
  const alone = clone(draft);
  alone.checks.shift();
  const webOnly = lock(root, work, alone, furtherRun(root, work, { [WEB]: base }));
  exitsWith(webOnly, 0);
  assert.deepEqual(readJson(webOnly.file).step_manifest.put_back, {
    base: [{ repository: WEB, commit: base }], folders: [{ repository: WEB, path: 'checks' }],
    keep: [{ repository: WEB, path: 'checks/web-data.json' }], steps: ['ac-4-1'] });
  // The manifest names a further repository as QORY_RUN_REPOSITORIES does, which qory reads,
  // also when the draft spells it in other case, and lock --verify passes that lock.
  const spelled = clone(draft);
  spelled.checks[1].repository = WEB.toUpperCase();
  const canonical = lock(root, work, spelled, furtherRun(root, work, { [WEB]: base }));
  exitsWith(canonical, 0);
  const written = readJson(canonical.file);
  assert.equal(written.checks[1].repository, WEB.toUpperCase());
  assert.deepEqual(written.step_manifest.steps[1].repository, WEB);
  assert.deepEqual(written.step_manifest.put_back.base[1], { repository: WEB, commit: base });
  assert.ok(written.step_manifest.steps[0].read_only.some((one) => one.repository === WEB));
  const upper = next('server');
  fs.cpSync(root, upper, { recursive: true });
  stored(upper, 1, written);
  exitsWith(verify(upper, work, [], furtherRun(root, work, { [WEB]: base },
    { server: upper, store: next('store') })), 0);
  // Beside the lock of the draft, the respelled repository is the same file: the lock keeps
  // its check, as no changed check of an unchanged criterion, and it needs no review.
  const kept = lock(server, work, spelled, furtherRun(server, work, { [WEB]: base }), false,
    false);
  exitsWith(kept, 0);
  // Outside a run, the start commit of a further repository is unknown.
  const outside = lock(artifacts(), work, draft);
  exitsWith(outside, 3);
  assert.deepEqual(outside.lines.slice(0, 2), [`Lock the checks of "${WEB}" in a run.`,
    '  Outside a run its start commit is unknown, and the step manifest needs it.']);
  // A start with no commit of the further repository, or with two.
  for (const commits of [[], [{ path: path.join(work, WEB_FOLDER), commit: C1 },
    { path: path.join(work, WEB_FOLDER), commit: C2 }]]) {
    const qory = furtherRun(root, work, {});
    qory.env.QORY_RUN_REPOSITORIES = `example-org/shop,${WEB}`;
    writeJson(path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json'), { qory: {
      run_id: 'run-1', harness_extensions: {}, start_artifacts: root, start_commits: commits } });
    const lacking = lock(root, work, draft, qory);
    exitsWith(lacking, 3);
    assert.deepEqual(lacking.lines.slice(0, 2), [`Report to a member: inputs.json lists no ` +
      `single start commit of "${WEB}".`, `  qory.start_commits has ${commits.length
      ? 'two commits' : 'no entry'} for ${WEB_FOLDER}.`]);
  }
});

test('lock records no commit that a member\'s session took out', () => {
  // Catches: a lock with a commit that only this checkout had. The next session, or a machine
  // after a hand back, lacks it, so the lock counts as none there.
  const work = working();
  writeJson(path.join(work, WEB_FOLDER, WEB_CHECK), CHECK_TEXT);
  // rewrite commits the files of dir and then a change, which it takes back for another one. It
  // returns the first commit, the one that is gone, and HEAD.
  const rewrite = (dir) => {
    const base = commitAll(dir);
    const more = (text) => {
      fs.writeFileSync(path.join(dir, 'left.txt'), text);
      return commitAll(dir);
    };
    const gone = more('left');
    childProcess.execFileSync('git', ['-C', dir, 'reset', '-q', '--hard', base]);
    return { base, gone, head: more('kept') };
  };
  const web = rewrite(path.join(work, WEB_FOLDER));
  const own = rewrite(work);
  const root = plansUpTo(artifacts({ plan: false }), 1, [...PLAN_FILES,
    `${WEB_FOLDER}/checks/web-data.json`]);
  const draft = { ...clone(DRAFT), start_commit: own.gone, commit: own.gone };
  draft.checks.push({ criterion: 'ac-4', repository: WEB, path: WEB_CHECK,
    command: `npm test -- ${WEB_CHECK}`, format: 'junit', failed_with: 1,
    observed: 'The reply shows the new hours.' });
  const written = (walled) => {
    const qory = furtherRun(root, work, { [WEB]: web.gone });
    const file = path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json');
    const data = readJson(file);
    data.qory.start_commits[0].commit = own.gone;
    writeJson(file, { qory: { ...data.qory, session: 1,
      repositories: ['example-org/shop', WEB] } });
    const result = lock(root, work, draft, { ...qory, walled: () => walled });
    exitsWith(result, 0);
    const doc = readJson(result.file);
    return [doc.start_commit, doc.commit, doc.step_manifest.put_back.base];
  };
  // The commit of the checks is HEAD, which has them.
  assert.deepEqual(written(false), [own.base, own.head,
    [{ commit: own.head }, { repository: WEB, commit: web.base }]]);
  // On a machine the lock is as before.
  assert.deepEqual(written(true), [own.gone, own.gone,
    [{ commit: own.gone }, { repository: WEB, commit: web.gone }]]);
});

test('lock cuts the line of a further repository with no single start commit to 100 ' +
  'characters', () => {
  // Catches: a first line over 100 characters for a long repository name, which a log viewer
  // cuts before its end.
  const long = `example-org/${'w'.repeat(90)}`;
  const work = working();
  writeJson(path.join(work, '.qory/repositories', long, WEB_CHECK), CHECK_TEXT);
  commitAll(path.join(work, '.qory/repositories', long));
  const root = plansUpTo(artifacts({ plan: false }), 1);
  const draft = clone(DRAFT);
  draft.checks.push({ criterion: 'ac-4', repository: long, path: WEB_CHECK,
    command: `npm test -- ${WEB_CHECK}`, format: 'junit', failed_with: 1,
      observed: 'The reply shows the new hours.' });
  const qory = furtherRun(root, work, {});
  qory.env.QORY_RUN_REPOSITORIES = `example-org/shop,${long}`;
  const lacking = lock(root, work, draft, qory);
  exitsWith(lacking, 3);
  assert.equal(lacking.lines[0], 'Report to a member: inputs.json lists no single start commit ' +
    `of "example-org/${'w'.repeat(18)}...".`);
  assert.equal(lacking.lines[0].length, 100);
});

test('lock stops when the pulled artifacts lack the build plan that it records', () => {
  // Catches: a lock that writes a step manifest with no build plan to read it from. The
  // newest version of the plan is the one that the lock records, and the pull left no folder
  // of it.
  const root = artifacts();
  listed(root, 'build-plan', 2, { files: [{ filename: 'build-plan.md',
    sha256: sha(planText(2)) }] });
  const result = lock(root, working(), DRAFT);
  exitsWith(result, 3);
  assert.deepEqual(result.lines.slice(0, 2), ['Run `qory artifact pull build-plan --version 2`, ' +
    'then check again.',
    '  The store lacks build-plan version 2, the newest version that counts.']);
});

test('the folder of a check keeps its Files cells, and a file at the top folder keeps all', () => {
  // Catches: a Files cell kept outside the folders of the locked files, a locked file kept, a
  // folder cell not kept, or kept with its last /, and a file at the top folder that does not
  // make the top folder `.`.
  const only = lock(artifacts(), working(), DRAFT);
  exitsWith(only, 0);
  assert.deepEqual(readJson(only.file).step_manifest.put_back, { base: [{ commit: C2 }],
    folders: [{ path: 'checks' }], keep: [{ path: 'checks/orders.json' }], steps: ['ac-4-1'] });
  const top = clone(DRAFT);
  top.checks[0].path = 'reply.check.ts';
  top.checks[0].command = 'npm test -- reply.check.ts';
  const work = working();
  writeJson(path.join(work, 'reply.check.ts'), CHECK_TEXT);
  const whole = lock(artifacts(), work, top);
  exitsWith(whole, 0);
  assert.deepEqual(readJson(whole.file).step_manifest.put_back, { base: [{ commit: C2 }],
    folders: [{ path: '.' }], keep: PLAN_FILES.map((one) => ({ path: one.replace(/\/$/, '') })),
    steps: ['ac-4-1'] });
});

// planWith returns a new artifact folder whose build-plan version 1 has one deliverable of
// ac-4 for each of rows, [id, Files cells, Check], and the targeted row of planText.
function planWith(rows) {
  const root = artifacts({ plan: false });
  const text = planText(1).replace(/\| d-1 .*\n/, rows.map(([id, files, check]) =>
    `| ${id} | Change ${id} | ac-4 | ${files.map((one) => `\`${one}\``).join(', ')} | ` +
    `${check} |\n`).join(''));
  listed(root, 'build-plan', 1, { files: [{ filename: 'build-plan.md', sha256: sha(text) }] });
  writeJson(path.join(root, 'build-plan', 'main', 'v1', 'build-plan.md'), text);
  return root;
}

// startWith returns { work, start }: a new working folder whose start commit, start, has a
// file of the text "start" at each of files.
function startWith(files) {
  const work = next('work');
  for (const file of files) writeJson(path.join(work, file), 'start');
  return { work, start: commitAll(work) };
}

// draftOf returns the draft of a lock with the start commit start and a check of ac-4 at
// each of checks.
function draftOf(start, checks = [CHECK_PATH]) {
  const draft = clone(DRAFT);
  draft.start_commit = start;
  draft.checks = checks.map((check) => ({ ...DRAFT.checks[0], path: check,
    command: `npm test -- ${check}` }));
  return draft;
}

test('the lock holds only the files of its checks, and the schema refuses a list of others',
  () => {
    // Catches: a helper, a fixture or a runner config that a check uses in read_only, or its
    // folder as a check folder, and a draft with a list of such files that locks.
    const HELPERS = ['vitest.config.ts', 'tests/helpers/clock.ts', 'checks/orders.fixture.json'];
    const root = planWith([['d-1', ['src/reply.ts', 'tests/helpers/', CHECK_PATH], CHECK_PATH]]);
    const { work, start } = startWith(HELPERS);
    writeJson(path.join(work, CHECK_PATH), CHECK_TEXT);
    const locked = lock(root, work, draftOf(start));
    exitsWith(locked, 0);
    const written = readJson(locked.file);
    assert.deepEqual(written.step_manifest.steps[0].read_only, [{ path: CHECK_PATH }]);
    assert.deepEqual(written.step_manifest.put_back, { base: [{ commit: C2 }],
      folders: [{ path: 'checks' }], keep: [], steps: ['ac-4-1'] });
    assert.deepEqual(lockType().lock.files(written).map((one) => one.path), [CHECK_PATH]);
    const listed = { ...draftOf(start), support: HELPERS.map((one) => ({ path: one })) };
    const refused = lock(root, work, listed);
    exitsWith(refused, 0);
    assert.deepEqual(refused.lines.slice(0, 2), ['Remove the member "support" from ' +
      'acceptance-lock.json.', '  The schema has no such member.']);
    assert.deepEqual(refused.calls, []);
  });

test('a check of the whole suite locks its file alone, and no test file beside the suite', () => {
  // Catches: a lock that holds the test files that the suite runs, or that puts back a folder
  // with no check in it, so that the plan and the lock contradict for a test that a step must
  // change.
  const SUITE = 'checks/suite.check.ts';
  const CHANGED = 'e2e/hours.spec.ts';
  const root = planWith([['d-1', [SUITE], SUITE], ['d-2', [CHANGED], 'n/a']]);
  const { work, start } = startWith([CHANGED, 'e2e/orders.spec.ts', 'unit/reply.test.ts']);
  writeJson(path.join(work, SUITE), CHECK_TEXT);
  const locked = lock(root, work, draftOf(start, [SUITE]));
  exitsWith(locked, 0);
  const { steps, put_back: putBack } = readJson(locked.file).step_manifest;
  assert.deepEqual(steps[0].read_only, [{ path: SUITE }]);
  assert.deepEqual(putBack.folders, [{ path: 'checks' }]);
  assert.deepEqual(putBack.keep, []);
});

test('the second run keeps a folder cell of a check folder, and a locked file in it stays ' +
  'read-only', () => {
  // Catches: a step's change below a folder cell in a check folder put back, so that a check
  // of the whole suite gives a false finding; a folder cell above a check folder that keeps
  // nothing, or keeps a path outside the check folders; and a locked file in a kept folder
  // that loses its read-only place.
  const SUITE = 'checks/suite.check.ts';
  const BESIDE = 'src/reply.test.ts';
  const DEEP = 'lib/hours/hours.test.ts';
  const root = planWith([['d-1', [SUITE], SUITE], ['d-2', ['src/', 'lib/'], 'n/a']]);
  const { work, start } = startWith(['src/reply.ts', 'lib/hours/hours.ts']);
  for (const file of [SUITE, BESIDE, DEEP]) writeJson(path.join(work, file), CHECK_TEXT);
  const locked = lock(root, work, draftOf(start, [SUITE, BESIDE, DEEP]));
  exitsWith(locked, 0);
  const { steps, put_back: putBack } = readJson(locked.file).step_manifest;
  assert.deepEqual(steps[0].read_only.map((one) => one.path), [SUITE, BESIDE, DEEP]);
  assert.deepEqual(putBack.folders, [{ path: 'checks' }, { path: 'src' }, { path: 'lib/hours' }]);
  assert.deepEqual(putBack.keep, [{ path: 'src' }, { path: 'lib/hours' }]);
  exitsWith(verify(stored(root, 1, readJson(locked.file)), work), 0);
});

test('a folder cell of a further repository keeps its check folders, and never its top folder',
  () => {
    // Catches: the folder of a further repository read as a path of the run's repository, a
    // keep place '.', which qory refuses, and a folder cell below a check folder of a further
    // repository kept without its repository or not at all.
    const work = working();
    writeJson(path.join(work, WEB_FOLDER, 'README.md'), 'start');
    const base = commitAll(path.join(work, WEB_FOLDER));
    // The writer adds a check in a folder and one at the top folder of the further
    // repository, so that its top folder is a check folder.
    writeJson(path.join(work, WEB_FOLDER, WEB_CHECK), CHECK_TEXT);
    writeJson(path.join(work, WEB_FOLDER, 'web.check.ts'), CHECK_TEXT);
    const data = `${WEB_FOLDER}/checks/data/`;
    const draft = clone(DRAFT);
    draft.checks = [WEB_CHECK, 'web.check.ts'].map((file) => ({ criterion: 'ac-4',
      repository: WEB, path: file, command: `npm test -- ${file}`, format: 'junit',
      failed_with: 1, observed: 'The reply shows the new hours.' }));
    const root = plansUpTo(artifacts({ plan: false }), 1, [`${WEB_FOLDER}/`, data, CHECK_PATH]);
    const whole = lock(root, work, draft, furtherRun(root, work, { [WEB]: base }));
    exitsWith(whole, 0);
    assert.deepEqual(readJson(whole.file).step_manifest.put_back, {
      base: [{ repository: WEB, commit: base }],
      folders: [{ repository: WEB, path: 'checks' }, { repository: WEB, path: '.' }],
      keep: [{ repository: WEB, path: 'checks' }, { repository: WEB, path: 'checks/data' }],
      steps: ['ac-4-1', 'ac-4-2'] });
    // A folder cell below a check folder alone keeps that folder, with its repository.
    draft.checks.pop();
    const below = plansUpTo(artifacts({ plan: false }), 1, [data, CHECK_PATH]);
    const sub = lock(below, work, draft, furtherRun(below, work, { [WEB]: base }));
    exitsWith(sub, 0);
    assert.deepEqual(readJson(sub.file).step_manifest.put_back, {
      base: [{ repository: WEB, commit: base }], folders: [{ repository: WEB, path: 'checks' }],
      keep: [{ repository: WEB, path: 'checks/data' }], steps: ['ac-4-1'] });
  });

test('lock gives the step manifest the limit of the targeted checks and the plan\'s Result ' +
  'file', () => {
  // Catches: a manifest with the default limit when the settings set another, or with a
  // Result file that the plan does not have.
  const root = plansUpTo(artifacts(), 1);
  const qory = homeRun(root);
  writeJson(path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json'), { qory: { run_id: 'run-1',
    harness_extensions: { 'software-factory': { command_limits_minutes: { targeted_checks: 12 } } },
    start_commits: [], start_artifacts: root } });
  const result = lock(root, working(), DRAFT, qory);
  exitsWith(result, 0);
  assert.equal(readJson(result.file).step_manifest.steps[0].minutes, 12);
  // A limit that the settings break stops the lock with the fix of the setting.
  writeJson(path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json'), { qory: { run_id: 'run-1',
    harness_extensions: { 'software-factory': { command_limits_minutes: { targeted_checks: 61 } } },
    start_commits: [], start_artifacts: root } });
  const over = lock(root, working(), DRAFT, qory);
  exitsWith(over, 3);
  assert.match(over.lines[0], /^Set .*targeted_checks.* to at most 60\.$/);
  // A plan with no Result file of targeted stops the lock.
  const bare = artifacts({ plan: false });
  listed(bare, 'build-plan', 1, { files: [{ filename: 'build-plan.md',
    sha256: sha(planText(1).replace(RESULT_FILE, 'none')) }] });
  writeJson(path.join(bare, 'build-plan', 'main', 'v1', 'build-plan.md'),
    planText(1).replace(RESULT_FILE, 'none'));
  const none = lock(bare, working(), DRAFT);
  exitsWith(none, 3);
  assert.deepEqual(none.lines.slice(0, 2), ['Set the Result file of targeted in the build plan ' +
    'to a path in the checkout, then push it.', '  Row 1 of targeted in build-plan version 1 has ' +
    'none, and the step manifest of the lock needs it.']);
});

// The targeted row of planText, and rowsPlan, the text of build-plan version 1 with rows in
// its place.
const ONE_ROW = `| targeted | npm test -- | \`**\` | ${RESULT_FILE} | junit | none | package.json |\n`;
const rowsPlan = (...rows) => planText(1).replace(ONE_ROW, rows.map((row) => `${row}\n`)
  .join(''));
// UNIT_ROW runs the checks in checks/, and E2E_ROW those in e2e/, each with its Result file.
const UNIT_ROW = '| targeted | npm test -- | `checks/**` | reports/checks.xml | junit | ' +
  'none | package.json |';
const E2E_ROW = '| targeted | npx playwright test {path} | `e2e/**` | reports/e2e.xml | junit | none | ' +
  'package.json |';
const E2E_CHECK = 'e2e/hours.spec.ts';

test('lock fills each check from the targeted row of its path, with the Result file of the row',
  () => {
    // Catches: one targeted row for every check, a command that is not the filled command of
    // the row of its path, a format kept from the draft, and one Result file for every step.
    assert.notEqual(rowsPlan(UNIT_ROW), planText(1));
    const root = planAs(artifacts(), rowsPlan(UNIT_ROW, E2E_ROW));
    const work = working();
    writeJson(path.join(work, E2E_CHECK), CHECK_TEXT);
    const draft = clone(DRAFT);
    draft.checks[0].command = 'written by the session';
    delete draft.checks[0].format;
    draft.checks.push({ criterion: 'ac-4', path: E2E_CHECK, command: 'x', failed_with: 1,
      observed: 'The reply shows the new hours.' });
    const result = lock(root, work, draft);
    exitsWith(result, 0);
    const written = readJson(result.file);
    assert.deepEqual(written.checks.map((one) => [one.command, one.format]), [
      [`npm test -- ${CHECK_PATH}`, 'junit'], [`npx playwright test ${E2E_CHECK}`, 'junit']]);
    assert.deepEqual(written.step_manifest.steps.map((one) => [one.id, one.command,
      one.result_file]), [['ac-4-1', `npm test -- ${CHECK_PATH}`, 'reports/checks.xml'],
      ['ac-4-2', `npx playwright test ${E2E_CHECK}`, 'reports/e2e.xml']]);
    // lock --verify passes the lock, and finds the two Result files swapped.
    const server = () => stored(planAs(artifacts(), rowsPlan(UNIT_ROW, E2E_ROW)), 1, written);
    exitsWith(verify(server(), work), 0);
    const swapped = clone(written);
    const [one, two] = swapped.step_manifest.steps;
    [one.result_file, two.result_file] = [two.result_file, one.result_file];
    const differs = verify(stored(planAs(artifacts(), rowsPlan(UNIT_ROW, E2E_ROW)), 1, swapped),
      work);
    exitsWith(differs, 1);
    assert.equal(differs.lines[0], 'Lock the checks again: the step manifest differs from the ' +
      'lock.');
    // A path of no row and a path of two rows are each a finding with exit 1, which goes back
    // to the writer, and lock writes nothing: no command and no step manifest.
    const stops = (plan, lines) => {
      const stopped = lock(planAs(artifacts(), plan), work, draft);
      exitsWith(stopped, 0);
      assert.deepEqual(stopped.lines, [...lines, 'Locked nothing: 1 finding on the draft.']);
      const left = readJson(stopped.file);
      assert.equal(left.checks[0].command, 'written by the session');
      assert.equal(left.step_manifest, undefined);
    };
    stops(rowsPlan(UNIT_ROW), ['Add a targeted row whose Test files match the check of ac-4 ' +
      'to the build plan, then lock again.', `  No targeted row of build-plan version 1 ` +
      `matches ${E2E_CHECK}.`]);
    stops(rowsPlan(UNIT_ROW, E2E_ROW.replace('`e2e/**`', '`**`')), ['Change the Test files ' +
      'of the targeted rows so that one row matches the check of ac-4.', '  Rows 1 and 2 of ' +
      `build-plan version 1 match ${CHECK_PATH}.`]);
  });

test('the checks of two criteria in one folder of a {folder} row stop the lock and the push',
  () => {
    // Catches: two checks that one run of a folder judges together, so the result of one
    // decides the other. Checks of two criteria share one file, or sit in two folders.
    const FOLDER_ROW = `| targeted | go test ./{folder}/... | \`**\` | ${RESULT_FILE} | junit | ` +
      'none | package.json |';
    const plan = rowsPlan(FOLDER_ROW);
    const root = planAs(artifacts(), plan);
    const criteria = path.join(root, 'acceptance-criteria', 'main', 'v1',
      'acceptance-criteria.json');
    const doc = readJson(criteria);
    TWO(doc);
    writeJson(criteria, doc);
    writeJson(path.join(root, 'acceptance-criteria.json'), doc);
    const work = working();
    writeJson(path.join(work, 'checks/hours.check.ts'), 'the second check');
    const draft = clone(DRAFT);
    draft.checks.push({ criterion: 'ac-2', path: 'checks/hours.check.ts', command: 'x',
      failed_with: 1, observed: 'The reply shows the new hours.' });
    const clash = new RegExp(`^ {2}"${CHECK_PATH.replace(/\./g, '\\.')}" of ac-4 and ` +
      '"checks/hours\\.check\\.ts" of ac-2 are both in "checks", and the command of their ' +
      'targeted row runs every test in it\\.$');
    const stopped = lock(root, work, draft);
    exitsWith(stopped, 0);
    assert.equal(stopped.lines[0], 'Put both checks in one test file, or in separate folders.');
    assert.match(stopped.lines[1], clash);
    assert.equal(stopped.lines.at(-1), 'Locked nothing: 1 finding on the draft.');
    assert.equal(readJson(stopped.file).step_manifest, undefined);
    // The push check finds the same.
    const pushedLock = clone(twoLock(1));
    for (const check of pushedLock.checks) check.command = 'go test ./checks/...';
    const push = pushed(pushedLock, { plan: PLAN.replace('| `npm test --` | `**` |',
      '| `go test ./{folder}/...` | `**` |') });
    exitsWith(push, 1, clash);
    // Checks of two criteria in one test file, and checks in two folders, pass.
    const shared = clone(draft);
    shared.checks[1].path = CHECK_PATH;
    exitsWith(lock(root, work, shared), 0);
    const moved = clone(draft);
    moved.checks[1].path = 'more/hours.check.ts';
    writeJson(path.join(work, 'more/hours.check.ts'), 'the second check');
    exitsWith(lock(root, work, moved), 0);
  });

// verifyOf returns a fake qory of a run of Verify of the working folder work, whose pull prints
// root, with the step results of the stored acceptance-lock version 1 of root in a new folder:
// for each step of its step manifest a green result of 1 test in first/<id>/, and in
// second/<id>/ for each id of put_back.steps. Each result.json copies read_only of its step,
// with the SHA-256 of the lock before and after, and source.json describes version 1.
function verifyOf(root, work) {
  const qory = fakeQory({ run: true, store: root });
  const steps = next('steps');
  writeJson(path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json'), { qory: {
    run_id: 'run-1', harness_extensions: {}, start_artifacts: '', start_commits: [{ path: work,
      commit: childProcess.execFileSync('git', ['-C', work, 'rev-parse', 'HEAD'],
        { encoding: 'utf8' }).trim() }],
    review_session: { reports: next('reports') }, step_results: steps } });
  const file = path.join(root, 'acceptance-lock', 'main', 'v1', 'acceptance-lock.json');
  const doc = readJson(file);
  writeJson(path.join(steps, 'source.json'), { artifact: 'acceptance-lock', version: 1,
    file: 'acceptance-lock.json', sha256: sha(fs.readFileSync(file)) });
  const hashOf = (place) => doc.checks.find((one) =>
    one.path === place.path && one.repository === place.repository).sha256;
  const junit = '<testsuites><testsuite name="t"><testcase name="t0" file="t.js"/>' +
    '</testsuite></testsuites>';
  const { steps: all, put_back: putBack } = doc.step_manifest;
  for (const [pass, ids] of [['first', all.map((one) => one.id)], ['second', putBack.steps]]) {
    for (const step of all.filter((one) => ids.includes(one.id))) {
      const dir = path.join(steps, pass, step.id);
      writeJson(path.join(dir, 'result'), junit);
      writeJson(path.join(dir, 'log'), `output of ${step.id}\n`);
      writeJson(path.join(dir, 'result.json'), { id: step.id, pass, state: 'ran', stop: null,
        exit: 0, signal: null, timed_out: false, oom_killed: false, ms: 1000,
        read_only: step.read_only.map((place) => ({ ...place, before: hashOf(place),
          after: hashOf(place) })),
        result_file: { present: true, sha256: sha(junit), refused: null } });
    }
  }
  return { qory, steps };
}

test('run locked in Verify reads the step manifest that lock writes', () => {
  // Catches: a reader that takes the step ids, the read-only places, put_back.keep or
  // put_back.steps from other members than those of step_manifest that lock writes: a step
  // id that the reader does not find, or a kept file that the second run puts back.
  const work = working();
  writeJson(path.join(work, 'checks/second.check.ts'), CHECK_TEXT);
  writeJson(path.join(work, 'checks/orders.json'), '{}\n');
  const base = commitAll(work);
  const root = artifacts();
  const draft = clone(DRAFT);
  draft.commit = base;
  draft.checks.push({ criterion: 'ac-4', path: 'checks/second.check.ts',
    command: 'npm test -- checks/second.check.ts', format: 'junit', failed_with: 1,
      observed: 'The reply shows the new hours.' });
  // The lock runs in a run whose settings give the targeted checks 12 minutes.
  const locking = homeRun(root);
  writeJson(path.join(locking.env.QORY_HARNESS_HOME, 'inputs.json'), { qory: { run_id: 'run-1',
    harness_extensions: { 'software-factory': { command_limits_minutes: { targeted_checks: 12 } } },
    start_commits: [], start_artifacts: root } });
  const locked = lock(root, work, draft, locking);
  exitsWith(locked, 0);
  const doc = readJson(locked.file);
  assert.deepEqual(doc.step_manifest.steps.map((one) => [one.id, one.minutes]),
    [['ac-4-1', 12], ['ac-4-2', 12]]);
  assert.deepEqual(doc.step_manifest.put_back.keep, [{ path: 'checks/orders.json' }]);
  stored(root, 1, doc);
  // The change edits a kept file and adds a file that the second run puts back.
  writeJson(path.join(work, 'checks/orders.json'), '{"changed": true}\n');
  writeJson(path.join(work, 'checks/extra.json'), '{}\n');
  commitAll(work);
  const { qory, steps } = verifyOf(root, work);
  const run = (argv) => call({ cwd: work, artifacts: [root], env: qory.env }, argv);
  const records = () => {
    const folder = path.join(root, '.reports', 'runs');
    return fs.readdirSync(folder).filter((name) => name.endsWith('.json')).sort()
      .map((name) => readJson(path.join(folder, name)));
  };
  const first = run(['run', 'locked']);
  exitsWith(first, 0, /: 2 green, 0 red\.$/);
  const record = records().pop();
  // The record has the limit that qory ran the steps with, not the default of the settings.
  assert.deepEqual([record.limit_minutes, record.limit_source], [12, 'step_manifest']);
  assert.deepEqual(record.checks.map((one) => [one.step, one.state, one.result_sha256]),
    ['ac-4-1', 'ac-4-2'].map((id) => [id, 'green',
      sha(fs.readFileSync(path.join(steps, 'first', id, 'result.json')))]));
  const again = run(['run', 'locked', '--second-run']);
  exitsWith(again, 0, /with 1 file put back: 2 same, 0 different\.$/);
  const second = records().pop();
  assert.deepEqual([second.put_back, second.limit_minutes, second.limit_source],
    [['checks/extra.json'], 12, 'step_manifest']);
});

test('lock --verify in Verify reads the lock version that source.json names', () => {
  // Catches: lock --verify in Verify that reads the newest lock, the approved one, or a lock
  // whose bytes differ from the ones that qory ran.
  const work = working();
  const base = commitAll(work);
  const root = artifacts();
  const draft = clone(DRAFT);
  draft.commit = base;
  const doc = readJson(lock(root, work, draft, homeRun(root)).file);
  stored(root, 1, doc);
  // A relock of the same criteria version by a run of write-acceptance-checks, which counts
  // with no approval of its own.
  stored(root, 2, { ...doc, start_commit: C1 }, { writer: RELOCKER });
  const { qory, steps } = verifyOf(root, work);
  const source = (number) => writeJson(path.join(steps, 'source.json'), {
    artifact: 'acceptance-lock', version: number, file: 'acceptance-lock.json',
    sha256: sha(fs.readFileSync(path.join(root, 'acceptance-lock', 'main', `v${number}`,
      'acceptance-lock.json'))) });
  const older = verify(root, work, [], qory);
  exitsWith(older, 0);
  assert.equal(older.lines.at(-1), 'Verified acceptance-lock version 1: 1 locked file, ' +
    '0 findings.');
  source(2);
  assert.equal(verify(root, work, [], qory).lines.at(-1), 'Verified acceptance-lock version 2: ' +
    '1 locked file, 0 findings.');
  // --version must be the version that qory ran, after the gates of a version that counts.
  source(1);
  const given = verify(root, work, ['--version', '2'], qory);
  exitsWith(given, 3);
  assert.equal(given.lines[0], 'Report to a member: qory ran acceptance-lock version 1, and ' +
    'lock --verify was given version 2.');
  // qory ran the approved version 1, and the newer relock of the same criteria version needs
  // no approval: the session verifies what qory ran.
  const approve = (number) => indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-lock').approved_version =
      `av_acceptance-lock${number}`;
  });
  approve(1);
  const ran = verify(root, work, ['--version', '1'], qory);
  exitsWith(ran, 0);
  assert.equal(ran.lines.at(-1), older.lines.at(-1));
  // qory ran the relock, version 2, with version 1 approved: it counts with no approval.
  source(2);
  const relocked = verify(root, work, ['--version', '2'], qory);
  exitsWith(relocked, 0);
  assert.equal(relocked.lines.at(-1), 'Verified acceptance-lock version 2: 1 locked file, ' +
    '0 findings.');
  approve(2);
  // qory may list no build plan in the index.json of Verify: the manifest is taken as written.
  source(2);
  const plans = next('plans');
  fs.cpSync(root, plans, { recursive: true });
  indexed(plans, (index) => {
    index.artifacts = index.artifacts.filter((one) => one.type !== 'build-plan');
  });
  const unplanned = { ...qory, env: { ...qory.env, PATH: fakeQory({ run: true, store: plans })
    .env.PATH } };
  exitsWith(verify(plans, work, [], unplanned), 0);
  // A review session with no step results reads the version that counts, as before.
  const inputs = path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json');
  const { step_results: unused, ...rest } = readJson(inputs).qory;
  writeJson(inputs, { qory: rest });
  assert.equal(verify(root, work, [], qory).lines.at(-1), 'Verified acceptance-lock version 2: ' +
    '1 locked file, 0 findings.');
  const outside = verify(plans, work, [], unplanned);
  assert.equal(outside.status, 1, outside.out);
  assert.equal(outside.lines[0], 'Lock the checks again: the store has no build-plan version ' +
    '1, which the lock records.');
  // The two lines that Verify step 4 reads when qory ran version 3, of a newer criteria
  // version than the approved version 1.
  writeJson(inputs, { qory: { ...rest, step_results: unused } });
  stored(root, 3, { ...doc, criteria: { ...doc.criteria, version: 2 } });
  approve(1);
  source(3);
  const newer = verify(root, work, ['--version', '3'], qory);
  exitsWith(newer, 3);
  assert.deepEqual(newer.lines.slice(0, 2), ['Pass --version the approved acceptance-lock ' +
    'version.', '  Version 1 is the approved one, not 3.']);
});

test('lock stops on a step manifest that breaks a rule of qory', () => {
  // Catches: a manifest that qory would stop on, written into a lock. The rules that the
  // schema cannot state each get their line; a link on the path of the Result file leads out
  // of the working folder, and a Result file that is a locked file is read-only.
  const { problem, of } = lockType().manifest;
  const work = fs.realpathSync(working());
  const manifest = () => of(LOCK, { results: [RESULT_FILE], cells: PLAN_FILES, minutes: [5],
    homes: new Map(), bases: new Map() });
  assert.deepEqual(manifest(), LOCK.step_manifest);
  assert.equal(problem(manifest(), work, new Map()), null);
  // wide returns the manifest of a lock whose check is at the top folder, so that the top
  // folder is a check folder and each Files cell is kept.
  const TOP_CHECK = 'reply.check.ts';
  const wide = () => of({ ...LOCK, checks: [{ ...LOCK.checks[0], path: TOP_CHECK }] },
    { results: [RESULT_FILE], cells: PLAN_FILES, minutes: [5], homes: new Map(),
      bases: new Map() });
  assert.deepEqual(wide().put_back.keep[0], { path: 'src/reply.ts' });
  const broken = (change) => {
    const doc = manifest();
    change(doc);
    return problem(doc, work, new Map());
  };
  assert.deepEqual(broken((doc) => { doc.steps[0].minutes = 0; }), [
    'Set /steps/0/minutes of the step manifest to at least 1.', 'It is 0.']);
  assert.deepEqual(broken((doc) => { doc.steps.push(clone(doc.steps[0])); }), [
    'Report to a member: the step manifest has a step id twice.',
    'The step id ac-4-1 is in the step manifest twice.']);
  assert.deepEqual(broken((doc) => { doc.put_back.steps.push('ac-9-1'); }), [
    'Report to a member: the step manifest runs a step again that it does not have.',
    'put_back.steps has ac-9-1, and steps has no such id.']);
  assert.deepEqual(broken((doc) => { doc.put_back.base = [{ repository: WEB, commit: C1 }]; }), [
    'Report to a member: the step manifest has no single base of each repository.',
    'put_back.base has 0 entries for the run\'s repository.']);
  assert.deepEqual(broken((doc) => { doc.put_back.base.push({ commit: C1 }); }), [
    'Report to a member: the step manifest has no single base of each repository.',
    'put_back.base has 2 entries for the run\'s repository.']);
  // A manifest with no put_back, or with a repository that no locked file has, is no manifest
  // that lock writes.
  assert.deepEqual(broken((doc) => { delete doc.put_back; }), [
    'Lock the checks again: the step manifest has no put_back.',
    'qory runs the second run from put_back, which the lock writes.']);
  assert.deepEqual(broken((doc) => { doc.steps[0].repository = WEB; }),
    ['Lock the checks again: the step manifest has a repository with no locked file.',
      `Step ac-4-1 runs in ${WEB}, and no locked file has that repository.`]);
  assert.deepEqual(broken((doc) => { doc.put_back.keep.push({ repository: WEB, path: 'a' }); }),
    ['Lock the checks again: the step manifest has a repository with no locked file.',
      `a is a path of ${WEB}, and no locked file has that repository.`]);
  // A path with //, which the agreed schema allows and the lock never writes, in any place.
  const DOUBLED = (place) => ['Lock the checks again: the step manifest has a path with //.',
    `${place} has //, and the lock lists each path in one spelling.`];
  assert.deepEqual(broken((doc) => { doc.steps[0].result_file = 'reports//checks.xml'; }),
    DOUBLED('reports//checks.xml'));
  assert.deepEqual(broken((doc) => { doc.steps[0].read_only[0].path = 'checks//a.ts'; }),
    DOUBLED('checks//a.ts'));
  assert.deepEqual(broken((doc) => { doc.put_back.folders[0].path = 'checks//x'; }),
    DOUBLED('checks//x'));
  assert.deepEqual(broken((doc) => { doc.put_back.keep[0].path = 'checks//orders.json'; }),
    DOUBLED('checks//orders.json'));
  assert.deepEqual(broken((doc) => { doc.steps[0].result_file = CHECK_PATH; }), [
    'Set the Result file of targeted in the build plan to a path outside the locked files, ' +
    'then push it.', `${CHECK_PATH} is the locked file ${CHECK_PATH} of the run's repository, ` +
    'which is read-only in the step container.']);
  // The Result file of a step of a further repository is a path of that repository's folder,
  // where qory runs the step, and every repository but the locked files is writable.
  const homes = new Map([[WEB, WEB_FOLDER]]);
  const further = manifest();
  further.steps[0].repository = WEB;
  further.steps[0].read_only.push({ repository: WEB, path: WEB_CHECK });
  further.steps[0].result_file = 'reports/checks.xml';
  assert.equal(problem(further, work, homes), null);
  // The name of a repository matches byte for byte, as run locked in Verify compares it.
  const cased = clone(further);
  cased.steps[0].repository = 'Example-Org/web';
  assert.deepEqual(problem(cased, work, homes), ['Lock the checks again: the step manifest has ' +
    'a repository with no locked file.', 'Step ac-4-1 runs in Example-Org/web, and no locked ' +
    'file has that repository.']);
  further.steps[0].result_file = WEB_CHECK;
  assert.deepEqual(problem(further, work, homes), ['Set the Result file of targeted in the ' +
    'build plan to a path outside the locked files, then push it.', `${WEB_CHECK} is the ` +
    `locked file ${WEB_CHECK} of ${WEB}, which is read-only in the step container.`]);
  // The Result file of the run's repository at the path of the further check is no locked file.
  const top = manifest();
  top.steps[0].read_only.push({ repository: WEB, path: WEB_CHECK });
  top.steps[0].result_file = WEB_CHECK;
  assert.equal(problem(top, work, homes), null);
  // A kept file and a read-only file each stay inside the repository after links.
  const outside = next('outside');
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(work, 'src'));
  assert.deepEqual(problem(wide(), work, new Map()), [
    'Replace the link on the path of "src/reply.ts" with a folder of "the run\'s repository".',
    'src/reply.ts leads outside the run\'s repository.']);
  // A long path is cut so that the first line has at most 100 characters.
  const deep = wide();
  deep.put_back.keep[0].path = `src/${'a-long-folder/'.repeat(6)}reply.ts`;
  const [first] = problem(deep, work, new Map());
  assert.equal([...first].length, 100, first);
  assert.match(first, /^Replace the link on the path of "src\/a-long.*\.\.\..*" with a folder/);
  writeJson(path.join(outside, TOP_CHECK), CHECK_TEXT);
  fs.symlinkSync(path.join(outside, TOP_CHECK), path.join(work, TOP_CHECK));
  const readOnly = wide();
  readOnly.put_back.keep = [];
  assert.deepEqual(problem(readOnly, work, new Map()), [`Replace the link on the path of ` +
    `"${TOP_CHECK}" with a folder of "the run's repository".`,
  `${TOP_CHECK} leads outside the run's repository.`]);
  // A link to nothing on the path of the Result file, as qory reads it.
  const dangling = fs.realpathSync(working());
  fs.symlinkSync('gone', path.join(dangling, 'reports'));
  assert.deepEqual(problem(manifest(), dangling, new Map()), [`Replace the link on the path of ` +
    `"${RESULT_FILE}" with a folder of the checkout.`, `${RESULT_FILE} has a link to nothing ` +
    'on its path.']);
  // A relative link inside the working folder is a folder of the checkout.
  const relative = fs.realpathSync(working());
  fs.mkdirSync(path.join(relative, 'out'));
  fs.symlinkSync('out', path.join(relative, 'reports'));
  assert.equal(problem(manifest(), relative, new Map()), null);
  // A relative link that leads outside the working folder.
  const climbing = fs.realpathSync(working());
  fs.symlinkSync(path.relative(climbing, outside), path.join(climbing, 'reports'));
  assert.deepEqual(problem(manifest(), climbing, new Map()), [`Replace the link on the path ` +
    `of "${RESULT_FILE}" with a folder of the checkout.`, `${RESULT_FILE} leads outside the ` +
    'working folder.']);
  // The folder of the Result file is a link to a folder outside the working folder.
  const fresh = working();
  fs.symlinkSync(outside, path.join(fresh, 'reports'));
  const linked = lock(artifacts(), fresh, DRAFT);
  exitsWith(linked, 3);
  assert.deepEqual(linked.lines.slice(0, 2), [`Replace the link on the path of ` +
    `"${RESULT_FILE}" with a folder of the checkout.`,
  `  ${RESULT_FILE} has a link to an absolute path on its path.`]);
  assert.deepEqual(linked.calls, []);
});

// homeRun returns a fake qory of a run whose harness home has an inputs.json with
// qory.start_artifacts set to artifacts, or no inputs.json when artifacts is null.
function homeRun(artifacts) {
  const qory = fakeQory({ run: true });
  const home = next('home');
  fs.mkdirSync(home, { recursive: true });
  if (artifacts !== null) {
    writeJson(path.join(home, 'inputs.json'), { qory: { run_id: 'run-1', harness_extensions: {},
      start_commits: [], start_artifacts: artifacts } });
  }
  qory.env.QORY_HARNESS_HOME = home;
  return qory;
}

test('lock in a run records the build plan of qory.start_artifacts, not of the session', () => {
  // Catches: the version and the SHA-256 read from the index.json of the artifact folder of
  // the session, which an agent can rewrite.
  const start = plansUpTo(artifacts(), 2);
  const root = plansUpTo(artifacts(), 3);
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'build-plan').versions[0].files[0].sha256 =
      'f'.repeat(64);
  });
  const result = lock(root, working(), DRAFT, homeRun(start));
  exitsWith(result, 0);
  assert.deepEqual(readJson(result.file).build_plan, { version: 2, sha256: sha(planText(2)) });
  // An empty start_artifacts and a start with no build plan stop the lock.
  for (const empty of ['', artifacts({ plan: false })]) {
    const bare = lock(root, working(), DRAFT, homeRun(empty));
    exitsWith(bare, 3);
    assert.deepEqual(bare.lines.slice(0, 2), NO_PLAN);
  }
  // A start whose index.json lists no SHA-256 of the version locks nothing.
  const unhashed = plansUpTo(artifacts(), 1);
  indexed(unhashed, (index) => {
    index.artifacts.find((one) => one.type === 'build-plan').versions[0].files = [];
  });
  const lacking = lock(root, working(), DRAFT, homeRun(unhashed));
  exitsWith(lacking, 3, /^Report to a member: index\.json lists build-plan version 1 with no/);
  // A start whose plan has other bytes than its index.json lists writes no manifest.
  const forged = plansUpTo(artifacts(), 2);
  writeJson(path.join(forged, 'build-plan', 'main', 'v2', 'build-plan.md'), planText(3));
  const other = lock(root, working(), DRAFT, homeRun(forged));
  exitsWith(other, 3);
  assert.deepEqual(other.lines.slice(0, 2), ['Report to a member: the bytes of build-plan ' +
    'version 2 differ from index.json.', `  Its build-plan.md has the SHA-256 ` +
    `${sha(planText(3)).slice(0, 12)}, and index.json lists ${sha(planText(2)).slice(0, 12)}.`]);
  // No inputs.json in the harness home is no run, though QORY_RUN_ID is set: the lock reads
  // the artifact folder, here with a forged SHA-256.
  const homeless = lock(root, working(), DRAFT, homeRun(null));
  exitsWith(homeless, 3);
  assert.equal(homeless.lines[0], 'Report to a member: the bytes of build-plan version 3 ' +
    'differ from index.json.');
});

test('lock reports a draft with a bad commit first, and writes no step manifest', () => {
  // Catches: a draft that the manifest cannot copy, whose first line asks for the manifest
  // instead of the fix of the draft. The plan has no targeted command, so lock keeps the
  // command of the draft.
  for (const [change, first] of [[(doc) => { doc.commit = 'abc'; },
    'Write /commit of acceptance-lock.json so that it matches its pattern.'],
  [(doc) => { doc.checks[0].command = 7; }, 'Write /checks/0/command of acceptance-lock.json ' +
    'as text.']]) {
    const draft = clone(DRAFT);
    change(draft);
    const root = artifacts();
    writeJson(path.join(root, 'build-plan', 'main', 'v1', 'build-plan.md'),
      PLAN.replace('| targeted | `npm test --` |', '| targeted | none |'));
    const result = lock(root, working(), draft);
    exitsWith(result, 0);
    assert.equal(result.lines[0], first, result.out);
    assert.equal(readJson(result.file).step_manifest, undefined);
  }
});

test('lock replaces a SHA-256 that the draft has with the one of the file', () => {
  const draft = clone(LOCK);
  draft.checks[0].sha256 = sha('the check before an edit');
  const result = lock(artifacts(), working(), draft);
  exitsWith(result, 0);
  assert.equal(readJson(result.file).checks[0].sha256, sha(CHECK_TEXT));
});

test('lock replaces a /criteria/sha256 that the draft has with the hashes of the criteria', () => {
  const draft = clone(LOCK);
  draft.criteria.sha256 = { 'ac-9': 'f'.repeat(64), 'ac-4': 'e'.repeat(64) };
  const result = lock(artifacts(), working(), draft);
  exitsWith(result, 0);
  assert.deepEqual(readJson(result.file).criteria.sha256, LOCK.criteria.sha256);
});

const PASS_VERSION = 'Pass --version the approved acceptance-lock version.';
const NO_REPOSITORY = 'Run lock from the repository\'s top folder: the working folder is in no ' +
  'repository.';
const TOP_LINE = 'Run lock from the repository\'s top folder: the working folder is not that ' +
  'folder.';
const TOP = new RegExp('^Run lock( --verify)? from the repository\'s top folder: the working ' +
  'folder is not that folder\\.$');

test('lock of acceptance-lock runs only in the top folder of the repository', () => {
  const work = working();
  // A run from a folder below the top.
  const below = lock(artifacts(), path.join(work, 'checks'), DRAFT);
  assert.equal(below.status, 3, below.out);
  assert.match(below.lines[0], TOP);
  assert.deepEqual(below.calls, []);
  // The whole line, from the type: the output cuts a line after 200 characters, and the
  // length of the paths depends on TMPDIR.
  const { LIBRARY } = require(path.join(path.dirname(SCRIPT), 'lib/registry.cjs'));
  const type = require(path.join(MODULES, 'software-factory/skills/running-a-software-workflow',
    'workflow-checks.cjs'))(LIBRARY).types.find((one) => one.type === 'acceptance-lock');
  const sub = path.join(work, 'checks');
  assert.deepEqual(type.lock.folder(sub, process.env), [TOP_LINE,
    `The top folder is ${work}, and lock ran in ${sub}.`]);
  assert.equal(type.lock.folder(work, process.env), null);
  // GIT_DIR in the environment moves no top folder: the check leaves the GIT_ variables out.
  const moved = fakeQory();
  moved.env.GIT_DIR = path.join(work, '.git');
  exitsWith(lock(artifacts(), path.join(work, 'checks'), DRAFT, moved), 3, TOP);
  // A repository in the folder above: the working folder is not the top of a repository.
  const parent = next('parent');
  fs.mkdirSync(parent);
  childProcess.execFileSync('git', ['init', '-q', parent]);
  const inner = path.join(parent, 'work');
  fs.cpSync(work, inner, { recursive: true });
  fs.rmSync(path.join(inner, '.git'), { recursive: true });
  exitsWith(lock(artifacts(), inner, DRAFT), 3, TOP);
  exitsWith(verify(stored(artifacts(), 1, LOCK), inner), 3, TOP);
  // A repository in a folder below changes nothing at the top.
  childProcess.execFileSync('git', ['init', '-q', path.join(work, 'checks')]);
  const top = lock(artifacts(), work, DRAFT);
  exitsWith(top, 0);
  assert.deepEqual(readJson(top.file), LOCK);
  // A folder in no repository, or in one above TMPDIR.
  const bare = next('bare');
  fs.cpSync(inner, bare, { recursive: true });
  const none = lock(artifacts(), bare, DRAFT);
  assert.equal(none.status, 3, none.out);
  if (none.lines[0] === TOP_LINE) assert.match(none.lines[1], /^  The top folder is /);
  else assert.deepEqual(none.lines[0], NO_REPOSITORY);
});

test('lock of acceptance-lock gives a fix for each failure of git, and the line of git', () => {
  const { LIBRARY } = require(path.join(path.dirname(SCRIPT), 'lib/registry.cjs'));
  const type = require(path.join(MODULES, 'software-factory/skills/running-a-software-workflow',
    'workflow-checks.cjs'))(LIBRARY).types.find((one) => one.type === 'acceptance-lock');
  // A .git file that is no git file: git exits 128, and a move of folder fixes nothing.
  const broken = next('broken');
  writeJson(path.join(broken, '.git'), 'no git file\n');
  const [first, second] = type.lock.folder(broken, process.env);
  assert.equal(first, 'Report to a member: `git rev-parse --show-toplevel` failed in the ' +
    'working folder.');
  assert.match(second, /^fatal: invalid gitfile format: /);
  // No git on PATH.
  const empty = next('empty');
  fs.mkdirSync(empty);
  assert.deepEqual(type.lock.folder(working(), { PATH: empty })[0],
    'Put git on PATH, then lock again: git did not start.');
  // A folder in no repository, when no folder above TMPDIR is one.
  const bare = next('bare');
  fs.mkdirSync(bare);
  const above = childProcess.spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: bare });
  if (above.status !== 0) {
    const lines = type.lock.folder(bare, process.env);
    assert.equal(lines[0], NO_REPOSITORY);
    assert.match(lines[1], /^fatal: not a git repository/);
  }
  for (const line of [first, NO_REPOSITORY]) assert.ok(line.length <= 100, line);
  // lock exits 3 with both lines.
  const result = lock(artifacts(), broken, DRAFT);
  assert.equal(result.status, 3, result.out);
  assert.deepEqual(result.lines.slice(0, 2), [first, `  ${second}`]);
});

test('lock of acceptance-lock reads no global or system git config', () => {
  const { LIBRARY } = require(path.join(path.dirname(SCRIPT), 'lib/registry.cjs'));
  const type = require(path.join(MODULES, 'software-factory/skills/running-a-software-workflow',
    'workflow-checks.cjs'))(LIBRARY).types.find((one) => one.type === 'acceptance-lock');
  // A git on PATH that reports another owner of every repository and reads a system config.
  // Both configs mark every folder safe: git reads that setting only from them.
  const real = childProcess.execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const bin = next('bin');
  const home = next('home');
  const config = '[safe]\n\tdirectory = *\n';
  writeJson(path.join(home, '.gitconfig'), config);
  writeJson(path.join(home, 'system'), config);
  writeJson(path.join(bin, 'git'), `#!/bin/sh\nGIT_TEST_ASSUME_DIFFERENT_OWNER=1 ` +
    `GIT_CONFIG_SYSTEM='${path.join(home, 'system')}' exec '${real}' "$@"\n`);
  fs.chmodSync(path.join(bin, 'git'), 0o755);
  const lines = type.lock.folder(working(), { PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    HOME: home });
  assert.ok(lines, 'a safe.directory of the global or system config counted');
  assert.match(lines[1], /dubious ownership/);
});

test('lock --verify of acceptance-lock names lock --verify in each line on the folder', () => {
  const { LIBRARY } = require(path.join(path.dirname(SCRIPT), 'lib/registry.cjs'));
  const type = require(path.join(MODULES, 'software-factory/skills/running-a-software-workflow',
    'workflow-checks.cjs'))(LIBRARY).types.find((one) => one.type === 'acceptance-lock');
  const VERIFY = 'lock --verify';
  const empty = next('empty');
  fs.mkdirSync(empty);
  assert.equal(type.lock.folder(working(), { PATH: empty }, VERIFY)[0],
    'Put git on PATH, then verify again: git did not start.');
  const bare = next('bare');
  fs.mkdirSync(bare);
  const above = childProcess.spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: bare });
  if (above.status !== 0) {
    assert.equal(type.lock.folder(bare, process.env, VERIFY)[0], 'Run lock --verify from the ' +
      'repository\'s top folder: the working folder is in no repository.');
  }
  // lock --verify from a folder below the top folder exits 3 with both lines.
  const work = working();
  const sub = path.join(work, 'checks');
  const result = verify(stored(artifacts(), 1, LOCK), sub);
  assert.equal(result.status, 3, result.out);
  const first = 'Run lock --verify from the repository\'s top folder: the working folder is not ' +
    'that folder.';
  // The output cuts a line after 200 characters, and the length of the paths depends on
  // TMPDIR: the whole second line is the one of the type, and the output starts with it.
  assert.equal(result.lines[0], first);
  assert.deepEqual(type.lock.folder(sub, process.env, VERIFY), [first,
    `The top folder is ${work}, and lock --verify ran in ${sub}.`]);
  assert.ok(result.lines[1].startsWith(`  The top folder is ${work}, and lock --verify ran in `),
    result.out);
  assert.ok(first.length <= 100, first);
});

test('lock of acceptance-lock reads the line of git in English in any locale', (t) => {
  // A folder in no repository, with a locale whose git lines are German: git runs with
  // LC_ALL=C, so the line is the English one, and the fix is the move to the top folder.
  const bare = next('bare');
  fs.mkdirSync(bare);
  const german = { ...process.env, LC_ALL: 'de_DE.UTF-8', LANG: 'de_DE.UTF-8',
    LANGUAGE: 'de' };
  const probe = childProcess.spawnSync('git', ['rev-parse', '--show-toplevel'],
    { cwd: bare, env: german, encoding: 'utf8' });
  if (probe.status === 0 || /not a git repository/.test(probe.stderr)) {
    t.skip('git here prints no German line, or a folder above TMPDIR is a repository');
    return;
  }
  const { LIBRARY } = require(path.join(path.dirname(SCRIPT), 'lib/registry.cjs'));
  const type = require(path.join(MODULES, 'software-factory/skills/running-a-software-workflow',
    'workflow-checks.cjs'))(LIBRARY).types.find((one) => one.type === 'acceptance-lock');
  const lines = type.lock.folder(bare, german);
  assert.equal(lines[0], NO_REPOSITORY);
  assert.match(lines[1], /^fatal: not a git repository/);
});

test('lock refuses a draft that is a link in the artifact folder', () => {
  const root = artifacts();
  const real = path.join(root, 'real-lock.json');
  writeJson(real, DRAFT);
  const file = path.join(root, 'acceptance-lock.json');
  fs.symlinkSync(real, file);
  const qory = fakeQory();
  const result = call({ cwd: working(), artifacts: [root], env: qory.env }, ['lock', file]);
  assert.equal(result.status, 3, result.out);
  // The output cuts a line after 200 characters, and the length of file depends on TMPDIR.
  assert.equal(result.lines[0], 'Name the file itself, not a link to it.');
  assert.ok(`  ${file} is a link.`.startsWith(result.lines[1].replace(/\.\.\.$/, '')),
    result.out);
  assert.deepEqual(qory.calls(), []);
  assert.deepEqual(readJson(real), DRAFT);
});

// notesPlugin returns a plugin folder with core and a skill whose type notes-lock has a lock
// and no check of the working folder, and the hashes that let the registry load the skill. A
// listed entry with `problem` gives that problem to lock. qory places the folder in a harness
// home with no inputs.json, as outside a run.
function notesPlugin() {
  const plugin = path.join(next('core'), 'plugin');
  fs.cpSync(path.join(MODULES, 'core', 'agents'), path.join(plugin, 'agents'), { recursive: true });
  fs.mkdirSync(path.join(plugin, 'skills', 'notes'), { recursive: true });
  // A copy, not a link: pluginHome walks from the real folder of the skill.
  fs.cpSync(path.dirname(SCRIPT), path.join(plugin, 'skills', 'running-a-workflow'),
    { recursive: true });
  fs.writeFileSync(path.join(plugin, 'skills', 'notes', 'workflow-checks.cjs'),
    "'use strict';\nmodule.exports = () => ({ types: [{ type: 'notes-lock', " +
    "main: 'notes-lock.json', words: 'notes lock', reviewer: null, check() {}, lock: { files: " +
    '(data) => (Array.isArray(data && data.files) ? data.files.map((entry) => ({ folder: ' +
    "'', path: entry.path, entry, ...(entry.problem === undefined ? {} : { problem: " +
    'entry.problem }) })) : null) } }] });\n');
  const { readTrusted, treeHash } = require(path.join(path.dirname(SCRIPT), 'lib/registry.cjs'));
  return { plugin: composed.pluginAt(next('home'), plugin),
    trusted: [...readTrusted(), treeHash(path.join(plugin, 'skills', 'notes'))] };
}

test('lock of core takes the working directory as the working folder, with no repository', () => {
  const { plugin, trusted } = notesPlugin();
  const work = next('plain');
  writeJson(path.join(work, 'notes.md'), 'a note\n');
  const root = next('notes');
  writeJson(path.join(root, 'index.json'), { artifacts: [] });
  const file = path.join(root, 'notes-lock.json');
  writeJson(file, { files: [{ path: 'notes.md' }] });
  const qory = fakeQory();
  const result = call({ cwd: work, artifacts: [root], plugin, trusted, env: qory.env },
    ['lock', file]);
  exitsWith(result, 0);
  assert.equal(readJson(file).files[0].sha256, sha('a note\n'));
  assert.deepEqual(qory.calls(), [`artifact push notes-lock ${file}`]);
});

// notesLock runs lock on a notes-lock draft whose files are files, and with the members of more,
// in a folder with notes.md.
function notesLock(files, more = {}) {
  const { plugin, trusted } = notesPlugin();
  const work = next('plain');
  writeJson(path.join(work, 'notes.md'), 'a note\n');
  const root = next('notes');
  writeJson(path.join(root, 'index.json'), { artifacts: [] });
  const file = path.join(root, 'notes-lock.json');
  writeJson(file, { files, ...more });
  const qory = fakeQory();
  return { ...call({ cwd: work, artifacts: [root], plugin, trusted, env: qory.env },
    ['lock', file]), calls: qory.calls() };
}

test('lock --verify of a type with no counts exits 3 on a stored lock with no SHA-256', () => {
  // Catches: core's reader without its own test of the list, which a type with lock.counts
  // never reaches: a wrong fix for a bad hash, a clean verify of no file, or a throw.
  const line = 'Pull notes-lock version 1 again: the stored lock lists a file with no SHA-256.';
  const { plugin, trusted } = notesPlugin();
  const verifyNotes = (doc) => {
    const work = next('plain');
    writeJson(path.join(work, 'notes.md'), 'a note\n');
    const root = next('notes');
    writeJson(path.join(root, 'index.json'), { artifacts: [] });
    const text = JSON.stringify(doc);
    writeJson(path.join(root, 'notes-lock', 'main', 'v1', 'notes-lock.json'), text);
    listed(root, 'notes-lock', 1, { files: [{ filename: 'notes-lock.json',
      content_type: 'application/json', size: Buffer.byteLength(text), sha256: sha(text) }] });
    return call({ cwd: work, artifacts: [root], plugin, trusted, env: fakeQory().env },
      ['lock', '--verify']);
  };
  exitsWith(verifyNotes({ files: [{ path: 'notes.md', sha256: sha('a note\n') }] }), 0);
  // A lock whose last file went has nothing to check.
  exitsWith(verifyNotes({ files: [] }), 0);
  for (const doc of [{ files: [{ path: 'notes.md' }] },
    { files: [{ path: 'notes.md', sha256: 'f'.repeat(63) }] },
    { files: [{ path: 'notes.md', sha256: 'F'.repeat(64) }] }, {}]) {
    const result = verifyNotes(doc);
    assert.equal(result.status, 3, `${JSON.stringify(doc)}: ${result.out}`);
    assert.equal(result.lines[0], line, JSON.stringify(doc));
  }
});

// TYPE_DEFECT is the line of a problem from lock.files that is not 1 to 5 lines of text.
const TYPE_DEFECT = 'Fix lock.files of type notes-lock: a problem it returned is not 1 to 5 ' +
  'lines of text.';

test('a finding of a type has 1 to 5 lines of text, else lock exits 3', () => {
  const five = Array.from({ length: 5 }, (_, at) => `Write line ${at + 1} of the finding.`);
  const shown = notesLock([{ path: 'notes.md', problem: five }]);
  assert.equal(shown.status, 0, shown.out);
  assert.deepEqual(shown.lines, [five[0], ...five.slice(1).map((line) => `  ${line}`),
    'Locked nothing: 1 finding on the listed files.']);
  // A problem of no line, of 6 lines or with a line that is no text is a defect of the type,
  // not of the draft.
  for (const problem of [[], [...five, 'Write line 6 of the finding.'], ['Remove notes.md.', 2], 7]) {
    const result = notesLock([{ path: 'notes.md', problem }]);
    assert.equal(result.status, 3, result.out);
    assert.equal(result.lines[0], TYPE_DEFECT);
    assert.deepEqual(result.calls, []);
  }
});

// notesVerify runs lock --verify on doc, stored as notes-lock version 1, in a folder with
// notes.md.
function notesVerify(doc) {
  const { plugin, trusted } = notesPlugin();
  const work = next('plain');
  writeJson(path.join(work, 'notes.md'), 'a note\n');
  const root = next('notes');
  writeJson(path.join(root, 'index.json'), { artifacts: [] });
  const text = JSON.stringify(doc, null, 2);
  writeJson(path.join(root, 'notes-lock', 'main', 'v1', 'notes-lock.json'), text);
  listed(root, 'notes-lock', 1, { files: [{ filename: 'notes-lock.json',
    content_type: 'application/json', size: Buffer.byteLength(text), sha256: sha(text) }] });
  return call({ cwd: work, artifacts: [root], plugin, trusted, env: fakeQory().env },
    ['lock', '--verify']);
}

test('lock --verify exits 3 on a problem from lock.files that is not 1 to 5 lines', () => {
  const entry = { path: 'notes.md', sha256: sha('a note\n') };
  exitsWith(notesVerify({ files: [entry] }), 0);
  for (const problem of [[], Array(6).fill('A line.')]) {
    const result = notesVerify({ files: [{ ...entry, problem }] });
    assert.equal(result.status, 3, result.out);
    assert.equal(result.lines[0], TYPE_DEFECT);
  }
});

test('lock writes and pushes nothing when a listed file is missing', () => {
  const work = working();
  fs.rmSync(path.join(work, CHECK_PATH));
  const result = lock(artifacts(), work, DRAFT);
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(result.lines, [
    `Write "${CHECK_PATH}" before you lock it.`,
    `  The working folder has no file "${CHECK_PATH}".`,
    'Locked nothing: 1 finding on the listed files.',
  ]);
  assert.deepEqual(readJson(result.file), DRAFT);
  assert.deepEqual(result.calls, []);
});

test('lock refuses a path that leads outside the working folder', () => {
  const work = working();
  writeJson(path.join(path.dirname(work), 'outside.ts'), 'x');
  const draft = clone(DRAFT);
  draft.checks.push({ ...DRAFT.checks[0], repository: 'one/../../../..', path: 'outside.ts' });
  const result = lock(artifacts(), work, draft);
  exitsWith(result, 0, /^Give ".*outside\.ts" a path inside the working folder\.$/);
  exitsWith(result, 0, /^ {2}The path ".*outside\.ts" ends outside that folder\.$/);
  assert.deepEqual(result.calls, []);
});

test('lock reads a file with repository from the further repository of that path', () => {
  const work = working();
  const further = '.qory/repositories/example-org/web';
  writeJson(path.join(work, further, CHECK_PATH), CHECK_TEXT);
  const draft = clone(DRAFT);
  draft.checks.push({ ...DRAFT.checks[0], repository: 'example-org/web' });
  const root = artifacts();
  const result = lock(root, work, draft, furtherRun(root, work,
    { 'example-org/web': commitAll(path.join(work, further)) }));
  exitsWith(result, 0);
  assert.equal(readJson(result.file).checks[1].sha256, sha(CHECK_TEXT));
  // The file of the same path in the working folder is another file.
  fs.rmSync(path.join(work, further, CHECK_PATH));
  exitsWith(lock(artifacts(), work, draft), 0,
    /^ {2}The working folder has no file "\.qory\/repositories\/example-org\/web\/checks\/corrected-reply\.check\.ts"\.$/);
});

// withRepository runs lock in work with QORY_RUN_REPOSITORIES set to list, on a draft whose
// check `at`, 2 by default, has repository.
function withRepository(work, list, repository, at = 2) {
  const draft = clone(DRAFT);
  while (draft.checks.length < at - 1) draft.checks.push(clone(DRAFT.checks[0]));
  draft.checks.push({ ...DRAFT.checks[0], repository });
  const qory = fakeQory();
  qory.env.QORY_RUN_REPOSITORIES = list;
  return lock(artifacts(), work, draft, qory);
}

// The first line of each refusal of a repository, for check `at`: the run's repository, or
// one that the run does not have.
const OWN = (at) => `Remove \`repository\` from check ${at} of acceptance-lock.json.`;
const UNLISTED = OWN;

test('lock refuses a repository that is the path of the run\'s repository', () => {
  const work = working();
  writeJson(path.join(work, '.qory/repositories/example-org/shop', CHECK_PATH), CHECK_TEXT);
  const result = withRepository(work, 'example-org/shop,example-org/web', 'example-org/shop');
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(result.lines, [OWN(2), '  `repository` is "example-org/shop", the run\'s repository.',
    'Locked nothing: 1 finding on the listed files.']);
  assert.deepEqual(result.calls, []);
  // In another letter case, the path is still the run's repository.
  writeJson(path.join(work, '.qory/repositories/Example-Org/SHOP', CHECK_PATH), CHECK_TEXT);
  const cased = withRepository(work, 'example-org/shop,example-org/web', 'Example-Org/SHOP');
  assert.equal(cased.status, 0, cased.out);
  assert.deepEqual(cased.lines.slice(0, 2), [OWN(2), '  `repository` is "Example-Org/SHOP", the run\'s repository.']);
  // The list in another letter case than the lock.
  const listCased = withRepository(work, 'Example-Org/Shop,Example-Org/Web', 'example-org/shop');
  assert.equal(listCased.status, 0, listCased.out);
  assert.equal(listCased.lines[0], OWN(2));
  // A path that QORY_RUN_REPOSITORIES does not list, also with one entry only.
  writeJson(path.join(work, '.qory/repositories/example-org/api', CHECK_PATH), CHECK_TEXT);
  for (const list of ['example-org/shop,example-org/web', 'example-org/shop']) {
    const unlisted = withRepository(work, list, 'example-org/api');
    assert.equal(unlisted.status, 0, unlisted.out);
    assert.deepEqual(unlisted.lines, [UNLISTED(2), '  `repository` is "example-org/api", and the run has no such repository.',
      'Locked nothing: 1 finding on the listed files.']);
  }
  // A further repository of the run passes the test of its files; outside a run, its start
  // commit is unknown.
  writeJson(path.join(work, '.qory/repositories/example-org/web', CHECK_PATH), CHECK_TEXT);
  exitsWith(withRepository(work, 'example-org/shop,example-org/web', 'example-org/web'), 3,
    /^Lock the checks of "example-org\/web" in a run\.$/);
});

test('the first line of each refusal of a repository has at most 100 characters', () => {
  const long = 'example-org/payments-service';
  const work = working();
  writeJson(path.join(work, '.qory/repositories', long, CHECK_PATH), CHECK_TEXT);
  const own = withRepository(work, `${long},example-org/web`, long, 12);
  const unlisted = withRepository(work, 'example-org/web', long, 12);
  for (const [result, first, why] of [[own, OWN(12), ', the run\'s repository'],
    [unlisted, UNLISTED(12), ', and the run has no such repository']]) {
    assert.equal(result.status, 0, result.out);
    assert.deepEqual(result.lines.slice(0, 2), [first, `  \`repository\` is "${long}"${why}.`]);
    assert.ok(first.length <= 100, `${first.length}: ${first}`);
  }
  // Each exit 3 on the working folder or a version: the fix on the first line, at most 100
  // characters with the longest values, and the value on the second line.
  const LONGEST = 999999999;
  const cases = [];
  const below = lock(artifacts(), path.join(work, 'checks'), DRAFT);
  cases.push([below, TOP_LINE, /^  The top folder is .*, and lock ran in /]);
  const unlisted2 = verify(stored(artifacts(), 1, LOCK), work, ['--version', String(LONGEST)]);
  cases.push([unlisted2, PASS_VERSION, /^  index\.json lists no version 999999999\.$/]);
  const store = artifacts();
  listed(store, 'acceptance-criteria', LONGEST);
  const draft = path.join(next('files'), 'acceptance-criteria.json');
  writeJson(draft, fs.readFileSync(path.join(TESTDATA, 'acceptance-criteria.json'), 'utf8'));
  const lacks = call({ cwd: store, artifacts: [] }, ['push', 'acceptance-criteria', draft]);
  cases.push([lacks, `Run \`qory artifact pull acceptance-criteria --version ${LONGEST}\`, ` +
    'then check again.', /^  The store lacks acceptance-criteria version 999999999, the newest /]);
  cases.push([endOffline('review-comments', LONGEST), 'Run `qory artifact pull review-comments ' +
    `--version ${LONGEST}\`, then end again.`,
  /^  The --store folder lacks review-comments version 999999999, the newest version from /]);
  for (const [result, first, second] of cases) {
    assert.equal(result.status, 3, result.out);
    assert.equal(result.lines[0], first);
    assert.match(result.lines[1], second);
    assert.ok(first.length <= 100, `${first.length}: ${first}`);
  }
});

// endOffline runs end --offline on a store whose index.json lists version number of type, a
// version of a person and so the base of the run, with no folder for it.
function endOffline(type, number) {
  const store = next('store');
  writeJson(path.join(store, 'index.json'), { artifacts: [{ type, name: 'main',
    stage_id: 'st_6ns22c4pav', approved_version: null, newest_version: number,
    changed_after_approval: false, versions: [{ id: `av_${type}1`, number, writer: PERSON,
      cancelled: false, stage_id: 'st_6ns22c4pav', note: null, at: LOCKED, files: [],
      approvals: [] }] }] });
  writeJson(path.join(store, type, 'main', 'v1', 'kept.json'), '{}\n');
  const work = next('copy');
  fs.mkdirSync(work);
  const out = next('out');
  fs.mkdirSync(out);
  const verdict = path.join(next('verdict'), 'verdict.json');
  writeJson(verdict, { verdict: 'passed' });
  return call({ cwd: work, env: { HOME: os.tmpdir() }, home: os.tmpdir() }, ['end', '--offline',
    '--artifacts', work, '--store', store, '--verdict', verdict, '--out', out, '--run',
    'run_7c3k1']);
}

test('end --offline gives the pull of the newest lock alone, with then end again', () => {
  // Locks 1 and 2 are listed, and the folder has one of them, has. writer wrote lock 2, and a
  // person lock 1. The draft of the run is a new lock of the artifact folder.
  const end = (has, writer = PERSON) => {
    const store = next('store');
    const versions = [1, 2].map((number) => ({ id: `av_lock${number}`, number,
      writer: number === 2 ? writer : PERSON, cancelled: false, stage_id: 'st_6ns22c4pav',
      note: null, at: LOCKED, files: [], approvals: [] }));
    writeJson(path.join(store, 'index.json'), { artifacts: [{ type: 'acceptance-lock',
      name: 'main', stage_id: 'st_6ns22c4pav', approved_version: null, newest_version: 2,
      changed_after_approval: false, versions }] });
    writeJson(path.join(store, 'acceptance-lock', 'main', `v${has}`, 'acceptance-lock.json'),
      JSON.stringify(docFor(1), null, 2));
    const work = next('copy');
    const draft = docFor(1);
    draft.checks[0].failed_with = 2;
    writeJson(path.join(work, 'acceptance-lock.json'), JSON.stringify(draft, null, 2));
    const out = next('out');
    fs.mkdirSync(out);
    const verdict = path.join(next('verdict'), 'verdict.json');
    writeJson(verdict, { verdict: 'passed' });
    return call({ cwd: work, env: { HOME: os.tmpdir() }, home: os.tmpdir() }, ['end',
      '--offline', '--artifacts', work, '--store', store, '--verdict', verdict, '--out', out,
      '--run', 'run_7c3k1']);
  };
  const lacks = end(1);
  assert.equal(lacks.status, 3, lacks.out);
  assert.equal(lacks.lines[0], 'Run `qory artifact pull acceptance-lock --version 2`, then end ' +
    'again.', lacks.out);
  // The run itself wrote lock 2, so the check of the draft finds that the folder lacks it.
  const own = end(1, { kind: 'run', run_id: 'run_7c3k1' });
  assert.equal(own.status, 1, own.out);
  assert.ok(own.lines.includes('Run `qory artifact pull acceptance-lock --version 2`, then ' +
    'end again.'), own.out);
  // No pull fetched lock 1, and the check of the draft goes on without it.
  const older = end(2);
  assert.equal(older.status, 1, older.out);
  assert.ok(!older.out.includes('artifact pull acceptance-lock'), older.out);
});

test('past 200 lines, lock shows whole refusals and counts the refusals not shown', () => {
  // 101 refusals of 2 lines make 202 lines: 99 refusals fit with the line that counts the others.
  const work = working();
  writeJson(path.join(work, '.qory/repositories/example-org/shop', CHECK_PATH), CHECK_TEXT);
  const draft = clone(DRAFT);
  for (let at = 0; at < 101; at += 1) {
    draft.checks.push({ ...DRAFT.checks[0], repository: 'example-org/shop' });
  }
  const qory = fakeQory();
  qory.env.QORY_RUN_REPOSITORIES = 'example-org/shop,example-org/web';
  const result = lock(artifacts(), work, draft, qory);
  assert.equal(result.status, 0, result.out);
  assert.equal(result.lines.length, 200, result.out);
  assert.deepEqual(result.lines.slice(196), [OWN(100),
    '  `repository` is "example-org/shop", the run\'s repository.',
    'Fix the findings above and lock again: 2 more are not shown.',
    'Locked nothing: 101 findings on the listed files.']);
  assert.deepEqual(result.calls, []);
});

test('lock --verify refuses a stored repository that is the run\'s repository', () => {
  const doc = clone(LOCK);
  doc.checks.push({ ...LOCK.checks[0], repository: 'example-org/shop' });
  const work = working();
  writeJson(path.join(work, '.qory/repositories/example-org/shop', CHECK_PATH), CHECK_TEXT);
  const qory = fakeQory();
  qory.env.QORY_RUN_REPOSITORIES = 'example-org/shop,example-org/web';
  const result = verify(stored(artifacts(), 1, doc), work, [], qory);
  assert.equal(result.status, 1, result.out);
  assert.deepEqual(result.lines, [OWN(2), '  `repository` is "example-org/shop", the run\'s repository.',
    'Verified acceptance-lock version 1: 2 locked files, 1 finding.']);
});

test('lock --verify shows each refusal while they fit in 200 lines', () => {
  // The schema allows 50 checks: 49 refusals of 2 lines fit.
  const doc = clone(LOCK);
  for (let at = 0; at < 49; at += 1) {
    doc.checks.push({ ...LOCK.checks[0], repository: 'example-org/shop' });
  }
  const work = working();
  writeJson(path.join(work, '.qory/repositories/example-org/shop', CHECK_PATH), CHECK_TEXT);
  const qory = fakeQory();
  qory.env.QORY_RUN_REPOSITORIES = 'example-org/shop,example-org/web';
  const result = verify(stored(artifacts(), 1, doc), work, [], qory);
  assert.equal(result.status, 1, result.out);
  assert.equal(result.lines.length, 99, result.out);
  assert.deepEqual(result.lines.slice(96), [OWN(50),
    '  `repository` is "example-org/shop", the run\'s repository.',
    'Verified acceptance-lock version 1: 50 locked files, 49 findings.']);
});

test('the push check leaves out the test of repository, and Verify\'s lock --verify refuses', () => {
  // The run's repository in a check: the push check, with the run's variables or none,
  // passes the lock, and lock --verify of the stored lock refuses it.
  const doc = clone(LOCK);
  doc.checks.push({ ...LOCK.checks[0], repository: 'example-org/shop' });
  const files = next('files');
  writeJson(path.join(files, 'acceptance-lock.json'), doc);
  for (const env of [{}, fakeQory({ run: true, repositories: 'example-org/shop' }).env]) {
    const pushed = call({ cwd: pushStore(artifacts()), artifacts: [], env },
      ['push', 'acceptance-lock', path.join(files, 'acceptance-lock.json')]);
    exitsWith(pushed, 0);
  }
  const work = working();
  writeJson(path.join(work, '.qory/repositories/example-org/shop', CHECK_PATH), CHECK_TEXT);
  const server = stored(artifacts(), 1, doc);
  const store = next('store');
  const result = verify(server, work, ['--version', '1'],
    fakeQory({ run: true, server, store, repositories: 'example-org/shop,example-org/web' }));
  assert.equal(result.status, 1, result.out);
  assert.deepEqual(result.lines, [OWN(2), '  `repository` is "example-org/shop", the run\'s repository.',
    'Verified acceptance-lock version 1: 2 locked files, 1 finding.']);
});

test('in a run with no QORY_RUN_REPOSITORIES, lock and lock --verify exit 3', () => {
  const NO_LIST = (verb) => `Report to a member: the run has no list of its repositories, so ` +
    `${verb} cannot check them.`;
  // Not set, empty, with an empty first entry, or blank: each is no list.
  for (const repositories of [null, '', ',', ',example-org/web', '  ']) {
    const value = repositories === null ? '  QORY_RUN_REPOSITORIES is not set.'
      : `  QORY_RUN_REPOSITORIES is "${repositories}".`;
    const qory = fakeQory({ run: true, repositories: null });
    if (repositories !== null) qory.env.QORY_RUN_REPOSITORIES = repositories;
    const locked = lock(artifacts(), working(), DRAFT, qory);
    assert.equal(locked.status, 3, `${repositories}: ${locked.out}`);
    assert.deepEqual(locked.lines.slice(0, 2), [NO_LIST('lock'), value]);
    assert.deepEqual(locked.calls, []);
    const server = stored(artifacts(), 1, LOCK);
    const pulling = fakeQory({ run: true, server, store: next('store'), repositories: null });
    if (repositories !== null) pulling.env.QORY_RUN_REPOSITORIES = repositories;
    const verified = verify(server, working(), [], pulling);
    assert.equal(verified.status, 3, `${repositories}: ${verified.out}`);
    assert.deepEqual(verified.lines.slice(0, 2), [NO_LIST('lock --verify'), value]);
  }
  assert.ok(NO_LIST('lock --verify').length <= 100);
  // The run is the qory.run_id of the home: with it and no QORY_RUN_ID the list binds, and
  // with QORY_RUN_ID and a home with no run_id, lock exits 3 with the fix of the home.
  const unset = fakeQory({ run: true, repositories: null });
  delete unset.env.QORY_RUN_ID;
  assert.deepEqual(lock(artifacts(), working(), DRAFT, unset).lines.slice(0, 2),
    [NO_LIST('lock'), '  QORY_RUN_REPOSITORIES is not set.']);
  const decoyed = fakeQory({ run: true, repositories: null });
  writeJson(path.join(decoyed.env.QORY_HARNESS_HOME, 'inputs.json'), { qory: {
    harness_extensions: {}, start_commits: [], start_artifacts: '' } });
  assert.deepEqual(lock(artifacts(), working(), DRAFT, decoyed).lines.slice(0, 2),
    NO_RUN_ID('lock'));
  // Outside a run, with no qory.run_id, the test of repository is left out, as before.
  const work = working();
  const shop = path.join(work, '.qory/repositories/example-org/shop');
  writeJson(path.join(shop, CHECK_PATH), CHECK_TEXT);
  const doc = withFurther(LOCK, 'example-org/shop', CHECK_PATH, commitAll(shop));
  exitsWith(verify(stored(artifacts(), 1, doc), work), 0);
  const draft = clone(DRAFT);
  draft.checks.push({ ...DRAFT.checks[0], repository: 'example-org/shop' });
  exitsWith(lock(artifacts(), work, draft), 3,
    /^Lock the checks of "example-org\/shop" in a run\.$/);
});

test('lock --verify takes the repositories from inputs.json in a member session only', () => {
  // Catches: a member's session with no list, and a machine whose agent runs a copy of the
  // harness with qory.session and a list of its own in inputs.json.
  const doc = clone(LOCK);
  doc.checks.push({ ...LOCK.checks[0], repository: 'example-org/shop' });
  const work = working();
  writeJson(path.join(work, '.qory/repositories/example-org/shop', CHECK_PATH), CHECK_TEXT);
  const run = (walled, repositories) => {
    const qory = fakeQory({ run: true, server: stored(artifacts(), 1, doc), store: next('store'),
      repositories: null });
    delete qory.env.QORY_RUN_ID;
    const file = path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    writeJson(file, { qory: { ...data.qory, session: 1, repositories } });
    return verify(artifacts(), work, ['--version', '1'], { ...qory, walled: () => walled });
  };
  const two = ['example-org/shop', 'example-org/web'];
  const member = run(false, two);
  assert.equal(member.status, 1, member.out);
  assert.equal(member.lines[1], '  `repository` is "example-org/shop", the run\'s repository.');
  const machine = run(true, two);
  assert.equal(machine.status, 3, machine.out);
  assert.equal(machine.lines[1], '  QORY_RUN_REPOSITORIES is not set.');
  // The cause names the file that a member's session reads.
  const none = run(false);
  assert.equal(none.status, 3, none.out);
  assert.equal(none.lines[1], '  inputs.json of the harness home has no qory.repositories.');
});

test('lock reads a further repository from its folder as written in QORY_RUN_REPOSITORIES', () => {
  // The folder has no file, so the second line shows the folder that lock read.
  const read = (list, repository) => withRepository(working(), list, repository).lines[1];
  assert.match(read('example-org/shop,example-org/web', 'Example-Org/WEB'),
    /^ {2}The working folder has no file "\.qory\/repositories\/example-org\/web\/checks\/corrected-reply\.check\.ts"/);
  assert.match(read('Example-Org/Shop,Example-Org/Web', 'example-org/web'),
    /^ {2}The working folder has no file "\.qory\/repositories\/Example-Org\/Web\/checks\/corrected-reply\.check\.ts"/);
});

test('a repository with a part . or .. fails the JSON Schema of the lock', () => {
  for (const repository of ['..', '.', 'web/..', './web', 'web/./app']) {
    const work = working();
    // The path that the repository leads to exists, so only the schema refuses it.
    const folder = path.join(work, '.qory/repositories', repository);
    writeJson(path.join(folder, 'outside.ts'), 'x');
    const draft = clone(DRAFT);
    draft.checks.push({ ...DRAFT.checks[0], repository, path: 'outside.ts' });
    const result = lock(artifacts(), work, draft);
    assert.equal(result.status, 0, `${repository}: ${result.out}`);
    assert.match(result.lines.at(-1), /^Locked nothing: Checked acceptance-lock/, repository);
    assert.deepEqual(result.calls, [], repository);
  }
});

test('a check of ac-123 passes the JSON Schema of the lock, and ac-10000 fails it', () => {
  // The criteria plan ac-123 as Tests in place of ac-4, in the folder and in the store.
  const root = artifacts();
  for (const file of [path.join(root, 'acceptance-criteria.json'),
    path.join(root, 'acceptance-criteria', 'main', 'v1', 'acceptance-criteria.json')]) {
    writeJson(file, fs.readFileSync(file, 'utf8').replace('"ac-4"', '"ac-123"'));
  }
  const draft = clone(DRAFT);
  draft.checks[0].criterion = 'ac-123';
  const result = lock(root, working(), draft);
  exitsWith(result, 0);
  assert.equal(readJson(result.file).checks[0].criterion, 'ac-123');
  assert.equal(result.calls.length, 1);
  draft.checks[0].criterion = 'ac-10000';
  const long = lock(artifacts(), working(), draft);
  assert.equal(long.status, 0, long.out);
  assert.ok(long.lines.some((line) => line.includes('/checks/0/criterion of acceptance-lock.json')),
    long.out);
  assert.match(long.lines.at(-1), /^Locked nothing: Checked acceptance-lock/);
  assert.deepEqual(long.calls, []);
});

test('lock refuses a file or a folder that cannot be read', { skip: process.getuid &&
  process.getuid() === 0 ? 'root reads every file' : false }, () => {
  const work = working();
  const file = path.join(work, CHECK_PATH);
  fs.chmodSync(file, 0o000);
  const result = lock(artifacts(), work, DRAFT);
  fs.chmodSync(file, 0o644);
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(result.lines, [
    `Make "${CHECK_PATH}" readable, then lock again.`,
    `  "${CHECK_PATH}" cannot be read.`,
    'Locked nothing: 1 finding on the listed files.',
  ]);
  assert.deepEqual(result.calls, []);
  const folder = path.join(work, 'checks');
  fs.chmodSync(folder, 0o000);
  const closed = verify(stored(artifacts(), 1, LOCK), work);
  fs.chmodSync(folder, 0o755);
  assert.equal(closed.status, 1, closed.out);
  assert.deepEqual(closed.lines.slice(0, 2), [`Make "${CHECK_PATH}" readable, then verify again.`,
    `  "${CHECK_PATH}" cannot be read.`]);
});

test('lock opens a FIFO put in place of a file after its lstat without waiting', () => {
  // The lstat of the check shows a regular file, as before an agent swaps in a FIFO.
  const work = working();
  const fifo = path.join(work, CHECK_PATH);
  const regular = fs.lstatSync(path.join(work, HELPER_PATH));
  fs.rmSync(fifo);
  childProcess.execFileSync('mkfifo', [fifo]);
  const lstat = fs.lstatSync;
  fs.lstatSync = (file, ...rest) => (file === fifo ? regular : lstat(file, ...rest));
  let result;
  try {
    result = lock(artifacts(), work, DRAFT);
  } finally {
    fs.lstatSync = lstat;
  }
  exitsWith(result, 0, /^Replace "checks\/corrected-reply\.check\.ts" with a regular file\.$/);
  exitsWith(result, 0, new RegExp(`^ {2}"${CHECK_PATH}" is a folder, a FIFO or another entry ` +
    'that is no file\\.$'));
});

test('lock and lock --verify read no FIFO at a locked path', () => {
  const work = working();
  fs.rmSync(path.join(work, CHECK_PATH));
  childProcess.execFileSync('mkfifo', [path.join(work, CHECK_PATH)]);
  const line = new RegExp(`^ {2}"${CHECK_PATH}" is a folder, a FIFO or another entry that is ` +
    'no file\\.$');
  exitsWith(lock(artifacts(), work, DRAFT), 0, line);
  exitsWith(verify(stored(artifacts(), 1, LOCK), work), 1, line);
});

test('lock refuses a link at a locked path, or in a folder of it', () => {
  const work = working();
  fs.rmSync(path.join(work, CHECK_PATH));
  fs.symlinkSync(path.join(work, HELPER_PATH), path.join(work, CHECK_PATH));
  const linked = lock(artifacts(), work, DRAFT);
  exitsWith(linked, 0, new RegExp(`^Replace the link in "${CHECK_PATH}" with the file it ` +
    'points to\\.$'));
  exitsWith(linked, 0, new RegExp(`^ {2}A locked path may contain no link, and "${CHECK_PATH}" ` +
    'has one\\.$'));
  assert.deepEqual(linked.calls, []);

  const folder = working();
  fs.renameSync(path.join(folder, 'checks'), path.join(folder, 'real'));
  fs.symlinkSync(path.join(folder, 'real'), path.join(folder, 'checks'));
  exitsWith(lock(artifacts(), folder, DRAFT), 0, /^Replace the link in "checks\/corrected-reply/);
});

test('lock refuses a locked path that is a folder', () => {
  const work = working();
  fs.rmSync(path.join(work, CHECK_PATH));
  fs.mkdirSync(path.join(work, CHECK_PATH));
  exitsWith(lock(artifacts(), work, DRAFT), 0, new RegExp(`^ {2}"${CHECK_PATH}" is a folder, a ` +
    'FIFO or another entry that is no file\\.$'));
});

test('lock pushes nothing when the check of the draft finds something', () => {
  const root = stored(artifacts(), 1, LOCK, { at: LOCKED });
  const result = lock(root, withLockCommit(working()), SECOND);
  exitsWith(result, 0, /^Restore check 1 of acceptance-lock\.json as acceptance-lock version 1 has it\.$/);
  assert.match(result.lines.at(-1), /^Locked nothing: Checked acceptance-lock/);
  assert.deepEqual(result.calls, []);
  // A changed check of an unchanged criterion is a line for the writer, not a question: the
  // check records none.
  assert.equal(fs.existsSync(path.join(root, '.reports', 'questions')), false);
});

test('lock refuses a locked check that a session before the run changed at the start commit', () => {
  // A cause of the run names ac-4, so the writer may write its check again. A check whose
  // bytes on the start commit differ from the lock was changed before this run, such as by a
  // developer. lock refuses a draft that keeps that change as it is, and lets new bytes of
  // the writer through to the check review. The start commit is the one of qory.start_commits,
  // not the start_commit of the draft, which a copy of the newest lock keeps.
  const startAt = (work, text) => {
    writeJson(path.join(work, CHECK_PATH), text);
    const git = (...argv) => childProcess.execFileSync('git', ['-C', work, ...argv],
      { encoding: 'utf8' }).trim();
    git('add', '-A');
    git('-c', 'user.name=Sam Example', '-c', 'user.email=sam@example.com', '-c',
      'commit.gpgsign=false', 'commit', '-q', '-m', 'Start');
    return git('rev-parse', 'HEAD');
  };
  const caused = () => {
    const root = stored(artifacts(), 1, LOCK, { at: LOCKED });
    writeJson(path.join(root, '.reports', 'rewrites', 'run-1', '0', 'input.json'), ['ac-4']);
    return root;
  };
  // runAt is a run of work whose start commit is commit.
  const runAt = (root, work, commit) => {
    const qory = fakeQory({ run: true });
    writeJson(path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json'), { qory: {
      run_id: 'run-1', harness_extensions: {}, start_artifacts: root,
      start_commits: [{ path: work, commit }] } });
    return qory;
  };
  const line = `Write "${CHECK_PATH}" again, or restore it as acceptance-lock version 1 locks it.`;
  const changed = working();
  const start = startAt(changed, 'changed before the run');
  const kept = caused();
  const result = lock(kept, changed, clone(DRAFT), runAt(kept, changed, start));
  exitsWith(result, 0);
  assert.deepEqual(result.lines.slice(0, 2), [line, '  The start commit has a change of the ' +
    'check of ac-4 that a session before this run made, and the draft keeps it as it is.']);
  assert.deepEqual(result.calls, []);
  // The writer writes the check again over that change: the review judges it, and lock
  // refuses nothing here.
  writeJson(path.join(changed, CHECK_PATH), 'written again by the writer');
  const again = caused();
  const rewrote = lock(again, changed, clone(DRAFT), runAt(again, changed, start));
  assert.ok(!rewrote.lines.includes(line), rewrote.out);
  // The start commit has the locked bytes, and the writer changed the check in the run.
  const same = working();
  const locked = startAt(same, CHECK_TEXT);
  writeJson(path.join(same, CHECK_PATH), 'written again by the writer');
  const fresh = caused();
  const written = lock(fresh, same, clone(DRAFT), runAt(fresh, same, locked));
  assert.ok(!written.lines.includes(line), written.out);
});

test('lock exits 0 with the findings of qory when the push check refuses the lock', () => {
  // qory prints its title, the line of the error, and each line after it indented by two
  // spaces: the findings of the push check, each with its cause indented by two more. The
  // title is no finding.
  const title = '🐝 qory';
  const frame =
    ['✗ Fix each finding below and push again. The check for acceptance-lock failed:'];
  const ask = 'Ask a member to store the criteria they accept as a new version.';
  const last = 'Locked nothing: qory artifact push acceptance-lock exited with 6.';
  const plain = lock(artifacts(), working(), DRAFT,
    fakeQory({ pushStatus: 6, refusal: [title, ...frame, `  ${ask}`] }));
  assert.equal(plain.status, 0, plain.out);
  assert.deepEqual(plain.lines, [...frame, ask, last]);
  const restore = (n) => [`  Restore "checks/c${n}.check.ts".`,
    `    The bytes of "checks/c${n}.check.ts" differ from acceptance-lock version 1.`];
  const caused = lock(artifacts(), working(), DRAFT,
    fakeQory({ pushStatus: 6, refusal: [title, ...frame, `  ${ask}`, ...restore(1)] }));
  assert.equal(caused.status, 0, caused.out);
  assert.deepEqual(caused.lines, [...frame, ask, 'Restore "checks/c1.check.ts".',
    '  The bytes of "checks/c1.check.ts" differ from acceptance-lock version 1.', last]);
  // 110 findings of 2 lines and the line of the frame are 111 findings: the count after the
  // first 200 lines counts findings, not lines.
  const many = lock(artifacts(), working(), DRAFT, fakeQory({ pushStatus: 6,
    refusal: [title, ...frame, ...Array.from({ length: 110 }, (_, n) => restore(n + 1)).flat()] }));
  assert.equal(many.status, 0, many.out);
  assert.equal(many.lines.filter((line) => line.startsWith('  ')).length, 99);
  assert.deepEqual(many.lines.slice(-2), [
    'Fix the findings above and run the check again: 11 more are not shown.', last]);
  // Catches: a qory that could not start, which gave no result, read as a refusal with exit 0.
  const lost = fakeQory();
  const bare = next('bin');
  fs.mkdirSync(bare);
  fs.symlinkSync(childProcess.execFileSync('which', ['git'], { encoding: 'utf8' }).trim(),
    path.join(bare, 'git'));
  const none = lock(artifacts(), working(), DRAFT,
    { env: { ...lost.env, PATH: bare }, calls: lost.calls });
  assert.equal(none.status, 1, none.out);
  assert.equal(none.lines.at(-1), 'Locked nothing: qory artifact push acceptance-lock could not ' +
    'start.');
});

test('lock reports the schema when the draft has no list of checks', () => {
  const draft = clone(DRAFT);
  delete draft.checks;
  const result = lock(artifacts(), working(), draft);
  assert.equal(result.status, 0, result.out);
  assert.equal(result.lines.at(-1), 'Locked nothing: acceptance-lock.json has no list of locked files.');
  assert.deepEqual(result.calls, []);
});

test('lock takes one file, acceptance-lock.json, under the artifact folder', () => {
  const root = artifacts();
  const work = working();
  const other = path.join(root, 'lock.json');
  writeJson(other, DRAFT);
  const wrongName = call({ cwd: work, artifacts: [root] }, ['lock', other]);
  assert.equal(wrongName.status, 2);
  assert.match(wrongName.err, /^Give lock the file acceptance-lock\.json\.\n  lock\.json is another file\./);
  assert.equal(call({ cwd: work, artifacts: [root] }, ['lock']).status, 2);
  assert.equal(call({ cwd: work, artifacts: [root] }, ['lock', other, other]).status, 2);
  const outside = path.join(work, 'acceptance-lock.json');
  writeJson(outside, DRAFT);
  const result = call({ cwd: work, artifacts: [root] }, ['lock', outside]);
  assert.equal(result.status, 3, result.out);
  assert.match(result.lines[0], /^Name a file under the artifact folder/);
});

test('lock and lock --verify need a type with a lock in the registry', () => {
  // A plugin folder with core alone: its parent is no modules folder, so the registry reads no
  // other module.
  const plugin = path.join(next('core'), 'plugin');
  fs.cpSync(path.join(MODULES, 'core', 'agents'), path.join(plugin, 'agents'), { recursive: true });
  fs.mkdirSync(path.join(plugin, 'skills'));
  fs.symlinkSync(path.dirname(SCRIPT), path.join(plugin, 'skills', 'running-a-workflow'));
  const root = artifacts();
  const result = call({ cwd: working(), artifacts: [root], plugin, env: fakeQory().env },
    ['lock', '--verify']);
  assert.equal(result.status, 3, result.out);
  assert.equal(result.lines[0],
    'Compose a module that adds a type with a lock: no type of the registry has one.');
});

// ---- lock --verify -------------------------------------------------------------------------

test('lock --verify passes when every locked file has its locked bytes', () => {
  const root = stored(artifacts(), 1, LOCK);
  const result = verify(root, working());
  exitsWith(result, 0);
  assert.deepEqual(result.lines,
    ['Verified acceptance-lock version 1: 1 locked file, 0 findings.']);
  assert.deepEqual(result.calls, []);
});

test('lock and lock --verify take the run from inputs.json of the harness home', () => {
  // Catches: a reader of QORY_RUN_ID, which an agent can set on its command, and a checks.cjs
  // in no harness home, or with an inputs.json without run_id, that works as outside a run.
  const root = stored(artifacts(), 1, LOCK);
  const work = working();
  // from runs verb with the fake qory, from a plugin folder that home gives.
  const from = (verb, qory, plugin) => {
    const draft = path.join(artifacts(), 'acceptance-lock.json');
    writeJson(draft, DRAFT);
    const result = verb === 'lock' ? call({ cwd: work, artifacts: [path.dirname(draft)],
      env: qory.env, plugin }, ['lock', draft])
      : call({ cwd: work, artifacts: [root], env: qory.env, plugin }, ['lock', '--verify']);
    return { ...result, calls: qory.calls() };
  };
  const decoyed = () => {
    const qory = fakeQory();
    qory.env.QORY_RUN_ID = 'run-decoy';
    return qory;
  };
  for (const verb of ['lock', 'lock --verify']) {
    // No harness home: the walk line, and no pull.
    const homeless = from(verb, decoyed(), path.join(MODULES, 'core'));
    exitsWith(homeless, 3);
    assert.deepEqual(homeless.lines.slice(0, 1), [`Run ${verb} in a session that qory ` +
      'launched: this checks.cjs is in no harness home.']);
    assert.deepEqual(homeless.calls, []);
    // An inputs.json without run_id: the fix of the home, and no pull.
    const unset = from(verb, decoyed(), composed.runHome(next('home'), { run_id: undefined }));
    exitsWith(unset, 3);
    assert.deepEqual(unset.lines.slice(0, 2), NO_RUN_ID(verb));
    assert.deepEqual(unset.calls, []);
  }
  // A home with no inputs.json is outside a run, though QORY_RUN_ID is set: lock --verify
  // reads the artifact folder and pulls nothing.
  const outside = from('lock --verify', decoyed(), composed.compose(next('home')));
  exitsWith(outside, 0);
  assert.deepEqual(outside.calls, []);
  // A home with run_id is a run with no QORY_RUN_ID: lock --verify pulls the lock.
  const pulling = fakeQory({ run: true, server: root, store: next('store') });
  delete pulling.env.QORY_RUN_ID;
  const inRun = from('lock --verify', pulling, composed.pluginOf(pulling.env));
  exitsWith(inRun, 0);
  assert.deepEqual(inRun.calls, ['artifact pull acceptance-lock',
    'artifact pull acceptance-lock --version 1']);
});

test('lock --verify fails on a build-plan version of the lock that the store lacks', () => {
  // Catches: no test of build_plan, which lets a lock record a plan that was never pushed.
  const missing = verify(stored(artifacts(), 1, { ...LOCK,
    build_plan: { version: 3, sha256: sha(planText(3)) } }),
    working());
  assert.equal(missing.status, 1, missing.out);
  assert.deepEqual(missing.lines, [
    'Lock the checks again: the store has no build-plan version 3, which the lock records.',
    '  index.json lists no build-plan version 3 that a run wrote and that was not cancelled.',
    'Verified acceptance-lock version 1: 1 locked file, 1 finding.',
  ]);
  const root = stored(plansUpTo(artifacts(), 3), 1, { ...LOCK,
    build_plan: { version: 3, sha256: sha(planText(3)) } });
  exitsWith(verify(root, working()), 0);
});

test('lock --verify fails on a build plan whose SHA-256 differs from the lock', () => {
  // Catches: a build_plan.sha256 that no check reads, which lets the manifest come from other
  // bytes than the ones that the lock recorded.
  const other = verify(stored(artifacts(), 1, { ...LOCK,
    build_plan: { version: 1, sha256: 'e'.repeat(64) } }), working());
  assert.equal(other.status, 1, other.out);
  assert.deepEqual(other.lines.slice(0, 2), ['Lock the checks again: index.json lists another ' +
    'SHA-256 of build-plan version 1.', `  index.json lists ${sha(planText(1)).slice(0, 12)}, ` +
    `and the lock records "${'e'.repeat(37)}...".`]);
  // index.json agrees with the lock, and the file of the plan has other bytes.
  const root = stored(artifacts(), 1, LOCK);
  writeJson(path.join(root, 'build-plan', 'main', 'v1', 'build-plan.md'), planText(2));
  const bytes = verify(root, working());
  assert.equal(bytes.status, 1, bytes.out);
  assert.deepEqual(bytes.lines.slice(0, 2), ['Report to a member: the bytes of build-plan ' +
    'version 1 differ from the lock.', `  Its build-plan.md has the SHA-256 ` +
    `${sha(planText(2)).slice(0, 12)}, and the lock records "${sha(planText(1)).slice(0, 37)}` +
    '...".']);
});

test('lock --verify fails on a step manifest that the lock and its build plan do not give', () => {
  // Catches: a lock --verify that passes a lock with no manifest, a manifest with another
  // command, Result file or kept file, a base of the run's repository other than the lock's
  // commit, or minutes outside 1 to 60.
  const fails = (doc, lines) => {
    const result = verify(stored(artifacts(), 1, doc), working());
    assert.equal(result.status, 1, result.out);
    assert.deepEqual(result.lines, [...lines,
      'Verified acceptance-lock version 1: 1 locked file, 1 finding.']);
  };
  // A lock with no manifest fails the schema of the type, so it counts as no lock, and lock
  // --verify refuses it.
  const { step_manifest: _, ...bare } = LOCK;
  unfit(verify(stored(artifacts(), 1, bare), working()), 'no manifest');
  // A manifest with no put_back has the fix of that rule, once.
  const unput = clone(LOCK);
  delete unput.step_manifest.put_back;
  fails(unput, ['Lock the checks again: the step manifest has no put_back.',
    '  qory runs the second run from put_back, which the lock writes.']);
  // A changed locked file comes before the finding of the manifest.
  const work = working();
  writeJson(path.join(work, CHECK_PATH), 'changed\n');
  const moved = clone(LOCK);
  moved.step_manifest.steps[0].command = 'true';
  const changed = verify(stored(artifacts(), 1, moved), work);
  assert.equal(changed.status, 1, changed.out);
  assert.deepEqual(changed.lines.slice(0, 3).map((line) => line.split(':')[0]), [
    `Restore "${CHECK_PATH}".`,
    `  The bytes of "${CHECK_PATH}" differ from acceptance-lock version 1.`,
    'Lock the checks again']);
  const { build_plan: __, ...unplanned } = LOCK;
  fails(unplanned, ['Lock the checks again: the lock records no build plan.',
    '  The step manifest of the lock comes from the Result file and the Files of that plan.']);
  const command = clone(LOCK);
  command.step_manifest.steps[0].command = 'true';
  fails(command, ['Lock the checks again: the step manifest differs from the lock.',
    '  /steps/0/command is "true", and the lock and build-plan version 1 give "npm test -- ' +
    'checks/corrected-reply.check.ts".']);
  const kept = clone(LOCK);
  kept.step_manifest.put_back.keep.pop();
  fails(kept, ['Lock the checks again: the step manifest differs from the lock.',
    '  /put_back/keep/0 is null, and the lock and build-plan version 1 give ' +
    '{"path":"checks/orders.json"}.']);
  const based = clone(LOCK);
  based.step_manifest.put_back.base[0].commit = C1;
  fails(based, ['Lock the checks again: the base of the run\'s repository is not the lock\'s ' +
    'commit.', `  The step manifest has "${C1}", and the lock has "${C2}".`]);
  const timed = clone(LOCK);
  timed.step_manifest.steps[0].minutes = 61;
  fails(timed, ['Lock the checks again: the steps of the step manifest have 61 minutes.',
    '  A step runs for 1 to 60 minutes.']);
  // A manifest that breaks the schema makes the lock count as no lock, and one that breaks a
  // rule of qory has that rule's lines.
  const zero = clone(LOCK);
  zero.step_manifest.steps[0].minutes = 0;
  unfit(verify(stored(artifacts(), 1, zero), working()), '0 minutes');
  const resultLocked = clone(LOCK);
  resultLocked.step_manifest.steps[0].result_file = CHECK_PATH;
  fails(resultLocked, ['Lock the checks again: the step manifest breaks a rule that qory ' +
    'checks.', '  Set the Result file of targeted in the build plan to a path outside the ' +
    'locked files, then push it.', `  ${CHECK_PATH} is the locked file ${CHECK_PATH} of ` +
    'the run\'s repository, which is read-only in the step container.']);
  const doubled = clone(LOCK);
  doubled.step_manifest.steps[0].result_file = 'reports//checks.xml';
  fails(doubled, ['Lock the checks again: the step manifest has a path with //.',
    '  reports//checks.xml has //, and the lock lists each path in one spelling.']);
  // Other minutes from 1 to 60 come from the settings of the run that made the lock.
  const longer = clone(LOCK);
  longer.step_manifest.steps[0].minutes = 60;
  exitsWith(verify(stored(artifacts(), 1, longer), working()), 0);
});

test('lock --verify fails on a further base that is no ancestor of the repository\'s HEAD', () => {
  // Catches: a further base that is not tested, which lets a lock put back the files of a
  // commit that the run never had.
  const work = working();
  const shop = path.join(work, '.qory/repositories/example-org/shop');
  writeJson(path.join(shop, CHECK_PATH), CHECK_TEXT);
  const head = commitAll(shop);
  exitsWith(verify(stored(artifacts(), 1, withFurther(LOCK, 'example-org/shop', CHECK_PATH,
    head)), work), 0);
  const result = verify(stored(artifacts(), 1, withFurther(LOCK, 'example-org/shop',
    CHECK_PATH, C1)), work);
  assert.equal(result.status, 1, result.out);
  assert.deepEqual(result.lines, [
    'Restore the history of "example-org/shop" on its HEAD, then verify again.',
    `  HEAD of example-org/shop does not descend from ${C1.slice(0, 12)}, its base in the ` +
    'step manifest.',
    'Verified acceptance-lock version 1: 2 locked files, 1 finding.']);
  // A repository with no commit has no HEAD that descends from the base.
  const empty = working();
  const bare = path.join(empty, '.qory/repositories/example-org/shop');
  writeJson(path.join(bare, CHECK_PATH), CHECK_TEXT);
  childProcess.execFileSync('git', ['-C', bare, 'init', '-q']);
  const headless = verify(stored(artifacts(), 1, withFurther(LOCK, 'example-org/shop',
    CHECK_PATH, C1)), empty);
  assert.equal(headless.status, 1, headless.out);
  assert.equal(headless.lines[0], 'Restore the history of "example-org/shop" on its HEAD, then ' +
    'verify again.');
  // A base that is no commit fails the schema, so the lock counts as no lock, and git never
  // reads the base as a name or option.
  for (const base of ['HEAD', '--all']) {
    unfit(verify(stored(artifacts(), 1, withFurther(LOCK, 'example-org/shop', CHECK_PATH,
      base)), work), base);
  }
});

test('lock --verify fails on a step in a locked repository that the lock does not give', () => {
  // Catches: a step moved to another repository of a locked file, which passes the rule of a
  // repository with no locked file, and a respelled repository read as the same.
  const work = working();
  const shop = path.join(work, '.qory/repositories/example-org/shop');
  writeJson(path.join(shop, CHECK_PATH), CHECK_TEXT);
  const head = commitAll(shop);
  const moved = (repository) => {
    const doc = withFurther(LOCK, 'example-org/shop', CHECK_PATH, head);
    doc.step_manifest.steps[0].repository = repository;
    const result = verify(stored(artifacts(), 1, doc), work);
    assert.equal(result.status, 1, result.out);
    return result.lines.slice(0, 2);
  };
  assert.deepEqual(moved('example-org/shop'), ['Lock the checks again: the step manifest ' +
    'differs from the lock.', '  /steps/0/repository is "example-org/shop", and the lock and ' +
    'build-plan version 1 give null.']);
  assert.deepEqual(moved('Example-Org/shop'), ['Lock the checks again: the step manifest has ' +
    'a repository with no locked file.', '  Step ac-4-1 runs in Example-Org/shop, and no ' +
    'locked file has that repository.']);
});

test('lock --verify takes the Result file and keep from the lock where its plan is absent', () => {
  // Catches: a Verify whose start pulled no build plan, and that cannot verify the lock, or
  // that checks less than the parts that need no plan; and a run that reads the plan from
  // the artifact folder, which an agent can write, instead of qory.start_artifacts.
  // bare returns a folder whose index.json lists build-plan version 1, with no file of it.
  const bare = () => {
    const root = artifacts({ plan: false });
    listed(root, 'build-plan', 1, { files: [{ filename: 'build-plan.md',
      sha256: sha(planText(1)) }] });
    return root;
  };
  const written = clone(LOCK);
  written.step_manifest.steps[0].result_file = 'out/other.xml';
  written.step_manifest.put_back.keep = [{ path: 'checks/other.json' }];
  exitsWith(verify(stored(bare(), 1, written), working()), 0);
  // With the plan, the same lock differs from it.
  const planned = verify(stored(artifacts(), 1, written), working());
  assert.equal(planned.status, 1, planned.out);
  assert.equal(planned.lines[1], '  /steps/0/result_file is "out/other.xml", and the lock and ' +
    `build-plan version 1 give "${RESULT_FILE}".`);
  // Without the plan, each part that needs no plan is still checked.
  const fails = (change, line) => {
    const doc = clone(written);
    change(doc.step_manifest);
    const result = verify(stored(bare(), 1, doc), working());
    assert.equal(result.status, 1, result.out);
    assert.equal(result.lines[1], line);
  };
  fails((one) => { one.steps[0].command = 'true'; }, '  /steps/0/command is "true", and the ' +
    'lock gives "npm test -- checks/corrected-reply.check.ts".');
  fails((one) => { one.steps[0].id = 'ac-5-1'; one.put_back.steps = ['ac-5-1']; },
    '  /steps/0/id is "ac-5-1", and the lock gives "ac-4-1".');
  // A step of a repository with no locked file breaks a rule before the comparison.
  fails((one) => { one.steps[0].repository = WEB; }, `  Step ac-4-1 runs in ${WEB}, and no ` +
    'locked file has that repository.');
  fails((one) => { one.steps[0].read_only.pop(); }, '  /steps/0/read_only/0 is null, and the ' +
    `lock gives {"path":"${CHECK_PATH}"}.`);
  fails((one) => { one.put_back.folders[0].path = 'other'; one.put_back.keep = []; },
    '  /put_back/folders/0/path is "other", and the lock gives "checks".');
  fails((one) => { one.steps[0].result_file = CHECK_PATH; }, '  Set the Result file of ' +
    'targeted in the build plan to a path outside the locked files, then push it.');
  fails((one) => { one.put_back.keep.push({ path: CHECK_PATH }); }, `  ${CHECK_PATH} of ` +
    'the run\'s repository is a locked file, which the lock keeps read-only.');
  // A kept file of a further repository outside the folders of its locked files.
  const work = working();
  const shop = path.join(work, '.qory/repositories/example-org/shop');
  writeJson(path.join(shop, CHECK_PATH), CHECK_TEXT);
  const further = withFurther(written, 'example-org/shop', CHECK_PATH, commitAll(shop));
  further.step_manifest.put_back.keep.push({ repository: 'example-org/shop',
    path: 'src/other.ts' });
  const outside = verify(stored(bare(), 1, further), work);
  assert.equal(outside.status, 1, outside.out);
  assert.equal(outside.lines[1], '  src/other.ts of example-org/shop lies in no folder of ' +
    'put_back.folders.');
  // A kept folder that is a check folder lies in put_back.folders.
  further.step_manifest.put_back.keep = [{ repository: 'example-org/shop', path: 'checks' }];
  exitsWith(verify(stored(bare(), 1, further), work), 0);
  // Catches: the rule of one Result file for every step. Two steps with two Result files, one
  // per targeted row, pass without the plan.
  const two = clone(written);
  two.checks.push({ ...two.checks[0] });
  two.step_manifest.steps.push({ ...two.step_manifest.steps[0], id: 'ac-4-2',
    result_file: 'out/second.xml' });
  two.step_manifest.put_back.steps.push('ac-4-2');
  exitsWith(verify(stored(bare(), 1, two), working()), 0);
  // In a run, the plan comes from qory.start_artifacts: one without the plan takes the
  // manifest as written, though the artifact folder has the plan.
  const server = stored(artifacts(), 1, written);
  const run = (startArtifacts, runId = 'run-1', variable = 'run-1') => {
    const qory = fakeQory({ run: true, server, store: next('store') });
    qory.env.QORY_RUN_ID = variable;
    writeJson(path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json'), { qory: {
      ...(runId ? { run_id: runId } : {}), harness_extensions: {}, start_commits: [],
      start_artifacts: startArtifacts } });
    return verify(server, working(), [], qory);
  };
  exitsWith(run(artifacts({ plan: false })), 0);
  exitsWith(run(''), 0);
  const pinned = run(artifacts());
  assert.equal(pinned.status, 1, pinned.out);
  assert.equal(pinned.lines[0], 'Lock the checks again: the step manifest differs from the lock.');
  // The run is qory.run_id of the home, whatever QORY_RUN_ID is: an inputs.json with no
  // run_id exits 3.
  exitsWith(run(artifacts({ plan: false }), 'run-1', ''), 0);
  const unrun = run(artifacts({ plan: false }), null, 'run-1');
  assert.equal(unrun.status, 3, unrun.out);
  assert.deepEqual(unrun.lines.slice(0, 2), NO_RUN_ID('lock --verify'));
});

test('lock --verify fails on a changed locked check', () => {
  const work = working();
  writeJson(path.join(work, CHECK_PATH), "expect(true).toBe(true);\n");
  const result = verify(stored(artifacts(), 1, LOCK), work);
  assert.equal(result.status, 1, result.out);
  assert.deepEqual(result.lines, [
    `Restore "${CHECK_PATH}".`,
    `  The bytes of "${CHECK_PATH}" differ from acceptance-lock version 1.`,
    'Verified acceptance-lock version 1: 1 locked file, 1 finding.',
  ]);
});

test('lock --verify passes a changed helper, and fails on one changed byte of a check', () => {
  // Catches: a helper that the lock holds by a hash, and a check whose bytes are not compared
  // whole.
  const work = working();
  writeJson(path.join(work, HELPER_PATH), HELPER_TEXT.replace('checks', 'chekcs'));
  exitsWith(verify(stored(artifacts(), 1, LOCK), work), 0);
  const spaced = working();
  writeJson(path.join(spaced, CHECK_PATH), `${CHECK_TEXT} `);
  exitsWith(verify(stored(artifacts(), 1, LOCK), spaced), 1, /^ {2}The bytes of "checks\//);
});

test('lock --verify fails on a removed locked file, a link and a folder in its place', () => {
  const removed = working();
  fs.rmSync(path.join(removed, CHECK_PATH));
  exitsWith(verify(stored(artifacts(), 1, LOCK), removed), 1,
    /^ {2}acceptance-lock version 1 locks "checks\/corrected-reply\.check\.ts", and it is missing\.$/);
  // A link to a copy with the locked bytes is still a link.
  const linked = working();
  writeJson(path.join(linked, 'copy.ts'), CHECK_TEXT);
  fs.rmSync(path.join(linked, CHECK_PATH));
  fs.symlinkSync(path.join(linked, 'copy.ts'), path.join(linked, CHECK_PATH));
  exitsWith(verify(stored(artifacts(), 1, LOCK), linked), 1, /^Replace the link in "checks\//);
  const folder = working();
  fs.rmSync(path.join(folder, CHECK_PATH));
  fs.mkdirSync(path.join(folder, CHECK_PATH));
  exitsWith(verify(stored(artifacts(), 1, LOCK), folder), 1, /with a regular file/);
});

test('lock --verify refuses a stored lock with a path outside the working folder', () => {
  // The schema refuses the repository, so the lock counts as no lock, and no file is read.
  const work = working();
  writeJson(path.join(path.dirname(work), 'outside.ts'), 'x');
  const doc = clone(LOCK);
  doc.checks.push({ ...LOCK.checks[0], repository: 'one/../../../..', path: 'outside.ts',
    sha256: sha('x') });
  unfit(verify(stored(artifacts(), 1, doc), work));
});

test('lock --verify reads the newest lock that no cancelled run wrote', () => {
  // Version 2 of a cancelled run locks the changed check; version 1 counts.
  const changed = "expect(true).toBe(true);\n";
  const weak = clone(LOCK);
  weak.checks[0].sha256 = sha(changed);
  const make = () => stored(stored(artifacts(), 1, LOCK), 2, weak, { cancelled: true, at: LATER });
  const work = working();
  writeJson(path.join(work, CHECK_PATH), changed);
  const result = verify(make(), work);
  exitsWith(result, 1, /^ {2}The bytes of "checks\/corrected-reply\.check\.ts" differ/);
  assert.equal(result.lines.at(-1),
    'Verified acceptance-lock version 1: 1 locked file, 1 finding.');
  exitsWith(verify(make(), working()), 0);
  // --version names a version; one of a cancelled run, or one not listed, exits 3.
  exitsWith(verify(make(), working(), ['--version', '1']), 0);
  const cancelled = verify(make(), working(), ['--version', '2']);
  assert.equal(cancelled.status, 3, cancelled.out);
  assert.deepEqual(cancelled.lines.slice(0, 2), [PASS_VERSION,
    '  A cancelled run wrote version 2, so it counts for nothing.']);
  const unlisted = verify(make(), working(), ['--version', '7']);
  assert.equal(unlisted.status, 3, unlisted.out);
  assert.deepEqual(unlisted.lines.slice(0, 2), [PASS_VERSION, '  index.json lists no version 7.']);
  // With no version that counts, the line is the same.
  const none = verify(stored(artifacts(), 1, LOCK, { cancelled: true }), working(),
    ['--version', '1']);
  assert.equal(none.status, 3, none.out);
  assert.deepEqual(none.lines.slice(0, 2), [PASS_VERSION,
    '  A cancelled run wrote version 1, so it counts for nothing.']);
  for (const bad of [['--version'], ['--version', '0'], ['--version', 'x'], ['--all']]) {
    assert.equal(verify(make(), working(), bad).status, 2, bad.join(' '));
  }
});

test('lock --verify verifies nothing when no lock counts', () => {
  const none = verify(artifacts(), working());
  exitsWith(none, 0);
  assert.deepEqual(none.lines, ['Verified nothing: index.json lists no acceptance-lock version that counts.']);
  const cancelled = verify(stored(artifacts(), 1, LOCK, { cancelled: true }), working());
  assert.deepEqual(cancelled.lines, none.lines);
});

// withdrawn lists version number of acceptance-lock in index.json of root as a withdrawal, as
// `qory artifact push --withdraw` stores it: `withdrawn` set to true and no files.
const withdrawn = (root, number) => {
  listed(root, 'acceptance-lock', number, { withdrawn: true, at: LATER });
  return root;
};

// WITHDRAWN_LINE is the first line of a lock --verify while the lock is withdrawn.
const WITHDRAWN_LINE = 'Report to a member: acceptance-lock was withdrawn, so the locked ' +
  'checks cannot be verified.';

test('a withdrawn lock never passes lock --verify, nor a change of a locked file', () => {
  const make = () => withdrawn(stored(artifacts(), 1, LOCK), 2);
  const changed = working();
  writeJson(path.join(changed, CHECK_PATH), "expect(true).toBe(true);\n");
  for (const [work, extra] of [[working(), []], [changed, []], [working(), ['--version', '1']],
    [changed, ['--version', '1']]]) {
    const result = verify(make(), work, extra);
    assert.equal(result.status, 3, result.out);
    assert.equal(result.lines[0], WITHDRAWN_LINE);
  }
  // A lock pushed after the withdrawal counts again, and binds the locked files.
  const again = () => stored(make(), 3, LOCK, { at: LATEST });
  const verified = verify(again(), working());
  exitsWith(verified, 0);
  assert.equal(verified.lines.at(-1),
    'Verified acceptance-lock version 3: 1 locked file, 0 findings.');
  exitsWith(verify(again(), changed), 1, /^Restore "checks\/corrected-reply\.check\.ts"/);
});

test('lock --verify in Verify pulls index.json in a run that inputs.json gives', () => {
  // Catches: a gate on the version that qory ran that takes the run from QORY_RUN_ID, and
  // reads an index.json of the artifact folder that an agent can write.
  const work = working();
  const draft = clone(DRAFT);
  draft.commit = commitAll(work);
  const root = artifacts();
  stored(root, 1, readJson(lock(root, work, draft, homeRun(root)).file));
  const { qory } = verifyOf(root, work);
  delete qory.env.QORY_RUN_ID;
  const result = verify(root, work, [], qory);
  exitsWith(result, 0);
  assert.ok(result.calls.includes('artifact pull acceptance-lock'), result.calls);
});

test('run locked and lock --verify in Verify stop on a version that qory ran and that counts ' +
  'for nothing', () => {
  // Catches: a call with no --version that checks the version of source.json only by its
  // bytes, and passes on a version of a cancelled run or a withdrawn lock.
  const work = working();
  const draft = clone(DRAFT);
  draft.commit = commitAll(work);
  const root = artifacts();
  stored(root, 1, readJson(lock(root, work, draft, homeRun(root)).file));
  const { qory, steps } = verifyOf(root, work);
  const both = () => [verify(root, work, [], qory),
    call({ cwd: work, artifacts: [root], env: qory.env }, ['run', 'locked'])];
  for (const got of both()) exitsWith(got, 0);
  const cancel = (value) => indexed(root, (index) => {
    const entry = index.artifacts.find((one) => one.type === 'acceptance-lock');
    entry.versions[0].cancelled = value;
    entry.newest_version = value ? null : 1;
  });
  cancel(true);
  for (const got of both()) {
    exitsWith(got, 3);
    assert.deepEqual(got.lines.slice(0, 2), ['Report to a member: qory ran acceptance-lock ' +
      'version 1, which a cancelled run wrote.', '  A version that a cancelled run wrote counts ' +
      'for nothing, so its checks cannot be verified.']);
  }
  cancel(false);
  withdrawn(root, 2);
  for (const got of both()) {
    exitsWith(got, 3);
    assert.equal(got.lines[0], WITHDRAWN_LINE);
  }
  // A withdrawal before a newer lock, and a version that index.json lacks.
  stored(root, 3, readJson(path.join(root, 'acceptance-lock', 'main', 'v1',
    'acceptance-lock.json')), { at: LATEST });
  const source = (version) => writeJson(path.join(steps, 'source.json'), { artifact:
    'acceptance-lock', version, file: 'acceptance-lock.json', sha256: 'a'.repeat(64) });
  for (const [version, line] of [[2, 'which is a withdrawal.'],
    [9, 'and index.json lists no such version.']]) {
    source(version);
    for (const got of both()) {
      exitsWith(got, 3);
      assert.equal(got.lines[0], `Report to a member: qory ran acceptance-lock version ${version}` +
        `, ${line}`);
    }
  }
  // A failed pull of index.json names the verb that was run.
  const failed = { ...qory, env: { ...qory.env, PATH: fakeQory({ run: true, store: root,
    pullStatus: 1 }).env.PATH } };
  const pulls = [verify(root, work, ['--version', '3'], failed),
    call({ cwd: work, artifacts: [root], env: failed.env }, ['run', 'locked'])];
  assert.deepEqual(pulls.map((got) => [got.status, got.lines[0]]), [
    [3, 'Run `qory artifact pull acceptance-lock`, then verify again.'],
    [3, 'Run `qory artifact pull acceptance-lock`, then run locked again.']]);
});

test('lock --verify outside a run stops on a broken home inputs.json with a fix it can take',
  () => {
    // Catches: the fix "Give --inputs", a flag that lock --verify does not have.
    const qory = fakeQory();
    qory.env.QORY_HARNESS_HOME = next('home');
    writeJson(path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json'), '{');
    const broken = verify(stored(artifacts(), 1, LOCK), working(), [], qory);
    exitsWith(broken, 3);
    assert.deepEqual(broken.lines.slice(0, 2), ['Start the run again with qory, which writes ' +
      'inputs.json: the run\'s lists cannot be read.', '  $QORY_HARNESS_HOME/inputs.json is no ' +
      'JSON.']);
  });

test('lock --verify fails when the stored lock differs from index.json', () => {
  // An agent edits the stored lock to the hash of its changed check.
  const root = stored(artifacts(), 1, LOCK);
  const work = working();
  const changed = "expect(true).toBe(true);\n";
  writeJson(path.join(work, CHECK_PATH), changed);
  const edited = clone(LOCK);
  edited.checks[0].sha256 = sha(changed);
  writeJson(path.join(root, 'acceptance-lock', 'main', 'v1', 'acceptance-lock.json'),
    JSON.stringify(edited, null, 2));
  const result = verify(root, work);
  assert.equal(result.status, 1, result.out);
  assert.deepEqual(result.lines, [
    'Pull acceptance-lock version 1 again: the stored acceptance-lock.json differs from index.json.',
    'Verified nothing: the stored acceptance-lock version 1 is not the version in index.json.',
  ]);
});

// inRun returns the artifact folder that an agent may change, a fake qory whose pull copies
// server, the folder that stands for Qory Apiary, into it, and the working folder.
function inRun(make = (root) => stored(root, 1, LOCK)) {
  const server = make(artifacts());
  const store = next('store');
  fs.cpSync(server, store, { recursive: true });
  return { server, store, qory: fakeQory({ run: true, server, store }), work: working() };
}

test('lock --verify in a run pulls the index and the lock before it reads them', () => {
  const { store, qory, work } = inRun();
  const result = verify(store, work, [], qory);
  exitsWith(result, 0);
  assert.deepEqual(result.calls, ['artifact pull acceptance-lock',
    'artifact pull acceptance-lock --version 1']);
});

test('lock --verify in a run reads no lock or index.json that an agent changed', () => {
  const { store, qory, work } = inRun();
  const changed = "expect(true).toBe(true);\n";
  writeJson(path.join(work, CHECK_PATH), changed);
  // The agent writes the hash of its check into the stored lock and into index.json.
  const edited = clone(LOCK);
  edited.checks[0].sha256 = sha(changed);
  const text = JSON.stringify(edited, null, 2);
  writeJson(path.join(store, 'acceptance-lock', 'main', 'v1', 'acceptance-lock.json'), text);
  indexed(store, (index) => {
    const file = index.artifacts.find((one) => one.type === 'acceptance-lock').versions[0].files[0];
    file.sha256 = sha(text);
    file.size = Buffer.byteLength(text);
  });
  const result = verify(store, work, [], qory);
  exitsWith(result, 1, /^ {2}The bytes of "checks\/corrected-reply\.check\.ts" differ/);
});

test('a forged local lock passes the early check of Build and fails the check of Verify', () => {
  const { store, qory, work } = inRun();
  const changed = 'expect(true).toBe(true);\n';
  writeJson(path.join(work, CHECK_PATH), changed);
  // The agent writes its check, the hash of it in the stored lock, and the hash of that lock
  // in index.json, so that the files of the local store agree with each other.
  const edited = clone(LOCK);
  edited.checks[0].sha256 = sha(changed);
  const text = JSON.stringify(edited, null, 2);
  writeJson(path.join(store, 'acceptance-lock', 'main', 'v1', 'acceptance-lock.json'), text);
  indexed(store, (index) => {
    const file = index.artifacts.find((one) => one.type === 'acceptance-lock').versions[0].files[0];
    file.sha256 = sha(text);
    file.size = Buffer.byteLength(text);
  });
  // Build's early check, outside a run, reads that local store and passes.
  exitsWith(verify(store, work), 0);
  // Verify's check pulls the lock of version 1 again from the run API and refuses the edit.
  const result = verify(store, work, ['--version', '1'], qory);
  exitsWith(result, 1, /^ {2}The bytes of "checks\/corrected-reply\.check\.ts" differ/);
  assert.deepEqual(result.calls, ['artifact pull acceptance-lock',
    'artifact pull acceptance-lock --version 1']);
});

test('lock --verify in a run exits 3 when the pull fails, and needs the SHA-256 in index.json', () => {
  const { store, work } = inRun();
  const failed = verify(store, work, [], fakeQory({ run: true, store, pullStatus: 4 }));
  assert.equal(failed.status, 3, failed.out);
  assert.deepEqual(failed.lines.slice(0, 2),
    ['Run `qory artifact pull acceptance-lock`, then verify again.', '  The pull exited with 4.']);
  const bare = inRun((root) => stored(root, 1, LOCK, { files: [] }));
  const result = verify(bare.store, bare.work, [], bare.qory);
  assert.equal(result.status, 3, result.out);
  assert.equal(result.lines[0],
    'Pull acceptance-lock version 1 again: index.json has no SHA-256 of its acceptance-lock.json.');
});

// ---- The push check of acceptance-lock, with a cancelled run's lock -----------------------

// PLAN is a build plan whose targeted command, a space and the path of a check, is the command
// of that check in LOCK. Its one Files cell is the folder docs/, which a step manifest keeps
// when a locked file is at the top folder.
const PLAN = ['## Deliverables', '', '| Id | Change | Criteria | Files | Check |',
  '|---|---|---|---|---|', `| d-1 | Reply with the hours | ac-4 | \`docs/\` | ${CHECK_PATH} |`, '',
  '## Commands', '',
  '| Kind | Command | Test files | Result file | Result format | Rerun | Source |',
  '|---|---|---|---|---|---|---|',
  '| targeted | `npm test --` | `**` | `out/junit.xml` | junit | none | repository: `package.json` |',
  ''].join('\n');

// pushStore returns the folder that qory mounts for the push check of acceptance-lock: index.json
// of root, and of the lock, of the acceptance criteria and of the questions the newest version
// that no cancelled run wrote, and the approved version when it is another one, no withdrawal
// and no version of a cancelled run, and plan as version 1 of the build plan, or none when
// plan is null. With byNumber, it is the newest version by number, cancelled or not, as in the
// push store of an older qory, whose push folder holds the newest version by number.
function pushStore(root, byNumber = false, plan = PLAN) {
  const store = next('push');
  fs.mkdirSync(store);
  fs.copyFileSync(path.join(root, 'index.json'), path.join(store, 'index.json'));
  const index = readJson(path.join(root, 'index.json'));
  for (const type of ['acceptance-lock', 'acceptance-criteria', 'questions']) {
    const dir = path.join(root, type, 'main');
    if (!fs.existsSync(dir)) continue;
    const artifact = index.artifacts.find((one) => one.type === type);
    const skipped = new Set(byNumber || !artifact ? [] : artifact.versions
      .filter((one) => one.cancelled === true).map((one) => one.number));
    const numbers = fs.readdirSync(dir).map((name) => Number(/^v([0-9]+)$/.exec(name)[1]))
      .filter((number) => !skipped.has(number));
    if (!numbers.length) continue;
    const newest = `v${Math.max(...numbers)}`;
    const found = !byNumber && artifact && typeof artifact.approved_version === 'string'
      ? artifact.versions.find((one) => one.id === artifact.approved_version) : null;
    const served = found && found.cancelled !== true && found.withdrawn !== true
      ? `v${found.number}` : null;
    for (const folder of new Set([newest, served])) {
      if (folder === null || !fs.existsSync(path.join(dir, folder))) continue;
      fs.cpSync(path.join(dir, folder), path.join(store, type, 'main', folder),
        { recursive: true });
    }
  }
  if (plan !== null) writeJson(path.join(store, 'build-plan', 'main', 'v1', 'build-plan.md'), plan);
  return store;
}

// both runs the check and the push of doc on a new folder that make returns, the check in a
// working folder whose HEAD is C2, the commit of the locks. byNumber is the push store of
// pushStore.
function both(make, doc, byNumber = false) {
  const checkRoot = make();
  const file = path.join(checkRoot, 'acceptance-lock.json');
  writeJson(file, doc);
  const checked = call({ cwd: withLockCommit(working()), artifacts: [checkRoot] },
    ['check', 'acceptance-lock', file]);
  const files = next('files');
  writeJson(path.join(files, 'acceptance-lock.json'), doc);
  const pushed = call({ cwd: pushStore(make(), byNumber), artifacts: [] },
    ['push', 'acceptance-lock', path.join(files, 'acceptance-lock.json')]);
  return [checked, pushed];
}

// exits pairs the results of both, or of a check and a push, with the exit of each: check
// exits 0 with its findings, and the push check 1.
const exits = ([checked, pushedOne]) => [[checked, 0], [pushedOne, 1]];

// pushed runs the push check of doc on the push store of root with plan, and with the clone
// folder clone when it is set.
function pushed(doc, { root = artifacts(), plan = PLAN, clone = null } = {}) {
  const files = next('files');
  writeJson(path.join(files, 'acceptance-lock.json'), doc);
  return call({ cwd: pushStore(root, false, plan), artifacts: [] }, ['push', 'acceptance-lock',
    ...(clone ? ['--clone', clone] : []), path.join(files, 'acceptance-lock.json')]);
}

test('the push check passes the targeted command and the path, and fails another', () => {
  exitsWith(pushed(LOCK), 0);
  const doc = clone(LOCK);
  doc.checks[0].command = `npm test -- ${CHECK_PATH}; touch planted`;
  const foreign = pushed(doc);
  exitsWith(foreign, 1);
  assert.deepEqual(foreign.lines.slice(0, 2), ['Set the command of the check of ac-4 to the ' +
    'command on the next line, then lock again.', `  The command for "${CHECK_PATH}" is ` +
    `"npm test -- ${CHECK_PATH}", and acceptance-lock.json has ` +
    `"npm test -- ${CHECK_PATH}; touch planted".`]);
  // The lock pushed again, which the store already has, gets the same finding.
  const again = pushed(doc, { root: stored(artifacts(), 1, doc) });
  exitsWith(again, 1);
  assert.equal(again.lines[0], foreign.lines[0]);
  // A plan with another targeted command fails the command of LOCK.
  exitsWith(pushed(LOCK, { plan: PLAN.replace('`npm test --`', '`npx jest`') }), 1,
    /^ {2}The command for "checks\/corrected-reply\.check\.ts" is "npx jest checks\/corrected/);
});

test('the push check fails every lock with no build plan, or with no targeted command', () => {
  const none = pushed(LOCK, { plan: null });
  exitsWith(none, 1);
  assert.deepEqual(none.lines.slice(0, 2), ['Store the build plan before you push ' +
    'acceptance-lock.json.', '  The push check found no version of it.']);
  const empty = pushed(LOCK, { plan: PLAN.replace('`npm test --`', 'none') });
  exitsWith(empty, 1);
  assert.deepEqual(empty.lines.slice(0, 2), ['Set a targeted command in ## Commands of the build ' +
    'plan, then push it.', '  Build plan version 1 has none, so no check of acceptance-lock.json ' +
    'can run.']);
});

test('the push check finds a check of no targeted row, of two rows, or of a row with none', () => {
  // Catches: a check that the push takes with a command of no row of its path.
  const ROW = '| targeted | `npm test --` | `**` | `out/junit.xml` | junit | none | repository: ' +
    '`package.json` |';
  assert.ok(PLAN.includes(ROW));
  const finds = (rows, lines) => {
    const result = pushed(LOCK, { plan: PLAN.replace(ROW, rows.join('\n')) });
    exitsWith(result, 1);
    assert.deepEqual(result.lines.slice(0, 2), lines);
  };
  finds([ROW.replace('`**`', '`src/**`')], ['Add a targeted row whose Test files match the ' +
    'check of ac-4 to the build plan, then lock again.', '  No targeted row of build-plan ' +
    `version 1 matches ${CHECK_PATH}.`]);
  finds([ROW, ROW.replace('`npm test --`', '`npx jest`')], ['Change the Test files of the ' +
    'targeted rows so that one row matches the check of ac-4.', '  Rows 1 and 2 of build-plan ' +
    `version 1 match ${CHECK_PATH}.`]);
  finds([ROW.replace('`**`', '`src/**`'), '| targeted | none | `checks/**` | none | none | none | ' +
    'repository: `package.json` |'], ['Set a command in targeted row 2 of the build plan, then ' +
    `push it.`, `  The row of "${CHECK_PATH}" has none, so the check of ac-4 cannot run.`]);
});

test('with a clone, the push check fails a locked file that differs or is missing there', () => {
  const tree = next('clone');
  writeJson(path.join(tree, CHECK_PATH), CHECK_TEXT);
  exitsWith(pushed(LOCK, { clone: tree }), 0);
  writeJson(path.join(tree, CHECK_PATH), `${CHECK_TEXT}// weakened\n`);
  const changed = pushed(LOCK, { clone: tree });
  exitsWith(changed, 1);
  assert.deepEqual(changed.lines.slice(0, 2), [`Lock the checks again: "${CHECK_PATH}" ` +
    'differs in the pushed commit.', '  acceptance-lock.json has the sha256 ' +
    `${sha(CHECK_TEXT)}, and the file in the commit has ${sha(`${CHECK_TEXT}// weakened\n`)}.`]);
  fs.rmSync(path.join(tree, CHECK_PATH));
  const missing = pushed(LOCK, { clone: tree });
  exitsWith(missing, 1);
  assert.deepEqual(missing.lines.slice(0, 2), [`Commit "${CHECK_PATH}", then lock the checks ` +
    'again.', `  acceptance-lock.json locks "${CHECK_PATH}", and the pushed commit has no such ` +
    'file.']);
  // A file with repository is in the clone of that repository, at .qory/repositories/<path>:
  // it passes when it matches, and fails when it differs or when the folder is missing.
  writeJson(path.join(tree, CHECK_PATH), CHECK_TEXT);
  const further = clone(LOCK);
  further.checks.push({ ...LOCK.checks[0], path: 'lib/shared.js', repository: 'web',
    command: 'npm test -- lib/shared.js', sha256: sha('one\n') });
  const furtherFile = path.join(tree, '.qory/repositories/web/lib/shared.js');
  exitsWith(pushed(further, { clone: tree }), 1);
  assert.equal(pushed(further, { clone: tree }).lines[0], 'Commit ' +
    '".qory/repositories/web/lib/shared.js", then lock the checks again.');
  writeJson(furtherFile, 'one\n');
  exitsWith(pushed(further, { clone: tree }), 0);
  writeJson(furtherFile, 'two\n');
  const differs = pushed(further, { clone: tree });
  exitsWith(differs, 1);
  assert.equal(differs.lines[0], 'Lock the checks again: ".qory/repositories/web/lib/shared.js" ' +
    'differs in the pushed commit.');
  // Without a clone the push check reads no file, a clone that is no folder exits 3, and
  // --clone with no folder exits 2.
  exitsWith(pushed(LOCK), 0);
  exitsWith(pushed(LOCK, { clone: path.join(tree, 'none') }), 3);
  exitsWith(call({ cwd: pushStore(artifacts()), artifacts: [] },
    ['push', 'acceptance-lock', '--clone', '--inputs']), 2);
});

test('a path run targeted does not take is named first, in the push and the lock', () => {
  // A first - that the tool would read as an option.
  const odd = '-checks/reply.check.ts';
  const doc = clone(LOCK);
  doc.checks[0].path = odd;
  doc.checks[0].command = `npm test -- ${odd}`;
  const result = pushed(doc);
  exitsWith(result, 1);
  const rename = ['Rename the check of ac-4 to a path that does not start with -, then lock ' +
    'again.', `  The test tool reads ${odd} as an option.`];
  assert.deepEqual(result.lines.slice(0, 2), rename);
  // A path with [ ] or ; is fine: the command has it in quotes.
  for (const path_ of ['checks/[id]/reply.check.ts', 'checks/a;id']) {
    const other = clone(LOCK);
    other.checks[0].path = path_;
    other.checks[0].command = `npm test -- ${path_}`;
    const found = pushed(other);
    exitsWith(found, 1);
    assert.equal(found.lines[0], 'Set the command of the check of ac-4 to the command on the ' +
      'next line, then lock again.');
    assert.ok(found.lines[1].includes(`npm test -- '${path_}'`), found.out);
  }
  // lock exits 1 on such a path with the same finding, and leaves the draft as it is.
  const root = artifacts();
  const kept = clone(doc);
  kept.checks[0].command = 'kept by the draft';
  const file = path.join(root, 'acceptance-lock.json');
  writeJson(file, kept);
  const oddWork = working();
  writeJson(path.join(oddWork, odd), CHECK_TEXT);
  const stopped = call({ cwd: oddWork, artifacts: [root], env: fakeQory().env },
    ['lock', file]);
  exitsWith(stopped, 0);
  assert.deepEqual(stopped.lines, [...rename, 'Locked nothing: 1 finding on the draft.']);
  assert.equal(readJson(file).checks[0].command, 'kept by the draft');
  // For a row with no command, lock keeps the command of the draft; the push check then
  // finds the row.
  const bare = artifacts();
  writeJson(path.join(bare, 'build-plan', 'main', 'v1', 'build-plan.md'),
    PLAN.replace('| targeted | `npm test --` |', '| targeted | none |'));
  const draft = clone(LOCK);
  draft.checks[0].command = 'kept by the draft';
  const draftFile = path.join(bare, 'acceptance-lock.json');
  writeJson(draftFile, draft);
  call({ cwd: working(), artifacts: [bare], env: fakeQory().env }, ['lock', draftFile]);
  assert.equal(readJson(draftFile).checks[0].command, 'kept by the draft');
});

test('two long commands that differ at the end show where they differ', () => {
  const long = 'npx vitest run --reporter=verbose --config vitest.config.ts --pool forks';
  const plan = PLAN.replace('`npm test --`', `\`${long}\``);
  const doc = clone(LOCK);
  doc.checks[0].command = `${long} ${CHECK_PATH} --bail`;
  const result = pushed(doc, { plan });
  exitsWith(result, 1);
  assert.equal(result.lines[0], 'Set the command of the check of ac-4 to the command on the ' +
    'next line, then lock again.');
  // Both are longer than 80 characters and differ after the built command: each shows the 20
  // characters before that place and its end.
  const built = `${long} ${CHECK_PATH}`;
  const from = built.length - 20;
  assert.equal(result.lines[1], `  The command for "${CHECK_PATH}" is ` +
    `"...${built.slice(from)}", and acceptance-lock.json has ` +
    `"...${doc.checks[0].command.slice(from)}".`);
});

test('the push check finds a locked file that is a link or cannot be read in the clone', () => {
  const tree = next('clone');
  const target = path.join(next('elsewhere'), 'check.ts');
  writeJson(target, CHECK_TEXT);
  fs.mkdirSync(path.dirname(path.join(tree, CHECK_PATH)), { recursive: true });
  fs.symlinkSync(target, path.join(tree, CHECK_PATH));
  const unreadable = ['Ask a workspace member for help: a locked file in the pushed commit ' +
    'cannot be read.', `  "${CHECK_PATH}" cannot be read.`];
  // A link is read as no file: the push check follows none.
  const linked = pushed(LOCK, { clone: tree });
  exitsWith(linked, 1);
  assert.deepEqual(linked.lines.slice(0, 2), [`Replace the link in "${CHECK_PATH}" with the ` +
    'file it points to.', `  A locked path may contain no link, and "${CHECK_PATH}" has one.`]);
  // A file that cannot be read, in another clone.
  const shut = next('clone');
  writeJson(path.join(shut, CHECK_PATH), CHECK_TEXT);
  fs.chmodSync(path.join(shut, CHECK_PATH), 0o000);
  try {
    const closed = pushed(LOCK, { clone: shut });
    exitsWith(closed, 1);
    assert.deepEqual(closed.lines.slice(0, 2), unreadable);
  } finally {
    fs.chmodSync(path.join(shut, CHECK_PATH), 0o644);
  }
  // --inputs with --clone: the push check reads both.
  const inputs = path.join(next('run'), 'in', 'inputs.json');
  writeJson(inputs, { qory: { harness_extensions: {} } });
  const files = next('files');
  writeJson(path.join(files, 'acceptance-lock.json'), LOCK);
  const together = call({ cwd: pushStore(artifacts()), artifacts: [] }, ['push',
    'acceptance-lock', '--inputs', inputs, '--clone', shut, path.join(files,
      'acceptance-lock.json')]);
  exitsWith(together, 0);
  assert.match(together.lines.at(-1), /files in the clone/);
});

test('check with no --inputs in a run reads the plan of the artifact folder', () => {
  const vitest = PLAN.replace('`npm test --`', '`npx vitest run`');
  const old = clone(LOCK);
  const root = stored(artifacts(), 1, old);
  writeJson(path.join(root, 'build-plan', 'main', 'v1', 'build-plan.md'), vitest);
  const relock = clone(LOCK);
  relock.checks[0].command = `npx vitest run ${CHECK_PATH}`;
  relock.step_manifest = manifestFor(relock);
  const file = path.join(root, 'acceptance-lock.json');
  writeJson(file, relock);
  const inRun = fakeQory({ run: true });
  const result = call({ cwd: tmp, artifacts: [root], env: inRun.env },
    ['check', 'acceptance-lock', file]);
  exitsWith(result, 0);
  // A command that the artifact folder's plan does not build is the session's to fix: lock
  // writes each command from the plan, and no member is asked.
  relock.checks[0].command = `pnpm vitest ${CHECK_PATH}`;
  writeJson(file, relock);
  const other = call({ cwd: tmp, artifacts: [root], env: inRun.env },
    ['check', 'acceptance-lock', file]);
  exitsWith(other, 0);
  assert.equal(other.lines[0], 'Set the command of the check of ac-4 to the command on the ' +
    'next line, then lock again.');
});

// secondCheck returns the finding of a lock whose check of ac-4 differs from the check that
// acceptance-lock version lock has, when no cause of the run names ac-4: restore the check.
const secondCheck = (lock) => [
  `Restore check 1 of acceptance-lock.json as acceptance-lock version ${lock} has it.`,
  '  ac-4 did not change, and no cause of the run names it, so its checks keep their sha256, ' +
  'path, and failed_with or not_run.'];

// MANIFEST is the first line of a self-relock whose step manifest is not the one that lock
// records from the build plan.
const MANIFEST = 'Lock the draft again with checks.cjs lock: its step_manifest is not the one ' +
  'of the build plan.';

// keptRefused runs the check and the push of doc on make: the check refuses it with lines and
// the last line, and the push has no finding on the kept check.
// The push check does not hold kept checks: it cannot read the causes of the run, which are
// records of the session, so it lets a changed check of an unchanged criterion through
// (keptFiles of types/acceptance-lock.cjs). qory lets only a session of
// write-acceptance-checks push a lock (qory cmd/withheld.go:60-86), and there lock checks the
// draft first and needs its check review.
function keptRefused(make, doc, lines) {
  const [checked, pushedOne] = both(make, doc);
  assert.equal(checked.status, 0, checked.out);
  assert.deepEqual(checked.lines.slice(0, -1), lines, checked.out);
  assert.ok(!pushedOne.lines.some((line) => line.startsWith('Restore check')), pushedOne.out);
}

test('a second lock of the same approval relocks, and keeps the check of each unchanged criterion', () => {
  keptRefused(() => stored(artifacts(), 1, LOCK), SECOND, secondCheck(1));
  // The same lock again is the stored lock, not a second one.
  for (const result of both(() => stored(artifacts(), 1, LOCK), LOCK)) {
    assert.equal(result.status, 0, result.out);
  }
});

// planAs makes text build-plan version 1 of root, with its SHA-256 in index.json, and returns
// root.
function planAs(root, text) {
  writeJson(path.join(root, 'build-plan', 'main', 'v1', 'build-plan.md'), text);
  indexed(root, (index) => {
    const plan = index.artifacts.find((one) => one.type === 'build-plan');
    plan.versions.find((one) => one.number === 1).files = [{ filename: 'build-plan.md',
      sha256: sha(text) }];
  });
  return root;
}

// EXIT_RUNNER is a test tool that writes out/junit.xml, the Result file of PLAN, with one
// test, failed for a nonzero exit given as its first argument, and exits with it.
const EXIT_RUNNER = `const fs = require('node:fs');
const code = Number(process.argv[2]);
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync('out/junit.xml', '<testsuite tests="1" failures="' + (code ? 1 : 0) + '">' +
  '<testcase classname="c" name="t">' + (code ? '<failure message="m"/>' : '') +
  '</testcase></testsuite>');
process.exit(code);
`;

// exitRow returns PLAN with the targeted command `node exit-runner.js <code>`.
const exitRow = (code) => PLAN.replace('`npm test --`', `\`node exit-runner.js ${code}\``);

test('lock: a check that skips a test is red, also when the start commit skips it', () => {
  // Catches: a locked check that keeps its claim to pass while one of its tests never ran.
  const met = clone(LOCK);
  delete met.checks[0].failed_with;
  met.checks[0].already_met = true;
  const root = planAs(stored(artifacts(), 1, met), PLAN.replace('`npm test --`',
    '`node skip-runner.js`'));
  const work = working();
  fs.writeFileSync(path.join(work, 'skip-runner.js'), "const fs = require('node:fs');\n" +
    "fs.mkdirSync('out', { recursive: true });\nfs.writeFileSync('out/junit.xml', '<testsuite>" +
    '<testcase classname="c" name="t"/><testcase classname="c" name="u"><skipped/></testcase>' +
    "</testsuite>');\n");
  const git = (...args) => childProcess.execFileSync('git', ['-C', work, '-c', 'user.name=t', '-c',
    'user.email=t@example.com', ...args], { encoding: 'utf8' }).trim();
  git('add', '-A');
  git('commit', '-q', '-m', 'start');
  writeJson(path.join(root, '.reports', 'build-ledger.json'), { steps: [{ id: 'deliverable:d-1',
    pass: 1, kind: 'deliverable', workflow: 'implement-plan', inputs: 'a'.repeat(64),
    state: 'failed', base: git('rev-parse', 'HEAD'), attempts: [], replays: 0,
    started_at: '2026-11-15T10:00:00Z', ended_at: '2026-11-15T10:00:00Z' }], escalations: [] });
  const got = lock(root, work, clone(met));
  assert.equal(got.lines[0], 'Write the check of ac-4 again: its locked check did not pass with ' +
    'the build plan\'s new command.', got.out + got.err);
});

test('lock writes each command from the build plan; a lock new only in commands passes', () => {
  // Catches: a relock of a kept check whose row stays and whose command changed, stopped, or
  // stored with the old command, so the diff of the locks would not show the new command; a
  // kept failed_with of the old command locked with the new one; and a check that passes
  // with the new command locked.
  const vitest = exitRow(1);
  const root = planAs(stored(artifacts(), 1, LOCK), vitest);
  // The draft is lock version 1, as the session copies it when only the plan changed. lock
  // runs the check with the new command, as run targeted does, and it fails with 1.
  const work = working();
  fs.writeFileSync(path.join(work, 'exit-runner.js'), EXIT_RUNNER);
  const records = (folder) => fs.readdirSync(path.join(folder, '.reports', 'runs'))
    .filter((name) => name.endsWith('.json')).map((name) => readJson(path.join(folder,
      '.reports', 'runs', name)));
  // A lock new only in commands keeps each check, so it needs no check review.
  const result = lock(root, work, clone(LOCK), fakeQory(), false);
  exitsWith(result, 0);
  // A kept check with another observed line needs it: the line is what the member reads.
  // Catches: an observed line changed with no review.
  const reworded = clone(LOCK);
  reworded.checks[0].observed = 'The reply shows the old hours.';
  const unreviewed = lock(planAs(stored(artifacts(), 1, LOCK), vitest), work, reworded,
    fakeQory(), false);
  assert.equal(unreviewed.lines[0], REVIEW);
  assert.deepEqual(records(root).map((one) => [one.kind, one.paths, one.state, one.exit]),
    [['targeted', [CHECK_PATH], 'red', 1]]);
  // With a new command that passes, the check proves nothing, and lock writes nothing.
  const green = planAs(stored(artifacts(), 1, LOCK), exitRow(0));
  const passed = lock(green, work, clone(LOCK), runQory());
  exitsWith(passed, 0);
  // The writer writes the check again: the line names ac-4, and lock records ac-4 as a
  // cause of the run, which lets the change of its check through.
  assert.deepEqual(passed.lines.slice(0, 3), ['Write the check of ac-4 again: its locked ' +
    'check passed with the build plan\'s new command.', `  Path: "${CHECK_PATH}"`,
  `  Command: node exit-runner.js 0 ${CHECK_PATH}`]);
  assert.match(passed.lines[3],
    /^ {2}The output and the record are in \.reports\/runs\/, as \S+\.$/);
  assert.equal(passed.lines.at(-1), 'Locked nothing: 1 finding on the draft.');
  assert.deepEqual(readJson(path.join(green, 'acceptance-lock.json')), LOCK);
  const cause = path.join(green, '.reports', 'rewrites', 'run-1', '0', 'lock.json');
  assert.deepEqual(readJson(cause), ['ac-4']);
  // With a new command whose run ends on a signal, the check gives no result: the same
  // line.
  fs.writeFileSync(path.join(work, 'kill-runner.js'), "process.kill(process.pid, 'SIGKILL');\n");
  const killed = planAs(stored(artifacts(), 1, LOCK), PLAN.replace('`npm test --`',
    '`node kill-runner.js`'));
  const none = lock(killed, work, clone(LOCK));
  exitsWith(none, 0);
  assert.deepEqual(none.lines.slice(0, 3), ['Write the check of ac-4 again: its locked ' +
    'check gave no result with the build plan\'s new command.', `  Path: "${CHECK_PATH}"`,
  `  Command: node kill-runner.js ${CHECK_PATH}`]);
  // Catches: a run out of memory that counts as the expected failure, or that asks for a
  // failed_with of at least 1 when the command exits 0.
  const events = path.join(work, '..', 'memory-events');
  fs.writeFileSync(path.join(work, 'memory-runner.js'), 'require("node:fs").writeFileSync(' +
    `${JSON.stringify(events)}, 'oom_kill 1\\n');\nprocess.argv.splice(2, 0, ` +
    "process.argv[2]);\nrequire('./exit-runner.js');\n");
  for (const code of [1, 0]) {
    fs.writeFileSync(events, 'oom_kill 0\n');
    const short = planAs(stored(artifacts(), 1, LOCK), PLAN.replace('`npm test --`',
      `\`node memory-runner.js ${code}\``));
    const file = path.join(short, 'acceptance-lock.json');
    writeJson(file, LOCK);
    const lacking = call({ cwd: work, artifacts: [short], env: fakeQory().env,
      memoryEvents: events }, ['lock', file]);
    exitsWith(lacking, 0);
    assert.deepEqual(lacking.lines.slice(0, 3), none.lines.slice(0, 2).concat(
      `  Command: node memory-runner.js ${code} ${CHECK_PATH}`));
    assert.equal(lacking.lines.at(-1), 'Locked nothing: 1 finding on the draft.');
    assert.deepEqual([records(short).at(-1).exit, records(short).at(-1).oom_killed], [code, true]);
    assert.deepEqual(readJson(file), LOCK);
  }
  // With a new command that fails with 2, the lock takes failed_with 2.
  const other = planAs(stored(artifacts(), 1, LOCK), exitRow(2));
  const two = lock(other, work, clone(LOCK));
  exitsWith(two, 0);
  assert.equal(readJson(two.file).checks[0].failed_with, 2);
  const written = readJson(result.file);
  assert.equal(written.checks[0].command, `node exit-runner.js 1 ${CHECK_PATH}`);
  // The step manifest is built from the written command: lock fills the commands first.
  assert.deepEqual(written.step_manifest, manifestFor(written));
  const back = clone(written);
  back.checks[0].command = LOCK.checks[0].command;
  for (const member of ['build_plan', 'step_manifest']) delete back[member];
  const { build_plan: plan, step_manifest: manifest, ...rest } = LOCK;
  assert.deepEqual(back, rest);
  exitsWith(pushed(written, { root, plan: vitest }), 0);
  // A check whose command changed takes failed_with from its run with the new command; a lock
  // of the same criteria version that changes more than that, such as failed_with of a check
  // whose command stays, keeps the check, which the check of the draft holds and the push lets
  // through (keptRefused).
  const rerun = clone(written);
  rerun.checks[0].failed_with = 2;
  exitsWith(pushed(rerun, { root, plan: vitest }), 0);
  const kept = clone(LOCK);
  kept.checks[0].failed_with = 2;
  keptRefused(() => stored(artifacts(), 1, LOCK), kept, secondCheck(1));
  // In a run, lock reads the build plan of qory.start_artifacts only, not the one of the
  // artifact folder. The first lock of a work item shows it, as its check reads no command.
  const first = planAs(artifacts(), vitest);
  const file = path.join(first, 'acceptance-lock.json');
  writeJson(file, LOCK);
  // The run pulled the plan of start at its start, as its home copy of inputs.json says.
  const start = planAs(artifacts(), exitRow(4));
  const inRun = fakeQory({ run: true });
  const inputs = path.join(inRun.env.QORY_HARNESS_HOME, 'inputs.json');
  writeJson(inputs, { qory: { run_id: 'run-1', harness_extensions: {}, start_commits: [],
    start_artifacts: start } });
  const bare = call({ cwd: work, artifacts: [first], env: inRun.env }, ['lock', file]);
  exitsWith(bare, 3);
  assert.equal(bare.lines[0], 'Give --inputs $QORY_HARNESS_HOME/inputs.json to read the build ' +
    'plan the run started with.');
  assert.deepEqual(inRun.calls(), []);
  writeJson(file, LOCK);
  const pinned = call({ cwd: work, artifacts: [first], env: inRun.env },
    ['lock', file, '--inputs', inputs]);
  exitsWith(pinned, 0);
  assert.equal(readJson(file).checks[0].command, `node exit-runner.js 4 ${CHECK_PATH}`);
  // A relock in a run, whose newest lock is LOCK, while the plan of the artifact folder has
  // another targeted command than the one of qory.start_artifacts: the check of the draft
  // reads the plan that lock wrote the commands from, so lock passes and pushes.
  const relock = path.join(root, 'acceptance-lock.json');
  writeJson(relock, LOCK);
  // The stub runs the push check on a store whose plan is the one of the start artifacts.
  const checking = fakeQory({ run: true, checkIn: pushStore(root, false, exitRow(4)) });
  writeJson(path.join(checking.env.QORY_HARNESS_HOME, 'inputs.json'), readJson(inputs));
  const again = call({ cwd: work, artifacts: [root], env: checking.env },
    ['lock', relock, '--inputs', inputs]);
  exitsWith(again, 0);
  assert.equal(checking.calls().filter((one) => one.startsWith('artifact push')).length, 1);
  const relocked = readJson(relock);
  assert.equal(relocked.checks[0].command, `node exit-runner.js 4 ${CHECK_PATH}`);
  assert.equal(relocked.checks[0].failed_with, 4);
  // The push check judges the commands by the plan of the store: it passes when the store
  // has the plan of the start artifacts, and stops them when it has another.
  exitsWith(pushed(relocked, { root, plan: exitRow(4) }), 0);
  const stale = pushed(relocked, { root, plan: vitest });
  exitsWith(stale, 1);
  assert.deepEqual(stale.lines.slice(0, 2), ['Set the command of the check of ac-4 to the ' +
    'command on the next line, then lock again.', `  The command for "${CHECK_PATH}" is ` +
    `"node exit-runner.js 1 ${CHECK_PATH}", and acceptance-lock.json has ` +
    `"node exit-runner.js 4 ${CHECK_PATH}".`]);
});

test('lock stops on the setup when the run of a kept check whose command changed cannot start',
  () => {
  // Catches: a kept check whose run with the new command stopped before it ran, locked with
  // the failed_with of the old command or with no result.
  const root = stored(artifacts(), 1, LOCK);
  const work = working();
  fs.writeFileSync(path.join(work, 'exit-runner.js'), EXIT_RUNNER);
  // In a run, lock reads the plan of qory.start_artifacts, and run targeted the limits of
  // inputs.json: a limit above 60 minutes stops the run before the check runs.
  const start = planAs(artifacts(), exitRow(1));
  const inRun = fakeQory({ run: true });
  const inputs = path.join(inRun.env.QORY_HARNESS_HOME, 'inputs.json');
  writeJson(inputs, { qory: { run_id: 'run-1', harness_extensions: { 'software-factory': {
    command_limits_minutes: { targeted_checks: 90 } } }, start_commits: [],
  start_artifacts: start } });
  const file = path.join(root, 'acceptance-lock.json');
  writeJson(file, LOCK);
  const stopped = call({ cwd: work, artifacts: [root], env: inRun.env },
    ['lock', file, '--inputs', inputs]);
  exitsWith(stopped, 0);
  // A stop is a fault of the setup, which no writer fixes, and no cause of the run.
  assert.deepEqual(stopped.lines, ['Fix the setup of the run of the check of ac-4, then lock ' +
    'again.', `  "${CHECK_PATH}" did not run with the command of its targeted row.`,
  '  Set command_limits_minutes.targeted_checks in qory.yaml to at most 60.', '  It is 90.',
  'Locked nothing: 1 finding on the draft.']);
  assert.equal(fs.existsSync(path.join(root, '.reports', 'rewrites')), false);
  assert.deepEqual(readJson(file), LOCK);
  assert.deepEqual(inRun.calls(), []);
  assert.equal(fs.existsSync(path.join(root, '.reports', 'runs')), false);
});

test('a lock of a cancelled run counts for nothing: the next lock of the approval passes', () => {
  const make = () => stored(artifacts(), 1, LOCK, { cancelled: true });
  for (const result of both(make, SECOND)) assert.equal(result.status, 0, result.out);
  // The check needs no pull of the cancelled lock.
  const root = make();
  fs.rmSync(path.join(root, 'acceptance-lock'), { recursive: true });
  const file = path.join(root, 'acceptance-lock.json');
  writeJson(file, SECOND);
  assert.equal(call({ cwd: tmp, artifacts: [root] }, ['check', 'acceptance-lock', file]).status, 0);
});

test('a withdrawn lock still counts before a new lock: it opens no second lock', () => {
  // Version 1 locks criteria version 1, and version 2 withdraws the lock. A second lock of
  // the same approval keeps the checks of version 1, as without the withdrawal; the same lock
  // again passes.
  const make = () => withdrawn(stored(artifacts(), 1, LOCK), 2);
  keptRefused(make, SECOND, secondCheck(1));
  for (const result of both(make, LOCK)) assert.equal(result.status, 0, result.out);
  // qory mounts version 1, the lock before the withdrawal, in a push store. A push store that
  // still lacks it fails closed with the line for a member, for the same lock as for a second
  // one, and a check store without it gets the line to pull that version.
  for (const doc of [LOCK, SECOND]) {
    const store = pushStore(make());
    fs.rmSync(path.join(store, 'acceptance-lock'), { recursive: true });
    const files = next('files');
    writeJson(path.join(files, 'acceptance-lock.json'), doc);
    const pushed = call({ cwd: store, artifacts: [] },
      ['push', 'acceptance-lock', path.join(files, 'acceptance-lock.json')]);
    assert.equal(pushed.status, 3, pushed.out);
    assert.equal(pushed.lines[0], 'Report to a member: the push store lacks acceptance-lock ' +
      'version 1 from before the withdrawal.');
  }
  const bare = make();
  fs.rmSync(path.join(bare, 'acceptance-lock'), { recursive: true });
  const file = path.join(bare, 'acceptance-lock.json');
  writeJson(file, SECOND);
  const checked = call({ cwd: tmp, artifacts: [bare] }, ['check', 'acceptance-lock', file]);
  assert.equal(checked.status, 3, checked.out);
  assert.equal(checked.lines[0], 'Run `qory artifact pull acceptance-lock --version 1`, then ' +
    'check again.');
  // Version 3, a lock after the withdrawal, is the newest lock that counts.
  const again = () => stored(make(), 3, LOCK, { at: LATEST });
  keptRefused(again, SECOND, secondCheck(3));
});

test('a lock of a cancelled run does not hide the lock before it', () => {
  // Version 1 counts and locks criteria version 1; version 2, of a cancelled run, is the newest.
  // The check and a push whose store has version 1 read version 1, and agree.
  const make = () => stored(stored(artifacts(), 1, LOCK), 2, LOCK,
    { cancelled: true, at: LATER });
  keptRefused(make, SECOND, secondCheck(1));
  for (const result of both(make, LOCK)) assert.equal(result.status, 0, result.out);
  // A push store with only version 2 cannot show the criteria version of version 1, so the
  // push opens no lock by the approval, and cannot tell that the lock is version 1 again, nor
  // which checks differ from it: a fault for the person who runs Qory.
  const [, pushed] = both(make, SECOND, true);
  assert.equal(pushed.status, 1, pushed.out);
  assert.deepEqual(pushed.lines.slice(0, -1), ['Push again; if it fails again, tell the person ' +
    'who runs Qory.', '  Qory lacks acceptance-lock version 1, so the push cannot ' +
    'tell which checks are locked.']);
  // A push store by number that also has version 1 reads version 1, as the check does.
  const root = make();
  const store = pushStore(root, true);
  fs.cpSync(path.join(root, 'acceptance-lock', 'main', 'v1'),
    path.join(store, 'acceptance-lock', 'main', 'v1'), { recursive: true });
  const files = next('files');
  writeJson(path.join(files, 'acceptance-lock.json'), SECOND);
  const full = call({ cwd: store, artifacts: [] },
    ['push', 'acceptance-lock', path.join(files, 'acceptance-lock.json')]);
  assert.ok(!full.lines.some((line) => line.startsWith('Push again')), full.out);
  assert.ok(!full.lines.some((line) => line.startsWith('Restore check')), full.out);
});

test('lock pushes the next lock of the approval after a cancelled run\'s lock', () => {
  const root = stored(artifacts(), 1, LOCK, { cancelled: true });
  // The stub runs the push check of the type on the push store, as qory does.
  const result = lock(root, working(), { ...clone(DRAFT), checks: SECOND.checks.map((one) => {
    const copy = clone(one);
    delete copy.sha256;
    return copy;
  }) }, fakeQory({ checkIn: pushStore(root) }));
  exitsWith(result, 0);
  assert.equal(result.calls.length, 1);
  assert.equal(result.lines.at(-1), 'Locked 1 file in acceptance-lock: Stored acceptance-lock ' +
    'version 1.');
});

// ---- The versions that a cancelled run wrote, in the reads of every type -------------------

// library returns the library of the types of software-factory, as workflow-checks.cjs builds it.
function library() {
  const core = path.join(MODULES, 'core/skills/running-a-workflow/lib');
  const skill = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
  const { changeKindsOf, changeSecond } = require(path.join(core, 'registry.cjs')).LIBRARY;
  const lib = { schema: require(path.join(core, 'schema.cjs')),
    ...['base', 'context', 'markdown', 'plugin', 'run-id']
      .reduce((all, name) => ({ ...all, ...require(path.join(core, `${name}.cjs`)) }), {}),
    changeKindsOf, changeSecond };
  Object.assign(lib, require(path.join(skill, 'lib/documents.cjs'))(lib));
  const spec = require(path.join(skill, 'types/spec.cjs'))(lib);
  Object.assign(lib, { criteria: spec.criteria, criterionMap: spec.criterionMap });
  const scenarios = require(path.join(skill, 'types/demo-scenarios.cjs'))(lib);
  Object.assign(lib, { scenarios: scenarios.scenarios, stepRows: scenarios.stepRows });
  return Object.assign(lib, require(path.join(skill, 'lib/build.cjs'))(lib));
}

const LIB = library();
const contextOf = (root) => new LIB.Context(root, 'check', '/tmp');

test('a criteria version of a cancelled run is no newest version and no approval', () => {
  // Version 2 of a cancelled run is the newest version by number.
  const run = criteriaVersion(artifacts(), 2, { cancelled: true, at: LATER });
  assert.equal(contextOf(run).newest('acceptance-criteria', 'acceptance-criteria.json').number, 1);
  // A person's upload that no gate approved is no target, in a cancelled run or not.
  const person = criteriaVersion(artifacts(), 2, { cancelled: true, writer: PERSON, at: LATER });
  assert.equal(LIB.criteriaTarget(contextOf(person), 'the lock'), 1);
  assert.equal(LIB.criteriaTarget(contextOf(criteriaVersion(artifacts(), 2,
    { writer: PERSON, at: LATER })), 'the lock'), 1);
  // An approval of a version that a cancelled run wrote is no approval.
  const approved = criteriaVersion(artifacts(), 2, { cancelled: true });
  indexed(approved, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version =
      'av_acceptance-criteria2';
  });
  assert.equal(LIB.approvedNumber(contextOf(approved), 'acceptance-criteria'), null);
  assert.equal(LIB.criteriaTarget(contextOf(approved), 'the lock'), null);
  assert.deepEqual(LIB.countedOf(contextOf(run), 'acceptance-criteria')
    .map((one) => one.number), [1]);
});

test('approved reads the newest version with none approved, and with accepted the approved one alone', () => {
  const file = 'acceptance-criteria.json';
  const read = (root, options) => LIB.approved(contextOf(root), 'acceptance-criteria', file,
    options);
  const accepted = { accepted: true };
  const unapprove = (root) => {
    indexed(root, (index) => {
      index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version = null;
    });
    return root;
  };
  // Version 1 is approved, and a run stored version 2: both reads take version 1.
  const run = () => criteriaVersion(artifacts(), 2, { at: LATER });
  assert.equal(read(run()).number, 1);
  assert.equal(read(run(), accepted).number, 1);
  // No version is approved: the read of any type takes the newest, and with accepted none.
  assert.equal(read(unapprove(run())).number, 2);
  assert.equal(read(unapprove(run()), accepted), null);
  // The store lacks the approved version: the newest, and with accepted the pull.
  const lacking = () => {
    const root = run();
    fs.rmSync(path.join(root, 'acceptance-criteria', 'main', 'v1'), { recursive: true });
    return root;
  };
  assert.equal(read(lacking()).number, 2);
  assert.throws(() => read(lacking(), accepted), (error) => error instanceof LIB.Missing &&
    error.message === 'Run `qory artifact pull acceptance-criteria --version 1`, then check ' +
      'again.' && error.more[0] === 'The store lacks acceptance-criteria version 1, the ' +
      'approved version.');
  // Two contexts have no approved version to read, and read as without accepted:
  // a folder with no index.json reads its highest version folder, and end --offline the base
  // of the run, the newest version that no run of the view wrote.
  const bare = unapprove(run());
  fs.rmSync(path.join(bare, 'index.json'));
  assert.equal(read(bare, accepted).number, 2);
  const offline = (root) => LIB.approved(new LIB.Context(root, 'check', '/tmp', root,
    { runs: new Set(['run_other']), questions: null }), 'acceptance-criteria', file, accepted);
  assert.equal(offline(unapprove(run())).number, 2);
  assert.equal(offline(lacking()).number, 2);
});

test('acceptedScenarios in a run pulls the index and the approved scenarios version', () => {
  // Scenarios version 1 is approved, and version 2 is linked to the answer an_1 and not
  // served: only Qory Apiary counts a link, so the read takes version 1 and pulls no question,
  // lock or criteria.
  const file = (filename) => ({ files: [{ filename }] });
  const make = () => {
    const root = linkedRoot({ decision: 'an_1', fields: file('acceptance-criteria.json') });
    for (const number of [1, 2]) {
      listed(root, 'demo-scenarios', number, { at: LATEST, ...file('demo-scenarios.md'),
        ...(number === 2 ? { decision: 'an_1', decision_at: LATEST } : {}) });
      writeJson(path.join(root, 'demo-scenarios', 'main', `v${number}`, 'demo-scenarios.md'),
        `Version ${number}.`);
    }
    indexed(root, (index) => {
      index.artifacts.find((one) => one.type === 'demo-scenarios').approved_version =
        'av_demo-scenarios1';
    });
    return root;
  };
  const read = (root, skip = null) => {
    const calls = [];
    // The call is in a run by qory.run_id of the home, which runId of core reads.
    const lib = { ...LIB, artifactFolder: () => root, runId: () => 'run-1',
      lockReader: { pull: (io, type, number) => {
      const call = number === null ? type : `${type} ${number}`;
      calls.push(call);
      if (call === skip) throw new LIB.Missing(`The pull of ${call} failed.`);
      return root;
    } } };
    const { acceptedScenarios } = require(path.join(MODULES,
      'software-factory/skills/running-a-software-workflow/lib/demo-script.cjs'))(lib);
    const io = { env: {}, home: '/tmp' };
    return { calls, read: () => acceptedScenarios(io) };
  };
  const approved = read(make());
  assert.equal(approved.read().number, 1);
  assert.deepEqual(approved.calls, ['demo-scenarios', 'demo-scenarios 1']);
  // A pull that fails stops the read.
  for (const skip of approved.calls) {
    assert.throws(() => read(make(), skip).read(), { message: `The pull of ${skip} failed.` });
  }
});

test('a version of a named type that a cancelled run wrote is no newest version', () => {
  const root = artifacts();
  for (const number of [1, 2]) {
    writeJson(path.join(root, 'demo-script', 'scenario-1', `v${number}`, 'scenario-1.json'),
      { number });
  }
  indexed(root, (index) => {
    index.artifacts.push({ type: 'demo-script', name: 'scenario-1', stage_id: 'st_6ns22c4pav',
      approved_version: null, newest_version: 1, changed_after_approval: false,
      versions: [2, 1].map((number) => ({ id: `av_ds${number}`, number,
        writer: { kind: 'run', run_id: 'run_7c3k1' }, cancelled: number === 2,
        stage_id: 'st_6ns22c4pav', note: null, at: LOCKED, files: [], approvals: [] })) });
  });
  const context = contextOf(root);
  assert.equal(LIB.newestNamed(context, 'demo-script', 'scenario-1', 'scenario-1.json').number, 1);
  // Context.newest reads the one name of a type with no main the same way.
  assert.equal(context.newest('demo-script', 'scenario-1.json').number, 1);
});

// ---- lock --verify: the version, the second pull and the stored lock -----------------------

// NEWER is a lock of criteria version 2, which a member approves before it counts.
const NEWER = { ...LOCK, criteria: { ...LOCK.criteria, version: 2 } };
// RELOCKER is the writer of a lock that a run of write-acceptance-checks pushed.
const RELOCKER = { kind: 'run', run_id: 'run_7c3k1', workflow: 'write-acceptance-checks' };

test('lock --verify refuses a --version older than the newest lock that counts', () => {
  const root = stored(stored(artifacts(), 1, LOCK), 2, NEWER, { at: LATER });
  const result = verify(root, working(), ['--version', '1']);
  assert.equal(result.status, 3, result.out);
  assert.deepEqual(result.lines.slice(0, 2),
    ['Pass --version 2 once acceptance-lock version 2 is approved.', '  Version 1 is older.']);
  exitsWith(verify(root, working(), ['--version', '2']), 0);
});

test('lock --verify takes a newer lock of the same criteria version with no approval', () => {
  // Catches: a lock that the run of write-acceptance-checks made again by itself, of the
  // criteria version of the approved lock, that Verify sends to a member, and one of another
  // criteria version, with a stored file of another SHA-256, or of another writer, that it
  // takes.
  const again = { ...LOCK, start_commit: C1 };
  const root = stored(stored(artifacts(), 1, LOCK), 2, again, { at: LATER, writer: RELOCKER });
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-lock').approved_version =
      'av_acceptance-lock1';
  });
  const older = verify(root, working(), ['--version', '1']);
  exitsWith(older, 0);
  assert.equal(older.lines.at(-1), 'Verified acceptance-lock version 2: 1 locked file, ' +
    '0 findings.');
  const newest = verify(root, working(), ['--version', '2']);
  exitsWith(newest, 0);
  assert.equal(newest.lines.at(-1), older.lines.at(-1));
  // A third lock of criteria version 2 still needs its approval.
  stored(root, 3, NEWER, { at: LATEST, writer: RELOCKER });
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-lock').approved_version =
      'av_acceptance-lock1';
  });
  const other = verify(root, working(), ['--version', '1']);
  exitsWith(other, 3);
  assert.deepEqual(other.lines.slice(0, 2),
    ['Pass --version 3 once acceptance-lock version 3 is approved.', '  Version 1 is older.']);
  const unapproved = verify(root, working(), ['--version', '3']);
  exitsWith(unapproved, 3);
  assert.deepEqual(unapproved.lines.slice(0, 2),
    [PASS_VERSION, '  Version 1 is the approved one, not 3.']);
  // A stored lock whose file has another SHA-256 than index.json lists locks nothing.
  const broken = stored(stored(artifacts(), 1, LOCK), 2, again, { at: LATER, writer: RELOCKER });
  indexed(broken, (index) => {
    const lock = index.artifacts.find((one) => one.type === 'acceptance-lock');
    lock.approved_version = 'av_acceptance-lock1';
    lock.versions.find((one) => one.number === 2).files[0].sha256 = 'f'.repeat(64);
  });
  const differs = verify(broken, working(), ['--version', '1']);
  exitsWith(differs, 3);
  assert.equal(differs.lines[0], 'Pass --version 2 once acceptance-lock version 2 is approved.');
  // A lock of the same criteria version that a person stored, or that a run of another
  // workflow or with no workflow wrote, is no lock that the run made again: qory runs none.
  for (const writer of [PERSON, { kind: 'run', run_id: 'run_7c3k1' },
    { ...RELOCKER, workflow: 'implement-plan' }]) {
    const by = stored(stored(artifacts(), 1, LOCK), 2, again, { at: LATER, writer });
    indexed(by, (index) => {
      index.artifacts.find((one) => one.type === 'acceptance-lock').approved_version =
        'av_acceptance-lock1';
    });
    const refused = verify(by, working(), ['--version', '1']);
    exitsWith(refused, 3);
    assert.equal(refused.lines[0], 'Pass --version 2 once acceptance-lock version 2 is approved.',
      JSON.stringify(writer));
  }
});

test('lock --verify reads the lock of a criteria version that a record links as any new ' +
  'lock', () => {
  // A run changed a criterion and recorded it: Qory Apiary serves criteria version 2 as the
  // approved one, and the run locked its checks again. That lock is of another criteria
  // version than the approved lock, so it counts once the gate of Build approves it, as the
  // lock after a member's change of a criterion does.
  const root = criteriaVersion(stored(stored(artifacts(), 1, LOCK), 2, NEWER,
    { at: LATER, writer: RELOCKER }), 2, { at: LATER });
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version =
      'av_acceptance-criteria2';
    index.artifacts.find((one) => one.type === 'acceptance-lock').approved_version =
      'av_acceptance-lock1';
  });
  const before = verify(root, working(), ['--version', '1']);
  exitsWith(before, 3);
  assert.deepEqual(before.lines.slice(0, 2),
    ['Pass --version 2 once acceptance-lock version 2 is approved.', '  Version 1 is older.']);
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-lock').approved_version =
      'av_acceptance-lock2';
  });
  const after = verify(root, working(), ['--version', '2']);
  exitsWith(after, 0);
  assert.equal(after.lines.at(-1), 'Verified acceptance-lock version 2: 1 locked file, ' +
    '0 findings.');
});

test('the workflow whose lock counts with no approval is the one that the stack names', () => {
  // Catches: a stack whose pushed_by names another workflow than the constant of relocks, so
  // that qory runs a lock that lock --verify sends to a member.
  const stack = fs.readFileSync(path.join(__dirname, '..', 'stacks', 'software',
    'qory-stack.yaml'), 'utf8');
  const named = [...stack.matchAll(
    /before_session: \{artifact: acceptance-lock,[^}]*\},\s*pushed_by: ([a-z0-9-]+)\}/g)]
    .map((one) => one[1]);
  assert.ok(named.length > 0, 'no before_session of acceptance-lock in the stack');
  const type = fs.readFileSync(path.join(__dirname, '..', 'modules', 'software-factory',
    'skills', 'running-a-software-workflow', 'types', 'acceptance-lock.cjs'), 'utf8');
  const constant = /^const PUSHED_BY = '([a-z0-9-]+)';$/m.exec(type);
  assert.ok(constant, 'no PUSHED_BY');
  assert.deepEqual([...new Set(named)], [constant[1]]);
  assert.equal(RELOCKER.workflow, constant[1]);
});

test('lock --verify refuses a --version that is not the approved one', () => {
  const root = stored(stored(artifacts(), 1, LOCK), 2, NEWER, { at: LATER });
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-lock').approved_version = null;
  });
  const none = verify(root, working(), ['--version', '2']);
  assert.equal(none.status, 3, none.out);
  assert.deepEqual(none.lines.slice(0, 2), [PASS_VERSION, '  acceptance-lock has no approved ' +
    'version.']);
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-lock').approved_version =
      'av_acceptance-lock1';
  });
  const other = verify(root, working(), ['--version', '2']);
  assert.equal(other.status, 3, other.out);
  assert.deepEqual(other.lines.slice(0, 2),
    [PASS_VERSION, '  Version 1 is the approved one, not 2.']);
});

test('lock --verify in a run exits 3 when the version changes during the second pull', () => {
  const changed = 'Verify the lock again: acceptance-lock version 1 changed in index.json during ' +
    'the pull.';
  const cases = {
    cancelled: (index, lock) => {
      lock.versions[0].cancelled = true;
      lock.newest_version = null;
    },
    'another id': (index, lock) => {
      lock.versions[0].id = 'av_other';
      lock.approved_version = 'av_other';
    },
    removed: (index) => { index.artifacts = index.artifacts.filter((one) =>
      one.type !== 'acceptance-lock'); },
  };
  for (const [name, change] of Object.entries(cases)) {
    const { server, store, work } = inRun();
    const later = next('later');
    fs.cpSync(server, later, { recursive: true });
    indexed(later, (index) => change(index, index.artifacts.find((one) =>
      one.type === 'acceptance-lock')));
    const result = verify(store, work, [], fakeQory({ run: true, server, store, later }));
    assert.equal(result.status, 3, `${name}: ${result.out}`);
    assert.equal(result.lines[0], changed, name);
  }
  // With no index.json after the second pull, the version changed too.
  const { server, store, work } = inRun();
  const later = next('later');
  fs.mkdirSync(later);
  const qory = fakeQory({ run: true, server, store, later });
  // The second pull removes index.json from the store.
  const bin = qory.env.PATH.split(path.delimiter)[0];
  const script = fs.readFileSync(path.join(bin, 'qory'), 'utf8');
  fs.writeFileSync(path.join(bin, 'qory'), script.replace(`cp -R '${later}/.' '${store}/'`,
    `rm '${store}/index.json'`));
  const gone = verify(store, work, [], qory);
  assert.equal(gone.status, 3, gone.out);
  assert.equal(gone.lines[0], changed);
});

test('lock --verify in a run exits 3 when the pull prints no folder', () => {
  const { server, store, work } = inRun();
  const result = verify(store, work, [], fakeQory({ run: true, server, store,
    printed: 'store' }));
  assert.equal(result.status, 3, result.out);
  assert.deepEqual(result.lines.slice(0, 2),
    ['Run `qory artifact pull acceptance-lock`, then verify again.', '  The pull printed no folder.']);
});

test('lock --verify exits 3 when the store has no lock file or a link in its place', () => {
  const missing = stored(artifacts(), 1, LOCK);
  const file = path.join(missing, 'acceptance-lock', 'main', 'v1', 'acceptance-lock.json');
  fs.rmSync(file);
  const line = 'Run `qory artifact pull acceptance-lock --version 1`, then verify again.';
  const result = verify(missing, working());
  assert.equal(result.status, 3, result.out);
  assert.deepEqual(result.lines.slice(0, 2), [line, '  The store lacks version 1.']);
  // A link to a copy with the stored bytes is still a link.
  const linked = stored(artifacts(), 1, LOCK);
  const target = path.join(linked, 'acceptance-lock', 'main', 'v1', 'acceptance-lock.json');
  fs.renameSync(target, path.join(linked, 'copy.json'));
  fs.symlinkSync(path.join(linked, 'copy.json'), target);
  const link = verify(linked, working());
  assert.equal(link.status, 3, link.out);
  assert.equal(link.lines[0], line);
});

test('lock --verify refuses a stored lock whose listed file has no SHA-256', () => {
  // The schema refuses each of them, so the lock counts as no lock.
  for (const sha256 of [undefined, 'f'.repeat(63), 'F'.repeat(64), `${'a'.repeat(64)}\n`]) {
    const doc = clone(LOCK);
    if (sha256 === undefined) delete doc.checks[0].sha256;
    else doc.checks[0].sha256 = sha256;
    unfit(verify(stored(artifacts(), 1, doc), working()), String(sha256));
  }
});

// ---- A store that lacks the newest version that counts ------------------------------------

const SAMPLES = require('./testdata/build-verify-samples.json');

// staleStore returns the push store of an older qory, whose push folder holds the newest
// version by number, for type and name: index.json lists version 1, which counts, and
// version 2 of a cancelled run, and the store has only version 2, with file and text.
function staleStore(type, name, file, text) {
  const root = artifacts();
  indexed(root, (index) => {
    index.artifacts = index.artifacts.filter((one) => one.type !== type);
    index.artifacts.push({ type, name, stage_id: 'st_6ns22c4pav', approved_version: null,
      newest_version: 1, changed_after_approval: false,
      versions: [2, 1].map((number) => ({ id: `av_${type}${number}`, number,
        writer: { kind: 'run', run_id: 'run_7c3k1' }, cancelled: number === 2,
        stage_id: 'st_6ns22c4pav', note: null, at: LOCKED, files: [], approvals: [] })) });
  });
  fs.rmSync(path.join(root, type), { recursive: true, force: true });
  writeJson(path.join(root, type, name, 'v2', file), text);
  return root;
}

test('every type family exits 3 when the store lacks the newest version that counts', () => {
  const data = (file) => fs.readFileSync(path.join(TESTDATA, file), 'utf8');
  const sample = (type) => JSON.stringify(SAMPLES[type].valid[0].doc);
  const evidence = SAMPLES['demo-evidence'].valid[0].doc;
  const scenario = `${evidence.scenario}.json`;
  // Each case: the pushed type, its draft and text, and the type, name, file and text of the
  // version 2 in the store.
  const same = (type, file) => [type, file, data(file), type, 'main', file, data(file)];
  const cases = [
    // The types of core.
    same('questions', 'questions.json'),
    // The review comments check reads no older review comments, only the questions.
    ['review-comments', 'review-comments.json', data('review-comments.json'), 'questions',
      'main', 'questions.json', data('questions.json')],
    // The documents of software-factory.
    same('acceptance-criteria', 'acceptance-criteria.json'),
    same('demo-scenarios', 'demo-scenarios.md'),
    // The types of Build and Verify, and a type of several names.
    ['build-ledger', 'build-ledger.json', sample('build-ledger'), 'build-ledger', 'main',
      'build-ledger.json', sample('build-ledger')],
    ['demo-evidence', scenario, JSON.stringify(evidence), 'demo-script', evidence.scenario,
      scenario, sample('demo-script')],
  ];
  for (const [pushed, draft, text, type, name, file, storedText] of cases) {
    const store = staleStore(type, name, file, storedText);
    const files = next('files');
    writeJson(path.join(files, draft), text);
    const result = call({ cwd: store, artifacts: [] }, ['push', pushed, path.join(files, draft)]);
    assert.equal(result.status, 3, `${pushed}: ${result.out}${result.err}`);
    assert.deepEqual(result.lines.slice(0, 2), [`Run \`qory artifact pull ${type} --version 1\`, ` +
      'then check again.', `  The store lacks ${type} version 1, the newest version that counts.`],
    pushed);
  }
});

test('a lock of a criteria version that a cancelled run wrote gets the fix to the target', () => {
  // A person's version 2 in a cancelled run is no upload, so the target stays version 1.
  const make = () => criteriaVersion(artifacts(), 2, { cancelled: true, writer: PERSON,
    at: LATER });
  const doc = clone(LOCK);
  doc.criteria.version = 2;
  for (const [result, status] of exits(both(make, doc))) {
    assert.equal(result.status, status, result.out);
    assert.deepEqual(result.lines.slice(0, -1), [
      'Set /criteria/version of acceptance-lock.json to 1.',
      '  Version 1 is the approved version of the acceptance criteria.',
      '  A cancelled run wrote version 2.',
    ]);
  }
});

// ---- A removed criterion in the lock check ------------------------------------------------

// REMOVED_TESTS is criteria version 1 with ac-2 planned as Tests and then removed, with a
// reason, next to ac-4, which is planned as Tests.
const REMOVED_TESTS = (() => {
  const doc = readJson(path.join(TESTDATA, 'acceptance-criteria.json'));
  doc.criteria[1].check = 'Tests';
  doc.criteria[1].removed = { reason: 'The hours no longer differ at weekends.' };
  return doc;
})();

test('a removed criterion planned as Tests needs no check, and a check of it is refused', () => {
  const make = () => {
    const root = artifacts();
    writeJson(path.join(root, 'acceptance-criteria', 'main', 'v1', 'acceptance-criteria.json'),
      REMOVED_TESTS);
    return root;
  };
  // A lock with no check for ac-2 passes, with a hash record of the live criteria only.
  const fitted = clone(LOCK);
  fitted.criteria.sha256 = hashesOf(REMOVED_TESTS);
  for (const result of both(make, fitted)) assert.equal(result.status, 0, result.out);
  // A lock with a check for ac-2 is refused: a removed criterion is no criterion planned as Tests.
  const planned = clone(fitted);
  planned.checks.push({ ...LOCK.checks[0], criterion: 'ac-2' });
  for (const [result, status] of exits(both(make, planned))) {
    assert.equal(result.status, status, result.out);
    assert.equal(result.lines[0], 'Set the criterion of check 2 of acceptance-lock.json to a ' +
      'criterion planned as Tests.');
    assert.equal(result.lines[1], '  Criteria version 1 does not plan ac-2 as Tests.');
  }
});

// ---- The ids that two criteria files add, change, remove and keep --------------------------

// criteriaText returns an acceptance-criteria.json with entries, each [id, text, check, removed].
const criteriaText = (entries) => JSON.stringify({ summary: 'S.',
  criteria: entries.map(([id, text, check, removed]) => ({ id, text, check,
    ...(removed ? { removed: { reason: 'No longer needed.' } } : {}) })) });

test('criteriaDiff lists the added, changed, removed and unchanged ids', () => {
  const before = criteriaText([
    ['ac-1', 'One.', 'Tests'], ['ac-2', 'Two.', 'Tests'], ['ac-3', 'Three.', 'Demo: Three'],
    ['ac-4', 'Four.', 'Tests'], ['ac-5', 'Five.', 'Tests', true], ['ac-6', 'Six.', 'Tests'],
  ]);
  const after = criteriaText([
    ['ac-1', 'One.', 'Tests'], ['ac-2', 'Two, changed.', 'Tests'],
    ['ac-3', 'Three.', 'Tests'], ['ac-4', 'Four.', 'Tests', true],
    ['ac-5', 'Five.', 'Tests', true], ['ac-7', 'Seven.', 'Tests'],
  ]);
  assert.deepEqual(LIB.criteriaDiff(before, after), {
    added: ['ac-7'], changed: ['ac-2', 'ac-3'], removed: ['ac-4', 'ac-6'], unchanged: ['ac-1'],
  });
});

test('criteriaDiff of equal files has only unchanged ids, in the order of the file', () => {
  const text = criteriaText([['ac-2', 'Two.', 'Tests'], ['ac-1', 'One.', 'Tests'],
    ['ac-3', 'Three.', 'Tests', true]]);
  assert.deepEqual(LIB.criteriaDiff(text, text),
    { added: [], changed: [], removed: [], unchanged: ['ac-2', 'ac-1'] });
  // A file that differs only in its summary and in its spacing has the same ids.
  const spaced = JSON.stringify(JSON.parse(text), null, 2).replace('"S."', '"Another summary."');
  assert.deepEqual(LIB.criteriaDiff(text, spaced), LIB.criteriaDiff(text, text));
});

test('criteriaDiff counts the criteria of an empty file as added, or as removed', () => {
  const text = criteriaText([['ac-1', 'One.', 'Tests'], ['ac-2', 'Two.', 'Tests']]);
  const empty = criteriaText([]);
  assert.deepEqual(LIB.criteriaDiff(empty, text),
    { added: ['ac-1', 'ac-2'], changed: [], removed: [], unchanged: [] });
  assert.deepEqual(LIB.criteriaDiff(text, empty),
    { added: [], changed: [], removed: ['ac-1', 'ac-2'], unchanged: [] });
});

test('criteriaDiff counts an id removed before and live after as added', () => {
  const before = criteriaText([['ac-1', 'One.', 'Tests', true], ['ac-2', 'Two.', 'Tests']]);
  const after = criteriaText([['ac-1', 'One.', 'Tests'], ['ac-2', 'Two.', 'Tests']]);
  assert.deepEqual(LIB.criteriaDiff(before, after),
    { added: ['ac-1'], changed: [], removed: [], unchanged: ['ac-2'] });
});

test('criteriaDiff of a text that is no JSON has no criteria', () => {
  const text = criteriaText([['ac-1', 'One.', 'Tests'], ['ac-2', 'Two.', 'Tests']]);
  assert.deepEqual(LIB.criteriaDiff('{', text),
    { added: ['ac-1', 'ac-2'], changed: [], removed: [], unchanged: [] });
  assert.deepEqual(LIB.criteriaDiff(text, '{'),
    { added: [], changed: [], removed: ['ac-1', 'ac-2'], unchanged: [] });
});

test('criteriaDiff leaves a criterion live when removed is not an object', () => {
  const entry = (removed) => JSON.stringify({ criteria: [{ id: 'ac-1', text: 'One.',
    check: 'Tests', removed }] });
  assert.deepEqual(LIB.criteriaDiff(entry(true), entry(true)),
    { added: [], changed: [], removed: [], unchanged: ['ac-1'] });
  assert.deepEqual(LIB.criteriaDiff(entry(true), entry({ reason: 'Gone.' })),
    { added: [], changed: [], removed: ['ac-1'], unchanged: [] });
});

test('criteriaDiff lists a duplicate id once and skips an entry with no id', () => {
  const doubled = JSON.stringify({ criteria: [
    { id: 'ac-1', text: 'One.', check: 'Tests' }, { text: 'No id.', check: 'Tests' },
    { id: 'ac-1', text: 'One, again.', check: 'Tests' }, { id: 7, text: 'Bad id.', check: 'Tests' },
  ] });
  const text = criteriaText([['ac-1', 'One.', 'Tests']]);
  assert.deepEqual(LIB.criteriaDiff(text, doubled),
    { added: [], changed: ['ac-1'], removed: [], unchanged: [] });
  assert.deepEqual(LIB.criteriaDiff(doubled, doubled),
    { added: [], changed: [], removed: [], unchanged: ['ac-1'] });
  assert.deepEqual(LIB.criteriaDiff(criteriaText([]), doubled),
    { added: ['ac-1'], changed: [], removed: [], unchanged: [] });
});

// ---- A criteria version that a note links ------------------------------------------------

const AFTER_ALL = '2026-11-15T13:00:00Z';
const BEFORE_ALL = '2026-11-15T08:00:00Z';

// The text of ac-4 in a criteria version that changes it.
const REWORDED = (doc) => {
  doc.criteria.find((one) => one.id === 'ac-4').text = 'Each customer gets a corrected reply ' +
    'within one day.';
};

// docFor returns the lock of criteria version number: LOCK, with the hash of ac-4 as the
// criteria of edit, a change of the testdata criteria, list it. docFor(1) is the lock of the
// testdata criteria.
function docFor(number, edit = null) {
  const doc = clone(LOCK);
  doc.criteria.version = number;
  const criteria = readJson(path.join(TESTDATA, 'acceptance-criteria.json'));
  if (edit) edit(criteria);
  const found = criteria.criteria.find((one) => one.id === 'ac-4');
  doc.checks[0].criterion_sha256 = found && !found.removed ? criterionHash(found) : undefined;
  doc.criteria.sha256 = hashesOf(criteria);
  return doc;
}

// linkedRoot returns a folder with acceptance-lock version 1 at lockAt, which locks criteria
// version 1, and criteria version 2, which a run stored at LATER, linked to the note `decision`
// of the time decisionAt, and changed by edit. A member left out of fields is left out.
function linkedRoot({ decision = 'gd_1', decisionAt = LATEST, lockAt = LOCKED, edit = null,
  fields = {} } = {}) {
  const root = stored(artifacts(), 1, docFor(1), { at: lockAt });
  return criteriaVersion(root, 2, { at: LATER,
    ...(decision === null ? {} : { decision }),
    ...(decisionAt === null ? {} : { decision_at: decisionAt }), ...fields }, edit);
}

// refused asserts that the check and the push of doc, on the folders that make returns, exit
// with 1 and print the line to set the target, the sentence on the target, then the reason
// third, and ask no question: the lock runs on the version that counts. With member, the
// number of the target, no lock of the target opens, and the line is for a member.
function refused(make, doc, third, member = false) {
  for (const [result, status] of exits(both(make, doc))) {
    assert.equal(result.status, status, result.out);
    const lines = result.lines.slice(0, -1);
    if (member) {
      // No lock of the target opens: the line is for a member, with the reason second.
      assert.deepEqual(lines, [`Report to a member: no lock opens for criteria version ${member}.`,
        `  ${third[0].toUpperCase()}${third.slice(1)}`], result.out);
      continue;
    }
    assert.match(lines[0], /^Set \/criteria\/version of acceptance-lock\.json to [0-9]+\.$/,
      result.out);
    assert.match(lines[1], /^ {2}Version [0-9]+ is the approved version of the acceptance criteria\.$/,
      result.out);
    assert.deepEqual(lines.slice(2), [`  ${third[0].toUpperCase()}${third.slice(1)}`],
      result.out);
  }
}

// answerPasses asserts that the check and the push of doc pass.
function answerPasses(make, doc) {
  for (const result of both(make, doc)) assert.equal(result.status, 0, result.out);
}

test('a version that a record links opens a lock, and a run version with no link does not', () => {
  // Qory Apiary serves the criteria version that a record of a change links as
  // approved_version: a version of a run with no decision and no approval.
  const make = (served) => () => {
    const root = linkedRoot({ decision: null, decisionAt: null, edit: REWORDED });
    if (served) {
      indexed(root, (index) => {
        index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version =
          'av_acceptance-criteria2';
      });
    }
    return root;
  };
  answerPasses(make(true), docFor(2, REWORDED));
  // The lock of the version before it no longer passes: the linked version is the target.
  for (const [result, status] of exits(both(make(true), docFor(1)))) {
    assert.equal(result.status, status, result.out);
    assert.doesNotMatch(result.out, /Ask a question about the newer criteria/);
  }
  // With no record, the approved version stays version 1, and no lock opens for version 2.
  refused(make(false), docFor(2, REWORDED), 'Version 2 is not approved.');
  // The version counts only through the record: with none, the target stays version 1.
  const target = (root) => LIB.criteriaTarget(contextOf(root), 'the lock');
  assert.equal(target(make(true)()), 2);
  assert.equal(target(make(false)()), 1);
});

test('a version linked to a note not later than the lock, which is served as approved, ' +
  'opens a lock, also made again', () => {
  // Criteria version 2 is above the approval of version 1 and linked to a note that is not
  // later than lock 1. Qory Apiary serves it as approved_version, so Build uses it and asks
  // nothing: before the first lock of version 2, and when that lock is made again.
  const make = ({ again = false } = {}) => () => {
    const root = linkedRoot({ decisionAt: BEFORE_ALL, edit: REWORDED });
    if (again) stored(root, 2, docFor(2, REWORDED), { at: LATEST });
    return root;
  };
  const target = (root) => LIB.criteriaTarget(contextOf(root), 'the lock');
  for (const again of [false, true]) {
    answerPasses(make({ again }), docFor(2, REWORDED));
    assert.equal(target(make({ again })()), 2);
    // The lock of the version before it is no lock of the target, and asks nothing either.
    for (const [result, status] of exits(both(make({ again }), docFor(1)))) {
      assert.equal(result.status, status, result.out);
      assert.doesNotMatch(result.out, /Ask a question/);
    }
  }
  // A version with no link is not served, and is no target.
  const unlinked = () => linkedRoot({ decision: null, decisionAt: null, edit: REWORDED });
  assert.equal(target(unlinked()), 1);
  refused(unlinked, docFor(2, REWORDED), 'Version 2 is not approved.');
});

test('the version that restores the approved words after an undo opens a lock', () => {
  // Run r recorded its change of ac-4 in questions version 1, wrote criteria version 2 with
  // it, and locked it. A member then picked the undo, and a run stored version 3, linked to
  // that answer, which Qory Apiary serves as the approved version. edit is the change of
  // version 3 from the words of version 1, and answer replaces members of the answer.
  const run = { writer: { kind: 'run', run_id: 'run_r' } };
  const at3 = '2026-11-15T14:00:00Z';
  const what = 'AC-4 now says "within one day", not "that lists the new hours".';
  const why = 'The reply goes out once a day.';
  const record = { id: 'q1', question: 'What changed for AC-4, "Each customer"?',
    about: { type: 'acceptance-criteria', name: 'main', item: 'ac-4' },
    options: [{ title: what, explanation: why },
      { title: 'Undo this change', explanation: 'Sends this back to be redone.' }],
    state: 'decided', asked: { run: 4, at: LOCKED },
    decision: { option: what, reason: why, changed: 'criterion', run: 4, at: LOCKED } };
  const make = (edit = null, answer = {}, served = 3, link = {}) => () => {
    const root = stored(artifacts(), 1, docFor(1), { at: LOCKED });
    // A person approved version 1: the undo takes as its base only such a version, or one
    // that Qory Apiary served.
    indexed(root, (index) => {
      index.artifacts.find((one) => one.type === 'acceptance-criteria').versions
        .find((one) => one.number === 1).approvals = [{ by: { name: 'Sam Example' },
        stage_id: 'st_6ns22c4pav', at: BEFORE_ALL }];
    });
    criteriaVersion(root, 2, { at: LATER, ...run }, REWORDED);
    stored(root, 2, docFor(2, REWORDED), { at: LATEST });
    listed(root, 'questions', 1, run);
    writeJson(path.join(root, 'questions', 'main', 'v1', 'questions.json'),
      { questions: [record] });
    questionsVersion(root, 2, [{ ...record, state: 'answered', answer: {
      option: 'Undo this change', by: { name: 'Sam Example' }, at: AFTER_ALL, ...answer } }]);
    criteriaVersion(root, 3, { at: at3, decision: 'an_1', decision_at: AFTER_ALL, ...link },
      edit);
    indexed(root, (index) => {
      index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version =
        `av_acceptance-criteria${served}`;
    });
    return root;
  };
  answerPasses(make(), docFor(3));
  // Build then plans the criterion again: `changes`, in a run, names it against the lock of
  // the reworded version, also while no gate approved that lock.
  const relocked = planned(make()());
  indexed(relocked, (index) => {
    const locks = index.artifacts.find((one) => one.type === 'acceptance-lock');
    locks.approved_version = 'av_acceptance-lock1';
    locks.versions.find((one) => one.number === 2).writer = RELOCKER;
  });
  const listed3 = changes(relocked, fakeQory({ run: true, server: relocked,
    store: next('store') }));
  exitsWith(listed3, 0);
  assert.equal(listed3.lines[0], 'Changed: ac-4.');
  assert.deepEqual([listed3.record.lock, listed3.record.criteria, listed3.record.target],
    [2, 2, 3]);
});

test('a version that a note of any free-text kind links opens a lock after the newest lock', () => {
  for (const decision of ['gd_1', 'es_9', 'rc_3']) {
    for (const result of both(() => linkedRoot({ decision }), docFor(2))) {
      assert.equal(result.status, 0, `${decision}: ${result.out}`);
    }
  }
  // A run's version with no note opens nothing: the target stays at the approved version.
  refused(() => linkedRoot({ decision: null, decisionAt: null }), docFor(2),
    'Version 2 is not approved.');
});

test('the link rule: the kind and the time of the note, and for an answer its question', () => {
  // linkProblem is the rule of the lock for an approved version that a note links, read when
  // no lock of that version opens by the approval alone. last is lock 1, which locks version 1.
  const problem = (options, ...questions) => {
    const root = linkedRoot(options);
    if (questions.length) questionsVersion(root, 1, questions);
    const context = contextOf(root);
    const version = context.counts('acceptance-criteria').find((one) => one.number === 2);
    const lock = context.counts('acceptance-lock').find((one) => one.number === 1);
    const last = { number: 1, at: lock.at, time: Date.parse(lock.at), criteria: 1,
      doc: docFor(1) };
    return LIB.linkProblem(context, version, last, Number.isNaN(last.time) ? Infinity : last.time);
  };
  // A free-text note after the lock passes; a note at the time of the lock or before it, and
  // a lock time that does not parse, do not.
  for (const decision of ['gd_1', 'es_9', 'rc_3']) assert.equal(problem({ decision }), null);
  for (const note of [BEFORE_ALL, LATEST]) {
    assert.equal(problem({ decisionAt: note, lockAt: LATEST }), 'Version 2 is linked to a ' +
      `note from ${note}, and acceptance-lock version 1 is from ${LATEST}.`);
  }
  assert.equal(problem({ lockAt: 'not a time' }), `Version 2 is linked to a note from ${LATEST}, ` +
    'and acceptance-lock version 1 is from not a time.');
  // A note of another kind is refused, also with no lock.
  for (const decision of ['xx_1', 'GD_1', 'ex_1', 'decision']) {
    const why = `Version 2 is linked to "${decision}", and no lock opens for a note of that kind.`;
    assert.equal(problem({ decision }), why);
    const context = contextOf(linkedRoot({ decision }));
    const version = context.counts('acceptance-criteria').find((one) => one.number === 2);
    assert.equal(LIB.linkProblem(context, version, null, -Infinity), why);
  }
  // An answer needs an answered question, after the lock, about each criterion that the
  // version changes.
  const unbound = 'Version 2 changes ac-4, and no answer after acceptance-lock version 1 ' +
    'changes, withdraws or keeps ac-4.';
  const answer = { decision: 'an_1', edit: REWORDED };
  assert.equal(problem(answer), unbound);
  assert.equal(problem(answer, answered('ac-1', LATER)), unbound);
  assert.equal(problem(answer, answered('ac-4', LATER, { state: 'open' })), unbound);
  assert.equal(problem(answer, answered('ac-4', LOCKED)), unbound);
  assert.equal(problem(answer, answered('ac-4', LATER)), null);
  // An answer that changes no criterion needs no question.
  assert.equal(problem({ decision: 'an_1' }), null);
});

test('a cancelled or withdrawn version that a note links counts for nothing', () => {
  // The withdrawn version is not the newest, so the name is not withdrawn.
  const withdrawn = () => criteriaVersion(linkedRoot({ fields: { withdrawn: true } }), 3,
    { at: AFTER_ALL });
  for (const make of [() => linkedRoot({ fields: { cancelled: true } }), withdrawn]) {
    assert.equal(LIB.criteriaTarget(contextOf(make()), 'the lock'), 1);
    for (const [result, status] of exits(both(make, docFor(2)))) {
      assert.equal(result.status, status, result.out);
      assert.ok(result.lines[0].startsWith('Set /criteria/version of acceptance-lock.json to 1.'),
        result.out);
    }
  }
});

// ---- The question rule for the answer to a question ---------------------------------------

// questionsVersion adds questions version number to root, a list of questions.
function questionsVersion(root, number, questions) {
  listed(root, 'questions', number, {});
  writeJson(path.join(root, 'questions', 'main', `v${number}`, 'questions.json'), { questions });
  return root;
}

// answered returns a question about the criterion item, answered at time with the option A,
// which has a proposal.
const answered = (item, at, extra = {}) => ({ id: `q-${item}`, question: 'Which change?',
  about: { type: 'acceptance-criteria', name: 'main', item }, state: 'answered',
  options: [{ title: 'A', explanation: 'The change.', proposal: 'The changed criterion.' }],
  answer: { option: 'A', by: { name: 'Sam Example' }, at }, ...extra });

test('a lock of the approved version below the version that the newest lock locks goes to ' +
  'a member', () => {
  // Lock 2 locks criteria version 2, which rewords ac-4, and Qory Apiary serves version 1.
  const make = () => stored(linkedRoot({ decision: null, decisionAt: null, edit: REWORDED }), 2,
    docFor(2, REWORDED), { at: LATEST });
  for (const [result, status] of exits(both(make, docFor(1)))) {
    assert.equal(result.status, status, result.out);
    assert.deepEqual(result.lines.slice(0, -1), ['Report to a member: no lock opens for ' +
      'criteria version 1.', '  acceptance-lock version 2 locks version 2, and a criterion of ' +
      'version 1 differs.'], result.out);
  }
});

// linkOf returns what linkProblem returns for criteria version 2 of root against lock, the
// document of acceptance-lock version 1, with questions as questions version 1.
function linkOf(root, lock, ...questions) {
  if (questions.length) questionsVersion(root, 1, questions);
  const context = contextOf(root);
  const version = context.counts('acceptance-criteria').find((one) => one.number === 2);
  const at = context.counts('acceptance-lock').find((one) => one.number === 1).at;
  return LIB.linkProblem(context, version, { number: 1, at, time: Date.parse(at), criteria: 1,
    doc: lock }, Date.parse(at));
}

test('the question rule binds each criterion that the version changes, by the hashes of ' +
  'the lock', () => {
  const unbound = (ids, first) => `Version 2 changes ${ids}, and no answer after ` +
    `acceptance-lock version 1 changes, withdraws or keeps ${first}.`;
  const linked = (edit) => linkedRoot({ decision: 'an_1', edit });
  // An added criterion binds nothing.
  const add = (doc) => doc.criteria.push({ id: 'ac-5', text: 'The reply has a footer.',
    check: 'Demo: Read the footer' });
  assert.equal(linkOf(linked(add), docFor(1)), null);
  // A removed criterion, and one whose check changes from a demo to tests, are bound.
  const swap = (doc) => {
    doc.criteria.find((one) => one.id === 'ac-4').removed = { reason: 'The hours changed.' };
    doc.criteria.find((one) => one.id === 'ac-2').check = 'Tests';
  };
  assert.equal(linkOf(linked(swap), docFor(1)), unbound('ac-2, ac-4', 'ac-2'));
  assert.equal(linkOf(linked(swap), docFor(1), answered('ac-4', LATER)),
    unbound('ac-2', 'ac-2'));
  assert.equal(linkOf(linked(swap), docFor(1), answered('ac-2', LATER),
    answered('ac-4', LATER)), null);
  // A Demo criterion that the version rewords, removes or checks another way is bound.
  for (const edit of [
    (doc) => { doc.criteria.find((one) => one.id === 'ac-2').text += ' Within a day.'; },
    (doc) => { doc.criteria.find((one) => one.id === 'ac-2').removed = { reason: 'Not needed.' }; },
    (doc) => { doc.criteria.find((one) => one.id === 'ac-2').check = 'Demo: Another'; }]) {
    assert.equal(linkOf(linked(edit), docFor(1)), unbound('ac-2', 'ac-2'));
    assert.equal(linkOf(linked(edit), docFor(1), answered('ac-2', LATER)), null);
  }
  // A question about another type or another name is no question about the criterion.
  for (const about of [{ type: 'build-plan', name: 'main', item: 'ac-4' },
    { type: 'acceptance-criteria', name: 'other', item: 'ac-4' }]) {
    assert.equal(linkOf(linked(REWORDED), docFor(1), { ...answered('ac-4', LATER), about }),
      unbound('ac-4', 'ac-4'));
  }
  // A lock with no hash record, or with /criteria/sha256 empty, binds every criterion.
  const every = ['ac-1', 'ac-2', 'ac-3', 'ac-4'].map((id) => answered(id, LATER));
  const bare = clone(LOCK);
  delete bare.criteria.sha256;
  delete bare.checks[0].criterion_sha256;
  const empty = { ...docFor(1), criteria: { ...docFor(1).criteria, sha256: {} } };
  for (const lock of [bare, empty]) {
    assert.equal(linkOf(linked(null), lock), unbound('ac-1, ac-2, ac-3 and more', 'ac-1'));
    assert.equal(linkOf(linked(null), lock, ...every), null);
  }
  // A value of /criteria/sha256 that is no hash makes the member count as none, and a check
  // of a criterion that the member lacks counts as changed.
  for (const value of ['not a hash', 7]) {
    const lock = clone(LOCK);
    lock.criteria.sha256 = { ...LOCK.criteria.sha256, 'ac-4': value };
    assert.equal(linkOf(linked(null), lock), unbound('ac-1, ac-2, ac-3 and more', 'ac-1'));
    assert.equal(linkOf(linked(null), lock, ...every), null);
  }
  const partial = clone(LOCK);
  delete partial.criteria.sha256['ac-4'];
  assert.equal(linkOf(linked(null), partial), unbound('ac-4', 'ac-4'));
  // A free-text note binds no criterion, whatever the version changes.
  assert.equal(linkOf(linkedRoot({ decision: 'gd_1', edit: swap }), docFor(1)), null);
  // A pick that keeps the criterion as approved, with no proposal and no note, binds nothing;
  // a note of the member does.
  const KEEP = 'Keep AC-4 and change main back';
  const pick = (answer) => ({ ...answered('ac-4', LATER),
    options: [{ title: 'A', explanation: 'The change.', proposal: 'The changed criterion.' },
      { title: 'B', explanation: 'The criterion as it is.' },
      { title: KEEP, explanation: 'Main shows 20 orders on a page again.' }],
    answer: { by: { name: 'Sam Example' }, at: LATER, ...answer } });
  for (const option of ['B', KEEP]) {
    assert.equal(linkOf(linked(REWORDED), docFor(1), pick({ option })), unbound('ac-4', 'ac-4'));
    assert.equal(linkOf(linked(REWORDED), docFor(1), pick({ option, note: 'Within a day.' })),
      null);
  }
  assert.equal(linkOf(linked(REWORDED), docFor(1), pick({ note: 'Within a day.' })), null);
  // Keep with no note opens nothing, also when its option has a proposal.
  const proposing = pick({ option: KEEP });
  proposing.options[2].proposal = 'The changed criterion.';
  assert.equal(linkOf(linked(REWORDED), docFor(1), proposing), unbound('ac-4', 'ac-4'));
});

test('a lock again of the locked version that changes only its commits passes as a self-relock',
  () => {
  // The run locks its checks again by itself: a new commit or start commit of the same checks
  // passes, with the step manifest that lock records from the build plan, and no question.
  const make = () => relockRoot(twoLock(1));
  const relock = (edit) => {
    const doc = twoLock(1);
    edit(doc);
    doc.step_manifest = manifestFor(doc);
    return doc;
  };
  for (const [what, edit] of [['commit', (doc) => { doc.commit = 'c'.repeat(40); }],
    ['start commit', (doc) => { doc.start_commit = 'd'.repeat(40); }]]) {
    for (const result of both(make, relock(edit))) {
      assert.equal(result.status, 0, `${what}: ${result.out}`);
    }
  }
  // A step manifest that is not the one that lock records gets the line to lock again.
  const stale = twoLock(1);
  stale.commit = 'c'.repeat(40);
  stale.step_manifest = manifestFor(twoLock(1));
  for (const [result, status] of exits(both(make, stale))) {
    assert.equal(result.status, status, result.out);
    assert.deepEqual(result.lines.slice(0, 2), [MANIFEST, '  acceptance-lock.json locks ' +
      'criteria version 1 again, and lock records the step manifest of build plan version 1.'],
    result.out);
  }
});

test('a hash record that is missing or does not match the criteria is refused', () => {
  const doc = docFor(2, REWORDED);
  delete doc.criteria.sha256;
  for (const [result, status] of exits(both(() => linkedRoot({ decision: 'gd_1', edit: REWORDED }), doc))) {
    assert.equal(result.status, status, result.out);
    assert.equal(result.lines[0], 'Lock the draft with checks.cjs lock: /criteria/sha256 of ' +
      'acceptance-lock.json is missing.');
  }
  for (const wrong of [(rec) => { rec['ac-1'] = 'f'.repeat(64); }, (rec) => { delete rec['ac-3']; },
    (rec) => { rec['ac-9'] = 'f'.repeat(64); }]) {
    const bad = docFor(2, REWORDED);
    wrong(bad.criteria.sha256);
    for (const [result, status] of exits(both(() => linkedRoot({ decision: 'gd_1', edit: REWORDED }), bad))) {
      assert.equal(result.status, status, result.out);
      assert.equal(result.lines[0], 'Lock the draft again with checks.cjs lock: ' +
        '/criteria/sha256 of acceptance-lock.json is wrong.');
    }
  }
});

test('a hash record with a key that is a name of Object or has a line break is shown quoted', () => {
  for (const key of ['__proto__', 'constructor', 'ac-9\nInjected line.']) {
    const bad = docFor(2, REWORDED);
    // JSON.parse makes `__proto__` a key of the object itself, as the file of the lock has it.
    bad.criteria.sha256 = JSON.parse(JSON.stringify(bad.criteria.sha256).replace(/^\{/,
      `{${JSON.stringify(key)}:"${'f'.repeat(64)}",`));
    for (const [result, status] of exits(both(() => linkedRoot({ decision: 'gd_1', edit: REWORDED }), bad))) {
      assert.equal(result.status, status, result.out);
      assert.equal(result.lines[0], 'Lock the draft again with checks.cjs lock: ' +
        '/criteria/sha256 of acceptance-lock.json is wrong.');
      assert.equal(result.lines[1], `  The hash of "${key.replace('\n', ' ')}" in criteria version 2 ` +
        'is none, as it is not live.');
    }
  }
});

test('an answer is not bound when the lock or a criteria file is not in the store', () => {
  const context = contextOf(linkedRoot({ decision: 'an_1', edit: REWORDED }));
  const version = context.counts('acceptance-criteria').find((one) => one.number === 2);
  const last = { number: 1, at: LOCKED, time: Date.parse(LOCKED), criteria: 1, doc: null };
  assert.equal(LIB.linkProblem(context, version, last, last.time),
    'Version 2 is linked to an answer, and acceptance-lock version 1 is not in the store, so ' +
    'the check cannot bind it to a criterion.');
  fs.rmSync(path.join(context.store, 'acceptance-criteria', 'main', 'v2'), { recursive: true });
  assert.equal(LIB.linkProblem(context, version, { ...last, doc: docFor(1) }, last.time),
    'Version 2 is linked to an answer, and the store lacks criteria version 2, so the check ' +
    'cannot bind it to a criterion.');
});

test('with no lock, a version linked to an answer or a free-text note passes the check and the push', () => {
  for (const decision of ['gd_1', 'an_1']) {
    const make = () => criteriaVersion(artifacts(), 2,
      { at: LATER, decision, decision_at: LATEST });
    for (const result of both(make, docFor(2))) {
      assert.equal(result.status, 0, `${decision}: ${result.out}`);
    }
  }
});

test('a lock with no criterion_sha256 keeps no check whole, and needs an answer for each check', () => {
  const old = clone(LOCK);
  delete old.checks[0].criterion_sha256;
  // The new lock changes the path of the check: nothing is compared with a lock that has no hash.
  const doc = docFor(2, REWORDED);
  doc.checks[0].path = 'checks/new.check.ts';
  doc.checks[0].command = 'npm test -- checks/new.check.ts';
  doc.checks[0].sha256 = sha('new');
  const make = () => criteriaVersion(stored(artifacts(), 1, old), 2,
    { at: LATER, decision: 'gd_1', decision_at: LATEST }, REWORDED);
  for (const result of both(make, doc)) assert.equal(result.status, 0, result.out);
});

// ---- The hash of the criterion of each check -----------------------------------------------

// TWO plans ac-2 as Tests too, so that a lock has two checks.
const TWO = (doc) => { doc.criteria.find((one) => one.id === 'ac-2').check = 'Tests'; };

// twoLock returns the lock of criteria version number with a check of ac-4 and of ac-2, for
// the testdata criteria with TWO and then each of edits applied.
function twoLock(number, ...edits) {
  const criteria = readJson(path.join(TESTDATA, 'acceptance-criteria.json'));
  [TWO, ...edits].forEach((edit) => edit(criteria));
  const hash = (id) => criterionHash(criteria.criteria.find((one) => one.id === id));
  const doc = clone(LOCK);
  doc.criteria.version = number;
  doc.criteria.sha256 = hashesOf(criteria);
  doc.checks[0].criterion_sha256 = hash('ac-4');
  doc.checks.push({ criterion: 'ac-2', path: 'checks/hours.check.ts',
    sha256: sha('the second check'), command: 'npm test -- checks/hours.check.ts',
    format: 'junit', failed_with: 1,
      observed: 'The reply shows the new hours.', criterion_sha256: hash('ac-2') });
  return doc;
}

// twoRoot returns a folder with lock 1 of two checks, which locks criteria version 1, and
// criteria version 2, which a run stored at LATER, linked to a free-text note after the lock,
// with TWO and then edit applied. With plan false, the folder has no build plan.
function twoRoot(edit = () => {}, change = (doc) => doc, plan = true) {
  const root = artifacts({ plan });
  const file = path.join(root, 'acceptance-criteria', 'main', 'v1', 'acceptance-criteria.json');
  const first = readJson(file);
  TWO(first);
  writeJson(file, first);
  stored(root, 1, change(twoLock(1)));
  return criteriaVersion(root, 2, { at: LATER, decision: 'gd_1', decision_at: LATEST },
    (doc) => { TWO(doc); edit(doc); });
}

test('a new lock adds observed to a kept check of a lock that has none', () => {
  // Catches: a gate that counts a check that gains observed as a new check, so that a lock
  // written before observed must run its kept checks again.
  const bare = (doc) => {
    doc.checks.forEach((check) => { delete check.observed; });
    return doc;
  };
  const changed = twoLock(2, REWORDED);
  changed.checks[0].sha256 = sha('the new check');
  changed.checks[0].path = 'checks/corrected-reply-2.check.ts';
  changed.checks[0].command = 'npm test -- checks/corrected-reply-2.check.ts';
  for (const result of both(() => twoRoot(REWORDED, bare), changed)) {
    assert.equal(result.status, 0, result.out);
  }
});

test('a new lock keeps the check of each criterion that did not change', () => {
  // ac-4 changes, so its check and its hash change; the check of ac-2 stays as it is.
  const changed = twoLock(2, REWORDED);
  changed.checks[0].sha256 = sha('the new check');
  changed.checks[0].path = 'checks/corrected-reply-2.check.ts';
  changed.checks[0].command = 'npm test -- checks/corrected-reply-2.check.ts';
  for (const result of both(() => twoRoot(REWORDED), changed)) {
    assert.equal(result.status, 0, result.out);
  }
  // A check of ac-2 that differs in one member is refused, whatever the member, while no
  // cause of the run names ac-2. The push has no such finding (keptRefused).
  for (const [key, value] of [['sha256', sha('another')], ['path', 'checks/other.check.ts'],
    ['failed_with', 2], ['not_run', 'branch-commits']]) {
    const doc = twoLock(2, REWORDED);
    doc.checks[1][key] = value;
    if (key === 'not_run') delete doc.checks[1].failed_with;
    const [result, push] = both(() => twoRoot(REWORDED), doc);
    assert.equal(result.status, 0, `${key}: ${result.out}`);
    const at = result.lines.indexOf('Restore check 2 of acceptance-lock.json as ' +
      'acceptance-lock version 1 has it.');
    assert.ok(at >= 0, result.out);
    assert.equal(result.lines[at + 1], '  ac-2 did not change, and no cause of the run ' +
      'names it, so its checks keep their sha256, path, and failed_with or not_run.');
    assert.ok(!push.lines.some((line) => line.startsWith('Restore check')), push.out);
    // A cause of the run that names ac-2, a record of the session, lets the change through.
    const root = twoRoot(REWORDED);
    writeJson(path.join(root, '.reports', 'rewrites', 'run-1', '0', 'run-locked.json'),
      ['ac-2']);
    const file = path.join(root, 'acceptance-lock.json');
    writeJson(file, doc);
    const checked = (run) => call({ cwd: withLockCommit(working()), artifacts: [root],
      env: { ...process.env, QORY_RUN_ID: run } }, ['check', 'acceptance-lock', file]);
    const caused = checked('run-1');
    assert.ok(!caused.lines.some((line) => line.startsWith('Restore check')), caused.out);
    // The record of an earlier run, with the same session number, lets nothing through.
    assert.ok(checked('run-2').lines.some((line) => line.startsWith('Restore check')));
  }
  // The command is left out: a kept check with the command of a newer build plan passes, and
  // the push holds each command to the plan, with no finding on the kept check.
  const vitest = PLAN.replace('`npm test --`', '`npx vitest run`');
  const moved = twoLock(2, REWORDED);
  for (const check of moved.checks) check.command = `npx vitest run ${check.path}`;
  exitsWith(pushed(moved, { root: twoRoot(REWORDED), plan: vitest }), 0);
  const old = pushed(moved, { root: twoRoot(REWORDED) });
  exitsWith(old, 1);
  assert.ok(!old.lines.some((line) => line.startsWith('Restore check')), old.out);
  assert.match(old.lines[0], /^Set the command of the check of ac-\d to the command on the next/);
});

test('a hash that is missing or does not match its criterion is refused', () => {
  const doc = twoLock(2, REWORDED);
  doc.checks[0].criterion_sha256 = twoLock(1).checks[0].criterion_sha256;
  for (const [result, status] of exits(both(() => twoRoot(REWORDED), doc))) {
    assert.equal(result.status, status, result.out);
    assert.equal(result.lines[0], 'Lock the draft again with checks.cjs lock: criterion_sha256 ' +
      'of check 1 is wrong.');
    assert.match(result.lines[1], /^ {2}The hash of ac-4 in criteria version 2 is [0-9a-f]{64}\.$/);
  }
  const bare = twoLock(2, REWORDED);
  delete bare.checks[1].criterion_sha256;
  for (const [result, status] of exits(both(() => twoRoot(REWORDED), bare))) {
    assert.equal(result.status, status, result.out);
    assert.equal(result.lines[0], 'Lock the draft with checks.cjs lock: check 2 of ' +
      'acceptance-lock.json has no criterion_sha256.');
  }
  // The hash is of the text and the check, and of nothing else.
  const check = (edit) => both(() => twoRoot(edit), twoLock(2, edit)).map((one) => one.status);
  assert.deepEqual(check((doc2) => { doc2.summary = 'Another summary.'; }), [0, 0]);
  assert.deepEqual(check((doc2) => { doc2.criteria.find((one) => one.id === 'ac-2').check = 'Tests'; }),
    [0, 0]);
});

test('a criterion that did not change keeps all of its checks, as a whole list', () => {
  const extra = (doc) => {
    doc.checks.push({ ...doc.checks[1], path: 'checks/hours-2.check.ts',
      command: 'npm test -- checks/hours-2.check.ts', sha256: sha('the third check') });
    return doc;
  };
  // Two checks of one criterion, kept whole, pass.
  const kept = extra(twoLock(2, REWORDED));
  for (const result of both(() => twoRoot(REWORDED, extra), kept)) {
    assert.equal(result.status, 0, result.out);
  }
  // The second check dropped: the first of the two still matches, and the list does not. The
  // push has no finding on the kept checks (keptRefused).
  const dropped = twoLock(2, REWORDED);
  const [result, push] = both(() => twoRoot(REWORDED, extra), dropped);
  assert.equal(result.status, 0, result.out);
  assert.equal(result.lines[0], 'Add back the check of ac-2 that acceptance-lock.json ' +
    'leaves out.');
  assert.equal(result.lines[1], '  acceptance-lock version 1 has 1 more check of ac-2, ' +
    'which did not change.');
  assert.ok(!push.lines.some((line) => line.startsWith('Add back')), push.out);
  // A changed second check is refused too, and the first is not named.
  const changed = extra(twoLock(2, REWORDED));
  changed.checks[2].failed_with = 2;
  const [second] = both(() => twoRoot(REWORDED, extra), changed);
  assert.equal(second.status, 0, second.out);
  assert.equal(second.lines[0], 'Restore check 3 of acceptance-lock.json as ' +
    'acceptance-lock version 1 has it.');
});

// manifestFor returns the step manifest that lock records for doc, a lock of the run's
// repository, with PLAN, whose Result file is out/junit.xml and whose one Files cell is docs/:
// a step of 5 minutes for each check, and the put-back of the folder of each check, which
// keeps docs when a check is at the top folder.
function manifestFor(doc) {
  const once = (list) => [...new Map(list.map((one) => [one.path, one])).values()];
  const locked = doc.checks;
  const readOnly = once(locked.map((one) => ({ path: one.path })));
  const counts = new Map();
  const steps = doc.checks.map((check) => {
    counts.set(check.criterion, (counts.get(check.criterion) || 0) + 1);
    return { id: `${check.criterion}-${counts.get(check.criterion)}`, command: check.command,
      result_file: 'out/junit.xml', minutes: 5, read_only: readOnly };
  });
  const folders = once(locked.map((one) => ({ path: path.posix.dirname(one.path) })));
  return { steps, put_back: { base: [{ commit: doc.commit }], folders,
    keep: folders.some((one) => one.path === '.') ? [{ path: 'docs' }] : [],
    steps: steps.map((step) => step.id) } };
}

// relockRoot returns a folder whose newest lock, version 1, is doc, a lock of criteria
// version 1 with TWO applied, the target, with plan as its build plan, or none when plan is
// null.
function relockRoot(doc, plan = PLAN) {
  const root = artifacts();
  const file = path.join(root, 'acceptance-criteria', 'main', 'v1', 'acceptance-criteria.json');
  const first = readJson(file);
  TWO(first);
  writeJson(file, first);
  stored(root, 1, doc);
  if (plan !== null) writeJson(path.join(root, 'build-plan', 'main', 'v1', 'build-plan.md'), plan);
  return root;
}

test('a lock of the locked version is a self-relock, held by the plan and the kept checks', () => {
  // The newest lock has the commands of an older plan; PLAN builds `npm test -- <path>`.
  const old = twoLock(1);
  for (const check of old.checks) check.command = `node old-runner.js ${check.path}`;
  const make = () => relockRoot(old);
  const relock = twoLock(1);
  relock.step_manifest = manifestFor(relock);
  assert.deepEqual(both(make, relock).map((one) => one.status), [0, 0]);
  // A step manifest that is not the one of the lock gets the line to lock again: an old
  // command of a step, or a step that runs another command.
  for (const [what, edit] of [['old command', (doc) => { doc.step_manifest = old.step_manifest; }],
    ['step command', (doc) => { doc.step_manifest.steps[1].command = 'npx other-runner'; }]]) {
    const doc = clone(relock);
    edit(doc);
    for (const [result, status] of exits(both(make, doc))) {
      assert.equal(result.status, status, `${what}: ${result.out}`);
      assert.equal(result.lines[0], MANIFEST, `${what}: ${result.out}`);
    }
  }
  // edited returns relock with edit, and the step manifest that lock records for it.
  const edited = (edit) => {
    const doc = clone(relock);
    edit(doc);
    doc.step_manifest = manifestFor(doc);
    return doc;
  };
  // checked runs the check of doc, and returns its first line.
  const checked = (doc, why) => {
    const [result] = both(make, doc);
    assert.equal(result.status, 0, `${why}: ${result.out}`);
    return result.lines[0];
  };
  // 1. Another criteria version is no relock.
  const version = clone(relock);
  version.criteria.version = 2;
  assert.equal(checked(version, 'criteria version'),
    'Set /criteria/version of acceptance-lock.json to 1.');
  // 2. A check of an unchanged criterion that is dropped, added or changed, with no cause of
  // the run that names its criterion, is refused in the check (keptRefused).
  assert.equal(checked(edited((doc) => doc.checks.pop()), 'dropped'),
    'Add a check of ac-2 to acceptance-lock.json, then lock again.');
  assert.equal(checked(edited((doc) => doc.checks.push({ ...doc.checks[1],
    path: 'checks/hours-2.check.ts', command: 'npm test -- checks/hours-2.check.ts',
    sha256: sha('the third check') })), 'added'),
  'Restore check 3 of acceptance-lock.json as acceptance-lock version 1 has it.');
  assert.equal(checked(edited((doc) => { doc.checks[0].sha256 = sha('other'); }), 'sha256'),
    'Restore check 1 of acceptance-lock.json as acceptance-lock version 1 has it.');
  // The exit of a check whose command changed comes from its run with the new command, so
  // another failed_with passes.
  assert.deepEqual(both(make, edited((doc) => { doc.checks[1].failed_with = 2; }))
    .map((one) => one.status), [0, 0]);
  // 3. A new commit of the same checks passes.
  assert.deepEqual(both(make, edited((doc) => { doc.commit = 'c'.repeat(40); }))
    .map((one) => one.status), [0, 0]);
  // 4. A command that the plan does not build is no relock, in the check as in the push: the
  // session sets the command of the plan, and no member is asked.
  const foreign = clone(relock);
  foreign.checks[0].command = `npx other-runner ${foreign.checks[0].path}`;
  const command = 'Set the command of the check of ac-4 to the command on the next line, ' +
    'then lock again.';
  for (const [result, status] of exits(both(make, foreign))) {
    assert.equal(result.status, status, result.out);
    assert.ok(result.lines.includes(command), result.out);
    assert.ok(!result.lines.some((line) => line.startsWith('Ask a')), result.out);
  }
  // With a build plan of another first version, its steps differ: the line to lock again.
  const file = path.join(relockRoot(old, null), 'acceptance-lock.json');
  writeJson(file, relock);
  const result = call({ cwd: tmp, artifacts: [path.dirname(file)] },
    ['check', 'acceptance-lock', file]);
  assert.equal(result.status, 0, result.out);
  assert.equal(result.lines[0], MANIFEST, result.out);
});

test('a newest lock that the push store lacks fails the kept-check rule closed', () => {
  // The newest lock is version 1; a lock of a cancelled run, version 2, is the one that the
  // store of an older qory mounts.
  for (const decision of ['gd_1', 'an_1']) {
    const make = () => stored(linkedRoot({ decision }), 2, docFor(1),
      { at: AFTER_ALL, cancelled: true });
    const pushed = both(make, docFor(2), true)[1];
    assert.equal(pushed.status, 1, `${decision}: ${pushed.out}`);
  }
  const make = () => stored(linkedRoot({ decision: 'gd_1' }), 2, docFor(1),
    { at: AFTER_ALL, cancelled: true });
  const pushed = both(make, docFor(2), true)[1];
  assert.equal(pushed.lines[0], 'Report to a member: the store lacks acceptance-lock version 1.');
  assert.equal(pushed.lines[1], '  The check cannot compare the checks that did not change, so ' +
    'the lock is refused.');
});

test('lock: a check with no observed line locks nothing, and the line is in the lock', () => {
  // Catches: a lock whose check has no line for the member, so the verification shows none.
  const draft = clone(DRAFT);
  delete draft.checks[0].observed;
  const refused = lock(artifacts(), working(), draft);
  exitsWith(refused, 0);
  assert.deepEqual(refused.lines, ['Add "observed" to check 1 of acceptance-lock.json, then ' +
    'lock again.', '  It is one sentence of how the check tests ac-4, such as "Exported 3 ' +
    'orders and counted the rows."', 'Locked nothing: 1 finding on the draft.']);
  const locked = lock(artifacts(), working(), DRAFT);
  exitsWith(locked, 0);
  assert.equal(readJson(locked.file).checks[0].observed, DRAFT.checks[0].observed);
});

test('lock cuts an observed line that is too long, and the same draft again needs no review', () => {
  // Catches: a lock refused for the length of a line that no check depends on, and a draft
  // that counts as changed because the newest lock has its line cut.
  const draft = clone(DRAFT);
  draft.checks[0].observed = 'x'.repeat(338);
  const locked = lock(artifacts(), working(), draft);
  exitsWith(locked, 0);
  assert.match(locked.lines.at(-1), /^Locked 1 file /);
  const doc = readJson(locked.file);
  assert.equal(doc.checks[0].observed, `${'x'.repeat(297)}...`);
  const again = lock(stored(artifacts(), 1, doc), working(), draft, fakeQory(), false);
  exitsWith(again, 0);
  assert.match(again.lines[0], /^Locked 1 file /);
});

test('lock writes criterion_sha256 of each check from the criteria version of the draft', () => {
  const root = artifacts();
  const file = path.join(root, 'acceptance-criteria', 'main', 'v1', 'acceptance-criteria.json');
  const criteria = readJson(file);
  TWO(criteria);
  writeJson(file, criteria);
  const work = working();
  writeJson(path.join(work, 'checks/hours.check.ts'), 'the second check');
  const draft = clone(DRAFT);
  draft.checks.push({ criterion: 'ac-2', path: 'checks/hours.check.ts',
    command: 'npm test -- checks/hours.check.ts', format: 'junit', failed_with: 1,
      observed: 'The reply shows the new hours.',
    // A hash that the session wrote is replaced.
    criterion_sha256: 'f'.repeat(64) });
  const result = lock(root, work, draft);
  exitsWith(result, 0);
  assert.deepEqual(readJson(result.file).checks.map((one) => one.criterion_sha256),
    [criterionHash(AC4), twoLock(1).checks[1].criterion_sha256]);
  // A check of a criterion that the criteria do not list gets no hash and is refused.
  const other = clone(DRAFT);
  other.checks[0].criterion = 'ac-9';
  const refused1 = lock(artifacts(), working(), other);
  exitsWith(refused1, 0, /^Set the criterion of check 1 of acceptance-lock\.json to a criterion/);
  assert.equal(readJson(refused1.file).checks[0].criterion_sha256, undefined);
});

// ---- changes: the criteria that changed since the newest lock ----------------------------

// The change that the tests of changes make: ac-4 is reworded, ac-2 is removed, and ac-5 is
// planned as Tests.
const MIXED = (doc) => {
  REWORDED(doc);
  doc.criteria.find((one) => one.id === 'ac-2').removed = { reason: 'The hours no longer differ.' };
  doc.criteria.push({ id: 'ac-5', text: 'The reply has a footer.', check: 'Tests' });
};

// planned adds a build plan to root, PLAN or the text plan, which changes needs to know that
// one exists, when root has none; when root has one, plan, if given, replaces its text.
function planned(root, plan = null) {
  if (!readJson(path.join(root, 'index.json')).artifacts.some((one) => one.type === 'build-plan')) {
    listed(root, 'build-plan', 1, { at: LOCKED });
    writeJson(path.join(root, 'build-plan', 'main', 'v1', 'build-plan.md'), plan || PLAN);
  } else if (plan !== null) {
    writeJson(path.join(root, 'build-plan', 'main', 'v1', 'build-plan.md'), plan);
  }
  return root;
}

// changes runs changes in a new working folder with root as the artifact folder.
function changes(root, qory = fakeQory(), extra = [], commit = true) {
  const work = commit ? withLockCommit(working()) : working();
  const result = call({ cwd: work, artifacts: [root], env: qory.env }, ['changes', ...extra]);
  const file = path.join(work, '.qory', 'build', 'changes.json');
  return { ...result, calls: qory.calls(), record: fs.existsSync(file) ? readJson(file) : null };
}

test('changes lists the added, changed and removed criteria, and the paths of the changed checks', () => {
  const result = changes(planned(twoRoot(MIXED)));
  exitsWith(result, 0);
  assert.deepEqual(result.lines, ['Changed: ac-4.', 'Added: ac-5.', 'Removed: ac-2.',
    'Checks to write: ac-4, ac-5.', `Locked check of ac-4: ${CHECK_PATH}`,
    'Checks to drop: ac-2.',
    'Changes since acceptance-lock version 1: 1 changed, 1 added, 1 removed.']);
  assert.deepEqual(result.record, { mode: 'changes', lock: 1, criteria: 1, target: 2,
    changed: ['ac-4'], added: ['ac-5'], removed: ['ac-2'], unchanged: ['ac-1', 'ac-3'],
    caused: [], tests: ['ac-4', 'ac-5'], leaves: ['ac-2'], paths: [CHECK_PATH], commands: [],
    feedback: [] });
});

test('changes lists the changed criteria that a demo shows, until plan-implementation pushed ' +
  'the demo scenarios', () => {
  // Catches: a work item whose criteria changed after its lock, with one scenario in the new
  // words and the others in the old ones, and no open point of its feedback: Build then has
  // demos that contradict each other.
  const words = (doc) => {
    doc.criteria.find((one) => one.id === 'ac-1').text = 'The saved reply lists the new hours.';
  };
  const text = fs.readFileSync(path.join(MODULES, 'software-factory/testdata/demo-scenarios.md'),
    'utf8');
  // rooted returns a store whose criteria version 2 has change, and whose demo scenarios have a
  // version at LATEST for each entry of versions.
  const rooted = (change, ...versions) => {
    const root = planned(twoRoot(change));
    indexed(root, (index) => {
      index.artifacts = index.artifacts.filter((one) => one.type !== 'demo-scenarios');
    });
    versions.forEach((fields, at) => {
      listed(root, 'demo-scenarios', at + 1, { at: LATEST, ...fields });
      const dir = path.join(root, 'demo-scenarios', 'main', `v${at + 1}`);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'demo-scenarios.md'), text);
    });
    return root;
  };
  const by = (workflow) => ({ writer: { kind: 'run', run_id: 'run_7c3k1', workflow } });
  const linked = { ...by('analyze-feedback'), decision: 'gd_1' };
  const found = changes(rooted(words, {}, linked));
  exitsWith(found, 0);
  assert.ok(found.lines.includes('Scenarios to check: ac-1.'), found.out);
  const { scenarios } = found.record;
  assert.deepEqual([scenarios.decision, scenarios.output], ['gd_1', 'demo-scenarios']);
  assert.deepEqual(scenarios.points.map((point) => [point.id, point.item, point.quote.after.text]),
    [['ac-1', 'scenario-1', 'The saved reply lists the new hours.']]);
  assert.notEqual(scenarios.points[0].quote.before.text, scenarios.points[0].quote.after.text);
  // The push of plan-implementation ends it, for each later run too; an older one does not.
  const none = (root) => {
    const result = changes(root);
    exitsWith(result, 0);
    assert.doesNotMatch(result.out, /Scenarios to check/);
    assert.equal('scenarios' in result.record, false);
  };
  none(rooted(words, {}, linked, by('plan-implementation')));
  assert.match(changes(rooted(words, { ...by('plan-implementation'), at: LOCKED })).out,
    /^Scenarios to check: ac-1\.$/m);
  // With no note to link the push to, the session has the points for the scenario of a reworded
  // criterion, and starts nothing by itself.
  const unlinked = rooted(words, {});
  indexed(unlinked, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').versions[0].decision = null;
  });
  const own = changes(unlinked);
  assert.doesNotMatch(own.out, /Scenarios to check/);
  assert.deepEqual(own.record.scenarios, { output: 'demo-scenarios', points: scenarios.points });
  // No criterion with a demo changed, none changed at all, and no demo scenarios.
  none(rooted(REWORDED, {}));
  none(rooted(() => {}, {}));
  none(rooted(words));
});

test('changes lists the criteria whose command is not the one the newest build plan builds', () => {
  const vitest = PLAN.replace('`npm test --`', '`npx vitest run`');
  // Only the targeted command changed: no criterion changed, and the lock is older than its plan.
  const result = changes(planned(twoRoot(() => {}), vitest));
  exitsWith(result, 0);
  assert.deepEqual(result.lines, ['Commands to lock again: ac-4, ac-2.',
    'No criterion changed since acceptance-lock version 1.']);
  assert.equal(result.record.mode, 'none');
  assert.deepEqual(result.record.commands, ['ac-4', 'ac-2']);
  // With changed criteria, the line comes before the count.
  const mixed = changes(planned(twoRoot(MIXED), vitest));
  exitsWith(mixed, 0);
  assert.equal(mixed.lines.at(-2), 'Commands to lock again: ac-4, ac-2.');
  // A plan with no targeted command builds none, and a lock again would change nothing.
  const none = changes(planned(twoRoot(() => {}), PLAN.replace('`npm test --`', 'none')));
  assert.deepEqual(none.lines, ['No criterion changed since acceptance-lock version 1.']);
  assert.deepEqual(none.record.commands, []);
  // A lock whose checks have the commands of the plan and no format fails the schema of the
  // type, so it counts as no lock, and the run writes a first lock.
  const unformatted = (doc) => {
    for (const check of doc.checks) delete check.format;
    return doc;
  };
  assert.ok(twoLock(1).checks.every((check) => check.format === 'junit'));
  const format = changes(planned(twoRoot(() => {}, unformatted)));
  exitsWith(format, 0);
  assert.deepEqual(format.lines, ['Full run: no acceptance lock counts, so every criterion ' +
    'is new.']);
});

test('changes reads the version that an answer links and Qory Apiary serves', () => {
  const root = linkedRoot({ decision: 'an_1', edit: REWORDED });
  const opened = changes(planned(questionsVersion(root, 1, [answered('ac-4', LATER)])));
  exitsWith(opened, 0);
  assert.equal(opened.record.mode, 'changes');
  assert.equal(opened.record.target, 2);
  assert.deepEqual(opened.record.changed, ['ac-4']);
});

test('changes lifts no path that another check shares', () => {
  const share = (doc) => {
    doc.checks[1].path = CHECK_PATH;
    return doc;
  };
  const result = changes(planned(twoRoot(MIXED, share)));
  exitsWith(result, 0);
  assert.deepEqual(result.record.paths, []);
});

test('changes with no changed criterion says so and writes mode none', () => {
  const same = () => planned(twoRoot(() => {}));
  const result = changes(same());
  exitsWith(result, 0);
  assert.deepEqual(result.lines, ['No criterion changed since acceptance-lock version 1.']);
  assert.equal(result.record.mode, 'none');
  assert.deepEqual([result.record.changed, result.record.added, result.record.removed,
    result.record.paths, result.record.commands], [[], [], [], [], []]);
  // A change of the summary, or of the order, is no change of a criterion.
  const summary = changes(planned(twoRoot((doc) => { doc.summary = 'Another summary.'; })));
  assert.equal(summary.record.mode, 'none');
});

test('the criteria rule reads a refused lock as a lock that counts, before and after the ' +
  'next lock', () => {
  // The state: criteria version 2, which a note links and Qory Apiary serves as approved,
  // with or without lock 2, the first lock of the run beside a refused lock 1.
  // Catches: a refused lock 1 that changes the answer of the criteria rule, before lock 2
  // or after it, so that a lock made again gets another answer than beside a lock that
  // counts, in the check or in the push.
  const before = (first) => () => criteriaVersion(stored(artifacts(), 1, first,
    { at: LOCKED }), 2, { at: LATER, decision: 'gd_1', decision_at: LOCKED });
  const after = (first) => () => stored(before(first)(), 2, docFor(1),
    { at: AFTER_ALL, writer: RELOCKER });
  const again = { ...docFor(1), start_commit: C1 };
  const refusedOne = { ...docFor(1), earlier: [] };
  const criteriaLines = (make) => both(make, again).map((one) => [one.status,
    one.lines.filter((line) => /criteria|Version 2/.test(line) && !/^Checked/.test(line))]);
  for (const state of [before, after]) {
    assert.equal(criteriaLines(state(refusedOne))[0][1][0], 'Set /criteria/version of ' +
      'acceptance-lock.json to 2.');
    assert.deepEqual(criteriaLines(state(refusedOne)), criteriaLines(state(docFor(1))));
  }
});

test('a stored lock that the schema refuses counts as no lock: the next is a first lock', () => {
  // Catches: a stored lock with a member that the schema of the type does not have, which
  // lock --verify passes, which changes reads as the lock of the work item, so that no run
  // locks again, or beside which a copy locks with no review of its checks.
  const make = () => stored(artifacts(), 1, { ...clone(LOCK), earlier: [] });
  unfit(verify(make(), working()));
  const full = changes(make());
  exitsWith(full, 0);
  assert.deepEqual(full.lines, ['Full run: no acceptance lock counts, so every criterion is ' +
    'new.']);
  assert.equal(full.record.mode, 'full');
  // The review cannot be skipped: with no report of check-reviewer, lock pushes nothing.
  const skipped = lock(make(), working(), clone(LOCK), fakeQory(), false);
  exitsWith(skipped, 0);
  assert.deepEqual(skipped.lines.slice(0, 2), ['Start check-reviewer on acceptance-lock.json, ' +
    'then lock again.', '  Reviewer check-reviewer wrote no report.']);
  assert.deepEqual(skipped.calls, []);
  // With the review, the draft locks as the first lock of the work item.
  const first = lock(make(), working(), clone(LOCK));
  exitsWith(first, 0);
  assert.deepEqual(first.calls, [`artifact push acceptance-lock ${first.file}`]);
  // The first lock is version 2, and no gate has approved it: it does not count by the
  // approval of the refused version 1, so Verify sends it to a member, as any first lock.
  const second = stored(make(), 2, clone(LOCK), { at: LATER, writer: RELOCKER });
  indexed(second, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-lock').approved_version =
      'av_acceptance-lock1';
  });
  const unapproved = verify(second, working(), ['--version', '2']);
  exitsWith(unapproved, 3);
  assert.deepEqual(unapproved.lines.slice(0, 2),
    [PASS_VERSION, '  Version 1 is the approved one, not 2.']);
  // Until then, each read with no version takes version 2, the newest lock, as for a work
  // item whose first lock is not approved yet: no session writes a third lock.
  const newest = verify(second, working());
  exitsWith(newest, 0);
  assert.equal(newest.lines.at(-1), 'Verified acceptance-lock version 2: 1 locked file, ' +
    '0 findings.');
  assert.deepEqual(changes(second).lines, ['No criterion changed since acceptance-lock ' +
    'version 2.']);
  exitsWith(lock(second, working(), clone(LOCK), fakeQory(), false), 0);
  // In Verify, where qory ran the refused version, lock --verify refuses it as well.
  const work = working();
  commitAll(work);
  const root = make();
  const { qory } = verifyOf(root, work);
  unfit(verify(root, work, [], qory), 'the version that qory ran');
  unfit(verify(root, work, ['--version', '1'], qory), 'the version that the call names');
  // A stored lock that the schema passes is the lock of the work item, as before: the same
  // draft is a lock of the locked version, which needs no review, and changes compares with it.
  const valid = () => stored(artifacts(), 1, LOCK);
  exitsWith(verify(valid(), working()), 0);
  exitsWith(lock(valid(), working(), clone(LOCK), fakeQory(), false), 0);
  assert.deepEqual(changes(valid()).lines, ['No criterion changed since acceptance-lock ' +
    'version 1.']);
});

test('changes is a full run with no lock, no build plan or no approved criteria', () => {
  // The record has the target, the criteria version that the plan is made for, when one
  // counts.
  const no = (root, reason, target = { target: 1 }) => {
    const result = changes(root);
    exitsWith(result, 0);
    assert.deepEqual(result.lines, [`Full run: ${reason}.`]);
    assert.deepEqual(result.record, { mode: 'full', reason, ...target });
  };
  no(planned(artifacts()), 'no acceptance lock counts, so every criterion is new');
  no(twoRoot(undefined, undefined, false), 'the work item has no build plan, so every ' +
    'criterion is new', { target: 2 });
  const unapproved = planned(twoRoot());
  indexed(unapproved, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version = null;
  });
  no(unapproved, 'no version of the acceptance criteria is approved', {});
});

test('changes is a full run when the checkout lacks the commit of the lock', () => {
  // Catches: a lock whose commit a run stored before its push failed, which the next run
  // compares with, so that it keeps locked checks that no checkout has.
  const reason = 'HEAD does not descend from the commit of acceptance-lock version 1, so ' +
    'every criterion is new';
  const lacks = changes(planned(twoRoot(MIXED)), fakeQory(), [], false);
  exitsWith(lacks, 0);
  assert.deepEqual(lacks.lines, [`Full run: ${reason}.`]);
  assert.deepEqual(lacks.record, { mode: 'full', reason, target: 2 });
  assert.equal(changes(planned(twoRoot(MIXED))).record.mode, 'changes');
});

test('lock keeps no check of a lock whose commit HEAD does not descend from, as changes', () => {
  // Catches: changes that gives a full run while lock holds the checks of the same lock, so
  // that the writer gets "every criterion is new" and "Restore check 1" for one draft.
  const kept = 'Restore check 1 of acceptance-lock.json as acceptance-lock version 1 has it.';
  // HEAD is another commit after C2 is made, as in a checkout after a push that failed.
  const off = withLockCommit(working());
  const env = { ...process.env, GIT_AUTHOR_NAME: 'Sam Example', GIT_AUTHOR_EMAIL:
    'sam@example.com', GIT_COMMITTER_NAME: 'Sam Example', GIT_COMMITTER_EMAIL: 'sam@example.com' };
  const other = childProcess.execFileSync('git', ['-C', off, '-c', 'commit.gpgSign=false',
    'commit-tree', '4b825dc642cb6eb9a060e54bf8d69288fbee4904', '-m', 'Another line of work'],
  { env, encoding: 'utf8' }).trim();
  childProcess.execFileSync('git', ['-C', off, 'update-ref', 'HEAD', other]);
  for (const [work, holds] of [[off, false], [withLockCommit(working()), true]]) {
    const root = planned(stored(artifacts(), 1, LOCK, { at: LOCKED }));
    const listed = call({ cwd: work, artifacts: [root] }, ['changes']);
    assert.equal(listed.lines[0].startsWith('Full run: HEAD does not descend'), !holds,
      listed.out);
    const result = lock(root, work, SECOND);
    assert.equal(result.lines.includes(kept), holds, result.out);
  }
});

test('changes in a run pulls the criteria version of the lock', () => {
  const root = planned(twoRoot(MIXED));
  const store = next('store');
  const result = changes(root, fakeQory({ run: true, server: root, store }));
  exitsWith(result, 0);
  assert.equal(result.record.mode, 'changes');
  assert.ok(result.calls.includes('artifact pull acceptance-criteria --version 1'), result.calls);
  assert.ok(result.calls.includes('artifact pull acceptance-lock'), result.calls);
  // The run is qory.run_id of the harness home: with no QORY_RUN_ID the criteria are pulled,
  // and with QORY_RUN_ID and no run_id in the home, changes exits 3 and pulls nothing.
  const unset = fakeQory({ run: true, server: root, store: next('store') });
  delete unset.env.QORY_RUN_ID;
  assert.ok(changes(root, unset).calls.includes('artifact pull acceptance-criteria --version 1'));
  const decoyed = fakeQory({ run: true, server: root, store: next('store') });
  writeJson(path.join(decoyed.env.QORY_HARNESS_HOME, 'inputs.json'), { qory: {
    harness_extensions: {}, start_commits: [], start_artifacts: '' } });
  const faulted = changes(root, decoyed);
  assert.equal(faulted.status, 3, faulted.out);
  assert.deepEqual(faulted.lines.slice(0, 2), NO_RUN_ID('run changes'));
  assert.deepEqual(faulted.calls, []);
});

test('changes in a run reads the target criteria that qory pulls, not a file in the artifact folder', () => {
  const real = planned(twoRoot(MIXED));
  const local = planned(twoRoot(MIXED));
  // A planted version 2 with the text of version 1 shows no change.
  fs.copyFileSync(path.join(local, 'acceptance-criteria', 'main', 'v1', 'acceptance-criteria.json'),
    path.join(local, 'acceptance-criteria', 'main', 'v2', 'acceptance-criteria.json'));
  const store = next('store');
  const result = changes(local, fakeQory({ run: true, server: real, store }));
  exitsWith(result, 0);
  assert.equal(result.record.mode, 'changes');
  assert.deepEqual(result.record.changed, ['ac-4']);
  assert.ok(result.calls.includes('artifact pull acceptance-criteria --version 2'),
    result.calls);
});

test('changes exits 3 when the acceptance lock is withdrawn', () => {
  const root = planned(twoRoot(MIXED));
  indexed(root, (index) => {
    const lock = index.artifacts.find((one) => one.type === 'acceptance-lock');
    lock.versions.push({ ...lock.versions.at(-1), id: 'av_lockw', number: 2, withdrawn: true });
    lock.newest_version = 2;
  });
  const result = changes(root);
  assert.equal(result.status, 3, result.out);
  assert.match(result.lines[0], /^Report to a member: acceptance-lock was withdrawn/);
});

test('changes exits 3 for a locked criteria version that the folder lacks, and 2 for an argument', () => {
  const root = planned(twoRoot(MIXED));
  fs.rmSync(path.join(root, 'acceptance-criteria', 'main', 'v1'), { recursive: true });
  const missing = changes(root);
  assert.equal(missing.status, 3, missing.out);
  assert.equal(missing.lines[0], 'Pull version 1 of the acceptance criteria, then run changes ' +
    'again.');
  assert.equal(missing.record, null);
  const extra = changes(planned(twoRoot(MIXED)), fakeQory(), ['now']);
  assert.equal(extra.status, 2, extra.err);
});

// ---- The result of a new check, with Build's commits in the checkout -----------------------

// branchQory returns qory, a fakeQory of a run, with a harness home whose inputs.json has
// run_id, root, the artifact folder of the lock, as qory.start_artifacts, the entry of the
// working folder work at start in qory.start_commits, qory.branch_base at base, and
// qory.workflow, left out when it is null.
function branchQory(work, root, { base = C1, start = C1,
  workflow = { name: 'write-acceptance-checks' }, qory = fakeQory({ run: true }) } = {}) {
  const home = next('home');
  writeJson(path.join(home, 'inputs.json'), { qory: { run_id: 'run-1', harness_extensions: {},
    start_artifacts: root, start_commits: [{ path: work, commit: start }],
    branch_base: { commit: base, tree: C2 }, ...(workflow === null ? {} : { workflow }) } });
  return { ...qory, env: { ...qory.env, QORY_HARNESS_HOME: home } };
}

// notRun returns doc with each check of the criteria of ids not run, as off the base.
function notRun(doc, ...ids) {
  const out = clone(doc);
  for (const check of out.checks.filter((one) => ids.includes(one.criterion))) {
    delete check.failed_with;
    check.not_run = 'branch-commits';
  }
  return out;
}

// The finding of lock on a new check that needs failed_with, and on one that needs not_run.
const NEEDS_RUN = ['Set failed_with in check 1 of acceptance-lock.json to the exit of its run ' +
  'on the start commit.', '  ac-4 has a new check, and a new check must fail on the start ' +
  'commit before the lock.'];
const NEEDS_NOT_RUN = ['Set "not_run": "branch-commits" in check 1 of acceptance-lock.json, in ' +
  'place of failed_with.', `  The start commit is ${C1.slice(0, 12)}, and the commit where the ` +
  `work branch was cut is ${C2.slice(0, 12)}: the checkout can have Build's commits.`];

test('lock: a new check has failed_with on the base, and not_run off it, under the rule', () => {
  // Catches: a lock off the base whose check ran on Build's commits, a lock on the base whose
  // check never failed, and a rule that covers a session with no qory.workflow or none at all.
  const cases = [
    ['on the base, failed_with', {}, DRAFT, null],
    ['on the base, not_run', {}, notRun(DRAFT, 'ac-4'), NEEDS_RUN],
    ['off the base, not_run', { base: C2 }, notRun(DRAFT, 'ac-4'), null],
    ['off the base, failed_with', { base: C2 }, DRAFT, NEEDS_NOT_RUN],
    ['no workflow, not_run', { base: C2, workflow: null }, notRun(DRAFT, 'ac-4'), NEEDS_RUN],
    ['no workflow, failed_with', { base: C2, workflow: null }, DRAFT, null],
    ['a workflow with no name, failed_with', { base: C2, workflow: {} }, DRAFT, NEEDS_NOT_RUN],
    ['another workflow, not_run', { base: C2, workflow: { name: 'implement-plan' } },
      notRun(DRAFT, 'ac-4'), NEEDS_RUN],
  ];
  const judge = (root, [what, options, draft, finding]) => {
    const work = working();
    const result = lock(root, work, draft, branchQory(work, root, options));
    if (finding) {
      exitsWith(result, 0);
      assert.deepEqual(result.lines, [...finding, 'Locked nothing: 1 finding on the draft.'], what);
      assert.deepEqual(result.calls, [], what);
    } else {
      exitsWith(result, 0);
      assert.deepEqual(readJson(result.file).checks[0].not_run, draft.checks[0].not_run, what);
    }
  };
  for (const one of cases) judge(artifacts(), one);
  // A stored lock that the schema of its type refuses counts as no lock: beside it, a check
  // is new, and the rule is the same.
  for (const one of cases.slice(2, 4)) {
    judge(stored(artifacts(), 1, { ...clone(LOCK), earlier: [] }), one);
  }
  // With no inputs.json in the harness home, a new check needs failed_with, as before.
  const plain = lock(artifacts(), working(), notRun(DRAFT, 'ac-4'));
  exitsWith(plain, 0);
  assert.deepEqual(plain.lines.slice(0, 2), NEEDS_RUN);
});

test('lock: off the base with no step of Build in the build ledger, a new check needs ' +
  'failed_with', () => {
  // Catches: a lock that takes the commits of other steps, such as the changes that a failed
  // step checks left, for Build's commits, so that a check reaches Verify with no run that
  // failed before the change; and a ledger with a step of Build that loses the rule.
  const row = (id, kind, state) => ({ id, pass: 1, kind, workflow: 'write-acceptance-checks',
    inputs: 'a'.repeat(64), state, base: C2, attempts: [], replays: 0,
    started_at: '2026-11-15T10:00:00Z', ended_at: '2026-11-15T10:00:00Z',
    ...(state === 'done' ? { commit: C2 } : {}) });
  const leftovers = [row('plan', 'plan', 'done'), row('checks', 'checks', 'failed')];
  for (const [what, steps, draft, finding] of [
    ['leftovers only, failed_with', leftovers, DRAFT, null],
    ['leftovers only, not_run', leftovers, notRun(DRAFT, 'ac-4'), NEEDS_RUN],
    ['a step of Build, failed_with',
      [...leftovers, row('deliverable:d-1', 'deliverable', 'done')], DRAFT, NEEDS_NOT_RUN],
  ]) {
    const work = working();
    const root = artifacts();
    writeJson(path.join(root, '.reports/ledger.json'), {});
    writeJson(path.join(root, '.reports/build-ledger.json'), { steps, escalations: [] });
    const result = lock(root, work, draft, branchQory(work, root, { base: C2 }));
    if (finding) {
      exitsWith(result, 0);
      assert.deepEqual(result.lines, [...finding, 'Locked nothing: 1 finding on the draft.'], what);
    } else {
      exitsWith(result, 0);
      assert.equal(readJson(result.file).checks[0].failed_with, DRAFT.checks[0].failed_with, what);
    }
  }
});

test('lock: off the base, a check carried from the newest lock keeps its failed_with', () => {
  // Catches: a gate that judges every check of the draft, so that a check that ran on the
  // start commit of an earlier round loses its result, or fails the lock off the base.
  const work = working();
  writeJson(path.join(work, 'checks/corrected-reply-2.check.ts'), 'the new check');
  writeJson(path.join(work, 'checks/hours.check.ts'), 'the second check');
  const changed = twoLock(2, REWORDED);
  changed.checks[0].path = 'checks/corrected-reply-2.check.ts';
  changed.checks[0].command = 'npm test -- checks/corrected-reply-2.check.ts';
  const draft = notRun(changed, 'ac-4');
  const root = twoRoot(REWORDED);
  const result = lock(root, work, draft, branchQory(work, root, { base: C2 }));
  exitsWith(result, 0);
  assert.deepEqual(readJson(result.file).checks.map((one) => [one.criterion, one.failed_with,
    one.not_run]), [['ac-4', undefined, 'branch-commits'], ['ac-2', 1, undefined]]);
  // The new check with failed_with fails the lock off the base; the carried one does not.
  const again = twoRoot(REWORDED);
  const ran = lock(again, work, changed, branchQory(work, again, { base: C2 }));
  exitsWith(ran, 0);
  assert.deepEqual(ran.lines, [...NEEDS_NOT_RUN, 'Locked nothing: 1 finding on the draft.']);
});

test('lock: a check copied to another criterion with the same text is a new check', () => {
  // Catches: a gate that compares a check without its criterion, so that a copy of a check of
  // another criterion passes as carried.
  const SAME = (doc) => {
    doc.criteria.find((one) => one.id === 'ac-4').text =
      doc.criteria.find((one) => one.id === 'ac-2').text;
  };
  const work = working();
  writeJson(path.join(work, 'checks/hours.check.ts'), 'the second check');
  const draft = twoLock(2, SAME);
  draft.checks[0] = { ...draft.checks[1], criterion: 'ac-4' };
  assert.equal(draft.checks[0].criterion_sha256, draft.checks[1].criterion_sha256);
  const root = twoRoot(SAME);
  const result = lock(root, work, draft, branchQory(work, root, { base: C2 }));
  exitsWith(result, 0);
  assert.deepEqual(result.lines, [...NEEDS_NOT_RUN, 'Locked nothing: 1 finding on the draft.']);
});

test('the schema: a check has exactly one of failed_with, not_run and already_met', () => {
  const doc = (change) => {
    const out = clone(LOCK);
    change(out.checks[0]);
    return out;
  };
  for (const [what, change] of [
    ['both', (check) => { check.not_run = 'branch-commits'; }],
    ['neither', (check) => { delete check.failed_with; }],
    ['met and failed', (check) => { check.already_met = true; }],
  ]) {
    for (const [result, status] of exits(both(() => artifacts(), doc(change)))) {
      assert.equal(result.status, status, `${what}: ${result.out}`);
      assert.ok(result.lines.includes('Set exactly one of failed_with, not_run, and ' +
        'already_met in /checks/0 of acceptance-lock.json.'), `${what}: ${result.out}`);
    }
  }
  const other = doc((check) => { delete check.failed_with; check.not_run = 'later'; });
  for (const [result, status] of exits(both(() => artifacts(), other))) {
    assert.equal(result.status, status, result.out);
    assert.ok(result.lines.some((line) => line.includes('/checks/0/not_run')), result.out);
  }
  for (const result of both(() => artifacts(), notRun(LOCK, 'ac-4'))) {
    assert.equal(result.status, 0, result.out);
  }
  // already_met takes only true: the check passed on the start commit.
  const met = doc((check) => { delete check.failed_with; check.already_met = false; });
  for (const [result, status] of exits(both(() => artifacts(), met))) {
    assert.equal(result.status, status, result.out);
    assert.ok(result.lines.some((line) => line.includes('/checks/0/already_met')), result.out);
  }
  // The copy of the schema in process.yaml takes the same three forms.
  const yaml = fs.readFileSync(path.join(__dirname, '..', 'modules', 'software-factory',
    'process.yaml'), 'utf8');
  assert.match(yaml, /"required": \[\s*"already_met"\s*\]/);
  assert.match(yaml, /"already_met": \{\s*"const": true\s*\}/);
});

// ---- install -------------------------------------------------------------------------------

// The install command of a run, and the full-suite limit that the lock gives it.
const INSTALL = 'pnpm install --frozen-lockfile --store-dir /tmp/pnpm-store';
const INSTALL_ENTRY = { command: INSTALL, minutes: 60 };

// installWork returns { work, commit }: a working folder with one commit of its files.
function installWork() {
  const work = working();
  return { work, commit: commitAll(work) };
}

// atCommit returns doc, a lock, with commit as its commit and as the base of the run's
// repository in its step manifest.
function atCommit(doc, commit) {
  const out = clone(doc);
  out.commit = commit;
  for (const one of out.step_manifest.put_back.base) {
    if (one.repository === undefined) one.commit = commit;
  }
  return out;
}

// installRun returns a run of root and work, as furtherRun gives it with commits and pulls,
// whose inputs.json has commands as qory.commands, fetch as qory.fetch and settings as the
// settings of software-factory, when given.
function installRun(root, work, { commands, fetch, settings, commits = {}, pulls = {} } = {}) {
  const qory = furtherRun(root, work, commits, pulls);
  const file = path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json');
  const data = readJson(file);
  if (commands !== undefined) data.qory.commands = commands;
  if (fetch !== undefined) data.qory.fetch = fetch;
  if (settings) data.qory.harness_extensions = { 'software-factory': settings };
  writeJson(file, data);
  return qory;
}

// installRoot returns an artifact folder with build-plan version 1 pulled, as a run has it.
const installRoot = () => plansUpTo(artifacts({ plan: false }), 1);

// inputsWith returns the path of the inputs.json of a run whose qory.commands is commands and
// whose settings of software-factory are settings, when given, as --inputs takes it.
function inputsWith(commands, settings) {
  const file = path.join(next('run'), 'inputs.json');
  writeJson(file, { qory: { harness_extensions: settings ? { 'software-factory': settings } : {},
    start_artifacts: '', start_commits: [{ path: '/host/work', commit: C1 }],
    ...(commands ? { commands } : {}) } });
  return file;
}

test('lock writes commands.install of the run, with the full-suite limit, and none without',
  () => {
    // Catches: locked checks that run with no dependencies, an install with the limit of the
    // targeted checks, and an install member written with no command.
    const { work, commit } = installWork();
    const run = (options) => {
      const root = installRoot();
      const result = lock(root, work, { ...DRAFT, commit }, installRun(root, work, options));
      exitsWith(result, 0);
      return readJson(result.file).step_manifest;
    };
    const manifest = run({ commands: { install: INSTALL, test: 'npm test' } });
    assert.deepEqual(manifest, { ...atCommit(LOCK, commit).step_manifest,
      install: [INSTALL_ENTRY] });
    assert.deepEqual(Object.keys(manifest), ['steps', 'put_back', 'install']);
    const limited = run({ commands: { install: 'npm ci' },
      settings: { command_limits_minutes: { full_suite: 30 } } });
    assert.deepEqual(limited.install, [{ command: 'npm ci', minutes: 30 }]);
    assert.equal(limited.steps[0].minutes, 5);
    // A run that sets no install, and a lock outside a run: no install member.
    assert.equal('install' in run({ commands: { test: 'npm test' } }), false);
    assert.equal('install' in run({}), false);
    const outside = lock(artifacts(), work, { ...DRAFT, commit });
    exitsWith(outside, 0);
    assert.equal('install' in readJson(outside.file).step_manifest, false);
    // commands in another form stops the lock with the fix of the inputs.
    const root = installRoot();
    const broken = lock(root, work, { ...DRAFT, commit }, installRun(root, work,
      { commands: 'npm ci' }));
    exitsWith(broken, 3);
    assert.deepEqual(broken.lines.slice(0, 2), ['Give --inputs the inputs.json that qory wrote ' +
      'for the run.', '  commands in inputs.json is a string, not a map, so the commands of the ' +
      'repository are unknown.']);
  });

test('lock runs the fetch commands of qory.fetch after the install, in its one entry', () => {
  // Catches: a locked step that tests with the binaries of the old version of a tool, such as
  // its browsers, after the install of a new one, and a second install entry, which qory
  // refuses.
  const { work, commit } = installWork();
  const root = installRoot();
  const set = { commands: { install: 'npm ci' }, fetch: ['tool fetch', 'other fetch'] };
  const result = lock(root, work, { ...DRAFT, commit }, installRun(root, work, set));
  exitsWith(result, 0);
  const written = readJson(result.file);
  assert.deepEqual(written.step_manifest.install,
    [{ command: 'npm ci && tool fetch && other fetch', minutes: 60 }]);
  // lock --verify computes the same entry from the same inputs.
  const server = next('server');
  fs.cpSync(root, server, { recursive: true });
  stored(server, 1, written);
  exitsWith(verify(server, work, [], installRun(root, work, { ...set,
    pulls: { server, store: next('store') } })), 0);
  // With no fetch command the entry is the install; with no install there is no entry.
  const run = (options) => {
    const at = installRoot();
    const got = lock(at, work, { ...DRAFT, commit }, installRun(at, work, options));
    exitsWith(got, 0);
    return readJson(got.file).step_manifest;
  };
  assert.deepEqual(run({ ...set, fetch: [] }).install, [{ command: 'npm ci', minutes: 60 }]);
  assert.equal('install' in run({ commands: { test: 'npm test' }, fetch: ['tool fetch'] }),
    false);
  // A qory.fetch that is no list stops the lock with the fix of the inputs.
  const at = installRoot();
  const broken = lock(at, work, { ...DRAFT, commit }, installRun(at, work,
    { ...set, fetch: 'tool fetch' }));
  exitsWith(broken, 3);
  assert.deepEqual(broken.lines.slice(0, 2), ['Give --inputs the inputs.json that qory wrote ' +
    'for the run.', '  qory.fetch in inputs.json is a string, not a list, so the fetch ' +
    'commands of the modules are unknown.']);
});

test('lock gives a further repository no install, and lock --verify computes it again', () => {
  // Catches: the install of the run's repository written for every repository.
  const { work, commit } = installWork();
  writeJson(path.join(work, WEB_FOLDER, WEB_CHECK), CHECK_TEXT);
  const base = commitAll(path.join(work, WEB_FOLDER));
  const root = installRoot();
  const draft = { ...clone(DRAFT), commit };
  draft.checks.push({ criterion: 'ac-4', repository: WEB, path: WEB_CHECK,
    command: `npm test -- ${WEB_CHECK}`, failed_with: 1,
      observed: 'The reply shows the new hours.' });
  const set = { commands: { install: 'npm ci' }, commits: { [WEB]: base } };
  const result = lock(root, work, draft, installRun(root, work, set));
  exitsWith(result, 0);
  const written = readJson(result.file);
  assert.deepEqual(written.step_manifest.install, [{ command: 'npm ci', minutes: 60 }]);
  // verifyIn runs lock --verify of doc, stored as version 1, in a run with options.
  const verifyIn = (doc, options) => {
    const server = next('server');
    fs.cpSync(root, server, { recursive: true });
    stored(server, 1, doc);
    return verify(server, work, [], installRun(root, work, { ...options,
      pulls: { server, store: next('store') } }));
  };
  exitsWith(verifyIn(written, set), 0);
  // Without the install in Verify's inputs.json, the install differs.
  const unset = verifyIn(written, { commits: { [WEB]: base } });
  exitsWith(unset, 1);
  assert.equal(unset.lines[0], 'Lock the checks again: the step manifest differs from the ' +
    'lock.');
  assert.match(unset.lines[1], /^ {2}\/install is \[/);
  // Each install has the full-suite limit of the run's settings.
  const minutes = clone(written);
  minutes.step_manifest.install[0].minutes = 30;
  const timed = verifyIn(minutes, set);
  exitsWith(timed, 1);
  assert.equal(timed.lines[1], '  /install/0/minutes is 30, and the lock and build-plan ' +
    'version 1 give 60.');
});

test('lock --verify finds an edited install command or minutes, and a removed or added one',
  () => {
    // Catches: a compare that leaves out install, which runs a command that no lock gave
    // before Verify's session.
    const { work, commit } = installWork();
    const root = installRoot();
    const good = atCommit(LOCK, commit);
    good.step_manifest.install = [INSTALL_ENTRY];
    const set = { commands: { install: INSTALL } };
    const verifyIn = (doc, options = set) => {
      const server = next('server');
      fs.cpSync(root, server, { recursive: true });
      stored(server, 1, doc);
      return verify(server, work, [], installRun(root, work, { ...options,
        pulls: { server, store: next('store') } }));
    };
    exitsWith(verifyIn(good), 0);
    const differs = (edit, options) => {
      const doc = clone(good);
      edit(doc.step_manifest);
      const result = verifyIn(doc, options);
      exitsWith(result, 1);
      assert.equal(result.lines[0], 'Lock the checks again: the step manifest differs from ' +
        'the lock.');
      return result.lines[1];
    };
    assert.match(differs((one) => { one.install[0].command = 'pnpm install'; }),
      /^ {2}\/install\/0\/command is "pnpm install", and the lock /);
    // The minutes are the full-suite limit of the settings that give the command, not those
    // that the lock stores.
    // Catches: stored minutes taken as they are, which a lock can raise or lower.
    assert.match(differs((one) => { one.install[0].minutes = 59; }),
      /^ {2}\/install\/0\/minutes is 59, and the lock .* give 60\.$/);
    assert.match(differs((one) => { one.install[0].minutes = 61; }),
      /^ {2}\/install\/0\/minutes is 61, and the lock .* give 60\.$/);
    const thirty = clone(good);
    thirty.step_manifest.install[0].minutes = 30;
    const limited = { ...set, settings: { command_limits_minutes: { full_suite: 30 } } };
    exitsWith(verifyIn(thirty, limited), 0);
    assert.match(differs(() => {}, limited),
      /^ {2}\/install\/0\/minutes is 60, and the lock .* give 30\.$/);
    assert.match(differs((one) => { delete one.install; }), /^ {2}\/install is null, /);
    assert.match(differs((one) => { one.install.push({ ...INSTALL_ENTRY }); }),
      /^ {2}\/install\/1 is /);
    // A run that sets no install, and a lock with one: added.
    assert.match(differs(() => {}, {}), /^ {2}\/install is \[/);
    // A lock with no install, of a run with none, passes as before.
    exitsWith(verifyIn(atCommit(LOCK, commit), {}), 0);
  });

test('a relock takes a new install at the push only of commands.install of the run', () => {
  // Catches: a push that keeps the install of the newest lock only, so that no relock adds an
  // install, and one that takes any command or minutes, which qory then runs in Verify.
  const { work, commit } = installWork();
  const old = atCommit(twoLock(1), commit);
  for (const check of old.checks) check.command = `node old-runner.js ${check.path}`;
  old.step_manifest = manifestFor(old);
  const relock = atCommit(twoLock(1), commit);
  relock.step_manifest = { ...manifestFor(relock), install: [INSTALL_ENTRY] };
  const given = (inputs) => (inputs ? ['--inputs', inputs] : []);
  const check = (doc, inputs) => {
    const root = relockRoot(old);
    const file = path.join(root, 'acceptance-lock.json');
    writeJson(file, doc);
    return call({ cwd: work, artifacts: [root] },
      ['check', 'acceptance-lock', ...given(inputs), file]);
  };
  // push runs in its store, as qory runs it.
  const push = (doc, inputs) => {
    const store = pushStore(relockRoot(old));
    const files = next('files');
    writeJson(path.join(files, 'acceptance-lock.json'), doc);
    return call({ cwd: store, artifacts: [] }, ['push', 'acceptance-lock', ...given(inputs),
      path.join(files, 'acceptance-lock.json')]);
  };
  const passes = (result) => assert.equal(result.status, 0, result.out);
  // A relock whose steps the check does not take is a question on the lock.
  const asks = (result, status = 1) => {
    assert.equal(result.status, status, result.out);
    assert.equal(result.lines[0], MANIFEST, result.out);
  };
  // The newest lock has no install, and the relock has the install of the run.
  const set = inputsWith({ install: INSTALL });
  passes(check(relock, set));
  passes(push(relock, set));
  // An install that the run does not set is not taken.
  asks(check(relock), 0);
  asks(push(relock));
  asks(push(relock, inputsWith({ test: 'npm test' })));
  const npm = clone(relock);
  npm.step_manifest.install[0].command = 'npm ci';
  asks(push(npm, set));
  passes(push(npm, inputsWith({ install: 'npm ci' })));
  // Criteria version 2, linked to a member's answer, opens a lock with the new setup: the
  // lock is the first one of that version.
  const answered = (root) => criteriaVersion(root, 2, { at: LATER, decision: 'an_1',
    decision_at: LATEST }, TWO);
  const setup = clone(npm);
  setup.criteria.version = 2;
  // The check of the session's folder, and the push of its store.
  const folder = answered(relockRoot(old));
  writeJson(path.join(folder, 'acceptance-lock.json'), setup);
  passes(call({ cwd: work, artifacts: [folder] },
    ['check', 'acceptance-lock', path.join(folder, 'acceptance-lock.json')]));
  // Without the answer, the check asks the question.
  const unanswered = relockRoot(old);
  writeJson(path.join(unanswered, 'acceptance-lock.json'), npm);
  asks(call({ cwd: work, artifacts: [unanswered] },
    ['check', 'acceptance-lock', path.join(unanswered, 'acceptance-lock.json')]), 0);
  const store = pushStore(answered(relockRoot(old)));
  const files = next('files');
  writeJson(path.join(files, 'acceptance-lock.json'), setup);
  passes(call({ cwd: store, artifacts: [] },
    ['push', 'acceptance-lock', path.join(files, 'acceptance-lock.json')]));
  // Minutes over the full-suite limit are not taken.
  const long = clone(relock);
  long.step_manifest.install[0].minutes = 61;
  asks(push(long, set));
  const limited = inputsWith({ install: INSTALL }, { command_limits_minutes: { full_suite: 30 } });
  asks(push(relock, limited));
  const thirty = clone(relock);
  thirty.step_manifest.install[0].minutes = 30;
  passes(push(thirty, limited));
});

test('lock --verify gives a further base that its HEAD does not descend from the line on its history', () => {
  // Catches: the line for a member ahead of the fix that the session can take.
  const { work, commit } = installWork();
  const shop = path.join(work, '.qory/repositories/example-org/shop');
  writeJson(path.join(shop, CHECK_PATH), CHECK_TEXT);
  commitAll(shop);
  const result = verify(stored(artifacts(), 1, withFurther(atCommit(LOCK, commit),
    'example-org/shop', CHECK_PATH, C1)), work, [], fakeQory());
  exitsWith(result, 1);
  assert.deepEqual(result.lines.slice(0, 2), [
    'Restore the history of "example-org/shop" on its HEAD, then verify again.',
    `  HEAD of example-org/shop does not descend from ${C1.slice(0, 12)}, its base in the ` +
    'step manifest.']);
});

test('a relock keeps the install of the lock, which the check computes again', () => {
  // Catches: a relock whose install is not compared, or one that every relock fails because
  // the compare leaves install out.
  const { work, commit } = installWork();
  const old = atCommit(twoLock(1), commit);
  for (const check of old.checks) check.command = `node old-runner.js ${check.path}`;
  old.step_manifest = { ...manifestFor(old), install: [INSTALL_ENTRY] };
  const relock = atCommit(twoLock(1), commit);
  relock.step_manifest = { ...manifestFor(relock), install: [INSTALL_ENTRY] };
  // check runs in the checkout, and push in its store, as qory runs it, each with inputs.
  const results = (doc, inputs) => {
    const checkRoot = relockRoot(old);
    const file = path.join(checkRoot, 'acceptance-lock.json');
    writeJson(file, doc);
    const files = next('files');
    writeJson(path.join(files, 'acceptance-lock.json'), doc);
    return [call({ cwd: work, artifacts: [checkRoot] },
      ['check', 'acceptance-lock', '--inputs', inputs, file]),
    call({ cwd: pushStore(relockRoot(old)), artifacts: [] },
      ['push', 'acceptance-lock', '--inputs', inputs, path.join(files, 'acceptance-lock.json')])];
  };
  const set = inputsWith({ install: INSTALL });
  assert.deepEqual(results(relock, set).map((one) => one.status), [0, 0]);
  // Inputs that the check cannot read give their fix, not the line to ask a member.
  // Catches: each such stop read as a lock that differs.
  const [broken] = results(relock, inputsWith('npm ci'));
  assert.equal(broken.status, 0, broken.out);
  assert.equal(broken.lines[0], 'Give --inputs the inputs.json that qory wrote for the run.');
  for (const edit of [(one) => { one.install[0].command = 'pnpm install'; },
    (one) => { delete one.install; }]) {
    const doc = clone(relock);
    edit(doc.step_manifest);
    for (const [result, status] of exits(results(doc, set))) {
      assert.equal(result.status, status, result.out);
      assert.equal(result.lines[0], MANIFEST, result.out);
    }
  }
});

// ---- A check in the folder of a change request ---------------------------------------------

// NAME is the name of the folder of a change request, FOLDER that folder below the working
// folder, and FOLDER_CHECK a check in it, by its path in the folder.
const NAME = 'example-org-web-12-1a2b3c4d';
const FOLDER = `.qory/change-requests/${NAME}`;
const FOLDER_CHECK = 'checks/web.check.ts';

// folderPlan returns build-plan version number of planText with a second deliverable in
// FOLDER, whose Files and Check have its name, and ## Commands in NAME, whose targeted row has
// another command and Result file than the one of ## Commands.
const folderPlan = (number) => planText(number).replace(`${CHECK_PATH} |\n\n## Commands\n`,
  `${CHECK_PATH} |\n| d-2 | Show the hours on the web | ac-4 | \`${NAME}: src/web.ts\`, ` +
  `\`${NAME}: checks/web-data.json\` | ${NAME}: ${FOLDER_CHECK} |\n\n## Commands\n`) +
  `\n## Commands in ${NAME}\n\n` +
  '| Kind | Command | Test files | Result file | Result format | Rerun | Source |\n' +
  '|---|---|---|---|---|---|---|\n' +
  '| targeted | pnpm vitest run | `**` | out/web.xml | junit | none | package.json |\n';

// folderArtifacts returns a new artifact folder whose build-plan version 1 is folderPlan.
function folderArtifacts() {
  const root = artifacts({ plan: false });
  listed(root, 'build-plan', 1, { files: [{ filename: 'build-plan.md',
    sha256: sha(folderPlan(1)) }] });
  writeJson(path.join(root, 'build-plan', 'main', 'v1', 'build-plan.md'), folderPlan(1));
  return root;
}

// folderWork returns { work, start, head }: a new working folder whose FOLDER is a checkout
// with a start commit, and a later commit, head, that adds FOLDER_CHECK, as the writer
// commits it in the session.
function folderWork() {
  const work = working();
  const folder = path.join(work, FOLDER);
  writeJson(path.join(folder, 'src/web.ts'), 'export const hours = "";\n');
  const start = commitAll(folder);
  writeJson(path.join(folder, FOLDER_CHECK), CHECK_TEXT);
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args) => childProcess.execFileSync('git', ['-C', folder, ...args],
    { env, encoding: 'utf8' }).trim();
  git('add', '-A');
  git('-c', 'user.name=Sam Example', '-c', 'user.email=sam@example.com', 'commit', '-q', '-m',
    'Write the check');
  return { work, start, head: git('rev-parse', 'HEAD') };
}

// folderRun returns a fake qory of a run of work, whose change requests are requests, each
// { name, why, extensions, commands }, each with its folder, extensions as its
// harness_extensions and commands, when given,
// whose start commit is start for each folder that work has, and whose start artifacts are
// root. list is QORY_RUN_REPOSITORIES, and pulls has the server and the store of fakeQory.
function folderRun(root, work, start, { requests = [{ name: NAME, why: 'source' }],
  list = 'example-org/shop', pulls = {}, fetch } = {}) {
  const qory = fakeQory({ run: true, repositories: list, ...pulls });
  const folders = requests.map((one) => `.qory/change-requests/${one.name}`)
    .filter((folder) => fs.existsSync(path.join(work, folder)));
  writeJson(path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json'), { qory: {
    run_id: 'run-1', harness_extensions: {}, start_artifacts: root,
    start_commits: [{ path: work, commit: C1 },
      ...folders.map((folder) => ({ path: path.join(work, folder), commit: start }))],
    change_requests: requests.map((one) => ({ collection: 'web', ref: 'main', why: one.why,
      name: one.name, folder: `.qory/change-requests/${one.name}`,
      harness_extensions: one.extensions || {},
      ...(one.commands ? { commands: one.commands } : {}) })),
    ...(fetch ? { fetch } : {}) } });
  return qory;
}

// FOLDER_DRAFT is DRAFT with a second check of ac-4 in FOLDER, whose command lock fills.
const FOLDER_DRAFT = clone(DRAFT);
FOLDER_DRAFT.checks.push({ criterion: 'ac-4', repository: NAME, path: FOLDER_CHECK,
  command: `npm test -- ${FOLDER_CHECK}`, format: 'junit', failed_with: 1,
    observed: 'The reply shows the new hours.' });

test('lock locks a check in the folder of a change request, with that folder\'s head as base',
  () => {
    // Catches: a name read as the path of a further repository, the commands of ## Commands
    // for a check of another folder, a base that is the folder's start commit, which lacks the
    // check, and the Files of another folder kept as paths of the working folder.
    const { work, start, head } = folderWork();
    const root = folderArtifacts();
    const result = lock(root, work, FOLDER_DRAFT, folderRun(root, work, start));
    exitsWith(result, 0);
    const written = readJson(result.file);
    assert.equal(written.checks[1].repository, NAME);
    assert.equal(written.checks[1].command, `pnpm vitest run ${FOLDER_CHECK}`);
    assert.equal(written.checks[1].sha256, sha(CHECK_TEXT));
    const readOnly = [{ path: CHECK_PATH }, { repository: NAME, path: FOLDER_CHECK }];
    assert.deepEqual(written.step_manifest, {
      steps: [{ id: 'ac-4-1', command: DRAFT.checks[0].command, result_file: RESULT_FILE,
        minutes: 5, read_only: readOnly }, { id: 'ac-4-2', repository: NAME,
        command: `pnpm vitest run ${FOLDER_CHECK}`, result_file: 'out/web.xml', minutes: 5,
        read_only: readOnly }],
      put_back: {
        base: [{ commit: C2 }, { repository: NAME, commit: head }],
        folders: [{ path: 'checks' }, { repository: NAME, path: 'checks' }],
        keep: [{ path: 'checks/orders.json' }, { repository: NAME, path: 'checks/web-data.json' }],
        steps: ['ac-4-1', 'ac-4-2'],
      },
    });
    // lock --verify passes the lock in a later session of the run.
    const server = next('server');
    fs.cpSync(root, server, { recursive: true });
    stored(server, 1, written);
    exitsWith(verify(server, work, [], folderRun(root, work, start,
      { pulls: { server, store: next('store') } })), 0);
    // The push check reads the check in the clone at the folder of its name, as the copy of
    // inputs.json of the push lists it; without that list, the clone lacks the file.
    const shut = next('clone');
    writeJson(path.join(shut, CHECK_PATH), CHECK_TEXT);
    writeJson(path.join(shut, FOLDER, FOLDER_CHECK), CHECK_TEXT);
    const inputs = path.join(next('run'), 'in', 'inputs.json');
    writeJson(inputs, { qory: { harness_extensions: {}, change_requests: [{ collection: 'web',
      ref: 'main', why: 'source', name: NAME, folder: FOLDER }],
    start_commits: [{ path: '/host/work', commit: C1 },
      { path: `/host/work/${FOLDER}`, commit: start }] } });
    const files = next('files');
    writeJson(path.join(files, 'acceptance-lock.json'), written);
    const push = (more) => call({ cwd: pushStore(root, false, folderPlan(1)), artifacts: [] },
      ['push', 'acceptance-lock', ...more, '--clone', shut,
        path.join(files, 'acceptance-lock.json')]);
    exitsWith(push(['--inputs', inputs]), 0);
    const blind = push([]);
    exitsWith(blind, 1);
    assert.ok(blind.out.includes(`acceptance-lock.json locks ".qory/repositories/${NAME}/` +
      `${FOLDER_CHECK}", and the pushed commit has no such file.`), blind.out);
  });

test('lock --verify and a relock hold the step of a folder check to its folder and its commands',
  () => {
    // Catches: a step of a check in another folder that runs in the working folder, or with
    // the Result file or the command of ## Commands in place of those of ## Commands in <name>,
    // or on the folder's start commit, which lacks the check: qory runs the steps as written.
    const { work, start, head } = folderWork();
    const root = folderArtifacts();
    const written = readJson(lock(root, work, FOLDER_DRAFT, folderRun(root, work, start)).file);
    const tampered = {
      'no repository': (doc) => { delete doc.step_manifest.steps[1].repository; },
      'the Result file of ## Commands': (doc) => {
        doc.step_manifest.steps[1].result_file = RESULT_FILE;
      },
      'the command of ## Commands': (doc) => {
        doc.checks[1].command = `npm test -- ${FOLDER_CHECK}`;
        doc.step_manifest.steps[1].command = doc.checks[1].command;
      },
      'the start commit': (doc) => { doc.step_manifest.put_back.base[1].commit = start; },
    };
    const verifyOne = (doc) => {
      const server = next('server');
      fs.cpSync(root, server, { recursive: true });
      stored(server, 1, doc);
      return verify(server, work, [], folderRun(root, work, start,
        { pulls: { server, store: next('store') } }));
    };
    exitsWith(verifyOne(written), 0);
    // A relock pushes version 2 over version 1, written: its manifest must be the one that
    // lock records from the plan.
    const shut = next('clone');
    writeJson(path.join(shut, CHECK_PATH), CHECK_TEXT);
    writeJson(path.join(shut, FOLDER, FOLDER_CHECK), CHECK_TEXT);
    const inputs = path.join(next('run'), 'in', 'inputs.json');
    writeJson(inputs, { qory: { harness_extensions: {}, change_requests: [{ collection: 'web',
      ref: 'main', why: 'source', name: NAME, folder: FOLDER }],
    start_commits: [{ path: '/host/work', commit: C1 },
      { path: `/host/work/${FOLDER}`, commit: start }] } });
    const pushOne = (doc) => {
      const files = next('files');
      writeJson(path.join(files, 'acceptance-lock.json'), doc);
      return call({ cwd: pushStore(stored(folderArtifacts(), 1, written), false, folderPlan(1)),
        artifacts: [] }, ['push', 'acceptance-lock', '--inputs', inputs, '--clone', shut,
        path.join(files, 'acceptance-lock.json')]);
    };
    exitsWith(pushOne(written), 0);
    for (const [name, change] of Object.entries(tampered)) {
      const doc = clone(written);
      change(doc);
      // lock --verify holds each step's command to its check's command, and the push check
      // holds that command to the row of its folder; the push reads no folder's history.
      if (name !== 'the command of ## Commands') {
        const verified = verifyOne(doc);
        assert.equal(verified.status, 1, `lock --verify with ${name}`);
        if (name === 'the start commit') {
          assert.ok(verified.out.includes(`Lock the checks again: the base of ${NAME} lacks a ` +
            'locked check.'), verified.out);
        }
      }
      if (name !== 'the start commit') {
        assert.equal(pushOne(doc).status, 1, `a relock with ${name}`);
      }
    }
    assert.notEqual(start, head);
  });

test('lock takes the install command and the limits of a check\'s folder from its entry', () => {
  // Catches: a step of a check of another folder with the targeted-check limit of the working
  // folder, and an install of that folder without the install command of its entry.
  const { work, start } = folderWork();
  const root = folderArtifacts();
  const options = { requests: [{ name: NAME, why: 'source', extensions: { 'software-factory': {
    command_limits_minutes: { targeted_checks: 7, full_suite: 20 } } },
  commands: { install: 'pnpm install --frozen-lockfile' } }] };
  const result = lock(root, work, FOLDER_DRAFT, folderRun(root, work, start, options));
  exitsWith(result, 0);
  const manifest = readJson(result.file).step_manifest;
  assert.deepEqual(manifest.steps.map((one) => one.minutes), [5, 7]);
  assert.deepEqual(manifest.install, [{ repository: NAME,
    command: 'pnpm install --frozen-lockfile', minutes: 20 }]);
  // The fetch commands of qory.fetch run after the install of the folder, in its one entry.
  const fetchRoot = folderArtifacts();
  const fetched = lock(fetchRoot, work, FOLDER_DRAFT, folderRun(fetchRoot, work, start,
    { ...options, fetch: ['tool fetch'] }));
  exitsWith(fetched, 0);
  assert.deepEqual(readJson(fetched.file).step_manifest.install, [{ repository: NAME,
    command: 'pnpm install --frozen-lockfile && tool fetch', minutes: 20 }]);
  // lock --verify computes the same install, and holds the steps of one folder to one limit.
  const server = next('server');
  fs.cpSync(root, server, { recursive: true });
  stored(server, 1, readJson(result.file));
  const again = () => verify(server, work, [], folderRun(root, work, start,
    { ...options, pulls: { server, store: next('store') } }));
  exitsWith(again(), 0);
  const changed = readJson(result.file);
  changed.step_manifest.install[0].command = 'pnpm install';
  stored(server, 2, changed);
  exitsWith(again(), 1, /^ *\/install\/0\/command is "pnpm install", and the lock and /);
  // The push of a relock, which lists no files of a commit, takes that install from the entry
  // of the folder in the copy of inputs.json, and no other command or a higher limit. The
  // store's version 1 differs, so that the push checks the relock.
  const written = readJson(result.file);
  const shut = next('clone');
  writeJson(path.join(shut, CHECK_PATH), CHECK_TEXT);
  writeJson(path.join(shut, FOLDER, FOLDER_CHECK), CHECK_TEXT);
  const inputs = path.join(next('run'), 'in', 'inputs.json');
  writeJson(inputs, { qory: { harness_extensions: {}, change_requests: [{ collection: 'web',
    ref: 'main', why: 'source', name: NAME, folder: FOLDER,
    harness_extensions: options.requests[0].extensions, commands: options.requests[0].commands }],
  start_commits: [{ path: '/host/work', commit: C1 },
    { path: `/host/work/${FOLDER}`, commit: start }] } });
  const pushOne = (doc) => {
    const files = next('files');
    writeJson(path.join(files, 'acceptance-lock.json'), doc);
    return call({ cwd: pushStore(stored(folderArtifacts(), 1, changed), false, folderPlan(1)),
      artifacts: [] }, ['push', 'acceptance-lock', '--inputs', inputs, '--clone', shut,
      path.join(files, 'acceptance-lock.json')]);
  };
  exitsWith(pushOne(written), 0);
  const longer = clone(written);
  longer.step_manifest.install[0].minutes = 21;
  exitsWith(pushOne(longer), 1);
});

test('lock stops on a folder that only this run has, that the run lacks, or that is a path too',
  () => {
    // Catches: a check locked in a folder that a later run lacks, a name of no folder taken as
    // a path, and a name that is also the path of a repository of the run.
    const { work, start } = folderWork();
    const root = folderArtifacts();
    const refused = (draft, options) => {
      const result = lock(root, work, draft, folderRun(root, work, start, options));
      exitsWith(result, 0);
      assert.deepEqual(result.calls, []);
      return result.lines;
    };
    const named = refused(FOLDER_DRAFT, { requests: [{ name: NAME, why: 'named' }] });
    assert.deepEqual(named, ['Write check 2 of acceptance-lock.json in another folder: this ' +
      'run alone has its folder.', `  \`repository\` is "${NAME}", a folder that the next run ` +
      'of the work item lacks.', 'Locked nothing: 1 finding on the listed files.']);
    const other = clone(FOLDER_DRAFT);
    other.checks[1].repository = 'example-org-api-7-5e6f7a8b';
    assert.deepEqual(refused(other).slice(0, 2), ['Set `repository` of check 2 of ' +
      'acceptance-lock.json to the name of a folder of the run.', '  `repository` is ' +
      '"example-org-api-7-5e6f7a8b", and the run has no such folder.']);
    const both = refused(FOLDER_DRAFT, { list: `example-org/shop,${NAME}` });
    assert.deepEqual(both.slice(0, 2), ['Report to a member: a folder of the run has the name ' +
      'of a repository.', `  \`repository\` is "${NAME}", the name of a folder and the path of ` +
      'a repository of the run.']);
  });

test('lock stops on a repository path that the run has only as the folder of a change request',
  () => {
    // Catches: an older lock whose `repository` is the path of a repository that the run
    // checks out only in the folders of its change requests, which the lock would read from a
    // folder that does not exist.
    const { work, start } = folderWork();
    const root = folderArtifacts();
    const old = clone(FOLDER_DRAFT);
    old.checks[1].repository = 'example-org/web';
    for (const list of ['example-org/shop,example-org/web', 'example-org/shop']) {
      const result = lock(root, work, old, folderRun(root, work, start, { list }));
      exitsWith(result, 0);
      assert.deepEqual(result.lines.slice(0, 2), ['Set `repository` of check 2 of ' +
        'acceptance-lock.json to the name of the check\'s folder.', '  `repository` is ' +
        '"example-org/web", a repository path, and the run has no read-only copy of it.']);
    }
    // A further repository that the run fetched read-only locks as before.
    writeJson(path.join(work, '.qory/repositories/example-org/web', FOLDER_CHECK), CHECK_TEXT);
    const fetched = lock(root, work, old, folderRun(root, work, start,
      { list: 'example-org/shop,example-org/web' }));
    exitsWith(fetched, 3, /^Report to a member: inputs\.json lists no single start commit of /);
  });

test('lock --verify stops on a check of a folder that the run lacks', () => {
  // Catches: a later run without the change request, whose check the lock --verify would read
  // from a folder that the run does not have, or pass unread.
  const { work, start } = folderWork();
  const root = folderArtifacts();
  const result = lock(root, work, FOLDER_DRAFT, folderRun(root, work, start));
  exitsWith(result, 0);
  const server = next('server');
  fs.cpSync(root, server, { recursive: true });
  stored(server, 1, readJson(result.file));
  const lacking = verify(server, work, [], folderRun(root, work, start,
    { requests: [{ name: 'example-org-api-7-5e6f7a8b', why: 'source' }],
      pulls: { server, store: next('store') } }));
  exitsWith(lacking, 1);
  assert.deepEqual(lacking.lines.slice(0, 2), ['Set `repository` of check 2 of ' +
    'acceptance-lock.json to the name of a folder of the run.', `  \`repository\` is "${NAME}", ` +
    'and the run has no such folder.']);
  // Catches: a run with one folder, whose fix would take `repository` out of a stored lock:
  // the checks are locked again.
  const one = verify(server, work, [], folderRun(root, work, start,
    { requests: [], pulls: { server, store: next('store') } }));
  exitsWith(one, 1);
  assert.deepEqual(one.lines.slice(0, 2), ['Lock the checks again.',
    `  \`repository\` is "${NAME}", and the run has no such folder.`]);
  // A draft with that name in a run with one folder keeps the line of a repository it lacks.
  const draft = lock(root, work, FOLDER_DRAFT, folderRun(root, work, start, { requests: [] }));
  exitsWith(draft, 0);
  assert.deepEqual(draft.lines.slice(0, 2), ['Remove `repository` from check 2 of ' +
    'acceptance-lock.json.', `  \`repository\` is "${NAME}", and the run has no such repository.`]);
});

// ---- the app start -------------------------------------------------------------------------

// servedText returns the text of build-plan version 1 with a serve row of the command serve and
// the App address address.
const servedText = (address, serve = 'npm start') => planText(1).replace('# Plan 1\n\n',
  `# Plan 1\n\n## Summary\n\nApp address: \`${address}\`\n\n`) +
  `| serve | \`${serve}\` | none | none | none | none | package.json |\n`;

// servedRoot returns an artifact folder as artifacts makes it, whose build-plan version 1 has
// the text of servedText for address and serve.
function servedRoot(address = 'http://localhost:3000/', serve = undefined) {
  const root = artifacts({ plan: false });
  const text = servedText(address, serve);
  listed(root, 'build-plan', 1, { files: [{ filename: 'build-plan.md', sha256: sha(text) }] });
  writeJson(path.join(root, 'build-plan', 'main', 'v1', 'build-plan.md'), text);
  return root;
}

test('lock writes the app start of the serve row, with the port of the App address', () => {
  // Catches: a step manifest with no start, whose checks find no app in Verify, and a port
  // other than the App address's, or than its scheme's when it names none.
  const work = working();
  const draft = clone(DRAFT);
  draft.commit = commitAll(work);
  const manifestOf = (address) => {
    const result = lock(servedRoot(address), work, draft);
    exitsWith(result, 0);
    return readJson(result.file).step_manifest;
  };
  const manifest = manifestOf('http://localhost:3000/orders');
  assert.deepEqual(manifest.start, { command: 'npm start', port: 3000, minutes: 5 });
  // The testdata has demo scenarios, so the manifest also has the inputs of the step film.
  assert.deepEqual(Object.keys(manifest), ['steps', 'put_back', 'start', 'inputs']);
  assert.equal(manifestOf('http://localhost/').start.port, 80);
  assert.equal(manifestOf('https://shop.example.com/').start.port, 443);
});

test('lock --verify finds a changed app start, and takes it as written without the plan', () => {
  // Catches: a start that lock --verify leaves out, so that Verify starts another command, and
  // a Verify, whose start pulls no build plan, that refuses every start.
  const work = working();
  const draft = clone(DRAFT);
  draft.commit = commitAll(work);
  const written = readJson(lock(servedRoot(), work, draft, homeRun(servedRoot())).file);
  const verifyWith = (edit) => {
    const doc = clone(written);
    edit(doc.step_manifest);
    return verify(stored(servedRoot(), 1, doc), work);
  };
  exitsWith(verifyWith(() => {}), 0);
  const differs = (edit) => {
    const result = verifyWith(edit);
    exitsWith(result, 1);
    assert.equal(result.lines[0], 'Lock the checks again: the step manifest differs from the ' +
      'lock.');
    return result.lines[1];
  };
  assert.equal(differs((one) => { one.start.command = 'npm run dev'; }), '  /start/command is ' +
    '"npm run dev", and the lock and build-plan version 1 give "npm start".');
  assert.equal(differs((one) => { one.start.port = 8080; }), '  /start/port is 8080, and the ' +
    'lock and build-plan version 1 give 3000.');
  // With no start, the lock's limit of the targeted checks stands for its minutes.
  assert.equal(differs((one) => { delete one.start; }), '  /start is null, and the lock and ' +
    'build-plan version 1 give {"command":"npm start","port":3000,"minutes":5}.');
  // The minutes stay as written, as those of each step.
  exitsWith(verifyWith((one) => { one.start.minutes = 9; }), 0);
  // In Verify the start is the one of the manifest.
  const root = servedRoot();
  const doc = clone(written);
  doc.step_manifest.start.command = 'npm run dev';
  stored(root, 1, doc);
  exitsWith(verify(root, work, [], verifyOf(root, work).qory), 0);
});

// SERVED_SET is a run whose repository installs in a folder below its top and whose harness
// fetches a test tool, with limits other than the defaults.
const SERVED_SET = { commands: { install: 'cd app && npm ci' }, fetch: ['tool fetch'],
  settings: { command_limits_minutes: { full_suite: 30, targeted_checks: 7 } } };
const SERVED_START = { command: '(\ncd app && npm ci\n) && {\nnpm start\n}', port: 3000,
  minutes: 30 };

// servedLock returns { work, doc, old } of a run with SERVED_SET: doc is the lock that lock
// writes in the working folder work, and old that lock as it was before start had the install.
function servedLock() {
  const { work, commit } = installWork();
  const root = servedRoot();
  const result = lock(root, work, { ...DRAFT, commit }, installRun(root, work, SERVED_SET));
  exitsWith(result, 0);
  const doc = readJson(result.file);
  const old = clone(doc);
  old.step_manifest.start = { command: 'npm start', port: 3000, minutes: 7 };
  return { work, doc, old };
}

test('lock installs before the app start, with the full-suite limit, and not without an install',
  () => {
    // Catches: an app that starts in a fresh copy with no packages, a cd of the install that
    // moves the serve command, the fetch of the test tool in the app start, and a start that
    // stops an install at the targeted-check limit.
    const { work, commit } = installWork();
    const run = (options) => {
      const root = servedRoot();
      return lock(root, work, { ...DRAFT, commit }, installRun(root, work, options));
    };
    const startOf = (options) => {
      const result = run(options);
      exitsWith(result, 0);
      return readJson(result.file).step_manifest.start;
    };
    assert.deepEqual(startOf(SERVED_SET), SERVED_START);
    assert.deepEqual(startOf({ ...SERVED_SET, commands: { test: 'npm test' } }),
      { command: 'npm start', port: 3000, minutes: 7 });
    // The install alone fits the 1000 characters of a command, and the start does not.
    const long = run({ commands: { install: 'x'.repeat(995) } });
    exitsWith(long, 3);
    assert.deepEqual(long.lines, ['Cut /start/command of the step manifest to at most 1000 ' +
      'characters.', '  It has 1016.', 'Checked nothing: the lock could not read its input.']);
  });

test('the app start runs the install whole, then the serve command, in sh and in bash', () => {
  // Catches: an install in brackets that bash reads as arithmetic, a comment of the install that
  // swallows the rest, a cd that moves the serve command, and a part of the serve command after
  // & that starts before the install ended, or after an install that failed.
  const { work, commit } = installWork();
  const at = next('app');
  fs.mkdirSync(path.join(at, 'sub'), { recursive: true });
  for (const [install, ends] of [['(sleep 0.2; echo installed)', true],
    ['cd sub && sleep 0.2 && echo installed', true], ['sleep 0.2; echo installed # again', true],
    ['echo installed; false', false]]) {
    const root = servedRoot(undefined, 'pwd & echo web; wait');
    const result = lock(root, work, { ...DRAFT, commit }, installRun(root, work,
      { commands: { install } }));
    exitsWith(result, 0);
    const { command } = readJson(result.file).step_manifest.start;
    for (const shell of ['sh', 'bash']) {
      const ran = childProcess.spawnSync(shell, ['-c', command], { cwd: at, encoding: 'utf8' });
      if (ran.error && ran.error.code === 'ENOENT') continue;
      assert.equal(ran.status === 0, ends, `${shell}: ${install}: ${ran.stderr}`);
      const [first, ...rest] = ran.stdout.trim().split('\n');
      assert.equal(first, 'installed', `${shell}: ${install}`);
      assert.deepEqual(rest.sort(), ends ? [at, 'web'] : [], `${shell}: ${install}`);
    }
  }
});

test('lock --verify takes an app start with and without the install, in Build and Verify', () => {
  // Catches: a Verify that refuses each lock from before the install was in start, so that it
  // records no finding and the work item never returns to Build for a new lock; and a start
  // of another command that passes with them.
  const { work, doc, old } = servedLock();
  const inBuild = (one) => {
    const server = stored(servedRoot(), 1, one);
    return verify(server, work, [], installRun(server, work, { ...SERVED_SET,
      pulls: { server, store: next('store') } }));
  };
  // inVerify verifies one in a session of Verify, whose start pulled the build plan or none.
  const inVerify = (one, plan) => {
    const root = stored(servedRoot(), 1, one);
    const { qory } = verifyOf(root, work);
    const file = path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json');
    const data = readJson(file);
    Object.assign(data.qory, { commands: SERVED_SET.commands, fetch: SERVED_SET.fetch,
      harness_extensions: { 'software-factory': SERVED_SET.settings },
      ...(plan ? { start_artifacts: root } : {}) });
    writeJson(file, data);
    return verify(root, work, [], qory);
  };
  for (const one of [doc, old]) {
    exitsWith(inBuild(one), 0);
    exitsWith(inVerify(one, true), 0);
    exitsWith(inVerify(one, false), 0);
  }
  const forged = clone(doc);
  forged.step_manifest.start.command = '(npm ci) && npm start';
  for (const result of [inBuild(forged), inVerify(forged, true)]) {
    exitsWith(result, 1);
    assert.match(result.lines[1], /^ {2}\/start\/command is "\(npm ci\) && npm start", and the /);
  }
});

test('the push of a relock takes the app start with the install, and no other command or limit',
  () => {
    // Catches: a relock that keeps the start without the install, another command in it, or
    // minutes above the full-suite limit; and a push or an end --offline of a start with an
    // image resolver that stops because its folder is no checkout.
    const { doc, old } = servedLock();
    const inputs = inputsWith(SERVED_SET.commands, SERVED_SET.settings);
    const data = readJson(inputs);
    data.qory.fetch = SERVED_SET.fetch;
    writeJson(inputs, data);
    // relock returns the folder files with doc after edit, and root, whose newest lock differs
    // from it, so that both checks read a relock.
    const relock = (edit) => {
      const one = clone(doc);
      edit(one.step_manifest.start);
      const files = next('files');
      writeJson(path.join(files, 'acceptance-lock.json'), one);
      const newest = clone(old);
      newest.step_manifest.start.minutes = 6;
      return { files, root: stored(servedRoot(), 1, newest) };
    };
    const pushOne = (edit) => {
      const { files, root } = relock(edit);
      return call({ cwd: pushStore(root, false, servedText('http://localhost:3000/')),
        artifacts: [] }, ['push', 'acceptance-lock', '--inputs', inputs,
        path.join(files, 'acceptance-lock.json')]);
    };
    const endOne = (edit) => {
      const { files, root } = relock(edit);
      // end --offline needs the folder of each version that the index lists.
      indexed(root, (index) => {
        index.artifacts = index.artifacts.filter((one) =>
          ['acceptance-criteria', 'build-plan', 'acceptance-lock'].includes(one.type));
      });
      const verdict = path.join(next('verdict'), 'verdict.json');
      writeJson(verdict, { verdict: 'passed' });
      const out = next('out');
      fs.mkdirSync(out);
      return call({ cwd: files, env: { HOME: os.tmpdir() }, home: os.tmpdir() }, ['end',
        '--offline', '--artifacts', files, '--store', root, '--verdict', verdict, '--out', out,
        '--run', 'run-1', '--inputs', inputs]);
    };
    exitsWith(pushOne(() => {}), 0);
    exitsWith(pushOne((start) => { start.resolve = RESOLVER; }), 0);
    exitsWith(endOne((start) => { start.resolve = RESOLVER; }), 0);
    exitsWith(endOne((start) => { start.resolve = 'sh resolve.sh'; }), 1);
    for (const edit of [(start) => Object.assign(start, old.step_manifest.start),
      (start) => { start.command = '(npm ci) && npm start'; },
      (start) => { start.minutes = 31; }, (start) => { start.resolve = 'sh resolve.sh'; }]) {
      const result = pushOne(edit);
      exitsWith(result, 1);
      assert.equal(result.lines[0], MANIFEST);
    }
  });

test('lock writes the step film with demo scenarios and an app, and only film has harness and variables', () => {
  // Catches: a lock of Build with demo scenarios that films nothing in Verify, a step film with
  // no app to film, and a check of the lock that gets the harness home.
  const work = working();
  const draft = clone(DRAFT);
  draft.commit = commitAll(work);
  // The testdata has version 1 of the demo scenarios.
  const without = (root) => {
    indexed(root, (index) => {
      index.artifacts = index.artifacts.filter((one) => one.type !== 'demo-scenarios');
    });
    return root;
  };
  const manifestOf = (root) => {
    const result = lock(root, work, draft);
    exitsWith(result, 0);
    return readJson(result.file);
  };
  const written = manifestOf(servedRoot());
  const manifest = written.step_manifest;
  // The step film has the full-suite limit, 60 minutes by default.
  assert.deepEqual(manifest.steps.at(-1), { id: 'film', command: 'node /opt/qory/harness/' +
    'modules/core/skills/running-a-workflow/checks.cjs film steps',
  result_file: '.qory/film-steps.json', read_only: [], harness: true, variables: true,
    minutes: 60 });
  assert.deepEqual(manifest.inputs, ['demo-script']);
  assert.equal(manifest.put_back.steps.includes('film'), false);
  // No demo scenarios, or no app: no step film.
  for (const root of [without(servedRoot()), artifacts()]) {
    const other = manifestOf(root).step_manifest;
    assert.equal(other.steps.some((one) => one.id === 'film'), false);
    assert.equal('inputs' in other, false);
  }
  // lock --verify takes the step film, with the plan and in Verify, and refuses harness on a
  // check.
  for (const qory of [undefined, 'verify']) {
    const verifyWith = (edit) => {
      const doc = clone(written);
      edit(doc.step_manifest);
      const root = servedRoot();
      stored(root, 1, doc);
      return qory ? verify(root, work, [], verifyOf(root, work).qory) : verify(root, work);
    };
    exitsWith(verifyWith(() => {}), 0);
    for (const member of ['harness', 'variables']) {
      const result = verifyWith((one) => { one.steps[0][member] = true; });
      exitsWith(result, 1);
      assert.equal(result.lines[1], `  /steps/0/${member} is true, and the lock ` +
        `${qory ? '' : 'and build-plan version 1 '}give${qory ? 's' : ''} null.`);
    }
  }
});

test('lock writes the highlight of the run into the command of the step film, and a check reads it back only in that form', () => {
  // Catches: a step film that draws its click rings in the harness's colour while the run gives
  // Qory Apiary's, a highlight that breaks out of the quotes of the command, and a stored
  // command that a check of the lock takes in another form.
  const work = working();
  const draft = clone(DRAFT);
  draft.commit = commitAll(work);
  const filmOf = (highlight) => {
    const qory = homeRun(servedRoot());
    const file = path.join(qory.env.QORY_HARNESS_HOME, 'inputs.json');
    writeJson(file, { ...readJson(file), ...(highlight === undefined ? {} : { highlight }) });
    const result = lock(servedRoot(), work, draft, qory);
    exitsWith(result, 0);
    return readJson(result.file);
  };
  const bare = 'node /opt/qory/harness/modules/core/skills/running-a-workflow/checks.cjs ' +
    'film steps';
  const written = filmOf('oklch(55% 0.2 250)');
  assert.equal(written.step_manifest.steps.at(-1).command,
    `${bare} --highlight 'oklch(55% 0.2 250)'`);
  // None, or one of other characters or longer than 64, gives the step the harness's.
  for (const other of [undefined, "red'; rm -rf ~; '", 'x'.repeat(65), 7, '-x']) {
    assert.equal(filmOf(other).step_manifest.steps.at(-1).command, bare, JSON.stringify(other));
  }
  const verifyWith = (command) => {
    const doc = clone(written);
    doc.step_manifest.steps.at(-1).command = command;
    const root = servedRoot();
    stored(root, 1, doc);
    return verify(root, work);
  };
  exitsWith(verifyWith(`${bare} --highlight 'oklch(55% 0.2 250)'`), 0);
  // Another valid colour passes too: the lock that a run wrote holds the colour of that run.
  exitsWith(verifyWith(`${bare} --highlight '#1d4ed8'`), 0);
  exitsWith(verifyWith(bare), 0);
  for (const command of [`${bare} --highlight 'red'; touch x '`, `${bare} --highlight red`,
    `${bare} --highlight 'red' && true`, `${bare} --highlight '${'x'.repeat(65)}'`]) {
    const result = verifyWith(command);
    exitsWith(result, 1);
    assert.match(result.lines[0], /the step manifest differs from the lock/, command);
  }
});

// The image resolver of the plugin docker-compose, which its app-images.json names.
const RESOLVER = 'node /opt/qory/harness/modules/docker-compose/resolve-images.cjs';

test('lock writes the image resolver of the one module whose files the lock\'s commit has', () => {
  // Catches: a start with no resolver, whose app pulls no image in Verify, a resolver of a
  // project of another tool, and a pick between two modules that both match.
  const lockAt = (files, extra) => {
    const work = working();
    for (const [name, text] of Object.entries(files)) writeJson(path.join(work, name), text);
    const draft = clone(DRAFT);
    draft.commit = commitAll(work);
    const qory = homeRun(servedRoot());
    if (extra) {
      writeJson(path.join(qory.env.QORY_HARNESS_HOME, 'modules', 'other-images',
        'app-images.json'), extra);
    }
    return lock(servedRoot(), work, draft, qory);
  };
  const result = lockAt({ 'compose.yaml': 'services: {}\n' });
  exitsWith(result, 0);
  assert.deepEqual(readJson(result.file).step_manifest.start, { command: 'npm start',
    port: 3000, minutes: 5, resolve: RESOLVER });
  // A compose file below the top folder marks no project.
  const below = lockAt({ 'deploy/compose.yaml': 'services: {}\n' });
  exitsWith(below, 0);
  assert.equal('resolve' in readJson(below.file).step_manifest.start, false);
  const two = lockAt({ Dockerfile: 'FROM node:22\n' },
    { command: 'node resolve.cjs', files: ['Dockerfile'] });
  exitsWith(two, 3);
  assert.deepEqual(two.lines.slice(0, 2), ['Keep one module with app-images.json for ' +
    '"Dockerfile".', '  docker-compose and other-images both match.']);
});

test('lock --verify reads the resolver at the lock\'s commit, also in Verify', () => {
  // Catches: a resolver read from the working folder, which a change that adds a compose file
  // after the lock turns into a step manifest that differs, and a changed resolver that
  // Verify runs.
  const work = working();
  writeJson(path.join(work, 'compose.yaml'), 'services: {}\n');
  const draft = clone(DRAFT);
  draft.commit = commitAll(work);
  const written = readJson(lock(servedRoot(), work, draft, homeRun(servedRoot())).file);
  assert.equal(written.step_manifest.start.resolve, RESOLVER);
  // The change removes the compose file and adds a Dockerfile.
  fs.rmSync(path.join(work, 'compose.yaml'));
  writeJson(path.join(work, 'Dockerfile'), 'FROM node:22\n');
  commitAll(work);
  const changed = clone(written);
  changed.step_manifest.start.resolve = 'sh resolve.sh';
  for (const [doc, status] of [[written, 0], [changed, 1]]) {
    const root = servedRoot();
    stored(root, 1, doc);
    for (const qory of [fakeQory(), verifyOf(root, work).qory]) {
      const result = verify(root, work, [], qory);
      exitsWith(result, status);
      if (status) {
        assert.match(result.lines[1], /^ {2}\/start\/resolve is "sh resolve\.sh", and the lock /);
      }
    }
  }
});

test('run locked in Verify reads an app that did not start as no result of each check', () => {
  // Catches: a failed app start read as a missing result of a step, which sends a member to
  // look for a fault of qory, and a second run with no app that shows a check as failing
  // without the change.
  const work = working();
  const draft = clone(DRAFT);
  draft.commit = commitAll(work);
  const written = readJson(lock(servedRoot(), work, draft, homeRun(servedRoot())).file);
  const root = servedRoot();
  stored(root, 1, written);
  const { qory, steps } = verifyOf(root, work);
  const run = (argv) => call({ cwd: work, artifacts: [root], env: qory.env }, argv);
  const cause = 'Fix the image resolver: it exited with 1.';
  const started = (pass, result) => writeJson(path.join(steps, pass, 'start.json'), { pass,
    result, seconds: 3, cause: result === 'started' ? null : cause, exit: null, signal: null,
    skipped: [], pulled: [] });
  started('first', 'failed');
  const first = run(['run', 'locked']);
  exitsWith(first, 1);
  assert.deepEqual(first.lines.slice(0, 2), [cause, '  The app did not start, so the locked ' +
    'check of ac-4 did not run.']);
  started('first', 'started');
  exitsWith(run(['run', 'locked']), 0, /: 1 green, 0 red\.$/);
  started('second', 'timed_out');
  const again = run(['run', 'locked', '--second-run']);
  exitsWith(again, 1, /: 0 same, 0 different, 1 with no result\.$/);
  assert.equal(again.lines[0], cause);
});

test('run locked in Verify keeps a check that qory stopped when the app ended as no result', () => {
  // Catches: a stopped step whose record lacks what matrix reads with the member ended.
  const work = working();
  const draft = clone(DRAFT);
  draft.commit = commitAll(work);
  const written = readJson(lock(servedRoot(), work, draft, homeRun(servedRoot())).file);
  const root = servedRoot();
  stored(root, 1, written);
  const { qory, steps } = verifyOf(root, work);
  const cause = 'Fix the app: it exited with 3 during the checks.';
  writeJson(path.join(steps, 'first', 'start.json'), { pass: 'first', result: 'started',
    cause: null, ended: { cause, exit: 3, signal: null, oom_killed: false } });
  const [step] = written.step_manifest.steps;
  const file = path.join(steps, 'first', step.id, 'result.json');
  writeJson(file, { ...readJson(file), state: 'stopped', stop: cause });
  const got = call({ cwd: work, artifacts: [root], env: qory.env }, ['run', 'locked']);
  exitsWith(got, 1, /: 0 green, 1 red\.$/);
  assert.equal(got.lines[0], cause);
  const reports = path.join(root, '.reports', 'runs');
  const record = readJson(path.join(reports, fs.readdirSync(reports).sort().at(-1)));
  assert.deepEqual([record.clean, record.checks[0].no_result, record.checks[0].stopped,
    record.checks[0].result_sha256], [true, true, true, sha(fs.readFileSync(file))]);
  // The second run has a result, and the first has none to compare it with.
  const again = call({ cwd: work, artifacts: [root], env: qory.env },
    ['run', 'locked', '--second-run']);
  exitsWith(again, 1, /: 0 same, 0 different, 1 with no result\.$/);
  assert.ok(!again.lines.some((line) => line.startsWith('Put back')), again.lines.join('\n'));
});
