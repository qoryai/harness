// Tests of the build ledger: the verbs step begin, step end and resume of the checks script,
// whose frame is in core, with the rules that running-a-software-workflow adds. scripts/check.sh
// runs them. Each test works in a new checkout with a qory stub, which the calls name, so
// that no /qory/qory of the machine runs: a push runs the push check of build-ledger and stores
// the version in a store folder, and a pull copies the store into the session's artifact
// folder.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const MODULES = path.join(__dirname, '../modules');
const SCRIPT = path.join(MODULES, 'core/skills/running-a-workflow/checks.cjs');
const PUSH = path.join(MODULES,
  'software-factory/skills/running-a-software-workflow/workflow-checks.cjs');
const { main } = require(SCRIPT);
const { watch, CHILD } = require('./first-line.js');
const { shSpawn } = require('./sh-fakes.js');
const composed = require('./composed-home.js');
const { pluginHome } = require(path.join(MODULES,
  'core/skills/running-a-workflow/lib/plugin.cjs'));

const H = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const T = '2026-11-15T10:00:00Z';
// The longest id of a row: fix: and 40 characters.
const LONG = `fix:${'a'.repeat(40)}`;

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// viaSh starts each fake qory in tmp through /bin/sh, for each call of the checks script.
const viaSh = shSpawn(tmp);
// PLUGIN is the plugin folder of a session that names none: <home>/modules/core of a harness
// home that qory composes. DECOY is the QORY_HARNESS_HOME of each session, a home whose
// inputs.json has another run_id: the checks read the home of the plugin folder only.
const PLUGIN = composed.compose(path.join(tmp, 'session-home'));
const DECOY = composed.decoy(path.join(tmp, 'decoy-home'));

let folders = 0;
const fresh = (name) => {
  const dir = path.join(tmp, `${name}-${++folders}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};

// listVersion adds version number of build-ledger, which the run run wrote, to the index.json
// at file, as qory lists a version that it stores. The qory stub runs it on each push.
function listVersion(file, number, run) {
  const fs = require('node:fs');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  let entry = index.artifacts.find((one) => one.type === 'build-ledger');
  if (!entry) {
    entry = { type: 'build-ledger', name: 'main', approved_version: null, versions: [] };
    index.artifacts.push(entry);
  }
  entry.versions.push({ id: `av_bl${number}_${process.pid}`, number: Number(number),
    writer: { kind: 'run', run_id: run || 'run-0' } });
  entry.newest_version = Math.max(...entry.versions.map((one) => one.number));
  const temporary = `${file}.${process.pid}`;
  fs.writeFileSync(temporary, JSON.stringify(index));
  fs.renameSync(temporary, file);
}

// work returns a new checkout with one commit, the files of a step's inputs, a store and a
// qory stub.
function work() {
  const w = {
    repo: fresh('repo'), store: fresh('store'), bin: fresh('bin'), inputs: [],
  };
  const home = fresh('home');
  const inputs = fresh('inputs');
  fs.writeFileSync(path.join(w.store, 'index.json'), JSON.stringify({ version: 1, artifacts: [] }));
  for (const name of ['plan.md', 'skill.md', 'agent.md']) {
    fs.writeFileSync(path.join(inputs, name), `The ${name} of the step.\n`);
    w.inputs.push(path.join(inputs, name));
  }
  w.env = {
    ...process.env, HOME: home, GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Sam Example', GIT_AUTHOR_EMAIL: 'sam@example.com',
    GIT_COMMITTER_NAME: 'Sam Example', GIT_COMMITTER_EMAIL: 'sam@example.com',
  };
  w.args = path.join(w.bin, 'args');
  fs.writeFileSync(path.join(w.bin, 'index.js'),
    `${listVersion}\nlistVersion(...process.argv.slice(2));\n`);
  w.qory = path.join(w.bin, 'qory');
  // A push runs the push check in the store, then stores the next version; with the file
  // fail-push it fails, and with stored-then-fail it stores the version and fails. Each push
  // and each pull adds a line to the file locks with the locks under .reports at that time. A
  // pull copies the versions and index.json into the artifact folder that ARTIFACTS names, and
  // fails with the file fail-pull. With no version, it copies no version, as qory at the
  // pinned commit does. A pull of a lock or of a verification prints the artifact folder,
  // which stays as the test wrote it, with an index.json when it has none. With fail-push,
  // fail-pull or fail-show, it prints the title line of qory before the error, as qory does.
  fs.writeFileSync(w.qory, `#!/bin/sh
printf '%s\\n' "$*" >> '${w.args}'
case "$1 $2 $3" in
'artifact push build-ledger')
  [ -e '${w.bin}/fail-push' ] &&
    { printf '🐝 qory\\nThe push failed: 503 unavailable.\\n' >&2; exit 1; }
  cd '${w.store}' || exit 1
  '${process.execPath}' '${PUSH}' push build-ledger "$4" >&2 || exit 1
  n=0
  for dir in build-ledger/main/v*; do [ -d "$dir" ] && n=$((n + 1)); done
  n=$((n + 1))
  mkdir -p "build-ledger/main/v$n" && cp "$4" "build-ledger/main/v$n/build-ledger.json"
  '${process.execPath}' '${w.bin}/index.js' '${w.store}/index.json' "$n" "$QORY_RUN_ID"
  held=$(ls "$ARTIFACTS/.reports" 2>/dev/null | grep '\\.lock$' | tr '\\n' ' ')
  echo "push:$held" >> '${w.bin}/locks'
  [ -e '${w.bin}/stored-then-fail' ] && { echo 'No response.' >&2; exit 1; }
  echo "Pushed build-ledger version $n."
  exit 0;;
'artifact pull build-ledger')
  [ -e '${w.bin}/fail-pull' ] && { printf '🐝 qory\\nThe pull failed.\\n' >&2; exit 1; }
  held=$(ls "$ARTIFACTS/.reports" 2>/dev/null | grep '\\.lock$' | tr '\\n' ' ')
  echo "pull:$held" >> '${w.bin}/locks'
  rm -rf "$ARTIFACTS/build-ledger"
  [ -d '${w.store}/build-ledger' ] && cp -R '${w.store}/build-ledger' "$ARTIFACTS/"
  cp '${w.store}/index.json' "$ARTIFACTS/index.json"
  echo "$ARTIFACTS/"
  exit 0;;
'artifact pull acceptance-lock'|'artifact pull verification')
  dir="\${ARTIFACTS:-$(git rev-parse --show-toplevel)/.qory/artifacts}"
  mkdir -p "$dir" && cd "$dir" || exit 1
  [ -f index.json ] || echo '{"artifacts":[]}' > index.json
  pwd
  exit 0;;
'work-item show'*)
  [ -e '${w.bin}/fail-show' ] && { printf '🐝 qory\\nSign in to qory first.\\n' >&2; exit 4; }
  [ -e '${w.bin}/kill-show' ] && kill -9 $$
  cat '${w.bin}/work-item.json'
  exit 0;;
