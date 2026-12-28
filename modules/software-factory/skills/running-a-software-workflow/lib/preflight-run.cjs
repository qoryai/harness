// The part of the preflight that waits, which lib/preflight.cjs starts with node and waits for:
// the replay program of the demo surface browser-screens. The replay program of another
// surface reads the same spec and writes the same result.
// It reads { serve, browsers, setups, runs, typed, credentials, startMs, actionMs, signedInMs,
// openMs, limitMs, browserMs, proc, resultFile, hold } as JSON on stdin:
// - Without hold, it first looks for the browser: the first of browsers, else of BROWSERS of
//   lib/browser.cjs, that exists and runs. Its result has part, the words of that check, "the
//   browser". With none, its result has missing, { part, first, why, text, fix }: the first
//   line of the finding, the cause, and the text and the fix of the point run_again. A run of
//   runs then starts no app, and the setups of a preflight do not run. With serve null, it
//   only looks for the browser: app is { started: false, ran: false, why: null }.
// - serve is { command, url, cwd, log }. First it sends a GET to url: when a response comes,
//   another process already serves that address, and the app counts as not started. Else it
//   runs `sh -c '<command>'` in cwd, in a new process group, with the mark of
//   lib/supervise.cjs and with the environment that serveEnv returns, with stdout and
//   stderr in the file log, and sends a GET to url every
//   250 ms until a response with a status below 500 comes back, the command exits with
//   other than 0, or startMs passes. A command that starts the app in the background and
//   exits 0 still counts once the address returns a response. With no command, as in the step
//   film, where qory started the app, it only sends the GETs, and starts and stops nothing.
// - typed are the names of the variables that the demo scripts type, in a setup or a step,
//   which the serve command does not get and whose values no why shows. credentials are the
//   names of the variables of the run's credentials, as credentialNames of lib/run-lists.cjs
//   returns them, which the serve command does not get either.
// - When the app started and the browser was found, it replays each setup of setups,
//   { actions, names }, with signIn of lib/replay.cjs, in a new browser context, with only the
//   variables of names from its environment. With runs, { setup, steps, names } per script,
//   it replays each setup as a sign-in, then each step, in place of setups.
//   Only a test sets browserMs, the time for the browser to start, 15 s by default, and
//   openMs, the time for a page to open, 240 s by default.
//   A run with capture, { kind, dir, widths }, stores a film or the pictures of pages
//   in dir, as lib/capture.cjs lists, and its result has capture.
// Then it stops the browser, the process group of the command and each process with its
// mark: SIGTERM, then SIGKILL 12 seconds later. proc is the folder of the process table, as
// lib/supervise.cjs reads it; only a test sets it. It stops them also on SIGTERM, SIGINT and
// SIGHUP, on an error that nothing catches, and within PARENT_MS of the end of its parent. A
// watcher in the process group of the command kills the process group of the browser and
// that group when the runner ends, also on SIGKILL; a process that left the groups then keeps
// running. After limitMs from its start, 570 s without limitMs, it stops the sign-ins and
// sets unfinished. It prints { app, part, missing, signIns, runs, unfinished } as JSON on
// stdout, the one line that it prints, or writes it to the new file resultFile when the spec
// has one, because a film has a frame list that is longer than a pipe buffer: app is
// { started, ran, why }, signIns has { ok, why, outside, browser } per setup, runs is set
// instead of signIns when spec.runs is, with { ok, step, why, outside } per script, and
// unfinished is null or the reason in one clause. loadingMs is then the time in which the app
// had not answered the pages.
// With hold, for the checks of verbs/run.cjs, it writes the result to resultFile once the app
// started or did not, and keeps a started app running until it gets SIGUSR2. Then it stops
// the app and writes the result again, to resultFile with .stopped after its name. With hold,
// each file is written under a .part name and renamed, so the parent, which waits for the
// name, never reads it half written.
'use strict';

const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');

const { BROWSER_START_MS, Browser, findBrowser } = require('./browser.cjs');
const { capture } = require('./capture.cjs');
const { DISK_CODES, describe, replay, signIn } = require('./replay.cjs');
const { runKey } = require('./secrets.cjs');
const { commandEnv, marker } = require('./supervise.cjs');

