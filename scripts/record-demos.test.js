// Tests of the workflow record-demos: the size of a film (verbs/film.cjs), the cut of a film
// (lib/film-cut.cjs), the frames of a film, the list of scenarios to film, the record of the
// demo evidence, the check of the build ledger when a demo script is pushed, and the newest
// demo script that a check reads. The tests run no browser: a runner that returns frames
// stands in for it, and an ffmpeg that writes files of a size stands in for ffmpeg. The tests
// of the frames of a film skip with no ffmpeg and ffprobe.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

// A run of Build has qory.run_id in inputs.json of the harness home, which changes where the
// verbs read the build plan from; QORY_RUN_ID counts for nothing. Only the tests of a run
// start from such a home.
delete process.env.QORY_RUN_ID;

const MODULES = path.join(__dirname, '../modules');
const PLUGIN = path.join(MODULES, 'core');
const SKILL = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
const { main } = require(path.join(PLUGIN, 'skills/running-a-workflow/checks.cjs'));
const composed = require('./composed-home.js');
const { pullsOf, shSpawn } = require('./sh-fakes.js');
const filmVerb = require(path.join(SKILL, 'verbs/film.cjs'));

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'record-demos-test-')));
// OUTSIDE is the plugin folder of a home that qory composed with no inputs.json: a session
// outside a run, as the checks read it. The checkout's modules/core is in no home.
const OUTSIDE = composed.compose(path.join(tmp, 'outside-home'));
// RUN_PLUGIN is the plugin folder of a home whose inputs.json has run_id run-1: a session in
// that run.
const RUN_PLUGIN = composed.runHome(path.join(tmp, 'run-home'), { run_id: 'run-1' });
// viaSh starts each fake program in tmp through /bin/sh; see scripts/sh-fakes.js.
const viaSh = shSpawn(tmp);
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

let folders = 0;
const next = (name) => path.join(tmp, `${name}-${++folders}`);

// call runs the checks script with argv, and returns { status, out, err }.
function call(argv, deps = {}) {
  let out = '';
  let err = '';
  const status = main(argv, {
    out: { write: (chunk) => { out += chunk; } },
    err: { write: (chunk) => { err += chunk; } },
    plugin: OUTSIDE, cwd: tmp, spawn: viaSh, ...deps,
  });
  return { status, out, err };
}

// pinnedPlan returns a folder with version 1 of a build plan that has the lines of summary and
// the serve command.
function pinnedPlan(summary, command) {
  const dir = next('plan');
  const plan = path.join(dir, 'build-plan', 'main', 'v1');
  fs.mkdirSync(plan, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ artifacts: [{
    type: 'build-plan', name: 'main', approved_version: null, newest_version: 1,
    versions: [{ id: 'av_bp1', number: 1 }] }] }));
  fs.writeFileSync(path.join(plan, 'build-plan.md'), ['## Summary', '', 'One deliverable.',
    '', ...summary, '', '## Deliverables', '', '| Id | Change | Criteria | Files | Check |',
    '|---|---|---|---|---|', '| d-1 | Add the date. | ac-1 | `src/a.js` | scenario-1 |', '',
    '## Commands', '', '| Kind | Command | Test files | Result file | Result format | Rerun | Source |', '|---|---|---|---|---|---|---|',
    '| targeted | `node --test` | `**` | `out/junit.xml` | junit | none | repository: `package.json` |',
    `| serve | \`${command}\` | none | none | none | none | repository: \`package.json\` |`, ''].join('\n'));
  return dir;
}

// A demo script of scenario id with one step.
const script = (id) => ({
  scenario: id, title: 'Two parcels, one date', source: { version: 1 },
  setup: [{ do: 'open', url: '/sign-in' }],
  steps: [{ step: 1, title: `Step 1 of ${id}.`, expected: 'Seen.',
    actions: [{ do: 'open', url: '/orders' }] }],
});

// artifact returns the entry of index.json for the versions of a type and name.
const artifact = (type, name, numbers) => ({ type, name, approved_version: null,
  newest_version: Math.max(...numbers),
  versions: numbers.map((number) => ({ id: `av_${type}_${name}_${number}`, number })) });

// checkout returns a new git folder with an artifact folder in .qory/artifacts, where the
// pushed demo scripts of scripts are version 1 of each, and the call dependencies for a build
// plan with a serve row.
function checkout(scripts) {
  const dir = next('run');
  const root = path.join(dir, '.qory', 'artifacts');
  fs.mkdirSync(root, { recursive: true });
  assert.equal(childProcess.spawnSync('git', ['-C', dir, 'init', '-q']).status, 0);
  for (const one of scripts) {
    const folder = path.join(root, 'demo-script', one.scenario, 'v1');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, `${one.scenario}.json`), JSON.stringify(one));
  }
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({ artifacts: scripts
    .map((one) => artifact('demo-script', one.scenario, [1])) }));
  const plan = pinnedPlan(['App address: `http://127.0.0.1:4010/`'], 'node app/server.cjs');
  return { dir, root, plan, deps: { cwd: dir, artifacts: [root], env: { ...process.env },
    preflight: { browsers: [process.execPath] } } };
}

// A runner that starts no browser: it writes two frames to the folder of the capture, and
// returns a film of 1.04 s with one step.
const FAKE_RUNNER = path.join(tmp, 'film-runner.cjs');
fs.writeFileSync(FAKE_RUNNER, `const fs = require('fs');
const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
// With no serve, the film looks only for the browser, which the fake has.
if (!spec.serve) {
  fs.writeFileSync(spec.resultFile, JSON.stringify({ app: { started: false, ran: false,
    why: null }, signIns: [], part: 'the browser' }));
  process.exit(0);
}
const dir = spec.runs[0].capture.dir;
const files = ['f000001.jpg', 'f000002.jpg'];
for (const file of files) fs.writeFileSync(dir + '/' + file, 'x');
const capture = { kind: 'film', frames: files.map((file, at) => ({ file, at: at * 40 })),
  starts: [0], end: 1040 };
const run = { ok: true, step: null, why: null, outside: null, capture };
const result = { app: { started: true, ran: true, why: null }, signIns: [], runs: [run],
  unfinished: null };
fs.writeFileSync(spec.resultFile, JSON.stringify(result) + '\\n', { flag: 'wx' });
`);

// sized returns an ffmpeg that writes a film of the bytes of its n-th call, the last size for
// each call after the list, and adds the arguments of each call as a line to the file log. The
// counter is a file, because the verb gives ffmpeg a PATH and nothing else.
function sized(...bytes) {
  const file = next('ffmpeg');
  const log = `${file}.log`;
  fs.writeFileSync(file, `#!/bin/sh
n=$(wc -l < '${log}' 2>/dev/null || echo 0)
printf '%s\\n' "$*" >> '${log}'
for last; do :; done
sizes='${bytes.join(' ')}'
set -- $sizes
n=$((n + 1))
size=$(eval "echo \\\${$n}")
[ -n "$size" ] || size=$(eval "echo \\\${$#}")
head -c "$size" /dev/zero > "$last"
`, { mode: 0o755 });
  return { file, calls: () => (fs.existsSync(log)
    ? fs.readFileSync(log, 'utf8').trim().split('\n') : []) };
}

// filming returns a checkout with one film scenario and the dependencies that film it with
// the runner above, the ffmpeg and the limit of one version in bytes.
function filming(ffmpeg, limit) {
  const here = checkout([script('scenario-1')]);
  here.deps.preflight = { ...here.deps.preflight, runner: FAKE_RUNNER, ffmpegs: [ffmpeg.file],
    filmLimit: limit };
  return { ...here, film: path.join(here.root, '.film', 'scenario-1') };
}

const MIB = 1048576;

test('film: the cap is 300 kbit/s for 535 s, 274 for 586 s and 1,500 for 10 s', () => {
  assert.equal(filmVerb.rateCap(535), 300);
  assert.equal(filmVerb.rateCap(586), 274);
  assert.equal(filmVerb.rateCap(10), 1500);
  // A film at the cap of its length keeps the files within 80 % of what one version holds:
  // the bytes of 535 s at 300 kbit/s, as qory counts them, are under 32 MiB.
  assert.ok(filmVerb.encodedSize([300 * 1000 / 8 * 535]) < 32 * MIB);
  assert.equal(filmVerb.encodedSize([0]), 16384);
  assert.equal(filmVerb.encodedSize([1, 3, 4]), 16384 + 4 + 4 + 8);
});

test('film: the encode has the CRF 28 and the cap of the length of the film', () => {
  assert.match(filmVerb.ffmpegArguments('scenario-1', '1.000', 300).join(' '),
    /-reinit_filter 0 -i frames\.txt -vf pad=1280:720:\(ow-iw\)\/2:eval=frame,.* -crf 28 -maxrate 300k -bufsize 600k /);
});

// SHOTS are the files that film keeps for film frames in the folder of a film of FAKE_RUNNER.
const SHOTS = ['f000001.jpg', 'f000002.jpg', 'shots.json'];

test('film: a film keeps the frames of its pictures and no other', () => {
  const ffmpeg = sized(100);
  const here = filming(ffmpeg, MIB);
  const done = call(['film', 'scenario-1', '--artifacts', here.plan], here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  assert.deepEqual(fs.readdirSync(here.film).sort(), [...SHOTS.slice(0, 2), 'scenario-1.mp4',
    'scenario-1.vtt', 'shots.json']);
  assert.equal(ffmpeg.calls().length, 1);
  assert.match(ffmpeg.calls()[0], /-crf 28 -maxrate 1500k -bufsize 3000k /);
  // The end of the film is 2 s after that of the capture: the result of the step stays 3 s.
  assert.deepEqual(filmVerb.cuesOf(fs.readFileSync(path.join(here.film, 'scenario-1.vtt'),
    'utf8')), [{ start: 0, end: 3040 }]);
});

// sleepy returns an ffmpeg that runs for 5 s.
function sleepy() {
  const file = next('ffmpeg');
  fs.writeFileSync(file, '#!/bin/sh\nexec sleep 5\n', { mode: 0o755 });
  return file;
}

test('film: an ffmpeg that runs out of time is a cause outside, with no folder kept', () => {
  const here = filming(sized(100), MIB);
  const slow = { ...here.deps, preflight: { ...here.deps.preflight, ffmpegs: [sleepy()],
    ffmpegMs: 300 } };
  const done = call(['film', 'scenario-1', '--artifacts', here.plan], slow);
  assert.equal(done.status, 3, done.out + done.err);
  const lines = done.out.trim().split('\n');
  assert.equal(lines[0], 'Give the dev container more CPU, then run film scenario-1 again.');
  assert.match(lines[1], /^ {2}ffmpeg did not finish the film of scenario-1 within \d+ s\.$/);
  assert.equal(lines[2], '  Kind: outside');
  assert.equal(fs.existsSync(here.film), false);
  // film recode is gone.
  assert.equal(call(['film', 'recode', 'scenario-1'], here.deps).status, 2);
});

// ---- the cut of a film ------------------------------------------------------------------------

const { cut } = require(path.join(SKILL, 'lib/film-cut.cjs'));

// taken returns a capture: frames has the time of each picture by its name.
const taken = (frames, starts, end, waits, before = []) => ({ kind: 'film', starts, before, end,
  frames: Object.entries(frames).map(([file, at]) => ({ file, at })),
  waits: waits.map(([from, to]) => ({ from, to })) });
const timesOf = (film) => Object.fromEntries(film.frames.map(({ file, at }) => [file, at]));

test('cut: a wait with a picture keeps its first second, and the result of the step stays 3 s', () => {
  const film = cut(taken({ old: 0, loading: 500, spin: 3000, answer: 6050 }, [0], 7050,
    [[400, 6000]]));
  // 4.6 s go, from 1400 to 6000. The last picture before the answer stands in their place.
  assert.deepEqual(timesOf(film), { old: 0, loading: 500, spin: 1400, answer: 1450 });
  assert.equal(film.end, 7050 - 4600 + 2000);
  // A wait of less than a second stays whole, and so does a film with no wait.
  assert.equal(cut(taken({ a: 0, b: 900 }, [0], 2000, [[0, 900]])).end, 4000);
  assert.equal(cut({ kind: 'film', frames: [{ file: 'a', at: 0 }], starts: [0], end: 1000 }).end,
    3000);
});

test('cut: a blank picture goes whole, and the loading text after it keeps its first second', () => {
  const film = cut(taken({ blank: 0, text: 5000, answer: 9100 }, [0], 10100, [[0, 9000]]),
    { blank: new Set(['blank']) });
  assert.deepEqual(timesOf(film), { text: 0, answer: 1100 });
  assert.equal(film.end, 10100 - 5000 - 3000 + 2000);
  // A blank picture outside each wait stays: the app had answered.
  assert.deepEqual(timesOf(cut(taken({ blank: 0, text: 5000 }, [0], 6000, []),
    { blank: new Set(['blank']) })), { blank: 0, text: 5000 });
});

test('cut: two waits in one step each keep a second, and the time before an action moves with them', () => {
  const film = cut(taken({ a: 0, click: 5000, b: 5200, c: 9000 }, [0], 10000,
    [[0, 4000], [5200, 9000]], [{ step: 1, action: 2, at: 4500 }]));
  assert.deepEqual(timesOf(film), { a: 0, click: 2000, b: 2200, c: 3200 });
  assert.deepEqual(film.before, [{ step: 1, action: 2, at: 1500 }]);
  assert.equal(film.end, 6200);
});

test('cut: a wait over the border of two steps keeps the times in order', () => {
  const capture = taken({ a: 0, b: 3000, c: 6000, d: 8000 }, [0, 5000], 9000, [[1000, 7900]],
    [{ step: 2, action: 2, at: 8100 }]);
  const film = cut(capture);
  // The last picture of step 1 stays 2 s more, in front of the first of step 2.
  assert.deepEqual(film.starts, [0, 4000]);
  assert.deepEqual(timesOf(film), { a: 0, b: 2000, c: 4000, d: 4100 });
  assert.deepEqual([film.before[0].at, film.end], [4200, 7100]);
  const cues = filmVerb.cuesOf(filmVerb.captions({ steps: [{ title: 'A' }, { title: 'B' }] }, film));
  assert.ok(cues[0].end <= cues[1].start && cues[1].end <= film.end);
  // The pictures for the reviewer come from the capture, so no cut changes them.
  assert.deepEqual(filmVerb.shotsOf(capture).map(({ name, file }) => [name, file]), [
    ['start.png', 'a'], ['reached.png', 'b'], ['start.png', 'b'], ['before-2.jpg', 'd'],
    ['reached.png', 'd']]);
});

test('cut: a spinner that never ends after the answer stays whole', () => {
  // The answer came at 2 s, so the wait of the capture ends there.
  const spin = Object.fromEntries(Array.from({ length: 20 }, (_, at) => [`s${at}`, 2000 + at * 500]));
  const film = cut(taken({ a: 0, ...spin }, [0], 12500, [[0, 2000]]));
  assert.equal(timesOf(film).s19 - timesOf(film).s0, 9500);
  assert.equal(film.end, 12500 - 1000 + 2000);
});

// ---- a run that fails, and the kind of each cause --------------------------------------------

// runnerOf returns a runner that returns the result of one run, with the members of run, and the
// frames that it wrote before it stopped: film is { frames, starts, end }. app is the result of the start of the app.
function runnerOf(run, { film, app, missing } = {}) {
  const file = `${next('runner')}.cjs`;
  fs.writeFileSync(file, `const fs = require('fs');
const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
const one = (spec.runs || [])[0];
const dir = one && one.capture ? one.capture.dir : null;
const run = ${JSON.stringify(run)};
const film = ${JSON.stringify(film || null)};
if (dir && film) {
  const frames = [];
  for (let n = 1; n <= film.frames; n += 1) {
    const name = 'f' + String(n).padStart(6, '0') + '.jpg';
    fs.writeFileSync(dir + '/' + name, 'x');
    frames.push({ file: name, at: (n - 1) * 40 });
  }
  run.capture = { kind: 'film', frames, starts: film.starts, end: film.end };
}
const result = { app: ${JSON.stringify(app || { started: true, ran: true, why: null })},
  signIns: [], runs: [run], unfinished: null, part: 'the browser',
  ${missing ? `missing: ${JSON.stringify(missing)},` : ''} };
fs.writeFileSync(spec.resultFile, JSON.stringify(result) + '\\n', { flag: 'wx' });
`);
  return file;
}

// NO_BROWSER is the missing of a replay program on a machine with no browser.
const NO_BROWSER = { part: 'the browser',
  first: 'End the session with points.json: the dev container has no browser.',
  why: 'No browser such as /usr/bin/chromium exists on this machine.',
  text: 'The dev container has no browser, so the run could not open the app.',
  fix: 'Add a browser to the dev container.' };

// failing returns a checkout with the script of scenario-1 of the kind and the steps of one(),
// and a film that runs the runner of run, and an ffmpeg that writes a film of 100 bytes.
function failing(one, run, options) {
  const ffmpeg = sized(100);
  const here = checkout([one]);
  here.deps.preflight = { ...here.deps.preflight, runner: runnerOf(run, options),
    ffmpegs: [ffmpeg.file] };
  return { ...here, film: path.join(here.root, '.film', 'scenario-1') };
}

const STEP_FAILED = { ok: false, step: 1, why: 'action 1 (click text=Order 1042) failed: no ' +
  'element', outside: null };

test('film: a run that fails in a step keeps no film, and its evidence is recorded with no review', () => {
  // Catches: a film or a review of a step whose run stopped, though the player says why.
  const here = failing(two('scenario-1'), STEP_FAILED, { film: { frames: 2, starts: [0],
    end: 1040 } });
  const done = call(['film', 'scenario-1', '--artifacts', here.plan], here.deps);
  assert.equal(done.status, 1, done.out + done.err);
  assert.equal(done.out.trim().split('\n').at(-1), 'Stored no film: it failed in step 1.');
  assert.equal(fs.existsSync(here.film), false);
  // The session records it as the skill says: the second line of the output as the cause.
  committed(here.dir);
  const cause = done.out.split('\n')[1].trim();
  assert.match(cause, /^action 1 \(click text=Order 1042\) failed: no element/);
  const recorded = call(['film', 'record', 'scenario-1', '--class', 'product', '--cause', cause,
    '--step', '1'], here.deps);
  assert.equal(recorded.status, 0, recorded.out + recorded.err);
  // The text for the member has no word of the script, and the evidence for Build has the cause.
  assert.equal(recorded.out, 'Point: The demo "Two parcels, one date" failed in step 1.\n' +
    'Wrote scenario-1.json, the demo evidence of scenario-1: failed, evidence none.\n');
  const data = JSON.parse(fs.readFileSync(path.join(here.root, 'scenario-1.json'), 'utf8'));
  assert.deepEqual([data.evidence, data.verdict, data.class, data.media, data.cause],
    ['none', 'failed', 'product', undefined, cause]);
  assert.deepEqual(data.steps.map((step) => step.verdict), ['failed', 'not-reached']);
  assert.equal(call(['check', 'demo-evidence', path.join(here.root, 'scenario-1.json')],
    here.deps).status, 0);
});

test('film steps: failed_scenarios has each scenario whose script failed in a step, for qory', () => {
  // Catches: a session that starts for a demo that fails, and a return to Build for a fault of the
  // sign-in, the workspace or ffmpeg.
  const variable = { ok: false, step: 1, outside: null, variable: 'SHOP_KEY',
    why: 'action 1 (type into #key) failed: the variable SHOP_KEY has no value' };
  const runs = { 'scenario-1': { ...STEP_FAILED, step: 2 }, 'scenario-2': { ...STEP_FAILED, step: 0 },
    'scenario-3': variable, 'scenario-4': STEP_FAILED,
    'scenario-5': { ok: true, step: null, why: null, outside: null } };
  const runner = next('runner.cjs');
  fs.writeFileSync(runner, `const fs = require('fs');
const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
const { capture } = (spec.runs || [])[0] || {};
const run = capture && (${JSON.stringify(runs)})[require('path').basename(capture.dir)];
fs.writeFileSync(spec.resultFile, JSON.stringify({ app: { started: true, ran: false, why: null },
  signIns: [], part: 'the browser', runs: run ? [run] : [], unfinished: null }), { flag: 'wx' });
`);
  const inputs = next('inputs');
  for (const id of Object.keys(runs)) {
    const file = path.join(inputs, 'demo-script', id, 'v1', `${id}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(two(id)));
  }
  const output = next('output');
  fs.mkdirSync(output);
  const here = checkout([]);
  const done = call(['film', 'steps'], { ...here.deps, env: { ...process.env,
    QORY_APP_ADDRESS: 'http://127.0.0.1:9/', QORY_STEP_INPUTS: inputs, QORY_STEP_OUTPUT: output },
  preflight: { ...here.deps.preflight, runner, ffmpegs: [sized(100).file] } });
  assert.equal(done.status, 0, done.out + done.err);
  const result = JSON.parse(fs.readFileSync(path.join(here.dir, '.qory', 'film-steps.json'), 'utf8'));
  assert.deepEqual(result.scenarios.map((one) => one.status), [1, 1, 1, 1, 3]);
  assert.deepEqual(result.failed_scenarios, ['scenario-1', 'scenario-4'].map((id, at) => ({
    scenario: id, title: 'Two parcels, one date',
    cause: `Step ${2 - at}: action 1 (click text=Order 1042) failed: no element.` })));
});

test('film: a step that fails before the runner stored a frame stores nothing and exits 1', () => {
  const here = failing(two('scenario-1'), { ...STEP_FAILED, step: 2 });
  const done = call(['film', 'scenario-1', '--artifacts', here.plan], here.deps);
  assert.equal(done.status, 1, done.out + done.err);
  assert.equal(done.out.trim().split('\n').at(-1), 'Stored no film: it failed in step 2.');
  assert.equal(fs.existsSync(here.film), false);
});

test('film: a sign-in that fails is of kind setup, and a variable with no value is of kind outside', () => {
  const signIn = failing(script('scenario-1'), { ok: false, step: 0, why: 'action 2 (type ' +
    'into #password) failed: the sign-in did not finish', outside: null });
  const failed = call(['film', 'scenario-1', '--artifacts', signIn.plan], signIn.deps);
  assert.equal(failed.status, 1, failed.out + failed.err);
  assert.deepEqual(failed.out.trim().split('\n'), [
    'Check the sign-in against the app, then run film scenario-1 again.',
    '  action 2 (type into #password) failed: the sign-in did not finish.',
    '  Kind: setup', 'Stored no film: it failed in the sign-in.']);
  // A name of 31 characters stays whole, and the first line, the fix, stays within 100. A
  // longer one, up to the 64 characters that the schema allows, is cut to 28 and ...: the
  // line of 100 characters. The line "the variable <name> has no value" keeps the whole name.
  const long = `SHOP_${'X'.repeat(17)}_PASSWORD`;
  const longer = `SHOP_${'X'.repeat(18)}_PASSWORD`;
  const longest = `SHOP_${'X'.repeat(50)}_PASSWORD`;
  assert.deepEqual([long.length, longer.length, longest.length], [31, 32, 64]);
  for (const [step, name] of [[0, 'SHOP_PASSWORD'], [1, 'SHOP_PASSWORD'], [0, long],
    [0, longer], [0, longest]]) {
    const missing = failing(script('scenario-1'), { ok: false, step, why: 'action 2 (type into ' +
      `#password) failed: the variable ${name} has no value`, outside: null,
    variable: name }, { film: { frames: 2, starts: [0], end: 1040 } });
    const out = call(['film', 'scenario-1', '--artifacts', missing.plan], missing.deps);
    assert.equal(out.status, 1, out.out + out.err);
    const lines = out.out.trim().split('\n');
    const shown = name.length > 31 ? `${name.slice(0, 28)}...` : name;
    assert.equal(lines[0], `Add AGENT_${shown} in Workspace settings > Secrets and variables > ` +
      'Variables.');
    assert.equal(lines[1], '  Then run film scenario-1 again.');
    assert.equal(lines[2], `  action 2 (type into #password) failed: the variable ${name} has ` +
      'no value.');
    assert.equal(lines[0].length, 69 + shown.length);
    assert.ok(lines[0].length <= 100, lines[0]);
    assert.equal(lines.at(-2), '  Kind: outside');
    assert.equal(fs.existsSync(missing.film), false);
  }
});