esac
exit 9
`, { mode: 0o755 });
  fs.writeFileSync(path.join(w.bin, 'work-item.json'), JSON.stringify({ notes: [] }));
  git(w, 'init', '-q');
  commit(w, 'README.md', 'The shop.\n');
  return w;
}

function git(w, ...argv) {
  const ran = childProcess.spawnSync('git', ['-C', w.repo, ...argv], { env: w.env, encoding: 'utf8' });
  assert.equal(ran.status, 0, ran.stderr);
  return ran.stdout.trim();
}

const headOf = (w) => git(w, 'rev-parse', 'HEAD');

// commit writes text to file of the checkout and commits it, as an agent of a step does.
function commit(w, file, text) {
  fs.writeFileSync(path.join(w.repo, file), text);
  git(w, 'add', file);
  git(w, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', `Change ${file}`);
  return headOf(w);
}

// enterRun writes the inputs.json of the run run into the harness home of plugin, when plugin
// is in one, as qory writes it before a session: the checks take the run id from its
// qory.run_id. Its start_artifacts is "", a run with no store, so step begin with this file
// as --inputs reads the build plan of the artifact folder of the session. more has further
// members of qory, such as change_requests. It returns the path of the file, or null with no
// home.
function enterRun(plugin, run, more = {}) {
  const home = pluginHome(plugin);
  if (!home) return null;
  const file = path.join(home, 'inputs.json');
  fs.writeFileSync(file, JSON.stringify({ qory: { run_id: run, harness_extensions: {},
    start_commits: [], start_artifacts: '', ...more } }));
  return file;
}

// withInputs returns argv of a call in a run whose inputs.json is file: a step begin with
// files and no --inputs gets --inputs file before its files, as the skill gives it.
function withInputs(argv, file) {
  if (!file || argv[0] !== 'step' || argv[1] !== 'begin' || argv.length < 5 ||
    argv.includes('--inputs')) return argv;
  return [...argv.slice(0, 4), '--inputs', file, ...argv.slice(4)];
}

// session returns a call of the checks script from cwd, in a new run of qory, which has a new
// run id, unless run names one, and in a new artifact folder unless artifacts names one. number
// is the number of the session in its run, QORY_SESSION, which is unset by default. lockWait,
// when given, is the most milliseconds that a call waits for a lock. Each call first writes the
// run id and the members qory to the harness home of plugin (enterRun). QORY_RUN_ID, which the
// qory stub reads, is the same run id.
let runs = 0;
function session(w, { cwd = w.repo, plugin = PLUGIN,
  artifacts = fresh('artifacts'), run = `run-${++runs}`, number, lockWait, walled,
  qory = {} } = {}) {
  // step end of the step checks pulls the lock with the qory on PATH, the stub.
  const env = { ...w.env, ARTIFACTS: artifacts, QORY_RUN_ID: run,
    QORY_RUN_REPOSITORIES: 'example-org/shop', QORY_HARNESS_HOME: DECOY,
    PATH: `${w.bin}${path.delimiter}${process.env.PATH}` };
  delete env.QORY_SESSION;
  if (number !== undefined) env.QORY_SESSION = number;
  const call = (...argv) => {
    let out = '';
    let err = '';
    const first = watch();
    const status = main(withInputs(argv, enterRun(plugin, run, qory)), {
      cwd, artifacts: [artifacts], env, plugin, qory: w.qory, spawn: viaSh,
      ...(lockWait === undefined ? {} : { lockWait }), ...(walled ? { walled } : {}),
      out: { write: (text) => { out += text; } },
      err: { write: (text) => { err += text; } },
      firstLine: first.firstLine,
    });
    first.check(status, err);
    return { status, out, err, lines: out.split('\n').filter(Boolean) };
  };
  call.artifacts = artifacts;
  call.run = run;
  call.plugin = plugin;
  return call;
}

// resumed returns a session that ran resume, which pulled the ledger through /bin/sh.
function resumed(w, options) {
  const call = session(w, options);
  const before = viaSh.started.length;
  const result = call('resume');
  assert.equal(result.status, 0, result.out + result.err);
  assert.ok(viaSh.started.slice(before).some(([file, ...args]) => file === w.qory &&
    args.join(' ') === 'artifact pull build-ledger'), 'resume pulled the ledger without /bin/sh');
  return call;
}

// reviewedFile writes text as the file of the step id that its reviewer reads, and the report
// of the reviewer with findings for its SHA-256, of `{}` for the checks, a lock that lists no
// file. It returns the paths of both.
function reviewedFile(call, id, { text = '{}\n', findings = [] } = {}) {
  const [reviewer, name] = id === 'plan' ? ['plan-reviewer', 'build-plan.md']
    : ['check-reviewer', id === 'checks' ? 'acceptance-lock.json'
      : `.demo/${id.slice('script:'.length).replace(/#.*/, '')}.json`];
  const file = path.join(call.artifacts, name);
  const reported = path.join(call.artifacts, '.step-reports', reviewer,
    `${sha(id === 'checks' ? '{}' : text)}.json`);
  for (const one of [file, reported]) fs.mkdirSync(path.dirname(one), { recursive: true });
  fs.writeFileSync(file, text);
  fs.writeFileSync(reported, JSON.stringify({ reviewer, findings }));
  return { file, reported, reviewer };
}

// begin starts the step id, and writes the passing review of a step that has a reviewer.
function begin(call, w, id, inputs = w.inputs) {
  const result = call('step', 'begin', id, 'implement-plan', ...inputs);
  if (/^(?:plan|checks|script:)/.test(id)) reviewedFile(call, id);
  return result;
}

// report writes a report of an agent to .reports of the session.
function report(call, name, text) {
  const file = path.join(call.artifacts, '.reports', `${name}.md`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

const slug = (id) => id.replace(/[:#]/g, '-');

// deliver runs one step of id: begin, an agent's commit, and end done.
function deliver(call, w, id) {
  const begun = begin(call, w, id);
  assert.equal(begun.status, 0, begun.out);
  assert.match(begun.lines.at(-1), new RegExp(`^Run ${id} as pass \\d+: start its agent`));
  commit(w, `${slug(id)}.txt`, `The change of ${id}.\n`);
  const file = report(call, `software-developer-${slug(id)}`, `Built ${id}.\n\ndone\n`);
  const ended = call('step', 'end', id, 'done', '--report', file,
    '--attempt', 'software-developer,developer,balanced');
  assert.equal(ended.status, 0, ended.out);
  return ended;
}

// stored returns the newest ledger version of the store, and its number.
function stored(w) {
  const dir = path.join(w.store, 'build-ledger', 'main');
  const numbers = fs.existsSync(dir) ? fs.readdirSync(dir).map((n) => Number(n.slice(1))) : [];
  if (!numbers.length) return { number: 0, ledger: null };
  const number = Math.max(...numbers);
  const text = fs.readFileSync(path.join(dir, `v${number}`, 'build-ledger.json'), 'utf8');
  assert.equal(text, JSON.stringify(JSON.parse(text)), 'the ledger is one line of compact JSON');
  return { number, ledger: JSON.parse(text) };
}

// store writes ledger as the next version of the store, as an earlier session pushed it.
function store(w, ledger) {
  const number = stored(w).number + 1;
  const dir = path.join(w.store, 'build-ledger', 'main', `v${number}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'build-ledger.json'), JSON.stringify(ledger));
  listVersion(path.join(w.store, 'index.json'), number);
}

const pushes = (w) => (fs.existsSync(w.args) ? fs.readFileSync(w.args, 'utf8') : '')
  .split('\n').filter((line) => line.startsWith('artifact push')).length;

// OWN is the files of the harness that step begin adds to the files of a step deliverable: or
// fix: of implement-plan, after them: the skill of the workflow and the agent files of the
// developer and the debugger, which the plugin folders of PLUGIN link to this checkout.
const OWN = ['skills/workflow-implement-plan/SKILL.md', 'agents/software-developer.md',
  'agents/software-debugger.md'].map((one) => path.join(MODULES, 'software-factory', one));

// inputHash returns the hash of the inputs of such a step of w as step begin computes it: the
// SHA-256 of the JSON list of the SHA-256 of each file, then of each file of OWN.
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const hashes = (files) => files.map((file) => sha(fs.readFileSync(file)));
const inputHash = (w) => sha(JSON.stringify(hashes([...w.inputs, ...OWN])));

// fullLedger returns 100 done rows on the head of w, with no escalation.
function fullLedger(w) {
  const top = headOf(w);
  const row = (n) => ({
    id: `fix:f${n}`, pass: 1, kind: 'fix', workflow: 'implement-plan', inputs: inputHash(w),
    state: 'done', base: top, commit: top, attempts: [], replays: 0, started_at: T, ended_at: T,
  });
  return {
    steps: Array.from({ length: 100 }, (_, n) => row(n + 1)),
    escalations: [],
  };
}

// ---- The four tests of the task -----------------------------------------------------------

test('ledger: a session that stops after two of three deliverables resumes at the third', () => {
  const w = work();
  const first = session(w);
  assert.equal(first('resume').lines.at(-1), 'Read no ledger: 0 rows, 0 done, 0 escalations.');
  deliver(first, w, 'deliverable:d-1');
  deliver(first, w, 'deliverable:d-2');
  const head = headOf(w);
  // The session stops here. The next one pulls the ledger into a new artifact folder.
  const next = session(w);
  const again = next('resume');
  assert.equal(again.lines.at(-1), 'Read version 4 of the ledger: 2 rows, 2 done, 0 escalations.');
  for (const id of ['deliverable:d-1', 'deliverable:d-2']) {
    const replay = begin(next, w, id);
    assert.equal(replay.status, 0, replay.out);
    assert.equal(replay.lines.at(-1), `Replay ${id} from pass 1: start no agent and push nothing ` +
      'again; its report is above.');
    assert.equal(replay.lines[0], `Built ${id}.`);
  }
  const third = begin(next, w, 'deliverable:d-3');
  assert.equal(third.status, 0, third.out);
  assert.equal(third.lines.at(-1), 'Run deliverable:d-3 as pass 1: start its agent, then run step end.');
  const { ledger } = stored(w);
  assert.deepEqual(ledger.steps.map((row) => [row.id, row.pass, row.state, row.replays]), [
    ['deliverable:d-1', 1, 'done', 1],
    ['deliverable:d-2', 1, 'done', 1],
    ['deliverable:d-3', 1, 'running', 0],
  ]);
  assert.equal(ledger.steps[2].base, head);
  assert.equal(ledger.steps[0].report, 'Built deliverable:d-1.\n\ndone\n');
  assert.deepEqual(ledger.steps[0].attempts,
    [{ agent: 'software-developer', role: 'developer', tier: 'balanced', model: 'unknown' }]);
  // The draft at the top of the artifact folder has the bytes of the newest version.
  assert.equal(fs.readFileSync(path.join(next.artifacts, 'build-ledger.json'), 'utf8'),
    JSON.stringify(ledger));
});

test('ledger: step end adds the model of each start, from agent_models, model, or unknown', () => {
  // models ends a step with a start of the developer, with the name that a runtime gives it,
  // and of the debugger, in a run whose inputs.json has the members qory, and returns the
  // model of each attempt of the stored row.
  const models = (qory) => {
    const w = work();
    const call = resumed(w, { qory });
    assert.equal(begin(call, w, 'deliverable:d-1').status, 0);
    commit(w, 'd.txt', 'The change.\n');
    const ended = call('step', 'end', 'deliverable:d-1', 'done',
      '--attempt', 'harness:software-developer,developer,thinking',
      '--attempt', 'software-debugger,debugger,balanced');
    assert.equal(ended.status, 0, ended.out);
    const { attempts } = stored(w).ledger.steps[0];
    assert.deepEqual(attempts.map((one) => [one.agent, one.role, one.tier]), [
      ['software-developer', 'developer', 'thinking'],
      ['software-debugger', 'debugger', 'balanced']]);
    return attempts.map((one) => one.model);
  };
  // qory lists an agent by its bare name; one that it does not list has the session's model.
  assert.deepEqual(models({ model: 'main-model-x',
    agent_models: { 'software-developer': 'think-model-y' } }), ['think-model-y', 'main-model-x']);
  assert.deepEqual(models({ model: 'main-model-x', agent_models: {} }),
    ['main-model-x', 'main-model-x']);
  assert.deepEqual(models({ model: 'main-model-x' }), ['main-model-x', 'main-model-x']);
  // With no model of the session, an agent that qory does not list is unknown.
  assert.deepEqual(models({ agent_models: { 'software-developer': 'think-model-y' } }),
    ['think-model-y', 'unknown']);
  assert.deepEqual(models({}), ['unknown', 'unknown']);
  // A value that the ledger cannot take is unknown.
  assert.deepEqual(models({ model: 'mödel',
    agent_models: { 'software-developer': 'm'.repeat(101) } }), ['unknown', 'unknown']);
  assert.deepEqual(models({ model: 7, agent_models: [] }), ['unknown', 'unknown']);
});

test('ledger: --attempt takes an agent with the prefix of the runtime, and keeps the bare name', () => {
  const w = work();
  const call = resumed(w);
  assert.equal(begin(call, w, 'deliverable:d-1').status, 0);
  commit(w, 'd.txt', 'The change.\n');
  // A wrong name after the prefix, and a second prefix, are refused as before.
  for (const agent of ['harness:Software-developer', 'harness:harness:software-developer']) {
    const wrong = call('step', 'end', 'deliverable:d-1', 'done', '--attempt',
      `${agent},developer,thinking`);
    assert.equal(wrong.status, 2, agent);
    assert.match(wrong.err, /^Give --attempt as <agent>,<role>,<tier>/, agent);
  }
  const ended = call('step', 'end', 'deliverable:d-1', 'done',
    '--attempt', 'harness:software-developer,developer,thinking',
    '--attempt', 'software-debugger,debugger,balanced');
  assert.equal(ended.status, 0, ended.out);
  assert.deepEqual(stored(w).ledger.steps[0].attempts.map((one) => [one.agent, one.role]), [
    ['software-developer', 'developer'], ['software-debugger', 'debugger']]);
  // Each skill that defines <agent> of --attempt asks for the name without the prefix.
  for (const skill of ['workflow-implement-plan', 'running-a-software-workflow',
    'workflow-write-acceptance-checks', 'workflow-implement-fast-track']) {
    const text = fs.readFileSync(path.join(MODULES, 'software-factory/skills', skill, 'SKILL.md'),
      'utf8').replace(/\s+/g, ' ');
    assert.match(text, /--attempt[^.]*without the prefix of the runtime/, skill);
  }
});

test('ledger: an edit outside a step fails step begin or step end', () => {
  const w = work();
  const call = resumed(w);
  deliver(call, w, 'deliverable:d-1');
  const c1 = headOf(w);
  // A commit between two steps of the session: the next step begin refuses it before any row.
  commit(w, 'notes.txt', 'An edit of the main session.\n');
  const before = pushes(w);
  const refused = begin(call, w, 'deliverable:d-2');
  assert.equal(refused.status, 1, refused.out);
  assert.equal(refused.lines[0], `Return the checkout to ${c1.slice(0, 12)}, where ` +
    'deliverable:d-1 ended.');
  assert.match(refused.lines[1], /^ {2}The head [0-9a-f]{12} has a change that no step of this session made\.$/);
  assert.equal(refused.lines.at(-1), 'Started no row of deliverable:d-2: the ledger is unchanged.');
  assert.equal(pushes(w), before, 'step begin pushes nothing');
  // A file changed and not committed fails step end done.
  git(w, 'reset', '-q', '--hard', c1);
  assert.equal(begin(call, w, 'deliverable:d-2').status, 0);
  fs.writeFileSync(path.join(w.repo, 'README.md'), 'An edit that no step committed.\n');
  const dirty = call('step', 'end', 'deliverable:d-2', 'done');
  assert.equal(dirty.status, 1, dirty.out);
  assert.equal(dirty.lines[0], 'Commit each change in the step, or undo it.');
  assert.match(dirty.lines[1], /^ {2}1 file of the checkout differs from [0-9a-f]{12}, such as "README\.md"\.$/);
  assert.equal(dirty.lines.at(-1), 'Checked the step deliverable:d-2: the ledger is unchanged.');
  assert.equal(stored(w).ledger.steps[1].state, 'running');
  // step end failed records the failure with the edit, and no commit.
  assert.equal(call('step', 'end', 'deliverable:d-2', 'failed').status, 0);
  const failed = stored(w).ledger.steps[1];
  assert.equal(failed.state, 'failed');
  assert.equal(failed.commit, undefined);
  // The next step begin refuses the failed step's edit, an untracked file included, and names
  // the command that keeps it in a stash; a file under .qory stays where it is.
  fs.writeFileSync(path.join(w.repo, 'draft.txt'), 'An untracked file of the failed step.\n');
  fs.mkdirSync(path.join(w.repo, '.qory'), { recursive: true });
  fs.writeFileSync(path.join(w.repo, '.qory', 'note.json'), '{}');
  const before2 = pushes(w);
  const left = begin(call, w, 'deliverable:d-2');
  assert.equal(left.status, 0, left.out);
  assert.deepEqual(left.lines.slice(0, 2), ["Run git stash push --include-untracked -- ':/' " +
    "':!/[.]qory/*', then step begin again.",
    '  The failed step deliverable:d-2 left 2 files changed.']);
  assert.equal(pushes(w), before2, 'step begin pushes nothing');
  git(w, 'stash', 'push', '--include-untracked', '--', ':/', ':!/[.]qory/*');
  assert.equal(fs.existsSync(path.join(w.repo, '.qory', 'note.json')), true);
  assert.match(git(w, 'stash', 'show', '--include-untracked', '--name-only', 'stash@{0}'),
    /^README\.md\ndraft\.txt$/);
  const again = begin(call, w, 'deliverable:d-2');
  assert.equal(again.lines.at(-1), 'Run deliverable:d-2 as pass 2: start its agent, then run ' +
    'step end.');
  assert.equal(stored(w).ledger.steps[2].base, c1);
});

test('ledger: a change made before step begin and outside a step is refused', () => {
  const w = work();
  const call = resumed(w);
  // A file changed before the first step: no step of the session made it.
  fs.writeFileSync(path.join(w.repo, 'README.md'), 'An edit before the first step.\n');
  const refused = begin(call, w, 'deliverable:d-1');
  assert.equal(refused.status, 1, refused.out);
  assert.deepEqual(refused.lines, ['End the session, and keep the checkout as it is.',
    '  1 file changed outside a step, such as "README.md".',
    'Started no row of deliverable:d-1: the ledger is unchanged.']);
  assert.equal(pushes(w), 0, 'step begin pushes nothing');
  assert.equal(fs.readFileSync(path.join(w.repo, 'README.md'), 'utf8'),
    'An edit before the first step.\n');
  // A file changed after a done step: the row before it is no failed step.
  git(w, 'checkout', '-q', '--', 'README.md');
  deliver(call, w, 'deliverable:d-1');
  fs.writeFileSync(path.join(w.repo, 'new.txt'), 'An edit between two steps.\n');
  fs.writeFileSync(path.join(w.repo, 'other.txt'), 'A second one.\n');
  const between = begin(call, w, 'deliverable:d-2');
  assert.equal(between.status, 1, between.out);
  assert.deepEqual(between.lines.slice(0, 2), ['End the session, and keep the checkout as it is.',
    '  2 files changed outside a step, such as "new.txt".']);
});

test('ledger: a commit between resume and the first row is refused', () => {
  const w = work();
  const start = headOf(w);
  const call = resumed(w);
  const moved = commit(w, 'notes.txt', 'A commit after resume.\n');
  const refused = begin(call, w, 'deliverable:d-1');
  assert.equal(refused.status, 1, refused.out);
  assert.deepEqual(refused.lines, [`Return the checkout to ${start.slice(0, 12)}, where the ` +
    `session started.`, `  The head ${moved.slice(0, 12)} has a change that no step of this ` +
    'session made.', 'Started no row of deliverable:d-1: the ledger is unchanged.']);
  assert.equal(pushes(w), 0, 'step begin pushes nothing');
  git(w, 'reset', '-q', '--keep', start);
  assert.equal(begin(call, w, 'deliverable:d-1').status, 0);
  assert.equal(stored(w).ledger.steps[0].base, start);
});

test('ledger: a member\'s session that rewrote its commits between two steps begins at its head', () => {
  // Catches: a step that asks for a commit that the agent had to take out, and, for a commit
  // that only follows the last step, the line that no step made it left out.
  const member = { qory: { session: 1 }, walled: () => false };
  const machine = { qory: { session: 1 }, walled: () => true };
  // rewrite takes the last commit of at back and commits another file in its place.
  const rewrite = (at) => {
    git(at, 'reset', '-q', '--hard', 'HEAD~1');
    return commit(at, 'kept.txt', 'The change without the file outside the plan.\n');
  };
  const refused = (result, base, spot) => {
    assert.equal(result.status, 1, result.out);
    assert.equal(result.lines[0], `Return the checkout to ${base.slice(0, 12)}, where ${spot}.`);
  };
  for (const [options, inMember] of [[member, true], [machine, false]]) {
    // The commit at which the session started, and then the commit of a step of the session.
    const w = work();
    const origin = commit(w, 'left.txt', 'Changes of an earlier run.\n');
    const call = resumed(w, options);
    const first = rewrite(w);
    const one = begin(call, w, 'deliverable:d-1');
    if (inMember) {
      assert.equal(one.status, 0, one.out);
      assert.equal(stored(w).ledger.steps.at(-1).base, first);
      assert.equal(call('step', 'end', 'deliverable:d-1', 'failed').status, 0);
    } else {
      refused(one, origin, 'the session started');
    }
    const v = work();
    const later = resumed(v, options);
    deliver(later, v, 'deliverable:d-1');
    const made = headOf(v);
    const second = rewrite(v);
    const two = begin(later, v, 'deliverable:d-2');
    if (inMember) {
      assert.equal(two.status, 0, two.out);
      assert.equal(stored(v).ledger.steps.at(-1).base, second);
    } else {
      refused(two, made, 'deliverable:d-1 ended');
    }
  }
  // A step that began at the new head and failed left its commit, as without a rewrite. A done
  // step on that head takes the chain up again.
  const u = work();
  commit(u, 'left.txt', 'Changes of an earlier run.\n');
  const again = resumed(u, member);
  const kept = rewrite(u);
  assert.equal(begin(again, u, 'deliverable:d-1').status, 0);
  const half = commit(u, 'half.txt', 'Half of d-1.\n');
  assert.equal(again('step', 'end', 'deliverable:d-1', 'failed').status, 0);
  const left = begin(again, u, 'deliverable:d-1');
  assert.deepEqual(left.lines.slice(0, 2), [`Run git reset --keep ${kept}`,
    `  Then run step begin again: the failed step deliverable:d-1 left the commit ${
      half.slice(0, 12)}.`]);
  git(u, 'reset', '-q', '--keep', kept);
  deliver(again, u, 'deliverable:d-1');
  const ended = headOf(u);
  commit(u, 'extra.txt', 'A commit of no step.\n');
  refused(begin(again, u, 'deliverable:d-2'), ended, 'deliverable:d-1 ended');
  // A commit after the last step, with nothing rewritten, and a failed step stay as they were.
  const w = work();
  const start = headOf(w);
  const call = resumed(w, member);
  commit(w, 'extra.txt', 'A commit of no step.\n');
  refused(begin(call, w, 'deliverable:d-1'), start, 'the session started');
  git(w, 'reset', '-q', '--hard', start);
  assert.equal(begin(call, w, 'deliverable:d-1').status, 0);
  commit(w, 'half.txt', 'Half of d-1.\n');
  assert.equal(call('step', 'end', 'deliverable:d-1', 'failed').status, 0);
  assert.equal(begin(call, w, 'deliverable:d-1').lines[0], `Run git reset --keep ${start}`);
  // A history with no common commit is refused.
  git(w, 'checkout', '-q', '--orphan', 'other');
  commit(w, 'other.txt', 'Another history.\n');
  refused(begin(call, w, 'deliverable:d-1'), start, 'the session started');
  // Another folder of the run.
  const { w: two, f } = folderWork();
  commit(f, 'left.txt', 'Changes of an earlier run.\n');
  const both = resumed(two, { ...member, qory: { ...member.qory, ...FOLDERS() } });
  const head = rewrite(f);
  const begun = both('step', 'begin', 'deliverable:d-1', 'implement-plan', '--folder', 'r-2',
    ...two.inputs);
  assert.equal(begun.status, 0, begun.out);
  assert.equal(stored(two).ledger.steps.at(-1).base, head);
});

// A step of plan-implementation or write-acceptance-checks that did not end done runs as a new pass
// in the next round, a later session of the same run in the same artifact folder. Its
// reviewer's starts count by that pass, so the next round can start the reviewer again, while
// the count of the earlier pass stays used up.
test('ledger: the next round runs a failed step as a new pass, whose reviewer has its starts', () => {
  for (const [id, workflow, reviewer] of [['plan', 'plan-implementation', 'plan-reviewer'],
    ['checks', 'write-acceptance-checks', 'check-reviewer']]) {
    const w = work();
    const first = resumed(w, { number: '1' });
    const name = (pass) => `${workflow}-${pass}-${reviewer}`;
    assert.equal(first('step', 'begin', id, workflow, ...w.inputs).lines.at(-1),
      `Run ${id} as pass 1: start its agent, then run step end.`);
    reviewedFile(first, id);
    const counts = [1, 2, 3, 4].map(() => first('starts', first.run, name(1), '3').status);
    assert.deepEqual(counts, [0, 0, 0, 1]);
    assert.equal(first('step', 'end', id, 'failed').status, 0);
    const next = session(w, { artifacts: first.artifacts, run: first.run, number: '2' });
    assert.equal(next('resume').status, 0);
    assert.equal(next('step', 'begin', id, workflow, ...w.inputs).lines.at(-1),
      `Run ${id} as pass 2: start its agent, then run step end.`);
    assert.equal(next('starts', first.run, name(1), '3').status, 1);
    const started = next('starts', first.run, name(2), '3');
    assert.equal(started.status, 0, started.out);
    assert.equal(started.lines.at(-1), `${name(2)}: start 1 of 3.`);
  }
});

// plan-implementation pushes its plan with a review finding for a member left, records the step
// plan as failed with that version, and escalates. The next round, a later session of the same
// run, then runs plan as a new pass from the pushed plan: a done row with the same inputs would
// replay, and the round would pass with the findings unfixed.
test('ledger: a plan pushed with findings left is redone in the next round, not replayed', () => {
  for (const state of ['failed', 'done']) {
    const w = work();
    const first = resumed(w, { number: '1' });
    first('step', 'begin', 'plan', 'plan-implementation', ...w.inputs);
    reviewedFile(first, 'plan', { findings: [] });
    const planner = report(first, 'build-planner-1', 'The plan.\n\ndone\n');
    const ended = first('step', 'end', 'plan', state, '--report', planner,
      '--attempt', 'build-planner,planner,thinking', '--pushed', 'build-plan/main/1');
    assert.equal(ended.status, 0, ended.out);
    const row = stored(w).ledger.steps[0];
    assert.deepEqual([row.state, row.pushed],
      [state, [{ type: 'build-plan', name: 'main', version: 1 }]]);
    const next = session(w, { artifacts: first.artifacts, run: first.run, number: '2' });
    assert.equal(next('resume').status, 0);
    const begun = next('step', 'begin', 'plan', 'plan-implementation', ...w.inputs).lines.at(-1);
    assert.equal(begun, state === 'failed'
      ? 'Run plan as pass 2: start its agent, then run step end.'
      : 'Replay plan from pass 1: start no agent and push nothing again; its report is above.',
    state);
  }
});

test('ledger: a crash restart takes the next pass', () => {
  const w = work();
  const call = resumed(w);
  deliver(call, w, 'deliverable:d-1');
  assert.equal(begin(call, w, 'deliverable:d-2').status, 0);
  // The session stops while d-2 runs: its row stays running. The next session resumes.
  const next = session(w);
  const again = next('resume');
  assert.equal(again.status, 0, again.out);
  assert.deepEqual(again.lines.slice(0, -1), ['Run deliverable:d-2 again.', '  Its pass 1 of ' +
    'deliverable:d-2 stopped while it ran, so step begin starts pass 2.', 'Built: d-1.']);
  let { ledger } = stored(w);
  assert.equal(ledger.steps[1].state, 'failed');
  assert.equal(ledger.steps[1].commit, undefined);
  assert.match(begin(next, w, 'deliverable:d-1').lines.at(-1), /^Replay deliverable:d-1 from pass 1/);
  assert.equal(begin(next, w, 'deliverable:d-2').lines.at(-1),
    'Run deliverable:d-2 as pass 2: start its agent, then run step end.');
  commit(w, 'd-2.txt', 'The change of d-2.\n');
  assert.equal(next('step', 'end', 'deliverable:d-2', 'done').status, 0);
  ({ ledger } = stored(w));
  assert.deepEqual(ledger.steps.map((row) => [row.id, row.pass, row.state]), [
    ['deliverable:d-1', 1, 'done'],
    ['deliverable:d-2', 1, 'failed'],
    ['deliverable:d-2', 2, 'done'],
  ]);
});

test('ledger: after a crash, the next session stashes the crashed step\'s changes', () => {
  const w = work();
  const first = resumed(w);
  deliver(first, w, 'deliverable:d-1');
  const c1 = headOf(w);
  assert.equal(begin(first, w, 'deliverable:d-2').status, 0);
  // The session stops while d-2 runs, with a changed file and an untracked one.
  fs.writeFileSync(path.join(w.repo, 'README.md'), 'A change of the crashed step.\n');
  fs.writeFileSync(path.join(w.repo, 'part.txt'), 'A file of the crashed step.\n');
  // The next session of the same run, in the same artifact folder, gets the stash line.
  const next = session(w, { artifacts: first.artifacts, run: first.run });
  assert.equal(next('resume').status, 0);
  const left = begin(next, w, 'deliverable:d-2');
  assert.equal(left.status, 0, left.out);
  assert.deepEqual(left.lines, ["Run git stash push --include-untracked -- ':/' ':!/[.]qory/*', " +
    'then step begin again.', '  The failed step deliverable:d-2 left 2 files changed.',
  'Started no row of deliverable:d-2: the ledger is unchanged.']);
  git(w, 'stash', 'push', '--include-untracked', '--', ':/', ':!/[.]qory/*');
  const again = begin(next, w, 'deliverable:d-2');
  assert.equal(again.lines.at(-1), 'Run deliverable:d-2 as pass 2: start its agent, then run ' +
    'step end.');
  assert.equal(stored(w).ledger.steps.at(-1).base, c1);
  // A new run finds no mark of its run, so no step of it made a change after the crash.
  const v = work();
  const crashed = resumed(v);
  assert.equal(begin(crashed, v, 'plan').status, 0);
  fs.writeFileSync(path.join(v.repo, 'README.md'), 'A change of the crashed step.\n');
  const other = resumed(v);
  assert.deepEqual(begin(other, v, 'plan').lines.slice(0, 2), ['End the session, and keep the ' +
    'checkout as it is.', '  1 file changed outside a step, such as "README.md".']);
});

test('ledger: after a crash with a commit, the next session returns to the crashed base', () => {
  const w = work();
  const first = resumed(w);
  deliver(first, w, 'deliverable:d-1');
  const c1 = headOf(w);
  assert.equal(begin(first, w, 'deliverable:d-2').status, 0);
  // The session stops while d-2 runs, after a commit and with one more changed file.
  const left = commit(w, 'd-2.txt', 'A commit of the crashed step.\n');
  fs.writeFileSync(path.join(w.repo, 'README.md'), 'A change of the crashed step.\n');
  // resume records the head with the crashed commit as the start head; the first step begin
  // starts the session on the crashed step's base instead, after the stash.
  const next = session(w, { artifacts: first.artifacts, run: first.run });
  assert.equal(next('resume').status, 0);
  const mark = JSON.parse(fs.readFileSync(path.join(next.artifacts, '.reports', 'ledger.json'),
    'utf8'));
  assert.equal(mark.origin, left);
  assert.deepEqual(mark.crashed, ['deliverable:d-2\n1']);
  assert.deepEqual(begin(next, w, 'deliverable:d-2').lines.slice(0, 2), ['Run git stash push ' +
    "--include-untracked -- ':/' ':!/[.]qory/*', then step begin again.", '  The failed step ' +
    'deliverable:d-2 left 1 file changed.']);
  git(w, 'stash', 'push', '--include-untracked', '--', ':/', ':!/[.]qory/*');
  // A second resume in the session, as after a failed push, keeps the crash.
  assert.equal(next('resume').status, 0);
  const reset = begin(next, w, 'deliverable:d-2');
  assert.equal(reset.status, 0, reset.out);
  assert.deepEqual(reset.lines.slice(0, 2), [`Run git reset --keep ${c1}`,
    '  Then run step begin again: the failed step deliverable:d-2 left the commit ' +
      `${left.slice(0, 12)}.`]);
  git(w, 'reset', '-q', '--keep', c1.slice(0, 12));
  const run = begin(next, w, 'deliverable:d-2');
  assert.equal(run.lines.at(-1), 'Run deliverable:d-2 as pass 2: start its agent, then run ' +
    'step end.');
  assert.equal(stored(w).ledger.steps.at(-1).base, c1);
  // The crashed commit counts once: the next row goes on from the row of this session.
  commit(w, 'd-2.txt', 'The change of d-2.\n');
  assert.equal(next('step', 'end', 'deliverable:d-2', 'done').status, 0);
  const c2 = headOf(w);
  assert.equal(begin(next, w, 'deliverable:d-3').status, 0);
  assert.equal(stored(w).ledger.steps.at(-1).base, c2);
});

// ---- The chain of base ----------------------------------------------------------------------

test('ledger: the first row takes the head as its base', () => {
  const w = work();
  const call = resumed(w);
  const head = headOf(w);
  assert.equal(begin(call, w, 'plan').status, 0);
  assert.equal(stored(w).ledger.steps[0].base, head);
});

test('ledger: step end takes --inputs, as step begin does, and records the row', () => {
  const w = work();
  const call = resumed(w);
  assert.equal(begin(call, w, 'plan').status, 0);
  const ended = call('step', 'end', 'plan', 'failed', '--inputs', w.inputs[0]);
  assert.equal(ended.status, 0, ended.out);
  assert.equal(stored(w).ledger.steps[0].state, 'failed');
});

test('ledger: a new row has the run and the session that started it', () => {
  const w = work();
  // An unset QORY_SESSION counts as session 1, as the mark counts it.
  const first = resumed(w);
  assert.equal(begin(first, w, 'plan').status, 0);
  assert.equal(first('step', 'end', 'plan', 'failed').status, 0);
  // The next session of the same run, in the artifact folder of the first.
  const second = resumed(w, { run: first.run, number: '2', artifacts: first.artifacts });
  assert.equal(begin(second, w, 'checks').status, 0);
  assert.deepEqual(stored(w).ledger.steps.map((row) => [row.id, row.run, row.session]),
    [['plan', first.run, 1], ['checks', first.run, 2]]);
});

test('ledger: a row has qory.session of inputs.json when no variable gives the session', () => {
  const w = work();
  const call = resumed(w, { number: '', qory: { session: 2 } });
  assert.equal(begin(call, w, 'plan').status, 0);
  assert.equal(call('step', 'end', 'plan', 'failed').status, 0);
  assert.deepEqual(stored(w).ledger.steps.map((row) => [row.run, row.session]), [[call.run, 2]]);
});

// A row of a fix of a finding has the severity of the finding, from open-findings.json beside
// the inputs.json of --inputs, which qory writes: a finding that the file lacks, such as a
// finding of Verify, and a fix with no --inputs count as blocking.
test('ledger: a row of a fix of a finding has the severity that open-findings.json lists', () => {
  const w = work();
  const call = resumed(w);
  const folder = fresh('in');
  const inputs = path.join(folder, 'inputs.json');
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {}, start_commits: [],
    start_artifacts: '' } }));
  const finding = (id, severity) => ({ id, severity });
  fs.writeFileSync(path.join(folder, 'open-findings.json'), JSON.stringify({ round: 1,
    findings: [finding('f1', 'non-blocking'), finding('f2', 'blocking')] }));
  for (const [id, more] of [['deliverable:d-1', ['--inputs', inputs]],
    ['fix:f1', ['--inputs', inputs]], ['fix:f2', ['--inputs', inputs]],
    ['fix:f3', ['--inputs', inputs]], ['fix:f4', []]]) {
    const begun = begin(call, w, id, [...more, ...w.inputs]);
    assert.equal(begun.status, 0, begun.out + begun.err);
    assert.equal(call('step', 'end', id, 'failed').status, 0);
  }
  // An open-findings.json that cannot be read gives blocking.
  fs.writeFileSync(path.join(folder, 'open-findings.json'), '{"round":');
  assert.equal(begin(call, w, 'fix:f5', ['--inputs', inputs, ...w.inputs]).status, 0);
  assert.deepEqual(stored(w).ledger.steps.map((row) => [row.id, row.severity]),
    [['deliverable:d-1', undefined], ['fix:f1', 'non-blocking'], ['fix:f2', 'blocking'],
      ['fix:f3', 'blocking'], ['fix:f4', 'blocking'], ['fix:f5', 'blocking']]);
});

test('ledger: the fix of a point runs again after a second return, and replays within one', () => {
  // Catches: the step of the first return that answers the same failure of the second one.
  const { laterReturns } = require('../modules/core/skills/running-a-workflow/verbs/fixes.cjs');
  const w = work();
  const call = resumed(w);
  const returnsOf = (number, action, wall = { walled: () => true }) => {
    const root = fresh('returned');
    const dir = path.join(root, 'verdict', 'main', `v${number}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'verdict.json'), JSON.stringify({
      verdict: 'changes-requested', points: [{ text: 'The demo "Export the orders" failed in ' +
        'step 1.', action }] }));
    const version = { id: `av_${number}`, number };
    fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({ artifacts: [
      { type: 'verdict', name: 'main', versions: [{ ...version, stage_id: 'st_verify' }] }] }));
    return laterReturns({ cwd: w.top, env: {}, artifacts: [root],
      ...wall, spawn: () => ({ status: 0, stdout: JSON.stringify({
        stage: { id: 'st_build' }, inputs: [{ type: 'verdict', from: 'return', version }] }) }) },
    'demo check');
  };
  // Catches: a verdict of another process that sent the work item to the start of Build, and
  // that counts as the newest return of Verify, so that a failed demo has no finding.
  assert.deepEqual(returnsOf(14, 'go_back'), []);
  const idOf = (number, wall) => {
    const [{ points: [one, ...more] }] = returnsOf(number, 'run_again', wall);
    assert.deepEqual(more, []);
    return `fix:${one.id}`;
  };
  const [first, second] = [idOf(12), idOf(13)];
  assert.deepEqual([first, second], ['fix:f12001', 'fix:f13001']);
  // On the computer of a member, which has no wall, qory.session shows the run.
  assert.equal(idOf(12, { walled: () => false,
    plugin: composed.runHome(fresh('home'), { session: 1 }) }), first);
  deliver(call, w, first);
  assert.match(begin(call, w, first).lines.at(-1), /^Replay fix:f12001 from pass 1/);
  assert.doesNotMatch(begin(call, w, second).out, /Replay/);
});

// returned makes the verdict number of Verify, stored at the time at, with points, the return of
// the work item to Build, for call, a session in the wall of a run.
function returned(call, w, number, at, points) {
  const version = { id: `av_${number}`, number };
  const dir = path.join(call.artifacts, 'verdict', 'main', `v${number}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'verdict.json'),
    JSON.stringify({ verdict: 'changes-requested', points }));
  const file = path.join(call.artifacts, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  index.artifacts = [...index.artifacts.filter((one) => one.type !== 'verdict'),
    { type: 'verdict', name: 'main', approved_version: null, newest_version: number,
      versions: [{ ...version, stage_id: 'st_verify', at }] }];
  fs.writeFileSync(file, JSON.stringify(index));
  fs.writeFileSync(path.join(w.bin, 'work-item.json'), JSON.stringify({ notes: [],
    stage: { id: 'st_build' }, inputs: [{ type: 'verdict', from: 'return', version }] }));
}
const FAILED_DEMO = [{ text: 'The demo "Export the orders" failed in step 1.', action: 'run_again' }];

test('ledger: the fix of a finding runs again after a return with no points, and replays else', () => {
  // Catches: a finding that qory repeats under its id, whose step answers with its first pass, so
  // nobody repairs the second failure.
  const w = work();
  const later = new Date(Date.now() + 3600000).toISOString();
  const next = (...verdict) => {
    const call = resumed(w, { walled: () => true });
    returned(call, w, ...verdict);
    return call;
  };
  const first = next(12, '2026-01-01T09:00:00Z');
  deliver(first, w, 'fix:f9');
  assert.match(begin(first, w, 'fix:f9').lines.at(-1), /^Replay fix:f9 from pass 1/);
  assert.match(begin(next(13, later, FAILED_DEMO), w, 'fix:f9').lines.at(-1),
    /^Replay fix:f9 from pass 1/);
  assert.match(begin(next(14, later), w, 'fix:f9').lines.at(-1), /^Run fix:f9 as pass 2/);
});

test('ledger: answered of a finding decides whether its fix of an earlier session replays', () => {
  // Catches: a repair again of a finding that waits for Verify, and none of one whose reply was
  // never posted, whatever the time of the return.
  const later = new Date(Date.now() + 3600000).toISOString();
  for (const [answered, at, last] of [[true, later, /^Replay fix:f9 from pass 1/],
    [false, '2026-01-01T09:00:00Z', /^Run fix:f9 as pass 2/]]) {
    const w = work();
    const inputs = runInputs(w);
    fs.writeFileSync(path.join(path.dirname(inputs), 'open-findings.json'),
      JSON.stringify({ round: 2, findings: [{ id: 'f9', severity: 'blocking', answered }] }));
    const files = ['--inputs', inputs, ...w.inputs];
    const call = resumed(w, { walled: () => true });
    returned(call, w, 12, '2026-01-01T09:00:00Z');
    assert.equal(begin(call, w, 'fix:f9', files).status, 0);
    commit(w, 'fix.txt', 'The fix.\n');
    assert.equal(call('step', 'end', 'fix:f9', 'done', '--report', report(call,
      'software-developer-fix', 'Reply: fixed: Changed the reply.\ndone\n')).status, 0);
    // The file is of the start of the session, so its own row replays.
    assert.match(begin(call, w, 'fix:f9', files).lines.at(-1), /^Replay fix:f9 from pass 1/);
    const second = resumed(w, { walled: () => true });
    returned(second, w, 14, at);
    assert.match(begin(second, w, 'fix:f9', files).lines.at(-1), last);
  }
});

test('ledger: the step small-change runs again after a return with no points, and replays else', () => {
  // Catches: a locked check that fails twice with one cause gives the same open findings, so the
  // step that repairs them on the fast track answers with its first pass.
  const w = work();
  let call = resumed(w, { walled: () => true });
  const files = ['proposal.md', 'open-findings.json'].map((name) => path.join(fresh('in'), name));
  fs.writeFileSync(files[0], 'The proposal.\n');
  fs.writeFileSync(files[1], '{"findings":[{"id":"f9"}]}\n');
  const start = () => call('step', 'begin', 'small-change', 'implement-fast-track', '--notes',
    ...files).lines.at(-1);
  const pass = (number) => {
    assert.match(start(), new RegExp(`^Run small-change as pass ${number}: start its agent`));
    commit(w, 'change.txt', `The change of pass ${number}.\n`);
    const ended = call('step', 'end', 'small-change', 'done', '--report',
      report(call, `software-developer-small-change-${number}`, 'Changed the text.\n\ndone\n'));
    assert.equal(ended.status, 0, ended.out);
  };
  pass(1);
  assert.match(start(), /^Replay small-change from pass 1/);
  // The return came just after pass 1 started, so pass 2 is newer than it.
  const at = new Date(Date.parse(stored(w).ledger.steps[0].started_at) + 1).toISOString();
  for (const [number, points] of [[13, FAILED_DEMO], [14, undefined], [14, undefined]]) {
    call = resumed(w, { walled: () => true });
    returned(call, w, number, at, points);
    if (points) assert.match(start(), /^Replay small-change from pass 1/);
    else if (stored(w).ledger.steps.length === 1) pass(2);
    else assert.match(start(), /^Replay small-change from pass 2/);
  }
  assert.equal(stored(w).ledger.steps.length, 2);
});

test('ledger: after a failed row, the next row starts on the commit before it', () => {
  const w = work();
  const call = resumed(w);
  deliver(call, w, 'deliverable:d-1');
  const c1 = headOf(w);
  assert.equal(begin(call, w, 'deliverable:d-2').status, 0);
  commit(w, 'd-2.txt', 'A change that fails.\n');
  assert.equal(call('step', 'end', 'deliverable:d-2', 'failed').status, 0);
  const left = headOf(w);
  // The failed step's commit is no commit of a step: step begin refuses it.
  const refused = begin(call, w, 'deliverable:d-2');
  assert.equal(refused.status, 0, refused.out);
  assert.deepEqual(refused.lines.slice(0, 2), [`Run git reset --keep ${c1}`,
    '  Then run step begin again: the failed step deliverable:d-2 left the commit ' +
      `${left.slice(0, 12)}.`]);
  git(w, 'reset', '-q', '--keep', c1.slice(0, 12));
  assert.equal(begin(call, w, 'deliverable:d-2').lines.at(-1),
    'Run deliverable:d-2 as pass 2: start its agent, then run step end.');
  assert.equal(stored(w).ledger.steps[2].base, c1);
});

test('ledger: after a failed first row of a session, the next row starts on the start head', () => {
  const w = work();
  const call = resumed(w);
  const head = headOf(w);
  assert.equal(begin(call, w, 'plan').status, 0);
  const left = commit(w, 'plan.txt', 'A plan that fails.\n');
  assert.equal(call('step', 'end', 'plan', 'failed').status, 0);
  const refused = begin(call, w, 'plan');
  assert.equal(refused.status, 0, refused.out);
  assert.deepEqual(refused.lines.slice(0, 2), [`Run git reset --keep ${head}`,
    `  Then run step begin again: the failed step plan left the commit ${left.slice(0, 12)}.`]);
  git(w, 'reset', '-q', '--keep', head.slice(0, 12));
  assert.equal(begin(call, w, 'plan').status, 0);
  assert.equal(stored(w).ledger.steps[1].base, head);
  // resume records the head at which the session started, and the run id of the session.
  const mark = JSON.parse(fs.readFileSync(path.join(call.artifacts, '.reports', 'ledger.json'),
    'utf8'));
  assert.equal(mark.origin, head);
  assert.equal(mark.run, call.run);
  assert.equal(mark.session, 1);
});

test('ledger: a mark of an earlier session is refused until resume runs', () => {
  const w = work();
  const earlier = resumed(w);
  deliver(earlier, w, 'plan');
  // An unset QORY_SESSION counts as session 1 of the run.
  const same = session(w, { artifacts: earlier.artifacts, run: earlier.run, number: '1' });
  assert.equal(begin(same, w, 'checks').status, 0);
  assert.equal(same('step', 'end', 'checks', 'failed').status, 0);
  // The second session of the same run finds the mark of the first in the same artifact folder.
  const next = session(w, { artifacts: earlier.artifacts, run: earlier.run, number: '2' });
  for (const result of [begin(next, w, 'checks'), next('step', 'end', 'plan', 'done')]) {
    assert.equal(result.status, 3, result.out);
    assert.deepEqual(result.lines.slice(0, 2), ['Run checks.cjs resume first, once at the start ' +
      'of the session.', '  .reports/ledger.json is from an earlier session.']);
  }
  assert.equal(next('resume').status, 0);
  assert.equal(begin(next, w, 'checks').status, 0);
  // Session 2 of another run is another session too.
  const other = session(w, { artifacts: earlier.artifacts, number: '2' });
  assert.equal(other('step', 'end', 'checks', 'failed').status, 3);
  // A number that is no number of a session exits 3.
  const wrong = session(w, { number: '0' })('resume');
  assert.equal(wrong.status, 3, wrong.out);
  assert.deepEqual(wrong.lines.slice(0, 2), ['Run step and resume in a session of qory.',
    '  QORY_SESSION is not a whole number from 1 to 999999: "0".']);
  assert.equal(session(w, { number: '1000000' })('resume').status, 3);
  // An empty QORY_SESSION counts as 1, as an unset one does.
  const empty = session(w, { artifacts: earlier.artifacts, run: earlier.run, number: '' });
  assert.equal(empty('resume').status, 0);
  const unset = begin(session(w, { artifacts: earlier.artifacts, run: earlier.run }), w, 'plan');
  assert.equal(unset.status, 0, unset.out);
  assert.match(unset.lines.at(-1), /^Replay plan from pass 1: /);
});

test('ledger: step and resume take the run id from inputs.json of the harness home', () => {
  const w = work();
  // resume runs verb from plugin with QORY_RUN_ID set to run-decoy, which counts for nothing.
  // step ends a step in the artifact folder of marked, which has the mark of resume.
  let marked;
  const resume = (plugin, verb = 'resume') => {
    const artifacts = verb === 'resume' ? fresh('artifacts') : marked;
    const env = { ...w.env, ARTIFACTS: artifacts, QORY_RUN_ID: 'run-decoy',
      QORY_HARNESS_HOME: DECOY };
    let out = '';
    const first = watch();
    const status = main(verb === 'resume' ? ['resume'] : ['step', 'end', 'plan', 'done'], {
      cwd: w.repo, artifacts: [artifacts], env, plugin, qory: w.qory, spawn: viaSh,
      out: { write: (text) => { out += text; } }, err: { write: () => {} },
      firstLine: first.firstLine,
    });
    first.check(status);
    return { status, out, artifacts, lines: out.split('\n').filter(Boolean) };
  };
  // In a run, the mark has qory.run_id of the home, not QORY_RUN_ID.
  const run = resume(composed.runHome(fresh('home'), { run_id: 'run-home' }));
  assert.equal(run.status, 0, run.out);
  marked = run.artifacts;
  const mark = JSON.parse(fs.readFileSync(path.join(marked, '.reports', 'ledger.json'), 'utf8'));
  assert.equal(mark.run, 'run-home');
  for (const verb of ['resume', 'step']) {
    // A harness home with no inputs.json is a session outside a run: no session starts.
    const outside = resume(composed.compose(fresh('home')), verb);
    assert.equal(outside.status, 3, outside.out);
    assert.deepEqual(outside.lines.slice(0, 2), ['Run step and resume in a run of qory.',
      '  The session is in no run that qory started, so the ledger cannot tell one session ' +
      'from the next.']);
    // A plugin folder in no harness home is no session outside a run: it exits 3 with its fix.
    const homeless = resume(path.join(MODULES, 'core'), verb);
    assert.equal(homeless.status, 3, homeless.out);
    assert.deepEqual(homeless.lines.slice(0, 1), ['Run step and resume in a session that qory ' +
      'launched: this checks.cjs is in no harness home.']);
    // An inputs.json without qory.run_id is no session outside a run either.
    for (const qory of [{}, { run_id: '' }, { run_id: 7 }]) {
      const plugin = composed.runHome(fresh('home'), { run_id: undefined, ...qory });
      const unset = resume(plugin, verb);
      assert.equal(unset.status, 3, unset.out);
      assert.deepEqual(unset.lines.slice(0, 2), ['Restore $QORY_HARNESS_HOME/inputs.json as qory ' +
        'wrote it, then step and resume again.', '  inputs.json has no member qory.run_id, which ' +
        'qory writes, so the start of the run is unknown.']);
    }
  }
});

test('ledger: a commit between two sessions starts the next session on the head', () => {
  const w = work();
  const first = resumed(w);
  deliver(first, w, 'deliverable:d-1');
  const between = commit(w, 'change.txt', 'A commit between two sessions.\n');
  const next = resumed(w);
  assert.equal(begin(next, w, 'deliverable:d-2').status, 0);
  assert.equal(stored(w).ledger.steps[1].base, between);
});

// runInputs writes the inputs.json of a run on the checkout of w, with branchBase as
// qory.branch_base when set, and returns its path.
function runInputs(w, branchBase) {
  const file = path.join(fresh('in'), 'inputs.json');
  fs.writeFileSync(file, JSON.stringify({ track: 'standard', qory: { harness_extensions: {},
    start_commits: [{ path: w.repo, commit: headOf(w) }], start_artifacts: '',
    ...(branchBase ? { branch_base: branchBase } : {}) } }));
  return file;
}

// attempt runs the step small-change of a session of the fast track, as implement-fast-track
// does: with the commit of file when file is set, and done, else failed with no commit. Each
// call has other inputs, as an attempt on a new proposal has. It returns the head.
let attempts = 0;
function attempt(w, file) {
  const call = resumed(w);
  const proposal = path.join(fresh('proposal'), 'proposal.md');
  fs.writeFileSync(proposal, `The proposal of attempt ${++attempts}.\n`);
  const begun = call('step', 'begin', 'small-change', 'implement-fast-track', proposal);
  assert.equal(begun.status, 0, begun.out);
  assert.match(begun.lines.at(-1), /^Run small-change as pass \d+: start its agent/);
  if (file) commit(w, file, `A file of attempt ${attempts}.\n`);
  const ended = call('step', 'end', 'small-change', file ? 'done' : 'failed', '--report',
    report(call, `software-developer-small-change-${attempts}`, 'Changed the text.\n\ndone\n'));
  assert.equal(ended.status, 0, ended.out);
  return headOf(w);
}

const DUE = 'Revert the attempt: the build ledger has a step small-change with no done step ' +
  'revert after it.';
const REVERTED = 'Nothing to revert: the step revert is done after the newest step small-change ' +
  'of the build ledger.';

// revert does "The revert of a Fast track attempt" of plan-implementation in the session call:
// the question, and when a revert is due, the step revert with the ledger of the session as
// its one file, and the call. It returns { due, begun, reverted }, the three results.
function revert(call, inputs) {
  const due = call('revert-attempt', '--inputs', inputs, '--due');
  assert.equal(due.status, 0, due.out + due.err);
  if (due.lines.at(-1) !== DUE) return { due };
  const begun = call('step', 'begin', 'revert', 'plan-implementation', '--inputs', inputs,
    path.join(call.artifacts, '.reports', 'build-ledger.json'));
  assert.equal(begun.status, 0, begun.out);
  return { due, begun, reverted: call('revert-attempt', '--inputs', inputs) };
}

test('ledger: the step revert takes each fast-track attempt back once, and a later run reverts nothing', () => {
  const w = work();
  const cut = headOf(w);
  const tree = git(w, 'rev-parse', `${cut}^{tree}`);
  // The target moves after the branch was cut, and the attempt changes two files.
  const branch = git(w, 'symbolic-ref', '--short', 'HEAD');
  git(w, 'checkout', '-q', '-b', 'target');
  commit(w, 'newer.txt', 'A newer file of the target.\n');
  git(w, 'checkout', '-q', branch);
  commit(w, 'README.md', 'The shop, changed by the attempt.\n');
  const tried = attempt(w, 'attempt.txt');
  // The first run after the switch: the ledger has the step of the fast track and no revert.
  const first = resumed(w);
  const inputs = runInputs(w, { commit: cut, tree });
  const one = revert(first, inputs);
  assert.equal(one.begun.lines.at(-1), 'Run revert as pass 1: start its agent, then run step end.');
  assert.equal(one.reverted.status, 0, one.reverted.out + one.reverted.err);
  const made = headOf(w);
  assert.equal(git(w, 'rev-parse', 'HEAD^'), tried);
  assert.equal(git(w, 'rev-parse', 'HEAD^{tree}'), tree);
  for (const file of ['newer.txt', 'attempt.txt']) {
    assert.equal(fs.existsSync(path.join(w.repo, file)), false, file);
  }
  // The row needs no report and no review, and has the revert commit.
  const ended = first('step', 'end', 'revert', 'done');
  assert.equal(ended.status, 0, ended.out);
  const row = stored(w).ledger.steps.at(-1);
  assert.deepEqual([row.id, row.kind, row.state, row.base, row.commit],
    ['revert', 'revert', 'done', tried, made]);
  // The artifact folder has no feedback, so the row has no highest id of a point.
  assert.equal(Object.hasOwn(row, 'last_point'), false);
  // The session goes on from the revert commit, and builds on it.
  deliver(first, w, 'deliverable:d-1');
  const built = headOf(w);
  // A later run reverts nothing, with the question or without it: the built change stays, and
  // the ledger gets no row.
  const later = resumed(w);
  const rows = stored(w).ledger.steps.length;
  const again = runInputs(w, { commit: cut, tree });
  assert.deepEqual(revert(later, again).due.lines, [REVERTED]);
  assert.deepEqual(later('revert-attempt', '--inputs', again).lines, [REVERTED]);
  assert.equal(headOf(w), built);
  assert.equal(stored(w).ledger.steps.length, rows);
  // A second attempt after a later switch: its step is newer than the done revert, so the
  // next run reverts again, as pass 2 and with no replay of pass 1, whose commit the head
  // still follows.
  const second = attempt(w, 'second.txt');
  const next = resumed(w);
  const two = revert(next, runInputs(w, { commit: cut, tree }));
  assert.equal(two.begun.lines.at(-1), 'Run revert as pass 2: start its agent, then run step end.');
  assert.equal(two.reverted.status, 0, two.reverted.out + two.reverted.err);
  assert.equal(git(w, 'rev-parse', 'HEAD^'), second);
  assert.equal(git(w, 'rev-parse', 'HEAD^{tree}'), tree);
  assert.equal(next('step', 'end', 'revert', 'done').status, 0);
  assert.deepEqual(stored(w).ledger.steps.filter((one) => one.id === 'revert')
    .map((one) => [one.pass, one.state, one.commit]), [[1, 'done', made], [2, 'done', headOf(w)]]);
  assert.deepEqual(revert(resumed(w), runInputs(w, { commit: cut, tree })).due.lines, [REVERTED]);
});

// The fix of a point on the fast track, then a switch to Standard: the step of the point runs
// again with the same inputs, as a new pass, because the revert took its change back. The
// same workflow and file keep the inputs the same, so only the revert stops the replay.
test('ledger: after the revert of a switch, a point fixed on the fast track runs again', () => {
  const w = work();
  const cut = headOf(w);
  const tree = git(w, 'rev-parse', `${cut}^{tree}`);
  attempt(w, 'attempt.txt');
  const fast = resumed(w);
  const feedback = path.join(fresh('feedback'), 'feedback.json');
  fs.writeFileSync(feedback, '{"sources":[],"points":[]}\n');
  const begun = fast('step', 'begin', 'fix:p1', 'implement-fast-track', feedback);
  assert.match(begun.lines.at(-1), /^Run fix:p1 as pass 1: /);
  commit(w, 'point.txt', 'The change of p1.\n');
  assert.equal(fast('step', 'end', 'fix:p1', 'done', '--report', report(fast,
    'software-developer-fix-p1', 'Reply: fixed: The button reads Okay.\ndone\n')).status, 0);
  // A run with one folder has no other folder to record.
  assert.equal(Object.hasOwn(stored(w).ledger.steps.at(-1), 'folder_bases'), false);
  const standard = resumed(w);
  // The feedback in the artifact folder has two points: the revert records the highest id.
  const index = path.join(standard.artifacts, 'index.json');
  const pulled = JSON.parse(fs.readFileSync(index, 'utf8'));
  pulled.artifacts.push({ type: 'feedback', name: 'main', approved_version: null,
    newest_version: 1, versions: [{ id: 'av_feedback1', number: 1,
      writer: { kind: 'run', run_id: 'run-0' }, files: [] }] });
  fs.writeFileSync(index, JSON.stringify(pulled));
  const sortedFile = path.join(standard.artifacts, 'feedback', 'main', 'v1', 'feedback.json');
  fs.mkdirSync(path.dirname(sortedFile), { recursive: true });
  fs.writeFileSync(sortedFile, JSON.stringify({ sources: [{ kind: 'note', id: 'gd_1', at: T,
    text: 'Okay, and send it twice.' }], points: [{ id: 'p1', source: 'gd_1', quote: 'Okay',
    sort: 'fix', change: 'The button reads Okay.' }, { id: 'p2', source: 'gd_1',
    quote: 'send it twice', sort: 'outside', change: 'Send the order twice.' }] }));
  const one = revert(standard, runInputs(w, { commit: cut, tree }));
  assert.equal(one.reverted.status, 0, one.reverted.out + one.reverted.err);
  assert.equal(standard('step', 'end', 'revert', 'done').status, 0);
  assert.equal(stored(w).ledger.steps.at(-1).last_point, 'p2');
  assert.equal(fs.existsSync(path.join(w.repo, 'point.txt')), false);
  const again = standard('step', 'begin', 'fix:p1', 'implement-fast-track', feedback);
  assert.equal(again.status, 0, again.out);
  assert.match(again.lines.at(-1), /^Run fix:p1 as pass 2: start its agent/);
});

// A work item that goes from the fast track to Standard and back: the revert of the switch
// took back the steps of the fast track before it, so the next fast session runs them again
// with the same inputs, as new passes, and a step done after the revert still replays.
test('ledger: back on the fast track after a revert, steps before the revert run again', () => {
  const w = work();
  const cut = headOf(w);
  const tree = git(w, 'rev-parse', `${cut}^{tree}`);
  const proposal = path.join(fresh('proposal'), 'proposal.md');
  fs.writeFileSync(proposal, 'The proposal of the round trip.\n');
  const feedback = path.join(fresh('feedback'), 'feedback.json');
  fs.writeFileSync(feedback, '{"sources":[],"points":[]}\n');
  // step runs id of implement-fast-track with file, commits name, and ends it done.
  const step = (call, id, file, name, workflow = 'implement-fast-track') => {
    const begun = call('step', 'begin', id, workflow, file);
    assert.equal(begun.status, 0, begun.out);
    commit(w, name, `The change of ${name}.\n`);
    const ended = call('step', 'end', id, 'done', '--report', report(call,
      `software-developer-${slug(id)}-${name}`, `Reply: fixed: Changed ${name}.\ndone\n`));
    assert.equal(ended.status, 0, ended.out);
    return begun.lines.at(-1);
  };
  const fast = resumed(w);
  step(fast, 'small-change', proposal, 'change.txt');
  step(fast, 'fix:p1', feedback, 'point.txt');
  const standard = resumed(w);
  const one = revert(standard, runInputs(w, { commit: cut, tree }));
  assert.equal(one.reverted.status, 0, one.reverted.out + one.reverted.err);
  assert.equal(standard('step', 'end', 'revert', 'done').status, 0);
  const second = path.join(fresh('feedback'), 'feedback.json');
  fs.writeFileSync(second, '{"sources":[],"points":[{"id":"p2"}]}\n');
  assert.match(step(standard, 'fix:p2', second, 'standard.txt', 'implement-plan'),
    /^Run fix:p2 as pass 1: /);
  // Back on the fast track: the same inputs run as new passes, and the fix of Standard stays.
  const again = resumed(w);
  assert.match(step(again, 'small-change', proposal, 'change-2.txt'),
    /^Run small-change as pass 2: /);
  assert.match(step(again, 'fix:p1', feedback, 'point-2.txt'), /^Run fix:p1 as pass 2: /);
  const kept = again('step', 'begin', 'fix:p2', 'implement-plan', second);
  assert.equal(kept.status, 0, kept.out);
  assert.match(kept.lines.at(-1), /^Replay fix:p2 from pass 1: /);
  // A later session replays the fast-track passes after the revert.
  assert.match(resumed(w)('step', 'begin', 'small-change', 'implement-fast-track', proposal)
    .lines.at(-1), /^Replay small-change from pass 2: /);
});

test('ledger: a done revert whose commit qory did not push is due again', () => {
  const w = work();
  const cut = headOf(w);
  const tree = git(w, 'rev-parse', `${cut}^{tree}`);
  const tried = attempt(w, 'attempt.txt');
  const first = resumed(w);
  const one = revert(first, runInputs(w, { commit: cut, tree }));
  assert.equal(one.reverted.status, 0, one.reverted.out + one.reverted.err);
  assert.equal(first('step', 'end', 'revert', 'done').status, 0);
  // qory did not push the revert commit, so the next session starts on the attempt again.
  git(w, 'reset', '-q', '--hard', tried);
  const next = resumed(w);
  const two = revert(next, runInputs(w, { commit: cut, tree }));
  assert.equal(two.due.lines.at(-1), DUE);
  assert.equal(two.begun.lines.at(-1), 'Run revert as pass 2: start its agent, then run step end.');
  assert.equal(two.reverted.status, 0, two.reverted.out + two.reverted.err);
  assert.equal(git(w, 'rev-parse', 'HEAD^'), tried);
  assert.equal(git(w, 'rev-parse', 'HEAD^{tree}'), tree);
});

// shallow moves the checkout of w to a new checkout of depth 1 on the branch work at the first
// of commits, with each of commits fetched at depth 1, as qory fetches the work branch and the
// commit where it was cut.
function shallow(w, ...commits) {
  const from = w.repo;
  w.repo = fresh('shallow');
  git(w, 'init', '-q');
  for (const one of commits) git(w, 'fetch', '-q', '--depth', '1', `file://${from}`, one);
  git(w, 'checkout', '-q', '-b', 'work', commits[0]);
  assert.equal(git(w, 'rev-parse', '--is-shallow-repository'), 'true');
}

test('ledger: in a checkout of depth 1, built commits after a done revert keep it done', () => {
  const w = work();
  const cut = headOf(w);
  const tree = git(w, 'rev-parse', `${cut}^{tree}`);
  attempt(w, 'attempt.txt');
  const first = resumed(w);
  assert.equal(revert(first, runInputs(w, { commit: cut, tree })).reverted.status, 0);
  assert.equal(first('step', 'end', 'revert', 'done').status, 0);
  deliver(first, w, 'deliverable:d-1');
  const built = headOf(w);
  // A later round, such as after Verify returns the work item to Build, has no history below
  // the head.
  shallow(w, built, cut);
  const later = resumed(w);
  const inputs = runInputs(w, { commit: cut, tree });
  assert.deepEqual(revert(later, inputs).due.lines, [REVERTED]);
  assert.deepEqual(later('revert-attempt', '--inputs', inputs).lines, [REVERTED]);
  assert.equal(headOf(w), built);
});

test('ledger: in a checkout of depth 1, a revert that qory did not push is due again', () => {
  const w = work();
  const cut = headOf(w);
  const tree = git(w, 'rev-parse', `${cut}^{tree}`);
  const tried = attempt(w, 'attempt.txt');
  const first = resumed(w);
  assert.equal(revert(first, runInputs(w, { commit: cut, tree })).reverted.status, 0);
  assert.equal(first('step', 'end', 'revert', 'done').status, 0);
  // The next run starts at the attempt again, the base of the revert row.
  shallow(w, tried, cut);
  const next = resumed(w);
  const two = revert(next, runInputs(w, { commit: cut, tree }));
  assert.equal(two.due.lines.at(-1), DUE);
  assert.equal(two.begun.lines.at(-1), 'Run revert as pass 2: start its agent, then run step end.');
  assert.equal(two.reverted.status, 0, two.reverted.out + two.reverted.err);
  assert.equal(git(w, 'rev-parse', 'HEAD^'), tried);
  assert.equal(git(w, 'rev-parse', 'HEAD^{tree}'), tree);
  assert.equal(next('step', 'end', 'revert', 'done').status, 0);
});

test('ledger: a standard work item with no step of the fast track reverts nothing', () => {
  const w = work();
  const cut = headOf(w);
  const inputs = () => runInputs(w, { commit: cut, tree: git(w, 'rev-parse', `${cut}^{tree}`) });
  const NONE = 'Nothing to revert: the build ledger has no step small-change.';
  // The first run of the work item, which has no ledger yet.
  const first = resumed(w);
  assert.deepEqual(revert(first, inputs()).due.lines, [NONE]);
  // A member moved a standard build back: its steps are no step of the fast track.
  deliver(first, w, 'deliverable:d-1');
  const built = headOf(w);
  const later = resumed(w);
  const again = inputs();
  assert.deepEqual(revert(later, again).due.lines, [NONE]);
  const run = later('revert-attempt', '--inputs', again);
  assert.equal(run.status, 0, run.out + run.err);
  assert.deepEqual(run.lines, [NONE]);
  assert.equal(headOf(w), built);
  assert.deepEqual(stored(w).ledger.steps.map((one) => one.id), ['deliverable:d-1']);
});

test('ledger: a head with the tree of the branch cut, and no qory.branch_base, get no commit', () => {
  const w = work();
  const cut = headOf(w);
  // The commits of the attempt never reached the branch: the step is done with no commit.
  attempt(w, null);
  const call = resumed(w);
  const same = runInputs(w, { commit: cut, tree: git(w, 'rev-parse', `${cut}^{tree}`) });
  const nothing = revert(call, same).reverted;
  assert.equal(nothing.status, 0, nothing.out + nothing.err);
  assert.match(nothing.lines.at(-1), /^Nothing to revert: HEAD has the tree of /);
  assert.equal(call('step', 'end', 'revert', 'done').status, 0);
  assert.equal(headOf(w), cut);
  const done = stored(w).ledger.steps.at(-1);
  assert.deepEqual([done.id, done.state, done.base, done.commit], ['revert', 'done', cut, cut]);
  assert.deepEqual(revert(resumed(w), same).due.lines, [REVERTED]);
  // Without qory.branch_base the script reverts nothing, and the step fails with one point.
  const tried = attempt(w, 'attempt.txt');
  const next = resumed(w);
  const none = runInputs(w, null);
  const refused = revert(next, none).reverted;
  assert.equal(refused.status, 1, refused.out + refused.err);
  assert.equal(refused.lines.at(-1), 'Reverted nothing.');
  assert.equal(next('step', 'end', 'revert', 'failed').status, 0);
  assert.equal(headOf(w), tried);
  assert.equal(stored(w).ledger.steps.at(-1).state, 'failed');
  // A failed revert counts for nothing: the next run asks again, and its step is a new pass.
  const round = revert(resumed(w), runInputs(w, null));
  assert.equal(round.begun.lines.at(-1), 'Run revert as pass 3: start its agent, then run step end.');
  // The point of the skill for this case passes the check of a point.
  const text = fs.readFileSync(path.join(MODULES,
    'software-factory/skills/workflow-plan-implementation/SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  const point = /point and no `fix`: "(The Fast track change is still on [^"]+)"/
    .exec(text);
  assert.ok(point, 'the skill has the point of a run with no commit of the branch cut');
  const points = path.join(next.artifacts, 'points.json');
  fs.writeFileSync(points, JSON.stringify([{ text: point[1], action: 'run_again' }]));
  const checked = next('check', 'points', points);
  assert.equal(checked.status, 0, checked.out);
});

test('ledger: after a cancelled run, the next session redoes a step whose commit is lost', () => {
  const w = work();
  const start = headOf(w);
  const cancelled = resumed(w);
  deliver(cancelled, w, 'deliverable:d-1');
  const lost = headOf(w);
  // The run was cancelled after the step: its commit is on no branch of the next checkout.
  const branch = git(w, 'symbolic-ref', '--short', 'HEAD');
  git(w, 'checkout', '-q', '--detach', start);
  git(w, 'branch', '-q', '-D', branch);
  git(w, 'checkout', '-q', '-b', 'next');
  const next = resumed(w);
  const redo = begin(next, w, 'deliverable:d-1');
  assert.equal(redo.status, 0, redo.out);
  assert.equal(redo.lines.at(-1),
    'Run deliverable:d-1 as pass 2: start its agent, then run step end.');
  const row = stored(w).ledger.steps[1];
  assert.equal(row.base, start);
  assert.notEqual(row.base, lost);
});

// builtLines returns the lines of resume on the deliverables in a new session of w. With review,
// the session has the empty working folder of a review session, which has no checkout.
function builtLines(w, { review = false, ...options } = {}) {
  const call = session(w, review ? { ...options, cwd: fresh('empty') } : options);
  const result = call('resume');
  assert.equal(result.status, 0, result.out + result.err);
  assert.match(result.lines.at(-1), /^Read /);
  return result.lines.slice(0, -1);
}

// Catches a next round that skips a deliverable whose commit qory did not push.
test('ledger: resume lists a done deliverable as built only when its commit is on the branch', () => {
  const w = work();
  const review = { review: true };
  // A ledger with no deliverable gets no line.
  assert.deepEqual(builtLines(w), []);
  const first = resumed(w);
  deliver(first, w, 'plan');
  assert.deepEqual(builtLines(w), []);
  deliver(first, w, 'deliverable:d-1');
  const pushed = headOf(w);
  deliver(first, w, 'deliverable:d-2');
  deliver(first, w, 'deliverable:d-3');
  const all = ['Built: d-1, d-2, d-3.'];
  assert.deepEqual([builtLines(w), builtLines(w, review)], [all, all]);
  // A round after review findings, and a commit that no step made: each stays built.
  const round = resumed(w);
  deliver(round, w, 'fix:f1');
  commit(w, 'other.txt', 'A commit of a person.\n');
  deliver(resumed(w), w, 'fix:f2');
  assert.deepEqual([builtLines(w), builtLines(w, review)], [all, all]);
  // The branch has only the commit of d-1. Build replays d-1 and runs d-2 as a new pass.
  git(w, 'reset', '-q', '--hard', pushed);
  assert.deepEqual(builtLines(w), ['Built: d-1.', 'Not on the branch: d-2, d-3.']);
  const next = resumed(w);
  assert.match(begin(next, w, 'deliverable:d-1').lines.at(-1), /^Replay deliverable:d-1 /);
  deliver(next, w, 'deliverable:d-2');
  // The build stops there: d-3 is still open.
  assert.deepEqual(builtLines(w), ['Built: d-1, d-2.', 'Not on the branch: d-3.']);
  const last = resumed(w);
  assert.equal(begin(last, w, 'deliverable:d-3').status, 0);
  assert.equal(last('step', 'end', 'deliverable:d-3', 'failed').status, 0);
  const failed = ['Built: d-1, d-2.'];
  assert.deepEqual([builtLines(w), builtLines(w, review)], [failed, failed]);
  deliver(resumed(w), w, 'deliverable:d-3');
  assert.deepEqual([builtLines(w), builtLines(w, review)], [all, all]);
});

// fetched moves the checkout of w to one of commit as qory makes the working folder: at depth
// 1, then with the history of the branch below it.
function fetched(w, commit) {
  const from = w.repo;
  shallow(w, commit);
  git(w, 'fetch', '-q', '--no-tags', '--no-write-fetch-head', '--deepen=100', `file://${from}`,
    commit);
}

// mainMoves commits on main, which is at cut, and returns the options of a session with that
// commit as qory.branch_base.
function mainMoves(w, cut) {
  const branch = git(w, 'symbolic-ref', '--short', 'HEAD');
  git(w, 'checkout', '-q', '-b', 'base', cut);
  const moved = commit(w, 'base.txt', 'A commit of main.\n');
  git(w, 'checkout', '-q', branch);
  return branchBase(w, moved);
}
const branchBase = (w, one) => ({ qory: { branch_base: { commit: one,
  tree: git(w, 'rev-parse', `${one}^{tree}`) } } });

// Catches lost deliverables that count as built when the run starts on a moved main at depth 1,
// with no commit where a step began, and deliverables on the branch that count as lost there.
test('ledger: resume reads what is on the branch from qory.branch_base when main moved', () => {
  const w = work();
  const cut = headOf(w);
  const first = resumed(w);
  for (const id of ['d-1', 'd-2']) deliver(first, w, `deliverable:${id}`);
  const options = branchBase(w, cut);
  const from = w.repo;
  const pushed = headOf(w);
  const all = ['Built: d-1, d-2.'];
  fetched(w, pushed);
  assert.deepEqual(builtLines(w, options), all);
  // Nothing was pushed: the branch is at the new main.
  w.repo = from;
  const moved = mainMoves(w, cut);
  shallow(w, moved.qory.branch_base.commit);
  assert.deepEqual(builtLines(w, moved), ['Built: none.', 'Not on the branch: d-1, d-2.']);
  // The branch was pushed, and main is merged into it.
  w.repo = from;
  git(w, 'merge', '-q', '--no-ff', '-m', 'Merge main', 'base');
  fetched(w, headOf(w));
  assert.deepEqual(builtLines(w, moved), all);
});

// Catches a build report that lists what a lost step left out, and does not list the step.
test('ledger: the build report lists a lost step under Not finished, and none of the parts it left out', () => {
  const w = work();
  const cut = headOf(w);
  const outbox = fresh('outbox');
  const end = (call, id, state) => {
    assert.equal(begin(call, w, id).status, 0);
    commit(w, `${slug(id)}.txt`, `The change of ${id}.\n`);
    const file = report(call, `software-developer-${slug(id)}`,
      `Left out:\n- Part of ${id}: later.\n\n## End\n\ndone\n`);
    assert.equal(call('step', 'end', id, state, '--report', file).status, 0);
  };
  const first = resumed(w);
  // The step plan makes no commit, so it has none to lose.
  assert.equal(begin(first, w, 'plan').status, 0);
  assert.equal(first('step', 'end', 'plan', 'done', '--report', report(first, 'build-planner-1',
    'done\n')).status, 0);
  for (const id of ['d-1', 'd-2', 'd-3']) end(first, `deliverable:${id}`, 'done');
  const { qory } = mainMoves(w, cut);
  shallow(w, qory.branch_base.commit);
  const next = resumed(w, { qory: { ...qory, outbox } });
  end(next, 'deliverable:d-1', 'done');
  end(next, 'deliverable:d-2', 'failed');
  submission(next);
  const inputs = path.join(pluginHome(next.plugin), 'inputs.json');
  const got = next('report-build', '--inputs', inputs);
  assert.equal(got.status, 0, got.out + got.err);
  const text = fs.readFileSync(path.join(next.artifacts, 'build-report.md'), 'utf8');
  assert.ok(text.startsWith('## Summary\n\n**2 of 4 steps** done.'), text);
  assert.ok(text.endsWith(['## Not finished', '', '- deliverable:d-2: failed',
    '- deliverable:d-3: not on the branch', '', '## Left out when each step ended', '',
    '- deliverable:d-1: Part of deliverable:d-1: later.',
    '- deliverable:d-2: Part of deliverable:d-2: later.', ''].join('\n')), text);
});

// Catches lost deliverables that count as built once main is merged into the branch.
test('ledger: resume lists lost deliverables after a merge of main into the branch', () => {
  const w = work();
  const cut = headOf(w);
  const first = resumed(w);
  for (const id of ['d-1', 'd-2', 'd-3']) deliver(first, w, `deliverable:${id}`);
  mainMoves(w, cut);
  git(w, 'reset', '-q', '--hard', cut);
  git(w, 'merge', '-q', '--no-ff', '-m', 'Merge main', 'base');
  fetched(w, headOf(w));
  assert.deepEqual(builtLines(w), ['Built: none.', 'Not on the branch: d-1, d-2, d-3.']);
});

// memberOf returns the options of a session of w on the computer of a member, with cut as
// qory.branch_base, or with machine those of one on a machine.
const memberOf = (w, cut, machine = false) => ({ walled: () => machine,
  qory: { session: 1, ...branchBase(w, cut).qory } });

// build runs the step id in a new session on the computer of a member: the agent writes each
// file of files, a map of names to texts, or removes it for null, and commits them, or commits
// nothing with none.
function build(w, id, files) {
  const call = resumed(w, { qory: { session: 1 }, walled: () => false });
  assert.match(begin(call, w, id).lines.at(-1), new RegExp(`^Run ${id} as pass \\d+: `));
  for (const [name, text] of Object.entries(files)) {
    if (text === null) fs.rmSync(path.join(w.repo, name));
    else fs.writeFileSync(path.join(w.repo, name), text);
    git(w, 'add', name);
  }
  if (Object.keys(files).length) git(w, 'commit', '-q', '-m', `Build ${id}`);
  const file = report(call, `software-developer-${slug(id)}`, id.startsWith('fix:')
    ? 'Reply: fixed: done.\n\ndone\n' : 'done\n');
  const ended = call('step', 'end', id, 'done', '--report', file);
  assert.equal(ended.status, 0, ended.out + ended.err);
}

// strayWork returns work() with a commit of a file outside the plan, on which steps are built,
// and cut, the commit before it. The first line of page.txt is of d-1, and the second of d-2.
function strayWork() {
  const w = work();
  const cut = headOf(w);
  commit(w, 'stray.txt', 'A file outside the plan.\n');
  build(w, 'deliverable:d-1', { 'page.txt': 'One.\n', 'one.txt': 'The change of d-1.\n' });
  build(w, 'deliverable:d-2', { 'page.txt': 'One.\nTwo.\n', 'two.txt': 'The change of d-2.\n' });
  return { w, cut };
}

// takeOut takes the files out of the commits since cut, as the example of verbs/scope.cjs
// words it.
function takeOut(w, cut, ...files) {
  git(w, 'reset', '-q', '--soft', cut);
  for (const file of files) git(w, 'restore', '-s', cut, '-SW', '--', file);
  git(w, 'commit', '-q', '-m', 'Take the files out');
}

const NONE_BUILT = ['Built: none.', 'Not on the branch: d-1, d-2.'];

// Catches a next workflow that builds each finished step again after the agent of a member's
// session took a file out of the commits, as run done asks for it.
test('ledger: a rewrite of the commits in a member\'s session keeps the steps built', () => {
  // again makes each commit after the first again, with a new id.
  const again = (w, cut) => {
    const commits = git(w, 'rev-list', '--reverse', `${cut}..HEAD`).split('\n').slice(1);
    git(w, 'reset', '-q', '--hard', cut);
    git(w, 'cherry-pick', ...commits);
  };
  for (const rewrite of [(w, cut) => takeOut(w, cut, 'stray.txt'), again]) {
    const { w, cut } = strayWork();
    build(w, 'fix:p1', { 'page.txt': 'One.\nTwo, fixed.\n' });
    const old = stored(w).ledger.steps.map((row) => row.commit);
    rewrite(w, cut);
    const kept = git(w, 'rev-list', 'HEAD').split('\n');
    assert.ok(old.length === 3 && !old.some((one) => kept.includes(one)));
    assert.deepEqual(builtLines(w, memberOf(w, cut)), ['Built: d-1, d-2.']);
    const call = resumed(w, memberOf(w, cut));
    for (const id of ['deliverable:d-1', 'deliverable:d-2', 'fix:p1']) {
      assert.match(begin(call, w, id).lines.at(-1), new RegExp(`^Replay ${id} `));
    }
    feedbackOf(call, [['p1', 'Fix the second line.']]);
    const points = call('feedback', 'points');
    assert.equal(points.status, 0, points.out + points.err);
    assert.doesNotMatch(points.out, /p1/);
    // On a machine, the steps are lost, as each commit is.
    assert.deepEqual(builtLines(w, memberOf(w, cut, true)), NONE_BUILT);
    // A later step on the same file, with the rewritten commits below it.
    build(w, 'fix:p2', { 'page.txt': 'One, fixed.\nTwo, fixed.\n', 'one.txt': 'Fixed.\n' });
    assert.deepEqual(builtLines(w, memberOf(w, cut)), ['Built: d-1, d-2.']);
  }
});

// Catches a step that counts as built with a part of its work left out.
test('ledger: a member\'s rewrite that leaves out a file of one step loses each step', () => {
  const [one, two] = ['deliverable:d-1', 'deliverable:d-2'];
  const files = { 'one.txt': 'One.\n', 'page.txt': 'One.\n' };
  for (const [name, file, ...steps] of [
    ['a file of d-1', 'one.txt', [one, files], [two, { 'two.txt': 'Two.\n' }]],
    ['a file of d-2', 'two.txt', [one, files], [two, { 'two.txt': 'Two.\n' }]],
    ['a file that the second pass of d-1 did not change', 'one.txt', [one, files],
      [two, { 'two.txt': 'Two.\n' }], [one, { 'page.txt': 'One, again.\n' }]],
    ['a file of d-1 that d-2 moved', 'moved.txt', [one, files],
      [two, { 'one.txt': null, 'moved.txt': 'One.\n' }]],
    ['a file of d-1, on whose commit d-2 ended', 'one.txt', [one, files], [two, {}]],
  ]) {
    const w = work();
    const cut = headOf(w);
    commit(w, 'stray.txt', 'A file outside the plan.\n');
    steps.forEach(([id, changed], at) => {
      // Another input starts a new pass of a done step.
      fs.writeFileSync(w.inputs[0], `The plan of step ${at}.\n`);
      build(w, id, changed);
    });
    const built = headOf(w);
    takeOut(w, cut, 'stray.txt', file);
    assert.deepEqual(builtLines(w, memberOf(w, cut)), NONE_BUILT, name);
    // With only the file outside the plan taken out, each step stays built.
    git(w, 'reset', '-q', '--hard', built);
    takeOut(w, cut, 'stray.txt');
    assert.deepEqual(builtLines(w, memberOf(w, cut)), ['Built: d-1, d-2.'], name);
  }
});

test('ledger: a rewritten commit that git does not have loses its step', () => {
  const { w, cut } = strayWork();
  takeOut(w, cut, 'stray.txt');
  const from = w.repo;
  w.repo = fresh('clone');
  git(w, 'init', '-q');
  git(w, 'fetch', '-q', `file://${from}`, 'HEAD');
  git(w, 'checkout', '-q', '-b', 'work', 'FETCH_HEAD');
  assert.deepEqual(builtLines(w, memberOf(w, cut)), NONE_BUILT);
});

// Catches a round that builds each earlier deliverable again in a checkout with no history, as
// qory makes another folder of the run.
test('ledger: in a checkout of depth 1, resume lists each earlier deliverable as built', () => {
  const w = work();
  const first = resumed(w);
  deliver(first, w, 'deliverable:d-1');
  const pushed = headOf(w);
  deliver(first, w, 'deliverable:d-2');
  const from = w.repo;
  shallow(w, headOf(w));
  assert.deepEqual(builtLines(w), ['Built: d-1, d-2.']);
  // The branch has only the commit of d-1, where d-2 began.
  w.repo = from;
  shallow(w, pushed);
  assert.deepEqual(builtLines(w), ['Built: d-1.', 'Not on the branch: d-2.']);
});

test('ledger: resume lists no deliverable as built that a later revert took back', () => {
  const w = work();
  deliver(resumed(w), w, 'deliverable:d-1');
  deliver(resumed(w), w, 'revert');
  const lines = ['Built: none.', 'Not on the branch: d-1.'];
  assert.deepEqual([builtLines(w), builtLines(w, { review: true })], [lines, lines]);
});

test('ledger: an output file in an outbox folder under .qory is no edit of a step', () => {
  const w = work();
  const call = resumed(w);
  assert.equal(begin(call, w, 'plan').status, 0);
  const outbox = path.join(w.repo, '.qory', 'outbox', 'pull-request');
  fs.mkdirSync(outbox, { recursive: true });
  fs.writeFileSync(path.join(outbox, 'pull-request.json'), '{"steps":[]}');
  assert.equal(call('step', 'end', 'plan', 'done', '--report', report(call, 'build-planner-1',
    'done\n')).status, 0);
  assert.equal(begin(call, w, 'checks').status, 0);
});

test('ledger: the schema of a row has lock and already_met, as its copy in process.yaml', () => {
  // Catches: a row of step end checks done that the push check or Qory Apiary refuses, and
  // a copy of the schema in the process that lacks a member.
  const row = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'modules',
    'software-factory', 'skills', 'running-a-software-workflow', 'schemas',
    'build-ledger.schema.json'), 'utf8')).$defs.step;
  assert.equal(row.additionalProperties, false);
  assert.deepEqual(row.properties.lock, { type: 'integer', minimum: 1 });
  assert.deepEqual(row.properties.already_met, { type: 'array', maxItems: 512,
    uniqueItems: true, items: { type: 'string', pattern: '^ac-[1-9][0-9]*$' } });
  for (const name of ['lock', 'already_met']) assert.ok(!row.required.includes(name), name);
  const flat = fs.readFileSync(path.join(__dirname, '..', 'modules', 'software-factory',
    'process.yaml'), 'utf8').replace(/\s+/g, '');
  assert.ok(flat.includes(`"lock":${JSON.stringify(row.properties.lock)},"already_met":` +
    JSON.stringify(row.properties.already_met)));
});

test('ledger: step end done needs a clean checkout and a head that follows the base', () => {
  const w = work();
  // An untracked file is an edit; a file under .qory is none, also from a subfolder.
  const sub = path.join(w.repo, 'src');
  fs.mkdirSync(sub);
  const inSub = resumed(w, { cwd: sub });
  assert.equal(begin(inSub, w, 'plan').status, 0);
  fs.mkdirSync(path.join(w.repo, '.qory', 'artifacts'), { recursive: true });
  fs.writeFileSync(path.join(w.repo, '.qory', 'artifacts', 'note.json'), '{}');
  assert.equal(inSub('step', 'end', 'plan', 'done', '--report', report(inSub, 'build-planner-1',
    'done\n')).status, 0);
  assert.equal(begin(inSub, w, 'checks').status, 0);
  fs.writeFileSync(path.join(sub, 'new.txt'), 'An untracked file.\n');
  // The checks are frozen after their review, so only the call with --report finds the edit.
  const untracked = inSub('step', 'end', 'checks', 'done', '--report',
    report(inSub, 'build-planner-2', 'done\n'));
  assert.equal(untracked.status, 1, untracked.out);
  assert.match(untracked.lines[1], /such as "src\/new\.txt"\.$/);
  fs.rmSync(path.join(sub, 'new.txt'));
  // A head that does not follow the base.
  const start = headOf(w);
  commit(w, 'other.txt', 'A commit of the step.\n');
  git(w, 'reset', '-q', '--hard', 'HEAD~1');
  git(w, 'checkout', '-q', '--orphan', 'elsewhere');
  git(w, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Another root');
  const away = inSub('step', 'end', 'checks', 'done');
  assert.equal(away.status, 1, away.out);
  assert.equal(away.lines[0], `Check out a commit that follows ${start.slice(0, 12)}, the base ` +
    'of the step.');
  assert.match(away.lines[1], new RegExp(`^ {2}checks started on ${start.slice(0, 12)}, and the ` +
    'head [0-9a-f]{12} does not follow it\\.$'));
});

// The steps whose file a reviewer reviews, and the flags of a done step.
const REVIEWED = [['plan', 'plan-reviewer', 'build-plan.md'],
  ['checks', 'check-reviewer', 'acceptance-lock.json'],
  ['script:scenario-1', 'check-reviewer', '.demo/scenario-1.json'],
  ['script:scenario-1#2', 'check-reviewer', '.demo/scenario-1.json']];
// flagsOf returns them; those of a script step have the SHA-256 of its file, when it has one.
function flagsOf(call, id) {
  if (!id.startsWith('script:')) {
    return ['--report', report(call, 'build-planner-1', 'done\n')];
  }
  const file = path.join(call.artifacts, '.demo', 'scenario-1.json');
  return ['--script-sha256', fs.existsSync(file) && fs.statSync(file).isFile()
    ? sha(fs.readFileSync(file)) : H];
}
const MISSING = (id) => (id.startsWith('script:')
  ? 'Give --script-sha256 to end a script step as done.'
  : `Give --report with the writer's last report to end ${id} as done.`);
const finding = (severity, proof) => ({ severity, quote: 'The plan.', problem: 'It breaks a rule.',
  fix: 'It keeps the rule.', proof, point: 'The plan leaves out the export.' });

test('ledger: step end done needs a passing report of the reviewer for the file', () => {
  for (const [id, reviewer, name] of REVIEWED) {
    const w = work();
    const call = resumed(w);
    assert.equal(call('step', 'begin', id, 'implement-plan', ...w.inputs).status, 0);
    const before = JSON.stringify(stored(w).ledger);
    const start = `Start ${reviewer} on ${name}, then run step end ${id} done again.`;
    // A line to start the reviewer or to fix its blocking findings is an answer: exit 0, and
    // the call records nothing. A file that cannot be read is a fault: exit 1.
    const stopped = (...lines) => {
      const result = call('step', 'end', id, 'done', ...flagsOf(call, id));
      const answer = lines[0] === start || lines[0].startsWith('Fix the blocking findings');
      assert.equal(result.status, answer ? 0 : 1, result.out);
      assert.deepEqual(result.lines, [...lines,
        answer ? 'Recorded nothing.' : `Checked the step ${id}: the ledger is unchanged.`]);
      assert.equal(JSON.stringify(stored(w).ledger), before, id);
    };
    const most = name.endsWith('.json') ? 1048576 : 262144;
    const gone = [`Write ${name} in the artifact folder, then end the step again.`,
      `  ${path.join(call.artifacts, name)} is missing, is a link, or is not a ` +
        `regular file of at most ${most} bytes.`];
    stopped(...gone);
    const { file, reported } = reviewedFile(call, id);
    const at = `.step-reports/${reviewer}/${path.basename(reported)}`;
    const missing = [start, `  Reviewer ${reviewer} wrote no report.`,
      `  The report of this file is ${at}.`];
    // A link at the file, as a draft that an agent replaced.
    const text = fs.readFileSync(file, 'utf8');
    fs.renameSync(file, `${file}.real`);
    fs.symlinkSync(`${file}.real`, file);
    stopped(...gone);
    fs.rmSync(file);
    // A file of more bytes, and a folder at the path.
    fs.writeFileSync(file, 'x'.repeat(most + 1));
    stopped(...gone);
    fs.rmSync(file);
    fs.mkdirSync(file);
    stopped(...gone);
    fs.rmdirSync(file);
    // A link in a folder of the path, as a folder that an agent replaced.
    if (path.dirname(name) !== '.') {
      const dir = path.dirname(file);
      fs.renameSync(dir, `${dir}.real`);
      fs.writeFileSync(path.join(`${dir}.real`, path.basename(file)), text);
      fs.symlinkSync(`${dir}.real`, dir);
      stopped(...gone);
      fs.rmSync(dir);
      fs.renameSync(`${dir}.real`, dir);
    }
    // An edit after the review, such as one sentence of a plan: the report is of another SHA-256.
    fs.writeFileSync(file, '{"a":1}');
    stopped(start, `  Reviewer ${reviewer} wrote no report.`,
      `  The report of this file is .step-reports/${reviewer}/${sha('{"a":1}')}.json.`);
    fs.writeFileSync(file, text);
    // No report, the report of another reviewer, and a report in another format.
    const clean = fs.readFileSync(reported);
    fs.rmSync(reported);
    stopped(...missing);
    fs.mkdirSync(path.join(call.artifacts, '.step-reports', 'spec-reviewer'));
    fs.writeFileSync(path.join(call.artifacts, '.step-reports', 'spec-reviewer',
      path.basename(reported)), clean);
    stopped(...missing);
    for (const [broken, problem] of [['clean', 'is not one JSON object: it is no JSON'],
      [JSON.stringify({ reviewer: 'spec-reviewer', findings: [] }), null],
      [JSON.stringify({ reviewer, findings: [], result: 'clean' }),
        'does not match the report format: it has the member result']]) {
      fs.writeFileSync(reported, broken);
      stopped(start, problem ? `  Reviewer ${reviewer} wrote a report that ${problem}.`
        : `  Reviewer ${reviewer} wrote a report for the reviewer spec-reviewer.`, missing[2]);
    }
    // A step has no earlier finding, so a report that repeats or closes an id is invalid.
    const later = { ...finding('non-blocking', 'broken rule: rule 7.'), id: 'f1' };
    for (const [broken, what, id] of [[{ findings: [later] }, 'repeated', 'f1'],
      [{ findings: [], closes: [{ id: 'f2', state: 'fixed', reason: 'Fixed.' }] }, 'closed',
        'f2']]) {
      fs.writeFileSync(reported, JSON.stringify({ reviewer, ...broken }));
      stopped(start, `  Remove ${id} from the ${what} findings in ${reviewer}'s report: ${id} ` +
        'is not a finding of that reviewer.', missing[2]);
    }
    // A blocking finding stops the step, and a report with other findings alone passes.
    const low = finding('non-blocking', 'broken rule: rule 7.');
    fs.writeFileSync(reported, JSON.stringify({ reviewer, findings: [low,
      finding('blocking', 'failing input: "Export each order."')] }));
    stopped(`Fix the blocking findings on ${name}, then start ${reviewer} again.`,
      '  1 blocking finding in the report, such as: The plan leaves out the export.',
      `  The report of this file is ${at}.`);
    fs.writeFileSync(reported, JSON.stringify({ reviewer, findings: [low] }));
    const ended = call('step', 'end', id, 'done', ...flagsOf(call, id));
    assert.equal(ended.status, 0, ended.out);
    assert.equal(stored(w).ledger.steps.at(-1).state, 'done');
  }
});

test('ledger: the report of the checks is named by the lock and its files, not by commit', () => {
  const w = work();
  const call = resumed(w);
  assert.equal(call('step', 'begin', 'checks', 'implement-plan', ...w.inputs).status, 0);
  // The writer's report lists both files, so step end finds no unlisted change.
  const writer = path.join(call.artifacts, '.reports', 'acceptance-check-writer-1.md');
  fs.mkdirSync(path.dirname(writer), { recursive: true });
  fs.writeFileSync(writer, 'Files:\n- tests/orders.check.cjs\n- tests/orders.cjs\n\ndone\n');
  // The check and its helper, committed, as freeze does before the last step end.
  const check = path.join(w.repo, 'tests', 'orders.check.cjs');
  const helper = path.join(w.repo, 'tests', 'orders.cjs');
  fs.mkdirSync(path.dirname(check), { recursive: true });
  const write = (name, text) => {
    fs.writeFileSync(name, text);
    git(w, 'add', '-A');
    git(w, '-c', 'commit.gpgsign=false', 'commit', '-qm', 'Change the checks');
  };
  fs.writeFileSync(helper, 'helper\n');
  write(check, 'check\n');
  const lock = path.join(call.artifacts, 'acceptance-lock.json');
  const draft = { criteria: { version: 1 }, commit: 'a'.repeat(40),
    checks: [{ criterion: 'ac-1', path: 'tests/orders.check.cjs', command: 'npm test',
      failed_with: 1, observed: 'An export has one row per order.' }] };
  const put = (data) => fs.writeFileSync(lock, typeof data === 'string' ? data
    : JSON.stringify(data));
  const end = () => call('step', 'end', 'checks', 'done', ...flagsOf(call, 'checks'));
  // reportOf returns the review file that step end prints, with no report of the draft.
  const reportOf = () => {
    const result = end();
    assert.equal(result.status, 0, result.out);
    assert.equal(result.lines[0],
      'Start check-reviewer on acceptance-lock.json, then run step end checks done again.');
    return /^ {2}The report of this file is (\S+)\.$/.exec(result.lines[2])[1];
  };
  put(draft);
  const first = reportOf();
  assert.match(first, /^\.step-reports\/check-reviewer\/[0-9a-f]{64}\.json$/);
  // What freeze and lock write, other white space and another order of members change nothing.
  const locked = { commit: 'b'.repeat(40), criteria: draft.criteria,
    checks: draft.checks.map((one) => ({ ...one, sha256: sha('check\n') })) };
  put(JSON.stringify(locked, null, 2));
  assert.equal(reportOf(), first);
  // The members that lock fills from the criteria and the build plan change nothing either.
  put({ ...locked, criteria: { ...draft.criteria, sha256: { 'ac-1': 'f'.repeat(64) } },
    checks: locked.checks.map((one) => ({ ...one, criterion_sha256: 'e'.repeat(64),
      command: 'npm test -- tests/orders.check.cjs' })) });
  assert.equal(reportOf(), first);
  put(JSON.stringify(locked, null, 2));
  const report = path.join(call.artifacts, first);
  fs.mkdirSync(path.dirname(report), { recursive: true });
  fs.writeFileSync(report, JSON.stringify({ reviewer: 'check-reviewer', findings: [] }));
  // An edit of the draft or of a listed file after the review is another file to review.
  for (const edit of [{ ...locked, checks: [{ ...locked.checks[0], failed_with: 2 }] },
    { ...locked, criteria: { version: 2 } }, []]) {
    put(edit);
    assert.notEqual(reportOf(), first);
  }
  put(locked);
  write(check, 'edited\n');
  assert.notEqual(reportOf(), first);
  write(check, 'check\n');
  // A listed file that is missing, a link or a folder, and a path outside, have no hash.
  const stopped = (...lines) => {
    const result = end();
    assert.equal(result.status, 1, result.out);
    assert.deepEqual(result.lines.slice(-1 - lines.length), [...lines,
      'Checked the step checks: the ledger is unchanged.']);
  };
  fs.rmSync(check);
  stopped('Write "tests/orders.check.cjs", then end the step again.',
    '  The working folder has no file "tests/orders.check.cjs".');
  fs.symlinkSync(helper, check);
  stopped('Replace the link in "tests/orders.check.cjs" with the file it points to.',
    '  A locked path may contain no link, and "tests/orders.check.cjs" has one.');
  fs.rmSync(check);
  fs.writeFileSync(check, 'check\n');
  put({ ...locked, checks: [{ ...locked.checks[0], path: '../away.cjs' }] });
  stopped('Give "../away.cjs" a path inside the working folder.',
    '  The path "../away.cjs" ends outside that folder.');
  // Before each review, step end finds what the schema refuses in a check, and only that:
  // an observed line that is too long is cut, and lock fills the command and the format.
  // Catches: a fault of the draft that only lock finds, after the last review.
  const drafted = { ...draft.checks[0], command: undefined };
  put({ ...draft, checks: [{ ...drafted, observed: 'x'.repeat(338) },
    { ...drafted, already_met: true, observed: undefined }] });
  const faulty = end();
  assert.equal(faulty.status, 1, faulty.out);
  assert.deepEqual(faulty.lines, ['Add the member observed to check 2 of acceptance-lock.json.',
    'Set exactly one of failed_with, not_run, and already_met in check 2 of ' +
    'acceptance-lock.json.', '  It has 2 of them.',
    'Checked the step checks: the ledger is unchanged.']);
  // A draft that is no JSON.
  put('{');
  stopped('Write acceptance-lock.json as valid JSON.',
    '  acceptance-lock.json does not parse.');
  // An edit of a helper after the review is no other file to review: the lock lists the
  // checks alone, and Build's test review reads each change to a test file. So the step ends
  // with the report of the review before the edit.
  write(helper, 'edited\n');
  put(locked);
  const ended = end();
  assert.equal(ended.status, 0, ended.out);
});

test('ledger: step end with no flag prints the review file and records nothing', () => {
  for (const [id, reviewer, name] of REVIEWED) {
    const w = work();
    const call = resumed(w);
    assert.equal(call('step', 'begin', id, 'implement-plan', ...w.inputs).status, 0);
    const before = JSON.stringify(stored(w).ledger);
    const { reported } = reviewedFile(call, id);
    const clean = fs.readFileSync(reported);
    // The call only answers, so it exits 0 and its first line is the answer.
    const printed = (...lines) => {
      const result = call('step', 'end', id, 'done');
      assert.equal(result.status, 0, result.out);
      assert.deepEqual(result.lines, [...lines,
        `  The report of this file is .step-reports/${reviewer}/${path.basename(reported)}.`,
        'Recorded nothing.']);
      assert.equal(JSON.stringify(stored(w).ledger), before, id);
    };
    // No report, an invalid one, a blocking one, and a passing one of an unchanged file.
    const start = `Start ${reviewer} on ${name}, then run step end ${id} done again.`;
    fs.rmSync(reported);
    // Before the review passes, the call only asks for the path: no line on a missing flag.
    printed(start, `  Reviewer ${reviewer} wrote no report.`);
    fs.writeFileSync(reported, 'clean');
    printed(start, `  Reviewer ${reviewer} wrote a report that is not one JSON ` +
      'object: it is no JSON.');
    reviewedFile(call, id, { findings: [finding('blocking', 'failing input: "Export."')] });
    printed(`Fix the blocking findings on ${name}, then start ${reviewer} again.`,
      '  1 blocking finding in the report, such as: The plan leaves out the export.');
    fs.writeFileSync(reported, clean);
    printed(MISSING(id));
    // A report that is too long is a report, so step end asks for a shorter one only.
    if (!id.startsWith('script:')) {
      const long = call('step', 'end', id, 'done', '--report',
        report(call, 'build-planner-2', 'x'.repeat(8193)));
      assert.equal(long.status, 1, long.out);
      assert.deepEqual([long.lines[0], long.lines.at(-1), long.lines.length],
        ['Cut the report "build-planner-2.md" to 8192 bytes as written in the ledger.',
          `Checked the step ${id}: the ledger is unchanged.`, 3]);
    }
    assert.equal(call('step', 'end', id, 'done', ...flagsOf(call, id)).status, 0, id);
  }
});

test('ledger: step end with no flag exits 1 on an edit outside checks, a missing file or a broken lock', () => {
  for (const [id, reviewer, name] of REVIEWED) {
    const w = work();
    const call = resumed(w);
    assert.equal(call('step', 'begin', id, 'implement-plan', ...w.inputs).status, 0);
    const before = JSON.stringify(stored(w).ledger);
    const { file, reported } = reviewedFile(call, id);
    const stopped = (first) => {
      const result = call('step', 'end', id, 'done');
      assert.equal(result.status, 1, `${id}: ${result.out}`);
      assert.ok(result.lines.includes(first), `${id}: ${result.out}`);
      assert.equal(result.lines.at(-1), `Checked the step ${id}: the ledger is unchanged.`);
      assert.equal(JSON.stringify(stored(w).ledger), before, id);
    };
    // An edit that no step committed, beside the answer of a missing flag. The checks are
    // frozen after their review, so for checks the call only answers, and the call with
    // --report finds the edit. An edit that no report of the writer lists is a line for the
    // writer in both calls.
    fs.writeFileSync(path.join(w.repo, 'README.md'), 'An edit that no step committed.\n');
    if (id === 'checks') {
      const unlisted = call('step', 'end', id, 'done');
      assert.equal(unlisted.status, 1, unlisted.out);
      assert.deepEqual(unlisted.lines.slice(0, 2), ['Undo each change that no report of the ' +
        'writer lists under "Files:", or list it there.', '  1 changed path is in no such ' +
        'list, such as "README.md".']);
      report(call, 'acceptance-check-writer-1', 'Files:\n- README.md\n\ndone\n');
      const asked = call('step', 'end', id, 'done');
      assert.equal(asked.status, 0, asked.out);
      assert.deepEqual([asked.lines[0], asked.lines.at(-1)], [MISSING(id), 'Recorded nothing.']);
      assert.ok(!asked.lines.includes('Commit each change in the step, or undo it.'), asked.out);
      const ending = call('step', 'end', id, 'done', ...flagsOf(call, id));
      assert.equal(ending.status, 1, ending.out);
      assert.equal(ending.lines[0], 'Commit each change in the step, or undo it.');
      assert.equal(JSON.stringify(stored(w).ledger), before, id);
    } else {
      stopped('Commit each change in the step, or undo it.');
    }
    git(w, 'checkout', '-q', '--', 'README.md');
    // A missing file to review.
    const text = fs.readFileSync(file);
    fs.rmSync(file);
    stopped(`Write ${name} in the artifact folder, then end the step again.`);
    fs.writeFileSync(file, text);
    // A lock draft that is no JSON has no file to review.
    if (id === 'checks') {
      fs.writeFileSync(file, '{');
      stopped('Write acceptance-lock.json as valid JSON.');
      fs.writeFileSync(file, text);
    }
    // A link at the report is a report to write again: the call only answers.
    const away = path.join(w.repo, '..', `away-${path.basename(w.repo)}`);
    fs.renameSync(reported, away);
    fs.symlinkSync(away, reported);
    const linked = call('step', 'end', id, 'done');
    assert.equal(linked.status, 0, linked.out);
    assert.ok(linked.lines.includes(`Start ${reviewer} on ${name}, then run step end ${id} ` +
      'done again.'), linked.out);
    fs.rmSync(reported);
    fs.renameSync(away, reported);
    const answered = call('step', 'end', id, 'done');
    assert.equal(answered.status, 0, answered.out);
    assert.equal(answered.lines[0], MISSING(id));
  }
});

test('ledger: a passing report through a link is no report', () => {
  for (const [id, reviewer, name] of REVIEWED) {
    const w = work();
    const call = resumed(w);
    assert.equal(call('step', 'begin', id, 'implement-plan', ...w.inputs).status, 0);
    const before = JSON.stringify(stored(w).ledger);
    const { reported } = reviewedFile(call, id);
    const folder = path.dirname(path.dirname(reported));
    // A link as .step-reports, as the folder of the reviewer and as the report.
    for (const part of [folder, path.dirname(reported), reported]) {
      const away = path.join(w.repo, '..', `away-${path.basename(w.repo)}`);
      fs.renameSync(part, away);
      fs.symlinkSync(away, part);
      const result = call('step', 'end', id, 'done', ...flagsOf(call, id));
      assert.equal(result.status, 0, `${id}: ${part}`);
      assert.deepEqual(result.lines, [
        `Start ${reviewer} on ${name}, then run step end ${id} done again.`,
        `  Reviewer ${reviewer} wrote no valid report: its path has a link, or is not a ` +
          'regular file.',
        `  The report of this file is .step-reports/${reviewer}/${path.basename(reported)}.`,
        'Recorded nothing.']);
      assert.equal(JSON.stringify(stored(w).ledger), before);
      fs.rmSync(part);
      fs.renameSync(away, part);
    }
    assert.equal(call('step', 'end', id, 'done', ...flagsOf(call, id)).status, 0, id);
  }
});

test('ledger: a script step ends done only with the SHA-256 of its file', () => {
  for (const id of ['script:scenario-1', 'script:scenario-1#2']) {
    const w = work();
    const call = resumed(w);
    assert.equal(begin(call, w, id).status, 0);
    const before = JSON.stringify(stored(w).ledger);
    const other = call('step', 'end', id, 'done', '--script-sha256', H);
    assert.equal(other.status, 1, other.out);
    assert.deepEqual(other.lines, ['Run demo run scenario-1 again, and give --script-sha256 the ' +
      'SHA-256 it prints.', `  .demo/scenario-1.json has the SHA-256 ${sha('{}\n')}, not ${H}.`,
    `Checked the step ${id}: the ledger is unchanged.`]);
    assert.equal(JSON.stringify(stored(w).ledger), before);
    assert.equal(call('step', 'end', id, 'done', '--script-sha256', sha('{}\n')).status, 0);
    assert.equal(stored(w).ledger.steps.at(-1).script_sha256, sha('{}\n'));
  }
});

// The counts of check-reviewer that scripting-demos runs before each review of a demo script.
test('ledger: a first script with a finding ends done after a review of the fixed file', () => {
  const w = work();
  const call = resumed(w);
  const id = 'script:scenario-1';
  const count = (name, limit) => call('starts', call.run, name, String(limit));
  assert.equal(call('step', 'begin', id, 'implement-plan', ...w.inputs).status, 0);
  // The first review: the 1 start of the scenario.
  assert.equal(count('implement-plan-check-reviewer-scenario-1', 1).status, 0);
  const first = '{"steps":1}\n';
  reviewedFile(call, id, { text: first,
    findings: [finding('blocking', 'failing input: "Export each order."')] });
  const stopped = call('step', 'end', id, 'done', '--script-sha256', sha(first));
  assert.equal(stopped.status, 0, stopped.out);
  assert.equal(stopped.lines.at(-1), 'Recorded nothing.');
  assert.equal(stopped.lines[0], 'Fix the blocking findings on .demo/scenario-1.json, then ' +
    'start check-reviewer again.');
  // The review of the fixed script counts under the later reviews of the scenario.
  assert.equal(count('implement-plan-check-reviewer-scenario-1', 1).status, 1);
  assert.equal(count('implement-plan-scenario-1-check-reviewer', 3).status, 0);
  const fixed = '{"steps":2}\n';
  reviewedFile(call, id, { text: fixed });
  const old = call('step', 'end', id, 'done', '--script-sha256', sha(first));
  assert.equal(old.status, 1, old.out);
  assert.match(old.lines[0], /^Run demo run scenario-1 again/);
  const ended = call('step', 'end', id, 'done', '--script-sha256', sha(fixed));
  assert.equal(ended.status, 0, ended.out);
  const row = stored(w).ledger.steps.at(-1);
  assert.deepEqual([row.id, row.state, row.script_sha256], [id, 'done', sha(fixed)]);
});

// After the last start of the later reviews of a scenario, a review with only non-blocking
// findings gets no fix: the step ends done on the reviewed script, and its report keeps the
// findings.
test('ledger: a third later review with only non-blocking findings ends the step done', () => {
  const w = work();
  const call = resumed(w);
  const id = 'script:scenario-1';
  const count = (name, limit) => call('starts', call.run, name, String(limit));
  assert.equal(call('step', 'begin', id, 'implement-plan', ...w.inputs).status, 0);
  assert.equal(count('implement-plan-check-reviewer-scenario-1', 1).status, 0);
  const lines = [];
  for (let at = 1; at <= 3; at += 1) {
    const started = count('implement-plan-scenario-1-check-reviewer', 3);
    assert.equal(started.status, 0, started.out);
    lines.push(started.lines[0]);
  }
  // The third start prints that it is the last, so the session needs no fourth to know.
  assert.deepEqual(lines.map((line) => line.endsWith('This is the last start.')),
    [false, false, true]);
  const text = '{"steps":3}\n';
  const low = finding('non-blocking', 'broken rule: rule 7.');
  const { reported } = reviewedFile(call, id, { text, findings: [low] });
  const checked = call('step', 'end', id, 'done');
  assert.equal(checked.status, 0, checked.out);
  assert.ok(!checked.lines.some((line) => /^(?:Start check-reviewer|Fix the blocking)/.test(line)),
    checked.out);
  const ended = call('step', 'end', id, 'done', '--script-sha256', sha(text));
  assert.equal(ended.status, 0, ended.out);
  const row = stored(w).ledger.steps.at(-1);
  assert.deepEqual([row.id, row.state, row.script_sha256], [id, 'done', sha(text)]);
  assert.deepEqual(JSON.parse(fs.readFileSync(reported, 'utf8')).findings, [low]);
  assert.equal(count('implement-plan-scenario-1-check-reviewer', 3).status, 1);
});

test('ledger: a failed step and a step of another kind end with no review', () => {
  const w = work();
  const call = resumed(w);
  for (const [id] of REVIEWED) {
    assert.equal(call('step', 'begin', id, 'implement-plan', ...w.inputs).status, 0);
    assert.equal(call('step', 'end', id, 'failed').status, 0, id);
  }
  // A fix of a finding ends done, here with its reply.
  const replied = ['--report', report(call, 'software-developer-fix-f1',
    'Reply: fixed: The export returns the first limit rows.\n')];
  for (const id of ['deliverable:d-1', 'fix:f1', 'small-change', 'revert']) {
    assert.equal(begin(call, w, id).status, 0, id);
    const ended = call('step', 'end', id, 'done', ...(id === 'fix:f1' ? replied : []));
    assert.equal(ended.status, 0, ended.out);
  }
  assert.ok(!fs.existsSync(path.join(call.artifacts, '.step-reports')));
});

test('ledger: step end done of a fix of a finding records its first line Reply: with a reason',
  () => {
  const w = work();
  const call = resumed(w);
  const fix = 'Add one line Reply: fixed: <what changed> or Reply: disputed: <why> to the report ' +
    'of fix:f3.';
  assert.equal(begin(call, w, 'fix:f3').status, 0);
  // With no --report, or a report too long for the ledger, the cause is that report.
  const none = call('step', 'end', 'fix:f3', 'done');
  assert.equal(none.status, 1, none.out);
  assert.deepEqual(none.lines.slice(0, 2), [fix, '  Give the call --report.']);
  const big = call('step', 'end', 'fix:f3', 'done', '--report', report(call,
    'software-developer-fix-f3', `Reply: fixed: the limit.\n${'x'.repeat(9000)}\n`));
  assert.equal(big.status, 1, big.out);
  assert.deepEqual(big.lines.slice(0, 2), [fix, '  Shorten the report to at most 8 KB: it is ' +
    'too long for the ledger, so its line Reply: is not read.']);
  assert.ok(big.lines.some((line) => line.startsWith('Cut the report ')), big.out);
  assert.deepEqual(stored(w).ledger.steps.map((row) => row.state), ['running']);
  const long = `Export the first limit rows. ${'x'.repeat(2100)}`;
  const done = call('step', 'end', 'fix:f3', 'done', '--report',
    report(call, 'software-developer-fix-f3', `Files:\n- none\n\n**Reply:** disputed: ${long}\n` +
      'done\n'));
  assert.equal(done.status, 0, done.out);
  const row = stored(w).ledger.steps[0];
  assert.equal(row.reply.kind, 'disputed');
  assert.equal([...row.reply.reason].length, 2000);
  assert.ok(row.reply.reason.startsWith('Export the first limit rows. x'));
  // A fix of a step whose id is neither a finding nor a point needs no reply, and a failed fix
  // records none, also with a line Reply: in its report.
  assert.equal(begin(call, w, 'fix:other-1').status, 0);
  const other = call('step', 'end', 'fix:other-1', 'done', '--report',
    report(call, 'software-developer-fix-other-1', 'done\n'));
  assert.equal(other.status, 0, other.out);
  assert.equal(begin(call, w, 'fix:f4').status, 0);
  const failed = call('step', 'end', 'fix:f4', 'failed', '--report',
    report(call, 'software-developer-fix-f4', 'Reply: fixed: the limit.\nblocked\n'));
  assert.equal(failed.status, 0, failed.out);
  const rows = stored(w).ledger.steps;
  assert.deepEqual(rows.map((one) => [one.id, one.reply === undefined]),
    [['fix:f3', false], ['fix:other-1', true], ['fix:f4', true]]);
  // The next push keeps the row with its reply: the check of the type allows the member.
  assert.equal(begin(call, w, 'fix:f5').status, 0);
  const fixed = report(call, 'software-developer-fix-f5',
    'Reply: fixed: Export the first limit rows.\n');
  assert.equal(call('step', 'end', 'fix:f5', 'done', '--report', fixed).status, 0);
  assert.deepEqual(stored(w).ledger.steps.at(-1).reply,
    { kind: 'fixed', reason: 'Export the first limit rows.' });
  // A report with no line Reply: with a reason ends the step done with no reply, and of
  // several lines Reply:, the first one with a reason is the reply.
  [['Change: the limit.\n'], ['Reply: fixed:   \n'], ['Reply: agreed: the limit\n'],
    ['Reply: fixed: a\nReply: disputed: b\n', { kind: 'fixed', reason: 'a' }],
    ['Reply: fixed:   \nReply: disputed: b\n', { kind: 'disputed', reason: 'b' }],
  ].forEach(([text, answer], at) => {
    const id = `fix:f${at + 6}`;
    assert.equal(begin(call, w, id).status, 0, text);
    const ended = call('step', 'end', id, 'done', '--report',
      report(call, `software-developer-fix-f${at + 6}`, `${text}done\n`));
    assert.equal(ended.status, 0, ended.out);
    const last = stored(w).ledger.steps.at(-1);
    assert.equal(last.state, 'done', text);
    assert.deepEqual(last.reply, answer, text);
  });
});

test('ledger: step end done of a fix of a point of feedback records its line Reply:', () => {
  const w = work();
  const call = resumed(w);
  assert.equal(begin(call, w, 'fix:p1').status, 0);
  // With no --report, the finding asks only for Reply: fixed:.
  const none = call('step', 'end', 'fix:p1', 'done');
  assert.equal(none.status, 1, none.out);
  assert.deepEqual(none.lines.slice(0, 2), ['Add one line Reply: fixed: <what changed> to the ' +
    'report of fix:p1.', '  Give the call --report.']);
  assert.deepEqual(stored(w).ledger.steps.map((row) => row.state), ['running']);
  const done = call('step', 'end', 'fix:p1', 'done', '--report', report(call,
    'software-developer-fix-p1', 'Reply: fixed: The export starts with a header row.\ndone\n'));
  assert.equal(done.status, 0, done.out);
  assert.deepEqual(stored(w).ledger.steps[0].reply,
    { kind: 'fixed', reason: 'The export starts with a header row.' });
  // A report with no line Reply: ends done with no reply; a disputed one keeps its reply.
  for (const [id, text, answer] of [['fix:p2', 'Change: the header row.\n'],
    ['fix:p3', 'Reply: disputed: the export has a header row.\n',
      { kind: 'disputed', reason: 'the export has a header row.' }]]) {
    assert.equal(begin(call, w, id).status, 0, id);
    const ended = call('step', 'end', id, 'done', '--report',
      report(call, `software-developer-${id.replace(':', '-')}`, `${text}done\n`));
    assert.equal(ended.status, 0, ended.out);
    const last = stored(w).ledger.steps.at(-1);
    assert.equal(last.state, 'done', id);
    assert.deepEqual(last.reply, answer, id);
  }
  // The next push keeps the rows with their replies.
  assert.equal(begin(call, w, 'fix:p4').status, 0);
  assert.deepEqual(stored(w).ledger.steps.map((row) => row.reply?.kind),
    ['fixed', undefined, 'disputed', undefined]);
});

// A list `Left out:` that cannot be read refuses no step end done: the report is stored.
test('ledger: step end done accepts a report with a list Left out: that cannot be read', () => {
  const w = work();
  const call = resumed(w);
  const texts = [
    'Built it.\n\nLeft out:\n  - the cache: slow\n',
    'Left out: none\n- the cache: slow\n',
    'Left out: the cache\n',
    'Left out:\n\nBuilt it.\n',
    'Left out:\n- the cache: slow\nBuilt it.\n',
    'Left out:\n- a: r\n\n- b: r\n\nBuilt it.\n',
    '**Left out**:\n- the cache: slow\n',
    'left out: the cache\n',
    '## Left out: the cache\n',
    'Left out:\n\nLeft out: a\n',
  ];
  texts.forEach((text, at) => {
    const id = `deliverable:d-${at + 1}`;
    assert.equal(begin(call, w, id).status, 0, text);
    const ended = call('step', 'end', id, 'done', '--report',
      report(call, 'software-developer-plan', text));
    assert.equal(ended.status, 0, `${text}: ${ended.out}`);
    const row = stored(w).ledger.steps[at];
    assert.equal(row.state, 'done', text);
    assert.equal(row.report, text);
  });
});

test('ledger: step end done accepts each list Left out: that can be read, or none', () => {
  const w = work();
  const call = resumed(w);
  const texts = [
    'Left out:\n- the cache: slow\n- the docs: stale\n',
    'Left out:\n* the cache: slow\n',
    'Left out:\n- the cache: slow\n  and stale\n',
    'Left out:\n\n\n- the cache: slow\n',
    'Left out:\n- the cache: slow\n\n- the docs: stale\n\n\n',
    'Left out:\n- the cache: slow\n\n## Next\n\nBuilt it.\n',
    'Nothing was left out: the plan is built.\n',
    '**Left out:**\n- the cache: slow\n',
    'Left out: none\n',
    'Built it.\n',
  ];
  texts.forEach((text, at) => {
    const id = `deliverable:d-${at + 1}`;
    assert.equal(begin(call, w, id).status, 0);
    const ended = call('step', 'end', id, 'done', '--report',
      report(call, 'software-developer-plan', text));
    assert.equal(ended.status, 0, `${text}: ${ended.out}`);
    assert.equal(stored(w).ledger.steps[at].report, text);
  });
});

test('ledger: step end failed records a report with a list Left out: that cannot be read', () => {
  const w = work();
  const call = resumed(w);
  assert.equal(begin(call, w, 'plan').status, 0);
  const text = 'Left out:\n  - the cache: slow\n';
  const failed = call('step', 'end', 'plan', 'failed', '--report',
    report(call, 'software-developer-plan', text));
  assert.equal(failed.status, 0, failed.out);
  const row = stored(w).ledger.steps[0];
  assert.equal(row.state, 'failed');
  assert.equal(row.report, text);
});

// ---- Replays, rows and reports --------------------------------------------------------------

test('ledger: replays count once per later session', () => {
  const w = work();
  const first = resumed(w);
  deliver(first, w, 'plan');
  // The session that made the row counts no replay.
  begin(first, w, 'plan');
  assert.equal(stored(w).ledger.steps[0].replays, 0);
  const second = resumed(w);
  begin(second, w, 'plan');
  begin(second, w, 'plan');
  assert.equal(stored(w).ledger.steps[0].replays, 1);
  begin(resumed(w), w, 'plan');
  assert.equal(stored(w).ledger.steps[0].replays, 2);
});

test('ledger: a step with other inputs runs again at its next pass', () => {
  const w = work();
  const call = resumed(w);
  deliver(call, w, 'deliverable:d-1');
  fs.appendFileSync(w.inputs[0], 'A changed plan.\n');
  assert.equal(begin(call, w, 'deliverable:d-1').lines.at(-1),
    'Run deliverable:d-1 as pass 2: start its agent, then run step end.');
});

test('ledger: no step begins while a row runs, and step end needs a running row', () => {
  const w = work();
  const call = resumed(w);
  assert.equal(begin(call, w, 'plan').status, 0);
  const second = begin(call, w, 'checks');
  assert.equal(second.status, 1);
  // No finding: the one line has the fix.
  assert.deepEqual(second.lines, ['End the step plan, row 1, with step end, or run checks.cjs ' +
    'resume after a crash.']);
  const none = call('step', 'end', 'checks', 'done');
  assert.equal(none.status, 1);
  assert.deepEqual(none.lines, ['Start checks with step begin first: the ledger has no running ' +
    'row of it.']);
});

test('ledger: the line of a running row and of no running row keeps 100 characters', () => {
  const w = work();
  const call = resumed(w);
  // The longest id that the build ledger takes: fix: and 40 characters.
  const long = `fix:${'a'.repeat(40)}`;
  assert.equal(begin(call, w, long).status, 0);
  const second = begin(call, w, 'checks');
  assert.equal(second.status, 1);
  assert.equal(second.lines.length, 1, second.out);
  assert.equal(second.lines[0], `End the step fix:aaaaaa...aaaaaaaaa, row 1, with step end, ` +
    'or run checks.cjs resume after a crash.');
  // Room for a row of 3 digits.
  assert.ok([...second.lines[0]].length + 2 <= 100, second.lines[0]);
  const other = `fix:${'b'.repeat(40)}`;
  const none = call('step', 'end', other, 'done');
  assert.equal(none.status, 1);
  assert.equal(none.lines.length, 1, none.out);
  assert.ok([...none.lines[0]].length <= 100, none.lines[0]);
  assert.match(none.lines[0], /^Start fix:b+\.\.\.b+ with step begin first: the ledger has no /);
});

test('ledger: step begin and step end need resume first', () => {
  const w = work();
  const call = session(w);
  for (const result of [begin(call, w, 'plan'), call('step', 'end', 'plan', 'done')]) {
    assert.equal(result.status, 3, result.out);
    assert.deepEqual(result.lines.slice(0, 2), ['Run checks.cjs resume first, once at the start ' +
      'of the session.', '  The artifact folder has no .reports/ledger.json that resume writes.']);
  }
});

test('ledger: a script step records its hash and its push, and no long report', () => {
  const w = work();
  const call = resumed(w);
  assert.equal(begin(call, w, 'script:scenario-1').status, 0);
  const long = report(call, 'browser-demo-author-1', `${'é'.repeat(4097)}\n`);
  const script = ['script:scenario-1', 'done', '--script-sha256', sha('{}\n')];
  const cut = call('step', 'end', ...script, '--report', long);
  assert.equal(cut.status, 1, cut.out);
  assert.equal(cut.lines[0], 'Cut the report "browser-demo-author-1.md" to 8192 bytes as written ' +
    'in the ledger.');
  assert.equal(cut.lines[1], '  "browser-demo-author-1.md" has 8196 bytes in 4098 characters.');
  const ended = call('step', 'end', ...script, '--pushed', 'demo-script/scenario-1/2');
  assert.equal(ended.status, 0, ended.out);
  const row = stored(w).ledger.steps[0];
  assert.equal(row.script_sha256, sha('{}\n'));
  assert.deepEqual(row.pushed, [{ type: 'demo-script', name: 'scenario-1', version: 2 }]);
  // A failed step is recorded with no report when its report is too long or cannot be read.
  assert.equal(begin(call, w, 'plan').status, 0);
  const failed = call('step', 'end', 'plan', 'failed', '--report', long);
  assert.equal(failed.status, 0, failed.out);
  assert.deepEqual(failed.lines, [
    'Keep the next report to 8192 bytes as written in the ledger.',
    '  The report "browser-demo-author-1.md" has 8196 bytes in 4098 characters, so the row has ' +
      'none.',
    'Recorded plan, pass 1, as failed, with no report, and pushed the ledger.',
  ]);
  const plan = stored(w).ledger.steps[1];
  assert.equal(plan.state, 'failed');
  assert.equal(plan.report, undefined);
  assert.equal(begin(call, w, 'plan').status, 0);
  const gone = call('step', 'end', 'plan', 'failed', '--report',
    path.join(call.artifacts, '.reports', 'none.md'));
  assert.equal(gone.status, 0, gone.out);
  assert.equal(gone.lines[0], 'Name the report file that the agent wrote.');
  assert.match(gone.lines[1], /^ {2}".*" does not exist\.$/);
  assert.equal(stored(w).ledger.steps[2].state, 'failed');
});

test('ledger: --report takes only a file under .reports, and no link', () => {
  const w = work();
  const call = resumed(w);
  assert.equal(begin(call, w, 'plan').status, 0);
  const outside = path.join(fresh('elsewhere'), 'report.md');
  fs.writeFileSync(outside, 'done\n');
  const link = path.join(call.artifacts, '.reports', 'link.md');
  fs.symlinkSync(report(call, 'planner-1', 'done\n'), link);
  const cases = [
    [outside, 'Write the report under .reports of the artifact folder.', /^ {2}".*" is not there\./],
    [link, 'Name the report file, not a link to it.', /^ {2}".*" is a link\./],
    [path.join(call.artifacts, '.reports', 'none.md'), 'Name the report file that the agent wrote.',
      /^ {2}".*" does not exist\./],
  ];
  for (const [file, first, second] of cases) {
    const result = call('step', 'end', 'plan', 'done', '--report', file);
    assert.equal(result.status, 3, result.out);
    assert.equal(result.lines[0], first);
    assert.match(result.lines[1], second);
  }
});

test('ledger: wrong arguments exit 2 with the usage, and show no undefined', () => {
  const w = work();
  const call = resumed(w);
  const cases = [
    [['step'], /^Give step begin or step end\.\n  nothing is neither\./],
    [['step', 'begin'], /^Give the id of a step, such as plan, checks, deliverable:d-1, fix:f1 or fix:p1\.\n  nothing is none\./],
    [['step', 'begin', 'deliverable:d-0', 'implement-plan', 'x'], /^Give the id of a step.*\.\n  "deliverable:d-0" is none\./],
    [['step', 'begin', 'plan'], /^Give the workflow of the session in lower case\.\n  nothing is none\./],
    [['step', 'begin', 'plan', 'implement-plan'], /^Give step begin the files/],
    [['step', 'end', 'plan'], /^Give step end the state done or failed\.\n  nothing is neither\./],
    // Line 2 of a wrong --attempt has the cause: the parts, the name or the tier.
    ...[['a,b,slow', 'The tier "slow" is not light, balanced or thinking\\.'],
      ['a,b,fast', 'The tier "fast" is not light, balanced or thinking\\.'],
      ['a,b', 'The value is "a,b", which has 2 parts\\.'],
      ['a,b,balanced,m', 'The value is "a,b,balanced,m", which has 4 parts\\.'],
      ['A,b,balanced', 'The agent "A" is not a lower-case name of at most 32 characters\\.'],
      ['a,B,balanced', 'The role "B" is not a lower-case name of at most 32 characters\\.'],
    ].map(([value, cause]) => [['step', 'end', 'plan', 'done', '--attempt', value],
      new RegExp('^Give --attempt as <agent>,<role>,<tier>, with a tier of light, balanced, ' +
        `thinking\\.\\n {2}${cause}\\n`)]),
    [['step', 'end', 'plan', 'done', '--pushed', 'spec/main/0'], /^Give --pushed as/],
    [['step', 'end', 'plan', 'done', '--report'], /^Give --report a value\./],
    [['step', 'end', 'plan', 'done', '--report', 'a', '--report', 'b'], /^Give --report once\./],
    [['step', 'end', 'plan', 'done', '--inputs', 'a', '--inputs', 'b'], /^Give --inputs once/],
    [['step', 'end', 'plan', 'done', '--script-sha256', 'ABC'], /^Give --script-sha256 64 lower-case hex digits\.\n  "ABC" is not\./],
    [['step', 'end', 'plan', 'done', '--ot\u0007her', 'x'], /^Give step end only the flags that its usage lists\.\n  The flags are --report, --attempt, --pushed, --folder, --inputs, --script-sha256, --escalated, and "--ot her" is none of them\./],
    [['resume', 'now'], /^Give resume no argument\./],
    [['step', 'begin', 'plan', 'implement-plan', 'x', '--inputs'],
      /^Give --inputs once, with the path of inputs\.json from the prompt\./],
    [['step', 'begin', 'plan', 'implement-plan', '--inputs', 'a', '--inputs', 'b', 'x'],
      /^Give --inputs once/],
    [['step', 'begin', 'plan', 'implement-plan', '--artifacts', '--inputs', 'a', 'x'],
      /^Give --artifacts once, with the path of the folder of the pulled build plans\./],
    [['step', 'begin', 'plan', 'implement-plan', '--inputs', 'a'], /^Give step begin the files/],
    [['step', 'begin', 'plan', 'implement-plan', '--notes', 'x', '--notes'], /^Give --notes once\./],
    [['step', 'begin', 'plan', 'implement-plan', '--notes'], /^Give step begin the files/],
    // A name of --folder has the form of the name of a folder of the run.
    ...[['R_2'], ['.'], ['a'.repeat(65)]].flatMap((value) => [
      ['step', 'begin', 'plan', 'implement-plan', '--folder', ...value, 'x'],
      ['step', 'end', 'plan', 'done', '--folder', ...value]])
      .map((argv) => [argv, /^Give --folder once, with the name of a folder of the run\./]),
    [['step', 'begin', 'plan', 'implement-plan', '--folder', 'r-2', '--folder', 'r-2', 'x'],
      /^Give --folder once/],
    [['step', 'end', 'plan', 'done', '--folder', 'r-2', '--folder', 'r-2'], /^Give --folder once/],
  ];
  for (const [argv, pattern] of cases) {
    const result = call(...argv);
    assert.equal(result.status, 2, argv.join(' '));
    assert.match(result.err, pattern, argv.join(' '));
    assert.doesNotMatch(result.err, /undefined/, argv.join(' '));
    assert.match(result.err, new RegExp('\\| step begin <id> <workflow> \\[--inputs <path>\\] ' +
      '\\[--artifacts <folder>\\] \\[--folder <name>\\]\\n {7}\\[--notes\\] <file>\\.\\.\\.'));
  }
});

// ---- The notes of the work item in the key of a step -----------------------------------------

// noteOf returns a note of the work item as qory prints it in `work-item show`.
const noteOf = (id, kind = 'request_changes', note = 'Write "Okay" on the button.') =>
  ({ id, kind, stage_id: 'st_build', by: { name: 'Sam Example' }, note,
    artifact_version_id: null, at: T });

// openNotes writes notes as the notes that the qory stub prints for `work-item show`.
function openNotes(w, notes) {
  fs.writeFileSync(path.join(w.bin, 'work-item.json'), JSON.stringify({ notes }));
}

// noted runs step begin of id with --notes, and inputs as the files of the step.
const noted = (call, w, id = 'deliverable:d-1', inputs = w.inputs) =>
  call('step', 'begin', id, 'implement-plan', '--notes', ...inputs);

// ended commits a change, unless change is false, and ends the step id with state.
function ended(call, w, state, id = 'deliverable:d-1', change = true) {
  if (change) commit(w, `${slug(id)}-${state}.txt`, `The change of ${id}, ${Math.random()}.\n`);
  const file = report(call, `software-developer-${slug(id)}`, `Built ${id}.\n\n${state === 'done' ? 'done' : 'blocked'}\n`);
  const result = call('step', 'end', id, state, '--report', file,
    '--attempt', 'software-developer,developer,balanced');
  assert.equal(result.status, 0, result.out);
}

// keyOf returns the inputs of a row of w with the notes of ids, as step begin computes them.
const keyOf = (w, ids) => sha(JSON.stringify([...hashes([...w.inputs, ...OWN]),
  ...[...ids].sort().map((id) => `note ${id}`)]));

const passOf = (result) => result.lines.at(-1).replace(/^(Replay|Run) deliverable:d-1 (from|as) pass (\d+):.*$/, '$1 $3');

test('ledger: step begin reads the notes past the cache, and a push drops the work item', () => {
  const lib = path.join(MODULES, 'core/skills/running-a-workflow/lib');
  const lockCache = require(path.join(lib, 'lock-cache.cjs'));
  const { workItemShow } = require(path.join(lib, 'base.cjs'));
  const w = work();
  // The guard makes .qory/build of the working folder at its first cache.
  fs.mkdirSync(path.join(w.repo, '.qory', 'build'), { recursive: true });
  const call = resumed(w);
  const io = { plugin: call.plugin, cwd: w.repo };
  const ids = () => lockCache.workItem(io, 'step begin', () => workItemShow(w.qory, w.env))
    .item.notes.map((note) => note.id);
  openNotes(w, [noteOf('gd_1')]);
  assert.deepEqual(ids(), ['gd_1']);
  openNotes(w, [noteOf('gd_2')]);
  assert.deepEqual(ids(), ['gd_1']);
  // step begin reads the notes from qory, past the entry of the cache, which a process of an
  // agent can forge; its push of the ledger changes the work item, so it drops the entry, and
  // the next read shows the new notes.
  assert.equal(passOf(noted(call, w)), 'Run 1');
  assert.equal(stored(w).ledger.steps[0].inputs, keyOf(w, ['gd_2']));
  assert.deepEqual(ids(), ['gd_2']);
  // A folder below the working folder keeps no cache.
  const sub = path.join(w.repo, 'src');
  fs.mkdirSync(sub);
  const below = { ...io, cwd: sub };
  assert.equal(lockCache.scopeOf(below, 'step begin'), null);
  assert.equal(fs.existsSync(path.join(sub, '.qory')), false);
});

test('ledger: --notes keys a step on the ids of the open notes of a person, sorted', () => {
  const w = work();
  // A blank note and a kind that no person writes count for nothing: the key is that of the
  // files alone, as without --notes.
  openNotes(w, [noteOf('gd_blank', 'request_changes', '  \n'), noteOf('gd_ok', 'approve')]);
  let call = resumed(w);
  assert.equal(passOf(noted(call, w)), 'Run 1');
  assert.equal(stored(w).ledger.steps[0].inputs, inputHash(w));
  ended(call, w, 'done');
  // An escalation and a request of changes each start a new pass, with their ids sorted.
  openNotes(w, [noteOf('gd_b', 'escalation'), noteOf('gd_a')]);
  call = resumed(w);
  assert.equal(passOf(noted(call, w)), 'Run 2');
  assert.equal(stored(w).ledger.steps[1].inputs, keyOf(w, ['gd_a', 'gd_b']));
  ended(call, w, 'done');
  // The same notes in another order, and with another name and text, replay the pass.
  openNotes(w, [noteOf('gd_a', 'request_changes', 'Another text.'), noteOf('gd_b', 'escalation')]);
  assert.equal(passOf(noted(resumed(w), w)), 'Replay 2');
});

test('ledger: with --notes, a closed note replays the done pass with the notes that stay open', () => {
  const w = work();
  let call = resumed(w);
  assert.equal(passOf(noted(call, w)), 'Run 1');
  ended(call, w, 'done');
  openNotes(w, [noteOf('gd_a')]);
  call = resumed(w);
  assert.equal(passOf(noted(call, w)), 'Run 2');
  ended(call, w, 'done');
  openNotes(w, [noteOf('gd_a'), noteOf('es_b', 'escalation')]);
  call = resumed(w);
  assert.equal(passOf(noted(call, w)), 'Run 3');
  ended(call, w, 'done');
  // The note es_b closes and gd_a stays open: pass 2 replays, below pass 3.
  openNotes(w, [noteOf('gd_a')]);
  assert.equal(passOf(noted(resumed(w), w)), 'Replay 2');
  // Both close: pass 1, with the files alone, replays.
  openNotes(w, []);
  assert.equal(passOf(noted(resumed(w), w)), 'Replay 1');
  assert.deepEqual(stored(w).ledger.steps.map((row) => [row.pass, row.state, row.replays]),
    [[1, 'done', 1], [2, 'done', 1], [3, 'done', 0]]);
});

test('ledger: with --notes, no pass replays after a failed pass that left its work on the head', () => {
  // A failed pass for a note, then the note closes.
  const w = work();
  let call = resumed(w);
  assert.equal(passOf(noted(call, w)), 'Run 1');
  ended(call, w, 'done');
  openNotes(w, [noteOf('gd_a')]);
  call = resumed(w);
  assert.equal(passOf(noted(call, w)), 'Run 2');
  ended(call, w, 'failed');
  openNotes(w, []);
  assert.equal(passOf(noted(resumed(w), w)), 'Run 3');
  // A failed pass for another input file, such as an open finding, then the file is gone.
  const v = work();
  call = resumed(v);
  assert.equal(passOf(noted(call, v)), 'Run 1');
  ended(call, v, 'done');
  const finding = path.join(path.dirname(v.inputs[0]), 'open-findings.json');
  fs.writeFileSync(finding, '{"findings":[]}\n');
  call = resumed(v);
  assert.equal(passOf(noted(call, v, 'deliverable:d-1', [...v.inputs, finding])), 'Run 2');
  ended(call, v, 'failed');
  assert.equal(passOf(noted(resumed(v), v)), 'Run 3');
});

test('ledger: a review comment is a note, unless the skill of the workflow reads them', () => {
  const sent = { ...noteOf('rc_a', 'answer'), comment: 'c1' };
  // Qory Apiary gives a reply on a comment no id: its id is the one of its source in feedback.
  const reply = { ...noteOf(null, 'answer', 'Not yet.\r\n'), comment: 'c1' };
  const key = `cm_${sha(`${reply.at}\nNot yet.\n`).slice(0, 16)}`;
  // An answer to a question, and a note of an older Qory Apiary, have no member comment.
  const others = [noteOf('an_b', 'answer'), noteOf('rc_c', 'answer'), noteOf(null, 'answer')];
  const passes = (comment, line) => {
    const w = work();
    const { plugin, own } = ownHome([SKILL, DEVELOPER, DEBUGGER]);
    if (line) fs.appendFileSync(own(SKILL), `\n${line}\n`);
    openNotes(w, others);
    let call = resumed(w, { plugin });
    const got = [passOf(noted(call, w))];
    ended(call, w, 'done');
    openNotes(w, [...others, comment]);
    call = resumed(w, { plugin });
    got.push(passOf(noted(call, w)));
    return [got, stored(w).ledger.steps.at(-1).notes];
  };
  assert.deepEqual(passes(sent), [['Run 1', 'Run 2'], ['rc_a']]);
  assert.deepEqual(passes(reply), [['Run 1', 'Run 2'], [key]]);
  assert.deepEqual(passes(sent, 'Review comments: read.'), [['Run 1', 'Replay 1'], []]);
  assert.deepEqual(passes(reply, 'Review comments: read.'), [['Run 1', 'Replay 1'], []]);
  // The rule is in the skill, and each workflow whose writers reply has the line.
  const read = (file) => fs.readFileSync(path.join(MODULES, file), 'utf8');
  assert.match(read('core/skills/running-a-workflow/SKILL.md').replace(/\s+/g, ' '),
    /each `answer` with a `comment`, unless your workflow's skill has the line "Review comments: read\."/);
  for (const name of ['write-specification', 'write-requirements', 'draw-mockups',
    'record-technical-decisions', 'write-demo-scenarios']) {
    assert.match(read(`software-factory/skills/workflow-${name}/SKILL.md`),
      /^Review comments: read\.$/m, name);
  }
});

test('ledger: shortcut: a pass made while a note was open is no pass of the files alone', () => {
  // After every note closes, no row has the inputs of the files alone, so a new pass runs:
  // a row keeps no hash of the files alone yet.
  const w = work();
  openNotes(w, [noteOf('gd_move', 'move', 'Take this now.')]);
  const call = resumed(w);
  assert.equal(passOf(noted(call, w)), 'Run 1');
  ended(call, w, 'done');
  openNotes(w, []);
  assert.equal(passOf(noted(resumed(w), w)), 'Run 2');
});

test('ledger: --notes starts no row when work-item show fails, and states the cause', () => {
  const w = work();
  const call = resumed(w);
  const head = 'Start no agent: step begin could not read the notes of the work item.';
  fs.writeFileSync(path.join(w.bin, 'fail-show'), '');
  let got = noted(call, w);
  assert.equal(got.status, 3, got.out);
  assert.deepEqual(got.lines.slice(0, 2).map((line) => line.trim()), [head, 'qory work-item show exited with 4: Sign in ' +
    'to qory first.']);
  fs.rmSync(path.join(w.bin, 'fail-show'));
  fs.writeFileSync(path.join(w.bin, 'kill-show'), '');
  got = noted(call, w);
  assert.equal(got.status, 3, got.out);
  assert.deepEqual(got.lines.slice(0, 2).map((line) => line.trim()), [head, 'qory work-item show stopped with SIGKILL.']);
  fs.rmSync(path.join(w.bin, 'kill-show'));
  for (const [text, line] of [['[]', 'qory work-item show printed no list notes.'],
    [JSON.stringify({ notes: [{ kind: 'move', note: 'Take this now.' }] }),
      'qory work-item show printed a note with no id.']]) {
    fs.writeFileSync(path.join(w.bin, 'work-item.json'), text);
    got = noted(call, w);
    assert.equal(got.status, 3, got.out);
    assert.deepEqual(got.lines.slice(0, 2).map((line) => line.trim()), [head, line]);
  }
  const qory = w.qory;
  w.qory = path.join(w.bin, 'no-such-qory');
  got = noted(call, w);
  assert.equal(got.status, 3, got.out);
  assert.equal(got.lines[0], head, got.out + got.err);
  assert.match(got.lines[1], /^ {2}no-such-qory work-item show could not run: spawnSync /);
  w.qory = qory;
  // None of the calls started a row.
  assert.equal(stored(w).number, 0);
});

// ---- Pushes, pulls and inputs that fail -----------------------------------------------------

test('ledger: a failed push changes no draft, and its line asks for resume', () => {
  const w = work();
  const call = resumed(w);
  deliver(call, w, 'deliverable:d-1');
  const draft = fs.readFileSync(path.join(call.artifacts, 'build-ledger.json'), 'utf8');
  fs.writeFileSync(path.join(w.bin, 'fail-push'), '');
  const failed = begin(call, w, 'deliverable:d-2');
  assert.equal(failed.status, 3, failed.out);
  assert.equal(failed.lines[0], 'Run checks.cjs resume, then step begin again.');
  assert.equal(failed.lines[1],
    '  qory artifact push build-ledger exited with 1: The push failed: 503 unavailable.');
  assert.equal(fs.readFileSync(path.join(call.artifacts, 'build-ledger.json'), 'utf8'), draft);
});

test('ledger: a push that stored the version and failed leaves the draft behind; resume reads the store', () => {
  const w = work();
  const call = resumed(w);
  fs.writeFileSync(path.join(w.bin, 'stored-then-fail'), '');
  assert.equal(begin(call, w, 'plan').status, 3);
  fs.rmSync(path.join(w.bin, 'stored-then-fail'));
  // The store has the running row, the draft does not: the next push fails the kept rule.
  const next = begin(call, w, 'checks');
  assert.equal(next.status, 3, next.out);
  assert.equal(next.lines[0], 'Run checks.cjs resume, then step begin again.');
  const again = call('resume');
  assert.deepEqual(again.lines.slice(0, -1), ['Run plan again.', '  Its pass 1 of plan stopped ' +
    'while it ran, so step begin starts pass 2.']);
  assert.equal(begin(call, w, 'checks').status, 0);
});

// planText returns a build plan whose deliverable d-<N> lists the criteria of criteria[N - 1],
// such as ['ac-1'].
const planText = (criteria) => ['## Summary', '', 'The plan.', '', '## Deliverables', '',
  '| Id | Change | Criteria | Files | Check |', '| --- | --- | --- | --- | --- |',
  ...criteria.map((ids, n) =>
    `| d-${n + 1} | A change. | ${ids.join(', ')} | src/a.js | tests/a.test.js |`),
  '', '## Commands', '', '| Kind | Command | Test files | Result file | Result format | Rerun | Source |', '| --- | --- | --- | --- | --- | --- |',
  '| targeted | none | none | none | none | none | The shop has no tests. |', ''].join('\n');

// startFolder writes a folder of build plans, as qory pulls it at the start of a run, with the
// plan of criteria, as planText takes them, as version 1, and returns its path.
function startFolder(criteria) {
  const folder = fresh('start');
  fs.writeFileSync(path.join(folder, 'index.json'), JSON.stringify({ version: 1, artifacts: [
    { type: 'build-plan', name: 'main', approved_version: null, newest_version: 1,
      versions: [{ id: 'av_start1', number: 1, writer: { kind: 'run', run_id: 'run-1' } }] },
  ] }));
  const plan = path.join(folder, 'build-plan', 'main', 'v1');
  fs.mkdirSync(plan, { recursive: true });
  fs.writeFileSync(path.join(plan, 'build-plan.md'), planText(criteria));
  return folder;
}

// inputsFile writes the inputs.json of a run with the members of qory, and returns its path.
function inputsFile(qory) {
  const file = path.join(fresh('in'), 'inputs.json');
  fs.writeFileSync(file, JSON.stringify({ qory: { harness_extensions: {}, ...qory } }));
  return file;
}

test('ledger: step begin with an inputs.json without a start member exits 3', () => {
  const w = work();
  const call = resumed(w);
  const before = pushes(w);
  const start = startFolder([['ac-1']]);
  for (const [qory, member] of [
    [{ start_commits: [{ path: w.repo, commit: headOf(w) }] }, 'start_artifacts'],
    [{ start_artifacts: start }, 'start_commits'],
  ]) {
    const result = begin(call, w, 'plan', ['--inputs', inputsFile(qory), ...w.inputs]);
    assert.equal(result.status, 3, result.out);
    assert.deepEqual(result.lines.slice(0, 2), [
      'Give --inputs the inputs.json that qory wrote for the run.',
      `  inputs.json has no member qory.${member}, which qory writes, so the start of the run is ` +
        'unknown.',
    ]);
  }
  assert.equal(pushes(w), before);
  assert.equal(stored(w).number, 0);
});

// ledgerIndex writes the index.json of the store with the versions of build-ledger, each
// { number } with cancelled or withdrawn set to true when given.
function ledgerIndex(w, versions) {
  fs.writeFileSync(path.join(w.store, 'index.json'), JSON.stringify({ version: 1, artifacts: [{
    type: 'build-ledger', name: 'main', approved_version: null,
    newest_version: Math.max(...versions.filter((one) => one.cancelled !== true)
      .map((one) => one.number)),
    versions: versions.map((one) => ({ id: `av_bl${one.number}`, writer: { kind: 'run',
      run_id: `run-${one.number}` }, ...one })),
  }] }));
}

// rowsOf returns a ledger of the first count rows of fullLedger.
const rowsOf = (w, count) => ({ steps: fullLedger(w).steps.slice(0, count), escalations: [] });

test('ledger: resume skips a version of a cancelled run', () => {
  const w = work();
  store(w, rowsOf(w, 2));
  store(w, rowsOf(w, 3));
  ledgerIndex(w, [{ number: 1 }, { number: 2, cancelled: true }]);
  const call = session(w);
  assert.equal(call('resume').lines.at(-1),
    'Read version 1 of the ledger: 2 rows, 2 done, 0 escalations.');
  const copy = JSON.parse(fs.readFileSync(path.join(call.artifacts, '.reports',
    'build-ledger.json'), 'utf8'));
  assert.equal(copy.steps.length, 2);
  // The next row follows version 1, as the push check compares it.
  const begun = begin(call, w, 'deliverable:d-1');
  assert.equal(begun.status, 0, begun.out);
  assert.deepEqual(stored(w).ledger.steps.map((row) => row.id),
    ['fix:f1', 'fix:f2', 'deliverable:d-1']);
});

test('ledger: resume of a withdrawn ledger takes the version before the withdrawal', () => {
  const w = work();
  store(w, rowsOf(w, 2));
  store(w, rowsOf(w, 3));
  // Version 2 is of a cancelled run, and version 3 is a withdrawal, with no files.
  ledgerIndex(w, [{ number: 1 }, { number: 2, cancelled: true }, { number: 3, withdrawn: true }]);
  const call = session(w);
  assert.equal(call('resume').lines.at(-1),
    'Read version 1 of the ledger: 2 rows, 2 done, 0 escalations.');
  // Without the cancelled version, the version before the withdrawal is version 2.
  const plain = work();
  store(plain, rowsOf(plain, 2));
  store(plain, rowsOf(plain, 3));
  ledgerIndex(plain, [{ number: 1 }, { number: 2 }, { number: 3, withdrawn: true }]);
  assert.equal(session(plain)('resume').lines.at(-1),
    'Read version 2 of the ledger: 3 rows, 3 done, 0 escalations.');
});

test('ledger: a withdrawn ledger whose earlier version was not pulled names its pull', () => {
  const w = work();
  store(w, rowsOf(w, 2));
  store(w, rowsOf(w, 3));
  ledgerIndex(w, [{ number: 1 }, { number: 2 }, { number: 3, withdrawn: true }]);
  // A plain pull skips version 2, the version before the withdrawal.
  fs.rmSync(path.join(w.store, 'build-ledger', 'main', 'v2'), { recursive: true });
  const result = session(w)('resume');
  assert.equal(result.status, 3, result.out);
  assert.deepEqual(result.lines.slice(0, 2), [
    'Run `qory artifact pull build-ledger --version 2`, then check again.',
    '  The store lacks build-ledger version 2, the version before the withdrawal.',
  ]);
});

test('ledger: a stale v<N> folder does not decide where resume starts', () => {
  const w = work();
  store(w, rowsOf(w, 2));
  store(w, rowsOf(w, 3));
  // A folder v3 that index.json does not list, as an earlier pull can leave it.
  const stale = path.join(w.store, 'build-ledger', 'main', 'v3');
  fs.mkdirSync(stale, { recursive: true });
  fs.writeFileSync(path.join(stale, 'build-ledger.json'), JSON.stringify(rowsOf(w, 4)));
  const call = session(w);
  assert.equal(call('resume').lines.at(-1),
    'Read version 2 of the ledger: 3 rows, 3 done, 0 escalations.');
  const copy = JSON.parse(fs.readFileSync(path.join(call.artifacts, '.reports',
    'build-ledger.json'), 'utf8'));
  assert.equal(copy.steps.length, 3);
  // Without the copy, step begin reads the same version, with v3 left in the artifact folder,
  // and its push passes the push check, which compares it with version 2, with v3 left in the
  // store.
  assert.ok(fs.existsSync(path.join(call.artifacts, 'build-ledger', 'main', 'v3')));
  fs.rmSync(path.join(call.artifacts, '.reports', 'build-ledger.json'));
  const begun = begin(call, w, 'fix:f1');
  assert.equal(begun.status, 0, begun.out);
  assert.match(begun.lines.at(-1), /^Replay fix:f1 from pass 1/);
  assert.ok(fs.existsSync(path.join(stale, 'build-ledger.json')));
  const pushed = stored(w);
  assert.equal(pushed.number, 4);
  assert.equal(pushed.ledger.steps.length, 3);
});

test('ledger: both locks exist during every push and pull of qory', () => {
  const w = work();
  const lines = () => fs.readFileSync(path.join(w.bin, 'locks'), 'utf8').split('\n')
    .filter(Boolean);
  const first = resumed(w);
  // step begin and step end each push once.
  deliver(first, w, 'deliverable:d-1');
  assert.equal(begin(first, w, 'deliverable:d-2').status, 0);
  // resume of the next session pulls, and pushes once, with the running row marked failed.
  assert.equal(session(w)('resume').status, 0);
  const both = 'build-ledger.json.lock ledger.json.lock ';
  assert.deepEqual(lines(), ['pull', 'push', 'push', 'push', 'pull', 'push']
    .map((action) => `${action}:${both}`));
  const reports = path.join(first.artifacts, '.reports');
  assert.deepEqual(fs.readdirSync(reports).filter((one) => one.includes('.lock')), []);
});

test('ledger: a call that waits for the lock too long exits 3 with nothing pushed', () => {
  for (const [verb, name] of [['step begin', 'build-ledger.json'], ['step end', 'ledger.json'],
    ['resume', 'build-ledger.json']]) {
    const w = work();
    const call = resumed(w);
    const other = session(w, { artifacts: call.artifacts, run: call.run, lockWait: 50 });
    const before = pushes(w);
    if (verb === 'step end') assert.equal(begin(call, w, 'plan').status, 0);
    const started = pushes(w);
    // A lock that a running process holds, as another call does during its push.
    const lock = path.join(call.artifacts, '.reports', `${name}.lock`);
    fs.writeFileSync(lock, String(process.pid));
    const argv = { 'step begin': ['step', 'begin', 'plan', 'implement-plan', ...w.inputs],
      'step end': ['step', 'end', 'plan', 'failed'], resume: ['resume'] }[verb];
    const result = other(...argv);
    assert.equal(result.status, 3, result.out);
    assert.deepEqual(result.lines, [
      `Run ${verb} again after the other call finishes: another call held the ledger lock ` +
        'for 0.05 s.',
      `  .reports/${name}.lock still exists after 0.05 s of tries.`,
    ]);
    assert.ok([...result.lines[0]].length <= 100, result.lines[0]);
    assert.equal(pushes(w), started, verb);
    assert.ok(started >= before);
    // The lock of the other call stays, and the next call passes once it is gone.
    assert.equal(fs.readFileSync(lock, 'utf8'), String(process.pid));
    fs.rmSync(lock);
    assert.equal(other(...argv).status, 0, verb);
  }
});

// parallel runs each argv of list as checks.cjs in a separate process, all at once, in the
// session of call, and returns { argv, status, out } of each.
async function parallel(w, call, list) {
  const { spawn } = require('node:child_process');
  const env = { ...w.env, ARTIFACTS: call.artifacts, QORY_RUN_ID: call.run,
    QORY_HARNESS_HOME: DECOY };
  delete env.QORY_SESSION;
  const file = enterRun(call.plugin, call.run);
  const start = Date.now() + 1000;
  const code = (argv) => `const { main } = require(${JSON.stringify(SCRIPT)});
let out = '';
let err = '';
const sink = { write: (text) => { out += text; } };
while (Date.now() < ${start});
const status = main(${JSON.stringify(withInputs(argv, file))}, {
  cwd: ${JSON.stringify(w.repo)}, artifacts: [${JSON.stringify(call.artifacts)}],
  env: ${JSON.stringify(env)}, plugin: ${JSON.stringify(call.plugin)},
  qory: ${JSON.stringify(w.qory)}, out: sink,
  spawn: require(${JSON.stringify(path.join(__dirname, 'sh-fakes.js'))})
    .shSpawn(${JSON.stringify(tmp)}),
  err: { write: (text) => { out += text; err += text; } }, firstLine: ${CHILD},
});
process.stdout.write(JSON.stringify({ status, out, err }));`;
  const runs = await Promise.all(list.map((argv) => new Promise((resolve) => {
    const proc = spawn(process.execPath, ['-e', code(argv)],
      { stdio: ['ignore', 'pipe', 'pipe', 'pipe'] });
    let out = '';
    let lines = '';
    proc.stdout.on('data', (data) => { out += data; });
    proc.stderr.on('data', (data) => { out += data; });
    proc.stdio[3].on('data', (data) => { lines += data; });
    proc.on('close', () => resolve({ argv, lines, ...JSON.parse(out) }));
  })));
  return runs.map(({ argv, status, out, err, lines }) => {
    const first = watch();
    first.read(lines);
    first.check(status, err);
    return { argv, status, out };
  });
}

test('ledger: each step call in parallel that passes is in the newest stored version', async () => {
  const w = work();
  const first = resumed(w);
  const done = Array.from({ length: 4 }, (_, n) => `deliverable:d-${n + 1}`);
  for (const id of done) deliver(first, w, id);
  // In the next session, four calls each replay one done row, and one call adds a row. A
  // replay after the new row exits 1, because that row runs.
  const call = resumed(w);
  const ids = [...done, 'deliverable:d-5'];
  const runs = await parallel(w, call, ids.map((id) =>
    ['step', 'begin', id, 'implement-plan', ...w.inputs]));
  const passed = runs.filter((run) => run.status === 0);
  assert.ok(passed.length >= 1, JSON.stringify(runs));
  for (const run of runs.filter((one) => one.status !== 0)) {
    assert.equal(run.status, 1, run.out);
    assert.match(run.out, /^End the step deliverable:d-5, row \d+, with step end/, run.out);
  }
  const newest = stored(w).ledger;
  const reports = path.join(call.artifacts, '.reports');
  const copy = fs.readFileSync(path.join(reports, 'build-ledger.json'), 'utf8');
  const mark = JSON.parse(fs.readFileSync(path.join(reports, 'ledger.json'), 'utf8'));
  assert.equal(copy, JSON.stringify(newest));
  for (const run of passed) {
    const id = run.argv[2];
    const row = newest.steps.find((one) => one.id === id);
    if (id === 'deliverable:d-5') {
      assert.equal(row.state, 'running', id);
      assert.ok(mark.rows.includes(`${id}\n1`), id);
    } else {
      assert.equal(row.replays, 1, id);
      assert.ok(mark.replayed.includes(`${id}\n1`), id);
    }
  }
  // Each replay that exited 1 left its row unchanged.
  for (const run of runs.filter((one) => one.status !== 0)) {
    assert.equal(newest.steps.find((one) => one.id === run.argv[2]).replays, 0);
  }
  assert.deepEqual(fs.readdirSync(reports).filter((one) => one.includes('.lock')), []);
});

// ownHome returns the plugin folder <home>/modules/core of a new harness home with the modules
// core and software-factory of this checkout and, before them by name, a module aa-own with a
// copy of each file of files, a path under software-factory, so that a test can change it.
// roles, when given, is the list roles of <home>/roles.json, as qory writes it. It returns
// { plugin, home, own }, where own(file) is the path of the copy of file.
function ownHome(files, roles) {
  const home = fresh('own-home');
  const modules = path.join(home, 'modules');
  for (const name of ['core', 'software-factory']) {
    fs.mkdirSync(modules, { recursive: true });
    fs.symlinkSync(path.join(MODULES, name), path.join(modules, name));
  }
  const own = (file) => path.join(modules, 'aa-own', file);
  for (const file of files) {
    fs.mkdirSync(path.dirname(own(file)), { recursive: true });
    fs.copyFileSync(path.join(MODULES, 'software-factory', file), own(file));
  }
  if (roles) fs.writeFileSync(path.join(home, 'roles.json'), JSON.stringify({ roles }));
  return { plugin: path.join(modules, 'core'), home, own };
}

const SKILL = 'skills/workflow-implement-plan/SKILL.md';
const DEVELOPER = 'agents/software-developer.md';
const DEBUGGER = 'agents/software-debugger.md';

test('ledger: step begin adds the skill and the agent files of the step after its files', () => {
  const w = work();
  const { plugin, own } = ownHome([SKILL, DEVELOPER, DEBUGGER]);
  const listed = (call) => call('step', 'begin', 'deliverable:d-1', 'implement-plan',
    ...w.inputs);
  const first = resumed(w, { plugin });
  assert.equal(listed(first).lines.at(-1),
    'Run deliverable:d-1 as pass 1: start its agent, then run step end.');
  // The key is the one that a session got before, when it listed the skill and the agent
  // files itself after its files, so a row of that session replays.
  const old = sha(JSON.stringify(hashes([...w.inputs, own(SKILL), own(DEVELOPER),
    own(DEBUGGER)])));
  assert.equal(stored(w).ledger.steps[0].inputs, old);
  commit(w, 'd-1.txt', 'The change.\n');
  assert.equal(first('step', 'end', 'deliverable:d-1', 'done').status, 0);
  assert.match(listed(resumed(w, { plugin })).lines.at(-1), /^Replay deliverable:d-1 from pass 1/);
  // A change to an agent file runs the step again.
  fs.appendFileSync(own(DEBUGGER), 'One more rule.\n');
  const changed = listed(resumed(w, { plugin }));
  assert.equal(changed.status, 0, changed.out);
  assert.equal(changed.lines.at(-1), 'Run deliverable:d-1 as pass 2: start its agent, then ' +
    'run step end.');
  assert.equal(stored(w).ledger.steps[1].inputs, sha(JSON.stringify(hashes([...w.inputs,
    own(SKILL), own(DEVELOPER), own(DEBUGGER)]))));
});

// claudeHome returns <home>/claude/plugin of a new harness home that qory composes for Claude
// Code: the plugin folder of a session, which has the skills and agents of core and
// software-factory, outside the working folders.
function claudeHome() {
  const home = fresh('claude-home');
  composed.compose(home);
  return { home, plugin: composed.linkPlugin(path.join(home, 'claude', 'plugin')) };
}

test('ledger: from the plugin of Claude Code, each step adds its skill and its agent', () => {
  for (const [id, workflow, agent] of [['plan', 'plan-implementation', 'build-planner'],
    ['checks', 'write-acceptance-checks', 'acceptance-check-writer'],
    ['small-change', 'implement-fast-track', 'software-developer']]) {
    const w = work();
    const { plugin } = claudeHome();
    const call = resumed(w, { plugin });
    const begun = call('step', 'begin', id, workflow, w.inputs[0]);
    assert.equal(begun.status, 0, begun.out);
    assert.equal(stored(w).ledger.steps[0].inputs, sha(JSON.stringify(hashes([w.inputs[0],
      path.join(plugin, 'skills', `workflow-${workflow}`, 'SKILL.md'),
      path.join(plugin, 'agents', `${agent}.md`)]))), id);
  }
});

// runtimeHome returns a harness home and a checkout apart from it, as qory composes and links
// them for runtime, a name of a folder of qory's internal/render: <home>/skills has the skills
// of core and software-factory, and the skills/ of each plugin folder in the home is a link to
// it. It writes the planner build-planner where qory writes the agents of runtime, with a text
// of that place, and returns { home, checkout, agent }, agent the path of that file or null.
// The checkout has, as files of the target, agents/, .github/agents and .agents/agents with a
// planner each, unless qory links that folder for runtime.
function runtimeHome(runtime) {
  const home = fresh(`${runtime}-home`);
  const checkout = fresh('checkout');
  composed.compose(home);
  composed.linkPlugin(home);
  const link = (target, at) => {
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.symlinkSync(target, at);
  };
  const put = (file) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `The planner at ${path.relative(home, file)}.\n`);
    return file;
  };
  // The plugin folders of runtime in the home, and the folder and the end of its agents.
  const places = {
    claude: [['claude', 'claude/plugin'], 'claude/agents', '.md'],
    codex: [['codex'], 'codex/agents', '.toml'],
    copilot: [['copilot/workspace/.github'], 'copilot/agents', '.agent.md'],
    cursor: [['cursor/plugin'], 'cursor/agents', '.md'],
    gemini: [['gemini'], 'gemini/agents', '.md'],
    goose: [[], 'goose/agents', '.md'],
    opencode: [['opencode'], 'opencode/agents', '.md'],
  };
  const [plugins, folder, end] = places[runtime] || [[], null, null];
  for (const plugin of plugins) link(path.join(home, 'skills'), path.join(home, plugin, 'skills'));
  let agent = folder && put(path.join(home, folder, `build-planner${end}`));
  // qory writes the agents of the plugin of Claude Code and Cursor, and of the workspace of
  // Copilot, a second time below that folder.
  if (['claude', 'cursor'].includes(runtime)) {
    agent = put(path.join(home, runtime, 'plugin', 'agents', 'build-planner.md'));
  }
  if (runtime === 'copilot') {
    agent = put(path.join(home, plugins[0], 'agents', 'build-planner.agent.md'));
  }
  link(path.join(home, 'skills'), path.join(checkout, '.agents', 'skills'));
  if (runtime === 'claude') {
    for (const name of ['agents', 'skills']) {
      link(path.join(home, 'claude', name), path.join(checkout, '.claude', name));
    }
  }
  if (runtime === 'gemini') link(path.join(home, 'gemini'), path.join(checkout, '.gemini'));
  if (runtime === 'goose') {
    link(path.join(home, 'goose', 'agents'), path.join(checkout, '.agents', 'agents'));
  }
  for (const file of ['agents/build-planner.md', '.github/agents/build-planner.agent.md',
    ...(runtime === 'goose' ? [] : ['.agents/agents/build-planner.md'])]) {
    put(path.join(checkout, file));
  }
  return { home, checkout, agent };
}

test('ledger: step begin adds the agent file of each runtime where qory writes it', () => {
  const SKILL_FILE = path.join(MODULES,
    'software-factory/skills/workflow-plan-implementation/SKILL.md');
  // Each row: the runtime, the plugin folder that the session starts the checks from, in the
  // home or the checkout, and the agent file that the step adds, null for none.
  const rows = [
    ['claude', 'home:claude/plugin', 'home:claude/plugin/agents/build-planner.md'],
    ['claude', 'checkout:.claude', 'home:claude/agents/build-planner.md'],
    ['codex', 'home:codex', 'home:codex/agents/build-planner.toml'],
    ['codex', 'checkout:.agents', 'home:codex/agents/build-planner.toml'],
    ['copilot', 'home:copilot/workspace/.github',
      'home:copilot/workspace/.github/agents/build-planner.agent.md'],
    ['copilot', 'checkout:.agents', 'home:copilot/agents/build-planner.agent.md'],
    ['cursor', 'home:cursor/plugin', 'home:cursor/plugin/agents/build-planner.md'],
    ['cursor', 'checkout:.agents', 'home:cursor/agents/build-planner.md'],
    ['gemini', 'checkout:.gemini', 'home:gemini/agents/build-planner.md'],
    ['goose', 'checkout:.agents', 'home:goose/agents/build-planner.md'],
    ['opencode', 'home:opencode', 'home:opencode/agents/build-planner.md'],
    ['opencode', 'checkout:.agents', 'home:opencode/agents/build-planner.md'],
    // Amp and a runtime of the AGENTS.md convention have no agents.
    ['amp', 'checkout:.agents', null],
    ['any', 'checkout:.agents', null],
  ];
  for (const [runtime, start, agent] of rows) {
    const w = work();
    const at = runtimeHome(runtime);
    const place = (spec) => {
      const [where, file] = spec.split(':');
      return path.join(at[where], file);
    };
    const begun = resumed(w, { plugin: place(start) })('step', 'begin', 'plan',
      'plan-implementation',
      w.inputs[0]);
    assert.equal(begun.status, 0, begun.out);
    assert.equal(stored(w).ledger.steps[0].inputs, sha(JSON.stringify(hashes([w.inputs[0],
      SKILL_FILE, ...(agent ? [place(agent)] : [])]))), `${runtime} from ${start}`);
  }
});

test('ledger: step begin leaves out an agent with no file, and a revert adds none', () => {
  const w = work();
  // roles.json binds the developer to an agent that has no file: the step goes on without it.
  const { plugin, own } = ownHome([SKILL, DEBUGGER], [
    { role: 'agents/developer', agent: 'no-such-developer' },
    { role: 'agents/debugger', agent: 'software-debugger' }]);
  const call = resumed(w, { plugin });
  const begun = call('step', 'begin', 'fix:f1', 'implement-plan', ...w.inputs);
  assert.equal(begun.status, 0, begun.out);
  assert.equal(stored(w).ledger.steps[0].inputs,
    sha(JSON.stringify(hashes([...w.inputs, own(SKILL), own(DEBUGGER)]))));
  assert.equal(call('step', 'end', 'fix:f1', 'failed').status, 0);
  // A revert starts no agent, so its key is that of its one file.
  const reverted = call('step', 'begin', 'revert', 'plan-implementation', w.inputs[0]);
  assert.equal(reverted.status, 0, reverted.out);
  assert.equal(stored(w).ledger.steps[1].inputs, sha(JSON.stringify(hashes([w.inputs[0]]))));
});

test('ledger: a script: step takes its skill and roles from the module that declares them', () => {
  const w = work();
  const { plugin, home } = ownHome([]);
  // A module of the home, with no name of it in software-factory, declares the kind script.
  const kit = path.join(home, 'modules', 'demo-kit');
  const put = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(kit, file)), { recursive: true });
    fs.writeFileSync(path.join(kit, file), text);
    return path.join(kit, file);
  };
  put('step-roles.json', JSON.stringify({ script: { skill: 'kit-scripts',
    roles: ['scene-writer'] } }));
  const skill = put('skills/kit-scripts/SKILL.md', 'The skill of the scripts.\n');
  const agent = put('agents/kit-scene-writer.md', 'The scene writer.\n');
  const roles = (list) => fs.writeFileSync(path.join(home, 'roles.json'),
    JSON.stringify({ roles: list }));
  const scenarios = w.inputs[0];
  const key = (files) => sha(JSON.stringify(hashes(files)));
  // With no agent bound to the role, the step takes the skill alone.
  let call = resumed(w, { plugin });
  let begun = call('step', 'begin', 'script:scenario-1', 'implement-plan', scenarios);
  assert.equal(begun.status, 0, begun.out);
  assert.equal(stored(w).ledger.steps[0].inputs, key([scenarios, skill]));
  assert.equal(call('step', 'end', 'script:scenario-1', 'failed').status, 0);
  roles([{ role: 'agents/scene-writer', agent: 'kit-scene-writer' }]);
  call = resumed(w, { plugin });
  begun = call('step', 'begin', 'script:scenario-1', 'implement-plan', scenarios);
  assert.equal(begun.status, 0, begun.out);
  assert.equal(stored(w).ledger.steps[1].inputs, key([scenarios, skill, agent]));
  assert.equal(call('step', 'end', 'script:scenario-1', 'failed').status, 0);
  // A file in another form is a fault of its module.
  put('step-roles.json', JSON.stringify({ script: { skill: 'kit-scripts' } }));
  begun = resumed(w, { plugin })('step', 'begin', 'script:scenario-1', 'implement-plan',
    scenarios);
  assert.equal(begun.status, 3, begun.out);
  assert.equal(begun.lines[0], 'Fix step-roles.json of a module, then compose the harness ' +
    'with qory again.');
  assert.match(begun.lines[1], /^ {2}The script entry of the module demo-kit lacks a skill name or /);
  // The module of the demo scripts of this checkout declares its skill and its role.
  const screens = path.join(MODULES, 'browser-screens');
  const declared = JSON.parse(fs.readFileSync(path.join(screens, 'step-roles.json'), 'utf8'));
  assert.ok(fs.existsSync(path.join(screens, 'skills', declared.script.skill, 'SKILL.md')));
  const module = fs.readFileSync(path.join(screens, 'qory-module.yaml'), 'utf8');
  for (const role of declared.script.roles) assert.match(module, new RegExp(`^ {4}${role}: `, 'm'));
});