// The result of a machine with no browser.
const NO_BROWSER = {
  part: 'the browser',
  first: 'End the session with points.json: the dev container has no browser.',
  why: 'No browser such as /usr/bin/chromium exists on this machine.',
  text: 'The dev container has no browser, so the run could not open the app.',
  fix: 'Add a browser to the dev container.',
};

const POLL_MS = 250;
const REQUEST_MS = 2000;
// Docker's own stop timeout of 10 s and a margin, so docker compose up stops its containers,
// also those whose main process ignores SIGTERM.
const GRACE_MS = 12000;
const PARENT_MS = 500;
// The limit of the sign-ins with no limitMs in the spec, as the most of lib/preflight.cjs.
const LIMIT_MS = 570000;

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// What runs, which stopNow stops: the process group of the serve command, the processes with
// its mark, and the browser. pages are the Pages that it opened.
const running = { child: null, marks: null, browser: null, pages: [] };
const allowance = { until: Infinity, end: Infinity };

// stopNow kills what runs at once, and resolves once the browser has exited or a second has
// passed, for a process that exits right after.
async function stopNow() {
  if (running.child && running.child.pid) {
    try {
      process.kill(-running.child.pid, 'SIGKILL');
    } catch {
      // The group has no process left.
    }
  }
  if (running.marks) running.marks.signal(running.marks.marked(), 'SIGKILL');
  if (running.browser) await running.browser.halt();
}

// abort stops what runs, writes text to stderr, and exits with code, once: a second call
// returns the first one's promise, and main prints no result after the first.
let aborted = null;
function abort(code, text) {
  if (aborted) return aborted;
  if (text) process.stderr.write(text);
  aborted = stopNow().catch(() => {}).finally(() => process.exit(code));
  return aborted;
}

