// The preflight: before the first demo of the app, it checks the parts of the dev container
// that a demo of the app needs. When a part whose fix is Qory's, a tool such as a browser, is
// missing and the run has an outbox folder, it writes fault.json with the fix of each missing
// part, so that the run stops as a fault of the factory (checks.cjs end). Otherwise, also when a
// member's computer lacks the tool, it writes a point run_again with its fix for each missing
// part, so that the session ends with escalate:
// 1. the tool of the demo surface, such as a browser, which its replay program looks for;
// 2. the app: the serve command of the build plan starts it, and a GET of the address of
//    the line "App address:" in the Summary of the plan returns a response;
// 3. the sign-in: each setup of the demo scripts that types a variable passes once in the
//    browser, with the values of the variables in the environment, loads no page of
//    another origin than the app's, sends no request to another host and port than the
//    app's, and opens no new window.
// With no serve command, it checks no app and no sign-in. The sign-in needs the browser and
// the app, so with either missing it checks no sign-in. The replay program of the demo
// surface of the stack, lib/preflight-run.cjs for browser-screens, runs the three parts. With
// no demo surface, it looks for a browser itself: the first of BROWSERS of lib/browser.cjs
// that exists, and that starts.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { NEW_WINDOW, OPEN_MS, findBrowser } = require('./browser.cjs');
const { IMAGES_MS, MARGIN_MS, PICTURE_MS, RUN_BUDGET_MS, START_MS, STOP_MS, SURE_PAGES,
  TOOL_CALL_MS } = require('./budget.cjs');
const git = require('./git.cjs');
const { ACTION_MS, SIGNED_IN_MS, signInSetups, variablesOf } = require('./replay.cjs');
const { credentialNames, shellCallMax } = require('./run-lists.cjs');
const { runKey } = require('./secrets.cjs');
const startOf = require('./start.cjs');

const RUNNER = path.join(__dirname, 'preflight-run.cjs');

// The time of a runner that only looks for the browser.
const TOOL_MS = 30000;
// maxMs returns the time of any other runner in the session of env. It is not the sum of the
// actions, because the time in which the app loads is not known before. The runner stops its
// replay at this limit, and the preflight stops the runner STOP_MS after it, so a call ends
// MARGIN_MS before TOOL_CALL_MS of lib/budget.cjs, 600 s, or before the cap of a shell call
// when that is shorter.
const maxMs = (env) => Math.max(Math.min(TOOL_CALL_MS, shellCallMax(env)) - MARGIN_MS -
  STOP_MS, 1);
// The most bytes of the result file of the runner: 35,000 frames take about 1.4 MB.
const MAX_RESULT = 64 * 1024 * 1024;

// The texts of the points. A text with a value of the run, such as the serve command, takes
// the words of its fallback when the value would break the rules of a point, as a value with
// a line break does.
const TEXTS = {
  browser: () => ({
    text: 'The dev container has no browser, so the run could not open the app.',
    fix: 'Add a browser to the dev container.',
  }),
  app: (command) => ({
    text: 'The app did not start in the dev container, so the run could not check the app.',
    fix: `Make ${command} start the app in the dev container.`,
  }),
  signIn: (names) => ({
    text: 'The run could not sign in to the app: the workspace has no AGENT_ variable with a ' +
      `value for ${names}.`,
    fix: 'Ask an owner or admin of your organisation to add each sign-in variable with the ' +
      'prefix AGENT_ in Workspace settings > Secrets and variables > Variables.',
  }),
  // A sign-in that fails with every variable set: a change to the app or its data repairs it.
  signInSetup: (names) => ({
    text: `The sign-in of the app failed with the values of ${names} set in the workspace's ` +
      'variables.',
    fix: 'Make the sign-in of the app work with the variables set.',
  }),
  // origin is NEW_WINDOW for a new window that sent no request to another origin.
  outside: ({ address, origin }) => ({
    text: origin === NEW_WINDOW ? `The app at ${address} opens a new window during sign-in, ` +
      'and the run closed it: a run uses one window.'
      : `The sign-in of the app at ${address} opens ${origin}, and the run may open only the ` +
      'app\'s pages.',
    fix: `Make the app's sign-in work in the dev container without leaving ${address}.`,
  }),
};
// The first line of the finding of each part: the step for the session, within 100
// characters, where the fix of a point may be longer. With fault.json, FAULT_FIRST takes the
// place of POINTS_FIRST, also in the first line of the result of a replay program.
const POINTS_FIRST = 'End the session with points.json:';
const FAULT_FIRST = 'End the session with fault.json:';
const FIRST = {
  browser: 'End the session with points.json: the dev container has no browser.',
  broken: 'End the session with points.json: the browser of the dev container failed.',
  app: 'End the session with points.json: the app did not start in the dev container.',
  signIn: 'End the session with points.json: the sign-in to the app failed.',
  signInSetup: 'End the session with points.json: the sign-in to the app failed.',
  outside: 'End the session with points.json: the sign-in opened a page outside the app.',
};
// The line that ends each finding, for the session to sort: a cause that no change to the
// repository repairs, "Kind: outside", or one that a change repairs, "Kind: setup". A sign-in
// that fails is a setup fault, except one that types a variable that the workspace lacks.
// missing is the tool of the demo surface that the machine lacks.
const KIND = { missing: 'outside', browser: 'outside', signIn: 'outside', signInSetup: 'setup',
  app: 'setup', outside: 'setup' };