test('ledger: a broken step-roles.json or roles.json stops step begin with its cause', () => {
  const w = work();
  const { plugin, home } = ownHome([]);
  const file = path.join(home, 'modules', 'demo-kit', 'step-roles.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const begin3 = () => {
    const begun = resumed(w, { plugin })('step', 'begin', 'script:scenario-1',
      'implement-plan', w.inputs[0]);
    assert.equal(begun.status, 3, begun.out);
    return begun.lines;
  };
  const fix = 'Fix step-roles.json of a module, then compose the harness with qory again.';
  // A line of a fault ends in its file, cut when the path is long.
  const cause = (text) => `  The step-roles.json of the module demo-kit ${text}: `;
  for (const [write, text] of [
    [() => fs.writeFileSync(file, '{"script":'), 'is not valid JSON'],
    [() => fs.writeFileSync(file, '["script"]'), 'is not a JSON object'],
    [() => fs.writeFileSync(file, `{"x": "${'a'.repeat(64 * 1024)}"}`), 'is larger than 64 KiB'],
    [() => fs.mkdirSync(file), 'is not a regular file'],
    [() => childProcess.execFileSync('mkfifo', [file]), 'is not a regular file'],
  ]) {
    fs.rmSync(file, { recursive: true, force: true });
    write();
    const lines = begin3();
    assert.equal(lines[0], fix, text);
    assert.ok(lines[1].startsWith(cause(text)), lines[1]);
  }
  fs.rmSync(file, { recursive: true, force: true });
  fs.writeFileSync(file, JSON.stringify({ script: { skill: 'kit-scripts', roles: 'one' } }));
  const entry = begin3();
  assert.equal(entry[0], fix);
  assert.ok(entry[1].startsWith('  The script entry of the module demo-kit lacks a skill name or ' +
    'a list of role names: '), entry[1]);
  fs.rmSync(file);
  // roles.json binds the agent of each role of the step; a broken one stops the step too.
  const roles = path.join(home, 'roles.json');
  const compose = 'Compose the harness with qory again';
  for (const [write, first, second] of [
    [() => fs.writeFileSync(roles, '{"roles":'), `${compose}: roles.json is not valid JSON.`,
      'does not parse.'],
    [() => fs.writeFileSync(roles, '{}'), `${compose}: roles.json is not in the form qory ` +
      'writes.', 'has no list roles.'],
    [() => fs.writeFileSync(roles, JSON.stringify({ roles: [{ role: 'agents/planner' }] })),
      `${compose}: a row of roles.json has no agent name.`, 'has no agent name.'],
    [() => fs.writeFileSync(roles, JSON.stringify({ roles: [{ role: 'agents/planner',
      agent: 'Bad.Name' }] })), 'Set the agent of planner to one whose name the harness ' +
      'accepts.', '"Bad.Name" can\'t be used: a name has only a-z, 0-9 and -, starts with a ' +
      'letter or digit, and has at most 64 characters.'],
    [() => fs.mkdirSync(roles), `${compose}: roles.json cannot be read.`, 'cannot be read.'],
  ]) {
    fs.rmSync(roles, { recursive: true, force: true });
    const call = resumed(w, { plugin });
    write();
    const begun = call('step', 'begin', 'plan', 'plan-implementation', w.inputs[0]);
    assert.equal(begun.status, 3, begun.out);
    assert.equal(begun.lines[0], first);
    assert.ok(begun.lines[1].endsWith(second), begun.lines[1]);
  }
  fs.rmSync(roles, { recursive: true, force: true });
});