test('film: the fix with the whole name of 64 characters passes the check of points', () => {
  // The session takes the name from the line "the variable <name> has no value", since the
  // first line of film cuts a name of more than 31 characters to 28 and ....
  const name = `SHOP_${'X'.repeat(50)}_PASSWORD`;
  const here = checkout([script('scenario-1')]);
  const file = path.join(here.root, 'points.json');
  const check = (shown) => {
    fs.writeFileSync(file, JSON.stringify([{ action: 'run_again',
      text: 'The run could not film the order scenario, because the workspace lacks a ' +
        'sign-in variable.',
      fix: `Add AGENT_${shown} in Workspace settings > Secrets and variables > Variables.` }]));
    return call(['check', 'points', file], here.deps);
  };
  const whole = check(name);
  assert.equal(whole.status, 0, whole.out + whole.err);
});

// keyRunner returns a runner that writes the file started when it starts, for the tests of a
// script that types a key, where no runner starts.
function keyRunner(started) {
  const file = `${next('runner')}.cjs`;
  fs.writeFileSync(file, `require('fs').writeFileSync(${JSON.stringify(started)}, 'x');\n`);
  return file;
}

test('film and demo run: a step that types a credential exits 3 before the app', () => {
  const one = script('scenario-1');
  one.steps[0].actions = [{ do: 'type', target: '#token', variable: 'GITHUB_TOKEN' }];
  const here = checkout([one]);
  const started = path.join(here.dir, 'started.txt');
  const deps = { ...here.deps, env: { ...here.deps.env, GITHUB_TOKEN: 'ghp_fake-value-0001' },
    preflight: { ...here.deps.preflight, runner: keyRunner(started) } };
  const cause = '  A demo script types GITHUB_TOKEN, which is a secret of this run.';
  const film = call(['film', 'scenario-1', '--artifacts', here.plan], deps);
  assert.equal(film.status, 3, film.out + film.err);
  assert.equal(film.out, 'Remove the key from the demo scripts, then run film scenario-1 ' +
    `again.\n${cause}\nChecked nothing: the film could not read its input.\n`);
  assert.equal(fs.existsSync(path.join(here.root, '.film', 'scenario-1')), false);
  // demo run of the draft of the same script.
  fs.mkdirSync(path.join(here.root, '.demo'), { recursive: true });
  fs.writeFileSync(path.join(here.root, '.demo', 'scenario-1.json'), JSON.stringify(one));
  const draft = call(['demo', 'run', 'scenario-1', '--artifacts', here.plan], deps);
  assert.equal(draft.status, 3, draft.out + draft.err);
  assert.equal(draft.out, 'Remove the key from .demo/scenario-1.actions.json, then run demo ' +
    `write scenario-1.\n${cause}\nChecked nothing: the demo could not read its input.\n`);
  assert.equal(fs.existsSync(started), false);
  for (const text of [film.out, film.err, draft.out, draft.err]) {
    assert.equal(text.includes('ghp_fake'), false, text);
  }
});

test('film and film pages: a typed credential stops with no ffmpeg or browser on the PATH', () => {
  // A machine with no ffmpeg and no browser on the PATH, as a CI machine without them: the
  // check of the scripts comes first, so the key stops on every machine. The PATH has git
  // alone, which the verb needs to find the checkout.
  const one = script('scenario-1');
  one.setup = [{ do: 'open', url: '/sign-in' },
    { do: 'type', target: '#token', variable: 'GITHUB_TOKEN' }];
  one.steps[0].actions = [{ do: 'type', target: '#token', variable: 'GITHUB_TOKEN' }];
  const here = checkout([one]);
  const bin = next('git-only');
  fs.mkdirSync(bin);
  const git = childProcess.spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' });
  fs.symlinkSync(git.stdout.trim(), path.join(bin, 'git'));
  const started = path.join(here.dir, 'started.txt');
  const deps = { ...here.deps,
    env: { ...here.deps.env, GITHUB_TOKEN: 'ghp_fake-value-0001', PATH: bin },
    preflight: { ...here.deps.preflight, ffmpegs: ['ffmpeg'], browsers: ['chromium'],
      runner: keyRunner(started) } };
  const film = call(['film', 'scenario-1', '--artifacts', here.plan], deps);
  assert.equal(film.status, 3, film.out + film.err);
  assert.equal(film.out, 'Remove the key from the demo scripts, then run film scenario-1 ' +
    'again.\n  A setup types GITHUB_TOKEN, which is a secret of this run.\n' +
    'Checked nothing: the film could not read its input.\n');
  const pages = call(['film', 'pages', '/orders', '--artifacts', here.plan], deps);
  assert.equal(pages.status, 3, pages.out + pages.err);
  assert.equal(pages.out, 'Remove the key from the demo scripts, then run film pages again.\n' +
    '  A setup types GITHUB_TOKEN, which is a secret of this run.\n' +
    'Checked nothing: the film could not read its input.\n');
  assert.equal(fs.existsSync(started), false);
  for (const name of ['scenario-1', 'pages']) {
    assert.equal(fs.existsSync(path.join(here.root, '.film', name)), false, name);
  }
  for (const text of [film.out, film.err, pages.out, pages.err]) {
    assert.equal(text.includes('ghp_fake'), false, text);
  }
});

test('film pages: a setup that types a credential exits 3 before the app', () => {
  const one = script('scenario-1');
  one.setup = [{ do: 'open', url: '/sign-in' },
    { do: 'type', target: '#token', variable: 'GITHUB_TOKEN' }];
  const here = checkout([one]);
  const started = path.join(here.dir, 'started.txt');
  const deps = { ...here.deps, env: { ...here.deps.env, GITHUB_TOKEN: 'ghp_fake-value-0001' },
    preflight: { ...here.deps.preflight, runner: keyRunner(started) } };
  const done = call(['film', 'pages', '/orders', '--artifacts', here.plan], deps);
  assert.equal(done.status, 3, done.out + done.err);
  assert.equal(done.out, 'Remove the key from the demo scripts, then run film pages again.\n' +
    '  A setup types GITHUB_TOKEN, which is a secret of this run.\n' +
    'Checked nothing: the film could not read its input.\n');
  assert.equal(fs.existsSync(started), false);
  assert.equal(fs.existsSync(path.join(here.root, '.film', 'pages')), false);
  assert.equal((done.out + done.err).includes('ghp_fake'), false);
});

// Catches a film pages call with --folder on the standard track, where the app runs in the
// working folder only.
test('film pages: --folder stops off the fast track, before the app', () => {
  const here = checkout([script('scenario-1')]);
  const started = path.join(here.dir, 'started.txt');
  const deps = { ...here.deps, preflight: { ...here.deps.preflight,
    runner: keyRunner(started) } };
  const done = call(['film', 'pages', '/orders', '--inputs', inputsOf(here, here.plan),
    '--folder', 'example-web-1a2b3c4d'], deps);
  assert.equal(done.status, 3, done.out + done.err);
  assert.deepEqual(done.out.split('\n').slice(0, 2), ['Give film pages --folder only on the ' +
    'fast track.', '  On the standard track the app runs in the working folder.']);
  assert.equal(fs.existsSync(started), false);
});

test('film: a title with --> is a fault of the script at its step, with no film', () => {
  const arrow = script('scenario-1');
  arrow.steps[0].title = 'Open --> the order.';
  const here = failing(arrow, STEP_FAILED);
  const done = call(['film', 'scenario-1', '--artifacts', here.plan], here.deps);
  assert.equal(done.status, 1, done.out + done.err);
  const lines = done.out.trim().split('\n');
  assert.equal(lines[0], 'Change the Action of step 1 in the demo scenario so it has no "-->", ' +
    'then film it again.');
  assert.equal(lines.at(-1), 'Stored no film: it failed in step 1.');
  assert.equal(fs.existsSync(here.film), false);
});

test('film: each cause that the session sorts ends with a Kind line, and a failure of the call has none', () => {
  const kind = (done) => (/^ {2}Kind: (\w+)$/m.exec(done.out) || [])[1];
  const ok = { ok: true, step: null, why: null, outside: null };
  // No ffmpeg and no browser, in the dev container: outside.
  const absent = failing(script('scenario-1'), ok);
  const noFfmpeg = call(['film', 'scenario-1', '--artifacts', absent.plan], { ...absent.deps,
    preflight: { ...absent.deps.preflight, ffmpegs: [path.join(tmp, 'none')] } });
  assert.deepEqual([noFfmpeg.status, kind(noFfmpeg)], [3, 'outside']);
  assert.equal(noFfmpeg.out.split('\n')[0], 'Add ffmpeg to the dev container, then run film again.');
  const noBrowser = call(['film', 'scenario-1', '--artifacts', absent.plan], { ...absent.deps,
    preflight: { ...absent.deps.preflight, runner: runnerOf(ok, { missing: NO_BROWSER }) } });
  assert.deepEqual([noBrowser.status, kind(noBrowser)], [3, 'outside']);
  assert.equal(noBrowser.out.split('\n')[0],
    'Add a browser to the dev container, then run preflight again.');
  // A browser that fails in the run is outside, and an app that does not start is a setup.
  const broken = failing(script('scenario-1'), { ok: false, step: 0, browser: true,
    why: 'the browser failed: it did not start' });
  const browser = call(['film', 'scenario-1', '--artifacts', broken.plan], broken.deps);
  assert.deepEqual([browser.status, kind(browser)], [3, 'outside']);
  assert.equal(browser.out.split('\n')[0],
    'Fix the browser of the dev container, then run film scenario-1 again.');
  const down = failing(script('scenario-1'), ok, { app: { started: false, ran: true,
    why: 'the command exited with 1 before the address of the app returned a response' } });
  const app = call(['film', 'scenario-1', '--artifacts', down.plan], down.deps);
  assert.deepEqual([app.status, kind(app)], [3, 'setup']);
  // The 120 s that ran out before the browser started are a setup too.
  const late = failing(script('scenario-1'), { ok: false, step: 0, late: true,
    why: 'the time for the start ran out' });
  const slow = call(['film', 'scenario-1', '--artifacts', late.plan], late.deps);
  assert.deepEqual([slow.status, kind(slow)], [3, 'setup']);
  // A missing demo script is no cause of either kind: the session ends as Failures lists.
  const missing = call(['film', 'scenario-2', '--artifacts', absent.plan], absent.deps);
  assert.deepEqual([missing.status, kind(missing)], [3, undefined]);
});

test('film: an ffmpeg that runs out of time is a cause outside, with no folder kept', () => {
  const here = failing(two('scenario-1'), { ok: true, step: null, why: null, outside: null },
    { film: { frames: 2, starts: [0, 500], end: 1040 } });
  const slow = { ...here.deps, preflight: { ...here.deps.preflight, ffmpegs: [sleepy()],
    ffmpegMs: 300 } };
  const done = call(['film', 'scenario-1', '--artifacts', here.plan], slow);
  assert.equal(done.status, 3, done.out + done.err);
  const lines = done.out.trim().split('\n');
  assert.equal(lines[0], 'Give the dev container more CPU, then run film scenario-1 again.');
  assert.match(lines[1], /^ {2}ffmpeg did not finish the film of scenario-1 within/);
  assert.equal(lines.at(-2), '  Kind: outside');
  assert.equal(fs.existsSync(here.film), false);
});

test('film frames: a film with no ffmpeg on the machine is a cause outside', () => {
  const here = filmed();
  const dir = path.join(here.root, '.film', 'scenario-1');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'scenario-1.mp4'), 'x');
  fs.writeFileSync(path.join(dir, 'scenario-1.vtt'), filmVerb.captions(two('scenario-1'),
    { starts: [0, 2000], end: 4000 }));
  fs.writeFileSync(path.join(dir, 'shots.json'), '[]');
  const done = call(['film', 'frames', 'scenario-1'], { ...here.deps, preflight: {
    ...here.deps.preflight, ffmpegs: [path.join(tmp, 'none')] } });
  assert.equal(done.status, 3, done.out + done.err);
  assert.equal(done.out.split('\n')[0],
    'Add ffmpeg to the dev container, then run film frames again.');
  assert.match(done.out, /^ {2}Kind: outside$/m);
});

// ---- the kind of a failed sign-in, in preflight and film -------------------------------------

// signInScript returns a demo script of id whose setup types the variable name.
const signInScript = (id, name) => ({ ...script(id), setup: [{ do: 'open', url: '/sign-in' },
  { do: 'type', target: '#password', variable: name }] });

// signInRunner returns a runner for preflight that starts no browser: the sign-ins of the
// setups return the results, in the order of the setups.
function signInRunner(results, app = { started: true, ran: true, why: null }) {
  const file = `${next('runner')}.cjs`;
  fs.writeFileSync(file, `const fs = require('fs');
const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
const result = { app: ${JSON.stringify(app)}, signIns: ${JSON.stringify(results)}, runs: [],
  unfinished: null };
fs.writeFileSync(spec.resultFile, JSON.stringify(result) + '\\n', { flag: 'wx' });
`);
  return file;
}

test('preflight: a sign-in that fails with every variable set is setup, and one with a missing variable is outside', () => {
  const lacking = { ok: false, why: 'action 2 (type into #password) failed: the variable ' +
    'SHOP_PASSWORD has no value', variable: 'SHOP_PASSWORD' };
  const wrong = { ok: false, why: 'the page still showed a field that a variable was typed ' +
    'into 3 s after the last action' };
  const kinds = (results) => {
    const here = checkout([signInScript('scenario-1', 'SHOP_PASSWORD'),
      signInScript('scenario-2', 'OTHER_PASSWORD')]);
    here.deps.env = { ...process.env, SHOP_PASSWORD: 'a', OTHER_PASSWORD: 'b' };
    here.deps.preflight = { ...here.deps.preflight, runner: signInRunner(results) };
    const done = call(['preflight', '--artifacts', here.plan], here.deps);
    assert.equal(done.status, 1, done.out + done.err);
    pointFixes = JSON.parse(fs.readFileSync(path.join(here.root, 'points.json'), 'utf8'))
      .map((one) => one.fix);
    return done.out.split('\n').filter((line) => /^ {2}Kind: /.test(line))
      .map((line) => line.trim());
  };
  let pointFixes = [];
  // The point of a setup fault asks for a change to the app, and the point of a variable that
  // the workspace lacks asks for the variable.
  assert.deepEqual(kinds([wrong, wrong]), ['Kind: setup']);
  assert.deepEqual(pointFixes, ['Make the sign-in of the app work with the variables set.']);
  assert.deepEqual(kinds([lacking, lacking]), ['Kind: outside']);
  assert.match(pointFixes[0], /^Ask an owner or admin .* sign-in variable with the prefix AGENT_/);
  // One call with both kinds has one finding and one point for each kind, and the session
  // keeps the outside one.
  assert.deepEqual(kinds([lacking, wrong]).sort(), ['Kind: outside', 'Kind: setup']);
  assert.equal(new Set(pointFixes).size, 2);
});

test('preflight: the points of two failed calls are all removed by a call that passes', () => {
  const here = checkout([script('scenario-1')]);
  const { plan } = here;
  const file = path.join(here.root, 'points.json');
  const noBrowser = { ...here.deps, preflight: { browsers: [path.join(tmp, 'none')] } };
  const noApp = { ...here.deps, preflight: { ...here.deps.preflight, runner: signInRunner([],
    { started: false, ran: true, why: 'the command exited with 1' }) } };
  assert.equal(call(['preflight', '--artifacts', plan], noBrowser).status, 1);
  const first = JSON.parse(fs.readFileSync(file, 'utf8')).map((one) => one.text);
  const second = call(['preflight', '--artifacts', plan], noApp);
  assert.equal(second.status, 1, second.out + second.err);
  const both = JSON.parse(fs.readFileSync(file, 'utf8')).map((one) => one.text);
  assert.equal(both.length, 2);
  assert.ok(first.every((text) => both.includes(text)));
  const passing = { ...here.deps, preflight: { ...here.deps.preflight, runner: PREFLIGHT_RUNNER } };
  assert.equal(call(['preflight', '--artifacts', plan], passing).status, 0);
  assert.equal(fs.existsSync(file), false);
});

// ---- the build plan of a run -----------------------------------------------------------------