for (const name of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(name, () => abort(1));
for (const name of ['uncaughtException', 'unhandledRejection']) {
  process.on(name, (error) => abort(3, `${(error && error.stack) || error}\n`));
}

// The parent of the runner, the preflight, waits for its result. A parent that ends, as on a
// SIGTERM to the preflight alone, leaves no one to stop what runs, so the runner checks every
// PARENT_MS that its parent still runs, and else stops what runs and exits.
const parent = process.ppid;
setInterval(() => {
  let gone = process.ppid !== parent;
  if (!gone) {
    try {
      process.kill(parent, 0);
    } catch (error) {
      gone = error.code !== 'EPERM';
    }
  }
  if (gone) abort(1);
}, PARENT_MS).unref();

// statusOf resolves to the status of a GET of url, or null when no response comes.
function statusOf(url) {
  return new Promise((resolve) => {
    let request;
    try {
      const client = new URL(url).protocol === 'https:' ? https : http;
      request = client.get(url, { timeout: REQUEST_MS, rejectUnauthorized: false }, (response) => {
        response.resume();
        resolve(response.statusCode);
      });
    } catch {
      resolve(null);
      return;
    }
    request.on('timeout', () => request.destroy());
    request.on('error', () => resolve(null));
  });
}

// The line of the shell before the serve command: a watcher in the process group of the
// command, which reads fd 3, a pipe that only the runner writes to. The runner writes the
// process group of the browser to it as a line, and 0 once the browser stopped. When the
// runner ends, also by SIGKILL, the reads end, and the watcher kills the group of the last
// line, when it is a pid other than 0 and 1, and then the group of the serve command. The
// command runs without fd 3.
const WATCHER = '(b=0; while read -r one <&3; do b=$one; done; case $b in \'\'|0|1|*[!0-9]*) ;; ' +
  '*) kill -KILL -"$b" ;; esac; kill -KILL 0) </dev/null >/dev/null 2>&1 & exec 3<&-';

// watchBrowser writes pid to the watcher of the serve command: the process group of the
// browser that it kills when the runner ends, or 0 for none.
function watchBrowser(pid) {
  const pipe = running.child && running.child.stdio[3];
  if (!pipe || pipe.destroyed || !Number.isInteger(pid) || pid < 0 || pid === 1) return;
  pipe.write(`${pid}\n`);
}

// openLog removes what is at file, then creates a new regular file there and returns its
// descriptor. An open of an existing file could follow a symbolic link, or wait for a reader
// of a FIFO until the limit of the runner.
function openLog(file) {
  try {
    fs.unlinkSync(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return fs.openSync(file, 'wx', 0o644);
}

// serveEnv returns the environment of the runner without each variable whose name runKey of
// lib/secrets.cjs matches in credentials, such as GITHUB_TOKEN or QORY_RUN_KEY, without
// each variable of typed, the names that a type action of a demo script types, and, as
// commandEnv of lib/supervise.cjs, without the variables that mark an agent and with MARK set
// to value. Any other variable passes, whatever its name, such as DATABASE_PASSWORD. In a
// walled run, a secret of the run reaches the runner only as a placeholder of the gateway, so
// a variable that passes is a variable of the workspace or a placeholder. Only the serve
// command gets this environment: a test command of a check, which lib/supervise.cjs starts,
// runs with the session's environment without the variables that mark an agent.
function serveEnv(value, typed, credentials) {
  const skip = new Set(typed);
  return commandEnv(Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !runKey(name, credentials) && !skip.has(name))), value);
}

// start runs the serve command and resolves to { started, ran, why }. typed are the names
// that the demo scripts type, and credentials the credential list, the names with which
// serveEnv removes variables.
async function start(serve, startMs, proc, typed, credentials, until) {
  if (!serve.command) return answered(serve.url, startMs, until);
  if (await statusOf(serve.url) !== null) {
    return { started: false, ran: false, why: `another process already returns a response at ` +
      `${serve.url}, so the run did not start the serve command` };
  }
  const value = crypto.randomBytes(16).toString('hex');
  running.marks = proc ? marker(proc, value) : null;
  const out = openLog(serve.log);
  let exit = null;
  try {
    running.child = childProcess.spawn('/bin/sh', ['-c', `${WATCHER}\n${serve.command}`], {
      cwd: serve.cwd, detached: true, stdio: ['ignore', out, out, 'pipe'],
      env: serveEnv(value, typed, credentials),
    });
    running.child.stdio[3].on('error', () => {});
    running.child.on('exit', (code, signal) => { exit = { code, signal }; });
    running.child.on('error', (error) => { exit = { error: error.message }; });
  } finally {
    fs.closeSync(out);
  }
  for (;;) {
    const status = await statusOf(serve.url);
    if (status !== null && status < 500) return { started: true, ran: true, why: null };
    if (exit && !(exit.code === 0 && !exit.signal)) {
      const how = exit.error ? `could not run: ${exit.error}`
        : exit.signal ? `ended on ${exit.signal}` : `exited with ${exit.code}`;
      return { started: false, ran: true,
        why: `the command ${how} before the address of the app returned a response` };
    }
    if (Date.now() > until) return { started: false, ran: true, why: noAnswer(status, startMs) };
    await sleep(POLL_MS);
  }
}

// noAnswer returns why an address whose last status was status, or null for no response, did not
// answer within startMs.
const noAnswer = (status, startMs) => (status === null
  ? `the address returned no response within ${startMs / 1000} s`
  : `the address returned status ${status} for ${startMs / 1000} s`);

// answered sends a GET to url every POLL_MS until a response with a status below 500 comes back,
// and resolves to { started, ran: false, why }: started is false when none came by until.
async function answered(url, startMs, until) {
  for (;;) {
    const status = await statusOf(url);
    if (status !== null && status < 500) return { started: true, ran: false, why: null };
    if (Date.now() > until) return { started: false, ran: false, why: noAnswer(status, startMs) };
    await sleep(POLL_MS);
  }
}

// stop stops the process group of the serve command and the processes with its mark:
// SIGTERM, then SIGKILL after the grace.
async function stop() {
  const { child, marks } = running;
  if (!child || !child.pid) return;
  const group = (name) => {
    try {
      process.kill(-child.pid, name);
      return true;
    } catch {
      return false;
    }
  };
  const left = () => (marks ? marks.marked() : []);
  group('SIGTERM');
  if (marks) marks.signal(left(), 'SIGTERM');
  const until = Date.now() + GRACE_MS;
  while (Date.now() < until && (group(0) || left().length)) await sleep(100);
  group('SIGKILL');
  if (marks) marks.signal(left(), 'SIGKILL');
}

// inBrowser starts the browser of spec, opens a new page with the origin of the app for each
// item of items, and resolves to the result of act(page, item, env) for each, where env has
// the variables of item.names that the runner has. A failure of the browser gives each item
// that has no result the result { ok: false, why, browser: true }.
async function inBrowser(spec, items, act) {
  const origin = new URL(spec.serve.url).origin;
  const browser = new Browser(spec.browser, { origin });
  running.browser = browser;
  const results = [];
  try {
    // launch sets the pid of the browser before start resolves, so the watcher has it
    // while the browser starts.
    if (allowance.until - Date.now() < 1000) {
      throw Object.assign(new Error('the time for the start ran out before the browser started'),
        { late: true });
    }
    const started = browser.start(Math.min(spec.browserMs || BROWSER_START_MS,
      allowance.until - Date.now()));
    watchBrowser(browser.pid);
    await started;
    for (const item of items) {
      const env = Object.fromEntries(item.names
        .filter((name) => process.env[name] !== undefined)
        .map((name) => [name, process.env[name]]));
      const page = await browser.page({ origin });
      page.values = (spec.typed || []).map((name) => process.env[name]).filter(Boolean);
      running.pages.push(page);
      try {
        results.push(await act(page, item, env));
      } finally {
        await page.close();
      }
    }
  } catch (error) {
    const why = `the browser failed: ${String((error && error.message) || error).split('\n')[0]}`;
    const late = Boolean(error && error.late);
    while (results.length < items.length) results.push({ ok: false, why, browser: true, late });
  } finally {
    await browser.stop();
    watchBrowser(0);
  }
  return results;
}

// signIns replays the setups of spec, and resolves to their results.
const signIns = (spec) => inBrowser(spec, spec.setups, (page, setup, env) =>
  signIn(page, setup.actions, { base: spec.serve.url, env, actionMs: spec.actionMs,
    openMs: spec.openMs, signedInMs: spec.signedInMs }));

// runs replays each script of spec.runs, { setup, steps, names, capture }: its setup as a
// sign-in, then the actions of each step in order, and resolves to { ok, step, why, outside,
// capture, variable } for each. step is the number of the step that failed, 0 for the setup, or
// null. variable is the name of a variable with no value that failed the run.
// With capture, { kind, dir, widths } of lib/capture.cjs, the page has the window of a
// film, the setup is no part of what is stored, and capture of the result is what finish of
// lib/capture.cjs returns, for a run that passed. Pages that the time of the runner has no room
// for are not opened. A page that does not open, or that stops answering before its pictures are
// taken, fails no run of the pictures of pages: it is in refused of capture, and the run ends
// there, as what the page still does, or the other origin that it opened, would fail the next
// one. The action that failed has its number after the first, the open of the page.
// A run after the first with needMs, the most time that its page takes, is not begun when less is
// left: reached of its capture is 0.
const runs = (spec) => inBrowser(spec, spec.runs, async (page, one, env) => {
  if (one.needMs && one !== spec.runs[0] && Date.now() + one.needMs > allowance.end) {
    return { ok: true, step: null, why: null, outside: null,
      capture: { kind: 'pages', files: [], refused: [], reached: 0 } };
  }
  const options = { base: spec.serve.url, env, actionMs: spec.actionMs, openMs: spec.openMs };
  const first = await signIn(page, one.setup, { ...options, signedInMs: spec.signedInMs,
    until: allowance.until === Infinity ? undefined : allowance.until });
  // A sign-in that fails after the deadline of the start is late: the time ran out.
  if (!first.ok) return { ...first, step: 0,
    late: Date.now() >= allowance.until + page.loading() };
  const origin = new URL(spec.serve.url).origin;
  const taken = one.capture ? await capture(page, { ...one.capture, until: allowance.end }) : null;
  try {
    for (const [place, step] of one.steps.entries()) {
      if (taken && await taken.begin(place) === false) break;
      const done = await replay(page, step, { ...options, origin });
      if (done.failure && taken && taken.refuse) {
        const { place: at, action, why, outside } = done.failure;
        taken.refuse(place, at ? `${describe(action, at - 1)} failed: ${why}` : why, outside,
          at ? action.do : undefined);
        break;
      }
      if (done.failure) {
        return { ok: false, step: place + 1, why: done.failure.words,
          outside: done.failure.outside,
          ...(done.failure.variable ? { variable: done.failure.variable } : {}) };
      }
      if (!taken) continue;
      try {
        await taken.end(place);
      } catch (error) {
        if (!taken.refuse || DISK_CODES.includes(error.code)) throw error;
        taken.refuse(place, error.timedOut ? 'the page stopped answering'
          : String(error.message).split('\n')[0]);
        break;
      }
    }
    const result = { ok: true, step: null, why: null, outside: null };
    if (taken) result.capture = await taken.finish();
    return result;
  } finally {
    if (taken) await taken.stop();
  }
});

async function main() {
  const started = Date.now();
  const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
  const limitMs = spec.limitMs || LIMIT_MS;
  const result = { app: null, signIns: [], runs: [], unfinished: null };
  try {
    const proc = spec.proc === undefined ? (process.platform === 'linux' ? '/proc' : null)
      : spec.proc;
    const typed = [...(spec.typed || []), ...(spec.setups || []).flatMap((setup) => setup.names)];
    if (!spec.hold) {
      result.part = NO_BROWSER.part;
      spec.browser = findBrowser(process.env, spec.browsers || undefined);
      if (!spec.browser) result.missing = NO_BROWSER;
    }
    // The start of the app, of the browser and the sign-in of a script run share the time
    // startMs from the start of the runner: allowance.until is the end of it.
    allowance.until = spec.runs && spec.runs.length ? started + spec.startMs : Infinity;
    allowance.end = started + limitMs;
    result.app = !spec.serve ? { started: false, ran: false, why: null }
      : result.missing && spec.runs && spec.runs.length
        ? { started: false, ran: false, why: NO_BROWSER.why }
      : await start(spec.serve, spec.startMs, proc, typed, spec.credentials,
        Math.min(allowance.until, Date.now() + spec.startMs));
    if (spec.hold) {
      const done = new Promise((resolve) => { process.once('SIGUSR2', resolve); });
      held(spec.resultFile, `${JSON.stringify(result)}\n`);
      if (result.app.started) await done;
    }
    const [key, work] = (spec.runs || []).length ? ['runs', runs]
      : (spec.setups || []).length ? ['signIns', signIns] : [null, null];
    if (result.app.started && spec.browser && work) {
      let timer;
      const late = new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), Math.max(started + limitMs - Date.now(), 0));
      });
      const done = await Promise.race([work(spec), late]);
      clearTimeout(timer);
      if (done) result[key] = done;
      else {
        result.loadingMs = running.pages.reduce((sum, page) => sum + page.loading(), 0);
        const seconds = Math.round(result.loadingMs / 1000);
        result.unfinished = `the ${key === 'runs' ? 'script runs' : 'sign-ins'} ran past the ` +
          `limit of ${limitMs / 1000} s${seconds ? `, and the app was loading for ${seconds} s ` +
            'of it' : ''}`;
        await running.browser.stop();
        watchBrowser(0);
      }
    }
  } finally {
    await stop();
  }
  if (aborted) return;
  const text = `${JSON.stringify(result)}\n`;
  if (spec.hold) held(`${spec.resultFile}.stopped`, text);
  else if (spec.resultFile) fs.writeFileSync(spec.resultFile, text, { flag: 'wx', mode: 0o600 });
  else fs.writeSync(1, text);
  process.exit(0);
}

// held writes text to file for a parent that waits for its name: to the new file file.part,
// then renamed to file.
function held(file, text) {
  fs.writeFileSync(`${file}.part`, text, { flag: 'wx', mode: 0o600 });
  fs.renameSync(`${file}.part`, file);
}

main().catch((error) => abort(3, `${(error && error.stack) || error}\n`));