test('ledger: an input that cannot be read exits 3', () => {
  const w = work();
  const call = resumed(w);
  const missing = begin(call, w, 'plan', [path.join(tmp, 'no-such-input')]);
  assert.equal(missing.status, 3);
  assert.equal(missing.lines[0], 'Name input files that exist and can be read.');
  assert.match(missing.lines[1], /^ {2}".*" cannot be read\./);
  // A failed pull.
  fs.writeFileSync(path.join(w.bin, 'fail-pull'), '');
  const pull = session(w)('resume');
  assert.equal(pull.status, 3);
  assert.deepEqual(pull.lines.slice(0, 2), ['Push nothing, and end the session with these lines.',
    '  qory artifact pull build-ledger exited with 1: The pull failed.']);
  fs.rmSync(path.join(w.bin, 'fail-pull'));
  // A copy of the draft that breaks the schema.
  fs.mkdirSync(path.join(call.artifacts, '.reports'), { recursive: true });
  fs.writeFileSync(path.join(call.artifacts, '.reports', 'build-ledger.json'),
    '{"steps":[],"escalations":[],"x":1}');
  const broken = begin(call, w, 'plan');
  assert.equal(broken.status, 3, broken.out);
  assert.equal(broken.lines[0], 'Run checks.cjs resume, then the verb again.');
  assert.match(broken.lines[1], /^ {2}\.reports\/build-ledger\.json of the artifact folder breaks its schema: Remove the member "x"/);
});