// The kinds whose fix is Qory's, a tool of the dev container, such as a browser that is missing
// or failed: with an outbox folder, they stop the run with fault.json (ended). The fix of each
// other kind is a setting of the workspace or a change to the repository, so it stays a point.
const QORY_KINDS = new Set(['missing', 'browser']);
const FALLBACK = {
  app: 'the serve command of the build plan',
  signIn: 'the sign-in variables of the demo scripts',
  signInSetup: 'the sign-in variables of the demo scripts',
};

// The words that take the place of an origin that contains a typed value, such as
// http://<value>.localhost:8080, in a point and in a finding.
const HIDDEN = 'another origin';

// typedValues returns each value that setups type, the value of each variable in env and each
// text, with no empty one.
const typedValues = (setups, env) => [...new Set(setups.flatMap((setup) => [
  ...setup.names.map((name) => env[name]),
  ...setup.actions.filter((one) => one.do === 'type').map((one) => one.text)]))]
  .filter((one) => typeof one === 'string' && one);

// typedNames returns the names of the variables that a type action of scripts, the demo
// scripts, types, in a setup or in a step, each once.
const typedNames = (scripts) => [...new Set(scripts.flatMap((script) => [
  ...variablesOf(script.setup || []),
  ...(script.steps || []).flatMap((step) => variablesOf(step.actions || []))]))];

// hidden returns results with HIDDEN in place of each outside origin that contains one of
// values, in any case, and in place of that origin in the reason. NEW_WINDOW is no origin, so
// it stays, also when a value such as "window" is part of it.
function hidden(results, values) {
  const lower = values.map((one) => one.toLowerCase());
  return results.map((one) => {
    if (!one.outside || one.outside === NEW_WINDOW ||
      !lower.some((value) => one.outside.toLowerCase().includes(value))) {
      return one;
    }
    const why = typeof one.why === 'string' ? one.why.split(one.outside).join(HIDDEN) : one.why;
    return { ...one, outside: HIDDEN, why };
  });
}