test('film, preflight and demo run in a run read the build plan of qory.start_artifacts only', () => {
  const ffmpeg = sized(100);
  const here = checkout([script('scenario-1')]);
  // The session starts from the home of a run, whose inputs.json has a run ID and the folder
  // of the start artifacts; a QORY_RUN_ID alone makes no run.
  const outside = { ...here.deps, env: { ...process.env, QORY_RUN_ID: 'run-1' },
    preflight: { ...here.deps.preflight, runner: FAKE_RUNNER, ffmpegs: [ffmpeg.file],
      filmLimit: MIB } };
  here.deps = { ...outside, env: { ...process.env },
    plugin: composed.runHome(next('home'), { start_artifacts: here.plan }) };
  fs.mkdirSync(path.join(here.root, '.demo'));
  fs.writeFileSync(path.join(here.root, '.demo', 'scenario-1.json'),
    JSON.stringify(script('scenario-1')));
  const verbs = [['film', 'scenario-1'], ['preflight'], ['demo', 'run', 'scenario-1']];
  // Outside a run, with QORY_RUN_ID set, --artifacts is read.
  const read = call(['film', 'scenario-1', '--artifacts', here.plan], outside);
  assert.equal(read.status, 0, read.out + read.err);
  // With no --inputs, even with --artifacts, no verb reads a plan.
  for (const verb of verbs) {
    const done = call([...verb, '--artifacts', here.plan], here.deps);
    assert.equal(done.status, 3, `${verb[0]}: ${done.out}${done.err}`);
    assert.equal(done.out.split('\n')[0], 'Give --inputs $QORY_HARNESS_HOME/inputs.json to ' +
      'read the build plan the run started with.', verb[0]);
  }
  // film with neither flag stops with the same line.
  for (const verb of [['film', 'scenario-1']]) {
    const done = call(verb, here.deps);
    assert.equal(done.status, 3, `${verb[0]}: ${done.out}${done.err}`);
    assert.equal(done.out.split('\n')[0], 'Give --inputs $QORY_HARNESS_HOME/inputs.json to ' +
      'read the build plan the run started with.', verb[0]);
  }
  // An empty qory.start_artifacts is a run with no store, such as a person's run: the artifact
  // folder of the session counts.
  fs.cpSync(path.join(here.plan, 'build-plan'), path.join(here.root, 'build-plan'),
    { recursive: true });
  const index = JSON.parse(fs.readFileSync(path.join(here.root, 'index.json'), 'utf8'));
  index.artifacts.push(...JSON.parse(fs.readFileSync(path.join(here.plan, 'index.json'),
    'utf8')).artifacts);
  fs.writeFileSync(path.join(here.root, 'index.json'), JSON.stringify(index));
  const empty = inputsOf(here, '');
  const person = { ...here.deps, plugin: composed.runHome(next('home')) };
  for (const verb of verbs) {
    const done = call([...verb, '--inputs', empty], person);
    assert.doesNotMatch(done.out, /the build plan is missing|^Give --inputs/m, verb[0]);
    if (verb[0] === 'film') assert.equal(done.status, 0, done.out);
  }
  // A --artifacts other than the start folder is refused.
  const inputs = inputsOf(here, here.plan);
  const other = next('plan');
  fs.mkdirSync(other);
  for (const verb of verbs) {
    const done = call([...verb, '--inputs', inputs, '--artifacts', other], here.deps);
    assert.equal(done.status, 3, `${verb[0]}: ${done.out}${done.err}`);
    assert.equal(done.out.split('\n')[0], 'Leave out --artifacts, or give it the folder of ' +
      'qory.start_artifacts in inputs.json.', verb[0]);
  }
  // The start folder, alone or as --artifacts, is read.
  assert.equal(call(['film', 'scenario-1', '--inputs', inputs, '--artifacts', here.plan],
    here.deps).status, 0);
  assert.equal(call(['film', 'scenario-1', '--inputs', inputs], here.deps).status, 0);
});

// ---- failed setup evidence for each scenario that has none -----------------------------------

test('film todo and film record: a failed setup records each scenario of To film, and a rerun films them again', () => {
  const here = checkout([]);
  const head = committed(here.dir);
  const entries = [
    stored(here.root, 'demo-scenarios', 'main', { 'demo-scenarios.md': SCENARIO_TEXT }, true),
    ...['scenario-1', 'scenario-2'].map((id) => stored(here.root, 'demo-script', id,
      { [`${id}.json`]: JSON.stringify(script(id)) })),
  ];
  fs.writeFileSync(path.join(here.root, 'index.json'), JSON.stringify({ artifacts: entries }));
  const listed = () => call(['film', 'todo'], here.deps).out.split('\n')[0];
  assert.equal(listed(), 'To film: scenario-1, scenario-2.');
  // A failed preflight records the class setup for each scenario of the list, as the session
  // does with film record and the check of the push.
  for (const id of ['scenario-1', 'scenario-2']) {
    const done = call(['film', 'record', id, '--class', 'setup', '--cause',
      'The app did not start.', '--step', '1'], here.deps);
    assert.equal(done.status, 0, done.out + done.err);
    const file = path.join(here.root, `${id}.json`);
    assert.equal(call(['check', 'demo-evidence', file], here.deps).status, 0);
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual([data.commit, data.verdict, data.class, data.cause],
      [head, 'failed', 'setup', 'The app did not start.']);
    // The push puts it in the store as a new version of the evidence.
    entries.push(stored(here.root, 'demo-evidence', id, { [`${id}.json`]: JSON.stringify(data) }));
  }
  fs.writeFileSync(path.join(here.root, 'index.json'), JSON.stringify({ artifacts: entries }));
  // The evidence is of the commit, and the class setup lists each scenario again.
  assert.equal(listed(), 'To film: scenario-1, scenario-2.');
});

test('film: with neither --inputs nor --artifacts it reads no build plan and exits 3', () => {
  const here = failing(script('scenario-1'), { ok: true, step: null, why: null, outside: null });
  for (const argv of [['film', 'scenario-1'], ['film', 'pages', '/orders']]) {
    const done = call(argv, here.deps);
    assert.equal(done.status, 3, done.out + done.err);
    assert.deepEqual(done.out.split('\n').slice(0, 2), ['Give film --inputs or --artifacts, ' +
      'the folder of the pulled build plans.', '  Without either, film would read the build ' +
      'plan from the artifact folder of the session.']);
  }
});

test('preflight: a retry that passes removes the points that the failed one wrote, and keeps others', () => {
  const here = checkout([script('scenario-1')]);
  const plan = here.plan;
  const ok = { ok: true, step: null, why: null, outside: null };
  const missing = { ...here.deps, preflight: { runner: runnerOf(ok, { missing: NO_BROWSER }) } };
  here.deps.preflight = { runner: runnerOf(ok) };
  const failed = call(['preflight', '--artifacts', plan], missing);
  assert.equal(failed.status, 1, failed.out + failed.err);
  const file = path.join(here.root, 'points.json');
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).length, 1);
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  list.push({ text: 'Another step wrote this point.', action: 'run_again', fix: 'Run it again.' });
  fs.writeFileSync(file, JSON.stringify(list));
  const passed = call(['preflight', '--artifacts', plan], here.deps);
  assert.equal(passed.status, 0, passed.out + passed.err);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).map((one) => one.text),
    ['Another step wrote this point.']);
  // With no other point, the file goes.
  const again = call(['preflight', '--artifacts', plan], missing);
  assert.equal(again.status, 1);
  fs.writeFileSync(file, JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8')).slice(-1)));
  assert.equal(call(['preflight', '--artifacts', plan], here.deps).status, 0);
  assert.equal(fs.existsSync(file), false);
});

// ---- film frames and film todo ---------------------------------------------------------------

const FFMPEG = childProcess.spawnSync('ffmpeg', ['-version']).status === 0 ? 'ffmpeg' : null;
const FFPROBE = childProcess.spawnSync('ffprobe', ['-version']).status === 0 ? 'ffprobe' : null;
const NO_FFMPEG = FFMPEG && FFPROBE ? false : 'no ffmpeg and ffprobe, so no film';

// ffmpegPath returns the path of the ffmpeg of the PATH, as a list that findBrowser reads.
const ffmpegPath = () => childProcess.spawnSync('sh', ['-c', 'command -v ffmpeg'],
  { encoding: 'utf8' }).stdout.trim();

// shot writes the frames of 25 frames a second for seconds, and the pictures of a capture of
// starts and before, to the folder of scenario-1 of here. It returns that folder.
function shot(here, seconds, starts, before = []) {
  const dir = path.join(here.root, '.film', 'scenario-1');
  fs.mkdirSync(dir, { recursive: true });
  assert.equal(childProcess.spawnSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i',
    'testsrc2=size=320x720:rate=25', '-t', String(seconds), path.join(dir, 'f%06d.jpg')])
    .status, 0);
  const frames = fs.readdirSync(dir).filter((one) => one.endsWith('.jpg')).sort()
    .map((file, at) => ({ file, at: at * 40 }));
  fs.writeFileSync(path.join(dir, 'shots.json'), JSON.stringify(filmVerb.shotsOf(
    { frames, starts, before, end: seconds * 1000 })));
  return dir;
}

test('film frames: two pictures for each step, at the start of the step and a frame before its end', { skip: NO_FFMPEG }, () => {
  const here = checkout([script('scenario-1')]);
  const dir = shot(here, 4, [0, 2000]);
  const done = call(['film', 'frames', 'scenario-1'],
    { ...here.deps, preflight: { ffmpegs: [ffmpegPath()] } });
  assert.equal(done.status, 0, done.out + done.err);
  assert.deepEqual(done.out.trim().split('\n'), [
    'Step 1: step-1-start.png at 0 ms, step-1-reached.png at 1960 ms.',
    'Step 2: step-2-start.png at 2000 ms, step-2-reached.png at 3960 ms.',
    'Took 4 pictures of scenario-1 in .film/scenario-1/frames/, two for each step.']);
  const names = fs.readdirSync(path.join(dir, 'frames')).sort();
  assert.deepEqual(names, ['step-1-reached.png', 'step-1-start.png', 'step-2-reached.png',
    'step-2-start.png']);
  const files = names.map((name) => fs.readFileSync(path.join(dir, 'frames', name)));
  assert.equal(new Set(files.map((one) => one.toString('base64'))).size, 4);
  // Each is a PNG of 1280 x 720, as the film has it, also from a narrow window.
  for (const one of files) {
    assert.equal(one.subarray(1, 4).toString(), 'PNG');
    assert.deepEqual([one.readUInt32BE(16), one.readUInt32BE(20)], [1280, 720]);
  }
});

test('film frames: a picture before each action of the capture, between the two of its step', { skip: NO_FFMPEG }, () => {
  const here = checkout([script('scenario-1')]);
  const dir = shot(here, 4, [0, 2000], [{ step: 2, action: 2, at: 2513 },
    { step: 2, action: 10, at: 3100 }]);
  const frames = () => call(['film', 'frames', 'scenario-1'],
    { ...here.deps, preflight: { ffmpegs: [ffmpegPath()] } });
  const done = frames();
  assert.equal(done.status, 0, done.out + done.err);
  assert.deepEqual(done.out.trim().split('\n'), [
    'Step 1: step-1-start.png at 0 ms, step-1-reached.png at 1960 ms.',
    'Step 2: step-2-start.png at 2000 ms, step-2-before-2.jpg at 2513 ms, ' +
      'step-2-before-10.jpg at 3100 ms, step-2-reached.png at 3960 ms.',
    'Took 6 pictures of scenario-1 in .film/scenario-1/frames/, two for each step and one ' +
      'before each later click, scroll and open.']);
  // A JPEG starts with FF D8.
  assert.equal(fs.readFileSync(path.join(dir, 'frames', 'step-2-before-2.jpg'))
    .subarray(0, 2).toString('hex'), 'ffd8');
  // The step and the name are parts of a file name, so a list with any other takes no picture.
  const good = { step: 2, name: 'start.png', at: 1, file: 'f000001.jpg' };
  for (const text of ['{', '{}', '[null]', ...[{ name: 'before-../x.jpg' }, { step: 0 },
    { step: 1.5 }, { at: '1' }, { file: '../x.jpg' }, { file: 'f999999.jpg' }]
    .map((one) => JSON.stringify([{ ...good, ...one }]))]) {
    fs.writeFileSync(path.join(dir, 'shots.json'), text);
    const refused = frames();
    assert.equal(refused.status, 3, text);
    assert.match(refused.out + refused.err, /^End the run: the film has a list of pictures that/);
  }
});

test('film frames: a scenario with no film exits 3 with the fix first', () => {
  const here = checkout([script('scenario-1')]);
  const done = call(['film', 'frames', 'scenario-1'], here.deps);
  assert.equal(done.status, 3, done.out + done.err);
  assert.equal(done.out.split('\n')[0], 'Run film scenario-1, then run film frames scenario-1 ' +
    'again.');
});

const SCENARIO_TEXT = `## Summary

Three scenarios.

### scenario-1: Open the order

Starting state: the list is open.

| Step | Action | What the viewer sees | Screen |
|---|---|---|---|
| 1 | Open the order. | The order shows. | \`order\` |

Shows: ac-1

Evidence: film

### scenario-2: Read the date

Starting state: the list is open.

| Step | Action | What the viewer sees | Screen |
|---|---|---|---|
| 1 | Read the date. | The date shows. | \`order\` |

Shows: ac-2

Evidence: film

### scenario-4: Read the old date

Removed, because the date left the product.
`;

// stored writes the files of a version of type and name under root, as a pull does, and
// returns its entry of index.json. approved sets approved_version.
function stored(root, type, name, files, approved = false) {
  const dir = path.join(root, type, name, 'v1');
  fs.mkdirSync(dir, { recursive: true });
  for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), text);
  return { ...artifact(type, name, [1]), approved_version: approved ? `av_${type}_${name}_1` : null };
}

// joined writes demo.json, the times of the one film, to the folder .film of root. parts has the
// length in ms of each step that began, by scenario. Each scenario has a screen of 5 s first.
function joined(root, parts) {
  let at = 0;
  const scenarios = Object.entries(parts).map(([id, lengths]) => {
    const start = at;
    at += 5000;
    const steps = lengths.map((length) => {
      const step = { start_ms: at, reached_ms: at + length - 40 };
      at += length;
      return step;
    });
    return { scenario: id, start_ms: start, steps };
  });
  fs.mkdirSync(path.join(root, '.film'), { recursive: true });
  fs.writeFileSync(path.join(root, '.film', 'demo.json'),
    JSON.stringify({ length_ms: at, scenarios }));
}

// evidence returns the demo evidence of id for commit, with the version of the script, against
// version 1 of the one film.
const evidence = (id, commit, version = 1) => ({ scenario: id, title: 'Two parcels, one date',
  commit, evidence: 'film', verdict: 'passed',
  script: { type: 'demo-script', name: id, version }, media: { type: 'demo-video', name: 'demo',
    version: 1 }, start_ms: 0, steps: [{ step: 1, title: `Step 1 of ${id}.`, expected: 'Seen.',
    verdict: 'passed', frames: [] }] });