test('ledger: the verbs read the copy of the draft under .reports, not the draft', () => {
  const w = work();
  const call = resumed(w);
  deliver(call, w, 'deliverable:d-1');
  const copy = path.join(call.artifacts, '.reports', 'build-ledger.json');
  const draft = path.join(call.artifacts, 'build-ledger.json');
  assert.equal(fs.readFileSync(copy, 'utf8'), JSON.stringify(stored(w).ledger));
  assert.equal(fs.readFileSync(draft, 'utf8'), fs.readFileSync(copy, 'utf8'));
  // An agent marks a running row done in the draft at the top of the artifact folder: the
  // verbs read the copy, so the row still runs, and step end needs it.
  assert.equal(begin(call, w, 'deliverable:d-2').status, 0);
  const edited = JSON.parse(fs.readFileSync(draft, 'utf8'));
  Object.assign(edited.steps[1], { state: 'done', commit: headOf(w), ended_at: T });
  fs.writeFileSync(draft, JSON.stringify(edited));
  const blocked = begin(call, w, 'deliverable:d-3');
  assert.equal(blocked.status, 1, blocked.out);
  assert.deepEqual(blocked.lines, ['End the step deliverable:d-2, row 2, with step end, or ' +
    'run checks.cjs resume after a crash.']);
  commit(w, 'd-2.txt', 'The change of d-2.\n');
  assert.equal(call('step', 'end', 'deliverable:d-2', 'done').status, 0);
  assert.equal(fs.readFileSync(draft, 'utf8'), fs.readFileSync(copy, 'utf8'));
  // resume with no version removes both.
  const empty = resumed(work());
  assert.equal(fs.existsSync(path.join(empty.artifacts, 'build-ledger.json')), false);
  assert.equal(fs.existsSync(path.join(empty.artifacts, '.reports', 'build-ledger.json')), false);
});