// joined returns names as words: A, A and B, or A, B and C.
const joined = (names) => (names.length < 2 ? names.join('')
  : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

// The line of a fault of the input that states its cause, which the session copies into the
// line that ends the run: "The run stopped at the app check, because <cause>."
const cause = (words) => `Cause: ${words}.`;

// LACKS finds the line that a machine prints for a program that it lacks, such as "Add ffmpeg to
// the dev container, then run film again.", with the program as its group.
const LACKS = /^Add (?:an? )?(.+?) to the dev container(?:, then run .+ again)?\.$/m;

module.exports = (lib) => {
  const { Context, FAULT, Missing, Run, faultFile, isObject, lacks, parseJson, plural,
    pointCheck, readFile, schema, short, writeJson, MAX_POINTS } = lib;
  const branches = require('./branch-commits.cjs')(lib);
  const putBack = require('./put-back.cjs')(lib);

  // withCause returns what read returns. A Missing that read throws gets the line of the
  // cause words after its other lines.
  function withCause(words, read) {
    try {
      return read();
    } catch (error) {
      if (error instanceof Missing) error.more = [...(error.more || []), cause(words)];
      throw error;
    }
  }

  // forMember returns text, and in a session on the computer of a member, which has no dev
  // container, text with the line of LACKS in the words for the member. qory keeps the results of
  // its steps while the member's program runs, so the member restarts it.
  const forMember = (io, text) => (lib.memberRun(io) ? text.replace(LACKS, (line, program) =>
    `Install ${program === 'browser' ? 'Chrome' : program}, restart this program, then take the ` +
    'work item again: the film needs it.') : text);

  // passes reports whether point passes the check of a point.
  function passes(point) {
    const run = new Run(null);
    pointCheck(run, point, 1, new Set());
    return !run.findings.length;
  }

  // pointOf returns the point run_again of kind, filled with value, or with the fallback words
  // of kind when value breaks the rules of a point. A kind with no fallback words keeps value.
  function pointOf(kind, value) {
    const point = { ...TEXTS[kind](value), action: 'run_again' };
    if (value === undefined || !FALLBACK[kind] || passes(point)) {
      return { text: point.text, action: 'run_again', fix: point.fix };
    }
    const other = TEXTS[kind](FALLBACK[kind]);
    return { text: other.text, action: 'run_again', fix: other.fix };
  }

  // serveOf returns { command, url, cwd, files } of the serve row and the line "App address:" of
  // the build plan that the preflight reads, or null when the plan has no serve row with a command.
  // The plan comes from the folder of given.artifacts, or of qory.start_artifacts in the
  // inputs.json of given.inputs, else from the artifact folder of the session. In a run, whose
  // inputs.json in the harness home has qory.run_id, it comes from --inputs only, as startOnly
  // of lib/start.cjs reads it: the verbs that type a secret or start the app never read a build
  // plan that a member of the run wrote. On a demo surface whose address kind is none, url is
  // null: the replay program of the surface starts the app. Otherwise a serve row with a host
  // that the browser cannot take, or with no address, throws Missing with the cause. The stops
  // of serveStart come first. files is what stepFiles of lib/put-back.cjs returns for the plan.
  // shortcut: a surface whose address kind is pattern gets the url rule here, since no replay
  // program reads such an address yet; read the plain App address when one does.
  function serveOf(io, given, verb, workflow = 'Build') {
    const starts = startOf(lib);
    const start = serveStart(io, given, verb, workflow);
    const pinned = starts.planIo(io, given.artifacts, start);
    const plan = withCause('the build plan is missing', () => lib.readPlan(pinned));
    const row = lib.oneRow(plan.commands, 'serve');
    if (!row || !row.command) return null;
    const files = putBack.stepFiles(io, plan);
    if (lib.demoAddress(io.plugin, verb).kind === 'none') {
      return { command: row.command, url: null, cwd: git.top(Missing, io.cwd, io.env), files };
    }
    if (plan.badHost !== null && plan.badHost !== undefined) {
      throw new Missing('Set the App address host to letters, digits, . and -, then push the ' +
        'build plan.', [`The App address of version ${plan.version} is ` +
        `${short(plan.badHost, 80)}, whose host is not letters, digits, . and -, starting ` +
        'and ending with a letter or digit, with no .., or an IPv6 address in brackets.',
      'Cause: the App address of the build plan has a host other than letters, digits, . and ' +
        '-.']);
    }
    if (!plan.address) {
      throw new Missing('Add the line "App address: <url>" to ## Summary of the build plan, ' +
        'then push it.', [`Version ${plan.version} has a serve command, and no http or ` +
        'https address of the app.', 'Cause: the build plan has no App address.']);
    }
    return { command: row.command, url: plan.address, cwd: git.top(Missing, io.cwd, io.env),
      files };
  }

  // serveStart returns the start of given.inputs, as readStart of lib/start.cjs reads it, for
  // a verb that starts the serve command. serve runs a command of the checkout, so verb, the
  // verb of the call as its lines name it, such as demo run, exits 3 first in a review session,
  // whose inputs.json in the harness home or file of --inputs has the object
  // qory.review_session, and then off the base under the rule of lib/branch-commits.cjs.
  // workflow is the workflow that runs verb. fast, when set, is the whole message of that stop,
  // with no cause line, when the member track of the same file is the fast track
  // (TRACK_LISTS.track).
  function serveStart(io, given, verb, workflow = 'Build', fast = null) {
    const starts = startOf(lib);
    const line = (track) => (track === lib.TRACK_LISTS.track ? fast : null);
    const member = starts.reviewOf(io, verb);
    if (member) {
      throw starts.inReview(verb, member, false, workflow, line(starts.homeTrack(io, verb)));
    }
    const start = starts.readStart(io.cwd, given.inputs, io.env);
    if (start.review) throw starts.inReview(verb, start.review, true, workflow, line(start.track));
    branches.stopOff(io, verb);
    starts.startOnly(io, given.inputs, verb);
    return start;
  }

  // demoScripts returns the demo script of each scenario of the artifact folder root, in the
  // order of the scenarios: of each name scenario-<N> of demo-script in index.json that is not
  // withdrawn, the newest version that counts, as newest of lib/context.cjs reads a name that
  // index.json lists. A version folder that index.json does not list, such as one that an
  // earlier pull left, is not read, and neither is a name that index.json does not list. A
  // store that lacks the folder or the file of that version, and a script that is no JSON or
  // breaks its schema, throw Missing with the line of the cause.
  function demoScripts(root, io) {
    const context = new Context(root, 'check', io.home);
    if (!context.index) return [];
    const names = [...new Set(context.index.artifacts
      .filter((one) => isObject(one) && one.type === 'demo-script')
      .map((one) => one.name || 'main'))]
      .filter((name) => /^scenario-[1-9][0-9]?$/.test(name) &&
        !context.withdrawn('demo-script', name));
    names.sort((a, b) => Number(a.split('-')[1]) - Number(b.split('-')[1]));
    const scripts = [];
    for (const name of names) {
      const number = context.counted('demo-script', name);
      if (number === null) continue;
      const dir = path.join(root, 'demo-script', name, `v${number}`);
      const words = `demo-script ${name} version ${number}`;
      const file = path.join(dir, `${name}.json`);
      const text = withCause(`the run could not read version ${number} of a demo script`, () => {
        if (!fs.existsSync(dir)) throw lacks('demo-script', number);
        if (!fs.existsSync(file)) {
          throw new Missing(`Pull the artifacts again.\ndemo-script/${name}/v${number} has ` +
            `no ${name}.json.`);
        }
        return readFile(file, words);
      });
      scripts.push(withCause('a demo script breaks its format rules', () => {
        const data = parseJson(text, words, null);
        const found = lib.scriptErrors(io.plugin, data, `${name}.json`, 'preflight');
        if (found.length) {
          throw new Missing(`Push a demo script of ${name} that passes its check, then pull it.`,
            [`${words} breaks its schema: ${found[0].split('\n')[0]}`]);
        }
        return data;
      }));
    }
    return scripts;
  }

  // unfinished throws the Missing of a check of the app that did not finish, for the reason
  // why, one clause, with the line error of the runner when there is one. The session ends
  // the run then, with the line of the cause.
  function unfinished(why, error) {
    throw new Missing('End the run: the check of the app and the sign-in did not finish.',
      [...(error ? [`The runner wrote ${short(error, 200)}.`] : []),
        cause(`the browser check did not finish: ${why}`)]);
  }

  // resultOf returns the parsed result that the runner wrote to file, or null for a file that is
  // missing, no regular file, over MAX_RESULT bytes or no JSON.
  function resultOf(file) {
    try {
      if (!fs.lstatSync(file).isFile() || fs.lstatSync(file).size > MAX_RESULT) return null;
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return null;
    }
  }

  // stopped returns the Missing of a run of script, a demo script, that the limit stopped, for
  // limitMs, the limit of the runner: the fix, then the cause. The words say film for a film,
  // and pictures for the pictures of pages, whose script no session wrote. When the app was
  // loading for most of the time, loadingMs, the fix is for the app and not for the script,
  // and a film has the line Kind, for the session to sort.
  function stopped(script, kind, limitMs, loadingMs = 0) {
    if (kind === 'pages') {
      return new Missing('Open fewer pages, then run film pages again.\nThe pictures ran past ' +
        `their limit of ${Math.ceil(limitMs / 1000)} s.`);
    }
    const what = kind === 'film' ? 'film' : 'run';
    if (loadingMs > limitMs / 2) {
      const cause = `The ${what} ran past its limit of ${Math.ceil(limitMs / 1000)} s, and the ` +
        `app was loading for ${Math.round(loadingMs / 1000)} s of it.`;
      return what === 'film' ? new Missing('Make the app load faster.', [cause, 'Kind: setup'])
        : new Missing(`Make the app load faster, then run it again.\n${cause}`);
    }
    return new Missing(`Shorten the waits or the steps of ${script.scenario}.json, then ` +
      `${what === 'film' ? 'film it' : 'run it'} again.\nThe ${what} ran past its limit of ` +
      `${Math.ceil(limitMs / 1000)} s.`);
  }

  // waited runs program, the replay program of the demo surface, on spec and returns its
  // result. With past, a function that returns the Missing of a run that the limit stopped, a
  // stop throws that Missing. The program writes the result to a file next to the log of the
  // serve command, which waited removes on each exit, so that a long list of frames needs no
  // larger buffer. io.preflight.runner, which only a test sets, is another script. With files,
  // the files of serveOf, the tracked files that the app changes are put back (guard of
  // lib/put-back.cjs).
  function waited(io, spec, past, program, { folder = path.dirname(spec.serve.log), files } = {}) {
    const replayed = () => replayOnce(io, spec, past, program, folder);
    return files === undefined ? replayed()
      : putBack.guard(io, [{ top: spec.serve.cwd, name: '.', files }], replayed);
  }

  // replayOnce runs the program for waited, with its result file in folder.
  function replayOnce(io, spec, past, program, folder) {
    const limitMs = spec.limitMs + STOP_MS;
    const file = path.join(folder, `result-${process.pid}.json`);
    fs.rmSync(file, { force: true });
    const names = credentials(io);
    let ran;
    let result;
    try {
      ran = childProcess.spawnSync(process.execPath,
        [(io.preflight || {}).runner || program], {
          input: JSON.stringify({ ...spec, credentials: names, resultFile: file }),
          env: io.env, encoding: 'utf8',
          timeout: limitMs, killSignal: 'SIGTERM', maxBuffer: 1024 * 1024,
        });
      result = resultOf(file);
    } finally {
      fs.rmSync(file, { force: true });
    }
    if (result && isObject(result.app) && Array.isArray(result.signIns)) {
      if (result.unfinished && past) throw past(spec.limitMs, result.loadingMs);
      if (result.unfinished) unfinished(result.unfinished);
      return result;
    }
    if (past && ran.error && ran.error.code === 'ETIMEDOUT') throw past(spec.limitMs);
    const error = String(ran.stderr || '').split('\n').find((one) => /^\w*Error\b/.test(one));
    unfinished(ran.error && ran.error.code === 'ETIMEDOUT'
      ? `the runner ran past its limit of ${limitMs / 1000} s`
      : ran.error ? `the runner could not start: ${ran.error.code || ran.error.message}`
        : ran.signal ? `the runner ended on ${ran.signal}` : `the runner exited with ${ran.status}`,
    error);
    return null;
  }

  // appStarted starts the app of serve, { command, url, cwd, log }, for the checks of verb,
  // such as run locked, as the preflight starts it, within limitMs, and returns a function
  // that stops it. The runner, with hold, keeps the app running until that function sends it
  // SIGUSR2, or until this process ends. When url already returns a response, the app there
  // is used, and the function stops nothing. An app that does not start throws Missing with
  // the cause, after the runner stopped its command. io.preflight.runner, which only a test
  // sets, is another script.
  function appStarted(io, serve, limitMs, verb) {
    const file = path.join(path.dirname(serve.log), `app-${process.pid}.json`);
    const stopped = `${file}.stopped`;
    const input = `${file}.spec`;
    for (const one of [file, stopped, input, `${file}.part`, `${stopped}.part`]) {
      fs.rmSync(one, { force: true });
    }
    writeJson(input, { serve, startMs: limitMs, hold: true, resultFile: file,
      credentials: credentials(io), proc: (io.preflight || {}).proc });
    const fd = fs.openSync(input, 'r');
    let child;
    try {
      child = childProcess.spawn(process.execPath, [(io.preflight || {}).runner || RUNNER],
        { env: io.env, stdio: [fd, 'ignore', 'ignore'] });
    } finally {
      fs.closeSync(fd);
      fs.rmSync(input, { force: true });
    }
    // read waits up to ms for name, a file of the runner, and returns its result.
    const read = (name, ms) => {
      const until = Date.now() + ms;
      while (!fs.existsSync(name) && Date.now() < until) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
      }
      return resultOf(name);
    };
    const end = (signal) => {
      try {
        process.kill(child.pid, signal);
      } catch {
        // The runner has ended.
      }
      read(stopped, STOP_MS);
      for (const one of [file, stopped, `${file}.part`, `${stopped}.part`]) {
        fs.rmSync(one, { force: true });
      }
    };
    const result = read(file, limitMs + STOP_MS);
    if (!result || !isObject(result.app)) {
      end('SIGTERM');
      throw new Missing('Report a qory bug at github.com/qoryai/qory/issues: the app\'s start ' +
        `gave no result within ${Math.ceil((limitMs + STOP_MS) / 1000)} s.`);
    }
    if (!result.app.started && result.app.ran) {
      end('SIGUSR2');
      throw new Missing(`Make the app start with the serve command, then ${verb} again.`,
        [`The app did not start at ${serve.url}: ${result.app.why}.`,
          `Its output is in ${serve.log}.`]);
    }
    if (!result.app.started) {
      end('SIGUSR2');
      return () => {};
    }
    return () => end('SIGUSR2');
  }

  // savePoints writes points to points.json of root, after each point of a points.json there
  // whose text differs from theirs, at most MAX_POINTS in all. check points judges the points
  // that it keeps, an answer point with its open question too.
  function savePoints(root, points) {
    const file = path.join(root, 'points.json');
    let kept = [];
    try {
      const list = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(list)) {
        kept = list.filter((one) => one && typeof one === 'object' &&
          !points.some((point) => point.text === one.text));
      }
    } catch {
      // No points.json, or one that cannot be read: the new points take its place.
    }
    const unique = points.filter((one, at) => points.findIndex((other) =>
      other.text === one.text) === at);
    writeJson(file, [...kept, ...unique].slice(-MAX_POINTS));
    // The texts of every call that wrote points, so that a later call that passes removes
    // those and no other.
    let before = [];
    try {
      before = JSON.parse(fs.readFileSync(writtenFile(root), 'utf8'));
    } catch {
      // No list yet, or one that cannot be read: this call's texts start it.
    }
    fs.mkdirSync(path.dirname(writtenFile(root)), { recursive: true });
    writeJson(writtenFile(root), [...new Set([...(Array.isArray(before) ? before : []),
      ...unique.map((one) => one.text)])]);
  }

  // saveFault writes reason to fault.json of root, with module software-factory, the module of
  // this code, in place of any file there, and adds it to the list of writtenFile, so that a
  // later call that passes removes that file.
  function saveFault(root, reason) {
    writeJson(path.join(root, FAULT), { reason, module: 'software-factory' });
    let before = [];
    try {
      before = JSON.parse(fs.readFileSync(writtenFile(root), 'utf8'));
    } catch {
      // No list yet, or one that cannot be read: this reason starts it.
    }
    fs.mkdirSync(path.dirname(writtenFile(root)), { recursive: true });
    writeJson(writtenFile(root), [...new Set([...(Array.isArray(before) ? before : []), reason])]);
  }

  // writtenFile returns the path of the file that lists the texts of the points that preflight
  // wrote to points.json of root, and the reasons that it wrote to fault.json of root.
  const writtenFile = (root) => path.join(root, '.reports', 'preflight', 'points-written.json');

  // clearPoints removes from points.json of root the points that an earlier preflight wrote,
  // and the file when no point is left, and fault.json of root when an earlier preflight wrote
  // its reason: a retry that passes leaves no point or fault.json of the fault that it
  // repaired, so that no later end of the session reads a stale one. A point or fault.json
  // that another step wrote stays.
  function clearPoints(root) {
    const file = path.join(root, 'points.json');
    let written;
    try {
      written = JSON.parse(fs.readFileSync(writtenFile(root), 'utf8'));
    } catch {
      return;
    }
    if (!Array.isArray(written)) return;
    const fault = path.join(root, FAULT);
    try {
      if (written.includes(JSON.parse(fs.readFileSync(fault, 'utf8')).reason)) fs.rmSync(fault);
    } catch {
      // No fault.json, or one that cannot be read: it stays as it is.
    }
    let list;
    try {
      list = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return;
    }
    if (!Array.isArray(list)) return;
    const left = list.filter((one) => !(one && written.includes(one.text)));
    if (left.length) writeJson(file, left);
    else fs.rmSync(file, { force: true });
    fs.rmSync(writtenFile(root), { force: true });
  }

  // moduleFolders returns the folders of the modules beside the plugin folder of io, as the
  // registry reads them, when the plugin folder is a module of the harness home, else the
  // plugin folder alone.
  const moduleFolders = (io) => (path.basename(path.dirname(io.plugin)) === 'modules'
    ? lib.pluginFolders(io.plugin) : [io.plugin]);

  // listOf returns the names of got, a result of lib/run-lists.cjs, or throws the Missing of
  // its problem, a list that is no list of names and prefixes.
  function listOf(got) {
    if (got.problem) throw new Missing(got.problem[0], got.problem.slice(1));
    return got.names;
  }

  // credentials returns the names of the variables of the run's credentials, as
  // credentialNames of lib/run-lists.cjs returns them for io, with the harness home that
  // pluginHome finds from the plugin folder, or throws the Missing of a list that is no list
  // of names and prefixes.
  const credentials = (io) => listOf(credentialNames(io.env,
    io.plugin ? moduleFolders(io) : [], lib.pluginHome, io.plugin || null));

  // keyOfQory throws the Missing of a name of typed, the variables that demo scripts type,
  // that is a variable of the run's credentials, names, such as one of qory, of an agent or of
  // a code forge, as runKey of lib/secrets.cjs finds it: the runner passes it no such
  // variable. fix is the first line of the Missing, and line returns its next line for the
  // name.
  function keyOfQory(typed, names, fix, line) {
    const name = typed.find((one) => runKey(one, names));
    if (!name) return;
    throw new Missing(fix, [line(name)]);
  }

  // signInFound returns what the results of the sign-ins of setups found: the browser failed,
  // a page of another origin loaded, or a sign-in failed.
  function signInFound(setups, results) {
    const found = [];
    const of = (test) => setups.filter((setup, at) => test(results[at]));
    const whyOf = (some) => `The sign-in of ${joined(some.flatMap((one) => one.scenarios))} ` +
      `failed: ${[...new Set(some.map((setup) => results[setups.indexOf(setup)].why))]
        .join('; ')}.`;
    const broken = of((one) => one.browser);
    if (broken.length) found.push({ kind: 'browser', part: 'the browser', first: FIRST.broken,
      why: whyOf(broken) });
    const origins = [...new Set(setups.map((setup, at) => results[at])
      .filter((one) => !one.browser && one.outside).map((one) => one.outside))];
    for (const origin of origins) {
      found.push({ kind: 'outside', part: 'the sign-in', value: { origin },
        why: whyOf(of((one) => !one.browser && one.outside === origin)) });
    }
    const failed = of((one) => !one.ok && !one.browser && !one.outside);
    const lacking = failed.filter((setup) => results[setups.indexOf(setup)].variable);
    const wrong = failed.filter((setup) => !lacking.includes(setup));
    for (const [some, lack] of [[lacking, true], [wrong, false]]) {
      if (!some.length) continue;
      found.push({ kind: lack ? 'signIn' : 'signInSetup', part: 'the sign-in',
        value: joined([...new Set(some.flatMap((setup) => setup.names))]),
        why: whyOf(some) });
    }
    return found;
  }

  // toolCheck starts replay, the replay program of the demo surface, with no serve: it only
  // looks for the tool of the surface, such as a browser, and starts no app. It returns
  // { part, missing } of its result. The result file is in a new temporary folder, so the
  // call writes nothing in the artifact folder.
  function toolCheck(io, replay) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'qory-tool-'));
    try {
      const result = waited(io, { serve: null, browsers: (io.preflight || {}).browsers,
        setups: [], limitMs: TOOL_MS }, null, replay, { folder });
      return { part: result.part, missing: result.missing || null };
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  }

  // missingOf returns the found part of missing, the result of a replay program for a machine
  // that lacks the tool of the surface, with the point run_again that it gives.
  const missingOf = ({ part, first, why, text, fix }) =>
    ({ kind: 'missing', part, first, why, point: { text, action: 'run_again', fix } });

  // preflight checks the parts and returns { status, findings, last, points }. root is the
  // artifact folder of the session, which gets fault.json or points.json and the log of the
  // serve command. inputs is the path of the inputs file of the run, or undefined.
  // serve is null, or { command, url, cwd } of the build plan. scripts are the demo scripts.
  // replay is null, or the replay program of the demo surface. With no serve, it checks only
  // the tool of the surface, with toolCheck, or with no replay, the browser.
  // io.preflight may set browsers, the paths and names to look for, the times startMs,
  // actionMs, signedInMs, openMs, imagesMs, browserMs and maxMs, the most for the runner, and
  // proc, the folder of the process table for the runner.
  function preflight(io, root, { serve, scripts, replay, inputs }) {
    if (!serve) {
      const none = ', and no app or sign-in: the build plan has no serve command';
      if (!replay) {
        const browser = findBrowser(io.env, (io.preflight || {}).browsers);
        return ended(io, root, inputs, ['the browser'], browser ? [] : [{ kind: 'browser',
          part: 'the browser', why: 'No browser such as /usr/bin/chromium exists on this ' +
            'machine.' }], none);
      }
      const tool = toolCheck(io, replay);
      return ended(io, root, inputs, [tool.part],
        tool.missing ? [missingOf(tool.missing)] : [], none);
    }
    const options = io.preflight || {};
    const setups = signInSetups(scripts);
    keyOfQory(setups.flatMap((setup) => setup.names), credentials(io),
      'Remove the key from the demo scripts, then run preflight again.',
      (name) => `A setup types ${name}, which is a secret of this run.`);
    const found = [];
    const did = [];
    const log = path.join(root, '.reports', 'preflight', 'serve.log');
    fs.mkdirSync(path.dirname(log), { recursive: true });
    const startMs = options.startMs || START_MS;
    const actionMs = options.actionMs || ACTION_MS;
    const signedInMs = options.signedInMs || SIGNED_IN_MS;
    const result = waited(io, {
      serve: { command: serve.command, url: serve.url, cwd: serve.cwd, log },
      browsers: options.browsers, setups: setups.map(({ actions, names }) => ({ actions, names })),
      typed: typedNames(scripts),
      startMs, actionMs, signedInMs, openMs: options.openMs,
      limitMs: options.maxMs || maxMs(io.env), browserMs: options.browserMs, proc: options.proc,
    }, null, replay, { files: serve.files });
    if (result.part) did.push(result.part);
    if (result.missing) found.push(missingOf(result.missing));
    did.push('the app');
    if (!result.app.started) {
      found.push({ kind: 'app', part: 'the app', value: serve.command, why: `${result.app.why}.` +
        `${result.app.ran ? ` The output of the command is in ${log}.` : ''}` });
    } else if (!result.missing && setups.length) {
      did.push('the sign-in');
      const results = hidden(result.signIns, typedValues(setups, io.env));
      found.push(...signInFound(setups, results).map((one) => (one.kind === 'outside'
        ? { ...one, value: { address: serve.url, origin: one.value.origin } } : one)));
    }
    return ended(io, root, inputs, did, found, !setups.length
      ? ', and no sign-in: no demo script types a variable in its setup' : '');
  }

  // ended returns the result of preflight for did, the parts that it checked, and found, what
  // it found missing: with nothing found, it clears points.json and fault.json, and its last
  // line ends with passed. A part of QORY_KINDS is a fault of the factory, not a decision for
  // a member: when one is found and the inputs file at inputs gives an outbox folder, it writes
  // fault.json with the text and fix of the point of each found part as its reason, also of a
  // part of another kind, since the fault stops the run. Else it writes a point for each. A
  // program that the computer of a member lacks is no such fault: the member installs it, and its
  // point is only the line of forMember. A browser that is there and failed stays a fault.
  function ended(io, root, inputs, did, found, passed) {
    const checked = `Checked ${joined(did)}`;
    if (!found.length) {
      clearPoints(root);
      return { status: 0, findings: [], points: [], last: `${checked}: each part is there` +
        `${passed}.` };
    }
    const points = found.map((one) => {
      const point = one.point || pointOf(one.kind, one.value);
      const line = one.first === FIRST.broken ? point.fix : forMember(io, point.fix);
      return line === point.fix ? point : { text: line, action: 'run_again' };
    });
    const stop = found.some((one, at) => QORY_KINDS.has(one.kind) && points[at].fix) &&
      Boolean(faultFile(inputs));
    if (stop) saveFault(root, points.map(({ text, fix }) => (fix ? `${text} ${fix}` : text))
      .join(' '));
    else savePoints(root, points);
    const first = (one) => {
      const line = one.first || FIRST[one.kind];
      return stop && line.startsWith(POINTS_FIRST)
        ? `${FAULT_FIRST}${line.slice(POINTS_FIRST.length)}` : line;
    };
    const findings = found.map((one, at) => `${first(one)}\n${one.why}\n` +
      `The fix${stop ? '' : ' of its point'}: ${points[at].fix || points[at].text}\n` +
      `Kind: ${KIND[one.kind]}`);
    // With fault.json, the last line is the line that ends the session, as the line of a stop
    // of running-checks/SKILL.md: "The run stopped at the app check, because <cause>.", with
    // the cause of each part from its first line, joined with "and".
    if (stop) {
      const causes = [...new Set(found.map((one) => (one.first || FIRST[one.kind])
        .replace(/^End the session with [a-z]+\.json: /, '').replace(/\.$/, '')))];
      return { status: 1, findings, points, last: 'The run stopped at the app check, because ' +
        `${joined(causes)}.` };
    }
    const parts = new Set(found.map((one) => one.part)).size;
    return { status: 1, findings, points, last: `${checked}: ${parts} of ` +
      `${plural(did.length, 'part')} ${parts === 1 ? 'is' : 'are'} missing, and ` +
      'points.json has a point run_again for each.' };
  }

  // typedKey throws, for script, a demo script, the Missing of a variable of the run's
  // credentials that it types: its first line is keyFix, the fix of the caller, and its cause
  // names the setup or the demo script that types it. It reads only the script and the lists
  // of the run, so a verb runs it before it looks for ffmpeg or a browser: a key in a script
  // then stops on every machine.
  function typedKey(io, script, keyFix) {
    // The line names a setup for a variable that the setup types, else the demo script.
    const inSetup = new Set(variablesOf(script.setup || []));
    keyOfQory(typedNames([script]), credentials(io), keyFix, (name) =>
      `${inSetup.has(name) ? 'A setup' : 'A demo script'} types ${name}, which is a secret of ` +
      'this run.');
  }

  // runScript runs script, a demo script, once with video off through replay, the replay
  // program of the demo surface: it starts the app of serve, { command, url, cwd }, replays the
  // setup as a sign-in, then each step. It returns { missing } when the machine lacks the tool
  // of the surface, as the program has it, else { app, run, runs, log }: run is
  // { ok, step, why, outside } as lib/preflight-run.cjs has it, with no variable's value in it, or
  // null when the runner returned none. The pictures of SURE_PAGES pages share IMAGES_MS for
  // their images to load, and each page has OPEN_MS to open.
  // With capture, { kind, dir, widths } of lib/capture.cjs, the runner stores what that
  // file lists in dir, and run has capture, what it returns, besides. dry is true for demo run,
  // whose frames are no film: its lines say run, and it puts files back. A script that types a
  // variable of the run's credentials throws, before the app starts, the Missing of typedKey.
  // A call without keyFix is a fault of the code, and throws an Error. A film puts no file
  // back: it runs outside the session, on a checkout that nobody commits. film pages puts back
  // each file, a new one too (verbs/film.cjs).
  // files, of film pages, is the pages that a file opens, each { actions, dir, widths }: each gets
  // a run of its own after that of script, whose steps may then be none, and with it a new page
  // of the browser. runs has the result of each run, and run the first of them.
  function runScript(io, root, { serve, script, capture, dry = false, keyFix, replay,
    files = [] }) {
    if (typeof keyFix !== 'string' || !keyFix) throw new Error('runScript needs keyFix');
    typedKey(io, script, keyFix);
    const options = io.preflight || {};
    const log = path.join(root, '.reports', 'preflight', 'serve.log');
    fs.mkdirSync(path.dirname(log), { recursive: true });
    const startMs = options.startMs || START_MS;
    const actionMs = options.actionMs || ACTION_MS;
    const signedInMs = options.signedInMs || SIGNED_IN_MS;
    const steps = script.steps.map((step) => step.actions);
    const actions = [...script.setup, ...steps.flat(), ...files.flatMap((one) => one.actions)];
    const names = variablesOf(actions);
    const pages = Boolean(capture) && capture.kind === 'pages';
    const openMs = options.openMs || (pages ? OPEN_MS : undefined);
    let shared = capture;
    let needMs = null;
    if (pages) {
      const { length } = capture.widths;
      const imagesMs = Math.floor((options.imagesMs || IMAGES_MS) /
        (Math.min(steps.length + files.length, SURE_PAGES) * length));
      shared = { ...capture, imagesMs, pageMs: openMs + (imagesMs + PICTURE_MS) * length };
      needMs = (list) => shared.pageMs + list.slice(1).reduce((sum, one) => sum +
        (one.do === 'open' ? openMs : one.do === 'wait' ? one.timeout_ms || actionMs : 0), 0);
    }
    const result = waited(io, {
      serve: { command: serve.command, url: serve.url, cwd: serve.cwd, log },
      browsers: options.browsers, setups: [],
      runs: [...(steps.length ? [{ setup: script.setup, steps, names, capture: shared }] : []),
        ...files.map((one) => ({ setup: [], steps: [one.actions], names,
          needMs: needMs(one.actions),
          capture: { ...shared, dir: one.dir, widths: one.widths } }))],
      typed: names,
      startMs, actionMs, signedInMs, openMs,
      limitMs: options.maxMs || maxMs(io.env), browserMs: options.browserMs, proc: options.proc,
    }, capture && !dry && ((ms, loadingMs) => stopped(script, capture.kind, ms, loadingMs)),
    replay, { files: capture && !dry ? undefined : serve.files });
    if (result.missing) return { missing: result.missing };
    const values = typedValues([{ names, actions }], io.env);
    const runs = hidden(result.runs || [], values);
    for (const { capture: got } of runs) {
      if (got && got.refused) got.refused = hidden(got.refused, values);
    }
    return { app: result.app, run: runs[0] || null, runs, log };
  }

  return { preflight, forMember, runScript, toolCheck, typedKey, serveOf, serveStart,
    demoScripts, appStarted, pointOf, joined, withCause, moduleFolders, maxMs,
    RUN_BUDGET_MS, STOP_MS };
};