// committed makes one commit in dir, and returns its id.
function committed(dir) {
  const env = { ...process.env, GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@example.com',
    GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@example.com' };
  assert.equal(childProcess.spawnSync('git', ['-C', dir, 'commit', '-q', '--allow-empty', '-m',
    'x'], { env }).status, 0);
  return childProcess.spawnSync('git', ['-C', dir, 'rev-parse', 'HEAD'],
    { encoding: 'utf8' }).stdout.trim();
}

test('film todo: a rerun lists all scenarios when one has no evidence for the commit, and the artifacts of removed scenarios', () => {
  const here = checkout([]);
  const head = committed(here.dir);
  const other = '0'.repeat(40);
  const entries = [
    stored(here.root, 'demo-scenarios', 'main', { 'demo-scenarios.md': SCENARIO_TEXT }, true),
    stored(here.root, 'demo-script', 'scenario-1', { 'scenario-1.json': JSON.stringify(script('scenario-1')) }),
    stored(here.root, 'demo-script', 'scenario-2', { 'scenario-2.json': JSON.stringify(script('scenario-2')) }),
    stored(here.root, 'demo-evidence', 'scenario-1', { 'scenario-1.json': JSON.stringify(evidence('scenario-1', head)) }),
    stored(here.root, 'demo-evidence', 'scenario-2', { 'scenario-2.json': JSON.stringify(evidence('scenario-2', other)) }),
    stored(here.root, 'demo-evidence', 'scenario-3', { 'scenario-3.json': '{}' }),
    stored(here.root, 'demo-video', 'scenario-3', { 'scenario-3.vtt': 'WEBVTT\n' }),
    stored(here.root, 'screenshot', 'scenario-4', { 'scenario-4-step-1.png': 'x' }),
  ];
  const write = () => fs.writeFileSync(path.join(here.root, 'index.json'),
    JSON.stringify({ artifacts: entries }));
  write();
  const done = call(['film', 'todo'], here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  assert.deepEqual(done.out.trim().split('\n'), ['To film: scenario-1, scenario-2.',
    'To withdraw: demo-evidence scenario-3, demo-video scenario-3, screenshot scenario-4.']);
  // The evidence of scenario-1 is for another version of its script: it is filmed again.
  fs.writeFileSync(path.join(here.root, 'demo-evidence', 'scenario-1', 'v1', 'scenario-1.json'),
    JSON.stringify(evidence('scenario-1', head, 2)));
  assert.equal(call(['film', 'todo'], here.deps).out.split('\n')[0],
    'To film: scenario-1, scenario-2.');
  // Withdrawn artifacts and filmed scenarios leave both lists empty.
  fs.writeFileSync(path.join(here.root, 'demo-evidence', 'scenario-1', 'v1', 'scenario-1.json'),
    JSON.stringify(evidence('scenario-1', head)));
  fs.writeFileSync(path.join(here.root, 'demo-evidence', 'scenario-2', 'v1', 'scenario-2.json'),
    JSON.stringify(evidence('scenario-2', head)));
  for (const one of entries.filter((entry) => ['scenario-3', 'scenario-4'].includes(entry.name))) {
    one.versions.push({ id: `${one.versions[0].id}-w`, number: 2, withdrawn: true });
    one.newest_version = 2;
  }
  write();
  const listed = () => call(['film', 'todo'], here.deps).out.trim().split('\n');
  assert.deepEqual(listed(), ['To film: none.', 'To withdraw: none.']);
  // Evidence of before the one film, or of two versions of it, needs one new film of all.
  const file = path.join(here.root, 'demo-evidence', 'scenario-2', 'v1', 'scenario-2.json');
  const own = evidence('scenario-2', head);
  for (const media of [{ type: 'demo-video', name: 'scenario-2', version: 1 },
    { type: 'screenshot', name: 'scenario-2', version: 1 },
    { type: 'demo-video', name: 'demo', version: 2 }]) {
    fs.writeFileSync(file, JSON.stringify({ ...own, media }));
    assert.equal(listed()[0], 'To film: scenario-1, scenario-2.', JSON.stringify(media));
  }
});

test('film todo lists only a scenario of the approved demo scenarios', () => {
  // Version 1 of the demo scenarios is approved. Version 2 adds scenario-5, and the store has
  // a demo script of scenario-1 and of scenario-5.
  const added = SCENARIO_TEXT.replace('### scenario-4:', `${SCENARIO_TEXT.slice(
    SCENARIO_TEXT.indexOf('### scenario-2:'), SCENARIO_TEXT.indexOf('### scenario-4:'))
    .replace('scenario-2: Read the date', 'scenario-5: Read the date again')}### scenario-4:`);
  const at = '2026-11-15T10:00:00Z';
  const todo = (fields, criteria = null, approve = true) => {
    const here = checkout([]);
    committed(here.dir);
    const scenarios = stored(here.root, 'demo-scenarios', 'main',
      { 'demo-scenarios.md': SCENARIO_TEXT }, approve);
    fs.mkdirSync(path.join(here.root, 'demo-scenarios', 'main', 'v2'));
    fs.writeFileSync(path.join(here.root, 'demo-scenarios', 'main', 'v2', 'demo-scenarios.md'),
      added);
    scenarios.versions.push({ id: 'av_demo-scenarios_main_2', number: 2, at, ...fields });
    scenarios.newest_version = 2;
    const entries = [scenarios, ...['scenario-1', 'scenario-5'].map((id) => stored(here.root,
      'demo-script', id, { [`${id}.json`]: JSON.stringify(script(id)) }))];
    if (criteria) {
      entries.push({ ...artifact('acceptance-criteria', 'main', [1]),
        approved_version: 'av_acceptance-criteria_main_1' });
      entries.at(-1).versions.push({ id: 'av_acceptance-criteria_main_2', number: 2, at,
        ...criteria });
      entries.at(-1).newest_version = 2;
    }
    fs.writeFileSync(path.join(here.root, 'index.json'), JSON.stringify({ artifacts: entries }));
    return call(['film', 'todo'], here.deps);
  };
  const answer = { decision: 'an_1', decision_at: at };
  // Build proposed scenario-5 before any person answered: version 2 has no link, so the
  // scenario gets no film, though it has a script.
  assert.equal(todo({}).out.split('\n')[0], 'To film: scenario-1.');
  // A link of version 2 counts for nothing while Qory Apiary serves version 1, also with the
  // same link on a criteria version.
  assert.equal(todo(answer).out.split('\n')[0], 'To film: scenario-1.');
  assert.equal(todo(answer, answer).out.split('\n')[0], 'To film: scenario-1.');
  // With no approved version and no link, nothing is filmed, and a pull changes nothing.
  const none = todo({}, null, false);
  assert.equal(none.status, 3, none.out + none.err);
  assert.equal((none.out + none.err).split('\n')[0], 'End the run, and film nothing: no ' +
    'version of the demo scenarios is accepted yet.');
});

test('film todo: a scenario that failed is filmed again on the same commit, whatever its class', () => {
  // Catches: a Verify after a return with no new commit, which films nothing and ends passed.
  const here = checkout([]);
  const head = committed(here.dir);
  const entries = [
    stored(here.root, 'demo-scenarios', 'main', { 'demo-scenarios.md': SCENARIO_TEXT }, true),
    ...['scenario-1', 'scenario-2'].flatMap((id) => [
      stored(here.root, 'demo-script', id, { [`${id}.json`]: JSON.stringify(script(id)) }),
      stored(here.root, 'demo-evidence', id,
        { [`${id}.json`]: JSON.stringify(evidence(id, head)) })]),
  ];
  fs.writeFileSync(path.join(here.root, 'index.json'), JSON.stringify({ artifacts: entries }));
  const listed = () => call(['film', 'todo'], here.deps).out.split('\n')[0];
  assert.equal(listed(), 'To film: none.');
  const { media, ...bare } = evidence('scenario-1', head);
  assert.ok(media);
  for (const klass of ['setup', 'product', 'script']) {
    fs.writeFileSync(path.join(here.root, 'demo-evidence', 'scenario-1', 'v1',
      'scenario-1.json'), JSON.stringify({ ...bare, evidence: 'none', verdict: 'failed',
      class: klass }));
    assert.equal(listed(), 'To film: scenario-1, scenario-2.', klass);
  }
});

// ---- film record -----------------------------------------------------------------------------

// two returns a demo script of id with two steps.
function two(id) {
  const one = script(id);
  one.steps.push({ step: 2, title: `Step 2 of ${id}.`, expected: 'Seen too.',
    actions: [{ do: 'click', target: 'text=Order 1042' }] });
  return one;
}

// filmed returns a checkout with the script of scenario-1 on one commit, and the folder .film
// with the times of the one film, which has scenario-2 first and then the two steps of
// scenario-1, 2 s each. The approved scenario-1 shows ac-1 and ac-2.
function filmed() {
  const here = checkout([two('scenario-1')]);
  const head = committed(here.dir);
  const file = path.join(here.root, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  index.artifacts.push(stored(here.root, 'demo-scenarios', 'main', { 'demo-scenarios.md':
    SCENARIO_TEXT.replace('Shows: ac-1', 'Shows: ac-1, ac-2') }, true));
  fs.writeFileSync(file, JSON.stringify(index));
  joined(here.root, { 'scenario-2': [3000], 'scenario-1': [2000, 2000] });
  const review = (...lines) => {
    const file = path.join(here.dir, 'review.md');
    fs.writeFileSync(file, `${lines.join('\n')}\nchanges-needed\n`);
    return file;
  };
  const written = () => JSON.parse(fs.readFileSync(path.join(here.root, 'scenario-1.json'),
    'utf8'));
  // The push check of demo-evidence reads the file that film record wrote.
  const pushed = () => call(['check', 'demo-evidence', path.join(here.root, 'scenario-1.json')],
    here.deps);
  return { ...here, head, review, written, pushed };
}

test('film record: a film whose steps passed is a passed evidence with two frames per step', () => {
  const here = filmed();
  const done = call(['film', 'record', 'scenario-1', '--review',
    here.review('Step 1: passed', 'Step 2: passed'), '--media', '3'], here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  assert.equal(done.out.trim(), 'Wrote scenario-1.json, the demo evidence of scenario-1: ' +
    'passed, evidence film.');
  const data = here.written();
  assert.equal(data.commit, here.head);
  assert.deepEqual([data.evidence, data.verdict, data.class], ['film', 'passed', undefined]);
  assert.deepEqual(data.script, { type: 'demo-script', name: 'scenario-1', version: 1 });
  assert.deepEqual(data.media, { type: 'demo-video', name: 'demo', version: 3 });
  assert.equal(data.start_ms, 8000);
  assert.deepEqual(data.steps.map((step) => step.frames), [
    [{ at: 'start', time_ms: 13000 }, { at: 'reached', time_ms: 14960 }],
    [{ at: 'start', time_ms: 15000 }, { at: 'reached', time_ms: 16960 }]]);
  assert.equal(here.pushed().status, 0, here.pushed().out);
});

test('film record: each criterion of the scenario has the steps that the report names, and a missing or wrong line refuses nothing', () => {
  const here = filmed();
  const shows = (...lines) => {
    const done = call(['film', 'record', 'scenario-1', '--review',
      here.review('Step 1: passed', 'Step 2: passed', ...lines), '--media', '1'], here.deps);
    assert.equal(done.status, 0, done.out + done.err);
    assert.equal(here.pushed().status, 0, here.pushed().out);
    return here.written().shows;
  };
  assert.deepEqual(shows('Shows ac-1: step 1', 'Shows ac-2: step 2'),
    [{ criterion: 'ac-1', step: 1 }, { criterion: 'ac-2', step: 2 }]);
  // Catches: a criterion that two steps show in parts, with only the last of them.
  assert.deepEqual(shows('Shows ac-1: step 2', 'Shows ac-1: step 1', 'Shows ac-1: step 2',
    'Shows ac-2: step 2'), [{ criterion: 'ac-1', step: 1 }, { criterion: 'ac-1', step: 2 },
    { criterion: 'ac-2', step: 2 }]);
  assert.deepEqual(shows(), [{ criterion: 'ac-1' }, { criterion: 'ac-2' }]);
  // A step past the last, a criterion of another scenario and a line of another form.
  assert.deepEqual(shows('Shows ac-1: step 3', 'Shows ac-9: step 1', 'Shows ac-2: the end'),
    [{ criterion: 'ac-1' }, { criterion: 'ac-2' }]);
});

test('film record: the evidence has the stand-ins of the script, and the push compares them', () => {
  const here = filmed();
  const file = path.join(here.root, 'demo-script/scenario-1/v1/scenario-1.json');
  const older = JSON.parse(fs.readFileSync(file, 'utf8'));
  const record = (script) => {
    fs.writeFileSync(file, JSON.stringify(script));
    const done = call(['film', 'record', 'scenario-1', '--review',
      here.review('Step 1: passed', 'Step 2: passed'), '--media', '1'], here.deps);
    assert.equal(done.status, 0, done.out + done.err);
    assert.match(here.pushed().err, /; 0 findings\.$/m);
    return here.written().stand_ins;
  };
  const standIns = [{ system: 'payment service', steps: [2] }];
  assert.deepEqual(record({ ...older, stand_ins: standIns }), standIns);
  const { stand_ins: _, ...lacks } = here.written();
  fs.writeFileSync(path.join(here.root, 'scenario-1.json'), JSON.stringify(lacks));
  assert.match(here.pushed().out,
    /^Set \/stand_ins of scenario-1\.json to that of the demo script\.$/m);
  // A script from before the list has none, and neither has its evidence.
  assert.equal(record(older), undefined);
});

test('film result and film record read the step film in qory.step_results', () => {
  // Catches: a session that films again, or reads a .film folder that no call of it wrote.
  const here = filmed();
  const file = path.join(here.root, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  index.artifacts.push(stored(here.root, 'acceptance-criteria', 'main',
    { 'acceptance-criteria.json': JSON.stringify({ criteria: [
      { id: 'ac-1', text: 'The page shows one date.', check: 'Demo: Two parcels, one date' },
      { id: 'ac-2', text: 'The date is the later one.', check: 'Person' }] }) }, true));
  fs.writeFileSync(file, JSON.stringify(index));
  const steps = next('steps');
  const step = path.join(steps, 'first', 'film');
  fs.mkdirSync(step, { recursive: true });
  fs.renameSync(path.join(here.root, '.film'), path.join(step, 'output'));
  fs.writeFileSync(path.join(step, 'result.json'), '{}');
  const printed = 'Filmed scenario-1.\n';
  const result = (status, demo = { status: 0, output: 'Made demo.mp4.\n' }) =>
    fs.writeFileSync(path.join(step, 'result'), JSON.stringify({ demo,
      scenarios: [{ scenario: 'scenario-1', status, output: printed }] }));
  const deps = { ...here.deps, plugin: composed.runHome(next('home'), { step_results: steps }) };
  // A scenario for demo-reviewer comes with the words of its criteria, any other without.
  for (const [status, criteria] of [[0, true], [1, false]]) {
    result(status);
    const shown = call(['film', 'result', 'scenario-1'], deps);
    assert.equal(shown.status, status, shown.out + shown.err);
    assert.equal(shown.out, printed + (criteria ? 'What the scenario shows:\n' +
      '- ac-1: The page shows one date.\n- ac-2: The date is the later one.\n' : ''));
  }
  // Films that Qory could not join are an outside cause, not a failure of the scenario.
  const LOST = { status: 3, output: 'End the run: ffmpeg did not join the films.\n' +
    '  No space left on device\nChecked nothing: the film could not read its input.\n' };
  result(0, LOST);
  const lost = call(['film', 'result', 'scenario-1'], deps);
  assert.equal(lost.status, 3, lost.out + lost.err);
  assert.equal(lost.out, 'End the run: ffmpeg did not join the films.\n  No space left on ' +
    'device\n  Kind: outside\nChecked nothing: the film could not read its input.\n');
  // Catches: the film that film steps left out for a failed scenario, read as a fault of Qory.
  fs.writeFileSync(path.join(step, 'result'), JSON.stringify({ scenarios: [
    { scenario: 'scenario-1', status: 0, output: printed },
    { scenario: 'scenario-2', status: 1, output: 'Check step 2 against the app.\n' }] }));
  const beside = ['scenario-1', 'scenario-2'].map((id) => call(['film', 'result', id], deps));
  assert.deepEqual(beside.map((one) => one.status), [0, 1], beside[0].out + beside[1].out);
  assert.doesNotMatch(beside[0].out + beside[1].out, /Kind:/);
  result(0);
  const done = call(['film', 'record', 'scenario-1', '--review',
    here.review('Step 1: passed', 'Step 2: passed'), '--media', '1'], deps);
  assert.equal(done.status, 0, done.out + done.err);
  assert.deepEqual([here.written().evidence, here.written().start_ms], ['film', 8000]);
  // An app that did not start is a setup fault, with qory's line first.
  fs.writeFileSync(path.join(steps, 'first', 'start.json'), JSON.stringify({ pass: 'first',
    result: 'failed', cause: 'Fix the start command: it exited with 1.' }));
  const failed = call(['film', 'result', 'scenario-1'], deps);
  assert.equal(failed.status, 3, failed.out + failed.err);
  assert.match(failed.out, /^Fix the start command: it exited with 1\.\n(.*\n)*\s*Kind: setup\n/);
  // An app that ended during the checks changes nothing for a scenario with a result. A
  // scenario with none is a setup fault, with qory's line first.
  const start = path.join(steps, 'first', 'start.json');
  const cause = 'Fix the app: signal SEGV stopped it during the checks.';
  const app = { pass: 'first', result: 'started', cause: null };
  fs.writeFileSync(start, JSON.stringify({ ...app, ended: { cause, exit: null,
    signal: 11, oom_killed: false } }));
  const kept = call(['film', 'result', 'scenario-1'], deps);
  assert.equal(kept.status, 0, kept.out + kept.err);
  assert.ok(kept.out.startsWith(`${printed}What the scenario shows:\n`), kept.out);
  assert.ok(!kept.out.includes(cause), kept.out);
  fs.rmSync(path.join(step, 'result'));
  const gone = call(['film', 'result', 'scenario-1'], deps);
  assert.equal(gone.status, 3, gone.out + gone.err);
  assert.deepEqual(gone.out.split('\n').map((line) => line.trim()).slice(0, 3), [cause,
    'The app stopped during the checks, so scenario-1 has no film.', 'Kind: setup']);
  // With no such member the lack of a result stays a fault of the run.
  fs.writeFileSync(start, JSON.stringify(app));
  const fault = call(['film', 'result', 'scenario-1'], deps);
  assert.equal(fault.status, 3, fault.out + fault.err);
  assert.match(fault.out, /^End the run: the step film left no result for scenario-1\.\n/);
  assert.doesNotMatch(fault.out, /Kind:/);
  fs.rmSync(start);
  // A lock with no step film, as for a build plan with no serve command, keeps that line.
  fs.rmSync(step, { recursive: true });
  const none = call(['film', 'result', 'scenario-1'], deps);
  assert.equal(none.status, 3, none.out + none.err);
  assert.match(none.out, /^Add a serve row with a command to ## Commands of the build plan/);
});

test('an app that ended while the scenarios ran: the cause for Build of each failed one names it, and no scenario is relabelled', () => {
  // Catches: a developer who looks for the fault in a step that failed because the app was gone,
  // and a fix that says only to make the app answer.
  const here = checkout(['scenario-1', 'scenario-2', 'scenario-3', 'scenario-4'].map(two));
  committed(here.dir);
  const steps = next('steps');
  const step = path.join(steps, 'first', 'film');
  fs.mkdirSync(step, { recursive: true });
  fs.writeFileSync(path.join(step, 'result.json'), '{}');
  // The app ended in step 2 of scenario-2, so no app answered scenario-3 and scenario-4.
  const lost = 'action 1 (click text=Order 1042) failed: no element';
  const unanswered = (id) => ({ scenario: id, status: 3, output: 'Make the app answer at ' +
    `http://127.0.0.1:4100, then run film ${id} again.\n  The app did not answer: the address ` +
    'returned no response within 60 s.\n  Kind: setup\n' +
    'Checked nothing: the film could not read its input.\n' });
  const outputs = [{ scenario: 'scenario-1', status: 0, output: 'Filmed scenario-1.\n' },
    { scenario: 'scenario-2', status: 1, output: 'Check step 2 against the app, then run film ' +
      `scenario-2 again.\n  ${lost}.\nStored no film: it failed in step 2.\n` },
    unanswered('scenario-3'), unanswered('scenario-4')];
  const write = (scenarios) => fs.writeFileSync(path.join(step, 'result'),
    JSON.stringify({ scenarios }));
  write(outputs);
  const deps = { ...here.deps, plugin: composed.runHome(next('home'), { step_results: steps }) };
  const cause = 'Fix the app: it exited with 3 during the checks.';
  const app = (ended) => fs.writeFileSync(path.join(steps, 'first', 'start.json'),
    JSON.stringify({ pass: 'first', result: 'started', cause: null, ...ended }));
  const result = (id) => call(['film', 'result', id], deps);
  // With no ended, film result prints what the step printed.
  app({});
  for (const { scenario, output } of outputs.slice(1)) assert.equal(result(scenario).out, output);
  app({ ended: { cause, exit: 3, signal: null, oom_killed: false } });
  assert.ok(!result('scenario-1').out.includes(cause));
  const shown = result('scenario-2');
  assert.equal(shown.status, 1, shown.out + shown.err);
  assert.doesNotMatch(shown.out, /Kind:/);
  assert.ok(shown.out.endsWith('Stored no film: it failed in step 2.\n'), shown.out);
  // "The demos that failed", step 1: the second line of the output is the cause.
  const done = call(['film', 'record', 'scenario-2', '--class', 'product', '--cause',
    shown.out.split('\n')[1].trim(), '--step', '2'], deps);
  assert.equal(done.status, 0, done.out + done.err);
  assert.equal(/^Point: (.*)$/m.exec(done.out)[1],
    'The demo "Two parcels, one date" failed in step 2.');
  const data = JSON.parse(fs.readFileSync(path.join(here.root, 'scenario-2.json'), 'utf8'));
  assert.deepEqual([data.class, data.cause], ['product', `${lost}. ${cause}`]);
  // A scenario that started after the end is the setup fault of one with no result. Its first
  // line, the fix of the film point, is the cause of the app, the same for each.
  for (const id of ['scenario-3', 'scenario-4']) {
    const gone = result(id);
    assert.equal(gone.status, 3, gone.out + gone.err);
    assert.deepEqual(gone.out.split('\n').slice(0, 3).map((line) => line.trim()), [cause,
      `The app stopped during the checks, so ${id} has no film.`, 'Kind: setup']);
  }
  assert.ok(section('The demos that failed').includes('With "Kind: setup", the film point, ' +
    'once, for the first scenario with it.'));
  // A sign-in that failed keeps its own fault.
  write([{ scenario: 'scenario-2', status: 1, output: 'Check the sign-in against the app, then ' +
    'run film scenario-2 again.\n  action 2 (type into #password) failed.\n  Kind: setup\n' +
    'Stored no film: it failed in the sign-in.\n' }]);
  assert.match(result('scenario-2').out, /^Check the sign-in against the app, /);
  // A cause outside the repository is not for Build, so it stays as it is.
  const outside = 'Add AGENT_PASSWORD in Workspace settings > Secrets and variables > ' +
    'Variables.\n  the variable PASSWORD has no value.\n  Kind: outside\n' +
    'Stored no film: it failed in step 1.\n';
  write([{ scenario: 'scenario-2', status: 1, output: outside }]);
  assert.equal(result('scenario-2').out, outside);
});

test('a setup fault beside a failed step: each has its evidence and its point, and one check of points takes both', () => {
  // Catches: a setup fault that hides the failed step of another scenario until the next round.
  const here = checkout([two('scenario-1'), script('scenario-2'), script('scenario-3')]);
  committed(here.dir);
  const steps = next('steps');
  const step = path.join(steps, 'first', 'film');
  fs.mkdirSync(step, { recursive: true });
  fs.writeFileSync(path.join(step, 'result.json'), '{}');
  fs.writeFileSync(path.join(step, 'result'), JSON.stringify({ scenarios: [
    { scenario: 'scenario-1', status: 1, output: 'Check step 2 against the app, then run film ' +
      'scenario-1 again.\n  action 1 (click text=Order 1042) failed: no element.\n' +
      'Stored no film: it failed in step 2.\n' },
    { scenario: 'scenario-2', status: 1, output: 'Check the sign-in against the app, then run ' +
      'film scenario-2 again.\n  action 2 (type into #password) failed.\n  Kind: setup\n' +
      'Stored no film: it failed in the sign-in.\n' },
    { scenario: 'scenario-3', status: 0, output: 'Filmed scenario-3.\n' }] }));
  const deps = { ...here.deps, plugin: composed.runHome(next('home'), { step_results: steps }) };
  const shown = [1, 2, 3].map((n) => call(['film', 'result', `scenario-${n}`], deps));
  assert.deepEqual(shown.map((one) => [one.status, /Kind: setup/.test(one.out)]),
    [[1, false], [1, true], [0, false]]);
  const record = (id, klass, at) => {
    const done = call(['film', 'record', id, '--class', klass, '--cause', 'The cause.', '--step',
      at], deps);
    assert.equal(done.status, 0, done.out + done.err);
    const checked = call(['check', 'demo-evidence', path.join(here.root, `${id}.json`)], deps);
    assert.match(checked.err, /; 0 findings\./, checked.out);
    return (/^Point: (.*)$/m.exec(done.out) || [])[1];
  };
  const text = record('scenario-1', 'product', '2');
  assert.equal(text, 'The demo "Two parcels, one date" failed in step 2.');
  assert.equal(record('scenario-2', 'setup', '1'), undefined);
  const file = path.join(here.root, 'points.json');
  fs.writeFileSync(file, JSON.stringify([{ text, action: 'run_again' },
    { text: 'The run could not film scenario-2, "Two parcels, one date", because the sign-in ' +
      'did not finish.', fix: 'Check the sign-in against the app.', action: 'run_again' }]));
  const points = call(['check', 'points', file], deps);
  assert.equal(points.status, 0, points.out + points.err);
  // The skill does both in one pass, and orders one return for them.
  const failed = section('The demos that failed');
  assert.ok(failed.indexOf('One for each scenario for which `film record` printed') <
    failed.indexOf('With "Kind: setup", the film point'));
});

test('film record: a scenario with no part in the film is not recorded from a review', () => {
  const here = filmed();
  joined(here.root, { 'scenario-2': [3000] });
  const done = call(['film', 'record', 'scenario-1', '--review',
    here.review('Step 1: passed', 'Step 2: passed'), '--media', '1'], here.deps);
  assert.equal(done.status, 3, done.out + done.err);
  assert.equal(done.out.split('\n')[0],
    'End the run: the film of the work item has no part of scenario-1.');
});

test('film record: a failed step needs its finding and a class, and the evidence keeps both', () => {
  const here = filmed();
  const lines = ['Step 1: passed', 'Step 2: failed: The page shows no date.'];
  const noClass = call(['film', 'record', 'scenario-1', '--review', here.review(...lines)],
    here.deps);
  assert.equal(noClass.status, 1, noClass.out);
  assert.equal(noClass.out.split('\n')[0],
    'Give each failed step a finding and the report a class line.');
  const done = call(['film', 'record', 'scenario-1', '--review',
    here.review(...lines, 'Class: product')], here.deps);
  assert.equal(done.status, 0, done.out);
  // No film is pushed for a failure, so the evidence has none, and the point is its sentence.
  assert.equal(done.out.split('\n')[0],
    'Point: The demo "Two parcels, one date" failed in step 2: The page shows no date.');
  const data = here.written();
  assert.deepEqual([data.evidence, data.media, data.start_ms], ['none', undefined, undefined]);
  assert.deepEqual([data.verdict, data.class, data.steps[1].verdict, data.steps[1].finding],
    ['failed', 'product', 'failed', 'The page shows no date.']);
  assert.equal(here.pushed().status, 0, here.pushed().out);
  const short = call(['film', 'record', 'scenario-1', '--review', here.review('Step 1: passed')],
    here.deps);
  assert.equal(short.status, 1);
  assert.match(short.out, /The script has 2 steps, and the report has 1 such line\./);
  // The point fits one point of a verdict, whatever the finding, and a setup fault has none.
  const long = call(['film', 'record', 'scenario-1', '--review', here.review(lines[0],
    `Step 2: failed: ${'The page shows no date. '.repeat(60)}`, 'Class: script')], here.deps);
  const point = long.out.split('\n')[0].slice('Point: '.length);
  assert.ok(point.length > 400 && point.length <= 500 && point.endsWith('...'), point);
  const file = path.join(here.root, 'points.json');
  fs.writeFileSync(file, JSON.stringify([{ text: point, action: 'run_again' }]));
  const checked = call(['check', 'points', file], here.deps);
  assert.equal(checked.status, 0, checked.out + checked.err);
  assert.doesNotMatch(call(['film', 'record', 'scenario-1', '--review', here.review(...lines,
    'Class: setup')], here.deps).out, /^Point:/m);
});

test('film record: a scenario with no film is a failed evidence of class script, with its output as the cause', () => {
  const here = filmed();
  const cause = 'Check step 2 against the app, then run film scenario-1 again.';
  const done = call(['film', 'record', 'scenario-1', '--class', 'script', '--cause', cause],
    here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  const data = here.written();
  assert.deepEqual([data.evidence, data.verdict, data.class, data.media],
    ['none', 'failed', 'script', undefined]);
  assert.deepEqual(data.steps.map((step) => step.verdict), ['passed', 'failed']);
  // Catches: the output of the run as the finding, which a member reads.
  assert.equal(data.cause, cause);
  assert.equal('finding' in data.steps[1], false);
  assert.deepEqual(data.steps.map((step) => step.frames), [[], []]);
  assert.equal(here.pushed().status, 0, here.pushed().out);
  const first = call(['film', 'record', 'scenario-1', '--class', 'setup', '--cause', 'No page.',
    '--step', '1'], here.deps);
  assert.equal(first.status, 0, first.out);
  assert.deepEqual(here.written().steps.map((step) => step.verdict), ['failed', 'not-reached']);
});

test('film record: a wrong form exits 2', () => {
  const here = filmed();
  for (const argv of [['film', 'record', 'scenario-1'], ['film', 'record', 'scenario-1',
    '--class', 'script'], ['film', 'record', 'scenario-1', '--class', 'wrong', '--cause', 'x'],
  ['film', 'record', 'scenario-1', '--review', 'a', '--media', '0']]) {
    assert.equal(call(argv, here.deps).status, 2, argv.join(' '));
  }
  // A passed review needs the version of the film that the session pushed.
  const passed = call(['film', 'record', 'scenario-1', '--review', here.review('Step 1: passed',
    'Step 2: passed')], here.deps);
  assert.equal(passed.status, 1, passed.out + passed.err);
  assert.equal(passed.out.split('\n')[0],
    'Give film record --media, the version of the film that you pushed.');
});

// ---- the build ledger at the push of a demo script -------------------------------------------

const crypto = require('node:crypto');

const SCENARIOS = fs.readFileSync(path.join(MODULES,
  'software-factory/testdata/demo-scenarios.md'), 'utf8');
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

// The demo script of scenario-2 of the test data, with the click of the action.
const scriptTwo = (target) => ({ scenario: 'scenario-2', title: 'Read the closed day',
  intro: 'Support is closed on one day in December. The saved reply names that day.', source: { version: 1 }, setup: [{ do: 'open', url: '/sign-in' }],
  steps: [{ step: 1, title: 'Open the saved reply for delayed orders.',
    expected: 'The reply states that support is closed on 25 December.',
    actions: [{ do: 'click', target }] }] });

// A step of the build ledger with the members that its schema requires.
const row = (id, state, extra = {}) => ({ id, pass: 1, kind: 'script',
  workflow: 'implement-plan', inputs: '1'.repeat(64), state, base: '2'.repeat(40),
  attempts: [], replays: 0, started_at: '2026-11-22T09:00:00Z', ...extra });

// A done step script:scenario-2 or its corrections, with the sha256 of the file that it froze.
const done = (id, text) => row(id, 'done', { commit: '3'.repeat(40),
  ended_at: '2026-11-22T09:10:00Z', script_sha256: sha256(text) });

// ledgered returns an artifact folder with the approved demo scenarios, the pushed script FIRST
// as version 1, and the build ledger with rows, a list of steps.
function ledgered(rows, first = JSON.stringify(scriptTwo('text=Delayed order'))) {
  const root = next('ledger');
  const entries = [
    stored(root, 'demo-scenarios', 'main', { 'demo-scenarios.md': SCENARIOS }, true),
    stored(root, 'demo-script', 'scenario-2', { 'scenario-2.json': first }),
  ];
  if (rows) {
    const text = JSON.stringify({ steps: rows, escalations: [] });
    entries.push(stored(root, 'build-ledger', 'main', { 'build-ledger.json': text }));
    fs.mkdirSync(path.join(root, '.reports'), { recursive: true });
    fs.writeFileSync(path.join(root, '.reports', 'build-ledger.json'), text);
  }
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({ artifacts: entries }));
  return root;
}

// pushing runs the push check of demo-script on the file of a script, in the push form, as
// qory runs it: the folder root is the push store, with the pushed versions that the check reads.
function pushing(root, data, ...inputs) {
  const file = path.join(tmp, `draft-${++folders}`, 'scenario-2.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  return call(['push', 'demo-script', ...inputs, file], { cwd: root });
}

test('push check of demo-script: a changed frozen script needs the next step in the ledger', () => {
  const frozenText = JSON.stringify(scriptTwo('text=Delayed order'));
  const changed = scriptTwo('text=Delayed order reply');
  const rows = [done('script:scenario-2', frozenText)];
  // No ledger, or a script that is the frozen one: no finding.
  assert.equal(pushing(ledgered(null), changed).status, 0);
  assert.equal(pushing(ledgered(rows), frozenText).status, 0);
  const refused = pushing(ledgered(rows), changed);
  assert.equal(refused.status, 1, refused.out);
  assert.deepEqual(refused.out.split('\n').slice(0, 2), [
    'Run the step script:scenario-2#2, then push scenario-2.json again.',
    '  scenario-2.json has another sha256 than the done step script:scenario-2, and the build ' +
      'ledger has no step script:scenario-2#2.']);
  // The step is begun: the push passes, and it stays refused with the row of another scenario.
  const begun = [...rows, row('script:scenario-2#2', 'running')];
  assert.equal(pushing(ledgered(begun), changed).status, 0);
  const other = [...rows, row('script:scenario-1#2', 'running')];
  assert.equal(pushing(ledgered(other), changed).status, 1);
});

test('push check of demo-script: a script of the approved scenarios keeps the ledger rule ' +
  'beside a newer version', () => {
  // The push store has the approved version 1 of the demo scenarios and version 2, which
  // renames scenario-2. The check reads version 1, so it compares no title of version 2.
  const root = ledgered([done('script:scenario-2',
    JSON.stringify(scriptTwo('text=Delayed order')))]);
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  const scenarios = index.artifacts.find((one) => one.type === 'demo-scenarios');
  scenarios.versions.push({ id: 'av_demo-scenarios_main_2', number: 2 });
  scenarios.newest_version = 2;
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index));
  fs.mkdirSync(path.join(root, 'demo-scenarios', 'main', 'v2'));
  fs.writeFileSync(path.join(root, 'demo-scenarios', 'main', 'v2', 'demo-scenarios.md'),
    SCENARIOS.replace('scenario-2: Read the closed day', 'scenario-2: Read the day'));
  const failed = pushing(root, scriptTwo('text=Delayed order reply'));
  assert.equal(failed.status, 1, failed.out);
  // The ledger finding is the one finding: the title of version 2 is not compared.
  assert.match(failed.err, /; 1 finding\.$/m);
  assert.deepEqual(failed.out.split('\n').filter(Boolean), [
    'Run the step script:scenario-2#2, then push scenario-2.json again.',
    '  scenario-2.json has another sha256 than the done step script:scenario-2, and the build ' +
      'ledger has no step script:scenario-2#2.']);
});

// The qory stub of step begin, with a store: a push of build-ledger runs its push check in the
// store and stores the version, and a pull copies build-ledger and index.json into ARTIFACTS.
const PUSH = path.join(SKILL, 'workflow-checks.cjs');
function stubbed(store, bin) {
  const listing = path.join(bin, 'list.js');
  fs.writeFileSync(listing, `const fs = require('fs');
const [file, number, run] = process.argv.slice(2);
const index = JSON.parse(fs.readFileSync(file, 'utf8'));
let entry = index.artifacts.find((one) => one.type === 'build-ledger');
if (!entry) {
  entry = { type: 'build-ledger', name: 'main', approved_version: null, versions: [] };
  index.artifacts.push(entry);
}
entry.versions.push({ id: 'av_bl' + number, number: Number(number),
  writer: { kind: 'run', run_id: run } });
entry.newest_version = Math.max(...entry.versions.map((one) => one.number));
fs.writeFileSync(file, JSON.stringify(index));
`);
  const qory = path.join(bin, 'qory');
  fs.writeFileSync(qory, `#!/bin/sh
case "$1 $2 $3" in
'artifact push build-ledger')
  cd '${store}' || exit 1
  '${process.execPath}' '${PUSH}' push build-ledger "$4" >&2 || exit 1
  n=0
  for dir in build-ledger/main/v*; do [ -d "$dir" ] && n=$((n + 1)); done
  n=$((n + 1))
  mkdir -p "build-ledger/main/v$n" && cp "$4" "build-ledger/main/v$n/build-ledger.json"
  '${process.execPath}' '${listing}' '${store}/index.json' "$n" "$QORY_RUN_ID"
  echo "Pushed build-ledger version $n."
  exit 0;;
'artifact pull build-ledger')
  rm -rf "$ARTIFACTS/build-ledger"
  [ -d '${store}/build-ledger' ] && cp -R '${store}/build-ledger' "$ARTIFACTS/"
  cp '${store}/index.json' "$ARTIFACTS/index.json"
  echo "$ARTIFACTS/"
  exit 0;;
esac
exit 9
`, { mode: 0o755 });
  return qory;
}

test('demo-script: the check of the draft passes after step begin pushed the row of the correction, before the push of the script', () => {
  const frozenText = JSON.stringify(scriptTwo('text=Delayed order'));
  const changed = JSON.stringify(scriptTwo('text=Delayed order reply'));
  const dir = next('work');
  const store = next('store');
  const bin = next('bin');
  const artifacts = next('artifacts');
  const inputs = next('inputs');
  for (const folder of [dir, store, bin, artifacts, inputs]) fs.mkdirSync(folder, { recursive: true });
  assert.equal(childProcess.spawnSync('git', ['-C', dir, 'init', '-q']).status, 0);
  fs.writeFileSync(path.join(dir, 'README.md'), 'The shop.\n');
  assert.equal(childProcess.spawnSync('git', ['-C', dir, 'add', '-A']).status, 0);
  committed(dir);
  // The store has the approved scenarios and the frozen script as pushed version 1, and no
  // build ledger yet.
  const entries = [
    stored(store, 'demo-scenarios', 'main', { 'demo-scenarios.md': SCENARIOS }, true),
    stored(store, 'demo-script', 'scenario-2', { 'scenario-2.json': frozenText })];
  fs.writeFileSync(path.join(store, 'index.json'), JSON.stringify({ version: 1,
    artifacts: entries }));
  const env = { ...process.env, ARTIFACTS: artifacts, QORY_RUN_ID: 'run-1' };
  delete env.QORY_SESSION;
  const session = (...argv) => call(argv, { cwd: dir, artifacts: [artifacts], env,
    qory: stubbed(store, bin), plugin: RUN_PLUGIN });
  const files = ['plan.md', 'skill.md', 'agent.md'].map((name) => {
    fs.writeFileSync(path.join(inputs, name), `The ${name} of the step.\n`);
    return path.join(inputs, name);
  });
  // In a run, step begin reads the build plan from --inputs only: a run with no store reads the
  // artifact folder of the session.
  const given = path.join(inputs, 'inputs.json');
  fs.writeFileSync(given, JSON.stringify({ qory: { run_id: 'run-1', harness_extensions: {},
    start_commits: [], start_artifacts: '' } }));
  const draft = path.join(artifacts, '.demo', 'scenario-2.json');
  fs.mkdirSync(path.dirname(draft), { recursive: true });
  fs.writeFileSync(draft, frozenText);
  // The first pass: begin the step, end it done with the sha256 of the frozen script, which
  // check-reviewer passed in its report for that sha256. Then the author changes the draft.
  assert.equal(session('resume').status, 0);
  const first = session('step', 'begin', 'script:scenario-2', 'implement-plan',
    '--inputs', given, ...files);
  assert.equal(first.status, 0, first.out + first.err);
  const report = path.join(artifacts, '.step-reports', 'check-reviewer',
    `${sha256(frozenText)}.json`);
  fs.mkdirSync(path.dirname(report), { recursive: true });
  fs.writeFileSync(report, JSON.stringify({ reviewer: 'check-reviewer', findings: [] }));
  const ended = session('step', 'end', 'script:scenario-2', 'done', '--script-sha256',
    sha256(frozenText));
  assert.equal(ended.status, 0, ended.out + ended.err);
  fs.writeFileSync(draft, changed);
  // The next session pulls the ledger with the done row, then begins the correction. The pushed
  // row is in the store, and the pulled folder still has the ledger of the pull.
  assert.equal(session('resume').status, 0);
  for (const type of ['demo-scenarios', 'demo-script']) {
    fs.cpSync(path.join(store, type), path.join(artifacts, type), { recursive: true });
  }
  const begun = session('step', 'begin', 'script:scenario-2#2', 'implement-plan',
    '--inputs', given, ...files);
  assert.equal(begun.status, 0, begun.out + begun.err);
  const pulled = JSON.parse(fs.readFileSync(path.join(artifacts, 'build-ledger', 'main',
    fs.readdirSync(path.join(artifacts, 'build-ledger', 'main')).sort().at(-1),
    'build-ledger.json'), 'utf8'));
  assert.equal(pulled.steps.some((one) => one.id === 'script:scenario-2#2'), false);
  // The check of step 6 of scripting-demos finds no fault, and the push check passes too, in
  // the store that now has the row. Before the push no row of the correction is in the folder.
  const checked = session('check', 'demo-script', draft);
  assert.equal(checked.status, 0, checked.out + checked.err);
  const pushed = call(['push', 'demo-script', draft], { cwd: store });
  assert.equal(pushed.status, 0, pushed.out + pushed.err);
});

test('push check of demo-script: the third correction of a run fails', () => {
  const frozenText = JSON.stringify(scriptTwo('text=Delayed order'));
  // steps returns the rows of the first script and one correction for each run of runs.
  const steps = (...runs) => [{ ...done('script:scenario-2', frozenText), run: 'run-0' },
    ...runs.map((run, at) => ({ run,
      ...done(`script:scenario-2#${at + 2}`, JSON.stringify(scriptTwo(`text=${at}`))) }))];
  // The run of the push is run-1, which qory names in the file of --inputs.
  const push = (rows, data) => pushing(ledgered(rows), data, '--inputs',
    path.join(tmp, 'run-home', 'inputs.json'));
  const spent = steps('run-1', 'run-1');
  assert.equal(push(spent, scriptTwo('text=1')).status, 0);
  const refused = push([...spent, row('script:scenario-2#4', 'running')], scriptTwo('text=c'));
  assert.equal(refused.status, 1, refused.out);
  assert.deepEqual(refused.out.split('\n').slice(0, 2), ['Keep the script of scenario-2 as it ' +
    'is: this run corrected it 2 times, and a third fails.',
  '  Push the file that the done step script:scenario-2#3 froze.']);
  // Two corrections of an earlier run, or of an old ledger with no run, leave this run its 2.
  for (const run of ['run-0', undefined]) {
    for (const [at, mine] of [[], ['run-1']].entries()) {
      const begun = [...steps(run, run, ...mine), row(`script:scenario-2#${at + 4}`, 'running')];
      const got = push(begun, scriptTwo('text=c'));
      assert.equal(got.status, 0, got.out);
    }
    assert.equal(push(steps(run, run, 'run-1', 'run-1'), scriptTwo('text=c')).out.split('\n')[0],
      refused.out.split('\n')[0]);
  }
});

test('demo check: a frozen script that Verify faulted is a correction', () => {
  const frozenText = JSON.stringify(scriptTwo('text=Delayed order'));
  // A cause as long as the log of a run, in words that its end must not lose.
  const words = Array.from({ length: 120 }, (_, at) => `word${at}`).join(' ');
  const fault = { scenario: 'scenario-2', title: 'Read the closed day', verdict: 'failed',
    class: 'script', script: { type: 'demo-script', name: 'scenario-2', version: 1 },
    cause: `The click opens another reply: ${words}.`,
    steps: [{ step: 1, verdict: 'failed', finding: 'The page shows no closed day.' }] };
  let root;
  const checking = (rows, evidenceData) => {
    root = ledgered(rows, frozenText);
    if (evidenceData) {
      const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
      index.artifacts.push(stored(root, 'demo-evidence', 'scenario-2',
        { 'scenario-2.json': JSON.stringify(evidenceData) }));
      fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index));
    }
    return call(['demo', 'check', 'scenario-2'], { cwd: tmp, artifacts: [root] });
  };
  const rows = [done('script:scenario-2', frozenText)];
  const faulted = checking(rows, fault);
  assert.equal(faulted.status, 0, faulted.out);
  // The author of the script gets the finding, the whole cause and the path of the evidence.
  // Catches: a cause that ends at the 200 characters of a printed line.
  const lines = faulted.out.split('\n');
  const at = lines.findIndex((line) => line.startsWith('  Evidence: '));
  assert.deepEqual(lines.slice(0, 2), [
    'Fix the actions of scenario-2: Verify found the script at fault in step 1.',
    '  Step 1: The page shows no closed day.']);
  assert.equal(lines.slice(2, at).map((line) => line.trim()).join(' '), `Cause: ${fault.cause}`);
  assert.ok(lines.every((line) => line.length <= 200), faulted.out);
  assert.deepEqual(lines.slice(at, at + 2), [
    `  Evidence: ${path.join(root, 'demo-evidence/scenario-2/v1/scenario-2.json')}`,
    'Write scenario-2 again as the step script:scenario-2#2, then run demo check scenario-2.']);
  // Catches: a second failed step whose finding the author does not get, so that it is repaired
  // only after one more film.
  const two = checking(rows, { ...fault, steps: [...fault.steps, { step: 2, verdict: 'passed' },
    { step: 3, verdict: 'failed', finding: 'The page shows no hours.' }] }).out.split('\n');
  assert.deepEqual(two.slice(0, 3), [
    'Fix the actions of scenario-2: Verify found the script at fault in steps 1, 3.',
    '  Step 1: The page shows no closed day.', '  Step 3: The page shows no hours.']);
  // Evidence with no cause, as an earlier version of the harness wrote it, has no such line.
  const { cause, ...earlier } = fault;
  assert.ok(cause);
  assert.doesNotMatch(checking(rows, earlier).out, /Cause/);
  // Evidence of a product fault, of another script version or a passed one is no correction.
  for (const other of [{ ...fault, class: 'product' }, { ...fault, verdict: 'passed' },
    { ...fault, script: { ...fault.script, version: 2 } }]) {
    assert.equal(checking(rows, other).status, 0);
  }
});

// answering runs demo check in the run run-1 on the pushed versions of the script of scenario-2,
// the ledger with rows, the evidence data, one or a list of versions, and the open findings, and
// returns its lines up to the last one. returned is { number, points, run, at } of the verdict of
// Verify that returned the work item, for a run in its wall. times is the time of each version of
// the script, wrote the id of the run that wrote the evidence, and first the script of scenario-1.
function answering({ versions, rows, data, findings, returned, argv = [], times = [], wrote,
  first }) {
  const root = ledgered(rows, versions[0]);
  const file = path.join(root, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  const scripts = index.artifacts.find((one) => one.type === 'demo-script');
  for (const [at, text] of versions.entries()) {
    if (!at) continue;
    const dir = path.join(root, 'demo-script', 'scenario-2', `v${at + 1}`);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'scenario-2.json'), text);
    scripts.versions.push({ id: `av_demo-script_scenario-2_${at + 1}`, number: at + 1 });
    scripts.newest_version = at + 1;
  }
  scripts.versions.forEach((one, at) => { one.at = times[at]; });
  if (first) {
    index.artifacts.push(stored(root, 'demo-script', 'scenario-1', { 'scenario-1.json': first }));
  }
  const kept = data ? [data].flat() : [];
  const shown = artifact('demo-evidence', 'scenario-2', kept.map((_, at) => at + 1));
  for (const [at, one] of kept.entries()) {
    const dir = path.join(root, 'demo-evidence', 'scenario-2', `v${at + 1}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'scenario-2.json'), JSON.stringify(one));
    shown.versions[at].writer = { kind: 'run', run_id: wrote };
  }
  if (data) index.artifacts.push(shown);
  const show = { stage: { id: 'st_build' }, inputs: [] };
  if (returned) {
    const { number, points, run, at } = returned;
    const dir = path.join(root, 'verdict', 'main', `v${number}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'verdict.json'),
      JSON.stringify({ verdict: 'changes-requested', points }));
    index.artifacts.push({ type: 'verdict', name: 'main', approved_version: null,
      newest_version: number,
      versions: [{ id: `av_verdict_${number}`, number, stage_id: 'st_verify', at,
        writer: { kind: 'run', run_id: run } }] });
    show.inputs.push({ type: 'verdict', required: false, from: 'return',
      version: { id: `av_verdict_${number}`, number } });
  }
  // In a run, only a file that index.json lists is read.
  index.artifacts[0].versions[0].files = [{ filename: 'demo-scenarios.md',
    sha256: sha256(SCENARIOS) }];
  fs.writeFileSync(file, JSON.stringify(index));
  const inputs = next('inputs');
  fs.mkdirSync(inputs, { recursive: true });
  const given = path.join(inputs, 'inputs.json');
  fs.writeFileSync(given, JSON.stringify({ qory: { run_id: 'run-1', harness_extensions: {},
    start_commits: [], start_artifacts: '' } }));
  fs.writeFileSync(path.join(inputs, 'open-findings.json'), JSON.stringify({ round: 2, findings }));
  // Each pull finds the folder as the store has it.
  const got = call(['demo', 'check', ...argv, '--inputs', given], { cwd: tmp,
    artifacts: [root], env: { ...process.env }, plugin: RUN_PLUGIN,
    walled: () => Boolean(returned),
    spawn: (command, args) => ({ status: 0, stderr: '',
      stdout: args.join(' ') === 'work-item show' ? JSON.stringify(show) : `${root}\n` }) });
  assert.equal(got.status, 0, got.out + got.err);
  return { lines: got.out.split('\n').filter(Boolean), root, evidence: path.join(root,
    `demo-evidence/scenario-2/v${shown.newest_version}/scenario-2.json`) };
}

// An open finding of Verify, as qory writes it to open-findings.json.
const verified = (id, kind, name, problem) => ({ id, stage: 'verify', source: { kind, name },
  severity: 'blocking', state: 'open', quote: '', problem, fix: '', proof: '',
  point: problem, disputed: false, replies: [] });

const MEMBER_LINE = 'The demo "Read the closed day" failed in step 1: The page shows no closed day.';
const OPEN = [verified('f7', 'criterion', 'ac-2', MEMBER_LINE),
  verified('f8', 'scenario', 'scenario-2', MEMBER_LINE)];
const FAILED = { scenario: 'scenario-2', title: 'Read the closed day', verdict: 'failed',
  class: 'script', script: { type: 'demo-script', name: 'scenario-2', version: 1 },
  cause: 'The click opens another reply.',
  steps: [{ step: 1, verdict: 'failed', finding: 'The page shows no closed day.' }] };
const START_NONE = /^Start no developer for/;

test('demo check: a script that is newer than its failed demo answers the findings of that demo', () => {
  const versions = ['text=Delayed order', 'text=Delayed order reply']
    .map((target) => JSON.stringify(scriptTwo(target)));
  const by = (id, text, run) => ({ ...done(id, text), run });
  const rows = [by('script:scenario-2', versions[0], 'run-0'),
    by('script:scenario-2#2', versions[1], 'run-1')];
  const base = { versions, rows, data: FAILED, findings: OPEN };
  const told = (more) => answering({ ...base, ...more }).lines.filter((one) => START_NONE.test(one));
  assert.deepEqual(told({}),
    ['Start no developer for f7, f8: the script of scenario-2 was corrected.']);
  // The same after a run that failed with no review, whose sentence ends at its step.
  const bare = 'The demo "Read the closed day" failed in step 1.';
  assert.deepEqual(told({ data: { ...FAILED, steps: [{ step: 1, verdict: 'failed' }] },
    findings: [verified('f7', 'criterion', 'ac-2', bare)] }),
  ['Start no developer for f7: the script of scenario-2 was corrected.']);
  // Catches: no developer for a finding of the same criterion with another cause, for another
  // scenario, for a reviewer's finding, or for a step whose number only starts with 1.
  assert.deepEqual(told({ findings: [
    verified('f1', 'criterion', 'ac-2', 'The verification does not list it.'),
    verified('f2', 'scenario', 'scenario-1', MEMBER_LINE),
    verified('f3', 'reviewer', 'code-reviewer', MEMBER_LINE),
    verified('f4', 'criterion', 'ac-2', 'The demo "Read the closed day" failed in step 12: x.'),
  ] }), []);
  // Catches: a developer after a Build that corrected the script, ended early and started again,
  // or after a script that a member uploaded, which has no step.
  for (const other of [[rows[0], { ...rows[1], run: 'run-0' }], null]) {
    assert.deepEqual(told({ rows: other }),
      ['Start no developer for f7, f8: the script of scenario-2 was corrected.']);
  }
  // The script of the failed demo is still the newest one.
  assert.deepEqual(told({ versions: versions.slice(0, 1), rows: rows.slice(0, 1) }), []);
  // The corrected script failed again, and a third correction is refused: all goes as before.
  const third = [...rows, by('script:scenario-2#3', versions[1], 'run-1')];
  const refused = answering({ ...base, rows: third,
    data: { ...FAILED, script: { ...FAILED.script, version: 2 } } });
  assert.match(refused.lines[0], /this run corrected it 2 times, and a third is refused\.$/);
  assert.equal(refused.lines.some((one) => START_NONE.test(one)), false);
  // A check of one scenario, which its author runs, says nothing of a developer.
  assert.deepEqual(told({ argv: ['scenario-2'] }), []);
});

test('demo check: with only demo scripts at fault, the session fixes no finding left unfixed', () => {
  const ONLY = 'Fix no finding left unfixed: only a demo script was at fault.';
  const minor = { ...verified('f3', 'reviewer', 'code-reviewer', 'The name is unclear.'),
    severity: 'non-blocking' };
  const only = (more) => answering({ versions: VERSIONS, rows: SCRIPTED, data: FAILED,
    findings: [minor], returned: { number: 12, points: [pointOf()] }, ...more }).lines
    .includes(ONLY);
  assert.equal(only({}), true);
  assert.equal(only({ findings: [...OPEN, minor] }), true);
  // An answered finding waits for Verify.
  assert.equal(only({ findings: [{ ...minor, severity: 'blocking', answered: true }] }), true);
  // A disputed failure of the class product, whose script was corrected.
  const product = { ...FAILED, class: 'product' };
  assert.equal(only({ data: product,
    rows: [SCRIPTED[0], replied('f12001'), SCRIPTED[1]] }), true);
  // Catches: the line with a failure of the product, a second point, an open blocking finding,
  // a script that is not corrected yet, and with nothing that a script answers.
  assert.equal(only({ data: product }), false);
  assert.equal(only({ returned: { number: 12, points: [pointOf(), pointOf('Another point.')] } }),
    false);
  assert.equal(only({ findings: [{ ...minor, severity: 'blocking' }] }), false);
  assert.equal(only({ versions: VERSIONS.slice(0, 1), rows: SCRIPTED.slice(0, 1) }), false);
  assert.equal(only({ data: undefined, returned: undefined }), false);
});

test('demo check: the developer of a finding of the class product gets the cause', () => {
  const versions = [JSON.stringify(scriptTwo('text=Delayed order'))];
  const base = { versions, rows: [done('script:scenario-2', versions[0])], findings: OPEN };
  const { lines, evidence: file } = answering({ ...base, data: { ...FAILED, class: 'product',
    cause: 'The reply is read from the texts of last year.' } });
  assert.deepEqual(lines.slice(0, 3), [
    'Give the developer of f7, f8 the cause of the failed demo of scenario-2.',
    '  Cause: The reply is read from the texts of last year.', `  Evidence: ${file}`]);
  assert.equal(lines.some((one) => START_NONE.test(one)), false);
  // A review can give no cause. The line comes all the same, with the evidence: the session
  // takes a dispute of the developer to the author of the script only under this line.
  const { cause, ...without } = FAILED;
  assert.ok(cause);
  const bare = answering({ ...base, data: { ...without, class: 'product' } });
  assert.deepEqual(bare.lines.slice(0, 2), ['Give the developer of f7, f8 the cause of the ' +
    'failed demo of scenario-2.', `  Evidence: ${bare.evidence}`]);
  assert.doesNotMatch(bare.lines.join('\n'), /Cause:/);
});

// pointOf returns the run_again point that film record prints for the failed demo of FAILED.
const pointOf = (text = MEMBER_LINE) => ({ text, action: 'run_again' });

test('demo check: a point of the verdict that returned the work item gets one repair, by class', () => {
  // Catches: a demo that failed with no verification, so with no finding, whose script is
  // corrected and whose developer starts too, or whose developer never gets the cause.
  const versions = ['text=Delayed order', 'text=Delayed order reply']
    .map((target) => JSON.stringify(scriptTwo(target)));
  const rows = [done('script:scenario-2', versions[0]), done('script:scenario-2#2', versions[1])];
  const answered = (more) => answering({ versions, rows, findings: [], data: FAILED,
    returned: { number: 12, points: [pointOf('The run could not film scenario-1.'), pointOf()] },
    ...more }).lines;
  // The place counts each point, as the session numbers them.
  assert.deepEqual(answered({}).filter((one) => START_NONE.test(one)),
    ['Start no developer for f12002: the script of scenario-2 was corrected.']);
  // Before the correction, the script is at fault, and nothing says that a developer starts.
  const before = answered({ versions: versions.slice(0, 1), rows: rows.slice(0, 1) });
  assert.match(before[0], /^Fix the actions of scenario-2: Verify found the script at fault/);
  assert.doesNotMatch(before.join('\n'), START_NONE);
  assert.doesNotMatch(before.join('\n'), /Give the developer/);
  // The text of a long finding is cut in the point, and its start is that of the demo.
  const long = pointOf(`${MEMBER_LINE.slice(0, -1)}${' and no hours'.repeat(30)}...`);
  assert.deepEqual(answered({ returned: { number: 12, points: [long] } })
    .filter((one) => START_NONE.test(one)),
  ['Start no developer for f12001: the script of scenario-2 was corrected.']);
  // A fault of the product goes to the developer, with the cause of the run.
  const product = { ...FAILED, class: 'product', script: { ...FAILED.script, version: 2 },
    cause: 'action 1 (click text=Delayed order) failed: no element.',
    steps: [{ step: 1, verdict: 'failed' }] };
  const bare = pointOf('The demo "Read the closed day" failed in step 1.');
  const given = answered({ data: product, returned: { number: 12, points: [bare] } });
  assert.deepEqual(given.slice(0, 2), [
    'Give the developer of f12001 the cause of the failed demo of scenario-2.',
    '  Cause: action 1 (click text=Delayed order) failed: no element.']);
  assert.doesNotMatch(given.join('\n'), START_NONE);
  // Findings of an earlier verification stay open beside the point: one line has them all.
  assert.deepEqual(answered({ findings: OPEN }).filter((one) => START_NONE.test(one)),
    ['Start no developer for f7, f8, f12002: the script of scenario-2 was corrected.']);
});

test('demo check: a failed demo that the developer disputed asks for a correction of the script', () => {
  // Catches: a session that ends after the dispute, after which the step replays, nobody corrects
  // the script, and Verify fails the same way.
  const versions = ['text=Delayed order', 'text=Delayed order reply']
    .map((target) => JSON.stringify(scriptTwo(target)));
  const [first, second] = [done('script:scenario-2', versions[0]),
    done('script:scenario-2#2', versions[1])];
  const fix = (id, kind) => ({ ...done(`fix:${id}`, ''), kind: 'fix', script_sha256: undefined,
    reply: { kind, reason: 'The closed day shows after the click on the month.' } });
  const data = { ...FAILED, class: 'product' };
  const checked = (more) => answering({ versions: versions.slice(0, 1), findings: [], data,
    rows: [first, fix('f12001', 'disputed')], returned: { number: 12, points: [pointOf()] },
    ...more });
  const { lines, evidence: file } = checked({});
  assert.deepEqual(lines.slice(0, 5), [
    'Fix the actions of scenario-2: the developer found the app right in step 1.',
    '  Reason: The closed day shows after the click on the month.',
    '  Cause: The click opens another reply.', `  Evidence: ${file}`,
    'Write scenario-2 again as the step script:scenario-2#2, then run demo check scenario-2.']);
  // The author's own check asks for the same.
  assert.deepEqual(checked({ argv: ['scenario-2'] }).lines[0], lines[0]);
  // After the correction, no developer starts for the point, nor for a finding of the same demo.
  const corrected = { versions, rows: [first, fix('f12001', 'disputed'), second] };
  assert.deepEqual(checked({ ...corrected, findings: OPEN }).lines[0],
    'Start no developer for f7, f8, f12001: the script of scenario-2 was corrected.');
  // The developer gets the point when the reply is another, and when the corrected script
  // failed again: that dispute was answered.
  const GIVE = /^Give the developer of /;
  assert.match(checked({ rows: [first, fix('f12001', 'fixed')] }).lines[0], GIVE);
  assert.match(checked({ rows: [first, fix('f12001', 'disputed'), fix('f12001', 'fixed')] })
    .lines[0], GIVE);
  assert.match(checked({ versions, rows: [first, fix('f7', 'disputed'), second], findings: OPEN,
    data: { ...data, script: { ...data.script, version: 2 } } }).lines[0], GIVE);
});

test('demo check: a second return is judged by the evidence of that return', () => {
  // Catches: the evidence of the first return, a fault of the script that Build corrected, that
  // takes the second return from the developer, and an id that both returns have.
  const versions = ['text=Delayed order', 'text=Delayed order reply']
    .map((target) => JSON.stringify(scriptTwo(target)));
  const rows = [done('script:scenario-2', versions[0]), done('script:scenario-2#2', versions[1])];
  const second = { ...FAILED, class: 'product', cause: 'The page reads the texts of last year.',
    script: { ...FAILED.script, version: 2 } };
  const { lines, evidence: file } = answering({ versions, rows, findings: [],
    data: [FAILED, second], returned: { number: 13, points: [pointOf()] } });
  assert.deepEqual(lines.slice(0, 3), [
    'Give the developer of f13001 the cause of the failed demo of scenario-2.',
    '  Cause: The page reads the texts of last year.', `  Evidence: ${file}`]);
  assert.match(file, /v2/);
  assert.doesNotMatch(lines.join('\n'), START_NONE);
});

// Verify returned the work item before its first session: the finding of the scenario has the
// cause, the verdict has no point, and no evidence is of that run.
const EARLY = 'Step 1: action 1 (click text=Delayed order) failed: no element.';
const RETURNED = { number: 13, run: 'run-verify-2', at: '2026-11-22T12:00:00Z' };
const [BEFORE, AFTER] = ['2026-11-22T10:00:00Z', '2026-11-22T14:00:00Z'];
const VERSIONS = ['text=Delayed order', 'text=Delayed order reply']
  .map((target) => JSON.stringify(scriptTwo(target)));
const SCRIPTED = [done('script:scenario-2', VERSIONS[0]), done('script:scenario-2#2', VERSIONS[1])];
const replied = (id, kind = 'disputed') => ({ ...done(`fix:${id}`, ''), kind: 'fix',
  script_sha256: undefined, reply: { kind, reason: 'The list has the reply under its month.' } });
const early = (more) => answering({ versions: VERSIONS.slice(0, 1), rows: SCRIPTED.slice(0, 1),
  findings: [verified('f9', 'scenario', 'scenario-2', EARLY)], returned: RETURNED,
  times: [BEFORE, AFTER], wrote: 'run-verify-1', ...more });
const given = (root, id, version, scenario = 'scenario-2') => [
  `Give the developer of ${id} the cause of the failed demo of ${scenario}.`, `  Cause: ${EARLY}`,
  `  Script: ${path.join(root, 'demo-script', scenario, `v${version}`, `${scenario}.json`)}`];
const CORRECTED = 'Start no developer for f9: the script of scenario-2 was corrected.';

test('demo check: a scenario that failed before the first session goes to the developer, whatever evidence is left', () => {
  // Catches: old evidence that takes the failure from the developer, or gives them its cause.
  const none = early({});
  assert.deepEqual(none.lines.slice(0, 3), given(none.root, 'f9', 1));
  assert.match(none.lines[3], /^Load the skill /);
  // The script of the old evidence was corrected, with no new commit, and failed again.
  const script = early({ versions: VERSIONS, rows: SCRIPTED, times: [BEFORE, BEFORE], data: FAILED });
  assert.deepEqual(script.lines.slice(0, 3), given(script.root, 'f9', 2));
  assert.match(script.lines[3], /^Load the skill /);
  const product = early({ data: { ...FAILED, class: 'product' } });
  assert.deepEqual(product.lines.slice(0, 3), given(product.root, 'f9', 1));
  assert.match(product.lines[3], /^Load the skill /);
});

test('demo check: a scenario that failed before the first session and that the developer disputed', () => {
  // Catches: a dispute that nobody answers, as no evidence has the class product.
  const rows = [SCRIPTED[0], replied('f9')];
  for (const data of [undefined, { ...FAILED, class: 'product' }]) {
    const { lines, root } = early({ rows, data });
    assert.deepEqual(lines.slice(0, 5), [
      'Fix the actions of scenario-2: the developer found the app right.',
      '  Reason: The list has the reply under its month.', ...given(root, 'f9', 1).slice(1),
      'Write scenario-2 again as the step script:scenario-2#2, then run demo check scenario-2.']);
  }
  const corrected = { versions: VERSIONS, rows: [...rows, SCRIPTED[1]] };
  assert.equal(early(corrected).lines[0], CORRECTED);
  // The corrected script failed with the same cause: qory repeats the finding under its id, and
  // the developer looks again. Their next dispute asks for the next correction.
  const twice = { ...corrected, times: [BEFORE, BEFORE] };
  const again = early(twice);
  assert.deepEqual(again.lines.slice(0, 3), given(again.root, 'f9', 2));
  assert.match(early({ ...twice, rows: [...twice.rows, replied('f9')] }).lines.join('\n'),
    /^Fix the actions of scenario-2: [^]*\nWrite scenario-2 again as the step script:scenario-2#3,/);
  // With another cause, qory raises a new finding, which has no reply.
  const other = early({ ...twice, findings: [verified('f11', 'scenario', 'scenario-2', EARLY)] });
  assert.deepEqual(other.lines.slice(0, 3), given(other.root, 'f11', 2));
});

test('demo check: an answered finding waits for Verify, and one with no answer is repaired', () => {
  // The scenario failed, Build repaired it, it passed, and another check returned the work item.
  const answered = (value, problem = EARLY) => ({
    findings: [{ ...verified('f9', 'scenario', 'scenario-2', problem), answered: value }] });
  const none = (more) => {
    const { lines } = early(more);
    assert.doesNotMatch(lines.join('\n'), /f9|Fix the actions/);
    assert.match(lines[0], /^Load the skill /);
  };
  none({ ...answered(true), rows: [SCRIPTED[0], replied('f9', 'fixed')] });
  // As a dispute, with the correction of the script from before that return.
  const corrected = { versions: VERSIONS, rows: [SCRIPTED[0], replied('f9'), SCRIPTED[1]],
    times: [BEFORE, BEFORE] };
  none({ ...answered(true), ...corrected });
  // The reviewer refused the demo of a script that passed, with evidence of that run.
  const product = { ...FAILED, class: 'product' };
  none({ ...answered(true, MEMBER_LINE), data: product, rows: [SCRIPTED[0], replied('f9', 'fixed')] });
  // A repeat, or a reply that was never posted: one repair, also after a return with points.
  for (const returned of [RETURNED, { ...RETURNED, points: [pointOf('Another point.')] }]) {
    const { lines, root } = early({ ...answered(false), ...corrected, returned });
    assert.deepEqual(lines.slice(0, 3), given(root, 'f9', 2));
    assert.match(lines[3], /^Load the skill /);
  }
});

test('demo check: the author corrects the script of an answered dispute, once', () => {
  // Catches: a session that ended between the dispute, whose reply qory posted, and the author.
  const rows = [SCRIPTED[0], replied('f9')];
  const findings = [{ ...verified('f9', 'scenario', 'scenario-2', EARLY), answered: true }];
  for (const data of [undefined, { ...FAILED, class: 'product' }]) {
    const { lines } = early({ rows, findings, data });
    assert.equal(lines[0], 'Fix the actions of scenario-2: the developer found the app right.');
    assert.doesNotMatch(lines.join('\n'), /Give the developer/);
  }
  const after = early({ findings, versions: VERSIONS, rows: [...rows, SCRIPTED[1]] });
  assert.match(after.lines[0], /^Load the skill /);
  // In the session of the dispute, the file has the state from before it.
  const same = [{ ...findings[0], answered: false }];
  assert.match(early({ rows, findings: same }).lines[0], /^Fix the actions of scenario-2: /);
  assert.equal(early({ findings: same, versions: VERSIONS, rows: [...rows, SCRIPTED[1]] }).lines[0],
    CORRECTED);
});

test('demo check: a dispute after a repair whose reply was not posted leaves the script', () => {
  // Catches: a correction of a right script. The session of the repair ended before qory posted
  // its reply, so the finding is repaired again, and the developer finds the app right by then.
  const pass = (kind, time) => ({ ...replied('f9', kind), started_at: time });
  const findings = [{ ...verified('f9', 'scenario', 'scenario-2', EARLY), answered: false }];
  const first = (time) => early({ findings,
    rows: [SCRIPTED[0], pass('fixed', time), pass('disputed', AFTER)] }).lines;
  assert.doesNotMatch(first('2026-11-22T13:00:00Z').join('\n'), /Fix the actions/);
  // A repair from before the return did not hold, so the dispute counts.
  assert.equal(first(BEFORE)[0],
    'Fix the actions of scenario-2: the developer found the app right.');
});

test('demo check: two failed scenarios and a failed check, one of them disputed', () => {
  const one = JSON.stringify({ ...scriptTwo('text=Delayed order'), scenario: 'scenario-1',
    title: 'Read the new hours', intro: 'Support is now open longer. The saved reply for ' +
      'delayed orders shows the new hours.', steps: [
      ['Open the saved reply for delayed orders.',
        'The reply lists the support hours as 8:00 to 20:00.'],
      ['Read the sentence after the hours.',
        'The hours apply every day, on weekends and public holidays too.']].map(
      ([title, expected], at) => ({ step: at + 1, title, expected,
        actions: [{ do: 'click', target: 'text=Delayed order' }] })) });
  const findings = [verified('f9', 'scenario', 'scenario-2', EARLY),
    verified('f10', 'scenario', 'scenario-1', EARLY),
    verified('f12', 'criterion', 'ac-3', 'A check of AC-3 failed with exit status 1.'),
    verified('f13', 'check', 'locked-check-ac-3-1', 'Locked check ac-3-1 failed.')];
  const rows = [done('script:scenario-1', one), SCRIPTED[0], replied('f9')];
  const { lines, root } = early({ first: one, findings, rows });
  assert.match(lines[0], /^Fix the actions of scenario-2: /);
  assert.deepEqual(lines.slice(5, 8), given(root, 'f10', 1, 'scenario-1'));
  const after = early({ first: one, findings, versions: VERSIONS, rows: [...rows, SCRIPTED[1]] });
  assert.deepEqual(after.lines.slice(0, 4), [...given(after.root, 'f10', 1, 'scenario-1'),
    CORRECTED]);
  // The findings of the check get no line, so a developer starts for each.
  assert.doesNotMatch([...lines, ...after.lines].join('\n'), /f12|f13/);
});

test('demo check: a scenario that failed before the first session, and then in its review', () => {
  // Catches: the old cause for a developer, while the author corrects the script for the same
  // scenario. No verification closed the finding, as the review ended Verify.
  const returned = { ...RETURNED, points: [pointOf()] };
  const review = { returned, data: FAILED, wrote: RETURNED.run };
  assert.match(early(review).lines[0], /^Fix the actions of scenario-2: Verify found the script/);
  const corrected = early({ ...review, versions: VERSIONS, rows: SCRIPTED });
  assert.equal(corrected.lines[0],
    'Start no developer for f9, f13001: the script of scenario-2 was corrected.');
  // The review of another scenario failed, so this one passed its run: its finding gets no line.
  const other = { ...returned, points: [pointOf('The demo "Read the new hours" failed in step 1.')] };
  assert.match(early({ returned: other }).lines[0], /^Load the skill /);
});

// ---- the newest demo script that a check reads -----------------------------------------------

test('demo-evidence check: a leftover demo-script folder above the newest version in index.json decides nothing', () => {
  const here = checkout([script('scenario-1')]);
  const file = path.join(here.root, 'scenario-1.json');
  fs.writeFileSync(file, JSON.stringify(evidence('scenario-1', 'a'.repeat(40))));
  assert.equal(call(['check', 'demo-evidence', file], here.deps).status, 0);
  // An earlier pull left version 2, a script of two steps that index.json does not list.
  const left = path.join(here.root, 'demo-script', 'scenario-1', 'v2');
  fs.mkdirSync(left);
  fs.writeFileSync(path.join(left, 'scenario-1.json'), JSON.stringify(two('scenario-1')));
  const got = call(['check', 'demo-evidence', file], here.deps);
  assert.equal(got.status, 0, got.out);
  // Version 2 counts once index.json lists it, and then the one-step evidence is at fault.
  const index = JSON.parse(fs.readFileSync(path.join(here.root, 'index.json'), 'utf8'));
  index.artifacts[0] = artifact('demo-script', 'scenario-1', [1, 2]);
  fs.writeFileSync(path.join(here.root, 'index.json'), JSON.stringify(index));
  const counted = call(['check', 'demo-evidence', file], here.deps);
  assert.equal(counted.status, 0, counted.out);
  assert.match(counted.out, /Give scenario-1\.json 2 steps/);
});

test('demo-video check: the one film is demo.mp4 with its captions from the start', () => {
  const here = checkout([]);
  const folder = path.join(here.root, 'video');
  fs.mkdirSync(folder);
  const cue = 'WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nTwo parcels, one date\n';
  const check = (name, text) => {
    fs.writeFileSync(path.join(folder, `${name}.mp4`), 'x');
    fs.writeFileSync(path.join(folder, `${name}.vtt`), text);
    return call(['check', 'demo-video', path.join(folder, `${name}.mp4`),
      path.join(folder, `${name}.vtt`)], here.deps);
  };
  const good = check('demo', cue);
  assert.equal(good.status, 0, good.out);
  assert.match(good.out + good.err, /; 0 findings\.$/m);
  const late = check('demo', cue.replace('00:00:00.000', '00:00:01.000'));
  assert.match(late.out + late.err, /; 1 finding\.$/m);
  assert.doesNotMatch(check('scenario-1', cue).err, /; 0 findings\.$/m);
});

test('film record reads the lines that demo-reviewer writes', () => {
  const here = filmed();
  const text = ['What you read:', '- x', '', 'Step 1: passed',
    'Step 2: failed: The page shows no date.', 'Class: script', '', 'done', ''].join('\n');
  const file = path.join(here.dir, 'report.md');
  fs.writeFileSync(file, text);
  const done = call(['film', 'record', 'scenario-1', '--review', file, '--media', '1'], here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  assert.deepEqual([here.written().class, here.written().steps[1].finding],
    ['script', 'The page shows no date.']);
  // A report with no line "Cause:" is a whole report, and its evidence has no cause.
  assert.equal('cause' in here.written(), false);
  const cause = (...lines) => {
    fs.writeFileSync(file, text.replace('Class: script', ['Class: script', ...lines].join('\n')));
    const got = call(['film', 'record', 'scenario-1', '--review', file, '--media', '1'],
      here.deps);
    assert.equal(got.status, 0, got.out + got.err);
    assert.equal(here.pushed().status, 0, here.pushed().out);
    return here.written().cause;
  };
  assert.equal(cause('Cause: The click opens another order.'),
    'The click opens another order.');
  assert.equal(cause('**Cause:** One.', 'Cause: Two.'), 'One.');
  // Catches: a report refused for the length or the form of its cause.
  assert.equal(cause(`Cause: ${'x'.repeat(3000)}`), `${'x'.repeat(1997)}...`);
  assert.equal(cause('Cause:'), undefined);
  // A passed evidence has no cause.
  fs.writeFileSync(file, 'Step 1: passed\nStep 2: passed\nCause: none\ndone\n');
  assert.equal(call(['film', 'record', 'scenario-1', '--review', file, '--media', '1'],
    here.deps).status, 0);
  assert.equal('cause' in here.written(), false);
});

// ---- the build plan of a session with no plan --------------------------------------------------

// A runner for preflight that starts no browser and has no sign-in to replay.
const PREFLIGHT_RUNNER = path.join(tmp, 'preflight-runner.cjs');
fs.writeFileSync(PREFLIGHT_RUNNER, `const fs = require('fs');
const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
const result = { app: { started: true, ran: true, why: null }, signIns: [], runs: [],
  unfinished: null };
fs.writeFileSync(spec.resultFile, JSON.stringify(result) + '\\n', { flag: 'wx' });
`);

// inputsOf writes the inputs.json of a run whose start_artifacts is folder, and returns its path.
function inputsOf(here, folder) {
  const file = path.join(here.dir, 'inputs.json');
  fs.writeFileSync(file, JSON.stringify({ qory: { harness_extensions: {},
    start_commits: [{ path: here.dir, commit: committed(here.dir) }],
    start_artifacts: folder } }));
  return file;
}

test('preflight and film read the build plan of qory.start_artifacts, with no --artifacts', () => {
  const ffmpeg = sized(100);
  const here = checkout([script('scenario-1')]);
  here.deps.preflight = { ...here.deps.preflight, runner: FAKE_RUNNER, ffmpegs: [ffmpeg.file],
    filmLimit: MIB };
  // The snapshot has the approved version of the build plan only.
  const inputs = inputsOf(here, here.plan);
  const filmed = call(['film', 'scenario-1', '--inputs', inputs], here.deps);
  assert.equal(filmed.status, 0, filmed.out + filmed.err);
  const checked = call(['preflight', '--inputs', inputs], { ...here.deps,
    preflight: { ...here.deps.preflight, runner: PREFLIGHT_RUNNER } });
  assert.equal(checked.status, 0, checked.out + checked.err);
});

// steppedFilm runs film steps on scripts with the members of preflight, as qory runs the step
// film before a session, with no inputs.json, and returns the last line and the folder of the
// step results with what the step left.
function steppedFilm(here, scripts, preflight) {
  const inputs = next('inputs');
  for (const one of scripts) {
    const folder = path.join(inputs, 'demo-script', one.scenario, 'v1');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, `${one.scenario}.json`), JSON.stringify(one));
  }
  const output = next('output');
  fs.mkdirSync(output);
  const done = call(['film', 'steps'], { ...here.deps, env: { ...here.deps.env,
    QORY_APP_ADDRESS: 'http://127.0.0.1:9/', QORY_STEP_INPUTS: inputs, QORY_STEP_OUTPUT: output },
  preflight: { ...here.deps.preflight, ...preflight } });
  assert.equal(done.status, 0, done.out + done.err);
  const steps = next('steps');
  const step = path.join(steps, 'first', 'film');
  fs.mkdirSync(step, { recursive: true });
  fs.writeFileSync(path.join(step, 'result.json'), '{}');
  fs.copyFileSync(path.join(here.dir, '.qory', 'film-steps.json'), path.join(step, 'result'));
  return { last: (done.out + done.err).trim().split('\n').at(-1).replace(output, '<output>'),
    steps };
}

test('film steps counts only the demo scenarios with a film', () => {
  const scripts = [script('scenario-1'), script('scenario-2')];
  const here = checkout(scripts);
  const runner = `${next('runner')}.cjs`;
  // The run of scenario-2 fails in its step.
  fs.writeFileSync(runner, fs.readFileSync(FAKE_RUNNER, 'utf8').replace('const result =',
    "if (dir.endsWith('scenario-2')) Object.assign(run, { ok: false, step: 1, why: 'none' });" +
    '\nconst result ='));
  assert.equal(steppedFilm(here, scripts, { runner, ffmpegs: [sized(100).file] }).last,
    'Filmed 1 demo scenario in <output>.');
  assert.equal(steppedFilm(here, scripts, { runner, ffmpegs: [path.join(tmp, 'none')] }).last,
    'No demo scenario was filmed.');
});

test('a member reads which program to install, and a machine keeps its line', () => {
  // Catches: "Add ffmpeg to the dev container", which a member's computer does not have.
  const here = filmed();
  const none = { ...here.deps.preflight, runner: undefined, browsers: [path.join(tmp, 'none')],
    ffmpegs: [path.join(tmp, 'none')] };
  const noFfmpeg = { ...none, runner: FAKE_RUNNER };
  const shots = path.join(here.root, '.film', 'scenario-1');
  fs.mkdirSync(shots, { recursive: true });
  fs.writeFileSync(path.join(shots, 'shots.json'), '[]');
  fs.mkdirSync(path.join(here.root, '.demo'), { recursive: true });
  fs.writeFileSync(path.join(here.root, '.demo', 'scenario-1.json'),
    JSON.stringify(two('scenario-1')));
  const { steps } = steppedFilm(here, [two('scenario-1')], noFfmpeg);
  const home = next('home');
  const outbox = path.join(home, 'outbox');
  fs.mkdirSync(outbox, { recursive: true });
  const plugin = composed.runHome(home, { session: 2, start_artifacts: here.plan, outbox,
    start_commits: [{ path: here.dir, commit: here.head }], step_results: steps });
  const given = ['--inputs', path.join(home, 'inputs.json')];
  // run returns the first line of argv on a machine and in the session of a member. The two have
  // the same inputs.json, as an agent of a machine could write it, and only the wall differs.
  const run = (argv, preflight) => [true, false].map((walled) => {
    const done = call(argv, { ...here.deps, plugin, preflight, walled: () => walled });
    assert.equal(done.status, 3, done.out + done.err);
    return done.out.split('\n')[0];
  });
  const [FFMPEG, CHROME] = ['ffmpeg', 'Chrome'].map((program) => `Install ${program}, restart ` +
    'this program, then take the work item again: the film needs it.');
  const ADD_FFMPEG = 'Add ffmpeg to the dev container, then run film';
  const ADD_BROWSER = 'Add a browser to the dev container, then run preflight again.';
  assert.deepEqual(run(['film', 'scenario-1', ...given], noFfmpeg),
    [`${ADD_FFMPEG} again.`, FFMPEG]);
  assert.deepEqual(run(['film', 'frames', 'scenario-1'], noFfmpeg),
    [`${ADD_FFMPEG} frames again.`, FFMPEG]);
  assert.deepEqual(run(['film', 'result', 'scenario-1'], noFfmpeg),
    [`${ADD_FFMPEG} again.`, FFMPEG]);
  const noBrowser = { ...none, ffmpegs: [sized(100).file] };
  assert.deepEqual(run(['film', 'scenario-1', ...given], noBrowser), [ADD_BROWSER, CHROME]);
  assert.deepEqual(run(['demo', 'run', 'scenario-1', ...given], noBrowser), [ADD_BROWSER, CHROME]);
  // preflight returns the reason of fault.json and the points that the verb leaves.
  const file = (name) => path.join(here.root, name);
  const preflight = (walled, options) => {
    for (const name of ['fault.json', 'points.json']) fs.rmSync(file(name), { force: true });
    const done = call(['preflight', ...given], { ...here.deps, plugin, preflight: options,
      walled: () => walled });
    assert.equal(done.status, 1, done.out + done.err);
    const read = (name) => (fs.existsSync(file(name))
      ? JSON.parse(fs.readFileSync(file(name), 'utf8')) : null);
    return { out: done.out, fault: read('fault.json'), points: read('points.json') };
  };
  // Catches: a member who reads "a problem in Qory" for a program to install.
  const machine = preflight(true, noBrowser);
  assert.ok(machine.fault.reason.startsWith(`${NO_BROWSER.text} ${NO_BROWSER.fix} The app did `),
    machine.fault.reason);
  assert.equal(machine.points, null);
  const member = preflight(false, noBrowser);
  assert.equal(member.fault, null);
  assert.deepEqual(member.points[0], { text: CHROME, action: 'run_again' });
  assert.match(member.out, /^End the session with points\.json: /);
  assert.equal(call(['check', 'points', file('points.json')], here.deps).status, 0);
  // A browser that is there and fails is a fault on both, and no line says to install it.
  const typed = script('scenario-1');
  typed.setup.push({ do: 'type', target: '#password', variable: 'SHOP_PASSWORD' });
  fs.writeFileSync(path.join(here.root, '.demo', 'scenario-1.json'), JSON.stringify(typed));
  const runner = `${next('runner')}.cjs`;
  fs.writeFileSync(runner, `const fs = require('fs');
const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
fs.writeFileSync(spec.resultFile, JSON.stringify({ app: { started: true, ran: true, why: null },
  signIns: [{ ok: false, browser: true, why: 'the browser failed' }], part: 'the browser' }));
`);
  for (const walled of [true, false]) {
    const broken = preflight(walled, { ...noBrowser, runner });
    assert.equal(broken.fault.reason, `${NO_BROWSER.text} ${NO_BROWSER.fix}`);
    assert.equal(broken.points, null);
    assert.doesNotMatch(broken.out, /Install/);
  }
});

test('preflight and film on a snapshot with no build plan exit 3 with the cause that the build plan is missing', () => {
  const ffmpeg = sized(100);
  const here = checkout([script('scenario-1')]);
  here.deps.preflight = { ...here.deps.preflight, runner: FAKE_RUNNER, ffmpegs: [ffmpeg.file] };
  const empty = next('snapshot');
  fs.mkdirSync(empty);
  fs.writeFileSync(path.join(empty, 'index.json'), JSON.stringify({ artifacts: [] }));
  const inputs = inputsOf(here, empty);
  const checked = call(['preflight', '--inputs', inputs], here.deps);
  assert.equal(checked.status, 3, checked.out + checked.err);
  assert.match(checked.out, /^ {2}Cause: the build plan is missing\.$/m);
  const filmed = call(['film', 'scenario-1', '--inputs', inputs], here.deps);
  assert.equal(filmed.status, 3, filmed.out + filmed.err);
  assert.equal(ffmpeg.calls().length, 0);
});

test('film todo: with no approved demo scenarios it exits 3 and lists nothing to withdraw', () => {
  const here = checkout([]);
  committed(here.dir);
  const entries = [
    stored(here.root, 'demo-evidence', 'scenario-3', { 'scenario-3.json': '{}' }),
    stored(here.root, 'demo-video', 'scenario-3', { 'scenario-3.vtt': 'WEBVTT\n' }),
  ];
  fs.writeFileSync(path.join(here.root, 'index.json'), JSON.stringify({ artifacts: entries }));
  const done = call(['film', 'todo'], here.deps);
  assert.equal(done.status, 3, done.out + done.err);
  assert.equal(done.out.split('\n')[0], 'Pull the artifacts again.');
  assert.doesNotMatch(done.out, /To withdraw/);
});

test('film record: a step past the last and a missing report are refused', () => {
  const here = filmed();
  const past = call(['film', 'record', 'scenario-1', '--class', 'script', '--cause', 'x',
    '--step', '3'], here.deps);
  assert.equal(past.status, 1, past.out + past.err);
  assert.equal(past.out.split('\n')[0], 'Give --step a step of scenario-1.');
  assert.equal(fs.existsSync(path.join(here.root, 'scenario-1.json')), false);
  const missing = call(['film', 'record', 'scenario-1', '--review', path.join(here.dir, 'none.md'),
    '--media', '1'], here.deps);
  assert.equal(missing.status, 1, missing.out + missing.err);
  assert.match(missing.out.split('\n')[0], /^Save the report of demo-reviewer in a file/);
});

test('demo-evidence check: a version that index.json counts and the store lacks exits 3 with the pull line', () => {
  const here = checkout([script('scenario-1')]);
  const file = path.join(here.root, 'scenario-1.json');
  fs.writeFileSync(file, JSON.stringify(evidence('scenario-1', 'a'.repeat(40))));
  const index = JSON.parse(fs.readFileSync(path.join(here.root, 'index.json'), 'utf8'));
  index.artifacts[0] = artifact('demo-script', 'scenario-1', [1, 2]);
  fs.writeFileSync(path.join(here.root, 'index.json'), JSON.stringify(index));
  const got = call(['check', 'demo-evidence', file], here.deps);
  assert.equal(got.status, 3, got.out + got.err);
  assert.equal(got.out.split('\n')[0],
    'Run `qory artifact pull demo-script --version 2`, then check again.');
  assert.match(got.out, /demo-script version 2/);
});

test('film outside a run with an empty qory.start_artifacts reads the build plan of the session folder', () => {
  const ffmpeg = sized(100);
  const here = checkout([script('scenario-1')]);
  here.deps.preflight = { ...here.deps.preflight, runner: FAKE_RUNNER, ffmpegs: [ffmpeg.file],
    filmLimit: MIB };
  const inputs = inputsOf(here, '');
  // The session folder has no build plan: exit 3 with the cause.
  const none = call(['film', 'scenario-1', '--inputs', inputs], here.deps);
  assert.equal(none.status, 3, none.out + none.err);
  assert.match(none.out, /^ {2}Cause: the build plan is missing\.$/m);
  assert.equal(ffmpeg.calls().length, 0);
  // With a build plan in the session folder, the call is the call that has no --inputs.
  fs.cpSync(path.join(here.plan, 'build-plan'), path.join(here.root, 'build-plan'),
    { recursive: true });
  const index = JSON.parse(fs.readFileSync(path.join(here.root, 'index.json'), 'utf8'));
  index.artifacts.push(artifact('build-plan', 'main', [1]));
  fs.writeFileSync(path.join(here.root, 'index.json'), JSON.stringify(index));
  const done = call(['film', 'scenario-1', '--inputs', inputs], here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  assert.deepEqual(fs.readdirSync(path.join(here.root, '.film', 'scenario-1')).sort(),
    [...SHOTS.slice(0, 2), 'scenario-1.mp4',
    'scenario-1.vtt', 'shots.json']);
});

// The skill of the workflow.
const WORKFLOW = fs.readFileSync(path.join(MODULES,
  'software-factory/skills/workflow-record-demos/SKILL.md'), 'utf8');
// section returns the text of the section of the skill under the heading name, with each run
// of spaces and line ends as one space.
function section(name) {
  const part = WORKFLOW.split(/^## /m).find((one) => one.startsWith(`${name}\n`));
  assert.ok(part, name);
  return part.replace(/\s+/g, ' ');
}

test('the skill: a scenario that failed ends changes-requested with points, and no other end returns the work item', () => {
  // Verify's entry record-demos has a return key to Build, so changes-requested returns the
  // work item: for a failed scenario only, with the points that Build reads.
  const POINTS = '--points <folder>/points.json';
  const order = section('The order of the run');
  assert.ok(order.includes('When a call of the checks script is ' +
    'refused or exits with 2, and the second try that "Failures" of `running-a-workflow` lists ' +
    'does too, or when a call exits with 3 and no other rule here, stop the run as step 3 of ' +
    '"The review" lists, ' +
    'with the line of "Failures" for it.'));
  // Catches: a reviewer or a film before the results of all scripted runs are known.
  const runs = section('The scripted runs');
  const places = ['"Kind: outside"', 'An exit is 1, or an output has "Kind: setup"',
    'Go on with the reviews.'].map((text) => runs.indexOf(text));
  assert.ok(places[0] > 0 && places[0] < places[1] && places[1] < places[2], runs);
  assert.ok(runs.includes('start no reviewer, and do "The demos that failed" for each scenario'));
  const steps = ['Do "The scripted runs"', 'Do "The review" for each `<id>`',
    'artifact push demo-video', 'film record <id> --review <report> --media <number>',
    'Do "The end"'].map((text) => order.indexOf(text));
  assert.deepEqual([...steps].sort((a, b) => a - b), steps);
  assert.ok(steps[0] > 0, `${steps}`);
  assert.ok(order.includes('and start these agents side by side. Once all their reports are ' +
    'in, do "The demos that failed" for the scenarios with a failed step, if any.'));
  // The film is pushed once, for a run in which each scenario passed.
  assert.equal(WORKFLOW.match(/artifact push demo-video/g).length, 1);
  assert.doesNotMatch(WORKFLOW, /Needs film|pictures|--film/);
  // One return has the point of the setup fault and those of the failed steps.
  const failed = section('The demos that failed');
  assert.ok(failed.includes(`\`<qory> run verdict changes-requested ${POINTS}\``));
  assert.ok(failed.includes('after `check points`'));
  assert.equal(WORKFLOW.match(/run verdict changes-requested/g).length, 1);
  assert.ok(failed.includes('One for each scenario for which `film record` printed a line ' +
    '"Point: <text>": its `text` is `<text>`, unchanged.'));
  assert.ok(failed.includes('With "Kind: setup", the film point, once, for the first scenario'));
  // Catches: one point for two films with a wrong start state.
  assert.ok(failed.includes('For each review with the class `setup`, one with the `text`'));
  assert.ok(failed.includes('For the first setup fault, add'));
  // Without media: no failure has a film.
  assert.ok(failed.includes('After a review: `film record <id> --review <report>`.'));
  assert.doesNotMatch(failed, /--media/);
  assert.ok(failed.includes('`film record <id> --class product --cause "<cause>" --step <k>`'));
  assert.ok(failed.includes('When the first line starts with "Change the Action", the class is ' +
    '`script`.'));
  // The report has the lines that film record reads.
  const reviewer = fs.readFileSync(path.join(MODULES,
    'software-factory/agents/demo-reviewer.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(reviewer.includes('Step <N>: <passed, or failed: the finding>'));
  assert.ok(section('The review').includes('the lines "What the scenario shows:" unchanged'));
  const checking = fs.readFileSync(path.join(MODULES,
    'software-factory/skills/checking-demos/SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(checking.includes('`Shows <ac-N>: step <N>` for each criterion when each step ' +
    'passed'));
  assert.match(reviewer, / Shows <ac-N>: step <N> /);
  // Catches: one step of a criterion that no step shows whole, and a stand-in where another
  // step shows the criterion with the real system.
  assert.ok(checking.includes('the step whose frames show its words whole. With more than one, ' +
    'take the first that `stand_ins` does not list, or with none, the first. When no step ' +
    'shows them whole, name each step that shows a part that no step before it shows.'));
  assert.ok(checking.includes('A step whose frames show another screen than the one it needs ' +
    'is `failed`.'));
  // The member reads the finding, and the one who repairs the step reads the cause. Catches: an
  // action of the script in the text for the member.
  assert.ok(checking.includes('what the frame shows, in its words, and what the step expects, ' +
    'and nothing of the script or its actions.'));
  assert.ok(checking.includes('Write the cause of each `failed` step for the one who ' +
    'repairs it: what in the script, the app or its state makes the step fail. Name the action ' +
    'and the frames that show it.'));
  // Catches: a review that ends at the first failed step.
  assert.ok(checking.includes('Judge every step, also after a `failed` one. A step that fails ' +
    'only because an earlier step did has the finding "follows from step <N>" and no cause.'));
  // Catches: a defect of the product whose script is changed until the film passes.
  assert.ok(checking.includes('When two classes fit, pick `setup` before `product`, ' +
    '`product` before `script`.'));
  assert.match(fs.readFileSync(path.join(MODULES, 'software-factory/agents/demo-reviewer.md'),
    'utf8'), /\nClass: <[^\n]+>\nCause: step <N>: <why the step failed, for the one who repairs it>\n/);
  // The page at the start can still show the state of the step before.
  assert.ok(checking.includes('`start` counts only for what the result says shows before the ' +
    'first action.'));
  // A cause that no change to the repository repairs goes to a member, not to Build, when its
  // fix is a variable of the workspace; any other fix, such as a tool, is Qory's and stops the
  // run.
  const outside = section('An outside cause');
  assert.ok(outside.includes(`\`<qory> run verdict escalate ${POINTS}\``));
  assert.ok(outside.includes('starts with "Add AGENT_"'));
  // A program that a member installs is a point for the member, with the line of the script.
  assert.ok(outside.includes('When it starts with "Install", write one `run_again` point whose ' +
    '`text` is that line, with no `fix`.'));
  assert.ok(outside.includes('the fix is in Qory: write no point, and ' +
    'stop the run as "Failures" of `running-a-workflow` lists'));
  assert.doesNotMatch(outside, /changes-requested/);
  // Only a run in which each scenario passed, or with nothing to film, ends passed.
  const end = section('The end');
  assert.ok(end.includes('`<qory> run verdict passed` as the last command'));
  assert.doesNotMatch(end, /--points|changes-requested|escalate|failed/);
  assert.ok(order.includes('With "To film: none", go to "The end".'));
});

// countedName returns the name that step 1 of "The review" counts for the scenario id, as a
// session fills it in.
function countedName(id) {
  const [, name] = section('The review').match(/count the start with `([^`]+)` as `<name>`/);
  const filled = name.replaceAll('<id>', id);
  assert.doesNotMatch(filled, /[<>]/, `a session must guess a part of ${name}`);
  return filled;
}

test('the skill: each scenario has 2 starts of demo-reviewer, and end finds the agent', () => {
  // Catches: a name with a letter that a session took for the run's number, which gave every
  // scenario the same count, and a name in which end finds no agent.
  const root = next('starts');
  fs.mkdirSync(root);
  const home = next('home');
  composed.runHome(home, { run_id: 'run-1' });
  const deps = { artifacts: [root], spawn: pullsOf(root, viaSh),
    plugin: composed.pluginAt(home, composed.linkPlugin(next('plugin'))) };
  const start = (id) => call(['starts', 'run-1', countedName(id), '2'], deps);
  const ids = ['scenario-1', 'scenario-2', 'scenario-3', 'scenario-12'];
  assert.ok(section('The review').includes(`such as \`${countedName('scenario-2')}\``));
  for (const id of ids) assert.equal(start(id).status, 0, id);
  // The film of one scenario, then a third start.
  assert.equal(start('scenario-2').status, 0);
  assert.equal(start('scenario-2').status, 1);
  const reports = path.join(root, '.reports');
  const { counts } = JSON.parse(fs.readFileSync(path.join(reports, 'starts.json'), 'utf8'));
  assert.deepEqual(Object.values(counts['run-1']), [1, 2, 1, 1]);
  const missing = call(['end', `${root}/`], deps);
  assert.match(missing.out, /Write the report that demo-reviewer returned to its file/);
  fs.writeFileSync(path.join(reports, 'demo-reviewer-1.md'), 'Step 1: passed\n\ndone\n');
  assert.doesNotMatch(call(['end', `${root}/`], deps).out, /demo-reviewer/);
});

test('the skill: each review has a report file that no other review writes', () => {
  // Catches: reviews that start together and all get demo-reviewer-1.md, so that film record
  // reads the report of another scenario.
  const review = section('The review');
  const places = ['Do this step for every `<id>`, in the order of "To film", before the first ' +
    'start.', '`<report>` is `<folder>/.reports/demo-reviewer-<n>.md`, with another `<n>` for ' +
    'each start: the first gets the number after the agent\'s last report in this run, or 1, ' +
    'and each later start the next number.', '2. Start ', 'After each report, run `<skill ' +
    'folder>/checks.cjs report demo-reviewer <report>`'].map((text) => review.indexOf(text));
  assert.ok(places[0] >= 0, review);
  places.reduce((before, at) => {
    assert.ok(at > before, `${places}`);
    return at;
  });
});

test('the skill: film todo with no accepted version ends the run with nothing filmed, as no ' +
  'failure', () => {
  // Catches: every exit 3 of film todo sent to Failures, though its first line ends the run.
  assert.ok(section('The order of the run').includes('With 3 and a first line that starts ' +
    'with "End the run, and film nothing: ", film nothing, withdraw nothing, and go to "The ' +
    'end".'));
  // film todo exits 1 only when Node cannot load the checks script, which then cannot write
  // fault.json either: the session writes it to the outbox itself.
  assert.ok(section('The order of the run').includes('With 1, end the session with "The run ' +
    'stopped at the list of demos to film, because its format checks could not load.", after ' +
    'you write it as `{"reason": "<the line>", "module": "<qory.workflow.module of the input ' +
    'file>"}` to `fault.json` in the folder `qory.outbox` of the input file when that is an ' +
    'absolute path.'));
  // The line starts with the step that a person takes.
  assert.ok(section('The end').includes('"Accept the demo scenarios at their gate, or answer ' +
    'the open question about them. No demo scenario was filmed, because no version of them ' +
    'is accepted yet."'));
});

// TITLE is the one rule of the skill for <title>: the title of the newest demo script.
const TITLE = '`<title>` is the `title` in `<folder>/demo-script/<id>/v<V>/<id>.json`.';

// pointCheck returns a function that writes one run_again point with text and fix to the
// artifact folder of a checkout with the demo script one, and runs check points on it.
function pointCheck(one) {
  const here = checkout([one]);
  const file = path.join(here.root, 'points.json');
  return (text, fix) => {
    fs.writeFileSync(file, JSON.stringify([{ text, fix, action: 'run_again' }]));
    return call(['check', 'points', file], here.deps);
  };
}

test('the skill: <title> has one rule, the title of the newest demo script', () => {
  assert.ok(WORKFLOW.split(/^## /m)[0].replace(/\s+/g, ' ').includes(TITLE));
  assert.equal(WORKFLOW.match(/`title`/g).length, 1);
  assert.doesNotMatch(WORKFLOW, /title` of its/);
});

test('the skill: the points of a setup fault of film and of a review pass the check of points', () => {
  const setup = section('The demos that failed');
  const filmPoint = section('The film point');
  const FILM = 'The run could not film <id>, "<title>", because <the cause in plain words>.';
  const REVIEW = 'The demo of <id>, "<title>", failed in step <k> in the setup: <the finding ' +
    'in plain words>.';
  const FIX = 'Make the app start in the state that the demo scenario starts from.';
  const SIGN_IN = 'Check the sign-in against the app.';
  assert.ok(filmPoint.includes(`"${FILM}"`), FILM);
  for (const words of [REVIEW, FIX]) assert.ok(setup.includes(`"${words}"`), words);
  // The points as the skill states them, with the title of the demo script of scenario-1.
  const one = script('scenario-1');
  const check = pointCheck(one);
  const fill = (text, title, cause) => text.replace('<id>', 'scenario-1')
    .replace(', "<title>"', title).replace('<k>', '2')
    .replace(/<the (cause|finding) in plain words>/, cause);
  const film = (title) => fill(FILM, title, 'the sign-in did not finish');
  const review = (title) => fill(REVIEW, title, 'the list of orders was empty at the start');
  for (const [text, fix] of [[film(`, "${one.title}"`), SIGN_IN],
    [review(`, "${one.title}"`), FIX]]) {
    const checked = check(text, fix);
    assert.equal(checked.status, 0, checked.out + checked.err);
  }
});

test('the skill: a demo whose app ended during the checks goes back to Build with the cause', () => {
  // Catches: a stop of the run for an app that the change makes end.
  const here = checkout([script('scenario-1')]);
  committed(here.dir);
  const steps = next('steps');
  const film = path.join(steps, 'first', 'film');
  fs.mkdirSync(film, { recursive: true });
  const cause = 'Fix the app: it exited with 3 during the checks.';
  fs.writeFileSync(path.join(film, 'result.json'), JSON.stringify({ state: 'stopped',
    stop: cause }));
  fs.writeFileSync(path.join(steps, 'first', 'start.json'), JSON.stringify({ pass: 'first',
    result: 'started', cause: null, ended: { cause, exit: 3, signal: null,
      oom_killed: false } }));
  const home = next('home');
  const outbox = path.join(home, 'outbox');
  composed.runHome(home, { run_id: 'run-1', outbox, step_results: steps });
  const deps = { ...here.deps,
    plugin: composed.pluginAt(home, composed.linkPlugin(next('plugin'))) };
  // "The demos that failed", step 1: "Kind: setup" takes the first two lines.
  const shown = call(['film', 'result', 'scenario-1'], deps);
  assert.equal(shown.status, 3, shown.out + shown.err);
  const lines = shown.out.split('\n').map((line) => line.trim());
  assert.ok(lines.includes('Kind: setup'), shown.out);
  const recorded = call(['film', 'record', 'scenario-1', '--class', 'setup', '--cause',
    lines.slice(0, 2).join(' '), '--step', '1'], deps);
  assert.equal(recorded.status, 0, recorded.out + recorded.err);
  const evidence = JSON.parse(fs.readFileSync(path.join(here.root, 'scenario-1.json'), 'utf8'));
  assert.equal(evidence.class, 'setup');
  assert.ok(evidence.cause.startsWith(cause), evidence.cause);
  // "The film point": the first line of the output is the fix.
  const one = script('scenario-1');
  const checked = pointCheck(one)(`The run could not film scenario-1, "${one.title}", because ` +
    'the app stopped during the checks.', lines[0]);
  assert.equal(checked.status, 0, checked.out + checked.err);
  assert.equal(fs.existsSync(path.join(outbox, 'fault.json')), false);
});

test('the skill: a review that did not finish stops the run with its line and no verdict', () => {
  // Catches: a session that goes to "Points", whose changes-requested returns the work item.
  const LINE = 'The review of the demo of "<title>" did not finish: <the cause>.';
  const review = section('The review');
  assert.ok(review.includes('When `starts` exits with 1, start no reviewer for this `<id>`: its ' +
    'review did not finish, with "it was tried twice" as the cause.'));
  assert.ok(review.includes('A review whose report ends `blocked` did not finish.'));
  // Catches: a failed film that waits for one more Verify, because another review ended blocked.
  assert.ok(review.includes('When a review did not finish, wait for the other reports. With a ' +
    'failed step in one of them, do "The demos that failed". With none, stop the run with ' +
    `"${LINE}", for the first such scenario in the order of "To film": write it as the ` +
    '`reason` in `<folder>/fault.json`, and run `end`, as "To stop the run with a line" of ' +
    '`running-a-workflow` lists. Write no `points.json`, and run no verdict command.'));
  // Every other stop of the workflow ends the same way, and none reaches "The end".
  const stop = 'stop the run as step 3 of "The review" lists, with';
  const order = section('The order of the run');
  assert.ok(order.includes(`${stop} "No demo was filmed, because the run has no id."`));
  assert.ok(order.includes(`${stop} "The run could not withdraw the evidence of a removed demo ` +
    'scenario."'));
  assert.ok(order.includes('Do "The end", unless another section ended the run.'));
  assert.ok(section('The evidence').includes(`When it still exits with 1, ${stop} "The run ` +
    'could not record the demo of "<title>"."'));
  assert.doesNotMatch(WORKFLOW, /end\s+as\s+"Failures"/);
  // The session as the skill states it: the demo reviewer started and wrote no report.
  const here = checkout([script('scenario-1')]);
  const home = next('home');
  const outbox = path.join(home, 'outbox');
  composed.runHome(home, { run_id: 'run-1', outbox });
  const ran = [];
  const deps = { ...here.deps, plugin: composed.pluginAt(home, composed.linkPlugin(next('plugin'))),
    spawn: (command, args, options) => {
      ran.push(args.join(' '));
      return pullsOf(here.root, viaSh)(command, args, options);
    } };
  assert.equal(call(['starts', 'run-1', countedName('scenario-1'), '2'], deps).status, 0);
  const reason = LINE.replace('<title>', script('scenario-1').title)
    .replace('<the cause>', 'it was tried twice');
  fs.writeFileSync(path.join(here.root, 'fault.json'),
    JSON.stringify({ reason, module: 'software-factory' }));
  for (let at = 0; at < 2; at += 1) {
    const ended = call(['end', `${here.root}/`, '--inputs', path.join(home, 'inputs.json')], deps);
    assert.equal(ended.status, 0, ended.out + ended.err);
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(outbox, 'fault.json'), 'utf8')),
    { reason, module: 'software-factory' });
  assert.equal(fs.existsSync(path.join(here.root, 'points.json')), false);
  assert.ok(!ran.some((line) => line.startsWith('run verdict')), ran.join('\n'));
});

test('the skill: the point of an outside cause for film passes the check of points', () => {
  const outside = section('An outside cause');
  const TEXT = 'The run could not film <id>, "<title>", because <the cause in plain words>.';
  const FIXES = ['Add ffmpeg to the dev container.',
    'Add AGENT_<name> in Workspace settings > Secrets and variables > Variables.'];
  const filmPoint = section('The film point');
  for (const words of [TEXT, FIXES[0]]) assert.ok(filmPoint.includes(`"${words}"`), words);
  assert.ok(outside.includes('write the film point.'));
  assert.doesNotMatch(outside, /<ids>/);
  // The point as the skill states it: the id of the scenario and the title of its demo script.
  const one = script('scenario-1');
  const check = pointCheck(one);
  const filled = (title) => TEXT.replace('<id>', 'scenario-1').replace(', "<title>"', title)
    .replace('<the cause in plain words>', 'the dev container has no ffmpeg');
  for (const fix of [FIXES[0], FIXES[1].replace('<name>', 'SHOP_PASSWORD')]) {
    const checked = check(filled(`, "${one.title}"`), fix);
    assert.equal(checked.status, 0, checked.out + checked.err);
  }
});