test('ledger: without the rules of a skill, step and resume exit 3', () => {
  const w = work();
  const plugin = path.join(fresh('core'), 'plugin');
  fs.mkdirSync(path.join(plugin, 'skills'), { recursive: true });
  fs.symlinkSync(path.dirname(SCRIPT), path.join(plugin, 'skills', 'running-a-workflow'));
  const result = session(w, { plugin })('resume');
  assert.equal(result.status, 3, result.out);
  assert.deepEqual(result.lines.slice(0, 2), ['Add the module of the workflow to the stack.',
    '  No skill adds the rules of the ledger, so step and resume cannot run.']);
});

test('ledger: a crash of step or resume exits 4 with the fix first on stderr', () => {
  const w = work();
  const artifacts = fresh('artifacts');
  let err = '';
  const first = watch();
  enterRun(PLUGIN, 'run-x');
  const status = main(['resume'], {
    cwd: w.repo, artifacts: [artifacts],
    env: { ...w.env, ARTIFACTS: artifacts, QORY_RUN_ID: 'run-x', QORY_HARNESS_HOME: DECOY },
    plugin: PLUGIN, qory: w.qory, spawn: viaSh,
    out: { write: () => { throw new Error('boom'); } },
    err: { write: (text) => { err += text; } },
    firstLine: first.firstLine,
  });
  first.check(status, err);
  assert.equal(status, 4);
  assert.match(err, /^Send this error to the harness maintainers\.\n  checks\.cjs resume crashed, so the ledger may lack its last change\.\nError: boom\n/);
});

test('ledger: each finding line has at most 196 characters with ids of 44 characters', () => {
  const w = work();
  const call = resumed(w);
  const other = `fix:${'b'.repeat(40)}`;
  deliver(call, w, LONG);
  commit(w, 'outside.txt', 'An edit outside a step.\n');
  const lines = [...begin(call, w, other).lines];
  git(w, 'reset', '-q', '--hard', 'HEAD~1');
  assert.equal(begin(call, w, other).status, 0);
  lines.push(...begin(call, w, LONG).lines);
  fs.writeFileSync(path.join(w.repo, `${'c'.repeat(150)}.txt`), 'An untracked file.\n');
  lines.push(...call('step', 'end', other, 'done').lines);
  // A failed step with a long id that left a commit and a file with a long name.
  commit(w, 'failed.txt', 'A commit of a failed step.\n');
  assert.equal(call('step', 'end', other, 'failed').status, 0);
  const stash = begin(call, w, other).lines;
  assert.match(stash[0], /^Run git stash push --include-untracked /);
  lines.push(...stash);
  fs.rmSync(path.join(w.repo, `${'c'.repeat(150)}.txt`));
  const reset = begin(call, w, other).lines;
  assert.match(reset[0], /^Run git reset --keep [0-9a-f]{40}$/);
  lines.push(...reset);
  // A file with a long name changed after a done step.
  git(w, 'reset', '-q', '--keep', 'HEAD~1');
  assert.equal(begin(call, w, other).status, 0);
  commit(w, 'other.txt', 'The change of the step.\n');
  assert.equal(call('step', 'end', other, 'done').status, 0);
  fs.writeFileSync(path.join(w.repo, `${'d'.repeat(150)}.txt`), 'An edit outside a step.\n');
  const outside = begin(call, w, `fix:${'d'.repeat(40)}`).lines;
  assert.equal(outside[0], 'End the session, and keep the checkout as it is.');
  assert.match(outside[1], /^ {2}1 file changed /);
  lines.push(...outside);
  for (const line of lines) assert.ok([...line].length <= 196, `${[...line].length}: ${line}`);
  // The first line of each finding, the fix, stays within 100 characters.
  for (const line of lines.filter((one) => !one.startsWith('  '))) {
    assert.ok([...line].length <= 100, `${[...line].length}: ${line}`);
  }
  assert.ok(lines.length >= 5, lines.join('\n'));
});

// ---- The causes of the run that step begin records -----------------------------------------

test('ledger: step begin of the checks records the criteria of the open findings as causes', () => {
  const w = work();
  const call = resumed(w);
  const inputs = path.join(fresh('in'), 'inputs.json');
  const open = path.join(path.dirname(inputs), 'open-findings.json');
  const record = path.join(call.artifacts, '.reports', 'rewrites', call.run, '0', 'input.json');
  try {
    // qory writes the open findings to the run's inputs folder, not to the harness home, whose
    // inputs.json has the bytes of the one there; a finding of Verify names AC-4, and a
    // review finding ac-2 in its fix.
    // The file has the form that qory writes: readOpen of the core checks reads it.
    const finding = (id, fields) => ({ id, stage: 'verify', severity: 'blocking', state: 'open',
      source: { kind: 'reviewer', name: 'acceptance-verifier' }, disputed: false, replies: [],
      quote: 'the reply', problem: 'It is wrong.', fix: 'Fix it.',
      proof: 'failing input: a reply.', ...fields });
    fs.writeFileSync(open, JSON.stringify({ round: 1, findings: [
      finding('f1', { point: 'Acceptance criterion AC-4 is not met.',
        problem: 'The reply keeps the old hours.' }),
      finding('f2', { point: 'The check is weak.', fix: 'Write the check of ac-2 again.' }),
      finding('f3', { point: 'No criterion, as in ac-12x or xac-3.' }),
      // A finding that is no longer open is no cause.
      finding('f4', { state: 'fixed', point: 'AC-7 is not met.' }),
      // Nor is an answered one, which waits for the next verification.
      finding('f5', { answered: true, point: 'AC-8 is not met.' })] }));
    // A step of another id records nothing.
    const homeInputs = path.join(pluginHome(PLUGIN), 'inputs.json');
    fs.copyFileSync(homeInputs, inputs);
    assert.equal(call('step', 'begin', 'plan', 'implement-plan', '--inputs', inputs,
      ...w.inputs).status, 0);
    assert.equal(fs.existsSync(record), false);
    const session = resumed(w);
    fs.copyFileSync(homeInputs, inputs);
    assert.equal(session('step', 'begin', 'checks', 'implement-plan', '--inputs', inputs,
      ...w.inputs).status, 0);
    const caused = path.join(session.artifacts, '.reports', 'rewrites', session.run, '0',
      'input.json');
    assert.deepEqual(JSON.parse(fs.readFileSync(caused, 'utf8')), ['ac-2', 'ac-4']);
  } finally {
    fs.rmSync(open, { force: true });
  }
});

test('ledger: a blocking finding names each criterion with a check in its file, else the ids', () => {
  // Catches: a file with the checks of two criteria that stays locked because only one of them
  // is a cause, and an id in passing that opens a check.
  const base = require(path.join(MODULES, 'core/skills/running-a-workflow/lib/base.cjs'));
  const rewrites = require(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/lib/rewrites.cjs'))(base);
  const text = JSON.stringify({ checks: [
    { criterion: 'ac-1', path: 'tests/both.test.js' },
    { criterion: 'ac-2', path: 'tests/both.test.js' },
    { criterion: 'ac-3', path: 'tests/one.test.js' },
    { criterion: 'ac-4', path: 'tests/one.test.js', repository: 'web' }] });
  const ids = (fields) => rewrites.reviewIds([{ point: 'The check of AC-3 is right, this one ' +
    'is not.', proof: 'failing input: a later day.', file: null, ...fields }], text);
  assert.deepEqual(ids({ file: 'tests/both.test.js' }), ['ac-1', 'ac-2']);
  assert.deepEqual(ids({ file: './tests//one.test.js' }), ['ac-3']);
  assert.deepEqual(ids({ file: 'Web: tests/one.test.js' }), ['ac-4']);
  // With no path of a check, the ids of the point and the proof count, those of the draft only.
  assert.deepEqual(ids({}), ['ac-3']);
  assert.deepEqual(ids({ file: 'tests/helper.js', proof: 'failing input: AC-1 and AC-9.' }),
    ['ac-1', 'ac-3']);
  assert.deepEqual(rewrites.reviewIds([], text), []);
  assert.deepEqual(rewrites.reviewIds([{ point: 'AC-1', proof: 'x', file: null }], '{'), []);
});

test('ledger: a blocking finding of check-reviewer on a script records no cause of the run', () => {
  // Catches: a step other than checks that opens a locked check.
  const w = work();
  const call = resumed(w);
  const id = 'script:scenario-1';
  assert.equal(call('step', 'begin', id, 'implement-plan', ...w.inputs).status, 0);
  reviewedFile(call, id, { findings: [{ ...finding('blocking', 'failing input: AC-1.'),
    point: 'The check of AC-1 is wrong.' }] });
  assert.equal(call('step', 'end', id, 'done').lines[0], 'Fix the blocking findings on ' +
    '.demo/scenario-1.json, then start check-reviewer again.');
  assert.equal(fs.existsSync(path.join(call.artifacts, '.reports', 'rewrites')), false);
});

test('ledger: a step checks that failed after it stored a lock makes its checks causes', () => {
  // Catches: a round that ends with "No criterion changed" after the round before stored a
  // lock and left a review finding or a check that does not fail, and a check that the failed
  // step did not change as a cause.
  const base = require(path.join(MODULES, 'core/skills/running-a-workflow/lib/base.cjs'));
  const check = (criterion, sha) => ({ criterion, path: `tests/${criterion}.test.js`,
    sha256: sha.repeat(64) });
  const row = (state, pushed, lock) => ({ id: 'checks', state, ...(lock ? { lock } : {}),
    ...(pushed ? { pushed: [{ type: 'acceptance-lock', name: 'main', version: pushed }] } : {}) });
  // unfinished returns the causes with the rows steps in the stored build ledger, the newest
  // lock number with checks, and the lock before in the artifact folder. A lock before with
  // refused, and the newest lock with refused set, do not count for the type of the lock.
  // With away, the lock before is in no folder until a pull by its number brings it.
  const unfinished = (steps, number, checks, before = null, refused = false, away = false) => {
    const root = fresh('unfinished');
    const pulled = away ? fresh('pulled') : root;
    for (const one of [].concat(before || [])) {
      const folder = path.join(pulled, 'acceptance-lock', 'main', `v${one.number}`);
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'acceptance-lock.json'),
        JSON.stringify({ checks: one.checks, refused: one.refused === true }));
    }
    const env = {};
    const stored = { 'build-ledger': { number: 1, text: JSON.stringify({ steps }) },
      'acceptance-lock': { number, text: JSON.stringify({ checks, refused }) } };
    const fake = { ...base, isObject: (value) => value !== null && typeof value === 'object' &&
      !Array.isArray(value), Context: class { newest(type) { return stored[type] || null; } },
    standing: (rows) => rows, parseJson: (text) => JSON.parse(text),
    runId: () => 'run-1', inRun: () => false,
    lockReader: { lockType: () => ({ lock: { counts: (data) => data.refused !== true } }),
      pull: (io, type, version) => {
        assert.deepEqual([type, version, away], ['acceptance-lock', 1, true]);
        return pulled;
      } } };
    const rewrites = require(path.join(MODULES,
      'software-factory/skills/running-a-software-workflow/lib/rewrites.cjs'))(fake);
    const all = rewrites.unfinished({ env, cwd: root }, root);
    if (refused) return all;
    assert.deepEqual(all, rewrites.unfinished({ env, cwd: root }, root, number, { checks }));
    return all;
  };
  const both = [check('ac-1', 'a'), check('ac-2', 'b')];
  const line = (number) => 'Fix first: The step checks failed after the run stored ' +
    `acceptance-lock version ${number}: judge each of these checks again.`;
  // The first lock of the work item, and the step failed: each check is a cause.
  assert.deepEqual(unfinished([row('failed')], 1, both),
    [{ ids: ['ac-1', 'ac-2'], line: line(1) }]);
  // The step ended done, or the work item has no step checks: no cause.
  assert.deepEqual(unfinished([row('done', 1)], 1, both), []);
  assert.deepEqual(unfinished([{ id: 'plan', state: 'failed' }], 1, both), []);
  // A later step that failed stored no lock after the lock of the done step: no cause, since
  // changes finds the same work again.
  assert.deepEqual(unfinished([row('done', 1), row('failed')], 1, both), []);
  // It stored lock 2, which changed the check of ac-2 alone.
  const changed = [check('ac-1', 'a'), check('ac-2', 'c')];
  assert.deepEqual(unfinished([row('done', 1), row('failed')], 2, changed,
    { number: 1, checks: both }), [{ ids: ['ac-2'], line: line(2) }]);
  // A plain pull fetched lock 2 alone: lock 1 is pulled by its number.
  assert.deepEqual(unfinished([row('done', 1), row('failed')], 2, changed,
    { number: 1, checks: both }, false, true), [{ ids: ['ac-2'], line: line(2) }]);
  // No pull gives the older lock: every check is a cause.
  assert.deepEqual(unfinished([row('done', 1), row('failed')], 2, changed),
    [{ ids: ['ac-1', 'ac-2'], line: line(2) }]);
  // An older lock that does not count for its type is no lock: nothing is compared with
  // it, so every check is a cause. Read as a lock, it would leave ac-2 alone.
  assert.deepEqual(unfinished([row('done', 1), row('failed')], 2, changed,
    { number: 1, checks: both, refused: true }), [{ ids: ['ac-1', 'ac-2'], line: line(2) }]);
  // A newest lock that does not count gives no cause: its checks count for nothing.
  assert.deepEqual(unfinished([row('failed')], 1, both, null, true), []);
  // A step that ended done after the failed one ends the cause.
  assert.deepEqual(unfinished([row('done', 1), row('failed'), row('done', 2)], 2, changed,
    { number: 1, checks: both }), []);
  // So does one that kept the lock and pushed none: only the newest row counts.
  assert.deepEqual(unfinished([row('done', 1), row('failed'), row('done')], 2, changed,
    { number: 1, checks: both }), []);
  // A lock that a failed step pushed is no lock of a done step.
  assert.deepEqual(unfinished([row('done', 1), row('failed', 2), row('failed')], 2, changed,
    { number: 1, checks: both }), [{ ids: ['ac-2'], line: line(2) }]);
  // A done step that kept lock 2 and pushed none has it as its lock: a later failed step
  // with lock 3 is compared with lock 2, whose check of ac-2 the done step judged.
  const third = [check('ac-1', 'd'), check('ac-2', 'c')];
  const rows = [row('done', 1), row('failed'), row('done', null, 2), row('failed')];
  assert.deepEqual(unfinished(rows, 3, third,
    [{ number: 1, checks: both }, { number: 2, checks: changed }]),
  [{ ids: ['ac-1'], line: line(3) }]);
});

test('ledger: the causes of a run add up, and read the run_again points of a request for changes', () => {
  const lib = path.join(MODULES, 'core/skills/running-a-workflow/lib');
  const base = require(path.join(lib, 'base.cjs'));
  const { inRun } = require(path.join(lib, 'run-id.cjs'));
  const walled = () => true;
  const item = { stage: { id: 'st_build' }, verdict: { verdict: 'changes-requested',
    version: { id: 'av_v2' }, points: [
      { text: 'The locked check of AC-3 passes before the build.', action: 'run_again' },
      { text: 'A check reads no header.', action: 'run_again' },
      { text: 'AC-5 needs an answer.', action: 'answer', question: 'q1' }] } };
  const fake = { ...base, isObject: (value) => value !== null && typeof value === 'object' &&
    !Array.isArray(value), writeJson: (file, data) => fs.writeFileSync(file, JSON.stringify(data)),
  inRun, qoryPath: () => 'qory', workItemShow: () => ({ item }),
  lockCache: { workItem: (io, verb, read) => read() },
  newestVerdict: require(path.join(lib, 'verdicts.cjs')).newestVerdict,
  // The work item has no feedback and no build ledger, so no pick and no failed step is a
  // cause.
  Context: class { newest() { return null; } },
  storedFeedback: () => ({ sources: [], points: [] }) };
  const rewrites = require(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/lib/rewrites.cjs'))(fake);
  const root = fresh('causes');
  const index = (stage) => fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({
    artifacts: [{ type: 'verdict', versions: [{ id: 'av_v2', stage_id: stage }] }] }));
  const env = { QORY_RUN_ID: 'run-a' };
  const registry = () => ({ keeps_points: ['analyze-feedback'] });
  // The verdict of another stage is no cause.
  index('st_verify');
  rewrites.recordInput({ env, registry, walled }, root, null);
  assert.deepEqual([...rewrites.causes(root, env)], []);
  index('st_build');
  // A verdict that is not changes-requested is no cause, though its point is run_again.
  item.verdict.verdict = 'passed';
  rewrites.recordInput({ env, registry, walled }, root, null);
  assert.deepEqual([...rewrites.causes(root, env)], []);
  item.verdict.verdict = 'changes-requested';
  rewrites.recordInput({ env, registry, walled }, root, null);
  assert.deepEqual([...rewrites.causes(root, env)], ['ac-3']);
  assert.equal(rewrites.checking(root, env), true);
  // Each run_again point that names a criterion comes with its "Fix first:" line, for the
  // writer: the answer point names ac-5 but is no cause.
  assert.deepEqual(rewrites.pointCauses({ env, registry, walled }, root), [{ ids: ['ac-3'],
    line: 'Fix first: The locked check of AC-3 passes before the build.' }]);
  // After a step checks that failed with its lock stored, changes takes every run_again
  // point, also one that names no criterion.
  assert.deepEqual(rewrites.pointCauses({ env, registry, walled }, root, true), [{ ids: ['ac-3'],
    line: 'Fix first: The locked check of AC-3 passes before the build.' },
  { ids: [], line: 'Fix first: A check reads no header.' }]);
  // A later record adds its criteria and keeps the ones before; an empty one keeps them all.
  rewrites.record(root, env, 'input', ['ac-1']);
  rewrites.record(root, env, 'input', []);
  rewrites.record(root, env, 'lock', ['AC-7']);
  assert.deepEqual([...rewrites.causes(root, env)].sort(), ['ac-1', 'ac-3', 'ac-7']);
  // A record binds only its run and its session: qory numbers the sessions of each run from
  // 1, and the artifact folder of a later run can hold the records of an earlier one.
  assert.deepEqual([...rewrites.causes(root, { ...env, QORY_SESSION: '2' })], []);
  const later = { QORY_RUN_ID: 'run-b' };
  assert.deepEqual([...rewrites.causes(root, later)], []);
  assert.equal(rewrites.checking(root, later), false);
  // With no run id, or one that names no folder, no cause is recorded and none counts.
  for (const none of [{}, { QORY_RUN_ID: '' }, { QORY_RUN_ID: '../run-a' }]) {
    rewrites.recordInput({ env: none, walled }, root, null);
    rewrites.record(root, none, 'lock', ['ac-9']);
    assert.deepEqual([...rewrites.causes(root, none)], []);
    assert.equal(rewrites.checking(root, none), false);
  }
  assert.deepEqual(fs.readdirSync(path.join(root, '.reports', 'rewrites')), ['run-a']);
  // Outside a run, no verdict is read. On the computer of a member, which has no wall,
  // qory.session shows the run: a run with neither reads no work item.
  const at = (number, plugin) => {
    const own = { ...env, QORY_SESSION: number };
    rewrites.recordInput({ env: own, registry, plugin, walled: () => false }, root, null);
    return [...rewrites.causes(root, own)];
  };
  assert.deepEqual(at('3', composed.compose(fresh('home'))), []);
  const home = composed.runHome(fresh('home'), { session: 4 });
  assert.deepEqual(at('4', home), ['ac-3']);
  assert.deepEqual(at('5', composed.runHome(fresh('home'))), []);
  // accepted finds the member's accept of an escalation in the same runs.
  item.notes = [{ kind: 'escalation', stage_id: 'st_build', at: '2026-10-19T10:00:00Z',
    resolution: 'accepted' }];
  const accepted = (plugin, wall) => rewrites.accepted({ env, registry, plugin,
    walled: () => wall }, { ended_at: '2026-10-19T09:00:00Z' });
  assert.deepEqual([accepted(null, true), accepted(home, false),
    accepted(composed.compose(fresh('home')), false)], [true, true, false]);
});

test('ledger: a criterion id in the quoted words of a finding or a point is no cause', () => {
  // Catches: a comment that names a criterion and so lifts the locked check of it.
  const core = path.join(MODULES, 'core/skills/running-a-workflow/lib');
  const software = path.join(MODULES, 'software-factory/skills/running-a-software-workflow/lib');
  const base = require(path.join(core, 'base.cjs'));
  const { wordsOf } = require(path.join(software, 'feedback.cjs'))({ ...base,
    ...require(path.join(core, 'markdown.cjs')), itemIds: ['ac', 'd'] });
  const item = { stage: { id: 'st_build' }, verdict: { verdict: 'changes-requested',
    version: { id: 'av_v1' } } };
  const rewrites = require(path.join(software, 'rewrites.cjs'))({ ...base, inRun: () => true,
    qoryPath: () => 'qory', workItemShow: () => ({ item }),
    lockCache: { workItem: (io, verb, read) => read() },
    readOpen: require(path.join(core, 'findings.cjs')).readOpen,
    newestVerdict: require(path.join(core, 'verdicts.cjs')).newestVerdict });
  const root = fresh('quoted');
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({ artifacts: [
    { type: 'verdict', versions: [{ id: 'av_v1', number: 1, stage_id: 'st_build' }] }] }));
  const io = { env: {}, registry: () => ({ keeps_points: [],
    finding_kinds: new Map([['reviewer', 'reviewer']]) }) };
  const inFinding = (point, more = {}) => {
    fs.writeFileSync(path.join(root, 'open-findings.json'), JSON.stringify({ round: 1,
      findings: [{ id: 'f1', stage: 'build', severity: 'blocking', state: 'open',
        source: { kind: 'reviewer', name: 'code-reviewer' }, disputed: false, replies: [],
        quote: 'the label', problem: 'It is wrong.', fix: 'Fix it.',
        proof: 'failing input: a label.', point, ...more }] }));
    return rewrites.openIds(io, path.join(root, 'inputs.json'));
  };
  const inPoint = (text) => {
    item.verdict.points = [{ text, action: 'run_again' }];
    return rewrites.pointIds(io, root);
  };
  // On the fast track, code-reviewer quotes the words of the person.
  const unmet = 'The change does not meet the feedback "Do \'AC-4\' as in ac-5": the label is old.';
  assert.deepEqual(inFinding(unmet), []);
  assert.deepEqual(inPoint(unmet), []);
  assert.deepEqual(inFinding('The label is old.', { problem: 'The person asks for "ac-4".',
    fix: 'Do \u201cAC-5\u201d.' }), []);
  // The person's own curly quotes end no straight quote, and the other way round.
  for (const text of ['The change does not meet the feedback "Do \u201cAC-4\u201d as agreed".',
    'The feedback "Do \u201dAC-4\u201c now" is not met.',
    'The change does not meet \u201cDo "AC-4" now\u201d.']) {
    assert.deepEqual(inFinding(text), [], text);
  }
  // On the standard track, the words keep an id in a path or an address, and no double quote.
  for (const quote of ['Show "docs/ac-4.md" on the page', 'Open https://host.example/ac-4 "now"',
    '" ac-4/a.md "']) {
    const words = wordsOf(quote);
    assert.match(words, /ac-4/);
    assert.deepEqual(inPoint('Nothing was built: the run could not build the fix of the ' +
      `feedback "${words}".`), [], quote);
  }
  // A quote with no pair, as in a cut text, quotes the rest.
  assert.deepEqual(inPoint('AC-3 fails the feedback "Do ac-4 and'), ['ac-3']);
  // An id outside the quotes stays a cause, also after quoted words.
  const plain = 'AC-3, "A member exports a list", has no test, and "the list" of ac-6 is short.';
  assert.deepEqual(inFinding(plain), ['ac-3', 'ac-6']);
  assert.deepEqual(inPoint(plain), ['ac-3', 'ac-6']);
});

// ---- A step in another folder of the run ------------------------------------------------------

// FOLDERS is the member change_requests of a run with the working folder and the folder name,
// r-2 by default.
const FOLDERS = (name = 'r-2') => ({ change_requests: [{ name: 'r-1', folder: '.',
  why: 'source' }, { name, folder: `.qory/change-requests/${name}`, why: 'source' }] });

// folderWork returns work() with a clone of its checkout as the folder name of the run, r-2 by
// default, so that the two folders share their history, and f, the same work with the folder
// as its checkout. With w, the folder is one more folder of that work.
function folderWork(name = 'r-2', w = work()) {
  w.folder = path.join(w.repo, '.qory/change-requests', name);
  fs.mkdirSync(path.dirname(w.folder), { recursive: true });
  const ran = childProcess.spawnSync('git', ['clone', '-q', w.repo, w.folder],
    { env: w.env, encoding: 'utf8' });
  assert.equal(ran.status, 0, ran.stderr);
  return { w, f: { ...w, repo: w.folder } };
}

// Catches a row of another folder that takes the base or the commit of the working folder,
// a step of the working folder that starts on the commit of another folder, and a replay that
// reads the head, or a revert, of the working folder for a row of another folder.
test('ledger: a step in another folder chains, ends and replays in the checkout of that folder', () => {
  const { w, f } = folderWork();
  const options = { qory: FOLDERS() };
  const first = resumed(w, options);
  const mark = JSON.parse(fs.readFileSync(path.join(first.artifacts, '.reports', 'ledger.json'),
    'utf8'));
  assert.deepEqual(mark.origin, { '.': headOf(w), 'r-2': headOf(f) });
  const start = headOf(f);
  const begun = first('step', 'begin', 'deliverable:d-1', 'implement-plan', '--folder', 'r-2',
    ...w.inputs);
  assert.equal(begun.status, 0, begun.out);
  const made = commit(f, 'one.txt', 'The change of d-1.\n');
  const file = report(first, 'software-developer-d-1', 'Built d-1.\n\ndone\n');
  const end = (...more) => first('step', 'end', 'deliverable:d-1', 'done', ...more,
    '--report', file, '--attempt', 'software-developer,developer,balanced');
  for (const more of [[], ['--folder', 'r-3']]) {
    const wrong = end(...more);
    assert.equal(wrong.status, 1, wrong.out);
    assert.deepEqual(wrong.lines.slice(0, 2), ['Give step end --folder with the name of the ' +
      'folder where the step began.', '  deliverable:d-1 began in r-2.']);
  }
  assert.equal(end('--folder', 'r-2').status, 0);
  let rows = stored(w).ledger.steps;
  assert.deepEqual([rows[0].folder, rows[0].base, rows[0].commit], ['r-2', start, made]);
  // A step of the working folder starts on the head of the working folder, and its row has no
  // folder; it does not end with --folder.
  assert.equal(begin(first, w, 'deliverable:d-2').status, 0);
  commit(w, 'two.txt', 'The change of d-2.\n');
  const two = report(first, 'software-developer-d-2', 'Built d-2.\n\ndone\n');
  const wrong = first('step', 'end', 'deliverable:d-2', 'done', '--folder', 'r-2', '--report', two);
  assert.equal(wrong.lines[0], 'Give step end no --folder: deliverable:d-2 began in the working ' +
    'folder.');
  assert.equal(first('step', 'end', 'deliverable:d-2', 'done', '--report', two,
    '--attempt', 'software-developer,developer,balanced').status, 0);
  rows = stored(w).ledger.steps;
  assert.equal(rows[1].base, mark.origin['.']);
  assert.equal(Object.hasOwn(rows[1], 'folder'), false);
  // The next session replays d-1 in its folder, whose head has its commit.
  const replays = (call) => call('step', 'begin', 'deliverable:d-1', 'implement-plan',
    '--folder', 'r-2', ...w.inputs).lines.at(-1);
  const next = resumed(w, options);
  assert.match(replays(next), /^Replay deliverable:d-1 from pass 1:/);
  // resume reads the commit of each deliverable in the checkout of its folder.
  assert.deepEqual(builtLines(w, options), ['Built: d-1, d-2.']);
  git(f, 'reset', '-q', '--hard', start);
  assert.deepEqual(builtLines(w, options), ['Built: d-2.', 'Not on the branch: d-1.']);
  git(f, 'reset', '-q', '--hard', made);
  // A done revert of the working folder takes back no row of another folder.
  assert.equal(next('step', 'begin', 'revert', 'plan-implementation', w.inputs[0]).status, 0);
  assert.equal(next('step', 'end', 'revert', 'done').status, 0);
  assert.match(replays(resumed(w, options)), /^Replay deliverable:d-1 from pass 1:/);
  // The revert of r-2, in the forms of plan-implementation, has the folder r-2 and takes back d-1.
  const last = resumed(w, options);
  const ledger = path.join(last.artifacts, '.reports', 'build-ledger.json');
  const reverted = last('step', 'begin', 'revert', 'plan-implementation', ...w.inputs, ledger,
    '--folder', 'r-2');
  assert.equal(reverted.status, 0, reverted.out);
  assert.equal(last('step', 'end', 'revert', 'done', '--folder', 'r-2').status, 0);
  assert.equal(stored(w).ledger.steps.at(-1).folder, 'r-2');
  assert.doesNotMatch(replays(resumed(w, options)), /^Replay deliverable:d-1/);
});

// Catches a fast-track attempt that commits in a second folder with no record of where it
// began there, so that Switch to Standard leaves the attempt in that folder, or takes back the
// change request of the person with it, and a revert of a folder that the attempt never touched.
test('ledger: after Switch to Standard, a folder of the attempt goes back to where it began',
  () => {
  const { w, f } = folderWork();
  const { f: g } = folderWork('r-3', w);
  // The change request of the person in r-2, before the run.
  const person = commit(f, 'request.txt', 'The change request.\n');
  const untouched = headOf(g);
  const qory = { change_requests: [{ name: 'r-1', folder: '.', why: 'source' },
    ...['r-2', 'r-3'].map((name) => ({ name, folder: `.qory/change-requests/${name}`,
      why: 'source' }))] };
  // The fast track: its step commits in the working folder and in r-2.
  const fast = resumed(w, { qory });
  const start = headOf(w);
  const proposal = path.join(fresh('proposal'), 'proposal.md');
  fs.writeFileSync(proposal, 'The proposal of the attempt in two folders.\n');
  assert.equal(fast('step', 'begin', 'small-change', 'implement-fast-track', proposal).status, 0);
  commit(w, 'attempt.txt', 'The attempt in the working folder.\n');
  commit(f, 'attempt.txt', 'The attempt in r-2.\n');
  const ended = fast('step', 'end', 'small-change', 'done', '--report',
    report(fast, 'software-developer-small-change-two', 'Changed the text.\n\ndone\n'));
  assert.equal(ended.status, 0, ended.out);
  // The row keeps where the step began in each folder where it committed: r-3 has none.
  const row = stored(w).ledger.steps.at(-1);
  assert.deepEqual([row.id, row.base, row.folder_bases], ['small-change', start,
    [{ folder: 'r-2', base: person }]]);
  // Switch to Standard: the session reverts the working folder, then each folder of the run,
  // in the forms of plan-implementation.
  const later = resumed(w, { qory });
  const inputs = path.join(fresh('in'), 'inputs.json');
  const cut = { commit: start, tree: git(w, 'rev-parse', `${start}^{tree}`) };
  fs.writeFileSync(inputs, JSON.stringify({ track: 'standard', qory: { harness_extensions: {},
    start_artifacts: '', ...qory, branch_base: cut, start_commits: [w, f, g].map((one) => ({
      path: one.repo, commit: headOf(one) })) } }));
  const ledger = path.join(later.artifacts, '.reports', 'build-ledger.json');
  for (const name of [undefined, 'r-2', 'r-3']) {
    const folder = name ? ['--folder', name] : [];
    const due = later('revert-attempt', '--inputs', inputs, ...folder, '--due');
    assert.equal(due.status, 0, due.out + due.err);
    if (name === 'r-3') {
      assert.deepEqual(due.lines, ['Nothing to revert: the attempt has no step in r-3.']);
      continue;
    }
    assert.deepEqual(due.lines, [DUE], name);
    assert.equal(later('step', 'begin', 'revert', 'plan-implementation', '--inputs', inputs, ledger,
      ...folder).status, 0, name);
    const reverted = later('revert-attempt', '--inputs', inputs, ...folder);
    assert.equal(reverted.status, 0, reverted.out + reverted.err);
    assert.equal(later('step', 'end', 'revert', 'done', ...folder).status, 0, name);
  }
  // r-2 has the person's change request and not the attempt; r-3 and its head stay as they
  // were; the working folder is back at its branch_base.
  assert.equal(git(f, 'rev-parse', 'HEAD^{tree}'), git(f, 'rev-parse', `${person}^{tree}`));
  assert.equal(fs.existsSync(path.join(f.repo, 'request.txt')), true);
  assert.equal(fs.existsSync(path.join(f.repo, 'attempt.txt')), false);
  assert.equal(headOf(g), untouched);
  assert.equal(git(w, 'rev-parse', 'HEAD^{tree}'), git(w, 'rev-parse', `${start}^{tree}`));
});

// Catches a failed step of the fast track that keeps the head of a folder where it made no
// commit, and the fix of a point on the fast track that commits in another folder with no
// record of where it began there, so that Switch to Standard leaves the point's change there.
test('ledger: each step of the fast track keeps only the folders where it committed', () => {
  const { w, f } = folderWork();
  const { f: g } = folderWork('r-3', w);
  const qory = { change_requests: [{ name: 'r-1', folder: '.', why: 'source' },
    ...['r-2', 'r-3'].map((name) => ({ name, folder: `.qory/change-requests/${name}`,
      why: 'source' }))] };
  const fast = resumed(w, { qory });
  const [inR2, inR3] = [headOf(f), headOf(g)];
  const proposal = path.join(fresh('proposal'), 'proposal.md');
  fs.writeFileSync(proposal, 'The proposal of the attempt.\n');
  assert.equal(fast('step', 'begin', 'small-change', 'implement-fast-track', proposal).status, 0);
  commit(f, 'attempt.txt', 'The attempt in r-2.\n');
  assert.equal(fast('step', 'end', 'small-change', 'failed').status, 0);
  const failed = stored(w).ledger.steps.at(-1);
  assert.deepEqual([failed.state, failed.folder_bases], ['failed', [{ folder: 'r-2',
    base: inR2 }]]);
  // The fix of a point commits in r-3 alone.
  const feedback = path.join(fresh('feedback'), 'feedback.json');
  fs.writeFileSync(feedback, '{"sources":[],"points":[]}\n');
  assert.equal(fast('step', 'begin', 'fix:p1', 'implement-fast-track', feedback).status, 0);
  commit(g, 'point.txt', 'The change of p1 in r-3.\n');
  assert.equal(fast('step', 'end', 'fix:p1', 'done', '--report', report(fast,
    'software-developer-fix-p1', 'Reply: fixed: The button reads Okay.\ndone\n')).status, 0);
  assert.deepEqual(stored(w).ledger.steps.at(-1).folder_bases, [{ folder: 'r-3', base: inR3 }]);
  // Switch to Standard: both folders go back to where the attempt began in them.
  const later = resumed(w, { qory });
  const inputs = path.join(fresh('in'), 'inputs.json');
  fs.writeFileSync(inputs, JSON.stringify({ track: 'standard', qory: { harness_extensions: {},
    start_artifacts: '', ...qory, start_commits: [w, f, g].map((one) => ({ path: one.repo,
      commit: headOf(one) })) } }));
  for (const [name, one, base] of [['r-2', f, inR2], ['r-3', g, inR3]]) {
    const due = later('revert-attempt', '--inputs', inputs, '--folder', name, '--due');
    assert.deepEqual(due.lines, [DUE], name);
    const reverted = later('revert-attempt', '--inputs', inputs, '--folder', name);
    assert.equal(reverted.status, 0, reverted.out + reverted.err);
    assert.equal(git(one, 'rev-parse', 'HEAD^{tree}'), git(one, 'rev-parse', `${base}^{tree}`));
  }
});

// Catches a replay in the working folder of a row of another folder whose commit the working
// folder has too.
test('ledger: a row of another folder replays no step of the working folder', () => {
  const { w, f } = folderWork();
  const options = { qory: FOLDERS() };
  const first = resumed(w, options);
  assert.equal(first('step', 'begin', 'deliverable:d-1', 'implement-plan', '--folder', 'r-2',
    ...w.inputs).status, 0);
  commit(f, 'one.txt', 'The change of d-1.\n');
  assert.equal(first('step', 'end', 'deliverable:d-1', 'done', '--folder', 'r-2', '--report',
    report(first, 'software-developer-d-1', 'Built d-1.\n\ndone\n')).status, 0);
  git(w, 'pull', '-q', '--ff-only', w.folder);
  const later = resumed(w, options);
  assert.equal(begin(later, w, 'deliverable:d-1').lines.at(-1),
    'Run deliverable:d-1 as pass 2: start its agent, then run step end.');
});

// Catches a stash or reset line that ledger.cjs builds from parts: qory compares the rules that
// allow the session's git commands with the text of that file.
test('ledger: ledger.cjs writes the stash and the reset lines out whole', () => {
  const text = fs.readFileSync(path.join(MODULES, 'software-factory/skills/' +
    'running-a-software-workflow/lib/ledger.cjs'), 'utf8').replace(/\s+/g, ' ');
  for (const line of ['Run git stash push --include-untracked -- \':/\' \':!/[.]qory/*\'',
    'Run git reset --keep ']) {
    assert.ok(text.includes(line), line);
  }
});

// Catches a line of a failed step in another folder that stashes or resets the working folder.
test('ledger: the command after a failed step in another folder names its checkout', () => {
  const { w, f } = folderWork();
  const call = resumed(w, { qory: FOLDERS() });
  const step = (id, ...more) => call('step', 'begin', id, 'implement-plan', '--folder', 'r-2',
    ...more, ...w.inputs);
  assert.equal(step('fix:f1').status, 0);
  fs.writeFileSync(path.join(f.repo, 'left.txt'), 'A file of the failed step.\n');
  assert.equal(call('step', 'end', 'fix:f1', 'failed', '--folder', 'r-2').status, 0);
  const stash = step('fix:f2');
  assert.equal(stash.status, 0, stash.out);
  assert.deepEqual(stash.lines.slice(0, 3), ['Run the git command below, then step begin again.',
    '  git -C .qory/change-requests/r-2 stash push --include-untracked -- \':/\' \':!/[.]qory/*\'',
    '  The failed step fix:f1 left 1 file changed.']);
  fs.rmSync(path.join(f.repo, 'left.txt'));
  assert.equal(step('fix:f2').status, 0);
  commit(f, 'left.txt', 'A commit of the failed step.\n');
  assert.equal(call('step', 'end', 'fix:f2', 'failed', '--folder', 'r-2').status, 0);
  const base = stored(w).ledger.steps[1].base;
  const reset = step('fix:f3');
  assert.deepEqual(reset.lines.slice(0, 3), ['Run the git command below, then step begin again.',
    `  git -C .qory/change-requests/r-2 reset --keep ${base}`,
    `  The failed step fix:f2 left the commit ${headOf(f).slice(0, 12)}.`]);
  git(f, 'reset', '-q', '--keep', base);
  assert.equal(step('fix:f3').status, 0);
  assert.equal(call('step', 'end', 'fix:f3', 'failed', '--folder', 'r-2').status, 0);
  // A name that the run lacks stops step begin.
  const none = call('step', 'begin', 'fix:f4', 'implement-plan', '--folder', 'r-3',
    ...w.inputs);
  assert.equal(none.status, 3, none.out);
  assert.match(none.out, /^Give --folder the name of a folder of the run, then run step begin again\./);
});

// Catches a resume that stops on a folder of the run with no checkout, such as in a session
// that has none, and a step in a folder whose head resume did not record.
test('ledger: resume records no head of a folder with no checkout, and a step there stops', () => {
  const w = work();
  const call = resumed(w, { qory: FOLDERS() });
  const mark = JSON.parse(fs.readFileSync(path.join(call.artifacts, '.reports', 'ledger.json'),
    'utf8'));
  assert.equal(mark.origin, headOf(w));
  const step = () => call('step', 'begin', 'fix:f1', 'implement-plan', '--folder', 'r-2',
    ...w.inputs);
  const gone = step();
  assert.equal(gone.status, 3, gone.out);
  assert.match(gone.out, /^Start the run again from the work item\.\n {2}\.qory\/change-requests\/r-2 is not the top folder of a git checkout\./);
  const folder = path.join(w.repo, '.qory/change-requests/r-2');
  fs.mkdirSync(path.dirname(folder), { recursive: true });
  assert.equal(childProcess.spawnSync('git', ['clone', '-q', w.repo, folder], { env: w.env })
    .status, 0);
  const late = step();
  assert.equal(late.status, 3, late.out);
  assert.match(late.out, /^Run checks\.cjs resume, then step begin again\./);
});

// Catches a resume that stops in a working folder with no checkout, such as the empty,
// read-only folder that qory gives a review session, and a step that begins there.
test('ledger: resume in a working folder with no checkout records no head, and a step stops', () => {
  const w = work();
  const empty = fresh('empty');
  fs.chmodSync(empty, 0o555);
  const call = resumed(w, { cwd: empty });
  const mark = JSON.parse(fs.readFileSync(path.join(call.artifacts, '.reports', 'ledger.json'),
    'utf8'));
  assert.deepEqual(mark.origin, {});
  const none = begin(call, w, 'deliverable:d-1');
  assert.equal(none.status, 3, none.out);
  assert.deepEqual(none.lines.slice(0, 2), ['Run step and resume in the checkout of the work.',
    '  git rev-parse HEAD failed in the working folder.']);
});

// originHead returns the first 12 digits of the head of the folder name that resume of call
// recorded.
const originHead = (call, name) => JSON.parse(fs.readFileSync(path.join(call.artifacts, '.reports',
  'ledger.json'), 'utf8')).origin[name].slice(0, 12);

// Catches a first line longer than 100 characters with the longest name of a folder and of a
// step, and a failed end with the --folder of another folder that is recorded.
test('ledger: the lines of a step in a folder with the longest name keep the name off the first line', () => {
  const name = `${'n'.repeat(55)}-1a2b3c4d`;
  const { w, f } = folderWork(name);
  const call = resumed(w, { qory: FOLDERS(name) });
  // A commit outside a step: the head of the folder has a change that no step made.
  const outside = commit(f, 'outside.txt', 'A commit outside a step.\n');
  const begun = call('step', 'begin', LONG, 'implement-plan', '--folder', name, ...w.inputs);
  assert.equal(begun.status, 1, begun.out);
  assert.deepEqual(begun.lines.slice(0, 2), [`Return the checkout to ${originHead(call, name)}, where ` +
    'the session started.', `  The head ${outside.slice(0, 12)} of .qory/change-requests/` +
    `${name} has a change that no step of this session made.`]);
  git(f, 'reset', '-q', '--keep', 'HEAD^');
  assert.equal(call('step', 'begin', LONG, 'implement-plan', '--folder', name, ...w.inputs)
    .status, 0);
  for (const more of [[], ['--folder', 'r-2']]) {
    const ended = call('step', 'end', LONG, 'failed', ...more);
    assert.equal(ended.status, 1, ended.out);
    assert.deepEqual(ended.lines.slice(0, 2), ['Give step end --folder with the name of the ' +
      `folder where the step began.`, `  ${LONG} began in ${name}.`]);
  }
  assert.equal(stored(w).ledger.steps[0].state, 'running');
  assert.equal(call('step', 'end', LONG, 'failed', '--folder', name).status, 0);
});

// Catches a change of another folder in the step checks that no report of the writer lists.
test('ledger: the step checks finds a change in another folder that no report lists', () => {
  const { w, f } = folderWork();
  const call = resumed(w, { qory: FOLDERS() });
  assert.equal(call('step', 'begin', 'checks', 'write-acceptance-checks', ...w.inputs).status, 0);
  reviewedFile(call, 'checks');
  fs.writeFileSync(path.join(f.repo, 'new.test.js'), 'A check in the folder.\n');
  const unlisted = call('step', 'end', 'checks', 'done');
  assert.equal(unlisted.status, 1, unlisted.out);
  assert.deepEqual(unlisted.lines.slice(0, 2), ['Undo each change that no report of the ' +
    'writer lists under "Files:", or list it there.', '  1 changed path is in no such ' +
    'list, such as "r-2: new.test.js".']);
  report(call, 'acceptance-check-writer-1',
    'Files:\n- .qory/change-requests/r-2/new.test.js\n\ndone\n');
  const asked = call('step', 'end', 'checks', 'done');
  assert.equal(asked.status, 0, asked.out);
  assert.equal(asked.lines.at(-1), 'Recorded nothing.');
});

// Catches a moved submodule that the step begins with, or that the writer of checks leaves, and
// that the ignore setting of the submodule hides.
test('ledger: a moved submodule with ignore = all is a change of a step', () => {
  const w = work();
  const git = (...args) => {
    const ran = childProcess.spawnSync('git', ['-C', w.repo, ...args], { env: w.env,
      encoding: 'utf8' });
    assert.equal(ran.status, 0, ran.stderr);
  };
  const at = (digit) => git('update-index', '--add', '--cacheinfo',
    `160000,${digit.repeat(40)},sub`);
  const save = () => git('-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'sub');
  fs.mkdirSync(path.join(w.repo, 'sub'));
  fs.writeFileSync(path.join(w.repo, '.gitmodules'), '[submodule "sub"]\n\tpath = sub\n' +
    '\turl = https://example.com/sub.git\n\tignore = all\n');
  git('add', '.gitmodules');
  at('1');
  save();
  const call = resumed(w);
  const start = () => call('step', 'begin', 'checks', 'write-acceptance-checks', ...w.inputs);
  // The submodule is checked out at another commit than the one that HEAD has.
  git('init', '-q', 'sub');
  git('-C', 'sub', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'One');
  const refused = start();
  assert.equal(refused.status, 1, refused.out);
  assert.match(refused.out, /"sub"/);
  fs.rmSync(path.join(w.repo, 'sub/.git'), { recursive: true });
  assert.equal(start().status, 0);
  reviewedFile(call, 'checks');
  at('2');
  save();
  const ended = call('step', 'end', 'checks', 'done');
  assert.equal(ended.lines[1], '  1 changed path is in no such list, such as "sub".', ended.out);
});

// Catches a refusal of a folder of a change request with why named.
test('ledger: a step begins in the folder of a named change request', () => {
  const { w, f } = folderWork();
  const named = { change_requests: [{ name: 'r-1', folder: '.', why: 'source' },
    { name: 'r-2', folder: '.qory/change-requests/r-2', why: 'named' }] };
  const call = resumed(w, { qory: named });
  const begun = call('step', 'begin', 'fix:f1', 'implement-plan', '--folder', 'r-2',
    ...w.inputs);
  assert.equal(begun.status, 0, begun.out);
  commit(f, 'fix.txt', 'The fix.\n');
  assert.equal(call('step', 'end', 'fix:f1', 'done', '--folder', 'r-2', '--report',
    report(call, 'software-developer-fix-f1', 'Reply: fixed: done.\n\ndone\n')).status, 0);
  assert.deepEqual(['folder', 'commit'].map((key) => stored(w).ledger.steps[0][key]),
    ['r-2', headOf(f)]);
});

// feedbackOf writes a feedback of one note with a fix point for each [id, text] of points into
// the artifact folder of call.
function feedbackOf(call, points) {
  const index = path.join(call.artifacts, 'index.json');
  const pulled = JSON.parse(fs.readFileSync(index, 'utf8'));
  pulled.artifacts.push({ type: 'feedback', name: 'main', approved_version: null,
    newest_version: 1, versions: [{ id: 'av_feedback1', number: 1,
      writer: { kind: 'run', run_id: 'run-0' }, files: [] }] });
  fs.writeFileSync(index, JSON.stringify(pulled));
  const sorted = path.join(call.artifacts, 'feedback', 'main', 'v1', 'feedback.json');
  fs.mkdirSync(path.dirname(sorted), { recursive: true });
  fs.writeFileSync(sorted, JSON.stringify({ sources: [{ kind: 'note', id: 'gd_1', at: T,
    text: points.map(([, text]) => text).join(' ') }], points: points.map(([id, text]) => ({ id,
    source: 'gd_1', quote: text, sort: 'fix', change: text })) }));
}

// submission writes the text of the change that report-build reads into the artifact folder.
const submission = (call) => fs.writeFileSync(path.join(call.artifacts, '.reports',
  'submission.md'), ['# Write Okay on the button', '', '## Problem', '', 'The button reads Send.',
  '', '## Change', '', 'The button reads Okay.', '', '## Tests', '', 'None.', ''].join('\n'));

// Catches a next round that skips a point of feedback whose commit qory did not push, and a
// build report that counts a lost step as done, or shows a lost fix as fixed.
test('ledger: a done fix of a point is built only when its commit is on the branch', () => {
  const w = work();
  const options = { qory: { outbox: fresh('outbox') } };
  const fix = (id) => {
    const call = resumed(w, options);
    assert.equal(begin(call, w, id).status, 0);
    commit(w, `${slug(id)}.txt`, `The change of ${id}.\n`);
    assert.equal(call('step', 'end', id, 'done', '--report', report(call,
      `software-developer-${slug(id)}`, 'Reply: fixed: done.\n\ndone\n')).status, 0);
    return headOf(w);
  };
  // open returns the points that feedback points lists as open in a new session.
  const open = () => {
    const call = resumed(w, options);
    feedbackOf(call, [['p1', 'Write Okay on the button.'], ['p2', 'Show the total.']]);
    const points = call('feedback', 'points');
    assert.equal(points.status, 0, points.out);
    return { call, ids: points.lines.map((line) => (/^Fix first: (p\d):/.exec(line) || [])[1])
      .filter(Boolean) };
  };
  fix('fix:f1');
  const pushed = fix('fix:p1');
  fix('fix:p2');
  fix('fix:f2');
  assert.deepEqual(open().ids, []);
  // The branch has only the commit of p1.
  git(w, 'reset', '-q', '--hard', pushed);
  const { call, ids } = open();
  assert.deepEqual(ids, ['p2']);
  submission(call);
  const inputs = path.join(pluginHome(call.plugin), 'inputs.json');
  assert.equal(call('report-build', '--inputs', inputs).status, 0);
  const text = fs.readFileSync(path.join(call.artifacts, 'build-report.md'), 'utf8');
  assert.ok(text.includes('\n- p1, "Write Okay on the button", fixed: done.\n'), text);
  assert.ok(text.includes('\n- p2, "Show the total", not built: Show the total.\n'), text);
  assert.ok(text.startsWith('## Summary\n\n**2 of 4 steps** done.'), text);
  assert.ok(text.includes('\n- f1, fixed: done.\n'), text);
  assert.ok(!text.includes('\n- f2, fixed'), text);
  fix('fix:p2');
  assert.deepEqual(open().ids, []);
});

// Catches feedback points and report-build that read a revert of another folder with the head
// of the working folder: a revert of r-2 that made a commit while the head of r-2 is still at its base takes
// nothing back, so the fix of r-2 before it stays built.
test('ledger: feedback points and report-build read a revert of a folder with its head', () => {
  const { w, f } = folderWork();
  const ahead = commit(f, 'ahead.txt', 'A commit of the folder.\n');
  const row = (id, more) => ({ ...fullLedger(w).steps[0], id, folder: 'r-2', base: ahead,
    commit: ahead, ...more });
  store(w, { steps: [row('fix:p1', { kind: 'fix', workflow: 'implement-fast-track',
    reply: { kind: 'fixed', reason: 'The button reads Okay.' } }),
    row('revert', { kind: 'revert', workflow: 'plan-implementation', commit: 'f'.repeat(40) })],
  escalations: [] });
  const outbox = fresh('outbox');
  const call = resumed(w, { qory: { ...FOLDERS(), outbox } });
  submission(call);
  feedbackOf(call, [['p1', 'Write Okay on the button.']]);
  const points = call('feedback', 'points');
  assert.equal(points.status, 0, points.out);
  assert.deepEqual(points.lines, ['Open points: 0 to fix; 0 groups of criterion changes.']);
  const inputs = path.join(pluginHome(call.plugin), 'inputs.json');
  assert.equal(call('report-build', '--inputs', inputs).status, 0);
  const text = fs.readFileSync(path.join(call.artifacts, 'build-report.md'), 'utf8');
  assert.ok(text.includes('\n- p1, "Write Okay on the button", fixed: The button reads ' +
    'Okay.\n'), text);
});
